/**
 * Simplify Studio Documentaire — Multi-Provider AI Gateway
 * Supports BOTH real OpenAI and real Google Gemini with:
 * - explicit provider choice (`auto` | `openai` | `gemini`)
 * - task-aware model routing
 * - strict separation between operation execution idempotency (in-flight lock + completed check)
 *   and credit payment idempotency (atomic pre-debit with single stable `idempotencyRef`)
 * - pre-debit BEFORE any external provider call (HTTP 402 on insufficient credits)
 * - single-attempt guarded failover sharing ONE stable `idempotencyRef` (zero double-billing)
 * - compensating refund ONLY on certain provider failures; uncertain timeouts/network drops
 *   are logged as `pending_reconciliation` without blind auto-refund
 * - strict refusal to simulate AI output when API keys are not configured
 */

import crypto from 'crypto';
import type {
  StudioAiConcreteProvider,
  StudioAiProviderChoice,
  StudioAiTaskType,
  StudioProductionMode,
} from '../studioTypes.ts';
import { getStudioAiConfigurationStatus } from './aiProviderConfiguration.ts';
import {
  estimateCallUsdCost,
  pickAutoProviderPriority,
  resolveModelForTask,
} from './aiModelRegistry.ts';
import {
  callOpenAiProvider,
  StudioProviderError,
  type ProviderCallResult,
} from './openaiProvider.ts';
import { callGeminiProvider } from './geminiProvider.ts';
import {
  logStudioAiPendingReconciliation,
  preDebitStudioAiCredits,
  refundStudioAiCreditsOnCertainFailure,
  recordAiCallUsageAndBilling,
} from './aiUsageTracker.ts';
import { hasStudioUsageByIdempotencyRef } from '../studioDb.ts';
import {
  operationExecutionGuard,
  providerCircuitBreaker,
} from '../../security/financialGuardrails.ts';
import {
  acquirePersistentOperationLock,
  markOperationExecuting,
  markOperationFailedCertain,
  markOperationPendingReconciliation,
  markOperationSucceeded,
} from '../../monetization/operationLedgerService.ts';
import {
  checkExecutionGuardrails,
  evaluateProviderAnomalyAutoSuspend,
} from '../../monetization/guardrailsService.ts';
import { getActiveSubscription, isAdminIdentity } from '../../../../src/db/quota.ts';

export interface StudioGatewayRequest {
  ownerUserId: number;
  ownerEmail?: string;
  projectId: string | null;
  jobId?: string | null;
  providerChoice: StudioAiProviderChoice;
  productionMode: StudioProductionMode;
  taskType: StudioAiTaskType;
  systemPrompt: string;
  userPrompt: string;
  targetWords?: number;
  jsonMode?: boolean;
  creditsToCharge?: number;
  idempotencyRef?: string;
}

export interface StudioGatewayResponse extends ProviderCallResult {
  estimatedCostUsd: number;
  creditsCharged: number;
  failoverUsed: boolean;
}

const UNCERTAIN_OUTCOME_CODES = new Set([
  'OPENAI_TIMEOUT',
  'GEMINI_TIMEOUT',
  'OPENAI_NETWORK_ERROR',
  'GEMINI_NETWORK_ERROR',
]);

export function isUncertainProviderOutcome(err: any): boolean {
  const code = String(err?.code || '');
  if (UNCERTAIN_OUTCOME_CODES.has(code)) return true;
  const statusCode = Number(err?.statusCode || err?.status || 0);
  if (statusCode === 504 || statusCode === 408) return true;
  const msg = String(err?.message || '').toLowerCase();
  return (
    err?.name === 'AbortError' ||
    msg.includes('etimedout') ||
    msg.includes('econnreset') ||
    msg.includes('socket hang up') ||
    msg.includes('délai d’attente dépassé') ||
    msg.includes('timeout')
  );
}

export async function executeStudioAiTask(
  req: StudioGatewayRequest
): Promise<StudioGatewayResponse> {
  const config = getStudioAiConfigurationStatus();

  // 1. Validate provider availability BEFORE locking or debiting any credits
  if (!config.anyConfigured) {
    throw new StudioProviderError(
      `Aucun fournisseur IA n’est configuré sur le serveur. Variables manquantes : ${config.missingEnvVars.join(', ')}. Veuillez configurer OPENAI_API_KEY et/ou GEMINI_API_KEY côté serveur.`,
      {
        code: 'AI_PROVIDERS_NOT_CONFIGURED',
        provider: 'gateway',
        retryable: false,
        statusCode: 503,
      }
    );
  }

  let providerOrder: StudioAiConcreteProvider[] = [];
  if (req.providerChoice === 'openai') {
    if (!config.openai.configured) {
      throw new StudioProviderError(
        'Le fournisseur OpenAI a été sélectionné mais la variable serveur OPENAI_API_KEY est absente. Configurez OPENAI_API_KEY ou basculez sur Google Gemini / Auto.',
        { code: 'OPENAI_NOT_CONFIGURED', provider: 'openai', retryable: false, statusCode: 503 }
      );
    }
    providerOrder = ['openai'];
  } else if (req.providerChoice === 'gemini') {
    if (!config.gemini.configured) {
      throw new StudioProviderError(
        'Le fournisseur Google Gemini a été sélectionné mais la variable serveur GEMINI_API_KEY est absente. Configurez GEMINI_API_KEY ou basculez sur OpenAI / Auto.',
        { code: 'GEMINI_NOT_CONFIGURED', provider: 'gemini', retryable: false, statusCode: 503 }
      );
    }
    providerOrder = ['gemini'];
  } else {
    providerOrder = pickAutoProviderPriority(req.taskType, config.availableProviders);
  }

  // 2. Establish ONE stable operation identifier shared across retries/failovers
  const stableIdempotencyRef =
    String(req.idempotencyRef || '').trim() ||
    `studio_${req.projectId || 'nop'}_${req.taskType}_${crypto.randomBytes(8).toString('hex')}`;
  const executionLockKey = `studio_exec:${req.ownerUserId}:${stableIdempotencyRef}`;

  // 3. Execution-level idempotency check (distinct from credit-payment idempotency)
  const cachedResult = operationExecutionGuard.getCompletedResult<StudioGatewayResponse>(executionLockKey);
  if (cachedResult) {
    return cachedResult;
  }

  const releaseExecLock = operationExecutionGuard.tryLock(executionLockKey);
  if (!releaseExecLock) {
    throw new StudioProviderError(
      'Cette opération IA est déjà en cours d’exécution. Patientez jusqu’à sa complétion.',
      {
        code: 'OPERATION_IN_PROGRESS',
        provider: 'gateway',
        retryable: false,
        statusCode: 409,
      }
    );
  }

  let creditsDebited = 0;
  let lastProviderAttempted: string = providerOrder[0] || 'gateway';
  let persistentOpId: string | null = null;

  try {
    // Re-check cache & persistent usage table inside the execution lock to prevent duplicate provider calls
    const cachedInsideLock =
      operationExecutionGuard.getCompletedResult<StudioGatewayResponse>(executionLockKey);
    if (cachedInsideLock) {
      return cachedInsideLock;
    }

    if (req.idempotencyRef) {
      const alreadyRecorded = await hasStudioUsageByIdempotencyRef(stableIdempotencyRef).catch(() => false);
      if (alreadyRecorded) {
        throw new StudioProviderError(
          'Cette opération IA a déjà été exécutée (référence d’idempotence déjà enregistrée).',
          {
            code: 'OPERATION_ALREADY_EXECUTED',
            provider: 'gateway',
            retryable: false,
            statusCode: 409,
          }
        );
      }
    }

    // 3b. Phase 5 Financial Guardrails check BEFORE locking or debiting
    const creditsToCharge = Math.max(0, Math.floor(Number(req.creditsToCharge ?? 0)));
    const studioCapCode =
      req.taskType === 'planning'
        ? 'studio.plan_outline'
        : req.taskType === 'drafting'
          ? 'studio.generate_section'
          : 'studio.ai_action';

    const isAdminUser = isAdminIdentity(req.ownerEmail);
    const activeSub = await getActiveSubscription(req.ownerUserId, req.ownerEmail).catch(() => ({
      effectivePlanId: 'free',
    }));
    const guardrailCheck = await checkExecutionGuardrails({
      userId: req.ownerUserId,
      planId: activeSub.effectivePlanId || 'free',
      capabilityCode: studioCapCode,
      providerCode: providerOrder[0] || 'gemini',
      creditsCost: creditsToCharge,
      isAdmin: isAdminUser,
    });

    if (!guardrailCheck.allowed) {
      throw new StudioProviderError(
        guardrailCheck.message || 'Opération IA temporairement bloquée par mesure de protection.',
        {
          code: guardrailCheck.code || 'GUARDRAIL_BLOCKED',
          provider: 'gateway',
          retryable: false,
          statusCode: guardrailCheck.statusCode || 429,
        }
      );
    }

    // 3c. Persistent PostgreSQL operation lock (multi-instance & restart-safe idempotency)
    const persistentLock = await acquirePersistentOperationLock({
      idempotencyKey: `studio:${req.ownerUserId}:${stableIdempotencyRef}`,
      userId: req.ownerUserId,
      moduleCode: 'studio_documentaire',
      capabilityCode: studioCapCode,
      providerCode: providerOrder[0] || null,
      creditsEstimated: creditsToCharge,
      metadata: {
        projectId: req.projectId,
        jobId: req.jobId || null,
        taskType: req.taskType,
      },
    });

    if (!persistentLock.acquired) {
      const reasonCode =
        persistentLock.reason === 'ALREADY_SUCCEEDED'
          ? 'OPERATION_ALREADY_EXECUTED'
          : persistentLock.reason === 'PENDING_RECONCILIATION'
            ? 'OPERATION_PENDING_RECONCILIATION'
            : 'OPERATION_IN_PROGRESS';
      throw new StudioProviderError(
        persistentLock.reason === 'PENDING_RECONCILIATION'
          ? 'Une tentative précédente pour cette opération est en attente de réconciliation.'
          : 'Cette opération IA est déjà verrouillée ou exécutée.',
        {
          code: reasonCode,
          provider: 'gateway',
          retryable: false,
          statusCode: 409,
        }
      );
    }
    persistentOpId = persistentLock.operation.id;

    // 4. Atomic multi-bucket credit pre-debit BEFORE calling any external AI provider
    let walletSplit: { bonus: number; subscription: number; purchased: number } | undefined;
    if (creditsToCharge > 0) {
      const preDebit = await preDebitStudioAiCredits({
        ownerUserId: req.ownerUserId,
        ownerEmail: req.ownerEmail,
        projectId: req.projectId,
        jobId: req.jobId || null,
        taskType: req.taskType,
        creditsToCharge,
        idempotencyRef: stableIdempotencyRef,
        operationId: persistentOpId,
        capabilityCode: studioCapCode,
        providerCode: providerOrder[0] || null,
      });

      if (!preDebit.allowed) {
        if (persistentOpId) {
          await markOperationFailedCertain({
            operationId: persistentOpId,
            errorCode: 'INSUFFICIENT_API_CREDITS',
            errorMessage: preDebit.reason || 'Crédits API insuffisants',
          }).catch(() => {});
        }
        throw new StudioProviderError(
          preDebit.reason || 'Crédits API insuffisants pour exécuter cette opération IA.',
          {
            code: 'INSUFFICIENT_API_CREDITS',
            provider: 'gateway',
            retryable: false,
            statusCode: 402,
          }
        );
      }

      creditsDebited = preDebit.creditsDebited;
      walletSplit = preDebit.walletSplit;
    }

    if (persistentOpId) {
      await markOperationExecuting({
        operationId: persistentOpId,
        creditsDebited,
        walletSplit,
        providerCode: providerOrder[0] || null,
      }).catch(() => {});
    }

    // 5. Execute primary provider with guarded single failover (same stableIdempotencyRef, zero re-debit)
    let lastError: Error | null = null;
    let encounteredUncertainOutcome = false;

    for (let idx = 0; idx < providerOrder.length; idx++) {
      const provider = providerOrder[idx];
      lastProviderAttempted = provider;
      const circuitKey = `studio_ai:${provider}`;

      // Respect circuit-breaker only if another fallback provider exists
      if (!providerCircuitBreaker.canExecute(circuitKey) && req.providerChoice === 'auto' && idx + 1 < providerOrder.length) {
        console.warn(`[StudioAIGateway] Circuit open for ${provider}, skipping to ${providerOrder[idx + 1]}`);
        continue;
      }

      const plan = resolveModelForTask({
        provider,
        taskType: req.taskType,
        productionMode: req.productionMode,
        targetWords: req.targetWords,
      });

      try {
        const result =
          provider === 'openai'
            ? await callOpenAiProvider({
                model: plan.model,
                systemPrompt: req.systemPrompt,
                userPrompt: req.userPrompt,
                maxOutputTokens: plan.maxOutputTokens,
                temperature: plan.temperature,
                jsonMode: req.jsonMode,
              })
            : await callGeminiProvider({
                model: plan.model,
                fallbackModel: plan.fallbackModel,
                systemPrompt: req.systemPrompt,
                userPrompt: req.userPrompt,
                maxOutputTokens: plan.maxOutputTokens,
                temperature: plan.temperature,
                jsonMode: req.jsonMode,
              });

        providerCircuitBreaker.recordSuccess(circuitKey);

        const estimatedCostUsd = estimateCallUsdCost(
          plan,
          result.promptTokens,
          result.completionTokens
        );

        const billing = await recordAiCallUsageAndBilling({
          ownerUserId: req.ownerUserId,
          ownerEmail: req.ownerEmail,
          projectId: req.projectId,
          jobId: req.jobId || null,
          taskType: req.taskType,
          provider: result.provider,
          model: result.model,
          promptTokens: result.promptTokens,
          completionTokens: result.completionTokens,
          estimatedCostUsd,
          creditsToCharge,
          idempotencyRef: stableIdempotencyRef,
          alreadyDebitedCredits: creditsDebited,
        });

        const gatewayResponse: StudioGatewayResponse = {
          ...result,
          estimatedCostUsd,
          creditsCharged: billing.creditsCharged,
          failoverUsed: idx > 0,
        };

        if (persistentOpId) {
          await markOperationSucceeded({
            operationId: persistentOpId,
            providerCode: result.provider,
            modelName: result.model,
            creditsDebited: billing.creditsCharged,
            promptTokens: result.promptTokens,
            completionTokens: result.completionTokens,
            estimatedCostUsdMicros: Math.round(estimatedCostUsd * 1_000_000),
            metadata: { failoverUsed: idx > 0 },
          }).catch(() => {});
        }

        operationExecutionGuard.recordCompleted(executionLockKey, gatewayResponse);
        return gatewayResponse;
      } catch (err: any) {
        lastError = err;
        providerCircuitBreaker.recordFailure(circuitKey, err?.message || String(err));
        if (isUncertainProviderOutcome(err)) {
          encounteredUncertainOutcome = true;
        }
        const canFailover =
          req.providerChoice === 'auto' &&
          idx + 1 < providerOrder.length;
        if (!canFailover) {
          break;
        }
        console.warn(
          `[StudioAIGateway] Primary provider ${provider} failed (${err?.code || err?.message}), failing over cleanly to ${providerOrder[idx + 1]} with shared ref ${stableIdempotencyRef}`
        );
      }
    }

    // 6. All attempted providers failed: settle pre-debited credits safely
    const finalError =
      lastError ||
      new StudioProviderError('Tous les fournisseurs IA ont échoué pour cette tâche.', {
        code: 'ALL_AI_PROVIDERS_FAILED',
        provider: 'gateway',
        retryable: false,
        statusCode: 503,
      });

    const errorCode = String((finalError as any)?.code || 'AI_PROVIDER_FAILED');
    const errorMessage = String(finalError.message || 'Provider error');
    const isUncertain = encounteredUncertainOutcome || isUncertainProviderOutcome(finalError);

    if (creditsDebited > 0) {
      if (isUncertain) {
        // Uncertain provider outcome (timeout / network drop): DO NOT auto-refund blindly
        await logStudioAiPendingReconciliation({
          ownerUserId: req.ownerUserId,
          ownerEmail: req.ownerEmail,
          projectId: req.projectId,
          jobId: req.jobId || null,
          taskType: req.taskType,
          provider: lastProviderAttempted,
          creditsDebited,
          idempotencyRef: stableIdempotencyRef,
          errorCode,
          errorMessage,
        });
      } else {
        // Confirmed provider failure: execute idempotent exact-bucket compensating refund
        await refundStudioAiCreditsOnCertainFailure({
          ownerUserId: req.ownerUserId,
          ownerEmail: req.ownerEmail,
          projectId: req.projectId,
          jobId: req.jobId || null,
          taskType: req.taskType,
          creditsDebited,
          idempotencyRef: stableIdempotencyRef,
          operationId: persistentOpId,
          errorCode,
          errorMessage,
        });
      }
    }

    if (persistentOpId) {
      if (isUncertain) {
        await markOperationPendingReconciliation({
          operationId: persistentOpId,
          errorCode,
          errorMessage,
          providerCode: lastProviderAttempted,
        }).catch(() => {});
      } else {
        await markOperationFailedCertain({
          operationId: persistentOpId,
          errorCode,
          errorMessage,
          creditsRefunded: creditsDebited,
        }).catch(() => {});
      }
    }

    await evaluateProviderAnomalyAutoSuspend(lastProviderAttempted).catch(() => {});

    throw finalError;
  } finally {
    releaseExecLock();
  }
}

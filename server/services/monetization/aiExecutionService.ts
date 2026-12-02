/**
 * Simplify — Phase 4 Unified AI Execution & Multi-Bucket Metering Service
 *
 * Bridges all `/api/gemini/*` endpoints (and future AI providers) onto:
 *   1. Persistent PostgreSQL operation lock (`ai_operations`) -> restart-safe idempotency
 *   2. Monthly plan quota check (preserves existing plan limits)
 *   3. Multi-bucket credit wallet debit (`bonus -> subscription -> purchased`) + legacy `api_credits` mirror
 *   4. Real token & estimated USD micro-cost telemetry (`estimated_cost_usd_micros`)
 *   5. Certain-failure exact-bucket refund vs. uncertain-timeout `pending_reconciliation` (no blind refund)
 */

import crypto from 'crypto';
import { pool } from '../../../src/db/index.ts';
import {
  checkAndConsumeQuota,
  getActiveSubscription,
  getAiOperationCost,
  isAdminIdentity,
  rollbackQuota,
  type QuotaCheckResult,
} from '../../../src/db/quota.ts';
import { ensureMonetizationDatabaseInitialized } from './catalogSeed.ts';
import {
  checkExecutionGuardrails,
  evaluateProviderAnomalyAutoSuspend,
} from './guardrailsService.ts';
import {
  acquirePersistentOperationLock,
  markOperationExecuting,
  markOperationFailedCertain,
  markOperationPendingReconciliation,
  markOperationSucceeded,
} from './operationLedgerService.ts';
import { debitWalletCredits, refundWalletDebitByOperation } from './walletService.ts';
import type { WalletBucketSplit } from './types.ts';

export interface AiCapabilityMapping {
  moduleCode: string;
  capabilityCode: string;
  providerCode: string;
  defaultModel: string;
}

const OPERATION_TO_CAPABILITY: Record<string, AiCapabilityMapping> = {
  chat: {
    moduleCode: 'ai_assistant',
    capabilityCode: 'ai.chat',
    providerCode: 'google_gemini',
    defaultModel: 'gemini-2.5-flash',
  },
  assistant: {
    moduleCode: 'ai_assistant',
    capabilityCode: 'ai.chat',
    providerCode: 'google_gemini',
    defaultModel: 'gemini-2.5-flash',
  },
  generate_document: {
    moduleCode: 'ai_assistant',
    capabilityCode: 'ai.generate_document',
    providerCode: 'google_gemini',
    defaultModel: 'gemini-2.5-flash',
  },
  correct_document: {
    moduleCode: 'ai_assistant',
    capabilityCode: 'ai.correct_document',
    providerCode: 'google_gemini',
    defaultModel: 'gemini-2.5-flash',
  },
  personalize: {
    moduleCode: 'ai_assistant',
    capabilityCode: 'ai.correct_document',
    providerCode: 'google_gemini',
    defaultModel: 'gemini-2.5-flash',
  },
  analyze: {
    moduleCode: 'ai_assistant',
    capabilityCode: 'ai.chat',
    providerCode: 'google_gemini',
    defaultModel: 'gemini-2.5-flash',
  },
  summarize: {
    moduleCode: 'ai_assistant',
    capabilityCode: 'ai.summarize',
    providerCode: 'google_gemini',
    defaultModel: 'gemini-2.5-flash',
  },
  analyze_seo: {
    moduleCode: 'ai_assistant',
    capabilityCode: 'ai.analyze_seo',
    providerCode: 'google_gemini',
    defaultModel: 'gemini-2.5-flash',
  },
  extract_table: {
    moduleCode: 'pdf_analysis',
    capabilityCode: 'ai.extract_table',
    providerCode: 'google_gemini',
    defaultModel: 'gemini-2.5-flash',
  },
  parse_pdf: {
    moduleCode: 'pdf_analysis',
    capabilityCode: 'ai.analyze_pdf',
    providerCode: 'google_gemini',
    defaultModel: 'gemini-3.7-flash',
  },
  analyze_document: {
    moduleCode: 'pdf_analysis',
    capabilityCode: 'ai.analyze_pdf',
    providerCode: 'google_gemini',
    defaultModel: 'gemini-3.7-flash',
  },
  generate_cover: {
    moduleCode: 'ai_media',
    capabilityCode: 'ai.generate_cover',
    providerCode: 'google_gemini',
    defaultModel: 'imagen-3.0-generate-002',
  },
  ocr: {
    moduleCode: 'ocr_studio',
    capabilityCode: 'ocr.ai_vision',
    providerCode: 'google_gemini',
    defaultModel: 'gemini-3.8-flash',
  },
  handwriting: {
    moduleCode: 'ocr_studio',
    capabilityCode: 'ocr.ai_vision',
    providerCode: 'google_gemini',
    defaultModel: 'gemini-3.8-flash',
  },
  transcribe: {
    moduleCode: 'audio_studio',
    capabilityCode: 'audio.ai_transcribe',
    providerCode: 'gemini',
    defaultModel: 'gemini-3.7-flash',
  },
};

export function resolveAiCapabilityMapping(operation: string): AiCapabilityMapping {
  const key = String(operation || '')
    .toLowerCase()
    .trim()
    .replace(/^\/api\/gemini\//, '')
    .replace(/-/g, '_');

  const found = OPERATION_TO_CAPABILITY[key];
  if (found) {
    return {
      ...found,
      providerCode: found.providerCode === 'google_gemini' ? 'gemini' : found.providerCode,
    };
  }
  return {
    moduleCode: 'ai_assistant',
    capabilityCode: 'ai.chat',
    providerCode: 'gemini',
    defaultModel: 'gemini-2.5-flash',
  };
}

/**
 * Estimates real provider USD cost in micro-dollars (1 USD = 1_000_000 micros).
 * Kept strictly separate from user-facing credit prices.
 */
export function estimateProviderCostUsdMicros(params: {
  model?: string | null;
  capabilityCode?: string;
  promptTokens?: number;
  completionTokens?: number;
  imageCount?: number;
}): number {
  const modelLower = String(params.model || '').toLowerCase();
  const cap = String(params.capabilityCode || '').toLowerCase();

  if (modelLower.includes('imagen') || cap === 'ai.generate_cover') {
    const count = Math.max(1, Math.floor(Number(params.imageCount || 1)));
    // Imagen 3 standard cost ~$0.03 per generated image
    return count * 30_000;
  }

  const promptTokens = Math.max(0, Math.floor(Number(params.promptTokens || 0)));
  const completionTokens = Math.max(0, Math.floor(Number(params.completionTokens || 0)));

  // Rates in USD per 1M tokens -> multiply tokens directly by rate to get micro-USD!
  // Example: 1_000_000 tokens * $0.15/1M = $0.15 = 150_000 micros -> 0.15 micro-USD per token.
  let inputUsdPer1M = 0.15;
  let outputUsdPer1M = 0.60;

  if (modelLower.includes('pro')) {
    inputUsdPer1M = 1.25;
    outputUsdPer1M = 5.0;
  } else if (modelLower.includes('gpt-4o-mini')) {
    inputUsdPer1M = 0.15;
    outputUsdPer1M = 0.60;
  } else if (modelLower.includes('gpt-4o')) {
    inputUsdPer1M = 2.5;
    outputUsdPer1M = 10.0;
  }

  if (promptTokens === 0 && completionTokens === 0) {
    // Conservative fallback floor when SDK omits usageMetadata (~$0.0005 for flash call)
    if (cap === 'audio.ai_transcribe' || cap === 'ai.analyze_pdf') return 2_000;
    if (cap === 'ocr.ai_vision') return 1_200;
    return 500;
  }

  const rawMicros = promptTokens * inputUsdPer1M + completionTokens * outputUsdPer1M;
  return Math.max(1, Math.round(rawMicros));
}

export function extractGeminiUsageTokens(response: any): {
  promptTokens: number;
  completionTokens: number;
} {
  const meta = response?.usageMetadata || response?.response?.usageMetadata || null;
  const promptTokens = Math.max(0, Math.floor(Number(meta?.promptTokenCount || 0)));
  const completionTokens = Math.max(
    0,
    Math.floor(Number(meta?.candidatesTokenCount || meta?.outputTokenCount || 0))
  );
  return { promptTokens, completionTokens };
}

export interface BeginAiExecutionResult {
  allowed: boolean;
  errorType?: 'quota' | 'credits' | 'conflict' | 'guardrail' | 'user';
  statusCode?: number;
  reason?: string;
  guardrailMessage?: string;
  operationId: string | null;
  referenceId: string;
  cost: number;
  creditsDebited: number;
  balance: number;
  required: number;
  walletSplit: WalletBucketSplit;
  isAdmin: boolean;
  moduleCode: string;
  capabilityCode: string;
  providerCode: string;
  modelName: string;
  quotaResult?: QuotaCheckResult;
}

export async function beginMonetizedAiExecution(params: {
  userId: number;
  resource: string;
  operation: string;
  referenceId: string;
  email?: string;
  role?: string;
  model?: string;
  metadata?: Record<string, any>;
}): Promise<BeginAiExecutionResult> {
  const mapping = resolveAiCapabilityMapping(params.operation);
  const modelName = String(params.model || mapping.defaultModel).trim();
  const isAdmin = isAdminIdentity(params.email, params.role);
  const cost = isAdmin ? 0 : getAiOperationCost(params.operation);

  if (!params.userId || isNaN(params.userId)) {
    return {
      allowed: false,
      errorType: 'user',
      statusCode: 401,
      reason: 'USER_NOT_FOUND',
      operationId: null,
      referenceId: params.referenceId,
      cost,
      creditsDebited: 0,
      balance: 0,
      required: cost,
      walletSplit: { bonus: 0, subscription: 0, purchased: 0 },
      isAdmin: false,
      moduleCode: mapping.moduleCode,
      capabilityCode: mapping.capabilityCode,
      providerCode: mapping.providerCode,
      modelName,
    };
  }

  // 0. Phase 5 Financial Guardrails (suspensions, provider daily USD budget, distributed concurrency, daily user caps)
  const activeSub = await getActiveSubscription(params.userId, params.email, params.role).catch(() => ({
    effectivePlanId: 'free',
  }));
  const guardrail = await checkExecutionGuardrails({
    userId: params.userId,
    planId: activeSub.effectivePlanId || 'free',
    capabilityCode: mapping.capabilityCode,
    providerCode: mapping.providerCode,
    creditsCost: cost,
    isAdmin,
  });

  if (!guardrail.allowed) {
    return {
      allowed: false,
      errorType: 'guardrail',
      statusCode: guardrail.statusCode || 429,
      reason: guardrail.code || 'GUARDRAIL_BLOCKED',
      guardrailMessage: guardrail.message,
      operationId: null,
      referenceId: params.referenceId,
      cost,
      creditsDebited: 0,
      balance: 0,
      required: cost,
      walletSplit: { bonus: 0, subscription: 0, purchased: 0 },
      isAdmin,
      moduleCode: mapping.moduleCode,
      capabilityCode: mapping.capabilityCode,
      providerCode: mapping.providerCode,
      modelName,
    };
  }

  // 1. Acquire persistent PostgreSQL operation lock BEFORE any debit or provider call
  const idempotencyKey = `gem:${params.userId}:${params.referenceId}`;
  const lock = await acquirePersistentOperationLock({
    idempotencyKey,
    userId: params.userId,
    moduleCode: mapping.moduleCode,
    capabilityCode: mapping.capabilityCode,
    providerCode: mapping.providerCode,
    modelName,
    creditsEstimated: cost,
    metadata: {
      resource: params.resource,
      operation: params.operation,
      isAdmin,
      ...(params.metadata || {}),
    },
  });

  if (!lock.acquired) {
    return {
      allowed: false,
      errorType: 'conflict',
      statusCode: 409,
      reason: lock.reason || 'ALREADY_LOCKED',
      operationId: lock.operation.id,
      referenceId: params.referenceId,
      cost,
      creditsDebited: lock.operation.creditsDebited,
      balance: 0,
      required: cost,
      walletSplit: lock.operation.walletSplit,
      isAdmin,
      moduleCode: mapping.moduleCode,
      capabilityCode: mapping.capabilityCode,
      providerCode: mapping.providerCode,
      modelName,
    };
  }

  const operationId = lock.operation.id;

  // Admin fast-path: zero credit debit, still records executing operation for cost analytics
  if (isAdmin) {
    await markOperationExecuting({
      operationId,
      creditsDebited: 0,
      providerCode: mapping.providerCode,
      modelName,
    }).catch(() => {});

    return {
      allowed: true,
      operationId,
      referenceId: params.referenceId,
      cost: 0,
      creditsDebited: 0,
      balance: 99999,
      required: 0,
      walletSplit: { bonus: 0, subscription: 0, purchased: 0 },
      isAdmin: true,
      moduleCode: mapping.moduleCode,
      capabilityCode: mapping.capabilityCode,
      providerCode: mapping.providerCode,
      modelName,
      quotaResult: {
        allowed: true,
        resource: params.resource,
        quantity: 1,
        used: 0,
        limit: -1,
        remaining: 9999,
        plan: 'business',
      },
    };
  }

  // 2. Check & consume monthly legacy plan quota sequentially (never nested advisory locks)
  const quotaResult = await checkAndConsumeQuota(params.userId, params.resource, 1, {
    email: params.email,
    role: params.role,
    operation: params.operation,
    metadata: params.metadata,
  });

  if (!quotaResult.allowed) {
    await markOperationFailedCertain({
      operationId,
      errorCode: 'QUOTA_EXCEEDED',
      errorMessage: 'Quota mensuel dépassé pour votre abonnement.',
      creditsRefunded: 0,
    }).catch(() => {});

    return {
      allowed: false,
      errorType: 'quota',
      statusCode: 429,
      reason: 'QUOTA_EXCEEDED',
      operationId,
      referenceId: params.referenceId,
      cost,
      creditsDebited: 0,
      balance: 0,
      required: cost,
      walletSplit: { bonus: 0, subscription: 0, purchased: 0 },
      isAdmin: false,
      moduleCode: mapping.moduleCode,
      capabilityCode: mapping.capabilityCode,
      providerCode: mapping.providerCode,
      modelName,
      quotaResult,
    };
  }

  // 3. Debit multi-bucket wallet (bonus -> subscription -> purchased) + mirror legacy api_credits
  const debitRes = await debitWalletCredits({
    userId: params.userId,
    amount: cost,
    capabilityCode: mapping.capabilityCode,
    operationId,
    idempotencyKey,
    providerCode: mapping.providerCode,
    metadata: {
      resource: params.resource,
      operation: params.operation,
      referenceId: params.referenceId,
      ...(params.metadata || {}),
    },
  });

  if (!debitRes.allowed) {
    // Rollback the quota we just consumed
    await rollbackQuota(params.userId, params.resource, 1, {
      operation: params.operation,
      referenceId: params.referenceId,
      reason: 'INSUFFICIENT_API_CREDITS',
    }).catch(() => {});

    await markOperationFailedCertain({
      operationId,
      errorCode: 'INSUFFICIENT_API_CREDITS',
      errorMessage: `Crédits insuffisants (${debitRes.wallet.totalBalance}/${cost})`,
      creditsRefunded: 0,
    }).catch(() => {});

    return {
      allowed: false,
      errorType: 'credits',
      statusCode: 402,
      reason: 'INSUFFICIENT_API_CREDITS',
      operationId,
      referenceId: params.referenceId,
      cost,
      creditsDebited: 0,
      balance: debitRes.wallet.totalBalance,
      required: cost,
      walletSplit: { bonus: 0, subscription: 0, purchased: 0 },
      isAdmin: false,
      moduleCode: mapping.moduleCode,
      capabilityCode: mapping.capabilityCode,
      providerCode: mapping.providerCode,
      modelName,
      quotaResult,
    };
  }

  // 4. Mark persistent operation as executing with exact wallet bucket split
  await markOperationExecuting({
    operationId,
    creditsDebited: debitRes.debited,
    walletSplit: debitRes.split,
    providerCode: mapping.providerCode,
    modelName,
  }).catch(() => {});

  return {
    allowed: true,
    operationId,
    referenceId: params.referenceId,
    cost,
    creditsDebited: debitRes.debited,
    balance: debitRes.wallet.totalBalance,
    required: cost,
    walletSplit: debitRes.split,
    isAdmin: false,
    moduleCode: mapping.moduleCode,
    capabilityCode: mapping.capabilityCode,
    providerCode: mapping.providerCode,
    modelName,
    quotaResult,
  };
}

export async function completeMonetizedAiExecution(params: {
  exec: BeginAiExecutionResult;
  model?: string;
  response?: any;
  promptTokens?: number;
  completionTokens?: number;
  imageCount?: number;
  metadata?: Record<string, any>;
}): Promise<void> {
  if (!params.exec?.operationId) return;
  const extracted = params.response ? extractGeminiUsageTokens(params.response) : { promptTokens: 0, completionTokens: 0 };
  const promptTokens = typeof params.promptTokens === 'number' ? params.promptTokens : extracted.promptTokens;
  const completionTokens = typeof params.completionTokens === 'number' ? params.completionTokens : extracted.completionTokens;
  const modelName = params.model || params.exec.modelName;

  const estimatedCostUsdMicros = estimateProviderCostUsdMicros({
    model: modelName,
    capabilityCode: params.exec.capabilityCode,
    promptTokens,
    completionTokens,
    imageCount: params.imageCount,
  });

  await markOperationSucceeded({
    operationId: params.exec.operationId,
    providerCode: params.exec.providerCode,
    modelName,
    creditsDebited: params.exec.creditsDebited,
    promptTokens,
    completionTokens,
    estimatedCostUsdMicros,
    metadata: params.metadata,
  }).catch((err) => {
    console.warn('[Monetization] markOperationSucceeded warning:', err?.message || err);
  });
}

export async function failMonetizedAiExecution(params: {
  userId: number;
  resource: string;
  operation: string;
  exec: BeginAiExecutionResult;
  error: unknown;
  uncertain: boolean;
}): Promise<{ refunded: number; status: 'pending_reconciliation' | 'refunded' | 'failed_certain' }> {
  const errMsg = String((params.error as any)?.message || params.error || 'AI execution failed').slice(0, 480);
  const errCode = String((params.error as any)?.code || (params.uncertain ? 'UNCERTAIN_TIMEOUT' : 'PROVIDER_FAILED')).slice(0, 96);

  if (params.uncertain) {
    // Uncertain timeout / network interruption: NEVER auto-refund blindly -> pending_reconciliation
    if (params.exec.operationId) {
      await markOperationPendingReconciliation({
        operationId: params.exec.operationId,
        errorCode: errCode,
        errorMessage: errMsg,
        providerCode: params.exec.providerCode,
        modelName: params.exec.modelName,
      }).catch(() => {});
    }
    await evaluateProviderAnomalyAutoSuspend(params.exec.providerCode).catch(() => {});
    return { refunded: 0, status: 'pending_reconciliation' };
  }

  let refundedAmount = 0;

  if (!params.exec.isAdmin && params.exec.creditsDebited > 0 && params.exec.operationId) {
    const refundRes = await refundWalletDebitByOperation({
      userId: params.userId,
      operationId: params.exec.operationId,
      reason: `certain_failure:${errCode}:${errMsg.slice(0, 140)}`,
      metadata: {
        operation: params.operation,
        referenceId: params.exec.referenceId,
      },
    }).catch(() => ({ success: false, refunded: 0, alreadyRefunded: false }));
    refundedAmount = Number(refundRes.refunded || 0);
  }

  if (!params.exec.isAdmin && params.resource) {
    await rollbackQuota(params.userId, params.resource, 1, {
      operation: params.operation,
      referenceId: params.exec.referenceId,
      reason: errMsg.slice(0, 180),
    }).catch(() => {});
  }

  if (params.exec.operationId) {
    await markOperationFailedCertain({
      operationId: params.exec.operationId,
      errorCode: errCode,
      errorMessage: errMsg,
      creditsRefunded: refundedAmount,
    }).catch(() => {});
  }

  await evaluateProviderAnomalyAutoSuspend(params.exec.providerCode).catch(() => {});

  return {
    refunded: refundedAmount,
    status: refundedAmount > 0 ? 'refunded' : 'failed_certain',
  };
}

/**
 * Non-blocking technical cost telemetry for free-by-policy Gemini helpers (e.g. Translate audio/TTS).
 * Always records `credits_debited = 0` and NEVER blocks or bills the user, so Margins Analytics
 * reflects 100% of real external Gemini API spend.
 */
export async function recordFreeAiTechnicalCost(params: {
  userId: number;
  moduleCode: string;
  capabilityCode: string;
  model: string;
  response?: any;
  promptTokens?: number;
  completionTokens?: number;
  fallbackEstimatedMicros?: number;
  metadata?: Record<string, any>;
}): Promise<void> {
  if (!params.userId || isNaN(params.userId) || params.userId <= 0) return;
  try {
    await ensureMonetizationDatabaseInitialized();
    const extracted = extractGeminiUsageTokens(params.response);
    const promptTokens =
      typeof params.promptTokens === 'number' ? params.promptTokens : extracted.promptTokens;
    const completionTokens =
      typeof params.completionTokens === 'number'
        ? params.completionTokens
        : extracted.completionTokens;
    const totalTokens = promptTokens + completionTokens;

    let estimatedCostUsdMicros = estimateProviderCostUsdMicros({
      model: params.model,
      capabilityCode: params.capabilityCode,
      promptTokens,
      completionTokens,
    });
    if (
      estimatedCostUsdMicros === 0 &&
      typeof params.fallbackEstimatedMicros === 'number' &&
      params.fallbackEstimatedMicros > 0
    ) {
      estimatedCostUsdMicros = Math.round(params.fallbackEstimatedMicros);
    }

    const opId = `free_ai_${crypto.randomUUID()}`;
    await pool.query(
      `INSERT INTO ai_operations (
        id, idempotency_key, user_id, module_code, capability_code, provider_code, model_name,
        status, credits_estimated, credits_debited, credits_refunded,
        prompt_tokens, completion_tokens, total_tokens, estimated_cost_usd_micros,
        expires_at, completed_at, metadata_json, created_at, updated_at
      ) VALUES (
        $1, $1, $2, $3, $4, 'gemini', $5,
        'succeeded', 0, 0, 0,
        $6, $7, $8, $9,
        NOW(), NOW(), $10::jsonb, NOW(), NOW()
      )`,
      [
        opId,
        params.userId,
        params.moduleCode,
        params.capabilityCode,
        params.model,
        promptTokens,
        completionTokens,
        totalTokens,
        estimatedCostUsdMicros,
        JSON.stringify({ freeByPolicy: true, ...(params.metadata || {}) }),
      ]
    );
  } catch (err: any) {
    console.warn('[Monetization] recordFreeAiTechnicalCost warning:', err?.message || err);
  }
}

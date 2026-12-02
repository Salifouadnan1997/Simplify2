/**
 * Simplify Studio Documentaire — AI Usage & Idempotent Billing Tracker
 *
 * Phase 1 Hardening:
 * - Pre-debits credits atomically BEFORE calling any external AI provider (`preDebitStudioAiCredits`).
 * - Never double-charges on provider failover (single stable `idempotencyRef`).
 * - Refunds ONLY on certain provider failures (`refundStudioAiCreditsOnCertainFailure`).
 * - Logs uncertain provider outcomes (timeouts / aborted network drops) with existing valid
 *   `usage_logs.status = 'failed'` and `metadata.reconciliationStatus = 'pending_reconciliation'`
 *   without inventing new DB columns or status values.
 */

import crypto from 'crypto';
import { db } from '../../../../src/db/index.ts';
import { usage_logs } from '../../../../src/db/schema.ts';
import {
  consumeApiCredits,
  getCurrentPeriod,
  isAdminIdentity,
  refundApiCredits,
} from '../../../../src/db/quota.ts';
import { logFinancialAnomaly } from '../../security/financialGuardrails.ts';
import {
  debitWalletCredits,
  refundWalletDebitByOperation,
} from '../../monetization/walletService.ts';
import type { WalletBucketSplit } from '../../monetization/types.ts';
import { recordStudioUsage } from '../studioDb.ts';
import type { StudioAiTaskType } from '../studioTypes.ts';

export interface UsageRecordingParams {
  ownerUserId: number;
  ownerEmail?: string;
  projectId: string | null;
  jobId: string | null;
  taskType: StudioAiTaskType;
  provider: string;
  model: string;
  promptTokens: number;
  completionTokens: number;
  estimatedCostUsd: number;
  creditsToCharge: number;
  idempotencyRef?: string;
  /** When credits were already atomically pre-debited before provider execution. */
  alreadyDebitedCredits?: number;
}

export interface StudioPreDebitResult {
  allowed: boolean;
  creditsDebited: number;
  balanceRemaining: number;
  walletSplit?: WalletBucketSplit;
  isAdmin: boolean;
  idempotencyRef: string;
  reason?: string;
}

export async function preDebitStudioAiCredits(params: {
  ownerUserId: number;
  ownerEmail?: string;
  projectId: string | null;
  jobId: string | null;
  taskType: StudioAiTaskType;
  creditsToCharge: number;
  idempotencyRef: string;
  operationId?: string | null;
  capabilityCode?: string;
  providerCode?: string | null;
}): Promise<StudioPreDebitResult> {
  const required = Math.max(0, Math.floor(Number(params.creditsToCharge || 0)));
  const isAdmin = Boolean(params.ownerEmail && isAdminIdentity(params.ownerEmail));

  if (isAdmin || required === 0) {
    return {
      allowed: true,
      creditsDebited: 0,
      balanceRemaining: isAdmin ? 999999 : 0,
      walletSplit: { bonus: 0, subscription: 0, purchased: 0 },
      isAdmin,
      idempotencyRef: params.idempotencyRef,
    };
  }

  // Phase 4: Use multi-bucket credit wallet (bonus -> subscription -> purchased) + atomic legacy mirror
  const effectiveOpId = params.operationId || `studio_op_${params.idempotencyRef}`;
  const capabilityCode =
    params.capabilityCode ||
    (params.taskType === 'planning'
      ? 'studio.plan_outline'
      : params.taskType === 'drafting'
        ? 'studio.generate_section'
        : 'studio.ai_action');

  const debit = await debitWalletCredits({
    userId: params.ownerUserId,
    amount: required,
    capabilityCode,
    operationId: effectiveOpId,
    idempotencyKey: `studio:${params.ownerUserId}:${params.idempotencyRef}`,
    providerCode: params.providerCode || null,
    metadata: {
      projectId: params.projectId,
      jobId: params.jobId,
      phase: 'pre_debit',
      taskType: params.taskType,
      idempotencyRef: params.idempotencyRef,
    },
  });

  if (!debit.allowed) {
    return {
      allowed: false,
      creditsDebited: 0,
      balanceRemaining: Number(debit.wallet?.totalBalance ?? 0),
      walletSplit: { bonus: 0, subscription: 0, purchased: 0 },
      isAdmin: false,
      idempotencyRef: params.idempotencyRef,
      reason:
        debit.reason ||
        `Crédits insuffisants : ${required} crédit(s) requis, ${Number(debit.wallet?.totalBalance ?? 0)} disponible(s).`,
    };
  }

  return {
    allowed: true,
    creditsDebited: Number(debit.debited || 0),
    balanceRemaining: Number(debit.wallet?.totalBalance ?? 0),
    walletSplit: debit.split,
    isAdmin: false,
    idempotencyRef: params.idempotencyRef,
  };
}

export async function refundStudioAiCreditsOnCertainFailure(params: {
  ownerUserId: number;
  ownerEmail?: string;
  projectId: string | null;
  jobId: string | null;
  taskType: StudioAiTaskType;
  creditsDebited: number;
  idempotencyRef: string;
  operationId?: string | null;
  errorCode: string;
  errorMessage: string;
}): Promise<boolean> {
  if (params.creditsDebited <= 0) return false;
  try {
    const effectiveOpId = params.operationId || `studio_op_${params.idempotencyRef}`;
    const walletRefund = await refundWalletDebitByOperation({
      userId: params.ownerUserId,
      operationId: effectiveOpId,
      reason: `Échec confirmé fournisseur (${params.errorCode}): ${params.errorMessage.slice(0, 180)}`,
      metadata: {
        projectId: params.projectId,
        jobId: params.jobId,
        taskType: params.taskType,
        idempotencyRef: params.idempotencyRef,
      },
    });
    if (walletRefund.success) {
      return true;
    }

    // Legacy fallback if debit happened prior to Phase 4 wallet ledger
    const res = await refundApiCredits(
      params.ownerUserId,
      params.creditsDebited,
      `studio_documentaire_${params.taskType}`,
      {
        referenceId: params.idempotencyRef,
        reason: `Échec confirmé fournisseur (${params.errorCode}): ${params.errorMessage.slice(0, 180)}`,
      }
    );
    return Boolean(res?.success);
  } catch (err: any) {
    logFinancialAnomaly({
      category: 'billing_anomaly',
      service: 'studio_documentaire_refund',
      userId: params.ownerUserId,
      referenceId: params.idempotencyRef,
      details: {
        error: err?.message || String(err),
        creditsDebited: params.creditsDebited,
        errorCode: params.errorCode,
      },
    });
    return false;
  }
}

export async function logStudioAiPendingReconciliation(params: {
  ownerUserId: number;
  ownerEmail?: string;
  projectId: string | null;
  jobId: string | null;
  taskType: StudioAiTaskType;
  provider: string;
  creditsDebited: number;
  idempotencyRef: string;
  errorCode: string;
  errorMessage: string;
}): Promise<void> {
  logFinancialAnomaly({
    category: 'pending_reconciliation',
    service: 'studio_documentaire_ai',
    userId: params.ownerUserId,
    referenceId: params.idempotencyRef,
    details: {
      projectId: params.projectId,
      jobId: params.jobId,
      taskType: params.taskType,
      provider: params.provider,
      creditsDebited: params.creditsDebited,
      errorCode: params.errorCode,
      errorMessage: params.errorMessage.slice(0, 240),
      autoRefunded: false,
    },
  });

  try {
    const { period } = await getCurrentPeriod(params.ownerUserId);
    await db.insert(usage_logs).values({
      userId: params.ownerUserId,
      subscriptionId: period?.subscriptionId ?? null,
      periodId: period.id,
      resource: 'ai_generations',
      operation: `studio_documentaire_${params.taskType}`,
      feature: `studio_documentaire_${params.taskType}`,
      quantity: 1,
      creditsUsed: params.creditsDebited,
      // Uses existing valid usage_logs status ('failed'); marks reconciliation state inside metadata JSONB.
      status: 'failed',
      metadata: {
        reconciliationStatus: 'pending_reconciliation',
        referenceId: params.idempotencyRef,
        projectId: params.projectId,
        jobId: params.jobId,
        provider: params.provider,
        errorCode: params.errorCode,
        errorMessage: params.errorMessage.slice(0, 240),
        autoRefunded: false,
      },
    });
  } catch (err: any) {
    console.warn(
      '[StudioUsageTracker] Failed to persist pending_reconciliation usage_log:',
      err?.message || err
    );
  }
}

export async function recordAiCallUsageAndBilling(
  params: UsageRecordingParams
): Promise<{ creditsCharged: number; idempotencyRef: string }> {
  const idempotencyRef =
    params.idempotencyRef ||
    `studio_${params.projectId || 'nop'}_${params.taskType}_${crypto.randomBytes(6).toString('hex')}`;

  const totalTokens = Math.max(0, params.promptTokens + params.completionTokens);
  let actualCreditsCharged =
    typeof params.alreadyDebitedCredits === 'number' ? Math.max(0, params.alreadyDebitedCredits) : 0;

  // Backward-compatible path if caller did not pre-debit beforehand
  if (typeof params.alreadyDebitedCredits !== 'number') {
    const isAdmin = Boolean(params.ownerEmail && isAdminIdentity(params.ownerEmail));
    if (!isAdmin && params.creditsToCharge > 0) {
      const pre = await preDebitStudioAiCredits({
        ownerUserId: params.ownerUserId,
        ownerEmail: params.ownerEmail,
        projectId: params.projectId,
        jobId: params.jobId,
        taskType: params.taskType,
        creditsToCharge: params.creditsToCharge,
        idempotencyRef,
      });
      if (pre.allowed) {
        actualCreditsCharged = pre.creditsDebited;
      }
    }
  }

  try {
    await recordStudioUsage({
      projectId: params.projectId,
      ownerUserId: params.ownerUserId,
      jobId: params.jobId,
      taskType: params.taskType,
      provider: params.provider,
      model: params.model,
      promptTokens: params.promptTokens,
      completionTokens: params.completionTokens,
      totalTokens,
      estimatedCostUsd: params.estimatedCostUsd,
      creditsCharged: actualCreditsCharged,
      idempotencyRef,
    });
  } catch (err) {
    console.warn('[StudioUsageTracker] Usage log warning:', (err as any)?.message || err);
  }

  return { creditsCharged: actualCreditsCharged, idempotencyRef };
}

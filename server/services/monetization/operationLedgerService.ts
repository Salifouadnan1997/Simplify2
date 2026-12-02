/**
 * Simplify — Phase 2 Persistent AI Operations & Multi-Instance Idempotency Service
 *
 * Persists AI / external provider operation locks and lifecycle in PostgreSQL (`ai_operations`)
 * so provider execution idempotency and uncertain-timeout reconciliation survive restarts
 * and multi-instance horizontal scaling.
 */

import crypto from 'crypto';
import { pool } from '../../../src/db/index.ts';
import { logFinancialAnomaly } from '../security/financialGuardrails.ts';
import { ensureMonetizationDatabaseInitialized } from './catalogSeed.ts';
import type {
  AiOperationStatus,
  PersistentOperationRecord,
  ReconciliationSummary,
  WalletBucketSplit,
} from './types.ts';

export const MONETIZATION_INSTANCE_ID = `mon-${process.env.K_REVISION || 'local'}-${process.pid}-${crypto
  .randomBytes(3)
  .toString('hex')}`;

function mapOperationRow(row: any): PersistentOperationRecord {
  const split = row.wallet_split_json && typeof row.wallet_split_json === 'object' ? row.wallet_split_json : {};
  return {
    id: String(row.id),
    idempotencyKey: String(row.idempotency_key),
    userId: Number(row.user_id),
    moduleCode: String(row.module_code || 'ai_assistant'),
    capabilityCode: String(row.capability_code),
    providerCode: row.provider_code || null,
    modelName: row.model_name || null,
    status: row.status as AiOperationStatus,
    creditsEstimated: Number(row.credits_estimated || 0),
    creditsDebited: Number(row.credits_debited || 0),
    creditsRefunded: Number(row.credits_refunded || 0),
    walletSplit: {
      bonus: Number(split.bonus || 0),
      subscription: Number(split.subscription || 0),
      purchased: Number(split.purchased || 0),
    },
    promptTokens: Number(row.prompt_tokens || 0),
    completionTokens: Number(row.completion_tokens || 0),
    totalTokens: Number(row.total_tokens || 0),
    estimatedCostUsdMicros: Number(row.estimated_cost_usd_micros || 0),
    errorCode: row.error_code || null,
    errorMessage: row.error_message || null,
    instanceId: row.instance_id || null,
    lockedAt: row.locked_at ? new Date(row.locked_at).toISOString() : null,
    expiresAt: new Date(row.expires_at).toISOString(),
    completedAt: row.completed_at ? new Date(row.completed_at).toISOString() : null,
    reconciledAt: row.reconciled_at ? new Date(row.reconciled_at).toISOString() : null,
  };
}

export async function acquirePersistentOperationLock(params: {
  idempotencyKey: string;
  userId: number;
  moduleCode: string;
  capabilityCode: string;
  providerCode?: string | null;
  modelName?: string | null;
  creditsEstimated?: number;
  lockTtlMs?: number;
  metadata?: Record<string, any>;
}): Promise<{
  acquired: boolean;
  operation: PersistentOperationRecord;
  reason?: 'ALREADY_LOCKED' | 'ALREADY_SUCCEEDED' | 'PENDING_RECONCILIATION';
}> {
  await ensureMonetizationDatabaseInitialized();
  const id = `op_${crypto.randomUUID().replace(/-/g, '').slice(0, 22)}`;
  const ttlMs = Math.max(15_000, Math.min(15 * 60_000, Number(params.lockTtlMs || 5 * 60_000)));
  const expiresAt = new Date(Date.now() + ttlMs);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Attempt atomic insert first
    const insertRes = await client.query(
      `INSERT INTO ai_operations (
        id, idempotency_key, user_id, module_code, capability_code,
        provider_code, model_name, status, credits_estimated,
        instance_id, locked_at, expires_at, metadata_json, created_at, updated_at
      ) VALUES (
        $1, $2, $3, $4, $5,
        $6, $7, 'locked', $8,
        $9, NOW(), $10, $11::jsonb, NOW(), NOW()
      )
      ON CONFLICT (idempotency_key) DO NOTHING
      RETURNING *`,
      [
        id,
        params.idempotencyKey,
        params.userId,
        params.moduleCode,
        params.capabilityCode,
        params.providerCode || null,
        params.modelName || null,
        Math.max(0, Math.floor(Number(params.creditsEstimated || 0))),
        MONETIZATION_INSTANCE_ID,
        expiresAt.toISOString(),
        JSON.stringify(params.metadata || {}),
      ]
    );

    if (insertRes.rows.length > 0) {
      await client.query('COMMIT');
      return {
        acquired: true,
        operation: mapOperationRow(insertRes.rows[0]),
      };
    }

    // Conflict: lock the existing row FOR UPDATE to inspect its state deterministically
    const existingRes = await client.query(
      `SELECT * FROM ai_operations WHERE idempotency_key = $1 FOR UPDATE`,
      [params.idempotencyKey]
    );
    const existing = existingRes.rows[0];
    const status = String(existing.status) as AiOperationStatus;

    if (status === 'succeeded' || status === 'reconciled') {
      await client.query('COMMIT');
      return {
        acquired: false,
        operation: mapOperationRow(existing),
        reason: 'ALREADY_SUCCEEDED',
      };
    }

    if (status === 'pending_reconciliation') {
      await client.query('COMMIT');
      return {
        acquired: false,
        operation: mapOperationRow(existing),
        reason: 'PENDING_RECONCILIATION',
      };
    }

    // Only allow safe takeover if the previous operation explicitly failed with certainty
    // (never auto-re-run an uncertain executing lock that may have already called the provider!)
    if (status === 'failed_certain' || status === 'refunded') {
      const reacquired = await client.query(
        `UPDATE ai_operations
         SET status = 'locked',
             provider_code = COALESCE($2, provider_code),
             model_name = COALESCE($3, model_name),
             instance_id = $4,
             locked_at = NOW(),
             expires_at = $5,
             error_code = NULL,
             error_message = NULL,
             updated_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [
          existing.id,
          params.providerCode || null,
          params.modelName || null,
          MONETIZATION_INSTANCE_ID,
          expiresAt.toISOString(),
        ]
      );
      await client.query('COMMIT');
      return {
        acquired: true,
        operation: mapOperationRow(reacquired.rows[0]),
      };
    }

    // If locked/executing and expired, mark pending_reconciliation so we never blindly double-call provider
    if (new Date(existing.expires_at).getTime() < Date.now()) {
      const staleUpdated = await client.query(
        `UPDATE ai_operations
         SET status = 'pending_reconciliation',
             error_code = COALESCE(error_code, 'LOCK_EXPIRED_UNCERTAIN'),
             error_message = COALESCE(error_message, 'Verrou d’opération expiré avant confirmation fournisseur.'),
             updated_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [existing.id]
      );
      await client.query('COMMIT');
      return {
        acquired: false,
        operation: mapOperationRow(staleUpdated.rows[0]),
        reason: 'PENDING_RECONCILIATION',
      };
    }

    await client.query('COMMIT');
    return {
      acquired: false,
      operation: mapOperationRow(existing),
      reason: 'ALREADY_LOCKED',
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function markOperationExecuting(params: {
  operationId: string;
  creditsDebited?: number;
  walletSplit?: WalletBucketSplit;
  providerCode?: string | null;
  modelName?: string | null;
}): Promise<void> {
  await ensureMonetizationDatabaseInitialized();
  await pool.query(
    `UPDATE ai_operations
     SET status = 'executing',
         credits_debited = GREATEST(credits_debited, $2),
         wallet_split_json = CASE WHEN $3::jsonb <> '{}'::jsonb THEN $3::jsonb ELSE wallet_split_json END,
         provider_code = COALESCE($4, provider_code),
         model_name = COALESCE($5, model_name),
         updated_at = NOW()
     WHERE id = $1`,
    [
      params.operationId,
      Math.max(0, Math.floor(Number(params.creditsDebited || 0))),
      JSON.stringify(params.walletSplit || {}),
      params.providerCode || null,
      params.modelName || null,
    ]
  );
}

export async function markOperationSucceeded(params: {
  operationId: string;
  providerCode?: string | null;
  modelName?: string | null;
  creditsDebited?: number;
  promptTokens?: number;
  completionTokens?: number;
  estimatedCostUsdMicros?: number;
  metadata?: Record<string, any>;
}): Promise<void> {
  await ensureMonetizationDatabaseInitialized();
  const promptTokens = Math.max(0, Math.floor(Number(params.promptTokens || 0)));
  const completionTokens = Math.max(0, Math.floor(Number(params.completionTokens || 0)));
  await pool.query(
    `UPDATE ai_operations
     SET status = 'succeeded',
         provider_code = COALESCE($2, provider_code),
         model_name = COALESCE($3, model_name),
         credits_debited = GREATEST(credits_debited, $4),
         prompt_tokens = $5,
         completion_tokens = $6,
         total_tokens = $7,
         estimated_cost_usd_micros = $8,
         completed_at = NOW(),
         metadata_json = metadata_json || $9::jsonb,
         updated_at = NOW()
     WHERE id = $1`,
    [
      params.operationId,
      params.providerCode || null,
      params.modelName || null,
      Math.max(0, Math.floor(Number(params.creditsDebited || 0))),
      promptTokens,
      completionTokens,
      promptTokens + completionTokens,
      Math.max(0, Math.floor(Number(params.estimatedCostUsdMicros || 0))),
      JSON.stringify(params.metadata || {}),
    ]
  );
}

export async function markOperationFailedCertain(params: {
  operationId: string;
  errorCode: string;
  errorMessage: string;
  creditsRefunded?: number;
}): Promise<void> {
  await ensureMonetizationDatabaseInitialized();
  const refunded = Math.max(0, Math.floor(Number(params.creditsRefunded || 0)));
  const nextStatus: AiOperationStatus = refunded > 0 ? 'refunded' : 'failed_certain';
  await pool.query(
    `UPDATE ai_operations
     SET status = $2,
         credits_refunded = GREATEST(credits_refunded, $3),
         error_code = $4,
         error_message = $5,
         completed_at = NOW(),
         updated_at = NOW()
     WHERE id = $1`,
    [
      params.operationId,
      nextStatus,
      refunded,
      String(params.errorCode || 'PROVIDER_FAILED').slice(0, 100),
      String(params.errorMessage || 'Provider execution failed').slice(0, 500),
    ]
  );
}

export async function markOperationPendingReconciliation(params: {
  operationId: string;
  errorCode: string;
  errorMessage: string;
  providerCode?: string | null;
  modelName?: string | null;
}): Promise<void> {
  await ensureMonetizationDatabaseInitialized();
  await pool.query(
    `UPDATE ai_operations
     SET status = 'pending_reconciliation',
         provider_code = COALESCE($2, provider_code),
         model_name = COALESCE($3, model_name),
         error_code = $4,
         error_message = $5,
         updated_at = NOW()
     WHERE id = $1`,
    [
      params.operationId,
      params.providerCode || null,
      params.modelName || null,
      String(params.errorCode || 'UNCERTAIN_PROVIDER_OUTCOME').slice(0, 100),
      String(params.errorMessage || 'Timeout ou interruption réseau incertaine').slice(0, 500),
    ]
  );

  logFinancialAnomaly({
    category: 'billing_anomaly',
    service: 'operationLedgerService',
    referenceId: params.operationId,
    details: {
      status: 'pending_reconciliation',
      errorCode: params.errorCode,
      providerCode: params.providerCode || null,
    },
  });
}

/**
 * Transitions stale expired `locked`/`executing` operations into `pending_reconciliation`
 * without blindly refunding uncertain provider outcomes.
 */
export async function reconcileStaleOperations(): Promise<ReconciliationSummary> {
  await ensureMonetizationDatabaseInitialized();
  const updated = await pool.query(
    `UPDATE ai_operations
     SET status = 'pending_reconciliation',
         error_code = COALESCE(error_code, 'STALE_LOCK_EXPIRED'),
         error_message = COALESCE(error_message, 'Opération expirée sans confirmation finale du fournisseur.'),
         updated_at = NOW()
     WHERE status IN ('locked', 'executing')
       AND expires_at < NOW()
     RETURNING id`
  );

  const countRes = await pool.query(
    `SELECT COUNT(*)::int AS cnt FROM ai_operations WHERE status = 'pending_reconciliation'`
  );

  const markedOperationIds = updated.rows.map((r: any) => String(r.id));
  if (markedOperationIds.length > 0) {
    logFinancialAnomaly({
      category: 'billing_anomaly',
      service: 'reconcileStaleOperations',
      details: {
        expiredLocksMarked: markedOperationIds.length,
        operationIds: markedOperationIds.slice(0, 20),
      },
    });
  }

  return {
    scannedAt: new Date().toISOString(),
    expiredLocksMarked: markedOperationIds.length,
    pendingReconciliationCount: Number(countRes.rows[0]?.cnt || 0),
    markedOperationIds,
  };
}

export async function listPendingReconciliationOperations(limit = 50): Promise<PersistentOperationRecord[]> {
  await ensureMonetizationDatabaseInitialized();
  const safeLimit = Math.min(200, Math.max(1, Math.floor(limit || 50)));
  const res = await pool.query(
    `SELECT * FROM ai_operations
     WHERE status = 'pending_reconciliation'
     ORDER BY updated_at DESC
     LIMIT $1`,
    [safeLimit]
  );
  return res.rows.map(mapOperationRow);
}

export async function resolvePendingReconciliationOperation(params: {
  operationId: string;
  action: 'mark_reconciled' | 'refund_and_reconcile';
  adminUserId: number;
  adminEmail: string;
  note?: string;
}): Promise<{
  success: boolean;
  operation?: PersistentOperationRecord;
  refunded?: number;
  alreadyRefunded?: boolean;
  error?: string;
}> {
  await ensureMonetizationDatabaseInitialized();
  const operationId = String(params.operationId || '').trim();
  if (!operationId || operationId.length > 80) {
    return { success: false, error: 'INVALID_OPERATION_ID' };
  }

  const client = await pool.connect();
  let lockedRow: any = null;
  try {
    await client.query('BEGIN');
    const existingRes = await client.query(
      `SELECT * FROM ai_operations WHERE id = $1 FOR UPDATE`,
      [operationId]
    );
    if (existingRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return { success: false, error: 'OPERATION_NOT_FOUND' };
    }

    lockedRow = existingRes.rows[0];
    if (String(lockedRow.status) !== 'pending_reconciliation') {
      await client.query('ROLLBACK');
      return {
        success: false,
        operation: mapOperationRow(lockedRow),
        error: 'OPERATION_NOT_PENDING_RECONCILIATION',
      };
    }

    if (params.action === 'mark_reconciled') {
      const updated = await client.query(
        `UPDATE ai_operations
         SET status = 'reconciled',
             reconciled_at = NOW(),
             metadata_json = metadata_json || $2::jsonb,
             updated_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [
          operationId,
          JSON.stringify({
            reconciliationResolution: {
              action: 'mark_reconciled',
              adminUserId: params.adminUserId,
              adminEmail: params.adminEmail,
              note: String(params.note || '').trim().slice(0, 300),
              resolvedAt: new Date().toISOString(),
            },
          }),
        ]
      );
      await client.query('COMMIT');
      return {
        success: true,
        operation: mapOperationRow(updated.rows[0]),
        refunded: 0,
        alreadyRefunded: false,
      };
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }

  // Action = 'refund_and_reconcile': run idempotent exact-bucket wallet refund first
  const { refundWalletDebitByOperation } = await import('./walletService.ts');
  const refundRes = await refundWalletDebitByOperation({
    userId: Number(lockedRow.user_id),
    operationId,
    reason: `admin_reconciliation:${String(params.note || 'uncertain_timeout_refund').trim().slice(0, 180)}`,
    metadata: {
      adminUserId: params.adminUserId,
      adminEmail: params.adminEmail,
    },
  });

  const updated = await pool.query(
    `UPDATE ai_operations
     SET status = 'reconciled',
         credits_refunded = GREATEST(credits_refunded, $2),
         reconciled_at = NOW(),
         metadata_json = metadata_json || $3::jsonb,
         updated_at = NOW()
     WHERE id = $1 AND status = 'pending_reconciliation'
     RETURNING *`,
    [
      operationId,
      Math.max(0, Math.floor(Number(refundRes.refunded || 0))),
      JSON.stringify({
        reconciliationResolution: {
          action: 'refund_and_reconcile',
          adminUserId: params.adminUserId,
          adminEmail: params.adminEmail,
          note: String(params.note || '').trim().slice(0, 300),
          refunded: refundRes.refunded,
          refundReason: refundRes.reason || null,
          resolvedAt: new Date().toISOString(),
        },
      }),
    ]
  );

  const finalRow =
    updated.rows[0] ||
    (await pool.query(`SELECT * FROM ai_operations WHERE id = $1 LIMIT 1`, [operationId])).rows[0];

  return {
    success: true,
    operation: mapOperationRow(finalRow),
    refunded: refundRes.refunded,
    alreadyRefunded: refundRes.alreadyRefunded,
  };
}

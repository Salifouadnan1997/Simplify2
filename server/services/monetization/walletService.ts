/**
 * Simplify — Phase 2 Multi-Bucket Credit Wallet & Immutable Ledger Service
 *
 * Separates user credits into 3 independent buckets:
 *   1. `bonus`        — One-time welcome bonus (e.g. 25 credits) or promotional grant
 *   2. `subscription` — Monthly subscription credits (subject to cycle renewal/expiry)
 *   3. `purchased`    — Independent PAYG credit packs (NEVER tied to subscription, never expire)
 *
 * Consumption priority (user-favorable):
 *   `bonus` -> `subscription` -> `purchased`
 *
 * Backward compatibility:
 *   - Lazily and non-destructively synchronizes existing `api_credits.balance` into
 *     `credit_wallets.purchased_balance` on first access so zero existing credits are ever lost.
 *   - Atomically mirrors mutations to legacy `api_credits` & `api_credit_transactions` inside
 *     the same PostgreSQL transaction under `pg_advisory_xact_lock(userId)`.
 */

import { pool } from '../../../src/db/index.ts';
import { ensureMonetizationDatabaseInitialized } from './catalogSeed.ts';
import type { CreditWalletSnapshot, WalletBucket, WalletBucketSplit } from './types.ts';

function toWalletSnapshot(row: any): CreditWalletSnapshot {
  const bonusBalance = Math.max(0, Number(row.bonus_balance || 0));
  const subscriptionBalance = Math.max(0, Number(row.subscription_balance || 0));
  const purchasedBalance = Math.max(0, Number(row.purchased_balance || 0));
  return {
    userId: Number(row.user_id),
    bonusBalance,
    subscriptionBalance,
    purchasedBalance,
    totalBalance: bonusBalance + subscriptionBalance + purchasedBalance,
    subscriptionExpiresAt: row.subscription_expires_at ? new Date(row.subscription_expires_at).toISOString() : null,
    welcomeBonusClaimedAt: row.welcome_bonus_claimed_at ? new Date(row.welcome_bonus_claimed_at).toISOString() : null,
    totalGranted: Math.max(0, Number(row.total_granted || 0)),
    totalConsumed: Math.max(0, Number(row.total_consumed || 0)),
    totalRefunded: Math.max(0, Number(row.total_refunded || 0)),
  };
}

/**
 * Ensures `credit_wallets` row exists inside an open locked transaction,
 * synchronizing any pre-existing `api_credits.balance` non-destructively.
 */
async function ensureWalletLocked(client: any, userId: number): Promise<any> {
  // Always read legacy balance so if legacy code added/debited credits directly,
  // we detect drift safely without losing credits.
  const legacyRes = await client.query(
    `SELECT balance, total_earned, total_used FROM api_credits WHERE user_id = $1 LIMIT 1`,
    [userId]
  );
  const legacyBalance = Math.max(0, Number(legacyRes.rows[0]?.balance || 0));

  let walletRes = await client.query(
    `SELECT * FROM credit_wallets WHERE user_id = $1 LIMIT 1`,
    [userId]
  );

  if (walletRes.rows.length === 0) {
    const inserted = await client.query(
      `INSERT INTO credit_wallets (
        user_id, bonus_balance, subscription_balance, purchased_balance,
        total_granted, total_consumed, total_refunded, legacy_synced_at, created_at, updated_at
      ) VALUES ($1, 0, 0, $2, $2, 0, 0, NOW(), NOW(), NOW())
      ON CONFLICT (user_id) DO NOTHING
      RETURNING *`,
      [userId, legacyBalance]
    );
    walletRes = inserted.rows.length
      ? inserted
      : await client.query(`SELECT * FROM credit_wallets WHERE user_id = $1 LIMIT 1`, [userId]);

    if (legacyBalance > 0 && inserted.rows.length > 0) {
      await client.query(
        `INSERT INTO credit_ledger_entries (
          user_id, bucket, entry_type, amount_delta, balance_after_bucket, total_balance_after,
          reference_id, idempotency_key, metadata_json, created_at
        ) VALUES ($1, 'purchased', 'legacy_sync', $2, $2, $2, $3, $4, $5::jsonb, NOW())
        ON CONFLICT (idempotency_key) DO NOTHING`,
        [
          userId,
          legacyBalance,
          `legacy_init_${userId}`,
          `legacy_init_${userId}`,
          JSON.stringify({ source: 'api_credits', note: 'Initial non-destructive sync from legacy balance' }),
        ]
      );
    }
  }

  let wallet = walletRes.rows[0];

  // Auto-expire subscription bucket if past subscription_expires_at
  if (
    Number(wallet.subscription_balance || 0) > 0 &&
    wallet.subscription_expires_at &&
    new Date(wallet.subscription_expires_at).getTime() < Date.now()
  ) {
    const expiredAmount = Number(wallet.subscription_balance);
    const updated = await client.query(
      `UPDATE credit_wallets
       SET subscription_balance = 0, updated_at = NOW()
       WHERE user_id = $1
       RETURNING *`,
      [userId]
    );
    wallet = updated.rows[0];
    const newTotal =
      Number(wallet.bonus_balance) + Number(wallet.subscription_balance) + Number(wallet.purchased_balance);

    await client.query(
      `INSERT INTO credit_ledger_entries (
        user_id, bucket, entry_type, amount_delta, balance_after_bucket, total_balance_after,
        reference_id, metadata_json, created_at
      ) VALUES ($1, 'subscription', 'expire', $2, 0, $3, $4, $5::jsonb, NOW())`,
      [
        userId,
        -expiredAmount,
        newTotal,
        `sub_expire_${userId}_${Date.now()}`,
        JSON.stringify({ expiredAt: wallet.subscription_expires_at }),
      ]
    );

    // Sync legacy api_credits balance downward only for expired subscription credits
    await syncLegacyBalanceMirror(client, userId, newTotal);
  }

  // Reconcile if legacy api_credits was modified externally by Phase-1 legacy routes
  const currentTotal =
    Number(wallet.bonus_balance) + Number(wallet.subscription_balance) + Number(wallet.purchased_balance);
  if (legacyRes.rows.length > 0 && legacyBalance !== currentTotal) {
    const delta = legacyBalance - currentTotal;
    if (delta > 0) {
      const updated = await client.query(
        `UPDATE credit_wallets
         SET purchased_balance = purchased_balance + $2,
             total_granted = total_granted + $2,
             legacy_synced_at = NOW(),
             updated_at = NOW()
         WHERE user_id = $1
         RETURNING *`,
        [userId, delta]
      );
      wallet = updated.rows[0];
      await client.query(
        `INSERT INTO credit_ledger_entries (
          user_id, bucket, entry_type, amount_delta, balance_after_bucket, total_balance_after,
          reference_id, metadata_json, created_at
        ) VALUES ($1, 'purchased', 'legacy_sync', $2, $3, $4, $5, $6::jsonb, NOW())`,
        [
          userId,
          delta,
          Number(wallet.purchased_balance),
          legacyBalance,
          `legacy_sync_up_${userId}_${Date.now()}`,
          JSON.stringify({ reason: 'Synced positive delta from legacy api_credits' }),
        ]
      );
    } else if (delta < 0) {
      // Legacy route debited directly: reduce buckets in standard priority order without going negative
      const toDeduct = Math.abs(delta);
      const split = computeBucketSplit(
        {
          bonus: Number(wallet.bonus_balance),
          subscription: Number(wallet.subscription_balance),
          purchased: Number(wallet.purchased_balance),
        },
        toDeduct
      );
      const updated = await client.query(
        `UPDATE credit_wallets
         SET bonus_balance = bonus_balance - $2,
             subscription_balance = subscription_balance - $3,
             purchased_balance = purchased_balance - $4,
             total_consumed = total_consumed + $5,
             legacy_synced_at = NOW(),
             updated_at = NOW()
         WHERE user_id = $1
         RETURNING *`,
        [userId, split.bonus, split.subscription, split.purchased, toDeduct]
      );
      wallet = updated.rows[0];
      await client.query(
        `INSERT INTO credit_ledger_entries (
          user_id, bucket, entry_type, amount_delta, balance_after_bucket, total_balance_after,
          reference_id, metadata_json, created_at
        ) VALUES ($1, 'purchased', 'legacy_sync', $2, $3, $4, $5, $6::jsonb, NOW())`,
        [
          userId,
          -toDeduct,
          Number(wallet.purchased_balance),
          legacyBalance,
          `legacy_sync_down_${userId}_${Date.now()}`,
          JSON.stringify({ reason: 'Synced debit delta from legacy api_credits', split }),
        ]
      );
    }
  }

  return wallet;
}

async function syncLegacyBalanceMirror(client: any, userId: number, targetTotalBalance: number): Promise<void> {
  const safeTotal = Math.max(0, Math.floor(targetTotalBalance));
  await client.query(
    `INSERT INTO api_credits (user_id, balance, total_earned, total_used, created_at, updated_at)
     VALUES ($1, $2, $2, 0, NOW(), NOW())
     ON CONFLICT (user_id) DO UPDATE SET
       balance = $2,
       updated_at = NOW()`,
    [userId, safeTotal]
  );
}

export function computeBucketSplit(
  available: { bonus: number; subscription: number; purchased: number },
  amount: number
): WalletBucketSplit {
  let remaining = Math.max(0, Math.floor(amount));
  const fromBonus = Math.min(Math.max(0, available.bonus), remaining);
  remaining -= fromBonus;

  const fromSubscription = Math.min(Math.max(0, available.subscription), remaining);
  remaining -= fromSubscription;

  const fromPurchased = Math.min(Math.max(0, available.purchased), remaining);
  remaining -= fromPurchased;

  return {
    bonus: fromBonus,
    subscription: fromSubscription,
    purchased: fromPurchased,
  };
}

export async function getCreditWallet(userId: number): Promise<CreditWalletSnapshot> {
  await ensureMonetizationDatabaseInitialized();
  if (!userId || isNaN(userId)) {
    return {
      userId: 0,
      bonusBalance: 0,
      subscriptionBalance: 0,
      purchasedBalance: 0,
      totalBalance: 0,
      subscriptionExpiresAt: null,
      welcomeBonusClaimedAt: null,
      totalGranted: 0,
      totalConsumed: 0,
      totalRefunded: 0,
    };
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SELECT pg_advisory_xact_lock($1)`, [userId]);
    const wallet = await ensureWalletLocked(client, userId);
    await client.query('COMMIT');
    return toWalletSnapshot(wallet);
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function grantWalletCredits(params: {
  userId: number;
  bucket: WalletBucket;
  amount: number;
  idempotencyKey: string;
  referenceId?: string;
  paymentId?: number | null;
  capabilityCode?: string | null;
  subscriptionExpiresAt?: Date | null;
  markWelcomeBonusClaimed?: boolean;
  metadata?: Record<string, any>;
}): Promise<{
  success: boolean;
  alreadyProcessed: boolean;
  wallet: CreditWalletSnapshot;
  granted: number;
}> {
  await ensureMonetizationDatabaseInitialized();
  const amount = Math.floor(Number(params.amount || 0));
  if (!params.userId || amount <= 0 || !params.idempotencyKey) {
    throw new Error('INVALID_WALLET_GRANT_PARAMS');
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SELECT pg_advisory_xact_lock($1)`, [params.userId]);

    const walletBefore = await ensureWalletLocked(client, params.userId);

    // Idempotency check on ledger
    const existing = await client.query(
      `SELECT id FROM credit_ledger_entries WHERE idempotency_key = $1 LIMIT 1`,
      [params.idempotencyKey]
    );
    if (existing.rows.length > 0) {
      await client.query('COMMIT');
      return {
        success: true,
        alreadyProcessed: true,
        wallet: toWalletSnapshot(walletBefore),
        granted: 0,
      };
    }

    // One-time welcome bonus enforcement
    if (params.markWelcomeBonusClaimed && walletBefore.welcome_bonus_claimed_at) {
      await client.query('COMMIT');
      return {
        success: true,
        alreadyProcessed: true,
        wallet: toWalletSnapshot(walletBefore),
        granted: 0,
      };
    }

    let updateSql = '';
    const values: any[] = [params.userId, amount];
    if (params.bucket === 'bonus') {
      updateSql = params.markWelcomeBonusClaimed
        ? `UPDATE credit_wallets
           SET bonus_balance = bonus_balance + $2,
               welcome_bonus_claimed_at = COALESCE(welcome_bonus_claimed_at, NOW()),
               total_granted = total_granted + $2,
               updated_at = NOW()
           WHERE user_id = $1 RETURNING *`
        : `UPDATE credit_wallets
           SET bonus_balance = bonus_balance + $2,
               total_granted = total_granted + $2,
               updated_at = NOW()
           WHERE user_id = $1 RETURNING *`;
    } else if (params.bucket === 'subscription') {
      values.push(params.subscriptionExpiresAt ? params.subscriptionExpiresAt.toISOString() : null);
      updateSql = `UPDATE credit_wallets
         SET subscription_balance = subscription_balance + $2,
             subscription_expires_at = COALESCE($3::timestamptz, subscription_expires_at),
             total_granted = total_granted + $2,
             updated_at = NOW()
         WHERE user_id = $1 RETURNING *`;
    } else {
      updateSql = `UPDATE credit_wallets
         SET purchased_balance = purchased_balance + $2,
             total_granted = total_granted + $2,
             updated_at = NOW()
         WHERE user_id = $1 RETURNING *`;
    }

    const updatedRes = await client.query(updateSql, values);
    const walletAfter = updatedRes.rows[0];
    const snapAfter = toWalletSnapshot(walletAfter);
    const bucketAfter =
      params.bucket === 'bonus'
        ? snapAfter.bonusBalance
        : params.bucket === 'subscription'
          ? snapAfter.subscriptionBalance
          : snapAfter.purchasedBalance;

    await client.query(
      `INSERT INTO credit_ledger_entries (
        user_id, bucket, entry_type, amount_delta, balance_after_bucket, total_balance_after,
        capability_code, reference_id, payment_id, idempotency_key, metadata_json, created_at
      ) VALUES ($1, $2, 'grant', $3, $4, $5, $6, $7, $8, $9, $10::jsonb, NOW())`,
      [
        params.userId,
        params.bucket,
        amount,
        bucketAfter,
        snapAfter.totalBalance,
        params.capabilityCode || null,
        params.referenceId || params.idempotencyKey,
        params.paymentId || null,
        params.idempotencyKey,
        JSON.stringify(params.metadata || {}),
      ]
    );

    // Mirror to legacy api_credits + api_credit_transactions
    const totalBefore = toWalletSnapshot(walletBefore).totalBalance;
    await syncLegacyBalanceMirror(client, params.userId, snapAfter.totalBalance);
    const legacyTxType =
      params.bucket === 'purchased'
        ? 'purchase'
        : params.bucket === 'subscription'
          ? 'plan_allocation'
          : 'bonus';
    await client.query(
      `INSERT INTO api_credit_transactions (
        user_id, type, amount, balance_before, balance_after, operation, reference_id, metadata, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, NOW())`,
      [
        params.userId,
        legacyTxType,
        amount,
        totalBefore,
        snapAfter.totalBalance,
        `wallet_grant_${params.bucket}`,
        params.referenceId || params.idempotencyKey,
        JSON.stringify({ bucket: params.bucket, ...(params.metadata || {}) }),
      ]
    );

    await client.query('COMMIT');
    return {
      success: true,
      alreadyProcessed: false,
      wallet: snapAfter,
      granted: amount,
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function debitWalletCredits(params: {
  userId: number;
  amount: number;
  capabilityCode: string;
  operationId: string;
  idempotencyKey: string;
  providerCode?: string | null;
  estimatedCostUsdMicros?: number;
  metadata?: Record<string, any>;
}): Promise<{
  allowed: boolean;
  alreadyProcessed: boolean;
  debited: number;
  split: WalletBucketSplit;
  wallet: CreditWalletSnapshot;
  reason?: 'INSUFFICIENT_CREDITS' | 'INVALID_DEBIT_PARAMS';
}> {
  await ensureMonetizationDatabaseInitialized();
  const amount = Math.floor(Number(params.amount || 0));
  if (!params.userId || amount <= 0 || !params.idempotencyKey) {
    return {
      allowed: false,
      alreadyProcessed: false,
      debited: 0,
      split: { bonus: 0, subscription: 0, purchased: 0 },
      wallet: await getCreditWallet(params.userId || 0),
      reason: 'INVALID_DEBIT_PARAMS',
    };
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SELECT pg_advisory_xact_lock($1)`, [params.userId]);

    const walletRow = await ensureWalletLocked(client, params.userId);
    const snapBefore = toWalletSnapshot(walletRow);

    // Check idempotency across all bucket debit entries for this operation
    const existingRes = await client.query(
      `SELECT bucket, amount_delta FROM credit_ledger_entries
       WHERE user_id = $1 AND operation_id = $2 AND entry_type = 'debit'`,
      [params.userId, params.operationId]
    );
    if (existingRes.rows.length > 0) {
      const prevSplit: WalletBucketSplit = { bonus: 0, subscription: 0, purchased: 0 };
      let prevDebited = 0;
      for (const r of existingRes.rows) {
        const amt = Math.abs(Number(r.amount_delta || 0));
        prevDebited += amt;
        if (r.bucket === 'bonus') prevSplit.bonus += amt;
        else if (r.bucket === 'subscription') prevSplit.subscription += amt;
        else if (r.bucket === 'purchased') prevSplit.purchased += amt;
      }
      await client.query('COMMIT');
      return {
        allowed: true,
        alreadyProcessed: true,
        debited: prevDebited,
        split: prevSplit,
        wallet: snapBefore,
      };
    }

    if (snapBefore.totalBalance < amount) {
      await client.query('COMMIT');
      return {
        allowed: false,
        alreadyProcessed: false,
        debited: 0,
        split: { bonus: 0, subscription: 0, purchased: 0 },
        wallet: snapBefore,
        reason: 'INSUFFICIENT_CREDITS',
      };
    }

    const split = computeBucketSplit(
      {
        bonus: snapBefore.bonusBalance,
        subscription: snapBefore.subscriptionBalance,
        purchased: snapBefore.purchasedBalance,
      },
      amount
    );

    const updatedRes = await client.query(
      `UPDATE credit_wallets
       SET bonus_balance = bonus_balance - $2,
           subscription_balance = subscription_balance - $3,
           purchased_balance = purchased_balance - $4,
           total_consumed = total_consumed + $5,
           updated_at = NOW()
       WHERE user_id = $1
         AND bonus_balance >= $2
         AND subscription_balance >= $3
         AND purchased_balance >= $4
       RETURNING *`,
      [params.userId, split.bonus, split.subscription, split.purchased, amount]
    );

    if (updatedRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return {
        allowed: false,
        alreadyProcessed: false,
        debited: 0,
        split: { bonus: 0, subscription: 0, purchased: 0 },
        wallet: snapBefore,
        reason: 'INSUFFICIENT_CREDITS',
      };
    }

    const snapAfter = toWalletSnapshot(updatedRes.rows[0]);

    const entries: Array<{ bucket: WalletBucket; amt: number; afterBucket: number }> = [];
    if (split.bonus > 0) entries.push({ bucket: 'bonus', amt: split.bonus, afterBucket: snapAfter.bonusBalance });
    if (split.subscription > 0) {
      entries.push({ bucket: 'subscription', amt: split.subscription, afterBucket: snapAfter.subscriptionBalance });
    }
    if (split.purchased > 0) {
      entries.push({ bucket: 'purchased', amt: split.purchased, afterBucket: snapAfter.purchasedBalance });
    }

    let runningTotal = snapBefore.totalBalance;
    for (const entry of entries) {
      runningTotal -= entry.amt;
      await client.query(
        `INSERT INTO credit_ledger_entries (
          user_id, bucket, entry_type, amount_delta, balance_after_bucket, total_balance_after,
          capability_code, operation_id, reference_id, provider_code, estimated_cost_usd_micros,
          idempotency_key, metadata_json, created_at
        ) VALUES ($1, $2, 'debit', $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb, NOW())`,
        [
          params.userId,
          entry.bucket,
          -entry.amt,
          entry.afterBucket,
          runningTotal,
          params.capabilityCode,
          params.operationId,
          params.idempotencyKey,
          params.providerCode || null,
          Math.max(0, Math.floor(Number(params.estimatedCostUsdMicros || 0))),
          `${params.idempotencyKey}:debit:${entry.bucket}`,
          JSON.stringify({ split, ...(params.metadata || {}) }),
        ]
      );
    }

    // Mirror to legacy api_credits + api_credit_transactions
    await syncLegacyBalanceMirror(client, params.userId, snapAfter.totalBalance);
    await client.query(
      `UPDATE api_credits SET total_used = total_used + $2, updated_at = NOW() WHERE user_id = $1`,
      [params.userId, amount]
    );
    await client.query(
      `INSERT INTO api_credit_transactions (
        user_id, type, amount, balance_before, balance_after, operation, reference_id, metadata, created_at
      ) VALUES ($1, 'debit', $2, $3, $4, $5, $6, $7::jsonb, NOW())`,
      [
        params.userId,
        amount,
        snapBefore.totalBalance,
        snapAfter.totalBalance,
        params.capabilityCode,
        params.idempotencyKey,
        JSON.stringify({ operationId: params.operationId, split, ...(params.metadata || {}) }),
      ]
    );

    await client.query('COMMIT');
    return {
      allowed: true,
      alreadyProcessed: false,
      debited: amount,
      split,
      wallet: snapAfter,
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Refunds an operation strictly back into the EXACT buckets it was debited from,
 * verifying existing debit ledger entries first and capping against over-refunds / duplicates.
 */
export async function refundWalletDebitByOperation(params: {
  userId: number;
  operationId: string;
  reason: string;
  metadata?: Record<string, any>;
}): Promise<{
  success: boolean;
  refunded: number;
  alreadyRefunded: boolean;
  wallet: CreditWalletSnapshot;
  reason?: string;
}> {
  await ensureMonetizationDatabaseInitialized();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SELECT pg_advisory_xact_lock($1)`, [params.userId]);

    const walletRow = await ensureWalletLocked(client, params.userId);
    const snapBefore = toWalletSnapshot(walletRow);

    const ledgerRes = await client.query(
      `SELECT bucket, entry_type, amount_delta
       FROM credit_ledger_entries
       WHERE user_id = $1 AND operation_id = $2
         AND entry_type IN ('debit', 'refund')`,
      [params.userId, params.operationId]
    );

    const debitedByBucket: WalletBucketSplit = { bonus: 0, subscription: 0, purchased: 0 };
    const refundedByBucket: WalletBucketSplit = { bonus: 0, subscription: 0, purchased: 0 };

    for (const r of ledgerRes.rows) {
      const amt = Math.abs(Number(r.amount_delta || 0));
      const b = r.bucket as WalletBucket;
      if (r.entry_type === 'debit') debitedByBucket[b] += amt;
      else if (r.entry_type === 'refund') refundedByBucket[b] += amt;
    }

    const totalDebited =
      debitedByBucket.bonus + debitedByBucket.subscription + debitedByBucket.purchased;
    if (totalDebited <= 0) {
      await client.query('COMMIT');
      return {
        success: false,
        refunded: 0,
        alreadyRefunded: false,
        wallet: snapBefore,
        reason: 'NO_MATCHING_DEBIT',
      };
    }

    const toRefund: WalletBucketSplit = {
      bonus: Math.max(0, debitedByBucket.bonus - refundedByBucket.bonus),
      subscription: Math.max(0, debitedByBucket.subscription - refundedByBucket.subscription),
      purchased: Math.max(0, debitedByBucket.purchased - refundedByBucket.purchased),
    };
    const totalRefund = toRefund.bonus + toRefund.subscription + toRefund.purchased;

    if (totalRefund <= 0) {
      await client.query('COMMIT');
      return {
        success: true,
        refunded: 0,
        alreadyRefunded: true,
        wallet: snapBefore,
        reason: 'ALREADY_REFUNDED',
      };
    }

    const updatedRes = await client.query(
      `UPDATE credit_wallets
       SET bonus_balance = bonus_balance + $2,
           subscription_balance = subscription_balance + $3,
           purchased_balance = purchased_balance + $4,
           total_refunded = total_refunded + $5,
           updated_at = NOW()
       WHERE user_id = $1
       RETURNING *`,
      [params.userId, toRefund.bonus, toRefund.subscription, toRefund.purchased, totalRefund]
    );
    const snapAfter = toWalletSnapshot(updatedRes.rows[0]);

    const buckets: WalletBucket[] = ['bonus', 'subscription', 'purchased'];
    let runningTotal = snapBefore.totalBalance;
    for (const bucket of buckets) {
      const amt = toRefund[bucket];
      if (amt <= 0) continue;
      runningTotal += amt;
      const bucketAfter =
        bucket === 'bonus'
          ? snapAfter.bonusBalance
          : bucket === 'subscription'
            ? snapAfter.subscriptionBalance
            : snapAfter.purchasedBalance;

      await client.query(
        `INSERT INTO credit_ledger_entries (
          user_id, bucket, entry_type, amount_delta, balance_after_bucket, total_balance_after,
          operation_id, reference_id, idempotency_key, metadata_json, created_at
        ) VALUES ($1, $2, 'refund', $3, $4, $5, $6, $7, $8, $9::jsonb, NOW())`,
        [
          params.userId,
          bucket,
          amt,
          bucketAfter,
          runningTotal,
          params.operationId,
          params.operationId,
          `${params.operationId}:refund:${bucket}`,
          JSON.stringify({ reason: params.reason, ...(params.metadata || {}) }),
        ]
      );
    }

    // Mirror refund to legacy tables
    await syncLegacyBalanceMirror(client, params.userId, snapAfter.totalBalance);
    await client.query(
      `UPDATE api_credits SET total_used = GREATEST(0, total_used - $2), updated_at = NOW() WHERE user_id = $1`,
      [params.userId, totalRefund]
    );
    await client.query(
      `INSERT INTO api_credit_transactions (
        user_id, type, amount, balance_before, balance_after, operation, reference_id, metadata, created_at
      ) VALUES ($1, 'refund', $2, $3, $4, 'wallet_operation_refund', $5, $6::jsonb, NOW())`,
      [
        params.userId,
        totalRefund,
        snapBefore.totalBalance,
        snapAfter.totalBalance,
        params.operationId,
        JSON.stringify({ reason: params.reason, split: toRefund, ...(params.metadata || {}) }),
      ]
    );

    await client.query('COMMIT');
    return {
      success: true,
      refunded: totalRefund,
      alreadyRefunded: false,
      wallet: snapAfter,
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Idempotently claws back credits from a specific wallet bucket upon payment refund/chargeback.
 * Clamps balances strictly at >= 0 (never negative) and raises an admin warning alert if
 * the user had already consumed part or all of the refunded credits (`unrecoveredShortfall > 0`).
 */
export async function clawbackWalletCredits(params: {
  userId: number;
  bucket: 'subscription' | 'purchased';
  requestedAmount: number;
  idempotencyKey: string;
  referenceId: string;
  paymentId?: number | null;
  reason: string;
  metadata?: Record<string, any>;
}): Promise<{
  success: boolean;
  alreadyProcessed: boolean;
  clawedBack: number;
  unrecoveredShortfall: number;
  wallet: CreditWalletSnapshot;
}> {
  await ensureMonetizationDatabaseInitialized();
  const requestedAmount = Math.max(0, Math.floor(Number(params.requestedAmount || 0)));

  const client = await pool.connect();
  let shortfallToAlert = 0;
  let resultPayload: {
    success: boolean;
    alreadyProcessed: boolean;
    clawedBack: number;
    unrecoveredShortfall: number;
    wallet: CreditWalletSnapshot;
  } | null = null;

  try {
    await client.query('BEGIN');
    await client.query(`SELECT pg_advisory_xact_lock($1)`, [params.userId]);

    const walletBefore = await ensureWalletLocked(client, params.userId);
    const snapBefore = toWalletSnapshot(walletBefore);

    // Strict idempotency check
    const existingEntry = await client.query(
      `SELECT id, amount_delta, metadata_json
       FROM credit_ledger_entries
       WHERE idempotency_key = $1
       LIMIT 1`,
      [params.idempotencyKey]
    );
    if (existingEntry.rows.length > 0) {
      await client.query('COMMIT');
      const prevDelta = Math.abs(Number(existingEntry.rows[0]?.amount_delta || 0));
      const prevShortfall = Number(existingEntry.rows[0]?.metadata_json?.unrecoveredShortfall || 0);
      return {
        success: true,
        alreadyProcessed: true,
        clawedBack: prevDelta,
        unrecoveredShortfall: prevShortfall,
        wallet: snapBefore,
      };
    }

    const availableInBucket =
      params.bucket === 'subscription' ? snapBefore.subscriptionBalance : snapBefore.purchasedBalance;
    const clawedBack = Math.min(availableInBucket, requestedAmount);
    const unrecoveredShortfall = Math.max(0, requestedAmount - clawedBack);
    shortfallToAlert = unrecoveredShortfall;

    const bucketCol =
      params.bucket === 'subscription' ? 'subscription_balance' : 'purchased_balance';

    let walletAfterRow = walletBefore;
    if (clawedBack > 0) {
      const updated = await client.query(
        `UPDATE credit_wallets
         SET ${bucketCol} = GREATEST(0, ${bucketCol} - $2),
             legacy_synced_at = NOW(),
             updated_at = NOW()
         WHERE user_id = $1
         RETURNING *`,
        [params.userId, clawedBack]
      );
      walletAfterRow = updated.rows[0];
    }

    const snapAfter = toWalletSnapshot(walletAfterRow);
    const bucketAfter =
      params.bucket === 'subscription' ? snapAfter.subscriptionBalance : snapAfter.purchasedBalance;

    await client.query(
      `INSERT INTO credit_ledger_entries (
        user_id, bucket, entry_type, amount_delta, balance_after_bucket, total_balance_after,
        reference_id, payment_id, idempotency_key, metadata_json, created_at
      ) VALUES ($1, $2, 'clawback', $3, $4, $5, $6, $7, $8, $9::jsonb, NOW())`,
      [
        params.userId,
        params.bucket,
        -clawedBack,
        bucketAfter,
        snapAfter.totalBalance,
        params.referenceId,
        params.paymentId ?? null,
        params.idempotencyKey,
        JSON.stringify({
          reason: params.reason,
          requestedAmount,
          clawedBack,
          unrecoveredShortfall,
          ...(params.metadata || {}),
        }),
      ]
    );

    if (clawedBack > 0) {
      await syncLegacyBalanceMirror(client, params.userId, snapAfter.totalBalance);
      await client.query(
        `INSERT INTO api_credit_transactions (
          user_id, type, amount, balance_before, balance_after, operation, reference_id, metadata, created_at
        ) VALUES ($1, 'clawback', $2, $3, $4, 'payment_refund_clawback', $5, $6::jsonb, NOW())`,
        [
          params.userId,
          -clawedBack,
          snapBefore.totalBalance,
          snapAfter.totalBalance,
          params.referenceId,
          JSON.stringify({
            bucket: params.bucket,
            requestedAmount,
            clawedBack,
            unrecoveredShortfall,
            reason: params.reason,
            paymentId: params.paymentId ?? null,
            ...(params.metadata || {}),
          }),
        ]
      );
    }

    await client.query('COMMIT');
    resultPayload = {
      success: true,
      alreadyProcessed: false,
      clawedBack,
      unrecoveredShortfall,
      wallet: snapAfter,
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }

  // Post-commit: if part of the refunded credits had already been consumed, log a traceable admin alert
  if (shortfallToAlert > 0) {
    try {
      await pool.query(
        `INSERT INTO monetization_guardrail_alerts (
          severity, category, scope_type, scope_key, title, message, status, dedupe_key, details_json, created_at, updated_at
        ) VALUES ('warning', 'payment_refund_shortfall', 'global', 'default', $1, $2, 'open', $3, $4::jsonb, NOW(), NOW())
        ON CONFLICT (dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING`,
        [
          `Clawback partiel remboursement Moneroo (écart ${shortfallToAlert} crédits)`,
          `Le remboursement ${params.referenceId} pour l'utilisateur #${params.userId} a repris ${resultPayload.clawedBack}/${requestedAmount} crédits (${params.bucket}). ${shortfallToAlert} crédit(s) déjà consommé(s) avant le remboursement.`,
          `clawback_shortfall:${params.idempotencyKey}`.slice(0, 160),
          JSON.stringify({
            userId: params.userId,
            paymentId: params.paymentId ?? null,
            bucket: params.bucket,
            requestedAmount,
            clawedBack: resultPayload.clawedBack,
            unrecoveredShortfall: shortfallToAlert,
            reason: params.reason,
          }),
        ]
      );
    } catch (alertErr: any) {
      console.warn('[Wallet] Failed to persist refund shortfall alert:', alertErr?.message || alertErr);
    }
  }

  return resultPayload;
}

export async function getUserCreditLedger(userId: number, limit = 50) {
  await ensureMonetizationDatabaseInitialized();
  const safeLimit = Math.min(100, Math.max(1, Math.floor(limit || 50)));
  const res = await pool.query(
    `SELECT id, bucket, entry_type, amount_delta, balance_after_bucket, total_balance_after,
            capability_code, operation_id, reference_id, provider_code, estimated_cost_usd_micros,
            metadata_json, created_at
     FROM credit_ledger_entries
     WHERE user_id = $1
     ORDER BY created_at DESC, id DESC
     LIMIT $2`,
    [userId, safeLimit]
  );

  return res.rows.map((r: any) => ({
    id: Number(r.id),
    bucket: r.bucket,
    entryType: r.entry_type,
    amountDelta: Number(r.amount_delta),
    balanceAfterBucket: Number(r.balance_after_bucket),
    totalBalanceAfter: Number(r.total_balance_after),
    capabilityCode: r.capability_code || null,
    operationId: r.operation_id || null,
    referenceId: r.reference_id || null,
    providerCode: r.provider_code || null,
    estimatedCostUsdMicros: Number(r.estimated_cost_usd_micros || 0),
    metadata: r.metadata_json || {},
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : null,
  }));
}

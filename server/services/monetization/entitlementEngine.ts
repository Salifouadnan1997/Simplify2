/**
 * Simplify — Phase 2 Centralized Decoupled Entitlement Engine
 *
 * Evaluates user access rights across ALL 6 validated monetization modes:
 *   1. FREE                   — Always allowed at 0 credit (protected by `is_free_by_policy`)
 *   2. QUOTA                  — Allowed up to persistent PostgreSQL counter limit per period
 *   3. SUBSCRIPTION_INCLUDED  — Included with active eligible plan (blocked if plan rule disabled)
 *   4. CREDITS                — Requires sufficient credit wallet balance (independent of plan)
 *   5. USAGE_METERED          — Metered by units (pages, sections, minutes, 1k chars) billed in credits
 *   6. HYBRID                 — Plan quota + credit consumption combined cleanly
 *
 * Strictly decouples commercial plans from technical capabilities & external providers.
 */

import { pool } from '../../../src/db/index.ts';
import { getActiveSubscription, isAdminIdentity } from '../../../src/db/quota.ts';
import { ensureMonetizationDatabaseInitialized } from './catalogSeed.ts';
import { getCreditWallet } from './walletService.ts';
import type {
  BillingMode,
  EntitlementDecision,
  EntitlementEvaluationInput,
  QuotaPeriod,
} from './types.ts';

export function buildPeriodKey(periodType: QuotaPeriod, projectId?: string): string {
  const now = new Date();
  const yyyy = now.getUTCFullYear();
  const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(now.getUTCDate()).padStart(2, '0');
  switch (periodType) {
    case 'daily':
      return `${yyyy}-${mm}-${dd}`;
    case 'monthly':
      return `${yyyy}-${mm}`;
    case 'per_project':
      return `project:${String(projectId || 'global').trim().slice(0, 64)}`;
    case 'lifetime':
      return 'lifetime';
    case 'none':
    default:
      return 'none';
  }
}

export async function getPersistentUsageCount(
  userId: number,
  capabilityCode: string,
  periodType: QuotaPeriod,
  periodKey: string
): Promise<number> {
  if (periodType === 'none') return 0;
  const res = await pool.query(
    `SELECT used_count FROM monetization_usage_counters
     WHERE user_id = $1 AND capability_code = $2 AND period_type = $3 AND period_key = $4
     LIMIT 1`,
    [userId, capabilityCode, periodType, periodKey]
  );
  return Math.max(0, Number(res.rows[0]?.used_count || 0));
}

/**
 * Atomically increments a persistent PostgreSQL quota counter under strict limit enforcement.
 */
export async function consumePersistentUsageQuota(params: {
  userId: number;
  capabilityCode: string;
  periodType: QuotaPeriod;
  periodKey: string;
  limit: number; // -1 = unlimited, 0 = blocked, >0 = strict cap
  units?: number;
}): Promise<{ allowed: boolean; used: number; limit: number; remaining: number }> {
  await ensureMonetizationDatabaseInitialized();
  const units = Math.max(1, Math.floor(Number(params.units || 1)));
  if (params.limit === 0) {
    return { allowed: false, used: 0, limit: 0, remaining: 0 };
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SELECT pg_advisory_xact_lock($1)`, [params.userId]);

    await client.query(
      `INSERT INTO monetization_usage_counters (
        user_id, capability_code, period_type, period_key, used_count, limit_snapshot, created_at, updated_at
      ) VALUES ($1, $2, $3, $4, 0, $5, NOW(), NOW())
      ON CONFLICT (user_id, capability_code, period_type, period_key) DO NOTHING`,
      [params.userId, params.capabilityCode, params.periodType, params.periodKey, params.limit]
    );

    const rowRes = await client.query(
      `SELECT id, used_count FROM monetization_usage_counters
       WHERE user_id = $1 AND capability_code = $2 AND period_type = $3 AND period_key = $4
       FOR UPDATE`,
      [params.userId, params.capabilityCode, params.periodType, params.periodKey]
    );
    const currentUsed = Number(rowRes.rows[0]?.used_count || 0);

    if (params.limit > 0 && currentUsed + units > params.limit) {
      await client.query('COMMIT');
      return {
        allowed: false,
        used: currentUsed,
        limit: params.limit,
        remaining: Math.max(0, params.limit - currentUsed),
      };
    }

    const updated = await client.query(
      `UPDATE monetization_usage_counters
       SET used_count = used_count + $2,
           limit_snapshot = $3,
           updated_at = NOW()
       WHERE id = $1
       RETURNING used_count`,
      [rowRes.rows[0].id, units, params.limit]
    );
    const newUsed = Number(updated.rows[0].used_count);
    await client.query('COMMIT');

    return {
      allowed: true,
      used: newUsed,
      limit: params.limit,
      remaining: params.limit < 0 ? 999999 : Math.max(0, params.limit - newUsed),
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function evaluateCapabilityAccess(
  input: EntitlementEvaluationInput
): Promise<EntitlementDecision> {
  await ensureMonetizationDatabaseInitialized();

  const isAdmin = isAdminIdentity(input.email, input.role);
  const units = Math.max(1, Math.floor(Number(input.units || 1)));
  const wallet = input.userId > 0 ? await getCreditWallet(input.userId) : {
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

  if (!isAdmin && (!input.userId || isNaN(input.userId))) {
    return {
      allowed: false,
      isAdmin: false,
      planId: 'free',
      capabilityCode: input.capabilityCode,
      moduleCode: 'unknown',
      effectiveMode: 'FREE',
      isFreeByPolicy: false,
      requiresCredits: false,
      creditsRequired: 0,
      wallet,
      quota: { enforced: false, periodType: 'none', periodKey: 'none', limit: null, used: 0, remaining: null },
      reason: 'INVALID_USER',
      upgradeRequired: true,
      topUpRecommended: false,
    };
  }

  const capRes = await pool.query(
    `SELECT * FROM monetization_capabilities WHERE code = $1 LIMIT 1`,
    [input.capabilityCode]
  );

  if (isAdmin) {
    const cap = capRes.rows[0] || null;
    return {
      allowed: true,
      isAdmin: true,
      planId: 'business',
      capabilityCode: cap?.code || input.capabilityCode,
      moduleCode: cap?.module_code || 'admin',
      effectiveMode: 'FREE',
      isFreeByPolicy: true,
      requiresCredits: false,
      creditsRequired: 0,
      wallet: {
        ...wallet,
        totalBalance: Math.max(wallet.totalBalance, 999999),
      },
      quota: { enforced: false, periodType: 'none', periodKey: 'none', limit: -1, used: 0, remaining: 999999 },
      upgradeRequired: false,
      topUpRecommended: false,
    };
  }

  if (capRes.rows.length === 0) {
    return {
      allowed: false,
      isAdmin,
      planId: 'free',
      capabilityCode: input.capabilityCode,
      moduleCode: 'unknown',
      effectiveMode: 'FREE',
      isFreeByPolicy: false,
      requiresCredits: false,
      creditsRequired: 0,
      wallet,
      quota: { enforced: false, periodType: 'none', periodKey: 'none', limit: null, used: 0, remaining: null },
      reason: 'CAPABILITY_NOT_FOUND',
      upgradeRequired: false,
      topUpRecommended: false,
    };
  }

  const cap = capRes.rows[0];
  if (cap.status === 'disabled') {
    return {
      allowed: false,
      isAdmin,
      planId: 'free',
      capabilityCode: cap.code,
      moduleCode: cap.module_code,
      effectiveMode: cap.billing_mode as BillingMode,
      isFreeByPolicy: Boolean(cap.is_free_by_policy),
      requiresCredits: false,
      creditsRequired: 0,
      wallet,
      quota: { enforced: false, periodType: 'none', periodKey: 'none', limit: null, used: 0, remaining: null },
      reason: 'CAPABILITY_DISABLED',
      upgradeRequired: false,
      topUpRecommended: false,
    };
  }

  const subInfo = input.userId > 0
    ? await getActiveSubscription(input.userId, input.email, input.role)
    : { effectivePlanId: 'free' };
  const planId = subInfo.effectivePlanId || 'free';

  const ruleRes = await pool.query(
    `SELECT * FROM plan_capability_rules WHERE plan_id = $1 AND capability_code = $2 LIMIT 1`,
    [planId, cap.code]
  );
  const rule = ruleRes.rows[0] || null;

  const isFreeByPolicy = Boolean(cap.is_free_by_policy);
  // Golden rule: a capability marked `is_free_by_policy` NEVER becomes paid automatically.
  const effectiveMode: BillingMode = isFreeByPolicy
    ? 'FREE'
    : ((rule?.billing_mode_override || cap.billing_mode || 'FREE') as BillingMode);

  const periodType = (rule?.quota_period || cap.default_quota_period || 'monthly') as QuotaPeriod;
  const periodKey = buildPeriodKey(periodType, input.projectId);
  const quotaLimit: number | null = rule?.quota_limit !== undefined && rule?.quota_limit !== null
    ? Number(rule.quota_limit)
    : null;

  const unitCreditCost =
    input.creditCostOverride !== undefined
      ? Math.max(0, Math.floor(Number(input.creditCostOverride)))
      : rule?.credit_cost_override !== undefined && rule?.credit_cost_override !== null
        ? Math.max(0, Math.floor(Number(rule.credit_cost_override)))
        : Math.max(0, Math.floor(Number(cap.credit_cost || 0)));

  const creditsRequired =
    effectiveMode === 'CREDITS' || effectiveMode === 'USAGE_METERED' || effectiveMode === 'HYBRID'
      ? unitCreditCost * units
      : 0;

  if (isAdmin) {
    return {
      allowed: true,
      isAdmin: true,
      planId,
      capabilityCode: cap.code,
      moduleCode: cap.module_code,
      effectiveMode,
      isFreeByPolicy,
      requiresCredits: false,
      creditsRequired: 0,
      wallet,
      quota: { enforced: false, periodType, periodKey, limit: -1, used: 0, remaining: 999999 },
      upgradeRequired: false,
      topUpRecommended: false,
    };
  }

  // Mode 1: FREE
  if (effectiveMode === 'FREE') {
    return {
      allowed: true,
      isAdmin: false,
      planId,
      capabilityCode: cap.code,
      moduleCode: cap.module_code,
      effectiveMode: 'FREE',
      isFreeByPolicy,
      requiresCredits: false,
      creditsRequired: 0,
      wallet,
      quota: { enforced: false, periodType: 'none', periodKey: 'none', limit: -1, used: 0, remaining: null },
      upgradeRequired: false,
      topUpRecommended: false,
    };
  }

  // Rule explicitly disabled for this plan
  if (rule && rule.enabled === false) {
    return {
      allowed: false,
      isAdmin: false,
      planId,
      capabilityCode: cap.code,
      moduleCode: cap.module_code,
      effectiveMode,
      isFreeByPolicy: false,
      requiresCredits: creditsRequired > 0,
      creditsRequired,
      wallet,
      quota: { enforced: true, periodType, periodKey, limit: 0, used: 0, remaining: 0 },
      reason: 'PLAN_NOT_ELIGIBLE',
      upgradeRequired: true,
      topUpRecommended: false,
    };
  }

  // Mode 3: SUBSCRIPTION_INCLUDED
  if (effectiveMode === 'SUBSCRIPTION_INCLUDED') {
    const eligible = rule ? Boolean(rule.enabled) : planId !== 'free';
    return {
      allowed: eligible,
      isAdmin: false,
      planId,
      capabilityCode: cap.code,
      moduleCode: cap.module_code,
      effectiveMode,
      isFreeByPolicy: false,
      requiresCredits: false,
      creditsRequired: 0,
      wallet,
      quota: { enforced: false, periodType, periodKey, limit: eligible ? -1 : 0, used: 0, remaining: eligible ? 999999 : 0 },
      reason: eligible ? undefined : 'PLAN_NOT_ELIGIBLE',
      upgradeRequired: !eligible,
      topUpRecommended: false,
    };
  }

  // Check quota for QUOTA and HYBRID modes
  let quotaUsed = 0;
  let quotaRemaining: number | null = null;
  const enforcesQuota = (effectiveMode === 'QUOTA' || effectiveMode === 'HYBRID') && quotaLimit !== null;

  if (enforcesQuota && quotaLimit !== null) {
    quotaUsed = await getPersistentUsageCount(input.userId, cap.code, periodType, periodKey);
    quotaRemaining = quotaLimit < 0 ? 999999 : Math.max(0, quotaLimit - quotaUsed);

    if (quotaLimit === 0 || (quotaLimit > 0 && quotaUsed + units > quotaLimit)) {
      return {
        allowed: false,
        isAdmin: false,
        planId,
        capabilityCode: cap.code,
        moduleCode: cap.module_code,
        effectiveMode,
        isFreeByPolicy: false,
        requiresCredits: creditsRequired > 0,
        creditsRequired,
        wallet,
        quota: { enforced: true, periodType, periodKey, limit: quotaLimit, used: quotaUsed, remaining: quotaRemaining },
        reason: 'QUOTA_EXCEEDED',
        upgradeRequired: true,
        topUpRecommended: false,
      };
    }
  }

  // Check credits for CREDITS, USAGE_METERED, HYBRID
  const requiresCredits = creditsRequired > 0;
  if (requiresCredits && wallet.totalBalance < creditsRequired) {
    return {
      allowed: false,
      isAdmin: false,
      planId,
      capabilityCode: cap.code,
      moduleCode: cap.module_code,
      effectiveMode,
      isFreeByPolicy: false,
      requiresCredits: true,
      creditsRequired,
      wallet,
      quota: {
        enforced: enforcesQuota,
        periodType,
        periodKey,
        limit: quotaLimit,
        used: quotaUsed,
        remaining: quotaRemaining,
      },
      reason: 'INSUFFICIENT_CREDITS',
      upgradeRequired: planId === 'free',
      topUpRecommended: true,
    };
  }

  return {
    allowed: true,
    isAdmin: false,
    planId,
    capabilityCode: cap.code,
    moduleCode: cap.module_code,
    effectiveMode,
    isFreeByPolicy: false,
    requiresCredits,
    creditsRequired,
    wallet,
    quota: {
      enforced: enforcesQuota,
      periodType,
      periodKey,
      limit: quotaLimit,
      used: quotaUsed,
      remaining: quotaRemaining,
    },
    upgradeRequired: false,
    topUpRecommended: false,
  };
}

export async function getUserMonetizationOverview(userId: number, email?: string, role?: string) {
  await ensureMonetizationDatabaseInitialized();
  const isAdmin = isAdminIdentity(email, role);
  const [subInfo, wallet, capsRes, rulesRes, countersRes] = await Promise.all([
    getActiveSubscription(userId, email, role),
    getCreditWallet(userId),
    pool.query(`SELECT * FROM monetization_capabilities WHERE status IN ('active', 'beta') ORDER BY module_code, code`),
    pool.query(`SELECT * FROM plan_capability_rules`),
    pool.query(
      `SELECT capability_code, period_type, period_key, used_count, limit_snapshot
       FROM monetization_usage_counters
       WHERE user_id = $1`,
      [userId]
    ),
  ]);

  const planId = subInfo.effectivePlanId || 'free';
  const rulesForPlan = new Map<string, any>();
  for (const r of rulesRes.rows) {
    if (String(r.plan_id) === planId) {
      rulesForPlan.set(String(r.capability_code), r);
    }
  }

  const countersByCap = new Map<string, any[]>();
  for (const c of countersRes.rows) {
    const key = String(c.capability_code);
    const list = countersByCap.get(key) || [];
    list.push({
      periodType: c.period_type,
      periodKey: c.period_key,
      usedCount: Number(c.used_count || 0),
      limitSnapshot: c.limit_snapshot !== null ? Number(c.limit_snapshot) : null,
    });
    countersByCap.set(key, list);
  }

  const entitlements = capsRes.rows.map((cap: any) => {
    const rule = rulesForPlan.get(cap.code);
    const isFreeByPolicy = Boolean(cap.is_free_by_policy);
    const effectiveMode = isFreeByPolicy
      ? 'FREE'
      : ((rule?.billing_mode_override || cap.billing_mode || 'FREE') as BillingMode);
    const creditCost =
      rule?.credit_cost_override !== undefined && rule?.credit_cost_override !== null
        ? Number(rule.credit_cost_override)
        : Number(cap.credit_cost || 0);

    return {
      code: cap.code,
      moduleCode: cap.module_code,
      name: cap.name,
      effectiveMode,
      isFreeByPolicy,
      enabled: isAdmin ? true : isFreeByPolicy ? true : rule ? Boolean(rule.enabled) : true,
      creditCost: isAdmin || isFreeByPolicy ? 0 : creditCost,
      unitLabel: cap.unit_label,
      quotaLimit: isAdmin ? -1 : rule?.quota_limit !== undefined ? rule.quota_limit : null,
      quotaPeriod: rule?.quota_period || cap.default_quota_period || 'monthly',
      counters: countersByCap.get(cap.code) || [],
    };
  });

  return {
    userId,
    isAdmin,
    plan: {
      id: isAdmin ? 'business' : planId,
      name: isAdmin ? 'Administrateur (Illimité)' : (subInfo.plan?.name || planId),
      status: isAdmin ? 'active' : (subInfo.subscription?.status || 'active'),
      isExpired: isAdmin ? false : Boolean(subInfo.isExpired),
    },
    wallet: isAdmin
      ? {
          ...wallet,
          totalBalance: Math.max(wallet.totalBalance, 999999),
        }
      : wallet,
    entitlements,
  };
}

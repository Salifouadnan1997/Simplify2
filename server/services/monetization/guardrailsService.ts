/**
 * Simplify — Phase 5 Financial Guardrails, Provider Budgets & Auto-Suspension Service
 *
 * Enforces server-authoritative financial and operational ceilings backed by PostgreSQL:
 *   1. Provider daily USD budgets (with 80% warning alert & 100% auto-suspension)
 *   2. Distributed per-user concurrency cap across active `ai_operations`
 *   3. Per-user daily operation & daily credit ceilings (plan / global / capability)
 *   4. Automatic anomaly circuit-breaker (auto-suspends a failing provider for 15 min
 *      when recent error rate spikes over threshold on >= 10 calls)
 *   5. Live admin hot-configuration and manual suspend/resume without redeployment
 *
 * Golden rule: NEVER blocks capabilities with `is_free_by_policy = TRUE`.
 */

import { pool } from '../../../src/db/index.ts';
import { logFinancialAnomaly } from '../security/financialGuardrails.ts';
import { ensureMonetizationDatabaseInitialized } from './catalogSeed.ts';

export type GuardrailScopeType = 'global' | 'plan' | 'provider' | 'capability';
export type AlertSeverity = 'info' | 'warning' | 'critical';
export type AlertStatus = 'open' | 'acknowledged' | 'resolved';

export interface GuardrailPolicyRecord {
  id: number;
  scopeType: GuardrailScopeType;
  scopeKey: string;
  displayName: string;
  dailyUserOpsLimit: number | null;
  dailyUserCreditsLimit: number | null;
  maxConcurrentUserOps: number | null;
  dailyProviderBudgetUsdMicros: number | null;
  dailyProviderBudgetUsd: number | null;
  dailyProviderOpsLimit: number | null;
  alertThresholdPct: number;
  autoSuspendOnBudget: boolean;
  autoSuspendErrorRatePct: number;
  isSuspended: boolean;
  suspendedReason: string | null;
  suspendedAt: string | null;
  autoResumeAt: string | null;
  updatedByEmail: string | null;
  updatedAt: string | null;
}

export interface GuardrailAlertRecord {
  id: number;
  severity: AlertSeverity;
  category: string;
  scopeType: string;
  scopeKey: string;
  title: string;
  message: string;
  status: AlertStatus;
  details: Record<string, any>;
  acknowledgedBy: string | null;
  acknowledgedAt: string | null;
  createdAt: string;
}

export interface GuardrailCheckResult {
  allowed: boolean;
  statusCode?: 429 | 503;
  code?:
    | 'GUARDRAIL_SUSPENDED'
    | 'PROVIDER_BUDGET_EXCEEDED'
    | 'USER_CONCURRENCY_LIMIT'
    | 'DAILY_USER_OPS_CAP'
    | 'DAILY_USER_CREDITS_CAP';
  message?: string;
  details?: Record<string, any>;
}

export function normalizeGuardrailProviderCode(raw?: string | null): string {
  const clean = String(raw || '').trim().toLowerCase();
  if (!clean || clean === 'google_gemini' || clean === 'google') return 'gemini';
  return clean;
}

function getUtcDayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function getNextUtcMidnight(): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 0));
}

function mapPolicyRow(r: any): GuardrailPolicyRecord {
  const budgetMicros =
    r.daily_provider_budget_usd_micros !== null && r.daily_provider_budget_usd_micros !== undefined
      ? Number(r.daily_provider_budget_usd_micros)
      : null;
  return {
    id: Number(r.id),
    scopeType: r.scope_type as GuardrailScopeType,
    scopeKey: String(r.scope_key),
    displayName: String(r.display_name || `${r.scope_type}:${r.scope_key}`),
    dailyUserOpsLimit: r.daily_user_ops_limit !== null ? Number(r.daily_user_ops_limit) : null,
    dailyUserCreditsLimit: r.daily_user_credits_limit !== null ? Number(r.daily_user_credits_limit) : null,
    maxConcurrentUserOps: r.max_concurrent_user_ops !== null ? Number(r.max_concurrent_user_ops) : null,
    dailyProviderBudgetUsdMicros: budgetMicros,
    dailyProviderBudgetUsd: budgetMicros !== null ? Number((budgetMicros / 1_000_000).toFixed(2)) : null,
    dailyProviderOpsLimit: r.daily_provider_ops_limit !== null ? Number(r.daily_provider_ops_limit) : null,
    alertThresholdPct: Number(r.alert_threshold_pct ?? 80),
    autoSuspendOnBudget: Boolean(r.auto_suspend_on_budget),
    autoSuspendErrorRatePct: Number(r.auto_suspend_error_rate_pct ?? 60),
    isSuspended: Boolean(r.is_suspended),
    suspendedReason: r.suspended_reason || null,
    suspendedAt: r.suspended_at ? new Date(r.suspended_at).toISOString() : null,
    autoResumeAt: r.auto_resume_at ? new Date(r.auto_resume_at).toISOString() : null,
    updatedByEmail: r.updated_by_email || null,
    updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : null,
  };
}

function mapAlertRow(r: any): GuardrailAlertRecord {
  return {
    id: Number(r.id),
    severity: (r.severity || 'warning') as AlertSeverity,
    category: String(r.category),
    scopeType: String(r.scope_type),
    scopeKey: String(r.scope_key),
    title: String(r.title),
    message: String(r.message),
    status: (r.status || 'open') as AlertStatus,
    details: r.details_json && typeof r.details_json === 'object' ? r.details_json : {},
    acknowledgedBy: r.acknowledged_by || null,
    acknowledgedAt: r.acknowledged_at ? new Date(r.acknowledged_at).toISOString() : null,
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
  };
}

export async function createGuardrailAlert(params: {
  severity: AlertSeverity;
  category: string;
  scopeType: GuardrailScopeType;
  scopeKey: string;
  title: string;
  message: string;
  dedupeKey?: string | null;
  details?: Record<string, any>;
}): Promise<void> {
  await ensureMonetizationDatabaseInitialized();
  try {
    if (params.dedupeKey) {
      await pool.query(
        `INSERT INTO monetization_guardrail_alerts (
          severity, category, scope_type, scope_key, title, message, status, dedupe_key, details_json, created_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, 'open', $7, $8::jsonb, NOW(), NOW())
        ON CONFLICT (dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING`,
        [
          params.severity,
          params.category,
          params.scopeType,
          params.scopeKey,
          params.title.slice(0, 180),
          params.message.slice(0, 600),
          params.dedupeKey.slice(0, 160),
          JSON.stringify(params.details || {}),
        ]
      );
    } else {
      await pool.query(
        `INSERT INTO monetization_guardrail_alerts (
          severity, category, scope_type, scope_key, title, message, status, details_json, created_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, 'open', $7::jsonb, NOW(), NOW())`,
        [
          params.severity,
          params.category,
          params.scopeType,
          params.scopeKey,
          params.title.slice(0, 180),
          params.message.slice(0, 600),
          JSON.stringify(params.details || {}),
        ]
      );
    }
  } catch (err: any) {
    console.warn('[Guardrails] Failed to persist alert:', err?.message || err);
  }
}

async function autoResumeExpiredSuspensions(): Promise<void> {
  const resumed = await pool.query(
    `UPDATE monetization_guardrail_policies
     SET is_suspended = FALSE,
         suspended_reason = NULL,
         suspended_at = NULL,
         auto_resume_at = NULL,
         updated_at = NOW()
     WHERE is_suspended = TRUE
       AND auto_resume_at IS NOT NULL
       AND auto_resume_at <= NOW()
     RETURNING scope_type, scope_key, display_name`
  );
  for (const row of resumed.rows) {
    await createGuardrailAlert({
      severity: 'info',
      category: 'resumed',
      scopeType: row.scope_type,
      scopeKey: row.scope_key,
      title: `Réactivation automatique : ${row.display_name || row.scope_key}`,
      message: `La suspension temporaire de ${row.scope_type}:${row.scope_key} est arrivée à échéance et le service a repris automatiquement.`,
      details: { autoResumedAt: new Date().toISOString() },
    });
  }
}

/**
 * Core pre-execution guardrail gate called BEFORE locking/debiting paid AI operations.
 */
export async function checkExecutionGuardrails(params: {
  userId: number;
  planId: string;
  capabilityCode: string;
  providerCode?: string | null;
  creditsCost: number;
  isAdmin: boolean;
}): Promise<GuardrailCheckResult> {
  await ensureMonetizationDatabaseInitialized();
  await autoResumeExpiredSuspensions().catch(() => {});

  const normalizedProvider = normalizeGuardrailProviderCode(params.providerCode);
  const normalizedPlan = String(params.planId || 'free').trim().toLowerCase();

  // Golden policy: free-by-policy capabilities are NEVER blocked by monetization guardrails
  const capRes = await pool.query(
    `SELECT is_free_by_policy FROM monetization_capabilities WHERE code = $1 LIMIT 1`,
    [params.capabilityCode]
  );
  if (capRes.rows[0]?.is_free_by_policy === true) {
    return { allowed: true };
  }

  // Fetch relevant policies in a single query (global, plan, provider, capability)
  const policiesRes = await pool.query(
    `SELECT * FROM monetization_guardrail_policies
     WHERE (scope_type = 'global' AND scope_key = 'default')
        OR (scope_type = 'plan' AND scope_key = $1)
        OR (scope_type = 'provider' AND scope_key = $2)
        OR (scope_type = 'capability' AND scope_key = $3)`,
    [normalizedPlan, normalizedProvider, params.capabilityCode]
  );

  const policyMap = new Map<string, GuardrailPolicyRecord>();
  for (const row of policiesRes.rows) {
    const mapped = mapPolicyRow(row);
    policyMap.set(`${mapped.scopeType}:${mapped.scopeKey}`, mapped);
  }

  const globalPolicy = policyMap.get('global:default') || null;
  const planPolicy = policyMap.get(`plan:${normalizedPlan}`) || null;
  const providerPolicy = policyMap.get(`provider:${normalizedProvider}`) || null;
  const capabilityPolicy = policyMap.get(`capability:${params.capabilityCode}`) || null;

  // 1. Check active suspension (applies even to non-admin users; primary admins bypass only if needed — we enforce provider/capability suspension for non-admins so admins can still test!)
  if (!params.isAdmin) {
    for (const pol of [globalPolicy, providerPolicy, capabilityPolicy]) {
      if (pol && pol.isSuspended) {
        return {
          allowed: false,
          statusCode: 503,
          code: 'GUARDRAIL_SUSPENDED',
          message:
            pol.suspendedReason ||
            `Service IA temporairement suspendu par mesure de protection (${pol.displayName}). Veuillez réessayer ultérieurement.`,
          details: {
            scopeType: pol.scopeType,
            scopeKey: pol.scopeKey,
            autoResumeAt: pol.autoResumeAt,
          },
        };
      }
    }
  }

  // 2. Provider daily USD budget & daily global ops limit check (real PostgreSQL aggregation for UTC today)
  if (
    providerPolicy &&
    ((providerPolicy.dailyProviderBudgetUsdMicros && providerPolicy.dailyProviderBudgetUsdMicros > 0) ||
      (providerPolicy.dailyProviderOpsLimit && providerPolicy.dailyProviderOpsLimit > 0))
  ) {
    const providerAliases =
      normalizedProvider === 'gemini' ? ['gemini', 'google_gemini'] : [normalizedProvider];
    const provStatsRes = await pool.query(
      `SELECT
         COUNT(*) FILTER (WHERE status NOT IN ('failed_certain', 'refunded'))::int AS ops_today,
         COALESCE(SUM(estimated_cost_usd_micros), 0)::bigint AS cost_micros_today
       FROM ai_operations
       WHERE provider_code = ANY($1::text[])
         AND created_at >= date_trunc('day', NOW() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'`,
      [providerAliases]
    );

    const opsToday = Number(provStatsRes.rows[0]?.ops_today || 0);
    const costMicrosToday = Number(provStatsRes.rows[0]?.cost_micros_today || 0);
    const budgetMicros = providerPolicy.dailyProviderBudgetUsdMicros || 0;
    const opsLimit = providerPolicy.dailyProviderOpsLimit || 0;
    const dayKey = getUtcDayKey();

    if (budgetMicros > 0) {
      const pct = (costMicrosToday / budgetMicros) * 100;
      if (pct >= providerPolicy.alertThresholdPct && pct < 100) {
        await createGuardrailAlert({
          severity: 'warning',
          category: 'budget_threshold_80',
          scopeType: 'provider',
          scopeKey: normalizedProvider,
          title: `Budget fournisseur ${providerPolicy.displayName} à ${Math.round(pct)} %`,
          message: `La dépense journalière estimée (${(costMicrosToday / 1_000_000).toFixed(4)} $) a dépassé le seuil d’alerte de ${providerPolicy.alertThresholdPct} % sur un budget de ${(budgetMicros / 1_000_000).toFixed(2)} $.`,
          dedupeKey: `budget_warn:${normalizedProvider}:${dayKey}:${providerPolicy.alertThresholdPct}`,
          details: { costMicrosToday, budgetMicros, pct: Number(pct.toFixed(1)), opsToday },
        });
      }

      if (costMicrosToday >= budgetMicros) {
        const resumeAt = getNextUtcMidnight();
        if (providerPolicy.autoSuspendOnBudget) {
          await pool.query(
            `UPDATE monetization_guardrail_policies
             SET is_suspended = TRUE,
                 suspended_reason = $3,
                 suspended_at = NOW(),
                 auto_resume_at = $4,
                 updated_at = NOW()
             WHERE scope_type = $1 AND scope_key = $2`,
            [
              'provider',
              normalizedProvider,
              `Budget journalier fournisseur atteint (${(budgetMicros / 1_000_000).toFixed(2)} $). Reprise automatique à 00h00 UTC.`,
              resumeAt.toISOString(),
            ]
          );
        }

        await createGuardrailAlert({
          severity: 'critical',
          category: 'budget_exceeded_suspended',
          scopeType: 'provider',
          scopeKey: normalizedProvider,
          title: `Budget journalier atteint : ${providerPolicy.displayName}`,
          message: `Le plafond de dépense journalière (${(budgetMicros / 1_000_000).toFixed(2)} $) a été atteint. ${providerPolicy.autoSuspendOnBudget ? 'Le fournisseur a été suspendu automatiquement jusqu’à minuit UTC.' : 'Surveillance active.'}`,
          dedupeKey: `budget_hit:${normalizedProvider}:${dayKey}`,
          details: { costMicrosToday, budgetMicros, opsToday, autoSuspended: providerPolicy.autoSuspendOnBudget },
        });

        logFinancialAnomaly({
          category: 'daily_cap_blocked',
          service: `guardrail_provider_budget:${normalizedProvider}`,
          userId: params.userId,
          details: { costMicrosToday, budgetMicros, opsToday },
        });

        if (!params.isAdmin && providerPolicy.autoSuspendOnBudget) {
          return {
            allowed: false,
            statusCode: 503,
            code: 'PROVIDER_BUDGET_EXCEEDED',
            message:
              'Le plafond journalier de sécurité de ce moteur IA a été atteint. Reprise automatique prévue à 00h00 UTC.',
            details: { providerCode: normalizedProvider, autoResumeAt: resumeAt.toISOString() },
          };
        }
      }
    }

    if (opsLimit > 0 && opsToday >= opsLimit && !params.isAdmin) {
      await createGuardrailAlert({
        severity: 'critical',
        category: 'budget_exceeded_suspended',
        scopeType: 'provider',
        scopeKey: normalizedProvider,
        title: `Volume journalier atteint : ${providerPolicy.displayName}`,
        message: `Le volume maximal journalier (${opsLimit} appels) a été atteint pour ${providerPolicy.displayName}.`,
        dedupeKey: `ops_hit:${normalizedProvider}:${dayKey}`,
        details: { opsToday, opsLimit },
      });
      return {
        allowed: false,
        statusCode: 503,
        code: 'PROVIDER_BUDGET_EXCEEDED',
        message: 'Volume journalier maximal du moteur IA atteint. Veuillez réessayer ultérieurement.',
        details: { providerCode: normalizedProvider, opsToday, opsLimit },
      };
    }
  }

  // Admins bypass per-user concurrency and per-user daily ceilings
  if (params.isAdmin) {
    return { allowed: true };
  }

  // 3. Distributed per-user concurrency limit (using active non-expired rows in `ai_operations`)
  const effectiveMaxConcurrent = Math.min(
    ...[
      globalPolicy?.maxConcurrentUserOps,
      planPolicy?.maxConcurrentUserOps,
      capabilityPolicy?.maxConcurrentUserOps,
    ].filter((v): v is number => typeof v === 'number' && v > 0)
  );

  if (Number.isFinite(effectiveMaxConcurrent) && effectiveMaxConcurrent > 0) {
    const activeRes = await pool.query(
      `SELECT COUNT(*)::int AS active_ops
       FROM ai_operations
       WHERE user_id = $1
         AND status IN ('locked', 'executing')
         AND expires_at > NOW()`,
      [params.userId]
    );
    const activeOps = Number(activeRes.rows[0]?.active_ops || 0);
    if (activeOps >= effectiveMaxConcurrent) {
      logFinancialAnomaly({
        category: 'concurrency_blocked',
        service: 'guardrail_user_concurrency',
        userId: params.userId,
        details: { activeOps, maxConcurrent: effectiveMaxConcurrent, capabilityCode: params.capabilityCode },
      });
      return {
        allowed: false,
        statusCode: 429,
        code: 'USER_CONCURRENCY_LIMIT',
        message: `Trop d’opérations IA simultanées en cours (${activeOps}/${effectiveMaxConcurrent}). Veuillez patienter quelques secondes.`,
        details: { activeOps, maxConcurrent: effectiveMaxConcurrent },
      };
    }
  }

  // 4. Per-user daily ops & daily credits ceilings (UTC today, excluding refunded/failed_certain)
  const effectiveDailyOps =
    planPolicy?.dailyUserOpsLimit ?? globalPolicy?.dailyUserOpsLimit ?? null;
  const effectiveDailyCredits =
    planPolicy?.dailyUserCreditsLimit ?? globalPolicy?.dailyUserCreditsLimit ?? null;
  const capDailyOps = capabilityPolicy?.dailyUserOpsLimit ?? null;

  if (effectiveDailyOps || effectiveDailyCredits || capDailyOps) {
    const userDailyRes = await pool.query(
      `SELECT
         COUNT(*) FILTER (WHERE status NOT IN ('failed_certain', 'refunded'))::int AS ops_today,
         COUNT(*) FILTER (WHERE capability_code = $2 AND status NOT IN ('failed_certain', 'refunded'))::int AS cap_ops_today,
         GREATEST(0, COALESCE(SUM(credits_debited), 0) - COALESCE(SUM(credits_refunded), 0))::int AS net_credits_today
       FROM ai_operations
       WHERE user_id = $1
         AND created_at >= date_trunc('day', NOW() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'`,
      [params.userId, params.capabilityCode]
    );

    const opsToday = Number(userDailyRes.rows[0]?.ops_today || 0);
    const capOpsToday = Number(userDailyRes.rows[0]?.cap_ops_today || 0);
    const netCreditsToday = Number(userDailyRes.rows[0]?.net_credits_today || 0);

    if (capDailyOps && capDailyOps > 0 && capOpsToday >= capDailyOps) {
      logFinancialAnomaly({
        category: 'daily_cap_blocked',
        service: `guardrail_cap_daily:${params.capabilityCode}`,
        userId: params.userId,
        details: { capOpsToday, capDailyOps, capabilityCode: params.capabilityCode },
      });
      return {
        allowed: false,
        statusCode: 429,
        code: 'DAILY_USER_OPS_CAP',
        message: `Plafond journalier atteint pour cette fonctionnalité (${capOpsToday}/${capDailyOps} appels aujourd’hui).`,
        details: { used: capOpsToday, limit: capDailyOps, capabilityCode: params.capabilityCode },
      };
    }

    if (effectiveDailyOps && effectiveDailyOps > 0 && opsToday >= effectiveDailyOps) {
      logFinancialAnomaly({
        category: 'daily_cap_blocked',
        service: 'guardrail_user_daily_ops',
        userId: params.userId,
        details: { opsToday, effectiveDailyOps, planId: normalizedPlan },
      });
      return {
        allowed: false,
        statusCode: 429,
        code: 'DAILY_USER_OPS_CAP',
        message: `Votre plafond journalier de sécurité IA (${effectiveDailyOps} appels/jour) est atteint. Reprise demain à 00h00 UTC.`,
        details: { used: opsToday, limit: effectiveDailyOps },
      };
    }

    if (
      effectiveDailyCredits &&
      effectiveDailyCredits > 0 &&
      netCreditsToday + Math.max(0, params.creditsCost) > effectiveDailyCredits
    ) {
      logFinancialAnomaly({
        category: 'daily_cap_blocked',
        service: 'guardrail_user_daily_credits',
        userId: params.userId,
        details: { netCreditsToday, nextCost: params.creditsCost, effectiveDailyCredits },
      });
      return {
        allowed: false,
        statusCode: 429,
        code: 'DAILY_USER_CREDITS_CAP',
        message: `Votre plafond journalier de consommation (${effectiveDailyCredits} crédits/jour) est atteint par mesure de sécurité.`,
        details: { used: netCreditsToday, required: params.creditsCost, limit: effectiveDailyCredits },
      };
    }
  }

  return { allowed: true };
}

/**
 * Evaluates recent provider failure rates over the last 15 minutes.
 * If >= 10 operations occurred and failure ratio >= threshold, auto-suspends the provider for 15 minutes.
 */
export async function evaluateProviderAnomalyAutoSuspend(rawProviderCode?: string | null): Promise<boolean> {
  await ensureMonetizationDatabaseInitialized();
  const providerCode = normalizeGuardrailProviderCode(rawProviderCode);

  const polRes = await pool.query(
    `SELECT * FROM monetization_guardrail_policies
     WHERE scope_type = 'provider' AND scope_key = $1
     LIMIT 1`,
    [providerCode]
  );
  if (polRes.rows.length === 0) return false;
  const policy = mapPolicyRow(polRes.rows[0]);
  if (policy.isSuspended) return false;

  const aliases = providerCode === 'gemini' ? ['gemini', 'google_gemini'] : [providerCode];
  const statsRes = await pool.query(
    `SELECT
       COUNT(*)::int AS total_recent,
       COUNT(*) FILTER (WHERE status IN ('failed_certain', 'refunded', 'pending_reconciliation'))::int AS failed_recent
     FROM ai_operations
     WHERE provider_code = ANY($1::text[])
       AND created_at >= NOW() - INTERVAL '15 minutes'`,
    [aliases]
  );

  const totalRecent = Number(statsRes.rows[0]?.total_recent || 0);
  const failedRecent = Number(statsRes.rows[0]?.failed_recent || 0);
  if (totalRecent < 10) return false;

  const errorRatePct = Math.round((failedRecent / totalRecent) * 100);
  if (errorRatePct < policy.autoSuspendErrorRatePct) return false;

  const autoResumeAt = new Date(Date.now() + 15 * 60 * 1000);
  await pool.query(
    `UPDATE monetization_guardrail_policies
     SET is_suspended = TRUE,
         suspended_reason = $3,
         suspended_at = NOW(),
         auto_resume_at = $4,
         updated_at = NOW()
     WHERE scope_type = $1 AND scope_key = $2`,
    [
      'provider',
      providerCode,
      `Suspension automatique suite à une anomalie (${errorRatePct} % d’échecs sur les 15 dernières minutes). Reprise auto dans 15 min.`,
      autoResumeAt.toISOString(),
    ]
  );

  await createGuardrailAlert({
    severity: 'critical',
    category: 'anomaly_auto_suspended',
    scopeType: 'provider',
    scopeKey: providerCode,
    title: `Suspension automatique anomalie : ${policy.displayName}`,
    message: `Taux d’échec anormal détecté (${failedRecent}/${totalRecent} appels, soit ${errorRatePct} %). Le fournisseur est suspendu 15 minutes pour protéger les utilisateurs et les budgets.`,
    dedupeKey: `anomaly:${providerCode}:${Math.floor(Date.now() / (15 * 60 * 1000))}`,
    details: { totalRecent, failedRecent, errorRatePct, autoResumeAt: autoResumeAt.toISOString() },
  });

  logFinancialAnomaly({
    category: 'circuit_open',
    service: `guardrail_auto_suspend:${providerCode}`,
    details: { totalRecent, failedRecent, errorRatePct, autoResumeAt: autoResumeAt.toISOString() },
  });

  return true;
}

export async function getGuardrailsOverview() {
  await ensureMonetizationDatabaseInitialized();
  await autoResumeExpiredSuspensions().catch(() => {});

  const [policiesRes, alertsRes, providerUsageRes, activeConcRes] = await Promise.all([
    pool.query(
      `SELECT * FROM monetization_guardrail_policies
       ORDER BY
         CASE scope_type WHEN 'global' THEN 1 WHEN 'provider' THEN 2 WHEN 'plan' THEN 3 ELSE 4 END,
         scope_key ASC`
    ),
    pool.query(
      `SELECT * FROM monetization_guardrail_alerts
       ORDER BY
         CASE status WHEN 'open' THEN 1 WHEN 'acknowledged' THEN 2 ELSE 3 END,
         created_at DESC
       LIMIT 60`
    ),
    pool.query(
      `SELECT
         CASE WHEN provider_code IN ('gemini', 'google_gemini') THEN 'gemini' ELSE COALESCE(provider_code, 'unknown') END AS provider_key,
         COUNT(*) FILTER (WHERE status NOT IN ('failed_certain', 'refunded'))::int AS ops_today,
         COUNT(*) FILTER (WHERE status IN ('failed_certain', 'refunded', 'pending_reconciliation'))::int AS failed_today,
         COALESCE(SUM(estimated_cost_usd_micros), 0)::bigint AS cost_micros_today
       FROM ai_operations
       WHERE created_at >= date_trunc('day', NOW() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'
       GROUP BY 1`
    ),
    pool.query(
      `SELECT COUNT(*)::int AS active_in_flight
       FROM ai_operations
       WHERE status IN ('locked', 'executing')
         AND expires_at > NOW()`
    ),
  ]);

  const policies = policiesRes.rows.map(mapPolicyRow);
  const alerts = alertsRes.rows.map(mapAlertRow);

  const usageByProvider = new Map<
    string,
    { opsToday: number; failedToday: number; costMicrosToday: number }
  >();
  for (const r of providerUsageRes.rows) {
    usageByProvider.set(String(r.provider_key), {
      opsToday: Number(r.ops_today || 0),
      failedToday: Number(r.failed_today || 0),
      costMicrosToday: Number(r.cost_micros_today || 0),
    });
  }

  const providerBudgets = policies
    .filter((p) => p.scopeType === 'provider')
    .map((p) => {
      const u = usageByProvider.get(p.scopeKey) || {
        opsToday: 0,
        failedToday: 0,
        costMicrosToday: 0,
      };
      const budgetMicros = p.dailyProviderBudgetUsdMicros || 0;
      const pctUsed =
        budgetMicros > 0 ? Number(Math.min(999, (u.costMicrosToday / budgetMicros) * 100).toFixed(1)) : 0;
      return {
        providerCode: p.scopeKey,
        displayName: p.displayName,
        isSuspended: p.isSuspended,
        suspendedReason: p.suspendedReason,
        autoResumeAt: p.autoResumeAt,
        opsToday: u.opsToday,
        failedToday: u.failedToday,
        dailyOpsLimit: p.dailyProviderOpsLimit,
        spentUsdToday: Number((u.costMicrosToday / 1_000_000).toFixed(4)),
        budgetUsdDaily: p.dailyProviderBudgetUsd,
        alertThresholdPct: p.alertThresholdPct,
        autoSuspendOnBudget: p.autoSuspendOnBudget,
        pctUsed,
      };
    });

  const openAlertsCount = alerts.filter((a) => a.status === 'open').length;
  const criticalOpenCount = alerts.filter((a) => a.status === 'open' && a.severity === 'critical').length;
  const suspendedCount = policies.filter((p) => p.isSuspended).length;

  return {
    generatedAt: new Date().toISOString(),
    utcDay: getUtcDayKey(),
    activeInFlightOps: Number(activeConcRes.rows[0]?.active_in_flight || 0),
    openAlertsCount,
    criticalOpenCount,
    suspendedCount,
    providerBudgets,
    policies,
    alerts,
  };
}

export async function updateGuardrailPolicy(params: {
  scopeType: GuardrailScopeType;
  scopeKey: string;
  dailyUserOpsLimit?: number | null;
  dailyUserCreditsLimit?: number | null;
  maxConcurrentUserOps?: number | null;
  dailyProviderBudgetUsd?: number | null;
  dailyProviderOpsLimit?: number | null;
  alertThresholdPct?: number;
  autoSuspendOnBudget?: boolean;
  autoSuspendErrorRatePct?: number;
  adminEmail: string;
}): Promise<{ success: boolean; policy?: GuardrailPolicyRecord; error?: string }> {
  await ensureMonetizationDatabaseInitialized();

  const validScopes: GuardrailScopeType[] = ['global', 'plan', 'provider', 'capability'];
  if (!validScopes.includes(params.scopeType)) {
    return { success: false, error: 'Type de portée invalide.' };
  }
  const scopeKey = String(params.scopeKey || '').trim().slice(0, 80);
  if (!scopeKey) {
    return { success: false, error: 'Clé de portée manquante.' };
  }

  const sanitizeOptInt = (v: unknown, min: number, max: number): number | null | undefined => {
    if (v === undefined) return undefined;
    if (v === null || v === '') return null;
    const n = Math.floor(Number(v));
    if (!Number.isFinite(n) || n < min || n > max) return undefined;
    return n;
  };

  const dailyUserOpsLimit = sanitizeOptInt(params.dailyUserOpsLimit, 1, 100_000);
  const dailyUserCreditsLimit = sanitizeOptInt(params.dailyUserCreditsLimit, 1, 1_000_000);
  const maxConcurrentUserOps = sanitizeOptInt(params.maxConcurrentUserOps, 1, 50);
  const dailyProviderOpsLimit = sanitizeOptInt(params.dailyProviderOpsLimit, 1, 1_000_000);

  let budgetMicros: number | null | undefined = undefined;
  if (params.dailyProviderBudgetUsd !== undefined) {
    if (params.dailyProviderBudgetUsd === null) {
      budgetMicros = null;
    } else {
      const usd = Number(params.dailyProviderBudgetUsd);
      if (Number.isFinite(usd) && usd >= 0.01 && usd <= 100_000) {
        budgetMicros = Math.round(usd * 1_000_000);
      }
    }
  }

  const alertPct =
    params.alertThresholdPct !== undefined
      ? Math.max(10, Math.min(100, Math.floor(Number(params.alertThresholdPct))))
      : undefined;
  const errPct =
    params.autoSuspendErrorRatePct !== undefined
      ? Math.max(20, Math.min(100, Math.floor(Number(params.autoSuspendErrorRatePct))))
      : undefined;

  const existing = await pool.query(
    `SELECT * FROM monetization_guardrail_policies WHERE scope_type = $1 AND scope_key = $2 LIMIT 1`,
    [params.scopeType, scopeKey]
  );
  if (existing.rows.length === 0) {
    return { success: false, error: 'Politique de garde-fou introuvable.' };
  }
  const cur = existing.rows[0];

  const updated = await pool.query(
    `UPDATE monetization_guardrail_policies
     SET daily_user_ops_limit = $3,
         daily_user_credits_limit = $4,
         max_concurrent_user_ops = $5,
         daily_provider_budget_usd_micros = $6,
         daily_provider_ops_limit = $7,
         alert_threshold_pct = $8,
         auto_suspend_on_budget = $9,
         auto_suspend_error_rate_pct = $10,
         updated_by_email = $11,
         updated_at = NOW()
     WHERE scope_type = $1 AND scope_key = $2
     RETURNING *`,
    [
      params.scopeType,
      scopeKey,
      dailyUserOpsLimit !== undefined ? dailyUserOpsLimit : cur.daily_user_ops_limit,
      dailyUserCreditsLimit !== undefined ? dailyUserCreditsLimit : cur.daily_user_credits_limit,
      maxConcurrentUserOps !== undefined ? maxConcurrentUserOps : cur.max_concurrent_user_ops,
      budgetMicros !== undefined ? budgetMicros : cur.daily_provider_budget_usd_micros,
      dailyProviderOpsLimit !== undefined ? dailyProviderOpsLimit : cur.daily_provider_ops_limit,
      alertPct !== undefined ? alertPct : cur.alert_threshold_pct,
      params.autoSuspendOnBudget !== undefined
        ? Boolean(params.autoSuspendOnBudget)
        : cur.auto_suspend_on_budget,
      errPct !== undefined ? errPct : cur.auto_suspend_error_rate_pct,
      params.adminEmail.slice(0, 120),
    ]
  );

  return { success: true, policy: mapPolicyRow(updated.rows[0]) };
}

export async function setGuardrailSuspension(params: {
  scopeType: GuardrailScopeType;
  scopeKey: string;
  suspended: boolean;
  reason?: string;
  autoResumeMinutes?: number | null;
  adminEmail: string;
}): Promise<{ success: boolean; policy?: GuardrailPolicyRecord; error?: string }> {
  await ensureMonetizationDatabaseInitialized();
  const scopeKey = String(params.scopeKey || '').trim().slice(0, 80);

  const existing = await pool.query(
    `SELECT * FROM monetization_guardrail_policies WHERE scope_type = $1 AND scope_key = $2 LIMIT 1`,
    [params.scopeType, scopeKey]
  );
  if (existing.rows.length === 0) {
    return { success: false, error: 'Politique de garde-fou introuvable.' };
  }

  const autoResumeAt =
    params.suspended && params.autoResumeMinutes && params.autoResumeMinutes > 0
      ? new Date(Date.now() + Math.min(1440, Math.floor(params.autoResumeMinutes)) * 60 * 1000).toISOString()
      : null;

  const cleanReason = params.suspended
    ? String(params.reason || `Suspension manuelle par ${params.adminEmail}`).trim().slice(0, 300)
    : null;

  const updated = await pool.query(
    `UPDATE monetization_guardrail_policies
     SET is_suspended = $3,
         suspended_reason = $4,
         suspended_at = CASE WHEN $3 THEN NOW() ELSE NULL END,
         auto_resume_at = $5,
         updated_by_email = $6,
         updated_at = NOW()
     WHERE scope_type = $1 AND scope_key = $2
     RETURNING *`,
    [params.scopeType, scopeKey, Boolean(params.suspended), cleanReason, autoResumeAt, params.adminEmail.slice(0, 120)]
  );

  const pol = mapPolicyRow(updated.rows[0]);

  await createGuardrailAlert({
    severity: params.suspended ? 'critical' : 'info',
    category: params.suspended ? 'manual_suspension' : 'resumed',
    scopeType: params.scopeType,
    scopeKey,
    title: params.suspended
      ? `Suspension manuelle : ${pol.displayName}`
      : `Réactivation manuelle : ${pol.displayName}`,
    message: params.suspended
      ? cleanReason || `Suspendu manuellement par ${params.adminEmail}.`
      : `Service réactivé manuellement par ${params.adminEmail}.`,
    details: { adminEmail: params.adminEmail, autoResumeAt },
  });

  return { success: true, policy: pol };
}

export async function updateGuardrailAlertStatus(params: {
  alertId: number;
  status: 'acknowledged' | 'resolved';
  adminEmail: string;
}): Promise<{ success: boolean; alert?: GuardrailAlertRecord; error?: string }> {
  await ensureMonetizationDatabaseInitialized();
  const id = Math.floor(Number(params.alertId || 0));
  if (id <= 0) return { success: false, error: 'Identifiant d’alerte invalide.' };

  const updated = await pool.query(
    `UPDATE monetization_guardrail_alerts
     SET status = $2,
         acknowledged_by = $3,
         acknowledged_at = NOW(),
         updated_at = NOW()
     WHERE id = $1
     RETURNING *`,
    [id, params.status, params.adminEmail.slice(0, 120)]
  );
  if (updated.rows.length === 0) {
    return { success: false, error: 'Alerte introuvable.' };
  }
  return { success: true, alert: mapAlertRow(updated.rows[0]) };
}

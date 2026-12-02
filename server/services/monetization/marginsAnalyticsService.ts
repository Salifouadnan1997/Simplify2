/**
 * Simplify — Phase 4 Admin Profitability, Provider Costs & Margins Analytics Service
 *
 * Strictly separates client-billed credits & confirmed XOF revenue from actual estimated
 * external AI provider costs (USD micro-dollars converted to USD & XOF).
 * All queries are parameterized and read-only.
 */

import { pool } from '../../../src/db/index.ts';
import { ensureMonetizationDatabaseInitialized } from './catalogSeed.ts';

export type MarginsPeriodDays = 7 | 30 | 90 | 0;

export function parseMarginsPeriodDays(raw: unknown): MarginsPeriodDays {
  const n = Number(raw);
  if (n === 7 || n === 30 || n === 90 || n === 0) return n;
  return 30;
}

function getUsdToXofRate(): number {
  const envVal = Number(process.env.SIMPLIFY_USD_TO_XOF_RATE || 610);
  if (Number.isFinite(envVal) && envVal >= 100 && envVal <= 5000) {
    return Math.round(envVal);
  }
  return 610;
}

export interface MarginsAnalyticsSnapshot {
  periodDays: MarginsPeriodDays;
  generatedAt: string;
  usdToXofRate: number;
  summary: {
    confirmedRevenueXof: number;
    subscriptionRevenueXof: number;
    packRevenueXof: number;
    confirmedPaymentsCount: number;
    totalOperations: number;
    succeededOperations: number;
    failedOrRefundedOperations: number;
    pendingReconciliationOperations: number;
    totalPromptTokens: number;
    totalCompletionTokens: number;
    totalTokens: number;
    creditsDebitedGross: number;
    creditsRefunded: number;
    creditsConsumedNet: number;
    estimatedProviderCostUsd: number;
    estimatedProviderCostXof: number;
    estimatedGrossMarginXof: number;
    estimatedGrossMarginPct: number | null;
    avgCostPerOperationUsd: number;
    effectiveRevenuePerCreditXof: number | null;
  };
  bucketBreakdown: Array<{
    bucket: 'bonus' | 'subscription' | 'purchased';
    debited: number;
    granted: number;
    refunded: number;
  }>;
  byModule: Array<{
    moduleCode: string;
    operations: number;
    succeeded: number;
    pendingReconciliation: number;
    netCredits: number;
    totalTokens: number;
    costUsd: number;
    costXof: number;
  }>;
  byProvider: Array<{
    providerCode: string;
    operations: number;
    succeeded: number;
    netCredits: number;
    totalTokens: number;
    costUsd: number;
    costXof: number;
  }>;
  byCapability: Array<{
    capabilityCode: string;
    moduleCode: string;
    operations: number;
    succeeded: number;
    refunded: number;
    pendingReconciliation: number;
    netCredits: number;
    totalTokens: number;
    costUsd: number;
    costXof: number;
  }>;
  dailySeries: Array<{
    date: string;
    operations: number;
    netCredits: number;
    costUsd: number;
    costXof: number;
    revenueXof: number;
  }>;
}

export async function getMonetizationMarginsAnalytics(
  periodDays: MarginsPeriodDays = 30
): Promise<MarginsAnalyticsSnapshot> {
  await ensureMonetizationDatabaseInitialized();
  const usdToXofRate = getUsdToXofRate();

  const cutoffDate: string | null =
    periodDays > 0 ? new Date(Date.now() - periodDays * 24 * 60 * 60 * 1000).toISOString() : null;

  const opsParams: any[] = cutoffDate ? [cutoffDate] : [];
  const opsWhere = cutoffDate ? `WHERE created_at >= $1::timestamptz` : '';

  const [
    opsSummaryRes,
    byModuleRes,
    byProviderRes,
    byCapabilityRes,
    bucketRes,
    paymentsRes,
    dailyOpsRes,
    dailyRevRes,
  ] = await Promise.all([
    pool.query(
      `SELECT
        COUNT(*)::int AS total_ops,
        COUNT(*) FILTER (WHERE status IN ('succeeded', 'reconciled'))::int AS succeeded_ops,
        COUNT(*) FILTER (WHERE status IN ('failed_certain', 'refunded'))::int AS failed_ops,
        COUNT(*) FILTER (WHERE status = 'pending_reconciliation')::int AS pending_ops,
        COALESCE(SUM(prompt_tokens), 0)::bigint AS prompt_tokens,
        COALESCE(SUM(completion_tokens), 0)::bigint AS completion_tokens,
        COALESCE(SUM(total_tokens), 0)::bigint AS total_tokens,
        COALESCE(SUM(credits_debited), 0)::bigint AS credits_debited,
        COALESCE(SUM(credits_refunded), 0)::bigint AS credits_refunded,
        COALESCE(SUM(estimated_cost_usd_micros), 0)::bigint AS cost_micros
       FROM ai_operations
       ${opsWhere}`,
      opsParams
    ),
    pool.query(
      `SELECT
        COALESCE(NULLIF(module_code, ''), 'unknown') AS module_code,
        COUNT(*)::int AS operations,
        COUNT(*) FILTER (WHERE status IN ('succeeded', 'reconciled'))::int AS succeeded,
        COUNT(*) FILTER (WHERE status = 'pending_reconciliation')::int AS pending_reconciliation,
        GREATEST(0, COALESCE(SUM(credits_debited), 0) - COALESCE(SUM(credits_refunded), 0))::bigint AS net_credits,
        COALESCE(SUM(total_tokens), 0)::bigint AS total_tokens,
        COALESCE(SUM(estimated_cost_usd_micros), 0)::bigint AS cost_micros
       FROM ai_operations
       ${opsWhere}
       GROUP BY COALESCE(NULLIF(module_code, ''), 'unknown')
       ORDER BY cost_micros DESC, operations DESC`,
      opsParams
    ),
    pool.query(
      `SELECT
        COALESCE(NULLIF(provider_code, ''), 'unspecified') AS provider_code,
        COUNT(*)::int AS operations,
        COUNT(*) FILTER (WHERE status IN ('succeeded', 'reconciled'))::int AS succeeded,
        GREATEST(0, COALESCE(SUM(credits_debited), 0) - COALESCE(SUM(credits_refunded), 0))::bigint AS net_credits,
        COALESCE(SUM(total_tokens), 0)::bigint AS total_tokens,
        COALESCE(SUM(estimated_cost_usd_micros), 0)::bigint AS cost_micros
       FROM ai_operations
       ${opsWhere}
       GROUP BY COALESCE(NULLIF(provider_code, ''), 'unspecified')
       ORDER BY cost_micros DESC, operations DESC`,
      opsParams
    ),
    pool.query(
      `SELECT
        capability_code,
        COALESCE(NULLIF(module_code, ''), 'unknown') AS module_code,
        COUNT(*)::int AS operations,
        COUNT(*) FILTER (WHERE status IN ('succeeded', 'reconciled'))::int AS succeeded,
        COUNT(*) FILTER (WHERE status = 'refunded')::int AS refunded,
        COUNT(*) FILTER (WHERE status = 'pending_reconciliation')::int AS pending_reconciliation,
        GREATEST(0, COALESCE(SUM(credits_debited), 0) - COALESCE(SUM(credits_refunded), 0))::bigint AS net_credits,
        COALESCE(SUM(total_tokens), 0)::bigint AS total_tokens,
        COALESCE(SUM(estimated_cost_usd_micros), 0)::bigint AS cost_micros
       FROM ai_operations
       ${opsWhere}
       GROUP BY capability_code, COALESCE(NULLIF(module_code, ''), 'unknown')
       ORDER BY cost_micros DESC, operations DESC
       LIMIT 30`,
      opsParams
    ),
    pool.query(
      `SELECT
        bucket,
        COALESCE(SUM(CASE WHEN entry_type = 'debit' THEN ABS(amount_delta) ELSE 0 END), 0)::bigint AS debited,
        COALESCE(SUM(CASE WHEN entry_type = 'grant' THEN GREATEST(0, amount_delta) ELSE 0 END), 0)::bigint AS granted,
        COALESCE(SUM(CASE WHEN entry_type = 'refund' THEN GREATEST(0, amount_delta) ELSE 0 END), 0)::bigint AS refunded
       FROM credit_ledger_entries
       ${opsWhere}
       GROUP BY bucket`,
      opsParams
    ),
    pool.query(
      `SELECT
        COUNT(*)::int AS confirmed_count,
        COALESCE(SUM(amount), 0)::bigint AS total_xof,
        COALESCE(SUM(CASE WHEN COALESCE(metadata->>'payment_type', 'subscription') = 'credit_pack' THEN amount ELSE 0 END), 0)::bigint AS pack_xof,
        COALESCE(SUM(CASE WHEN COALESCE(metadata->>'payment_type', 'subscription') <> 'credit_pack' THEN amount ELSE 0 END), 0)::bigint AS sub_xof
       FROM payments
       WHERE status = 'success'
       ${cutoffDate ? 'AND created_at >= $1::timestamptz' : ''}`,
      opsParams
    ),
    pool.query(
      `SELECT
        TO_CHAR(DATE_TRUNC('day', created_at AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS day,
        COUNT(*)::int AS operations,
        GREATEST(0, COALESCE(SUM(credits_debited), 0) - COALESCE(SUM(credits_refunded), 0))::bigint AS net_credits,
        COALESCE(SUM(estimated_cost_usd_micros), 0)::bigint AS cost_micros
       FROM ai_operations
       ${opsWhere}
       GROUP BY 1
       ORDER BY 1 DESC
       LIMIT 30`,
      opsParams
    ),
    pool.query(
      `SELECT
        TO_CHAR(DATE_TRUNC('day', created_at AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS day,
        COALESCE(SUM(amount), 0)::bigint AS revenue_xof
       FROM payments
       WHERE status = 'success'
       ${cutoffDate ? 'AND created_at >= $1::timestamptz' : ''}
       GROUP BY 1
       ORDER BY 1 DESC
       LIMIT 30`,
      opsParams
    ),
  ]);

  const s = opsSummaryRes.rows[0] || {};
  const p = paymentsRes.rows[0] || {};

  const totalOperations = Number(s.total_ops || 0);
  const succeededOperations = Number(s.succeeded_ops || 0);
  const failedOrRefundedOperations = Number(s.failed_ops || 0);
  const pendingReconciliationOperations = Number(s.pending_ops || 0);
  const totalPromptTokens = Number(s.prompt_tokens || 0);
  const totalCompletionTokens = Number(s.completion_tokens || 0);
  const totalTokens = Number(s.total_tokens || 0);
  const creditsDebitedGross = Number(s.credits_debited || 0);
  const creditsRefunded = Number(s.credits_refunded || 0);
  const creditsConsumedNet = Math.max(0, creditsDebitedGross - creditsRefunded);
  const totalCostMicros = Number(s.cost_micros || 0);

  const estimatedProviderCostUsd = Number((totalCostMicros / 1_000_000).toFixed(4));
  const estimatedProviderCostXof = Math.round((totalCostMicros / 1_000_000) * usdToXofRate);

  const confirmedRevenueXof = Number(p.total_xof || 0);
  const subscriptionRevenueXof = Number(p.sub_xof || 0);
  const packRevenueXof = Number(p.pack_xof || 0);
  const confirmedPaymentsCount = Number(p.confirmed_count || 0);

  const estimatedGrossMarginXof = confirmedRevenueXof - estimatedProviderCostXof;
  const estimatedGrossMarginPct =
    confirmedRevenueXof > 0
      ? Number(((estimatedGrossMarginXof / confirmedRevenueXof) * 100).toFixed(1))
      : null;

  const avgCostPerOperationUsd =
    totalOperations > 0 ? Number((estimatedProviderCostUsd / totalOperations).toFixed(5)) : 0;

  const effectiveRevenuePerCreditXof =
    creditsConsumedNet > 0 && confirmedRevenueXof > 0
      ? Number((confirmedRevenueXof / creditsConsumedNet).toFixed(1))
      : null;

  const bucketMap = new Map<string, { debited: number; granted: number; refunded: number }>();
  for (const row of bucketRes.rows) {
    bucketMap.set(String(row.bucket), {
      debited: Number(row.debited || 0),
      granted: Number(row.granted || 0),
      refunded: Number(row.refunded || 0),
    });
  }
  const bucketBreakdown: MarginsAnalyticsSnapshot['bucketBreakdown'] = (
    ['bonus', 'subscription', 'purchased'] as const
  ).map((bucket) => ({
    bucket,
    debited: bucketMap.get(bucket)?.debited || 0,
    granted: bucketMap.get(bucket)?.granted || 0,
    refunded: bucketMap.get(bucket)?.refunded || 0,
  }));

  const dailyMap = new Map<
    string,
    { date: string; operations: number; netCredits: number; costUsd: number; costXof: number; revenueXof: number }
  >();
  for (const r of dailyOpsRes.rows) {
    const micros = Number(r.cost_micros || 0);
    dailyMap.set(String(r.day), {
      date: String(r.day),
      operations: Number(r.operations || 0),
      netCredits: Number(r.net_credits || 0),
      costUsd: Number((micros / 1_000_000).toFixed(4)),
      costXof: Math.round((micros / 1_000_000) * usdToXofRate),
      revenueXof: 0,
    });
  }
  for (const r of dailyRevRes.rows) {
    const day = String(r.day);
    const existing = dailyMap.get(day) || {
      date: day,
      operations: 0,
      netCredits: 0,
      costUsd: 0,
      costXof: 0,
      revenueXof: 0,
    };
    existing.revenueXof = Number(r.revenue_xof || 0);
    dailyMap.set(day, existing);
  }
  const dailySeries = Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date));

  return {
    periodDays,
    generatedAt: new Date().toISOString(),
    usdToXofRate,
    summary: {
      confirmedRevenueXof,
      subscriptionRevenueXof,
      packRevenueXof,
      confirmedPaymentsCount,
      totalOperations,
      succeededOperations,
      failedOrRefundedOperations,
      pendingReconciliationOperations,
      totalPromptTokens,
      totalCompletionTokens,
      totalTokens,
      creditsDebitedGross,
      creditsRefunded,
      creditsConsumedNet,
      estimatedProviderCostUsd,
      estimatedProviderCostXof,
      estimatedGrossMarginXof,
      estimatedGrossMarginPct,
      avgCostPerOperationUsd,
      effectiveRevenuePerCreditXof,
    },
    bucketBreakdown,
    byModule: byModuleRes.rows.map((r: any) => {
      const micros = Number(r.cost_micros || 0);
      return {
        moduleCode: String(r.module_code),
        operations: Number(r.operations || 0),
        succeeded: Number(r.succeeded || 0),
        pendingReconciliation: Number(r.pending_reconciliation || 0),
        netCredits: Number(r.net_credits || 0),
        totalTokens: Number(r.total_tokens || 0),
        costUsd: Number((micros / 1_000_000).toFixed(4)),
        costXof: Math.round((micros / 1_000_000) * usdToXofRate),
      };
    }),
    byProvider: byProviderRes.rows.map((r: any) => {
      const micros = Number(r.cost_micros || 0);
      return {
        providerCode: String(r.provider_code),
        operations: Number(r.operations || 0),
        succeeded: Number(r.succeeded || 0),
        netCredits: Number(r.net_credits || 0),
        totalTokens: Number(r.total_tokens || 0),
        costUsd: Number((micros / 1_000_000).toFixed(4)),
        costXof: Math.round((micros / 1_000_000) * usdToXofRate),
      };
    }),
    byCapability: byCapabilityRes.rows.map((r: any) => {
      const micros = Number(r.cost_micros || 0);
      return {
        capabilityCode: String(r.capability_code),
        moduleCode: String(r.module_code),
        operations: Number(r.operations || 0),
        succeeded: Number(r.succeeded || 0),
        refunded: Number(r.refunded || 0),
        pendingReconciliation: Number(r.pending_reconciliation || 0),
        netCredits: Number(r.net_credits || 0),
        totalTokens: Number(r.total_tokens || 0),
        costUsd: Number((micros / 1_000_000).toFixed(4)),
        costXof: Math.round((micros / 1_000_000) * usdToXofRate),
      };
    }),
    dailySeries,
  };
}

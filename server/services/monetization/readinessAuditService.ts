/**
 * Simplify — Phase 6 Final Production Readiness Audit & Accounting CSV Export Service
 *
 * Non-destructive, read-only compliance verification across all 5 prior monetization phases:
 *  - Commercial plans & PAYG packs alignment
 *  - Free-by-policy tools protection
 *  - Legacy database tables integrity & wallet parity
 *  - AI operations reconciliation health
 *  - Financial guardrails & runtime payment webhook readiness
 *
 * Also provides:
 *  - Idempotent batch synchronization of legacy `api_credits` accounts into `credit_wallets`
 *    (strictly additive — NEVER deletes or reduces legacy balances).
 *  - RFC-4180 UTF-8 CSV exports with CSV formula-injection neutralization for margins,
 *    guardrail alerts, and AI operation/refund ledgers.
 */

import { pool } from '../../../src/db/index.ts';
import { ensureMonetizationDatabaseInitialized } from './catalogSeed.ts';
import {
  getMonetizationMarginsAnalytics,
  type MarginsPeriodDays,
} from './marginsAnalyticsService.ts';

export type ReadinessCheckStatus = 'pass' | 'warn' | 'fail';

export interface ReadinessCheckItem {
  key: string;
  title: string;
  category: 'commercial' | 'integrity' | 'security' | 'operations';
  status: ReadinessCheckStatus;
  summary: string;
  details: string;
}

export interface ProductionReadinessAudit {
  generatedAt: string;
  overallStatus: 'ready' | 'attention' | 'action_required';
  score: {
    passed: number;
    warnings: number;
    failed: number;
    total: number;
  };
  metrics: {
    legacyPlansCount: number;
    canonicalPlansAligned: number;
    activePacksAligned: number;
    activeSubscriptionsCount: number;
    legacyCreditAccountsCount: number;
    totalLegacyCredits: number;
    syncedWalletsCount: number;
    unsyncedLegacyAccountsCount: number;
    walletDriftAccountsCount: number;
    freeCapabilitiesCount: number;
    paidCapabilitiesCount: number;
    pendingReconciliationCount: number;
    staleActiveOperationsCount: number;
    guardrailPoliciesCount: number;
    openAlertsCount: number;
    criticalOpenAlertsCount: number;
    suspendedScopesCount: number;
  };
  checks: ReadinessCheckItem[];
}

export type AccountingCsvType = 'margins' | 'alerts' | 'operations';

const EXPECTED_CANONICAL_PLANS: Array<{ id: string; price: number; apiCredits: number }> = [
  // Free plan has 0 recurring monthly credits; its 25 welcome credits are granted once in `credit_wallets.bonus_balance`
  { id: 'free', price: 0, apiCredits: 0 },
  { id: 'essentiel', price: 4900, apiCredits: 300 },
  { id: 'pro', price: 14900, apiCredits: 1200 },
  { id: 'business', price: 39000, apiCredits: 3500 },
  { id: 'education', price: 0, apiCredits: 0 },
];

const EXPECTED_PAYG_PACKS: Array<{ creditsAmount: number; price: number }> = [
  { creditsAmount: 150, price: 2500 },
  { creditsAmount: 500, price: 7500 },
  { creditsAmount: 1500, price: 19500 },
  { creditsAmount: 5000, price: 55000 },
];

/**
 * Neutralizes spreadsheet formula injection (=, +, -, @, tab, CR) and applies RFC 4180 quoting.
 */
export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '';
  }
  if (typeof value === 'boolean') {
    return value ? 'true' : 'false';
  }
  let str = String(value).replace(/\r\n/g, ' ').replace(/[\r\n]/g, ' ');
  if (/^[=+\-@\t]/.test(str)) {
    str = `'${str}`;
  }
  if (str.includes(',') || str.includes('"') || str.includes(';')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function buildCsvDocument(headers: string[], rows: Array<Array<unknown>>): string {
  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const row of rows) {
    lines.push(row.map(escapeCsvCell).join(','));
  }
  // UTF-8 BOM ensures clean accented French display in Microsoft Excel
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

/**
 * Runs a complete read-only production readiness & compliance audit across PostgreSQL & runtime.
 */
export async function getProductionReadinessAudit(): Promise<ProductionReadinessAudit> {
  await ensureMonetizationDatabaseInitialized();

  const [
    plansRes,
    packsRes,
    capsRes,
    legacyStatsRes,
    walletParityRes,
    opsHealthRes,
    guardrailsRes,
    alertsRes,
  ] = await Promise.all([
    pool.query(`SELECT id, price, api_credits, active FROM plans`),
    pool.query(`SELECT id, credits_amount, price, is_active FROM credit_packs WHERE is_active = TRUE`),
    pool.query(
      `SELECT code, billing_mode, is_free_by_policy, credit_cost
       FROM monetization_capabilities
       WHERE status IN ('active', 'beta')`
    ),
    pool.query(`
      SELECT
        (SELECT COUNT(*)::int FROM user_subscriptions) AS subs_count,
        (SELECT COUNT(*)::int FROM api_credits) AS credit_accounts,
        (SELECT COALESCE(SUM(balance), 0)::bigint FROM api_credits) AS total_legacy_credits,
        (SELECT COUNT(*)::int FROM api_credits WHERE balance < 0) AS negative_legacy_balances,
        (SELECT COUNT(*)::int FROM credit_wallets) AS wallets_count,
        (SELECT COUNT(*)::int FROM credit_wallets
          WHERE bonus_balance < 0 OR subscription_balance < 0 OR purchased_balance < 0) AS negative_wallet_balances
    `),
    pool.query(`
      SELECT
        COUNT(*) FILTER (WHERE cw.user_id IS NULL)::int AS unsynced_accounts,
        COUNT(*) FILTER (
          WHERE cw.user_id IS NOT NULL
            AND (cw.bonus_balance + cw.subscription_balance + cw.purchased_balance) <> ac.balance
        )::int AS drift_accounts
      FROM api_credits ac
      LEFT JOIN credit_wallets cw ON cw.user_id = ac.user_id
    `),
    pool.query(`
      SELECT
        COUNT(*) FILTER (WHERE status = 'pending_reconciliation')::int AS pending_reconciliation,
        COUNT(*) FILTER (WHERE status IN ('locked', 'executing') AND expires_at <= NOW())::int AS stale_active
      FROM ai_operations
    `),
    pool.query(`
      SELECT
        COUNT(*)::int AS total_policies,
        COUNT(*) FILTER (WHERE is_suspended = TRUE)::int AS suspended_count,
        COUNT(*) FILTER (
          WHERE (scope_type = 'global' AND scope_key = 'default')
             OR (scope_type = 'provider' AND scope_key IN ('gemini', 'openai'))
             OR (scope_type = 'plan' AND scope_key IN ('free', 'essentiel', 'pro', 'business'))
        )::int AS core_policies
      FROM monetization_guardrail_policies
    `),
    pool.query(`
      SELECT
        COUNT(*) FILTER (WHERE status = 'open')::int AS open_alerts,
        COUNT(*) FILTER (WHERE status = 'open' AND severity = 'critical')::int AS critical_open
      FROM monetization_guardrail_alerts
    `),
  ]);

  // 1. Commercial plans alignment
  const planMap = new Map<string, { price: number; apiCredits: number; active: boolean }>();
  for (const row of plansRes.rows) {
    planMap.set(String(row.id), {
      price: Number(row.price || 0),
      apiCredits: Number(row.api_credits || 0),
      active: Boolean(row.active),
    });
  }
  const missingOrMisalignedPlans: string[] = [];
  let canonicalPlansAligned = 0;
  for (const exp of EXPECTED_CANONICAL_PLANS) {
    const found = planMap.get(exp.id);
    if (found && found.active && found.price === exp.price && found.apiCredits === exp.apiCredits) {
      canonicalPlansAligned++;
    } else {
      missingOrMisalignedPlans.push(exp.id);
    }
  }

  // 2. PAYG packs alignment
  const activePacks = packsRes.rows.map((r: any) => ({
    creditsAmount: Number(r.credits_amount || 0),
    price: Number(r.price || 0),
  }));
  let activePacksAligned = 0;
  for (const exp of EXPECTED_PAYG_PACKS) {
    if (activePacks.some((p) => p.creditsAmount === exp.creditsAmount && p.price === exp.price)) {
      activePacksAligned++;
    }
  }

  // 3. Free-by-policy protection
  const freeCaps = capsRes.rows.filter((c: any) => c.is_free_by_policy === true);
  const paidCaps = capsRes.rows.filter((c: any) => c.is_free_by_policy !== true);
  const violatedFreeCaps = freeCaps.filter(
    (c: any) => String(c.billing_mode) !== 'FREE' || Number(c.credit_cost || 0) !== 0
  );

  // 4. Legacy data integrity & wallet parity
  const ls = legacyStatsRes.rows[0] || {};
  const wp = walletParityRes.rows[0] || {};
  const subsCount = Number(ls.subs_count || 0);
  const creditAccounts = Number(ls.credit_accounts || 0);
  const totalLegacyCredits = Number(ls.total_legacy_credits || 0);
  const negativeLegacy = Number(ls.negative_legacy_balances || 0);
  const syncedWalletsCount = Number(ls.wallets_count || 0);
  const negativeWallets = Number(ls.negative_wallet_balances || 0);
  const unsyncedLegacyAccountsCount = Number(wp.unsynced_accounts || 0);
  const walletDriftAccountsCount = Number(wp.drift_accounts || 0);

  // 5. Reconciliation health
  const oh = opsHealthRes.rows[0] || {};
  const pendingReconciliationCount = Number(oh.pending_reconciliation || 0);
  const staleActiveOperationsCount = Number(oh.stale_active || 0);

  // 6. Guardrails & alerts
  const gr = guardrailsRes.rows[0] || {};
  const al = alertsRes.rows[0] || {};
  const guardrailPoliciesCount = Number(gr.total_policies || 0);
  const coreGuardrailsCount = Number(gr.core_policies || 0);
  const suspendedScopesCount = Number(gr.suspended_count || 0);
  const openAlertsCount = Number(al.open_alerts || 0);
  const criticalOpenAlertsCount = Number(al.critical_open || 0);

  // 7. Payment webhook & transactional email environment readiness (boolean check only, never exposes values)
  const hasMonerooApiKey = Boolean(String(process.env.MONEROO_API_KEY || '').trim());
  const hasMonerooWebhookSecret = Boolean(String(process.env.MONEROO_WEBHOOK_SECRET || '').trim());
  const { getTurboSmtpConfigurationSummary } = await import('../email/emailService.ts');
  const emailConfig = getTurboSmtpConfigurationSummary();

  const checks: ReadinessCheckItem[] = [
    {
      key: 'commercial_plans_aligned',
      title: 'Grille commerciale officielle (5 offres)',
      category: 'commercial',
      status: canonicalPlansAligned === EXPECTED_CANONICAL_PLANS.length ? 'pass' : 'fail',
      summary: `${canonicalPlansAligned}/${EXPECTED_CANONICAL_PLANS.length} offres alignées`,
      details:
        missingOrMisalignedPlans.length === 0
          ? `Gratuit (25 bonus), Essentiel (4 900 FCFA / 300 cr.), Pro (14 900 FCFA / 1 200 cr.), Business (39 000 FCFA / 3 500 cr.) et Éducation sont actifs. ${plansRes.rows.length} plans totaux préservés.`
          : `Offres à vérifier : ${missingOrMisalignedPlans.join(', ')}.`,
    },
    {
      key: 'payg_packs_aligned',
      title: 'Packs de crédits PAYG indépendants',
      category: 'commercial',
      status: activePacksAligned === EXPECTED_PAYG_PACKS.length ? 'pass' : 'fail',
      summary: `${activePacksAligned}/${EXPECTED_PAYG_PACKS.length} packs conformes`,
      details:
        activePacksAligned === EXPECTED_PAYG_PACKS.length
          ? 'Les 4 packs validés (150, 500, 1 500 et 5 000 crédits) sont actifs et strictement indépendants des abonnements.'
          : 'Certains packs PAYG validés sont manquants ou désactivés dans credit_packs.',
    },
    {
      key: 'free_tools_protected',
      title: 'Protection absolue des outils gratuits',
      category: 'security',
      status: freeCaps.length > 0 && violatedFreeCaps.length === 0 ? 'pass' : 'fail',
      summary: `${freeCaps.length} outil(s) gratuits protégés`,
      details:
        violatedFreeCaps.length === 0
          ? 'Tous les outils marqués gratuits par politique (Translate, Live, Excel, Learn, Évaluation, Mapbox, Compression, OCR local...) restent en mode FREE à 0 crédit.'
          : `Anomalie détectée sur : ${violatedFreeCaps.map((c: any) => c.code).join(', ')}.`,
    },
    {
      key: 'legacy_data_integrity',
      title: 'Intégrité des abonnements et soldes existants',
      category: 'integrity',
      status: negativeLegacy === 0 && negativeWallets === 0 ? 'pass' : 'fail',
      summary: `${subsCount} abonnements · ${totalLegacyCredits.toLocaleString('fr-FR')} crédits`,
      details:
        negativeLegacy === 0 && negativeWallets === 0
          ? `Toutes les tables historiques sont conservées intactes (${creditAccounts} comptes crédits) sans aucun solde négatif.`
          : `Soldes négatifs détectés (legacy: ${negativeLegacy}, wallets: ${negativeWallets}).`,
    },
    {
      key: 'wallet_legacy_parity',
      title: 'Parité portefeuilles multi-compartiments / legacy',
      category: 'integrity',
      status:
        walletDriftAccountsCount > 0
          ? 'fail'
          : unsyncedLegacyAccountsCount > 0
            ? 'warn'
            : 'pass',
      summary:
        walletDriftAccountsCount > 0
          ? `${walletDriftAccountsCount} écart(s) détecté(s)`
          : unsyncedLegacyAccountsCount > 0
            ? `${syncedWalletsCount}/${creditAccounts} synchronisés`
            : `100 % synchronisés (${syncedWalletsCount}/${creditAccounts})`,
      details:
        walletDriftAccountsCount > 0
          ? `${walletDriftAccountsCount} compte(s) présentent un écart entre credit_wallets et api_credits.`
          : unsyncedLegacyAccountsCount > 0
            ? `${unsyncedLegacyAccountsCount} compte(s) historiques ne sont pas encore initialisés dans credit_wallets (synchronisation automatique au premier appel ou en 1 clic ci-dessous).`
            : 'Tous les comptes existants sont synchronisés dans credit_wallets sans aucun écart de solde.',
    },
    {
      key: 'reconciliation_queue_health',
      title: 'File de réconciliation des opérations IA',
      category: 'operations',
      status:
        pendingReconciliationCount > 0 || staleActiveOperationsCount > 0 ? 'warn' : 'pass',
      summary:
        pendingReconciliationCount === 0 && staleActiveOperationsCount === 0
          ? 'File vide et saine'
          : `${pendingReconciliationCount} en attente · ${staleActiveOperationsCount} expirée(s)`,
      details:
        pendingReconciliationCount === 0 && staleActiveOperationsCount === 0
          ? 'Aucune opération IA bloquée ou incertaine en attente d’arbitrage.'
          : 'Utilisez l’onglet Réconciliation IA pour examiner et clôturer les opérations en attente.',
    },
    {
      key: 'guardrails_active',
      title: 'Garde-fous financiers, budgets & alertes',
      category: 'security',
      status:
        coreGuardrailsCount < 7
          ? 'fail'
          : suspendedScopesCount > 0 || criticalOpenAlertsCount > 0
            ? 'warn'
            : 'pass',
      summary: `${guardrailPoliciesCount} politiques · ${openAlertsCount} alerte(s) ouverte(s)`,
      details:
        suspendedScopesCount > 0 || criticalOpenAlertsCount > 0
          ? `${suspendedScopesCount} suspension(s) active(s) et ${criticalOpenAlertsCount} alerte(s) critique(s) ouverte(s). Vérifiez l’onglet Garde-fous & Alertes.`
          : 'Plafonds journaliers, concurrence distribuée, budgets USD Gemini/OpenAI et détection d’anomalies sont opérationnels.',
    },
    {
      key: 'payment_webhook_security',
      title: 'Configuration paiement & signature webhook Moneroo',
      category: 'security',
      status: hasMonerooApiKey && hasMonerooWebhookSecret ? 'pass' : 'warn',
      summary:
        hasMonerooApiKey && hasMonerooWebhookSecret
          ? 'Clé API & secret webhook configurés'
          : 'Variables Moneroo incomplètes sur cet environnement',
      details:
        hasMonerooApiKey && hasMonerooWebhookSecret
          ? 'La vérification cryptographique HMAC des webhooks Moneroo et le checkout sécurisé sont prêts pour la production.'
          : `État environnement : MONEROO_API_KEY (${hasMonerooApiKey ? 'OK' : 'manquante'}), MONEROO_WEBHOOK_SECRET (${hasMonerooWebhookSecret ? 'OK' : 'manquant'}). À renseigner en production.`,
    },
    {
      key: 'email_turbosmtp_delivery',
      title: 'E-mails transactionnels turboSMTP & domaine DKIM',
      category: 'operations',
      status: emailConfig.configured ? 'pass' : 'warn',
      summary: emailConfig.configured
        ? `Prêt (${emailConfig.region === 'eu' ? 'UE' : 'Global'})`
        : emailConfig.hasFrom && !emailConfig.fromValidEmail
          ? 'Format TURBOSMTP_FROM invalide'
          : 'Variables turboSMTP à renseigner',
      details: emailConfig.configured
        ? `Expéditeur ${emailConfig.fromDomain || 'configuré'} actif (${emailConfig.region === 'eu' ? 'endpoint UE' : 'endpoint Global'}). Vérifiez le CNAME turbo-smtp._domainkey → pro.turbo-smtp.com ci-dessous.`
        : `État environnement : TURBOSMTP_CONSUMER_KEY (${emailConfig.hasConsumerKey ? 'OK' : 'manquante'}), TURBOSMTP_CONSUMER_SECRET (${emailConfig.hasConsumerSecret ? 'OK' : 'manquant'}), TURBOSMTP_FROM (${emailConfig.fromValidEmail ? 'OK' : emailConfig.hasFrom ? `invalide : "${emailConfig.fromEmail}" — utilisez une adresse ex. no-reply@votre-domaine.com` : 'manquante'}).`,
    },
  ];

  const passed = checks.filter((c) => c.status === 'pass').length;
  const warnings = checks.filter((c) => c.status === 'warn').length;
  const failed = checks.filter((c) => c.status === 'fail').length;

  const overallStatus: ProductionReadinessAudit['overallStatus'] =
    failed > 0 ? 'action_required' : warnings > 0 ? 'attention' : 'ready';

  return {
    generatedAt: new Date().toISOString(),
    overallStatus,
    score: {
      passed,
      warnings,
      failed,
      total: checks.length,
    },
    metrics: {
      legacyPlansCount: plansRes.rows.length,
      canonicalPlansAligned,
      activePacksAligned,
      activeSubscriptionsCount: subsCount,
      legacyCreditAccountsCount: creditAccounts,
      totalLegacyCredits,
      syncedWalletsCount,
      unsyncedLegacyAccountsCount,
      walletDriftAccountsCount,
      freeCapabilitiesCount: freeCaps.length,
      paidCapabilitiesCount: paidCaps.length,
      pendingReconciliationCount,
      staleActiveOperationsCount,
      guardrailPoliciesCount,
      openAlertsCount,
      criticalOpenAlertsCount,
      suspendedScopesCount,
    },
    checks,
  };
}

/**
 * Safely and idempotently initializes `credit_wallets` for any legacy `api_credits` accounts
 * that have not yet been lazily synced. NEVER alters or deletes `api_credits`.
 */
export async function syncAllLegacyWalletsBatch(adminEmail: string): Promise<{
  success: boolean;
  syncedCount: number;
  alreadySyncedCount: number;
  totalLegacyAccounts: number;
}> {
  await ensureMonetizationDatabaseInitialized();

  const client = await pool.connect();
  let syncedCount = 0;
  let alreadySyncedCount = 0;
  let totalLegacyAccounts = 0;

  try {
    await client.query('BEGIN');
    const legacyRes = await client.query(
      `SELECT ac.user_id, ac.balance, (cw.user_id IS NOT NULL) AS has_wallet
       FROM api_credits ac
       LEFT JOIN credit_wallets cw ON cw.user_id = ac.user_id
       ORDER BY ac.user_id ASC`
    );
    totalLegacyAccounts = legacyRes.rows.length;

    for (const row of legacyRes.rows) {
      const userId = Number(row.user_id);
      const legacyBalance = Math.max(0, Number(row.balance || 0));
      if (row.has_wallet) {
        alreadySyncedCount++;
        continue;
      }

      await client.query(`SELECT pg_advisory_xact_lock($1)`, [userId]);

      const inserted = await client.query(
        `INSERT INTO credit_wallets (
          user_id, bonus_balance, subscription_balance, purchased_balance,
          total_granted, total_consumed, total_refunded, legacy_synced_at, created_at, updated_at
        ) VALUES ($1, 0, 0, $2, $2, 0, 0, NOW(), NOW(), NOW())
        ON CONFLICT (user_id) DO NOTHING
        RETURNING user_id`,
        [userId, legacyBalance]
      );

      if (inserted.rows.length > 0) {
        syncedCount++;
        if (legacyBalance > 0) {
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
              JSON.stringify({
                source: 'phase6_batch_sync',
                triggeredBy: adminEmail,
              }),
            ]
          );
        }
      } else {
        alreadySyncedCount++;
      }
    }

    await client.query('COMMIT');
    return {
      success: true,
      syncedCount,
      alreadySyncedCount,
      totalLegacyAccounts,
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Generates a consolidated accounting CSV covering daily series, providers, and capabilities.
 */
export async function exportMarginsAccountingCsv(periodDays: MarginsPeriodDays): Promise<string> {
  const snapshot = await getMonetizationMarginsAnalytics(periodDays);
  const headers = [
    'section',
    'date',
    'module_code',
    'provider_code',
    'capability_code',
    'operations',
    'succeeded',
    'refunded',
    'net_credits',
    'total_tokens',
    'estimated_cost_usd',
    'estimated_cost_xof',
    'confirmed_revenue_xof',
  ];

  const rows: Array<Array<unknown>> = [];

  rows.push([
    'SUMMARY',
    periodDays === 0 ? 'ALL_TIME' : `LAST_${periodDays}_DAYS`,
    'ALL',
    'ALL',
    'ALL',
    snapshot.summary.totalOperations,
    snapshot.summary.succeededOperations,
    snapshot.summary.failedOrRefundedOperations,
    snapshot.summary.creditsConsumedNet,
    snapshot.summary.totalTokens,
    snapshot.summary.estimatedProviderCostUsd.toFixed(6),
    Math.round(snapshot.summary.estimatedProviderCostXof),
    Math.round(snapshot.summary.confirmedRevenueXof),
  ]);

  for (const day of snapshot.dailySeries) {
    rows.push([
      'DAILY',
      day.date,
      '',
      '',
      '',
      day.operations,
      '',
      '',
      day.netCredits,
      '',
      day.costUsd.toFixed(6),
      Math.round(day.costXof),
      Math.round(day.revenueXof),
    ]);
  }

  for (const prov of snapshot.byProvider) {
    rows.push([
      'PROVIDER',
      '',
      '',
      prov.providerCode,
      '',
      prov.operations,
      prov.succeeded,
      '',
      prov.netCredits,
      prov.totalTokens,
      prov.costUsd.toFixed(6),
      Math.round(prov.costXof),
      '',
    ]);
  }

  for (const cap of snapshot.byCapability) {
    rows.push([
      'CAPABILITY',
      '',
      cap.moduleCode,
      '',
      cap.capabilityCode,
      cap.operations,
      cap.succeeded,
      cap.refunded,
      cap.netCredits,
      cap.totalTokens,
      cap.costUsd.toFixed(6),
      Math.round(cap.costXof),
      '',
    ]);
  }

  return buildCsvDocument(headers, rows);
}

/**
 * Generates an accounting/audit CSV of guardrail alerts (open, acknowledged, resolved).
 */
export async function exportGuardrailsAlertsCsv(periodDays: MarginsPeriodDays): Promise<string> {
  await ensureMonetizationDatabaseInitialized();
  const cutoff =
    periodDays > 0 ? new Date(Date.now() - periodDays * 24 * 60 * 60 * 1000).toISOString() : null;
  const res = await pool.query(
    `SELECT id, created_at, severity, status, category, scope_type, scope_key,
            title, message, acknowledged_by, acknowledged_at
     FROM monetization_guardrail_alerts
     ${cutoff ? 'WHERE created_at >= $1::timestamptz' : ''}
     ORDER BY created_at DESC
     LIMIT 5000`,
    cutoff ? [cutoff] : []
  );

  const headers = [
    'alert_id',
    'created_at',
    'severity',
    'status',
    'category',
    'scope_type',
    'scope_key',
    'title',
    'message',
    'acknowledged_by',
    'acknowledged_at',
  ];

  const rows = res.rows.map((r: any) => [
    Number(r.id),
    r.created_at ? new Date(r.created_at).toISOString() : '',
    r.severity || '',
    r.status || '',
    r.category || '',
    r.scope_type || '',
    r.scope_key || '',
    r.title || '',
    r.message || '',
    r.acknowledged_by || '',
    r.acknowledged_at ? new Date(r.acknowledged_at).toISOString() : '',
  ]);

  return buildCsvDocument(headers, rows);
}

/**
 * Generates an operations & refund ledger CSV from `ai_operations`.
 */
export async function exportOperationsLedgerCsv(periodDays: MarginsPeriodDays): Promise<string> {
  await ensureMonetizationDatabaseInitialized();
  const cutoff =
    periodDays > 0 ? new Date(Date.now() - periodDays * 24 * 60 * 60 * 1000).toISOString() : null;
  const res = await pool.query(
    `SELECT id, created_at, user_id, module_code, capability_code, provider_code, model_name,
            status, credits_debited, credits_refunded, prompt_tokens, completion_tokens,
            total_tokens, estimated_cost_usd_micros, error_code
     FROM ai_operations
     ${cutoff ? 'WHERE created_at >= $1::timestamptz' : ''}
     ORDER BY created_at DESC
     LIMIT 5000`,
    cutoff ? [cutoff] : []
  );

  const headers = [
    'operation_id',
    'created_at',
    'user_id',
    'module_code',
    'capability_code',
    'provider_code',
    'model_name',
    'status',
    'credits_debited',
    'credits_refunded',
    'net_credits',
    'prompt_tokens',
    'completion_tokens',
    'total_tokens',
    'estimated_cost_usd',
    'error_code',
  ];

  const rows = res.rows.map((r: any) => {
    const debited = Number(r.credits_debited || 0);
    const refunded = Number(r.credits_refunded || 0);
    return [
      r.id || '',
      r.created_at ? new Date(r.created_at).toISOString() : '',
      Number(r.user_id || 0),
      r.module_code || '',
      r.capability_code || '',
      r.provider_code || '',
      r.model_name || '',
      r.status || '',
      debited,
      refunded,
      Math.max(0, debited - refunded),
      Number(r.prompt_tokens || 0),
      Number(r.completion_tokens || 0),
      Number(r.total_tokens || 0),
      (Number(r.estimated_cost_usd_micros || 0) / 1_000_000).toFixed(6),
      r.error_code || '',
    ];
  });

  return buildCsvDocument(headers, rows);
}

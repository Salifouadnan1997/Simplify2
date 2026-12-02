/**
 * Simplify — Phase 2 Centralized Monetization REST Router (`/api/monetization/*`)
 *
 * Exposes read-only catalog/packs, authenticated user wallet + entitlement evaluation,
 * and primary-admin-only operation reconciliation endpoints.
 * Strictly respects existing auth boundaries (no guest bypass, no secret leakage).
 */

import crypto from 'crypto';
import express from 'express';
import { pool } from '../../../src/db/index.ts';
import { ensureMonetizationDatabaseInitialized, getMonetizationCatalogSnapshot } from './catalogSeed.ts';
import { evaluateCapabilityAccess, getUserMonetizationOverview } from './entitlementEngine.ts';
import {
  listPendingReconciliationOperations,
  reconcileStaleOperations,
  resolvePendingReconciliationOperation,
} from './operationLedgerService.ts';
import { getUserCreditLedger, grantWalletCredits } from './walletService.ts';
import {
  getMonetizationMarginsAnalytics,
  parseMarginsPeriodDays,
} from './marginsAnalyticsService.ts';
import {
  getGuardrailsOverview,
  setGuardrailSuspension,
  updateGuardrailAlertStatus,
  updateGuardrailPolicy,
  type GuardrailScopeType,
} from './guardrailsService.ts';
import {
  exportGuardrailsAlertsCsv,
  exportMarginsAccountingCsv,
  exportOperationsLedgerCsv,
  getProductionReadinessAudit,
  syncAllLegacyWalletsBatch,
  type AccountingCsvType,
} from './readinessAuditService.ts';

function validateSafeReturnUrl(req: express.Request, rawReturnUrl: unknown, fallbackQuery: string): { ok: true; url: string } | { ok: false; error: string } {
  const allowedOrigins = new Set<string>(['http://localhost:3000', 'https://localhost:3000']);
  const requestHost = req.get('host');
  if (requestHost) {
    allowedOrigins.add(`${req.protocol}://${requestHost}`);
    allowedOrigins.add(`https://${requestHost}`);
  }
  for (const envUrl of [process.env.APP_URL, process.env.FRONTEND_URL, process.env.VITE_APP_URL]) {
    if (envUrl) {
      try {
        allowedOrigins.add(new URL(envUrl).origin);
      } catch {}
    }
  }

  const defaultReturnBase = requestHost ? `${req.protocol}://${requestHost}` : 'http://localhost:3000';
  if (typeof rawReturnUrl !== 'string' || rawReturnUrl.trim() === '') {
    return { ok: true, url: `${defaultReturnBase}/${fallbackQuery}` };
  }

  try {
    const parsed = new URL(rawReturnUrl.trim(), defaultReturnBase);
    if ((parsed.protocol === 'http:' || parsed.protocol === 'https:') && allowedOrigins.has(parsed.origin)) {
      return { ok: true, url: parsed.toString() };
    }
    return { ok: false, error: 'URL de retour non autorisée.' };
  } catch {
    return { ok: false, error: 'URL de retour invalide.' };
  }
}

export function createMonetizationRouter(deps: {
  requireStrictAuth: express.RequestHandler;
  requirePrimaryAdmin: express.RequestHandler;
}) {
  const router = express.Router();
  const { requireStrictAuth, requirePrimaryAdmin } = deps;

  // Public catalog of active modules, capabilities, billing modes & PAYG credit packs
  router.get('/catalog', async (_req, res) => {
    try {
      const catalog = await getMonetizationCatalogSnapshot();
      res.json({ success: true, catalog });
    } catch (err: any) {
      console.error('[Monetization] GET /catalog error:', err?.message || err);
      res.status(500).json({ error: 'Impossible de charger le catalogue de monétisation.' });
    }
  });

  // Public PAYG credit packs (independent from subscriptions)
  router.get('/packs', async (_req, res) => {
    try {
      const catalog = await getMonetizationCatalogSnapshot();
      res.json({ success: true, packs: catalog.creditPacks });
    } catch (err: any) {
      console.error('[Monetization] GET /packs error:', err?.message || err);
      res.status(500).json({ error: 'Impossible de charger les packs de crédits.' });
    }
  });

  // Authenticated PAYG credit pack checkout via Moneroo (strict DB price & server-verified identity)
  router.post('/packs/checkout', requireStrictAuth, async (req: any, res) => {
    try {
      const dbUser = req.dbUser;
      const verifiedEmail = String(dbUser?.email || '').trim().toLowerCase();
      if (!dbUser?.id || !verifiedEmail || !verifiedEmail.includes('@')) {
        return res.status(401).json({
          success: false,
          code: 'UNAUTHENTICATED',
          error: 'Compte authentifié requis pour acheter un pack de crédits.',
        });
      }

      const packId = String(req.body?.packId || '').trim();
      if (!packId || packId.length > 60) {
        return res.status(400).json({ success: false, error: 'Identifiant du pack de crédits invalide.' });
      }

      await ensureMonetizationDatabaseInitialized();
      const packRes = await pool.query(
        `SELECT id, slug, name, credits_amount, price, currency, is_active
         FROM credit_packs
         WHERE id = $1 AND is_active = TRUE
         LIMIT 1`,
        [packId]
      );
      const pack = packRes.rows[0];
      if (!pack || Number(pack.price) <= 0 || Number(pack.credits_amount) <= 0) {
        return res.status(404).json({
          success: false,
          code: 'INVALID_CREDIT_PACK',
          error: 'Pack de crédits introuvable ou inactif.',
        });
      }

      const returnCheck = validateSafeReturnUrl(
        req,
        req.body?.returnUrl,
        `?monerooPaymentStatus=pending&pack=${encodeURIComponent(pack.id)}`
      );
      if (returnCheck.ok === false) {
        return res.status(400).json({ success: false, code: 'INVALID_RETURN_URL', error: returnCheck.error });
      }

      const MONEROO_SECRET_KEY =
        process.env.MONEROO_SECRET_KEY ||
        process.env.MONEROO_API_KEY_SECRET_SANDBOX ||
        process.env.MONEROO_API_KEY_SECRET_PRODUCTION;

      if (!MONEROO_SECRET_KEY) {
        return res.status(500).json({
          success: false,
          error: 'Clé secrète Moneroo non configurée sur le serveur.',
        });
      }

      const amount = Number(pack.price);
      const currency = String(pack.currency || 'XOF').trim().toUpperCase();
      const creditsAmount = Math.floor(Number(pack.credits_amount));
      const referenceId = `payg_init_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;

      const payload = {
        amount,
        currency,
        description: `${pack.name} (${creditsAmount} crédits indépendants)`,
        customer: {
          email: verifiedEmail,
          first_name: String(req.body?.firstName || verifiedEmail.split('@')[0] || 'Client').slice(0, 80),
          last_name: String(req.body?.lastName || 'Simplify').slice(0, 80),
        },
        return_url: returnCheck.url,
        metadata: {
          payment_type: 'credit_pack',
          pack_id: pack.id,
          credits_amount: String(creditsAmount),
          user_id: String(dbUser.id),
          email: verifiedEmail,
          reference_id: referenceId,
        },
      };

      const response = await fetch('https://api.moneroo.io/v1/payments/initialize', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${MONEROO_SECRET_KEY}`,
          'Accept': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const errText = await response.text();
        let errorMsg = 'Erreur Moneroo inconnue';
        try {
          const parsed = JSON.parse(errText);
          errorMsg = parsed.message || parsed.error || errText;
        } catch {
          errorMsg = errText;
        }
        return res.status(response.status).json({
          success: false,
          error: 'Erreur Moneroo: ' + errorMsg,
        });
      }

      const data = await response.json();
      res.json({
        success: true,
        checkoutUrl: data?.data?.checkout_url || null,
        data: data?.data || data,
        pack: {
          id: pack.id,
          name: pack.name,
          creditsAmount,
          price: amount,
          currency,
        },
      });
    } catch (err: any) {
      console.error('[Monetization] POST /packs/checkout error:', err?.message || err);
      res.status(500).json({ success: false, error: 'Impossible d’initialiser le paiement du pack de crédits.' });
    }
  });

  // Authenticated one-time welcome bonus claim (25 credits into `bonus` bucket, strictly idempotent)
  router.post('/welcome-bonus/claim', requireStrictAuth, async (req: any, res) => {
    try {
      const dbUser = req.dbUser;
      if (!dbUser?.id) {
        return res.status(401).json({ success: false, error: 'Authentification requise.' });
      }
      const result = await grantWalletCredits({
        userId: dbUser.id,
        bucket: 'bonus',
        amount: 25,
        idempotencyKey: `welcome_bonus_user_${dbUser.id}`,
        referenceId: `welcome_bonus_user_${dbUser.id}`,
        markWelcomeBonusClaimed: true,
        metadata: {
          source: 'welcome_bonus_free_tier',
          note: 'Bonus initial unique de bienvenue (25 crédits)',
        },
      });

      res.json({
        success: true,
        alreadyClaimed: result.alreadyProcessed,
        granted: result.granted,
        wallet: result.wallet,
      });
    } catch (err: any) {
      console.error('[Monetization] POST /welcome-bonus/claim error:', err?.message || err);
      res.status(500).json({ success: false, error: 'Impossible de réclamer le bonus de bienvenue.' });
    }
  });

  // Authenticated user wallet (bonus / subscription / purchased) + decoupled entitlements + recent ledger
  router.get('/me', requireStrictAuth, async (req: any, res) => {
    try {
      const dbUser = req.dbUser;
      if (!dbUser?.id) {
        return res.status(401).json({ error: 'Authentification requise.' });
      }
      const [overview, ledger] = await Promise.all([
        getUserMonetizationOverview(dbUser.id, dbUser.email, dbUser.role),
        getUserCreditLedger(dbUser.id, 40),
      ]);
      res.json({ success: true, ...overview, recentLedger: ledger });
    } catch (err: any) {
      console.error('[Monetization] GET /me error:', err?.message || err);
      res.status(500).json({ error: 'Impossible de récupérer votre portefeuille de crédits et droits.' });
    }
  });

  // Authenticated capability access pre-check (supports all 6 billing modes)
  router.post('/evaluate', requireStrictAuth, async (req: any, res) => {
    try {
      const dbUser = req.dbUser;
      if (!dbUser?.id) {
        return res.status(401).json({ error: 'Authentification requise.' });
      }
      const capabilityCode = String(req.body?.capabilityCode || '').trim();
      if (!capabilityCode || capabilityCode.length > 80) {
        return res.status(400).json({ error: 'Code de capacité invalide ou manquant.' });
      }
      const unitsRaw = req.body?.units !== undefined ? Number(req.body.units) : 1;
      const units = Number.isFinite(unitsRaw) && unitsRaw > 0 ? Math.min(1000, Math.floor(unitsRaw)) : 1;
      const projectId = req.body?.projectId ? String(req.body.projectId).trim().slice(0, 80) : undefined;

      const decision = await evaluateCapabilityAccess({
        userId: dbUser.id,
        capabilityCode,
        units,
        projectId,
        email: dbUser.email,
        role: dbUser.role,
      });

      res.json({ success: true, decision });
    } catch (err: any) {
      console.error('[Monetization] POST /evaluate error:', err?.message || err);
      res.status(500).json({ error: 'Erreur lors de l’évaluation des droits d’accès.' });
    }
  });

  // Primary-admin-only: inspect uncertain AI operations awaiting reconciliation
  router.get('/operations/reconciliation', requireStrictAuth, requirePrimaryAdmin, async (req, res) => {
    try {
      const limit = Math.min(200, Math.max(1, Number(req.query.limit || 50)));
      const operations = await listPendingReconciliationOperations(limit);
      res.json({ success: true, count: operations.length, operations });
    } catch (err: any) {
      console.error('[Monetization] GET /operations/reconciliation error:', err?.message || err);
      res.status(500).json({ error: 'Impossible de lister les opérations en attente de réconciliation.' });
    }
  });

  // Primary-admin-only: trigger stale lock reconciliation scan
  router.post('/operations/reconcile', requireStrictAuth, requirePrimaryAdmin, async (_req, res) => {
    try {
      const summary = await reconcileStaleOperations();
      res.json({ success: true, summary });
    } catch (err: any) {
      console.error('[Monetization] POST /operations/reconcile error:', err?.message || err);
      res.status(500).json({ error: 'Échec du scan de réconciliation.' });
    }
  });

  // Primary-admin-only: resolve a specific pending_reconciliation AI operation
  router.post('/operations/:id/resolve', requireStrictAuth, requirePrimaryAdmin, async (req: any, res) => {
    try {
      const operationId = String(req.params.id || '').trim();
      const action = String(req.body?.action || '').trim();
      const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 300) : '';

      if (action !== 'mark_reconciled' && action !== 'refund_and_reconcile') {
        return res.status(400).json({
          success: false,
          error: 'Action de réconciliation invalide (mark_reconciled ou refund_and_reconcile attendu).',
        });
      }

      const result = await resolvePendingReconciliationOperation({
        operationId,
        action,
        adminUserId: Number(req.dbUser?.id || 0),
        adminEmail: String(req.dbUser?.email || 'admin'),
        note,
      });

      if (!result.success) {
        const statusCode = result.error === 'OPERATION_NOT_FOUND' ? 404 : 400;
        return res.status(statusCode).json({
          success: false,
          error: result.error || 'Résolution impossible.',
          operation: result.operation,
        });
      }

      res.json(result);
    } catch (err: any) {
      console.error('[Monetization] POST /operations/:id/resolve error:', err?.message || err);
      res.status(500).json({ success: false, error: 'Erreur lors de la résolution de l’opération.' });
    }
  });

  // Primary-admin-only: AI provider costs, credits consumption & gross margin analytics
  router.get('/analytics/margins', requireStrictAuth, requirePrimaryAdmin, async (req, res) => {
    try {
      const periodDays = parseMarginsPeriodDays(req.query.days);
      const analytics = await getMonetizationMarginsAnalytics(periodDays);
      res.json({ success: true, analytics });
    } catch (err: any) {
      console.error('[Monetization] GET /analytics/margins error:', err?.message || err);
      res.status(500).json({
        success: false,
        error: 'Impossible de calculer les statistiques de coûts et marges IA.',
      });
    }
  });

  // Primary-admin-only: Phase 5 guardrails, provider budgets & alerts overview
  router.get('/guardrails', requireStrictAuth, requirePrimaryAdmin, async (_req, res) => {
    try {
      const overview = await getGuardrailsOverview();
      res.json({ success: true, overview });
    } catch (err: any) {
      console.error('[Monetization] GET /guardrails error:', err?.message || err);
      res.status(500).json({
        success: false,
        error: 'Impossible de charger les garde-fous financiers et alertes.',
      });
    }
  });

  // Primary-admin-only: Hot-update daily ceilings, concurrency caps & provider USD budgets
  router.patch('/guardrails/policies', requireStrictAuth, requirePrimaryAdmin, async (req: any, res) => {
    try {
      const scopeType = String(req.body?.scopeType || '').trim() as GuardrailScopeType;
      const scopeKey = String(req.body?.scopeKey || '').trim();
      const result = await updateGuardrailPolicy({
        scopeType,
        scopeKey,
        dailyUserOpsLimit: req.body?.dailyUserOpsLimit,
        dailyUserCreditsLimit: req.body?.dailyUserCreditsLimit,
        maxConcurrentUserOps: req.body?.maxConcurrentUserOps,
        dailyProviderBudgetUsd: req.body?.dailyProviderBudgetUsd,
        dailyProviderOpsLimit: req.body?.dailyProviderOpsLimit,
        alertThresholdPct: req.body?.alertThresholdPct,
        autoSuspendOnBudget: req.body?.autoSuspendOnBudget,
        autoSuspendErrorRatePct: req.body?.autoSuspendErrorRatePct,
        adminEmail: String(req.dbUser?.email || 'admin'),
      });
      if (!result.success) {
        return res.status(400).json(result);
      }
      res.json(result);
    } catch (err: any) {
      console.error('[Monetization] PATCH /guardrails/policies error:', err?.message || err);
      res.status(500).json({
        success: false,
        error: 'Impossible de mettre à jour la politique de garde-fou.',
      });
    }
  });

  // Primary-admin-only: Manually suspend or immediately resume a provider, capability or global scope
  router.post('/guardrails/suspension', requireStrictAuth, requirePrimaryAdmin, async (req: any, res) => {
    try {
      const scopeType = String(req.body?.scopeType || '').trim() as GuardrailScopeType;
      const scopeKey = String(req.body?.scopeKey || '').trim();
      const suspended = Boolean(req.body?.suspended);
      const reason = typeof req.body?.reason === 'string' ? req.body.reason : undefined;
      const autoResumeMinutes =
        req.body?.autoResumeMinutes !== undefined ? Number(req.body.autoResumeMinutes) : null;

      const result = await setGuardrailSuspension({
        scopeType,
        scopeKey,
        suspended,
        reason,
        autoResumeMinutes: Number.isFinite(autoResumeMinutes as number) ? autoResumeMinutes : null,
        adminEmail: String(req.dbUser?.email || 'admin'),
      });
      if (!result.success) {
        return res.status(400).json(result);
      }
      res.json(result);
    } catch (err: any) {
      console.error('[Monetization] POST /guardrails/suspension error:', err?.message || err);
      res.status(500).json({
        success: false,
        error: 'Impossible de modifier l’état de suspension.',
      });
    }
  });

  // Primary-admin-only: Acknowledge or resolve a guardrail alert
  router.post('/guardrails/alerts/:id/status', requireStrictAuth, requirePrimaryAdmin, async (req: any, res) => {
    try {
      const alertId = Number(req.params.id);
      const status = String(req.body?.status || '').trim();
      if (status !== 'acknowledged' && status !== 'resolved') {
        return res.status(400).json({
          success: false,
          error: 'Statut d’alerte invalide (acknowledged ou resolved attendu).',
        });
      }
      const result = await updateGuardrailAlertStatus({
        alertId,
        status,
        adminEmail: String(req.dbUser?.email || 'admin'),
      });
      if (!result.success) {
        return res.status(404).json(result);
      }
      res.json(result);
    } catch (err: any) {
      console.error('[Monetization] POST /guardrails/alerts/:id/status error:', err?.message || err);
      res.status(500).json({
        success: false,
        error: 'Impossible de mettre à jour le statut de l’alerte.',
      });
    }
  });

  // Primary-admin-only: Phase 6 consolidated production readiness & compliance audit
  router.get('/readiness', requireStrictAuth, requirePrimaryAdmin, async (_req, res) => {
    try {
      const audit = await getProductionReadinessAudit();
      res.json({ success: true, audit });
    } catch (err: any) {
      console.error('[Monetization] GET /readiness error:', err?.message || err);
      res.status(500).json({
        success: false,
        error: 'Impossible de générer le rapport de conformité production.',
      });
    }
  });

  // Primary-admin-only: Phase 6 idempotent, non-destructive batch sync of legacy api_credits into credit_wallets
  router.post('/readiness/sync-wallets', requireStrictAuth, requirePrimaryAdmin, async (req: any, res) => {
    try {
      const adminEmail = String(req.dbUser?.email || 'admin');
      const result = await syncAllLegacyWalletsBatch(adminEmail);
      res.json(result);
    } catch (err: any) {
      console.error('[Monetization] POST /readiness/sync-wallets error:', err?.message || err);
      res.status(500).json({
        success: false,
        error: 'Impossible de synchroniser les portefeuilles historiques.',
      });
    }
  });

  // Primary-admin-only: Phase 6 accounting CSV exports (margins, alerts, operations)
  router.get('/exports/csv', requireStrictAuth, requirePrimaryAdmin, async (req, res) => {
    try {
      const rawType = String(req.query.type || 'margins').trim().toLowerCase();
      if (rawType !== 'margins' && rawType !== 'alerts' && rawType !== 'operations') {
        return res.status(400).json({
          success: false,
          error: 'Type d’export invalide (margins, alerts ou operations attendu).',
        });
      }
      const type = rawType as AccountingCsvType;
      const periodDays = parseMarginsPeriodDays(req.query.days);

      let csvContent = '';
      if (type === 'margins') {
        csvContent = await exportMarginsAccountingCsv(periodDays);
      } else if (type === 'alerts') {
        csvContent = await exportGuardrailsAlertsCsv(periodDays);
      } else {
        csvContent = await exportOperationsLedgerCsv(periodDays);
      }

      const dateStamp = new Date().toISOString().slice(0, 10);
      const periodTag = periodDays === 0 ? 'all' : `${periodDays}j`;
      const filename = `simplify-monetization-${type}-${periodTag}-${dateStamp}.csv`;

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).send(csvContent);
    } catch (err: any) {
      console.error('[Monetization] GET /exports/csv error:', err?.message || err);
      res.status(500).json({
        success: false,
        error: 'Impossible de générer l’export CSV comptable.',
      });
    }
  });

  return router;
}

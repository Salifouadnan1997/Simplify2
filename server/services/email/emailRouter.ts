import express from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { getTurboSmtpRegion } from '../../../lib/sendEmail.js';
import { listEmailAuditLogs } from './emailAuditStore.ts';
import {
  getTurboSmtpConfigurationSummary,
  isTurboSmtpConfigured,
  sendAdminTestEmail,
  sendLoginAlertEmailToUser,
  sendLogoutNotificationEmailToUser,
  sendNotificationEmailToUser,
  sendPasswordResetEmailForUser,
  sendWelcomeEmailToUser,
  verifySenderDomainDns,
} from './emailService.ts';

export function createEmailRouter(deps: {
  requireStrictAuth: express.RequestHandler;
  requirePrimaryAdmin: express.RequestHandler;
}): express.Router {
  const router = express.Router();

  const emailRateLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 15,
    standardHeaders: true,
    legacyHeaders: false,
    validate: {
      xForwardedForHeader: false,
      forwardedHeader: false,
    },
    keyGenerator: (req: any) => {
      if (req.dbUser?.id) return `user:${req.dbUser.id}`;
      return ipKeyGenerator(String(req.ip || req.socket?.remoteAddress || '127.0.0.1'));
    },
    message: {
      ok: false,
      error: "Trop de requêtes d'envoi d'e-mails. Veuillez réessayer dans quelques minutes.",
    },
  });

  /**
   * GET /api/email/logs
   * Strictly restricted to Primary Administrators (`users.role === 'admin'`).
   * Returns PostgreSQL delivery audit logs and summary counters without exposing secrets.
   */
  router.get('/logs', deps.requirePrimaryAdmin, async (req: any, res: express.Response) => {
    try {
      const limit = Number(req.query?.limit || 50);
      const status = typeof req.query?.status === 'string' ? req.query.status.trim() : undefined;
      const eventType =
        typeof req.query?.eventType === 'string' ? req.query.eventType.trim() : undefined;

      const data = await listEmailAuditLogs({ limit, status, eventType });
      return res.json({
        ok: true,
        configured: isTurboSmtpConfigured(),
        config: getTurboSmtpConfigurationSummary(),
        region: getTurboSmtpRegion(),
        summary: data.summary,
        logs: data.logs,
      });
    } catch (err: any) {
      console.error('[EmailRouter] Failed to read email audit logs:', err?.message || err);
      return res.status(500).json({
        ok: false,
        error: "Impossible de charger le journal d'audit des e-mails.",
      });
    }
  });

  /**
   * GET /api/email/dns-status
   * Strictly restricted to Primary Administrators (`users.role === 'admin'`).
   * Checks live DNS propagation of `turbo-smtp._domainkey.<domain>` -> `pro.turbo-smtp.com` and SPF.
   */
  router.get('/dns-status', deps.requirePrimaryAdmin, async (req: any, res: express.Response) => {
    try {
      const domainQuery = typeof req.query?.domain === 'string' ? req.query.domain.trim() : undefined;
      const dns = await verifySenderDomainDns(domainQuery);
      return res.json({
        ok: true,
        config: getTurboSmtpConfigurationSummary(),
        dns,
      });
    } catch (err: any) {
      console.error('[EmailRouter] DNS status check warning:', err?.message || err);
      return res.status(500).json({
        ok: false,
        error: 'Impossible de vérifier les enregistrements DNS pour le moment.',
      });
    }
  });

  /**
   * POST /api/email/test
   * Strictly restricted to Primary Administrators (`users.role === 'admin'`).
   * Dispatches a diagnostic email strictly to the authenticated admin's DB-verified email.
   */
  router.post(
    '/test',
    deps.requirePrimaryAdmin,
    emailRateLimiter,
    async (req: any, res: express.Response) => {
      try {
        if (!isTurboSmtpConfigured()) {
          return res.status(503).json({
            ok: false,
            error: "Variables serveur TURBOSMTP_CONSUMER_KEY, TURBOSMTP_CONSUMER_SECRET et TURBOSMTP_FROM requises.",
          });
        }

        const adminUserId = Number(req.dbUser?.id || 0);
        const result = await sendAdminTestEmail(adminUserId);
        if (!result.ok) {
          return res.status(400).json({
            ok: false,
            error: "Votre compte administrateur n'a pas d'adresse e-mail valide pour recevoir le test.",
          });
        }

        return res.json({ ok: true });
      } catch (err: any) {
        return res.status(500).json({
          ok: false,
          error: err?.response?.data?.message || "Échec de l'envoi de l'e-mail de test turboSMTP.",
        });
      }
    }
  );

  /**
   * POST /api/email/welcome
   * Sends a welcome email strictly to the authenticated user's DB-verified address.
   * Any client-supplied `email` or `to` field is deliberately ignored.
   */
  router.post(
    '/welcome',
    deps.requireStrictAuth,
    emailRateLimiter,
    async (req: any, res: express.Response) => {
      try {
        if (!isTurboSmtpConfigured()) {
          return res.status(503).json({
            ok: false,
            error: "Service d'envoi d'e-mails non configuré sur le serveur.",
          });
        }

        const userId = Number(req.dbUser?.id || 0);
        const result = await sendWelcomeEmailToUser(userId, { idempotent: true });
        if (!result.ok) {
          const status = result.reason === 'NON_DELIVERABLE_OR_UNKNOWN_USER' ? 400 : 500;
          return res.status(status).json({
            ok: false,
            error:
              result.reason === 'NON_DELIVERABLE_OR_UNKNOWN_USER'
                ? 'Aucune adresse e-mail valide associée à votre compte.'
                : "Échec de l'envoi de l'e-mail de bienvenue.",
          });
        }

        return res.json({ ok: true, alreadySent: Boolean(result.alreadySent) });
      } catch {
        return res.status(500).json({ ok: false });
      }
    }
  );

  /**
   * POST /api/email/password-reset
   * Generates a Firebase password reset link and sends it strictly to the authenticated
   * user's DB-verified email address.
   */
  router.post(
    '/password-reset',
    deps.requireStrictAuth,
    emailRateLimiter,
    async (req: any, res: express.Response) => {
      try {
        if (!isTurboSmtpConfigured()) {
          return res.status(503).json({
            ok: false,
            error: "Service d'envoi d'e-mails non configuré sur le serveur.",
          });
        }

        const userId = Number(req.dbUser?.id || 0);
        const result = await sendPasswordResetEmailForUser(userId);
        if (!result.ok) {
          if (result.reason === 'NON_DELIVERABLE_OR_UNKNOWN_USER') {
            return res.status(400).json({
              ok: false,
              error: 'Aucune adresse e-mail valide associée à votre compte.',
            });
          }
          return res.status(500).json({
            ok: false,
            error: "Impossible d'envoyer le lien de réinitialisation pour le moment.",
          });
        }

        return res.json({ ok: true });
      } catch {
        return res.status(500).json({ ok: false });
      }
    }
  );

  /**
   * POST /api/email/notification
   * Sends a notification email strictly to a DB-verified user:
   * - Standard authenticated user: always sent to their own DB-verified email (`req.dbUser.id`)
   * - Admin (`req.dbUser.role === 'admin'`): may optionally pass `targetUserId` (DB integer ID)
   * Raw unverified recipient email addresses from `req.body` are never accepted.
   */
  router.post(
    '/notification',
    deps.requireStrictAuth,
    emailRateLimiter,
    async (req: any, res: express.Response) => {
      try {
        if (!isTurboSmtpConfigured()) {
          return res.status(503).json({
            ok: false,
            error: "Service d'envoi d'e-mails non configuré sur le serveur.",
          });
        }

        const subject = typeof req.body?.subject === 'string' ? req.body.subject.trim() : '';
        const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
        if (!subject || subject.length > 160 || !message || message.length > 4000) {
          return res.status(400).json({
            ok: false,
            error: 'Objet (1-160 caractères) et message (1-4000 caractères) requis.',
          });
        }

        let targetUserId = Number(req.dbUser?.id || 0);
        if (req.body?.targetUserId !== undefined && req.body?.targetUserId !== null) {
          if (req.dbUser?.role !== 'admin') {
            return res.status(403).json({
              ok: false,
              error: 'Seul un administrateur peut cibler un autre utilisateur enregistré.',
            });
          }
          const parsedTarget = Number(req.body.targetUserId);
          if (!Number.isInteger(parsedTarget) || parsedTarget <= 0) {
            return res.status(400).json({
              ok: false,
              error: 'Identifiant utilisateur cible invalide.',
            });
          }
          targetUserId = parsedTarget;
        }

        const result = await sendNotificationEmailToUser({
          userId: targetUserId,
          subject,
          message,
        });

        if (!result.ok) {
          const status = result.reason === 'NON_DELIVERABLE_OR_UNKNOWN_USER' ? 404 : 500;
          return res.status(status).json({
            ok: false,
            error:
              result.reason === 'NON_DELIVERABLE_OR_UNKNOWN_USER'
                ? 'Destinataire introuvable ou sans adresse e-mail valide.'
                : "Échec de l'envoi de la notification.",
          });
        }

        return res.json({ ok: true });
      } catch {
        return res.status(500).json({ ok: false });
      }
    }
  );

  /**
   * POST /api/email/login-notice
   * Dispatches a login security alert strictly to the authenticated user's DB-verified address.
   */
  router.post(
    '/login-notice',
    deps.requireStrictAuth,
    emailRateLimiter,
    async (req: any, res: express.Response) => {
      try {
        const userId = Number(req.dbUser?.id || 0);
        const rawUa = String(req.headers?.['user-agent'] || '').replace(/[\r\n]+/g, ' ').trim();
        const deviceLabel = rawUa ? rawUa.slice(0, 90) : 'Navigateur Web';
        const result = await sendLoginAlertEmailToUser({ userId, deviceLabel });
        return res.json({ ok: true, sent: Boolean(result.ok && !result.skipped), reason: result.reason });
      } catch (err: any) {
        console.warn('[EmailRouter] login-notice non-blocking error:', err?.message || err);
        return res.json({ ok: false });
      }
    }
  );

  /**
   * POST /api/email/logout-notice
   * Dispatches a logout confirmation email strictly to the authenticated user's DB-verified address.
   */
  router.post(
    '/logout-notice',
    deps.requireStrictAuth,
    emailRateLimiter,
    async (req: any, res: express.Response) => {
      try {
        const userId = Number(req.dbUser?.id || 0);
        const result = await sendLogoutNotificationEmailToUser(userId);
        return res.json({ ok: true, sent: Boolean(result.ok && !result.skipped), reason: result.reason });
      } catch (err: any) {
        console.warn('[EmailRouter] logout-notice non-blocking error:', err?.message || err);
        return res.json({ ok: false });
      }
    }
  );

  return router;
}

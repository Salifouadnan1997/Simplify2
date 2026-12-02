/**
 * Simplify Global Administration — Security, 2FA TOTP & Audit Router (`/api/admin/security/*`).
 */

import express from 'express';
import { resolveAdminAccessForUser } from '../admin-collaborators/adminCollaboratorStore.ts';
import {
  acknowledgeSecurityEvent,
  beginTotpEnrollment,
  confirmAndEnableTotpEnrollment,
  createRequireAdminStepUpMiddleware,
  describeUserAgent,
  disableAdminTwoFactor,
  extractClientIp,
  getAdminSecurityDashboard,
  getAdminTwoFactorStatusForUser,
  recordAdminSessionAndDetectAnomaly,
  recordSecurityEvent,
  revokeAdminSecuritySession,
  updateAdminSecurityPolicy,
  verifyAdminTwoFactorOrStepUp,
} from './adminSecurityService.ts';
import { consumePersistentRateLimit } from './persistentGuardrails.ts';
import { getPostgresTlsStatusSummary } from '../../../src/db/index.ts';
import { getPostgresRlsDiagnostics } from './postgresRlsService.ts';
import { getClamAvDiagnostics } from './clamavScanner.ts';

export interface AdminSecurityRouterDeps {
  requireStrictAuth: express.RequestHandler;
  requirePrimaryAdmin: express.RequestHandler;
}

export function createAdminSecurityRouter(
  deps: AdminSecurityRouterDeps
): express.Router {
  const router = express.Router();

  // Allows Primary Admin OR active Administrative Collaborator (never meeting collaborators)
  const requireAdminOrCollaborator: express.RequestHandler = async (
    req: any,
    res,
    next
  ) => {
    deps.requireStrictAuth(req, res, async () => {
      try {
        const dbUser = req.dbUser;
        const uid = String(dbUser?.uid || req.user?.uid || '');
        const email = String(dbUser?.email || req.userEmail || '');
        const access = await resolveAdminAccessForUser({ uid, email, dbUser });
        if (access.level !== 'primary_admin' && access.level !== 'admin_collaborator') {
          void recordSecurityEvent({
            severity: 'warning',
            category: 'admin_access_denied',
            actorUid: uid || null,
            actorEmail: email || null,
            actorType: 'standard',
            ipAddress: extractClientIp(req),
            deviceLabel: describeUserAgent(String(req.headers['user-agent'] || '')),
            summary: `Tentative d’accès non autorisée au Centre de Sécurité par ${email || uid}.`,
            details: { path: req.originalUrl },
          });
          return res.status(403).json({
            success: false,
            code: 'ADMIN_ROLE_REQUIRED',
            error: 'Accès réservé aux administrateurs et collaborateurs administratifs.',
          });
        }
        req.adminUser = dbUser;
        req.adminAccess = access;
        return next();
      } catch (err: any) {
        return res.status(503).json({
          success: false,
          error: err?.message || 'Erreur de vérification des privilèges.',
        });
      }
    });
  };

  // Current user's own 2FA & session status
  router.get('/status', requireAdminOrCollaborator, async (req: any, res) => {
    try {
      const dbUser = req.dbUser;
      const uid = String(dbUser?.uid || req.user?.uid || '');
      const email = String(dbUser?.email || req.userEmail || '');
      const actorType =
        req.adminAccess?.level === 'admin_collaborator'
          ? 'admin_collaborator'
          : 'primary_admin';

      const sessionState = await recordAdminSessionAndDetectAnomaly({
        uid,
        userId: dbUser?.id || null,
        email,
        actorType,
        req,
      });

      if (sessionState.revoked) {
        return res.status(401).json({
          success: false,
          code: 'ADMIN_SESSION_REVOKED',
          error: 'Cette session administrative a été révoquée. Veuillez vous reconnecter.',
        });
      }

      const status = await getAdminTwoFactorStatusForUser({ uid, actorType, req });
      return res.json({ success: true, status });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Impossible de récupérer le statut 2FA.',
      });
    }
  });

  // Start TOTP setup (returns QR data URL + manual Base32 secret)
  router.post('/2fa/setup', requireAdminOrCollaborator, async (req: any, res) => {
    try {
      const dbUser = req.dbUser;
      const uid = String(dbUser?.uid || req.user?.uid || '');
      const email = String(dbUser?.email || req.userEmail || '');
      const setup = await beginTotpEnrollment({
        uid,
        userId: dbUser?.id || null,
        email,
      });
      return res.json({
        success: true,
        secretBase32: setup.secretBase32,
        otpauthUrl: setup.otpauthUrl,
        qrDataUrl: setup.qrDataUrl,
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Impossible de préparer la configuration 2FA.',
      });
    }
  });

  // Confirm enrollment with 6-digit TOTP code -> returns 8 one-time recovery codes + stepUpToken
  router.post('/2fa/verify-enroll', requireAdminOrCollaborator, async (req: any, res) => {
    try {
      const dbUser = req.dbUser;
      const uid = String(dbUser?.uid || req.user?.uid || '');
      const email = String(dbUser?.email || req.userEmail || '');
      const actorType =
        req.adminAccess?.level === 'admin_collaborator'
          ? 'admin_collaborator'
          : 'primary_admin';

      const rateCheck = await consumePersistentRateLimit(`2fa_enroll:${uid}`, 12, 15 * 60 * 1000);
      if (!rateCheck.allowed) {
        return res.status(429).json({
          success: false,
          error: 'Trop de tentatives 2FA. Veuillez patienter quelques minutes.',
        });
      }

      const code = String(req.body?.code || '').trim();
      const result = await confirmAndEnableTotpEnrollment({
        uid,
        userId: dbUser?.id || null,
        email,
        actorType,
        code,
        req,
      });

      return res.json({
        success: true,
        backupCodes: result.backupCodes,
        stepUpToken: result.stepUpToken,
        stepUpExpiresAt: result.stepUpExpiresAt,
      });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        error: err?.message || 'Validation 2FA impossible.',
      });
    }
  });

  // Verify TOTP / recovery code / fresh step-up confirmation
  router.post('/2fa/verify', requireAdminOrCollaborator, async (req: any, res) => {
    try {
      const dbUser = req.dbUser;
      const uid = String(dbUser?.uid || req.user?.uid || '');
      const email = String(dbUser?.email || req.userEmail || '');
      const actorType =
        req.adminAccess?.level === 'admin_collaborator'
          ? 'admin_collaborator'
          : 'primary_admin';

      const rateCheck = await consumePersistentRateLimit(`2fa_verify:${uid}`, 15, 15 * 60 * 1000);
      if (!rateCheck.allowed) {
        return res.status(429).json({
          success: false,
          error: 'Trop de tentatives de vérification 2FA. Veuillez patienter.',
        });
      }

      const authTime = typeof req.user?.auth_time === 'number' ? req.user.auth_time : null;
      const firebaseAuthAgeSeconds = authTime ? Math.max(0, Math.floor(Date.now() / 1000 - authTime)) : null;

      const result = await verifyAdminTwoFactorOrStepUp({
        uid,
        userId: dbUser?.id || null,
        email,
        actorType,
        code: typeof req.body?.code === 'string' ? req.body.code : undefined,
        recoveryCode:
          typeof req.body?.recoveryCode === 'string' ? req.body.recoveryCode : undefined,
        confirmFreshAuth: Boolean(req.body?.confirmFreshAuth),
        firebaseAuthAgeSeconds,
        req,
      });

      return res.json({
        success: true,
        ...result,
      });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        error: err?.message || 'Vérification 2FA échouée.',
      });
    }
  });

  // Disable own TOTP 2FA (requires current 6-digit TOTP or recovery code)
  router.post('/2fa/disable', requireAdminOrCollaborator, async (req: any, res) => {
    try {
      const dbUser = req.dbUser;
      const uid = String(dbUser?.uid || req.user?.uid || '');
      const email = String(dbUser?.email || req.userEmail || '');
      const actorType =
        req.adminAccess?.level === 'admin_collaborator'
          ? 'admin_collaborator'
          : 'primary_admin';

      await disableAdminTwoFactor({
        uid,
        email,
        actorType,
        code: String(req.body?.code || '').trim(),
        req,
      });
      return res.json({ success: true });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        error: err?.message || 'Impossible de désactiver la 2FA.',
      });
    }
  });

  // ── Primary Administrator Security Center Dashboard & Controls ──

  router.get('/dashboard', deps.requirePrimaryAdmin, async (req: any, res) => {
    try {
      const dbUser = req.dbUser;
      const uid = String(dbUser?.uid || req.user?.uid || '');
      const status = await getAdminTwoFactorStatusForUser({
        uid,
        actorType: 'primary_admin',
        req,
      });
      const [dashboard, postgresRls, clamAv] = await Promise.all([
        getAdminSecurityDashboard({
          currentSessionId: status.currentSessionId,
          severityFilter: typeof req.query?.severity === 'string' ? req.query.severity : null,
          limit: req.query?.limit ? Number(req.query.limit) : 80,
        }),
        getPostgresRlsDiagnostics(),
        getClamAvDiagnostics(false),
      ]);
      return res.json({
        success: true,
        selfStatus: status,
        ...dashboard,
        infrastructure: {
          postgresTls: getPostgresTlsStatusSummary(),
          postgresRls,
          clamAv,
        },
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Impossible de charger le tableau de sécurité.',
      });
    }
  });

  router.post('/clamav/ping', deps.requirePrimaryAdmin, async (_req, res) => {
    try {
      const clamAv = await getClamAvDiagnostics(true);
      return res.json({ success: true, clamAv });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Impossible de contacter ClamAV.',
      });
    }
  });

  router.put(
    '/policy',
    deps.requirePrimaryAdmin,
    createRequireAdminStepUpMiddleware('update_security_policy'),
    async (req: any, res) => {
      try {
        const dbUser = req.dbUser;
        const uid = String(dbUser?.uid || req.user?.uid || '');
        const email = String(dbUser?.email || req.userEmail || '');
        const policy = await updateAdminSecurityPolicy(
          {
            requireTwoFactorForPrimaryAdmins:
              req.body?.requireTwoFactorForPrimaryAdmins !== undefined
                ? Boolean(req.body.requireTwoFactorForPrimaryAdmins)
                : undefined,
            requireTwoFactorForCollaborators:
              req.body?.requireTwoFactorForCollaborators !== undefined
                ? Boolean(req.body.requireTwoFactorForCollaborators)
                : undefined,
            requireStepUpForSensitiveActions:
              req.body?.requireStepUpForSensitiveActions !== undefined
                ? Boolean(req.body.requireStepUpForSensitiveActions)
                : undefined,
            stepUpTtlMinutes:
              req.body?.stepUpTtlMinutes !== undefined
                ? Number(req.body.stepUpTtlMinutes)
                : undefined,
            alertOnNewDeviceOrIp:
              req.body?.alertOnNewDeviceOrIp !== undefined
                ? Boolean(req.body.alertOnNewDeviceOrIp)
                : undefined,
          },
          {
            uid,
            email,
            ip: extractClientIp(req),
            deviceLabel: describeUserAgent(String(req.headers['user-agent'] || '')),
          }
        );
        return res.json({ success: true, policy });
      } catch (err: any) {
        return res.status(400).json({
          success: false,
          error: err?.message || 'Impossible de mettre à jour la politique de sécurité.',
        });
      }
    }
  );

  router.post(
    '/events/:id/acknowledge',
    deps.requirePrimaryAdmin,
    async (req: any, res) => {
      try {
        const email = String(req.dbUser?.email || req.userEmail || 'primary-admin');
        const updated = await acknowledgeSecurityEvent(String(req.params.id), email);
        if (!updated) {
          return res.status(404).json({ success: false, error: 'Événement introuvable.' });
        }
        return res.json({ success: true, event: updated });
      } catch (err: any) {
        return res.status(500).json({
          success: false,
          error: err?.message || 'Impossible d’acquitter cet événement.',
        });
      }
    }
  );

  router.post(
    '/sessions/:sessionId/revoke',
    deps.requirePrimaryAdmin,
    createRequireAdminStepUpMiddleware('revoke_admin_session'),
    async (req: any, res) => {
      try {
        const dbUser = req.dbUser;
        const uid = String(dbUser?.uid || req.user?.uid || '');
        const email = String(dbUser?.email || req.userEmail || '');
        const session = await revokeAdminSecuritySession({
          sessionId: String(req.params.sessionId),
          actorUid: uid,
          actorEmail: email,
          req,
        });
        if (!session) {
          return res.status(404).json({ success: false, error: 'Session introuvable.' });
        }
        return res.json({ success: true, session });
      } catch (err: any) {
        return res.status(500).json({
          success: false,
          error: err?.message || 'Impossible de révoquer cette session.',
        });
      }
    }
  );

  return router;
}

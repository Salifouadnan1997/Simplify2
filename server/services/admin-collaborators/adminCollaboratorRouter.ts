/**
 * Simplify Global Administration — Administrative Collaborators Router
 *
 * STRICT SEPARATION:
 * - Only the Primary Administrator (`users.role === 'admin'`) can list, invite,
 *   edit, suspend, reactivate, revoke collaborators, or inspect full collaborator
 *   audit logs.
 * - Authenticated users can check their own admin access (`GET /me-access`) or
 *   accept a valid invitation addressed to their verified Firebase email
 *   (`POST /collaborators/accept-invite`).
 * - Meeting collaborators (`live_meeting_collaborators`) NEVER receive any access
 *   through this router.
 */

import express from 'express';
import {
  ADMIN_COLLABORATOR_PERMISSIONS,
  ADMIN_ROLE_PRESETS,
  acceptAdminCollaboratorInvite,
  appendAdminCollaboratorAuditLog,
  createOrInviteAdminCollaborator,
  listAdminCollaboratorAuditLogs,
  listAdminCollaboratorsDashboard,
  regenerateAdminCollaboratorInvite,
  resolveAdminAccessForUser,
  sanitizeAdminPermissions,
  setAdminCollaboratorStatus,
  updateAdminCollaborator,
} from './adminCollaboratorStore.ts';
import {
  dispatchAdminCollaboratorInviteEmail,
  type AdminInviteEmailDeliveryResult,
} from './adminCollaboratorEmail.ts';
import {
  describeUserAgent,
  extractClientIp,
  getAdminTwoFactorStatusForUser,
  recordAdminSessionAndDetectAnomaly,
  recordSecurityEvent,
} from '../security/adminSecurityService.ts';

function resolveRequestOrigin(req: express.Request): string {
  const configured = (process.env.APP_URL || process.env.PUBLIC_APP_URL || '').trim().replace(/\/+$/, '');
  if (configured) return configured;
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'http').split(',')[0].trim();
  const host = String(req.headers['x-forwarded-host'] || req.get('host') || 'localhost:3000').split(',')[0].trim();
  return `${proto}://${host}`;
}

export interface AdminCollaboratorRouterDeps {
  requireStrictAuth: express.RequestHandler;
  requirePrimaryAdmin: express.RequestHandler;
  requireAdminStepUp?: (actionLabel: string) => express.RequestHandler;
}

export function createAdminCollaboratorsRouter(
  deps: AdminCollaboratorRouterDeps
): express.Router {
  const router = express.Router();
  const stepUp = (actionLabel: string): express.RequestHandler =>
    deps.requireAdminStepUp ? deps.requireAdminStepUp(actionLabel) : (_req, _res, next) => next();

  // Returns the authenticated user's exact administrative access level & permissions
  router.get('/me-access', deps.requireStrictAuth, async (req: any, res) => {
    try {
      const dbUser = req.dbUser;
      const uid = dbUser?.uid || req.user?.uid || '';
      const email = dbUser?.email || req.userEmail || '';
      const access = await resolveAdminAccessForUser({ uid, email, dbUser });
      const hasAdminAccess =
        access.level === 'primary_admin' || access.level === 'admin_collaborator';

      let twoFactor = null;
      if (hasAdminAccess && uid) {
        const actorType =
          access.level === 'admin_collaborator' ? 'admin_collaborator' : 'primary_admin';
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
        twoFactor = await getAdminTwoFactorStatusForUser({ uid, actorType, req });
      }

      return res.json({
        success: true,
        level: access.level,
        isPrimaryAdmin: access.level === 'primary_admin',
        isAdminCollaborator: access.level === 'admin_collaborator',
        hasAdminAccess,
        permissions: access.permissions,
        twoFactor,
        collaborator: access.collaborator
          ? {
              id: access.collaborator.id,
              fullName: access.collaborator.fullName,
              email: access.collaborator.email,
              rolePreset: access.collaborator.rolePreset,
              status: access.collaborator.status,
            }
          : null,
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Erreur de vérification des droits administratifs.',
      });
    }
  });

  // Accept an administrative collaborator invitation (verified Firebase account required)
  router.post('/collaborators/accept-invite', deps.requireStrictAuth, async (req: any, res) => {
    try {
      const dbUser = req.dbUser;
      const uid = dbUser?.uid || req.user?.uid || '';
      const email = dbUser?.email || req.userEmail || '';
      const inviteToken = String(req.body?.inviteToken || '').trim();
      if (!inviteToken) {
        return res.status(400).json({
          success: false,
          error: "Jeton d'invitation manquant.",
        });
      }
      const collaborator = await acceptAdminCollaboratorInvite({
        inviteToken,
        uid,
        email,
        userId: dbUser.id,
      });
      return res.json({
        success: true,
        collaborator,
        message: 'Invitation acceptée. Vos accès administratifs limités sont désormais actifs.',
      });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        error: err?.message || "Impossible d'accepter l'invitation.",
      });
    }
  });

  // ── Primary Administrator ONLY endpoints below ──

  router.get('/collaborators', deps.requirePrimaryAdmin, async (_req, res) => {
    try {
      const data = await listAdminCollaboratorsDashboard();
      return res.json({
        success: true,
        ...data,
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Impossible de charger les collaborateurs administratifs.',
      });
    }
  });

  router.post('/collaborators', deps.requirePrimaryAdmin, stepUp('invite_admin_collaborator'), async (req: any, res) => {
    try {
      const fullName = String(req.body?.fullName || '').trim();
      const email = String(req.body?.email || '').trim().toLowerCase();
      const rolePreset = String(req.body?.rolePreset || 'custom').trim();
      const permissions = sanitizeAdminPermissions(req.body?.permissions);
      const activateExistingAccount = Boolean(req.body?.activateExistingAccount);

      const result = await createOrInviteAdminCollaborator({
        fullName,
        email,
        rolePreset,
        permissions,
        activateExistingAccount,
        actorUid: req.adminUser?.uid || req.user?.uid || 'primary-admin',
        actorEmail: req.adminUser?.email || req.userEmail || '',
      });

      const invitePath = result.inviteToken
        ? `/admin-invite?token=${encodeURIComponent(result.inviteToken)}`
        : null;

      let emailDelivery: AdminInviteEmailDeliveryResult | null = null;
      if (invitePath) {
        const inviteUrl = `${resolveRequestOrigin(req)}${invitePath}`;
        emailDelivery = await dispatchAdminCollaboratorInviteEmail({
          toEmail: result.collaborator.email,
          fullName: result.collaborator.fullName,
          rolePreset: result.collaborator.rolePreset,
          inviteUrl,
          invitedByEmail: req.adminUser?.email || req.userEmail || '',
          inviteExpiresAt: result.collaborator.inviteExpiresAt,
        });
        await appendAdminCollaboratorAuditLog({
          actorUid: req.adminUser?.uid || req.user?.uid || 'primary-admin',
          actorEmail: req.adminUser?.email || req.userEmail || '',
          actorType: 'primary_admin',
          targetCollaboratorId: result.collaborator.id,
          targetEmail: result.collaborator.email,
          action: 'collaborator_invite_email_dispatch',
          details: {
            status: emailDelivery.status,
            providerName: emailDelivery.providerName,
            providerMessageId: emailDelivery.providerMessageId,
          },
          result: emailDelivery.status === 'failed' ? 'error' : 'success',
        });
      }

      return res.status(201).json({
        success: true,
        collaborator: result.collaborator,
        inviteToken: result.inviteToken,
        invitePath,
        linkedExistingUser: result.linkedExistingUser,
        emailDelivery,
      });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        error: err?.message || 'Impossible de créer le collaborateur administratif.',
      });
    }
  });

  router.patch('/collaborators/:id', deps.requirePrimaryAdmin, stepUp('update_admin_collaborator'), async (req: any, res) => {
    try {
      const collaborator = await updateAdminCollaborator({
        id: req.params.id,
        fullName: req.body?.fullName,
        rolePreset: req.body?.rolePreset,
        permissions: Array.isArray(req.body?.permissions)
          ? sanitizeAdminPermissions(req.body.permissions)
          : undefined,
        actorUid: req.adminUser?.uid || req.user?.uid || 'primary-admin',
        actorEmail: req.adminUser?.email || req.userEmail || '',
      });
      return res.json({ success: true, collaborator });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        error: err?.message || 'Impossible de mettre à jour ce collaborateur.',
      });
    }
  });

  router.post('/collaborators/:id/suspend', deps.requirePrimaryAdmin, async (req: any, res) => {
    try {
      const collaborator = await setAdminCollaboratorStatus({
        id: req.params.id,
        status: 'suspended',
        actorUid: req.adminUser?.uid || req.user?.uid || 'primary-admin',
        actorEmail: req.adminUser?.email || req.userEmail || '',
      });
      return res.json({ success: true, collaborator });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        error: err?.message || 'Impossible de suspendre ce collaborateur.',
      });
    }
  });

  router.post('/collaborators/:id/reactivate', deps.requirePrimaryAdmin, stepUp('reactivate_admin_collaborator'), async (req: any, res) => {
    try {
      const collaborator = await setAdminCollaboratorStatus({
        id: req.params.id,
        status: 'active',
        actorUid: req.adminUser?.uid || req.user?.uid || 'primary-admin',
        actorEmail: req.adminUser?.email || req.userEmail || '',
      });
      return res.json({ success: true, collaborator });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        error: err?.message || 'Impossible de réactiver ce collaborateur.',
      });
    }
  });

  router.post(
    '/collaborators/:id/regenerate-invite',
    deps.requirePrimaryAdmin,
    async (req: any, res) => {
      try {
        const result = await regenerateAdminCollaboratorInvite({
          id: req.params.id,
          actorUid: req.adminUser?.uid || req.user?.uid || 'primary-admin',
          actorEmail: req.adminUser?.email || req.userEmail || '',
        });
        const invitePath = `/admin-invite?token=${encodeURIComponent(result.inviteToken)}`;
        const inviteUrl = `${resolveRequestOrigin(req)}${invitePath}`;
        const emailDelivery = await dispatchAdminCollaboratorInviteEmail({
          toEmail: result.collaborator.email,
          fullName: result.collaborator.fullName,
          rolePreset: result.collaborator.rolePreset,
          inviteUrl,
          invitedByEmail: req.adminUser?.email || req.userEmail || '',
          inviteExpiresAt: result.collaborator.inviteExpiresAt,
        });
        await appendAdminCollaboratorAuditLog({
          actorUid: req.adminUser?.uid || req.user?.uid || 'primary-admin',
          actorEmail: req.adminUser?.email || req.userEmail || '',
          actorType: 'primary_admin',
          targetCollaboratorId: result.collaborator.id,
          targetEmail: result.collaborator.email,
          action: 'collaborator_invite_email_resent',
          details: {
            status: emailDelivery.status,
            providerName: emailDelivery.providerName,
            providerMessageId: emailDelivery.providerMessageId,
          },
          result: emailDelivery.status === 'failed' ? 'error' : 'success',
        });
        return res.json({
          success: true,
          collaborator: result.collaborator,
          inviteToken: result.inviteToken,
          invitePath,
          emailDelivery,
        });
      } catch (err: any) {
        return res.status(400).json({
          success: false,
          error: err?.message || "Impossible de régénérer le lien d'invitation.",
        });
      }
    }
  );

  router.delete('/collaborators/:id', deps.requirePrimaryAdmin, stepUp('revoke_admin_collaborator'), async (req: any, res) => {
    try {
      const collaborator = await setAdminCollaboratorStatus({
        id: req.params.id,
        status: 'revoked',
        actorUid: req.adminUser?.uid || req.user?.uid || 'primary-admin',
        actorEmail: req.adminUser?.email || req.userEmail || '',
      });
      return res.json({ success: true, collaborator });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        error: err?.message || 'Impossible de révoquer ce collaborateur.',
      });
    }
  });

  router.get('/collaborators/audit-logs', deps.requirePrimaryAdmin, async (req, res) => {
    try {
      const limit = Number(req.query?.limit || 100);
      const logs = await listAdminCollaboratorAuditLogs(limit);
      return res.json({
        success: true,
        logs,
        rolePresets: ADMIN_ROLE_PRESETS,
        availablePermissions: ADMIN_COLLABORATOR_PERMISSIONS,
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || "Impossible de charger le journal d'audit administratif.",
      });
    }
  });

  // Explicitly forbid DELETE/PUT/PATCH on audit logs (immutable append-only)
  router.all('/collaborators/audit-logs/{*splat}', deps.requireStrictAuth, async (req: any, res) => {
    await appendAdminCollaboratorAuditLog({
      actorUid: req.dbUser?.uid || req.user?.uid || 'unknown',
      actorEmail: req.dbUser?.email || req.userEmail || '',
      actorType: req.dbUser?.role === 'admin' ? 'primary_admin' : 'admin_collaborator',
      action: 'audit_log_tamper_attempt',
      details: { method: req.method, path: req.originalUrl },
      result: 'denied',
    });
    void recordSecurityEvent({
      severity: 'critical',
      category: 'audit_log_tamper_attempt',
      actorUid: req.dbUser?.uid || req.user?.uid || null,
      actorEmail: req.dbUser?.email || req.userEmail || null,
      actorType: req.dbUser?.role === 'admin' ? 'primary_admin' : 'admin_collaborator',
      ipAddress: extractClientIp(req),
      deviceLabel: describeUserAgent(String(req.headers['user-agent'] || '')),
      summary: `Tentative d'altération du journal d'audit administratif (${req.method}).`,
      details: { method: req.method, path: req.originalUrl },
    });
    return res.status(403).json({
      success: false,
      code: 'AUDIT_LOG_IMMUTABLE',
      error: "Le journal d'audit administratif est immuable et ne peut être ni modifié ni supprimé.",
    });
  });

  return router;
}

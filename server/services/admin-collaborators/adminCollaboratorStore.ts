/**
 * Simplify Global Administration — Administrative Collaborators Store & Audit Trail.
 *
 * STRICT SEPARATION:
 * This module manages ONLY global administrative collaborators authorized by the
 * Primary Administrator (`users.role === 'admin'`).
 * It has ZERO access to or coupling with Simplify Live meeting collaborators
 * (`live_meeting_collaborators`).
 */

import crypto from 'crypto';
import { adminPool, pool } from '../../../src/db/index.ts';

export const ADMIN_COLLABORATOR_PERMISSIONS = [
  'analytics.read',
  'users.read',
  'users.manage',
  'subscriptions.read',
  'subscriptions.manage',
  'plans.manage',
  'content.moderate',
  'support.manage',
  'ads.manage',
  'technical.diagnostics',
  'settings.read',
] as const;

export type AdminCollaboratorPermission =
  (typeof ADMIN_COLLABORATOR_PERMISSIONS)[number];

export interface AdminRolePresetDefinition {
  id: string;
  label: string;
  description: string;
  defaultPermissions: AdminCollaboratorPermission[];
}

export const ADMIN_ROLE_PRESETS: AdminRolePresetDefinition[] = [
  {
    id: 'users_admin',
    label: 'Administrateur utilisateurs',
    description: 'Consultation des comptes, vérifications et assistance utilisateurs.',
    defaultPermissions: ['analytics.read', 'users.read', 'users.manage', 'support.manage'],
  },
  {
    id: 'content_manager',
    label: 'Responsable contenus & Marketplace',
    description: 'Modération des annonces Marketplace, signalements, formulaires et bannières.',
    defaultPermissions: ['analytics.read', 'content.moderate', 'ads.manage'],
  },
  {
    id: 'support_manager',
    label: 'Responsable support',
    description: 'Consultation des comptes, vérifications et suivi des demandes clients.',
    defaultPermissions: ['users.read', 'support.manage', 'subscriptions.read'],
  },
  {
    id: 'subscriptions_manager',
    label: 'Responsable abonnements & tarifs',
    description: 'Suivi des paiements, crédits, abonnements et gestion des forfaits.',
    defaultPermissions: [
      'analytics.read',
      'users.read',
      'subscriptions.read',
      'subscriptions.manage',
      'plans.manage',
    ],
  },
  {
    id: 'technical_manager',
    label: 'Responsable technique',
    description: 'Diagnostics système, sauvegardes, journaux d’usage et lecture des réglages.',
    defaultPermissions: ['analytics.read', 'technical.diagnostics', 'settings.read'],
  },
  {
    id: 'custom',
    label: 'Rôle personnalisé',
    description: 'Sélection manuelle et composable des permissions exactes.',
    defaultPermissions: ['analytics.read'],
  },
];

export type AdminCollaboratorStatus = 'invited' | 'active' | 'suspended' | 'revoked';

export interface AdminCollaboratorRecord {
  id: string;
  userId: number | null;
  firebaseUid: string | null;
  email: string;
  fullName: string;
  rolePreset: string;
  permissions: AdminCollaboratorPermission[];
  status: AdminCollaboratorStatus;
  inviteExpiresAt: string | null;
  createdByUid: string;
  createdByEmail: string;
  lastActivityAt: string | null;
  createdAt: string;
  updatedAt: string;
  revokedAt: string | null;
}

export interface AdminAuditLogRecord {
  id: string;
  actorUid: string;
  actorEmail: string;
  actorType: 'primary_admin' | 'admin_collaborator';
  targetCollaboratorId: string | null;
  targetEmail: string | null;
  action: string;
  details: Record<string, unknown>;
  result: 'success' | 'denied' | 'error';
  createdAt: string;
}

export interface ResolvedAdminAccess {
  level: 'primary_admin' | 'admin_collaborator' | 'none';
  permissions: AdminCollaboratorPermission[];
  collaborator: AdminCollaboratorRecord | null;
}

function getDbPool() {
  return pool;
}

function getDdlPool() {
  return adminPool || pool;
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(5).toString('hex')}`;
}

function hashToken(raw: string): string {
  return crypto.createHash('sha256').update(raw.trim()).digest('hex');
}

export function sanitizeAdminPermissions(raw: unknown): AdminCollaboratorPermission[] {
  if (!Array.isArray(raw)) return [];
  const allowed = new Set<string>(ADMIN_COLLABORATOR_PERMISSIONS);
  const out = new Set<AdminCollaboratorPermission>();
  for (const item of raw) {
    if (typeof item === 'string' && allowed.has(item)) {
      out.add(item as AdminCollaboratorPermission);
    }
  }
  return Array.from(out);
}

let initPromise: Promise<void> | null = null;

export async function ensureAdminCollaboratorsDatabaseInitialized(): Promise<void> {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    const dbp = getDbPool();
    if (dbp) {
      try {
        const check = await dbp.query(`
          SELECT
            (to_regclass('public.admin_collaborators') IS NOT NULL) AS t1,
            (to_regclass('public.admin_collaborator_audit_logs') IS NOT NULL) AS t2
        `);
        const row = check.rows[0];
        if (row?.t1 && row?.t2) {
          await dbp.query('SELECT id FROM admin_collaborators LIMIT 1');
          await dbp.query('SELECT id FROM admin_collaborator_audit_logs LIMIT 1');
          return;
        }
      } catch {
        // Fall through to DDL
      }
    }

    const ddl = getDdlPool();
    if (!ddl) return;

    await ddl.query(`
      CREATE TABLE IF NOT EXISTS admin_collaborators (
        id TEXT PRIMARY KEY,
        user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        firebase_uid TEXT,
        email TEXT NOT NULL UNIQUE,
        full_name TEXT NOT NULL,
        role_preset TEXT NOT NULL DEFAULT 'custom',
        permissions_json JSONB NOT NULL DEFAULT '[]'::jsonb,
        status TEXT NOT NULL DEFAULT 'invited',
        invite_token_hash TEXT,
        invite_expires_at TIMESTAMPTZ,
        created_by_uid TEXT NOT NULL,
        created_by_email TEXT NOT NULL DEFAULT '',
        last_activity_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW(),
        revoked_at TIMESTAMPTZ
      );
      CREATE INDEX IF NOT EXISTS idx_admin_collaborators_uid ON admin_collaborators(firebase_uid);
      CREATE INDEX IF NOT EXISTS idx_admin_collaborators_status ON admin_collaborators(status);

      CREATE TABLE IF NOT EXISTS admin_collaborator_audit_logs (
        id TEXT PRIMARY KEY,
        actor_uid TEXT NOT NULL,
        actor_email TEXT NOT NULL DEFAULT '',
        actor_type TEXT NOT NULL DEFAULT 'primary_admin',
        target_collaborator_id TEXT,
        target_email TEXT,
        action TEXT NOT NULL,
        details_json JSONB NOT NULL DEFAULT '{}'::jsonb,
        result TEXT NOT NULL DEFAULT 'success',
        created_at TIMESTAMPTZ DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_admin_collab_audit_created ON admin_collaborator_audit_logs(created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_admin_collab_audit_target ON admin_collaborator_audit_logs(target_collaborator_id);
    `);

    const appUser = process.env.SQL_USER || 'ai_studio_app_user';
    for (const tbl of ['admin_collaborators', 'admin_collaborator_audit_logs']) {
      try {
        await ddl.query(`GRANT ALL PRIVILEGES ON TABLE ${tbl} TO "${appUser.replace(/"/g, '')}"`);
      } catch {
        // Ignore
      }
      try {
        await ddl.query(`GRANT ALL PRIVILEGES ON TABLE ${tbl} TO PUBLIC`);
      } catch {
        // Ignore
      }
    }
  })().catch((err) => {
    initPromise = null;
    console.warn('[AdminCollaboratorsStore] DB init warning:', err?.message || err);
  });

  return initPromise;
}

function mapCollaboratorRow(row: any): AdminCollaboratorRecord {
  return {
    id: row.id,
    userId: row.user_id ?? null,
    firebaseUid: row.firebase_uid || null,
    email: row.email,
    fullName: row.full_name,
    rolePreset: row.role_preset || 'custom',
    permissions: sanitizeAdminPermissions(row.permissions_json),
    status: (row.status || 'invited') as AdminCollaboratorStatus,
    inviteExpiresAt: row.invite_expires_at ? new Date(row.invite_expires_at).toISOString() : null,
    createdByUid: row.created_by_uid,
    createdByEmail: row.created_by_email || '',
    lastActivityAt: row.last_activity_at ? new Date(row.last_activity_at).toISOString() : null,
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : new Date().toISOString(),
    revokedAt: row.revoked_at ? new Date(row.revoked_at).toISOString() : null,
  };
}

function mapAuditRow(row: any): AdminAuditLogRecord {
  return {
    id: row.id,
    actorUid: row.actor_uid,
    actorEmail: row.actor_email || '',
    actorType: row.actor_type === 'admin_collaborator' ? 'admin_collaborator' : 'primary_admin',
    targetCollaboratorId: row.target_collaborator_id || null,
    targetEmail: row.target_email || null,
    action: row.action,
    details: typeof row.details_json === 'object' && row.details_json ? row.details_json : {},
    result:
      row.result === 'denied' || row.result === 'error' ? row.result : 'success',
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
  };
}

/**
 * Append-only administrative audit log.
 * No update or delete method is exposed.
 */
export async function appendAdminCollaboratorAuditLog(input: {
  actorUid: string;
  actorEmail: string;
  actorType: 'primary_admin' | 'admin_collaborator';
  targetCollaboratorId?: string | null;
  targetEmail?: string | null;
  action: string;
  details?: Record<string, unknown>;
  result?: 'success' | 'denied' | 'error';
}): Promise<void> {
  await ensureAdminCollaboratorsDatabaseInitialized();
  const dbp = getDbPool();
  if (!dbp) return;

  try {
    await dbp.query(
      `
      INSERT INTO admin_collaborator_audit_logs (
        id, actor_uid, actor_email, actor_type, target_collaborator_id,
        target_email, action, details_json, result, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, NOW())
      `,
      [
        makeId('aca'),
        input.actorUid,
        input.actorEmail || '',
        input.actorType,
        input.targetCollaboratorId ?? null,
        input.targetEmail ?? null,
        input.action,
        JSON.stringify(input.details || {}),
        input.result || 'success',
      ]
    );
  } catch (err: any) {
    console.warn('[AdminCollaboratorsStore] audit log warning:', err?.message || err);
  }
}

/**
 * Authoritative server-side resolution of a verified Firebase user's administrative access.
 * - Primary Admin: `dbUser.role === 'admin'` -> ALL permissions.
 * - Admin Collaborator: active (NOT invited, NOT suspended, NOT revoked) row matching
 *   `firebase_uid === uid` (or email bound to an active collaborator linked to that Firebase user).
 * - Everyone else (including Simplify Live meeting collaborators!): `level: 'none'`.
 */
export async function resolveAdminAccessForUser(input: {
  uid: string;
  email: string;
  dbUser: { id: number; uid?: string | null; email: string; role: string } | null;
}): Promise<ResolvedAdminAccess> {
  if (input.dbUser && input.dbUser.role === 'admin') {
    return {
      level: 'primary_admin',
      permissions: [...ADMIN_COLLABORATOR_PERMISSIONS],
      collaborator: null,
    };
  }

  await ensureAdminCollaboratorsDatabaseInitialized();
  const dbp = getDbPool();
  if (!dbp || !input.uid) {
    return { level: 'none', permissions: [], collaborator: null };
  }

  const normalizedEmail = (input.email || '').trim().toLowerCase();
  const res = await dbp.query(
    `
    SELECT * FROM admin_collaborators
    WHERE (firebase_uid = $1 OR (LOWER(email) = $2 AND firebase_uid IS NULL AND status = 'active'))
    LIMIT 1
    `,
    [input.uid, normalizedEmail]
  );

  const row = res.rows[0];
  if (!row) {
    return { level: 'none', permissions: [], collaborator: null };
  }

  // Strictly block suspended, revoked, or unaccepted invitations
  if (row.status !== 'active') {
    return {
      level: 'none',
      permissions: [],
      collaborator: mapCollaboratorRow(row),
    };
  }

  // Bind firebase_uid & user_id if activated via pre-existing email and update last_activity_at
  if (!row.firebase_uid || row.firebase_uid === input.uid) {
    await dbp
      .query(
        `UPDATE admin_collaborators SET firebase_uid = COALESCE(firebase_uid, $2), user_id = COALESCE(user_id, $3), last_activity_at = NOW(), updated_at = NOW() WHERE id = $1`,
        [row.id, input.uid, input.dbUser?.id ?? null]
      )
      .catch(() => {});
  } else {
    // Mismatched UID -> refuse
    return { level: 'none', permissions: [], collaborator: null };
  }

  const mapped = mapCollaboratorRow({
    ...row,
    firebase_uid: row.firebase_uid || input.uid,
    user_id: row.user_id ?? input.dbUser?.id ?? null,
  });

  return {
    level: 'admin_collaborator',
    permissions: mapped.permissions,
    collaborator: mapped,
  };
}

export async function listAdminCollaboratorsDashboard(): Promise<{
  collaborators: AdminCollaboratorRecord[];
  stats: {
    total: number;
    active: number;
    suspended: number;
    invited: number;
    revoked: number;
    recentAuditCount: number;
  };
  rolePresets: AdminRolePresetDefinition[];
  availablePermissions: readonly AdminCollaboratorPermission[];
}> {
  await ensureAdminCollaboratorsDatabaseInitialized();
  const dbp = getDbPool();
  if (!dbp) {
    return {
      collaborators: [],
      stats: { total: 0, active: 0, suspended: 0, invited: 0, revoked: 0, recentAuditCount: 0 },
      rolePresets: ADMIN_ROLE_PRESETS,
      availablePermissions: ADMIN_COLLABORATOR_PERMISSIONS,
    };
  }

  const [collabRes, auditCountRes] = await Promise.all([
    dbp.query(`SELECT * FROM admin_collaborators ORDER BY created_at DESC LIMIT 200`),
    dbp.query(
      `SELECT COUNT(*)::int AS cnt FROM admin_collaborator_audit_logs WHERE created_at >= NOW() - INTERVAL '7 days'`
    ),
  ]);

  const collaborators = collabRes.rows.map(mapCollaboratorRow);
  const stats = {
    total: collaborators.length,
    active: collaborators.filter((c) => c.status === 'active').length,
    suspended: collaborators.filter((c) => c.status === 'suspended').length,
    invited: collaborators.filter((c) => c.status === 'invited').length,
    revoked: collaborators.filter((c) => c.status === 'revoked').length,
    recentAuditCount: Number(auditCountRes.rows[0]?.cnt || 0),
  };

  return {
    collaborators,
    stats,
    rolePresets: ADMIN_ROLE_PRESETS,
    availablePermissions: ADMIN_COLLABORATOR_PERMISSIONS,
  };
}

export async function createOrInviteAdminCollaborator(input: {
  fullName: string;
  email: string;
  rolePreset: string;
  permissions: AdminCollaboratorPermission[];
  activateExistingAccount?: boolean;
  actorUid: string;
  actorEmail: string;
}): Promise<{
  collaborator: AdminCollaboratorRecord;
  inviteToken: string | null;
  linkedExistingUser: boolean;
}> {
  await ensureAdminCollaboratorsDatabaseInitialized();
  const dbp = getDbPool();
  if (!dbp) {
    throw new Error('Base de données indisponible.');
  }

  const cleanEmail = input.email.trim().toLowerCase();
  const cleanName = input.fullName.trim();
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error('Adresse e-mail invalide.');
  }
  if (!cleanName || cleanName.length < 2) {
    throw new Error('Le nom complet du collaborateur est requis.');
  }

  const cleanPermissions = sanitizeAdminPermissions(input.permissions);
  if (cleanPermissions.length === 0) {
    throw new Error('Sélectionnez au moins une permission administrative.');
  }

  // Prevent adding a Primary Admin as a subordinate collaborator
  const userLookup = await dbp.query(
    `SELECT id, uid, email, role FROM users WHERE LOWER(email) = $1 LIMIT 1`,
    [cleanEmail]
  );
  const existingUser = userLookup.rows[0] || null;
  if (existingUser && existingUser.role === 'admin') {
    throw new Error("Ce compte dispose déjà du rôle d'administrateur principal.");
  }

  // Check if collaborator already exists
  const existingCollabRes = await dbp.query(
    `SELECT * FROM admin_collaborators WHERE LOWER(email) = $1 LIMIT 1`,
    [cleanEmail]
  );
  const existingCollab = existingCollabRes.rows[0] || null;
  if (existingCollab && existingCollab.status !== 'revoked') {
    throw new Error('Un collaborateur administratif existe déjà pour cette adresse e-mail.');
  }

  const shouldActivateDirectly =
    Boolean(input.activateExistingAccount) &&
    Boolean(existingUser?.uid) &&
    !String(existingUser.uid).startsWith('user-');

  const rawInviteToken = shouldActivateDirectly
    ? null
    : crypto.randomBytes(24).toString('base64url');
  const inviteHash = rawInviteToken ? hashToken(rawInviteToken) : null;
  const inviteExpires = rawInviteToken
    ? new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
    : null;

  const status: AdminCollaboratorStatus = shouldActivateDirectly ? 'active' : 'invited';
  const id = existingCollab?.id || makeId('admcol');

  const res = existingCollab
    ? await dbp.query(
        `
        UPDATE admin_collaborators SET
          user_id = $2,
          firebase_uid = $3,
          full_name = $4,
          role_preset = $5,
          permissions_json = $6::jsonb,
          status = $7,
          invite_token_hash = $8,
          invite_expires_at = $9,
          created_by_uid = $10,
          created_by_email = $11,
          revoked_at = NULL,
          updated_at = NOW()
        WHERE id = $1
        RETURNING *
        `,
        [
          id,
          shouldActivateDirectly ? existingUser.id : null,
          shouldActivateDirectly ? existingUser.uid : null,
          cleanName,
          input.rolePreset || 'custom',
          JSON.stringify(cleanPermissions),
          status,
          inviteHash,
          inviteExpires,
          input.actorUid,
          input.actorEmail,
        ]
      )
    : await dbp.query(
        `
        INSERT INTO admin_collaborators (
          id, user_id, firebase_uid, email, full_name, role_preset,
          permissions_json, status, invite_token_hash, invite_expires_at,
          created_by_uid, created_by_email, created_at, updated_at
        ) VALUES (
          $1, $2, $3, $4, $5, $6,
          $7::jsonb, $8, $9, $10,
          $11, $12, NOW(), NOW()
        )
        RETURNING *
        `,
        [
          id,
          shouldActivateDirectly ? existingUser.id : null,
          shouldActivateDirectly ? existingUser.uid : null,
          cleanEmail,
          cleanName,
          input.rolePreset || 'custom',
          JSON.stringify(cleanPermissions),
          status,
          inviteHash,
          inviteExpires,
          input.actorUid,
          input.actorEmail,
        ]
      );

  const collaborator = mapCollaboratorRow(res.rows[0]);
  await appendAdminCollaboratorAuditLog({
    actorUid: input.actorUid,
    actorEmail: input.actorEmail,
    actorType: 'primary_admin',
    targetCollaboratorId: collaborator.id,
    targetEmail: collaborator.email,
    action: shouldActivateDirectly ? 'collaborator_created_active' : 'collaborator_invited',
    details: {
      fullName: collaborator.fullName,
      rolePreset: collaborator.rolePreset,
      permissions: collaborator.permissions,
    },
    result: 'success',
  });

  return {
    collaborator,
    inviteToken: rawInviteToken,
    linkedExistingUser: shouldActivateDirectly,
  };
}

export async function acceptAdminCollaboratorInvite(input: {
  inviteToken: string;
  uid: string;
  email: string;
  userId: number;
}): Promise<AdminCollaboratorRecord> {
  await ensureAdminCollaboratorsDatabaseInitialized();
  const dbp = getDbPool();
  if (!dbp) throw new Error('Base de données indisponible.');

  const tokenHash = hashToken(input.inviteToken || '');
  const res = await dbp.query(
    `SELECT * FROM admin_collaborators WHERE invite_token_hash = $1 LIMIT 1`,
    [tokenHash]
  );
  const row = res.rows[0];
  if (!row) {
    throw new Error("Lien d'invitation invalide ou déjà utilisé.");
  }
  if (row.status === 'revoked') {
    throw new Error('Cette invitation a été révoquée par l’administrateur principal.');
  }
  if (row.status === 'suspended') {
    throw new Error('Ce compte collaborateur est actuellement suspendu.');
  }
  if (row.invite_expires_at && new Date(row.invite_expires_at).getTime() < Date.now()) {
    throw new Error("Ce lien d'invitation a expiré.");
  }

  const callerEmail = (input.email || '').trim().toLowerCase();
  if (!callerEmail || callerEmail !== String(row.email || '').trim().toLowerCase()) {
    throw new Error(
      `Ce lien d'invitation est réservé à l'adresse ${row.email}. Connectez-vous avec ce compte Firebase.`
    );
  }

  const updated = await dbp.query(
    `
    UPDATE admin_collaborators
    SET
      user_id = $2,
      firebase_uid = $3,
      status = 'active',
      invite_token_hash = NULL,
      invite_expires_at = NULL,
      last_activity_at = NOW(),
      updated_at = NOW()
    WHERE id = $1
    RETURNING *
    `,
    [row.id, input.userId, input.uid]
  );

  const collaborator = mapCollaboratorRow(updated.rows[0]);
  await appendAdminCollaboratorAuditLog({
    actorUid: input.uid,
    actorEmail: callerEmail,
    actorType: 'admin_collaborator',
    targetCollaboratorId: collaborator.id,
    targetEmail: collaborator.email,
    action: 'collaborator_invite_accepted',
    details: { permissions: collaborator.permissions },
    result: 'success',
  });

  return collaborator;
}

export async function updateAdminCollaborator(input: {
  id: string;
  fullName?: string;
  rolePreset?: string;
  permissions?: AdminCollaboratorPermission[];
  actorUid: string;
  actorEmail: string;
}): Promise<AdminCollaboratorRecord> {
  await ensureAdminCollaboratorsDatabaseInitialized();
  const dbp = getDbPool();
  if (!dbp) throw new Error('Base de données indisponible.');

  const existing = await dbp.query(`SELECT * FROM admin_collaborators WHERE id = $1 LIMIT 1`, [
    input.id,
  ]);
  const row = existing.rows[0];
  if (!row) throw new Error('Collaborateur administratif introuvable.');

  const nextName =
    typeof input.fullName === 'string' && input.fullName.trim().length >= 2
      ? input.fullName.trim()
      : row.full_name;
  const nextRolePreset =
    typeof input.rolePreset === 'string' && input.rolePreset.trim()
      ? input.rolePreset.trim()
      : row.role_preset;
  const nextPerms =
    Array.isArray(input.permissions)
      ? sanitizeAdminPermissions(input.permissions)
      : sanitizeAdminPermissions(row.permissions_json);

  if (nextPerms.length === 0) {
    throw new Error('Un collaborateur doit disposer d’au moins une permission.');
  }

  const updated = await dbp.query(
    `
    UPDATE admin_collaborators
    SET full_name = $2, role_preset = $3, permissions_json = $4::jsonb, updated_at = NOW()
    WHERE id = $1
    RETURNING *
    `,
    [input.id, nextName, nextRolePreset, JSON.stringify(nextPerms)]
  );

  const collaborator = mapCollaboratorRow(updated.rows[0]);
  await appendAdminCollaboratorAuditLog({
    actorUid: input.actorUid,
    actorEmail: input.actorEmail,
    actorType: 'primary_admin',
    targetCollaboratorId: collaborator.id,
    targetEmail: collaborator.email,
    action: 'collaborator_permissions_updated',
    details: {
      previousPermissions: sanitizeAdminPermissions(row.permissions_json),
      newPermissions: collaborator.permissions,
      rolePreset: collaborator.rolePreset,
    },
    result: 'success',
  });

  return collaborator;
}

export async function setAdminCollaboratorStatus(input: {
  id: string;
  status: 'active' | 'suspended' | 'revoked';
  actorUid: string;
  actorEmail: string;
}): Promise<AdminCollaboratorRecord> {
  await ensureAdminCollaboratorsDatabaseInitialized();
  const dbp = getDbPool();
  if (!dbp) throw new Error('Base de données indisponible.');

  const existing = await dbp.query(`SELECT * FROM admin_collaborators WHERE id = $1 LIMIT 1`, [
    input.id,
  ]);
  const row = existing.rows[0];
  if (!row) throw new Error('Collaborateur administratif introuvable.');

  const updated = await dbp.query(
    `
    UPDATE admin_collaborators
    SET
      status = $2,
      revoked_at = CASE WHEN $2 = 'revoked' THEN NOW() ELSE NULL END,
      invite_token_hash = CASE WHEN $2 = 'revoked' THEN NULL ELSE invite_token_hash END,
      updated_at = NOW()
    WHERE id = $1
    RETURNING *
    `,
    [input.id, input.status]
  );

  const collaborator = mapCollaboratorRow(updated.rows[0]);
  const actionMap = {
    active: 'collaborator_reactivated',
    suspended: 'collaborator_suspended',
    revoked: 'collaborator_revoked',
  } as const;

  await appendAdminCollaboratorAuditLog({
    actorUid: input.actorUid,
    actorEmail: input.actorEmail,
    actorType: 'primary_admin',
    targetCollaboratorId: collaborator.id,
    targetEmail: collaborator.email,
    action: actionMap[input.status],
    details: { previousStatus: row.status, newStatus: input.status },
    result: 'success',
  });

  return collaborator;
}

export async function regenerateAdminCollaboratorInvite(input: {
  id: string;
  actorUid: string;
  actorEmail: string;
}): Promise<{ collaborator: AdminCollaboratorRecord; inviteToken: string }> {
  await ensureAdminCollaboratorsDatabaseInitialized();
  const dbp = getDbPool();
  if (!dbp) throw new Error('Base de données indisponible.');

  const existing = await dbp.query(`SELECT * FROM admin_collaborators WHERE id = $1 LIMIT 1`, [
    input.id,
  ]);
  const row = existing.rows[0];
  if (!row) throw new Error('Collaborateur introuvable.');
  if (row.status === 'revoked') {
    throw new Error('Impossible de régénérer une invitation pour un collaborateur révoqué.');
  }

  const rawInviteToken = crypto.randomBytes(24).toString('base64url');
  const inviteHash = hashToken(rawInviteToken);
  const inviteExpires = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

  const updated = await dbp.query(
    `
    UPDATE admin_collaborators
    SET invite_token_hash = $2, invite_expires_at = $3, status = 'invited', updated_at = NOW()
    WHERE id = $1
    RETURNING *
    `,
    [input.id, inviteHash, inviteExpires]
  );

  const collaborator = mapCollaboratorRow(updated.rows[0]);
  await appendAdminCollaboratorAuditLog({
    actorUid: input.actorUid,
    actorEmail: input.actorEmail,
    actorType: 'primary_admin',
    targetCollaboratorId: collaborator.id,
    targetEmail: collaborator.email,
    action: 'collaborator_invite_regenerated',
    details: {},
    result: 'success',
  });

  return { collaborator, inviteToken: rawInviteToken };
}

export async function listAdminCollaboratorAuditLogs(limit = 100): Promise<AdminAuditLogRecord[]> {
  await ensureAdminCollaboratorsDatabaseInitialized();
  const dbp = getDbPool();
  if (!dbp) return [];

  const safeLimit = Math.min(Math.max(1, limit), 300);
  const res = await dbp.query(
    `SELECT * FROM admin_collaborator_audit_logs ORDER BY created_at DESC LIMIT $1`,
    [safeLimit]
  );
  return res.rows.map(mapAuditRow);
}

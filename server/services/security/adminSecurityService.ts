/**
 * Simplify Global Administration — 2FA TOTP, Step-Up Re-Authentication,
 * Admin Session Tracking & Security Events Service (Lot D1).
 *
 * Uses Node built-in `node:crypto` (RFC 6238 TOTP, AES-256-GCM secret encryption,
 * scrypt backup codes, timing-safe HMAC step-up tokens) and `qrcode` for
 * authenticator app enrollment without adding external third-party auth lock-in.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type express from 'express';
import QRCode from 'qrcode';
import { adminPool, pool } from '../../../src/db/index.ts';
import { sendNotificationEmailToUser } from '../email/emailService.ts';

const db = adminPool || pool;

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const RECOVERY_CHARSET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

let ephemeralFallbackKey: Buffer | null = null;
let tablesInitPromise: Promise<void> | null = null;
let tablesReady = false;

const unusualAlertThrottle = new Map<string, number>();

export interface AdminSecurityPolicy {
  requireTwoFactorForPrimaryAdmins: boolean;
  requireTwoFactorForCollaborators: boolean;
  requireStepUpForSensitiveActions: boolean;
  stepUpTtlMinutes: number;
  alertOnNewDeviceOrIp: boolean;
}

export const DEFAULT_ADMIN_SECURITY_POLICY: AdminSecurityPolicy = {
  requireTwoFactorForPrimaryAdmins: false,
  requireTwoFactorForCollaborators: false,
  requireStepUpForSensitiveActions: true,
  stepUpTtlMinutes: 15,
  alertOnNewDeviceOrIp: true,
};

export type SecurityEventSeverity = 'info' | 'warning' | 'critical';

export interface SecurityEventRecord {
  id: string;
  severity: SecurityEventSeverity;
  category: string;
  actorUid: string | null;
  actorEmail: string | null;
  actorType: string | null;
  ipAddress: string | null;
  deviceLabel: string | null;
  summary: string;
  details: Record<string, unknown>;
  acknowledged: boolean;
  acknowledgedBy: string | null;
  acknowledgedAt: string | null;
  createdAt: string;
}

export interface AdminSecuritySessionRecord {
  sessionId: string;
  userUid: string;
  email: string;
  actorType: string;
  ipMasked: string;
  deviceLabel: string;
  twoFactorVerifiedAt: string | null;
  stepUpExpiresAt: string | null;
  revoked: boolean;
  lastSeenAt: string;
  createdAt: string;
  isCurrent?: boolean;
}

export interface AdminTwoFactorStatus {
  enrolled: boolean;
  pendingEnrollment: boolean;
  requiredByPolicy: boolean;
  verifiedInSession: boolean;
  stepUpActive: boolean;
  stepUpExpiresAt: string | null;
  lastVerifiedAt: string | null;
  backupCodesRemaining: number;
  currentSessionId: string | null;
  currentDeviceLabel: string;
  currentIpMasked: string;
}

interface StoredBackupCode {
  id: string;
  salt: string;
  hash: string;
  usedAt: string | null;
}

function getMasterKey(): Buffer {
  const material = String(
    process.env.ADMIN_TOTP_ENCRYPTION_KEY ||
      process.env.EXPORT_TOKEN_SECRET ||
      process.env.CLOUDFLARE_ORIGIN_SECRET ||
      process.env.TURBOSMTP_CONSUMER_SECRET ||
      process.env.DATABASE_URL ||
      ''
  ).trim();

  if (material) {
    return crypto
      .createHash('sha256')
      .update(`simplify-admin-sec-v1:${material}`)
      .digest();
  }

  if (!ephemeralFallbackKey) {
    try {
      const keyDir = path.join(process.cwd(), '.data');
      const keyFile = path.join(keyDir, 'admin-sec.key');
      if (fs.existsSync(keyFile)) {
        const storedHex = fs.readFileSync(keyFile, 'utf8').trim();
        if (/^[a-f0-9]{64}$/i.test(storedHex)) {
          ephemeralFallbackKey = Buffer.from(storedHex, 'hex');
          return ephemeralFallbackKey;
        }
      }
      fs.mkdirSync(keyDir, { recursive: true, mode: 0o700 });
      const generated = crypto.randomBytes(32);
      fs.writeFileSync(keyFile, generated.toString('hex'), { mode: 0o600 });
      ephemeralFallbackKey = generated;
    } catch {
      ephemeralFallbackKey = crypto.randomBytes(32);
    }
  }
  return ephemeralFallbackKey;
}

function encryptSecret(plaintext: string): string {
  const key = getMasterKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `v1:${iv.toString('base64url')}:${authTag.toString('base64url')}:${encrypted.toString('base64url')}`;
}

function decryptSecret(payload: string): string {
  const parts = String(payload || '').split(':');
  if (parts.length !== 4 || parts[0] !== 'v1') {
    throw new Error('Format de secret chiffré invalide');
  }
  const [, ivB64, tagB64, dataB64] = parts;
  const key = getMasterKey();
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    key,
    Buffer.from(ivB64, 'base64url')
  );
  decipher.setAuthTag(Buffer.from(tagB64, 'base64url'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataB64, 'base64url')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}

export function encodeBase32(buffer: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = '';
  for (let i = 0; i < buffer.length; i += 1) {
    value = (value << 8) | buffer[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

export function decodeBase32(input: string): Buffer {
  const clean = String(input || '')
    .toUpperCase()
    .replace(/=+$/g, '')
    .replace(/\s+/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (let i = 0; i < clean.length; i += 1) {
    const idx = BASE32_ALPHABET.indexOf(clean[i]);
    if (idx === -1) {
      throw new Error('Secret Base32 invalide');
    }
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function generateTotpSecretBase32(byteLength = 20): string {
  return encodeBase32(crypto.randomBytes(byteLength));
}

export function generateTotpCode(
  secretBase32: string,
  stepOffset = 0,
  periodSeconds = 30,
  digits = 6,
  nowMs = Date.now()
): string {
  const key = decodeBase32(secretBase32);
  const counter = Math.floor(nowMs / 1000 / periodSeconds) + stepOffset;
  const counterBuf = Buffer.alloc(8);
  const high = Math.floor(counter / 0x100000000);
  const low = counter >>> 0;
  counterBuf.writeUInt32BE(high, 0);
  counterBuf.writeUInt32BE(low, 4);

  const hmac = crypto.createHmac('sha1', key).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  const otp = binary % 10 ** digits;
  return String(otp).padStart(digits, '0');
}

export function verifyTotpCode(
  secretBase32: string,
  submittedCode: string,
  window = 1
): boolean {
  const clean = String(submittedCode || '').replace(/[\s-]+/g, '');
  if (!/^\d{6}$/.test(clean)) return false;

  const submittedBuf = Buffer.from(clean, 'utf8');
  let matched = false;
  for (let offset = -window; offset <= window; offset += 1) {
    const candidate = generateTotpCode(secretBase32, offset);
    const candidateBuf = Buffer.from(candidate, 'utf8');
    if (
      candidateBuf.length === submittedBuf.length &&
      crypto.timingSafeEqual(candidateBuf, submittedBuf)
    ) {
      matched = true;
    }
  }
  return matched;
}

function generateBackupCodes(): {
  plainCodes: string[];
  hashedCodes: StoredBackupCode[];
} {
  const plainCodes: string[] = [];
  const hashedCodes: StoredBackupCode[] = [];

  for (let i = 0; i < 8; i += 1) {
    let raw = '';
    for (let j = 0; j < 8; j += 1) {
      raw += RECOVERY_CHARSET[crypto.randomInt(0, RECOVERY_CHARSET.length)];
    }
    const formatted = `${raw.slice(0, 4)}-${raw.slice(4)}`;
    const salt = crypto.randomBytes(12).toString('hex');
    const hash = crypto.scryptSync(raw, salt, 32).toString('hex');
    plainCodes.push(formatted);
    hashedCodes.push({
      id: `rc_${i + 1}_${crypto.randomBytes(4).toString('hex')}`,
      salt,
      hash,
      usedAt: null,
    });
  }

  return { plainCodes, hashedCodes };
}

function verifyAndConsumeBackupCode(
  stored: StoredBackupCode[],
  submitted: string
): { matched: boolean; updated: StoredBackupCode[] } {
  const normalized = String(submitted || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  if (normalized.length !== 8) {
    return { matched: false, updated: stored };
  }

  let matchedIndex = -1;
  for (let i = 0; i < stored.length; i += 1) {
    const item = stored[i];
    if (!item || item.usedAt) continue;
    const candidate = crypto.scryptSync(normalized, item.salt, 32);
    const target = Buffer.from(item.hash, 'hex');
    if (candidate.length === target.length && crypto.timingSafeEqual(candidate, target)) {
      matchedIndex = i;
      break;
    }
  }

  if (matchedIndex === -1) {
    return { matched: false, updated: stored };
  }

  const nowIso = new Date().toISOString();
  const updated = stored.map((item, idx) =>
    idx === matchedIndex ? { ...item, usedAt: nowIso } : item
  );
  return { matched: true, updated };
}

export function extractClientIp(req?: express.Request | null): string {
  if (!req) return 'unknown';
  const fwd = String(req.headers['x-forwarded-for'] || '')
    .split(',')[0]
    .trim();
  const raw = fwd || String(req.ip || req.socket?.remoteAddress || 'unknown').trim();
  return raw.replace(/^::ffff:/i, '') || 'unknown';
}

export function maskIpAddress(ip: string): string {
  const clean = String(ip || '').trim();
  if (!clean || clean === 'unknown') return 'Inconnue';
  if (clean === '127.0.0.1' || clean === '::1') return 'Localhost';
  if (clean.includes('.')) {
    const parts = clean.split('.');
    if (parts.length === 4) {
      return `${parts[0]}.${parts[1]}.${parts[2]}.*`;
    }
  }
  if (clean.includes(':')) {
    const parts = clean.split(':').filter(Boolean);
    return `${parts.slice(0, 3).join(':')}::*`;
  }
  return clean;
}

export function describeUserAgent(uaRaw?: string | null): string {
  const ua = String(uaRaw || '').trim();
  if (!ua) return 'Appareil inconnu';

  let os = 'Ordinateur';
  if (/android/i.test(ua)) os = 'Android';
  else if (/iphone|ipad|ipod/i.test(ua)) os = /ipad/i.test(ua) ? 'iPad' : 'iPhone';
  else if (/mac os x|macintosh/i.test(ua)) os = 'macOS';
  else if (/windows/i.test(ua)) os = 'Windows';
  else if (/linux/i.test(ua)) os = 'Linux';

  let browser = 'Navigateur';
  if (/edg\//i.test(ua)) browser = 'Edge';
  else if (/opr\//i.test(ua) || /opera/i.test(ua)) browser = 'Opera';
  else if (/chrome|crios/i.test(ua)) browser = 'Chrome';
  else if (/firefox|fxios/i.test(ua)) browser = 'Firefox';
  else if (/safari/i.test(ua)) browser = 'Safari';
  else if (/curl/i.test(ua)) browser = 'CLI';

  return `${os} • ${browser}`;
}

export function deriveSessionFingerprint(params: {
  uid: string;
  ip: string;
  userAgent: string;
}): {
  sessionId: string;
  ipHash: string;
  ipMasked: string;
  deviceLabel: string;
  userAgent: string;
} {
  const ipHash = crypto
    .createHash('sha256')
    .update(`ip:${params.ip}`)
    .digest('hex')
    .slice(0, 24);
  const deviceLabel = describeUserAgent(params.userAgent);
  const sessionId = crypto
    .createHash('sha256')
    .update(`${params.uid}|${ipHash}|${deviceLabel}`)
    .digest('hex')
    .slice(0, 32);
  return {
    sessionId,
    ipHash,
    ipMasked: maskIpAddress(params.ip),
    deviceLabel,
    userAgent: String(params.userAgent || '').slice(0, 280),
  };
}

export async function ensureAdminSecurityDatabaseInitialized(): Promise<void> {
  if (tablesReady) return;
  if (tablesInitPromise) return tablesInitPromise;

  const runWithTimeout = async <T>(promise: Promise<T>, timeoutMs = 18000): Promise<T> => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    try {
      return await Promise.race([
        promise,
        new Promise<T>((_, reject) => {
          timer = setTimeout(() => reject(new Error('DB init timeout')), timeoutMs);
        }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  };

  const ddlSql = `
    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS admin_two_factor_credentials (
      user_uid TEXT PRIMARY KEY,
      user_id INTEGER,
      email TEXT NOT NULL,
      totp_secret_enc TEXT NOT NULL,
      backup_codes_json JSONB NOT NULL DEFAULT '[]'::jsonb,
      enabled BOOLEAN NOT NULL DEFAULT FALSE,
      last_verified_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS admin_security_sessions (
      session_id TEXT PRIMARY KEY,
      user_uid TEXT NOT NULL,
      email TEXT NOT NULL,
      actor_type TEXT NOT NULL,
      ip_hash TEXT NOT NULL,
      ip_masked TEXT NOT NULL DEFAULT 'Inconnue',
      user_agent TEXT NOT NULL DEFAULT '',
      device_label TEXT NOT NULL DEFAULT 'Navigateur',
      two_factor_verified_at TIMESTAMPTZ,
      step_up_expires_at TIMESTAMPTZ,
      revoked BOOLEAN NOT NULL DEFAULT FALSE,
      last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_admin_sec_sessions_uid
      ON admin_security_sessions (user_uid, last_seen_at DESC);

    CREATE TABLE IF NOT EXISTS security_events (
      id TEXT PRIMARY KEY,
      severity TEXT NOT NULL DEFAULT 'info',
      category TEXT NOT NULL,
      actor_uid TEXT,
      actor_email TEXT,
      actor_type TEXT,
      ip_address TEXT,
      device_label TEXT,
      summary TEXT NOT NULL,
      details_json JSONB NOT NULL DEFAULT '{}'::jsonb,
      acknowledged BOOLEAN NOT NULL DEFAULT FALSE,
      acknowledged_by TEXT,
      acknowledged_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_security_events_created_at
      ON security_events (created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_security_events_severity
      ON security_events (severity, acknowledged);
  `;

  tablesInitPromise = (async () => {
    try {
      // Fast read-only check: avoid blocking on DDL locks when tables already exist
      try {
        const regCheck = await runWithTimeout<{ rows: any[] }>(
          pool.query(`
            SELECT
              (to_regclass('public.app_settings') IS NOT NULL) AS t1,
              (to_regclass('public.admin_two_factor_credentials') IS NOT NULL) AS t2,
              (to_regclass('public.admin_security_sessions') IS NOT NULL) AS t3,
              (to_regclass('public.security_events') IS NOT NULL) AS t4
          `),
          10000
        );
        const row = regCheck.rows[0];
        if (row?.t1 && row?.t2 && row?.t3 && row?.t4) {
          tablesReady = true;
          return;
        }
      } catch {
        // Fall through to full DDL creation below
      }

      try {
        await runWithTimeout(db.query(ddlSql), 18000);
        tablesReady = true;
      } catch (primaryErr: any) {
        if (pool !== db) {
          await runWithTimeout(pool.query(ddlSql), 18000);
          tablesReady = true;
        } else {
          throw primaryErr;
        }
      }
    } catch (err: any) {
      console.warn('[AdminSecurity] PostgreSQL init error:', err?.message || err);
    } finally {
      tablesInitPromise = null;
    }
  })();

  return tablesInitPromise;
}

export async function recordSecurityEvent(params: {
  severity: SecurityEventSeverity;
  category: string;
  actorUid?: string | null;
  actorEmail?: string | null;
  actorType?: string | null;
  ipAddress?: string | null;
  deviceLabel?: string | null;
  summary: string;
  details?: Record<string, unknown>;
}): Promise<SecurityEventRecord | null> {
  try {
    await ensureAdminSecurityDatabaseInitialized();
    const id = `secevt_${Date.now()}_${crypto.randomBytes(5).toString('hex')}`;
    const maskedIp = params.ipAddress ? maskIpAddress(params.ipAddress) : null;
    const res = await db.query(
      `INSERT INTO security_events
         (id, severity, category, actor_uid, actor_email, actor_type, ip_address, device_label, summary, details_json)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb)
       RETURNING *`,
      [
        id,
        params.severity,
        params.category,
        params.actorUid || null,
        params.actorEmail || null,
        params.actorType || null,
        maskedIp,
        params.deviceLabel || null,
        params.summary,
        JSON.stringify(params.details || {}),
      ]
    );
    const row = res.rows[0];
    return row ? mapSecurityEventRow(row) : null;
  } catch (err: any) {
    console.warn('[AdminSecurity] Could not record security event:', err?.message || err);
    return null;
  }
}

function mapSecurityEventRow(row: any): SecurityEventRecord {
  return {
    id: String(row.id),
    severity: (row.severity || 'info') as SecurityEventSeverity,
    category: String(row.category || ''),
    actorUid: row.actor_uid || null,
    actorEmail: row.actor_email || null,
    actorType: row.actor_type || null,
    ipAddress: row.ip_address || null,
    deviceLabel: row.device_label || null,
    summary: String(row.summary || ''),
    details:
      row.details_json && typeof row.details_json === 'object' ? row.details_json : {},
    acknowledged: Boolean(row.acknowledged),
    acknowledgedBy: row.acknowledged_by || null,
    acknowledgedAt: row.acknowledged_at ? new Date(row.acknowledged_at).toISOString() : null,
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
  };
}

function mapSessionRow(row: any, currentSessionId?: string): AdminSecuritySessionRecord {
  return {
    sessionId: String(row.session_id),
    userUid: String(row.user_uid),
    email: String(row.email),
    actorType: String(row.actor_type || 'primary_admin'),
    ipMasked: String(row.ip_masked || 'Inconnue'),
    deviceLabel: String(row.device_label || 'Navigateur'),
    twoFactorVerifiedAt: row.two_factor_verified_at
      ? new Date(row.two_factor_verified_at).toISOString()
      : null,
    stepUpExpiresAt: row.step_up_expires_at
      ? new Date(row.step_up_expires_at).toISOString()
      : null,
    revoked: Boolean(row.revoked),
    lastSeenAt: row.last_seen_at
      ? new Date(row.last_seen_at).toISOString()
      : new Date().toISOString(),
    createdAt: row.created_at
      ? new Date(row.created_at).toISOString()
      : new Date().toISOString(),
    isCurrent: currentSessionId ? String(row.session_id) === currentSessionId : false,
  };
}

export async function getAdminSecurityPolicy(): Promise<AdminSecurityPolicy> {
  try {
    await ensureAdminSecurityDatabaseInitialized();
    const res = await db.query(
      `SELECT value FROM app_settings WHERE key = 'admin_security_policy' LIMIT 1`
    );
    const raw = res.rows[0]?.value;
    if (!raw || typeof raw !== 'object') {
      return { ...DEFAULT_ADMIN_SECURITY_POLICY };
    }
    return {
      requireTwoFactorForPrimaryAdmins: Boolean(raw.requireTwoFactorForPrimaryAdmins),
      requireTwoFactorForCollaborators: Boolean(raw.requireTwoFactorForCollaborators),
      requireStepUpForSensitiveActions:
        raw.requireStepUpForSensitiveActions === undefined
          ? true
          : Boolean(raw.requireStepUpForSensitiveActions),
      stepUpTtlMinutes: Math.max(
        5,
        Math.min(60, Number(raw.stepUpTtlMinutes) || DEFAULT_ADMIN_SECURITY_POLICY.stepUpTtlMinutes)
      ),
      alertOnNewDeviceOrIp:
        raw.alertOnNewDeviceOrIp === undefined
          ? true
          : Boolean(raw.alertOnNewDeviceOrIp),
    };
  } catch {
    return { ...DEFAULT_ADMIN_SECURITY_POLICY };
  }
}

export async function updateAdminSecurityPolicy(
  partial: Partial<AdminSecurityPolicy>,
  actor: { uid: string; email: string; ip?: string; deviceLabel?: string }
): Promise<AdminSecurityPolicy> {
  await ensureAdminSecurityDatabaseInitialized();
  const current = await getAdminSecurityPolicy();
  const next: AdminSecurityPolicy = {
    requireTwoFactorForPrimaryAdmins:
      partial.requireTwoFactorForPrimaryAdmins !== undefined
        ? Boolean(partial.requireTwoFactorForPrimaryAdmins)
        : current.requireTwoFactorForPrimaryAdmins,
    requireTwoFactorForCollaborators:
      partial.requireTwoFactorForCollaborators !== undefined
        ? Boolean(partial.requireTwoFactorForCollaborators)
        : current.requireTwoFactorForCollaborators,
    requireStepUpForSensitiveActions:
      partial.requireStepUpForSensitiveActions !== undefined
        ? Boolean(partial.requireStepUpForSensitiveActions)
        : current.requireStepUpForSensitiveActions,
    stepUpTtlMinutes:
      partial.stepUpTtlMinutes !== undefined
        ? Math.max(5, Math.min(60, Number(partial.stepUpTtlMinutes) || 15))
        : current.stepUpTtlMinutes,
    alertOnNewDeviceOrIp:
      partial.alertOnNewDeviceOrIp !== undefined
        ? Boolean(partial.alertOnNewDeviceOrIp)
        : current.alertOnNewDeviceOrIp,
  };

  await db.query(
    `INSERT INTO app_settings (key, value, updated_at)
     VALUES ('admin_security_policy', $1::jsonb, NOW())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
    [JSON.stringify(next)]
  );

  await recordSecurityEvent({
    severity: 'warning',
    category: 'security_policy_updated',
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorType: 'primary_admin',
    ipAddress: actor.ip,
    deviceLabel: actor.deviceLabel,
    summary: `Politique de sécurité administrateur mise à jour par ${actor.email}.`,
    details: { previous: current, next },
  });

  return next;
}

export async function recordAdminSessionAndDetectAnomaly(params: {
  uid: string;
  userId?: number | null;
  email: string;
  actorType: 'primary_admin' | 'admin_collaborator';
  req?: express.Request | null;
}): Promise<{
  session: AdminSecuritySessionRecord;
  revoked: boolean;
  isNewDeviceOrIp: boolean;
}> {
  await ensureAdminSecurityDatabaseInitialized();
  const ip = extractClientIp(params.req);
  const ua = String(params.req?.headers['user-agent'] || '');
  const fp = deriveSessionFingerprint({ uid: params.uid, ip, userAgent: ua });

  const existingSessionRes = await db.query(
    `SELECT * FROM admin_security_sessions WHERE session_id = $1 LIMIT 1`,
    [fp.sessionId]
  );

  if (existingSessionRes.rows.length > 0) {
    const existing = existingSessionRes.rows[0];
    if (existing.revoked) {
      return {
        session: mapSessionRow(existing, fp.sessionId),
        revoked: true,
        isNewDeviceOrIp: false,
      };
    }

    const updated = await db.query(
      `UPDATE admin_security_sessions
       SET last_seen_at = NOW(), email = $2, actor_type = $3
       WHERE session_id = $1
       RETURNING *`,
      [fp.sessionId, params.email, params.actorType]
    );
    return {
      session: mapSessionRow(updated.rows[0], fp.sessionId),
      revoked: false,
      isNewDeviceOrIp: false,
    };
  }

  // Check if this admin has previously used sessions from other devices/IPs
  const priorCountRes = await db.query(
    `SELECT COUNT(*)::int AS cnt FROM admin_security_sessions WHERE user_uid = $1`,
    [params.uid]
  );
  const hasPriorSessions = Number(priorCountRes.rows[0]?.cnt || 0) > 0;

  const inserted = await db.query(
    `INSERT INTO admin_security_sessions
       (session_id, user_uid, email, actor_type, ip_hash, ip_masked, user_agent, device_label)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     ON CONFLICT (session_id) DO UPDATE
       SET last_seen_at = NOW(), email = EXCLUDED.email, actor_type = EXCLUDED.actor_type
     RETURNING *`,
    [
      fp.sessionId,
      params.uid,
      params.email,
      params.actorType,
      fp.ipHash,
      fp.ipMasked,
      fp.userAgent,
      fp.deviceLabel,
    ]
  );

  if (hasPriorSessions) {
    const policy = await getAdminSecurityPolicy();
    if (policy.alertOnNewDeviceOrIp) {
      await recordSecurityEvent({
        severity: 'warning',
        category: 'unusual_admin_login',
        actorUid: params.uid,
        actorEmail: params.email,
        actorType: params.actorType,
        ipAddress: ip,
        deviceLabel: fp.deviceLabel,
        summary: `Connexion administrative depuis un nouvel appareil ou réseau (${fp.deviceLabel} • ${fp.ipMasked}).`,
        details: { sessionId: fp.sessionId, ipMasked: fp.ipMasked, deviceLabel: fp.deviceLabel },
      });

      const throttleKey = `${params.uid}:${fp.ipHash}`;
      const lastSent = unusualAlertThrottle.get(throttleKey) || 0;
      if (params.userId && Date.now() - lastSent > 6 * 60 * 60 * 1000) {
        unusualAlertThrottle.set(throttleKey, Date.now());
        void sendNotificationEmailToUser({
          userId: params.userId,
          subject: 'Alerte sécurité — Nouvelle connexion administrateur détectée',
          message: [
            'Bonjour,',
            '',
            `Une nouvelle session administrative a été détectée sur votre compte (${params.email}).`,
            `Appareil : ${fp.deviceLabel}`,
            `Adresse réseau : ${fp.ipMasked}`,
            '',
            "Si vous n'êtes pas à l'origine de cette connexion, ouvrez immédiatement l'onglet Sécurité de votre console administrateur pour révoquer cette session et activer la double authentification 2FA.",
          ].join('\n'),
          referenceId: `sec_unusual_login_${params.uid}_${Date.now()}`,
        }).catch(() => {});
      }
    }
  } else {
    await recordSecurityEvent({
      severity: 'info',
      category: 'admin_session_started',
      actorUid: params.uid,
      actorEmail: params.email,
      actorType: params.actorType,
      ipAddress: ip,
      deviceLabel: fp.deviceLabel,
      summary: `Session administrateur ouverte (${fp.deviceLabel} • ${fp.ipMasked}).`,
      details: { sessionId: fp.sessionId },
    });
  }

  return {
    session: mapSessionRow(inserted.rows[0], fp.sessionId),
    revoked: false,
    isNewDeviceOrIp: hasPriorSessions,
  };
}

export async function isAdminSessionRevoked(params: {
  uid: string;
  req?: express.Request | null;
}): Promise<boolean> {
  try {
    await ensureAdminSecurityDatabaseInitialized();
    const ip = extractClientIp(params.req);
    const ua = String(params.req?.headers['user-agent'] || '');
    const fp = deriveSessionFingerprint({ uid: params.uid, ip, userAgent: ua });
    const res = await db.query(
      `SELECT revoked FROM admin_security_sessions WHERE session_id = $1 LIMIT 1`,
      [fp.sessionId]
    );
    return Boolean(res.rows[0]?.revoked);
  } catch {
    return false;
  }
}

export async function beginTotpEnrollment(params: {
  uid: string;
  userId?: number | null;
  email: string;
}): Promise<{
  secretBase32: string;
  otpauthUrl: string;
  qrDataUrl: string;
}> {
  await ensureAdminSecurityDatabaseInitialized();
  const secretBase32 = generateTotpSecretBase32(20);
  const encrypted = encryptSecret(secretBase32);

  await db.query(
    `INSERT INTO admin_two_factor_credentials
       (user_uid, user_id, email, totp_secret_enc, backup_codes_json, enabled, updated_at)
     VALUES ($1, $2, $3, $4, '[]'::jsonb, FALSE, NOW())
     ON CONFLICT (user_uid) DO UPDATE
       SET user_id = COALESCE(EXCLUDED.user_id, admin_two_factor_credentials.user_id),
           email = EXCLUDED.email,
           totp_secret_enc = EXCLUDED.totp_secret_enc,
           enabled = FALSE,
           updated_at = NOW()`,
    [params.uid, params.userId || null, params.email, encrypted]
  );

  const label = encodeURIComponent(`Simplify:${params.email}`);
  const otpauthUrl = `otpauth://totp/${label}?secret=${secretBase32}&issuer=Simplify&algorithm=SHA1&digits=6&period=30`;
  const qrDataUrl = await QRCode.toDataURL(otpauthUrl, {
    width: 220,
    margin: 2,
    color: { dark: '#0f172a', light: '#ffffff' },
  });

  return { secretBase32, otpauthUrl, qrDataUrl };
}

export function signAdminStepUpToken(params: {
  uid: string;
  sessionId: string;
  method: 'totp' | 'recovery_code' | 'fresh_session';
  ttlMinutes: number;
}): { token: string; expiresAt: string } {
  const expMs = Date.now() + Math.max(5, Math.min(60, params.ttlMinutes)) * 60 * 1000;
  const payload = Buffer.from(
    JSON.stringify({
      uid: params.uid,
      sid: params.sessionId,
      method: params.method,
      exp: expMs,
    }),
    'utf8'
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getMasterKey())
    .update(payload)
    .digest('base64url');
  return {
    token: `${payload}.${sig}`,
    expiresAt: new Date(expMs).toISOString(),
  };
}

export function verifyAdminStepUpToken(
  token: string,
  expectedUid: string
): { valid: boolean; sessionId?: string; method?: string; expiresAt?: number } {
  const raw = String(token || '').trim();
  const dotIdx = raw.indexOf('.');
  if (dotIdx <= 0) return { valid: false };
  const payloadB64 = raw.slice(0, dotIdx);
  const sigB64 = raw.slice(dotIdx + 1);
  if (!payloadB64 || !sigB64) return { valid: false };

  const expectedSig = crypto
    .createHmac('sha256', getMasterKey())
    .update(payloadB64)
    .digest('base64url');

  const sigBuf = Buffer.from(sigB64, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return { valid: false };
  }

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (!parsed || parsed.uid !== expectedUid) return { valid: false };
    if (typeof parsed.exp !== 'number' || parsed.exp <= Date.now()) return { valid: false };
    return {
      valid: true,
      sessionId: typeof parsed.sid === 'string' ? parsed.sid : undefined,
      method: typeof parsed.method === 'string' ? parsed.method : undefined,
      expiresAt: parsed.exp,
    };
  } catch {
    return { valid: false };
  }
}

export async function confirmAndEnableTotpEnrollment(params: {
  uid: string;
  userId?: number | null;
  email: string;
  actorType: 'primary_admin' | 'admin_collaborator';
  code: string;
  req?: express.Request | null;
}): Promise<{
  backupCodes: string[];
  stepUpToken: string;
  stepUpExpiresAt: string;
}> {
  await ensureAdminSecurityDatabaseInitialized();
  const res = await db.query(
    `SELECT * FROM admin_two_factor_credentials WHERE user_uid = $1 LIMIT 1`,
    [params.uid]
  );
  const row = res.rows[0];
  if (!row) {
    throw new Error("Aucune configuration 2FA en attente n'a été initialisée.");
  }

  const secretBase32 = decryptSecret(row.totp_secret_enc);
  if (!verifyTotpCode(secretBase32, params.code, 1)) {
    await recordSecurityEvent({
      severity: 'warning',
      category: '2fa_enroll_failed',
      actorUid: params.uid,
      actorEmail: params.email,
      actorType: params.actorType,
      ipAddress: extractClientIp(params.req),
      deviceLabel: describeUserAgent(String(params.req?.headers['user-agent'] || '')),
      summary: `Échec de confirmation initiale 2FA pour ${params.email}.`,
    });
    throw new Error('Code à 6 chiffres invalide ou expiré. Vérifiez l’heure de votre téléphone.');
  }

  const { plainCodes, hashedCodes } = generateBackupCodes();
  await db.query(
    `UPDATE admin_two_factor_credentials
     SET enabled = TRUE,
         backup_codes_json = $2::jsonb,
         last_verified_at = NOW(),
         updated_at = NOW()
     WHERE user_uid = $1`,
    [params.uid, JSON.stringify(hashedCodes)]
  );

  const policy = await getAdminSecurityPolicy();
  const sessionRes = await recordAdminSessionAndDetectAnomaly({
    uid: params.uid,
    userId: params.userId,
    email: params.email,
    actorType: params.actorType,
    req: params.req,
  });

  const stepUp = signAdminStepUpToken({
    uid: params.uid,
    sessionId: sessionRes.session.sessionId,
    method: 'totp',
    ttlMinutes: policy.stepUpTtlMinutes,
  });

  await db.query(
    `UPDATE admin_security_sessions
     SET two_factor_verified_at = NOW(),
         step_up_expires_at = $2,
         last_seen_at = NOW()
     WHERE session_id = $1`,
    [sessionRes.session.sessionId, stepUp.expiresAt]
  );

  await recordSecurityEvent({
    severity: 'info',
    category: '2fa_enrolled',
    actorUid: params.uid,
    actorEmail: params.email,
    actorType: params.actorType,
    ipAddress: extractClientIp(params.req),
    deviceLabel: sessionRes.session.deviceLabel,
    summary: `Double authentification TOTP activée par ${params.email}.`,
  });

  return {
    backupCodes: plainCodes,
    stepUpToken: stepUp.token,
    stepUpExpiresAt: stepUp.expiresAt,
  };
}

export async function verifyAdminTwoFactorOrStepUp(params: {
  uid: string;
  userId?: number | null;
  email: string;
  actorType: 'primary_admin' | 'admin_collaborator';
  code?: string;
  recoveryCode?: string;
  confirmFreshAuth?: boolean;
  firebaseAuthAgeSeconds?: number | null;
  req?: express.Request | null;
}): Promise<{
  method: 'totp' | 'recovery_code' | 'fresh_session';
  stepUpToken: string;
  stepUpExpiresAt: string;
  backupCodesRemaining: number;
}> {
  await ensureAdminSecurityDatabaseInitialized();
  const policy = await getAdminSecurityPolicy();
  const sessionRes = await recordAdminSessionAndDetectAnomaly({
    uid: params.uid,
    userId: params.userId,
    email: params.email,
    actorType: params.actorType,
    req: params.req,
  });

  if (sessionRes.revoked) {
    throw new Error('Cette session administrative a été révoquée. Veuillez vous reconnecter.');
  }

  const credRes = await db.query(
    `SELECT * FROM admin_two_factor_credentials WHERE user_uid = $1 LIMIT 1`,
    [params.uid]
  );
  const cred = credRes.rows[0];
  const isEnrolled = Boolean(cred && cred.enabled);

  if (isEnrolled) {
    const secretBase32 = decryptSecret(cred.totp_secret_enc);
    const storedBackup: StoredBackupCode[] = Array.isArray(cred.backup_codes_json)
      ? cred.backup_codes_json
      : [];

    let method: 'totp' | 'recovery_code' | null = null;
    let nextBackup = storedBackup;

    if (params.code && verifyTotpCode(secretBase32, params.code, 1)) {
      method = 'totp';
    } else if (params.recoveryCode) {
      const backupCheck = verifyAndConsumeBackupCode(storedBackup, params.recoveryCode);
      if (backupCheck.matched) {
        method = 'recovery_code';
        nextBackup = backupCheck.updated;
      }
    }

    if (!method) {
      await recordSecurityEvent({
        severity: 'warning',
        category: '2fa_failed',
        actorUid: params.uid,
        actorEmail: params.email,
        actorType: params.actorType,
        ipAddress: extractClientIp(params.req),
        deviceLabel: sessionRes.session.deviceLabel,
        summary: `Code 2FA invalide saisi pour ${params.email}.`,
      });
      throw new Error('Code 2FA ou code de secours invalide.');
    }

    await db.query(
      `UPDATE admin_two_factor_credentials
       SET backup_codes_json = $2::jsonb,
           last_verified_at = NOW(),
           updated_at = NOW()
       WHERE user_uid = $1`,
      [params.uid, JSON.stringify(nextBackup)]
    );

    const stepUp = signAdminStepUpToken({
      uid: params.uid,
      sessionId: sessionRes.session.sessionId,
      method,
      ttlMinutes: policy.stepUpTtlMinutes,
    });

    await db.query(
      `UPDATE admin_security_sessions
       SET two_factor_verified_at = NOW(),
           step_up_expires_at = $2,
           last_seen_at = NOW()
       WHERE session_id = $1`,
      [sessionRes.session.sessionId, stepUp.expiresAt]
    );

    await recordSecurityEvent({
      severity: method === 'recovery_code' ? 'warning' : 'info',
      category: method === 'recovery_code' ? '2fa_recovery_used' : '2fa_verified',
      actorUid: params.uid,
      actorEmail: params.email,
      actorType: params.actorType,
      ipAddress: extractClientIp(params.req),
      deviceLabel: sessionRes.session.deviceLabel,
      summary:
        method === 'recovery_code'
          ? `Code de secours 2FA utilisé par ${params.email}.`
          : `Vérification 2FA confirmée par ${params.email}.`,
    });

    return {
      method,
      stepUpToken: stepUp.token,
      stepUpExpiresAt: stepUp.expiresAt,
      backupCodesRemaining: nextBackup.filter((c) => !c.usedAt).length,
    };
  }

  // Not enrolled in TOTP: check if policy mandates 2FA enrollment first
  const policyRequires2fa =
    params.actorType === 'primary_admin'
      ? policy.requireTwoFactorForPrimaryAdmins
      : policy.requireTwoFactorForCollaborators;
  if (policyRequires2fa) {
    throw new Error('La politique de sécurité exige d’activer la 2FA avant cette opération.');
  }

  // Confirm step-up using fresh Firebase authentication session
  if (!params.confirmFreshAuth) {
    throw new Error('Confirmation de réauthentification requise.');
  }
  if (
    typeof params.firebaseAuthAgeSeconds === 'number' &&
    params.firebaseAuthAgeSeconds > 12 * 3600
  ) {
    throw new Error('Session trop ancienne — veuillez vous reconnecter puis réessayer.');
  }

  const stepUp = signAdminStepUpToken({
    uid: params.uid,
    sessionId: sessionRes.session.sessionId,
    method: 'fresh_session',
    ttlMinutes: policy.stepUpTtlMinutes,
  });

  await db.query(
    `UPDATE admin_security_sessions
     SET step_up_expires_at = $2,
         last_seen_at = NOW()
     WHERE session_id = $1`,
    [sessionRes.session.sessionId, stepUp.expiresAt]
  );

  await recordSecurityEvent({
    severity: 'info',
    category: 'step_up_verified',
    actorUid: params.uid,
    actorEmail: params.email,
    actorType: params.actorType,
    ipAddress: extractClientIp(params.req),
    deviceLabel: sessionRes.session.deviceLabel,
    summary: `Réauthentification sensible confirmée par ${params.email}.`,
  });

  return {
    method: 'fresh_session',
    stepUpToken: stepUp.token,
    stepUpExpiresAt: stepUp.expiresAt,
    backupCodesRemaining: 0,
  };
}

export async function disableAdminTwoFactor(params: {
  uid: string;
  email: string;
  actorType: 'primary_admin' | 'admin_collaborator';
  code?: string;
  req?: express.Request | null;
}): Promise<void> {
  await ensureAdminSecurityDatabaseInitialized();
  const credRes = await db.query(
    `SELECT * FROM admin_two_factor_credentials WHERE user_uid = $1 LIMIT 1`,
    [params.uid]
  );
  const cred = credRes.rows[0];
  if (!cred || !cred.enabled) return;

  const secretBase32 = decryptSecret(cred.totp_secret_enc);
  const storedBackup: StoredBackupCode[] = Array.isArray(cred.backup_codes_json)
    ? cred.backup_codes_json
    : [];
  const totpOk = params.code ? verifyTotpCode(secretBase32, params.code, 1) : false;
  const backupCheck = !totpOk && params.code
    ? verifyAndConsumeBackupCode(storedBackup, params.code)
    : { matched: false, updated: storedBackup };

  if (!totpOk && !backupCheck.matched) {
    throw new Error('Code 2FA actuel ou code de secours requis pour désactiver la 2FA.');
  }

  await db.query(
    `DELETE FROM admin_two_factor_credentials WHERE user_uid = $1`,
    [params.uid]
  );
  await db.query(
    `UPDATE admin_security_sessions
     SET two_factor_verified_at = NULL, step_up_expires_at = NULL
     WHERE user_uid = $1`,
    [params.uid]
  );

  await recordSecurityEvent({
    severity: 'critical',
    category: '2fa_disabled',
    actorUid: params.uid,
    actorEmail: params.email,
    actorType: params.actorType,
    ipAddress: extractClientIp(params.req),
    deviceLabel: describeUserAgent(String(params.req?.headers['user-agent'] || '')),
    summary: `Double authentification TOTP désactivée pour ${params.email}.`,
  });
}

export async function getAdminTwoFactorStatusForUser(params: {
  uid: string;
  actorType: 'primary_admin' | 'admin_collaborator';
  req?: express.Request | null;
}): Promise<AdminTwoFactorStatus> {
  await ensureAdminSecurityDatabaseInitialized();
  const policy = await getAdminSecurityPolicy();
  const ip = extractClientIp(params.req);
  const ua = String(params.req?.headers['user-agent'] || '');
  const fp = deriveSessionFingerprint({ uid: params.uid, ip, userAgent: ua });

  const [credRes, sessionRes] = await Promise.all([
    db.query(
      `SELECT enabled, last_verified_at, backup_codes_json
       FROM admin_two_factor_credentials
       WHERE user_uid = $1
       LIMIT 1`,
      [params.uid]
    ),
    db.query(
      `SELECT two_factor_verified_at, step_up_expires_at, revoked
       FROM admin_security_sessions
       WHERE session_id = $1
       LIMIT 1`,
      [fp.sessionId]
    ),
  ]);

  const cred = credRes.rows[0];
  const sess = sessionRes.rows[0];
  const enrolled = Boolean(cred && cred.enabled);
  const pendingEnrollment = Boolean(cred && !cred.enabled);
  const backupCodes: StoredBackupCode[] = Array.isArray(cred?.backup_codes_json)
    ? cred.backup_codes_json
    : [];

  const requiredByPolicy =
    params.actorType === 'primary_admin'
      ? policy.requireTwoFactorForPrimaryAdmins
      : policy.requireTwoFactorForCollaborators;

  // Check session DB or valid X-Admin-StepUp-Token header
  const headerToken = String(params.req?.headers['x-admin-stepup-token'] || '').trim();
  const tokenCheck = headerToken ? verifyAdminStepUpToken(headerToken, params.uid) : { valid: false };

  const sessionVerifiedAt = sess?.two_factor_verified_at
    ? new Date(sess.two_factor_verified_at).getTime()
    : 0;
  const verifiedInSession =
    !sess?.revoked &&
    (sessionVerifiedAt > 0 || (tokenCheck.valid && tokenCheck.method !== 'fresh_session'));

  const dbStepUpExp = sess?.step_up_expires_at ? new Date(sess.step_up_expires_at).getTime() : 0;
  const tokenExp = tokenCheck.valid && tokenCheck.expiresAt ? tokenCheck.expiresAt : 0;
  const maxStepUpExp = Math.max(dbStepUpExp, tokenExp);
  const stepUpActive = !sess?.revoked && maxStepUpExp > Date.now();

  return {
    enrolled,
    pendingEnrollment,
    requiredByPolicy,
    verifiedInSession,
    stepUpActive,
    stepUpExpiresAt: stepUpActive ? new Date(maxStepUpExp).toISOString() : null,
    lastVerifiedAt: cred?.last_verified_at ? new Date(cred.last_verified_at).toISOString() : null,
    backupCodesRemaining: backupCodes.filter((c) => !c.usedAt).length,
    currentSessionId: fp.sessionId,
    currentDeviceLabel: fp.deviceLabel,
    currentIpMasked: fp.ipMasked,
  };
}

export async function getAdminSecurityDashboard(params: {
  currentSessionId?: string | null;
  severityFilter?: string | null;
  limit?: number;
}): Promise<{
  policy: AdminSecurityPolicy;
  sessions: AdminSecuritySessionRecord[];
  events: SecurityEventRecord[];
  summary: {
    openAlertsCount: number;
    criticalAlertsCount: number;
    activeSessionsCount: number;
    enrolledAdminsCount: number;
  };
}> {
  await ensureAdminSecurityDatabaseInitialized();
  const policy = await getAdminSecurityPolicy();
  const limit = Math.max(10, Math.min(200, Number(params.limit) || 80));

  const sev = String(params.severityFilter || '').trim().toLowerCase();
  const validSev = ['info', 'warning', 'critical'].includes(sev) ? sev : null;

  const [sessionsRes, eventsRes, summaryRes, enrolledRes] = await Promise.all([
    db.query(
      `SELECT * FROM admin_security_sessions
       ORDER BY revoked ASC, last_seen_at DESC
       LIMIT 60`
    ),
    validSev
      ? db.query(
          `SELECT * FROM security_events WHERE severity = $1 ORDER BY created_at DESC LIMIT $2`,
          [validSev, limit]
        )
      : db.query(`SELECT * FROM security_events ORDER BY created_at DESC LIMIT $1`, [limit]),
    db.query(`
      SELECT
        COUNT(*) FILTER (WHERE acknowledged = FALSE AND severity IN ('warning', 'critical'))::int AS open_alerts,
        COUNT(*) FILTER (WHERE acknowledged = FALSE AND severity = 'critical')::int AS critical_alerts
      FROM security_events
    `),
    db.query(`
      SELECT COUNT(*)::int AS enrolled_count
      FROM admin_two_factor_credentials
      WHERE enabled = TRUE
    `),
  ]);

  const sessions = sessionsRes.rows.map((r) =>
    mapSessionRow(r, params.currentSessionId || undefined)
  );
  const activeSessionsCount = sessions.filter((s) => !s.revoked).length;

  return {
    policy,
    sessions,
    events: eventsRes.rows.map(mapSecurityEventRow),
    summary: {
      openAlertsCount: Number(summaryRes.rows[0]?.open_alerts || 0),
      criticalAlertsCount: Number(summaryRes.rows[0]?.critical_alerts || 0),
      activeSessionsCount,
      enrolledAdminsCount: Number(enrolledRes.rows[0]?.enrolled_count || 0),
    },
  };
}

export async function acknowledgeSecurityEvent(
  eventId: string,
  actorEmail: string
): Promise<SecurityEventRecord | null> {
  await ensureAdminSecurityDatabaseInitialized();
  const res = await db.query(
    `UPDATE security_events
     SET acknowledged = TRUE,
         acknowledged_by = $2,
         acknowledged_at = NOW()
     WHERE id = $1
     RETURNING *`,
    [eventId, actorEmail]
  );
  return res.rows[0] ? mapSecurityEventRow(res.rows[0]) : null;
}

export async function revokeAdminSecuritySession(params: {
  sessionId: string;
  actorUid: string;
  actorEmail: string;
  req?: express.Request | null;
}): Promise<AdminSecuritySessionRecord | null> {
  await ensureAdminSecurityDatabaseInitialized();
  const res = await db.query(
    `UPDATE admin_security_sessions
     SET revoked = TRUE,
         two_factor_verified_at = NULL,
         step_up_expires_at = NULL
     WHERE session_id = $1
     RETURNING *`,
    [params.sessionId]
  );
  const row = res.rows[0];
  if (!row) return null;

  await recordSecurityEvent({
    severity: 'warning',
    category: 'session_revoked',
    actorUid: params.actorUid,
    actorEmail: params.actorEmail,
    actorType: 'primary_admin',
    ipAddress: extractClientIp(params.req),
    deviceLabel: describeUserAgent(String(params.req?.headers['user-agent'] || '')),
    summary: `Session administrateur révoquée (${row.email} • ${row.device_label}).`,
    details: { revokedSessionId: params.sessionId, targetEmail: row.email },
  });

  return mapSessionRow(row);
}

/**
 * Middleware verifying step-up re-authentication for sensitive admin mutations.
 * - Checks revoked session first.
 * - If caller has TOTP enabled: requires valid X-Admin-StepUp-Token (or active DB step-up window).
 * - If policy requires 2FA and caller has NOT enrolled: returns 428 ADMIN_2FA_ENROLLMENT_REQUIRED.
 * - If TOTP is not enrolled and policy allows non-2FA: accepts either active stepUp window
 *   or fresh Firebase auth token (`auth_time <= 15 minutes`), otherwise returns 428 ADMIN_STEP_UP_REQUIRED.
 */
export function createRequireAdminStepUpMiddleware(actionLabel: string): express.RequestHandler {
  return async (req: any, res: express.Response, next: express.NextFunction) => {
    try {
      const dbUser = req.dbUser || req.adminUser;
      const uid = String(dbUser?.uid || req.user?.uid || '');
      const email = String(dbUser?.email || req.userEmail || '');
      const actorType: 'primary_admin' | 'admin_collaborator' =
        req.adminAccess?.level === 'admin_collaborator' ? 'admin_collaborator' : 'primary_admin';

      if (!uid) {
        return res.status(401).json({ success: false, error: 'Authentification requise.' });
      }

      const revoked = await isAdminSessionRevoked({ uid, req });
      if (revoked) {
        return res.status(401).json({
          success: false,
          code: 'ADMIN_SESSION_REVOKED',
          error: 'Cette session administrateur a été révoquée. Veuillez vous reconnecter.',
        });
      }

      const policy = await getAdminSecurityPolicy();
      const status = await getAdminTwoFactorStatusForUser({ uid, actorType, req });

      if (status.requiredByPolicy && !status.enrolled) {
        void recordSecurityEvent({
          severity: 'warning',
          category: 'step_up_blocked_no_2fa',
          actorUid: uid,
          actorEmail: email,
          actorType,
          ipAddress: extractClientIp(req),
          deviceLabel: status.currentDeviceLabel,
          summary: `Opération sensible bloquée (${actionLabel}) : 2FA requise pour ${email}.`,
          details: { action: actionLabel },
        });
        return res.status(428).json({
          success: false,
          code: 'ADMIN_2FA_ENROLLMENT_REQUIRED',
          action: actionLabel,
          twoFactorEnrolled: false,
          error:
            'La politique de sécurité exige d’activer la double authentification 2FA avant d’exécuter cette opération.',
        });
      }

      if (!policy.requireStepUpForSensitiveActions) {
        return next();
      }

      if (status.stepUpActive) {
        void recordSecurityEvent({
          severity: 'info',
          category: 'sensitive_action_authorized',
          actorUid: uid,
          actorEmail: email,
          actorType,
          ipAddress: extractClientIp(req),
          deviceLabel: status.currentDeviceLabel,
          summary: `Opération sensible autorisée (${actionLabel}) par ${email}.`,
          details: { action: actionLabel, twoFactorEnrolled: status.enrolled },
        });
        return next();
      }

      // If 2FA is NOT enrolled yet and Firebase login itself is very recent (<= 5 min),
      // allow seamlessly unless explicitly enrolled, to avoid disrupting freshly logged-in mobile admins.
      const authTime = typeof req.user?.auth_time === 'number' ? req.user.auth_time : null;
      if (!status.enrolled && authTime && Date.now() / 1000 - authTime <= 5 * 60) {
        return next();
      }

      return res.status(428).json({
        success: false,
        code: 'ADMIN_STEP_UP_REQUIRED',
        action: actionLabel,
        twoFactorEnrolled: status.enrolled,
        error: status.enrolled
          ? 'Réauthentification 2FA requise pour confirmer cette opération sensible.'
          : 'Confirmation de réauthentification requise pour exécuter cette opération sensible.',
      });
    } catch (err: any) {
      return res.status(503).json({
        success: false,
        error: err?.message || 'Erreur de vérification de sécurité administrateur.',
      });
    }
  };
}

import crypto from 'node:crypto';
import { adminPool, pool } from '../../../src/db/index.ts';
import type { TurboSmtpRegion } from '../../../lib/sendEmail.js';

export type EmailAuditStatus = 'sent' | 'failed' | 'skipped';

export type EmailAuditEventType =
  | 'email_confirmation'
  | 'account_confirmed'
  | 'login_alert'
  | 'logout_notification'
  | 'welcome'
  | 'password_reset'
  | 'notification'
  | 'subscription_activated'
  | 'credit_pack_purchased'
  | 'payment_refunded'
  | 'subscription_cancelled';

export interface EmailAuditLogEntry {
  id: number;
  userId: number | null;
  recipientEmail: string;
  eventType: string;
  subject: string;
  referenceId: string | null;
  region: string;
  status: EmailAuditStatus;
  providerMessageId: string | null;
  httpStatus: number | null;
  errorMessage: string | null;
  metadata: Record<string, any>;
  createdAt: string;
}

let emailAuditInitPromise: Promise<void> | null = null;
let emailAuditInitialized = false;

export async function ensureEmailAuditTableInitialized(): Promise<void> {
  if (emailAuditInitialized) return;
  if (emailAuditInitPromise) return emailAuditInitPromise;

  emailAuditInitPromise = (async () => {
    try {
      await adminPool.query(`
        CREATE TABLE IF NOT EXISTS email_audit_logs (
          id BIGSERIAL PRIMARY KEY,
          user_id INTEGER NULL,
          recipient_email TEXT NOT NULL,
          event_type TEXT NOT NULL,
          subject TEXT NOT NULL,
          reference_id TEXT NULL,
          region TEXT NOT NULL DEFAULT 'global',
          status TEXT NOT NULL,
          provider_message_id TEXT NULL,
          http_status INTEGER NULL,
          error_message TEXT NULL,
          metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE INDEX IF NOT EXISTS idx_email_audit_logs_created_at
          ON email_audit_logs (created_at DESC);

        CREATE INDEX IF NOT EXISTS idx_email_audit_logs_user_id
          ON email_audit_logs (user_id, created_at DESC);

        CREATE INDEX IF NOT EXISTS idx_email_audit_logs_status_event
          ON email_audit_logs (status, event_type, created_at DESC);

        CREATE UNIQUE INDEX IF NOT EXISTS idx_email_audit_logs_sent_ref_unique
          ON email_audit_logs (reference_id)
          WHERE reference_id IS NOT NULL AND status = 'sent';

        CREATE TABLE IF NOT EXISTS user_email_verifications (
          user_id INTEGER PRIMARY KEY,
          uid TEXT NOT NULL,
          email TEXT NOT NULL,
          code_hash TEXT NOT NULL,
          token_hash TEXT NOT NULL,
          attempts_count INTEGER NOT NULL DEFAULT 0,
          verified_at TIMESTAMPTZ NULL,
          expires_at TIMESTAMPTZ NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE INDEX IF NOT EXISTS idx_user_email_verifications_token_hash
          ON user_email_verifications (token_hash);
      `);

      if (process.env.SQL_USER) {
        const safeUser = process.env.SQL_USER.replace(/[^a-zA-Z0-9_]/g, '');
        if (safeUser) {
          await adminPool
            .query(
              `GRANT ALL PRIVILEGES ON TABLE email_audit_logs TO ${safeUser};
               GRANT USAGE, SELECT ON SEQUENCE email_audit_logs_id_seq TO ${safeUser};
               GRANT ALL PRIVILEGES ON TABLE user_email_verifications TO ${safeUser};`
            )
            .catch(() => {});
        }
      }
      emailAuditInitialized = true;
    } catch (err: any) {
      emailAuditInitPromise = null;
      console.warn('[EmailAudit] Table initialization warning:', err?.message || err);
    }
  })();

  return emailAuditInitPromise;
}

function hashVerificationValue(value: string): string {
  return crypto.createHash('sha256').update(String(value || '').trim()).digest('hex');
}

function timingSafeHexEquals(aHex: string, bHex: string): boolean {
  const aBuf = Buffer.from(aHex, 'utf8');
  const bBuf = Buffer.from(bHex, 'utf8');
  if (aBuf.length !== bBuf.length) return false;
  return crypto.timingSafeEqual(aBuf, bBuf);
}

export async function createOrRefreshEmailVerificationChallenge(params: {
  userId: number;
  uid: string;
  email: string;
  ttlMinutes?: number;
}): Promise<{
  code: string;
  rawToken: string;
  expiresAt: string;
  ttlMinutes: number;
}> {
  await ensureEmailAuditTableInitialized();
  const ttlMinutes = Math.max(5, Math.min(120, Math.floor(params.ttlMinutes ?? 30)));
  const code = String(crypto.randomInt(100000, 1000000));
  const rawToken = crypto.randomBytes(32).toString('hex');
  const codeHash = hashVerificationValue(code);
  const tokenHash = hashVerificationValue(rawToken);
  const expiresAtDate = new Date(Date.now() + ttlMinutes * 60 * 1000);
  const cleanEmail = String(params.email || '').trim().toLowerCase();

  await pool.query(
    `INSERT INTO user_email_verifications (
      user_id, uid, email, code_hash, token_hash, attempts_count, verified_at, expires_at, created_at, updated_at
    ) VALUES ($1, $2, $3, $4, $5, 0, NULL, $6::timestamptz, NOW(), NOW())
    ON CONFLICT (user_id) DO UPDATE SET
      uid = EXCLUDED.uid,
      email = EXCLUDED.email,
      code_hash = EXCLUDED.code_hash,
      token_hash = EXCLUDED.token_hash,
      attempts_count = 0,
      verified_at = NULL,
      expires_at = EXCLUDED.expires_at,
      updated_at = NOW()`,
    [params.userId, params.uid, cleanEmail, codeHash, tokenHash, expiresAtDate.toISOString()]
  );

  return {
    code,
    rawToken,
    expiresAt: expiresAtDate.toISOString(),
    ttlMinutes,
  };
}

export async function getUserEmailVerificationStatus(userId: number): Promise<{
  verified: boolean;
  pending: boolean;
  email?: string;
  expiresAt?: string;
}> {
  if (!Number.isInteger(userId) || userId <= 0) {
    return { verified: true, pending: false };
  }
  try {
    await ensureEmailAuditTableInitialized();
    const res = await pool.query(
      `SELECT email, verified_at, expires_at
       FROM user_email_verifications
       WHERE user_id = $1
       LIMIT 1`,
      [userId]
    );
    // Preserve seamless access for all existing/legacy accounts without a pending challenge row
    if (res.rows.length === 0) {
      return { verified: true, pending: false };
    }
    const row = res.rows[0];
    if (row.verified_at) {
      return {
        verified: true,
        pending: false,
        email: String(row.email || ''),
      };
    }
    return {
      verified: false,
      pending: true,
      email: String(row.email || ''),
      expiresAt: row.expires_at ? new Date(row.expires_at).toISOString() : undefined,
    };
  } catch (err: any) {
    console.warn('[EmailVerification] Status lookup warning:', err?.message || err);
    return { verified: true, pending: false };
  }
}

export async function confirmEmailVerificationByCode(params: {
  userId: number;
  code: string;
}): Promise<{
  ok: boolean;
  reason?: 'NOT_FOUND' | 'EXPIRED' | 'TOO_MANY_ATTEMPTS' | 'INVALID_CODE';
  email?: string;
  uid?: string;
  alreadyVerified?: boolean;
  remainingAttempts?: number;
}> {
  await ensureEmailAuditTableInitialized();
  const cleanCode = String(params.code || '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(cleanCode)) {
    return { ok: false, reason: 'INVALID_CODE' };
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SELECT pg_advisory_xact_lock($1)`, [params.userId]);
    const res = await client.query(
      `SELECT user_id, uid, email, code_hash, attempts_count, verified_at, expires_at
       FROM user_email_verifications
       WHERE user_id = $1
       FOR UPDATE`,
      [params.userId]
    );

    if (res.rows.length === 0) {
      await client.query('COMMIT');
      return { ok: false, reason: 'NOT_FOUND' };
    }

    const row = res.rows[0];
    if (row.verified_at) {
      await client.query('COMMIT');
      return {
        ok: true,
        alreadyVerified: true,
        email: String(row.email || ''),
        uid: String(row.uid || ''),
      };
    }

    const attempts = Number(row.attempts_count || 0);
    if (attempts >= 5) {
      await client.query('COMMIT');
      return { ok: false, reason: 'TOO_MANY_ATTEMPTS', remainingAttempts: 0 };
    }

    if (new Date(row.expires_at).getTime() <= Date.now()) {
      await client.query('COMMIT');
      return { ok: false, reason: 'EXPIRED' };
    }

    const expectedHash = String(row.code_hash || '');
    const suppliedHash = hashVerificationValue(cleanCode);
    if (!timingSafeHexEquals(expectedHash, suppliedHash)) {
      const nextAttempts = attempts + 1;
      await client.query(
        `UPDATE user_email_verifications
         SET attempts_count = $1, updated_at = NOW()
         WHERE user_id = $2`,
        [nextAttempts, params.userId]
      );
      await client.query('COMMIT');
      return {
        ok: false,
        reason: nextAttempts >= 5 ? 'TOO_MANY_ATTEMPTS' : 'INVALID_CODE',
        remainingAttempts: Math.max(0, 5 - nextAttempts),
      };
    }

    await client.query(
      `UPDATE user_email_verifications
       SET verified_at = NOW(), updated_at = NOW()
       WHERE user_id = $1`,
      [params.userId]
    );
    await client.query('COMMIT');

    return {
      ok: true,
      email: String(row.email || ''),
      uid: String(row.uid || ''),
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function confirmEmailVerificationByToken(params: {
  rawToken: string;
}): Promise<{
  ok: boolean;
  reason?: 'INVALID_OR_EXPIRED' | 'EXPIRED';
  userId?: number;
  uid?: string;
  email?: string;
  alreadyVerified?: boolean;
}> {
  await ensureEmailAuditTableInitialized();
  const cleanToken = String(params.rawToken || '').trim();
  if (!/^[a-f0-9]{32,128}$/i.test(cleanToken)) {
    return { ok: false, reason: 'INVALID_OR_EXPIRED' };
  }

  const tokenHash = hashVerificationValue(cleanToken);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const res = await client.query(
      `SELECT user_id, uid, email, verified_at, expires_at
       FROM user_email_verifications
       WHERE token_hash = $1
       FOR UPDATE`,
      [tokenHash]
    );

    if (res.rows.length === 0) {
      await client.query('COMMIT');
      return { ok: false, reason: 'INVALID_OR_EXPIRED' };
    }

    const row = res.rows[0];
    if (row.verified_at) {
      await client.query('COMMIT');
      return {
        ok: true,
        alreadyVerified: true,
        userId: Number(row.user_id),
        uid: String(row.uid || ''),
        email: String(row.email || ''),
      };
    }

    if (new Date(row.expires_at).getTime() <= Date.now()) {
      await client.query('COMMIT');
      return { ok: false, reason: 'EXPIRED' };
    }

    await client.query(
      `UPDATE user_email_verifications
       SET verified_at = NOW(), updated_at = NOW()
       WHERE user_id = $1`,
      [row.user_id]
    );
    await client.query('COMMIT');

    return {
      ok: true,
      userId: Number(row.user_id),
      uid: String(row.uid || ''),
      email: String(row.email || ''),
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

const auditDb = adminPool || pool;

export async function hasSentEmailWithReference(referenceId?: string | null): Promise<boolean> {
  const cleanRef = String(referenceId || '').trim();
  if (!cleanRef) return false;
  try {
    await ensureEmailAuditTableInitialized();
    const res = await auditDb.query(
      `SELECT 1 FROM email_audit_logs WHERE reference_id = $1 AND status = 'sent' LIMIT 1`,
      [cleanRef]
    );
    return res.rows.length > 0;
  } catch (err: any) {
    console.warn('[EmailAudit] Idempotency check warning:', err?.message || err);
    return false;
  }
}

function sanitizeErrorMessage(raw: unknown): string | null {
  if (!raw) return null;
  let text = typeof raw === 'string' ? raw : JSON.stringify(raw);
  const key = String(process.env.TURBOSMTP_CONSUMER_KEY || '').trim();
  const secret = String(process.env.TURBOSMTP_CONSUMER_SECRET || '').trim();
  if (key) text = text.split(key).join('[REDACTED]');
  if (secret) text = text.split(secret).join('[REDACTED]');
  return text.slice(0, 500);
}

export async function recordEmailAuditLog(params: {
  userId?: number | null;
  recipientEmail: string;
  eventType: EmailAuditEventType;
  subject: string;
  referenceId?: string | null;
  region: TurboSmtpRegion;
  status: EmailAuditStatus;
  providerMessageId?: string | null;
  httpStatus?: number | null;
  errorMessage?: unknown;
  metadata?: Record<string, any>;
}): Promise<void> {
  try {
    await ensureEmailAuditTableInitialized();
    const cleanRef = params.referenceId ? String(params.referenceId).trim().slice(0, 180) : null;
    await auditDb.query(
      `INSERT INTO email_audit_logs (
        user_id, recipient_email, event_type, subject, reference_id,
        region, status, provider_message_id, http_status, error_message, metadata_json, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, NOW())
      ON CONFLICT (reference_id) WHERE reference_id IS NOT NULL AND status = 'sent' DO NOTHING`,
      [
        params.userId ?? null,
        String(params.recipientEmail || '').trim().toLowerCase().slice(0, 254),
        params.eventType,
        String(params.subject || '').slice(0, 200),
        cleanRef,
        params.region,
        params.status,
        params.providerMessageId ? String(params.providerMessageId).slice(0, 180) : null,
        typeof params.httpStatus === 'number' && Number.isFinite(params.httpStatus)
          ? Math.trunc(params.httpStatus)
          : null,
        sanitizeErrorMessage(params.errorMessage),
        JSON.stringify(params.metadata || {}),
      ]
    );
  } catch (err: any) {
    console.warn('[EmailAudit] Failed to write audit log:', err?.message || err);
  }
}

const ALLOWED_STATUS_FILTERS = new Set<string>(['sent', 'failed', 'skipped']);
const ALLOWED_EVENT_FILTERS = new Set<string>([
  'email_confirmation',
  'account_confirmed',
  'login_alert',
  'logout_notification',
  'welcome',
  'password_reset',
  'notification',
  'subscription_activated',
  'credit_pack_purchased',
  'payment_refunded',
  'subscription_cancelled',
]);

export async function listEmailAuditLogs(params?: {
  limit?: number;
  status?: string;
  eventType?: string;
}): Promise<{
  summary: {
    total: number;
    sent: number;
    failed: number;
    skipped: number;
    last24hSent: number;
  };
  logs: EmailAuditLogEntry[];
}> {
  await ensureEmailAuditTableInitialized();
  const safeLimit = Math.min(100, Math.max(1, Math.floor(Number(params?.limit || 50))));
  const statusFilter =
    params?.status && ALLOWED_STATUS_FILTERS.has(params.status) ? params.status : null;
  const eventFilter =
    params?.eventType && ALLOWED_EVENT_FILTERS.has(params.eventType) ? params.eventType : null;

  const conditions: string[] = [];
  const values: any[] = [];
  if (statusFilter) {
    values.push(statusFilter);
    conditions.push(`status = $${values.length}`);
  }
  if (eventFilter) {
    values.push(eventFilter);
    conditions.push(`event_type = $${values.length}`);
  }
  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  values.push(safeLimit);

  const [logsRes, summaryRes] = await Promise.all([
    auditDb.query(
      `SELECT id, user_id, recipient_email, event_type, subject, reference_id,
              region, status, provider_message_id, http_status, error_message,
              metadata_json, created_at
       FROM email_audit_logs
       ${whereClause}
       ORDER BY created_at DESC, id DESC
       LIMIT $${values.length}`,
      values
    ),
    auditDb.query(`
      SELECT
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE status = 'sent')::int AS sent,
        COUNT(*) FILTER (WHERE status = 'failed')::int AS failed,
        COUNT(*) FILTER (WHERE status = 'skipped')::int AS skipped,
        COUNT(*) FILTER (WHERE status = 'sent' AND created_at >= NOW() - INTERVAL '24 hours')::int AS last_24h_sent
      FROM email_audit_logs
    `),
  ]);

  const s = summaryRes.rows[0] || {};
  return {
    summary: {
      total: Number(s.total || 0),
      sent: Number(s.sent || 0),
      failed: Number(s.failed || 0),
      skipped: Number(s.skipped || 0),
      last24hSent: Number(s.last_24h_sent || 0),
    },
    logs: logsRes.rows.map((r: any) => ({
      id: Number(r.id),
      userId: r.user_id !== null && r.user_id !== undefined ? Number(r.user_id) : null,
      recipientEmail: String(r.recipient_email || ''),
      eventType: String(r.event_type || ''),
      subject: String(r.subject || ''),
      referenceId: r.reference_id || null,
      region: String(r.region || 'global'),
      status: r.status as EmailAuditStatus,
      providerMessageId: r.provider_message_id || null,
      httpStatus: r.http_status !== null && r.http_status !== undefined ? Number(r.http_status) : null,
      errorMessage: r.error_message || null,
      metadata: r.metadata_json || {},
      createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
    })),
  };
}

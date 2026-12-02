/**
 * Simplify — Persistent PostgreSQL Security Rate-Limit, Anti-Brute-Force & Daily Cap Guardrails
 *
 * Persists operational security buckets in PostgreSQL (`security_rate_buckets`) so quotas,
 * rate limits, and adaptive authentication challenges survive server restarts and work
 * consistently across instances. Falls back gracefully to bounded in-memory tracking if
 * PostgreSQL is temporarily unreachable so legitimate mobile/desktop traffic is never blocked.
 */

import { pool } from '../../../src/db/index.ts';
import { dailyCounterRegistry } from './financialGuardrails.ts';

export interface PersistentRateLimitResult {
  allowed: boolean;
  current: number;
  limit: number;
  remaining: number;
  resetAtMs: number;
  source: 'postgres' | 'memory';
}

export interface AuthChallengeStatus {
  failures: number;
  threshold: number;
  challengeRequired: boolean;
  locked: boolean;
  lockedUntilMs: number | null;
  source: 'postgres' | 'memory';
}

let tableInitPromise: Promise<void> | null = null;
let tableReady = false;
let lastCleanupAtMs = 0;

interface MemoryBucket {
  count: number;
  resetAtMs: number;
  lockedUntilMs: number | null;
}

const memoryFallbackBuckets = new Map<string, MemoryBucket>();

function pruneMemoryFallbackIfNeeded(): void {
  if (memoryFallbackBuckets.size < 4000) return;
  const now = Date.now();
  for (const [k, v] of memoryFallbackBuckets.entries()) {
    if (v.resetAtMs <= now && (!v.lockedUntilMs || v.lockedUntilMs <= now)) {
      memoryFallbackBuckets.delete(k);
    }
  }
}

export async function ensureSecurityRateBucketsTableInitialized(): Promise<void> {
  if (tableReady) return;
  if (tableInitPromise) return tableInitPromise;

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

  tableInitPromise = (async () => {
    try {
      try {
        const regCheck = await runWithTimeout<{ rows: any[] }>(
          pool.query(`SELECT (to_regclass('public.security_rate_buckets') IS NOT NULL) AS exists_flag`),
          10000
        );
        if (regCheck.rows[0]?.exists_flag) {
          tableReady = true;
          return;
        }
      } catch {
        // Fall through to DDL creation
      }

      await runWithTimeout(
        pool.query(`
          CREATE TABLE IF NOT EXISTS security_rate_buckets (
            bucket_key TEXT PRIMARY KEY,
            hit_count INTEGER NOT NULL DEFAULT 0,
            reset_at TIMESTAMPTZ NOT NULL,
            locked_until TIMESTAMPTZ,
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
          );
          CREATE INDEX IF NOT EXISTS idx_security_rate_buckets_reset_at
            ON security_rate_buckets (reset_at);
        `),
        18000
      );
      tableReady = true;
    } catch (err: any) {
      console.warn('[SecurityGuardrails] PostgreSQL table init fallback:', err?.message || err);
    } finally {
      tableInitPromise = null;
    }
  })();

  return tableInitPromise;
}

export async function cleanupExpiredSecurityBuckets(): Promise<void> {
  const now = Date.now();
  if (now - lastCleanupAtMs < 10 * 60 * 1000) return;
  lastCleanupAtMs = now;
  try {
    await ensureSecurityRateBucketsTableInitialized();
    if (!tableReady) return;
    await pool.query(
      `DELETE FROM security_rate_buckets
       WHERE reset_at < NOW() - INTERVAL '1 hour'
         AND (locked_until IS NULL OR locked_until < NOW() - INTERVAL '1 hour')`
    );
  } catch {}
}

function consumeMemoryFallback(
  bucketKey: string,
  maxHits: number,
  windowMs: number,
  amount: number
): PersistentRateLimitResult {
  pruneMemoryFallbackIfNeeded();
  const now = Date.now();
  const existing = memoryFallbackBuckets.get(bucketKey);
  const inc = Math.max(1, Math.floor(amount));

  if (!existing || existing.resetAtMs <= now) {
    const resetAtMs = now + windowMs;
    const allowed = inc <= maxHits;
    const nextCount = allowed ? inc : maxHits;
    memoryFallbackBuckets.set(bucketKey, { count: nextCount, resetAtMs, lockedUntilMs: null });
    return {
      allowed,
      current: nextCount,
      limit: maxHits,
      remaining: Math.max(0, maxHits - nextCount),
      resetAtMs,
      source: 'memory',
    };
  }

  if (existing.count + inc > maxHits) {
    return {
      allowed: false,
      current: existing.count,
      limit: maxHits,
      remaining: Math.max(0, maxHits - existing.count),
      resetAtMs: existing.resetAtMs,
      source: 'memory',
    };
  }

  existing.count += inc;
  return {
    allowed: true,
    current: existing.count,
    limit: maxHits,
    remaining: Math.max(0, maxHits - existing.count),
    resetAtMs: existing.resetAtMs,
    source: 'memory',
  };
}

/**
 * Atomic PostgreSQL fixed-window hit counter.
 * Increments only when `(current_effective_count + inc) <= maxHits`.
 */
export async function consumePersistentRateLimit(
  bucketKey: string,
  maxHits: number,
  windowMs: number,
  amount = 1
): Promise<PersistentRateLimitResult> {
  const safeKey = String(bucketKey || '').trim().slice(0, 220);
  const safeLimit = Math.max(1, Math.floor(maxHits));
  const safeWindowMs = Math.max(1000, Math.floor(windowMs));
  const inc = Math.max(1, Math.floor(amount));

  void cleanupExpiredSecurityBuckets();

  try {
    await ensureSecurityRateBucketsTableInitialized();
    const cteRes = await pool.query(
      `WITH existing AS (
         SELECT hit_count, reset_at
         FROM security_rate_buckets
         WHERE bucket_key = $1
       ),
       decision AS (
         SELECT
           CASE
             WHEN NOT EXISTS (SELECT 1 FROM existing) THEN ($2::int <= $3::int)
             WHEN (SELECT reset_at <= NOW() FROM existing) THEN ($2::int <= $3::int)
             ELSE ((SELECT hit_count FROM existing) + $2::int <= $3::int)
           END AS was_allowed
       ),
       upserted AS (
         INSERT INTO security_rate_buckets (bucket_key, hit_count, reset_at, updated_at)
         VALUES (
           $1,
           CASE WHEN $2::int <= $3::int THEN $2::int ELSE 0 END,
           NOW() + ($4::bigint * INTERVAL '1 millisecond'),
           NOW()
         )
         ON CONFLICT (bucket_key) DO UPDATE SET
           hit_count = CASE
             WHEN security_rate_buckets.reset_at <= NOW() THEN (CASE WHEN $2::int <= $3::int THEN $2::int ELSE 0 END)
             WHEN security_rate_buckets.hit_count + $2::int <= $3::int THEN security_rate_buckets.hit_count + $2::int
             ELSE security_rate_buckets.hit_count
           END,
           reset_at = CASE
             WHEN security_rate_buckets.reset_at <= NOW() THEN NOW() + ($4::bigint * INTERVAL '1 millisecond')
             ELSE security_rate_buckets.reset_at
           END,
           updated_at = NOW()
         RETURNING hit_count, EXTRACT(EPOCH FROM reset_at) * 1000 AS reset_at_ms
       )
       SELECT
         upserted.hit_count,
         upserted.reset_at_ms,
         decision.was_allowed
       FROM upserted, decision`,
      [safeKey, inc, safeLimit, safeWindowMs]
    );

    const row = cteRes.rows?.[0];
    if (row) {
      const current = Number(row.hit_count || 0);
      const allowed = Boolean(row.was_allowed);
      return {
        allowed,
        current,
        limit: safeLimit,
        remaining: Math.max(0, safeLimit - current),
        resetAtMs: Math.round(Number(row.reset_at_ms || Date.now() + safeWindowMs)),
        source: 'postgres',
      };
    }
  } catch (err: any) {
    console.warn('[SecurityGuardrails] Persistent rate limit DB fallback:', err?.message || err);
  }

  return consumeMemoryFallback(safeKey, safeLimit, safeWindowMs, inc);
}

/**
 * UTC Daily quota persisted in PostgreSQL (`daily:YYYY-MM-DD:<key>`), while keeping
 * `dailyCounterRegistry` synchronized as local fast mirror.
 */
export async function consumePersistentDailyCap(
  key: string,
  maxPerDay: number,
  amount = 1
): Promise<{ allowed: boolean; current: number; limit: number; remaining: number; source: 'postgres' | 'memory' }> {
  const now = new Date();
  const todayUtc = now.toISOString().slice(0, 10);
  const nextMidnightUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 5);
  const ttlMs = Math.max(60_000, nextMidnightUtc - now.getTime());
  const bucketKey = `daily:${todayUtc}:${key}`;

  const res = await consumePersistentRateLimit(bucketKey, maxPerDay, ttlMs, amount);
  if (res.allowed) {
    dailyCounterRegistry.consume(key, maxPerDay, amount);
  }
  return {
    allowed: res.allowed,
    current: res.current,
    limit: res.limit,
    remaining: res.remaining,
    source: res.source,
  };
}

/**
 * Adaptive brute-force tracker: triggers optional Turnstile challenge after `threshold`
 * failed auth/code attempts without prematurely locking out legitimate mobile/desktop users.
 */
export async function recordPersistentAuthFailure(
  scopeKey: string,
  options?: { threshold?: number; lockThreshold?: number; windowMs?: number; lockDurationMs?: number }
): Promise<AuthChallengeStatus> {
  const threshold = Math.max(2, options?.threshold ?? 4);
  const lockThreshold = Math.max(threshold + 2, options?.lockThreshold ?? 12);
  const windowMs = Math.max(60_000, options?.windowMs ?? 15 * 60 * 1000);
  const lockDurationMs = Math.max(60_000, options?.lockDurationMs ?? 10 * 60 * 1000);
  const bucketKey = `authfail:${String(scopeKey || '').trim().slice(0, 180)}`;

  try {
    await ensureSecurityRateBucketsTableInitialized();
    const res = await pool.query(
      `INSERT INTO security_rate_buckets (bucket_key, hit_count, reset_at, locked_until, updated_at)
       VALUES ($1, 1, NOW() + ($2::bigint * INTERVAL '1 millisecond'), NULL, NOW())
       ON CONFLICT (bucket_key) DO UPDATE SET
         hit_count = CASE
           WHEN security_rate_buckets.reset_at <= NOW() THEN 1
           ELSE LEAST(1000, security_rate_buckets.hit_count + 1)
         END,
         reset_at = CASE
           WHEN security_rate_buckets.reset_at <= NOW() THEN NOW() + ($2::bigint * INTERVAL '1 millisecond')
           ELSE security_rate_buckets.reset_at
         END,
         locked_until = CASE
           WHEN (CASE WHEN security_rate_buckets.reset_at <= NOW() THEN 1 ELSE security_rate_buckets.hit_count + 1 END) >= $3::int
             THEN NOW() + ($4::bigint * INTERVAL '1 millisecond')
           WHEN security_rate_buckets.reset_at <= NOW() THEN NULL
           ELSE security_rate_buckets.locked_until
         END,
         updated_at = NOW()
       RETURNING hit_count, EXTRACT(EPOCH FROM locked_until) * 1000 AS locked_until_ms`,
      [bucketKey, windowMs, lockThreshold, lockDurationMs]
    );

    const row = res.rows?.[0];
    const failures = Number(row?.hit_count || 1);
    const lockedUntilMs = row?.locked_until_ms ? Math.round(Number(row.locked_until_ms)) : null;
    const locked = Boolean(lockedUntilMs && lockedUntilMs > Date.now());
    return {
      failures,
      threshold,
      challengeRequired: failures >= threshold,
      locked,
      lockedUntilMs: locked ? lockedUntilMs : null,
      source: 'postgres',
    };
  } catch {
    const fallback = consumeMemoryFallback(bucketKey, 1000, windowMs, 1);
    const locked = fallback.current >= lockThreshold;
    return {
      failures: fallback.current,
      threshold,
      challengeRequired: fallback.current >= threshold,
      locked,
      lockedUntilMs: locked ? Date.now() + lockDurationMs : null,
      source: 'memory',
    };
  }
}

export async function getPersistentAuthChallengeStatus(
  scopeKey: string,
  threshold = 4
): Promise<AuthChallengeStatus> {
  const bucketKey = `authfail:${String(scopeKey || '').trim().slice(0, 180)}`;
  try {
    await ensureSecurityRateBucketsTableInitialized();
    const res = await pool.query(
      `SELECT hit_count, EXTRACT(EPOCH FROM reset_at) * 1000 AS reset_at_ms, EXTRACT(EPOCH FROM locked_until) * 1000 AS locked_until_ms
       FROM security_rate_buckets
       WHERE bucket_key = $1
       LIMIT 1`,
      [bucketKey]
    );
    const row = res.rows?.[0];
    if (!row || Number(row.reset_at_ms || 0) <= Date.now()) {
      return {
        failures: 0,
        threshold,
        challengeRequired: false,
        locked: false,
        lockedUntilMs: null,
        source: 'postgres',
      };
    }
    const failures = Number(row.hit_count || 0);
    const lockedUntilMs = row.locked_until_ms ? Math.round(Number(row.locked_until_ms)) : null;
    const locked = Boolean(lockedUntilMs && lockedUntilMs > Date.now());
    return {
      failures,
      threshold,
      challengeRequired: failures >= threshold,
      locked,
      lockedUntilMs: locked ? lockedUntilMs : null,
      source: 'postgres',
    };
  } catch {
    const entry = memoryFallbackBuckets.get(bucketKey);
    const now = Date.now();
    if (!entry || entry.resetAtMs <= now) {
      return {
        failures: 0,
        threshold,
        challengeRequired: false,
        locked: false,
        lockedUntilMs: null,
        source: 'memory',
      };
    }
    const locked = Boolean(entry.lockedUntilMs && entry.lockedUntilMs > now);
    return {
      failures: entry.count,
      threshold,
      challengeRequired: entry.count >= threshold,
      locked,
      lockedUntilMs: locked ? entry.lockedUntilMs : null,
      source: 'memory',
    };
  }
}

export async function clearPersistentAuthFailures(scopeKey: string): Promise<void> {
  const bucketKey = `authfail:${String(scopeKey || '').trim().slice(0, 180)}`;
  memoryFallbackBuckets.delete(bucketKey);
  try {
    await ensureSecurityRateBucketsTableInitialized();
    await pool.query(`DELETE FROM security_rate_buckets WHERE bucket_key = $1`, [bucketKey]);
  } catch {}
}

export async function deleteSecurityBucketForTest(bucketKey: string): Promise<void> {
  memoryFallbackBuckets.delete(bucketKey);
  try {
    await ensureSecurityRateBucketsTableInitialized();
    await pool.query(`DELETE FROM security_rate_buckets WHERE bucket_key = $1`, [bucketKey]);
  } catch {}
}

/**
 * Simplify — Phase 1 Financial & Operational Guardrails
 *
 * Centralizes in-memory operational protections for Phase 1 without any DDL changes:
 * - Concurrency limiter (per-user, per-operation, and global pools such as Ghostscript/FFmpeg)
 * - In-flight operation execution lock & short-lived execution idempotency cache
 *   (strictly distinct from PostgreSQL credit-debit idempotency)
 * - Temporary daily counters (per-user / per-IP / per-provider / per-endpoint)
 * - Bounded TTL LRU caches (e.g., Mapbox geocoding 15m, Mapbox tiles 24h)
 * - Simple provider circuit-breaker (opens on repeated consecutive failures, auto-recovers)
 * - Structured financial/security anomaly logger
 *
 * KNOWN PHASE 1 ARCHITECTURAL LIMITS (explicitly deferred to Phase 2+):
 * 1. In-memory counters and locks are non-persistent across server restarts.
 * 2. Budgets, daily caps, and circuit-breaker state are NOT distributed across multiple instances.
 * 3. Credit handling in Phase 1 uses atomic direct debit + compensating refund (NOT 2-phase reservation).
 * 4. Post-crash automatic reconciliation is deferred to Phase 2.
 * 5. Full webhook event ledger and universal provider cost telemetry are deferred to Phase 2+.
 */

export interface GuardrailAnomalyEvent {
  category:
    | 'billing_anomaly'
    | 'pending_reconciliation'
    | 'concurrency_blocked'
    | 'daily_cap_blocked'
    | 'circuit_open'
    | 'webhook_rejected'
    | 'idor_blocked'
    | 'unrecognized_resource'
    | 'model_rejected';
  service: string;
  userId?: number | null;
  ip?: string | null;
  referenceId?: string | null;
  details: Record<string, unknown>;
}

export function logFinancialAnomaly(event: GuardrailAnomalyEvent): void {
  const payload = {
    ts: new Date().toISOString(),
    level: 'WARN',
    tag: 'SIMPLIFY_FINANCIAL_GUARDRAIL',
    ...event,
  };
  console.warn(JSON.stringify(payload));
}

// ---------------------------------------------------------------------------
// 1. Bounded TTL LRU Cache (Map insertion-order LRU)
// ---------------------------------------------------------------------------

interface LruEntry<V> {
  value: V;
  expiresAt: number;
}

export class BoundedTtlLruCache<V> {
  private readonly store = new Map<string, LruEntry<V>>();
  private readonly maxEntries: number;
  private readonly defaultTtlMs: number;

  constructor(maxEntries: number, defaultTtlMs: number) {
    this.maxEntries = Math.max(10, maxEntries);
    this.defaultTtlMs = Math.max(1000, defaultTtlMs);
  }

  get(key: string): V | undefined {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (Date.now() >= entry.expiresAt) {
      this.store.delete(key);
      return undefined;
    }
    // Refresh recency
    this.store.delete(key);
    this.store.set(key, entry);
    return entry.value;
  }

  set(key: string, value: V, ttlMs?: number): void {
    const now = Date.now();
    if (this.store.has(key)) {
      this.store.delete(key);
    } else if (this.store.size >= this.maxEntries) {
      // Evict oldest key (first inserted / least recently used)
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
      }
    }
    this.store.set(key, {
      value,
      expiresAt: now + (ttlMs ?? this.defaultTtlMs),
    });
  }

  delete(key: string): void {
    this.store.delete(key);
  }

  clear(): void {
    this.store.clear();
  }

  get size(): number {
    return this.store.size;
  }
}

// ---------------------------------------------------------------------------
// 2. Concurrency Limiter (Per-key & Global)
// ---------------------------------------------------------------------------

export interface ConcurrencyLease {
  release: () => void;
}

class ConcurrencyRegistry {
  private readonly activeCounts = new Map<string, number>();

  tryAcquire(bucketKey: string, maxConcurrent: number): ConcurrencyLease | null {
    const current = this.activeCounts.get(bucketKey) || 0;
    if (current >= maxConcurrent) {
      return null;
    }
    this.activeCounts.set(bucketKey, current + 1);
    let released = false;
    return {
      release: () => {
        if (released) return;
        released = true;
        const latest = this.activeCounts.get(bucketKey) || 0;
        if (latest <= 1) {
          this.activeCounts.delete(bucketKey);
        } else {
          this.activeCounts.set(bucketKey, latest - 1);
        }
      },
    };
  }

  getActiveCount(bucketKey: string): number {
    return this.activeCounts.get(bucketKey) || 0;
  }

  reset(): void {
    this.activeCounts.clear();
  }
}

export const concurrencyRegistry = new ConcurrencyRegistry();

// ---------------------------------------------------------------------------
// 3. Operation Execution Lock & Idempotency Guard
//    Distinct from credit-debit idempotency: prevents concurrent duplicate
//    external provider execution for the same operation key.
// ---------------------------------------------------------------------------

class OperationExecutionGuard {
  private readonly inFlightKeys = new Set<string>();
  private readonly completedResults = new BoundedTtlLruCache<unknown>(500, 15 * 60 * 1000);

  isInFlight(operationKey: string): boolean {
    return this.inFlightKeys.has(operationKey);
  }

  getCompletedResult<T>(operationKey: string): T | undefined {
    return this.completedResults.get(operationKey) as T | undefined;
  }

  tryLock(operationKey: string): (() => void) | null {
    if (this.inFlightKeys.has(operationKey)) {
      return null;
    }
    this.inFlightKeys.add(operationKey);
    let unlocked = false;
    return () => {
      if (unlocked) return;
      unlocked = true;
      this.inFlightKeys.delete(operationKey);
    };
  }

  recordCompleted<T>(operationKey: string, result: T, ttlMs = 15 * 60 * 1000): void {
    this.completedResults.set(operationKey, result, ttlMs);
  }

  reset(): void {
    this.inFlightKeys.clear();
    this.completedResults.clear();
  }
}

export const operationExecutionGuard = new OperationExecutionGuard();

// ---------------------------------------------------------------------------
// 4. Temporary Daily Counter (UTC day window, in-memory only)
// ---------------------------------------------------------------------------

interface DailyBucket {
  dayKey: string;
  count: number;
}

class DailyCounterRegistry {
  private readonly buckets = new Map<string, DailyBucket>();

  private getCurrentUtcDayKey(): string {
    return new Date().toISOString().slice(0, 10);
  }

  private pruneIfOversized(): void {
    if (this.buckets.size < 5000) return;
    const today = this.getCurrentUtcDayKey();
    for (const [k, v] of this.buckets.entries()) {
      if (v.dayKey !== today) {
        this.buckets.delete(k);
      }
    }
  }

  consume(
    key: string,
    maxPerDay: number,
    amount = 1
  ): { allowed: boolean; current: number; limit: number; remaining: number } {
    this.pruneIfOversized();
    const today = this.getCurrentUtcDayKey();
    const existing = this.buckets.get(key);
    const currentCount = existing && existing.dayKey === today ? existing.count : 0;
    const inc = Math.max(1, Math.floor(amount));

    if (currentCount + inc > maxPerDay) {
      return {
        allowed: false,
        current: currentCount,
        limit: maxPerDay,
        remaining: Math.max(0, maxPerDay - currentCount),
      };
    }

    const nextCount = currentCount + inc;
    this.buckets.set(key, { dayKey: today, count: nextCount });
    return {
      allowed: true,
      current: nextCount,
      limit: maxPerDay,
      remaining: Math.max(0, maxPerDay - nextCount),
    };
  }

  getCount(key: string): number {
    const today = this.getCurrentUtcDayKey();
    const existing = this.buckets.get(key);
    return existing && existing.dayKey === today ? existing.count : 0;
  }

  reset(): void {
    this.buckets.clear();
  }
}

export const dailyCounterRegistry = new DailyCounterRegistry();

// ---------------------------------------------------------------------------
// 5. Provider Circuit-Breaker (in-memory, single-instance)
// ---------------------------------------------------------------------------

interface CircuitState {
  consecutiveFailures: number;
  openUntilMs: number;
  lastError?: string;
}

export class ProviderCircuitBreaker {
  private readonly states = new Map<string, CircuitState>();
  private readonly failureThreshold: number;
  private readonly cooldownMs: number;

  constructor(failureThreshold = 5, cooldownMs = 60_000) {
    this.failureThreshold = Math.max(2, failureThreshold);
    this.cooldownMs = Math.max(5_000, cooldownMs);
  }

  canExecute(providerKey: string): boolean {
    const st = this.states.get(providerKey);
    if (!st) return true;
    if (st.openUntilMs > Date.now()) {
      return false;
    }
    return true;
  }

  recordSuccess(providerKey: string): void {
    this.states.delete(providerKey);
  }

  recordFailure(providerKey: string, errorMessage?: string): void {
    const st = this.states.get(providerKey) || { consecutiveFailures: 0, openUntilMs: 0 };
    st.consecutiveFailures += 1;
    st.lastError = errorMessage;
    if (st.consecutiveFailures >= this.failureThreshold) {
      st.openUntilMs = Date.now() + this.cooldownMs;
      logFinancialAnomaly({
        category: 'circuit_open',
        service: providerKey,
        details: {
          consecutiveFailures: st.consecutiveFailures,
          cooldownMs: this.cooldownMs,
          lastError: errorMessage || 'unknown',
        },
      });
    }
    this.states.set(providerKey, st);
  }

  getState(providerKey: string): { open: boolean; consecutiveFailures: number; openUntilMs: number } {
    const st = this.states.get(providerKey);
    if (!st) return { open: false, consecutiveFailures: 0, openUntilMs: 0 };
    return {
      open: st.openUntilMs > Date.now(),
      consecutiveFailures: st.consecutiveFailures,
      openUntilMs: st.openUntilMs,
    };
  }

  reset(): void {
    this.states.clear();
  }
}

export const providerCircuitBreaker = new ProviderCircuitBreaker(5, 60_000);

// ---------------------------------------------------------------------------
// 6. Shared Phase 1 Caches (Mapbox Search/Reverse 15m, Mapbox Tiles 24h)
// ---------------------------------------------------------------------------

export const mapboxGeocodeCache = new BoundedTtlLruCache<unknown>(500, 15 * 60 * 1000);
export const mapboxTileCache = new BoundedTtlLruCache<{ contentType: string; buffer: Buffer }>(
  1000,
  24 * 60 * 60 * 1000
);

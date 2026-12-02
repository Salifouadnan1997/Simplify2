/**
 * Simplify — Progressive PostgreSQL Row-Level Security (RLS) Service (Lot D2).
 *
 * Configures idempotent tenant-isolation RLS policies on user-owned tables
 * using transaction-scoped PostgreSQL session variables:
 *   - `app.current_user_id` (set via `set_config('app.current_user_id', $1, true)`)
 *   - `app.rls_bypass`      (set via `set_config('app.rls_bypass', 'on', true)` for admin/system ops)
 *
 * Progressive safety:
 * - By default, enables `ENABLE ROW LEVEL SECURITY` so any restricted/non-owner
 *   DB role is strictly isolated without breaking legacy pool queries owned by the schema owner.
 * - Setting `PG_RLS_FORCE=true` additionally enables `FORCE ROW LEVEL SECURITY`
 *   when every query path runs under `withUserRlsContext` / `withRlsBypassContext`.
 */

import type { PoolClient } from 'pg';
import { adminPool, pool } from '../../../src/db/index.ts';

const db = adminPool || pool;

export interface RlsTableSpec {
  tableName: string;
  userIdColumn: string;
}

export const TENANT_SCOPED_RLS_TABLES: RlsTableSpec[] = [
  { tableName: 'documents', userIdColumn: 'user_id' },
  { tableName: 'shared_flipbooks', userIdColumn: 'user_id' },
  { tableName: 'user_subscriptions', userIdColumn: 'user_id' },
  { tableName: 'usage_periods', userIdColumn: 'user_id' },
  { tableName: 'usage_stats', userIdColumn: 'user_id' },
  { tableName: 'usage_logs', userIdColumn: 'user_id' },
  { tableName: 'api_credits', userIdColumn: 'user_id' },
  { tableName: 'api_credit_transactions', userIdColumn: 'user_id' },
  { tableName: 'payments', userIdColumn: 'user_id' },
  { tableName: 'user_email_verifications', userIdColumn: 'user_id' },
  { tableName: 'email_audit_logs', userIdColumn: 'user_id' },
  { tableName: 'studio_projects', userIdColumn: 'owner_user_id' },
  { tableName: 'studio_project_files', userIdColumn: 'owner_user_id' },
];

export interface PostgresRlsTableStatus {
  tableName: string;
  exists: boolean;
  rlsEnabled: boolean;
  rlsForced: boolean;
  hasTenantPolicy: boolean;
}

export interface PostgresRlsDiagnostics {
  forceModeEnabled: boolean;
  protectedTablesCount: number;
  existingTablesCount: number;
  tables: PostgresRlsTableStatus[];
}

let rlsInitPromise: Promise<void> | null = null;
let rlsInitialized = false;

function assertSafeIdentifier(ident: string): string {
  if (!/^[a-z_][a-z0-9_]*$/.test(ident)) {
    throw new Error(`Identifiant SQL invalide : ${ident}`);
  }
  return ident;
}

export async function ensureProgressivePostgresRlsInitialized(): Promise<void> {
  if (rlsInitialized) return;
  if (rlsInitPromise) return rlsInitPromise;

  const forceMode =
    String(process.env.PG_RLS_FORCE || '').trim().toLowerCase() === 'true';

  rlsInitPromise = (async () => {
    try {
      const tableNames = TENANT_SCOPED_RLS_TABLES.map((s) => s.tableName);
      const statusRes = await pool.query(
        `SELECT
           c.relname AS table_name,
           c.relrowsecurity AS rls_enabled,
           c.relforcerowsecurity AS rls_forced,
           EXISTS (
             SELECT 1
             FROM pg_policies p
             WHERE p.schemaname = 'public'
               AND p.tablename = c.relname
               AND p.policyname = 'simplify_tenant_isolation'
           ) AS has_policy
         FROM pg_class c
         JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname = 'public'
           AND c.relkind = 'r'
           AND c.relname = ANY($1::text[])`,
        [tableNames]
      );

      const statusByTable = new Map<
        string,
        { rlsEnabled: boolean; rlsForced: boolean; hasPolicy: boolean }
      >();
      for (const row of statusRes.rows) {
        statusByTable.set(String(row.table_name), {
          rlsEnabled: Boolean(row.rls_enabled),
          rlsForced: Boolean(row.rls_forced),
          hasPolicy: Boolean(row.has_policy),
        });
      }

      for (const spec of TENANT_SCOPED_RLS_TABLES) {
        const cur = statusByTable.get(spec.tableName);
        if (!cur) continue;

        // Skip DDL entirely if RLS & policy already match the desired configuration
        if (cur.rlsEnabled && cur.hasPolicy && (!forceMode || cur.rlsForced)) {
          continue;
        }

        const tbl = assertSafeIdentifier(spec.tableName);
        const col = assertSafeIdentifier(spec.userIdColumn);

        // Verify column actually exists on that table before creating policy
        const colCheck = await db.query(
          `SELECT 1 FROM information_schema.columns
           WHERE table_schema = 'public' AND table_name = $1 AND column_name = $2
           LIMIT 1`,
          [tbl, col]
        );
        if (colCheck.rows.length === 0) continue;

        await db.query(`ALTER TABLE public.${tbl} ENABLE ROW LEVEL SECURITY`);
        if (forceMode) {
          await db.query(`ALTER TABLE public.${tbl} FORCE ROW LEVEL SECURITY`);
        }

        await db.query(
          `DROP POLICY IF EXISTS simplify_tenant_isolation ON public.${tbl}`
        );

        const policyExpr = forceMode
          ? `
              COALESCE(current_setting('app.rls_bypass', true), '') = 'on'
              OR (
                NULLIF(current_setting('app.current_user_id', true), '') IS NOT NULL
                AND ${col} = NULLIF(current_setting('app.current_user_id', true), '')::integer
              )
            `
          : `
              COALESCE(current_setting('app.rls_bypass', true), '') = 'on'
              OR (
                COALESCE(current_setting('app.rls_bypass', true), '') <> 'off'
                AND NULLIF(current_setting('app.current_user_id', true), '') IS NULL
              )
              OR (
                NULLIF(current_setting('app.current_user_id', true), '') IS NOT NULL
                AND ${col} = NULLIF(current_setting('app.current_user_id', true), '')::integer
              )
            `;

        await db.query(`
          CREATE POLICY simplify_tenant_isolation ON public.${tbl}
            USING (${policyExpr})
            WITH CHECK (${policyExpr})
        `);
      }

      rlsInitialized = true;
    } catch (err: any) {
      console.warn('[PostgresRLS] Initialisation progressive ignorée :', err?.message || err);
    } finally {
      rlsInitPromise = null;
    }
  })();

  return rlsInitPromise;
}

/**
 * Executes a callback inside a transaction pinned to `app.current_user_id`,
 * guaranteeing strict tenant isolation whenever RLS is active/forced.
 */
export async function withUserRlsContext<T>(
  userId: number,
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  if (!Number.isInteger(userId) || userId <= 0) {
    throw new Error('Identifiant utilisateur invalide pour le contexte RLS.');
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SELECT set_config('app.rls_bypass', 'off', true)`);
    await client.query(`SELECT set_config('app.current_user_id', $1, true)`, [
      String(userId),
    ]);
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Executes a privileged system/admin callback with explicit transaction-local `app.rls_bypass = 'on'`.
 */
export async function withRlsBypassContext<T>(
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SELECT set_config('app.current_user_id', '', true)`);
    await client.query(`SELECT set_config('app.rls_bypass', 'on', true)`);
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function getPostgresRlsDiagnostics(): Promise<PostgresRlsDiagnostics> {
  const forceModeEnabled =
    String(process.env.PG_RLS_FORCE || '').trim().toLowerCase() === 'true';

  try {
    await ensureProgressivePostgresRlsInitialized();
    const names = TENANT_SCOPED_RLS_TABLES.map((t) => t.tableName);

    const [classRes, polRes] = await Promise.all([
      pool.query(
        `SELECT c.relname AS table_name,
                c.relrowsecurity AS rls_enabled,
                c.relforcerowsecurity AS rls_forced
         FROM pg_class c
         JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname = 'public'
           AND c.relkind = 'r'
           AND c.relname = ANY($1::text[])`,
        [names]
      ),
      pool.query(
        `SELECT tablename AS table_name
         FROM pg_policies
         WHERE schemaname = 'public'
           AND policyname = 'simplify_tenant_isolation'
           AND tablename = ANY($1::text[])`,
        [names]
      ),
    ]);

    const classMap = new Map<string, { enabled: boolean; forced: boolean }>();
    for (const row of classRes.rows) {
      classMap.set(String(row.table_name), {
        enabled: Boolean(row.rls_enabled),
        forced: Boolean(row.rls_forced),
      });
    }
    const policySet = new Set<string>(polRes.rows.map((r: any) => String(r.table_name)));

    const tables: PostgresRlsTableStatus[] = TENANT_SCOPED_RLS_TABLES.map((spec) => {
      const info = classMap.get(spec.tableName);
      return {
        tableName: spec.tableName,
        exists: Boolean(info),
        rlsEnabled: Boolean(info?.enabled),
        rlsForced: Boolean(info?.forced),
        hasTenantPolicy: policySet.has(spec.tableName),
      };
    });

    const existingTables = tables.filter((t) => t.exists);
    const protectedTables = existingTables.filter((t) => t.rlsEnabled && t.hasTenantPolicy);

    return {
      forceModeEnabled,
      protectedTablesCount: protectedTables.length,
      existingTablesCount: existingTables.length,
      tables,
    };
  } catch {
    return {
      forceModeEnabled,
      protectedTablesCount: 0,
      existingTablesCount: 0,
      tables: [],
    };
  }
}

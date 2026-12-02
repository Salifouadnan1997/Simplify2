import fs from 'node:fs';
import { drizzle } from 'drizzle-orm/node-postgres';
import pkg from 'pg';
const { Pool } = pkg;
import * as schema from './schema.ts';

function loadOptionalPostgresCa(): string | undefined {
  const inlineOrPath = String(process.env.PG_SSL_CA || '').trim();
  if (inlineOrPath) {
    if (inlineOrPath.includes('-----BEGIN CERTIFICATE-----')) {
      return inlineOrPath.replace(/\\n/g, '\n');
    }
    try {
      if (fs.existsSync(inlineOrPath)) {
        return fs.readFileSync(inlineOrPath, 'utf8');
      }
    } catch {}
  }

  const base64Ca = String(process.env.PG_SSL_CA_BASE64 || '').trim();
  if (base64Ca) {
    try {
      const decoded = Buffer.from(base64Ca, 'base64').toString('utf8');
      if (decoded.includes('-----BEGIN CERTIFICATE-----')) {
        return decoded;
      }
    } catch {}
  }

  const rootCertPath = String(process.env.PGSSLROOTCERT || '').trim();
  if (rootCertPath) {
    try {
      if (fs.existsSync(rootCertPath)) {
        return fs.readFileSync(rootCertPath, 'utf8');
      }
    } catch {}
  }

  return undefined;
}

function isLocalPostgresTarget(target?: string | null): boolean {
  const clean = String(target || '').trim().toLowerCase();
  if (!clean) return true;
  if (clean.startsWith('/')) {
    return true;
  }
  return (
    clean.includes('localhost') ||
    clean.includes('127.0.0.1') ||
    clean.includes('[::1]') ||
    clean === '::1'
  );
}

export function resolvePostgresSslConfig(target?: string | null) {
  const mode = String(process.env.PG_SSL_MODE || '').trim().toLowerCase();
  if (mode === 'disable') return false;

  const isLocal = isLocalPostgresTarget(target);
  const forceTls = mode === 'require' || mode === 'verify-ca' || mode === 'verify-full';
  if (isLocal && !forceTls) {
    return undefined;
  }

  const ca = loadOptionalPostgresCa();
  const allowInsecureSelfSigned =
    String(process.env.PG_SSL_INSECURE_ALLOW_SELF_SIGNED || '').trim().toLowerCase() === 'true';

  return {
    rejectUnauthorized: !allowInsecureSelfSigned,
    ...(ca ? { ca } : {}),
  };
}

export function getPostgresTlsStatusSummary() {
  const target = process.env.DATABASE_URL || process.env.SQL_HOST || 'local-socket';
  const ssl = resolvePostgresSslConfig(target);
  const ca = loadOptionalPostgresCa();
  const mode = String(process.env.PG_SSL_MODE || '').trim().toLowerCase();

  return {
    targetScope: isLocalPostgresTarget(target) ? 'local' : 'remote',
    mode: mode || (ssl ? 'verify-strict' : 'local-socket-or-default'),
    tlsActiveOnClient: Boolean(ssl),
    rejectUnauthorized: typeof ssl === 'object' ? Boolean(ssl.rejectUnauthorized) : true,
    hasCustomCa: Boolean(ca),
  };
}

function isTransientSocketError(err: any): boolean {
  if (!err) return false;
  const code = String(err.code || '');
  const msg = String(err.message || '').toLowerCase();
  return (
    code === 'EPIPE' ||
    code === 'ECONNRESET' ||
    code === 'ETIMEDOUT' ||
    code === '57P01' ||
    code === '08006' ||
    code === '08003' ||
    code === '08001' ||
    msg.includes('epipe') ||
    msg.includes('econnreset') ||
    msg.includes('connection terminated') ||
    msg.includes('client has encountered a connection error') ||
    msg.includes('socket hang up')
  );
}

const sleepMs = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function attachPoolResilience(targetPool: any) {
  const rawQuery = targetPool.query.bind(targetPool);
  targetPool.query = async (...args: any[]) => {
    const retryDelays = [150, 500, 1200];
    let attempt = 0;
    while (true) {
      try {
        return await rawQuery(...args);
      } catch (err: any) {
        if (isTransientSocketError(err) && attempt < retryDelays.length) {
          await sleepMs(retryDelays[attempt]);
          attempt++;
          continue;
        }
        throw err;
      }
    }
  };

  const rawConnect = targetPool.connect.bind(targetPool);
  targetPool.connect = async (...args: any[]) => {
    if (args.length > 0) {
      return rawConnect(...args);
    }
    let client: any;
    const retryDelays = [150, 500, 1200];
    let attempt = 0;
    while (true) {
      try {
        client = await rawConnect();
        break;
      } catch (err: any) {
        if (isTransientSocketError(err) && attempt < retryDelays.length) {
          await sleepMs(retryDelays[attempt]);
          attempt++;
          continue;
        }
        throw err;
      }
    }
    // Attach error listener on checked-out client so transient socket drop doesn't crash process
    const onError = (e: any) => {
      if (!isTransientSocketError(e)) {
        console.error('[PostgreSQL] Checked-out client socket error:', e?.message || e);
      }
    };
    client.on('error', onError);
    const rawRelease = client.release.bind(client);
    let released = false;
    client.release = (destroy?: boolean) => {
      if (released) return;
      released = true;
      client.removeListener('error', onError);
      return rawRelease(destroy);
    };
    return client;
  };
}

// Function to create a new connection pool.
export const createPool = () => {
  const isStagingIsolated =
    String(process.env.SIMPLIFY_STAGING_ISOLATED || '').trim().toLowerCase() === 'true';
  if (isStagingIsolated) {
    const isolatedPool = new Pool({
      max: 0,
      connectionTimeoutMillis: 1000,
      idleTimeoutMillis: 1000,
      allowExitOnIdle: true,
    });
    isolatedPool.query = (async () => {
      throw new Error(
        '[STAGING_ISOLATION_GUARD] PostgreSQL queries are disabled when SIMPLIFY_STAGING_ISOLATED=true.'
      );
    }) as any;
    return isolatedPool;
  }

  let poolInstance;
  if (process.env.DATABASE_URL) {
    const sslConfig = resolvePostgresSslConfig(process.env.DATABASE_URL);
    poolInstance = new Pool({
      connectionString: process.env.DATABASE_URL,
      connectionTimeoutMillis: 15000,
      idleTimeoutMillis: 4000,
      max: 6,
      keepAlive: true,
      keepAliveInitialDelayMillis: 10000,
      allowExitOnIdle: false,
      ...(sslConfig !== undefined ? { ssl: sslConfig } : {}),
    });
  } else {
    const sslConfig = resolvePostgresSslConfig(process.env.SQL_HOST);
    poolInstance = new Pool({
      host: process.env.SQL_HOST,
      user: process.env.SQL_USER,
      password: process.env.SQL_PASSWORD,
      database: process.env.SQL_DB_NAME,
      connectionTimeoutMillis: 15000,
      idleTimeoutMillis: 4000,
      max: 6,
      keepAlive: true,
      keepAliveInitialDelayMillis: 10000,
      allowExitOnIdle: false,
      ...(sslConfig !== undefined ? { ssl: sslConfig } : {}),
    });
  }
  attachPoolResilience(poolInstance);
  return poolInstance;
};

// Create a pool instance.
export const pool = createPool();

// Create an admin pool instance for schema initialization & isolated backup restore verification when SQL_ADMIN_USER is available
export const adminPool =
  process.env.SQL_HOST && process.env.SQL_ADMIN_USER && process.env.SQL_ADMIN_PASSWORD
    ? (() => {
        const sslConfig = resolvePostgresSslConfig(process.env.SQL_HOST);
        const p = new Pool({
          host: process.env.SQL_HOST,
          user: process.env.SQL_ADMIN_USER,
          password: process.env.SQL_ADMIN_PASSWORD,
          database: process.env.SQL_DB_NAME,
          connectionTimeoutMillis: 15000,
          idleTimeoutMillis: 4000,
          max: 2,
          keepAlive: true,
          keepAliveInitialDelayMillis: 10000,
          allowExitOnIdle: false,
          ...(sslConfig !== undefined ? { ssl: sslConfig } : {}),
        });
        attachPoolResilience(p);
        return p;
      })()
    : pool;

// Prevent unhandled pool-level errors from crashing the application
pool.on('error', (err) => {
  if (!isTransientSocketError(err)) {
    console.error('[PostgreSQL] Unexpected pool error:', err?.message || err);
  }
});
if (adminPool !== pool) {
  adminPool.on('error', (err) => {
    if (!isTransientSocketError(err)) {
      console.error('[PostgreSQL] Unexpected adminPool error:', err?.message || err);
    }
  });
}

// Initialize Drizzle with the pool and schema.
export const db = drizzle(pool, { schema });




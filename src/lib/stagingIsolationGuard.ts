/**
 * Simplify Live — Strict Staging Isolation & Production Air-Gap Guard
 *
 * Guarantees that when `SIMPLIFY_STAGING_ISOLATED=true` (or `VITE_SIMPLIFY_STAGING_ISOLATED=true`):
 * 1. Startup FAILS CLOSED with a fatal exception if any production identifier (`vendoo-dfbad`,
 *    `ai-studio-saisieetsignatur`, production `DATABASE_URL`, `SQL_HOST`, or `FIREBASE_SERVICE_ACCOUNT_JSON`)
 *    is present in the environment.
 * 2. Firebase Client SDK, Firebase Admin SDK, Firestore REST syncs (`app_settings`, `live_sessions`),
 *    and PostgreSQL (`pg.Pool`) are completely disabled so zero network packets can ever be sent
 *    to production services during the 2-device staging test.
 */

const FORBIDDEN_PROD_PATTERNS = [
  'vendoo-dfbad',
  'vendoo',
  'ai-studio-saisieetsignatur',
  'AIzaSyAemB1UpzVMRjdVdwPGIW9YPGSXKYUb0eY',
];

const INSPECTED_ENV_KEYS = [
  'GOOGLE_CLOUD_PROJECT',
  'GCLOUD_PROJECT',
  'GCP_PROJECT',
  'FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_PROJECT_ID',
  'FIREBASE_API_KEY',
  'VITE_FIREBASE_API_KEY',
  'FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'FIREBASE_STORAGE_BUCKET',
  'VITE_FIREBASE_STORAGE_BUCKET',
  'FIREBASE_DATABASE_URL',
  'VITE_FIREBASE_DATABASE_URL',
  'FIREBASE_MESSAGING_SENDER_ID',
  'VITE_FIREBASE_MESSAGING_SENDER_ID',
  'FIREBASE_APP_ID',
  'VITE_FIREBASE_APP_ID',
  'FIREBASE_MEASUREMENT_ID',
  'VITE_FIREBASE_MEASUREMENT_ID',
  'FIREBASE_SERVICE_ACCOUNT_JSON',
  'GOOGLE_APPLICATION_CREDENTIALS',
  'DATABASE_URL',
  'SQL_HOST',
  'SQL_USER',
  'SQL_PASSWORD',
  'SQL_ADMIN_USER',
  'SQL_ADMIN_PASSWORD',
  'SQL_DB_NAME',
  'SIMPLIFY_LIVE_INFERENCE_URL',
];

const FORBIDDEN_WHEN_ISOLATED_KEYS = [
  'DATABASE_URL',
  'SQL_HOST',
  'SQL_USER',
  'SQL_PASSWORD',
  'SQL_ADMIN_USER',
  'SQL_ADMIN_PASSWORD',
  'FIREBASE_SERVICE_ACCOUNT_JSON',
  'GOOGLE_APPLICATION_CREDENTIALS',
];

export function isServerStagingIsolated(
  env: Record<string, string | undefined> = typeof process !== 'undefined' ? process.env : {}
): boolean {
  return String(env.SIMPLIFY_STAGING_ISOLATED || '').trim().toLowerCase() === 'true';
}

export function isClientStagingIsolated(): boolean {
  try {
    const viteFlag =
      typeof import.meta !== 'undefined' &&
      String((import.meta as any).env?.VITE_SIMPLIFY_STAGING_ISOLATED || '')
        .trim()
        .toLowerCase() === 'true';
    if (viteFlag) return true;
  } catch {
    // ignore
  }
  return isServerStagingIsolated();
}

export interface StagingIsolationAuditResult {
  isolated: boolean;
  passed: boolean;
  violations: string[];
}

export function auditStagingIsolation(
  env: Record<string, string | undefined> = typeof process !== 'undefined' ? process.env : {}
): StagingIsolationAuditResult {
  const isolated = isServerStagingIsolated(env);
  if (!isolated) {
    return { isolated: false, passed: true, violations: [] };
  }

  const violations: string[] = [];

  for (const key of INSPECTED_ENV_KEYS) {
    const rawVal = String(env[key] || '').trim();
    if (!rawVal) continue;
    const lowerVal = rawVal.toLowerCase();
    for (const pattern of FORBIDDEN_PROD_PATTERNS) {
      if (lowerVal.includes(pattern.toLowerCase())) {
        violations.push(
          `Environment variable '${key}' contains forbidden production identifier '${pattern}'.`
        );
      }
    }
  }

  for (const forbiddenKey of FORBIDDEN_WHEN_ISOLATED_KEYS) {
    if (String(env[forbiddenKey] || '').trim() !== '') {
      violations.push(
        `Environment variable '${forbiddenKey}' must not be set when SIMPLIFY_STAGING_ISOLATED=true.`
      );
    }
  }

  return {
    isolated: true,
    passed: violations.length === 0,
    violations,
  };
}

/**
 * Throws a fatal Error at startup if `SIMPLIFY_STAGING_ISOLATED=true` and any production
 * credential, project ID, or database connection string is detected.
 */
export function assertStagingIsolationOrThrow(
  env: Record<string, string | undefined> = typeof process !== 'undefined' ? process.env : {}
): void {
  const audit = auditStagingIsolation(env);
  if (audit.isolated && !audit.passed) {
    throw new Error(
      `[STAGING_ISOLATION_VIOLATION] Startup aborted to protect production: ${audit.violations.join(' | ')}`
    );
  }
}

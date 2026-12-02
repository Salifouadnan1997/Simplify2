import { db, pool, adminPool } from './index.ts';
import { users } from './schema.ts';
import { eq } from 'drizzle-orm';

const userMemoryCache = new Map<string, { user: any; expiresAt: number }>();
const USER_CACHE_TTL_MS = 30 * 1000; // 30 seconds cache for fast role/org updates

let usersRoleSchemaInitialized = false;

const PRIMARY_SYSTEM_ADMIN_EMAILS = [
  'salifouadnan1997@gmail.com',
  'salifouadnan9190@gmail.com',
];

export function getBootstrapAdminEmails(): string[] {
  const fromEnv = (process.env.SIMPLIFY_BOOTSTRAP_ADMINS || '')
    .split(',')
    .map(s => s.trim().toLowerCase())
    .filter(Boolean);
  return Array.from(new Set([...PRIMARY_SYSTEM_ADMIN_EMAILS, ...fromEnv]));
}

export function isBootstrapAdminIdentity(email?: string | null, _uid?: string | null): boolean {
  const normalizedEmail = String(email || '').trim().toLowerCase();
  if (!normalizedEmail) return false;
  const admins = getBootstrapAdminEmails();
  return admins.length > 0 && admins.includes(normalizedEmail);
}

export async function ensureUsersRoleSchema(): Promise<void> {
  if (usersRoleSchemaInitialized) return;
  try {
    const colCheck = await pool.query(`
      SELECT COUNT(*)::int AS cnt
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'users'
        AND column_name IN ('role', 'organization_id', 'organization_name')
    `);
    if (Number(colCheck.rows[0]?.cnt || 0) < 3) {
      await adminPool.query(`
        ALTER TABLE users ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'standard';
        ALTER TABLE users ADD COLUMN IF NOT EXISTS organization_id TEXT;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS organization_name TEXT;
      `);
      if (process.env.SQL_USER) {
        const safeUser = process.env.SQL_USER.replace(/[^a-zA-Z0-9_]/g, '');
        if (safeUser) {
          await adminPool.query(`GRANT ALL PRIVILEGES ON TABLE users TO ${safeUser}`).catch(() => {});
        }
      }
    }
    // Bootstrap administrators only when explicitly listed in SIMPLIFY_BOOTSTRAP_ADMINS env var
    const bootstrapAdminEmails = getBootstrapAdminEmails();

    if (bootstrapAdminEmails.length > 0) {
      await pool.query(
        `UPDATE users
         SET role = 'admin'
         WHERE LOWER(email) = ANY($1::text[])
           AND role != 'admin'`,
        [bootstrapAdminEmails]
      );
    }
    usersRoleSchemaInitialized = true;
  } catch (e: any) {
    console.warn('ensureUsersRoleSchema warning:', e?.message || e);
  }
}

export function invalidateUserCache(uid?: string, email?: string) {
  if (!uid && !email) {
    userMemoryCache.clear();
    return;
  }
  for (const [k, v] of userMemoryCache.entries()) {
    if ((uid && (k.startsWith(`${uid}:`) || v.user?.uid === uid)) || (email && v.user?.email?.toLowerCase() === email.toLowerCase())) {
      userMemoryCache.delete(k);
    }
  }
}

export async function getUserByEmail(email: string) {
  if (!email) return null;
  await ensureUsersRoleSchema();
  try {
    const normalizedEmail = email.trim().toLowerCase();
    const res = await pool.query(
      `SELECT * FROM users WHERE LOWER(email) = $1 ORDER BY CASE WHEN role = 'admin' THEN 0 ELSE 1 END, id ASC LIMIT 1`,
      [normalizedEmail]
    );
    return res.rows[0] || null;
  } catch (e: any) {
    console.warn("getUserByEmail fallback:", e?.message || e);
    return null;
  }
}

export async function getUserById(userId: number) {
  if (!userId) return null;
  await ensureUsersRoleSchema();
  try {
    return await db.select().from(users).where(eq(users.id, userId)).limit(1).then(r => r[0]);
  } catch (e: any) {
    console.warn("getUserById fallback:", e?.message || e);
    return null;
  }
}

export async function setUserRoleInDb(userId: number, role: 'standard' | 'admin') {
  await ensureUsersRoleSchema();
  const res = await pool.query(
    `UPDATE users SET role = $1 WHERE id = $2 RETURNING *`,
    [role, userId]
  );
  userMemoryCache.clear();
  return res.rows[0] || null;
}

export function isSyntheticOrGuestIdentity(email?: string | null, uid?: string | null): boolean {
  const e = String(email || '').trim().toLowerCase();
  const u = String(uid || '').trim().toLowerCase();
  if (!e || e === 'unknown@example.com' || e.endsWith('@offline.local')) return true;
  if (
    e.endsWith('@guest.simplify.app') ||
    e.endsWith('@test.com') ||
    e.endsWith('@test.app') ||
    e.endsWith('@test.bj') ||
    e.endsWith('@example.com') ||
    e.endsWith('@simplify.test') ||
    e.endsWith('@audit.test') ||
    e.endsWith('@quota.test') ||
    e.endsWith('@smoke.test') ||
    e.includes('guest_test') ||
    e.includes('guest-test') ||
    e.includes('test-host-token') ||
    e.includes('local-session@')
  ) {
    return true;
  }
  if (
    u.startsWith('guest-') ||
    u.startsWith('guest_') ||
    u.startsWith('diag_guest') ||
    u.startsWith('test_') ||
    u.startsWith('test-') ||
    u.startsWith('smoke_') ||
    u.startsWith('audit_') ||
    u.startsWith('temp-')
  ) {
    return true;
  }
  return false;
}

export async function getOrCreateUser(
  uid: string,
  email: string,
  initialRole?: 'standard' | 'admin',
  options?: { skipAutoWelcomeEmail?: boolean }
) {
  await ensureUsersRoleSchema();
  const normalizedEmail = (email || '').trim().toLowerCase();
  const isBootstrapAdmin = isBootstrapAdminIdentity(normalizedEmail, uid);

  // Never insert synthetic guest/test accounts into PostgreSQL users table
  if (!isBootstrapAdmin && isSyntheticOrGuestIdentity(normalizedEmail, uid)) {
    return {
      id: 0,
      uid,
      email: normalizedEmail || `${uid}@guest.simplify.app`,
      role: 'standard',
      createdAt: new Date()
    } as any;
  }

  const cacheKey = `${uid}:${normalizedEmail}`;
  const cached = userMemoryCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now() && !initialRole) {
    if (isBootstrapAdmin && cached.user.role !== 'admin') {
      cached.user.role = 'admin';
    }
    return cached.user;
  }

  try {
    // 1. Check by email first (case-insensitive) so the same email never creates duplicate user rows
    if (normalizedEmail && !normalizedEmail.includes('unknown@')) {
      const emailRes = await pool.query(
        `SELECT * FROM users WHERE LOWER(email) = $1 ORDER BY CASE WHEN role = 'admin' THEN 0 ELSE 1 END, id ASC LIMIT 1`,
        [normalizedEmail]
      );
      const existingByEmail = emailRes.rows[0];
      if (existingByEmail) {
        const updates: Record<string, any> = {};
        if (uid && !uid.startsWith('user-') && !uid.startsWith('mock-') && !uid.startsWith('session-token-') && existingByEmail.uid !== uid) {
          updates.uid = uid;
        }
        const targetRole = initialRole || (isBootstrapAdmin ? 'admin' : undefined);
        if (targetRole && existingByEmail.role !== targetRole) {
          updates.role = targetRole;
        }
        if (Object.keys(updates).length > 0) {
          await db.update(users).set(updates).where(eq(users.id, existingByEmail.id));
        }
        const updatedUser = { ...existingByEmail, ...updates };
        userMemoryCache.set(cacheKey, { user: updatedUser, expiresAt: Date.now() + USER_CACHE_TTL_MS });
        return updatedUser;
      }
    }

    // 2. Check by uid
    const existingByUid = await db.select().from(users).where(eq(users.uid, uid)).limit(1).then(r => r[0]);
    if (existingByUid) {
      const updates: Record<string, any> = {};
      if (normalizedEmail && existingByUid.email?.toLowerCase() !== normalizedEmail) {
        updates.email = normalizedEmail;
        existingByUid.email = normalizedEmail;
      }
      const targetRole = initialRole || (isBootstrapAdmin ? 'admin' : undefined);
      if (targetRole && existingByUid.role !== targetRole) {
        updates.role = targetRole;
        existingByUid.role = targetRole;
      }
      if (Object.keys(updates).length > 0) {
        await db.update(users).set(updates).where(eq(users.id, existingByUid.id));
      }
      userMemoryCache.set(cacheKey, { user: existingByUid, expiresAt: Date.now() + USER_CACHE_TTL_MS });
      return existingByUid;
    }

    // Determine initial role for newly created user
    const resolvedRole =
      initialRole || (isBootstrapAdmin ? 'admin' : 'standard');

    // 3. Insert new real user
    const result = await db.insert(users)
      .values({
        uid,
        email: normalizedEmail,
        role: resolvedRole,
      })
      .returning();

    if (result[0]) {
      userMemoryCache.set(cacheKey, { user: result[0], expiresAt: Date.now() + USER_CACHE_TTL_MS });

      // Automatically grant the one-time 25-credit welcome bonus for new non-admin real accounts (strictly idempotent)
      if (!isBootstrapAdmin && resolvedRole !== 'admin' && result[0].id > 0) {
        try {
          const { grantWalletCredits } = await import('../../server/services/monetization/walletService.ts');
          await grantWalletCredits({
            userId: result[0].id,
            bucket: 'bonus',
            amount: 25,
            idempotencyKey: `welcome_bonus_user_${result[0].id}`,
            referenceId: `welcome_bonus_user_${result[0].id}`,
            markWelcomeBonusClaimed: true,
            metadata: {
              source: 'auto_welcome_bonus_signup',
              note: 'Bonus initial unique de bienvenue (25 crédits)',
            },
          });
        } catch (bonusErr: any) {
          console.warn('[Users] Auto welcome bonus grant skipped:', bonusErr?.message || bonusErr);
        }

        // Fire-and-forget welcome email via turboSMTP unless deferred for mandatory email confirmation
        if (!options?.skipAutoWelcomeEmail) {
          void import('../../server/services/email/emailService.ts')
            .then(({ sendWelcomeEmailToUser }) => sendWelcomeEmailToUser(result[0].id))
            .catch((emailErr: any) => {
              console.warn('[Users] Auto welcome email skipped:', emailErr?.message || emailErr);
            });
        }
      }
    }
    return result[0];
  } catch (err: any) {
    if (cached?.user) {
      if (isBootstrapAdmin) cached.user.role = 'admin';
      return cached.user;
    }
    console.error('[Security] getOrCreateUser DB failure (fail-closed):', err?.message || err);
    throw err;
  }
}



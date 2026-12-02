import { db } from './index.ts';
import { users } from './schema.ts';
import { eq } from 'drizzle-orm';

const userMemoryCache = new Map<string, { user: any; expiresAt: number }>();
const USER_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

export async function getUserByEmail(email: string) {
  if (!email) return null;
  try {
    return await db.select().from(users).where(eq(users.email, email)).limit(1).then(r => r[0]);
  } catch (e: any) {
    console.warn("getUserByEmail fallback:", e?.message || e);
    return null;
  }
}

export async function getOrCreateUser(uid: string, email: string) {
  const cacheKey = `${uid}:${email || ''}`;
  const cached = userMemoryCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.user;
  }

  try {
    // 1. Check by uid
    const existingByUid = await db.select().from(users).where(eq(users.uid, uid)).limit(1).then(r => r[0]);
    if (existingByUid) {
      if (email && existingByUid.email !== email) {
        await db.update(users).set({ email }).where(eq(users.id, existingByUid.id));
        existingByUid.email = email;
      }
      userMemoryCache.set(cacheKey, { user: existingByUid, expiresAt: Date.now() + USER_CACHE_TTL_MS });
      return existingByUid;
    }

    // 2. Check by email
    if (email && !email.includes('unknown@')) {
      const existingByEmail = await db.select().from(users).where(eq(users.email, email)).limit(1).then(r => r[0]);
      if (existingByEmail) {
        await db.update(users).set({ uid }).where(eq(users.id, existingByEmail.id));
        const updatedUser = { ...existingByEmail, uid };
        userMemoryCache.set(cacheKey, { user: updatedUser, expiresAt: Date.now() + USER_CACHE_TTL_MS });
        return updatedUser;
      }
    }

    // 3. Insert new user
    const result = await db.insert(users)
      .values({
        uid,
        email,
      })
      .returning();

    if (result[0]) {
      userMemoryCache.set(cacheKey, { user: result[0], expiresAt: Date.now() + USER_CACHE_TTL_MS });
    }
    return result[0];
  } catch (err: any) {
    if (cached?.user) {
      return cached.user;
    }
    console.warn("getOrCreateUser DB timeout fallback:", err?.message || err);
    return {
      id: 1,
      uid,
      email: email || `${uid}@offline.local`,
      role: "user",
      createdAt: new Date()
    } as any;
  }
}


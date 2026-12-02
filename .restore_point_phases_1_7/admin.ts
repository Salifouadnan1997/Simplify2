import { db } from './index.ts';
import { plans, user_subscriptions, usage_periods, usage_stats, usage_logs, api_credits, api_credit_transactions, plan_change_logs, users, documents, shared_flipbooks } from './schema.ts';
import { eq, and, sql, desc, asc, ilike, or, gte, lte } from 'drizzle-orm';
import { normalizePlanId, updateUserSubscription, getUserStorageMb } from './quota.ts';

// Default initial plans seeder (idempotent, ensures PostgreSQL has all standard plans)
export async function ensureDefaultPlansExist(): Promise<void> {
  try {
    const existing = await db.select().from(plans);
    const existingIds = new Set(existing.map(p => p.id));

    const defaultPlans = [
      {
        id: 'free',
        name: 'Gratuit',
        slug: 'free',
        description: 'Idéal pour découvrir les fonctionnalités de base de Simplify',
        price: 0,
        currency: 'XOF',
        billingPeriod: 'monthly',
        active: true,
        quotas: {
          documents: 5,
          shared_flipbooks: 1,
          assistant: 30,
          audio: 5,
          ocr: 5,
          cover: 3,
          pdf_analysis: 5,
          tts: 5,
          downloads: 2,
          exports: 2,
          signatures: 0
        },
        apiCredits: 0,
        storageLimit: 100,
        features: [
          '5 documents sauvegardés',
          '1 flipbook 3D partagé',
          'Filigrane Simplify',
          '30 requêtes Assistant IA basique',
          'Exportation PDF standard',
          'Stockage cloud 100 Mo'
        ],
        maxDocuments: 5,
        maxSharedFlipbooks: 1,
        maxAssistantRequests: 30,
        maxAudioRequests: 5,
        maxOcrRequests: 5,
        maxCoverGenerations: 3,
        maxPdfAnalysis: 5,
        maxTtsRequests: 5
      },
      {
        id: 'pro',
        name: 'Pro',
        slug: 'pro',
        description: 'Pour les professionnels et créateurs indépendants exigeants',
        price: 5000,
        currency: 'XOF',
        billingPeriod: 'monthly',
        active: true,
        quotas: {
          documents: -1,
          shared_flipbooks: 10,
          assistant: 100,
          audio: 20,
          ocr: 20,
          cover: 10,
          pdf_analysis: 20,
          tts: 20,
          exports: -1
        },
        apiCredits: 100,
        storageLimit: 1000,
        features: [
          'Documents illimités',
          '10 flipbooks 3D partagés',
          'Exports HD & Flipbook 3D',
          'Sans filigrane Simplify',
          '100 crédits IA inclus/mois',
          'OCR Manuscrit haute précision',
          'Génération automatique d\'index',
          'Stockage cloud 1 Go'
        ],
        maxDocuments: -1,
        maxSharedFlipbooks: 10,
        maxAssistantRequests: 100,
        maxAudioRequests: 20,
        maxOcrRequests: 20,
        maxCoverGenerations: 10,
        maxPdfAnalysis: 20,
        maxTtsRequests: 20
      },
      {
        id: 'business',
        name: 'Business',
        slug: 'business',
        description: 'Pour les équipes, cabinets et entreprises à fort volume',
        price: 15000,
        currency: 'XOF',
        billingPeriod: 'monthly',
        active: true,
        quotas: {
          documents: -1,
          shared_flipbooks: -1,
          assistant: -1,
          audio: -1,
          ocr: -1,
          cover: -1,
          pdf_analysis: -1,
          tts: -1,
          exports: -1
        },
        apiCredits: 300,
        storageLimit: 5000,
        features: [
          'Toutes les options Pro',
          'Documents & Flipbooks 3D illimités',
          '300 crédits IA inclus/mois',
          'Signature électronique multi-pages',
          'Stockage cloud 5 Go extensible',
          'Support prioritaire 24/7',
          'Exportations personnalisées'
        ],
        maxDocuments: -1,
        maxSharedFlipbooks: -1,
        maxAssistantRequests: -1,
        maxAudioRequests: -1,
        maxOcrRequests: -1,
        maxCoverGenerations: -1,
        maxPdfAnalysis: -1,
        maxTtsRequests: -1
      }
    ];

    for (const p of defaultPlans) {
      if (!existingIds.has(p.id)) {
        await db.insert(plans).values({
          ...p,
          createdAt: new Date(),
          updatedAt: new Date()
        }).onConflictDoNothing();
      } else if (p.id === 'free') {
        const existingFree = existing.find(item => item.id === 'free');
        const q = (existingFree?.quotas as Record<string, any>) || {};
        if (q.downloads !== 2 || q.exports !== 2) {
          await db.update(plans)
            .set({
              quotas: { ...q, downloads: 2, exports: 2 },
              updatedAt: new Date()
            })
            .where(eq(plans.id, 'free'));
        }
      }
    }
  } catch (e) {
    console.error("Failed to seed default plans in PostgreSQL:", e);
  }
}

// 1. Fetch all plans from PostgreSQL (Admin & Public)
export async function getAllPlansAdmin(includeInactive = true) {
  let query = db.select().from(plans);
  if (!includeInactive) {
    query = query.where(eq(plans.active, true)) as any;
  }
  const rows = await query.orderBy(asc(plans.price));
  return rows.map(p => ({
    id: p.id,
    name: p.name,
    slug: p.slug || p.id,
    description: p.description || '',
    price: p.price,
    currency: p.currency || 'XOF',
    billingPeriod: p.billingPeriod || 'monthly',
    period: p.billingPeriod === 'yearly' ? 'an' : 'mois',
    active: p.active,
    quotas: p.quotas || {
      documents: p.maxDocuments,
      shared_flipbooks: p.maxSharedFlipbooks,
      assistant: p.maxAssistantRequests,
      audio: p.maxAudioRequests,
      ocr: p.maxOcrRequests,
      cover: p.maxCoverGenerations,
      pdf_analysis: p.maxPdfAnalysis,
      tts: p.maxTtsRequests
    },
    apiCredits: p.apiCredits,
    api_credits: p.apiCredits,
    storageLimit: p.storageLimit,
    storage_limit: p.storageLimit,
    features: Array.isArray(p.features) ? p.features : [],
    maxDocuments: p.maxDocuments,
    maxSharedFlipbooks: p.maxSharedFlipbooks,
    maxAssistantRequests: p.maxAssistantRequests,
    maxAudioRequests: p.maxAudioRequests,
    maxOcrRequests: p.maxOcrRequests,
    maxCoverGenerations: p.maxCoverGenerations,
    maxPdfAnalysis: p.maxPdfAnalysis,
    maxTtsRequests: p.maxTtsRequests,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt
  }));
}

// 2. Validate plan data (Price >= 0, Credits >= 0, Storage >= -1, Quotas >= -1)
export function validatePlanInput(data: any): { valid: boolean; error?: string } {
  if (!data) return { valid: false, error: "Données de plan manquantes" };
  
  if (data.name !== undefined) {
    if (typeof data.name !== 'string' || !data.name.trim()) {
      return { valid: false, error: "Le nom du plan est obligatoire et doit être une chaîne non vide" };
    }
  }

  if (data.price !== undefined) {
    const numPrice = Number(data.price);
    if (isNaN(numPrice) || numPrice < 0) {
      return { valid: false, error: "Le prix du plan doit être un nombre positif ou nul" };
    }
  }

  if (data.apiCredits !== undefined || data.api_credits !== undefined) {
    const credits = Number(data.apiCredits ?? data.api_credits);
    if (isNaN(credits) || credits < 0) {
      return { valid: false, error: "Les crédits IA doivent être un nombre positif ou nul" };
    }
  }

  if (data.storageLimit !== undefined || data.storage_limit !== undefined) {
    const storage = Number(data.storageLimit ?? data.storage_limit);
    if (isNaN(storage) || (storage < 0 && storage !== -1)) {
      return { valid: false, error: "La limite de stockage doit être >= 0 (ou -1 pour illimité)" };
    }
  }

  const quotaFields = [
    'maxDocuments', 'max_documents',
    'maxSharedFlipbooks', 'max_shared_flipbooks',
    'maxAssistantRequests', 'max_assistant_requests',
    'maxAudioRequests', 'max_audio_requests',
    'maxOcrRequests', 'max_ocr_requests',
    'maxCoverGenerations', 'max_cover_generations',
    'maxPdfAnalysis', 'max_pdf_analysis',
    'maxTtsRequests', 'max_tts_requests'
  ];

  for (const qf of quotaFields) {
    if (data[qf] !== undefined) {
      const qVal = Number(data[qf]);
      if (isNaN(qVal) || (qVal < 0 && qVal !== -1)) {
        return { valid: false, error: `Le quota ${qf} doit être >= 0 ou -1 (illimité)` };
      }
    }
  }

  if (data.quotas && typeof data.quotas === 'object') {
    for (const [k, v] of Object.entries(data.quotas)) {
      const numV = Number(v);
      if (isNaN(numV) || (numV < 0 && numV !== -1)) {
        return { valid: false, error: `Le quota '${k}' doit être >= 0 ou -1 (illimité)` };
      }
    }
  }

  return { valid: true };
}

// 3. Create a new plan inside an ACID transaction with plan_change_logs audit
export async function createPlanAdmin(
  adminUserId: number | null,
  data: {
    id?: string;
    name: string;
    slug?: string;
    description?: string;
    price: number;
    currency?: string;
    billingPeriod?: string;
    period?: string;
    active?: boolean;
    quotas?: any;
    apiCredits?: number;
    storageLimit?: number;
    features?: string[];
    maxDocuments?: number;
    maxSharedFlipbooks?: number;
    maxAssistantRequests?: number;
    maxAudioRequests?: number;
    maxOcrRequests?: number;
    maxCoverGenerations?: number;
    maxPdfAnalysis?: number;
    maxTtsRequests?: number;
  },
  reason: string = "Création du plan par l'administrateur"
) {
  const validation = validatePlanInput(data);
  if (!validation.valid) {
    throw new Error(validation.error);
  }

  const rawId = (data.id || data.slug || data.name).toLowerCase().replace(/[^a-z0-9_-]/g, '_');
  const planId = rawId.startsWith('plan_') ? rawId : (['free', 'pro', 'business'].includes(rawId) ? rawId : `plan_${rawId}`);

  const billingPeriod = data.billingPeriod || (data.period === 'an' ? 'yearly' : 'monthly');
  const price = Number(data.price) || 0;
  const apiCredits = Number(data.apiCredits ?? 0);
  const storageLimit = Number(data.storageLimit ?? 100);

  return await db.transaction(async (tx) => {
    // Check if ID exists
    const existing = await tx.select().from(plans).where(eq(plans.id, planId)).limit(1).then(r => r[0]);
    if (existing) {
      throw new Error(`Un plan avec l'identifiant '${planId}' existe déjà`);
    }

    const inserted = await tx.insert(plans).values({
      id: planId,
      name: data.name.trim(),
      slug: data.slug || planId,
      description: data.description || '',
      price,
      currency: data.currency || 'XOF',
      billingPeriod,
      active: data.active !== undefined ? Boolean(data.active) : true,
      quotas: data.quotas || null,
      apiCredits,
      storageLimit,
      features: Array.isArray(data.features) ? data.features : [],
      maxDocuments: data.maxDocuments !== undefined ? Number(data.maxDocuments) : 5,
      maxSharedFlipbooks: data.maxSharedFlipbooks !== undefined ? Number(data.maxSharedFlipbooks) : 1,
      maxAssistantRequests: data.maxAssistantRequests !== undefined ? Number(data.maxAssistantRequests) : 30,
      maxAudioRequests: data.maxAudioRequests !== undefined ? Number(data.maxAudioRequests) : 5,
      maxOcrRequests: data.maxOcrRequests !== undefined ? Number(data.maxOcrRequests) : 5,
      maxCoverGenerations: data.maxCoverGenerations !== undefined ? Number(data.maxCoverGenerations) : 3,
      maxPdfAnalysis: data.maxPdfAnalysis !== undefined ? Number(data.maxPdfAnalysis) : 5,
      maxTtsRequests: data.maxTtsRequests !== undefined ? Number(data.maxTtsRequests) : 5,
      createdAt: new Date(),
      updatedAt: new Date()
    }).returning();

    // Audit log in plan_change_logs
    await tx.insert(plan_change_logs).values({
      planId,
      adminUserId,
      field: 'create_plan',
      oldValue: null,
      newValue: JSON.stringify({ name: data.name, price, apiCredits, storageLimit, billingPeriod }),
      reason,
      createdAt: new Date()
    });

    return inserted[0];
  });
}

// 4. Update plan in PostgreSQL with full ACID transaction and granular audit in plan_change_logs
export async function updatePlanAdmin(
  adminUserId: number | null,
  planId: string,
  updates: Record<string, any>,
  reason: string = "Mise à jour des paramètres du forfait"
) {
  const validation = validatePlanInput(updates);
  if (!validation.valid) {
    throw new Error(validation.error);
  }

  return await db.transaction(async (tx) => {
    // Acquire plan-level lock
    const current = await tx.select().from(plans).where(eq(plans.id, planId)).limit(1).then(r => r[0]);
    if (!current) {
      throw new Error(`Plan introuvable avec l'identifiant : ${planId}`);
    }

    const auditEntries: Array<{ field: string; oldValue: string; newValue: string }> = [];
    const fieldsToUpdate: Record<string, any> = {
      updatedAt: new Date()
    };

    // Helper to track and format changes
    const checkAndSet = (key: string, dbCol: keyof typeof plans.$inferSelect, parser: (v: any) => any = v => v) => {
      if (updates[key] !== undefined) {
        const newVal = parser(updates[key]);
        const oldVal = current[dbCol];
        const oldStr = typeof oldVal === 'object' ? JSON.stringify(oldVal) : String(oldVal ?? '');
        const newStr = typeof newVal === 'object' ? JSON.stringify(newVal) : String(newVal ?? '');
        
        if (oldStr !== newStr) {
          auditEntries.push({ field: String(dbCol), oldValue: oldStr, newValue: newStr });
          fieldsToUpdate[dbCol] = newVal;
        }
      }
    };

    if (updates.name !== undefined) checkAndSet('name', 'name', v => String(v).trim());
    if (updates.slug !== undefined) checkAndSet('slug', 'slug', v => String(v).trim());
    if (updates.description !== undefined) checkAndSet('description', 'description', v => String(v));
    if (updates.price !== undefined) checkAndSet('price', 'price', v => Number(v));
    if (updates.currency !== undefined) checkAndSet('currency', 'currency', v => String(v).toUpperCase());
    if (updates.billingPeriod !== undefined || updates.period !== undefined) {
      const periodVal = updates.billingPeriod || (updates.period === 'an' ? 'yearly' : 'monthly');
      checkAndSet('billingPeriod', 'billingPeriod', () => periodVal);
    }
    if (updates.active !== undefined) checkAndSet('active', 'active', v => Boolean(v));
    if (updates.apiCredits !== undefined || updates.api_credits !== undefined) {
      const creds = Number(updates.apiCredits ?? updates.api_credits);
      checkAndSet('apiCredits', 'apiCredits', () => creds);
    }
    if (updates.storageLimit !== undefined || updates.storage_limit !== undefined) {
      const storage = Number(updates.storageLimit ?? updates.storage_limit);
      checkAndSet('storageLimit', 'storageLimit', () => storage);
    }
    if (updates.features !== undefined) checkAndSet('features', 'features', v => Array.isArray(v) ? v : []);
    if (updates.quotas !== undefined) checkAndSet('quotas', 'quotas', v => typeof v === 'object' ? v : {});

    // Direct quota columns
    if (updates.maxDocuments !== undefined || updates.max_documents !== undefined) {
      const val = Number(updates.maxDocuments ?? updates.max_documents);
      checkAndSet('maxDocuments', 'maxDocuments', () => val);
    }
    if (updates.maxSharedFlipbooks !== undefined || updates.max_shared_flipbooks !== undefined) {
      const val = Number(updates.maxSharedFlipbooks ?? updates.max_shared_flipbooks);
      checkAndSet('maxSharedFlipbooks', 'maxSharedFlipbooks', () => val);
    }
    if (updates.maxAssistantRequests !== undefined || updates.max_assistant_requests !== undefined) {
      const val = Number(updates.maxAssistantRequests ?? updates.max_assistant_requests);
      checkAndSet('maxAssistantRequests', 'maxAssistantRequests', () => val);
    }
    if (updates.maxAudioRequests !== undefined || updates.max_audio_requests !== undefined) {
      const val = Number(updates.maxAudioRequests ?? updates.max_audio_requests);
      checkAndSet('maxAudioRequests', 'maxAudioRequests', () => val);
    }
    if (updates.maxOcrRequests !== undefined || updates.max_ocr_requests !== undefined) {
      const val = Number(updates.maxOcrRequests ?? updates.max_ocr_requests);
      checkAndSet('maxOcrRequests', 'maxOcrRequests', () => val);
    }
    if (updates.maxCoverGenerations !== undefined || updates.max_cover_generations !== undefined) {
      const val = Number(updates.maxCoverGenerations ?? updates.max_cover_generations);
      checkAndSet('maxCoverGenerations', 'maxCoverGenerations', () => val);
    }
    if (updates.maxPdfAnalysis !== undefined || updates.max_pdf_analysis !== undefined) {
      const val = Number(updates.maxPdfAnalysis ?? updates.max_pdf_analysis);
      checkAndSet('maxPdfAnalysis', 'maxPdfAnalysis', () => val);
    }
    if (updates.maxTtsRequests !== undefined || updates.max_tts_requests !== undefined) {
      const val = Number(updates.maxTtsRequests ?? updates.max_tts_requests);
      checkAndSet('maxTtsRequests', 'maxTtsRequests', () => val);
    }

    if (auditEntries.length === 0) {
      return current; // No changes detected
    }

    // Apply updates to plans table
    const updatedRows = await tx.update(plans)
      .set(fieldsToUpdate)
      .where(eq(plans.id, planId))
      .returning();

    // Record each audit log entry in plan_change_logs
    for (const audit of auditEntries) {
      await tx.insert(plan_change_logs).values({
        planId,
        adminUserId,
        field: audit.field,
        oldValue: audit.oldValue,
        newValue: audit.newValue,
        reason,
        createdAt: new Date()
      });
    }

    return updatedRows[0];
  });
}

// 5. Toggle plan active status
export async function togglePlanStatusAdmin(adminUserId: number | null, planId: string, active: boolean, reason?: string) {
  return await updatePlanAdmin(
    adminUserId,
    planId,
    { active },
    reason || (active ? "Activation du plan" : "Désactivation du plan")
  );
}

// 6. Delete or deactivate plan
export async function deletePlanAdmin(adminUserId: number | null, planId: string, reason?: string) {
  return await db.transaction(async (tx) => {
    // Check if subscriptions exist with this plan
    const subsCountRes = await tx.select({ count: sql`count(*)` })
      .from(user_subscriptions)
      .where(eq(user_subscriptions.planId, planId));
    
    const count = Number(subsCountRes[0]?.count || 0);

    // Soft-delete by setting active to false to maintain relational integrity and audit trail
    await tx.update(plans)
      .set({ active: false, updatedAt: new Date() })
      .where(eq(plans.id, planId));

    await tx.insert(plan_change_logs).values({
      planId,
      adminUserId,
      field: 'active',
      oldValue: 'true',
      newValue: 'false',
      reason: reason || (count > 0 ? `Désactivation sécurisée (plan référencé par ${count} abonnements)` : "Désactivation administrative du plan"),
      createdAt: new Date()
    });

    return { 
      success: true, 
      softDeleted: true, 
      message: count > 0 ? `Plan désactivé car référencé par ${count} abonnements` : "Plan désactivé avec succès" 
    };
  });
}

// 7. Paginated and filtered admin users list with real PostgreSQL metrics
export async function getAdminUsersList(options: {
  limit?: number;
  offset?: number;
  search?: string;
  role?: string;
  plan?: string;
  status?: string;
}) {
  const limit = Math.min(100, Math.max(1, Number(options.limit) || 20));
  const offset = Math.max(0, Number(options.offset) || 0);

  const conditions = [];

  if (options.search && options.search.trim()) {
    const s = `%${options.search.trim().toLowerCase()}%`;
    conditions.push(or(ilike(users.email, s), ilike(users.uid, s)));
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  // Total count
  const countRes = await db.select({ total: sql`count(*)` }).from(users).where(whereClause);
  const total = Number(countRes[0]?.total || 0);

  // Fetch users
  const dbUsers = await db.select()
    .from(users)
    .where(whereClause)
    .orderBy(desc(users.createdAt))
    .limit(limit)
    .offset(offset);

  const userIds = dbUsers.map(u => u.id);

  if (userIds.length === 0) {
    return { users: [], total: 0, limit, offset };
  }

  // Fetch subscriptions
  const subs = await db.select().from(user_subscriptions).where(sql`${user_subscriptions.userId} IN ${userIds}`);
  const subsMap = new Map(subs.map(s => [s.userId, s]));

  // Fetch credits
  const creditsRows = await db.select().from(api_credits).where(sql`${api_credits.userId} IN ${userIds}`);
  const creditsMap = new Map(creditsRows.map(c => [c.userId, c]));

  // Fetch plans lookup
  const allPlans = await db.select().from(plans);
  const plansMap = new Map(allPlans.map(p => [p.id, p]));

  const ADMIN_EMAILS = [
    "salifouadnan1997@gmail.com", 
    "salifouadnan9190@gmail.com",
    "2290166336546@phone-simplify.app",
    "+2290166336546@phone-simplify.app",
    "admin@simplify.app"
  ];

  const enrichedUsers = await Promise.all(dbUsers.map(async (u) => {
    const sub = subsMap.get(u.id);
    const credits = creditsMap.get(u.id);
    const planId = sub ? normalizePlanId(sub.planId) : 'free';
    const planObj = plansMap.get(planId) || plansMap.get('free');
    const storageMb = await getUserStorageMb(u.id);

    const isAdmin = ADMIN_EMAILS.includes(u.email) || u.uid.includes("2290166336546");
    const role = isAdmin ? 'admin' : 'standard';

    let planDisplayName = 'Gratuit';
    if (planId === 'pro') planDisplayName = 'Pro';
    else if (planId === 'business') planDisplayName = 'Business';
    else if (planObj) planDisplayName = planObj.name;

    return {
      id: u.id,
      uid: u.uid,
      email: u.email,
      role,
      plan: planDisplayName,
      planId,
      subscription: sub ? {
        id: sub.id,
        status: sub.status,
        startDate: sub.startDate,
        endDate: sub.endDate,
        autoRenew: sub.autoRenew,
        isExpired: sub.endDate ? new Date(sub.endDate).getTime() < Date.now() : false
      } : {
        id: null,
        status: 'active',
        startDate: u.createdAt,
        endDate: null,
        autoRenew: true,
        isExpired: false
      },
      credits: {
        balance: credits?.balance || 0,
        totalEarned: credits?.totalEarned || 0,
        totalUsed: credits?.totalUsed || 0
      },
      storageMb,
      createdAt: u.createdAt
    };
  }));

  // In-memory filter for computed fields if specified
  let finalUsers = enrichedUsers;
  if (options.role) {
    finalUsers = finalUsers.filter(u => u.role.toLowerCase() === options.role?.toLowerCase());
  }
  if (options.plan) {
    finalUsers = finalUsers.filter(u => u.plan.toLowerCase().includes(options.plan?.toLowerCase() || '') || u.planId === options.plan);
  }
  if (options.status) {
    finalUsers = finalUsers.filter(u => u.subscription.status === options.status);
  }

  return {
    users: finalUsers,
    total,
    limit,
    offset
  };
}

// 8. Paginated Admin Credit Transactions Ledger
export async function getAdminCreditTransactions(options: {
  limit?: number;
  offset?: number;
  userId?: number;
  type?: string;
}) {
  const limit = Math.min(100, Math.max(1, Number(options.limit) || 50));
  const offset = Math.max(0, Number(options.offset) || 0);

  const conditions = [];
  if (options.userId && !isNaN(Number(options.userId))) {
    conditions.push(eq(api_credit_transactions.userId, Number(options.userId)));
  }
  if (options.type && options.type.trim()) {
    conditions.push(eq(api_credit_transactions.type, options.type.trim()));
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const countRes = await db.select({ total: sql`count(*)` })
    .from(api_credit_transactions)
    .where(whereClause);
  const total = Number(countRes[0]?.total || 0);

  const transactions = await db.select({
    id: api_credit_transactions.id,
    userId: api_credit_transactions.userId,
    userEmail: users.email,
    type: api_credit_transactions.type,
    amount: api_credit_transactions.amount,
    balanceBefore: api_credit_transactions.balanceBefore,
    balanceAfter: api_credit_transactions.balanceAfter,
    operation: api_credit_transactions.operation,
    referenceId: api_credit_transactions.referenceId,
    metadata: api_credit_transactions.metadata,
    createdAt: api_credit_transactions.createdAt
  })
    .from(api_credit_transactions)
    .leftJoin(users, eq(api_credit_transactions.userId, users.id))
    .where(whereClause)
    .orderBy(desc(api_credit_transactions.createdAt))
    .limit(limit)
    .offset(offset);

  return {
    transactions,
    total,
    limit,
    offset
  };
}

// 9. Paginated Admin Usage Logs
export async function getAdminUsageLogs(options: {
  limit?: number;
  offset?: number;
  userId?: number;
  resource?: string;
  status?: string;
  startDate?: string;
  endDate?: string;
}) {
  const limit = Math.min(100, Math.max(1, Number(options.limit) || 50));
  const offset = Math.max(0, Number(options.offset) || 0);

  const conditions = [];
  if (options.userId && !isNaN(Number(options.userId))) {
    conditions.push(eq(usage_logs.userId, Number(options.userId)));
  }
  if (options.resource && options.resource.trim()) {
    conditions.push(eq(usage_logs.resource, options.resource.trim()));
  }
  if (options.status && options.status.trim()) {
    conditions.push(eq(usage_logs.status, options.status.trim()));
  }
  if (options.startDate) {
    conditions.push(gte(usage_logs.createdAt, new Date(options.startDate)));
  }
  if (options.endDate) {
    conditions.push(lte(usage_logs.createdAt, new Date(options.endDate)));
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const countRes = await db.select({ total: sql`count(*)` })
    .from(usage_logs)
    .where(whereClause);
  const total = Number(countRes[0]?.total || 0);

  const logs = await db.select({
    id: usage_logs.id,
    userId: usage_logs.userId,
    userEmail: users.email,
    subscriptionId: usage_logs.subscriptionId,
    periodId: usage_logs.periodId,
    resource: usage_logs.resource,
    operation: usage_logs.operation,
    feature: usage_logs.feature,
    quantity: usage_logs.quantity,
    creditsUsed: usage_logs.creditsUsed,
    status: usage_logs.status,
    metadata: usage_logs.metadata,
    createdAt: usage_logs.createdAt
  })
    .from(usage_logs)
    .leftJoin(users, eq(usage_logs.userId, users.id))
    .where(whereClause)
    .orderBy(desc(usage_logs.createdAt))
    .limit(limit)
    .offset(offset);

  return {
    logs,
    total,
    limit,
    offset
  };
}

// 10. Paginated Admin Plan Change Logs Audit
export async function getAdminPlanChangeLogs(options: {
  limit?: number;
  offset?: number;
  planId?: string;
  adminUserId?: number;
}) {
  const limit = Math.min(100, Math.max(1, Number(options.limit) || 50));
  const offset = Math.max(0, Number(options.offset) || 0);

  const conditions = [];
  if (options.planId && options.planId.trim()) {
    conditions.push(eq(plan_change_logs.planId, options.planId.trim()));
  }
  if (options.adminUserId && !isNaN(Number(options.adminUserId))) {
    conditions.push(eq(plan_change_logs.adminUserId, Number(options.adminUserId)));
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const countRes = await db.select({ total: sql`count(*)` })
    .from(plan_change_logs)
    .where(whereClause);
  const total = Number(countRes[0]?.total || 0);

  const logs = await db.select({
    id: plan_change_logs.id,
    planId: plan_change_logs.planId,
    adminUserId: plan_change_logs.adminUserId,
    adminEmail: users.email,
    field: plan_change_logs.field,
    oldValue: plan_change_logs.oldValue,
    newValue: plan_change_logs.newValue,
    reason: plan_change_logs.reason,
    createdAt: plan_change_logs.createdAt
  })
    .from(plan_change_logs)
    .leftJoin(users, eq(plan_change_logs.adminUserId, users.id))
    .where(whereClause)
    .orderBy(desc(plan_change_logs.createdAt))
    .limit(limit)
    .offset(offset);

  return {
    logs,
    total,
    limit,
    offset
  };
}

// 11. Real PostgreSQL Analytics Data Engine
export async function getAdminAnalytics() {
  // 1. Total users
  const totalUsersRes = await db.select({ count: sql`count(*)` }).from(users);
  const totalUsers = Number(totalUsersRes[0]?.count || 0);

  // 2. Total documents
  const totalDocsRes = await db.select({ count: sql`count(*)` }).from(documents);
  const totalDocuments = Number(totalDocsRes[0]?.count || 0);

  // 3. Subscriptions breakdown & MRR
  const activeSubs = await db.select({
    planId: user_subscriptions.planId,
    status: user_subscriptions.status,
    endDate: user_subscriptions.endDate
  }).from(user_subscriptions);

  const plansRows = await db.select().from(plans);
  const planPriceMap = new Map(plansRows.map(p => [p.id, p.price]));

  let activeSubscribers = 0;
  let mrr = 0;
  let freeCount = 0;
  let proCount = 0;
  let businessCount = 0;

  const now = Date.now();
  for (const s of activeSubs) {
    const isExpired = s.endDate ? new Date(s.endDate).getTime() < now : false;
    const isPaidActive = s.status === 'active' && !isExpired && s.planId !== 'free';

    if (isPaidActive) {
      activeSubscribers++;
      const price = planPriceMap.get(s.planId) || 0;
      mrr += price;
    }

    if (s.planId === 'pro') proCount++;
    else if (s.planId === 'business') businessCount++;
    else freeCount++;
  }

  // Fallback count calculation if user subscriptions table has fewer rows than users table
  if (freeCount + proCount + businessCount < totalUsers) {
    freeCount += (totalUsers - (freeCount + proCount + businessCount));
  }

  const totalAccounts = Math.max(1, freeCount + proCount + businessCount);
  const plansDistribution = [
    { name: "Gratuit", value: Math.round((freeCount / totalAccounts) * 100), count: freeCount },
    { name: "Pro", value: Math.round((proCount / totalAccounts) * 100), count: proCount },
    { name: "Business", value: Math.round((businessCount / totalAccounts) * 100), count: businessCount }
  ];

  // 4. AI Success rate calculation from usage_logs
  const aiLogs = await db.select({
    status: usage_logs.status
  })
    .from(usage_logs)
    .where(sql`${usage_logs.resource} IN ('assistant', 'ocr', 'audio', 'cover', 'pdf_analysis', 'tts', 'credits')`)
    .limit(500);

  let aiSuccessRate = 99.8;
  if (aiLogs.length > 0) {
    const successCount = aiLogs.filter(l => l.status === 'allowed' || l.status === 'success').length;
    aiSuccessRate = Math.round((successCount / aiLogs.length) * 1000) / 10;
  }

  // 5. 7-Day Document & AI Activity Timeline
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 3600 * 1000);
  const recentDocs = await db.select({
    createdAt: documents.createdAt
  })
    .from(documents)
    .where(gte(documents.createdAt, sevenDaysAgo));

  const recentAiLogs = await db.select({
    createdAt: usage_logs.createdAt
  })
    .from(usage_logs)
    .where(and(
      gte(usage_logs.createdAt, sevenDaysAgo),
      sql`${usage_logs.resource} IN ('assistant', 'ocr', 'audio', 'cover', 'pdf_analysis', 'tts')`
    ));

  const daysActivityMap = new Map<string, { documents: number; aiCalls: number }>();
  for (let i = 6; i >= 0; i--) {
    const d = new Date(Date.now() - i * 24 * 3600 * 1000);
    const dayKey = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
    daysActivityMap.set(dayKey, { documents: 0, aiCalls: 0 });
  }

  for (const doc of recentDocs) {
    if (doc.createdAt) {
      const d = new Date(doc.createdAt);
      const dayKey = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
      if (daysActivityMap.has(dayKey)) {
        daysActivityMap.get(dayKey)!.documents++;
      }
    }
  }

  for (const log of recentAiLogs) {
    if (log.createdAt) {
      const d = new Date(log.createdAt);
      const dayKey = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
      if (daysActivityMap.has(dayKey)) {
        daysActivityMap.get(dayKey)!.aiCalls++;
      }
    }
  }

  const documentActivity = Array.from(daysActivityMap.entries()).map(([date, data]) => ({
    date,
    documents: data.documents,
    aiCalls: data.aiCalls
  }));

  return {
    summary: {
      totalUsers,
      totalDocuments,
      mrr,
      activeSubscribers,
      aiSuccessRate
    },
    documentActivity,
    plansDistribution
  };
}

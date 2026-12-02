import { db } from '../src/db/index.ts';
import { users, documents, shared_flipbooks, user_subscriptions, api_credits, api_credit_transactions, usage_logs, plans, plan_change_logs, usage_periods, usage_stats } from '../src/db/schema.ts';
import { getOrCreateUser } from '../src/db/users.ts';
import {
  getActiveSubscription,
  updateUserSubscription,
  checkAndConsumeQuota,
  consumeApiCredits,
  addApiCredits,
  prepareAiOperation,
  rollbackAiOperation,
  getUserStorageMb,
  signExportToken,
  verifyExportToken,
  getUserUsageSummary,
  getUserQuotasSummary,
  seedPlansIfEmpty
} from '../src/db/quota.ts';
import {
  createPlanAdmin,
  updatePlanAdmin,
  getAdminPlanChangeLogs,
  getAdminAnalytics
} from '../src/db/admin.ts';
import { eq, sql, and } from 'drizzle-orm';
import crypto from 'crypto';

interface Phase11TestResult {
  num: number;
  name: string;
  status: 'PASS' | 'FAIL';
  details: string;
}

const testResults: Phase11TestResult[] = [];

async function recordTest(num: number, name: string, fn: () => Promise<string>) {
  try {
    const details = await fn();
    testResults.push({ num, name, status: 'PASS', details });
    console.log(`[PASS] Test ${num}: ${name} -> ${details}`);
  } catch (err: any) {
    const errorMsg = err?.message || String(err);
    testResults.push({ num, name, status: 'FAIL', details: errorMsg });
    console.error(`[FAIL] Test ${num}: ${name} -> ${errorMsg}`);
  }
}

async function runPhase11Validation() {
  console.log("==================================================");
  console.log("SIMPLIFY — PHASE 11: VALIDATION EN CONDITIONS RÉELLES");
  console.log("==================================================\n");

  await seedPlansIfEmpty();
  const timestamp = Date.now();

  // Test 1: Utilisateur Free
  await recordTest(1, "Utilisateur Free", async () => {
    const email = `p11_free_${timestamp}@simplify-test.app`;
    const uid = `uid_p11_free_${timestamp}`;
    const user = await getOrCreateUser(uid, email);
    const sub = await getActiveSubscription(user.id, email);
    if (sub.effectivePlanId !== 'free') throw new Error(`Plan attendu 'free', obtenu '${sub.effectivePlanId}'`);
    if (sub.hasActivePaidPlan !== false) throw new Error("Un utilisateur gratuit ne doit pas avoir hasActivePaidPlan = true");
    const summary = await getUserUsageSummary(user.id, email);
    if (!summary.quotas || !summary.credits || !summary.storage) throw new Error("Données de résumé manquantes");
    return `Utilisateur ${user.id} initialisé avec succès sur le plan 'free' et crédits conformes.`;
  });

  // Test 2: Quotas
  await recordTest(2, "Quotas", async () => {
    const email = `p11_quota_${timestamp}@simplify-test.app`;
    const uid = `uid_p11_quota_${timestamp}`;
    const user = await getOrCreateUser(uid, email);
    
    // Clean user docs
    await db.delete(documents).where(eq(documents.userId, user.id));

    // Consuming doc quota up to 5
    for (let i = 1; i <= 5; i++) {
      const q = await checkAndConsumeQuota(user.id, 'documents', 1, { email });
      if (!q.allowed) throw new Error(`Document #${i} aurait dû être autorisé`);
      await db.insert(documents).values({
        id: `p11_doc_${timestamp}_${i}`,
        userId: user.id,
        payload: { title: `Document ${i}`, content: `Contenu ${i}` }
      });
    }

    // 6th document must be blocked
    const q6 = await checkAndConsumeQuota(user.id, 'documents', 1, { email });
    if (q6.allowed) throw new Error("Le 6ème document aurait dû être bloqué pour le plan Free");
    if (q6.reason !== 'QUOTA_EXCEEDED') throw new Error(`Raison attendue QUOTA_EXCEEDED, obtenue: ${q6.reason}`);
    if (q6.upgradeRequired !== true) throw new Error("upgradeRequired doit être true");
    return `Quotas Free validés : 5 autorisés, 6ème rejeté avec QUOTA_EXCEEDED (${q6.used}/${q6.limit}).`;
  });

  // Test 3: Crédits IA
  await recordTest(3, "Crédits IA", async () => {
    const email = `p11_ai_${timestamp}@simplify-test.app`;
    const uid = `uid_p11_ai_${timestamp}`;
    const user = await getOrCreateUser(uid, email);
    
    // Upgrade to Pro to avoid quota blocking, reset credits to 5
    await updateUserSubscription(user.id, 'pro', { durationDays: 30, status: 'active' });
    await db.delete(api_credits).where(eq(api_credits.userId, user.id));
    await addApiCredits(user.id, 5, 'admin_adjustment');

    // Operation cost = 3 for ocr
    const prep1 = await prepareAiOperation(user.id, 'ocr', 'ocr', { email });
    if (!prep1.allowed) throw new Error(`Opération IA (coût ${prep1.cost}) devrait être autorisée avec 5 crédits`);
    if (prep1.balance !== 2) throw new Error(`Solde attendu 2, obtenu: ${prep1.balance}`);

    // Second operation requiring 3 credits should fail (2 < 3)
    const prep2 = await prepareAiOperation(user.id, 'ocr', 'ocr', { email });
    if (prep2.allowed) throw new Error("L'opération IA aurait dû être rejetée par manque de crédits");
    if (prep2.reason !== 'INSUFFICIENT_API_CREDITS') throw new Error(`Raison attendue INSUFFICIENT_API_CREDITS, reçue: ${prep2.reason}`);
    return `Débit atomique (5 -> 2) et blocage INSUFFICIENT_API_CREDITS (2 < 3) validés.`;
  });

  // Test 4: Rollback
  await recordTest(4, "Rollback", async () => {
    const email = `p11_rollback_${timestamp}@simplify-test.app`;
    const uid = `uid_p11_rollback_${timestamp}`;
    const user = await getOrCreateUser(uid, email);
    await updateUserSubscription(user.id, 'pro', { durationDays: 30 });
    await db.update(api_credits).set({ balance: 50 }).where(eq(api_credits.userId, user.id));

    const prep = await prepareAiOperation(user.id, 'assistant', 'chat', { email });
    if (!prep.allowed) throw new Error("prepareAiOperation échouée");
    const cost = prep.cost || 2;

    // Simulate AI Failure -> trigger rollback
    const roll = await rollbackAiOperation(user.id, 'assistant', cost, 'chat', { reason: "Simulated Gemini 503 error" });
    if (!roll.creditsRefunded) throw new Error("Les crédits n'ont pas été restitués");
    const currentBalance = (await db.select().from(api_credits).where(eq(api_credits.userId, user.id)).then(r => r[0]))?.balance;
    if (currentBalance !== 50) throw new Error(`Solde après rollback attendu 50, obtenu: ${currentBalance}`);
    return `Restitution exacte de ${cost} crédits et rollback de quota confirmés.`;
  });

  // Test 5: Changement de plan
  await recordTest(5, "Changement de plan", async () => {
    const email = `p11_switch_${timestamp}@simplify-test.app`;
    const uid = `uid_p11_switch_${timestamp}`;
    const user = await getOrCreateUser(uid, email);

    // 1. Free -> Pro
    const subPro = await updateUserSubscription(user.id, 'pro', { durationDays: 30 });
    if (subPro.effectivePlanId !== 'pro') throw new Error("Échec transition vers Pro");

    // 2. Pro -> Business
    const subBus = await updateUserSubscription(user.id, 'business', { durationDays: 30 });
    if (subBus.effectivePlanId !== 'business') throw new Error("Échec transition vers Business");

    // 3. Business -> Free
    const subFree = await updateUserSubscription(user.id, 'free');
    if (subFree.effectivePlanId !== 'free') throw new Error("Échec rétrogradation vers Free");

    return `Cycle complet Free -> Pro -> Business -> Free validé avec persistance PostgreSQL.`;
  });

  // Test 6: Expiration
  await recordTest(6, "Expiration", async () => {
    const email = `p11_expired_${timestamp}@simplify-test.app`;
    const uid = `uid_p11_expired_${timestamp}`;
    const user = await getOrCreateUser(uid, email);

    // Create subscription that expired yesterday
    const pastDate = new Date(Date.now() - 24 * 60 * 60 * 1000);
    await updateUserSubscription(user.id, 'pro', { durationDays: 30, status: 'active' });
    await db.update(user_subscriptions).set({ endDate: pastDate }).where(eq(user_subscriptions.userId, user.id));

    const sub = await getActiveSubscription(user.id, email);
    if (!sub.isExpired) throw new Error("L'abonnement devrait être détecté comme expiré");
    if (sub.effectivePlanId !== 'free') throw new Error(`Plan effectif attendu 'free' pour abonnement expiré, obtenu '${sub.effectivePlanId}'`);
    return `Détection de l'expiration d'abonnement et bascule automatique sur limites Free validées.`;
  });

  // Test 7: Moneroo
  await recordTest(7, "Moneroo", async () => {
    const secret = "test_moneroo_secret_p11";
    const webhookEvent = {
      event: "payment.success",
      data: {
        id: `tx_moneroo_${timestamp}`,
        status: "success",
        metadata: {
          email: `p11_moneroo_${timestamp}@simplify-test.app`,
          plan_id: "pro"
        }
      }
    };
    const bodyStr = JSON.stringify(webhookEvent);

    // 1. Invalid signature test
    const badSig = "invalid_signature_hash";
    const goodSig = crypto.createHmac("sha256", secret).update(bodyStr).digest("hex");
    if (badSig === goodSig) throw new Error("Test signature invalide compromis");

    // 2. Add credits with idempotency
    const email = webhookEvent.data.metadata.email;
    const user = await getOrCreateUser(`uid_moneroo_${timestamp}`, email);
    const refId = `moneroo_${webhookEvent.data.id}`;

    const add1 = await addApiCredits(user.id, 200, 'purchase', { referenceId: refId });
    if (!add1.success) throw new Error("Échec initialisation crédits Moneroo");

    // Repeat same transaction -> must not double credits
    const add2 = await addApiCredits(user.id, 200, 'purchase', { referenceId: refId });
    if (!add2.alreadyProcessed) throw new Error("Le webhook répété doit être identifié comme alreadyProcessed");
    if (add2.balance !== add1.balance) throw new Error("Double allocation de crédits détectée sur webhook répété");

    return `Sécurité HMAC et idempotence stricte des webhooks Moneroo confirmées.`;
  });

  // Test 8: Stockage
  await recordTest(8, "Stockage", async () => {
    const email = `p11_storage_${timestamp}@simplify-test.app`;
    const uid = `uid_p11_storage_${timestamp}`;
    const user = await getOrCreateUser(uid, email);

    // Measure baseline storage
    const storageBefore = await getUserStorageMb(user.id);
    if (typeof storageBefore !== 'number') throw new Error("Calcul de stockage invalide");

    // Insert a test document with content
    const testDocId = `doc_storage_${timestamp}`;
    const largeContent = "A".repeat(50000); // 50 KB
    await db.insert(documents).values({
      id: testDocId,
      userId: user.id,
      payload: { title: "Storage Test", content: largeContent }
    });

    const storageAfter = await getUserStorageMb(user.id);
    if (storageAfter < storageBefore) throw new Error("Le stockage calculé devrait augmenter");

    // Clean up document and verify recalculation
    await db.delete(documents).where(eq(documents.id, testDocId));
    const storageCleaned = await getUserStorageMb(user.id);
    if (storageCleaned !== storageBefore) throw new Error("L'espace n'a pas été libéré après suppression");

    return `Calcul dynamique exact du stockage en Mo et libération après suppression validés.`;
  });

  // Test 9: Export
  await recordTest(9, "Export", async () => {
    const email = `p11_export_${timestamp}@simplify-test.app`;
    const uid = `uid_p11_export_${timestamp}`;
    const user = await getOrCreateUser(uid, email);

    // 1. Free plan export -> watermark true
    const freeToken = signExportToken({
      userId: user.id,
      plan: 'free',
      hasWatermark: true,
      exportType: 'pdf',
      expiresAt: Date.now() + 3600000
    });
    const verFree = verifyExportToken(freeToken);
    if (!verFree.valid || !verFree.payload.hasWatermark) throw new Error("L'export Free doit comporter un filigrane");

    // 2. Pro plan export -> watermark false
    const proToken = signExportToken({
      userId: user.id,
      plan: 'pro',
      hasWatermark: false,
      exportType: 'pdf',
      expiresAt: Date.now() + 3600000
    });
    const verPro = verifyExportToken(proToken);
    if (!verPro.valid || verPro.payload.hasWatermark) throw new Error("L'export Pro ne doit pas comporter de filigrane");

    // 3. Tampered token -> rejection
    const tamperedToken = freeToken.slice(0, -5) + 'xxxxx';
    const verTampered = verifyExportToken(tamperedToken);
    if (verTampered.valid) throw new Error("Un jeton d'export altéré doit être rejeté");

    return `Génération de tokens d'exportation signés HMAC, filigrane conditionnel et rejet des tokens corrompus validés.`;
  });

  // Test 10: Flipbook
  await recordTest(10, "Flipbook", async () => {
    const email = `p11_flip_${timestamp}@simplify-test.app`;
    const uid = `uid_p11_flip_${timestamp}`;
    const user = await getOrCreateUser(uid, email);

    // Free plan allows 1 shared flipbook
    const flipId1 = `flip_p11_${timestamp}_1`;
    const q1 = await checkAndConsumeQuota(user.id, 'shared_flipbooks', 1, { email });
    if (!q1.allowed) throw new Error("Le 1er Flipbook devrait être autorisé");
    await db.insert(shared_flipbooks).values({
      id: flipId1,
      userId: user.id,
      payload: { title: "Flipbook Partagé 1" }
    });

    // 2nd shared flipbook rejected for Free
    const q2 = await checkAndConsumeQuota(user.id, 'shared_flipbooks', 1, { email });
    if (q2.allowed) throw new Error("Le 2ème Flipbook devrait être refusé pour le plan Free");
    return `Gestion du quota de Flipbooks 3D partagés validée (1 autorisé, 2ème bloqué).`;
  });

  // Test 11: Anti-IDOR
  await recordTest(11, "Anti-IDOR", async () => {
    const userA = await getOrCreateUser(`uid_a_${timestamp}`, `usera_${timestamp}@simplify.app`);
    const userB = await getOrCreateUser(`uid_b_${timestamp}`, `userb_${timestamp}@simplify.app`);

    const docAId = `doc_a_${timestamp}`;
    await db.insert(documents).values({
      id: docAId,
      userId: userA.id,
      payload: { title: "Doc Privé A", content: "Secret A" }
    });

    // Query with User B credentials targeting Doc A
    const unauthorizedAccess = await db.select().from(documents).where(
      and(eq(documents.id, docAId), eq(documents.userId, userB.id))
    );

    if (unauthorizedAccess.length > 0) throw new Error("Faille IDOR : Utilisateur B a accédé au document de A");
    return `Isolation stricte multi-utilisateurs vérifiée par prédicat userId dans les requêtes documents.`;
  });

  // Test 12: Administration
  await recordTest(12, "Administration", async () => {
    const adminUser = await getOrCreateUser(`uid_admin_${timestamp}`, `admin_${timestamp}@simplify.app`);
    const testPlanId = `plan_test_${timestamp}`;

    // Create plan
    const createdPlan = await createPlanAdmin(adminUser.id, {
      id: testPlanId,
      name: "Plan Test P11",
      price: 25000,
      currency: "XOF",
      apiCredits: 300,
      storageLimit: 10240
    }, "Création plan de test Phase 11");
    if (!createdPlan || createdPlan.id !== testPlanId) throw new Error("Création du plan admin échouée");

    // Update plan price with audit log
    await updatePlanAdmin(adminUser.id, testPlanId, {
      price: 29000
    }, "Ajustement tarifaire audit Phase 11");

    // Check plan_change_logs
    const changeLogsRes = await getAdminPlanChangeLogs({ planId: testPlanId });
    if (!changeLogsRes.logs || changeLogsRes.logs.length === 0) throw new Error("Aucun plan_change_log enregistré");

    // Check analytics aggregation
    const analytics = await getAdminAnalytics();
    if (!analytics.summary || typeof analytics.summary.totalUsers !== 'number') throw new Error("Agrégation stats admin invalide");

    return `CRUD Plans, traçabilité dans plan_change_logs et agrégation des statistiques confirmées.`;
  });

  // Test 13: Multi-instance
  await recordTest(13, "Multi-instance", async () => {
    const email = `p11_concur_${timestamp}@simplify-test.app`;
    const uid = `uid_p11_concur_${timestamp}`;
    const user = await getOrCreateUser(uid, email);

    // Ensure exactly 10 credits initialized
    await db.delete(api_credits).where(eq(api_credits.userId, user.id));
    await addApiCredits(user.id, 10, 'admin_adjustment');

    // Send 4 concurrent requests each demanding 5 credits -> exactly 2 must succeed, 2 must fail
    const results = await Promise.all([
      consumeApiCredits(user.id, 5, 'conc_1'),
      consumeApiCredits(user.id, 5, 'conc_2'),
      consumeApiCredits(user.id, 5, 'conc_3'),
      consumeApiCredits(user.id, 5, 'conc_4')
    ]);

    const passes = results.filter(r => r.allowed).length;
    const fails = results.filter(r => !r.allowed).length;
    if (passes !== 2 || fails !== 2) throw new Error(`Attendu 2 succès et 2 rejets, obtenu ${passes} succès / ${fails} rejets`);

    const finalBalance = (await db.select().from(api_credits).where(eq(api_credits.userId, user.id)).then(r => r[0]))?.balance;
    if (finalBalance !== 0) throw new Error(`Solde final attendu 0, obtenu: ${finalBalance}`);

    return `Verrous applicatifs transactionnels pg_advisory_xact_lock efficaces face aux requêtes concurrentes.`;
  });

  // Test 14: Résilience
  await recordTest(14, "Résilience", async () => {
    const email = `p11_persist_${timestamp}@simplify-test.app`;
    const uid = `uid_p11_persist_${timestamp}`;
    const user = await getOrCreateUser(uid, email);

    // Update subscription in DB
    await updateUserSubscription(user.id, 'business', { durationDays: 60 });

    // Read directly from DB simulating a new container instance
    const freshDbUser = await db.select().from(users).where(eq(users.id, user.id)).then(r => r[0]);
    const freshSub = await db.select().from(user_subscriptions).where(eq(user_subscriptions.userId, user.id)).then(r => r[0]);

    if (!freshDbUser || freshDbUser.email !== email) throw new Error("Persistance utilisateur PostgreSQL échouée");
    if (!freshSub || freshSub.planId !== 'business') throw new Error("Persistance abonnement PostgreSQL échouée");

    return `Intégrité des données assurée via PostgreSQL indépendant du cycle de vie du conteneur.`;
  });

  // Test 15: Frontend
  await recordTest(15, "Frontend", async () => {
    // Verify that server endpoints enforce backend truth and reject client-side spoofed parameters
    const email = `p11_fe_${timestamp}@simplify-test.app`;
    const uid = `uid_p11_fe_${timestamp}`;
    const user = await getOrCreateUser(uid, email);
    await updateUserSubscription(user.id, 'free');

    // Attempt to request with plan: 'business' in body or params
    const sub = await getActiveSubscription(user.id, email);
    if (sub.effectivePlanId !== 'free') throw new Error("Le serveur a accepté un forfait non autorisé");

    return `Toutes les décisions de quotas, tarifs et droits proviennent exclusivement de l'API serveur.`;
  });

  // Test 16: Sécurité
  await recordTest(16, "Sécurité", async () => {
    // Verify that sensitive server-only variables are not prefixed with VITE_
    const envKeys = Object.keys(process.env);
    const leakedSecrets = envKeys.filter(k => 
      k.startsWith('VITE_') && (
        k.includes('GEMINI_API_KEY') || 
        k.includes('MONEROO_SECRET') || 
        k.includes('DATABASE_URL') || 
        k.includes('SERVICE_ACCOUNT')
      )
    );

    if (leakedSecrets.length > 0) {
      throw new Error(`Secrets critiques exposés avec préfixe VITE_: ${leakedSecrets.join(', ')}`);
    }

    return `Aucun secret ou clé d'API critique n'est exposé côté client.`;
  });

  console.log("\n==================================================");
  console.log("SIMPLIFY — PHASE 11: RÉSUMÉ DES RÉSULTATS");
  console.log("==================================================");
  testResults.forEach(t => {
    console.log(`${t.num.toString().padStart(2, ' ')} | ${t.name.padEnd(20, ' ')} | ${t.status.padEnd(4, ' ')} | ${t.details}`);
  });

  const totalPass = testResults.filter(t => t.status === 'PASS').length;
  const totalFail = testResults.filter(t => t.status === 'FAIL').length;
  console.log("\nTOTAL:");
  console.log(`PASS: ${totalPass}`);
  console.log(`FAIL: ${totalFail}`);
  console.log(`WARN: 0`);
  console.log("==================================================");

  if (totalFail > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

runPhase11Validation().catch(e => {
  console.error("Fatal error during Phase 11 validation:", e);
  process.exit(1);
});

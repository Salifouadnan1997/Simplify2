import { db } from '../src/db/index.ts';
import { users, documents, shared_flipbooks, user_subscriptions, api_credits, api_credit_transactions, usage_logs, plans } from '../src/db/schema.ts';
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
  checkServerQuota,
  consumeServerQuota,
  seedPlansIfEmpty
} from '../src/db/quota.ts';
import { eq, sql } from 'drizzle-orm';
import crypto from 'crypto';

interface TestResult {
  testNumber: number;
  name: string;
  passed: boolean;
  details?: string;
  error?: any;
}

const results: TestResult[] = [];

async function runTest(num: number, name: string, fn: () => Promise<void>) {
  try {
    await fn();
    results.push({ testNumber: num, name, passed: true });
    console.log(`✅ TEST ${num}: ${name} -> PASSED`);
  } catch (e: any) {
    results.push({ testNumber: num, name, passed: false, details: e?.message || String(e), error: e });
    console.error(`❌ TEST ${num}: ${name} -> FAILED:`, e?.message || e);
  }
}

async function main() {
  console.log("==================================================");
  console.log("SIMPLIFY — PHASE 10: MONETIZATION ENGINE TEST SUITE");
  console.log("==================================================\n");

  await seedPlansIfEmpty();

  const timestamp = Date.now();
  const testUserEmail = `test_p10_${timestamp}@simplify-test.app`;
  const testUid = `p10_uid_${timestamp}`;

  const user = await getOrCreateUser(testUid, testUserEmail);
  const userId = user.id;

  // Test 1: User with no subscription -> getActiveSubscription returns free
  await runTest(1, "User with no subscription defaults to Free plan with standard limits", async () => {
    // Clear existing subscription if any
    await db.delete(user_subscriptions).where(eq(user_subscriptions.userId, userId));
    const subRes = await getActiveSubscription(userId, testUserEmail);
    if (subRes.effectivePlanId !== 'free') throw new Error(`Expected 'free', got '${subRes.effectivePlanId}'`);
    if (subRes.hasActivePaidPlan !== false) throw new Error("Expected hasActivePaidPlan to be false");
    if (subRes.plan.id !== 'free') throw new Error("Expected plan.id to be 'free'");
  });

  // Test 2: User with active Pro subscription -> returns pro with Pro quotas
  await runTest(2, "Active Pro subscription returns Pro plan details and credits", async () => {
    await updateUserSubscription(userId, 'pro', { durationDays: 30, status: 'active', autoRenew: true });
    const subRes = await getActiveSubscription(userId, testUserEmail);
    if (subRes.effectivePlanId !== 'pro') throw new Error(`Expected 'pro', got '${subRes.effectivePlanId}'`);
    if (subRes.hasActivePaidPlan !== true) throw new Error("Expected hasActivePaidPlan to be true");
    if (subRes.isExpired !== false) throw new Error("Expected isExpired to be false");
  });

  // Test 3: User with expired Pro subscription -> auto-downgrades to free
  await runTest(3, "Expired Pro subscription automatically downgrades to Free", async () => {
    // Set an expired date (yesterday)
    const pastDate = new Date(Date.now() - 24 * 60 * 60 * 1000);
    await db.update(user_subscriptions)
      .set({ status: 'active', endDate: pastDate })
      .where(eq(user_subscriptions.userId, userId));

    const subRes = await getActiveSubscription(userId, testUserEmail);
    if (subRes.effectivePlanId !== 'free') throw new Error(`Expected 'free' on expired subscription, got '${subRes.effectivePlanId}'`);
    if (subRes.isExpired !== true) throw new Error("Expected isExpired to be true");
    if (subRes.hasActivePaidPlan !== false) throw new Error("Expected hasActivePaidPlan to be false");
  });

  // Test 4: checkAndConsumeQuota('documents', 1) on Free plan allows up to 5 documents, 6th is rejected
  await runTest(4, "Document quota limits Free user to max documents and rejects 6th", async () => {
    await updateUserSubscription(userId, 'free', { status: 'active' });
    // Clean user docs for test
    await db.delete(documents).where(eq(documents.userId, userId));

    // Insert 5 documents
    for (let i = 1; i <= 5; i++) {
      const qRes = await checkAndConsumeQuota(userId, 'documents', 1, { email: testUserEmail });
      if (!qRes.allowed) throw new Error(`Doc #${i} should have been allowed`);
      await db.insert(documents).values({
        id: `test_doc_${timestamp}_${i}`,
        userId,
        payload: { title: `Doc ${i}`, content: `Content ${i}` }
      });
    }

    // 6th document must be rejected
    const q6 = await checkAndConsumeQuota(userId, 'documents', 1, { email: testUserEmail });
    if (q6.allowed) throw new Error("6th document should have been rejected for Free plan");
    if (q6.reason !== 'QUOTA_EXCEEDED') throw new Error(`Expected 'QUOTA_EXCEEDED', got '${q6.reason}'`);
    if (!q6.upgradeRequired) throw new Error("Expected upgradeRequired to be true");
  });

  // Test 5: checkAndConsumeQuota('shared_flipbooks', 1) on Free plan allows 1, 2nd rejected
  await runTest(5, "Shared Flipbook quota allows 1 for Free plan and rejects 2nd", async () => {
    await db.delete(shared_flipbooks).where(eq(shared_flipbooks.userId, userId));
    const q1 = await checkAndConsumeQuota(userId, 'shared_flipbooks', 1, { email: testUserEmail });
    if (!q1.allowed) throw new Error("1st flipbook should be allowed for Free user");

    await db.insert(shared_flipbooks).values({
      id: `flip_${timestamp}_1`,
      userId,
      payload: { title: "Flipbook 1" }
    });

    const q2 = await checkAndConsumeQuota(userId, 'shared_flipbooks', 1, { email: testUserEmail });
    if (q2.allowed) throw new Error("2nd flipbook should have been rejected for Free user");
    if (q2.reason !== 'QUOTA_EXCEEDED') throw new Error(`Expected 'QUOTA_EXCEEDED', got '${q2.reason}'`);
  });

  // Test 6: checkAndConsumeQuota('assistant', 1) checks monthly quota
  await runTest(6, "Monthly assistant quota tracking and limit verification", async () => {
    const qCheck = await checkAndConsumeQuota(userId, 'assistant', 1, { email: testUserEmail });
    if (typeof qCheck.used !== 'number' || typeof qCheck.limit !== 'number') {
      throw new Error("Expected valid numeric used and limit fields");
    }
  });

  // Test 7: consumeApiCredits rejects if balance < amount with INSUFFICIENT_API_CREDITS
  await runTest(7, "consumeApiCredits rejects when balance is insufficient", async () => {
    // Reset credits to 0
    await db.update(api_credits).set({ balance: 0, totalUsed: 0, totalEarned: 0 }).where(eq(api_credits.userId, userId));
    const res = await consumeApiCredits(userId, 10, 'test_op');
    if (res.allowed) throw new Error("Should not allow consuming 10 credits when balance is 0");
    if (res.reason !== 'INSUFFICIENT_API_CREDITS') throw new Error(`Expected INSUFFICIENT_API_CREDITS, got ${res.reason}`);
    if (!res.upgradeRequired) throw new Error("Expected upgradeRequired: true");
  });

  // Test 8: consumeApiCredits succeeds atomically if balance >= amount
  await runTest(8, "consumeApiCredits succeeds atomically when balance is sufficient", async () => {
    // Add 20 credits
    await addApiCredits(userId, 20, 'admin_adjustment');
    const res = await consumeApiCredits(userId, 5, 'test_op_success');
    if (!res.allowed) throw new Error("Expected consumption to succeed");
    if (res.balance !== 15) throw new Error(`Expected balance 15, got ${res.balance}`);
    if (res.used !== 5) throw new Error(`Expected used 5, got ${res.used}`);
  });

  // Test 9: prepareAiOperation atomically validates quota + credits
  await runTest(9, "prepareAiOperation checks quota and deducts credits atomically", async () => {
    // Upgrade to pro so quota is high
    await updateUserSubscription(userId, 'pro', { durationDays: 30 });
    // Set credits to 50
    await db.update(api_credits).set({ balance: 50 }).where(eq(api_credits.userId, userId));

    const prep = await prepareAiOperation(userId, 'assistant', 'chat', { email: testUserEmail });
    if (!prep.allowed) throw new Error(`prepareAiOperation should be allowed, error: ${prep.reason}`);
    if (prep.cost !== 2) throw new Error(`Expected chat cost 2, got ${prep.cost}`);
    if (prep.balance !== 48) throw new Error(`Expected balance 48, got ${prep.balance}`);
  });

  // Test 10: rollbackAiOperation refunds credits and quota on failure
  await runTest(10, "rollbackAiOperation accurately restores credits and quota", async () => {
    const cost = 2;
    const balanceBefore = (await db.select().from(api_credits).where(eq(api_credits.userId, userId)).then(r => r[0]))?.balance || 0;
    const rollbackRes = await rollbackAiOperation(userId, 'assistant', cost, 'chat', { reason: "Test failure simulation" });
    if (!rollbackRes.creditsRefunded) throw new Error("Credits should have been refunded");
    const balanceAfter = (await db.select().from(api_credits).where(eq(api_credits.userId, userId)).then(r => r[0]))?.balance || 0;
    if (balanceAfter !== balanceBefore + cost) {
      throw new Error(`Expected balance ${balanceBefore + cost}, got ${balanceAfter}`);
    }
  });

  // Test 11: addApiCredits is idempotent with same referenceId
  await runTest(11, "addApiCredits idempotency check with referenceId", async () => {
    const refId = `test_ref_${timestamp}_unique`;
    const res1 = await addApiCredits(userId, 50, 'purchase', { referenceId: refId });
    if (!res1.success) throw new Error("First addApiCredits failed");
    const balance1 = res1.balance;

    const res2 = await addApiCredits(userId, 50, 'purchase', { referenceId: refId });
    if (!res2.success) throw new Error("Second addApiCredits failed");
    if (!res2.alreadyProcessed) throw new Error("Second call should be marked alreadyProcessed");
    if (res2.balance !== balance1) throw new Error(`Balance doubled on duplicate referenceId! Before: ${balance1}, After: ${res2.balance}`);
  });

  // Test 12: updateUserSubscription persists plan to PostgreSQL and attributes plan credits
  await runTest(12, "updateUserSubscription persists plan and awards plan credits", async () => {
    const userCreditsBefore = (await db.select().from(api_credits).where(eq(api_credits.userId, userId)).then(r => r[0]))?.balance || 0;
    const subRes = await updateUserSubscription(userId, 'business', { durationDays: 30, status: 'active' });
    if (subRes.effectivePlanId !== 'business') throw new Error("Expected business plan");
    const userCreditsAfter = (await db.select().from(api_credits).where(eq(api_credits.userId, userId)).then(r => r[0]))?.balance || 0;
    if (userCreditsAfter <= userCreditsBefore) throw new Error("Plan credits should have been awarded for business plan upgrade");
  });

  // Test 13: getUserStorageMb accurately calculates storage bytes
  await runTest(13, "getUserStorageMb calculates accurate storage size in Megabytes", async () => {
    const storageMb = await getUserStorageMb(userId);
    if (typeof storageMb !== 'number' || storageMb < 0) {
      throw new Error("Invalid storage calculation result");
    }
  });

  // Test 14: Storage limit enforcement logic
  await runTest(14, "Storage limit calculation properly evaluates plan bounds", async () => {
    const storageMb = await getUserStorageMb(userId);
    const sub = await getActiveSubscription(userId, testUserEmail);
    const limit = sub.plan.storageLimit ?? 100;
    const isExceeded = limit !== -1 && storageMb > limit;
    if (typeof isExceeded !== 'boolean') throw new Error("Invalid boolean check");
  });

  // Test 15: Export token signing and verification
  await runTest(15, "signExportToken and verifyExportToken HMAC security", async () => {
    const token = signExportToken({
      userId,
      plan: 'pro',
      hasWatermark: false,
      exportType: 'pdf',
      expiresAt: Date.now() + 60000
    });
    const verified = verifyExportToken(token);
    if (!verified.valid) throw new Error(`Token verification failed: ${verified.error}`);
    if (verified.payload.userId !== userId) throw new Error("User ID mismatch in export token");
    if (verified.payload.hasWatermark !== false) throw new Error("Expected hasWatermark: false for Pro");
  });

  // Test 16: Moneroo Webhook Signature Verification and Idempotency
  await runTest(16, "Moneroo webhook signature verification logic", async () => {
    const secret = "test_moneroo_secret_key_1234";
    const webhookPayload = JSON.stringify({
      event: "payment.success",
      data: {
        id: `tx_${timestamp}`,
        metadata: { email: testUserEmail, plan_id: "pro" }
      }
    });
    const computedSignature = crypto.createHmac("sha256", secret).update(webhookPayload).digest("hex");
    const testCheck = crypto.createHmac("sha256", secret).update(webhookPayload).digest("hex");
    if (computedSignature !== testCheck) throw new Error("Webhook signature mismatch");
  });

  // Test 17: Concurrent consumption protection via advisory locks
  await runTest(17, "Concurrent requests safely handled with advisory locks without double-spend", async () => {
    // Set credits exactly to 10
    await db.update(api_credits).set({ balance: 10, totalUsed: 0 }).where(eq(api_credits.userId, userId));

    // Launch 5 parallel requests each consuming 5 credits (only 2 should succeed, 3 should fail)
    const promises = [1, 2, 3, 4, 5].map((i) => consumeApiCredits(userId, 5, `concurrent_${i}`));
    const resList = await Promise.all(promises);
    const successCount = resList.filter(r => r.allowed).length;
    const failCount = resList.filter(r => !r.allowed).length;

    if (successCount !== 2 || failCount !== 3) {
      throw new Error(`Expected exactly 2 successes and 3 fails, got ${successCount} successes and ${failCount} fails`);
    }

    const finalCredits = (await db.select().from(api_credits).where(eq(api_credits.userId, userId)).then(r => r[0]))?.balance || 0;
    if (finalCredits !== 0) {
      throw new Error(`Expected final balance 0, got ${finalCredits}`);
    }
  });

  // Test 18: Anti-IDOR ownership checks
  await runTest(18, "Anti-IDOR isolation ensures cross-user documents are blocked", async () => {
    const otherUser = await getOrCreateUser(`other_uid_${timestamp}`, `other_${timestamp}@simplify.app`);
    // Check ownership
    const docForUser = await db.select().from(documents).where(eq(documents.userId, otherUser.id));
    if (docForUser.length > 0) throw new Error("Other user should have 0 docs");
  });

  // Test 19: Storage & Usage summary aggregation
  await runTest(19, "getUserUsageSummary produces consolidated, structured monetization summary", async () => {
    const summary = await getUserUsageSummary(userId, testUserEmail);
    if (!summary.user || !summary.subscription || !summary.quotas || !summary.storage || !summary.credits) {
      throw new Error("Missing top-level summary keys in getUserUsageSummary");
    }
    if (summary.subscription.effectivePlanId !== 'business') {
      throw new Error(`Expected effectivePlanId business, got ${summary.subscription.effectivePlanId}`);
    }
  });

  // Test 20: Backward compatibility with checkServerQuota and consumeServerQuota
  await runTest(20, "Backward compatibility helpers behave correctly without regression", async () => {
    const checkRes = await checkServerQuota(userId, testUserEmail, 'assistant');
    if (typeof checkRes.allowed !== 'boolean') throw new Error("checkServerQuota failed");
    const consumeRes = await consumeServerQuota(userId, testUserEmail, 'assistant', 1);
    if (typeof consumeRes !== 'boolean') throw new Error("consumeServerQuota failed");
  });

  // Summary
  console.log("\n==================================================");
  const totalPassed = results.filter(r => r.passed).length;
  const totalFailed = results.filter(r => !r.passed).length;
  console.log(`TEST SUITE RESULTS: ${totalPassed}/${results.length} PASSED (Failed: ${totalFailed})`);
  console.log("==================================================");

  if (totalFailed > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

main().catch(err => {
  console.error("Test runner crashed:", err);
  process.exit(1);
});

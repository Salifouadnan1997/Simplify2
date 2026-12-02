import { db } from './index.ts';
import { payments, plans, user_subscriptions, users, usage_logs, api_credits, api_credit_transactions } from './schema.ts';
import { eq, and, or, sql, desc, count, ilike } from 'drizzle-orm';
import crypto from 'crypto';
import { getOrCreateUser } from './users.ts';
import { normalizePlanId, updateUserSubscription, getCurrentPeriod } from './quota.ts';

export interface ProcessPaymentWebhookResult {
  success: boolean;
  message?: string;
  error?: string;
  paymentId?: number;
  providerPaymentId?: string;
  status?: string;
  alreadyProcessed?: boolean;
  userId?: number;
  planId?: string;
}

const CONFIRMED_PAYMENT_STATUSES = new Set(['success', 'succeeded', 'completed', 'paid']);

export function verifyMonerooSignature(
  rawBody: string | Buffer,
  signatureHeader?: string | string[] | null,
  secretKey?: string
): boolean {
  if (!signatureHeader || typeof signatureHeader !== 'string') {
    return false;
  }
  const cleanSignature = signatureHeader.trim().replace(/^sha256=/i, '').toLowerCase();
  if (!cleanSignature || !/^[a-f0-9]{64}$/.test(cleanSignature)) {
    return false;
  }

  // Fail closed: never use a hardcoded dev secret fallback
  const secret = String(
    secretKey ||
      process.env.MONEROO_WEBHOOK_SECRET ||
      process.env.MONEROO_SECRET_KEY ||
      process.env.MONEROO_API_KEY_SECRET_SANDBOX ||
      process.env.MONEROO_API_KEY_SECRET_PRODUCTION ||
      ''
  ).trim();
  if (!secret) {
    return false;
  }

  const rawBytes = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(String(rawBody || ''), 'utf8');
  if (rawBytes.length === 0) {
    return false;
  }

  const computedHex = crypto.createHmac('sha256', secret).update(rawBytes).digest('hex');
  const computedBuf = Buffer.from(computedHex, 'utf8');
  const providedBuf = Buffer.from(cleanSignature, 'utf8');
  if (computedBuf.length !== providedBuf.length) {
    return false;
  }

  try {
    return crypto.timingSafeEqual(computedBuf, providedBuf);
  } catch {
    return false;
  }
}

export async function processMonerooPaymentWebhook(
  payload: any,
  rawBodyStr?: string
): Promise<ProcessPaymentWebhookResult> {
  if (!payload || typeof payload !== 'object') {
    return { success: false, error: 'INVALID_PAYLOAD' };
  }

  const event = String(payload.event || payload.type || '').trim().toLowerCase();
  const data = payload.data || payload;

  const providerPaymentId = String(data.id || data.payment_id || data.transaction_id || '').trim();
  const referenceId = String(data.reference || data.metadata?.reference_id || providerPaymentId || '').trim();
  const email = String(data.metadata?.email || data.customer?.email || '').trim().toLowerCase();
  const metadataUserIdRaw = data.metadata?.user_id;
  const metadataUserId =
    metadataUserIdRaw !== undefined && metadataUserIdRaw !== null && /^\d+$/.test(String(metadataUserIdRaw))
      ? Number.parseInt(String(metadataUserIdRaw), 10)
      : null;

  const rawPaymentType = String(data.metadata?.payment_type || '').trim().toLowerCase();
  const rawPackId = String(data.metadata?.pack_id || '').trim();
  const isCreditPackPayment = rawPaymentType === 'credit_pack' || Boolean(rawPackId);

  const rawPlanId = String(data.metadata?.plan_id || data.plan_id || data.metadata?.plan || '').trim();
  const normalizedPlanId = normalizePlanId(rawPlanId);
  const amount = Number(data.amount);
  const receivedCurrency = String(data.currency || '').trim().toUpperCase();
  const rawPaymentStatus = String(data.status || '').trim().toLowerCase();

  if (!email || !email.includes('@')) {
    return { success: false, error: 'MISSING_CUSTOMER_EMAIL' };
  }

  if (!providerPaymentId || !referenceId) {
    return {
      success: false,
      error: 'MISSING_PAYMENT_IDENTIFIER',
      message: 'Identifiant fournisseur et référence de paiement obligatoires.',
    };
  }

  // 1. Resolve user (prefer server-bound metadata.user_id when valid, else lookup/create by email)
  let dbUser: any = null;
  if (metadataUserId && metadataUserId > 0) {
    dbUser = await db.select().from(users).where(eq(users.id, metadataUserId)).limit(1).then(r => r[0]);
  }
  if (!dbUser) {
    dbUser = await getOrCreateUser(email, email);
  }
  if (!dbUser || !dbUser.id) {
    return { success: false, error: 'USER_NOT_FOUND' };
  }
  const userId = dbUser.id;

  // Post-commit idempotent multi-bucket wallet grant descriptor (avoids nested advisory lock deadlock)
  let pendingWalletGrant: {
    userId: number;
    bucket: 'subscription' | 'purchased';
    amount: number;
    idempotencyKey: string;
    referenceId: string;
    paymentId: number;
    subscriptionExpiresAt?: Date | null;
    metadata: Record<string, any>;
  } | null = null;

  // Post-commit idempotent wallet clawback descriptor for Moneroo refund webhooks
  let pendingWalletClawback: {
    userId: number;
    bucket: 'subscription' | 'purchased';
    requestedAmount: number;
    idempotencyKey: string;
    referenceId: string;
    paymentId: number;
    reason: string;
    metadata: Record<string, any>;
  } | null = null;

  // 2. Execute payment & subscription state transaction with advisory lock on userId
  const txResult = await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(${userId})`);

    // Check if payment already exists
    const existingPayment = await tx.select()
      .from(payments)
      .where(
        or(
          eq(payments.providerPaymentId, providerPaymentId),
          eq(payments.referenceId, referenceId)
        )
      )
      .limit(1)
      .then(r => r[0]);

    // Idempotence and out-of-order webhook handling
    if (existingPayment) {
      if (existingPayment.status === 'success') {
        if (event === 'payment.success') {
          // Ensure wallet grant self-heals idempotently if an earlier attempt crashed right after commit
          const metaObj = (existingPayment.metadata && typeof existingPayment.metadata === 'object')
            ? (existingPayment.metadata as any)
            : {};
          if (existingPayment.paymentType === 'credit_pack' && Number(metaObj.creditsAmount || 0) > 0) {
            pendingWalletGrant = {
              userId,
              bucket: 'purchased',
              amount: Number(metaObj.creditsAmount),
              idempotencyKey: `payg_pack_${existingPayment.id}_${providerPaymentId || referenceId}`,
              referenceId: `payg_pack_${existingPayment.id}_${providerPaymentId || referenceId}`,
              paymentId: existingPayment.id,
              metadata: {
                paymentId: existingPayment.id,
                providerPaymentId,
                packId: metaObj.packId || rawPackId,
                paymentType: 'credit_pack',
              },
            };
          } else if (existingPayment.paymentType === 'subscription' && Number(metaObj.grantedCredits || 0) > 0) {
            pendingWalletGrant = {
              userId,
              bucket: 'subscription',
              amount: Number(metaObj.grantedCredits),
              idempotencyKey: `pay_cred_${existingPayment.id}_${providerPaymentId || referenceId}`,
              referenceId: `pay_cred_${existingPayment.id}_${providerPaymentId || referenceId}`,
              paymentId: existingPayment.id,
              subscriptionExpiresAt: metaObj.subscriptionEndDate ? new Date(metaObj.subscriptionEndDate) : null,
              metadata: {
                paymentId: existingPayment.id,
                providerPaymentId,
                planId: existingPayment.planId || normalizedPlanId,
                paymentType: 'subscription',
              },
            };
          }
          return {
            success: true,
            message: 'PAYMENT_ALREADY_PROCESSED_SUCCESS',
            paymentId: existingPayment.id,
            providerPaymentId,
            status: 'success',
            alreadyProcessed: true,
            userId,
            planId: existingPayment.planId || (isCreditPackPayment ? undefined : normalizedPlanId),
          };
        }

        if (event === 'payment.failed' || event === 'payment.pending' || event === 'payment.cancelled') {
          return {
            success: true,
            message: 'IGNORED_OUT_OF_ORDER_FAILURE_AFTER_SUCCESS',
            paymentId: existingPayment.id,
            providerPaymentId,
            status: 'success',
            alreadyProcessed: true,
            userId,
          };
        }

        if (event === 'payment.refunded' || event === 'refund.success' || event === 'refund.created') {
          const existingMeta =
            existingPayment.metadata && typeof existingPayment.metadata === 'object'
              ? (existingPayment.metadata as any)
              : {};
          const isPackRefund = existingPayment.paymentType === 'credit_pack';
          const clawbackBucket: 'purchased' | 'subscription' = isPackRefund ? 'purchased' : 'subscription';
          const clawbackAmount = isPackRefund
            ? Math.max(0, Math.floor(Number(existingMeta.creditsAmount || 0)))
            : Math.max(0, Math.floor(Number(existingMeta.grantedCredits || 0)));

          await tx.update(payments)
            .set({
              status: 'refunded',
              metadata: {
                ...existingMeta,
                refundEvent: event,
                refundedAt: new Date().toISOString(),
                clawbackRequestedCredits: clawbackAmount,
                clawbackBucket,
              },
              updatedAt: new Date(),
            })
            .where(eq(payments.id, existingPayment.id));

          // Only cancel subscription if the refunded payment was a subscription (PAYG packs are independent!)
          if (!isPackRefund) {
            await tx.update(user_subscriptions)
              .set({
                status: 'cancelled',
                autoRenew: false,
                updatedAt: new Date(),
              })
              .where(eq(user_subscriptions.userId, userId));
          }

          if (clawbackAmount > 0) {
            const clawbackRef = `moneroo_clawback_pay_${existingPayment.id}_${providerPaymentId || referenceId}`;
            pendingWalletClawback = {
              userId,
              bucket: clawbackBucket,
              requestedAmount: clawbackAmount,
              idempotencyKey: clawbackRef,
              referenceId: clawbackRef,
              paymentId: existingPayment.id,
              reason: `moneroo_refund:${event}`,
              metadata: {
                paymentId: existingPayment.id,
                providerPaymentId,
                paymentType: existingPayment.paymentType,
                event,
              },
            };
          }

          const { period } = await getCurrentPeriod(userId, tx as any);
          await tx.insert(usage_logs).values({
            userId,
            subscriptionId: period.subscriptionId || null,
            periodId: period.id,
            resource: 'payment',
            operation: 'payment_refunded',
            feature: 'payment',
            quantity: 1,
            status: 'success',
            metadata: {
              paymentId: existingPayment.id,
              paymentType: existingPayment.paymentType,
              providerPaymentId,
              amount: Number.isFinite(amount) ? amount : 0,
              currency: receivedCurrency || existingPayment.currency || 'XOF',
              clawbackRequestedCredits: clawbackAmount,
              clawbackBucket,
              reason: 'REFUND_WEBHOOK',
            },
            createdAt: new Date(),
          });

          return {
            success: true,
            message: 'PAYMENT_REFUNDED_SUCCESS',
            paymentId: existingPayment.id,
            providerPaymentId,
            status: 'refunded',
            userId,
          };
        }
      }

      if (existingPayment.status === 'refunded') {
        const existingMeta =
          existingPayment.metadata && typeof existingPayment.metadata === 'object'
            ? (existingPayment.metadata as any)
            : {};
        const isPackRefund = existingPayment.paymentType === 'credit_pack';
        const clawbackBucket: 'purchased' | 'subscription' = isPackRefund ? 'purchased' : 'subscription';
        const clawbackAmount = isPackRefund
          ? Math.max(0, Math.floor(Number(existingMeta.creditsAmount || existingMeta.clawbackRequestedCredits || 0)))
          : Math.max(0, Math.floor(Number(existingMeta.grantedCredits || existingMeta.clawbackRequestedCredits || 0)));

        if (
          clawbackAmount > 0 &&
          (event === 'payment.refunded' || event === 'refund.success' || event === 'refund.created')
        ) {
          const clawbackRef = `moneroo_clawback_pay_${existingPayment.id}_${providerPaymentId || referenceId}`;
          pendingWalletClawback = {
            userId,
            bucket: clawbackBucket,
            requestedAmount: clawbackAmount,
            idempotencyKey: clawbackRef,
            referenceId: clawbackRef,
            paymentId: existingPayment.id,
            reason: `moneroo_refund:${event}`,
            metadata: {
              paymentId: existingPayment.id,
              providerPaymentId,
              paymentType: existingPayment.paymentType,
              event,
            },
          };
        }

        return {
          success: true,
          message: 'PAYMENT_ALREADY_REFUNDED',
          paymentId: existingPayment.id,
          providerPaymentId,
          status: 'refunded',
          alreadyProcessed: true,
          userId,
        };
      }
    }

    // Confirmed success payment validation & processing
    if (event === 'payment.success') {
      if (!rawPaymentStatus || !CONFIRMED_PAYMENT_STATUSES.has(rawPaymentStatus)) {
        return {
          success: false,
          error: 'UNCONFIRMED_PAYMENT_STATUS',
          message: `Statut de paiement Moneroo non confirmé (${rawPaymentStatus || 'absent'}).`,
          providerPaymentId,
          userId,
        };
      }

      // ------------------------------------------------------------------
      // BRANCH A: Independent PAYG Credit Pack purchase (`credit_packs`)
      // ------------------------------------------------------------------
      if (isCreditPackPayment) {
        if (!rawPackId) {
          return {
            success: false,
            error: 'MISSING_PACK_ID',
            message: 'Identifiant du pack de crédits manquant dans les métadonnées.',
            providerPaymentId,
            userId,
          };
        }

        const packRes = await tx.execute(
          sql`SELECT id, name, credits_amount, price, currency, is_active
              FROM credit_packs
              WHERE id = ${rawPackId}
              LIMIT 1`
        );
        const packRow = (packRes as any)?.rows?.[0] || (Array.isArray(packRes) ? packRes[0] : null);

        if (!packRow || packRow.is_active !== true || Number(packRow.price) <= 0 || Number(packRow.credits_amount) <= 0) {
          const safeAmount = Number.isFinite(amount) && amount >= 0 ? Math.trunc(amount) : 0;
          const insertedFailed = await tx.insert(payments).values({
            userId,
            planId: null,
            provider: 'moneroo',
            providerPaymentId,
            referenceId,
            amount: safeAmount,
            currency: receivedCurrency || 'XOF',
            status: 'failed',
            paymentType: 'credit_pack',
            description: `Paiement rejeté: Pack crédits introuvable ou inactif (${rawPackId})`,
            metadata: { error: 'INVALID_CREDIT_PACK', rawPackId, payload },
            createdAt: new Date(),
            updatedAt: new Date(),
          }).onConflictDoUpdate({
            target: payments.providerPaymentId,
            set: {
              status: 'failed',
              metadata: { error: 'INVALID_CREDIT_PACK', rawPackId, payload },
              updatedAt: new Date(),
            },
          }).returning();

          return {
            success: false,
            error: 'INVALID_CREDIT_PACK',
            message: `Pack de crédits invalide ou inactif (${rawPackId}).`,
            paymentId: insertedFailed[0]?.id,
            userId,
          };
        }

        const expectedCurrency = String(packRow.currency || 'XOF').trim().toUpperCase();
        if (!receivedCurrency || receivedCurrency !== expectedCurrency) {
          const safeAmount = Number.isFinite(amount) && amount >= 0 ? Math.trunc(amount) : 0;
          const insertedMismatch = await tx.insert(payments).values({
            userId,
            planId: null,
            provider: 'moneroo',
            providerPaymentId,
            referenceId,
            amount: safeAmount,
            currency: receivedCurrency || 'UNKNOWN',
            status: 'failed',
            paymentType: 'credit_pack',
            description: `Paiement pack rejeté: Devise incorrecte (${receivedCurrency || 'absente'} !== ${expectedCurrency})`,
            metadata: { error: 'CURRENCY_MISMATCH', packId: packRow.id, expectedCurrency, receivedCurrency: receivedCurrency || null, payload },
            createdAt: new Date(),
            updatedAt: new Date(),
          }).onConflictDoUpdate({
            target: payments.providerPaymentId,
            set: {
              status: 'failed',
              metadata: { error: 'CURRENCY_MISMATCH', packId: packRow.id, expectedCurrency, receivedCurrency: receivedCurrency || null, payload },
              updatedAt: new Date(),
            },
          }).returning();

          return {
            success: false,
            error: 'CURRENCY_MISMATCH',
            message: `Devise reçue (${receivedCurrency || 'absente'}) différente de la devise attendue (${expectedCurrency}).`,
            paymentId: insertedMismatch[0]?.id,
            userId,
          };
        }

        const expectedPrice = Number(packRow.price);
        if (!Number.isFinite(amount) || amount <= 0 || amount !== expectedPrice) {
          const safeAmount = Number.isFinite(amount) && amount >= 0 ? Math.trunc(amount) : 0;
          const insertedMismatch = await tx.insert(payments).values({
            userId,
            planId: null,
            provider: 'moneroo',
            providerPaymentId,
            referenceId,
            amount: safeAmount,
            currency: receivedCurrency,
            status: 'failed',
            paymentType: 'credit_pack',
            description: `Paiement pack rejeté: Montant inexact (${safeAmount} !== ${expectedPrice} ${expectedCurrency})`,
            metadata: { error: 'AMOUNT_MISMATCH', packId: packRow.id, expectedPrice, receivedAmount: amount, payload },
            createdAt: new Date(),
            updatedAt: new Date(),
          }).onConflictDoUpdate({
            target: payments.providerPaymentId,
            set: {
              status: 'failed',
              metadata: { error: 'AMOUNT_MISMATCH', packId: packRow.id, expectedPrice, receivedAmount: amount, payload },
              updatedAt: new Date(),
            },
          }).returning();

          return {
            success: false,
            error: 'AMOUNT_MISMATCH',
            message: `Montant reçu (${amount}) différent du prix exact du pack (${expectedPrice} ${expectedCurrency}).`,
            paymentId: insertedMismatch[0]?.id,
            userId,
          };
        }

        const creditsAmount = Math.floor(Number(packRow.credits_amount));
        const now = new Date();
        let paymentRecord: any;

        if (existingPayment) {
          const updated = await tx.update(payments)
            .set({
              planId: null,
              amount: expectedPrice,
              currency: expectedCurrency,
              status: 'success',
              paymentType: 'credit_pack',
              description: `Achat ${packRow.name} (${creditsAmount} crédits PAYG)`,
              metadata: {
                ...(typeof existingPayment.metadata === 'object' ? existingPayment.metadata : {}),
                packId: packRow.id,
                creditsAmount,
                payload,
              },
              updatedAt: now,
            })
            .where(eq(payments.id, existingPayment.id))
            .returning();
          paymentRecord = updated[0];
        } else {
          const inserted = await tx.insert(payments).values({
            userId,
            planId: null,
            provider: 'moneroo',
            providerPaymentId,
            referenceId,
            amount: expectedPrice,
            currency: expectedCurrency,
            status: 'success',
            paymentType: 'credit_pack',
            description: `Achat ${packRow.name} (${creditsAmount} crédits PAYG)`,
            metadata: { packId: packRow.id, creditsAmount, payload },
            createdAt: now,
            updatedAt: now,
          }).returning();
          paymentRecord = inserted[0];
        }

        // Schedule atomic post-commit grant into independent `purchased` wallet bucket
        pendingWalletGrant = {
          userId,
          bucket: 'purchased',
          amount: creditsAmount,
          idempotencyKey: `payg_pack_${paymentRecord.id}_${providerPaymentId || referenceId}`,
          referenceId: `payg_pack_${paymentRecord.id}_${providerPaymentId || referenceId}`,
          paymentId: paymentRecord.id,
          metadata: {
            paymentId: paymentRecord.id,
            providerPaymentId,
            packId: packRow.id,
            packName: packRow.name,
            paymentType: 'credit_pack',
          },
        };

        const { period } = await getCurrentPeriod(userId, tx as any);
        await tx.insert(usage_logs).values({
          userId,
          subscriptionId: period.subscriptionId || null,
          periodId: period.id,
          resource: 'payment',
          operation: 'credit_pack_purchase_success',
          feature: 'credit_pack',
          quantity: creditsAmount,
          status: 'allowed',
          metadata: {
            paymentId: paymentRecord.id,
            providerPaymentId,
            packId: packRow.id,
            creditsAmount,
            amount: expectedPrice,
            currency: expectedCurrency,
          },
          createdAt: now,
        });

        return {
          success: true,
          message: 'CREDIT_PACK_PAYMENT_PROCESSED_SUCCESS',
          paymentId: paymentRecord.id,
          providerPaymentId,
          status: 'success',
          userId,
        };
      }

      // ------------------------------------------------------------------
      // BRANCH B: Commercial Subscription payment (`plans`)
      // ------------------------------------------------------------------
      if (!rawPlanId) {
        return {
          success: false,
          error: 'MISSING_PLAN_ID',
          message: 'Aucun identifiant de plan fourni dans les métadonnées du paiement.',
          providerPaymentId,
          userId,
        };
      }

      const planRow = await tx.select()
        .from(plans)
        .where(eq(plans.id, normalizedPlanId))
        .limit(1)
        .then(r => r[0]);

      if (!planRow || planRow.active !== true || Number(planRow.price) <= 0 || planRow.billingPeriod === 'custom') {
        const safeAmount = Number.isFinite(amount) && amount >= 0 ? Math.trunc(amount) : 0;
        const safeCurrency = receivedCurrency || 'XOF';
        const insertedFailed = await tx.insert(payments).values({
          userId,
          planId: null,
          provider: 'moneroo',
          providerPaymentId,
          referenceId,
          amount: safeAmount,
          currency: safeCurrency,
          status: 'failed',
          paymentType: 'subscription',
          description: `Paiement rejeté: Plan inexistant, inactif, sur devis ou gratuit (${rawPlanId})`,
          metadata: { error: 'INVALID_PLAN', rawPlanId, payload },
          createdAt: new Date(),
          updatedAt: new Date(),
        }).onConflictDoUpdate({
          target: payments.providerPaymentId,
          set: {
            status: 'failed',
            metadata: { error: 'INVALID_PLAN', rawPlanId, payload },
            updatedAt: new Date(),
          },
        }).returning();

        return {
          success: false,
          error: 'INVALID_PLAN',
          message: `Plan invalide, inactif, sur devis ou gratuit (${rawPlanId}).`,
          paymentId: insertedFailed[0]?.id,
          userId,
        };
      }

      // Exact normalized currency check
      const expectedCurrency = String(planRow.currency || 'XOF').trim().toUpperCase();
      if (!receivedCurrency || receivedCurrency !== expectedCurrency) {
        const safeAmount = Number.isFinite(amount) && amount >= 0 ? Math.trunc(amount) : 0;
        const insertedCurrencyMismatch = await tx.insert(payments).values({
          userId,
          planId: normalizedPlanId,
          provider: 'moneroo',
          providerPaymentId,
          referenceId,
          amount: safeAmount,
          currency: receivedCurrency || 'UNKNOWN',
          status: 'failed',
          paymentType: 'subscription',
          description: `Paiement rejeté: Devise incorrecte (${receivedCurrency || 'absente'} !== ${expectedCurrency})`,
          metadata: {
            error: 'CURRENCY_MISMATCH',
            expectedCurrency,
            receivedCurrency: receivedCurrency || null,
            payload,
          },
          createdAt: new Date(),
          updatedAt: new Date(),
        }).onConflictDoUpdate({
          target: payments.providerPaymentId,
          set: {
            status: 'failed',
            metadata: {
              error: 'CURRENCY_MISMATCH',
              expectedCurrency,
              receivedCurrency: receivedCurrency || null,
              payload,
            },
            updatedAt: new Date(),
          },
        }).returning();

        return {
          success: false,
          error: 'CURRENCY_MISMATCH',
          message: `Devise reçue (${receivedCurrency || 'absente'}) différente de la devise attendue (${expectedCurrency}).`,
          paymentId: insertedCurrencyMismatch[0]?.id,
          userId,
        };
      }

      // Exact expected amount check
      const expectedPrice = Number(planRow.price);
      if (!Number.isFinite(amount) || amount <= 0 || amount !== expectedPrice) {
        const safeAmount = Number.isFinite(amount) && amount >= 0 ? Math.trunc(amount) : 0;
        const insertedMismatch = await tx.insert(payments).values({
          userId,
          planId: normalizedPlanId,
          provider: 'moneroo',
          providerPaymentId,
          referenceId,
          amount: safeAmount,
          currency: receivedCurrency,
          status: 'failed',
          paymentType: 'subscription',
          description: `Paiement rejeté: Montant inexact (${safeAmount} !== ${expectedPrice} ${expectedCurrency})`,
          metadata: { error: 'AMOUNT_MISMATCH', expectedPrice, receivedAmount: amount, payload },
          createdAt: new Date(),
          updatedAt: new Date(),
        }).onConflictDoUpdate({
          target: payments.providerPaymentId,
          set: {
            status: 'failed',
            metadata: { error: 'AMOUNT_MISMATCH', expectedPrice, receivedAmount: amount, payload },
            updatedAt: new Date(),
          },
        }).returning();

        return {
          success: false,
          error: 'AMOUNT_MISMATCH',
          message: `Montant reçu (${amount}) différent du prix exact du plan (${expectedPrice} ${expectedCurrency}).`,
          paymentId: insertedMismatch[0]?.id,
          userId,
        };
      }

      const now = new Date();
      const durationDays = normalizedPlanId === 'free' ? null : 30;
      const endDate = durationDays ? new Date(now.getTime() + durationDays * 24 * 60 * 60 * 1000) : null;
      const planCredits = Math.max(0, Math.floor(Number(planRow.apiCredits || 0)));

      // Record / Update Payment as SUCCESS
      let paymentRecord: any;
      if (existingPayment) {
        const updated = await tx.update(payments)
          .set({
            planId: normalizedPlanId,
            amount: expectedPrice,
            currency: expectedCurrency,
            status: 'success',
            metadata: {
              ...(typeof existingPayment.metadata === 'object' ? existingPayment.metadata : {}),
              grantedCredits: planCredits,
              subscriptionEndDate: endDate ? endDate.toISOString() : null,
              payload,
            },
            updatedAt: now,
          })
          .where(eq(payments.id, existingPayment.id))
          .returning();
        paymentRecord = updated[0];
      } else {
        const inserted = await tx.insert(payments).values({
          userId,
          planId: normalizedPlanId,
          provider: 'moneroo',
          providerPaymentId,
          referenceId,
          amount: expectedPrice,
          currency: expectedCurrency,
          status: 'success',
          paymentType: 'subscription',
          description: `Abonnement ${planRow.name || normalizedPlanId}`,
          metadata: {
            grantedCredits: planCredits,
            subscriptionEndDate: endDate ? endDate.toISOString() : null,
            payload,
          },
          createdAt: now,
          updatedAt: now,
        }).returning();
        paymentRecord = inserted[0];
      }

      // Update user subscription
      await tx.insert(user_subscriptions).values({
        userId,
        planId: normalizedPlanId,
        status: 'active',
        startDate: now,
        endDate,
        autoRenew: true,
        updatedAt: now,
      }).onConflictDoUpdate({
        target: user_subscriptions.userId,
        set: {
          planId: normalizedPlanId,
          status: 'active',
          startDate: now,
          endDate,
          autoRenew: true,
          updatedAt: now,
        },
      });

      // Schedule post-commit atomic grant into `subscription` bucket (mirrors legacy api_credits cleanly)
      if (planCredits > 0) {
        const creditRefId = `pay_cred_${paymentRecord.id}_${providerPaymentId || referenceId}`;
        pendingWalletGrant = {
          userId,
          bucket: 'subscription',
          amount: planCredits,
          idempotencyKey: creditRefId,
          referenceId: creditRefId,
          paymentId: paymentRecord.id,
          subscriptionExpiresAt: endDate,
          metadata: {
            paymentId: paymentRecord.id,
            providerPaymentId,
            planId: normalizedPlanId,
            planName: planRow.name,
            paymentType: 'subscription',
          },
        };
      }

      // Record in usage logs
      const { period } = await getCurrentPeriod(userId, tx as any);
      await tx.insert(usage_logs).values({
        userId,
        subscriptionId: period.subscriptionId || null,
        periodId: period.id,
        resource: 'payment',
        operation: 'payment_success',
        feature: 'payment',
        quantity: 1,
        status: 'allowed',
        metadata: {
          paymentId: paymentRecord.id,
          providerPaymentId,
          planId: normalizedPlanId,
          grantedCredits: planCredits,
          amount: expectedPrice,
          currency: expectedCurrency,
        },
        createdAt: now,
      });

      return {
        success: true,
        message: 'PAYMENT_PROCESSED_SUCCESS',
        paymentId: paymentRecord.id,
        providerPaymentId,
        status: 'success',
        userId,
        planId: normalizedPlanId,
      };
    }

    // Handle payment.failed or other non-success events
    const status = event === 'payment.cancelled' ? 'cancelled' : 'failed';
    let paymentRecord: any;

    if (existingPayment) {
      const updated = await tx.update(payments)
        .set({
          status,
          metadata: { ...(typeof existingPayment.metadata === 'object' ? existingPayment.metadata : {}), payload },
          updatedAt: new Date(),
        })
        .where(eq(payments.id, existingPayment.id))
        .returning();
      paymentRecord = updated[0];
    } else {
      const inserted = await tx.insert(payments).values({
        userId,
        planId: isCreditPackPayment ? null : (normalizedPlanId || null),
        provider: 'moneroo',
        providerPaymentId: providerPaymentId || null,
        referenceId: referenceId || null,
        amount: Number.isFinite(amount) && amount >= 0 ? Math.trunc(amount) : 0,
        currency: receivedCurrency || 'XOF',
        status,
        paymentType: isCreditPackPayment ? 'credit_pack' : 'subscription',
        description: `Paiement ${status}`,
        metadata: { payload },
        createdAt: new Date(),
        updatedAt: new Date(),
      }).returning();
      paymentRecord = inserted[0];
    }

    return {
      success: true,
      message: `PAYMENT_RECORDED_${status.toUpperCase()}`,
      paymentId: paymentRecord.id,
      providerPaymentId,
      status,
      userId,
    };
  });

  // 3. Execute idempotent multi-bucket wallet grant or refund clawback outside payment tx (no nested advisory lock deadlock)
  if (pendingWalletGrant) {
    const { grantWalletCredits } = await import('../../server/services/monetization/walletService.ts');
    await grantWalletCredits(pendingWalletGrant);
  }
  if (pendingWalletClawback) {
    const { clawbackWalletCredits } = await import('../../server/services/monetization/walletService.ts');
    await clawbackWalletCredits(pendingWalletClawback);
  }

  // 4. Fire-and-forget transactional notification email strictly to DB-verified user (never on duplicate replays)
  if (txResult?.success && !txResult.alreadyProcessed && txResult.userId) {
    const isSuccessPayment = txResult.status === 'success';
    const isRefundedPayment = txResult.status === 'refunded';
    if (isSuccessPayment || isRefundedPayment) {
      const eventType = isRefundedPayment
        ? 'payment_refunded'
        : isCreditPackPayment
          ? 'credit_pack_purchased'
          : 'subscription_activated';
      const grantedMeta = pendingWalletGrant?.metadata || {};
      void import('../../server/services/email/emailService.ts')
        .then(({ sendPaymentNotificationEmailToUser }) =>
          sendPaymentNotificationEmailToUser({
            userId: txResult.userId!,
            eventType,
            planName: grantedMeta.planName || txResult.planId || undefined,
            packName: grantedMeta.packName || undefined,
            creditsAmount: pendingWalletGrant?.amount || undefined,
            amount: Number.isFinite(amount) && amount > 0 ? Math.trunc(amount) : undefined,
            currency: receivedCurrency || 'XOF',
            referenceId: txResult.paymentId ? `email_pay_${txResult.paymentId}_${eventType}` : undefined,
          })
        )
        .catch((emailErr: any) => {
          console.warn('[Payments] Transactional email notification skipped:', emailErr?.message || emailErr);
        });
    }
  }

  return txResult;
}

// Cancel active subscription cleanly without wiping history or credits
export async function cancelUserSubscription(
  userId: number,
  options?: { reason?: string; immediate?: boolean }
): Promise<{ success: boolean; subscription: any; message?: string }> {
  if (!userId || isNaN(userId)) {
    return { success: false, subscription: null, message: 'INVALID_USER_ID' };
  }

  const cancelResult = await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(${userId})`);

    const sub = await tx.select().from(user_subscriptions).where(eq(user_subscriptions.userId, userId)).limit(1).then(r => r[0]);
    if (!sub) {
      return { success: false, subscription: null, message: 'NO_ACTIVE_SUBSCRIPTION' };
    }

    const now = new Date();
    // If immediate is true, set status to cancelled; otherwise set autoRenew = false so user finishes their paid period
    const newStatus = options?.immediate ? 'cancelled' : sub.status;
    
    await tx.update(user_subscriptions)
      .set({
        autoRenew: false,
        status: newStatus,
        updatedAt: now
      })
      .where(eq(user_subscriptions.id, sub.id));

    const updatedSub = await tx.select().from(user_subscriptions).where(eq(user_subscriptions.id, sub.id)).limit(1).then(r => r[0]);

    // Record in usage_logs
    const { period } = await getCurrentPeriod(userId, tx as any);
    await tx.insert(usage_logs).values({
      userId,
      subscriptionId: sub.id,
      periodId: period.id,
      resource: 'subscription',
      operation: 'cancel_subscription',
      feature: 'subscription',
      quantity: 1,
      status: 'allowed',
      metadata: {
        reason: options?.reason || 'User requested cancellation',
        previousPlan: sub.planId,
        immediate: options?.immediate ?? false
      },
      createdAt: now
    });

    return {
      success: true,
      subscription: updatedSub,
      message: 'SUBSCRIPTION_CANCELLED_SUCCESS'
    };
  });

  if (cancelResult.success) {
    void import('../../server/services/email/emailService.ts')
      .then(({ sendPaymentNotificationEmailToUser }) =>
        sendPaymentNotificationEmailToUser({
          userId,
          eventType: 'subscription_cancelled',
          referenceId: `email_cancel_sub_${userId}_${Date.now()}`,
        })
      )
      .catch((emailErr: any) => {
        console.warn('[Payments] Cancellation email skipped:', emailErr?.message || emailErr);
      });
  }

  return cancelResult;
}

// Get payment history for authenticated user
export async function getUserPayments(userId: number, limit: number = 50, offset: number = 0) {
  if (!userId || isNaN(userId)) return [];
  return await db.select({
    id: payments.id,
    planId: payments.planId,
    provider: payments.provider,
    providerPaymentId: payments.providerPaymentId,
    referenceId: payments.referenceId,
    amount: payments.amount,
    currency: payments.currency,
    status: payments.status,
    paymentType: payments.paymentType,
    description: payments.description,
    createdAt: payments.createdAt
  })
  .from(payments)
  .where(eq(payments.userId, userId))
  .orderBy(desc(payments.createdAt))
  .limit(Math.min(100, Math.max(1, limit)))
  .offset(Math.max(0, offset));
}

// Get payments for admin overview with search & filters
export async function getAdminPayments(options?: {
  limit?: number;
  offset?: number;
  status?: string;
  search?: string;
}) {
  const limit = Math.min(100, Math.max(1, options?.limit || 50));
  const offset = Math.max(0, options?.offset || 0);

  const query = db.select({
    id: payments.id,
    userId: payments.userId,
    userEmail: users.email,
    planId: payments.planId,
    provider: payments.provider,
    providerPaymentId: payments.providerPaymentId,
    referenceId: payments.referenceId,
    amount: payments.amount,
    currency: payments.currency,
    status: payments.status,
    paymentType: payments.paymentType,
    description: payments.description,
    metadata: payments.metadata,
    createdAt: payments.createdAt,
    updatedAt: payments.updatedAt
  })
  .from(payments)
  .leftJoin(users, eq(payments.userId, users.id))
  .orderBy(desc(payments.createdAt))
  .limit(limit)
  .offset(offset);

  const list = await query;
  const totalCountRes = await db.select({ count: count() }).from(payments);
  const total = Number(totalCountRes[0]?.count || 0);

  return {
    payments: list,
    total,
    limit,
    offset
  };
}

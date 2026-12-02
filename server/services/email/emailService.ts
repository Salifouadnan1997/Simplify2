import dns from 'node:dns/promises';
import { getTurboSmtpRegion, sendEmail } from '../../../lib/sendEmail.js';
import { getUserById, isSyntheticOrGuestIdentity } from '../../../src/db/users.ts';
import { adminAuth } from '../../../src/lib/firebase-admin.ts';
import {
  hasSentEmailWithReference,
  recordEmailAuditLog,
  type EmailAuditEventType,
} from './emailAuditStore.ts';
import {
  buildAccountConfirmedTemplate,
  buildCreditPackPurchasedTemplate,
  buildEmailConfirmationTemplate,
  buildLoginAlertTemplate,
  buildLogoutNotificationTemplate,
  buildNotificationTemplate,
  buildPasswordResetTemplate,
  buildPaymentRefundedTemplate,
  buildSubscriptionActivatedTemplate,
  buildSubscriptionCancelledTemplate,
  buildWelcomeSignupTemplate,
} from './emailTemplates.ts';

export interface EmailDispatchResult {
  ok: boolean;
  skipped?: boolean;
  alreadySent?: boolean;
  reason?: string;
  providerResponse?: any;
}

const BASIC_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const loginAlertCooldownMap = new Map<number, number>();
const logoutNoticeCooldownMap = new Map<number, number>();
let rejectedTurboSmtpCredsSignature: string | null = null;

function cleanTurboSmtpEnv(raw?: string): string {
  return String(raw || '')
    .trim()
    .replace(/^['"]+|['"]+$/g, '')
    .trim();
}

function getCurrentTurboSmtpCredsSignature(): string {
  const key = cleanTurboSmtpEnv(process.env.TURBOSMTP_CONSUMER_KEY);
  const secret = cleanTurboSmtpEnv(process.env.TURBOSMTP_CONSUMER_SECRET);
  const region = getTurboSmtpRegion();
  return `${region}:${key}:${secret.length}`;
}

export function isTurboSmtpConfigured(): boolean {
  const key = cleanTurboSmtpEnv(process.env.TURBOSMTP_CONSUMER_KEY);
  const secret = cleanTurboSmtpEnv(process.env.TURBOSMTP_CONSUMER_SECRET);
  const from = cleanTurboSmtpEnv(process.env.TURBOSMTP_FROM);
  return Boolean(key && secret && from && BASIC_EMAIL_REGEX.test(from));
}

export function isDeliverableRecipientEmail(email?: string | null, uid?: string | null): boolean {
  const clean = String(email || '').trim().toLowerCase();
  if (!clean || !BASIC_EMAIL_REGEX.test(clean)) return false;
  if (clean.endsWith('@phone-simplify.app')) return false;
  if (isSyntheticOrGuestIdentity(clean, uid)) return false;
  return true;
}

export function escapeHtml(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizeSubject(value: string, maxLen = 160): string {
  return String(value || '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

async function resolveVerifiedRecipientFromDb(userId: number): Promise<{
  id: number;
  email: string;
  uid?: string | null;
} | null> {
  if (!Number.isInteger(userId) || userId <= 0) return null;
  const user = await getUserById(userId);
  if (!user || !user.email) return null;
  if (!isDeliverableRecipientEmail(user.email, user.uid)) return null;
  return {
    id: Number(user.id),
    email: String(user.email).trim().toLowerCase(),
    uid: user.uid,
  };
}

function extractProviderMessageId(data: any): string | null {
  if (!data || typeof data !== 'object') return null;
  const candidate = data.mid || data.message_id || data.id || data.data?.mid || null;
  return candidate ? String(candidate) : null;
}

function formatFrenchDateTime(date = new Date()): string {
  try {
    return date.toLocaleString('fr-FR', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'UTC',
    }) + ' UTC';
  } catch {
    return date.toISOString();
  }
}

async function dispatchTrackedEmail(params: {
  userId: number;
  recipientEmail: string;
  eventType: EmailAuditEventType;
  subject: string;
  text: string;
  html: string;
  referenceId?: string;
  enforceIdempotency?: boolean;
  metadata?: Record<string, any>;
}): Promise<EmailDispatchResult> {
  const region = getTurboSmtpRegion();

  if (!isTurboSmtpConfigured()) {
    const rawFrom = cleanTurboSmtpEnv(process.env.TURBOSMTP_FROM);
    const reason =
      rawFrom && !BASIC_EMAIL_REGEX.test(rawFrom)
        ? 'INVALID_TURBOSMTP_FROM_EMAIL'
        : 'TURBOSMTP_NOT_CONFIGURED';

    await recordEmailAuditLog({
      userId: params.userId,
      recipientEmail: params.recipientEmail,
      eventType: params.eventType,
      subject: params.subject,
      referenceId: params.referenceId,
      region,
      status: 'skipped',
      errorMessage:
        reason === 'INVALID_TURBOSMTP_FROM_EMAIL'
          ? `TURBOSMTP_FROM invalide (${rawFrom}) — adresse e-mail expéditrice complète requise.`
          : 'Variables serveur TURBOSMTP manquantes.',
      metadata: params.metadata,
    });

    return { ok: false, skipped: true, reason };
  }

  const currentCredsSig = getCurrentTurboSmtpCredsSignature();
  const isDiagnosticTest = Boolean(params.metadata?.diagnosticTest);
  if (!isDiagnosticTest && rejectedTurboSmtpCredsSignature === currentCredsSig) {
    return {
      ok: false,
      skipped: true,
      reason: 'TURBOSMTP_INVALID_CREDENTIALS',
    };
  }

  if (params.enforceIdempotency && params.referenceId) {
    const alreadySent = await hasSentEmailWithReference(params.referenceId);
    if (alreadySent) {
      return {
        ok: true,
        skipped: true,
        alreadySent: true,
        reason: 'ALREADY_SENT',
      };
    }
  }

  try {
    const providerResponse = await sendEmail({
      to: params.recipientEmail,
      subject: params.subject,
      text: params.text,
      html: params.html,
      reference_id: params.referenceId,
    });

    rejectedTurboSmtpCredsSignature = null;

    await recordEmailAuditLog({
      userId: params.userId,
      recipientEmail: params.recipientEmail,
      eventType: params.eventType,
      subject: params.subject,
      referenceId: params.referenceId,
      region,
      status: 'sent',
      providerMessageId: extractProviderMessageId(providerResponse),
      httpStatus: 200,
      metadata: params.metadata,
    });

    return { ok: true, providerResponse };
  } catch (err: any) {
    const httpStatus = typeof err?.response?.status === 'number' ? err.response.status : null;
    const errorPayload = err?.response?.data ?? err?.message ?? 'UNKNOWN_EMAIL_ERROR';
    if (httpStatus === 401) {
      rejectedTurboSmtpCredsSignature = currentCredsSig;
    }
    await recordEmailAuditLog({
      userId: params.userId,
      recipientEmail: params.recipientEmail,
      eventType: params.eventType,
      subject: params.subject,
      referenceId: params.referenceId,
      region,
      status: 'failed',
      httpStatus,
      errorMessage: errorPayload,
      metadata: params.metadata,
    });
    return {
      ok: false,
      skipped: false,
      reason: httpStatus === 401 ? 'TURBOSMTP_INVALID_CREDENTIALS' : 'TURBOSMTP_SEND_FAILED',
    };
  }
}

/**
 * 1. Dispatches the mandatory email verification code & link before workspace access.
 */
export async function sendEmailConfirmationToUser(params: {
  userId: number;
  code: string;
  confirmationUrl: string;
  expiresInMinutes: number;
}): Promise<EmailDispatchResult> {
  const recipient = await resolveVerifiedRecipientFromDb(params.userId);
  if (!recipient) {
    return { ok: false, skipped: true, reason: 'NON_DELIVERABLE_OR_UNKNOWN_USER' };
  }

  const tpl = buildEmailConfirmationTemplate({
    recipientEmail: recipient.email,
    code: params.code,
    confirmationUrl: params.confirmationUrl,
    expiresInMinutes: params.expiresInMinutes,
  });

  return dispatchTrackedEmail({
    userId: recipient.id,
    recipientEmail: recipient.email,
    eventType: 'email_confirmation',
    subject: tpl.subject,
    text: tpl.text,
    html: tpl.html,
    referenceId: `email_confirm_user_${recipient.id}_${Date.now()}`,
    enforceIdempotency: false,
    metadata: { expiresInMinutes: params.expiresInMinutes },
  });
}

/**
 * 2. Dispatches the account confirmation success email once verified.
 */
export async function sendAccountConfirmedEmailToUser(
  userId: number
): Promise<EmailDispatchResult> {
  const recipient = await resolveVerifiedRecipientFromDb(userId);
  if (!recipient) {
    return { ok: false, skipped: true, reason: 'NON_DELIVERABLE_OR_UNKNOWN_USER' };
  }

  const appUrl = String(process.env.APP_URL || '').trim() || undefined;
  const tpl = buildAccountConfirmedTemplate({
    recipientEmail: recipient.email,
    appUrl,
  });

  return dispatchTrackedEmail({
    userId: recipient.id,
    recipientEmail: recipient.email,
    eventType: 'account_confirmed',
    subject: tpl.subject,
    text: tpl.text,
    html: tpl.html,
    referenceId: `account_confirmed_user_${recipient.id}`,
    enforceIdempotency: true,
  });
}

/**
 * 3. Sends a welcome email strictly to a database-verified user (e.g., OAuth signup).
 */
export async function sendWelcomeEmailToUser(
  userId: number,
  options?: { idempotent?: boolean }
): Promise<EmailDispatchResult> {
  const recipient = await resolveVerifiedRecipientFromDb(userId);
  if (!recipient) {
    return { ok: false, skipped: true, reason: 'NON_DELIVERABLE_OR_UNKNOWN_USER' };
  }

  const appUrl = String(process.env.APP_URL || '').trim() || undefined;
  const tpl = buildWelcomeSignupTemplate({
    recipientEmail: recipient.email,
    appUrl,
  });

  const enforceIdempotency = options?.idempotent !== false;
  const referenceId = enforceIdempotency
    ? `welcome_user_${recipient.id}`
    : `welcome_manual_user_${recipient.id}_${Date.now()}`;

  return dispatchTrackedEmail({
    userId: recipient.id,
    recipientEmail: recipient.email,
    eventType: 'welcome',
    subject: tpl.subject,
    text: tpl.text,
    html: tpl.html,
    referenceId,
    enforceIdempotency,
    metadata: { manual: !enforceIdempotency },
  });
}

/**
 * 4. Sends a styled login security notification with a 5-minute per-user cooldown.
 */
export async function sendLoginAlertEmailToUser(params: {
  userId: number;
  deviceLabel?: string;
}): Promise<EmailDispatchResult> {
  const now = Date.now();
  const lastSent = loginAlertCooldownMap.get(params.userId) || 0;
  if (now - lastSent < 5 * 60 * 1000) {
    return { ok: true, skipped: true, reason: 'COOLDOWN_ACTIVE' };
  }

  const recipient = await resolveVerifiedRecipientFromDb(params.userId);
  if (!recipient) {
    return { ok: false, skipped: true, reason: 'NON_DELIVERABLE_OR_UNKNOWN_USER' };
  }

  loginAlertCooldownMap.set(params.userId, now);
  const appUrl = String(process.env.APP_URL || '').trim() || undefined;
  const tpl = buildLoginAlertTemplate({
    recipientEmail: recipient.email,
    timestampLabel: formatFrenchDateTime(),
    deviceLabel: params.deviceLabel,
    appUrl,
  });

  return dispatchTrackedEmail({
    userId: recipient.id,
    recipientEmail: recipient.email,
    eventType: 'login_alert',
    subject: tpl.subject,
    text: tpl.text,
    html: tpl.html,
    referenceId: `login_alert_user_${recipient.id}_${now}`,
    enforceIdempotency: false,
    metadata: { deviceLabel: params.deviceLabel || null },
  });
}

/**
 * 5. Sends a styled logout confirmation notification with a 30-second cooldown.
 */
export async function sendLogoutNotificationEmailToUser(
  userId: number
): Promise<EmailDispatchResult> {
  const now = Date.now();
  const lastSent = logoutNoticeCooldownMap.get(userId) || 0;
  if (now - lastSent < 30 * 1000) {
    return { ok: true, skipped: true, reason: 'COOLDOWN_ACTIVE' };
  }

  const recipient = await resolveVerifiedRecipientFromDb(userId);
  if (!recipient) {
    return { ok: false, skipped: true, reason: 'NON_DELIVERABLE_OR_UNKNOWN_USER' };
  }

  logoutNoticeCooldownMap.set(userId, now);
  const appUrl = String(process.env.APP_URL || '').trim() || undefined;
  const tpl = buildLogoutNotificationTemplate({
    recipientEmail: recipient.email,
    timestampLabel: formatFrenchDateTime(),
    appUrl,
  });

  return dispatchTrackedEmail({
    userId: recipient.id,
    recipientEmail: recipient.email,
    eventType: 'logout_notification',
    subject: tpl.subject,
    text: tpl.text,
    html: tpl.html,
    referenceId: `logout_notice_user_${recipient.id}_${now}`,
    enforceIdempotency: false,
  });
}

/**
 * 6. Generates an official Firebase password reset link for an authenticated DB user
 * and dispatches it via turboSMTP to their verified database email.
 */
export async function sendPasswordResetEmailForUser(userId: number): Promise<EmailDispatchResult> {
  const recipient = await resolveVerifiedRecipientFromDb(userId);
  if (!recipient) {
    return { ok: false, skipped: true, reason: 'NON_DELIVERABLE_OR_UNKNOWN_USER' };
  }

  const appUrl = String(process.env.APP_URL || '').trim();
  const actionCodeSettings =
    appUrl && /^https?:\/\//i.test(appUrl) ? { url: appUrl, handleCodeInApp: false } : undefined;

  let resetLink = '';
  try {
    resetLink = actionCodeSettings
      ? await adminAuth.generatePasswordResetLink(recipient.email, actionCodeSettings)
      : await adminAuth.generatePasswordResetLink(recipient.email);
  } catch (err: any) {
    console.error('[Email] Firebase generatePasswordResetLink error:', err?.code || err?.message || err);
    await recordEmailAuditLog({
      userId: recipient.id,
      recipientEmail: recipient.email,
      eventType: 'password_reset',
      subject: 'Réinitialisation de votre mot de passe Simplify',
      region: getTurboSmtpRegion(),
      status: 'failed',
      errorMessage: err?.code || err?.message || 'PASSWORD_RESET_LINK_UNAVAILABLE',
    });
    return { ok: false, skipped: false, reason: 'PASSWORD_RESET_LINK_UNAVAILABLE' };
  }

  const tpl = buildPasswordResetTemplate({ resetLink });

  return dispatchTrackedEmail({
    userId: recipient.id,
    recipientEmail: recipient.email,
    eventType: 'password_reset',
    subject: tpl.subject,
    text: tpl.text,
    html: tpl.html,
    referenceId: `pwd_reset_user_${recipient.id}_${Date.now()}`,
    enforceIdempotency: false,
  });
}

/**
 * 7. Sends a styled notification email strictly to a database-verified user by userId.
 */
export async function sendNotificationEmailToUser(params: {
  userId: number;
  subject: string;
  message: string;
  referenceId?: string;
  eventType?: EmailAuditEventType;
  enforceIdempotency?: boolean;
  metadata?: Record<string, any>;
}): Promise<EmailDispatchResult> {
  const recipient = await resolveVerifiedRecipientFromDb(params.userId);
  if (!recipient) {
    return { ok: false, skipped: true, reason: 'NON_DELIVERABLE_OR_UNKNOWN_USER' };
  }

  const cleanSubject = sanitizeSubject(params.subject, 160);
  const cleanMessage = String(params.message || '').trim().slice(0, 4000);
  if (!cleanSubject || !cleanMessage) {
    return { ok: false, skipped: true, reason: 'INVALID_NOTIFICATION_CONTENT' };
  }

  const tpl = buildNotificationTemplate({
    subject: cleanSubject,
    message: cleanMessage,
  });

  return dispatchTrackedEmail({
    userId: recipient.id,
    recipientEmail: recipient.email,
    eventType: params.eventType || 'notification',
    subject: tpl.subject,
    text: tpl.text,
    html: tpl.html,
    referenceId: params.referenceId || `notif_user_${recipient.id}_${Date.now()}`,
    enforceIdempotency: Boolean(params.enforceIdempotency && params.referenceId),
    metadata: params.metadata,
  });
}

/**
 * 8. Dispatches styled transactional billing/subscription notifications strictly to the DB-verified user email
 * with automatic idempotency when a deterministic `referenceId` is provided.
 */
export async function sendPaymentNotificationEmailToUser(params: {
  userId: number;
  eventType:
    | 'subscription_activated'
    | 'credit_pack_purchased'
    | 'payment_refunded'
    | 'subscription_cancelled';
  planName?: string;
  packName?: string;
  creditsAmount?: number;
  amount?: number;
  currency?: string;
  referenceId?: string;
}): Promise<EmailDispatchResult> {
  const recipient = await resolveVerifiedRecipientFromDb(params.userId);
  if (!recipient) {
    return { ok: false, skipped: true, reason: 'NON_DELIVERABLE_OR_UNKNOWN_USER' };
  }

  const amountLabel =
    typeof params.amount === 'number' && params.amount > 0
      ? `${params.amount.toLocaleString('fr-FR')} ${params.currency || 'XOF'}`
      : undefined;
  const appUrl = String(process.env.APP_URL || '').trim() || undefined;

  let tpl;
  switch (params.eventType) {
    case 'subscription_activated':
      tpl = buildSubscriptionActivatedTemplate({
        planName: params.planName,
        creditsAmount: params.creditsAmount,
        amountLabel,
        appUrl,
      });
      break;
    case 'credit_pack_purchased':
      tpl = buildCreditPackPurchasedTemplate({
        packName: params.packName,
        creditsAmount: params.creditsAmount,
        amountLabel,
        appUrl,
      });
      break;
    case 'payment_refunded':
      tpl = buildPaymentRefundedTemplate({ amountLabel });
      break;
    case 'subscription_cancelled':
      tpl = buildSubscriptionCancelledTemplate();
      break;
  }

  return dispatchTrackedEmail({
    userId: recipient.id,
    recipientEmail: recipient.email,
    eventType: params.eventType,
    subject: tpl.subject,
    text: tpl.text,
    html: tpl.html,
    referenceId: params.referenceId || `${params.eventType}_user_${recipient.id}_${Date.now()}`,
    enforceIdempotency: Boolean(params.referenceId),
    metadata: {
      planName: params.planName || null,
      packName: params.packName || null,
      creditsAmount: params.creditsAmount || null,
      amount: params.amount || null,
      currency: params.currency || null,
    },
  });
}

const VALID_HOSTNAME_REGEX =
  /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;

export interface SenderDomainDnsCheckResult {
  domain: string | null;
  dkimHost: string | null;
  expectedDkimTarget: string;
  dkimVerified: boolean;
  cnameRecords: string[];
  dkimTxtPresent: boolean;
  spfPresent: boolean;
  checkedAt: string;
  error?: string;
}

export function getTurboSmtpConfigurationSummary() {
  const hasConsumerKey = Boolean(String(process.env.TURBOSMTP_CONSUMER_KEY || '').trim());
  const hasConsumerSecret = Boolean(String(process.env.TURBOSMTP_CONSUMER_SECRET || '').trim());
  const rawFrom = String(process.env.TURBOSMTP_FROM || '').trim().toLowerCase();
  const fromValidEmail = Boolean(rawFrom && BASIC_EMAIL_REGEX.test(rawFrom));
  const fromDomain = fromValidEmail ? rawFrom.split('@')[1] || null : null;

  return {
    configured: hasConsumerKey && hasConsumerSecret && fromValidEmail,
    hasConsumerKey,
    hasConsumerSecret,
    hasFrom: Boolean(rawFrom),
    fromValidEmail,
    fromEmail: rawFrom || null,
    fromDomain,
    region: getTurboSmtpRegion(),
  };
}

function withDnsTimeout<T>(promise: Promise<T>, timeoutMs = 2500): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error('DNS_TIMEOUT')), timeoutMs)
    ),
  ]);
}

/**
 * Verifies live DNS propagation for turboSMTP DKIM (`turbo-smtp._domainkey.<domain>` -> `pro.turbo-smtp.com`)
 * and SPF (`v=spf1`) without exposing credentials or executing shell commands.
 */
export async function verifySenderDomainDns(
  domainOverride?: string | null
): Promise<SenderDomainDnsCheckResult> {
  const summary = getTurboSmtpConfigurationSummary();
  const candidate = String(domainOverride || summary.fromDomain || '')
    .trim()
    .toLowerCase()
    .replace(/^@/, '')
    .replace(/\.$/, '');

  if (!candidate) {
    return {
      domain: null,
      dkimHost: null,
      expectedDkimTarget: 'pro.turbo-smtp.com',
      dkimVerified: false,
      cnameRecords: [],
      dkimTxtPresent: false,
      spfPresent: false,
      checkedAt: new Date().toISOString(),
      error: 'MISSING_SENDER_DOMAIN',
    };
  }

  if (!VALID_HOSTNAME_REGEX.test(candidate)) {
    return {
      domain: null,
      dkimHost: null,
      expectedDkimTarget: 'pro.turbo-smtp.com',
      dkimVerified: false,
      cnameRecords: [],
      dkimTxtPresent: false,
      spfPresent: false,
      checkedAt: new Date().toISOString(),
      error: 'INVALID_DOMAIN_FORMAT',
    };
  }

  const dkimHost = `turbo-smtp._domainkey.${candidate}`;

  const [cnameRes, dkimTxtRes, spfTxtRes] = await Promise.all([
    withDnsTimeout(dns.resolveCname(dkimHost)).catch(() => [] as string[]),
    withDnsTimeout(dns.resolveTxt(dkimHost)).catch(() => [] as string[][]),
    withDnsTimeout(dns.resolveTxt(candidate)).catch(() => [] as string[][]),
  ]);

  const cnameRecords = cnameRes.map((c) => String(c || '').trim().toLowerCase().replace(/\.$/, ''));
  const dkimTxtJoined = dkimTxtRes.map((parts) => parts.join('').trim());
  const dkimTxtPresent = dkimTxtJoined.some((txt) => /v=dkim1|p=/i.test(txt));
  const dkimVerified =
    cnameRecords.some((target) => target === 'pro.turbo-smtp.com') || dkimTxtPresent;

  const spfJoined = spfTxtRes.map((parts) => parts.join('').trim().toLowerCase());
  const spfPresent = spfJoined.some(
    (txt) => txt.startsWith('v=spf1') && (txt.includes('turbo-smtp') || txt.includes('spf'))
  );

  return {
    domain: candidate,
    dkimHost,
    expectedDkimTarget: 'pro.turbo-smtp.com',
    dkimVerified,
    cnameRecords,
    dkimTxtPresent,
    spfPresent,
    checkedAt: new Date().toISOString(),
  };
}

/**
 * Sends a diagnostic verification email strictly to the authenticated admin's DB-verified email.
 */
export async function sendAdminTestEmail(adminUserId: number): Promise<EmailDispatchResult> {
  const region = getTurboSmtpRegion();
  return sendNotificationEmailToUser({
    userId: adminUserId,
    subject: 'Test de livraison turboSMTP — Simplify',
    message: [
      'Bonjour,',
      '',
      `Ceci est un e-mail de test envoyé depuis l'administration Simplify via turboSMTP (région : ${region}).`,
      'Si vous recevez ce message, la configuration serveur et la délivrabilité fonctionnent correctement.',
    ].join('\n'),
    referenceId: `admin_test_${adminUserId}_${Date.now()}`,
    eventType: 'notification',
    metadata: { diagnosticTest: true },
  });
}

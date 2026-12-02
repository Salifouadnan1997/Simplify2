/**
 * Simplify Global Administration — Transactional Email Dispatch for Administrative Collaborator Invites
 *
 * Reuses the server's honest transactional email configuration (RESEND_API_KEY or EMAIL_WEBHOOK_URL).
 * Never fakes delivery: reports exact status ('sent' | 'failed' | 'unconfigured') while keeping
 * the copyable /admin-invite?token=... fallback link operational at all times.
 */

import { safeFetchWithRedirectGuard } from '../security/ssrfGuard.ts';

export interface AdminInviteEmailDeliveryResult {
  status: 'sent' | 'failed' | 'unconfigured';
  providerName: string;
  providerMessageId: string | null;
  errorMessage: string | null;
}

export async function dispatchAdminCollaboratorInviteEmail(params: {
  toEmail: string;
  fullName: string;
  rolePreset: string;
  inviteUrl: string;
  invitedByEmail: string;
  inviteExpiresAt?: string | null;
}): Promise<AdminInviteEmailDeliveryResult> {
  const to = String(params.toEmail || '').trim().toLowerCase();
  if (!to || !to.includes('@')) {
    return {
      status: 'failed',
      providerName: 'Validation',
      providerMessageId: null,
      errorMessage: 'Adresse e-mail du collaborateur invalide.',
    };
  }

  const expiryText = params.inviteExpiresAt
    ? new Date(params.inviteExpiresAt).toLocaleString('fr-FR', {
        dateStyle: 'medium',
        timeStyle: 'short',
      })
    : '7 jours';

  const subject = 'Invitation administrateur collaborateur — Simplify';
  const textBody = [
    `Bonjour ${params.fullName || 'Collaborateur'},`,
    '',
    `Vous avez été invité par ${params.invitedByEmail || "l'administrateur principal"} à rejoindre la console d'administration Simplify en tant que collaborateur administratif (profil : ${params.rolePreset}).`,
    '',
    'Pour activer vos permissions dédiées, ouvrez le lien sécurisé ci-dessous et connectez-vous avec votre compte Simplify correspondant exactement à cette adresse e-mail :',
    params.inviteUrl,
    '',
    `Validité du lien : jusqu'au ${expiryText}.`,
    '',
    "Si vous n'êtes pas à l'origine de cette invitation, vous pouvez ignorer cet e-mail.",
  ].join('\n');

  const htmlBody = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #0f172a; max-width: 560px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 16px;">
      <h2 style="margin: 0 0 12px; font-size: 18px; color: #1e1b4b;">🛡️ Invitation collaborateur — Simplify</h2>
      <p style="font-size: 14px; line-height: 1.6; margin: 0 0 12px;">
        Bonjour <strong>${escapeHtml(params.fullName || 'Collaborateur')}</strong>,
      </p>
      <p style="font-size: 14px; line-height: 1.6; margin: 0 0 16px;">
        <strong>${escapeHtml(params.invitedByEmail || "L'administrateur principal")}</strong> vous invite à accéder à la console d'administration <strong>Simplify</strong> avec le profil <code>${escapeHtml(params.rolePreset)}</code>.
      </p>
      <p style="margin: 20px 0;">
        <a href="${escapeHtml(params.inviteUrl)}" style="display: inline-block; background: #4f46e5; color: #ffffff; text-decoration: none; font-weight: 700; font-size: 14px; padding: 12px 20px; border-radius: 10px;">
          Accepter l'invitation
        </a>
      </p>
      <p style="font-size: 12px; color: #475569; line-height: 1.5; margin: 0 0 8px;">
        Connectez-vous avec le compte correspondant exactement à <strong>${escapeHtml(to)}</strong>.
      </p>
      <p style="font-size: 12px; color: #64748b; word-break: break-all; margin: 0 0 12px;">
        Lien direct : ${escapeHtml(params.inviteUrl)}
      </p>
      <p style="font-size: 11px; color: #94a3b8; margin: 0;">
        Expiration : ${escapeHtml(expiryText)}
      </p>
    </div>
  `.trim();

  const resendKey = process.env.RESEND_API_KEY?.trim();
  if (resendKey) {
    try {
      const fromEmail = process.env.EMAIL_FROM?.trim() || 'Simplify Admin <noreply@simplify.app>';
      const resp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [to],
          subject,
          text: textBody,
          html: htmlBody,
        }),
      });
      const data: any = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        return {
          status: 'failed',
          providerName: 'Resend API',
          providerMessageId: null,
          errorMessage: data?.message || `Erreur HTTP ${resp.status}`,
        };
      }
      return {
        status: 'sent',
        providerName: 'Resend API',
        providerMessageId: data?.id || null,
        errorMessage: null,
      };
    } catch (err: any) {
      return {
        status: 'failed',
        providerName: 'Resend API',
        providerMessageId: null,
        errorMessage: err?.message || "Échec d'envoi via Resend API.",
      };
    }
  }

  const webhookUrl = process.env.EMAIL_WEBHOOK_URL?.trim();
  if (webhookUrl) {
    try {
      const resp = await safeFetchWithRedirectGuard(
        webhookUrl,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            type: 'admin_collaborator_invite',
            toEmail: to,
            subject,
            textBody,
            htmlBody,
            inviteUrl: params.inviteUrl,
            fullName: params.fullName,
            rolePreset: params.rolePreset,
            inviteExpiresAt: params.inviteExpiresAt || null,
          }),
        },
        { maxRedirects: 0, timeoutMs: 8000 }
      );
      if (!resp.ok) {
        return {
          status: 'failed',
          providerName: 'Webhook Email',
          providerMessageId: null,
          errorMessage: `Erreur webhook HTTP ${resp.status}`,
        };
      }
      return {
        status: 'sent',
        providerName: 'Webhook Email',
        providerMessageId: `wh_${Date.now()}`,
        errorMessage: null,
      };
    } catch (err: any) {
      return {
        status: 'failed',
        providerName: 'Webhook Email',
        providerMessageId: null,
        errorMessage: err?.message || 'Erreur réseau webhook e-mail.',
      };
    }
  }

  return {
    status: 'unconfigured',
    providerName: 'Non configuré',
    providerMessageId: null,
    errorMessage:
      "Aucun fournisseur d'envoi e-mail automatique (RESEND_API_KEY ou EMAIL_WEBHOOK_URL) n'est configuré. Partagez le lien sécurisé manuellement.",
  };
}

function escapeHtml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

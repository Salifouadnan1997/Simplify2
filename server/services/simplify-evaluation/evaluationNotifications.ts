/**
 * Simplify Évaluation — Email & WhatsApp Business Notification Adapter
 *
 * Strictly honest delivery tracking:
 * - Never fakes WhatsApp delivery with clickable `wa.me` links as automatic sending.
 * - Enforces candidate WhatsApp opt-in before attempting delivery.
 * - Reports exact provider configuration status (`sent`, `failed`, `unconfigured`) without blocking exam flows.
 */

import { safeFetchWithRedirectGuard } from '../security/ssrfGuard.ts';

export interface NotificationChannelAvailability {
  emailConfigured: boolean;
  emailProviderName: string;
  whatsappConfigured: boolean;
  whatsappProviderName: string;
}

export function getNotificationChannelsAvailability(): NotificationChannelAvailability {
  const hasEmailWebhook = Boolean(process.env.EMAIL_WEBHOOK_URL?.trim());
  const hasResend = Boolean(process.env.RESEND_API_KEY?.trim());
  const hasWhatsappCloud = Boolean(
    process.env.WHATSAPP_CLOUD_API_TOKEN?.trim() &&
      process.env.WHATSAPP_PHONE_NUMBER_ID?.trim()
  );
  const hasWhatsappWebhook = Boolean(process.env.WHATSAPP_ADMIN_WEBHOOK_URL?.trim());

  return {
    emailConfigured: hasEmailWebhook || hasResend,
    emailProviderName: hasResend
      ? 'Resend API'
      : hasEmailWebhook
      ? 'Webhook SMTP/Email'
      : 'Non configuré',
    whatsappConfigured: hasWhatsappCloud || hasWhatsappWebhook,
    whatsappProviderName: hasWhatsappCloud
      ? 'WhatsApp Business Cloud API'
      : hasWhatsappWebhook
      ? 'WhatsApp Webhook'
      : 'Non configuré',
  };
}

export interface SendNotificationOutput {
  status: 'sent' | 'failed' | 'unconfigured';
  providerName: string;
  providerMessageId: string | null;
  errorMessage: string | null;
}

export async function dispatchEvaluationEmailNotification(params: {
  toEmail: string;
  subject: string;
  messageBody: string;
  resultLink: string;
  attachmentPdfBase64?: string;
  attachmentFilename?: string;
}): Promise<SendNotificationOutput> {
  const to = String(params.toEmail || '').trim();
  if (!to || !to.includes('@')) {
    return {
      status: 'failed',
      providerName: 'Validation',
      providerMessageId: null,
      errorMessage: 'Adresse e-mail du candidat invalide ou absente.',
    };
  }

  const resendKey = process.env.RESEND_API_KEY?.trim();
  if (resendKey) {
    try {
      const fromEmail = process.env.EMAIL_FROM?.trim() || 'Simplify Évaluation <noreply@simplify.app>';
      const payload: any = {
        from: fromEmail,
        to: [to],
        subject: params.subject,
        text: `${params.messageBody}\n\nConsulter le relevé : ${params.resultLink}`,
      };
      if (params.attachmentPdfBase64) {
        payload.attachments = [
          {
            filename: params.attachmentFilename || 'releve-notes.pdf',
            content: params.attachmentPdfBase64,
          },
        ];
      }
      const resp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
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
        errorMessage: err?.message || "Échec de l'envoi e-mail.",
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
          body: JSON.stringify(params),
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
      "Aucun fournisseur d'envoi e-mail automatique (RESEND_API_KEY ou EMAIL_WEBHOOK_URL) n'est configuré sur le serveur.",
  };
}

export async function dispatchEvaluationWhatsAppNotification(params: {
  toPhone: string;
  hasOptIn: boolean;
  messageBody: string;
}): Promise<SendNotificationOutput> {
  if (!params.hasOptIn) {
    return {
      status: 'failed',
      providerName: 'Consentement requis',
      providerMessageId: null,
      errorMessage: "Le candidat n'a pas donné son consentement explicite (opt-in WhatsApp).",
    };
  }

  const normalizedPhone = String(params.toPhone || '').replace(/[^0-9]/g, '');
  if (normalizedPhone.length < 8) {
    return {
      status: 'failed',
      providerName: 'Validation',
      providerMessageId: null,
      errorMessage: 'Numéro WhatsApp du candidat invalide ou absent.',
    };
  }

  const token = process.env.WHATSAPP_CLOUD_API_TOKEN?.trim();
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();

  if (token && phoneNumberId) {
    try {
      const resp = await fetch(
        `https://graph.facebook.com/v19.0/${encodeURIComponent(phoneNumberId)}/messages`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            to: normalizedPhone,
            type: 'text',
            text: { body: params.messageBody },
          }),
        }
      );
      const data: any = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        return {
          status: 'failed',
          providerName: 'WhatsApp Business Cloud API',
          providerMessageId: null,
          errorMessage: data?.error?.message || `Erreur WhatsApp HTTP ${resp.status}`,
        };
      }
      return {
        status: 'sent',
        providerName: 'WhatsApp Business Cloud API',
        providerMessageId: data?.messages?.[0]?.id || null,
        errorMessage: null,
      };
    } catch (err: any) {
      return {
        status: 'failed',
        providerName: 'WhatsApp Business Cloud API',
        providerMessageId: null,
        errorMessage: err?.message || 'Erreur réseau WhatsApp Cloud API.',
      };
    }
  }

  const webhookUrl = process.env.WHATSAPP_ADMIN_WEBHOOK_URL?.trim();
  if (webhookUrl) {
    try {
      const resp = await safeFetchWithRedirectGuard(
        webhookUrl,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            to: normalizedPhone,
            messageBody: params.messageBody,
            channel: 'whatsapp_evaluation_result',
          }),
        },
        { maxRedirects: 0, timeoutMs: 8000 }
      );
      if (!resp.ok) {
        return {
          status: 'failed',
          providerName: 'WhatsApp Webhook',
          providerMessageId: null,
          errorMessage: `Erreur webhook HTTP ${resp.status}`,
        };
      }
      return {
        status: 'sent',
        providerName: 'WhatsApp Webhook',
        providerMessageId: `wa_wh_${Date.now()}`,
        errorMessage: null,
      };
    } catch (err: any) {
      return {
        status: 'failed',
        providerName: 'WhatsApp Webhook',
        providerMessageId: null,
        errorMessage: err?.message || 'Erreur webhook WhatsApp.',
      };
    }
  }

  return {
    status: 'unconfigured',
    providerName: 'Non configuré',
    providerMessageId: null,
    errorMessage:
      "WhatsApp Business API (WHATSAPP_CLOUD_API_TOKEN / WHATSAPP_PHONE_NUMBER_ID) n'est pas configuré sur le serveur.",
  };
}

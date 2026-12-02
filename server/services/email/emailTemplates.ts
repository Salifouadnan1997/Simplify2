function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface RenderedEmailTemplate {
  subject: string;
  text: string;
  html: string;
}

type AccentTone = 'indigo' | 'emerald' | 'slate' | 'amber' | 'violet';

const ACCENT_PALETTE: Record<
  AccentTone,
  { badgeBg: string; badgeText: string; headerBg: string; ctaBg: string; border: string }
> = {
  indigo: {
    badgeBg: '#eef2ff',
    badgeText: '#3730a3',
    headerBg: '#1e1b4b',
    ctaBg: '#4f46e5',
    border: '#c7d2fe',
  },
  emerald: {
    badgeBg: '#ecfdf5',
    badgeText: '#065f46',
    headerBg: '#064e3b',
    ctaBg: '#059669',
    border: '#a7f3d0',
  },
  slate: {
    badgeBg: '#f1f5f9',
    badgeText: '#334155',
    headerBg: '#0f172a',
    ctaBg: '#1e293b',
    border: '#cbd5e1',
  },
  amber: {
    badgeBg: '#fffbeb',
    badgeText: '#92400e',
    headerBg: '#78350f',
    ctaBg: '#d97706',
    border: '#fde68a',
  },
  violet: {
    badgeBg: '#f5f3ff',
    badgeText: '#5b21b6',
    headerBg: '#4c1d95',
    ctaBg: '#7c3aed',
    border: '#ddd6fe',
  },
};

function renderEmailShell(params: {
  tone: AccentTone;
  badgeEmoji: string;
  badgeLabel: string;
  title: string;
  subtitle?: string;
  bodyHtml: string;
  highlightCardHtml?: string;
  ctaLabel?: string;
  ctaUrl?: string;
  securityNote?: string;
}): string {
  const palette = ACCENT_PALETTE[params.tone];
  const safeCtaUrl =
    params.ctaUrl && /^https?:\/\//i.test(params.ctaUrl) ? escapeHtml(params.ctaUrl) : '';

  const ctaSection =
    safeCtaUrl && params.ctaLabel
      ? `<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:24px 0 8px;">
          <tr>
            <td align="center" bgcolor="${palette.ctaBg}" style="border-radius:10px;">
              <a href="${safeCtaUrl}" target="_blank" style="display:inline-block;padding:13px 26px;font-family:Arial,Helvetica,sans-serif;font-size:14px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:10px;">${escapeHtml(params.ctaLabel)}</a>
            </td>
          </tr>
        </table>`
      : '';

  const securityHtml = params.securityNote
    ? `<div style="margin-top:22px;padding:12px 14px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;font-size:12px;line-height:1.5;color:#475569;">
         🛡️ ${escapeHtml(params.securityNote)}
       </div>`
    : '';

  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(params.title)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f1f5f9;font-family:Arial,Helvetica,sans-serif;color:#1e293b;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f1f5f9;padding:28px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:600px;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;box-shadow:0 6px 24px rgba(15,23,42,0.06);">
          <tr>
            <td style="background-color:${palette.headerBg};padding:24px 28px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td style="font-size:18px;font-weight:800;color:#ffffff;letter-spacing:-0.3px;">
                    ✨ Simplify
                  </td>
                  <td align="right">
                    <span style="display:inline-block;padding:4px 10px;background-color:${palette.badgeBg};color:${palette.badgeText};border-radius:999px;font-size:11px;font-weight:700;">
                      ${escapeHtml(params.badgeEmoji)} ${escapeHtml(params.badgeLabel)}
                    </span>
                  </td>
                </tr>
                <tr>
                  <td colspan="2" style="padding-top:14px;">
                    <h1 style="margin:0;font-size:22px;line-height:1.3;font-weight:800;color:#ffffff;">
                      ${escapeHtml(params.title)}
                    </h1>
                    ${
                      params.subtitle
                        ? `<p style="margin:6px 0 0;font-size:13px;line-height:1.5;color:#cbd5e1;">${escapeHtml(params.subtitle)}</p>`
                        : ''
                    }
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:28px;">
              ${params.bodyHtml}
              ${params.highlightCardHtml || ''}
              ${ctaSection}
              ${securityHtml}
              <hr style="border:none;border-top:1px solid #e2e8f0;margin:26px 0 16px;" />
              <p style="margin:0;font-size:12px;line-height:1.6;color:#64748b;">
                Simplify — Votre suite bureautique et documentaire.<br />
                Cet e-mail transactionnel a été envoyé automatiquement suite à une action sur votre compte.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function renderSummaryRow(label: string, value: string): string {
  return `<tr>
    <td style="padding:7px 0;font-size:13px;color:#64748b;border-bottom:1px solid #f1f5f9;">${escapeHtml(label)}</td>
    <td align="right" style="padding:7px 0;font-size:13px;font-weight:700;color:#0f172a;border-bottom:1px solid #f1f5f9;">${escapeHtml(value)}</td>
  </tr>`;
}

/**
 * 1. E-mail de confirmation d'adresse à l'inscription (code 6 chiffres + bouton de validation)
 */
export function buildEmailConfirmationTemplate(params: {
  recipientEmail: string;
  code: string;
  confirmationUrl: string;
  expiresInMinutes: number;
}): RenderedEmailTemplate {
  const subject = 'Confirmez votre adresse e-mail pour activer votre compte Simplify';
  const text = [
    'Bonjour,',
    '',
    'Merci pour votre inscription sur Simplify !',
    'Avant d’accéder à votre espace, veuillez confirmer votre adresse e-mail.',
    '',
    `Votre code de confirmation : ${params.code}`,
    `Ou ouvrez directement ce lien : ${params.confirmationUrl}`,
    '',
    `Ce code et ce lien expirent dans ${params.expiresInMinutes} minutes.`,
    '',
    "Si vous n'avez pas créé de compte sur Simplify, vous pouvez ignorer cet e-mail.",
  ].join('\n');

  const bodyHtml = `
    <p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#334155;">Bonjour,</p>
    <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#334155;">
      Merci pour votre inscription avec l'adresse <strong>${escapeHtml(params.recipientEmail)}</strong>.
      Pour sécuriser votre compte et débloquer l'accès à votre espace Simplify, veuillez confirmer votre adresse e-mail.
    </p>
  `;

  const highlightCardHtml = `
    <div style="margin:18px 0;padding:18px;background:#eef2ff;border:1px solid #c7d2fe;border-radius:12px;text-align:center;">
      <p style="margin:0 0 6px;font-size:11px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:#4338ca;">
        Code de confirmation à saisir
      </p>
      <p style="margin:0;font-size:32px;font-weight:800;letter-spacing:8px;color:#1e1b4b;font-family:'Courier New',monospace;">
        ${escapeHtml(params.code)}
      </p>
      <p style="margin:8px 0 0;font-size:12px;color:#4f46e5;">
        Valable pendant ${params.expiresInMinutes} minutes
      </p>
    </div>
  `;

  return {
    subject,
    text,
    html: renderEmailShell({
      tone: 'indigo',
      badgeEmoji: '📩',
      badgeLabel: 'Confirmation requise',
      title: 'Confirmez votre adresse e-mail',
      subtitle: 'Une dernière étape avant d’accéder à votre espace Simplify.',
      bodyHtml,
      highlightCardHtml,
      ctaLabel: '✅ Confirmer mon adresse e-mail',
      ctaUrl: params.confirmationUrl,
      securityNote: "Si vous n'êtes pas à l'origine de cette inscription, ne cliquez pas sur le lien et ignorez ce message.",
    }),
  };
}

/**
 * 2. Message de confirmation après validation de l'adresse e-mail
 */
export function buildAccountConfirmedTemplate(params: {
  recipientEmail: string;
  appUrl?: string;
}): RenderedEmailTemplate {
  const subject = 'Compte confirmé — Bienvenue dans votre espace Simplify';
  const text = [
    'Bonjour,',
    '',
    `Votre adresse e-mail (${params.recipientEmail}) a bien été confirmée !`,
    'Votre compte Simplify est maintenant actif et vos 25 crédits IA de bienvenue sont disponibles.',
    params.appUrl ? `\nAccéder à votre espace : ${params.appUrl}` : '',
    '',
    "Excellente utilisation sur Simplify.",
  ]
    .filter(Boolean)
    .join('\n');

  const bodyHtml = `
    <p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#334155;">Bonjour,</p>
    <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#334155;">
      Félicitations ! Votre adresse <strong>${escapeHtml(params.recipientEmail)}</strong> est désormais confirmée.
      Votre espace de travail complet et vos <strong>25 crédits IA de bienvenue</strong> sont immédiatement accessibles.
    </p>
  `;

  const highlightCardHtml = `
    <div style="margin:16px 0;padding:16px;background:#ecfdf5;border:1px solid #a7f3d0;border-radius:12px;">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
        ${renderSummaryRow('Statut du compte', '✅ Vérifié et actif')}
        ${renderSummaryRow('Bonus de bienvenue', '🎁 25 crédits IA offerts')}
        ${renderSummaryRow('Outils locaux & bureautique', '✨ Accès illimité gratuit')}
      </table>
    </div>
  `;

  return {
    subject,
    text,
    html: renderEmailShell({
      tone: 'emerald',
      badgeEmoji: '✅',
      badgeLabel: 'E-mail confirmé',
      title: 'Votre compte est activé !',
      subtitle: 'Vous pouvez dès maintenant créer, éditer et publier vos documents.',
      bodyHtml,
      highlightCardHtml,
      ctaLabel: params.appUrl ? '🚀 Accéder à Simplify' : undefined,
      ctaUrl: params.appUrl,
    }),
  };
}

/**
 * 3. E-mail d'inscription / bienvenue (ex. Google OAuth ou bienvenue directe)
 */
export function buildWelcomeSignupTemplate(params: {
  recipientEmail: string;
  appUrl?: string;
}): RenderedEmailTemplate {
  const subject = 'Bienvenue sur Simplify — Votre inscription est enregistrée';
  const text = [
    'Bonjour,',
    '',
    `Merci pour votre inscription sur Simplify avec ${params.recipientEmail}.`,
    'Votre espace personnel est prêt avec tous vos outils bureautiques gratuits ainsi que 25 crédits IA de bienvenue.',
    params.appUrl ? `\nOuvrir Simplify : ${params.appUrl}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const bodyHtml = `
    <p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#334155;">Bonjour,</p>
    <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#334155;">
      Merci pour votre <strong>inscription sur Simplify</strong> ! Votre compte est prêt pour centraliser vos documents, formulaires, analyses Excel et traductions multilingues.
    </p>
  `;

  const highlightCardHtml = `
    <div style="margin:16px 0;padding:16px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
        ${renderSummaryRow('Compte associé', params.recipientEmail)}
        ${renderSummaryRow('Offre de départ', 'Gratuit + 25 crédits IA')}
      </table>
    </div>
  `;

  return {
    subject,
    text,
    html: renderEmailShell({
      tone: 'indigo',
      badgeEmoji: '🎉',
      badgeLabel: 'Nouvelle inscription',
      title: 'Bienvenue sur Simplify',
      subtitle: 'Votre environnement de travail est configuré.',
      bodyHtml,
      highlightCardHtml,
      ctaLabel: params.appUrl ? '✨ Découvrir mon espace' : undefined,
      ctaUrl: params.appUrl,
    }),
  };
}

/**
 * 4. E-mail de connexion (alerte de sécurité à chaque ouverture de session)
 */
export function buildLoginAlertTemplate(params: {
  recipientEmail: string;
  timestampLabel: string;
  deviceLabel?: string;
  appUrl?: string;
}): RenderedEmailTemplate {
  const subject = 'Nouvelle connexion détectée sur votre compte Simplify';
  const text = [
    'Bonjour,',
    '',
    `Une connexion à votre compte Simplify (${params.recipientEmail}) vient d'avoir lieu.`,
    `Date et heure : ${params.timestampLabel}`,
    params.deviceLabel ? `Appareil / Navigateur : ${params.deviceLabel}` : '',
    '',
    "S'il s'agit bien de vous, aucune action n'est requise.",
    "Si vous ne reconnaissez pas cette activité, changez immédiatement votre mot de passe.",
  ]
    .filter(Boolean)
    .join('\n');

  const bodyHtml = `
    <p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#334155;">Bonjour,</p>
    <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#334155;">
      Nous vous informons qu'une connexion vient d'être effectuée sur votre compte Simplify.
    </p>
  `;

  const highlightCardHtml = `
    <div style="margin:16px 0;padding:16px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:12px;">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
        ${renderSummaryRow('Compte', params.recipientEmail)}
        ${renderSummaryRow('Date et heure', params.timestampLabel)}
        ${renderSummaryRow('Appareil / Client', params.deviceLabel || 'Navigateur Web')}
      </table>
    </div>
  `;

  return {
    subject,
    text,
    html: renderEmailShell({
      tone: 'slate',
      badgeEmoji: '🔐',
      badgeLabel: 'Connexion',
      title: 'Nouvelle connexion à votre compte',
      subtitle: 'Notification automatique de sécurité Simplify.',
      bodyHtml,
      highlightCardHtml,
      ctaLabel: params.appUrl ? 'Ouvrir Simplify' : undefined,
      ctaUrl: params.appUrl,
      securityNote: "Si vous n'êtes pas à l'origine de cette connexion, réinitialisez votre mot de passe sans attendre.",
    }),
  };
}

/**
 * 5. E-mail de déconnexion (confirmation de fermeture de session)
 */
export function buildLogoutNotificationTemplate(params: {
  recipientEmail: string;
  timestampLabel: string;
  appUrl?: string;
}): RenderedEmailTemplate {
  const subject = 'Déconnexion confirmée de votre session Simplify';
  const text = [
    'Bonjour,',
    '',
    `Votre session sur Simplify (${params.recipientEmail}) a été fermée proprement le ${params.timestampLabel}.`,
    'Vos données locales temporaires ont été nettoyées et votre espace reste protégé.',
    '',
    'À très bientôt sur Simplify.',
  ].join('\n');

  const bodyHtml = `
    <p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#334155;">Bonjour,</p>
    <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#334155;">
      Votre déconnexion de <strong>Simplify</strong> a bien été enregistrée et votre session locale a été sécurisée.
    </p>
  `;

  const highlightCardHtml = `
    <div style="margin:16px 0;padding:16px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:12px;">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
        ${renderSummaryRow('Compte concerné', params.recipientEmail)}
        ${renderSummaryRow('Session fermée le', params.timestampLabel)}
        ${renderSummaryRow('État', '🔒 Déconnecté en toute sécurité')}
      </table>
    </div>
  `;

  return {
    subject,
    text,
    html: renderEmailShell({
      tone: 'slate',
      badgeEmoji: '👋',
      badgeLabel: 'Déconnexion',
      title: 'Session fermée avec succès',
      subtitle: 'Vos documents synchronisés restent protégés dans votre espace.',
      bodyHtml,
      highlightCardHtml,
      ctaLabel: params.appUrl ? 'Se reconnecter à Simplify' : undefined,
      ctaUrl: params.appUrl,
    }),
  };
}

/**
 * 6. E-mail de réinitialisation de mot de passe
 */
export function buildPasswordResetTemplate(params: {
  resetLink: string;
}): RenderedEmailTemplate {
  const subject = 'Réinitialisation de votre mot de passe Simplify';
  const text = [
    'Bonjour,',
    '',
    'Une demande de réinitialisation de mot de passe a été initiée pour votre compte Simplify.',
    `Ouvrez ce lien sécurisé pour définir un nouveau mot de passe : ${params.resetLink}`,
    '',
    "Si vous n'êtes pas à l'origine de cette demande, ignorez simplement cet e-mail.",
  ].join('\n');

  const bodyHtml = `
    <p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#334155;">Bonjour,</p>
    <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#334155;">
      Vous avez demandé la réinitialisation du mot de passe de votre compte Simplify. Cliquez sur le bouton ci-dessous pour en choisir un nouveau.
    </p>
  `;

  return {
    subject,
    text,
    html: renderEmailShell({
      tone: 'violet',
      badgeEmoji: '🔑',
      badgeLabel: 'Sécurité',
      title: 'Réinitialisez votre mot de passe',
      subtitle: 'Lien personnel et à usage unique.',
      bodyHtml,
      ctaLabel: '🔑 Définir un nouveau mot de passe',
      ctaUrl: params.resetLink,
      securityNote: "Ce lien expire automatiquement après utilisation. Ne le partagez avec personne.",
    }),
  };
}

/**
 * 7. Message après activation d'abonnement
 */
export function buildSubscriptionActivatedTemplate(params: {
  planName?: string;
  creditsAmount?: number;
  amountLabel?: string;
  appUrl?: string;
}): RenderedEmailTemplate {
  const planTitle = params.planName || 'Simplify';
  const subject = `Abonnement ${planTitle} activé — Merci de votre confiance`;
  const text = [
    'Bonjour,',
    '',
    `Votre abonnement ${planTitle} est désormais actif${params.amountLabel ? ` (${params.amountLabel})` : ''}.`,
    params.creditsAmount
      ? `${params.creditsAmount} crédits mensuels ont été ajoutés à votre portefeuille.`
      : '',
    '',
    "Profitez pleinement de toutes les fonctionnalités de votre offre.",
  ]
    .filter(Boolean)
    .join('\n');

  const bodyHtml = `
    <p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#334155;">Bonjour,</p>
    <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#334155;">
      Votre paiement a été validé ! Votre abonnement <strong>${escapeHtml(planTitle)}</strong> est activé et prêt à l'emploi.
    </p>
  `;

  const highlightCardHtml = `
    <div style="margin:16px 0;padding:16px;background:#ecfdf5;border:1px solid #a7f3d0;border-radius:12px;">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
        ${renderSummaryRow('Offre activée', planTitle)}
        ${params.amountLabel ? renderSummaryRow('Montant réglé', params.amountLabel) : ''}
        ${params.creditsAmount ? renderSummaryRow('Crédits ajoutés', `+${params.creditsAmount} crédits IA`) : ''}
        ${renderSummaryRow('Statut', '✅ Actif')}
      </table>
    </div>
  `;

  return {
    subject,
    text,
    html: renderEmailShell({
      tone: 'emerald',
      badgeEmoji: '💎',
      badgeLabel: 'Abonnement actif',
      title: `Bienvenue dans l'offre ${planTitle}`,
      subtitle: 'Vos nouveaux quotas et crédits sont immédiatement disponibles.',
      bodyHtml,
      highlightCardHtml,
      ctaLabel: params.appUrl ? '🚀 Utiliser mon abonnement' : undefined,
      ctaUrl: params.appUrl,
    }),
  };
}

/**
 * 8. Confirmation d'achat d'un pack de crédits PAYG
 */
export function buildCreditPackPurchasedTemplate(params: {
  packName?: string;
  creditsAmount?: number;
  amountLabel?: string;
  appUrl?: string;
}): RenderedEmailTemplate {
  const packTitle = params.packName || 'Crédits IA';
  const subject = `Pack ${packTitle} crédité sur votre portefeuille Simplify`;
  const text = [
    'Bonjour,',
    '',
    `Votre achat du pack ${packTitle}${params.amountLabel ? ` (${params.amountLabel})` : ''} a été confirmé.`,
    params.creditsAmount
      ? `${params.creditsAmount} crédits permanents ont été ajoutés à votre portefeuille.`
      : '',
  ]
    .filter(Boolean)
    .join('\n');

  const bodyHtml = `
    <p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#334155;">Bonjour,</p>
    <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#334155;">
      Votre recharge <strong>${escapeHtml(packTitle)}</strong> est confirmée. Vos crédits achetés n'expirent pas et restent cumulables avec votre offre actuelle.
    </p>
  `;

  const highlightCardHtml = `
    <div style="margin:16px 0;padding:16px;background:#ecfdf5;border:1px solid #a7f3d0;border-radius:12px;">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
        ${renderSummaryRow('Pack acheté', packTitle)}
        ${params.amountLabel ? renderSummaryRow('Montant réglé', params.amountLabel) : ''}
        ${params.creditsAmount ? renderSummaryRow('Crédits ajoutés', `+${params.creditsAmount} crédits permanents`) : ''}
      </table>
    </div>
  `;

  return {
    subject,
    text,
    html: renderEmailShell({
      tone: 'emerald',
      badgeEmoji: '⚡',
      badgeLabel: 'Crédits ajoutés',
      title: 'Votre portefeuille a été rechargé',
      subtitle: 'Crédits disponibles sans date d’expiration.',
      bodyHtml,
      highlightCardHtml,
      ctaLabel: params.appUrl ? 'Ouvrir Simplify' : undefined,
      ctaUrl: params.appUrl,
    }),
  };
}

/**
 * 9. Confirmation de remboursement
 */
export function buildPaymentRefundedTemplate(params: {
  amountLabel?: string;
}): RenderedEmailTemplate {
  const subject = 'Confirmation de remboursement — Simplify';
  const text = [
    'Bonjour,',
    '',
    `Votre remboursement${params.amountLabel ? ` de ${params.amountLabel}` : ''} a bien été traité.`,
    'Votre solde de crédits et votre statut d’abonnement ont été mis à jour en conséquence.',
  ].join('\n');

  const bodyHtml = `
    <p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#334155;">Bonjour,</p>
    <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#334155;">
      Nous confirmons le traitement de votre remboursement${params.amountLabel ? ` d'un montant de <strong>${escapeHtml(params.amountLabel)}</strong>` : ''}.
      Votre portefeuille de crédits a été ajusté automatiquement.
    </p>
  `;

  return {
    subject,
    text,
    html: renderEmailShell({
      tone: 'amber',
      badgeEmoji: '↩️',
      badgeLabel: 'Remboursement',
      title: 'Remboursement enregistré',
      subtitle: 'Le crédit sur votre moyen de paiement suit les délais bancaires ou opérateur.',
      bodyHtml,
    }),
  };
}

/**
 * 10. Confirmation d'annulation d'abonnement
 */
export function buildSubscriptionCancelledTemplate(): RenderedEmailTemplate {
  const subject = "Confirmation d'annulation de renouvellement — Simplify";
  const text = [
    'Bonjour,',
    '',
    'Votre demande d’annulation de renouvellement automatique a bien été prise en compte.',
    'Vos crédits achetés permanents et l’historique de vos documents restent intégralement conservés.',
  ].join('\n');

  const bodyHtml = `
    <p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#334155;">Bonjour,</p>
    <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#334155;">
      Votre renouvellement automatique d'abonnement a bien été désactivé. Aucun prélèvement futur ne sera effectué pour cette souscription.
    </p>
    <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#475569;">
      Vos documents, vos outils gratuits et vos éventuels packs de crédits achetés restent accessibles à tout moment.
    </p>
  `;

  return {
    subject,
    text,
    html: renderEmailShell({
      tone: 'slate',
      badgeEmoji: '📋',
      badgeLabel: 'Abonnement',
      title: 'Renouvellement annulé',
      subtitle: 'Vous pouvez réactiver une offre quand vous le souhaitez.',
      bodyHtml,
    }),
  };
}

/**
 * 11. Notification générale / administrative stylée
 */
export function buildNotificationTemplate(params: {
  subject: string;
  message: string;
}): RenderedEmailTemplate {
  const paragraphsHtml = String(params.message || '')
    .trim()
    .split(/\n{2,}/)
    .map(
      (block) =>
        `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#334155;">${escapeHtml(block.trim()).replace(/\n/g, '<br />')}</p>`
    )
    .filter(Boolean)
    .join('');

  return {
    subject: params.subject,
    text: params.message,
    html: renderEmailShell({
      tone: 'indigo',
      badgeEmoji: '🔔',
      badgeLabel: 'Notification',
      title: params.subject,
      bodyHtml: paragraphsHtml,
    }),
  };
}

import i18n from './index';

/**
 * Formatters and localized presentation helpers for Simplify.
 * The backend PostgreSQL schema is the single source of truth for all business IDs.
 * These helpers provide pure UI translation and locale-aware formatting across fr, en, es, pt, ar.
 */

export interface TranslationFunction {
  (key: string, options?: any): string;
}

const INTL_LOCALE_MAP: Record<string, string> = {
  fr: 'fr-FR',
  en: 'en-US',
  es: 'es-ES',
  pt: 'pt-PT',
  ar: 'ar-SA-u-nu-latn',
};

const STORAGE_UNITS_MAP: Record<string, { kb: string; mb: string; gb: string }> = {
  fr: { kb: 'Ko', mb: 'Mo', gb: 'Go' },
  en: { kb: 'KB', mb: 'MB', gb: 'GB' },
  es: { kb: 'KB', mb: 'MB', gb: 'GB' },
  pt: { kb: 'KB', mb: 'MB', gb: 'GB' },
  ar: { kb: 'ك.ب', mb: 'م.ب', gb: 'ج.ب' },
};

const warnedMissingKeys = new Set<string>();

function resolveLang(lang?: string): string {
  const raw = (lang || i18n.language || 'en').split(/[-_]/)[0].trim().toLowerCase();
  return INTL_LOCALE_MAP[raw] ? raw : 'en';
}

export function getIntlLocale(lang?: string): string {
  return INTL_LOCALE_MAP[resolveLang(lang)] || 'en-US';
}

function translateKey(key: string, t?: TranslationFunction, lang?: string): string {
  if (typeof t === 'function') {
    const res = t(key);
    if (res && res !== key) return res;
  }
  const lng = resolveLang(lang);
  const res = i18n.t(key, { lng });
  return res;
}

function warnMissingKey(key: string, rawValue: string) {
  const signature = `${key}:${rawValue}`;
  if (!warnedMissingKeys.has(signature)) {
    warnedMissingKeys.add(signature);
    console.warn(`[i18n] Missing translation key "${key}" for raw identifier "${rawValue}"`);
  }
}

/**
 * Converts a technical slug (e.g. "unlimited_documents", "pending_review")
 * into a readable fallback string ("Unlimited documents", "Pending review").
 */
export function humanizeIdentifier(raw: string): string {
  const cleaned = raw
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1).toLowerCase();
}

function normalizeIdentifier(raw?: string | null): string {
  return (raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function looksLikeTechnicalId(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (trimmed.includes('_')) return true;
  if (!trimmed.includes(' ') && /^[a-z0-9-]+$/.test(trimmed)) return true;
  return false;
}

function resolveSlugWithFallback(
  namespace: string,
  raw: string | null | undefined,
  aliases: Record<string, string>,
  fallbackKey: string | null,
  t?: TranslationFunction,
  lang?: string
): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) {
    return fallbackKey ? translateKey(fallbackKey, t, lang) : '';
  }

  const normalized = normalizeIdentifier(trimmed);
  const canonical = aliases[normalized] || normalized;
  const key = `${namespace}.${canonical}`;
  const translated = translateKey(key, t, lang);
  if (translated && translated !== key) {
    return translated;
  }

  if (looksLikeTechnicalId(trimmed)) {
    warnMissingKey(key, trimmed);
    return humanizeIdentifier(trimmed);
  }

  return trimmed;
}

/**
 * Returns translated display plan name based on internal plan ID.
 * @param planId 'free' | 'pro' | 'business' | 'plan_free' etc.
 */
export function getPlanName(planId?: string | null, t?: TranslationFunction, lang?: string): string {
  const normalized = String(planId || '').trim().toLowerCase();
  if (normalized === 'essentiel' || normalized === 'essential' || normalized === 'plan_essentiel') {
    return 'Essentiel';
  }
  if (normalized === 'education' || normalized === 'éducation' || normalized === 'plan_education' || normalized === 'edu') {
    return 'Éducation';
  }
  const aliases: Record<string, string> = {
    free: 'free',
    plan_free: 'free',
    gratuit: 'free',
    standard: 'free',
    pro: 'pro',
    plan_pro: 'pro',
    professionnel: 'pro',
    professional: 'pro',
    business: 'business',
    plan_business: 'business',
    enterprise: 'business',
    entreprise: 'business',
  };
  return resolveSlugWithFallback('plans', planId, aliases, 'plans.unknown', t, lang);
}

/**
 * Returns short plan name (e.g. "Gratuit" / "Free", "Essentiel", "Pro", "Business", "Éducation")
 */
export function getShortPlanName(planId?: string | null, t?: TranslationFunction, lang?: string): string {
  const normalized = String(planId || '').trim().toLowerCase();
  if (normalized === 'essentiel' || normalized === 'essential' || normalized === 'plan_essentiel') {
    return 'Essentiel';
  }
  if (normalized === 'education' || normalized === 'éducation' || normalized === 'plan_education' || normalized === 'edu') {
    return 'Éducation';
  }
  const aliases: Record<string, string> = {
    free: 'freeShort',
    plan_free: 'freeShort',
    gratuit: 'freeShort',
    standard: 'freeShort',
    pro: 'proShort',
    plan_pro: 'proShort',
    professionnel: 'proShort',
    professional: 'proShort',
    business: 'businessShort',
    plan_business: 'businessShort',
    enterprise: 'businessShort',
    entreprise: 'businessShort',
  };
  return resolveSlugWithFallback('plans', planId, aliases, 'plans.freeShort', t, lang);
}

/**
 * Returns localized plan feature label for pricing cards.
 * Never renders a raw technical slug like "unlimited_documents".
 */
export function getPlanFeatureLabel(feature?: string | null, t?: TranslationFunction, lang?: string): string {
  const trimmed = (feature || '').trim();
  if (!trimmed) return '';
  const aliases: Record<string, string> = {
    unlimited_documents: 'unlimited_documents',
    documents_illimites: 'unlimited_documents',
    no_watermark: 'no_watermark',
    sans_filigrane: 'no_watermark',
    sans_filigrane_simplify: 'no_watermark',
    garantie_sans_filigrane: 'no_watermark',
    ocr_handwriting: 'ocr_handwriting',
    multipage_signature: 'multipage_signature',
    signature_electronique_multi_pages: 'multipage_signature',
    ai_assistant: 'ai_assistant',
    '3d_flipbooks': '3d_flipbooks',
    priority_support: 'priority_support',
    support_prioritaire: 'priority_support',
    basic_editor: 'basic_editor',
    pdf_export_watermark: 'pdf_export_watermark',
    filigrane_simplify: 'pdf_export_watermark',
    standard_templates: 'standard_templates',
    unlimited_flipbooks: 'unlimited_flipbooks',
    unlimited_exports: 'unlimited_exports',
    hd_exports: 'hd_exports',
    custom_exports: 'custom_exports',
    exportations_personnalisees: 'custom_exports',
    electronic_signature: 'electronic_signature',
    signatures_electroniques: 'electronic_signature',
    cloud_storage: 'cloud_storage',
    team_collaboration: 'team_collaboration',
    dedicated_support: 'dedicated_support',
    support_dedie_24_7: 'dedicated_support',
    support_prioritaire_24_7: 'priority_support',
    all_pro_features: 'all_pro_features',
    toutes_les_options_pro: 'all_pro_features',
    tout_du_plan_pro: 'all_pro_features',
    auto_index: 'auto_index',
    custom_branding: 'custom_branding',
    ai_credits: 'ai_credits',
    voice_dictation: 'voice_dictation',
    advanced_ai: 'advanced_ai',
  };
  return resolveSlugWithFallback('pricing.features', trimmed, aliases, null, t, lang);
}

/**
 * Returns localized subscription/payment/document/moderation status label.
 */
export function getStatusLabel(status?: string | null, isExpired = false, t?: TranslationFunction, lang?: string): string {
  const effective = isExpired ? 'expired' : (status || 'active');
  const aliases: Record<string, string> = {
    canceled: 'cancelled',
    pending_review: 'pending_review',
    in_review: 'in_review',
    documents_requested: 'documents_requested',
    in_progress: 'in_progress',
    past_due: 'past_due',
  };
  return resolveSlugWithFallback('status', effective, aliases, 'status.pending', t, lang);
}

/**
 * Returns localized user/participant role label.
 */
export function getRoleLabel(role?: string | null, t?: TranslationFunction, lang?: string): string {
  const aliases: Record<string, string> = {
    administrator: 'admin',
    administrateur: 'admin',
    utilisateur: 'user',
    member: 'user',
    membre: 'user',
    standard_user: 'standard',
    moderator: 'moderator',
    moderateur: 'moderator',
    owner: 'owner',
    proprietaire: 'owner',
  };
  return resolveSlugWithFallback('roles', role, aliases, 'roles.standard', t, lang);
}

/**
 * Returns localized resource quota label.
 */
export function getResourceLabel(resource?: string | null, t?: TranslationFunction | string, lang?: string): string {
  const explicitLang = typeof t === 'string' ? t : lang;
  const fn = typeof t === 'function' ? t : undefined;
  const aliases: Record<string, string> = {
    ai: 'ai_generations',
    assistant: 'ai_generations',
    storage_mb: 'storage',
  };
  return resolveSlugWithFallback('resources', resource, aliases, null, fn, explicitLang);
}

/**
 * Returns localized document type label.
 */
export function getDocumentTypeLabel(docType?: string | null, t?: TranslationFunction, lang?: string): string {
  const aliases: Record<string, string> = {
    doc: 'document',
    document: 'document',
    document_professionnel: 'document',
    document_officiel: 'document',
    visuel: 'visual',
    visual: 'visual',
    visuel_vierge: 'visual',
    pdf: 'pdf',
    document_pdf: 'pdf',
    contrat: 'contract',
    contract: 'contract',
    facture: 'invoice',
    invoice: 'invoice',
    lettre: 'letter',
    letter: 'letter',
    rapport: 'report',
    report: 'report',
    dossier: 'dossier',
    dossier_administratif: 'administrative_dossier',
    administrative_dossier: 'administrative_dossier',
    dossier_multi_pages: 'multipage_dossier',
    multipage_dossier: 'multipage_dossier',
    note: 'note',
    certificat: 'certificate',
    certificate: 'certificate',
    cv: 'cv',
    resume: 'cv',
    formulaire: 'form',
    form: 'form',
    tableur: 'spreadsheet',
    spreadsheet: 'spreadsheet',
    excel: 'spreadsheet',
    presentation: 'presentation',
    modele: 'template',
    template: 'template',
    autre: 'other',
    other: 'other',
  };
  return resolveSlugWithFallback('docTypes', docType, aliases, 'docTypes.document', t, lang);
}

/**
 * Returns localized usage/ledger operation label.
 */
export function getOperationLabel(operation?: string | null, t?: TranslationFunction, lang?: string): string {
  const aliases: Record<string, string> = {
    create_document: 'document_create',
    export_document: 'document_export',
    export_pdf: 'pdf_export',
    download_pdf: 'pdf_download',
    analyze_pdf: 'pdf_analysis',
    ocr: 'ocr_scan',
    scan_ocr: 'ocr_scan',
    transcribe: 'audio_transcribe',
    audio: 'audio_transcribe',
    tts: 'tts_generate',
    ai_generation: 'ai_generate',
    chat: 'ai_chat',
    summarize: 'ai_summarize',
    correct: 'ai_correct',
    translate: 'ai_translate',
    cover: 'cover_generate',
    flipbook: 'flipbook_share',
    signature: 'signature_apply',
  };
  return resolveSlugWithFallback('operations', operation, aliases, null, t, lang);
}

/**
 * Returns localized payment type label.
 */
export function getPaymentTypeLabel(paymentType?: string | null, t?: TranslationFunction, lang?: string): string {
  const aliases: Record<string, string> = {
    sub: 'subscription',
    abonnement: 'subscription',
    credit_pack: 'credits',
    topup: 'credits',
    one_shot: 'one_time',
    onetime: 'one_time',
    momo: 'mobile_money',
  };
  return resolveSlugWithFallback('paymentTypes', paymentType, aliases, 'paymentTypes.subscription', t, lang);
}

/**
 * Returns localized visibility label.
 */
export function getVisibilityLabel(visibility?: string | null, t?: TranslationFunction, lang?: string): string {
  const aliases: Record<string, string> = {
    publique: 'public',
    prive: 'private',
    privee: 'private',
    org: 'organization',
  };
  return resolveSlugWithFallback('visibility', visibility, aliases, 'visibility.private', t, lang);
}

/**
 * Returns localized block / template category label.
 */
export function getCategoryLabel(category?: string | null, t?: TranslationFunction, lang?: string): string {
  const aliases: Record<string, string> = {
    en_tete: 'header',
    header: 'header',
    pied_de_page: 'footer',
    footer: 'footer',
    tableau: 'table',
    table: 'table',
    texte: 'text',
    text: 'text',
    autre: 'other',
    other: 'other',
  };
  return resolveSlugWithFallback('categories', category, aliases, 'categories.other', t, lang);
}

/**
 * Returns localized graphic element type label.
 */
export function getElementTypeLabel(elementType?: string | null, t?: TranslationFunction, lang?: string): string {
  const aliases: Record<string, string> = {
    texte: 'text',
    forme: 'shape',
    tableau: 'table',
  };
  return resolveSlugWithFallback('elementTypes', elementType, aliases, 'elementTypes.element', t, lang);
}

/**
 * Returns localized backend error message for quota and subscription errors.
 */
export function getErrorMessage(errorCode?: string | null, t?: TranslationFunction, lang?: string): string {
  const code = (errorCode || '').trim();
  if (!code) return translateKey('errors.genericError', t, lang);
  const key = `monetizationErrors.${code}`;
  const translated = translateKey(key, t, lang);
  if (translated && translated !== key) {
    return translated;
  }
  if (looksLikeTechnicalId(code) || /^[A-Z0-9_]+$/.test(code)) {
    warnMissingKey(key, code);
    return humanizeIdentifier(code);
  }
  return code;
}

export const getMonetizationErrorMessage = getErrorMessage;

/**
 * Formats a number using browser Intl API for the active locale.
 * Enforces Latin digits (0-9) for Arabic via numberingSystem: 'latn'.
 */
export function formatNumber(value: number, lang?: string, options?: Intl.NumberFormatOptions): string {
  const currentLang = resolveLang(lang);
  const intlLocale = getIntlLocale(currentLang);
  const resolvedOptions: Intl.NumberFormatOptions =
    currentLang === 'ar' ? { numberingSystem: 'latn', ...options } : { ...options };
  try {
    return new Intl.NumberFormat(intlLocale, resolvedOptions).format(value);
  } catch {
    return value.toLocaleString(intlLocale);
  }
}

/**
 * Formats a monetary amount according to locale and currency.
 * Keeps PostgreSQL currency (e.g. XOF) untouched while displaying:
 * FR: 5 000 FCFA
 * EN/ES/PT/AR: formatted number (Latin digits 0-9) + XOF (or currency symbol for other ISO currencies)
 */
export function formatCurrency(amount: number, currency = 'XOF', lang?: string): string {
  const currentLang = resolveLang(lang);
  const intlLocale = getIntlLocale(currentLang);
  const normalizedCurrency = (currency || 'XOF').toUpperCase();

  if (normalizedCurrency === 'XOF') {
    const formatted = formatNumber(amount, currentLang);
    return currentLang === 'fr' ? `${formatted} FCFA` : `${formatted} XOF`;
  }

  const currencyOptions: Intl.NumberFormatOptions = {
    style: 'currency',
    currency: normalizedCurrency,
    ...(currentLang === 'ar' ? { numberingSystem: 'latn' } : {}),
  };

  try {
    return new Intl.NumberFormat(intlLocale, currencyOptions).format(amount);
  } catch {
    return `${formatNumber(amount, currentLang)} ${normalizedCurrency}`;
  }
}

/**
 * Formats a date using browser Intl API.
 * Enforces Latin digits (0-9) for Arabic via numberingSystem: 'latn'.
 */
export function formatDate(
  date: string | Date | number | null | undefined,
  lang?: string,
  options?: Intl.DateTimeFormatOptions
): string {
  if (!date) return '-';
  const currentLang = resolveLang(lang);
  const intlLocale = getIntlLocale(currentLang);
  const d = typeof date === 'string' || typeof date === 'number' ? new Date(date) : date;

  if (isNaN(d.getTime())) return String(date);

  const defaultOptions: Intl.DateTimeFormatOptions = options || {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  };

  const resolvedOptions: Intl.DateTimeFormatOptions =
    currentLang === 'ar' ? { numberingSystem: 'latn', ...defaultOptions } : defaultOptions;

  try {
    return new Intl.DateTimeFormat(intlLocale, resolvedOptions).format(d);
  } catch {
    return d.toLocaleDateString(intlLocale);
  }
}

/**
 * Formats a date and time using browser Intl API.
 */
export function formatDateTime(
  date: string | Date | number | null | undefined,
  lang?: string,
  options?: Intl.DateTimeFormatOptions
): string {
  return formatDate(
    date,
    lang,
    options || {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }
  );
}

/**
 * Formats storage size in MB to localized string (Ko/Mo/Go vs KB/MB/GB vs Arabic units).
 */
export function formatStorage(mb: number, lang?: string): string {
  const currentLang = resolveLang(lang);
  const units = STORAGE_UNITS_MAP[currentLang] || STORAGE_UNITS_MAP.en;

  if (mb < 1) {
    const kb = Math.round(mb * 1024);
    return `${formatNumber(kb, currentLang)} ${units.kb}`;
  }
  if (mb >= 1024) {
    const gb = mb / 1024;
    return `${formatNumber(gb, currentLang, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} ${units.gb}`;
  }
  return `${formatNumber(mb, currentLang, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} ${units.mb}`;
}

/**
 * Formats a time (HH:mm or HH:mm:ss) using browser Intl API.
 * Enforces Latin digits (0-9) for Arabic via numberingSystem: 'latn'.
 */
export function formatTime(
  date: string | Date | number | null | undefined,
  lang?: string,
  options?: Intl.DateTimeFormatOptions
): string {
  if (date === null || date === undefined || date === '') return '-';
  const currentLang = resolveLang(lang);
  const intlLocale = getIntlLocale(currentLang);
  const d = typeof date === 'string' || typeof date === 'number' ? new Date(date) : date;

  if (isNaN(d.getTime())) return String(date);

  const defaultOptions: Intl.DateTimeFormatOptions = options || {
    hour: '2-digit',
    minute: '2-digit',
  };

  const resolvedOptions: Intl.DateTimeFormatOptions =
    currentLang === 'ar' ? { numberingSystem: 'latn', ...defaultOptions } : defaultOptions;

  try {
    return new Intl.DateTimeFormat(intlLocale, resolvedOptions).format(d);
  } catch {
    return d.toLocaleTimeString(intlLocale);
  }
}

const displayNamesCache = new Map<string, Intl.DisplayNames>();

function getLanguageDisplayNamesInstance(uiLang?: string): Intl.DisplayNames | null {
  const currentLang = resolveLang(uiLang);
  const cached = displayNamesCache.get(currentLang);
  if (cached) return cached;
  try {
    if (typeof Intl !== 'undefined' && typeof Intl.DisplayNames === 'function') {
      const instance = new Intl.DisplayNames([getIntlLocale(currentLang)], { type: 'language' });
      displayNamesCache.set(currentLang, instance);
      return instance;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Returns the localized display name of a language code (e.g. 'fr', 'en', 'es', 'ar', 'zh-CN')
 * rendered in the active UI language via Intl.DisplayNames.
 * Completely independent from the conversation/translation language selection.
 */
export function getLanguageDisplayName(
  langCode?: string | null,
  uiLang?: string
): string {
  const clean = (langCode || '').trim().replace(/_/g, '-');
  if (!clean) return '';

  const lowerPrimary = clean.split('-')[0].toLowerCase();
  if (lowerPrimary === 'ha') return 'Haoussa (Hausa)';
  if (lowerPrimary === 'yo') return 'Yoruba (Yorùbá)';
  if (lowerPrimary === 'ak' || lowerPrimary === 'tw' || lowerPrimary === 'twi') return 'Twi / Akan (Ghana)';
  if (lowerPrimary === 'wo') return 'Wolof (Sénégal)';
  if (lowerPrimary === 'ee') return 'Éwé (Eʋegbe)';
  if (lowerPrimary === 'fon') return 'Fon (Fɔngbe)';
  if (lowerPrimary === 'am') return 'Amharique (አማርኛ)';
  if (lowerPrimary === 'rw') return 'Kinyarwanda';
  if (lowerPrimary === 'rn') return 'Kirundi';
  if (lowerPrimary === 'om') return 'Oromo (Afaan Oromoo)';
  if (lowerPrimary === 'ti') return 'Tigrigna (ትግርኛ)';
  if (lowerPrimary === 'mg') return 'Malgache (Malagasy)';
  if (lowerPrimary === 'af') return 'Afrikaans';

  const dn = getLanguageDisplayNamesInstance(uiLang);
  if (dn) {
    try {
      const resolved = dn.of(clean);
      if (resolved && resolved.toLowerCase() !== clean.toLowerCase()) {
        return resolved.charAt(0).toUpperCase() + resolved.slice(1);
      }
    } catch {
      // Try primary subtag if full tag fails (e.g. non-standard subtag)
      const primary = clean.split('-')[0];
      if (primary && primary !== clean) {
        try {
          const resolvedPrimary = dn.of(primary);
          if (resolvedPrimary && resolvedPrimary.toLowerCase() !== primary.toLowerCase()) {
            return resolvedPrimary.charAt(0).toUpperCase() + resolvedPrimary.slice(1);
          }
        } catch {}
      }
    }
  }

  return clean.toUpperCase();
}


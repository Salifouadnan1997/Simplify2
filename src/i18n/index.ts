import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import { fr } from "./locales/fr";
import { en } from "./locales/en";
import { es } from "./locales/es";
import { pt } from "./locales/pt";
import { ar } from "./locales/ar";

export const SUPPORTED_LANGUAGES = [
  { code: "fr", name: "Français", flag: "🇫🇷", dir: "ltr" },
  { code: "en", name: "English", flag: "🇬🇧", dir: "ltr" },
  { code: "es", name: "Español", flag: "🇪🇸", dir: "ltr" },
  { code: "pt", name: "Português", flag: "🇵🇹", dir: "ltr" },
  { code: "ar", name: "العربية", flag: "🇸🇦", dir: "rtl" }
] as const;

export type LanguageCode = "fr" | "en" | "es" | "pt" | "ar";

export const STORAGE_LANG_KEY = "simplify_language";

export const FALLBACK_LANGUAGE: LanguageCode = "en";

const SUPPORTED_CODE_SET = new Set<string>(SUPPORTED_LANGUAGES.map((l) => l.code));

export function isSupportedLanguage(lang?: string | null): lang is LanguageCode {
  return Boolean(lang && SUPPORTED_CODE_SET.has(lang));
}

export function normalizeLanguageCode(lang?: string | null): LanguageCode | null {
  if (!lang || typeof lang !== "string") return null;
  const normalized = lang.split(/[-_]/)[0].trim().toLowerCase();
  return isSupportedLanguage(normalized) ? normalized : null;
}

export function getSavedManualLanguage(storedLangOverride?: string | null): LanguageCode | null {
  try {
    const stored =
      storedLangOverride !== undefined
        ? storedLangOverride
        : typeof localStorage !== "undefined"
          ? localStorage.getItem(STORAGE_LANG_KEY)
          : null;
    return normalizeLanguageCode(stored);
  } catch (e) {
    console.warn("Language storage check warning:", e);
    return null;
  }
}

export function saveManualLanguage(code: LanguageCode): void {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(STORAGE_LANG_KEY, code);
    }
  } catch (e) {
    console.warn("Language storage save warning:", e);
  }
}

/**
 * Detects browser preferred language:
 * 1. Iterates over navigator.languages
 * 2. Checks navigator.language
 * 3. Handles region-insensitive tags (e.g. fr-FR, fr-BJ, fr-BE, en-US, en-GB)
 * 4. Falls back to 'en' for unsupported languages (e.g. de-DE -> en)
 */
export function detectBrowserLanguage(
  languagesOverride?: readonly string[],
  singleLanguageOverride?: string
): LanguageCode {
  try {
    const langs =
      languagesOverride !== undefined
        ? languagesOverride
        : typeof navigator !== "undefined"
          ? navigator.languages
          : undefined;

    if (Array.isArray(langs) && langs.length > 0) {
      for (const lang of langs) {
        const normalized = normalizeLanguageCode(lang);
        if (normalized) {
          return normalized;
        }
      }
    }

    const single =
      singleLanguageOverride !== undefined
        ? singleLanguageOverride
        : typeof navigator !== "undefined"
          ? navigator.language
          : undefined;
    const normalizedSingle = normalizeLanguageCode(single);
    if (normalizedSingle) {
      return normalizedSingle;
    }
  } catch (e) {
    console.warn("Language detection error, falling back:", e);
  }

  return FALLBACK_LANGUAGE;
}

/**
 * Detects initial language according to priority order:
 * a) Saved manual preference in localStorage ("simplify_language")
 * b) User account language (user.language), ONLY if no manual local choice exists
 * c) Browser/phone language if in [fr, en, es, pt, ar]
 * d) Default fallback: "en"
 */
export function getInitialLanguage(
  storedLangOverride?: string | null,
  languagesOverride?: readonly string[],
  singleLanguageOverride?: string,
  userLanguageOverride?: string | null
): LanguageCode {
  const manualSaved = getSavedManualLanguage(storedLangOverride);
  if (manualSaved) {
    return manualSaved;
  }

  const normalizedUserLang = normalizeLanguageCode(userLanguageOverride);
  if (normalizedUserLang) {
    return normalizedUserLang;
  }

  return detectBrowserLanguage(languagesOverride, singleLanguageOverride);
}

export async function applyUserLanguageIfNoManualChoice(userLanguage?: string | null): Promise<void> {
  // Priority a): local manual choice always wins over user profile language
  if (getSavedManualLanguage()) {
    return;
  }
  const normalized = normalizeLanguageCode(userLanguage);
  if (normalized && normalized !== normalizeLanguageCode(i18n.language)) {
    await i18n.changeLanguage(normalized);
  }
}

export async function setManualLanguage(code: LanguageCode): Promise<void> {
  saveManualLanguage(code);
  await i18n.changeLanguage(code);
}

const resources = {
  fr: { translation: fr },
  en: { translation: en },
  es: { translation: es },
  pt: { translation: pt },
  ar: { translation: ar }
};

i18n
  .use(initReactI18next)
  .init({
    resources,
    lng: getInitialLanguage(),
    fallbackLng: FALLBACK_LANGUAGE,
    interpolation: {
      escapeValue: false // React already escapes XSS
    },
    react: {
      useSuspense: false
    }
  });

// Apply document level direction and lang attribute whenever language changes
i18n.on("languageChanged", (lng) => {
  if (typeof document !== "undefined") {
    const normalized = normalizeLanguageCode(lng) || FALLBACK_LANGUAGE;
    document.documentElement.lang = normalized;
    const target = SUPPORTED_LANGUAGES.find((l) => l.code === normalized);
    document.documentElement.dir = target?.dir || "ltr";
  }
});

// Set initial html attributes
if (typeof document !== "undefined") {
  const currentLng = normalizeLanguageCode(i18n.language) || FALLBACK_LANGUAGE;
  document.documentElement.lang = currentLng;
  const target = SUPPORTED_LANGUAGES.find((l) => l.code === currentLng);
  document.documentElement.dir = target?.dir || "ltr";
}

export * from './formatters';
export default i18n;

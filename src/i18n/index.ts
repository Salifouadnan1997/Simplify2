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

/**
 * Detects initial language according to spec priority:
 * 1. Saved preference in localStorage
 * 2. Navigator browser language
 * 3. Default fallback: 'fr'
 */
export function getInitialLanguage(): LanguageCode {
  if (typeof window === "undefined") return "fr";

  try {
    const stored = localStorage.getItem(STORAGE_LANG_KEY);
    if (stored && ["fr", "en", "es", "pt", "ar"].includes(stored)) {
      return stored as LanguageCode;
    }

    const browserLang = navigator.language ? navigator.language.slice(0, 2).toLowerCase() : "";
    if (["fr", "en", "es", "pt", "ar"].includes(browserLang)) {
      return browserLang as LanguageCode;
    }
  } catch (e) {
    console.warn("Language detection fallback:", e);
  }

  return "fr";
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
    fallbackLng: "fr",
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
    document.documentElement.lang = lng;
    const target = SUPPORTED_LANGUAGES.find(l => l.code === lng);
    document.documentElement.dir = target?.dir || "ltr";
    try {
      localStorage.setItem(STORAGE_LANG_KEY, lng);
    } catch (e) {}
  }
});

// Set initial html attributes
if (typeof document !== "undefined") {
  const currentLng = i18n.language || "fr";
  document.documentElement.lang = currentLng;
  const target = SUPPORTED_LANGUAGES.find(l => l.code === currentLng);
  document.documentElement.dir = target?.dir || "ltr";
}

export default i18n;

import React, { useState, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { Globe, ChevronDown } from "lucide-react";
import { SUPPORTED_LANGUAGES, LanguageCode } from "../i18n";
import { authService } from "../lib/authService";

interface LanguageSelectorProps {
  variant?: "dropdown" | "pills" | "compact" | "horizontal";
  className?: string;
  onLanguageChange?: (lang: LanguageCode) => void;
}

export const LanguageSelector: React.FC<LanguageSelectorProps> = ({
  variant = "compact",
  className = "",
  onLanguageChange
}) => {
  const { i18n, t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const [dropdownStyle, setDropdownStyle] = useState<React.CSSProperties>({});

  const toggleDropdown = () => {
    if (!isOpen && buttonRef.current) {
      const rect = buttonRef.current.getBoundingClientRect();
      setDropdownStyle({
        position: 'fixed',
        top: rect.bottom + 6,
        left: rect.left,
        zIndex: 999999,
      });
    }
    setIsOpen(!isOpen);
  };


  const currentLangCode = (i18n.language || "fr").slice(0, 2) as LanguageCode;
  const currentLang = SUPPORTED_LANGUAGES.find((l) => l.code === currentLangCode) || SUPPORTED_LANGUAGES[0];
  const remainingLanguages = SUPPORTED_LANGUAGES.filter((l) => l.code !== currentLangCode);

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        containerRef.current && 
        !containerRef.current.contains(event.target as Node) &&
        (!dropdownRef.current || !dropdownRef.current.contains(event.target as Node))
      ) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  const handleSelectLanguage = async (code: LanguageCode) => {
    setIsOpen(false);
    await i18n.changeLanguage(code);
    if (onLanguageChange) {
      onLanguageChange(code);
    }

    // Persist to user profile if logged in
    try {
      if (authService.isAuthenticated()) {
        await authService.updateProfile({ language: code } as any);
      }
    } catch (err) {
      console.warn("Could not save language to user profile:", err);
    }
  };

  if (variant === "compact") {
    return (
      <div ref={containerRef} className={`relative inline-block text-left ${className}`}>
        <button
          type="button"
          onClick={() => setIsOpen(!isOpen)}
          className="flex items-center gap-1.5 px-2.5 py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-bold text-slate-700 dark:text-slate-200 transition-all shadow-xs cursor-pointer active:scale-95"
          title={t("profile.languageSelect") || "Changer de langue"}
        >
          <span className="text-sm">{currentLang.flag}</span>
          <span className="uppercase tracking-wider">{currentLang.code}</span>
          <ChevronDown
            size={13}
            className={`text-slate-400 transition-transform duration-200 ${isOpen ? "rotate-180 text-blue-600" : ""}`}
          />
        </button>

        {isOpen && (
          <div className="absolute right-0 mt-1.5 w-40 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl z-[9999] py-1.5 animate-in fade-in slide-in-from-top-2 duration-150 overflow-hidden">
            <div className="px-3 py-1 text-[10px] font-semibold text-slate-400 dark:text-slate-400 uppercase tracking-wider border-b border-slate-100 dark:border-slate-700/50 mb-1">
              {t("profile.languageSelect") || "Langues"}
            </div>
            {remainingLanguages.map((lang) => (
              <button
                key={lang.code}
                type="button"
                onClick={() => handleSelectLanguage(lang.code as LanguageCode)}
                className="w-full flex items-center justify-between px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-slate-700/80 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer text-left"
              >
                <div className="flex items-center gap-2">
                  <span className="text-base">{lang.flag}</span>
                  <span className="font-semibold">{lang.name}</span>
                </div>
                <span className="text-[10px] font-bold uppercase text-slate-400 dark:text-slate-500">{lang.code}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (variant === "pills") {
    return (
      <div ref={containerRef} className={`relative inline-block text-left ${className}`}>
        <button
          type="button"
          onClick={() => setIsOpen(!isOpen)}
          className="flex items-center gap-2.5 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-medium text-sm transition-all shadow-sm cursor-pointer active:scale-95"
        >
          <span className="text-base">{currentLang.flag}</span>
          <span>{currentLang.name}</span>
          <ChevronDown
            size={16}
            className={`ml-1 text-white/80 transition-transform duration-200 ${isOpen ? "rotate-180" : ""}`}
          />
        </button>

        {isOpen && (
          <div className="absolute left-0 mt-2 w-48 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl z-[9999] py-1.5 animate-in fade-in slide-in-from-top-2 duration-150">
            <div className="px-3 py-1 text-[10px] font-semibold text-slate-400 uppercase tracking-wider border-b border-slate-100 dark:border-slate-700/50 mb-1">
              Autres langues
            </div>
            {remainingLanguages.map((lang) => (
              <button
                key={lang.code}
                type="button"
                onClick={() => handleSelectLanguage(lang.code as LanguageCode)}
                className="w-full flex items-center gap-2.5 px-3.5 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-slate-700/60 hover:text-blue-600 transition-colors cursor-pointer text-left"
              >
                <span className="text-base">{lang.flag}</span>
                <span>{lang.name}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }


  if (variant === "horizontal") {
    return (
      <div ref={containerRef} className={`relative inline-block text-left ${className}`}>
        <button
          ref={buttonRef}
          type="button"
          onClick={toggleDropdown}
          className="flex items-center gap-1.5 px-2.5 h-8 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-sm text-xs font-bold text-slate-700 transition-all shadow-sm cursor-pointer"
          title={t("profile.languageSelect") || "Changer de langue"}
        >
          <span className="text-sm">{currentLang.flag}</span>
          <span className="uppercase tracking-wider">{currentLang.code}</span>
          <ChevronDown
            size={13}
            className={`text-slate-400 transition-transform duration-200 ${isOpen ? "rotate-180 text-blue-600" : ""}`}
          />
        </button>

        {isOpen && createPortal(
          <div ref={dropdownRef} style={dropdownStyle} className="flex flex-col w-48 bg-white border border-slate-200 rounded-xl shadow-2xl p-2 gap-1 animate-in fade-in slide-in-from-top-2 duration-150">
            <div className="px-2 py-1.5 text-[10px] font-semibold text-slate-400 uppercase tracking-wider border-b border-slate-100 mb-1">
              {t("profile.languageSelect") || "Langues disponibles"}
            </div>
            {SUPPORTED_LANGUAGES.map((lang) => (
              <button
                key={lang.code}
                type="button"
                onClick={() => handleSelectLanguage(lang.code as LanguageCode)}
                className={`flex items-center w-full gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer text-left ${
                  currentLangCode === lang.code
                    ? "bg-blue-50 text-blue-700"
                    : "text-slate-700 hover:bg-slate-50 hover:text-blue-600"
                }`}
                title={lang.name}
              >
                <span className="text-lg">{lang.flag}</span>
                <div className="flex flex-col flex-1">
                  <span className="leading-none font-semibold">{lang.name}</span>
                </div>
                {currentLangCode === lang.code && (
                  <div className="w-1.5 h-1.5 rounded-full bg-blue-600"></div>
                )}
              </button>
            ))}
          </div>,
          document.body
        )}
      </div>
    );
  }

  // Default dropdown style
  return (
    <div ref={containerRef} className={`relative inline-block text-left ${className}`}>
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-2 px-3 py-2 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 border border-slate-300 dark:border-slate-700 text-sm rounded-lg focus:ring-2 focus:ring-blue-500 font-medium cursor-pointer shadow-xs hover:bg-slate-50 dark:hover:bg-slate-750 transition-all"
      >
        <Globe className="w-4 h-4 text-slate-400" />
        <span className="text-base">{currentLang.flag}</span>
        <span>{currentLang.name}</span>
        <ChevronDown
          size={15}
          className={`text-slate-400 transition-transform duration-200 ${isOpen ? "rotate-180 text-blue-600" : ""}`}
        />
      </button>

      {isOpen && (
        <div className="absolute right-0 mt-1.5 w-44 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl z-[9999] py-1.5 animate-in fade-in slide-in-from-top-2 duration-150">
          {remainingLanguages.map((lang) => (
            <button
              key={lang.code}
              type="button"
              onClick={() => handleSelectLanguage(lang.code as LanguageCode)}
              className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-slate-700/60 hover:text-blue-600 transition-colors cursor-pointer text-left"
            >
              <span className="text-sm">{lang.flag}</span>
              <span>{lang.name}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

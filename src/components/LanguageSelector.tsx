import React, { useState, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { Globe, ChevronDown } from "lucide-react";
import defaultI18n, {
  SUPPORTED_LANGUAGES,
  FALLBACK_LANGUAGE,
  LanguageCode,
  normalizeLanguageCode,
  saveManualLanguage
} from "../i18n";
import { authService } from "../lib/authService";

interface LanguageSelectorProps {
  variant?: "dropdown" | "pills" | "compact" | "horizontal";
  className?: string;
  buttonClassName?: string;
  onLanguageChange?: (lang: LanguageCode) => void;
}

export const LanguageSelector: React.FC<LanguageSelectorProps> = ({
  variant = "compact",
  className = "",
  buttonClassName,
  onLanguageChange
}) => {
  const translationHook = useTranslation();
  const activeI18n = translationHook?.i18n || defaultI18n;
  const t = translationHook?.t || activeI18n.t.bind(activeI18n);
  const [isOpen, setIsOpen] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const [dropdownPos, setDropdownPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });

  const updateDropdownCoords = () => {
    if (buttonRef.current) {
      const rect = buttonRef.current.getBoundingClientRect();
      const menuWidth = 220;
      let left = rect.right - menuWidth;
      if (left < 10) left = Math.max(10, rect.left);
      if (left + menuWidth > window.innerWidth - 10) {
        left = Math.max(10, window.innerWidth - menuWidth - 10);
      }
      let top = rect.bottom + 6;
      if (top + 280 > window.innerHeight && rect.top > 290) {
        top = Math.max(10, rect.top - 280);
      }
      setDropdownPos({ top, left });
    }
  };

  const toggleDropdown = (e?: React.MouseEvent) => {
    if (e) {
      e.stopPropagation();
    }
    if (!isOpen) {
      if (buttonRef.current) {
        const rect = buttonRef.current.getBoundingClientRect();
        const menuWidth = 220;
        let left = rect.right - menuWidth;
        if (left < 10) left = Math.max(10, rect.left);
        if (left + menuWidth > window.innerWidth - 10) {
          left = Math.max(10, window.innerWidth - menuWidth - 10);
        }
        let top = rect.bottom + 6;
        if (top + 280 > window.innerHeight && rect.top > 290) {
          top = Math.max(10, rect.top - 280);
        }
        setDropdownPos({ top, left });
      }
      setIsOpen(true);
    } else {
      setIsOpen(false);
    }
  };

  const currentLangCode = normalizeLanguageCode(activeI18n.language) || FALLBACK_LANGUAGE;
  const currentLang =
    SUPPORTED_LANGUAGES.find((l) => l.code === currentLangCode) ||
    SUPPORTED_LANGUAGES.find((l) => l.code === FALLBACK_LANGUAGE) ||
    SUPPORTED_LANGUAGES[1];

  // Close dropdown on window resize, but NOT on touch scroll events
  useEffect(() => {
    if (!isOpen) return;
    const handleClose = () => setIsOpen(false);
    window.addEventListener("resize", handleClose);
    return () => {
      window.removeEventListener("resize", handleClose);
    };
  }, [isOpen]);

  const handleSelectLanguage = async (code: LanguageCode) => {
    setIsOpen(false);
    saveManualLanguage(code);
    await activeI18n.changeLanguage(code);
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

  // Reusable floating portal menu mounted directly on document.body with maximum z-index
  const renderPortalMenu = () => {
    if (!isOpen || typeof document === "undefined") return null;

    return createPortal(
      <div 
        style={{ position: "fixed", inset: 0, zIndex: 999999999, pointerEvents: "auto" }}
        onPointerDown={(e) => {
          if (e.target === e.currentTarget) {
            e.stopPropagation();
            setIsOpen(false);
          }
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            e.stopPropagation();
            setIsOpen(false);
          }
        }}
      >
        {/* Invisible backdrop to dismiss when tapping anywhere outside */}
        <div 
          className="fixed inset-0 bg-black/10 dark:bg-black/30 cursor-default"
          onClick={(e) => {
            e.stopPropagation();
            setIsOpen(false);
          }}
          aria-hidden="true"
        />

        {/* Floating Language Menu in absolute foreground */}
        <div
          ref={dropdownRef}
          style={{
            position: "fixed",
            top: `${dropdownPos.top || 54}px`,
            left: `${dropdownPos.left || 12}px`,
            zIndex: 1000000000,
          }}
          className="w-56 bg-white dark:bg-slate-900 border-2 border-slate-300 dark:border-slate-700 rounded-xl shadow-2xl p-2.5 flex flex-col select-none ring-2 ring-black/10"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="px-2.5 py-1 text-[10px] font-extrabold text-slate-400 dark:text-slate-400 uppercase tracking-wider border-b border-slate-100 dark:border-slate-800 mb-1 flex items-center justify-between">
            <span>{t("profile.languageSelect")}</span>
            <span className="text-[9px] font-mono font-bold text-blue-600 bg-blue-50 dark:bg-blue-950 px-1.5 py-0.5 rounded">
              {currentLangCode.toUpperCase()}
            </span>
          </div>

          <div className="flex flex-col gap-1 max-h-[320px] overflow-y-auto custom-scrollbar">
            {SUPPORTED_LANGUAGES.map((lang) => {
              const isSelected = currentLangCode === lang.code;
              return (
                <button
                  key={lang.code}
                  data-dropdown-item="true"
                  type="button"
                  onClick={() => handleSelectLanguage(lang.code as LanguageCode)}
                  className={`w-full flex items-center justify-between px-3 py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer text-left border-0 shadow-none !h-auto !min-h-0 ${
                    isSelected
                      ? "!bg-blue-600 !text-white font-bold shadow-xs"
                      : "!bg-transparent text-slate-800 dark:text-slate-200 hover:!bg-slate-100 dark:hover:!bg-slate-800"
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <span className="text-base leading-none">{lang.flag}</span>
                    <span className="text-xs">{lang.name}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className={`text-[10px] font-mono font-bold uppercase ${isSelected ? "text-blue-100" : "text-slate-400"}`}>
                      {lang.code}
                    </span>
                    {isSelected && (
                      <span className="w-1.5 h-1.5 rounded-full bg-white shrink-0" />
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>,
      document.body
    );
  };

  if (variant === "compact") {
    return (
      <div ref={containerRef} className={`relative inline-block text-left ${className}`}>
        <button
          ref={buttonRef}
          type="button"
          onClick={toggleDropdown}
          className={buttonClassName || "flex items-center gap-1.5 px-3 h-9 bg-white text-black border border-black hover:bg-black hover:text-white rounded-xs text-xs font-bold transition-all shadow-[0_1px_3px_rgba(0,0,0,0.12)] hover:shadow-md cursor-pointer active:scale-95"}
          title={t("profile.languageSelect")}
          aria-haspopup="true"
          aria-expanded={isOpen}
        >
          <span className="text-sm">{currentLang.flag}</span>
          <span className="uppercase tracking-wider">{currentLang.code}</span>
          <ChevronDown
            size={13}
            className={`transition-transform duration-200 ${isOpen ? "rotate-180" : "text-current opacity-80"}`}
          />
        </button>

        {renderPortalMenu()}
      </div>
    );
  }

  if (variant === "pills") {
    return (
      <div ref={containerRef} className={`relative inline-block text-left ${className}`}>
        <button
          ref={buttonRef}
          type="button"
          onClick={toggleDropdown}
          className="flex items-center gap-2.5 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-medium text-sm transition-all shadow-sm cursor-pointer active:scale-95"
          title={t("profile.languageSelect")}
          aria-haspopup="true"
          aria-expanded={isOpen}
        >
          <span className="text-base">{currentLang.flag}</span>
          <span>{currentLang.name}</span>
          <ChevronDown
            size={16}
            className={`ml-1 text-white/80 transition-transform duration-200 ${isOpen ? "rotate-180" : ""}`}
          />
        </button>

        {renderPortalMenu()}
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
          className="flex items-center gap-1.5 px-3 h-9 bg-white text-black hover:bg-black hover:text-white border border-black rounded-xs text-xs font-bold transition-all shadow-[0_1px_3px_rgba(0,0,0,0.12)] cursor-pointer"
          title={t("profile.languageSelect")}
          aria-haspopup="true"
          aria-expanded={isOpen}
        >
          <span className="text-sm">{currentLang.flag}</span>
          <span className="uppercase tracking-wider">{currentLang.code}</span>
          <ChevronDown
            size={13}
            className={`transition-transform duration-200 ${isOpen ? "rotate-180" : ""}`}
          />
        </button>

        {renderPortalMenu()}
      </div>
    );
  }

  // Default dropdown style
  return (
    <div ref={containerRef} className={`relative inline-block text-left ${className}`}>
      <button
        ref={buttonRef}
        type="button"
        onClick={toggleDropdown}
        className="flex items-center gap-2 px-3 py-2 bg-white text-slate-800 border border-slate-300 text-sm rounded-lg focus:ring-2 focus:ring-blue-500 font-medium cursor-pointer shadow-xs hover:bg-slate-50 transition-all"
        aria-haspopup="true"
        aria-expanded={isOpen}
      >
        <Globe className="w-4 h-4 text-slate-400" />
        <span className="text-base">{currentLang.flag}</span>
        <span>{currentLang.name}</span>
        <ChevronDown
          size={15}
          className={`text-slate-400 transition-transform duration-200 ${isOpen ? "rotate-180 text-blue-600" : ""}`}
        />
      </button>

      {renderPortalMenu()}
    </div>
  );
};

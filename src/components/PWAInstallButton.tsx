import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, X, CheckCircle2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { usePWAInstall } from './usePWAInstall';
import SimplifyLogo from './SimplifyLogo';

export const PWAInstallButton: React.FC = () => {
  const { t } = useTranslation();
  const { isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [installSuccess, setInstallSuccess] = useState(false);

  const handleInstallClick = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    // 1. Direct native prompt on Android / Chromium if available
    const promptEvent = (typeof window !== 'undefined' ? window.__deferredPWAInstallPrompt : null);
    if (promptEvent && typeof promptEvent.prompt === 'function') {
      try {
        await promptEvent.prompt();
        const choice = await promptEvent.userChoice;
        if (choice && choice.outcome === 'accepted') {
          setInstallSuccess(true);
          try {
            localStorage.setItem('simplify_pwa_installed_completed', 'true');
          } catch {}
          setTimeout(() => setInstallSuccess(false), 3000);
          return;
        }
        return;
      } catch (err) {
        console.warn('Native prompt invocation error:', err);
      }
    }

    // 2. Delegate to hook
    try {
      const result = await install();
      if (result && result.success) {
        setInstallSuccess(true);
        try {
          localStorage.setItem('simplify_pwa_installed_completed', 'true');
        } catch {}
        setTimeout(() => setInstallSuccess(false), 3000);
        return;
      }
    } catch (err) {
      console.warn('Install hook error:', err);
    }

    // 3. Open the clean full-screen portal modal (outside toolbar stacking context)
    setShowGuide(true);
  };

  if (isInstalled && !installSuccess) {
    return null;
  }

  return (
    <>
      <button
        type="button"
        onClick={handleInstallClick}
        className="px-2 h-7 sm:h-8 bg-gradient-to-r from-blue-600 to-teal-600 hover:from-blue-700 hover:to-teal-700 text-white font-bold text-[11px] rounded-lg shadow-2xs hover:shadow transition-all flex items-center space-x-1 cursor-pointer border border-blue-500/50 shrink-0 active:scale-95"
        title={t("shell.pwaInstallButtonTitle")}
      >
        <span className="whitespace-nowrap">{t("shell.pwaInstallShort")}</span>
      </button>

      {showGuide && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 z-[99999] flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-4 animate-in fade-in duration-150"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-2xl relative text-slate-900 dark:text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="absolute top-3 right-3 text-slate-400 hover:text-slate-700 dark:hover:text-white p-1.5 rounded-lg cursor-pointer"
            >
              <X size={18} />
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div className="w-11 h-11 rounded-xl bg-blue-50 dark:bg-slate-800 p-1 flex items-center justify-center shrink-0 border border-blue-100 dark:border-slate-700">
                <SimplifyLogo size={32} className="w-8 h-8" />
              </div>
              <div>
                <h3 className="font-bold text-sm sm:text-base">{t("shell.pwaInstallTitle")} ⬇️</h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {t("shell.pwaInstallSubtitle")}
                </p>
              </div>
            </div>

            {installSuccess ? (
              <div className="flex items-center gap-2.5 p-3 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-bold mb-4">
                <CheckCircle2 size={18} className="text-emerald-600 shrink-0" />
                <span>{t("shell.pwaInstallSuccess")}</span>
              </div>
            ) : isIOS ? (
              <div className="space-y-2.5 text-xs text-slate-600 dark:text-slate-300">
                <p className="font-semibold text-slate-800 dark:text-slate-200">
                  {t("shell.pwaIosHeading")}
                </p>
                <div className="space-y-2">
                  <div className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                    <span className="w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center text-[11px] font-bold shrink-0">1</span>
                    <span>{t("shell.pwaIosStep1")} <strong>{t("shell.pwaIosStep1Share")}</strong> {t("shell.pwaIosStep1End")}</span>
                  </div>
                  <div className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                    <span className="w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center text-[11px] font-bold shrink-0">2</span>
                    <span>{t("shell.pwaIosStep2")} <strong>{t("shell.pwaIosStep2AddHome")}</strong> {t("shell.pwaIosStep2Then")} <strong>{t("shell.pwaIosStep2Add")}</strong>.</span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-2.5 text-xs text-slate-600 dark:text-slate-300">
                <p className="font-semibold text-slate-800 dark:text-slate-200">
                  {t("shell.pwaAndroidDesktopHeading")}
                </p>
                <div className="space-y-2">
                  <div className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                    <span className="w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center text-[11px] font-bold shrink-0">1</span>
                    <span>{t("shell.pwaChromeStep1Start")} <strong>(⋮)</strong> {t("shell.pwaChromeStep1End")}</span>
                  </div>
                  <div className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                    <span className="w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center text-[11px] font-bold shrink-0">2</span>
                    <span>{t("shell.pwaChromeStep2Start")} <strong>{t("shell.pwaChromeStep2Install")}</strong> {t("shell.pwaChromeStep2Or")} <strong>{t("shell.pwaIosStep2AddHome")}</strong>.</span>
                  </div>
                </div>
              </div>
            )}

            <div className="mt-4 flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl shadow cursor-pointer transition-colors"
              >
                {t("common.close")}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
};


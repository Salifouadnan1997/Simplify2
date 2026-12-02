import React, { useState, useEffect } from 'react';
import { Download, X, CheckCircle2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import SimplifyLogo from './SimplifyLogo';
import { usePWAInstall } from './usePWAInstall';

export const PWAInstallNotification: React.FC = () => {
  const { t } = useTranslation();
  const { isInstalled, isIOS, install } = usePWAInstall();
  const [isVisible, setIsVisible] = useState(false);
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [installSuccess, setInstallSuccess] = useState(false);

  useEffect(() => {
    // If the application is already installed, never display the install notification
    const isCompleted = typeof window !== 'undefined' && (
      localStorage.getItem('simplify_pwa_installed_completed') === 'true' ||
      window.matchMedia('(display-mode: standalone)').matches
    );

    if (isInstalled || isCompleted) {
      setIsVisible(false);
      return;
    }

    // Show after 1.5 seconds
    const showTimer = setTimeout(() => {
      setIsVisible(true);
    }, 1500);

    // Automatically dismiss after 30 seconds of visibility as requested
    const autoDismissTimer = setTimeout(() => {
      setIsVisible(false);
    }, 31500);

    return () => {
      clearTimeout(showTimer);
      clearTimeout(autoDismissTimer);
    };
  }, [isInstalled]);

  const handleDismiss = () => {
    setIsVisible(false);
  };

  const handleInstallClick = async () => {
    // 1. Direct native prompt on Android / Chrome if event is cached
    const promptEvent = (typeof window !== 'undefined' ? window.__deferredPWAInstallPrompt : null);
    if (promptEvent && typeof promptEvent.prompt === 'function') {
      try {
        await promptEvent.prompt();
        const choice = await promptEvent.userChoice;
        if (choice && choice.outcome === 'accepted') {
          setInstallSuccess(true);
          try {
            localStorage.setItem('simplify_pwa_installed_completed', 'true');
          } catch (e) {}
          setTimeout(() => {
            setIsVisible(false);
          }, 3000);
          return;
        } else {
          // User dismissed native prompt
          setIsVisible(false);
          return;
        }
      } catch (err) {
        console.warn('Native prompt invocation error:', err);
      }
    }

    // 2. Delegate to usePWAInstall hook
    try {
      const result = await install();
      if (result.success) {
        setInstallSuccess(true);
        try {
          localStorage.setItem('simplify_pwa_installed_completed', 'true');
        } catch (e) {}
        setTimeout(() => {
          setIsVisible(false);
        }, 3000);
        return;
      }
    } catch (err) {
      console.warn('Install hook error:', err);
    }

    // 3. Fallback: If browser did not provide a programmatic prompt (e.g. Chrome Android or iOS Safari),
    // immediately show the visual guide modal so the user gets clear 1-2-3 instructions rather than an unresponsive button
    setShowGuideModal(true);
  };

  const isCompletedAlready = typeof window !== 'undefined' && localStorage.getItem('simplify_pwa_installed_completed') === 'true';
  if ((isInstalled || isCompletedAlready) && !installSuccess) {
    return null;
  }

  if (!isVisible && !showGuideModal) {
    return null;
  }

  return (
    <>
      {/* Server-style bottom notification banner for PWA installation */}
      {isVisible && (
        <aside
          aria-label={t("shell.pwaBannerAria")}
          className="fixed bottom-3 left-3 right-3 sm:left-auto sm:right-5 sm:w-[420px] z-[9999] pointer-events-auto transition-all duration-300 animate-in slide-in-from-bottom-5 fade-in select-none"
        >
          {installSuccess ? (
            <div className="flex items-center gap-3 p-3.5 rounded-2xl bg-emerald-600 text-white shadow-2xl border border-white/20 text-xs font-bold">
              <CheckCircle2 className="w-5 h-5 shrink-0" />
              <span>{t("shell.pwaInstallSuccess")}</span>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-[0_8px_30px_rgba(0,0,0,0.18)] border border-slate-200/90 dark:border-slate-800">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-slate-800 p-1 flex items-center justify-center shrink-0 border border-blue-100 dark:border-slate-700 shadow-2xs">
                  <SimplifyLogo size={32} className="w-8 h-8" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold truncate">{t("shell.pwaBannerTitle")}</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{t("shell.pwaBannerSubtitle")}</p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={handleInstallClick}
                  className="h-8 px-3.5 bg-blue-600 hover:bg-blue-700 active:scale-95 text-white font-bold text-xs rounded-xl shadow-xs transition-all flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <Download size={13} className="shrink-0" />
                  <span>{t("shell.pwaInstallAction")}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDismiss}
                  className="w-8 h-8 flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors cursor-pointer shrink-0"
                  title={t("common.close")}
                  aria-label={t("common.close")}
                >
                  <X size={15} />
                </button>
              </div>
            </div>
          )}
        </aside>
      )}

      {/* Guide modal if browser needs manual gesture (iOS Safari or Android in-app browser) */}
      {showGuideModal && (
        <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-fade-in">
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl relative text-slate-900 dark:text-white">
            <button
              onClick={() => setShowGuideModal(false)}
              className="absolute top-3 right-3 text-slate-400 hover:text-slate-700 dark:hover:text-white p-1 rounded-lg cursor-pointer"
            >
              <X size={18} />
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div className="w-12 h-12 rounded-xl bg-blue-50 dark:bg-slate-800 p-1 flex items-center justify-center shrink-0 border border-blue-100 dark:border-slate-700">
                <SimplifyLogo size={36} className="w-9 h-9" />
              </div>
              <div>
                <h3 className="font-bold text-base">{t("shell.pwaInstallTitle")}</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {t("shell.pwaInstallOfficialSubtitle")}
                </p>
              </div>
            </div>

            {isIOS ? (
              <div className="space-y-3 text-xs text-slate-600 dark:text-slate-300">
                <p className="font-semibold text-slate-800 dark:text-slate-200">
                  {t("shell.pwaIosHeading")}
                </p>
                <div className="space-y-2">
                  <div className="flex items-start gap-2.5 p-2 rounded-lg bg-slate-50 dark:bg-slate-800/60">
                    <span className="w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center text-xs font-bold shrink-0">1</span>
                    <span>{t("shell.pwaIosStep1")} <strong>{t("shell.pwaIosStep1Share")}</strong> <span className="text-blue-500 font-bold">⎋</span> {t("shell.pwaIosStep1End")}</span>
                  </div>
                  <div className="flex items-start gap-2.5 p-2 rounded-lg bg-slate-50 dark:bg-slate-800/60">
                    <span className="w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center text-xs font-bold shrink-0">2</span>
                    <span>{t("shell.pwaIosStep2ScrollTap")} <strong>{t("shell.pwaIosStep2AddHome")}</strong>.</span>
                  </div>
                  <div className="flex items-start gap-2.5 p-2 rounded-lg bg-slate-50 dark:bg-slate-800/60">
                    <span className="w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center text-xs font-bold shrink-0">3</span>
                    <span>{t("shell.pwaIosStep3Prefix")} <strong>{t("shell.pwaIosStep2Add")}</strong> {t("shell.pwaIosStep3Suffix")}</span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-3 text-xs text-slate-600 dark:text-slate-300">
                <p className="font-semibold text-slate-800 dark:text-slate-200">
                  {t("shell.pwaAndroidHeading")}
                </p>
                <div className="space-y-2">
                  <div className="flex items-start gap-2.5 p-2 rounded-lg bg-slate-50 dark:bg-slate-800/60">
                    <span className="w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center text-xs font-bold shrink-0">1</span>
                    <span>{t("shell.pwaChromeStep1Start")} <strong>{t("shell.pwaChromeStep1Dots")}</strong> {t("shell.pwaChromeStep1End")}</span>
                  </div>
                  <div className="flex items-start gap-2.5 p-2 rounded-lg bg-slate-50 dark:bg-slate-800/60">
                    <span className="w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center text-xs font-bold shrink-0">2</span>
                    <span>{t("shell.pwaChromeStep2Start")} <strong>{t("shell.pwaChromeStep2Install")}</strong> ({t("shell.pwaChromeStep2Or")} <em>{t("shell.pwaIosStep2AddHome")}</em>).</span>
                  </div>
                  <div className="flex items-start gap-2.5 p-2 rounded-lg bg-slate-50 dark:bg-slate-800/60">
                    <span className="w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center text-xs font-bold shrink-0">3</span>
                    <span>{t("shell.pwaChromeStep3Prefix")} <strong>{t("shell.pwaInstallAction")}</strong>. {t("shell.pwaChromeStep3Suffix")}</span>
                  </div>
                </div>
              </div>
            )}

            <button
              onClick={() => setShowGuideModal(false)}
              className="mt-5 w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl shadow cursor-pointer transition-colors"
            >
              {t("shell.understood")}
            </button>
          </div>
        </div>
      )}
    </>
  );
};

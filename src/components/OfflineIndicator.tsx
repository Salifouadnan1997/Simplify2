import React, { useEffect, useState } from 'react';
import { WifiOff, CheckCircle2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';

export const OfflineIndicator: React.FC = () => {
  const { t } = useTranslation();
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [showRestored, setShowRestored] = useState(false);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      setShowRestored(true);
      setTimeout(() => setShowRestored(false), 3000);
    };
    const handleOffline = () => {
      setIsOnline(false);
      setShowRestored(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  if (showRestored) {
    return (
      <div className="fixed bottom-4 left-4 z-[1500] flex items-center gap-2.5 bg-emerald-900/95 border border-emerald-500/80 text-emerald-100 px-4 py-2 rounded-xl text-xs font-semibold shadow-2xl backdrop-blur-md animate-fade-in pointer-events-none">
        <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
        <span>{t("shell.offlineRestored")}</span>
      </div>
    );
  }

  if (isOnline) return null;

  return (
    <div className="fixed bottom-4 left-4 z-[1500] flex items-center gap-2.5 bg-slate-900/95 border border-amber-500/80 text-amber-200 px-4 py-2 rounded-xl text-xs font-semibold shadow-2xl backdrop-blur-md animate-fade-in pointer-events-none">
      <WifiOff size={16} className="text-amber-400 shrink-0 animate-pulse" />
      <span>{t("shell.offlineBanner")}</span>
    </div>
  );
};

import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

export const ErrorToast = () => {
  const { t } = useTranslation();
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let timer: any = null;
    const handleShowError = (e: Event) => {
      const customEvent = e as CustomEvent;
      let msg = customEvent.detail;
      if (typeof msg === 'string') {
        if (/Failed query|pg_advisory|SELECT |INSERT |UPDATE |syntax error|relation "|column "|transaction is aborted/i.test(msg)) {
          msg = t('errorUi.syncFailedLocalSaved');
        }
      }
      setMessage(msg);
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => setMessage(null), 5000);
    };

    window.addEventListener('show-error-toast', handleShowError);
    return () => {
      window.removeEventListener('show-error-toast', handleShowError);
      if (timer) clearTimeout(timer);
    };
  }, [t]);

  if (!message) return null;

  return (
    <div className="fixed bottom-5 right-5 z-50 bg-slate-900/95 text-white px-4 py-3.5 rounded-xl shadow-2xl max-w-md border border-slate-700/60 font-medium text-sm animate-fade-in flex items-start gap-3 backdrop-blur-md">
      <div className="mt-0.5 shrink-0 text-amber-400">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>
      </div>
      <div className="leading-relaxed whitespace-pre-wrap flex-1 text-slate-100">{message}</div>
      <button 
        onClick={() => setMessage(null)}
        className="text-slate-400 hover:text-white p-1 -mr-1 -mt-1 rounded transition-colors"
        aria-label={t('errorUi.close')}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
      </button>
    </div>
  );
};

export const showErrorToast = (message: string) => {
  window.dispatchEvent(new CustomEvent('show-error-toast', { detail: message }));
};

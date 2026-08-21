import React, { useState, useEffect } from 'react';
import { AlertCircle, X } from 'lucide-react';

export function ErrorToast() {
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const handleShowError = (e: any) => {
      if (e && e.detail !== undefined) {
        setErrorMsg(e.detail);
        if (e.detail) {
          setTimeout(() => setErrorMsg(null), 5000);
        }
      }
    };
    window.addEventListener('show-error-toast', handleShowError);
    return () => window.removeEventListener('show-error-toast', handleShowError);
  }, []);

  if (!errorMsg) return null;

  return (
    <div className="fixed bottom-4 right-4 z-[9999] bg-red-600 text-white p-4 rounded-md shadow-xl flex items-start space-x-3 max-w-sm animate-in fade-in slide-in-from-bottom-4 duration-300">
      <AlertCircle className="w-5 h-5 shrink-0" />
      <div className="flex-1">
        <h4 className="font-bold text-sm">Erreur</h4>
        <p className="text-xs mt-1 whitespace-pre-wrap">{errorMsg}</p>
      </div>
      <button onClick={() => setErrorMsg(null)} className="shrink-0 p-1 hover:bg-red-700 rounded transition-colors cursor-pointer">
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}

export function showErrorToast(message: string | null) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('show-error-toast', { detail: message }));
  }
}


import React from 'react';
import i18n from '../i18n';

interface Props {
  children: React.ReactNode;
}

interface State {
  hasError: boolean;
  error: any;
  isReloading?: boolean;
}

export class ErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null, isReloading: false };
  }

  static getDerivedStateFromError(error: any) {
    return { hasError: true, error };
  }

  componentDidCatch(error: any, errorInfo: any) {
    console.error("ErrorBoundary caught an error", error, errorInfo);
  }

  handleRetry = async () => {
    this.setState({ isReloading: true });
    try {
      if (typeof window !== 'undefined') {
        if ('serviceWorker' in navigator) {
          const regs = await navigator.serviceWorker.getRegistrations();
          await Promise.all(regs.map(r => r.unregister()));
        }
        if ('caches' in window) {
          const keys = await caches.keys();
          await Promise.all(keys.map(k => caches.delete(k)));
        }
      }
    } catch {}
    this.setState({ hasError: false, error: null, isReloading: false });
  };

  handleReload = async () => {
    this.setState({ isReloading: true });
    try {
      if (typeof window !== 'undefined') {
        if ('serviceWorker' in navigator) {
          const regs = await navigator.serviceWorker.getRegistrations();
          await Promise.all(regs.map(r => r.unregister()));
        }
        if ('caches' in window) {
          const keys = await caches.keys();
          await Promise.all(keys.map(k => caches.delete(k)));
        }
        sessionStorage.clear();
        const url = new URL(window.location.href);
        url.searchParams.set('_v', String(Date.now()));
        window.location.href = url.toString();
      }
    } catch (e) {
      window.location.reload();
    }
  };

  render() {
    if (this.state.hasError) {
      const isChunkError = 
        String(this.state.error?.message || '').includes('Failed to fetch dynamically imported module') ||
        String(this.state.error?.name || '').includes('ChunkLoadError');

      return (
        <div className="flex-1 w-full h-full min-h-[300px] flex items-center justify-center p-6 bg-slate-50">
          <div className="max-w-md w-full bg-white rounded-2xl shadow-xl border border-slate-200 p-6 text-center animate-in fade-in zoom-in-95">
            <div className="w-12 h-12 bg-amber-50 text-amber-600 rounded-xl flex items-center justify-center mx-auto mb-4 border border-amber-200">
              <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/>
                <path d="M3 3v5h5"/>
                <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/>
                <path d="M16 21h5v-5"/>
              </svg>
            </div>
            <h3 className="text-base font-bold text-slate-900 mb-1">
              {isChunkError ? i18n.t('errorUi.appUpdateTitle') : i18n.t('errorUi.problemOccurredTitle')}
            </h3>
            <p className="text-xs text-slate-500 mb-5 leading-relaxed">
              {isChunkError 
                ? i18n.t('errorUi.appUpdateDesc')
                : i18n.t('errorUi.tempEditorErrorDesc')}
            </p>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5">
              <button
                type="button"
                disabled={this.state.isReloading}
                onClick={this.handleReload}
                className="w-full sm:w-auto px-5 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white rounded-xl text-xs font-bold transition-all shadow-md shadow-blue-500/20 cursor-pointer flex items-center justify-center gap-2"
              >
                {this.state.isReloading && (
                  <svg className="animate-spin w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                    <circle cx="12" cy="12" r="10" strokeWidth="4" className="opacity-25" />
                    <path fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" className="opacity-75" />
                  </svg>
                )}
                <span>{this.state.isReloading ? i18n.t('errorUi.refreshing') : i18n.t('errorUi.refreshApp')}</span>
              </button>
              <button
                type="button"
                disabled={this.state.isReloading}
                onClick={this.handleRetry}
                className="w-full sm:w-auto px-4 py-2.5 bg-slate-100 hover:bg-slate-200 disabled:opacity-60 text-slate-700 rounded-xl text-xs font-bold transition-all cursor-pointer"
              >
                {i18n.t('errorUi.retry')}
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children; 
  }
}

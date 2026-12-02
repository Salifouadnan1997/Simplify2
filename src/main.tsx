import './polyfills';
import './index.css';
import { ErrorBoundary } from "./ErrorBoundary";
import { StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { I18nextProvider } from 'react-i18next';
import i18n from './i18n';
import App from './App.tsx';
import { GlobalDownloadTray } from './components/GlobalDownloadTray';


import { authService } from './lib/authService';

import { registerSW } from 'virtual:pwa-register';

const SIMPLIFY_BUILD_VERSION = '2026.11.14.v7';
try {
  const prevVersion = localStorage.getItem('simplify_build_version');
  if (prevVersion !== SIMPLIFY_BUILD_VERSION) {
    localStorage.setItem('simplify_build_version', SIMPLIFY_BUILD_VERSION);
    if ('caches' in window) {
      caches
        .keys()
        .then((keys) => {
          keys.forEach((k) => {
            if (k.includes('workbox') || k.includes('precache')) {
              caches.delete(k).catch(() => {});
            }
          });
        })
        .catch(() => {});
    }
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .getRegistrations()
        .then((regs) => {
          regs.forEach((r) => {
            r.update().catch(() => {});
          });
        })
        .catch(() => {});
    }
  }
} catch {}

// Register PWA Service Worker with auto-update & clean reload on controller change
let swRefreshing = false;
if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (swRefreshing) return;
    swRefreshing = true;
    window.location.reload();
  });
}

const updateSW = registerSW({
  immediate: true,
  onNeedRefresh() {
    updateSW(true);
  },
});

// Fetch wrapper instead of monkey patch
const originalFetch = window.fetch;
try {
  Object.defineProperty(window, 'fetch', {
    configurable: true,
    enumerable: true,
    writable: true,
    value: async (input: RequestInfo | URL, init?: RequestInit) => {
      const urlStr = typeof input === 'string' ? input : (input instanceof URL ? input.href : (input as Request)?.url || '');
      
      // If offline and requesting online AI service, return clear offline message
      if (urlStr.includes('/api/gemini/') && typeof navigator !== 'undefined' && !navigator.onLine) {
        window.dispatchEvent(new CustomEvent('show-error-toast', {
          detail: { message: "Connexion requise : La fonctionnalité IA demande une connexion Internet. Vos importations, saisies et signatures restent 100% disponibles hors ligne." }
        }));
        return new Response(JSON.stringify({
          error: "Offline",
          message: "Cette fonctionnalité IA nécessite une connexion Internet. Vos importations et saisies restent 100% disponibles hors ligne."
        }), {
          status: 503,
          headers: { 'Content-Type': 'application/json' }
        });
      }

      const protectedPrefixes = [
        '/api/gemini/',
        '/api/usage',
        '/api/excel/',
        '/api/compress/asset',
        '/api/geolocation/mapbox/search',
        '/api/geolocation/mapbox/reverse',
        '/api/translation/transcribe-audio',
        '/api/translation/tts',
        '/api/payments/',
        '/api/monetization/',
      ];
      const shouldAttachAuth =
        typeof input === 'string' &&
        protectedPrefixes.some((prefix) => input.startsWith(prefix));

      if (shouldAttachAuth) {
        try {
          const realToken = await authService.getFreshToken();
          if (
            realToken &&
            realToken !== 'guest-local-session' &&
            !realToken.startsWith('guest-')
          ) {
            const mergedHeaders = new Headers(init?.headers || undefined);
            if (!mergedHeaders.has('Authorization')) {
              mergedHeaders.set('Authorization', `Bearer ${realToken}`);
            }
            init = { ...init, headers: mergedHeaders };
          }
        } catch {
          // Unauthenticated or token fetch unavailable: let server enforce auth or local fallback engage
        }
      }
      const response = await originalFetch(input, init);
      if (!response.ok && (response.status === 402 || response.status === 429)) {
        const clone = response.clone();
        try {
          const data = await clone.json();
          if (data.code === 'INSUFFICIENT_API_CREDITS' || data.code === 'QUOTA_EXCEEDED' || data.code === 'SUBSCRIPTION_REQUIRED') {
            window.dispatchEvent(new CustomEvent('monetizationError', { detail: data }));
          }
        } catch (e) {
          // Ignorer
        }
      }
      return response;
    }
  });
} catch (e) {
  console.error("Could not monkey-patch fetch", e);
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <I18nextProvider i18n={i18n}>
        <Suspense fallback={
          <div className="flex flex-col items-center justify-center min-h-screen bg-slate-50 font-sans">
            <div className="animate-spin rounded-full h-10 w-10 border-3 border-indigo-600 border-t-transparent mb-3" />
            <p className="text-sm font-bold text-slate-800 tracking-tight">Chargement de Simplify...</p>
          </div>
        }>
          <App />
          <GlobalDownloadTray />
        </Suspense>
      </I18nextProvider>
    </ErrorBoundary>
  </StrictMode>,
);



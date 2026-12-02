import localforage from 'localforage';
import { AdConfiguration, AdvertisementItem } from '../types';
import { authService } from './authService';
import { socket } from './socketClient';

const AD_CONFIG_KEY = 'global_ad_config';
export const AD_CONFIG_EVENT = 'simplify-ad-config-updated';

const promoProImage = `data:image/svg+xml;utf8,${encodeURIComponent(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 120" width="160" height="120">
  <defs>
    <linearGradient id="g1" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#f43f5e" />
      <stop offset="100%" stop-color="#881337" />
    </linearGradient>
    <linearGradient id="gold" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#fbbf24" />
      <stop offset="100%" stop-color="#d97706" />
    </linearGradient>
  </defs>
  <rect width="160" height="120" rx="16" fill="url(#g1)" />
  <circle cx="130" cy="25" r="40" fill="white" fill-opacity="0.08" />
  <circle cx="30" cy="95" r="35" fill="white" fill-opacity="0.06" />
  <g transform="translate(16, 20)">
    <rect width="128" height="42" rx="8" fill="#ffffff" fill-opacity="0.15" />
    <text x="64" y="28" font-family="system-ui, -apple-system, sans-serif" font-weight="900" font-size="20" fill="#fbbf24" text-anchor="middle" letter-spacing="1">-50% PRO</text>
  </g>
  <g transform="translate(28, 72)">
    <rect width="104" height="28" rx="6" fill="url(#gold)" />
    <text x="52" y="18" font-family="system-ui, -apple-system, sans-serif" font-weight="800" font-size="11" fill="#78350f" text-anchor="middle">OFFRE LIMITÉE</text>
  </g>
</svg>
`)}`;

const signatureImage = `data:image/svg+xml;utf8,${encodeURIComponent(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 120" width="160" height="120">
  <defs>
    <linearGradient id="g2" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#4f46e5" />
      <stop offset="100%" stop-color="#1e1b4b" />
    </linearGradient>
  </defs>
  <rect width="160" height="120" rx="16" fill="url(#g2)" />
  <circle cx="130" cy="90" r="45" fill="#6366f1" fill-opacity="0.25" />
  <g transform="translate(20, 24)">
    <rect width="52" height="72" rx="6" fill="#ffffff" fill-opacity="0.9" />
    <line x1="8" y1="18" x2="44" y2="18" stroke="#cbd5e1" stroke-width="3" stroke-linecap="round" />
    <line x1="8" y1="30" x2="44" y2="30" stroke="#cbd5e1" stroke-width="3" stroke-linecap="round" />
    <line x1="8" y1="42" x2="34" y2="42" stroke="#cbd5e1" stroke-width="3" stroke-linecap="round" />
    <path d="M 10 56 Q 20 48 30 56 T 44 54" stroke="#4f46e5" stroke-width="3.5" fill="none" stroke-linecap="round" />
    <circle cx="42" cy="12" r="4" fill="#10b981" />
  </g>
  <g transform="translate(82, 34)">
    <circle cx="32" cy="24" r="22" fill="#6366f1" fill-opacity="0.3" />
    <path d="M 18 24 L 28 34 L 46 14" stroke="#ffffff" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round" />
    <text x="32" y="60" font-family="system-ui, -apple-system, sans-serif" font-weight="900" font-size="10" fill="#a5b4fc" text-anchor="middle" letter-spacing="1">CERTIFIÉ</text>
  </g>
</svg>
`)}`;

const aiAssistantImage = `data:image/svg+xml;utf8,${encodeURIComponent(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 120" width="160" height="120">
  <defs>
    <linearGradient id="g3" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#059669" />
      <stop offset="100%" stop-color="#022c22" />
    </linearGradient>
    <linearGradient id="glow" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#34d399" />
      <stop offset="100%" stop-color="#059669" />
    </linearGradient>
  </defs>
  <rect width="160" height="120" rx="16" fill="url(#g3)" />
  <circle cx="80" cy="60" r="50" fill="#10b981" fill-opacity="0.15" />
  <g transform="translate(48, 18)">
    <rect x="8" y="8" width="48" height="48" rx="12" fill="url(#glow)" />
    <path d="M 32 18 L 35 27 L 44 30 L 35 33 L 32 42 L 29 33 L 20 30 L 29 27 Z" fill="#ffffff" />
    <path d="M 44 14 L 45.5 18.5 L 50 20 L 45.5 21.5 L 44 26 L 42.5 21.5 L 38 20 L 42.5 18.5 Z" fill="#fef08a" />
  </g>
  <text x="80" y="96" font-family="system-ui, -apple-system, sans-serif" font-weight="900" font-size="12" fill="#6ee7b7" text-anchor="middle" letter-spacing="1">GEMINI AI 2.5</text>
</svg>
`)}`;

export const defaultAdItems: AdvertisementItem[] = [
  {
    id: "ad_promo_pro",
    title: "Offre Spéciale Simplify Pro -50%",
    subtitle: "Débloquez l'OCR manuscrit illimité, la signature multi-pages et l'export Flipbook 3D",
    link: "https://example.com/promo-pro",
    linkText: "Profiter de l'offre",
    badgeText: "PROMO -50%",
    backgroundColor: "#0f172a",
    textColor: "#f8fafc",
    accentColor: "#f43f5e",
    imageUrl: promoProImage,
    isActive: true,
    createdAt: new Date().toISOString()
  },
  {
    id: "ad_signature",
    title: "Nouveau : Signature Électronique Certifiée",
    subtitle: "Signez et faites signer vos contrats et documents officiels en toute sécurité",
    link: "https://example.com/signature",
    linkText: "Découvrir la signature",
    badgeText: "NOUVEAUTÉ",
    backgroundColor: "#1e1b4b",
    textColor: "#ffffff",
    accentColor: "#6366f1",
    imageUrl: signatureImage,
    isActive: true,
    createdAt: new Date().toISOString()
  },
  {
    id: "ad_ai_assistant",
    title: "Assistant IA Gemini 2.5 Flash Intégré",
    subtitle: "Rédigez, traduisez et optimisez la mise en page de vos documents automatiquement",
    link: "https://example.com/ia-assistant",
    linkText: "Essayer l'IA",
    badgeText: "IA BOOST",
    backgroundColor: "#064e3b",
    textColor: "#ecfdf5",
    accentColor: "#10b981",
    imageUrl: aiAssistantImage,
    isActive: true,
    createdAt: new Date().toISOString()
  }
];

export const defaultAdConfig: AdConfiguration = {
  isActive: true,
  displayStyle: "slide",
  transitionSpeed: 5,
  showArrows: true,
  showDots: true,
  pauseOnHover: true,
  heightPreset: "compact",
  items: defaultAdItems,
  text: "Découvrez notre nouvelle offre Pro avec -50% !",
  link: "https://example.com/promo",
  backgroundColor: "#0f172a",
  textColor: "#ffffff"
};

const backfillMissingImages = (items: AdvertisementItem[]): AdvertisementItem[] => {
  return items.map((item, idx) => {
    if (item.imageUrl && item.imageUrl.trim().length > 0) return item;
    // Provide a fallback illustration based on title or index
    if (item.id === "ad_promo_pro" || item.title.toLowerCase().includes("pro") || item.title.toLowerCase().includes("-50")) {
      return { ...item, imageUrl: promoProImage };
    }
    if (item.id === "ad_signature" || item.title.toLowerCase().includes("sign")) {
      return { ...item, imageUrl: signatureImage };
    }
    if (item.id === "ad_ai_assistant" || item.title.toLowerCase().includes("ia") || item.title.toLowerCase().includes("gemini")) {
      return { ...item, imageUrl: aiAssistantImage };
    }
    const fallbacks = [promoProImage, signatureImage, aiAssistantImage];
    return { ...item, imageUrl: fallbacks[idx % fallbacks.length] };
  });
};

export const getAdConfig = async (): Promise<AdConfiguration> => {
  try {
    // 1. Try backend API first when online so admin changes on any device sync everywhere
    if (typeof navigator === 'undefined' || navigator.onLine !== false) {
      try {
        const res = await fetch('/api/admin/ads', {
          cache: 'no-store',
          headers: {
            'Cache-Control': 'no-cache, no-store',
            Pragma: 'no-cache',
          },
        });
        if (res.ok) {
          const serverConfig = await res.json();
          if (serverConfig && (serverConfig.items || serverConfig.text)) {
            if (!Array.isArray(serverConfig.items) || serverConfig.items.length === 0) {
              serverConfig.items = defaultAdItems;
            } else {
              serverConfig.items = backfillMissingImages(serverConfig.items);
            }
            await localforage.setItem(AD_CONFIG_KEY, serverConfig);
            if (typeof window !== 'undefined') {
              try {
                localStorage.setItem(AD_CONFIG_KEY, JSON.stringify(serverConfig));
              } catch {}
            }
            return serverConfig;
          }
        }
      } catch {
        // Fallback cleanly to local caches when network is unavailable
      }
    }

    // 2. Fallback to localforage
    const config = await localforage.getItem<AdConfiguration>(AD_CONFIG_KEY);
    if (config) {
      if (!Array.isArray(config.items) || config.items.length === 0) {
        config.items = defaultAdItems;
      } else {
        config.items = backfillMissingImages(config.items);
      }
      return config;
    }

    // 3. Fallback to localStorage
    if (typeof window !== 'undefined') {
      const local = localStorage.getItem(AD_CONFIG_KEY);
      if (local) {
        const parsed = JSON.parse(local);
        if (!Array.isArray(parsed.items) || parsed.items.length === 0) {
          parsed.items = defaultAdItems;
        } else {
          parsed.items = backfillMissingImages(parsed.items);
        }
        return parsed;
      }
    }

    return defaultAdConfig;
  } catch (e) {
    console.error("Failed to load ad config", e);
    return defaultAdConfig;
  }
};

export const saveAdConfig = async (config: AdConfiguration): Promise<boolean> => {
  try {
    // Ensure items array exists
    if (!Array.isArray(config.items)) {
      config.items = [];
    }

    // Save to localforage
    await localforage.setItem(AD_CONFIG_KEY, config);

    // Save to localStorage as secondary cache (catch quota errors gracefully)
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(AD_CONFIG_KEY, JSON.stringify(config));
      } catch (storageErr) {
        console.warn("LocalStorage full, saved in IndexedDB / localforage:", storageErr);
      }
    }

    // Save to backend API with fresh admin Authorization token
    let syncedToServer = false;
    try {
      const token = await authService.getFreshToken().catch(() => null);
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
      const res = await fetch('/api/admin/ads', {
        method: 'POST',
        cache: 'no-store',
        headers,
        body: JSON.stringify(config)
      });
      syncedToServer = res.ok;
      if (!res.ok) {
        console.warn("Backend ad sync rejected:", res.status);
      }
    } catch (apiErr) {
      console.warn("Backend ad sync warning:", apiErr);
    }

    // Broadcast change to all components in the current window/tabs
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(AD_CONFIG_EVENT, { detail: config }));
    }

    return syncedToServer;
  } catch (e) {
    console.error("Failed to save ad config", e);
    return false;
  }
};

export const subscribeToAdConfig = (callback: (config: AdConfiguration) => void) => {
  if (typeof window === 'undefined') return () => {};

  if (!socket.connected) {
    socket.connect();
  }

  const handler = (event: any) => {
    if (event.detail) {
      callback(event.detail);
    }
  };

  const socketHandler = (serverConfig: AdConfiguration) => {
    if (!serverConfig || typeof serverConfig !== 'object') return;
    if (!Array.isArray(serverConfig.items) || serverConfig.items.length === 0) {
      serverConfig.items = defaultAdItems;
    } else {
      serverConfig.items = backfillMissingImages(serverConfig.items);
    }
    void localforage.setItem(AD_CONFIG_KEY, serverConfig);
    try {
      localStorage.setItem(AD_CONFIG_KEY, JSON.stringify(serverConfig));
    } catch {}
    callback(serverConfig);
  };

  window.addEventListener(AD_CONFIG_EVENT, handler);
  socket.on('ad-config-updated', socketHandler);
  return () => {
    window.removeEventListener(AD_CONFIG_EVENT, handler);
    socket.off('ad-config-updated', socketHandler);
  };
};

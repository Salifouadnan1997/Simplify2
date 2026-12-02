/**
 * System-Wide AI Engine Mode Service
 *
 * Manages the 3 processing modes controlled by the Administrator:
 * 1. 'browser_hybrid'  -> Online browser voice + Simplify server translation + native speech
 * 2. 'internal_server' -> Dedicated Python inference server (Whisper + M2M100 + TTS)
 * 3. 'client_local'    -> 100% offline on-device ONNX (Whisper ONNX + OPUS-MT ONNX + native TTS)
 *
 * Admin can enable 1, 2, or all 3 modes simultaneously and set the default mode.
 * End users can freely switch between the Admin-enabled modes at any time.
 */

import { authService } from '../lib/authService';
import { adminFetchWithStepUp } from '../lib/adminStepUp';
import { socket } from '../lib/socketClient';
import firebaseConfig from '../../firebase-applet-config.json';
import i18n from '../i18n';

export type SystemEngineMode = 'browser_hybrid' | 'internal_server' | 'client_local';

export interface SystemEngineConfig {
  defaultMode: SystemEngineMode;
  enabledModes: SystemEngineMode[];
  updatedAt?: string;
}

interface StoredUserEnginePreference {
  mode: SystemEngineMode;
  adminUpdatedAt: string;
}

const SYSTEM_ENGINE_MODE_STORAGE_KEY = 'simplify_system_engine_mode_v1';
const SYSTEM_ENGINE_CONFIG_STORAGE_KEY = 'simplify_system_engine_config_v1';
const USER_ENGINE_MODE_STORAGE_KEY = 'simplify_user_engine_mode_v1';
const ENGINE_MODE_EVENT = 'simplify:engine-mode-changed';

const IS_STAGING_ISOLATED =
  typeof import.meta !== 'undefined' &&
  String((import.meta as any).env?.VITE_SIMPLIFY_STAGING_ISOLATED || '')
    .trim()
    .toLowerCase() === 'true';

const FIRESTORE_PROJECT_ID = IS_STAGING_ISOLATED
  ? 'staging-isolated-disabled'
  : firebaseConfig.projectId || 'vendoo-dfbad';
const FIRESTORE_DB_ID = IS_STAGING_ISOLATED
  ? 'staging-isolated-disabled'
  : firebaseConfig.firestoreDatabaseId ||
    'ai-studio-saisieetsignatur-20b68b71-ed15-430f-b952-98a728207d82';
const FIRESTORE_API_KEY = IS_STAGING_ISOLATED ? '' : firebaseConfig.apiKey || '';
const FIRESTORE_ENGINE_DOC_URL = IS_STAGING_ISOLATED
  ? ''
  : `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      FIRESTORE_PROJECT_ID
    )}/databases/${encodeURIComponent(
      FIRESTORE_DB_ID
    )}/documents/app_settings/system_ai_engine_mode?key=${encodeURIComponent(FIRESTORE_API_KEY)}`;

export function isStagingIsolatedEnvironment(): boolean {
  return IS_STAGING_ISOLATED;
}

const VALID_MODES = new Set<SystemEngineMode>([
  'browser_hybrid',
  'internal_server',
  'client_local',
]);

const ENGINE_MODE_ORDER: SystemEngineMode[] = [
  'browser_hybrid',
  'internal_server',
  'client_local',
];

export function normalizeSystemEngineMode(raw: unknown): SystemEngineMode {
  const val = typeof raw === 'string' ? raw.trim() : '';
  return VALID_MODES.has(val as SystemEngineMode)
    ? (val as SystemEngineMode)
    : IS_STAGING_ISOLATED
      ? 'internal_server'
      : 'browser_hybrid';
}

export function normalizeSystemEngineConfig(raw: unknown): SystemEngineConfig {
  if (IS_STAGING_ISOLATED) {
    return {
      defaultMode: 'internal_server',
      enabledModes: ['internal_server'],
      updatedAt:
        raw && typeof raw === 'object' && typeof (raw as any).updatedAt === 'string'
          ? (raw as any).updatedAt
          : undefined,
    };
  }
  const obj = (raw && typeof raw === 'object' ? raw : {}) as {
    mode?: unknown;
    defaultMode?: unknown;
    enabledModes?: unknown;
    updatedAt?: unknown;
  };

  const rawEnabled: SystemEngineMode[] = Array.isArray(obj.enabledModes)
    ? Array.from(
        new Set(
          obj.enabledModes
            .map((m) => (typeof m === 'string' ? m.trim() : ''))
            .filter((m): m is SystemEngineMode => VALID_MODES.has(m as SystemEngineMode))
        )
      )
    : [];

  const candidateDefault = normalizeSystemEngineMode(
    obj.defaultMode || obj.mode || rawEnabled[0] || 'browser_hybrid'
  );

  if (!rawEnabled.includes(candidateDefault)) {
    rawEnabled.unshift(candidateDefault);
  }

  const ordered = ENGINE_MODE_ORDER.filter((m) => rawEnabled.includes(m));
  const enabledModes: SystemEngineMode[] =
    ordered.length > 0 ? ordered : ['browser_hybrid'];
  const defaultMode: SystemEngineMode = enabledModes.includes(candidateDefault)
    ? candidateDefault
    : enabledModes[0];

  return {
    defaultMode,
    enabledModes,
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : undefined,
  };
}

async function readCloudFirestoreEngineConfig(): Promise<SystemEngineConfig | null> {
  if (IS_STAGING_ISOLATED || !FIRESTORE_ENGINE_DOC_URL) {
    return null;
  }
  try {
    const res = await fetch(FIRESTORE_ENGINE_DOC_URL, {
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const doc = (await res.json()) as {
      fields?: Record<string, any>;
      updateTime?: string;
    };
    const fields = doc?.fields;
    if (!fields) return null;

    if (typeof fields.jsonPayload?.stringValue === 'string') {
      try {
        return normalizeSystemEngineConfig(JSON.parse(fields.jsonPayload.stringValue));
      } catch {
        // fallback to individual fields
      }
    }

    const defaultMode = fields.defaultMode?.stringValue || fields.mode?.stringValue;
    const rawValues = fields.enabledModes?.arrayValue?.values;
    const enabledModes = Array.isArray(rawValues)
      ? rawValues.map((v: any) => v?.stringValue).filter(Boolean)
      : [];
    const updatedAt = fields.updatedAt?.stringValue || doc.updateTime;

    return normalizeSystemEngineConfig({
      mode: defaultMode,
      defaultMode,
      enabledModes,
      updatedAt,
    });
  } catch {
    return null;
  }
}

// Client-side unauthenticated Firestore writes are intentionally disabled;
// admin updates are authenticated and persisted via /api/admin/system/engine-mode.

function dispatchModeChanged(config: SystemEngineConfig): void {
  const effectiveMode = computeEffectiveMode(config);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent<{ mode: SystemEngineMode; config: SystemEngineConfig }>(
        ENGINE_MODE_EVENT,
        { detail: { mode: effectiveMode, config } }
      )
    );
  }
}

export function getCachedSystemEngineConfig(): SystemEngineConfig {
  if (IS_STAGING_ISOLATED) {
    return { defaultMode: 'internal_server', enabledModes: ['internal_server'] };
  }
  if (typeof localStorage === 'undefined') {
    return { defaultMode: 'browser_hybrid', enabledModes: ['browser_hybrid', 'client_local'] };
  }
  try {
    const rawConfig = localStorage.getItem(SYSTEM_ENGINE_CONFIG_STORAGE_KEY);
    if (rawConfig) {
      return normalizeSystemEngineConfig(JSON.parse(rawConfig));
    }
    const legacyMode = localStorage.getItem(SYSTEM_ENGINE_MODE_STORAGE_KEY);
    if (legacyMode) {
      return normalizeSystemEngineConfig({ defaultMode: legacyMode });
    }
  } catch {
    // ignore storage errors
  }
  return { defaultMode: 'browser_hybrid', enabledModes: ['browser_hybrid', 'client_local'] };
}

export function setCachedSystemEngineConfig(config: SystemEngineConfig): SystemEngineConfig {
  const normalized = normalizeSystemEngineConfig(config);
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(SYSTEM_ENGINE_CONFIG_STORAGE_KEY, JSON.stringify(normalized));
      localStorage.setItem(SYSTEM_ENGINE_MODE_STORAGE_KEY, normalized.defaultMode);
    } catch {
      // ignore storage quota errors
    }
  }
  dispatchModeChanged(normalized);
  return normalized;
}

function getUserPreferredEngineEntry(): StoredUserEnginePreference | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(USER_ENGINE_MODE_STORAGE_KEY);
    if (!raw) return null;
    const trimmed = raw.trim();
    if (trimmed.startsWith('{')) {
      const parsed = JSON.parse(trimmed) as {
        mode?: unknown;
        adminUpdatedAt?: unknown;
      };
      const modeStr = typeof parsed?.mode === 'string' ? parsed.mode.trim() : '';
      if (!VALID_MODES.has(modeStr as SystemEngineMode)) return null;
      return {
        mode: modeStr as SystemEngineMode,
        adminUpdatedAt:
          typeof parsed.adminUpdatedAt === 'string' ? parsed.adminUpdatedAt : '',
      };
    }
    return VALID_MODES.has(trimmed as SystemEngineMode)
      ? { mode: trimmed as SystemEngineMode, adminUpdatedAt: '' }
      : null;
  } catch {
    return null;
  }
}

export function getUserPreferredEngineMode(): SystemEngineMode | null {
  return getUserPreferredEngineEntry()?.mode ?? null;
}

function isCurrentSessionAdmin(): boolean {
  if (typeof localStorage === 'undefined') return false;
  try {
    const rawUser = localStorage.getItem('saisie_pro_user');
    if (!rawUser) return false;
    const parsed = JSON.parse(rawUser) as { role?: string };
    return parsed?.role === 'admin';
  } catch {
    return false;
  }
}

export function setUserPreferredEngineMode(mode: SystemEngineMode): SystemEngineMode {
  const normalized = normalizeSystemEngineMode(mode);
  const config = getCachedSystemEngineConfig();
  const allowedMode = config.enabledModes.includes(normalized)
    ? normalized
    : config.defaultMode;
  const nowIso = new Date().toISOString();

  if (typeof localStorage !== 'undefined') {
    try {
      const payload: StoredUserEnginePreference = {
        mode: allowedMode,
        adminUpdatedAt: isCurrentSessionAdmin() ? nowIso : config.updatedAt || '',
      };
      localStorage.setItem(USER_ENGINE_MODE_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore storage errors
    }
  }

  // If the administrator switches the active mode on Mobile or PC, sync defaultMode across all devices
  if (isCurrentSessionAdmin()) {
    const nextAdminConfig: SystemEngineConfig = {
      defaultMode: allowedMode,
      enabledModes: config.enabledModes.includes(allowedMode)
        ? config.enabledModes
        : Array.from(new Set([...config.enabledModes, allowedMode])),
      updatedAt: nowIso,
    };
    setCachedSystemEngineConfig(nextAdminConfig);
    void updateAdminSystemEngineConfig(
      {
        defaultMode: nextAdminConfig.defaultMode,
        enabledModes: nextAdminConfig.enabledModes,
      },
      {}
    ).catch(() => {});
    return allowedMode;
  }

  dispatchModeChanged(config);
  return allowedMode;
}

export function computeEffectiveMode(config: SystemEngineConfig): SystemEngineMode {
  const userPref = getUserPreferredEngineEntry();
  if (userPref && config.enabledModes.includes(userPref.mode)) {
    // Only honor a device-local override if it belongs to the current admin config revision.
    // Whenever Admin publishes a new config (newer updatedAt), all devices sync to the new defaultMode.
    if (!config.updatedAt || userPref.adminUpdatedAt === config.updatedAt) {
      return userPref.mode;
    }
  }
  return config.defaultMode;
}

export function getEffectiveSystemEngineMode(): SystemEngineMode {
  return computeEffectiveMode(getCachedSystemEngineConfig());
}

export function getCachedSystemEngineMode(): SystemEngineMode {
  return getEffectiveSystemEngineMode();
}

export function setCachedSystemEngineMode(mode: SystemEngineMode): void {
  const normalized = normalizeSystemEngineMode(mode);
  const current = getCachedSystemEngineConfig();
  const enabledModes = current.enabledModes.includes(normalized)
    ? current.enabledModes
    : [normalized];
  setCachedSystemEngineConfig({
    defaultMode: normalized,
    enabledModes,
    updatedAt: current.updatedAt,
  });
}

let inFlightFetch: Promise<{
  mode: SystemEngineMode;
  defaultMode: SystemEngineMode;
  enabledModes: SystemEngineMode[];
  updatedAt?: string;
}> | null = null;
let lastFetchTimestamp = 0;

export async function fetchSystemEngineMode(): Promise<{
  mode: SystemEngineMode;
  defaultMode: SystemEngineMode;
  enabledModes: SystemEngineMode[];
  updatedAt?: string;
}> {
  if (inFlightFetch) return inFlightFetch;

  inFlightFetch = (async () => {
    const cachedConfig = getCachedSystemEngineConfig();
    const candidates: SystemEngineConfig[] = [];
    if (cachedConfig.updatedAt) {
      candidates.push(cachedConfig);
    }

    const [apiResult, fsResult] = await Promise.allSettled([
      (async (): Promise<SystemEngineConfig | null> => {
        const res = await fetch('/api/system/engine-mode', {
          cache: 'no-store',
          headers: {
            'Cache-Control': 'no-cache, no-store',
            Pragma: 'no-cache',
          },
        });
        if (!res.ok) return null;
        const json = (await res.json()) as Record<string, unknown>;
        return normalizeSystemEngineConfig(json);
      })(),
      readCloudFirestoreEngineConfig(),
    ]);

    if (fsResult.status === 'fulfilled' && fsResult.value) {
      candidates.push(fsResult.value);
    }
    if (apiResult.status === 'fulfilled' && apiResult.value) {
      candidates.push(apiResult.value);
    }

    if (candidates.length > 0) {
      candidates.sort((a, b) => {
        const tA = Date.parse(a.updatedAt || '') || 0;
        const tB = Date.parse(b.updatedAt || '') || 0;
        return tB - tA;
      });
      const winner = setCachedSystemEngineConfig(candidates[0]);
      lastFetchTimestamp = Date.now();
      return {
        mode: computeEffectiveMode(winner),
        defaultMode: winner.defaultMode,
        enabledModes: winner.enabledModes,
        updatedAt: winner.updatedAt,
      };
    }

    return {
      mode: computeEffectiveMode(cachedConfig),
      defaultMode: cachedConfig.defaultMode,
      enabledModes: cachedConfig.enabledModes,
      updatedAt: cachedConfig.updatedAt,
    };
  })().finally(() => {
    inFlightFetch = null;
  });

  return inFlightFetch;
}

export async function updateAdminSystemEngineConfig(
  payload: { enabledModes: SystemEngineMode[]; defaultMode: SystemEngineMode },
  headers: Record<string, string>
): Promise<SystemEngineConfig> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error(
      i18n.t('engineMode.errors.internetRequiredAdmin')
    );
  }

  const nowIso = new Date().toISOString();
  const normalizedInput = normalizeSystemEngineConfig({
    ...payload,
    updatedAt: nowIso,
  });

  const freshToken = await authService.getFreshToken().catch(() => null);
  const mergedHeaders: Record<string, string> = {
    ...headers,
    'Content-Type': 'application/json',
  };
  if (freshToken) {
    mergedHeaders.Authorization = `Bearer ${freshToken}`;
  }

  const res = await adminFetchWithStepUp('/api/admin/system/engine-mode', {
    method: 'PUT',
    cache: 'no-store',
    headers: mergedHeaders,
    body: JSON.stringify({
      mode: normalizedInput.defaultMode,
      defaultMode: normalizedInput.defaultMode,
      enabledModes: normalizedInput.enabledModes,
      updatedAt: nowIso,
    }),
  });
  if (!res.ok) {
    let errMessage = i18n.t('engineMode.errors.updateFailed');
    try {
      const errJson = (await res.json()) as { error?: string };
      if (errJson?.error) errMessage = errJson.error;
    } catch {
      // ignore
    }
    throw new Error(errMessage);
  }
  const data = (await res.json()) as Record<string, unknown>;
  const saved = normalizeSystemEngineConfig({
    ...data,
    defaultMode: data.defaultMode || data.mode || normalizedInput.defaultMode,
    enabledModes: data.enabledModes || normalizedInput.enabledModes,
    updatedAt: data.updatedAt || nowIso,
  });
  return setCachedSystemEngineConfig(saved);
}

export async function updateAdminSystemEngineMode(
  mode: SystemEngineMode,
  headers: Record<string, string>
): Promise<{ mode: SystemEngineMode; updatedAt?: string }> {
  const normalized = normalizeSystemEngineMode(mode);
  const current = getCachedSystemEngineConfig();
  const enabledModes = current.enabledModes.includes(normalized)
    ? current.enabledModes
    : Array.from(new Set([...current.enabledModes, normalized]));
  const saved = await updateAdminSystemEngineConfig(
    { defaultMode: normalized, enabledModes },
    headers
  );
  return { mode: saved.defaultMode, updatedAt: saved.updatedAt };
}

let activeSubscriberCount = 0;
let teardownLiveSync: (() => void) | null = null;

function ensureLiveEngineModeSync(): () => void {
  activeSubscriberCount += 1;

  if (!teardownLiveSync && typeof window !== 'undefined') {
    if (!socket.connected) {
      socket.connect();
    }

    const handleSocketUpdate = (rawConfig: unknown) => {
      if (!rawConfig || typeof rawConfig !== 'object') return;
      const incoming = normalizeSystemEngineConfig(rawConfig);
      const current = getCachedSystemEngineConfig();
      const incomingTime = Date.parse(incoming.updatedAt || '') || 0;
      const currentTime = Date.parse(current.updatedAt || '') || 0;
      if (incomingTime >= currentTime) {
        setCachedSystemEngineConfig(incoming);
      }
    };

    const refreshIfStale = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }
      if (Date.now() - lastFetchTimestamp < 1200) return;
      void fetchSystemEngineMode();
    };

    const handleOnline = () => {
      void fetchSystemEngineMode();
    };

    const pollIntervalId = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }
      void fetchSystemEngineMode();
    }, 4000);

    socket.on('system-engine-mode-updated', handleSocketUpdate);
    window.addEventListener('focus', refreshIfStale);
    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', refreshIfStale);

    teardownLiveSync = () => {
      window.clearInterval(pollIntervalId);
      socket.off('system-engine-mode-updated', handleSocketUpdate);
      window.removeEventListener('focus', refreshIfStale);
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', refreshIfStale);
      teardownLiveSync = null;
    };
  }

  return () => {
    activeSubscriberCount = Math.max(0, activeSubscriberCount - 1);
    if (activeSubscriberCount === 0 && teardownLiveSync) {
      teardownLiveSync();
    }
  };
}

export function subscribeSystemEngineMode(
  onChange: (mode: SystemEngineMode, config: SystemEngineConfig) => void
): () => void {
  if (typeof window === 'undefined') return () => {};

  const stopLiveSync = ensureLiveEngineModeSync();

  const handleCustom = (ev: Event) => {
    const customEv = ev as CustomEvent<
      SystemEngineMode | { mode?: SystemEngineMode; config?: SystemEngineConfig }
    >;
    const config =
      typeof customEv.detail === 'object' && customEv.detail?.config
        ? normalizeSystemEngineConfig(customEv.detail.config)
        : getCachedSystemEngineConfig();
    onChange(computeEffectiveMode(config), config);
  };

  const handleStorage = (ev: StorageEvent) => {
    if (
      ev.key === SYSTEM_ENGINE_CONFIG_STORAGE_KEY ||
      ev.key === SYSTEM_ENGINE_MODE_STORAGE_KEY ||
      ev.key === USER_ENGINE_MODE_STORAGE_KEY
    ) {
      const config = getCachedSystemEngineConfig();
      onChange(computeEffectiveMode(config), config);
    }
  };

  window.addEventListener(ENGINE_MODE_EVENT, handleCustom);
  window.addEventListener('storage', handleStorage);

  return () => {
    window.removeEventListener(ENGINE_MODE_EVENT, handleCustom);
    window.removeEventListener('storage', handleStorage);
    stopLiveSync();
  };
}

export interface SystemEngineModeMeta {
  id: SystemEngineMode;
  title: string;
  userLabel: string;
  userShortLabel: string;
  badge: string;
  description: string;
  advantageText: string;
  requiresInternet: boolean;
}

export const SYSTEM_ENGINE_MODES_META: SystemEngineModeMeta[] = [
  {
    id: 'browser_hybrid',
    title: '🌐 Mode 1 — Direct Navigateur (Hybride)',
    userLabel: '🌐 En ligne (Serveur)',
    userShortLabel: '🌐 En ligne',
    badge: 'Recommandé & Gratuit',
    description:
      'Capture vocale navigateur + traduction serveur Simplify + voix système. Fonctionne immédiatement sans téléchargement de modèles (Internet requis).',
    advantageText:
      'Avantage : démarrage instantané sans téléchargement, idéal avec Internet.',
    requiresInternet: true,
  },
  {
    id: 'internal_server',
    title: '🖥️ Mode 2 — Serveur Python Interne',
    userLabel: '🖥️ Serveur Python',
    userShortLabel: '🖥️ Python',
    badge: 'Haute Précision',
    description:
      'Traite la voix et la traduction via votre serveur Python dédié (Whisper + M2M100 + TTS haute fidélité).',
    advantageText:
      'Avantage : haute précision vocale et neuronale via le serveur dédié.',
    requiresInternet: true,
  },
  {
    id: 'client_local',
    title: '📱 Mode 3 — Hors Connexion Local (ONNX)',
    userLabel: '📱 Hors connexion (ONNX)',
    userShortLabel: '📱 Hors ligne',
    badge: 'Sans Internet après téléchargement',
    description:
      'Exécute Whisper ONNX et OPUS-MT ONNX directement dans le navigateur de l’appareil avec lecture vocale système hors ligne.',
    advantageText:
      'Avantage : fonctionne 100 % sans Internet après un téléchargement unique sur cet appareil.',
    requiresInternet: false,
  },
];

export const ENGINE_MODE_ICONS: Record<SystemEngineMode, string> = {
  browser_hybrid: '🌐',
  internal_server: '🖥️',
  client_local: '📱',
};

export interface LocalizedEngineModeMeta {
  id: SystemEngineMode;
  icon: string;
  shortLabel: string;
  label: string;
  title: string;
  badge: string;
  description: string;
  advantage: string;
  requiresInternet: boolean;
}

export function getEngineModeMeta(mode: SystemEngineMode): SystemEngineModeMeta {
  return (
    SYSTEM_ENGINE_MODES_META.find((m) => m.id === mode) ||
    SYSTEM_ENGINE_MODES_META[0]
  );
}

export function getLocalizedEngineModeMeta(
  mode: SystemEngineMode,
  t: (key: string) => string = (key) => i18n.t(key)
): LocalizedEngineModeMeta {
  const base = getEngineModeMeta(mode);
  const id = base.id;
  return {
    id,
    icon: ENGINE_MODE_ICONS[id],
    shortLabel: t(`engineMode.modes.${id}.shortLabel`),
    label: t(`engineMode.modes.${id}.label`),
    title: t(`engineMode.modes.${id}.title`),
    badge: t(`engineMode.modes.${id}.badge`),
    description: t(`engineMode.modes.${id}.description`),
    advantage: t(`engineMode.modes.${id}.advantage`),
    requiresInternet: base.requiresInternet,
  };
}

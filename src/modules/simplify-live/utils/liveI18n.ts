import i18n, {
  getLanguageDisplayName,
  humanizeIdentifier,
  type TranslationFunction,
} from '../../../i18n';
import type { LiveMicSensitivityProfile } from '../audio/liveAudioCapture';
import type {
  ConferenceStatus,
  LivePipelineState,
  ParticipantMicState,
} from '../types/liveTypes';

const warnedLiveKeys = new Set<string>();

function resolveLiveKey(
  key: string,
  rawId: string,
  t?: TranslationFunction,
  lang?: string
): string {
  const translated = typeof t === 'function' ? t(key) : i18n.t(key, lang ? { lng: lang } : undefined);
  if (translated && translated !== key) {
    return translated;
  }
  const sig = `${key}:${rawId}`;
  if (!warnedLiveKeys.has(sig)) {
    warnedLiveKeys.add(sig);
    console.warn(`[i18n][simplify-live] Missing translation key "${key}" for identifier "${rawId}"`);
  }
  return humanizeIdentifier(rawId);
}

export function getLivePipelineStateLabel(
  state: LivePipelineState,
  t?: TranslationFunction,
  lang?: string
): string {
  return resolveLiveKey(`simplifyLive.pipelineState.${state}`, state, t, lang);
}

export function getLiveMicProfileLabel(
  profile: LiveMicSensitivityProfile,
  t?: TranslationFunction,
  lang?: string
): string {
  const key = profile === 'calm' ? 'quiet' : profile;
  return resolveLiveKey(`simplifyLive.micProfiles.${key}`, profile, t, lang);
}

export function getConferenceStatusLabel(
  status: ConferenceStatus | string,
  t?: TranslationFunction,
  lang?: string
): string {
  const key = (status || 'LIVE').toUpperCase();
  return resolveLiveKey(`simplifyLive.conferenceStatus.${key}`, key, t, lang);
}

export function getMicStateLabel(
  micState: ParticipantMicState | string,
  t?: TranslationFunction,
  lang?: string
): string {
  const key = (micState || 'mic_closed').toLowerCase();
  return resolveLiveKey(`simplifyLive.micStates.${key}`, key, t, lang);
}

export function getEngineErrorLabel(
  code: string | null | undefined,
  t?: TranslationFunction,
  lang?: string
): string {
  const clean = (code || '').trim();
  if (!clean) return '';
  return resolveLiveKey(`simplifyLive.engineErrors.${clean}`, clean, t, lang);
}

export function getOnnxCatalogDisplay(
  item: { id: string; kind: 'asr' | 'mt' | string; sourceLang?: string; targetLang?: string },
  t?: TranslationFunction,
  lang?: string
): { label: string; shortLabel: string; description: string } {
  const uiLang = lang || i18n.language;
  const tr = (key: string, opts?: Record<string, unknown>) =>
    typeof t === 'function' ? t(key, opts) : i18n.t(key, { ...(opts || {}), lng: uiLang });

  if (item.kind === 'asr' || item.id === 'whisper-tiny-q8') {
    return {
      label: tr('simplifyLive.onnx.whisperLabel'),
      shortLabel: tr('simplifyLive.onnx.whisperShort'),
      description: tr('simplifyLive.onnx.whisperDesc'),
    };
  }

  const srcName = getLanguageDisplayName(item.sourceLang || '', uiLang);
  const tgtName = getLanguageDisplayName(item.targetLang || '', uiLang);
  return {
    label: tr('simplifyLive.onnx.mtLabel', { src: srcName, tgt: tgtName }),
    shortLabel: tr('simplifyLive.onnx.mtShort', { src: srcName, tgt: tgtName }),
    description: tr('simplifyLive.onnx.mtDesc', { src: srcName, tgt: tgtName }),
  };
}

/**
 * Multilingual-safe check for microphone permission/device errors so recovery buttons
 * appear consistently in FR, EN, ES, PT, and AR.
 */
export function isMicRelatedError(
  errorMessage: string | null | undefined,
  engineErrorCode?: string | null
): boolean {
  if (engineErrorCode === 'MIC_PERMISSION_DENIED' || engineErrorCode === 'MIC_UNAVAILABLE') {
    return true;
  }
  const msg = (errorMessage || '').toLowerCase();
  if (!msg) return false;
  return /micro|mic\b|ميكروفون|الميكروفون|autoris|permiss|permis|صلاحية|إذن/.test(msg);
}

/**
 * Multilingual-safe check for offline ONNX model errors so the download button
 * appears consistently in FR, EN, ES, PT, and AR.
 */
export function isOfflineOnnxRelatedError(
  errorMessage: string | null | undefined,
  engineErrorCode?: string | null
): boolean {
  if (engineErrorCode === 'LOCAL_ONNX_MODEL_MISSING') {
    return true;
  }
  const msg = (errorMessage || '').toLowerCase();
  if (!msg) return false;
  return /onnx|hors connexion|hors ligne|offline|sin conexión|sem conexão|بدون إنترنت|دون اتصال|local model|modèle local/.test(
    msg
  );
}

/**
 * Simplify Live — Internal Inference Microservice HTTP Client
 *
 * Bridges Node.js to the standalone Docker inference microservice (SIMPLIFY_LIVE_INFERENCE_URL).
 * Strictly enforces:
 * - Constant-time internal shared secret authentication (X-Simplify-Internal-Secret) — server-side only.
 * - Commercial license compliance via modelRegistry.ts before forwarding any request.
 * - Zero calls to external paid AI APIs (no Gemini, OpenAI, Google Translate, Azure, etc.).
 * - Honest readiness (/ready) & explicit unavailability error codes:
 *   ASR_ENGINE_UNAVAILABLE, MT_ENGINE_UNAVAILABLE, TTS_ENGINE_UNAVAILABLE.
 */

import {
  SIMPLIFY_LIVE_LANGUAGE_MATRIX,
  assertCommercialCompliance,
  getLanguageCapability,
  getLanguagePairReadiness,
} from './modelRegistry.ts';
import type { LiveLanguageCapability } from '../../../src/modules/simplify-live/types/liveTypes.ts';

export class LiveInferenceError extends Error {
  public readonly statusCode: number;
  public readonly errorCode: string;

  constructor(statusCode: number, errorCode: string, message: string) {
    super(message);
    this.name = 'LiveInferenceError';
    this.statusCode = statusCode;
    this.errorCode = errorCode;
  }
}

export interface EngineReadinessDetail {
  ready: boolean;
  modelId?: string;
  reason?: string;
  reachable?: boolean;
}

export interface InternalInferenceHealth {
  reachable: boolean;
  operational: boolean;
  profile: string;
  gpuTtsEnabled: boolean;
  loadedModels: string[];
  cacheEvictions: number;
  engines: {
    asr: EngineReadinessDetail;
    mt: EngineReadinessDetail;
    tts: EngineReadinessDetail;
  };
  detail: string;
}

export interface InternalAsrResponse {
  text: string;
  segments: Array<{ start: number; end: number; text: string }>;
  language: string;
  languageProbability: number | null;
  durationMs: number;
  modelId: string;
  license: string;
}

export interface InternalMtResponse {
  translatedText: string;
  cleanedSourceText?: string;
  sourceLang: string;
  targetLang: string;
  durationMs: number;
  modelId: string;
  license: string;
}

export interface InternalTtsResponse {
  audioWav: Buffer;
  componentId: string;
  license: string;
}

export function getInferenceBaseUrl(): string {
  return (process.env.SIMPLIFY_LIVE_INFERENCE_URL || 'http://127.0.0.1:8100').replace(/\/+$/, '');
}

const oidcTokenCache = new Map<string, { token: string; expiresAtMs: number }>();
const OIDC_CACHE_TTL_MS = 50 * 60 * 1000; // 50 minutes (GCP OIDC tokens expire at 60m)

export function clearCloudRunOidcCache(): void {
  oidcTokenCache.clear();
}

export function shouldUseCloudRunOidc(targetUrl = getInferenceBaseUrl()): boolean {
  const explicit = (process.env.SIMPLIFY_LIVE_CLOUD_RUN_OIDC || '').trim().toLowerCase();
  if (explicit === 'true') return true;
  if (explicit === 'false') return false;
  try {
    const parsed = new URL(targetUrl);
    return parsed.protocol === 'https:' && parsed.hostname.endsWith('.run.app');
  } catch {
    return false;
  }
}

export function extractAudienceOrigin(targetUrl: string): string {
  try {
    const parsed = new URL(targetUrl);
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return targetUrl.replace(/\/+$/, '');
  }
}

export async function fetchCloudRunOidcToken(targetUrl = getInferenceBaseUrl()): Promise<string | null> {
  if (!shouldUseCloudRunOidc(targetUrl)) {
    return null;
  }

  const audience = extractAudienceOrigin(targetUrl);
  const now = Date.now();
  const cached = oidcTokenCache.get(audience);
  if (cached && cached.expiresAtMs > now) {
    return cached.token;
  }

  const metadataBase = (
    process.env.SIMPLIFY_LIVE_METADATA_IDENTITY_URL ||
    'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/identity'
  ).trim();
  const sep = metadataBase.includes('?') ? '&' : '?';
  const identityUrl = `${metadataBase}${sep}audience=${encodeURIComponent(audience)}`;

  const res = await fetchWithTimeout(
    identityUrl,
    {
      method: 'GET',
      headers: { 'Metadata-Flavor': 'Google' },
    },
    2500
  );

  if (!res.ok) {
    throw new LiveInferenceError(
      503,
      'OIDC_METADATA_ERROR',
      `Échec d’acquisition du jeton OIDC Cloud Run (HTTP ${res.status}).`
    );
  }

  const token = (await res.text()).trim();
  if (!token) {
    throw new LiveInferenceError(
      503,
      'OIDC_EMPTY_TOKEN',
      'Le serveur de métadonnées GCP a renvoyé un jeton OIDC vide.'
    );
  }

  oidcTokenCache.set(audience, {
    token,
    expiresAtMs: now + OIDC_CACHE_TTL_MS,
  });
  return token;
}

export function getInternalSecretHeaders(sessionId?: string): Record<string, string> {
  const headers: Record<string, string> = {};
  const secret = (process.env.SIMPLIFY_LIVE_INTERNAL_SECRET || '').trim();
  if (secret) {
    headers['X-Simplify-Internal-Secret'] = secret;
  }
  if (sessionId) {
    headers['X-Live-Session-Id'] = sessionId;
  }
  return headers;
}

export async function getInternalAuthHeaders(
  sessionId?: string,
  targetUrl = getInferenceBaseUrl()
): Promise<Record<string, string>> {
  const headers = getInternalSecretHeaders(sessionId);
  if (shouldUseCloudRunOidc(targetUrl)) {
    const oidcToken = await fetchCloudRunOidcToken(targetUrl);
    if (oidcToken) {
      headers['Authorization'] = `Bearer ${oidcToken}`;
    }
  }
  return headers;
}

export function sanitizeInternalDetail(raw: unknown, fallback: string): string {
  const text = typeof raw === 'string' ? raw.trim() : '';
  if (!text) return fallback;
  const secret = (process.env.SIMPLIFY_LIVE_INTERNAL_SECRET || '').trim();
  let cleaned = text.replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]');
  if (secret) {
    cleaned = cleaned.split(secret).join('[REDACTED]');
  }
  if (cleaned.startsWith('<')) {
    return fallback;
  }
  return cleaned.slice(0, 260);
}

export function isGpuTtsProfileEnabled(): boolean {
  return (process.env.SIMPLIFY_LIVE_GPU_TTS_ENABLED || 'false').toLowerCase() === 'true';
}

export function isPiperTtsProfileEnabled(): boolean {
  return (process.env.SIMPLIFY_LIVE_ENABLE_PIPER || 'true').toLowerCase() !== 'false';
}

export function getEffectiveLanguageMatrix(
  gpuTtsActive = isGpuTtsProfileEnabled(),
  piperTtsActive = isPiperTtsProfileEnabled()
): LiveLanguageCapability[] {
  return SIMPLIFY_LIVE_LANGUAGE_MATRIX.map((lang) => {
    if (!piperTtsActive && (lang.code === 'fr' || lang.code === 'en' || lang.code === 'de' || lang.code === 'es' || lang.code === 'pt')) {
      return {
        ...lang,
        readiness: 'PARTIAL_TTS_PENDING',
        tts: {
          supported: false,
          componentIds: lang.tts.componentIds,
          notes:
            'Piper TTS isolé désactivé (SIMPLIFY_LIVE_ENABLE_PIPER=false) et Kokoro-82M exclu en Phase 1 : ASR + MT actifs, synthèse vocale désactivée.',
        },
      };
    }
    if ((lang.code === 'ar' || lang.code === 'sw' || lang.code === 'it' || lang.code === 'hi') && gpuTtsActive) {
      return {
        ...lang,
        readiness: 'COMMERCIAL_READY',
        serverCapable: true,
        tts: {
          supported: true,
          componentIds: ['chatterbox-multilingual-mit'],
          notes: 'PROFIL GPU ISOLÉ ACTIF : Chatterbox Multilingual (MIT) opérationnel.',
        },
      };
    }
    return lang;
  });
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      throw new LiveInferenceError(
        504,
        'INFERENCE_TIMEOUT',
        'Le service d’inférence interne a dépassé le délai de réponse.'
      );
    }
    throw new LiveInferenceError(
      503,
      'INFERENCE_UNREACHABLE',
      'Le service d’inférence interne Simplify Interpret est actuellement hors ligne.'
    );
  } finally {
    clearTimeout(timer);
  }
}

async function parseInferenceJsonSafe<T>(res: Response, actionLabel: string): Promise<T> {
  const raw = await res.text();
  const trimmed = raw.trim();
  if (trimmed.startsWith('<')) {
    throw new LiveInferenceError(
      502,
      'INFERENCE_INVALID_RESPONSE',
      `Le serveur vocal configuré a renvoyé une page HTML au lieu de la réponse ${actionLabel}.`
    );
  }
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    throw new LiveInferenceError(
      502,
      'INFERENCE_INVALID_JSON',
      `Réponse invalide reçue du service d’inférence (${actionLabel}).`
    );
  }
}

function emptyEnginesState(reason: string): InternalInferenceHealth['engines'] {
  return {
    asr: { ready: false, modelId: 'whisper-ct2-small', reason },
    mt: { ready: false, modelId: 'm2m100-418m-ct2', reason },
    tts: { ready: false, modelId: 'piper-fr-mls-isolated,piper-en-libritts-isolated', reason, reachable: false },
  };
}

export async function getInferenceHealth(): Promise<InternalInferenceHealth> {
  const baseUrl = getInferenceBaseUrl();
  const envGpu = isGpuTtsProfileEnabled();
  try {
    const authHeaders = await getInternalAuthHeaders(undefined, baseUrl);
    const res = await fetchWithTimeout(
      `${baseUrl}/health`,
      { method: 'GET', headers: authHeaders },
      2500
    );
    if (!res.ok) {
      const msg = `Le service d’inférence interne a répondu HTTP ${res.status}.`;
      return {
        reachable: false,
        operational: false,
        profile: envGpu ? 'gpu' : 'cpu',
        gpuTtsEnabled: envGpu,
        loadedModels: [],
        cacheEvictions: 0,
        engines: emptyEnginesState(msg),
        detail: msg,
      };
    }

    const json = await parseInferenceJsonSafe<{
      loadedModels?: string[];
      cacheEvictions?: number;
      hardware?: { profile?: string; gpuTtsEnabled?: boolean };
    }>(res, 'santé');

    let engines = emptyEnginesState('Vérification /ready indisponible.');
    let readyFlag = false;
    try {
      const readyRes = await fetchWithTimeout(
        `${baseUrl}/ready`,
        { method: 'GET', headers: authHeaders },
        2500
      );
      const readyJson = await parseInferenceJsonSafe<{
        ready?: boolean;
        engines?: {
          asr?: EngineReadinessDetail;
          mt?: EngineReadinessDetail;
          tts?: EngineReadinessDetail;
        };
      }>(readyRes, 'disponibilité');

      if (readyJson?.engines) {
        engines = {
          asr: {
            ready: Boolean(readyJson.engines.asr?.ready),
            modelId: readyJson.engines.asr?.modelId || 'whisper-ct2-small',
            reason: sanitizeInternalDetail(readyJson.engines.asr?.reason, ''),
          },
          mt: {
            ready: Boolean(readyJson.engines.mt?.ready),
            modelId: readyJson.engines.mt?.modelId || 'm2m100-418m-ct2',
            reason: sanitizeInternalDetail(readyJson.engines.mt?.reason, ''),
          },
          tts: {
            ready: Boolean(readyJson.engines.tts?.ready),
            modelId: readyJson.engines.tts?.modelId || 'piper-fr-mls-isolated,piper-en-libritts-isolated',
            reason: sanitizeInternalDetail(readyJson.engines.tts?.reason, ''),
            reachable: Boolean(readyJson.engines.tts?.reachable),
          },
        };
      }
      readyFlag = Boolean(
        readyRes.ok &&
          readyJson?.ready === true &&
          engines.asr.ready &&
          engines.mt.ready &&
          engines.tts.ready
      );
    } catch {
      readyFlag = false;
    }

    const missingParts: string[] = [];
    if (!engines.asr.ready) missingParts.push('ASR');
    if (!engines.mt.ready) missingParts.push('MT');
    if (!engines.tts.ready) missingParts.push('TTS');

    return {
      reachable: true,
      operational: readyFlag,
      profile: json.hardware?.profile || (envGpu ? 'gpu' : 'cpu'),
      gpuTtsEnabled: Boolean(json.hardware?.gpuTtsEnabled ?? envGpu),
      loadedModels: Array.isArray(json.loadedModels) ? json.loadedModels : [],
      cacheEvictions: Number(json.cacheEvictions || 0),
      engines,
      detail: readyFlag
        ? 'Service interne opérationnel (ASR, MT et TTS prêts).'
        : `Service joignable mais moteurs non montés ou indisponibles (${missingParts.join(', ') || 'ASR/MT/TTS'}).`,
    };
  } catch (err: any) {
    const msg = sanitizeInternalDetail(
      err instanceof Error ? err.message : '',
      'Service d’inférence interne hors ligne.'
    );
    return {
      reachable: false,
      operational: false,
      profile: envGpu ? 'gpu' : 'cpu',
      gpuTtsEnabled: envGpu,
      loadedModels: [],
      cacheEvictions: 0,
      engines: emptyEnginesState(msg),
      detail: msg,
    };
  }
}

export async function runInternalAsr(params: {
  audioBuffer: Buffer;
  mimeType?: string;
  sourceLang: string;
  modelId?: string;
  sessionId?: string;
}): Promise<InternalAsrResponse> {
  if (!params.audioBuffer || params.audioBuffer.length === 0) {
    throw new LiveInferenceError(400, 'EMPTY_AUDIO', 'Audio vide reçu pour la reconnaissance vocale.');
  }

  const normalizedLang = (params.sourceLang || '').toLowerCase().trim() || 'auto';
  if (normalizedLang !== 'auto') {
    const langCap = getLanguageCapability(normalizedLang);
    if (!langCap || !langCap.asr.supported) {
      throw new LiveInferenceError(
        422,
        'ASR_LANGUAGE_UNSUPPORTED',
        `Reconnaissance vocale non validée commercialement pour la langue "${normalizedLang}".`
      );
    }
  }

  const modelId = (params.modelId || 'whisper-ct2-small').trim();
  try {
    const spec = assertCommercialCompliance(modelId);
    if (spec.category !== 'asr') {
      throw new Error(`Le composant "${modelId}" n'est pas un moteur ASR.`);
    }
  } catch (err: any) {
    throw new LiveInferenceError(403, 'LICENSE_COMPLIANCE_BLOCKED', err.message);
  }

  const form = new FormData();
  const blob = new Blob([new Uint8Array(params.audioBuffer)], {
    type: params.mimeType || 'audio/wav',
  });
  form.append('audio', blob, params.mimeType?.includes('webm') ? 'chunk.webm' : 'chunk.wav');
  form.append('source_lang', normalizedLang);
  form.append('model_id', modelId);

  let res: Response;
  try {
    const authHeaders = await getInternalAuthHeaders(params.sessionId);
    res = await fetchWithTimeout(
      `${getInferenceBaseUrl()}/v1/asr`,
      {
        method: 'POST',
        headers: authHeaders,
        body: form,
      },
      15000
    );
  } catch (err) {
    if (
      err instanceof LiveInferenceError &&
      (err.errorCode === 'INFERENCE_UNREACHABLE' ||
        err.errorCode === 'INFERENCE_TIMEOUT' ||
        err.errorCode === 'OIDC_METADATA_ERROR' ||
        err.errorCode === 'OIDC_EMPTY_TOKEN')
    ) {
      throw new LiveInferenceError(
        503,
        'ASR_ENGINE_UNAVAILABLE',
        'Le moteur interne de reconnaissance vocale (ASR) est actuellement indisponible.'
      );
    }
    throw err;
  }

  if (!res.ok) {
    const bodyText = await res.text();
    const cleanDetail = sanitizeInternalDetail(
      bodyText,
      `Le moteur interne de reconnaissance vocale est indisponible (HTTP ${res.status}).`
    );
    const errorCode =
      res.status === 403
        ? 'LICENSE_COMPLIANCE_BLOCKED'
        : res.status === 503 || res.status === 504
          ? 'ASR_ENGINE_UNAVAILABLE'
          : 'ASR_ENGINE_ERROR';
    throw new LiveInferenceError(res.status, errorCode, cleanDetail);
  }

  return await parseInferenceJsonSafe<InternalAsrResponse>(res, 'ASR');
}

export async function runInternalTranslate(params: {
  text: string;
  sourceLang: string;
  targetLang: string;
  modelId?: string;
  sessionId?: string;
}): Promise<InternalMtResponse> {
  const cleanText = (params.text || '').trim();
  if (!cleanText) {
    throw new LiveInferenceError(400, 'EMPTY_TEXT', 'Texte vide transmis à la traduction.');
  }

  const src = (params.sourceLang || '').toLowerCase().trim();
  const tgt = (params.targetLang || '').toLowerCase().trim();
  const modelId = (
    params.modelId ||
    process.env.SIMPLIFY_LIVE_MT_ENGINE ||
    'm2m100-418m-ct2'
  ).trim();

  let spec;
  try {
    spec = assertCommercialCompliance(modelId);
    if (spec.category !== 'mt') {
      throw new Error(`Le composant "${modelId}" n'est pas un moteur de traduction.`);
    }
  } catch (err: any) {
    throw new LiveInferenceError(403, 'LICENSE_COMPLIANCE_BLOCKED', err.message);
  }

  if (src === tgt) {
    return {
      translatedText: cleanText,
      sourceLang: src,
      targetLang: tgt,
      durationMs: 0,
      modelId,
      license: spec.originalLicense,
    };
  }

  const readiness = getLanguagePairReadiness(src, tgt);
  if (!readiness.subtitlesOnlyReady) {
    throw new LiveInferenceError(
      422,
      'MT_PAIR_UNSUPPORTED',
      readiness.blockers[0] || `Paire de traduction "${src} -> ${tgt}" non disponible.`
    );
  }

  let res: Response;
  try {
    const authHeaders = await getInternalAuthHeaders(params.sessionId);
    res = await fetchWithTimeout(
      `${getInferenceBaseUrl()}/v1/translate`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
        },
        body: JSON.stringify({
          text: cleanText,
          source_lang: src,
          target_lang: tgt,
          model_id: modelId,
        }),
      },
      12000
    );
  } catch (err) {
    if (
      err instanceof LiveInferenceError &&
      (err.errorCode === 'INFERENCE_UNREACHABLE' ||
        err.errorCode === 'INFERENCE_TIMEOUT' ||
        err.errorCode === 'OIDC_METADATA_ERROR' ||
        err.errorCode === 'OIDC_EMPTY_TOKEN')
    ) {
      throw new LiveInferenceError(
        503,
        'MT_ENGINE_UNAVAILABLE',
        'Le moteur interne de traduction (MT) est actuellement indisponible.'
      );
    }
    throw err;
  }

  if (!res.ok) {
    const bodyText = await res.text();
    const cleanDetail = sanitizeInternalDetail(
      bodyText,
      `Le moteur interne de traduction est indisponible (HTTP ${res.status}).`
    );
    const errorCode =
      res.status === 403
        ? 'LICENSE_COMPLIANCE_BLOCKED'
        : res.status === 503 || res.status === 504
          ? 'MT_ENGINE_UNAVAILABLE'
          : 'MT_ENGINE_ERROR';
    throw new LiveInferenceError(res.status, errorCode, cleanDetail);
  }

  return await parseInferenceJsonSafe<InternalMtResponse>(res, 'traduction');
}

export async function runInternalTts(params: {
  text: string;
  lang: string;
  voiceComponentId?: string;
  sessionId?: string;
}): Promise<InternalTtsResponse> {
  const cleanText = (params.text || '').trim();
  if (!cleanText) {
    throw new LiveInferenceError(400, 'EMPTY_TEXT', 'Texte vide transmis à la synthèse vocale.');
  }

  const normalizedLang = (params.lang || '').toLowerCase().trim();
  const gpuActive = isGpuTtsProfileEnabled();
  const effectiveLangs = getEffectiveLanguageMatrix(gpuActive);
  const langCap = effectiveLangs.find((l) => l.code === normalizedLang);

  if (!langCap || !langCap.tts.supported) {
    throw new LiveInferenceError(
      422,
      'TTS_LANGUAGE_UNAVAILABLE',
      langCap?.tts.notes ||
        `Synthèse vocale commerciale non disponible pour "${normalizedLang}" sur le profil matériel actuel.`
    );
  }

  if (params.voiceComponentId) {
    try {
      const spec = assertCommercialCompliance(params.voiceComponentId);
      if (spec.category !== 'tts' && spec.category !== 'voice_asset') {
        throw new Error(`Le composant "${params.voiceComponentId}" n'est pas un moteur TTS.`);
      }
    } catch (err: any) {
      throw new LiveInferenceError(403, 'LICENSE_COMPLIANCE_BLOCKED', err.message);
    }
  }

  let res: Response;
  try {
    const authHeaders = await getInternalAuthHeaders(params.sessionId);
    res = await fetchWithTimeout(
      `${getInferenceBaseUrl()}/v1/tts`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
        },
        body: JSON.stringify({
          text: cleanText,
          lang: normalizedLang,
          voice_component_id: params.voiceComponentId || null,
        }),
      },
      20000
    );
  } catch (err) {
    if (
      err instanceof LiveInferenceError &&
      (err.errorCode === 'INFERENCE_UNREACHABLE' ||
        err.errorCode === 'INFERENCE_TIMEOUT' ||
        err.errorCode === 'OIDC_METADATA_ERROR' ||
        err.errorCode === 'OIDC_EMPTY_TOKEN')
    ) {
      throw new LiveInferenceError(
        503,
        'TTS_ENGINE_UNAVAILABLE',
        'Le moteur interne de synthèse vocale (TTS) est actuellement indisponible.'
      );
    }
    throw err;
  }

  if (!res.ok) {
    const bodyText = await res.text();
    const cleanDetail = sanitizeInternalDetail(
      bodyText,
      `Le moteur interne de synthèse vocale est indisponible (HTTP ${res.status}).`
    );
    const errorCode =
      res.status === 403
        ? 'LICENSE_COMPLIANCE_BLOCKED'
        : res.status === 503 || res.status === 504
          ? 'TTS_ENGINE_UNAVAILABLE'
          : 'TTS_ENGINE_ERROR';
    throw new LiveInferenceError(res.status, errorCode, cleanDetail);
  }

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (contentType.includes('text/html')) {
    throw new LiveInferenceError(
      502,
      'TTS_INVALID_RESPONSE',
      'Le service vocal configuré a renvoyé une page HTML au lieu de l’audio.'
    );
  }

  const arrayBuffer = await res.arrayBuffer();
  if (arrayBuffer.byteLength === 0) {
    throw new LiveInferenceError(502, 'TTS_EMPTY_AUDIO', 'Le service vocal a renvoyé un audio vide.');
  }

  return {
    audioWav: Buffer.from(arrayBuffer),
    componentId: res.headers.get('x-simplify-tts-component') || params.voiceComponentId || 'internal-tts',
    license: res.headers.get('x-simplify-license') || 'Permissive',
  };
}

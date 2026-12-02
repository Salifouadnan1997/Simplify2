/**
 * Simplify Live — Internal Server Engine Providers
 *
 * Executes ASR, MT, and TTS via Simplify's internal inference backend (/api/live-interpreter/*)
 * with AbortController support for instant barge-in cancellation, active live session credentials,
 * and strict INTERNAL enforcement (no fallback when internal_server mode is active).
 * Zero external AI API calls; zero simulated fallback values.
 */

import i18n from '../../../i18n';
import { authService } from '../../../lib/authService';
import { getCachedSystemEngineMode } from '../../../services/systemEngineModeService';
import {
  LiveEngineError,
  type AsrResult,
  type LiveAsrProvider,
  type LiveMtProvider,
  type LiveTtsProvider,
  type MtResult,
  type TtsResult,
} from './engineContracts';

let activeLiveSessionId: string | null = null;
let activeLiveGuestToken: string | null = null;

export function setLiveInferenceSessionCredentials(
  sessionId: string | null,
  guestToken: string | null
): void {
  activeLiveSessionId = sessionId ? sessionId.trim() : null;
  activeLiveGuestToken = guestToken ? guestToken.trim() : null;
}

export function getLiveInferenceSessionCredentials(): {
  sessionId: string | null;
  guestToken: string | null;
} {
  return {
    sessionId: activeLiveSessionId,
    guestToken: activeLiveGuestToken,
  };
}

export function isStrictInternalEngineMode(): boolean {
  return getCachedSystemEngineMode() === 'internal_server';
}

export async function getLiveInferenceHeadersAsync(
  extra?: Record<string, string>
): Promise<Record<string, string>> {
  const headers: Record<string, string> = { ...(extra || {}) };
  if (isStrictInternalEngineMode()) {
    headers['X-Simplify-Strict-Internal'] = 'true';
  }
  if (activeLiveSessionId && activeLiveGuestToken) {
    headers['X-Live-Session-Id'] = activeLiveSessionId;
    headers['X-Live-Guest-Token'] = activeLiveGuestToken;
  }
  try {
    const token = await authService.getFreshToken();
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
  } catch {
    // Session token or anonymous fallback handled by caller
  }
  return headers;
}

export function buildLiveInferenceSessionQuery(): string {
  const params = new URLSearchParams();
  if (activeLiveSessionId && activeLiveGuestToken) {
    params.set('sessionId', activeLiveSessionId);
    params.set('guestToken', activeLiveGuestToken);
  }
  if (isStrictInternalEngineMode()) {
    params.set('strictInternal', 'true');
  }
  return params.toString();
}

export async function parseJsonSafe<T>(res: Response, fallbackMessage: string): Promise<T> {
  const raw = await res.text();
  const trimmed = raw.trim();
  if (trimmed.startsWith('<')) {
    throw new LiveEngineError(
      'INVALID_HTML_RESPONSE',
      `${fallbackMessage} ${i18n.t('simplifyLive.errors.voiceServerUnavailable')}`,
      502
    );
  }
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    throw new LiveEngineError('INVALID_JSON_RESPONSE', fallbackMessage, 502);
  }
}

async function parseErrorResponse(
  res: Response,
  fallbackMessage: string,
  unavailableCodeOn503?: string
): Promise<LiveEngineError> {
  try {
    const raw = await res.text();
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('<')) {
      const code =
        (res.status === 503 || res.status === 504) && unavailableCodeOn503
          ? unavailableCodeOn503
          : `HTTP_${res.status}`;
      return new LiveEngineError(code, fallbackMessage, res.status);
    }
    const data = JSON.parse(trimmed) as { errorCode?: string; error?: string; detail?: string };
    const resolvedCode =
      data.errorCode ||
      ((res.status === 503 || res.status === 504) && unavailableCodeOn503
        ? unavailableCodeOn503
        : `HTTP_${res.status}`);
    return new LiveEngineError(
      resolvedCode,
      data.error || data.detail || fallbackMessage,
      res.status
    );
  } catch {
    const code =
      (res.status === 503 || res.status === 504) && unavailableCodeOn503
        ? unavailableCodeOn503
        : `HTTP_${res.status}`;
    return new LiveEngineError(code, fallbackMessage, res.status);
  }
}

async function fetchWithNetworkGuard(
  input: RequestInfo | URL,
  init: RequestInit,
  fallbackMessage: string,
  unavailableCodeOnNetworkFail?: string
): Promise<Response> {
  try {
    return await fetch(input, init);
  } catch (err: unknown) {
    if ((err as { name?: string })?.name === 'AbortError') {
      throw err;
    }
    if (unavailableCodeOnNetworkFail && isStrictInternalEngineMode()) {
      throw new LiveEngineError(unavailableCodeOnNetworkFail, fallbackMessage, 503);
    }
    const raw = err instanceof Error ? err.message.toLowerCase() : '';
    if (
      raw.includes('failed to fetch') ||
      raw.includes('load failed') ||
      raw.includes('networkerror') ||
      raw.includes('network request failed')
    ) {
      throw new LiveEngineError(
        'NETWORK_ERROR',
        i18n.t('simplifyLive.errors.networkInterrupted'),
        503
      );
    }
    throw new LiveEngineError('NETWORK_ERROR', fallbackMessage, 503);
  }
}

export class InternalServerAsrEngine implements LiveAsrProvider {
  public readonly target = 'internal_server' as const;

  public async transcribe(params: {
    audioBlob: Blob;
    sourceLang: string;
    modelId?: string;
    signal?: AbortSignal;
  }): Promise<AsrResult> {
    const form = new FormData();
    const ext = params.audioBlob.type.includes('webm') ? 'webm' : 'wav';
    form.append('audio', params.audioBlob, `turn.${ext}`);
    form.append('sourceLang', params.sourceLang);
    if (params.modelId) {
      form.append('modelId', params.modelId);
    }

    const headers = await getLiveInferenceHeadersAsync();
    const res = await fetchWithNetworkGuard(
      '/api/live-interpreter/asr',
      {
        method: 'POST',
        headers,
        body: form,
        signal: params.signal,
      },
      i18n.t('simplifyLive.errors.asrInternalUnavailable'),
      'ASR_ENGINE_UNAVAILABLE'
    );

    if (!res.ok) {
      throw await parseErrorResponse(
        res,
        i18n.t('simplifyLive.errors.asrInternalUnavailable'),
        'ASR_ENGINE_UNAVAILABLE'
      );
    }

    const json = await parseJsonSafe<{
      text: string;
      language: string;
      durationMs: number;
      modelId: string;
      license: string;
    }>(res, i18n.t('simplifyLive.errors.asrFailed'));

    return {
      text: json.text || '',
      language: json.language || params.sourceLang,
      durationMs: Number(json.durationMs || 0),
      modelId: json.modelId || 'whisper-ct2-small',
      license: json.license || 'MIT',
      engineTarget: 'internal_server',
    };
  }
}

export class InternalServerMtEngine implements LiveMtProvider {
  public readonly target = 'internal_server' as const;

  public async translate(params: {
    text: string;
    sourceLang: string;
    targetLang: string;
    modelId?: string;
    signal?: AbortSignal;
  }): Promise<MtResult> {
    const strictInternal = isStrictInternalEngineMode();
    const headers = await getLiveInferenceHeadersAsync({ 'Content-Type': 'application/json' });

    const res = await fetchWithNetworkGuard(
      '/api/live-interpreter/translate',
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          text: params.text,
          sourceLang: params.sourceLang,
          targetLang: params.targetLang,
          modelId: params.modelId,
          strictInternal,
        }),
        signal: params.signal,
      },
      i18n.t('simplifyLive.errors.mtInternalUnavailable'),
      'MT_ENGINE_UNAVAILABLE'
    );

    if (!res.ok) {
      throw await parseErrorResponse(
        res,
        i18n.t('simplifyLive.errors.mtInternalUnavailable'),
        'MT_ENGINE_UNAVAILABLE'
      );
    }

    const json = await parseJsonSafe<{
      translatedText: string;
      sourceLang: string;
      targetLang: string;
      durationMs: number;
      modelId: string;
      license: string;
    }>(res, i18n.t('simplifyLive.errors.voiceTranslationFailed'));

    return {
      translatedText: json.translatedText || '',
      sourceLang: json.sourceLang || params.sourceLang,
      targetLang: json.targetLang || params.targetLang,
      durationMs: Number(json.durationMs || 0),
      modelId: json.modelId || 'm2m100-418m-ct2',
      license: json.license || 'MIT',
      engineTarget: 'internal_server',
    };
  }
}

export class InternalServerTtsEngine implements LiveTtsProvider {
  public readonly target = 'internal_server' as const;

  public async synthesize(params: {
    text: string;
    lang: string;
    voiceComponentId?: string;
    signal?: AbortSignal;
  }): Promise<TtsResult> {
    const headers = await getLiveInferenceHeadersAsync({ 'Content-Type': 'application/json' });

    const res = await fetchWithNetworkGuard(
      '/api/live-interpreter/tts',
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          text: params.text,
          lang: params.lang,
          voiceComponentId: params.voiceComponentId,
          strictInternal: isStrictInternalEngineMode(),
        }),
        signal: params.signal,
      },
      i18n.t('simplifyLive.errors.ttsInternalUnavailable'),
      'TTS_ENGINE_UNAVAILABLE'
    );

    if (!res.ok) {
      throw await parseErrorResponse(
        res,
        i18n.t('simplifyLive.errors.ttsInternalUnavailable'),
        'TTS_ENGINE_UNAVAILABLE'
      );
    }

    const audioBlob = await res.blob();
    if (audioBlob.size === 0) {
      throw new LiveEngineError(
        isStrictInternalEngineMode() ? 'TTS_ENGINE_UNAVAILABLE' : 'TTS_EMPTY_AUDIO',
        i18n.t('simplifyLive.errors.ttsEmptyStream'),
        503
      );
    }

    return {
      audioBlob,
      componentId: res.headers.get('x-simplify-tts-component') || 'internal-tts',
      license: res.headers.get('x-simplify-license') || 'Permissive',
      engineTarget: 'internal_server',
    };
  }
}

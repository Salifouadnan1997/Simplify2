/**
 * Simplify Live — Internal Server MT Helper (100% Commercial-Compliant)
 *
 * Routes live MT requests strictly through Simplify Live's own internal endpoint
 * `/api/live-interpreter/translate` (Python worker or in-process Node ONNX in hybrid mode),
 * with active live session/auth headers, strict INTERNAL mode enforcement,
 * and a 12s per-segment AbortController timeout.
 */

import i18n from '../../../i18n';
import { LiveEngineError, type MtResult } from './engineContracts';
import {
  getLiveInferenceHeadersAsync,
  isStrictInternalEngineMode,
  parseJsonSafe,
} from './internalServerEngines';
import type { ServerGlossaryHint } from '../services/personalDictionaryService';

const MT_REQUEST_TIMEOUT_MS = 15000;

export function formatLiveNetworkError(err: unknown, fallback: string): string {
  if (err instanceof LiveEngineError) {
    return err.message;
  }
  const msg = err instanceof Error ? err.message : String(err || '');
  const lower = msg.toLowerCase();
  if (
    lower.includes('failed to fetch') ||
    lower.includes('load failed') ||
    lower.includes('networkerror') ||
    lower.includes('network request failed')
  ) {
    return i18n.t('simplifyLive.errors.networkInterrupted');
  }
  if ((err as { name?: string })?.name === 'AbortError' || lower.includes('aborted')) {
    return i18n.t('simplifyLive.errors.translationTimeout');
  }
  return msg || fallback;
}

export async function translateTextFreeHybrid(params: {
  text: string;
  sourceLang: string;
  targetLang: string;
  glossary?: ServerGlossaryHint[];
  recentContext?: string;
  signal?: AbortSignal;
}): Promise<MtResult> {
  const clean = (params.text || '').trim();
  const src = (params.sourceLang || 'fr').toLowerCase().trim();
  const tgt = (params.targetLang || 'en').toLowerCase().trim();

  if (!clean) {
    return {
      translatedText: '',
      sourceLang: src,
      targetLang: tgt,
      durationMs: 0,
      modelId: 'simplify-live-onnx-mt',
      license: 'Apache-2.0 / CC-BY-4.0',
      engineTarget: 'internal_server',
    };
  }

  if (src === tgt) {
    return {
      translatedText: clean,
      sourceLang: src,
      targetLang: tgt,
      durationMs: 0,
      modelId: 'identity',
      license: 'N/A',
      engineTarget: 'internal_server',
    };
  }

  const startedAt = performance.now();
  const timeoutController = new AbortController();
  let timedOut = false;
  const timeoutId = setTimeout(() => {
    timedOut = true;
    timeoutController.abort();
  }, MT_REQUEST_TIMEOUT_MS);

  const onExternalAbort = () => timeoutController.abort();
  if (params.signal) {
    if (params.signal.aborted) {
      clearTimeout(timeoutId);
      const abortErr = new Error(i18n.t('simplifyLive.errors.translationCancelled'));
      abortErr.name = 'AbortError';
      throw abortErr;
    }
    params.signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  const strictInternal = isStrictInternalEngineMode();
  const headers = await getLiveInferenceHeadersAsync({ 'Content-Type': 'application/json' });

  let res: Response;
  try {
    res = await fetch('/api/live-interpreter/translate', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        text: clean,
        sourceLang: src,
        targetLang: tgt,
        strictInternal,
        ...(params.glossary && params.glossary.length > 0 ? { glossary: params.glossary } : {}),
        ...(params.recentContext ? { recentContext: params.recentContext } : {}),
      }),
      signal: timeoutController.signal,
    });
  } catch (err: unknown) {
    if ((err as { name?: string })?.name === 'AbortError') {
      if (timedOut) {
        throw new LiveEngineError(
          strictInternal ? 'MT_ENGINE_UNAVAILABLE' : 'MT_TIMEOUT',
          strictInternal
            ? i18n.t('simplifyLive.errors.mtInternalUnavailable')
            : i18n.t('simplifyLive.errors.translationTimeout12s'),
          strictInternal ? 503 : 504
        );
      }
      throw err;
    }
    throw new LiveEngineError(
      strictInternal ? 'MT_ENGINE_UNAVAILABLE' : 'NETWORK_ERROR',
      strictInternal
        ? i18n.t('simplifyLive.errors.mtInternalUnavailable')
        : formatLiveNetworkError(err, i18n.t('simplifyLive.errors.translationServiceUnreachable')),
      503
    );
  } finally {
    clearTimeout(timeoutId);
    params.signal?.removeEventListener('abort', onExternalAbort);
  }

  const data = await parseJsonSafe<{
    success?: boolean;
    translatedText?: string;
    cleanedSourceText?: string;
    modelId?: string;
    license?: string;
    durationMs?: number;
    errorCode?: string;
    error?: string;
  }>(res, i18n.t('simplifyLive.errors.translationFailed'));

  if (!res.ok || data.success === false) {
    const code =
      data.errorCode ||
      (strictInternal && (res.status === 503 || res.status === 504)
        ? 'MT_ENGINE_UNAVAILABLE'
        : `HTTP_${res.status}`);
    throw new LiveEngineError(
      code,
      data.error || i18n.t('simplifyLive.errors.translationServiceTempUnavailable'),
      res.status
    );
  }

  return {
    translatedText: (data.translatedText || '').trim(),
    cleanedSourceText: (data.cleanedSourceText || '').trim() || undefined,
    sourceLang: src,
    targetLang: tgt,
    durationMs:
      typeof data.durationMs === 'number' && data.durationMs > 0
        ? Math.round(data.durationMs)
        : Math.round(performance.now() - startedAt),
    modelId: data.modelId || 'simplify-live-onnx-mt',
    license: data.license || 'Apache-2.0 / CC-BY-4.0',
    engineTarget: 'internal_server',
  };
}

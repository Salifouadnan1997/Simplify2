/**
 * Simplify Live — Optional Client-Local ONNX Engine Wrappers
 *
 * Executes strictly from SHA-256 verified weights cached in CacheStorage
 * (via liveModelCacheService.ts) and an explicitly mounted local runtime adapter.
 * Zero unverified network calls and zero simulated transcripts/translations.
 */

import i18n from '../../../i18n';
import {
  assertClientModelAllowed,
  getCachedModelBytes,
} from '../services/liveModelCacheService';
import {
  LiveEngineError,
  type AsrResult,
  type LiveAsrProvider,
  type LiveMtProvider,
  type MtResult,
} from './engineContracts';

export interface LocalOnnxRuntimeBridge {
  runAsrOnnx(params: {
    modelBuffer: ArrayBuffer;
    audioBuffer: ArrayBuffer;
    sourceLang: string;
    signal?: AbortSignal;
  }): Promise<{ text: string; durationMs: number }>;
  runMtOnnx(params: {
    modelBuffer: ArrayBuffer;
    text: string;
    sourceLang: string;
    targetLang: string;
    signal?: AbortSignal;
  }): Promise<{ translatedText: string; durationMs: number }>;
}

declare global {
  interface Window {
    __SIMPLIFY_LIVE_LOCAL_ONNX_BRIDGE__?: LocalOnnxRuntimeBridge;
  }
}

function getMountedLocalBridge(): LocalOnnxRuntimeBridge {
  const bridge =
    typeof window !== 'undefined' ? window.__SIMPLIFY_LIVE_LOCAL_ONNX_BRIDGE__ : undefined;
  if (!bridge) {
    throw new LiveEngineError(
      'LOCAL_RUNTIME_UNAVAILABLE',
      i18n.t('simplifyLive.errors.onnxRuntimeUnavailable'),
      503
    );
  }
  return bridge;
}

export class ClientLocalAsrEngine implements LiveAsrProvider {
  public readonly target = 'client_local' as const;

  public async transcribe(params: {
    audioBlob: Blob;
    sourceLang: string;
    modelId?: string;
    signal?: AbortSignal;
  }): Promise<AsrResult> {
    const modelId = params.modelId || 'whisper-onnx-base';
    assertClientModelAllowed(modelId);

    const cached = await getCachedModelBytes(modelId);
    if (!cached) {
      throw new LiveEngineError(
        'LOCAL_MODEL_NOT_CACHED',
        i18n.t('simplifyLive.errors.onnxModelNotDownloaded', { modelId }),
        503
      );
    }

    const bridge = getMountedLocalBridge();
    const audioBuffer = await params.audioBlob.arrayBuffer();
    const result = await bridge.runAsrOnnx({
      modelBuffer: cached.buffer,
      audioBuffer,
      sourceLang: params.sourceLang,
      signal: params.signal,
    });

    return {
      text: result.text,
      language: params.sourceLang,
      durationMs: result.durationMs,
      modelId,
      license: cached.entry.licenseId,
      engineTarget: 'client_local',
    };
  }
}

export class ClientLocalMtEngine implements LiveMtProvider {
  public readonly target = 'client_local' as const;

  public async translate(params: {
    text: string;
    sourceLang: string;
    targetLang: string;
    modelId?: string;
    signal?: AbortSignal;
  }): Promise<MtResult> {
    const modelId = params.modelId || 'opus-mt-onnx';
    assertClientModelAllowed(modelId);

    if (params.sourceLang.toLowerCase() === params.targetLang.toLowerCase()) {
      return {
        translatedText: params.text.trim(),
        sourceLang: params.sourceLang,
        targetLang: params.targetLang,
        durationMs: 0,
        modelId,
        license: 'N/A',
        engineTarget: 'client_local',
      };
    }

    const cached = await getCachedModelBytes(modelId);
    if (!cached) {
      throw new LiveEngineError(
        'LOCAL_MODEL_NOT_CACHED',
        i18n.t('simplifyLive.errors.onnxModelNotDownloaded', { modelId }),
        503
      );
    }

    const bridge = getMountedLocalBridge();
    const result = await bridge.runMtOnnx({
      modelBuffer: cached.buffer,
      text: params.text,
      sourceLang: params.sourceLang,
      targetLang: params.targetLang,
      signal: params.signal,
    });

    return {
      translatedText: result.translatedText,
      sourceLang: params.sourceLang,
      targetLang: params.targetLang,
      durationMs: result.durationMs,
      modelId,
      license: cached.entry.licenseId,
      engineTarget: 'client_local',
    };
  }
}

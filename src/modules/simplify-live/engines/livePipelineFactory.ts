/**
 * Simplify Live — Pipeline Factory & Utterance Orchestrator
 *
 * Selects internal_server by default (reliable on modest Android & desktop),
 * allows optional client_local ONLY when device probe & cached SHA-256 models pass,
 * and gracefully separates subtitle generation (ASR + MT) from optional TTS voice output.
 */

import i18n from '../../../i18n';
import type { DeviceCapabilityReport, EngineProcessingTarget } from '../types/liveTypes';
import { hasVerifiedCachedModel } from '../services/liveModelCacheService';
import {
  LiveEngineError,
  type AsrResult,
  type LiveAsrProvider,
  type LiveMtProvider,
  type LiveTtsProvider,
  type MtResult,
  type UtteranceInterpretationResult,
} from './engineContracts';
import {
  InternalServerAsrEngine,
  InternalServerMtEngine,
  InternalServerTtsEngine,
} from './internalServerEngines';
import { ClientLocalAsrEngine, ClientLocalMtEngine } from './clientLocalOnnxEngines';

export interface LivePipelineBundle {
  resolvedTarget: EngineProcessingTarget;
  fallbackReason: string | null;
  asr: LiveAsrProvider;
  mt: LiveMtProvider;
  tts: LiveTtsProvider;
  interpretUtterance(params: {
    audioBlob: Blob;
    sourceLang: string;
    targetLang: string;
    enableVoiceOutput?: boolean;
    onAsrComplete?: (asr: AsrResult) => void;
    onMtComplete?: (mt: MtResult) => void;
    signal?: AbortSignal;
  }): Promise<UtteranceInterpretationResult>;
}

export async function createLivePipeline(options?: {
  preferredTarget?: EngineProcessingTarget;
  deviceReport?: DeviceCapabilityReport | null;
}): Promise<LivePipelineBundle> {
  const preferred = options?.preferredTarget || 'internal_server';
  const report = options?.deviceReport || null;

  let resolvedTarget: EngineProcessingTarget = 'internal_server';
  let fallbackReason: string | null = null;

  let asr: LiveAsrProvider = new InternalServerAsrEngine();
  let mt: LiveMtProvider = new InternalServerMtEngine();
  const tts: LiveTtsProvider = new InternalServerTtsEngine();

  if (preferred === 'client_local') {
    const hasLocalBridge =
      typeof window !== 'undefined' && Boolean(window.__SIMPLIFY_LIVE_LOCAL_ONNX_BRIDGE__);
    const [hasAsrCache, hasMtCache] = await Promise.all([
      hasVerifiedCachedModel('whisper-onnx-base'),
      hasVerifiedCachedModel('opus-mt-onnx'),
    ]);

    if (!report?.offlineEligible) {
      fallbackReason = report?.reason || i18n.t('simplifyLive.errors.pipelineDeviceNotEligible');
    } else if (!hasLocalBridge || !hasAsrCache || !hasMtCache) {
      fallbackReason = i18n.t('simplifyLive.errors.pipelineModelsNotPreloaded');
    } else {
      resolvedTarget = 'client_local';
      asr = new ClientLocalAsrEngine();
      mt = new ClientLocalMtEngine();
    }
  }

  return {
    resolvedTarget,
    fallbackReason,
    asr,
    mt,
    tts,
    async interpretUtterance({
      audioBlob,
      sourceLang,
      targetLang,
      enableVoiceOutput = true,
      onAsrComplete,
      onMtComplete,
      signal,
    }) {
      const asrResult = await asr.transcribe({ audioBlob, sourceLang, signal });
      onAsrComplete?.(asrResult);

      if (!asrResult.text.trim()) {
        return {
          asr: asrResult,
          mt: {
            translatedText: '',
            sourceLang,
            targetLang,
            durationMs: 0,
            modelId: 'none',
            license: 'N/A',
            engineTarget: resolvedTarget,
          },
          tts: null,
          ttsSkippedReason: i18n.t('simplifyLive.errors.noSpeechDetected'),
        };
      }

      const mtResult = await mt.translate({
        text: asrResult.text,
        sourceLang,
        targetLang,
        signal,
      });
      onMtComplete?.(mtResult);

      if (!enableVoiceOutput || !mtResult.translatedText.trim()) {
        return {
          asr: asrResult,
          mt: mtResult,
          tts: null,
          ttsSkippedReason: enableVoiceOutput
            ? i18n.t('simplifyLive.errors.emptyTranslatedText')
            : i18n.t('simplifyLive.errors.subtitlesOnlyMode'),
        };
      }

      try {
        const ttsResult = await tts.synthesize({
          text: mtResult.translatedText,
          lang: targetLang,
          signal,
        });
        return {
          asr: asrResult,
          mt: mtResult,
          tts: ttsResult,
          ttsSkippedReason: null,
        };
      } catch (err) {
        // If TTS is unavailable for a language (e.g. Arabic/Swahili on CPU profile),
        // preserve subtitles instead of discarding ASR + MT work.
        if (err instanceof LiveEngineError && err.statusCode === 422) {
          return {
            asr: asrResult,
            mt: mtResult,
            tts: null,
            ttsSkippedReason: err.message,
          };
        }
        throw err;
      }
    },
  };
}

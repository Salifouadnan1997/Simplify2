/**
 * Simplify Live — Mode A Hook (Continuous Streaming Personal Interpreter)
 *
 * Upgraded streaming architecture:
 * 1. Continuous audio / SpeechRecognition capture with NO artificial phrase duration cap.
 * 2. Progressive clause segmentation while still speaking (`StreamingTranscriptTracker`):
 *    first coherent clause starts MT + TTS immediately while subsequent clauses keep
 *    streaming concurrently in strict chronological order.
 * 3. Strict unidirectional voice isolation:
 *    - When listening to the interlocutor, ONLY `interlocutorLang -> userLang` runs
 *      (user voice / TTS output is never re-transcribed or swapped mid-turn).
 *    - When user replies ("Parler"), interlocutor capture/playback halts immediately.
 * 4. Ordered FIFO TTS queue + pause/resume + instant barge-in + real latency telemetry.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getLanguageDisplayName } from '../../../i18n';
import { getLivePipelineStateLabel } from '../utils/liveI18n';
import {
  LIVE_MIC_PROFILES,
  LiveMicrophoneCapture,
  ensureMicrophonePermissionGranted,
  type LiveMicSensitivityProfile,
} from '../audio/liveAudioCapture';
import { LiveAudioPlayer } from '../audio/liveAudioPlayback';
import {
  LiveBrowserSpeechCapture,
  isBrowserSpeechRecognitionSupported,
} from '../audio/liveBrowserSpeechCapture';
import {
  LiveBrowserSpeechSynthesizer,
  isBrowserTtsSupported,
  prewarmOfflineTtsAudioCache,
  subscribeHeadphoneStatus,
  unlockLiveAudioOutput,
  type PlaybackIssueCode,
} from '../audio/liveBrowserSpeechSynthesis';
import { createLivePipeline } from '../engines/livePipelineFactory';
import { LiveEngineError } from '../engines/engineContracts';
import {
  parseJsonSafe,
  setLiveInferenceSessionCredentials,
} from '../engines/internalServerEngines';
import {
  formatLiveNetworkError,
  translateTextFreeHybrid,
} from '../engines/freeHybridEngines';
import {
  LiveLatencyMonitor,
  StreamingTranscriptTracker,
  TtsEchoGuard,
  extractIncrementalDelta,
} from '../engines/liveProgressivePipeline';
import {
  ControlledRecoveryController,
  SegmentLifecycleTracker,
} from '../engines/livePipelineState';
import {
  clearAllCachedModels,
  listCachedModels,
  type CachedModelManifestEntry,
} from '../services/liveModelCacheService';
import { getPersonalDictionaryHintsForServer } from '../services/personalDictionaryService';
import {
  clearLocalOnnxCache,
  downloadLocalOpusMtOnnx,
  downloadLocalWhisperOnnx,
  ensureLocalOnnxReadyForPair,
  isLocalOnnxReadyForPair,
  listDownloadedOnnxIds,
  resolveMtStepsForPair,
  subscribeLocalOnnxRegistry,
  transcribeAudioLocalOnnx,
  translateTextLocalOnnx,
  type OnnxDownloadProgress,
} from '../services/browserOnnxRuntime';
import {
  fetchSystemEngineMode,
  getCachedSystemEngineConfig,
  getCachedSystemEngineMode,
  setUserPreferredEngineMode,
  subscribeSystemEngineMode,
  type SystemEngineMode,
} from '../../../services/systemEngineModeService';
import { useCapabilityProbe } from './useCapabilityProbe';
import type {
  EngineProcessingTarget,
  LiveLanguageCapability,
  LivePipelineState,
  LiveSubtitleEntry,
  StageLatencyMetrics,
} from '../types/liveTypes';

export type PersonalInterpreterTurnState =
  | 'idle'
  | 'listening_interlocutor'
  | 'listening_user_reply'
  | 'processing'
  | 'speaking_translation';

export type PersonalSpeakerRole = 'interlocutor' | 'user';

export interface LiveBackendStatus {
  reachable: boolean;
  operational?: boolean;
  profile: string;
  gpuTtsEnabled: boolean;
  engines?: {
    asr?: { ready: boolean; modelId?: string; reason?: string };
    mt?: { ready: boolean; modelId?: string; reason?: string };
    tts?: { ready: boolean; modelId?: string; reason?: string; reachable?: boolean };
  };
  detail: string;
}

const MODE_A_SESSION_STORAGE_KEY = 'simplify_live_mode_a_session_v1';

export function usePersonalInterpreter() {
  const { t, i18n } = useTranslation();
  const { report: deviceReport, isProbing: isProbingDevice } = useCapabilityProbe();

  const [turnState, setTurnState] = useState<PersonalInterpreterTurnState>('idle');
  const [activeSpeakerRole, setActiveSpeakerRole] = useState<PersonalSpeakerRole | null>(null);
  const [interlocutorLang, setInterlocutorLang] = useState<string>('en');
  const [userLang, setUserLang] = useState<string>('fr');
  const [micProfile, setMicProfile] = useState<LiveMicSensitivityProfile>('standard');
  const [headphonesMode, setHeadphonesMode] = useState<boolean>(false);
  const [voiceOutputPaused, setVoiceOutputPaused] = useState<boolean>(false);
  const [voiceOutputEnabled, setVoiceOutputEnabled] = useState<boolean>(true);
  const [systemEngineMode, setSystemEngineMode] = useState<SystemEngineMode>(() =>
    getCachedSystemEngineMode()
  );
  const [enabledModes, setEnabledModes] = useState<SystemEngineMode[]>(() =>
    getCachedSystemEngineConfig().enabledModes
  );
  const [preferredTarget, setPreferredTarget] = useState<EngineProcessingTarget>(() =>
    getCachedSystemEngineMode() === 'client_local' ? 'client_local' : 'internal_server'
  );

  const [languages, setLanguages] = useState<LiveLanguageCapability[]>([]);
  const [backendStatus, setBackendStatus] = useState<LiveBackendStatus | null>(null);
  const [cachedModels, setCachedModels] = useState<CachedModelManifestEntry[]>([]);
  const [downloadedOnnxIds, setDownloadedOnnxIds] = useState<string[]>(() =>
    listDownloadedOnnxIds()
  );
  const [isDownloadingOnnx, setIsDownloadingOnnx] = useState<boolean>(false);
  const [onnxDownloadProgress, setOnnxDownloadProgress] =
    useState<OnnxDownloadProgress | null>(null);
  const [isLoadingMeta, setIsLoadingMeta] = useState<boolean>(true);

  const [subtitles, setSubtitles] = useState<LiveSubtitleEntry[]>([]);
  const [liveDraft, setLiveDraft] = useState<{
    speakerRole: PersonalSpeakerRole;
    sourceLang: string;
    text: string;
  } | null>(null);
  const [micLevel, setMicLevel] = useState<number>(0);
  const [speechDetected, setSpeechDetected] = useState<boolean>(false);
  const [isPausedSilence, setIsPausedSilence] = useState<boolean>(false);
  const [isTranslatingStream, setIsTranslatingStream] = useState<boolean>(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [engineErrorCode, setEngineErrorCode] = useState<string | null>(null);
  const [hasReplayAudio, setHasReplayAudio] = useState<boolean>(false);
  const [memoryBufferedWords, setMemoryBufferedWords] = useState<number>(0);
  const [lastLatency, setLastLatency] = useState<StageLatencyMetrics | null>(null);
  const [pipelineState, setPipelineState] = useState<LivePipelineState>('IDLE');
  const [autoplayBlocked, setAutoplayBlocked] = useState<boolean>(false);
  const [asrOnlyDiagnosticMode, setAsrOnlyDiagnosticMode] = useState<boolean>(false);
  const [recoveryInfo, setRecoveryInfo] = useState<{
    recovering: boolean;
    attempt: number;
    maxAttempts: number;
    reason: string;
  } | null>(null);

  const captureRef = useRef<LiveMicrophoneCapture | null>(null);
  const browserCaptureRef = useRef<LiveBrowserSpeechCapture | null>(null);
  const playerRef = useRef<LiveAudioPlayer | null>(null);
  const browserTtsRef = useRef<LiveBrowserSpeechSynthesizer | null>(null);
  const lastReplaySourceRef = useRef<'blob' | 'browser_tts' | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const stateRef = useRef<PersonalInterpreterTurnState>('idle');
  const pipelineStateRef = useRef<LivePipelineState>('IDLE');
  const continuousRoleRef = useRef<PersonalSpeakerRole | null>(null);
  const trackerRef = useRef<StreamingTranscriptTracker>(new StreamingTranscriptTracker());
  const echoGuardRef = useRef<TtsEchoGuard>(new TtsEchoGuard());
  const latencyMonitorRef = useRef<LiveLatencyMonitor>(new LiveLatencyMonitor());
  const lifecycleTrackerRef = useRef<SegmentLifecycleTracker>(new SegmentLifecycleTracker());
  const pcmRecoveryRef = useRef<ControlledRecoveryController>(
    new ControlledRecoveryController({ backoffMs: [300, 800, 1800], maxAttempts: 3 })
  );
  const pendingClausesMemoryRef = useRef<
    Array<{
      role: PersonalSpeakerRole;
      clauseText: string;
      rawClauseText?: string;
      sequenceNumber: number;
      sourceLang: string;
      targetLang: string;
      asrMs?: number;
      segmentCapturedAt: number;
      controller: AbortController;
    }>
  >([]);
  const isDrainingMemoryRef = useRef<boolean>(false);
  const mtOrderChainRef = useRef<Promise<void>>(Promise.resolve());
  const inFlightSegmentsRef = useRef<number>(0);
  const echoCooldownTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clauseFlushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const headphonesModeRef = useRef<boolean>(headphonesMode);
  const voiceOutputEnabledRef = useRef<boolean>(voiceOutputEnabled);
  const asrOnlyDiagnosticModeRef = useRef<boolean>(asrOnlyDiagnosticMode);
  const pcmConfirmedTextRef = useRef<string>('');
  const recentContextSentencesRef = useRef<string[]>([]);

  const browserSpeechSupported = isBrowserSpeechRecognitionSupported();
  const browserTtsSupported = isBrowserTtsSupported();

  useEffect(() => {
    headphonesModeRef.current = headphonesMode;
  }, [headphonesMode]);

  useEffect(() => {
    voiceOutputEnabledRef.current = voiceOutputEnabled;
  }, [voiceOutputEnabled]);

  useEffect(() => {
    asrOnlyDiagnosticModeRef.current = asrOnlyDiagnosticMode;
  }, [asrOnlyDiagnosticMode]);

  const setTurnStateSynced = useCallback((next: PersonalInterpreterTurnState) => {
    stateRef.current = next;
    setTurnState(next);
  }, []);

  const setPipelineStateSynced = useCallback((next: LivePipelineState) => {
    pipelineStateRef.current = next;
    setPipelineState(next);
  }, []);

  const clearEchoCooldown = useCallback(() => {
    if (echoCooldownTimerRef.current) {
      clearTimeout(echoCooldownTimerRef.current);
      echoCooldownTimerRef.current = null;
    }
  }, []);

  const clearClauseFlushTimer = useCallback(() => {
    if (clauseFlushTimerRef.current) {
      clearTimeout(clauseFlushTimerRef.current);
      clauseFlushTimerRef.current = null;
    }
  }, []);

  const syncMemoryWordCount = useCallback(() => {
    const trackerWords = trackerRef.current.getPendingWordCount();
    const queueWords = pendingClausesMemoryRef.current.reduce(
      (acc, item) => acc + item.clauseText.trim().split(/\s+/).filter(Boolean).length,
      0
    );
    setMemoryBufferedWords(trackerWords + queueWords);
  }, []);

  const syncEchoGateForTtsPlayback = useCallback(
    (isSpeaking: boolean) => {
      clearEchoCooldown();
      // With headphones, speaker output is acoustically isolated from the mic: keep full duplex open.
      if (headphonesModeRef.current) {
        browserCaptureRef.current?.setEchoGated(false);
        captureRef.current?.setEchoGated(false);
        return;
      }
      // On loudspeaker (especially mobile phone speaker), gate mic capture during TTS + acoustic tail
      // so the device's own translated voice is never re-transcribed as garbled phonetics.
      if (isSpeaking) {
        browserCaptureRef.current?.setEchoGated(true);
        captureRef.current?.setEchoGated(true);
      } else {
        echoCooldownTimerRef.current = setTimeout(() => {
          echoCooldownTimerRef.current = null;
          browserCaptureRef.current?.setEchoGated(false);
          captureRef.current?.setEchoGated(false);
        }, 380);
      }
    },
    [clearEchoCooldown]
  );

  const refreshCachedModelsList = useCallback(() => {
    setCachedModels(listCachedModels());
  }, []);

  const ensureModeASession = useCallback(async (): Promise<{
    sessionId: string;
    guestToken: string;
  } | null> => {
    if (typeof sessionStorage !== 'undefined') {
      try {
        const raw = sessionStorage.getItem(MODE_A_SESSION_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as { sessionId?: string; guestToken?: string };
          if (parsed.sessionId && parsed.guestToken) {
            const probe = await fetch(
              `/api/live-interpreter/sessions/${encodeURIComponent(
                parsed.sessionId
              )}?token=${encodeURIComponent(parsed.guestToken)}`
            );
            if (probe.ok) {
              setLiveInferenceSessionCredentials(parsed.sessionId, parsed.guestToken);
              return { sessionId: parsed.sessionId, guestToken: parsed.guestToken };
            }
          }
        }
      } catch {
        // Recreate below
      }
    }

    try {
      const res = await fetch('/api/live-interpreter/personal-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userLang,
          interlocutorLang,
        }),
      });
      if (!res.ok) return null;
      const json = await parseJsonSafe<{
        session?: { sessionId: string; guestToken: string };
      }>(res, t('simplifyLive.errors.sessionModeACreateFailed'));
      if (json.session?.sessionId && json.session?.guestToken) {
        if (typeof sessionStorage !== 'undefined') {
          sessionStorage.setItem(MODE_A_SESSION_STORAGE_KEY, JSON.stringify(json.session));
        }
        setLiveInferenceSessionCredentials(json.session.sessionId, json.session.guestToken);
        return json.session;
      }
      return null;
    } catch {
      return null;
    }
  }, [interlocutorLang, userLang]);

  const refreshServerStatus = useCallback(async (): Promise<LiveBackendStatus | null> => {
    setIsLoadingMeta(true);
    refreshCachedModelsList();
    try {
      const [statusRes, langsRes] = await Promise.all([
        fetch('/api/live-interpreter/status'),
        fetch('/api/live-interpreter/languages'),
      ]);

      let latestHealth: LiveBackendStatus | null = null;
      if (statusRes.ok) {
        const statusJson = await parseJsonSafe<{
          health?: LiveBackendStatus;
        }>(statusRes, t('simplifyLive.errors.statusReadFailed'));
        if (statusJson.health) {
          latestHealth = statusJson.health;
          setBackendStatus(statusJson.health);
        }
      }

      if (langsRes.ok) {
        const langsJson = await parseJsonSafe<{
          languages?: LiveLanguageCapability[];
        }>(langsRes, t('simplifyLive.errors.languagesLoadFailed'));
        if (Array.isArray(langsJson.languages)) {
          setLanguages(langsJson.languages);
        }
      }
      return latestHealth;
    } catch {
      const fallback: LiveBackendStatus = {
        reachable: false,
        operational: false,
        profile: 'cpu',
        gpuTtsEnabled: false,
        detail: t('simplifyLive.errors.serverUnreachable'),
      };
      setBackendStatus(fallback);
      return fallback;
    } finally {
      setIsLoadingMeta(false);
    }
  }, [refreshCachedModelsList, t]);

  const retryInternalEngines = useCallback(async (): Promise<boolean> => {
    setEngineErrorCode(null);
    setErrorMessage(null);
    setStatusNotice(t('simplifyLive.common.checkingInternalEngines'));
    const health = await refreshServerStatus();
    if (health?.operational) {
      setPipelineStateSynced('IDLE');
      setStatusNotice(t('simplifyLive.common.internalEnginesOperational'));
      return true;
    }
    const nextCode = !health?.reachable
      ? 'ASR_ENGINE_UNAVAILABLE'
      : !health.engines?.asr?.ready
        ? 'ASR_ENGINE_UNAVAILABLE'
        : !health.engines?.mt?.ready
          ? 'MT_ENGINE_UNAVAILABLE'
          : 'TTS_ENGINE_UNAVAILABLE';
    setEngineErrorCode(nextCode);
    setErrorMessage(
      health?.detail || t('simplifyLive.common.internalEnginesNotReady')
    );
    setStatusNotice(null);
    return false;
  }, [refreshServerStatus, setPipelineStateSynced, t]);

  useEffect(() => {
    void ensureModeASession();
    void refreshServerStatus();
    void fetchSystemEngineMode().then(({ mode, enabledModes: allowed }) => {
      setEnabledModes(allowed);
      setSystemEngineMode(mode);
      setPreferredTarget(mode === 'client_local' ? 'client_local' : 'internal_server');
    });
    const unsubscribeMode = subscribeSystemEngineMode((nextMode, config) => {
      setEnabledModes(config.enabledModes);
      setSystemEngineMode(nextMode);
      setPreferredTarget(nextMode === 'client_local' ? 'client_local' : 'internal_server');
    });

    const unsubscribeRegistry = subscribeLocalOnnxRegistry(() => {
      setDownloadedOnnxIds(listDownloadedOnnxIds());
    });

    const unsubscribeHeadphones = subscribeHeadphoneStatus((connected) => {
      if (connected) {
        headphonesModeRef.current = true;
        setHeadphonesMode(true);
      }
    });

    void prewarmOfflineTtsAudioCache([interlocutorLang, userLang]);

    const capture = new LiveMicrophoneCapture();
    const browserCapture = new LiveBrowserSpeechCapture();
    const player = new LiveAudioPlayer();
    const browserTts = new LiveBrowserSpeechSynthesizer();
    captureRef.current = capture;
    browserCaptureRef.current = browserCapture;
    playerRef.current = player;
    browserTtsRef.current = browserTts;

    const unsubBrowserTts = browserTts.onSpeakingStateChange((speaking) => {
      syncEchoGateForTtsPlayback(speaking);
      if (speaking) {
        setTurnStateSynced('speaking_translation');
        setPipelineStateSynced('PLAYING');
      } else if (continuousRoleRef.current) {
        setTurnStateSynced(
          continuousRoleRef.current === 'interlocutor'
            ? 'listening_interlocutor'
            : 'listening_user_reply'
        );
        setPipelineStateSynced('LISTENING');
      } else if (stateRef.current === 'speaking_translation') {
        setTurnStateSynced('idle');
        setPipelineStateSynced('IDLE');
      }
    });

    const unsubBlobPlayer = player.onPlaybackStateChange((playing) => {
      syncEchoGateForTtsPlayback(playing);
      if (playing) {
        setTurnStateSynced('speaking_translation');
        setPipelineStateSynced('PLAYING');
      } else if (continuousRoleRef.current) {
        setTurnStateSynced(
          continuousRoleRef.current === 'interlocutor'
            ? 'listening_interlocutor'
            : 'listening_user_reply'
        );
        setPipelineStateSynced('LISTENING');
      } else if (stateRef.current === 'speaking_translation') {
        setTurnStateSynced('idle');
        setPipelineStateSynced('IDLE');
      }
    });

    const handlePlaybackIssue = (issue: PlaybackIssueCode, message: string) => {
      if (issue === 'AUTOPLAY_BLOCKED') {
        setAutoplayBlocked(true);
        setStatusNotice(message);
      } else if (issue === 'TTS_STALL' || issue === 'PLAYBACK_ERROR') {
        setStatusNotice(message);
      }
    };
    const unsubTtsIssue = browserTts.onPlaybackIssue(handlePlaybackIssue);
    const unsubPlayerIssue = player.onPlaybackIssue(handlePlaybackIssue);

    return () => {
      unsubBrowserTts();
      unsubBlobPlayer();
      unsubTtsIssue();
      unsubPlayerIssue();
      clearEchoCooldown();
      clearClauseFlushTimer();
      unsubscribeMode();
      unsubscribeRegistry();
      unsubscribeHeadphones();
      continuousRoleRef.current = null;
      abortRef.current?.abort();
      capture.stop(false);
      browserCapture.abort();
      player.clearHistory();
      browserTts.clearHistory();
    };
  }, [
    clearClauseFlushTimer,
    clearEchoCooldown,
    refreshServerStatus,
    setPipelineStateSynced,
    setTurnStateSynced,
    syncEchoGateForTtsPlayback,
  ]);

  const asrLanguages = useMemo(
    () => languages.filter((l) => l.asr.supported && l.mt.supported),
    [languages]
  );

  const targetLanguages = useMemo(
    () => languages.filter((l) => l.mt.supported),
    [languages]
  );

  const selectedTargetCapability = useMemo(
    () => languages.find((l) => l.code === userLang) || null,
    [languages, userLang]
  );

  const shouldUseHybridBrowserMode = useMemo(() => {
    if (preferredTarget === 'client_local') return browserSpeechSupported;
    if (systemEngineMode === 'internal_server') return false;
    if (backendStatus?.reachable && systemEngineMode !== 'browser_hybrid') return false;
    return browserSpeechSupported;
  }, [backendStatus?.reachable, browserSpeechSupported, preferredTarget, systemEngineMode]);

  const localOnnxStatus = useMemo(
    () => isLocalOnnxReadyForPair(interlocutorLang, userLang),
    [downloadedOnnxIds, interlocutorLang, userLang]
  );

  const voiceOutputPossible = Boolean(
    selectedTargetCapability?.tts.supported ||
      (systemEngineMode !== 'internal_server' &&
        (shouldUseHybridBrowserMode || preferredTarget === 'client_local') &&
        browserTtsSupported)
  );

  /**
   * Enqueues one or more coherent clauses into the Continuous Speech Memory Queue (`pendingClausesMemoryRef`).
   * If the user speaks ahead while a translation is in progress, all subsequent clauses are preserved
   * in memory and automatically coalesced into unified sentences so no word is ever lost and TTS never stutters.
   */
  const enqueueClauseForTranslationAndSpeech = useCallback(
    (params: {
      role: PersonalSpeakerRole;
      clauseText: string;
      rawClauseText?: string;
      sequenceNumber: number;
      sourceLang: string;
      targetLang: string;
      asrMs?: number;
      segmentCapturedAt: number;
      controller: AbortController;
    }) => {
      const cleanClause = (params.clauseText || '').trim();
      if (!cleanClause || params.controller.signal.aborted) return;

      // Strict echo / feedback protection on loudspeaker: ignore clauses matching TTS spoken on this device
      if (
        !headphonesModeRef.current &&
        echoGuardRef.current.isLikelyEcho(cleanClause)
      ) {
        return;
      }

      pendingClausesMemoryRef.current.push({
        ...params,
        clauseText: cleanClause,
      });
      syncMemoryWordCount();

      if (isDrainingMemoryRef.current) {
        return;
      }

      isDrainingMemoryRef.current = true;
      mtOrderChainRef.current = mtOrderChainRef.current
        .then(async () => {
          while (pendingClausesMemoryRef.current.length > 0) {
            const firstItem = pendingClausesMemoryRef.current.shift();
            if (!firstItem) break;
            if (firstItem.controller.signal.aborted) {
              continue;
            }

            // Coalesce any additional clauses spoken by the user while previous translation was running (up to ~38 words)
            const batched = [firstItem];
            let mergedText = firstItem.clauseText;
            let mergedRawText = firstItem.rawClauseText || firstItem.clauseText;
            let mergedWordsCount = mergedText.split(/\s+/).filter(Boolean).length;

            while (pendingClausesMemoryRef.current.length > 0) {
              const nextCandidate = pendingClausesMemoryRef.current[0];
              if (
                nextCandidate.controller.signal.aborted ||
                nextCandidate.role !== firstItem.role ||
                nextCandidate.sourceLang !== firstItem.sourceLang ||
                nextCandidate.targetLang !== firstItem.targetLang
              ) {
                break;
              }
              const nextWords = nextCandidate.clauseText.split(/\s+/).filter(Boolean).length;
              if (mergedWordsCount + nextWords > 38) {
                break;
              }
              pendingClausesMemoryRef.current.shift();
              batched.push(nextCandidate);
              mergedText = `${mergedText} ${nextCandidate.clauseText}`.replace(/\s+/g, ' ').trim();
              mergedRawText = `${mergedRawText} ${nextCandidate.rawClauseText || nextCandidate.clauseText}`
                .replace(/\s+/g, ' ')
                .trim();
              mergedWordsCount += nextWords;
            }

            syncMemoryWordCount();

            const {
              role,
              sequenceNumber,
              sourceLang,
              targetLang,
              asrMs,
              segmentCapturedAt,
              controller,
            } = firstItem;
            const cleanBatchClause = mergedText.trim();
            const rawBatchClause = mergedRawText.trim();
            if (!cleanBatchClause || controller.signal.aborted) continue;

            const entryId = `live_${Date.now()}_${sequenceNumber}_${Math.random()
              .toString(36)
              .slice(2, 6)}`;

            // ASR-Only Diagnostic Isolation Mode: bypass MT & TTS completely so ASR fidelity
            // can be audited independently of translation or voice synthesis.
            if (asrOnlyDiagnosticModeRef.current) {
              lifecycleTrackerRef.current.mark(entryId, 'recognized');
              const asrMetrics: StageLatencyMetrics = {
                asrMs: typeof asrMs === 'number' && asrMs > 0 ? asrMs : undefined,
                totalFirstOutputMs: Math.round(performance.now() - segmentCapturedAt),
                engineTarget:
                  preferredTarget === 'client_local'
                    ? 'client_local'
                    : systemEngineMode === 'internal_server'
                      ? 'internal_server'
                      : 'browser_hybrid',
                recordedAt: Date.now(),
              };
              latencyMonitorRef.current.record(asrMetrics);
              setLastLatency(asrMetrics);
              setSubtitles((prev) => [
                ...prev,
                {
                  id: entryId,
                  speakerRole: role,
                  sourceLang,
                  targetLang,
                  sourceText: cleanBatchClause,
                  rawSourceText: rawBatchClause,
                  translatedText: '',
                  asrOnlyMode: true,
                  sequenceNumber,
                  isPartial: false,
                  pipelineStage: 'recognized',
                  createdAt: Date.now(),
                  ttsReplayAvailable: false,
                  latencyMetrics: asrMetrics,
                },
              ]);
              if (continuousRoleRef.current) {
                setPipelineStateSynced('LISTENING');
              }
              continue;
            }

            inFlightSegmentsRef.current += 1;
            setIsTranslatingStream(true);
            setErrorMessage(null);
            setEngineErrorCode(null);
            lifecycleTrackerRef.current.mark(entryId, 'recognized');
            if (pipelineStateRef.current !== 'PLAYING') {
              setPipelineStateSynced('TRANSLATING');
            }

            setSubtitles((prev) => [
              ...prev,
              {
                id: entryId,
                speakerRole: role,
                sourceLang,
                targetLang,
                sourceText: cleanBatchClause,
                rawSourceText: rawBatchClause,
                translatedText: '',
                sequenceNumber,
                isPartial: true,
                pipelineStage: 'recognized',
                createdAt: Date.now(),
                ttsReplayAvailable: false,
              },
            ]);

            const runSingleMtAttempt = async () => {
              if (preferredTarget === 'client_local') {
                return translateTextLocalOnnx({
                  text: cleanBatchClause,
                  sourceLang,
                  targetLang,
                });
              }
              const glossaryHints = getPersonalDictionaryHintsForServer(sourceLang);
              const recentContext = recentContextSentencesRef.current.slice(-2).join(' ').trim();
              return translateTextFreeHybrid({
                text: cleanBatchClause,
                sourceLang,
                targetLang,
                glossary: glossaryHints.length > 0 ? glossaryHints : undefined,
                recentContext: recentContext || undefined,
                signal: controller.signal,
              });
            };

            const mtStartedAt = performance.now();
            try {
              let mt;
              try {
                mt = await runSingleMtAttempt();
              } catch (firstErr: unknown) {
                if (
                  controller.signal.aborted ||
                  (firstErr as { name?: string })?.name === 'AbortError'
                ) {
                  throw firstErr;
                }
                mt = await runSingleMtAttempt();
              }
              if (controller.signal.aborted) continue;

              const mtMs = Math.round(performance.now() - mtStartedAt);
              const translated = (mt.translatedText || '').trim();
              const isStrictInternal = systemEngineMode === 'internal_server';
              const replayPossible =
                Boolean(translated) && (isStrictInternal || browserTtsSupported);
              const canAutoSpeak = voiceOutputEnabledRef.current && replayPossible;

              lifecycleTrackerRef.current.mark(entryId, 'translated');

              const baseMetrics: StageLatencyMetrics = {
                asrMs: typeof asrMs === 'number' && asrMs > 0 ? asrMs : undefined,
                mtMs,
                totalFirstOutputMs: Math.round(performance.now() - segmentCapturedAt),
                engineTarget:
                  preferredTarget === 'client_local'
                    ? 'client_local'
                    : systemEngineMode === 'internal_server'
                      ? 'internal_server'
                      : 'browser_hybrid',
                recordedAt: Date.now(),
              };
              latencyMonitorRef.current.record(baseMetrics);
              setLastLatency(baseMetrics);

              // Immediately register translated utterance for mobile audio replay button!
              if (replayPossible && browserTtsRef.current) {
                browserTtsRef.current.rememberUtterance(translated, targetLang);
                lastReplaySourceRef.current = 'browser_tts';
                setHasReplayAudio(true);
              }

              // Always preserve faithful ASR transcript (never overwrite spoken words with LLM paraphrase)
              const displaySourceText = cleanBatchClause;
              if (displaySourceText) {
                recentContextSentencesRef.current = [
                  ...recentContextSentencesRef.current.slice(-2),
                  displaySourceText,
                ];
              }
              const finalized: LiveSubtitleEntry = {
                id: entryId,
                speakerRole: role,
                sourceLang,
                targetLang,
                sourceText: displaySourceText,
                rawSourceText: rawBatchClause,
                translatedText: translated,
                sequenceNumber,
                isPartial: false,
                pipelineStage: canAutoSpeak ? 'audioGenerated' : 'translated',
                createdAt: Date.now(),
                ttsReplayAvailable: replayPossible,
                latencyMetrics: baseMetrics,
              };

              setSubtitles((prev) =>
                prev.some((item) => item.id === entryId)
                  ? prev.map((item) => (item.id === entryId ? finalized : item))
                  : [...prev, finalized]
              );

              if (canAutoSpeak && browserTtsRef.current) {
                lifecycleTrackerRef.current.mark(entryId, 'audioGenerated');
                setPipelineStateSynced('SYNTHESIZING');
                echoGuardRef.current.recordSpokenOutput(translated);
                void browserTtsRef.current
                  .enqueueSpeak({
                    text: translated,
                    lang: targetLang,
                    dedupeKey: `modeA_${entryId}`,
                    rememberForReplay: true,
                    offlineOnly: preferredTarget === 'client_local',
                    strictInternalOnly: isStrictInternal,
                    onStrictError: (code, message) => {
                      setEngineErrorCode(code || 'TTS_ENGINE_UNAVAILABLE');
                      setErrorMessage(message);
                    },
                    onLatencyMeasured: (ttsMs) => {
                      const enriched: StageLatencyMetrics = {
                        ...baseMetrics,
                        ttsMs,
                        totalFirstOutputMs: Math.round(performance.now() - segmentCapturedAt),
                      };
                      latencyMonitorRef.current.record(enriched);
                      setLastLatency(enriched);
                    },
                    onComplete: (spoken) => {
                      if (spoken) {
                        lifecycleTrackerRef.current.mark(entryId, 'audioPlayed');
                        lastReplaySourceRef.current = 'browser_tts';
                        setHasReplayAudio(true);
                      }
                    },
                  })
                  .catch(() => {
                    // Non-fatal playback error; subtitle remains displayed
                  });
              } else if (continuousRoleRef.current) {
                setPipelineStateSynced('LISTENING');
              }
            } catch (err: unknown) {
              if ((err as { name?: string })?.name === 'AbortError') {
                setSubtitles((prev) =>
                  prev.filter((item) => !(item.id === entryId && item.isPartial))
                );
                continue;
              }
              if (err instanceof LiveEngineError) {
                setEngineErrorCode(err.code);
              } else if (systemEngineMode === 'internal_server') {
                setEngineErrorCode('MT_ENGINE_UNAVAILABLE');
              }
              const msg = formatLiveNetworkError(
                err,
                t('simplifyLive.errors.segmentTranslationError')
              );
              lifecycleTrackerRef.current.mark(entryId, 'failed', msg);
              setSubtitles((prev) =>
                prev.map((item) =>
                  item.id === entryId
                    ? {
                        ...item,
                        isPartial: false,
                        pipelineStage: 'failed',
                        mtError: msg,
                      }
                    : item
                )
              );
              setErrorMessage(msg);
              if (continuousRoleRef.current) {
                setPipelineStateSynced('LISTENING');
              }
            } finally {
              inFlightSegmentsRef.current = Math.max(0, inFlightSegmentsRef.current - 1);
              if (inFlightSegmentsRef.current === 0) {
                setIsTranslatingStream(false);
              }
            }
          }
        })
        .finally(() => {
          isDrainingMemoryRef.current = false;
          syncMemoryWordCount();
        });
    },
    [
      browserTtsSupported,
      preferredTarget,
      setPipelineStateSynced,
      syncMemoryWordCount,
      systemEngineMode,
    ]
  );

  /**
   * Handles progressive PCM WAV chunk from AudioWorklet (Internal Server Python or Local ONNX fallback).
   * Never closes the continuous stream while speaker keeps speaking.
   */
  const processProgressivePcmChunk = useCallback(
    async (
      role: PersonalSpeakerRole,
      wavBlob: Blob,
      sequenceNumber: number,
      controller: AbortController
    ) => {
      if (controller.signal.aborted) return;
      const sourceLang = role === 'interlocutor' ? interlocutorLang : userLang;
      const targetLang = role === 'interlocutor' ? userLang : interlocutorLang;
      const targetCap = languages.find((l) => l.code === targetLang);
      const canTts = voiceOutputEnabledRef.current && Boolean(targetCap?.tts.supported);
      const chunkStartedAt = performance.now();

      try {
        if (preferredTarget === 'client_local') {
          ensureLocalOnnxReadyForPair(sourceLang, targetLang);

          const asrStarted = performance.now();
          const localAsr = await transcribeAudioLocalOnnx({
            audioBlob: wavBlob,
            sourceLang,
          });
          if (controller.signal.aborted || !localAsr.text.trim()) return;
          const asrMs = Math.round(performance.now() - asrStarted);

          const delta = extractIncrementalDelta(pcmConfirmedTextRef.current, localAsr.text);
          if (!delta || echoGuardRef.current.isLikelyEcho(delta)) return;
          pcmConfirmedTextRef.current = `${pcmConfirmedTextRef.current} ${delta}`.trim();

          setLiveDraft({
            speakerRole: role,
            sourceLang,
            text: pcmConfirmedTextRef.current,
          });

          const readyClauses = trackerRef.current.pushRecognizedDelta(delta, {
            flushAll: true,
          });
          for (const c of readyClauses) {
            enqueueClauseForTranslationAndSpeech({
              role,
              clauseText: c.text,
              sequenceNumber: c.sequenceNumber,
              sourceLang,
              targetLang,
              asrMs,
              segmentCapturedAt: chunkStartedAt,
              controller,
            });
          }
          return;
        }

        const pipeline = await createLivePipeline({
          preferredTarget,
          deviceReport,
        });

        const entryId = `live_pcm_${Date.now()}_${sequenceNumber}`;
        inFlightSegmentsRef.current += 1;
        setIsTranslatingStream(true);

        const result = await pipeline.interpretUtterance({
          audioBlob: wavBlob,
          sourceLang,
          targetLang,
          enableVoiceOutput: canTts,
          signal: controller.signal,
          onAsrComplete: (asr) => {
            const txt = (asr.text || '').trim();
            if (!txt || echoGuardRef.current.isLikelyEcho(txt)) return;
            pcmConfirmedTextRef.current = `${pcmConfirmedTextRef.current} ${txt}`.trim();
            setLiveDraft({ speakerRole: role, sourceLang, text: pcmConfirmedTextRef.current });
            setSubtitles((prev) => [
              ...prev,
              {
                id: entryId,
                speakerRole: role,
                sourceLang,
                targetLang,
                sourceText: txt,
                translatedText: '',
                sequenceNumber,
                isPartial: true,
                createdAt: Date.now(),
                ttsReplayAvailable: false,
              },
            ]);
          },
        });

        if (controller.signal.aborted) return;
        const cleanAsr = (result.asr.text || '').trim();
        if (!cleanAsr || echoGuardRef.current.isLikelyEcho(cleanAsr)) {
          setSubtitles((prev) =>
            prev.filter((item) => !(item.id === entryId && item.isPartial))
          );
          return;
        }

        const metrics: StageLatencyMetrics = {
          asrMs: result.asr.durationMs,
          mtMs: result.mt.durationMs,
          totalFirstOutputMs: Math.round(performance.now() - chunkStartedAt),
          engineTarget: 'internal_server',
          recordedAt: Date.now(),
        };
        latencyMonitorRef.current.record(metrics);
        setLastLatency(metrics);

        const finalized: LiveSubtitleEntry = {
          id: entryId,
          speakerRole: role,
          sourceLang,
          targetLang,
          sourceText: cleanAsr,
          translatedText: result.mt.translatedText,
          sequenceNumber,
          isPartial: false,
          createdAt: Date.now(),
          ttsReplayAvailable: Boolean(result.tts),
          latencyMetrics: metrics,
        };

        setSubtitles((prev) =>
          prev.some((item) => item.id === entryId)
            ? prev.map((item) => (item.id === entryId ? finalized : item))
            : [...prev, finalized]
        );

        if (result.tts && playerRef.current && voiceOutputEnabledRef.current) {
          echoGuardRef.current.recordSpokenOutput(result.mt.translatedText);
          void playerRef.current.enqueueBlob(result.tts.audioBlob, {
            rememberForReplay: true,
          });
          lastReplaySourceRef.current = 'blob';
          setHasReplayAudio(true);
        }
      } catch (err: unknown) {
        if ((err as { name?: string })?.name === 'AbortError') return;
        if (err instanceof LiveEngineError) {
          setEngineErrorCode(err.code);
        } else if (systemEngineMode === 'internal_server') {
          setEngineErrorCode('ASR_ENGINE_UNAVAILABLE');
        }
        setErrorMessage(
          formatLiveNetworkError(err, t('simplifyLive.errors.interpretationVoiceError'))
        );
      } finally {
        inFlightSegmentsRef.current = Math.max(0, inFlightSegmentsRef.current - 1);
        if (inFlightSegmentsRef.current === 0) {
          setIsTranslatingStream(false);
        }
      }
    },
    [
      deviceReport,
      enqueueClauseForTranslationAndSpeech,
      interlocutorLang,
      languages,
      preferredTarget,
      userLang,
    ]
  );

  const startPersonalPcmFallback = useCallback(
    async (
      role: PersonalSpeakerRole,
      targetListeningState: PersonalInterpreterTurnState,
      defaultNotice: string,
      controller: AbortController,
      preAcquiredStream?: MediaStream
    ) => {
      const capture = captureRef.current;
      if (!capture) return;
      const cfg = LIVE_MIC_PROFILES[micProfile];

      try {
        setPipelineStateSynced('INITIALIZING');
        await capture.start(
          {
            onLevel: (rms, activeSpeech) => {
              setMicLevel(Math.min(1, rms * 10));
              setSpeechDetected(activeSpeech);
            },
            onSpeechStateChange: (act) => {
              setIsPausedSilence(act === 'paused_silence');
              setPipelineStateSynced(act === 'speaking' ? 'SPEECH_DETECTED' : 'SILENCE');
            },
            onUtteranceReady: (wavBlob, _durationMs, meta) => {
              pcmRecoveryRef.current.markHealthy();
              setPipelineStateSynced('TRANSCRIBING');
              void processProgressivePcmChunk(
                role,
                wavBlob,
                meta?.sequenceNumber || 1,
                controller
              );
            },
            onStreamInterrupted: (reason) => {
              if (controller.signal.aborted || continuousRoleRef.current !== role) return;
              const retry = pcmRecoveryRef.current.requestRetry(reason);
              if (retry.allowed) {
                setPipelineStateSynced('RECOVERING');
                setRecoveryInfo({
                  recovering: true,
                  attempt: retry.attempt,
                  maxAttempts: retry.maxAttempts,
                  reason,
                });
                setStatusNotice(
                  t('simplifyLive.common.recoveringMic', {
                    attempt: retry.attempt,
                    max: retry.maxAttempts,
                  })
                );
                setTimeout(() => {
                  if (!controller.signal.aborted && continuousRoleRef.current === role) {
                    void startPersonalPcmFallback(
                      role,
                      targetListeningState,
                      defaultNotice,
                      controller
                    );
                  }
                }, retry.delayMs);
              } else {
                continuousRoleRef.current = null;
                setActiveSpeakerRole(null);
                setRecoveryInfo(null);
                setErrorMessage(
                  t('simplifyLive.errors.micInterruptedResume', { reason })
                );
                setStatusNotice(null);
                setTurnStateSynced('idle');
                setPipelineStateSynced('ERROR');
              }
            },
            onError: (msg) => {
              continuousRoleRef.current = null;
              setActiveSpeakerRole(null);
              setRecoveryInfo(null);
              setErrorMessage(msg);
              setStatusNotice(null);
              setTurnStateSynced('idle');
              setPipelineStateSynced('ERROR');
            },
          },
          {
            speechRmsThreshold: cfg.speechRmsThreshold,
            silenceHangoverMs: cfg.silenceHangoverMs,
            continuousStreaming: true,
            progressiveChunkMs: 3400,
          },
          preAcquiredStream
        );
        unlockLiveAudioOutput();
        pcmRecoveryRef.current.markHealthy();
        setRecoveryInfo(null);
        setErrorMessage(null);
        setTurnStateSynced(targetListeningState);
        setPipelineStateSynced('LISTENING');
        setStatusNotice(defaultNotice);
      } catch (err: unknown) {
        continuousRoleRef.current = null;
        setActiveSpeakerRole(null);
        setRecoveryInfo(null);
        setErrorMessage(
          err instanceof Error ? err.message : t('simplifyLive.errors.micOpenFailed')
        );
        setStatusNotice(null);
        setTurnStateSynced('idle');
        setPipelineStateSynced('ERROR');
      }
    },
    [micProfile, processProgressivePcmChunk, setPipelineStateSynced, setTurnStateSynced, t]
  );

  const startListeningRole = useCallback(
    async (role: PersonalSpeakerRole) => {
      clearEchoCooldown();
      clearClauseFlushTimer();
      playerRef.current?.stop();
      browserTtsRef.current?.stop();
      abortRef.current?.abort();
      captureRef.current?.stop(false);
      browserCaptureRef.current?.abort();

      trackerRef.current.reset();
      pcmRecoveryRef.current.reset();
      pcmConfirmedTextRef.current = '';
      mtOrderChainRef.current = Promise.resolve();
      inFlightSegmentsRef.current = 0;
      pendingClausesMemoryRef.current = [];
      isDrainingMemoryRef.current = false;
      setMemoryBufferedWords(0);
      setIsTranslatingStream(false);
      setVoiceOutputPaused(false);
      setIsPausedSilence(false);
      setRecoveryInfo(null);
      setLiveDraft(null);
      setErrorMessage(null);
      setEngineErrorCode(null);
      setPipelineStateSynced('INITIALIZING');
      setStatusNotice(t('simplifyLive.common.preparingVoiceEngine'));

      await ensureModeASession();

      if (systemEngineMode === 'internal_server') {
        const latestHealth =
          backendStatus?.operational && backendStatus.engines?.asr?.ready
            ? backendStatus
            : await refreshServerStatus();
        if (!latestHealth?.reachable || (!latestHealth.operational && !latestHealth.engines?.asr?.ready)) {
          continuousRoleRef.current = null;
          setActiveSpeakerRole(null);
          setEngineErrorCode('ASR_ENGINE_UNAVAILABLE');
          setErrorMessage(
            latestHealth?.engines?.asr?.reason ||
              latestHealth?.detail ||
              t('simplifyLive.errors.asrInternalUnavailable')
          );
          setStatusNotice(null);
          setTurnStateSynced('idle');
          setPipelineStateSynced('ERROR');
          return;
        }
      }

      setStatusNotice(t('simplifyLive.common.requestingMicPermission'));
      const permCheck = await ensureMicrophonePermissionGranted(
        !shouldUseHybridBrowserMode
      );
      if (!permCheck.granted) {
        continuousRoleRef.current = null;
        setActiveSpeakerRole(null);
        setMicLevel(0);
        setSpeechDetected(false);
        setStatusNotice(null);
        setErrorMessage(
          permCheck.error || t('simplifyLive.errors.micPermissionRefused')
        );
        setTurnStateSynced('idle');
        setPipelineStateSynced('ERROR');
        return;
      }

      const controller = new AbortController();
      abortRef.current = controller;

      // Strict voice separation: only capture the explicitly chosen role
      continuousRoleRef.current = role;
      setActiveSpeakerRole(role);

      const sourceLang = role === 'interlocutor' ? interlocutorLang : userLang;
      const targetLang = role === 'interlocutor' ? userLang : interlocutorLang;
      const targetListeningState: PersonalInterpreterTurnState =
        role === 'interlocutor' ? 'listening_interlocutor' : 'listening_user_reply';
      const srcDisplay = getLanguageDisplayName(sourceLang, i18n.language);
      const tgtDisplay = getLanguageDisplayName(targetLang, i18n.language);
      const defaultNotice =
        role === 'interlocutor'
          ? t('simplifyLive.personal.listeningInterlocutorNotice', {
              src: srcDisplay,
              tgt: tgtDisplay,
            })
          : t('simplifyLive.personal.listeningUserNotice', {
              src: srcDisplay,
              tgt: tgtDisplay,
            });

      if (preferredTarget === 'client_local') {
        ensureLocalOnnxReadyForPair(sourceLang, targetLang);
        void prewarmOfflineTtsAudioCache([sourceLang, targetLang]);
      }

      const flushPendingBufferedClause = (discardIfDangling = false) => {
        clearClauseFlushTimer();
        if (controller.signal.aborted) return;
        const flushed = trackerRef.current.flushRemaining({
          sourceLang,
          discardIfDangling,
        });
        syncMemoryWordCount();
        const segNow = performance.now();
        for (const clause of flushed) {
          enqueueClauseForTranslationAndSpeech({
            role,
            clauseText: clause.text,
            sequenceNumber: clause.sequenceNumber,
            sourceLang,
            targetLang,
            segmentCapturedAt: segNow,
            controller,
          });
        }
      };

      if (shouldUseHybridBrowserMode) {
        const browserCapture = browserCaptureRef.current;
        if (!browserCapture) return;

        try {
          browserCapture.start({
            sourceLang,
            micProfile,
            continuousStream: true,
            callbacks: {
              onStart: () => {
                unlockLiveAudioOutput();
                setErrorMessage(null);
                setRecoveryInfo(null);
                setTurnStateSynced(targetListeningState);
                setPipelineStateSynced('LISTENING');
                setStatusNotice(defaultNotice);
              },
              onPermissionDenied: () => {
                void startPersonalPcmFallback(
                  role,
                  targetListeningState,
                  defaultNotice,
                  controller
                );
              },
              onSpeechDetected: (detected) => {
                setSpeechDetected(detected);
                setMicLevel(detected ? 0.65 : 0.15);
              },
              onActivityStateChange: (act) => {
                setIsPausedSilence(act === 'paused_silence');
                if (act === 'paused_silence') {
                  flushPendingBufferedClause();
                }
              },
              onRecoveryStateChange: (recovering, info) => {
                if (recovering && info) {
                  setRecoveryInfo({ recovering: true, ...info });
                  setPipelineStateSynced('RECOVERING');
                  setStatusNotice(
                    t('simplifyLive.common.recoveringMic', {
                      attempt: info.attempt,
                      max: info.maxAttempts,
                    })
                  );
                } else {
                  setRecoveryInfo(null);
                }
              },
              onPipelineStateHint: (hint) => {
                if (stateRef.current !== 'speaking_translation') {
                  setPipelineStateSynced(hint);
                }
              },
              onInterimText: (fullDisplayText) => {
                clearClauseFlushTimer();
                setLiveDraft({ speakerRole: role, sourceLang, text: fullDisplayText });
              },
              onFinalSegment: (deltaText, _fullConfirmed, meta) => {
                clearClauseFlushTimer();
                const segCapturedAt = performance.now();
                // Do NOT force-flush on Chromium rollover so mid-sentence restarts
                // never chop words into isolated single-word cards.
                const shouldFlush =
                  meta?.source === 'pause' ||
                  meta?.source === 'manual';
                const clauses = trackerRef.current.pushRecognizedDelta(deltaText, {
                  flushAll: shouldFlush,
                  allowSoftConjunctionSplit: true,
                  minWordsToEmit: shouldFlush ? 1 : 5,
                  sourceLang,
                });
                syncMemoryWordCount();
                for (const clause of clauses) {
                  enqueueClauseForTranslationAndSpeech({
                    role,
                    clauseText: clause.text,
                    rawClauseText: meta?.rawTranscript || deltaText,
                    sequenceNumber: clause.sequenceNumber,
                    sourceLang,
                    targetLang,
                    asrMs: meta?.asrMs,
                    segmentCapturedAt: segCapturedAt,
                    controller,
                  });
                }
                if (trackerRef.current.getPendingBuffer()) {
                  clauseFlushTimerRef.current = setTimeout(() => {
                    flushPendingBufferedClause(false);
                  }, 2200);
                }
              },
              onTranscriptReady: (_fullTranscript, meta) => {
                clearClauseFlushTimer();
                setLiveDraft(null);
                setMicLevel(0);
                setSpeechDetected(false);
                setIsPausedSilence(false);

                const remaining = trackerRef.current.flushRemaining({
                  sourceLang,
                  discardIfDangling: true,
                });
                syncMemoryWordCount();
                const segCapturedAt = performance.now();
                for (const clause of remaining) {
                  enqueueClauseForTranslationAndSpeech({
                    role,
                    clauseText: clause.text,
                    sequenceNumber: clause.sequenceNumber,
                    sourceLang,
                    targetLang,
                    segmentCapturedAt: segCapturedAt,
                    controller,
                  });
                }

                if (meta?.reason === 'manual' || continuousRoleRef.current !== role) {
                  continuousRoleRef.current = null;
                  setActiveSpeakerRole(null);
                  setRecoveryInfo(null);
                  setTurnStateSynced('idle');
                  setPipelineStateSynced('STOPPED');
                  setStatusNotice(
                    remaining.length > 0 || trackerRef.current.getConfirmedTranscript()
                      ? t('simplifyLive.personal.interpretationFinished')
                      : t('simplifyLive.personal.listeningStopped')
                  );
                }
              },
              onError: (msg) => {
                clearClauseFlushTimer();
                continuousRoleRef.current = null;
                setLiveDraft(null);
                setMicLevel(0);
                setSpeechDetected(false);
                setIsPausedSilence(false);
                setRecoveryInfo(null);
                setErrorMessage(msg);
                setStatusNotice(null);
                setActiveSpeakerRole(null);
                setTurnStateSynced('idle');
                setPipelineStateSynced('ERROR');
              },
            },
          });
        } catch (err: unknown) {
          void startPersonalPcmFallback(
            role,
            targetListeningState,
            defaultNotice,
            controller
          );
          void err;
        }
        return;
      }

      if (
        preferredTarget !== 'client_local' &&
        systemEngineMode !== 'internal_server' &&
        !backendStatus?.reachable &&
        !browserSpeechSupported
      ) {
        if (permCheck.stream) {
          permCheck.stream.getTracks().forEach((t) => {
            try {
              t.stop();
            } catch {}
          });
        }
        continuousRoleRef.current = null;
        setActiveSpeakerRole(null);
        setErrorMessage(
          t('simplifyLive.errors.browserSpeechUnsupportedWithServer')
        );
        setStatusNotice(null);
        setTurnStateSynced('idle');
        setPipelineStateSynced('ERROR');
        return;
      }

      await startPersonalPcmFallback(
        role,
        targetListeningState,
        defaultNotice,
        controller,
        permCheck.stream
      );
    },
    [
      backendStatus,
      browserSpeechSupported,
      clearClauseFlushTimer,
      clearEchoCooldown,
      enqueueClauseForTranslationAndSpeech,
      ensureModeASession,
      interlocutorLang,
      micProfile,
      preferredTarget,
      refreshServerStatus,
      setPipelineStateSynced,
      setTurnStateSynced,
      shouldUseHybridBrowserMode,
      startPersonalPcmFallback,
      syncMemoryWordCount,
      systemEngineMode,
      userLang,
    ]
  );

  const updateMicProfile = useCallback((nextProfile: LiveMicSensitivityProfile) => {
    setMicProfile(nextProfile);
    captureRef.current?.updateSensitivity(nextProfile);
    browserCaptureRef.current?.updateSensitivity(nextProfile);
  }, []);

  const clearLocalModelCache = useCallback(async () => {
    await Promise.all([clearAllCachedModels(), clearLocalOnnxCache()]);
    setDownloadedOnnxIds([]);
    refreshCachedModelsList();
  }, [refreshCachedModelsList]);

  const downloadRequiredOnnxForPair = useCallback(async () => {
    if (isDownloadingOnnx) return;
    setIsDownloadingOnnx(true);
    setErrorMessage(null);
    try {
      setStatusNotice(t('simplifyLive.common.downloadingWhisper'));
      await downloadLocalWhisperOnnx((p) => setOnnxDownloadProgress(p));
      setDownloadedOnnxIds(listDownloadedOnnxIds());

      const forwardSteps = resolveMtStepsForPair(interlocutorLang, userLang);
      const reverseSteps = resolveMtStepsForPair(userLang, interlocutorLang);
      const uniqueIds = Array.from(
        new Set([...forwardSteps, ...reverseSteps].map((s) => s.itemId))
      );

      for (const itemId of uniqueIds) {
        setStatusNotice(t('simplifyLive.common.downloadingMt', { model: itemId }));
        await downloadLocalOpusMtOnnx(itemId, (p) => setOnnxDownloadProgress(p));
        setDownloadedOnnxIds(listDownloadedOnnxIds());
      }

      await prewarmOfflineTtsAudioCache([interlocutorLang, userLang]);
      setStatusNotice(t('simplifyLive.common.offlineModelsReady'));
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : t('simplifyLive.common.offlineModelsDownloadError')
      );
      setStatusNotice(null);
    } finally {
      setIsDownloadingOnnx(false);
      setOnnxDownloadProgress(null);
    }
  }, [interlocutorLang, isDownloadingOnnx, t, userLang]);

  const startListeningInterlocutor = useCallback(async () => {
    await startListeningRole('interlocutor');
  }, [startListeningRole]);

  const activateUserReplyMode = useCallback(async () => {
    await startListeningRole('user');
  }, [startListeningRole]);

  /**
   * Manually stops microphone and flushes any remaining spoken words into the stream.
   */
  const stopAndTranslateNow = useCallback(() => {
    clearClauseFlushTimer();
    const hadRole = continuousRoleRef.current;
    continuousRoleRef.current = null;
    setRecoveryInfo(null);
    if (browserCaptureRef.current?.isActive()) {
      setMicLevel(0);
      setSpeechDetected(false);
      setIsPausedSilence(false);
      browserCaptureRef.current.stopAndFlush();
      return;
    }
    if (captureRef.current?.isActive()) {
      captureRef.current.stop(true);
      setMicLevel(0);
      setSpeechDetected(false);
      setIsPausedSilence(false);
      setLiveDraft(null);
      if (hadRole) {
        setActiveSpeakerRole(null);
        setTurnStateSynced('idle');
        setPipelineStateSynced('STOPPED');
        setStatusNotice(t('simplifyLive.personal.listeningStopped'));
      }
      return;
    }
    abortRef.current?.abort();
    abortRef.current = null;
    playerRef.current?.stop();
    browserTtsRef.current?.stop();
    setIsTranslatingStream(false);
    setLiveDraft(null);
    setActiveSpeakerRole(null);
    setTurnStateSynced('idle');
    setPipelineStateSynced('STOPPED');
    setStatusNotice(t('simplifyLive.personal.interpretationStopped'));
  }, [clearClauseFlushTimer, setPipelineStateSynced, setTurnStateSynced, t]);

  const interruptAudioPlaybackOnly = useCallback(() => {
    playerRef.current?.stop();
    browserTtsRef.current?.stop();
    setVoiceOutputPaused(false);
    setStatusNotice(t('simplifyLive.personal.voiceInterruptedListeningKept'));
  }, [t]);

  const togglePauseVoicePlayback = useCallback(() => {
    setVoiceOutputPaused((prev) => {
      const next = !prev;
      if (next) {
        browserTtsRef.current?.pauseQueue();
        playerRef.current?.pause();
      } else {
        browserTtsRef.current?.resumeQueue();
        playerRef.current?.resume();
      }
      return next;
    });
  }, []);

  const exitUserReplyMode = useCallback(() => {
    stopAndTranslateNow();
  }, [stopAndTranslateNow]);

  const speakSubtitleEntry = useCallback(
    async (entry: LiveSubtitleEntry) => {
      const cleanText = entry.translatedText?.trim();
      if (!cleanText || entry.isPartial) return;
      unlockLiveAudioOutput();
      setAutoplayBlocked(false);
      setErrorMessage(null);
      echoGuardRef.current.recordSpokenOutput(cleanText);
      try {
        lastReplaySourceRef.current = 'browser_tts';
        setHasReplayAudio(true);
        await browserTtsRef.current?.speak(cleanText, entry.targetLang, {
          rememberForReplay: true,
          offlineOnly: preferredTarget === 'client_local',
          strictInternalOnly: systemEngineMode === 'internal_server',
          onStrictError: (code, msg) => {
            setEngineErrorCode(code || 'TTS_ENGINE_UNAVAILABLE');
            setErrorMessage(msg);
          },
        });
      } catch (err: unknown) {
        setErrorMessage(
          err instanceof Error ? err.message : t('simplifyLive.errors.speakTranslationFailed')
        );
      }
    },
    [preferredTarget, systemEngineMode, t]
  );

  const replayLastTranslation = useCallback(async () => {
    unlockLiveAudioOutput();
    setAutoplayBlocked(false);
    setErrorMessage(null);
    const activeRole = continuousRoleRef.current;
    const restoreTurnState: PersonalInterpreterTurnState =
      activeRole === 'interlocutor'
        ? 'listening_interlocutor'
        : activeRole === 'user'
          ? 'listening_user_reply'
          : 'idle';
    try {
      if (!activeRole) {
        setTurnStateSynced('speaking_translation');
      }
      if (
        lastReplaySourceRef.current === 'browser_tts' &&
        browserTtsRef.current?.hasLastUtterance()
      ) {
        await browserTtsRef.current.replayLast();
      } else if (playerRef.current?.hasLastAudio()) {
        await playerRef.current.replayLast();
      } else if (browserTtsRef.current?.hasLastUtterance()) {
        await browserTtsRef.current.replayLast();
      } else {
        const latestCompleted = [...subtitles]
          .reverse()
          .find((s) => !s.isPartial && Boolean(s.translatedText?.trim()));
        if (latestCompleted) {
          await speakSubtitleEntry(latestCompleted);
        } else {
          throw new Error(t('simplifyLive.errors.noPreviousAudio'));
        }
      }
      setTurnStateSynced(restoreTurnState);
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error ? err.message : t('simplifyLive.errors.replayTranslationFailed')
      );
      setTurnStateSynced(restoreTurnState);
    }
  }, [setTurnStateSynced, speakSubtitleEntry, subtitles, t]);

  const clearSessionSubtitles = useCallback(() => {
    stopAndTranslateNow();
    trackerRef.current.reset();
    pendingClausesMemoryRef.current = [];
    isDrainingMemoryRef.current = false;
    setMemoryBufferedWords(0);
    echoGuardRef.current.clear();
    latencyMonitorRef.current.reset();
    lifecycleTrackerRef.current.reset();
    pcmRecoveryRef.current.reset();
    pcmConfirmedTextRef.current = '';
    setLastLatency(null);
    setSubtitles([]);
    setLiveDraft(null);
    playerRef.current?.clearHistory();
    browserTtsRef.current?.clearHistory();
    lastReplaySourceRef.current = null;
    setHasReplayAudio(false);
    setErrorMessage(null);
    setStatusNotice(null);
    setPipelineStateSynced('IDLE');
  }, [setPipelineStateSynced, stopAndTranslateNow]);

  const swapLanguages = useCallback(() => {
    setInterlocutorLang(userLang);
    setUserLang(interlocutorLang);
  }, [interlocutorLang, userLang]);

  const selectSystemMode = useCallback((mode: SystemEngineMode) => {
    const applied = setUserPreferredEngineMode(mode);
    setSystemEngineMode(applied);
    setPreferredTarget(applied === 'client_local' ? 'client_local' : 'internal_server');
  }, []);

  const retryUnlockAudio = useCallback(() => {
    unlockLiveAudioOutput();
    browserTtsRef.current?.resumeQueue();
    playerRef.current?.resume();
    setAutoplayBlocked(false);
    setStatusNotice(t('simplifyLive.common.audioUnlocked'));
  }, [t]);

  /**
   * Programmatic helper to submit a recognized segment (used by tests & continuous pipeline).
   */
  const pushStreamSegment = useCallback(
    (role: PersonalSpeakerRole, text: string, flushAll = false) => {
      if (!abortRef.current) {
        abortRef.current = new AbortController();
      }
      const sourceLang = role === 'interlocutor' ? interlocutorLang : userLang;
      const targetLang = role === 'interlocutor' ? userLang : interlocutorLang;
      const clauses = trackerRef.current.pushRecognizedDelta(text, { flushAll });
      syncMemoryWordCount();
      const nowPerf = performance.now();
      for (const c of clauses) {
        enqueueClauseForTranslationAndSpeech({
          role,
          clauseText: c.text,
          sequenceNumber: c.sequenceNumber,
          sourceLang,
          targetLang,
          segmentCapturedAt: nowPerf,
          controller: abortRef.current,
        });
      }
      return clauses.length;
    },
    [enqueueClauseForTranslationAndSpeech, interlocutorLang, syncMemoryWordCount, userLang]
  );

  return {
    turnState,
    pipelineState,
    pipelineStateLabel: getLivePipelineStateLabel(pipelineState, t, i18n.language),
    lifecycleStats: lifecycleTrackerRef.current.getStats(),
    recoveryInfo,
    autoplayBlocked,
    retryUnlockAudio,
    activeSpeakerRole,
    interlocutorLang,
    setInterlocutorLang,
    userLang,
    setUserLang,
    swapLanguages,
    micProfile,
    updateMicProfile,
    headphonesMode,
    setHeadphonesMode,
    voiceOutputEnabled,
    setVoiceOutputEnabled,
    asrOnlyDiagnosticMode,
    setAsrOnlyDiagnosticMode,
    voiceOutputPaused,
    togglePauseVoicePlayback,
    interruptAudioPlaybackOnly,
    systemEngineMode,
    enabledModes,
    selectSystemMode,
    preferredTarget,
    setPreferredTarget,
    languages,
    asrLanguages,
    targetLanguages,
    selectedTargetCapability,
    voiceOutputPossible,
    backendStatus,
    browserSpeechSupported,
    shouldUseHybridBrowserMode,
    cachedModels,
    downloadedOnnxIds,
    localOnnxStatus,
    isDownloadingOnnx,
    onnxDownloadProgress,
    downloadRequiredOnnxForPair,
    clearLocalModelCache,
    deviceReport,
    isProbingDevice,
    isLoadingMeta,
    subtitles,
    liveDraft,
    micLevel,
    speechDetected,
    isPausedSilence,
    isTranslatingStream,
    memoryBufferedWords,
    lastLatency,
    latencySummary: latencyMonitorRef.current.getAverageSummary(),
    statusNotice,
    errorMessage,
    engineErrorCode,
    hasReplayAudio,
    refreshServerStatus,
    retryInternalEngines,
    startListeningInterlocutor,
    stopAndTranslateNow,
    activateUserReplyMode,
    exitUserReplyMode,
    replayLastTranslation,
    speakSubtitleEntry,
    clearSessionSubtitles,
    pushStreamSegment,
  };
}

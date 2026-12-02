/**
 * Simplify Live — Browser SpeechRecognition Capture (Continuous & Single-Utterance)
 *
 * Stabilized for long real-world multilingual meetings (5–30+ minutes):
 * - Strictly separates `priorRunsConfirmedText`, `currentRunEmittedText`, and `latestInterim`.
 * - Never splits or emits unstable mid-sentence interims while speaker is talking; commits ONLY
 *   on browser `isFinal`, genuine natural pause (`1150ms`), proactive Chromium rollover, or stop.
 * - Proactive ~48s rollover timer cleanly restarts `SpeechRecognition` before Chrome's ~60s hard cut.
 * - `onstart` (5s) + silent stall (20s) watchdogs + `ControlledRecoveryController` (max 4 retries,
 *   exponential backoff [250, 600, 1500, 3000] ms) prevent deadlocks and infinite restart loops.
 * - Measures genuine ASR recognition latency (`RealAsrLatencyTracker`) instead of hardcoded 0ms.
 */

import i18n from '../../../i18n';
import type { LiveMicSensitivityProfile } from './liveAudioCapture';
import {
  collapseEngineBounceRepeats,
  endsWithDanglingToken,
  isIsolatedDanglingFragment,
  reconcileAsrRunUpdate,
} from './liveAsrStabilizer';
import {
  collapseImmediateWordRepeats,
  isNearDuplicateSegment,
  normalizeComparableText,
  stripBoundaryWordOverlap,
} from '../engines/liveProgressivePipeline';
import {
  ControlledRecoveryController,
  RealAsrLatencyTracker,
} from '../engines/livePipelineState';
import {
  applyPersonalDictionaryToTranscript,
  scorePersonalDictionaryMatch,
} from '../services/personalDictionaryService';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionResultListLike {
  length: number;
  [index: number]: SpeechRecognitionResultLike;
}

interface SpeechRecognitionEventLike extends Event {
  resultIndex: number;
  results: SpeechRecognitionResultListLike;
}

interface SpeechRecognitionErrorEventLike extends Event {
  error: string;
  message?: string;
}

interface SpeechRecognitionInstanceLike extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onstart: (() => void) | null;
  onspeechstart: (() => void) | null;
  onspeechend: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstanceLike;

const BCP47_LANG_MAP: Record<string, string> = {
  fr: 'fr-FR',
  en: 'en-US',
  es: 'es-ES',
  de: 'de-DE',
  it: 'it-IT',
  pt: 'pt-BR',
  nl: 'nl-NL',
  ru: 'ru-RU',
  ar: 'ar-SA',
  zh: 'zh-CN',
  ja: 'ja-JP',
  ko: 'ko-KR',
  sw: 'sw-KE',
  ha: 'ha-NG',
  yo: 'yo-NG',
  hi: 'hi-IN',
  tr: 'tr-TR',
  pl: 'pl-PL',
};

export function resolveSpeechBcp47Tag(langCode: string): string {
  const clean = (langCode || 'fr').toLowerCase().trim();
  if (clean.includes('-')) return clean;
  return BCP47_LANG_MAP[clean] || `${clean}-${clean.toUpperCase()}`;
}

/**
 * Faithful ASR transcript cleanup:
 * - Collapses mechanical ASR bounce/stutter loops while preserving legitimate
 *   spoken double repetitions ("oui oui", "très très bien", "doucement doucement").
 * - Normalizes whitespace and French apostrophe spacing ONLY.
 * - NEVER invents, replaces, or silently rewrites recognized words.
 */
export function normalizeAsrTranscript(text: string, sourceLang = 'fr'): string {
  let out = collapseEngineBounceRepeats(text || '');
  if (!out) return '';
  const lang = (sourceLang || 'fr').toLowerCase().trim().split('-')[0];

  if (lang === 'fr') {
    out = out.replace(/([a-zA-ZÀ-ÿ])\s*['’]\s*([a-zA-ZÀ-ÿ])/g, "$1'$2");
  }

  return out.replace(/\s+/g, ' ').trim();
}

/**
 * Selects the best acoustic hypothesis from a SpeechRecognitionResult.
 * Strictly trusts `res[0]` (the engine's top-1 hypothesis) unless another alternative
 * explicitly matches a user-configured Personal Dictionary term or reports a genuinely
 * higher real acoustic confidence (> primaryConf + 0.08).
 * Never fabricates default confidence (0.72) for lower-ranked alternatives with confidence 0.
 */
export function selectBestAlternative(
  res: SpeechRecognitionResultLike,
  sourceLang = 'fr'
): string {
  const count = res?.length || 0;
  if (count === 0) return '';

  const primaryRaw = (res[0]?.transcript || '').trim();
  if (count === 1 || !primaryRaw) {
    return applyPersonalDictionaryToTranscript(
      normalizeAsrTranscript(primaryRaw, sourceLang),
      sourceLang
    );
  }

  const primaryConf =
    typeof res[0]?.confidence === 'number' && res[0].confidence > 0 ? res[0].confidence : 0;
  const primaryDictBonus = scorePersonalDictionaryMatch(primaryRaw, sourceLang);

  let chosen = primaryRaw;
  let bestDictBonus = primaryDictBonus;
  let bestRealConf = primaryConf;

  for (let idx = 1; idx < count; idx += 1) {
    const alt = res[idx];
    const cand = (alt?.transcript || '').trim();
    if (!cand) continue;

    // 1. Explicit user Personal Dictionary match takes priority
    const candDictBonus = scorePersonalDictionaryMatch(cand, sourceLang);
    if (candDictBonus > bestDictBonus + 0.1) {
      bestDictBonus = candDictBonus;
      chosen = cand;
      continue;
    }

    // 2. Only override top-1 if engine reports a real non-zero confidence clearly higher than top-1
    const candConf = typeof alt?.confidence === 'number' && alt.confidence > 0 ? alt.confidence : 0;
    if (bestDictBonus === primaryDictBonus && primaryConf > 0 && candConf > bestRealConf + 0.08) {
      bestRealConf = candConf;
      chosen = cand;
    }
  }

  return applyPersonalDictionaryToTranscript(
    normalizeAsrTranscript(chosen, sourceLang),
    sourceLang
  );
}

/**
 * Merges consecutive SpeechRecognition result slots within a single run:
 * - Handles Android Chrome cumulative slot expansion (`slot[i]` starts with `slot[i-1]`)
 * - Drops subset tail echoes (`lastNorm.endsWith(nextNorm)`)
 * - Strips suffix-to-prefix boundary overlaps (`stripBoundaryWordOverlap`) so overlapping
 *   Android Chrome slots never concatenate into garbled phrase repeats.
 */
export function mergeRecognizedSegments(segments: string[]): string {
  const slots: string[] = [];

  for (const raw of segments) {
    const next = collapseImmediateWordRepeats(raw || '');
    if (!next) continue;

    if (slots.length === 0) {
      slots.push(next);
      continue;
    }

    const lastSlot = slots[slots.length - 1];
    const lastNorm = normalizeComparableText(lastSlot);
    const nextNorm = normalizeComparableText(next);

    if (!nextNorm) continue;

    // Identical consecutive slot or subset tail echo from mobile browser bounce
    if (lastNorm === nextNorm || lastNorm.endsWith(` ${nextNorm}`)) {
      continue;
    }

    // Android Chrome cumulative slot: slot[i] contains all of slot[i-1] plus new words
    if (nextNorm.startsWith(`${lastNorm} `) || nextNorm.startsWith(lastNorm)) {
      slots[slots.length - 1] = next;
      continue;
    }

    // Check if the entirety of previous slots is cumulatively repeated at the start of `next`
    const fullSoFar = slots.join(' ');
    const fullNorm = normalizeComparableText(fullSoFar);
    if (fullNorm && (nextNorm === fullNorm || nextNorm.startsWith(`${fullNorm} `))) {
      slots.length = 0;
      slots.push(next);
      continue;
    }
    if (fullNorm && fullNorm.endsWith(` ${nextNorm}`)) {
      continue;
    }

    // Strip overlapping boundary words (e.g. "comment appeler maman" + "maman appeler pour demander")
    const trimmedNext = stripBoundaryWordOverlap(fullSoFar, next);
    if (!trimmedNext) {
      continue;
    }
    if (isNearDuplicateSegment(fullSoFar, trimmedNext)) {
      continue;
    }

    slots.push(trimmedNext);
  }

  return collapseImmediateWordRepeats(slots.join(' '));
}

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

export function isBrowserSpeechRecognitionSupported(): boolean {
  return Boolean(getSpeechRecognitionCtor());
}

export interface BrowserSpeechFinalMeta {
  asrMs: number;
  source: 'final' | 'pause' | 'rollover' | 'manual';
  rawTranscript?: string;
}

export interface BrowserSpeechCallbacks {
  onStart?: () => void;
  onPermissionDenied?: () => void;
  onInterimText?: (fullDisplayText: string, unstableTail?: string) => void;
  onFinalSegment?: (
    deltaText: string,
    fullConfirmedText: string,
    meta?: BrowserSpeechFinalMeta
  ) => void;
  onSpeechDetected?: (detected: boolean) => void;
  onActivityStateChange?: (state: 'speaking' | 'paused_silence') => void;
  onRecoveryStateChange?: (
    recovering: boolean,
    info?: { attempt: number; maxAttempts: number; reason: string }
  ) => void;
  onPipelineStateHint?: (
    state: 'LISTENING' | 'SPEECH_DETECTED' | 'TRANSCRIBING' | 'SILENCE' | 'RECOVERING'
  ) => void;
  onTranscriptReady: (
    transcript: string,
    meta?: { reason?: 'final' | 'no-speech' | 'manual' }
  ) => void;
  onError?: (message: string) => void;
}

const POST_FINAL_DELAY_BY_PROFILE: Record<LiveMicSensitivityProfile, number> = {
  calm: 750,
  standard: 580,
  noisy: 340,
};

const PAUSE_SILENCE_DETECTION_MS = 2100;
const INTERIM_PAUSE_COMMIT_MS = 2500;
const DANGLING_PAUSE_EXTENSION_MS = 1200;
const PROACTIVE_ROLLOVER_MS = 48000;
const START_WATCHDOG_MS = 5000;
const SILENT_STALL_WATCHDOG_MS = 24000;

export class LiveBrowserSpeechCapture {
  private recognition: SpeechRecognitionInstanceLike | null = null;
  private active = false;
  private aborted = false;
  private finalized = false;
  private continuousStream = false;
  private keepAlive = false;
  private echoGated = false;
  private echoResultWatermark = 0;
  private rollingOver = false;
  private sourceLang = 'fr';
  private callbacks: BrowserSpeechCallbacks | null = null;

  private priorRunsConfirmedText = '';
  private priorRunsTail = '';
  private currentRunEmittedText = '';
  private lastPauseCommittedText = '';
  private sessionConfirmedText = '';
  private currentRunFinals: string[] = [];
  private currentRunRawFinals: string[] = [];
  private latestInterim = '';
  private latestRawInterim = '';

  private postFinalTimer: ReturnType<typeof setTimeout> | null = null;
  private silenceStateTimer: ReturnType<typeof setTimeout> | null = null;
  private interimFlushTimer: ReturnType<typeof setTimeout> | null = null;
  private restartTimer: ReturnType<typeof setTimeout> | null = null;
  private rolloverTimer: ReturnType<typeof setTimeout> | null = null;
  private startWatchdogTimer: ReturnType<typeof setTimeout> | null = null;
  private stallWatchdogTimer: ReturnType<typeof setTimeout> | null = null;

  private postFinalDelayMs = POST_FINAL_DELAY_BY_PROFILE.standard;
  private lastActivityState: 'speaking' | 'paused_silence' = 'paused_silence';
  private readonly recoveryController = new ControlledRecoveryController({
    backoffMs: [200, 500, 1000, 1800, 2500, 3000],
    maxAttempts: 12,
    healthyResetWindowMs: 10000,
  });
  private readonly asrLatencyTracker = new RealAsrLatencyTracker();
  private streamTrackCleanupFns: Array<() => void> = [];

  public isActive(): boolean {
    return this.active;
  }

  public isEchoGated(): boolean {
    return this.echoGated;
  }

  public setEchoGated(gated: boolean): void {
    const wasGated = this.echoGated;
    this.echoGated = gated;
    if (gated) {
      this.clearInterimFlushTimer();
      this.latestInterim = '';
    } else if (wasGated) {
      // Clear any residual interim captured at the edge of loudspeaker TTS playback
      this.latestInterim = '';
    }
  }

  public updateSensitivity(profile: LiveMicSensitivityProfile): void {
    this.postFinalDelayMs =
      POST_FINAL_DELAY_BY_PROFILE[profile] || POST_FINAL_DELAY_BY_PROFILE.standard;
  }

  public attachStreamWatch(stream?: MediaStream | null): void {
    this.detachStreamWatch();
    if (!stream) return;
    for (const track of stream.getAudioTracks()) {
      const onEnded = () => {
        if (!this.active || this.aborted) return;
        this.scheduleControlledRecovery(i18n.t('simplifyLive.errors.micTrackEnded'));
      };
      track.addEventListener('ended', onEnded);
      this.streamTrackCleanupFns.push(() => {
        track.removeEventListener('ended', onEnded);
      });
    }
  }

  private detachStreamWatch(): void {
    for (const fn of this.streamTrackCleanupFns) {
      try {
        fn();
      } catch {}
    }
    this.streamTrackCleanupFns = [];
  }

  public start(params: {
    sourceLang: string;
    micProfile?: LiveMicSensitivityProfile;
    continuousStream?: boolean;
    monitorStream?: MediaStream | null;
    callbacks: BrowserSpeechCallbacks;
  }): void {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      throw new Error(i18n.t('simplifyLive.errors.browserSpeechUnsupported'));
    }

    this.abort();

    this.callbacks = params.callbacks;
    this.sourceLang = params.sourceLang;
    this.continuousStream = Boolean(params.continuousStream);
    this.keepAlive = Boolean(params.continuousStream);
    this.echoGated = false;
    this.echoResultWatermark = 0;
    this.rollingOver = false;
    this.postFinalDelayMs =
      POST_FINAL_DELAY_BY_PROFILE[params.micProfile || 'standard'] ||
      POST_FINAL_DELAY_BY_PROFILE.standard;

    this.active = true;
    this.aborted = false;
    this.finalized = false;
    this.priorRunsConfirmedText = '';
    this.priorRunsTail = '';
    this.currentRunEmittedText = '';
    this.lastPauseCommittedText = '';
    this.sessionConfirmedText = '';
    this.currentRunFinals = [];
    this.currentRunRawFinals = [];
    this.latestInterim = '';
    this.latestRawInterim = '';
    this.lastActivityState = 'paused_silence';
    this.recoveryController.reset();
    this.asrLatencyTracker.reset();
    if (params.monitorStream) {
      this.attachStreamWatch(params.monitorStream);
    }

    this.spawnRecognitionInstance(Ctor);
  }

  private resetStartWatchdog(Ctor: SpeechRecognitionCtor): void {
    if (this.startWatchdogTimer) {
      clearTimeout(this.startWatchdogTimer);
      this.startWatchdogTimer = null;
    }
    this.startWatchdogTimer = setTimeout(() => {
      this.startWatchdogTimer = null;
      if (!this.active || this.aborted || this.finalized) return;
      if (this.continuousStream && this.keepAlive) {
        this.scheduleControlledRecovery(i18n.t('simplifyLive.errors.asrStartTimeout'), Ctor);
      }
    }, START_WATCHDOG_MS);
  }

  private clearStartWatchdog(): void {
    if (this.startWatchdogTimer) {
      clearTimeout(this.startWatchdogTimer);
      this.startWatchdogTimer = null;
    }
  }

  private resetStallWatchdog(): void {
    if (this.stallWatchdogTimer) {
      clearTimeout(this.stallWatchdogTimer);
      this.stallWatchdogTimer = null;
    }
    if (!this.continuousStream || !this.keepAlive || !this.active || this.aborted) {
      return;
    }
    this.stallWatchdogTimer = setTimeout(() => {
      this.stallWatchdogTimer = null;
      if (!this.active || this.aborted || !this.continuousStream || !this.keepAlive) return;
      this.triggerProactiveRollover('watchdog_stall');
    }, SILENT_STALL_WATCHDOG_MS);
  }

  private resetRolloverTimer(customDelayMs = PROACTIVE_ROLLOVER_MS): void {
    if (this.rolloverTimer) {
      clearTimeout(this.rolloverTimer);
      this.rolloverTimer = null;
    }
    if (!this.continuousStream || !this.keepAlive || !this.active || this.aborted) {
      return;
    }
    this.rolloverTimer = setTimeout(() => {
      this.rolloverTimer = null;
      if (!this.active || this.aborted || !this.continuousStream || !this.keepAlive) return;
      // Never interrupt mid-sentence while user is actively speaking an interim phrase!
      if (this.latestInterim && this.latestInterim.trim().length > 0) {
        this.resetRolloverTimer(6000);
        return;
      }
      this.triggerProactiveRollover('chromium_pre60s_rollover');
    }, customDelayMs);
  }

  private triggerProactiveRollover(_reason: string): void {
    if (!this.active || this.aborted || !this.continuousStream || !this.keepAlive) return;
    if (this.rollingOver) return;
    this.rollingOver = true;

    this.flushCurrentRunIntoSession('rollover');
    const oldRec = this.recognition;
    this.detachRecognitionListeners();
    this.recognition = null;
    if (oldRec) {
      try {
        oldRec.stop();
      } catch {
        try {
          oldRec.abort();
        } catch {}
      }
    }

    const ReCtor = getSpeechRecognitionCtor();
    if (!ReCtor) {
      this.rollingOver = false;
      this.keepAlive = false;
      this.cleanupInstance();
      this.callbacks?.onError?.(i18n.t('simplifyLive.errors.asrInternalUnavailable'));
      return;
    }

    if (this.restartTimer) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
    this.restartTimer = setTimeout(() => {
      this.restartTimer = null;
      this.rollingOver = false;
      if (this.active && this.keepAlive && !this.aborted) {
        try {
          this.spawnRecognitionInstance(ReCtor);
        } catch {
          this.scheduleControlledRecovery(i18n.t('simplifyLive.errors.asrProactiveRestartFailed'), ReCtor);
        }
      }
    }, 15);
  }

  private scheduleControlledRecovery(reason: string, customCtor?: SpeechRecognitionCtor): void {
    if (!this.active || this.aborted || this.finalized || !this.continuousStream || !this.keepAlive) {
      return;
    }
    const schedule = this.recoveryController.requestRetry(reason);
    if (!schedule.allowed) {
      this.keepAlive = false;
      this.cleanupInstance();
      this.finalized = true;
      this.callbacks?.onRecoveryStateChange?.(false);
      this.callbacks?.onError?.(
        i18n.t('simplifyLive.errors.asrInterruptedAfterRetries', {
          max: schedule.maxAttempts,
          reason,
        })
      );
      return;
    }

    this.callbacks?.onPipelineStateHint?.('RECOVERING');
    this.callbacks?.onRecoveryStateChange?.(true, {
      attempt: schedule.attempt,
      maxAttempts: schedule.maxAttempts,
      reason,
    });

    this.detachRecognitionListeners();
    const old = this.recognition;
    this.recognition = null;
    if (old) {
      try {
        old.abort();
      } catch {}
    }

    if (this.restartTimer) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }

    this.restartTimer = setTimeout(() => {
      this.restartTimer = null;
      if (!this.active || this.aborted || !this.keepAlive) return;
      const ReCtor = customCtor || getSpeechRecognitionCtor();
      if (!ReCtor) {
        this.keepAlive = false;
        this.cleanupInstance();
        this.callbacks?.onRecoveryStateChange?.(false);
        this.callbacks?.onError?.(i18n.t('simplifyLive.errors.asrInternalUnavailable'));
        return;
      }
      try {
        this.spawnRecognitionInstance(ReCtor);
      } catch {
        this.scheduleControlledRecovery(i18n.t('simplifyLive.errors.asrResetFailed'), ReCtor);
      }
    }, schedule.delayMs);
  }

  private spawnRecognitionInstance(Ctor: SpeechRecognitionCtor): void {
    if (!this.active || this.aborted) return;
    if (this.restartTimer) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }

    const recognition = new Ctor();
    recognition.lang = resolveSpeechBcp47Tag(this.sourceLang);
    recognition.continuous = this.continuousStream;
    recognition.interimResults = true;
    recognition.maxAlternatives = 5;
    this.recognition = recognition;

    this.echoResultWatermark = 0;
    this.resetStartWatchdog(Ctor);

    recognition.onstart = () => {
      if (!this.active || this.aborted) return;
      this.clearStartWatchdog();
      this.recoveryController.markHealthy();
      this.callbacks?.onRecoveryStateChange?.(false);
      this.callbacks?.onPipelineStateHint?.('LISTENING');
      this.resetRolloverTimer();
      this.resetStallWatchdog();
      this.callbacks?.onStart?.();
    };

    recognition.onspeechstart = () => {
      if (!this.active || this.aborted) return;
      if (this.echoGated) return;
      this.asrLatencyTracker.markSpeechOrActivity();
      this.resetStallWatchdog();
      this.markSpeaking();
    };

    recognition.onresult = (event: SpeechRecognitionEventLike) => {
      if (!this.active || this.aborted) return;

      // Loudspeaker anti-echo gate: ignore every ASR slot captured while TTS plays on speaker
      // and advance echoResultWatermark so those slots never leak into post-TTS results.
      if (this.echoGated) {
        this.echoResultWatermark = Math.max(this.echoResultWatermark, event.results.length);
        this.latestInterim = '';
        return;
      }

      this.recoveryController.checkHealthyReset();
      this.asrLatencyTracker.markSpeechOrActivity();
      this.resetStallWatchdog();

      const finalsThisRun: string[] = [];
      const rawFinalsThisRun: string[] = [];
      const interimsThisRun: string[] = [];
      const rawInterimsThisRun: string[] = [];

      const startIdx = Math.min(this.echoResultWatermark, event.results.length);
      for (let i = startIdx; i < event.results.length; i += 1) {
        const res = event.results[i];
        const rawTop = (res[0]?.transcript || '').replace(/\s+/g, ' ').trim();
        // Trust top-1 hypothesis by default; only rank alternatives on finalized slots for dictionary/high-conf
        const txt = res.isFinal
          ? selectBestAlternative(res, this.sourceLang)
          : applyPersonalDictionaryToTranscript(
              normalizeAsrTranscript(rawTop, this.sourceLang),
              this.sourceLang
            );
        if (!txt) continue;

        if (res.isFinal) {
          finalsThisRun.push(txt);
          if (rawTop) rawFinalsThisRun.push(rawTop);
        } else {
          interimsThisRun.push(txt);
          if (rawTop) rawInterimsThisRun.push(rawTop);
        }
      }

      this.currentRunFinals = finalsThisRun;
      this.currentRunRawFinals = rawFinalsThisRun;
      const mergedRunFinal = mergeRecognizedSegments(finalsThisRun);
      const mergedRawFinal = rawFinalsThisRun.join(' ').replace(/\s+/g, ' ').trim();
      this.latestInterim = mergeRecognizedSegments(interimsThisRun);
      this.latestRawInterim = rawInterimsThisRun.join(' ').replace(/\s+/g, ' ').trim();

      if (mergedRunFinal || this.latestInterim) {
        this.markSpeaking();
        this.callbacks?.onPipelineStateHint?.('TRANSCRIBING');
      }

      if (this.continuousStream) {
        this.handleContinuousResult(mergedRunFinal, this.latestInterim, mergedRawFinal);
        return;
      }

      const combined = this.getCombinedSingleUtteranceTranscript(mergedRunFinal);
      this.callbacks?.onSpeechDetected?.(Boolean(combined));
      if (combined) {
        this.callbacks?.onInterimText?.(combined, this.latestInterim);
      }

      this.clearPostFinalTimer();
      if (finalsThisRun.length > 0 && !this.latestInterim) {
        this.postFinalTimer = setTimeout(() => {
          this.finishWithTranscript('final');
        }, this.postFinalDelayMs);
      }
    };

    recognition.onspeechend = () => {
      if (!this.active || this.aborted) return;
      this.callbacks?.onSpeechDetected?.(false);
    };

    recognition.onerror = (event: SpeechRecognitionErrorEventLike) => {
      if (this.aborted || this.finalized || this.rollingOver) return;
      this.clearStartWatchdog();
      const code = event.error || '';
      if (code === 'aborted') return;

      if (code === 'no-speech') {
        if (this.continuousStream && this.keepAlive) {
          this.resetStallWatchdog();
          this.markSilencePause();
          const pendingRun = mergeRecognizedSegments([
            ...this.currentRunFinals,
            this.latestInterim,
          ]);
          // Never force-commit an isolated dangling determiner ("Les", "Et") on a no-speech tick
          if (pendingRun && !isIsolatedDanglingFragment(pendingRun, this.sourceLang)) {
            this.flushCurrentRunIntoSession('pause');
          }
          return;
        }
        const fallbackTranscript = this.getCombinedSingleUtteranceTranscript(
          mergeRecognizedSegments(this.currentRunFinals)
        );
        this.cleanupInstance();
        this.finalized = true;
        this.callbacks?.onTranscriptReady(fallbackTranscript, {
          reason: fallbackTranscript ? 'final' : 'no-speech',
        });
        return;
      }

      if (code === 'network' && this.continuousStream && this.keepAlive) {
        this.flushCurrentRunIntoSession('rollover');
        this.scheduleControlledRecovery(i18n.t('simplifyLive.errors.asrNetworkTemporaryLoss'), Ctor);
        return;
      }

      if (code === 'not-allowed' || code === 'service-not-allowed') {
        this.keepAlive = false;
        this.cleanupInstance();
        this.finalized = true;
        if (this.callbacks?.onPermissionDenied) {
          this.callbacks.onPermissionDenied();
          return;
        }
        this.callbacks?.onError?.(i18n.t('simplifyLive.errors.asrPermissionBlocked'));
        return;
      }

      if (this.continuousStream && this.keepAlive && code === 'audio-capture') {
        this.scheduleControlledRecovery(i18n.t('simplifyLive.errors.asrBusy'), Ctor);
        return;
      }

      this.keepAlive = false;
      this.cleanupInstance();
      this.finalized = true;

      if (code === 'audio-capture') {
        this.callbacks?.onError?.(i18n.t('simplifyLive.errors.asrNoMicOrBusy'));
        return;
      }

      if (code === 'network') {
        this.callbacks?.onError?.(i18n.t('simplifyLive.errors.asrBrowserNetworkUnavailable'));
        return;
      }

      this.callbacks?.onError?.(
        event.message || i18n.t('simplifyLive.errors.asrBrowserCaptureError')
      );
    };

    recognition.onend = () => {
      if (this.aborted || this.finalized || this.rollingOver) return;
      this.clearStartWatchdog();

      if (this.continuousStream && this.keepAlive) {
        // Save any remaining words from this run into the session memory without declaring silence pause!
        this.flushCurrentRunIntoSession('rollover');
        this.detachRecognitionListeners();
        this.recognition = null;
        const ReCtor = getSpeechRecognitionCtor();
        if (ReCtor && this.active && this.keepAlive && !this.aborted) {
          this.restartTimer = setTimeout(() => {
            this.restartTimer = null;
            if (this.active && this.keepAlive && !this.aborted) {
              try {
                this.spawnRecognitionInstance(ReCtor);
              } catch {
                this.scheduleControlledRecovery(i18n.t('simplifyLive.errors.asrClosedRecovery'), ReCtor);
              }
            }
          }, 5);
        }
        return;
      }

      const transcript = this.getCombinedSingleUtteranceTranscript(
        mergeRecognizedSegments(this.currentRunFinals)
      );
      this.cleanupInstance();
      this.finalized = true;
      this.callbacks?.onTranscriptReady(transcript, {
        reason: transcript ? 'final' : 'no-speech',
      });
    };

    try {
      recognition.start();
    } catch (err: unknown) {
      this.clearStartWatchdog();
      if (this.continuousStream && this.keepAlive) {
        this.scheduleControlledRecovery(i18n.t('simplifyLive.errors.asrDelayedStart'), Ctor);
        return;
      }
      this.keepAlive = false;
      this.cleanupInstance();
      this.finalized = true;
      throw new Error(
        err instanceof Error
          ? err.message
          : i18n.t('simplifyLive.errors.asrStartFailed')
      );
    }
  }

  private emitRunDeltaIfNew(
    candidateRunText: string,
    source: BrowserSpeechFinalMeta['source'],
    rawCandidateText?: string
  ): void {
    const cleanCandidate = collapseEngineBounceRepeats(candidateRunText);
    if (!cleanCandidate) return;

    // Guard against delayed `isFinal` revision duplicating a recent pause-committed interim
    if (
      source === 'final' &&
      this.lastPauseCommittedText &&
      isNearDuplicateSegment(this.lastPauseCommittedText, cleanCandidate)
    ) {
      this.currentRunEmittedText = mergeRecognizedSegments([
        this.currentRunEmittedText,
        cleanCandidate,
      ]);
      this.lastPauseCommittedText = '';
      return;
    }

    // Reconcile cumulative revisions & cross-rollover echoes using ordered token alignment
    // so revising 1–2 prefix words NEVER re-emits the entire previously confirmed phrase.
    const reconciled = reconcileAsrRunUpdate(
      this.currentRunEmittedText,
      cleanCandidate,
      this.priorRunsTail
    );

    const delta = reconciled.delta.trim();

    // Never emit an isolated dangling article/conjunction ("Les", "Et", "De la") on pause/rollover
    if (
      delta &&
      (source === 'pause' || source === 'rollover') &&
      isIsolatedDanglingFragment(delta, this.sourceLang)
    ) {
      return;
    }

    this.currentRunEmittedText = reconciled.updatedEmittedRun;
    if (delta) {
      this.sessionConfirmedText = this.priorRunsConfirmedText
        ? `${this.priorRunsConfirmedText} ${this.currentRunEmittedText}`.replace(/\s+/g, ' ').trim()
        : this.currentRunEmittedText;
    }

    if (source === 'pause') {
      this.lastPauseCommittedText = cleanCandidate;
    } else if (source === 'final') {
      this.lastPauseCommittedText = '';
    }

    if (delta) {
      const asrMs = this.asrLatencyTracker.consumeCommitMs();
      this.callbacks?.onFinalSegment?.(delta, this.sessionConfirmedText, {
        asrMs,
        source,
        rawTranscript: (rawCandidateText || candidateRunText || delta).trim(),
      });
    }
  }

  private handleContinuousResult(
    mergedRunFinal: string,
    interimText: string,
    mergedRawFinal = ''
  ): void {
    this.clearInterimFlushTimer();

    // 1. Update single live draft strictly in UI without mutating committed transcripts
    const currentRunFull = mergeRecognizedSegments([mergedRunFinal, interimText]);
    const fullDisplay = this.priorRunsConfirmedText
      ? `${this.priorRunsConfirmedText} ${currentRunFull}`.replace(/\s+/g, ' ').trim()
      : currentRunFull;

    this.callbacks?.onSpeechDetected?.(Boolean(fullDisplay));
    if (fullDisplay) {
      this.callbacks?.onInterimText?.(fullDisplay, interimText);
    }

    // 2. Commit when browser emits an explicit `isFinal` result
    if (mergedRunFinal) {
      this.emitRunDeltaIfNew(mergedRunFinal, 'final', mergedRawFinal || mergedRunFinal);
    }

    // 3. Only commit buffered interim after a genuine natural speech pause:
    // extend grace window (+1200ms) when trailing word is a dangling determiner/conjunction ("et", "les", "que")
    if (interimText) {
      const isDangling =
        isIsolatedDanglingFragment(interimText, this.sourceLang) ||
        endsWithDanglingToken(interimText, this.sourceLang);
      const pauseDelayMs = isDangling
        ? INTERIM_PAUSE_COMMIT_MS + DANGLING_PAUSE_EXTENSION_MS
        : INTERIM_PAUSE_COMMIT_MS;

      this.interimFlushTimer = setTimeout(() => {
        this.interimFlushTimer = null;
        if (
          !this.active ||
          this.aborted ||
          !this.continuousStream ||
          !this.latestInterim ||
          this.echoGated
        ) {
          return;
        }
        const combinedNow = mergeRecognizedSegments([
          ...this.currentRunFinals,
          this.latestInterim,
        ]);
        const combinedRawNow = [...this.currentRunRawFinals, this.latestRawInterim]
          .filter(Boolean)
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim();
        if (combinedNow && !isIsolatedDanglingFragment(combinedNow, this.sourceLang)) {
          this.emitRunDeltaIfNew(combinedNow, 'pause', combinedRawNow || combinedNow);
        }
      }, pauseDelayMs);
    }
  }

  private flushCurrentRunIntoSession(source: BrowserSpeechFinalMeta['source']): void {
    this.clearInterimFlushTimer();
    const combinedRun = mergeRecognizedSegments([
      ...this.currentRunFinals,
      this.latestInterim,
    ]);
    const combinedRaw = [...this.currentRunRawFinals, this.latestRawInterim]
      .filter(Boolean)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (combinedRun) {
      this.emitRunDeltaIfNew(combinedRun, source, combinedRaw || combinedRun);
    }
    this.priorRunsConfirmedText = this.sessionConfirmedText;
    // Keep the last 28 confirmed words as cross-rollover echo guard for the next run
    const confirmedWords = this.sessionConfirmedText.split(/\s+/).filter(Boolean);
    this.priorRunsTail = confirmedWords.slice(Math.max(0, confirmedWords.length - 28)).join(' ');
    this.currentRunEmittedText = '';
    this.lastPauseCommittedText = '';
    this.currentRunFinals = [];
    this.currentRunRawFinals = [];
    this.latestInterim = '';
    this.latestRawInterim = '';
    this.echoResultWatermark = 0;
  }

  private markSpeaking(): void {
    if (this.silenceStateTimer) {
      clearTimeout(this.silenceStateTimer);
      this.silenceStateTimer = null;
    }
    if (this.lastActivityState !== 'speaking') {
      this.lastActivityState = 'speaking';
      this.callbacks?.onActivityStateChange?.('speaking');
      this.callbacks?.onPipelineStateHint?.('SPEECH_DETECTED');
    }
    this.silenceStateTimer = setTimeout(() => {
      this.markSilencePause();
    }, PAUSE_SILENCE_DETECTION_MS);
  }

  private markSilencePause(): void {
    if (this.silenceStateTimer) {
      clearTimeout(this.silenceStateTimer);
      this.silenceStateTimer = null;
    }
    if (this.lastActivityState !== 'paused_silence') {
      this.lastActivityState = 'paused_silence';
      this.callbacks?.onActivityStateChange?.('paused_silence');
      this.callbacks?.onPipelineStateHint?.('SILENCE');
    }
    this.callbacks?.onSpeechDetected?.(false);
  }

  public stopAndFlush(): void {
    this.keepAlive = false;
    this.finishWithTranscript('manual');
  }

  public abort(): void {
    this.aborted = true;
    this.finalized = true;
    this.keepAlive = false;
    this.rollingOver = false;
    this.detachStreamWatch();
    this.clearTimers();
    const rec = this.recognition;
    this.cleanupInstance();
    if (rec) {
      try {
        rec.abort();
      } catch {}
    }
  }

  private finishWithTranscript(reason: 'final' | 'manual'): void {
    if (!this.active || this.finalized) return;
    this.keepAlive = false;
    this.rollingOver = false;
    this.detachStreamWatch();
    this.clearTimers();

    if (this.continuousStream) {
      this.flushCurrentRunIntoSession(reason === 'manual' ? 'manual' : 'final');
      const fullTranscript = this.sessionConfirmedText.trim();
      this.finalized = true;
      const rec = this.recognition;
      this.cleanupInstance();
      if (rec) {
        try {
          rec.stop();
        } catch {}
      }
      this.callbacks?.onTranscriptReady(fullTranscript, { reason });
      return;
    }

    const transcript = this.getCombinedSingleUtteranceTranscript(
      mergeRecognizedSegments(this.currentRunFinals)
    );
    this.finalized = true;
    const rec = this.recognition;
    this.cleanupInstance();
    if (rec) {
      try {
        rec.stop();
      } catch {}
    }
    this.callbacks?.onTranscriptReady(transcript, { reason });
  }

  private getCombinedSingleUtteranceTranscript(mergedFinals: string): string {
    const parts: string[] = [];
    if (mergedFinals) parts.push(mergedFinals);
    if (this.latestInterim) parts.push(this.latestInterim);
    return mergeRecognizedSegments(parts);
  }

  private clearPostFinalTimer(): void {
    if (this.postFinalTimer) {
      clearTimeout(this.postFinalTimer);
      this.postFinalTimer = null;
    }
  }

  private clearInterimFlushTimer(): void {
    if (this.interimFlushTimer) {
      clearTimeout(this.interimFlushTimer);
      this.interimFlushTimer = null;
    }
  }

  private clearTimers(): void {
    this.clearPostFinalTimer();
    this.clearInterimFlushTimer();
    this.clearStartWatchdog();
    if (this.silenceStateTimer) {
      clearTimeout(this.silenceStateTimer);
      this.silenceStateTimer = null;
    }
    if (this.restartTimer) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
    if (this.rolloverTimer) {
      clearTimeout(this.rolloverTimer);
      this.rolloverTimer = null;
    }
    if (this.stallWatchdogTimer) {
      clearTimeout(this.stallWatchdogTimer);
      this.stallWatchdogTimer = null;
    }
  }

  private detachRecognitionListeners(): void {
    if (this.recognition) {
      this.recognition.onstart = null;
      this.recognition.onspeechstart = null;
      this.recognition.onspeechend = null;
      this.recognition.onresult = null;
      this.recognition.onerror = null;
      this.recognition.onend = null;
    }
  }

  private cleanupInstance(): void {
    this.active = false;
    this.clearTimers();
    this.detachRecognitionListeners();
    this.recognition = null;
  }
}

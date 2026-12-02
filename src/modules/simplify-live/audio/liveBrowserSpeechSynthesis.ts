/**
 * Simplify Live — Ordered Queued Cross-Device Speech & Earphone Playback Engine
 *
 * Upgraded for continuous progressive streaming, earphone routing & offline audio:
 * 1. Ordered FIFO audio queue (`enqueueSpeak`) so sequential translated clauses play
 *    smoothly one after another with zero cut-offs and zero duplicate playback.
 * 2. Earphone / Headphone routing:
 *    - Plays MP3 audio primarily via dedicated `HTMLAudioElement` (`new Audio()`) with
 *      `playsInline = true` and automatic `setSinkId` routing to plugged-in wired or
 *      Bluetooth earphones/headphones, avoiding mobile WebAudio voice-call ducking.
 *    - Exposes `detectConnectedHeadphones()` and `subscribeHeadphoneStatus()` for automatic
 *      earphone mode activation.
 * 3. Offline Mode (`client_local`) Audio Guarantee:
 *    - Persists synthesized MP3 chunks in browser `CacheStorage` (`simplify-tts-audio-cache-v1`)
 *      alongside in-memory LRU cache (`ttsStreamBufferCache`).
 *    - Pre-warms common offline conversational phrases via `prewarmOfflineTtsAudioCache()`.
 *    - Always checks persistent `CacheStorage` & `/api/live-interpreter/tts-stream` first
 *      (even when `client_local` is selected), then falls back to chunked `window.speechSynthesis`
 *      without premature `synth.cancel()` calls so offline audio works on all devices & earphones.
 */

import i18n from '../../../i18n';
import { resolveSpeechBcp47Tag } from './liveBrowserSpeechCapture';
import { LiveEngineError } from '../engines/engineContracts';
import {
  buildLiveInferenceSessionQuery,
  getLiveInferenceHeadersAsync,
  getLiveInferenceSessionCredentials,
  isStrictInternalEngineMode,
} from '../engines/internalServerEngines';
import {
  collapseImmediateWordRepeats,
  isNearDuplicateSegment,
  normalizeComparableText,
} from '../engines/liveProgressivePipeline';

export function isBrowserTtsSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    ('speechSynthesis' in window ||
      typeof Audio !== 'undefined' ||
      typeof AudioContext !== 'undefined' ||
      typeof (window as unknown as { webkitAudioContext?: unknown }).webkitAudioContext !==
        'undefined')
  );
}

const PERSISTENT_TTS_CACHE_NAME = 'simplify-tts-audio-cache-v1';
const MAX_TTS_CACHE_ENTRIES = 120;
const ttsStreamBufferCache = new Map<string, ArrayBuffer>();

let sharedAudioCtx: AudioContext | null = null;
let audioUnlocked = false;
let autoUnlockBound = false;
let preferredSinkDeviceId: string | null = null;
let headphonesConnectedCached = false;
let serverTtsOfflineUntil = 0;
const headphoneListeners = new Set<(connected: boolean, label?: string) => void>();

export type PlaybackIssueCode = 'AUTOPLAY_BLOCKED' | 'PLAYBACK_ERROR' | 'TTS_STALL';

const HEADPHONE_KEYWORDS =
  /headphone|headset|earphone|earbud|airpod|buds|casque|écouteur|ecouteur|bluetooth|hands-free|wired|usb audio/i;

export async function detectConnectedHeadphones(): Promise<{
  connected: boolean;
  sinkDeviceId: string | null;
  deviceLabel?: string;
}> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.enumerateDevices !== 'function'
  ) {
    return { connected: headphonesConnectedCached, sinkDeviceId: preferredSinkDeviceId };
  }

  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    let foundSinkId: string | null = null;
    let foundLabel: string | undefined;
    let hasHeadphoneDevice = false;

    for (const dev of devices) {
      const label = (dev.label || '').trim();
      if (label && HEADPHONE_KEYWORDS.test(label)) {
        hasHeadphoneDevice = true;
        if (!foundLabel) foundLabel = label;
        if (dev.kind === 'audiooutput' && dev.deviceId && dev.deviceId !== 'default') {
          foundSinkId = dev.deviceId;
        }
      }
    }

    preferredSinkDeviceId = foundSinkId;
    if (hasHeadphoneDevice !== headphonesConnectedCached) {
      headphonesConnectedCached = hasHeadphoneDevice;
      for (const listener of headphoneListeners) {
        try {
          listener(hasHeadphoneDevice, foundLabel);
        } catch {}
      }
    }
    return {
      connected: hasHeadphoneDevice,
      sinkDeviceId: foundSinkId,
      deviceLabel: foundLabel,
    };
  } catch {
    return { connected: headphonesConnectedCached, sinkDeviceId: preferredSinkDeviceId };
  }
}

export function subscribeHeadphoneStatus(
  listener: (connected: boolean, label?: string) => void
): () => void {
  headphoneListeners.add(listener);
  void detectConnectedHeadphones().then((res) => {
    if (res.connected) {
      try {
        listener(true, res.deviceLabel);
      } catch {}
    }
  });

  const onDeviceChange = () => {
    void detectConnectedHeadphones();
  };

  if (
    typeof navigator !== 'undefined' &&
    navigator.mediaDevices &&
    typeof navigator.mediaDevices.addEventListener === 'function'
  ) {
    try {
      navigator.mediaDevices.addEventListener('devicechange', onDeviceChange);
    } catch {}
  }

  return () => {
    headphoneListeners.delete(listener);
    if (
      typeof navigator !== 'undefined' &&
      navigator.mediaDevices &&
      typeof navigator.mediaDevices.removeEventListener === 'function'
    ) {
      try {
        navigator.mediaDevices.removeEventListener('devicechange', onDeviceChange);
      } catch {}
    }
  };
}

export async function applyPreferredSinkToAudioElement(
  audio: HTMLAudioElement
): Promise<void> {
  if (!preferredSinkDeviceId) {
    await detectConnectedHeadphones();
  }
  const sinkId = preferredSinkDeviceId;
  if (!sinkId) return;
  const anyAudio = audio as HTMLAudioElement & {
    setSinkId?: (id: string) => Promise<void>;
  };
  if (typeof anyAudio.setSinkId === 'function') {
    try {
      await anyAudio.setSinkId(sinkId);
    } catch {
      // Browser or OS already routes default output to plugged-in earphones
    }
  }
}

function getOrCreateAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (sharedAudioCtx) return sharedAudioCtx;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  try {
    sharedAudioCtx = new Ctor();
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

export function unlockLiveAudioOutput(): void {
  if (typeof window === 'undefined') return;
  if (audioUnlocked && sharedAudioCtx && sharedAudioCtx.state === 'running') {
    return;
  }
  try {
    const ctx = getOrCreateAudioContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    if (ctx && !audioUnlocked) {
      const buffer = ctx.createBuffer(1, 1, 22050);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);
      source.start(0);
      audioUnlocked = true;
    }
  } catch {}

  try {
    if ('speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined') {
      window.speechSynthesis.getVoices();
      if (window.speechSynthesis.paused) {
        window.speechSynthesis.resume();
      }
    }
  } catch {}
}

function ensureAutoUnlockListeners(): void {
  if (autoUnlockBound || typeof window === 'undefined') return;
  autoUnlockBound = true;
  const handler = (e: Event) => {
    if (audioUnlocked) return;
    const target = e.target as HTMLElement | null;
    if (target && target.closest?.('[data-live-mic-trigger="true"]')) {
      // Do not run AudioContext/speechSynthesis unlock on the exact tap that requests Android mic permission
      return;
    }
    unlockLiveAudioOutput();
  };
  window.addEventListener('click', handler, { passive: true });

  if ('speechSynthesis' in window) {
    try {
      window.speechSynthesis.getVoices();
      window.speechSynthesis.onvoiceschanged = () => {
        try {
          window.speechSynthesis.getVoices();
        } catch {}
      };
    } catch {}
  }
}

export function playIncomingTurnChime(): void {
  if (typeof window === 'undefined') return;
  try {
    const ctx = getOrCreateAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, now);
    osc.frequency.setValueAtTime(880, now + 0.09);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.14, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.23);
  } catch {}
}

export function splitTtsTextIntoChunks(text: string, maxChars = 280): string[] {
  const clean = collapseImmediateWordRepeats(text || '');
  if (!clean) return [];
  if (clean.length <= maxChars) return [clean];

  const chunks: string[] = [];
  let remaining = clean;
  while (remaining.length > maxChars) {
    const slice = remaining.slice(0, maxChars);
    let breakIdx = -1;
    for (const sep of ['. ', '! ', '? ', '؟ ', '؛ ', '; ', '، ', ', ', ' ']) {
      const idx = slice.lastIndexOf(sep);
      if (idx >= Math.floor(maxChars * 0.4)) {
        breakIdx = idx + sep.trimEnd().length;
        break;
      }
    }
    if (breakIdx <= 0) {
      breakIdx = maxChars;
    }
    const head = remaining.slice(0, breakIdx).trim();
    if (head) chunks.push(head);
    remaining = remaining.slice(breakIdx).trim();
  }
  if (remaining) chunks.push(remaining);
  return chunks;
}

async function getPersistentCachedTtsBuffer(cacheUrl: string): Promise<ArrayBuffer | null> {
  if (typeof window === 'undefined' || !('caches' in window)) return null;
  try {
    const cache = await caches.open(PERSISTENT_TTS_CACHE_NAME);
    const matched = await cache.match(cacheUrl);
    if (!matched) return null;
    const buf = await matched.arrayBuffer();
    return buf && buf.byteLength > 0 ? buf : null;
  } catch {
    return null;
  }
}

async function savePersistentCachedTtsBuffer(
  cacheUrl: string,
  buffer: ArrayBuffer
): Promise<void> {
  if (typeof window === 'undefined' || !('caches' in window) || buffer.byteLength === 0) {
    return;
  }
  try {
    const cache = await caches.open(PERSISTENT_TTS_CACHE_NAME);
    await cache.put(
      cacheUrl,
      new Response(buffer.slice(0), {
        headers: {
          'Content-Type': 'audio/mpeg',
          'Cache-Control': 'public, max-age=604800',
        },
      })
    );
  } catch {
    // Ignore storage quota errors
  }
}

const OFFLINE_PREWARM_PHRASES_BY_LANG: Record<string, string[]> = {
  fr: [
    'Bonjour, comment allez-vous ?',
    "Bonjour, comment tu vas ? J'espère que tu vas bien.",
    'Je vais très bien, merci beaucoup.',
    'Pouvez-vous répéter, s’il vous plaît ?',
  ],
  en: [
    'Hello, how are you?',
    'Hello, how are you? I hope you are doing well.',
    'I am doing very well, thank you very much.',
    'Could you please repeat that?',
  ],
  es: [
    'Hola, ¿cómo estás? Espero que estés bien.',
    'Muchas gracias, todo está muy bien.',
  ],
  ar: [
    'مرحباً، كيف حالك؟ أتمنى أن تكون بخير.',
    'شكراً جزيلاً لك.',
  ],
};

/**
 * Pre-warms persistent CacheStorage with MP3 audio for common offline phrases
 * so that 100% offline mode has instant neural voice playback in earphones.
 */
export async function prewarmOfflineTtsAudioCache(langs: string[]): Promise<void> {
  if (
    typeof window === 'undefined' ||
    (typeof navigator !== 'undefined' && !navigator.onLine) ||
    Date.now() < serverTtsOfflineUntil ||
    isStrictInternalEngineMode()
  ) {
    return;
  }
  const creds = getLiveInferenceSessionCredentials();
  if (!creds.sessionId || !creds.guestToken) {
    return;
  }
  const uniqueLangs = Array.from(
    new Set(langs.map((l) => (l || 'fr').split('-')[0].toLowerCase().trim()).filter(Boolean))
  );

  for (const shortLang of uniqueLangs) {
    if (Date.now() < serverTtsOfflineUntil) return;
    const phrases = OFFLINE_PREWARM_PHRASES_BY_LANG[shortLang] || [];
    for (const phrase of phrases) {
      if (Date.now() < serverTtsOfflineUntil) return;
      const normKey = `${shortLang}::${normalizeComparableText(phrase)}`;
      if (ttsStreamBufferCache.has(normKey)) continue;
      const url = `/api/live-interpreter/tts-stream?lang=${encodeURIComponent(
        shortLang
      )}&text=${encodeURIComponent(phrase)}`;
      const existing = await getPersistentCachedTtsBuffer(url);
      if (existing) {
        ttsStreamBufferCache.set(normKey, existing);
        continue;
      }
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 1800);
        const headers = await getLiveInferenceHeadersAsync();
        const res = await fetch(url, { headers, signal: controller.signal });
        clearTimeout(timer);
        if (res.status === 503) {
          serverTtsOfflineUntil = Date.now() + 60000;
          return;
        }
        if (res.ok) {
          const buf = await res.arrayBuffer();
          if (buf && buf.byteLength > 16) {
            ttsStreamBufferCache.set(normKey, buf);
            await savePersistentCachedTtsBuffer(url, buf);
          }
        }
      } catch {
        // Non-blocking prewarm
      }
    }
  }
}

export interface QueuedSpeakTask {
  text: string;
  lang: string;
  dedupeKey?: string;
  rememberForReplay?: boolean;
  offlineOnly?: boolean;
  strictInternalOnly?: boolean;
  withChime?: boolean;
  playbackRate?: number;
  onStart?: () => void;
  onComplete?: (spoken: boolean) => void;
  onStrictError?: (errorCode: string, message: string) => void;
  onLatencyMeasured?: (ttsMs: number) => void;
}

interface InternalQueueItem extends QueuedSpeakTask {
  resolve: (spoken: boolean) => void;
}

function computeAdaptiveSpeechRate(text: string, pendingQueueDepth: number): number {
  const wordCount = (text || '').trim().split(/\s+/).filter(Boolean).length;
  if (pendingQueueDepth >= 3 || wordCount >= 24) return 1.18;
  if (pendingQueueDepth >= 2 || wordCount >= 16) return 1.14;
  if (pendingQueueDepth >= 1 || wordCount >= 10) return 1.1;
  return 1.06;
}

export class LiveBrowserSpeechSynthesizer {
  private lastUtterance: { text: string; lang: string } | null = null;
  private activeTimer: ReturnType<typeof setTimeout> | null = null;
  private activeResolve: (() => void) | null = null;
  private activeBufferSource: AudioBufferSourceNode | null = null;
  private activeAudioElement: HTMLAudioElement | null = null;
  private stoppedManually = false;
  private pausedQueue = false;
  private isSpeakingNow = false;

  private queue: InternalQueueItem[] = [];
  private isDraining = false;
  private recentDedupeKeys = new Set<string>();
  private recentSpokenSentences: Array<{ lang: string; norm: string; at: number }> = [];
  private stateListeners = new Set<(speaking: boolean, text?: string) => void>();
  private issueListeners = new Set<(issue: PlaybackIssueCode, message: string) => void>();

  constructor() {
    ensureAutoUnlockListeners();
  }

  public onSpeakingStateChange(listener: (speaking: boolean, text?: string) => void): () => void {
    this.stateListeners.add(listener);
    return () => {
      this.stateListeners.delete(listener);
    };
  }

  public onPlaybackIssue(
    listener: (issue: PlaybackIssueCode, message: string) => void
  ): () => void {
    this.issueListeners.add(listener);
    return () => {
      this.issueListeners.delete(listener);
    };
  }

  private notifyPlaybackIssue(issue: PlaybackIssueCode, message: string): void {
    for (const listener of this.issueListeners) {
      try {
        listener(issue, message);
      } catch {}
    }
  }

  private notifySpeakingState(speaking: boolean, text?: string): void {
    this.isSpeakingNow = speaking;
    for (const listener of this.stateListeners) {
      try {
        listener(speaking, text);
      } catch {}
    }
  }

  public isSpeaking(): boolean {
    return this.isSpeakingNow;
  }

  public getQueueLength(): number {
    return this.queue.length;
  }

  public hasLastUtterance(): boolean {
    return Boolean(this.lastUtterance && this.lastUtterance.text.trim().length > 0);
  }

  public rememberUtterance(text: string, lang: string): void {
    const clean = collapseImmediateWordRepeats(text || '');
    if (clean) {
      this.lastUtterance = { text: clean, lang };
    }
  }

  public pauseQueue(): void {
    this.pausedQueue = true;
    this.stopCurrentPlaybackOnly();
  }

  public resumeQueue(): void {
    if (!this.pausedQueue) return;
    this.pausedQueue = false;
    void this.drainQueue();
  }

  private stopCurrentPlaybackOnly(): void {
    this.stoppedManually = true;
    if (this.activeTimer) {
      clearTimeout(this.activeTimer);
      this.activeTimer = null;
    }
    if (this.activeBufferSource) {
      try {
        this.activeBufferSource.onended = null;
        this.activeBufferSource.stop();
        this.activeBufferSource.disconnect();
      } catch {}
      this.activeBufferSource = null;
    }
    if (this.activeAudioElement) {
      try {
        this.activeAudioElement.onended = null;
        this.activeAudioElement.onerror = null;
        this.activeAudioElement.pause();
        this.activeAudioElement.currentTime = 0;
      } catch {}
      this.activeAudioElement = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {}
    }
    if (this.activeResolve) {
      const res = this.activeResolve;
      this.activeResolve = null;
      res();
    }
    this.notifySpeakingState(false);
  }

  public stop(): void {
    this.pausedQueue = false;
    while (this.queue.length > 0) {
      const dropped = this.queue.shift();
      dropped?.resolve(false);
    }
    this.stopCurrentPlaybackOnly();
  }

  public clearHistory(): void {
    this.stop();
    this.lastUtterance = null;
    this.recentDedupeKeys.clear();
    this.recentSpokenSentences = [];
  }

  private async fetchServerTtsChunk(
    cleanChunk: string,
    shortLang: string,
    offlineOnly?: boolean,
    strictInternalOnly?: boolean
  ): Promise<ArrayBuffer | null> {
    const normKey = `${shortLang}::${normalizeComparableText(cleanChunk)}`;
    const sessionQuery = buildLiveInferenceSessionQuery();
    const baseUrl = `/api/live-interpreter/tts-stream?lang=${encodeURIComponent(
      shortLang
    )}&text=${encodeURIComponent(cleanChunk)}`;
    const url = strictInternalOnly
      ? `${baseUrl}${sessionQuery ? `&${sessionQuery}` : ''}${
          sessionQuery.includes('strictInternal=') ? '' : '&strictInternal=true'
        }`
      : `${baseUrl}${sessionQuery ? `&${sessionQuery}` : ''}`;

    const AFRICAN_NATIVE_TTS_LANGS = new Set([
      'ha', 'yo', 'ak', 'wo', 'ee', 'fon', 'am', 'rw', 'rn', 'om', 'ti', 'mg', 'af',
    ]);
    const AFRICAN_ONNX_MMS_LANGS = new Set([
      'yo', 'ak', 'wo', 'ee', 'fon', 'rw', 'rn', 'om', 'ti', 'mg',
    ]);
    const isAfricanPhoneticLang = AFRICAN_NATIVE_TTS_LANGS.has(shortLang);

    if (!strictInternalOnly) {
      const cachedMem = ttsStreamBufferCache.get(normKey);
      if (cachedMem && cachedMem.byteLength > 16) {
        return cachedMem;
      }

      // Check persistent CacheStorage (works 100% offline!)
      const cachedDisk = await getPersistentCachedTtsBuffer(baseUrl);
      if (cachedDisk && cachedDisk.byteLength > 16) {
        ttsStreamBufferCache.set(normKey, cachedDisk);
        return cachedDisk;
      }

      if (offlineOnly || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
        return null;
      }

      // 60s circuit breaker when internal server TTS is offline -> immediate <1ms fallback to device voice!
      // Bypass for HA/YO since browsers lack native Hausa/Yoruba speechSynthesis and server phonetic TTS handles them.
      if (!isAfricanPhoneticLang && Date.now() < serverTtsOfflineUntil) {
        return null;
      }
    }

    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort(),
      strictInternalOnly
        ? 8000
        : AFRICAN_ONNX_MMS_LANGS.has(shortLang)
          ? 48000
          : isAfricanPhoneticLang
            ? 9000
            : 1800
    );
    try {
      const headers = await getLiveInferenceHeadersAsync();
      if (strictInternalOnly) {
        headers['X-Simplify-Strict-Internal'] = 'true';
      }
      const res = await fetch(url, { headers, signal: controller.signal });
      clearTimeout(timeout);

      if (strictInternalOnly && !res.ok) {
        let errCode = 'TTS_ENGINE_UNAVAILABLE';
        let errMsg = i18n.t('simplifyLive.errors.ttsInternalUnavailable');
        try {
          const raw = await res.text();
          if (raw && !raw.trim().startsWith('<')) {
            const parsed = JSON.parse(raw) as { errorCode?: string; error?: string };
            if (parsed.errorCode) errCode = parsed.errorCode;
            if (parsed.error) errMsg = parsed.error;
          }
        } catch {
          // keep default
        }
        throw new LiveEngineError(errCode, errMsg, res.status || 503);
      }

      if (res.status === 503) {
        if (!isAfricanPhoneticLang) {
          serverTtsOfflineUntil = Date.now() + 60000;
        }
        return null;
      }
      if (!res.ok) return null;
      const arrayBuf = await res.arrayBuffer();
      if (!arrayBuf || arrayBuf.byteLength <= 16) {
        if (strictInternalOnly) {
          throw new LiveEngineError(
            'TTS_ENGINE_UNAVAILABLE',
            i18n.t('simplifyLive.errors.ttsEmptyStream'),
            503
          );
        }
        return null;
      }

      if (!strictInternalOnly) {
        if (ttsStreamBufferCache.size >= MAX_TTS_CACHE_ENTRIES) {
          const oldestKey = ttsStreamBufferCache.keys().next().value;
          if (oldestKey) ttsStreamBufferCache.delete(oldestKey);
        }
        ttsStreamBufferCache.set(normKey, arrayBuf);
        void savePersistentCachedTtsBuffer(baseUrl, arrayBuf);
      }
      return arrayBuf;
    } catch (err) {
      clearTimeout(timeout);
      if (strictInternalOnly) {
        if (err instanceof LiveEngineError) {
          throw err;
        }
        throw new LiveEngineError(
          'TTS_ENGINE_UNAVAILABLE',
          i18n.t('simplifyLive.errors.ttsInternalUnavailable'),
          503
        );
      }
      return null;
    }
  }

  /**
   * Prefetches TTS audio buffer into memory cache as soon as a clause is queued
   * while the previous clause is still speaking -> zero inter-clause gap!
   */
  private prefetchTaskAudio(
    text: string,
    lang: string,
    offlineOnly?: boolean,
    strictInternalOnly?: boolean
  ): void {
    const shortLang = (lang || 'fr').split('-')[0].toLowerCase().trim();
    const isAfricanPhoneticLang = new Set([
      'ha', 'yo', 'ak', 'wo', 'ee', 'fon', 'am', 'rw', 'rn', 'om', 'ti', 'mg', 'af',
    ]).has(shortLang);
    if (offlineOnly || (!isAfricanPhoneticLang && Date.now() < serverTtsOfflineUntil)) return;
    const chunks = splitTtsTextIntoChunks(text, 280);
    for (const chunk of chunks) {
      void this.fetchServerTtsChunk(chunk, shortLang, offlineOnly, strictInternalOnly).catch(
        () => {}
      );
    }
  }

  /**
   * Plays an MP3/WAV/OGG ArrayBuffer with full earphone/headphone compatibility and adaptive playbackRate.
   */
  private async playAudioArrayBuffer(
    arrayBuf: ArrayBuffer,
    playbackRate = 1.06
  ): Promise<boolean> {
    if (this.stoppedManually || this.pausedQueue) return false;

    if (!arrayBuf || arrayBuf.byteLength <= 16) {
      return false;
    }

    const effectiveRate = Math.min(1.24, Math.max(0.95, playbackRate));

    if (typeof Audio !== 'undefined') {
      const head = new Uint8Array(arrayBuf, 0, Math.min(4, arrayBuf.byteLength));
      const detectedMime =
        head.length >= 4 && head[0] === 0x52 && head[1] === 0x49 && head[2] === 0x46 && head[3] === 0x46
          ? 'audio/wav'
          : head.length >= 4 && head[0] === 0x4f && head[1] === 0x67 && head[2] === 0x67 && head[3] === 0x53
            ? 'audio/ogg'
            : 'audio/mpeg';
      const blob = new Blob([arrayBuf.slice(0)], { type: detectedMime });
      const blobUrl = URL.createObjectURL(blob);
      const audio = new Audio();
      audio.preload = 'auto';
      audio.volume = 1.0;
      audio. defaultPlaybackRate = effectiveRate;
      audio.playbackRate = effectiveRate;
      (audio as HTMLAudioElement & { playsInline?: boolean }).playsInline = true;
      audio.setAttribute('playsinline', 'true');
      await applyPreferredSinkToAudioElement(audio);
      audio.src = blobUrl;
      this.activeAudioElement = audio;

      const playedViaAudioElement = await new Promise<boolean>((resolve) => {
        let settled = false;
        const finish = (ok: boolean) => {
          if (settled) return;
          settled = true;
          URL.revokeObjectURL(blobUrl);
          if (this.activeTimer) {
            clearTimeout(this.activeTimer);
            this.activeTimer = null;
          }
          if (this.activeAudioElement === audio) {
            this.activeAudioElement = null;
          }
          this.activeResolve = null;
          resolve(ok);
        };

        this.activeResolve = () => finish(false);
        audio.onended = () => finish(true);
        audio.onerror = () => finish(false);
        this.activeTimer = setTimeout(() => finish(true), 24000);
        audio.play().catch((err: unknown) => {
          const errName = (err as { name?: string })?.name || '';
          if (errName === 'NotAllowedError') {
            this.notifyPlaybackIssue(
              'AUTOPLAY_BLOCKED',
              i18n.t('simplifyLive.errors.ttsAutoplayBlockedListen')
            );
          }
          finish(false);
        });
      });

      if (playedViaAudioElement || this.stoppedManually || this.pausedQueue) {
        return playedViaAudioElement;
      }
    }

    const ctx = getOrCreateAudioContext();
    if (ctx) {
      if (ctx.state === 'suspended') {
        await ctx.resume().catch(() => {});
      }
      try {
        const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
        if (this.stoppedManually || this.pausedQueue) return false;
        return await new Promise<boolean>((resolve) => {
          const source = ctx.createBufferSource();
          source.buffer = decoded;
          source.playbackRate.value = effectiveRate;
          source.connect(ctx.destination);
          this.activeBufferSource = source;

          let settled = false;
          const finish = (ok: boolean) => {
            if (settled) return;
            settled = true;
            if (this.activeTimer) {
              clearTimeout(this.activeTimer);
              this.activeTimer = null;
            }
            this.activeBufferSource = null;
            this.activeResolve = null;
            resolve(ok);
          };

          this.activeResolve = () => finish(false);
          source.onended = () => finish(true);
          const maxMs = Math.min(25000, Math.max(3500, Math.ceil(decoded.duration * 1000) + 1200));
          this.activeTimer = setTimeout(() => finish(true), maxMs);
          try {
            source.start(0);
          } catch {
            finish(false);
          }
        });
      } catch {
        return false;
      }
    }

    return false;
  }

  private async tryPlayServerOrCachedTtsStream(
    cleanText: string,
    lang: string,
    offlineOnly?: boolean,
    onLatencyMeasured?: (ttsMs: number) => void,
    strictInternalOnly?: boolean,
    playbackRate = 1.06
  ): Promise<boolean> {
    if (typeof window === 'undefined') return false;

    const shortLang = (lang || 'fr').split('-')[0].toLowerCase().trim();
    const chunks = splitTtsTextIntoChunks(cleanText, 280);
    if (chunks.length === 0) return false;

    const startedAt = performance.now();
    const firstChunkPromise = this.fetchServerTtsChunk(
      chunks[0],
      shortLang,
      offlineOnly,
      strictInternalOnly
    );
    const nextChunkPromises = chunks
      .slice(1)
      .map((c) => this.fetchServerTtsChunk(c, shortLang, offlineOnly, strictInternalOnly));

    const firstBuf = await firstChunkPromise;
    if (!firstBuf || this.stoppedManually || this.pausedQueue) return false;
    onLatencyMeasured?.(Math.round(performance.now() - startedAt));

    const okFirst = await this.playAudioArrayBuffer(firstBuf, playbackRate);
    if (!okFirst) return false;

    for (const nextPromise of nextChunkPromises) {
      if (this.stoppedManually || this.pausedQueue) return false;
      const nextBuf = await nextPromise;
      if (!nextBuf) return false;
      const okNext = await this.playAudioArrayBuffer(nextBuf, playbackRate);
      if (!okNext) return false;
    }
    return true;
  }

  /**
   * Speaks via native browser `window.speechSynthesis` with larger sentence chunks (280 chars)
   * and adaptive catch-up rate so continuous speech is smooth, natural, and never stutters.
   */
  private async playViaNativeSpeechSynthesis(
    cleanText: string,
    lang: string,
    onLatencyMeasured?: (ttsMs: number) => void,
    playbackRate = 1.06
  ): Promise<boolean> {
    if (
      typeof window === 'undefined' ||
      !('speechSynthesis' in window) ||
      typeof SpeechSynthesisUtterance === 'undefined'
    ) {
      return false;
    }

    const synth = window.speechSynthesis;
    const bcp47 = resolveSpeechBcp47Tag(lang);
    const shortLang = bcp47.split('-')[0].toLowerCase();
    // NEVER speak native African languages with a robotic French/English browser fallback voice
    if (
      new Set(['ha', 'yo', 'ak', 'wo', 'ee', 'fon', 'am', 'rw', 'rn', 'om', 'ti', 'mg']).has(
        shortLang
      )
    ) {
      const voices = synth.getVoices();
      const hasAuthenticBrowserVoice = voices.some((v) => {
        const vl = (v.lang || '').toLowerCase().replace('_', '-');
        return vl === shortLang || vl.startsWith(`${shortLang}-`);
      });
      if (!hasAuthenticBrowserVoice) {
        return false;
      }
    }
    const chunks = splitTtsTextIntoChunks(cleanText, 280);
    if (chunks.length === 0) return false;

    const effectiveRate = Math.min(1.24, Math.max(0.95, playbackRate));
    const isMobileDevice =
      typeof navigator !== 'undefined' &&
      /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');

    const ttsStart = performance.now();
    let latencyReported = false;

    for (const chunk of chunks) {
      if (this.stoppedManually || this.pausedQueue) return false;

      const okChunk = await new Promise<boolean>((resolve) => {
        try {
          if (synth.paused) {
            synth.resume();
          }
        } catch {}

        const utterance = new SpeechSynthesisUtterance(chunk);
        utterance.lang = bcp47;
        utterance.rate = effectiveRate;
        utterance.volume = 1.0;

        try {
          const voices = synth.getVoices();
          const exactLocal = voices.find(
            (v) => v.lang.toLowerCase() === bcp47.toLowerCase() && v.localService
          );
          const exactVoice = voices.find((v) => v.lang.toLowerCase() === bcp47.toLowerCase());
          const prefixLocal = voices.find(
            (v) => v.lang.toLowerCase().startsWith(shortLang) && v.localService
          );
          const prefixVoice = voices.find((v) => v.lang.toLowerCase().startsWith(shortLang));
          const chosenVoice = exactLocal || exactVoice || prefixLocal || prefixVoice;
          if (chosenVoice) {
            utterance.voice = chosenVoice;
          }
        } catch {}

        let settled = false;
        let started = false;
        let keepAliveInterval: ReturnType<typeof setInterval> | null = null;
        let startWatchdog: ReturnType<typeof setTimeout> | null = null;

        const finish = (ok: boolean) => {
          if (settled) return;
          settled = true;
          if (keepAliveInterval) {
            clearInterval(keepAliveInterval);
            keepAliveInterval = null;
          }
          if (startWatchdog) {
            clearTimeout(startWatchdog);
            startWatchdog = null;
          }
          if (this.activeTimer) {
            clearTimeout(this.activeTimer);
            this.activeTimer = null;
          }
          this.activeResolve = null;
          resolve(ok);
        };

        this.activeResolve = () => finish(false);
        utterance.onstart = () => {
          started = true;
          if (startWatchdog) {
            clearTimeout(startWatchdog);
            startWatchdog = null;
          }
          // Only apply desktop Chrome 14s keepAlive on very long chunks (never on mobile where pause/resume stutters)
          if (!isMobileDevice && chunk.length > 220) {
            keepAliveInterval = setInterval(() => {
              try {
                if (synth.speaking && !synth.paused) {
                  synth.pause();
                  synth.resume();
                }
              } catch {}
            }, 13000);
          }

          if (!latencyReported) {
            latencyReported = true;
            onLatencyMeasured?.(Math.round(performance.now() - ttsStart));
          }
        };
        utterance.onend = () => finish(true);
        utterance.onerror = (ev) => {
          const errCode = (ev as unknown as { error?: string })?.error || '';
          if (errCode === 'not-allowed') {
            this.notifyPlaybackIssue(
              'AUTOPLAY_BLOCKED',
              i18n.t('simplifyLive.errors.ttsBrowserBlockedListen')
            );
          }
          finish(false);
        };

        startWatchdog = setTimeout(() => {
          if (!started && !settled) {
            try {
              synth.cancel();
            } catch {}
            this.notifyPlaybackIssue(
              'TTS_STALL',
              i18n.t('simplifyLive.errors.ttsQueueStuck')
            );
            finish(false);
          }
        }, 3800);

        const maxDurationMs = Math.min(26000, Math.max(4500, chunk.length * 130));
        this.activeTimer = setTimeout(() => finish(true), maxDurationMs);

        try {
          synth.speak(utterance);
        } catch {
          finish(false);
        }
      });

      if (!okChunk && (this.stoppedManually || this.pausedQueue)) {
        return false;
      }
    }

    if (!latencyReported) {
      onLatencyMeasured?.(Math.round(performance.now() - ttsStart));
    }
    return true;
  }

  private async playSingleTask(task: QueuedSpeakTask): Promise<boolean> {
    const clean = collapseImmediateWordRepeats(task.text || '');
    if (!clean || !isBrowserTtsSupported()) return false;

    this.stoppedManually = false;
    if (task.rememberForReplay !== false) {
      this.lastUtterance = { text: clean, lang: task.lang };
    }

    if (typeof window !== 'undefined') {
      const win = window as unknown as {
        __simplifySpokenHistory?: Array<{ text: string; lang: string; at: number }>;
      };
      if (!Array.isArray(win.__simplifySpokenHistory)) {
        win.__simplifySpokenHistory = [];
      }
      win.__simplifySpokenHistory.push({ text: clean, lang: task.lang, at: Date.now() });
    }

    const dynamicRate =
      task.playbackRate ?? computeAdaptiveSpeechRate(clean, this.queue.length);

    this.notifySpeakingState(true, clean);
    task.onStart?.();

    try {
      if (task.withChime) {
        playIncomingTurnChime();
        await new Promise((r) => setTimeout(r, 150));
        if (this.stoppedManually || this.pausedQueue) return false;
      }

      try {
        const streamedOrCached = await this.tryPlayServerOrCachedTtsStream(
          clean,
          task.lang,
          task.offlineOnly,
          task.onLatencyMeasured,
          task.strictInternalOnly,
          dynamicRate
        );
        if (streamedOrCached) {
          task.onComplete?.(true);
          return true;
        }
      } catch (err) {
        if (task.strictInternalOnly) {
          const code = err instanceof LiveEngineError ? err.code : 'TTS_ENGINE_UNAVAILABLE';
          const msg =
            err instanceof Error
              ? err.message
              : i18n.t('simplifyLive.errors.ttsInternalUnavailable');
          task.onStrictError?.(code, msg);
          task.onComplete?.(false);
          return false;
        }
      }

      if (this.stoppedManually || this.pausedQueue) return false;

      if (task.strictInternalOnly) {
        task.onStrictError?.(
          'TTS_ENGINE_UNAVAILABLE',
          i18n.t('simplifyLive.errors.ttsInternalUnavailable')
        );
        task.onComplete?.(false);
        return false;
      }

      // Fallback to native device speechSynthesis only when NOT in strict INTERNAL mode
      const nativeSpoken = await this.playViaNativeSpeechSynthesis(
        clean,
        task.lang,
        task.onLatencyMeasured,
        dynamicRate
      );
      task.onComplete?.(nativeSpoken);
      return nativeSpoken;
    } finally {
      this.notifySpeakingState(false);
    }
  }

  /**
   * Drains the TTS queue continuously.
   * When multiple translated segments have accumulated in memory while the previous segment
   * was playing, automatically coalesces consecutive same-language tasks into a single
   * continuous utterance so the voice reads fluidly without stopping between clauses!
   */
  private async drainQueue(): Promise<void> {
    if (this.isDraining) return;
    this.isDraining = true;
    try {
      while (this.queue.length > 0 && !this.pausedQueue) {
        const firstItem = this.queue.shift();
        if (!firstItem) break;

        const batchedItems: InternalQueueItem[] = [firstItem];
        let combinedText = firstItem.text.trim();

        // Coalesce consecutive waiting tasks of the same language (up to ~340 chars)
        while (this.queue.length > 0 && !this.pausedQueue) {
          const candidate = this.queue[0];
          const sameConfig =
            candidate.lang === firstItem.lang &&
            Boolean(candidate.offlineOnly) === Boolean(firstItem.offlineOnly) &&
            Boolean(candidate.strictInternalOnly) === Boolean(firstItem.strictInternalOnly);
          if (!sameConfig || combinedText.length + candidate.text.length > 340) {
            break;
          }
          const popped = this.queue.shift()!;
          batchedItems.push(popped);
          const needsPunct = !/[.!?؟؛;:،,]$/.test(combinedText);
          combinedText = `${combinedText}${needsPunct ? '.' : ''} ${popped.text.trim()}`.trim();
        }

        const catchUpRate = computeAdaptiveSpeechRate(
          combinedText,
          this.queue.length + (batchedItems.length > 1 ? 2 : 0)
        );

        const mergedTask: QueuedSpeakTask = {
          ...firstItem,
          text: combinedText,
          playbackRate: firstItem.playbackRate ?? catchUpRate,
          onStart: () => {
            for (const item of batchedItems) {
              item.onStart?.();
            }
          },
          onComplete: (spoken) => {
            for (const item of batchedItems) {
              item.onComplete?.(spoken);
            }
          },
          onStrictError: (code, msg) => {
            for (const item of batchedItems) {
              item.onStrictError?.(code, msg);
            }
          },
          onLatencyMeasured: (ttsMs) => {
            for (const item of batchedItems) {
              item.onLatencyMeasured?.(ttsMs);
            }
          },
        };

        const ok = await this.playSingleTask(mergedTask);
        for (const item of batchedItems) {
          item.resolve(ok);
        }
      }
    } finally {
      this.isDraining = false;
    }
  }

  /**
   * Queues a translated segment for ordered, gapless playback without cutting the previous segment.
   * Deduplicates by `dedupeKey` AND normalized sentence content within a 6-second window.
   */
  public enqueueSpeak(task: QueuedSpeakTask): Promise<boolean> {
    const clean = collapseImmediateWordRepeats(task.text || '');
    if (!clean || !isBrowserTtsSupported()) return Promise.resolve(false);

    const shortLang = (task.lang || 'fr').toLowerCase().trim().split('-')[0];
    const norm = normalizeComparableText(clean);
    if (!norm) return Promise.resolve(false);

    const now = Date.now();
    this.recentSpokenSentences = this.recentSpokenSentences.filter(
      (item) => now - item.at < 6000
    );

    const effectiveKey = task.dedupeKey || `${shortLang}::${norm}`;
    if (this.recentDedupeKeys.has(effectiveKey)) {
      return Promise.resolve(false);
    }

    // Prevent speaking the exact same sentence twice within 6 seconds
    const alreadySpokenRecently = this.recentSpokenSentences.some(
      (item) => item.lang === shortLang && item.norm === norm
    );
    if (alreadySpokenRecently) {
      return Promise.resolve(false);
    }

    this.recentDedupeKeys.add(effectiveKey);
    if (this.recentDedupeKeys.size > 60) {
      const oldest = this.recentDedupeKeys.values().next().value;
      if (oldest) this.recentDedupeKeys.delete(oldest);
    }

    this.recentSpokenSentences.push({ lang: shortLang, norm, at: now });
    if (this.recentSpokenSentences.length > 20) {
      this.recentSpokenSentences.shift();
    }

    if (task.rememberForReplay !== false) {
      this.lastUtterance = { text: clean, lang: task.lang };
    }

    // Prefetch audio in background while previous task is still playing
    if (this.isDraining || this.isSpeakingNow) {
      this.prefetchTaskAudio(clean, task.lang, task.offlineOnly, task.strictInternalOnly);
    }

    return new Promise<boolean>((resolve) => {
      this.queue.push({ ...task, text: clean, resolve });
      if (!this.pausedQueue) {
        void this.drainQueue();
      }
    });
  }

  /**
   * Interruptive immediate speak (clears queue and speaks right away).
   * Preserved for explicit user replay / urgent single-turn playback.
   */
  public async speak(
    text: string,
    lang: string,
    options?: {
      rememberForReplay?: boolean;
      offlineOnly?: boolean;
      strictInternalOnly?: boolean;
      withChime?: boolean;
      onStrictError?: (errorCode: string, message: string) => void;
      onLatencyMeasured?: (ttsMs: number) => void;
    }
  ): Promise<boolean> {
    this.stop();
    return await this.playSingleTask({
      text,
      lang,
      rememberForReplay: options?.rememberForReplay,
      offlineOnly: options?.offlineOnly,
      strictInternalOnly: options?.strictInternalOnly,
      withChime: options?.withChime,
      onStrictError: options?.onStrictError,
      onLatencyMeasured: options?.onLatencyMeasured,
    });
  }

  public async replayLast(): Promise<boolean> {
    if (!this.lastUtterance) {
      throw new Error(i18n.t('simplifyLive.errors.noPreviousAudio'));
    }
    return await this.speak(this.lastUtterance.text, this.lastUtterance.lang, {
      rememberForReplay: false,
    });
  }
}

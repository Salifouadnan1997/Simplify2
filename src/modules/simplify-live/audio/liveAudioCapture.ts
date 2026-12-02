/**
 * Simplify Live — Continuous AudioWorklet Capture, Adaptive VAD & Streaming PCM Chunker
 *
 * - Opens microphone with native WebRTC AEC (`echoCancellation: true`), `noiseSuppression`,
 *   and `autoGainControl` so loudspeakers & background noise are suppressed at the OS/driver level.
 * - Supports true continuous streaming (`continuousStreaming = true`) with NO fixed phrase duration cap:
 *   emits progressive overlapping WAV segments every ~3.5s (preferring low-energy dips) and on
 *   natural pauses, while keeping the AudioWorklet stream continuously open and reporting
 *   `'speaking'` vs `'paused_silence'` without ever closing the mic on silence.
 * - Supports `setEchoGated(gated)` to pause ingestion cleanly while TTS audio plays without headphones.
 */

import i18n from '../../../i18n';
import { assessPcmSpeechQuality } from './liveAsrStabilizer';

export type LiveMicSensitivityProfile = 'calm' | 'standard' | 'noisy';

export const LIVE_MIC_PROFILES: Record<
  LiveMicSensitivityProfile,
  { label: string; speechRmsThreshold: number; silenceHangoverMs: number }
> = {
  calm: {
    label: 'Calme (sensible)',
    speechRmsThreshold: 0.01,
    silenceHangoverMs: 1350,
  },
  standard: {
    label: 'Standard',
    speechRmsThreshold: 0.016,
    silenceHangoverMs: 1150,
  },
  noisy: {
    label: 'Bruyant (filtré)',
    speechRmsThreshold: 0.028,
    silenceHangoverMs: 900,
  },
};

export interface UtteranceEmitMeta {
  isStreamingChunk: boolean;
  sequenceNumber: number;
  snrDb?: number;
  activeSpeechMs?: number;
}

export interface AudioCaptureCallbacks {
  onLevel?: (rmsLevel: number, isSpeechDetected: boolean) => void;
  onSpeechStateChange?: (state: 'speaking' | 'paused_silence') => void;
  onUtteranceReady: (wavBlob: Blob, durationMs: number, meta?: UtteranceEmitMeta) => void;
  onStreamInterrupted?: (reason: string) => void;
  onError?: (message: string) => void;
}

export interface AudioCaptureOptions {
  targetSampleRate?: number;
  speechRmsThreshold?: number;
  silenceHangoverMs?: number;
  minUtteranceMs?: number;
  maxUtteranceMs?: number;
  preRollMs?: number;
  continuousStreaming?: boolean;
  progressiveChunkMs?: number;
  progressiveOverlapMs?: number;
}

const DEFAULT_OPTIONS: Required<AudioCaptureOptions> = {
  targetSampleRate: 16000,
  speechRmsThreshold: 0.016,
  silenceHangoverMs: 1150,
  minUtteranceMs: 500,
  maxUtteranceMs: 8000,
  preRollMs: 320,
  continuousStreaming: false,
  progressiveChunkMs: 6500,
  progressiveOverlapMs: 450,
};

/**
 * First-order high-pass filter (~70 Hz) to remove microphone DC offset and low-frequency
 * handling rumble without attenuating fundamental speech frequencies (85–3400+ Hz).
 */
export function applyHighPassDcFilter(
  samples: Float32Array,
  sampleRate = 16000,
  cutoffHz = 70
): Float32Array {
  if (samples.length === 0 || sampleRate <= 0) return samples;
  const rc = 1 / (2 * Math.PI * cutoffHz);
  const dt = 1 / sampleRate;
  const alpha = rc / (rc + dt);
  const out = new Float32Array(samples.length);
  let prevIn = samples[0];
  let prevOut = 0;
  out[0] = 0;
  for (let i = 1; i < samples.length; i += 1) {
    const x = samples[i];
    const y = alpha * (prevOut + x - prevIn);
    out[i] = y;
    prevIn = x;
    prevOut = y;
  }
  return out;
}

/**
 * Gentle peak-safe utterance normalization: lifts very quiet voices (RMS < 0.05)
 * up toward a clean speech level (target RMS ~0.09) without clipping peaks (> 0.92).
 */
export function normalizePcmUtterance(samples: Float32Array): Float32Array {
  if (samples.length === 0) return samples;
  let sumSq = 0;
  let peak = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const v = samples[i];
    sumSq += v * v;
    const av = Math.abs(v);
    if (av > peak) peak = av;
  }
  const rms = Math.sqrt(sumSq / samples.length);
  if (rms < 0.002 || peak < 0.005) return samples;

  let gain = 1;
  if (rms < 0.055) {
    gain = Math.min(4.0, 0.09 / rms);
  }
  if (peak * gain > 0.92) {
    gain = 0.92 / peak;
  }
  if (Math.abs(gain - 1) < 0.05) {
    return samples;
  }
  const out = new Float32Array(samples.length);
  for (let i = 0; i < samples.length; i += 1) {
    const scaled = samples[i] * gain;
    out[i] = scaled > 1 ? 1 : scaled < -1 ? -1 : scaled;
  }
  return out;
}

/**
 * Anti-aliasing windowed-sinc (Hann) FIR resampler from browser native rate (48/44.1 kHz)
 * down to 16 kHz mono. Prevents high-frequency aliasing distortion on French consonants
 * (s, f, ch, t, v, b) that box-averaging introduces.
 */
export function downsampleFloat32(
  samples: Float32Array,
  inputRate: number,
  outputRate: number
): Float32Array {
  if (inputRate === outputRate || outputRate <= 0 || inputRate <= 0 || samples.length === 0) {
    return samples;
  }
  const ratio = inputRate / outputRate;
  if (ratio <= 1) {
    // Linear interpolation for upsampling edge case
    const newLength = Math.max(1, Math.round(samples.length / ratio));
    const result = new Float32Array(newLength);
    for (let i = 0; i < newLength; i += 1) {
      const pos = i * ratio;
      const idx = Math.floor(pos);
      const frac = pos - idx;
      const s0 = samples[Math.min(idx, samples.length - 1)];
      const s1 = samples[Math.min(idx + 1, samples.length - 1)];
      result[i] = s0 + (s1 - s0) * frac;
    }
    return result;
  }

  const newLength = Math.max(1, Math.floor(samples.length / ratio));
  const result = new Float32Array(newLength);
  // Anti-aliasing cutoff slightly below Nyquist of outputRate (0.45 * outputRate)
  const cutoff = 0.45 / ratio;
  const halfKernel = Math.min(16, Math.max(6, Math.ceil(3 * ratio)));

  for (let i = 0; i < newLength; i += 1) {
    const center = i * ratio;
    const start = Math.max(0, Math.floor(center - halfKernel));
    const end = Math.min(samples.length - 1, Math.ceil(center + halfKernel));
    let sum = 0;
    let weightSum = 0;

    for (let j = start; j <= end; j += 1) {
      const x = j - center;
      const windowPos = (x + halfKernel) / (2 * halfKernel);
      const hann = 0.5 * (1 - Math.cos(2 * Math.PI * windowPos));
      const arg = 2 * Math.PI * cutoff * x;
      const sinc = Math.abs(x) < 1e-6 ? 2 * cutoff : Math.sin(arg) / (Math.PI * x);
      const w = sinc * hann;
      sum += samples[j] * w;
      weightSum += w;
    }
    result[i] = weightSum > 1e-9 ? sum / weightSum : samples[Math.min(Math.round(center), samples.length - 1)];
  }
  return result;
}

export function encodePcmFloat32ToWavBlob(
  samples: Float32Array,
  sampleRate = 16000
): Blob {
  const numSamples = samples.length;
  const byteLength = 44 + numSamples * 2;
  const buffer = new ArrayBuffer(byteLength);
  const view = new DataView(buffer);

  const writeString = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i += 1) {
      view.setUint8(offset + i, value.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i += 1) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    offset += 2;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

export function computeRms(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sumSquares = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const v = samples[i];
    sumSquares += v * v;
  }
  return Math.sqrt(sumSquares / samples.length);
}

export interface MicPermissionCheckResult {
  granted: boolean;
  stream?: MediaStream;
  error?: string;
  isOverlayOrPermissionBlock?: boolean;
}

/**
 * Cleanly requests or verifies microphone access in a single isolated call
 * without concurrent AudioContext / SpeechRecognition / enumerateDevices calls
 * that trigger Android Chrome's overlay/permission block dialog.
 */
export async function ensureMicrophonePermissionGranted(
  keepStreamOpen = false
): Promise<MicPermissionCheckResult> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    return {
      granted: false,
      error: i18n.t('simplifyLive.errors.micUnsupported'),
    };
  }

  // If Permissions API reports already granted and caller does not need a MediaStream, return immediately
  if (!keepStreamOpen && navigator.permissions && typeof navigator.permissions.query === 'function') {
    try {
      const status = await navigator.permissions.query({
        name: 'microphone' as PermissionName,
      });
      if (status.state === 'granted') {
        return { granted: true };
      }
    } catch {
      // Fallback to getUserMedia check
    }
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
    if (!keepStreamOpen) {
      stream.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {}
      });
      return { granted: true };
    }
    return { granted: true, stream };
  } catch (err: any) {
    const name = err?.name || '';
    const msg = String(err?.message || '');
    if (
      name === 'NotAllowedError' ||
      name === 'PermissionDeniedError' ||
      name === 'SecurityError' ||
      /permission|not allowed|denied/i.test(msg)
    ) {
      return {
        granted: false,
        isOverlayOrPermissionBlock: true,
        error: i18n.t('simplifyLive.errors.micBlockedMobile'),
      };
    }
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      return {
        granted: false,
        error: i18n.t('simplifyLive.errors.micNotFound'),
      };
    }
    return {
      granted: false,
      error: err?.message || i18n.t('simplifyLive.errors.micAccessDenied'),
    };
  }
}

export class LiveMicrophoneCapture {
  private stream: MediaStream | null = null;
  private audioContext: AudioContext | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private processorNode: ScriptProcessorNode | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private sinkGain: GainNode | null = null;

  private active = false;
  private paused = false;
  private echoGated = false;
  private speechStarted = false;
  private lastSpeechState: 'speaking' | 'paused_silence' = 'paused_silence';
  private preRollChunks: Float32Array[] = [];
  private preRollSamples = 0;
  private speechChunks: Float32Array[] = [];
  private speechTotalSamples = 0;
  private lastSpeechAt = 0;
  private utteranceStartedAt = 0;
  private chunkSequence = 0;
  private noiseFloorRms = 0.004;
  private callbacks: AudioCaptureCallbacks | null = null;
  private options: Required<AudioCaptureOptions> = DEFAULT_OPTIONS;
  private trackCleanupFns: Array<() => void> = [];

  public isActive(): boolean {
    return this.active && !this.paused;
  }

  public hasOpenStream(): boolean {
    return Boolean(this.active && this.stream && this.audioContext);
  }

  public setEchoGated(gated: boolean): void {
    this.echoGated = gated;
    if (gated) {
      this.callbacks?.onLevel?.(0, false);
    }
  }

  public updateSensitivity(profile: LiveMicSensitivityProfile): void {
    const cfg = LIVE_MIC_PROFILES[profile];
    this.options = {
      ...this.options,
      speechRmsThreshold: cfg.speechRmsThreshold,
      silenceHangoverMs: cfg.silenceHangoverMs,
    };
  }

  public pauseListening(flushPending = false): void {
    if (flushPending && this.active && !this.paused) {
      this.flushUtterance(false);
    }
    this.paused = true;
    this.resetUtteranceBuffer();
  }

  public resumeListening(callbacks?: AudioCaptureCallbacks): void {
    if (!this.hasOpenStream()) return;
    if (callbacks) {
      this.callbacks = callbacks;
    }
    this.resetUtteranceBuffer();
    if (this.audioContext?.state === 'suspended') {
      void this.audioContext.resume();
    }
    this.paused = false;
  }

  public async start(
    callbacks: AudioCaptureCallbacks,
    customOptions?: AudioCaptureOptions,
    preAcquiredStream?: MediaStream
  ): Promise<void> {
    this.options = { ...DEFAULT_OPTIONS, ...customOptions };
    this.callbacks = callbacks;
    this.chunkSequence = 0;
    this.echoGated = false;
    this.lastSpeechState = 'paused_silence';

    if (this.hasOpenStream() && !preAcquiredStream) {
      this.resumeListening(callbacks);
      return;
    }

    this.stop(false);

    if (preAcquiredStream) {
      this.stream = preAcquiredStream;
    } else {
      const check = await ensureMicrophonePermissionGranted(true);
      if (!check.granted || !check.stream) {
        throw new Error(check.error || i18n.t('simplifyLive.errors.micOpenFailed'));
      }
      this.stream = check.stream;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.audioContext = new AudioCtx();
    if (this.audioContext.state === 'suspended') {
      await this.audioContext.resume();
    }

    this.sourceNode = this.audioContext.createMediaStreamSource(this.stream);
    this.sinkGain = this.audioContext.createGain();
    this.sinkGain.gain.value = 0;
    this.sinkGain.connect(this.audioContext.destination);

    this.active = true;
    this.paused = false;
    this.resetUtteranceBuffer();
    this.attachTrackWatchers(this.stream);

    const attachedWorklet = await this.tryAttachAudioWorklet();
    if (!attachedWorklet) {
      this.attachScriptProcessorFallback();
    }
  }

  private attachTrackWatchers(stream: MediaStream): void {
    this.detachTrackWatchers();
    for (const track of stream.getAudioTracks()) {
      const onEnded = () => {
        if (!this.active) return;
        const cb = this.callbacks;
        this.stop(false);
        cb?.onStreamInterrupted?.('track_ended');
        cb?.onError?.(i18n.t('simplifyLive.errors.micDisconnected'));
      };
      const onMute = () => {
        if (!this.active) return;
        this.callbacks?.onStreamInterrupted?.('track_muted');
      };
      track.addEventListener('ended', onEnded);
      track.addEventListener('mute', onMute);
      this.trackCleanupFns.push(() => {
        track.removeEventListener('ended', onEnded);
        track.removeEventListener('mute', onMute);
      });
    }
  }

  private detachTrackWatchers(): void {
    for (const fn of this.trackCleanupFns) {
      try {
        fn();
      } catch {}
    }
    this.trackCleanupFns = [];
  }

  private async tryAttachAudioWorklet(): Promise<boolean> {
    if (!this.audioContext || !this.sourceNode || !this.sinkGain) return false;
    if (typeof AudioWorkletNode === 'undefined' || !this.audioContext.audioWorklet) {
      return false;
    }

    const processorCode = `
      class SimplifyLivePcmProcessor extends AudioWorkletProcessor {
        process(inputs) {
          const input = inputs[0];
          if (input && input[0] && input[0].length > 0) {
            this.port.postMessage(input[0].slice());
          }
          return true;
        }
      }
      registerProcessor('simplify-live-pcm-processor', SimplifyLivePcmProcessor);
    `;

    let blobUrl: string | null = null;
    try {
      blobUrl = URL.createObjectURL(
        new Blob([processorCode], { type: 'application/javascript' })
      );
      await this.audioContext.audioWorklet.addModule(blobUrl);
      this.workletNode = new AudioWorkletNode(
        this.audioContext,
        'simplify-live-pcm-processor'
      );
      this.workletNode.port.onmessage = (event: MessageEvent<Float32Array>) => {
        if (this.active && !this.paused && event.data) {
          this.handlePcmFrame(event.data);
        }
      };
      this.sourceNode.connect(this.workletNode);
      this.workletNode.connect(this.sinkGain);
      return true;
    } catch {
      return false;
    } finally {
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    }
  }

  private attachScriptProcessorFallback(): void {
    if (!this.audioContext || !this.sourceNode || !this.sinkGain) return;
    this.processorNode = this.audioContext.createScriptProcessor(4096, 1, 1);
    this.processorNode.onaudioprocess = (event: AudioProcessingEvent) => {
      if (!this.active || this.paused) return;
      const input = event.inputBuffer.getChannelData(0);
      this.handlePcmFrame(new Float32Array(input));
    };
    this.sourceNode.connect(this.processorNode);
    this.processorNode.connect(this.sinkGain);
  }

  private pushPreRoll(frame: Float32Array): void {
    const maxPreRollSamples = Math.round(
      (this.options.preRollMs / 1000) * this.options.targetSampleRate
    );
    if (maxPreRollSamples <= 0) return;

    this.preRollChunks.push(frame);
    this.preRollSamples += frame.length;
    while (this.preRollSamples > maxPreRollSamples && this.preRollChunks.length > 1) {
      const removed = this.preRollChunks.shift();
      if (removed) {
        this.preRollSamples -= removed.length;
      }
    }
  }

  private emitSpeechState(nextState: 'speaking' | 'paused_silence'): void {
    if (this.lastSpeechState !== nextState) {
      this.lastSpeechState = nextState;
      this.callbacks?.onSpeechStateChange?.(nextState);
    }
  }

  private handlePcmFrame(rawFrame: Float32Array): void {
    if (!this.active || this.paused || !this.audioContext) return;
    if (this.echoGated) {
      this.callbacks?.onLevel?.(0, false);
      return;
    }

    const now = performance.now();
    const downsampled = downsampleFloat32(
      rawFrame,
      this.audioContext.sampleRate,
      this.options.targetSampleRate
    );
    const rms = computeRms(downsampled);

    // Adaptive noise-floor estimation during non-speech frames (slow EMA)
    const baseThreshold = this.options.speechRmsThreshold;
    const onsetThreshold = Math.max(baseThreshold, this.noiseFloorRms * 2.4);
    // Hysteresis: lower hold threshold preserves soft French sentence endings ("bien", "mur")
    const holdThreshold = Math.max(baseThreshold * 0.65, this.noiseFloorRms * 1.55);
    const isAboveThreshold = this.speechStarted
      ? rms >= holdThreshold
      : rms >= onsetThreshold;

    if (!this.speechStarted && !isAboveThreshold) {
      this.noiseFloorRms = this.noiseFloorRms * 0.96 + Math.min(rms, baseThreshold) * 0.04;
      this.pushPreRoll(downsampled);
      this.emitSpeechState('paused_silence');
      this.callbacks?.onLevel?.(rms, false);
      return;
    }

    if (isAboveThreshold) {
      if (!this.speechStarted) {
        this.speechStarted = true;
        this.utteranceStartedAt = now;
        this.emitSpeechState('speaking');
        if (this.preRollChunks.length > 0) {
          this.speechChunks.push(...this.preRollChunks);
          this.speechTotalSamples += this.preRollSamples;
          this.preRollChunks = [];
          this.preRollSamples = 0;
        }
      }
      this.lastSpeechAt = now;
    }

    if (this.speechStarted) {
      this.speechChunks.push(downsampled);
      this.speechTotalSamples += downsampled.length;

      const elapsedSpeech = now - this.utteranceStartedAt;
      const silenceElapsed = now - this.lastSpeechAt;

      if (this.options.continuousStreaming) {
        // Respect natural mid-sentence pauses (~350-650ms) without cutting words in half:
        // Only emit an intermediate streaming chunk on a longer breath (>=750ms after >=3.2s)
        // or at `progressiveChunkMs` (6.5s) keeping a 450ms overlap ring.
        const microPauseReady =
          elapsedSpeech >= 3200 && !isAboveThreshold && silenceElapsed >= 750;
        const chunkCapReady = elapsedSpeech >= this.options.progressiveChunkMs;

        if (silenceElapsed >= this.options.silenceHangoverMs) {
          this.flushUtterance(false);
          this.emitSpeechState('paused_silence');
        } else if (microPauseReady || chunkCapReady) {
          this.flushUtterance(true);
        }
      } else {
        if (
          silenceElapsed >= this.options.silenceHangoverMs ||
          elapsedSpeech >= this.options.maxUtteranceMs
        ) {
          this.flushUtterance(false);
        }
      }
    }

    this.callbacks?.onLevel?.(rms, this.speechStarted);
  }

  public flushUtterance(keepStreamingTail = false): void {
    if (!this.speechStarted || this.speechTotalSamples === 0) {
      this.resetUtteranceBuffer();
      return;
    }

    const durationMs = Math.round(
      (this.speechTotalSamples / this.options.targetSampleRate) * 1000
    );

    if (durationMs < this.options.minUtteranceMs) {
      if (!keepStreamingTail) {
        this.resetUtteranceBuffer();
      }
      return;
    }

    const merged = new Float32Array(this.speechTotalSamples);
    let offset = 0;
    for (const chunk of this.speechChunks) {
      merged.set(chunk, offset);
      offset += chunk.length;
    }

    // Condition PCM utterance: remove DC offset + gentle peak-safe normalization + quality gate
    const highPassed = applyHighPassDcFilter(merged, this.options.targetSampleRate, 70);
    const quality = assessPcmSpeechQuality(
      highPassed,
      this.options.targetSampleRate,
      this.noiseFloorRms,
      260
    );

    if (!quality.isUsableSpeech) {
      if (!keepStreamingTail) {
        this.resetUtteranceBuffer();
      }
      return;
    }

    const conditioned = normalizePcmUtterance(highPassed);
    const wavBlob = encodePcmFloat32ToWavBlob(conditioned, this.options.targetSampleRate);
    this.chunkSequence += 1;
    const seq = this.chunkSequence;

    if (keepStreamingTail) {
      // Carry overlap into next streaming window while keeping speechStarted true
      const overlapSamples = Math.round(
        (this.options.progressiveOverlapMs / 1000) * this.options.targetSampleRate
      );
      const tailSlice =
        overlapSamples > 0 && merged.length > overlapSamples
          ? merged.slice(merged.length - overlapSamples)
          : null;
      this.speechChunks = tailSlice ? [tailSlice] : [];
      this.speechTotalSamples = tailSlice ? tailSlice.length : 0;
      const now = performance.now();
      this.utteranceStartedAt = now;
      this.lastSpeechAt = now;
    } else {
      this.resetUtteranceBuffer();
    }

    this.callbacks?.onUtteranceReady(wavBlob, durationMs, {
      isStreamingChunk: keepStreamingTail,
      sequenceNumber: seq,
      snrDb: quality.estimatedSnrDb,
      activeSpeechMs: quality.activeSpeechMs,
    });
  }

  private resetUtteranceBuffer(): void {
    this.speechStarted = false;
    this.preRollChunks = [];
    this.preRollSamples = 0;
    this.speechChunks = [];
    this.speechTotalSamples = 0;
    this.lastSpeechAt = 0;
    this.utteranceStartedAt = 0;
  }

  public stop(flushPending = false): void {
    if (flushPending && this.active && !this.paused) {
      this.flushUtterance(false);
    }
    this.active = false;
    this.paused = false;
    this.resetUtteranceBuffer();

    if (this.workletNode) {
      try {
        this.workletNode.port.onmessage = null;
        this.workletNode.disconnect();
      } catch {}
      this.workletNode = null;
    }

    if (this.processorNode) {
      try {
        this.processorNode.onaudioprocess = null;
        this.processorNode.disconnect();
      } catch {}
      this.processorNode = null;
    }

    if (this.sourceNode) {
      try {
        this.sourceNode.disconnect();
      } catch {}
      this.sourceNode = null;
    }

    if (this.sinkGain) {
      try {
        this.sinkGain.disconnect();
      } catch {}
      this.sinkGain = null;
    }

    this.detachTrackWatchers();
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        try {
          track.stop();
        } catch {}
      }
      this.stream = null;
    }

    if (this.audioContext) {
      try {
        void this.audioContext.close();
      } catch {}
      this.audioContext = null;
    }
  }
}

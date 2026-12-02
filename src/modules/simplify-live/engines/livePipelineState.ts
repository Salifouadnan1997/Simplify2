/**
 * Simplify Live — Explicit State Machine, Per-Segment Lifecycle,
 * Controlled Recovery Controller & Real ASR Latency Tracker
 */

import type {
  LivePipelineState,
  SegmentLifecycleRecord,
  SegmentLifecycleStage,
} from '../types/liveTypes';

export const PIPELINE_STATE_LABELS: Record<LivePipelineState, string> = {
  IDLE: 'En attente',
  INITIALIZING: 'Initialisation du microphone...',
  LISTENING: 'Écoute continue active',
  SPEECH_DETECTED: 'Parole détectée',
  TRANSCRIBING: 'Transcription en cours',
  TRANSLATING: 'Traduction en cours',
  SYNTHESIZING: 'Génération vocale',
  PLAYING: 'Lecture audio en cours',
  SILENCE: 'Pause silencieuse (micro maintenu)',
  RECOVERING: 'Reprise automatique en cours...',
  ERROR: 'Erreur critique — intervention requise',
  STOPPED: 'Arrêté',
};

const MAX_TRACKED_SEGMENTS = 120;

export class SegmentLifecycleTracker {
  private records = new Map<string, SegmentLifecycleRecord>();

  public mark(
    segmentId: string,
    stage: SegmentLifecycleStage,
    errorReason?: string
  ): SegmentLifecycleRecord {
    const now = Date.now();
    const existing = this.records.get(segmentId);
    const next: SegmentLifecycleRecord = existing
      ? {
          ...existing,
          stage,
          timestamps: {
            ...existing.timestamps,
            [stage]: now,
          },
          errorReason: errorReason ?? existing.errorReason,
        }
      : {
          segmentId,
          stage,
          timestamps: { [stage]: now },
          errorReason,
        };

    this.records.delete(segmentId);
    this.records.set(segmentId, next);
    if (this.records.size > MAX_TRACKED_SEGMENTS) {
      const oldest = this.records.keys().next().value;
      if (oldest) this.records.delete(oldest);
    }
    return next;
  }

  public get(segmentId: string): SegmentLifecycleRecord | undefined {
    return this.records.get(segmentId);
  }

  public getStats(): {
    total: number;
    recognized: number;
    translated: number;
    audioGenerated: number;
    audioTransmitted: number;
    audioReceived: number;
    audioPlayed: number;
    failed: number;
  } {
    let recognized = 0;
    let translated = 0;
    let audioGenerated = 0;
    let audioTransmitted = 0;
    let audioReceived = 0;
    let audioPlayed = 0;
    let failed = 0;

    for (const rec of this.records.values()) {
      if (rec.timestamps.recognized) recognized += 1;
      if (rec.timestamps.translated) translated += 1;
      if (rec.timestamps.audioGenerated) audioGenerated += 1;
      if (rec.timestamps.audioTransmitted) audioTransmitted += 1;
      if (rec.timestamps.audioReceived) audioReceived += 1;
      if (rec.timestamps.audioPlayed) audioPlayed += 1;
      if (rec.stage === 'failed') failed += 1;
    }

    return {
      total: this.records.size,
      recognized,
      translated,
      audioGenerated,
      audioTransmitted,
      audioReceived,
      audioPlayed,
      failed,
    };
  }

  public reset(): void {
    this.records.clear();
  }
}

export interface RecoveryScheduleResult {
  allowed: boolean;
  attempt: number;
  maxAttempts: number;
  delayMs: number;
  reason: string;
}

/**
 * Prevents infinite restart loops by enforcing bounded retries + exponential backoff.
 * Resets automatically once capture has remained healthy for `healthyResetWindowMs`.
 */
export class ControlledRecoveryController {
  private readonly backoffMs: number[];
  private readonly maxAttempts: number;
  private readonly healthyResetWindowMs: number;
  private attempts = 0;
  private lastHealthyAt = 0;
  private recovering = false;

  constructor(options?: {
    backoffMs?: number[];
    maxAttempts?: number;
    healthyResetWindowMs?: number;
  }) {
    this.backoffMs = options?.backoffMs || [250, 600, 1500, 3000];
    this.maxAttempts = options?.maxAttempts ?? this.backoffMs.length;
    this.healthyResetWindowMs = options?.healthyResetWindowMs ?? 15000;
  }

  public markHealthy(): void {
    this.lastHealthyAt = Date.now();
    this.recovering = false;
    this.attempts = 0;
  }

  public checkHealthyReset(): void {
    if (
      this.attempts > 0 &&
      !this.recovering &&
      this.lastHealthyAt > 0 &&
      Date.now() - this.lastHealthyAt >= this.healthyResetWindowMs
    ) {
      this.attempts = 0;
    }
  }

  public requestRetry(reason: string): RecoveryScheduleResult {
    this.checkHealthyReset();
    if (this.attempts >= this.maxAttempts) {
      this.recovering = false;
      return {
        allowed: false,
        attempt: this.attempts,
        maxAttempts: this.maxAttempts,
        delayMs: 0,
        reason,
      };
    }
    const delayMs =
      this.backoffMs[Math.min(this.attempts, this.backoffMs.length - 1)] ?? 1500;
    this.attempts += 1;
    this.recovering = true;
    return {
      allowed: true,
      attempt: this.attempts,
      maxAttempts: this.maxAttempts,
      delayMs,
      reason,
    };
  }

  public isRecovering(): boolean {
    return this.recovering;
  }

  public getAttempts(): number {
    return this.attempts;
  }

  public reset(): void {
    this.attempts = 0;
    this.lastHealthyAt = 0;
    this.recovering = false;
  }
}

/**
 * Tracks real speech/interim start timestamps so ASR commit latency (`asrMs`)
 * reflects measured recognition time instead of hardcoded zeros.
 */
export class RealAsrLatencyTracker {
  private windowStartedAt = 0;

  public markSpeechOrActivity(): void {
    if (this.windowStartedAt === 0) {
      this.windowStartedAt =
        typeof performance !== 'undefined' ? performance.now() : Date.now();
    }
  }

  public consumeCommitMs(): number {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (this.windowStartedAt <= 0) {
      return 1;
    }
    const elapsed = Math.max(1, Math.round(now - this.windowStartedAt));
    this.windowStartedAt = now;
    return elapsed;
  }

  public reset(): void {
    this.windowStartedAt = 0;
  }
}

/**
 * Simplify Live — Progressive Streaming Segmentation, Deduplication & Echo Guard
 *
 * Transforms continuous ASR (interim + final deltas) into linguistically coherent
 * clauses ready for streaming Machine Translation & ordered TTS playback:
 * - Never drops or truncates already-recognized words (including short 1-4 word phrases)
 * - Prevents duplicate words/clauses across continuous browser restarts & interim flushes
 * - Splits long monologues at clause/conjunction boundaries (never destructive word-by-word)
 * - Tracks per-stage latency telemetry & detects likely loudspeaker TTS echo
 */

import type { StageLatencyMetrics } from '../types/liveTypes';
import {
  collapseEngineBounceRepeats,
  isIsolatedDanglingFragment,
  reconcileAsrRunUpdate,
  stripRobustBoundaryOverlap,
} from '../audio/liveAsrStabilizer';

const CLAUSE_STRONG_PUNCTUATION = /^([\s\S]*?[.!?؟؛;])(?:\s+|$)/;
const CLAUSE_SOFT_PUNCTUATION = /^([\s\S]*?[,:—])(?:\s+|$)/;

const CONJUNCTION_BOUNDARIES = new Set<string>([
  'et',
  'mais',
  'donc',
  'or',
  'ni',
  'car',
  'puis',
  'ensuite',
  'alors',
  'pendant',
  'quand',
  'lorsque',
  'parce',
  'puisque',
  'cependant',
  'toutefois',
  'and',
  'but',
  'so',
  'because',
  'then',
  'while',
  'when',
  'however',
  'therefore',
  'although',
  'which',
  'that',
  'pero',
  'porque',
  'entonces',
  'und',
  'aber',
  'weil',
  'dann',
  'و',
  'لكن',
  'لأن',
  'ثم',
]);

export function normalizeComparableText(text: string): string {
  return (text || '')
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[.,!?;:«»"()\-؟؛،]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Collapses mechanical ASR bounce loops (2–8 word repeats, gapped restarts,
 * non-emphatic word stutters) while PRESERVING legitimate natural French/English
 * double repetitions ("oui oui", "très très bien", "doucement doucement").
 */
export function collapseImmediateWordRepeats(text: string): string {
  return collapseEngineBounceRepeats(text || '');
}

/**
 * Checks whether `candidate` is a near-duplicate of `reference` (e.g. when Web Speech API
 * revises punctuation or 1 minor word after an interim pause flush).
 */
export function isNearDuplicateSegment(reference: string, candidate: string): boolean {
  const refNorm = normalizeComparableText(reference);
  const candNorm = normalizeComparableText(candidate);
  if (!refNorm || !candNorm) return false;
  if (refNorm === candNorm) return true;
  if (refNorm.endsWith(candNorm)) return true;

  const refWords = refNorm.split(/\s+/).filter(Boolean);
  const candWords = candNorm.split(/\s+/).filter(Boolean);
  if (candWords.length === 0) return true;

  // Compare against the tail of reference of similar length
  const tailSlice = refWords.slice(Math.max(0, refWords.length - (candWords.length + 1)));

  // Distinct numbers (e.g. "point 1" vs "point 2") are never duplicates
  const tailNums = tailSlice.filter((w) => /^\d+$/.test(w)).join(',');
  const candNums = candWords.filter((w) => /^\d+$/.test(w)).join(',');
  if (tailNums !== candNums) {
    return false;
  }

  const tailSet = new Set(tailSlice);
  const matched = candWords.filter((w) => tailSet.has(w)).length;
  const ratio = matched / candWords.length;

  if (candWords.length >= 4 && ratio >= 0.92 && Math.abs(tailSlice.length - candWords.length) <= 1) {
    return true;
  }
  return false;
}

/**
 * Extracts only the genuine boundary overlap when a newly recognized segment
 * repeats the tail of `alreadyConfirmed` (exact or 1-word-tolerant fuzzy overlap),
 * WITHOUT dropping legitimate repeated words spoken later by the user.
 */
export function stripBoundaryWordOverlap(
  alreadyConfirmed: string,
  incomingSegment: string
): string {
  const cleanIncoming = collapseImmediateWordRepeats(incomingSegment || '');
  return stripRobustBoundaryOverlap(alreadyConfirmed || '', cleanIncoming, 24);
}

/**
 * Computes incremental suffix when ASR produces cumulative transcripts within the same run.
 * Uses ordered token alignment so a 1–2 word browser revision inside the prefix NEVER
 * re-emits the entire previously confirmed sentence.
 */
export function extractIncrementalDelta(
  alreadyConfirmed: string,
  incomingFullOrDelta: string
): string {
  return reconcileAsrRunUpdate(alreadyConfirmed || '', incomingFullOrDelta || '').delta;
}

/**
 * Extracts coherent clauses ready for progressive MT without waiting for monologue end,
 * while NEVER chopping continuous speech into 1–2 word fragments that cause TTS stuttering.
 */
export function extractReadyClauses(
  bufferText: string,
  options?: {
    flushAll?: boolean;
    softMinWords?: number;
    maxWordsWithoutBreak?: number;
    minWordsForStrongPunct?: number;
  }
): { readyClauses: string[]; remaining: string } {
  const flushAll = Boolean(options?.flushAll);
  const softMinWords = options?.softMinWords ?? 7;
  const maxWordsWithoutBreak = options?.maxWordsWithoutBreak ?? 16;
  const minWordsForStrongPunct = options?.minWordsForStrongPunct ?? 4;

  let working = collapseImmediateWordRepeats(bufferText || '');
  const readyClauses: string[] = [];

  while (working) {
    const strongMatch = working.match(CLAUSE_STRONG_PUNCTUATION);
    if (strongMatch && strongMatch[1]) {
      const clause = strongMatch[1].trim();
      const clauseWords = clause.split(/\s+/).filter(Boolean).length;
      const tailAfterStrong = working.slice(strongMatch[0].length).trim();

      // Avoid emitting a 1-2 word micro-fragment if the speaker is still continuing
      if (clauseWords >= minWordsForStrongPunct || flushAll) {
        if (clause) readyClauses.push(clause);
        working = tailAfterStrong;
        continue;
      }
      // If there are already enough words after the short punctuation, merge them into one smooth clause
      if (tailAfterStrong) {
        const mergedWithNext = `${clause} ${tailAfterStrong}`.trim();
        const totalWords = mergedWithNext.split(/\s+/).filter(Boolean).length;
        if (totalWords < minWordsForStrongPunct && !flushAll) {
          break;
        }
      } else if (!flushAll) {
        break;
      }
    }

    const softMatch = working.match(CLAUSE_SOFT_PUNCTUATION);
    if (softMatch && softMatch[1]) {
      const candidate = softMatch[1].trim();
      const wordCount = candidate.split(/\s+/).filter(Boolean).length;
      if (wordCount >= softMinWords || candidate.length >= 38) {
        readyClauses.push(candidate);
        working = working.slice(softMatch[0].length).trim();
        continue;
      }
    }

    const words = working.split(/\s+/).filter(Boolean);
    if (words.length >= maxWordsWithoutBreak) {
      let splitIdx = -1;
      for (let i = Math.min(words.length - 4, maxWordsWithoutBreak); i >= 7; i -= 1) {
        const cleanWord = normalizeComparableText(words[i]);
        if (CONJUNCTION_BOUNDARIES.has(cleanWord)) {
          splitIdx = i;
          break;
        }
      }
      if (splitIdx === -1) {
        splitIdx = Math.min(words.length - 3, 12);
      }
      if (splitIdx >= 6) {
        const clause = words.slice(0, splitIdx).join(' ').trim();
        if (clause) readyClauses.push(clause);
        working = words.slice(splitIdx).join(' ').trim();
        continue;
      }
    }

    break;
  }

  if (flushAll && working) {
    // If we already extracted a clause and `working` is just a tiny 1-2 word tail,
    // attach it to the last clause so TTS reads the whole thought smoothly!
    const tailWords = working.split(/\s+/).filter(Boolean).length;
    if (readyClauses.length > 0 && tailWords <= 2) {
      readyClauses[readyClauses.length - 1] = `${
        readyClauses[readyClauses.length - 1]
      } ${working}`.trim();
    } else {
      readyClauses.push(working);
    }
    working = '';
  }

  return { readyClauses, remaining: working };
}

/**
 * Continuous Speech Memory & Clause Tracker:
 * - Retains 100% of every spoken word in memory (`speechMemoryLog` + `clauseBuffer`) even when
 *   the speaker talks far ahead of the interpreter.
 * - Groups short 1-3 word bursts into complete, natural clauses so the interpreter never
 *   stutters word-by-word.
 */
export class StreamingTranscriptTracker {
  private confirmedTranscript = '';
  private clauseBuffer = '';
  private speechMemoryLog: string[] = [];
  private recentEmittedClauses: Array<{ norm: string; at: number }> = [];
  private emittedOrderCounter = 0;

  public reset(): void {
    this.confirmedTranscript = '';
    this.clauseBuffer = '';
    this.speechMemoryLog = [];
    this.recentEmittedClauses = [];
    this.emittedOrderCounter = 0;
  }

  public getConfirmedTranscript(): string {
    return this.confirmedTranscript;
  }

  public getPendingBuffer(): string {
    return this.clauseBuffer;
  }

  public getPendingWordCount(): number {
    if (!this.clauseBuffer.trim()) return 0;
    return this.clauseBuffer.trim().split(/\s+/).filter(Boolean).length;
  }

  public getMemoryLog(): string[] {
    return this.speechMemoryLog.slice();
  }

  /**
   * Appends recognized speech into the continuous memory buffer and extracts
   * only complete, coherent clauses ready for translation & continuous voice playback.
   */
  public pushRecognizedDelta(
    rawText: string,
    options?: {
      flushAll?: boolean;
      allowSoftConjunctionSplit?: boolean;
      minWordsToEmit?: number;
      sourceLang?: string;
      allowDanglingFragment?: boolean;
    }
  ): Array<{ text: string; sequenceNumber: number }> {
    const clean = collapseImmediateWordRepeats(rawText || '');
    if (clean) {
      // Compare against the last 24 confirmed words using robust boundary + revision overlap
      const confirmedWords = this.confirmedTranscript.split(/\s+/).filter(Boolean);
      const recentBoundaryTail = confirmedWords
        .slice(Math.max(0, confirmedWords.length - 24))
        .join(' ');
      const delta = stripBoundaryWordOverlap(recentBoundaryTail, clean);

      if (delta) {
        this.speechMemoryLog.push(delta);
        this.confirmedTranscript = this.confirmedTranscript
          ? `${this.confirmedTranscript} ${delta}`.replace(/\s+/g, ' ').trim()
          : delta;
        this.clauseBuffer = this.clauseBuffer
          ? `${this.clauseBuffer} ${delta}`.replace(/\s+/g, ' ').trim()
          : delta;
      }
    }

    const shouldFlushAll = options?.flushAll ?? false;
    const allowDangling = options?.allowDanglingFragment ?? false;
    const sourceLang = options?.sourceLang || 'fr';

    // Never emit an isolated dangling article/conjunction ("Les", "Et", "De la")
    // on soft silence pauses: keep it buffered so it merges naturally when the speaker continues.
    if (
      this.clauseBuffer &&
      !allowDangling &&
      isIsolatedDanglingFragment(this.clauseBuffer, sourceLang)
    ) {
      return [];
    }

    const minWordsToEmit = options?.minWordsToEmit ?? (shouldFlushAll ? 1 : 5);
    const currentBufferWords = this.getPendingWordCount();

    // Do not split or emit tiny 1-3 word fragments while the speaker is still talking
    if (!shouldFlushAll && currentBufferWords > 0 && currentBufferWords < minWordsToEmit) {
      return [];
    }

    const extracted = extractReadyClauses(this.clauseBuffer, {
      flushAll: shouldFlushAll,
      softMinWords: 7,
      maxWordsWithoutBreak: options?.allowSoftConjunctionSplit === false ? 999 : 16,
      minWordsForStrongPunct: shouldFlushAll ? 1 : 4,
    });
    this.clauseBuffer = extracted.remaining;

    const now = Date.now();
    this.recentEmittedClauses = this.recentEmittedClauses.filter(
      (item) => now - item.at < 4000
    );

    const results: Array<{ text: string; sequenceNumber: number }> = [];
    for (const rawClause of extracted.readyClauses) {
      const clause = collapseImmediateWordRepeats(rawClause);
      if (!allowDangling && isIsolatedDanglingFragment(clause, sourceLang)) {
        continue;
      }
      const norm = normalizeComparableText(clause);
      if (!norm) continue;

      // Guard against identical or near-duplicate rollover/hardware bounces within 4s
      const isDuplicate = this.recentEmittedClauses.some(
        (prev) =>
          prev.norm === norm ||
          (norm.split(/\s+/).length >= 4 && isNearDuplicateSegment(prev.norm, norm))
      );
      if (isDuplicate) {
        continue;
      }

      this.recentEmittedClauses.push({ norm, at: now });
      if (this.recentEmittedClauses.length > 16) {
        this.recentEmittedClauses.shift();
      }

      this.emittedOrderCounter += 1;
      results.push({
        text: clause,
        sequenceNumber: this.emittedOrderCounter,
      });
    }
    return results;
  }

  public flushRemaining(options?: {
    allowDanglingFragment?: boolean;
    discardIfDangling?: boolean;
    sourceLang?: string;
  }): Array<{ text: string; sequenceNumber: number }> {
    const sourceLang = options?.sourceLang || 'fr';
    if (
      this.clauseBuffer &&
      !options?.allowDanglingFragment &&
      isIsolatedDanglingFragment(this.clauseBuffer, sourceLang)
    ) {
      if (options?.discardIfDangling) {
        this.clauseBuffer = '';
      }
      return [];
    }
    return this.pushRecognizedDelta('', {
      flushAll: true,
      minWordsToEmit: 1,
      sourceLang,
      allowDanglingFragment: options?.allowDanglingFragment ?? false,
    });
  }
}

/**
 * Tracks recently spoken TTS utterances on this device to prevent self-transcription
 * echo loops when speakers play without headphones.
 */
export class TtsEchoGuard {
  private recentSpoken: Array<{ norm: string; words: string[]; expiresAt: number }> = [];

  public recordSpokenOutput(text: string, ttlMs = 10000): void {
    const norm = normalizeComparableText(text);
    if (!norm) return;
    const words = norm.split(/\s+/).filter((w) => w.length >= 2);
    if (words.length === 0) return;
    const now = Date.now();
    this.recentSpoken = this.recentSpoken.filter((item) => item.expiresAt > now);
    this.recentSpoken.push({
      norm,
      words,
      expiresAt: now + ttlMs,
    });
    if (this.recentSpoken.length > 24) {
      this.recentSpoken.shift();
    }
  }

  public isLikelyEcho(asrCandidate: string): boolean {
    const norm = normalizeComparableText(asrCandidate);
    if (!norm) return false;
    const now = Date.now();
    this.recentSpoken = this.recentSpoken.filter((item) => item.expiresAt > now);
    if (this.recentSpoken.length === 0) return false;

    const candWords = norm.split(/\s+/).filter((w) => w.length >= 2);
    if (candWords.length === 0) return false;
    const candSet = new Set(candWords);

    for (const spoken of this.recentSpoken) {
      if (spoken.norm === norm) return true;
      if (norm.length >= 8 && (spoken.norm.includes(norm) || norm.includes(spoken.norm))) {
        return true;
      }
      const overlap = spoken.words.filter((w) => candSet.has(w)).length;
      const ratio = overlap / Math.max(1, Math.min(spoken.words.length, candWords.length));
      if ((overlap >= 2 && ratio >= 0.65) || (overlap >= 3 && ratio >= 0.6)) {
        return true;
      }
    }
    return false;
  }

  public clear(): void {
    this.recentSpoken = [];
  }
}

/**
 * Lightweight rolling latency tracker for measuring real ASR, MT, TTS, and E2E timings.
 */
export class LiveLatencyMonitor {
  private samples: StageLatencyMetrics[] = [];

  public record(sample: StageLatencyMetrics): StageLatencyMetrics {
    this.samples.push(sample);
    if (this.samples.length > 40) {
      this.samples.shift();
    }
    return sample;
  }

  public getLatest(): StageLatencyMetrics | null {
    return this.samples.length > 0 ? this.samples[this.samples.length - 1] : null;
  }

  public getAverageSummary(): {
    count: number;
    avgAsrMs: number | null;
    avgMtMs: number | null;
    avgTtsMs: number | null;
    avgBroadcastMs: number | null;
    avgTotalFirstOutputMs: number | null;
  } {
    const avg = (vals: number[]): number | null =>
      vals.length === 0
        ? null
        : Math.round(vals.reduce((acc, v) => acc + v, 0) / vals.length);

    return {
      count: this.samples.length,
      avgAsrMs: avg(this.samples.map((s) => s.asrMs).filter((v): v is number => typeof v === 'number')),
      avgMtMs: avg(this.samples.map((s) => s.mtMs).filter((v): v is number => typeof v === 'number')),
      avgTtsMs: avg(this.samples.map((s) => s.ttsMs).filter((v): v is number => typeof v === 'number')),
      avgBroadcastMs: avg(
        this.samples.map((s) => s.broadcastMs).filter((v): v is number => typeof v === 'number')
      ),
      avgTotalFirstOutputMs: avg(
        this.samples
          .map((s) => s.totalFirstOutputMs)
          .filter((v): v is number => typeof v === 'number')
      ),
    };
  }

  public reset(): void {
    this.samples = [];
  }
}

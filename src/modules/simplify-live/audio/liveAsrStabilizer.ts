/**
 * Simplify Live — ASR Stabilization, Deduplication & Utterance Completeness Guard
 *
 * Pure, deterministic, runtime-agnostic ASR stabilization layer:
 * - Preserves faithful spoken words without inventing or rewriting meaning.
 * - Distinguishes legitimate spoken repetitions ("oui oui", "très très bien")
 *   from mechanical ASR engine bounce/rollover loops.
 * - Reconciles cumulative Web Speech API revisions and cross-rollover overlaps
 *   so revising 1–2 prefix words NEVER re-emits the entire sentence.
 * - Prevents isolated dangling determiners/conjunctions ("Les", "Et", "Mais")
 *   from being finalized as complete standalone sentences.
 * - Evaluates PCM audio quality (SNR, clipping, active speech duration) before
 *   sending chunks to Whisper / server ASR.
 */

export interface AsrReconcileResult {
  delta: string;
  updatedEmittedRun: string;
  suppressedAsDuplicate: boolean;
  reason:
    | 'empty'
    | 'fresh'
    | 'exact_duplicate'
    | 'prefix_expansion'
    | 'revised_prefix_alignment'
    | 'boundary_overlap'
    | 'rollover_echo'
    | 'near_duplicate_revision';
}

export interface PcmQualityAssessment {
  rms: number;
  peak: number;
  clippingRatio: number;
  estimatedSnrDb: number;
  durationMs: number;
  activeSpeechMs: number;
  isUsableSpeech: boolean;
  rejectReason?: 'too_short' | 'low_energy' | 'insufficient_speech_frames';
}

/**
 * Words that speakers legitimately repeat twice consecutively in French/English
 * for natural emphasis, confirmation, or politeness.
 */
const LEGITIMATE_DOUBLE_REPEATS = new Set<string>([
  'oui',
  'non',
  'très',
  'tres',
  'bien',
  'doucement',
  'merci',
  'vite',
  'encore',
  'attends',
  'attendez',
  'allô',
  'allo',
  'pardon',
  'voilà',
  'voila',
  'bon',
  'ok',
  'okay',
  'allez',
  'vraiment',
  'beaucoup',
  'trop',
  'petit',
  'grand',
  'fort',
  'lentement',
  'yes',
  'no',
  'very',
  'please',
  'wait',
  'really',
  'slowly',
  'sorry',
  'thanks',
  'good',
  'well',
]);

/**
 * Function words (articles, determiners, prepositions, conjunctions, clitic pronouns)
 * that cannot stand alone as a complete sentence and indicate an unfinished utterance
 * when left hanging at the end of a brief pause.
 */
const FRENCH_DANGLING_TOKENS = new Set<string>([
  'le',
  'la',
  'les',
  'l',
  'un',
  'une',
  'des',
  'du',
  'de',
  'd',
  'au',
  'aux',
  'à',
  'a',
  'en',
  'dans',
  'sur',
  'sous',
  'par',
  'pour',
  'avec',
  'sans',
  'chez',
  'vers',
  'et',
  'ou',
  'où',
  'mais',
  'donc',
  'or',
  'ni',
  'car',
  'que',
  'qu',
  'qui',
  'quoi',
  'dont',
  'si',
  'quand',
  'lorsque',
  'puisque',
  'parce',
  'comme',
  'puis',
  'depuis',
  'je',
  'j',
  'tu',
  'il',
  'elle',
  'on',
  'nous',
  'vous',
  'ils',
  'elles',
  'ce',
  'cet',
  'cette',
  'ces',
  'mon',
  'ma',
  'mes',
  'ton',
  'ta',
  'tes',
  'son',
  'sa',
  'ses',
  'notre',
  'nos',
  'votre',
  'vos',
  'leur',
  'leurs',
  'ne',
  'n',
  'se',
  's',
  'me',
  'm',
  'te',
  't',
  'y',
]);

const ENGLISH_DANGLING_TOKENS = new Set<string>([
  'the',
  'a',
  'an',
  'and',
  'or',
  'but',
  'if',
  'that',
  'which',
  'who',
  'to',
  'of',
  'in',
  'on',
  'at',
  'for',
  'with',
  'from',
  'by',
  'as',
  'when',
  'while',
  'because',
  'since',
]);

export function normalizeAsrComparable(text: string): string {
  return (text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’‘`]/g, "'")
    .replace(/[.,!?;:«»"()[\]{}\-–—؟؛،]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenizeDisplay(text: string): string[] {
  return (text || '').replace(/\s+/g, ' ').trim().split(/\s+/).filter(Boolean);
}

function normalizeToken(token: string): string {
  return normalizeAsrComparable(token);
}

function getDanglingSet(lang = 'fr'): Set<string> {
  const base = (lang || 'fr').toLowerCase().trim().split('-')[0];
  if (base === 'en') return ENGLISH_DANGLING_TOKENS;
  return FRENCH_DANGLING_TOKENS;
}

/**
 * Returns true if `text` is merely an isolated 1-word (or 2-function-word)
 * dangling fragment such as "Les", "De la", "Et", "Mais", "Ce que",
 * which must NOT be finalized as a standalone complete sentence on a brief pause.
 */
export function isIsolatedDanglingFragment(text: string, lang = 'fr'): boolean {
  const norm = normalizeAsrComparable(text);
  if (!norm) return true;
  const tokens = norm.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return true;
  const danglingSet = getDanglingSet(lang);
  if (tokens.length === 1) {
    return danglingSet.has(tokens[0]) || tokens[0].length <= 1;
  }
  if (tokens.length === 2) {
    return danglingSet.has(tokens[0]) && danglingSet.has(tokens[1]);
  }
  return false;
}

/**
 * Returns true when an utterance ends on a dangling determiner, conjunction,
 * or preposition (e.g. "ils ont cassé le mur et", "je suis venu au"),
 * signaling the speaker is likely pausing briefly mid-sentence.
 */
export function endsWithDanglingToken(text: string, lang = 'fr'): boolean {
  const trimmed = (text || '').trim();
  if (!trimmed || /[.!?؟؛]$/.test(trimmed)) return false;
  const tokens = normalizeAsrComparable(trimmed).split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return false;
  const last = tokens[tokens.length - 1];
  return getDanglingSet(lang).has(last);
}

/**
 * Removes mechanical ASR bounce loops WITHOUT erasing legitimate double
 * spoken repetitions ("oui oui", "très très bien", "doucement doucement").
 *
 * Handles:
 * 1. Immediate 2–8 word mechanical clause repeats ("comment vous allez comment vous allez").
 * 2. Gapped restart echoes within the same ASR slot where the engine restarts the clause
 *    after a 1–3 word misfire ("bonjour comment vous allez expliquer vous allez bonjour comment vous allez ?").
 * 3. Single-word mechanical stutter loops (3+ repeats of any word, or 2+ repeats of non-emphatic words).
 */
export function collapseEngineBounceRepeats(text: string): string {
  let words = tokenizeDisplay(text);
  if (words.length <= 1) return words.join(' ');

  // Pass 1: Collapse gapped restart echoes of a 3+ word anchor inside the same utterance.
  // Example: ["Bonjour,", "comment", "vous", "allez", "expliquer", "vous", "allez", "bonjour", "comment", "vous", "allez", "?"]
  // When an anchor of >=3 words reappears after a short 1–4 word misfire gap, keep the
  // later cleaner restart (which usually carries the finalized revision/punctuation).
  let changed = true;
  let guard = 0;
  while (changed && guard < 4) {
    changed = false;
    guard += 1;
    const normWords = words.map(normalizeToken);
    outer: for (let anchorLen = Math.min(8, Math.floor(words.length / 2)); anchorLen >= 3; anchorLen -= 1) {
      for (let i = 0; i <= words.length - anchorLen * 2; i += 1) {
        const anchorA = normWords.slice(i, i + anchorLen).join(' ');
        if (!anchorA) continue;
        // Look ahead for the same 3+ word anchor separated by a 0..4 word gap
        const maxGap = Math.min(4, words.length - (i + anchorLen * 2));
        for (let gap = 0; gap <= maxGap; gap += 1) {
          const j = i + anchorLen + gap;
          const anchorB = normWords.slice(j, j + anchorLen).join(' ');
          if (anchorA === anchorB) {
            if (gap === 0) {
              // Immediate multi-word repeat: keep first span, inherit trailing punct from second
              const kept = words.slice(i, i + anchorLen);
              const secondLast = words[j + anchorLen - 1] || '';
              const punct = secondLast.match(/([.!?؟؛;,]+)$/);
              if (punct && !/[.!?؟؛;,]$/.test(kept[kept.length - 1])) {
                kept[kept.length - 1] = `${kept[kept.length - 1]}${punct[1]}`;
              }
              words = [...words.slice(0, i), ...kept, ...words.slice(j + anchorLen)];
            } else {
              // Gapped restart echo: drop the aborted first attempt + misfire gap,
              // preserve initial capitalization if it was at the start of the utterance.
              const restarted = words.slice(j);
              if (i === 0 && words[0] && restarted[0]) {
                const firstChar = words[0][0];
                if (firstChar === firstChar.toUpperCase() && firstChar !== firstChar.toLowerCase()) {
                  restarted[0] = restarted[0].charAt(0).toUpperCase() + restarted[0].slice(1);
                }
              }
              words = [...words.slice(0, i), ...restarted];
            }
            changed = true;
            break outer;
          }
        }
      }
    }
  }

  // Pass 2: Collapse immediate 2-word repeats and non-legitimate 1-word stutters
  const cleaned: string[] = [];
  let idx = 0;
  while (idx < words.length) {
    // Check 2-word immediate repeat (e.g. "vous allez vous allez")
    if (idx + 3 < words.length) {
      const a2 = `${normalizeToken(words[idx])} ${normalizeToken(words[idx + 1])}`;
      const b2 = `${normalizeToken(words[idx + 2])} ${normalizeToken(words[idx + 3])}`;
      if (a2.trim() && a2 === b2) {
        const kept = [words[idx], words[idx + 1]];
        const punct = (words[idx + 3] || '').match(/([.!?؟؛;,]+)$/);
        if (punct && !/[.!?؟؛;,]$/.test(kept[1])) {
          kept[1] = `${kept[1]}${punct[1]}`;
        }
        cleaned.push(...kept);
        idx += 4;
        continue;
      }
    }

    // Check 1-word consecutive runs
    const currentNorm = normalizeToken(words[idx]);
    let runEnd = idx + 1;
    while (runEnd < words.length && currentNorm && normalizeToken(words[runEnd]) === currentNorm) {
      runEnd += 1;
    }
    const runLen = runEnd - idx;
    if (runLen >= 2) {
      const rawLower = (words[idx] || '').toLowerCase().replace(/[.,!?;:«»"()\-؟؛،]+$/g, '');
      const isLegitimateDouble =
        LEGITIMATE_DOUBLE_REPEATS.has(rawLower) || LEGITIMATE_DOUBLE_REPEATS.has(currentNorm);
      if (isLegitimateDouble) {
        // Preserve natural double repetition ("oui oui", "très très"), cap 3+ stutter loops at 2
        cleaned.push(words[idx], words[idx + 1]);
      } else {
        // Mechanical single-word ASR bounce ("les les" -> "les")
        const kept = words[idx];
        const lastPunct = (words[runEnd - 1] || '').match(/([.!?؟؛;,]+)$/);
        cleaned.push(
          lastPunct && !/[.!?؟؛;,]$/.test(kept) ? `${kept}${lastPunct[1]}` : kept
        );
      }
      idx = runEnd;
      continue;
    }

    cleaned.push(words[idx]);
    idx += 1;
  }

  return cleaned.join(' ').replace(/\s+/g, ' ').trim();
}

/**
 * Computes ordered subsequence alignment between `prevNorm` and `nextNorm`.
 * Returns the number of matched tokens from `prevNorm` found in order inside `nextNorm`
 * and the index in `nextNorm` immediately AFTER the last matched token.
 */
function alignPrefixTokens(
  prevNorm: string[],
  nextNorm: string[]
): { matchedCount: number; nextEndIndex: number } {
  let matchedCount = 0;
  let nextCursor = 0;
  let lastMatchedNextIdx = -1;

  for (let p = 0; p < prevNorm.length; p += 1) {
    const token = prevNorm[p];
    if (!token) continue;
    // Search within a bounded local window so we don't jump far ahead to an unrelated repetition
    const searchLimit = Math.min(nextNorm.length, nextCursor + 5);
    let foundAt = -1;
    for (let n = nextCursor; n < searchLimit; n += 1) {
      if (nextNorm[n] === token) {
        foundAt = n;
        break;
      }
    }
    if (foundAt !== -1) {
      matchedCount += 1;
      lastMatchedNextIdx = foundAt;
      nextCursor = foundAt + 1;
    }
  }

  return {
    matchedCount,
    nextEndIndex: lastMatchedNextIdx + 1,
  };
}

/**
 * Strips exact or 1-token-tolerant boundary overlap when `incoming` starts with
 * words already emitted at the tail of `reference`.
 */
export function stripRobustBoundaryOverlap(
  reference: string,
  incoming: string,
  maxWindowWords = 24
): string {
  const prevWords = tokenizeDisplay(reference);
  const nextWords = tokenizeDisplay(incoming);
  if (nextWords.length === 0) return '';
  if (prevWords.length === 0) return nextWords.join(' ');

  const tailWords = prevWords.slice(Math.max(0, prevWords.length - maxWindowWords));
  const tailNorm = tailWords.map(normalizeToken);
  const nextNorm = nextWords.map(normalizeToken);

  // 1. Exact suffix-to-prefix overlap (longest first)
  const maxOverlap = Math.min(tailNorm.length, nextNorm.length);
  for (let overlap = maxOverlap; overlap >= 1; overlap -= 1) {
    const a = tailNorm.slice(tailNorm.length - overlap).join(' ');
    const b = nextNorm.slice(0, overlap).join(' ');
    if (a && a === b) {
      // Do not erase a legitimate 1-word answer unless it's a multi-word echo
      if (overlap === 1 && nextWords.length === 1) {
        return nextWords.join(' ');
      }
      return nextWords.slice(overlap).join(' ').trim();
    }
  }

  // 2. Fuzzy suffix-to-prefix overlap for spans >= 4 words (tolerates 1 revised ASR word)
  if (tailNorm.length >= 4 && nextNorm.length >= 4) {
    const maxFuzzy = Math.min(tailNorm.length, nextNorm.length, 16);
    for (let overlap = maxFuzzy; overlap >= 4; overlap -= 1) {
      const aSlice = tailNorm.slice(tailNorm.length - overlap);
      const bSlice = nextNorm.slice(0, overlap);
      let exactPosMatches = 0;
      for (let k = 0; k < overlap; k += 1) {
        if (aSlice[k] === bSlice[k]) exactPosMatches += 1;
      }
      if (exactPosMatches / overlap >= 0.75) {
        return nextWords.slice(overlap).join(' ').trim();
      }
    }
  }

  return nextWords.join(' ');
}

/**
 * Reconciles an incoming ASR transcript (either cumulative within a run or arriving right
 * after a Chromium rollover) against what has already been emitted.
 *
 * Guarantees:
 * - A 1-2 word browser revision inside an already-emitted cumulative prefix NEVER re-emits
 *   the whole sentence from word 0.
 * - Cross-rollover echoes (when Chrome restarts after silence/60s and repeats the tail)
 *   are cleanly stripped without eating new speech.
 */
export function reconcileAsrRunUpdate(
  alreadyEmittedInRun: string,
  incomingRunText: string,
  priorRunsTail = ''
): AsrReconcileResult {
  const cleanIncoming = collapseEngineBounceRepeats(incomingRunText || '');
  if (!cleanIncoming) {
    return {
      delta: '',
      updatedEmittedRun: alreadyEmittedInRun,
      suppressedAsDuplicate: false,
      reason: 'empty',
    };
  }

  const prevRun = (alreadyEmittedInRun || '').replace(/\s+/g, ' ').trim();
  const prevNorm = normalizeAsrComparable(prevRun);
  const nextNorm = normalizeAsrComparable(cleanIncoming);

  if (!nextNorm) {
    return {
      delta: '',
      updatedEmittedRun: prevRun,
      suppressedAsDuplicate: false,
      reason: 'empty',
    };
  }

  // Case 0: Fresh run (after rollover or start) -> check against priorRunsTail
  if (!prevRun) {
    if (priorRunsTail) {
      const priorNorm = normalizeAsrComparable(priorRunsTail);
      if (priorNorm && (priorNorm === nextNorm || priorNorm.endsWith(` ${nextNorm}`))) {
        return {
          delta: '',
          updatedEmittedRun: cleanIncoming,
          suppressedAsDuplicate: true,
          reason: 'rollover_echo',
        };
      }
      const afterRolloverOverlap = stripRobustBoundaryOverlap(priorRunsTail, cleanIncoming, 28);
      if (!afterRolloverOverlap) {
        return {
          delta: '',
          updatedEmittedRun: cleanIncoming,
          suppressedAsDuplicate: true,
          reason: 'rollover_echo',
        };
      }
      if (normalizeAsrComparable(afterRolloverOverlap) !== nextNorm) {
        return {
          delta: afterRolloverOverlap,
          updatedEmittedRun: cleanIncoming,
          suppressedAsDuplicate: false,
          reason: 'boundary_overlap',
        };
      }
    }
    return {
      delta: cleanIncoming,
      updatedEmittedRun: cleanIncoming,
      suppressedAsDuplicate: false,
      reason: 'fresh',
    };
  }

  // Case 1: Identical or strict tail duplicate
  if (prevNorm === nextNorm || prevNorm.endsWith(` ${nextNorm}`)) {
    return {
      delta: '',
      updatedEmittedRun: prevRun,
      suppressedAsDuplicate: true,
      reason: 'exact_duplicate',
    };
  }

  const prevWords = tokenizeDisplay(prevRun);
  const nextWords = tokenizeDisplay(cleanIncoming);
  const prevNormWords = prevWords.map(normalizeToken);
  const nextNormWords = nextWords.map(normalizeToken);

  // Case 2: Exact cumulative prefix expansion
  if (nextNorm.startsWith(`${prevNorm} `)) {
    const delta = nextWords.slice(prevWords.length).join(' ').trim();
    return {
      delta,
      updatedEmittedRun: cleanIncoming,
      suppressedAsDuplicate: !delta,
      reason: 'prefix_expansion',
    };
  }

  // Case 3: Cumulative revision with 1+ words revised/corrected inside the prefix
  // (e.g. pause emitted "Bonjour, comment vous allez expliquer vous allez"
  //  and final arrived as "Bonjour, comment vous allez ? J'espère que vous allez bien.")
  if (prevNormWords.length >= 2) {
    const { matchedCount, nextEndIndex } = alignPrefixTokens(prevNormWords, nextNormWords);
    const coverageOfPrev = matchedCount / prevNormWords.length;
    const startsSameAnchor =
      prevNormWords[0] === nextNormWords[0] &&
      (prevNormWords.length === 1 || prevNormWords[1] === nextNormWords[1]);

    // If the revised incoming utterance aligns well with what we already emitted:
    if (coverageOfPrev >= 0.58 || (startsSameAnchor && coverageOfPrev >= 0.45)) {
      const tailSlice = nextWords.slice(nextEndIndex).join(' ').trim();
      if (!tailSlice) {
        // Same utterance revised in place with no new words spoken ahead -> do NOT re-emit!
        return {
          delta: '',
          updatedEmittedRun: cleanIncoming.length >= prevRun.length ? cleanIncoming : prevRun,
          suppressedAsDuplicate: true,
          reason: 'near_duplicate_revision',
        };
      }
      return {
        delta: tailSlice,
        updatedEmittedRun: cleanIncoming,
        suppressedAsDuplicate: false,
        reason: 'revised_prefix_alignment',
      };
    }
  }

  // Case 4: Boundary overlap (incoming repeats tail of prevRun)
  const afterBoundary = stripRobustBoundaryOverlap(prevRun, cleanIncoming, 24);
  if (!afterBoundary) {
    return {
      delta: '',
      updatedEmittedRun: prevRun,
      suppressedAsDuplicate: true,
      reason: 'near_duplicate_revision',
    };
  }
  if (normalizeAsrComparable(afterBoundary) !== nextNorm) {
    return {
      delta: afterBoundary,
      updatedEmittedRun: `${prevRun} ${afterBoundary}`.replace(/\s+/g, ' ').trim(),
      suppressedAsDuplicate: false,
      reason: 'boundary_overlap',
    };
  }

  // Case 5: Genuine new segment appended in this run
  return {
    delta: cleanIncoming,
    updatedEmittedRun: `${prevRun} ${cleanIncoming}`.replace(/\s+/g, ' ').trim(),
    suppressedAsDuplicate: false,
    reason: 'fresh',
  };
}

/**
 * Evaluates raw 16kHz mono Float32 PCM speech buffer before sending to Whisper/server ASR.
 * Prevents tiny clicks, pure background noise, or clipped static from generating hallucinations.
 */
export function assessPcmSpeechQuality(
  samples: Float32Array,
  sampleRate = 16000,
  noiseFloorRms = 0.004,
  minActiveSpeechMs = 260
): PcmQualityAssessment {
  const n = samples.length;
  if (n === 0 || sampleRate <= 0) {
    return {
      rms: 0,
      peak: 0,
      clippingRatio: 0,
      estimatedSnrDb: 0,
      durationMs: 0,
      activeSpeechMs: 0,
      isUsableSpeech: false,
      rejectReason: 'too_short',
    };
  }

  const durationMs = Math.round((n / sampleRate) * 1000);
  let sumSq = 0;
  let peak = 0;
  let clipped = 0;
  for (let i = 0; i < n; i += 1) {
    const v = samples[i];
    const av = Math.abs(v);
    sumSq += v * v;
    if (av > peak) peak = av;
    if (av >= 0.995) clipped += 1;
  }
  const rms = Math.sqrt(sumSq / n);
  const clippingRatio = clipped / n;

  // Frame-level active speech duration (20ms frames)
  const frameLen = Math.max(1, Math.round(sampleRate * 0.02));
  const frameThreshold = Math.max(0.008, noiseFloorRms * 2.1);
  let activeFrames = 0;
  let speechSumSq = 0;
  let speechSamples = 0;
  for (let start = 0; start < n; start += frameLen) {
    const end = Math.min(n, start + frameLen);
    let fSq = 0;
    for (let j = start; j < end; j += 1) {
      fSq += samples[j] * samples[j];
    }
    const fRms = Math.sqrt(fSq / Math.max(1, end - start));
    if (fRms >= frameThreshold) {
      activeFrames += 1;
      speechSumSq += fSq;
      speechSamples += end - start;
    }
  }

  const activeSpeechMs = activeFrames * 20;
  const activeRms = speechSamples > 0 ? Math.sqrt(speechSumSq / speechSamples) : rms;
  const effectiveNoise = Math.max(0.0005, noiseFloorRms);
  const estimatedSnrDb = Number((20 * Math.log10(Math.max(activeRms, 0.0005) / effectiveNoise)).toFixed(1));

  if (durationMs < 350) {
    return {
      rms,
      peak,
      clippingRatio,
      estimatedSnrDb,
      durationMs,
      activeSpeechMs,
      isUsableSpeech: false,
      rejectReason: 'too_short',
    };
  }
  if (rms < 0.0035 || peak < 0.015) {
    return {
      rms,
      peak,
      clippingRatio,
      estimatedSnrDb,
      durationMs,
      activeSpeechMs,
      isUsableSpeech: false,
      rejectReason: 'low_energy',
    };
  }
  if (activeSpeechMs < minActiveSpeechMs) {
    return {
      rms,
      peak,
      clippingRatio,
      estimatedSnrDb,
      durationMs,
      activeSpeechMs,
      isUsableSpeech: false,
      rejectReason: 'insufficient_speech_frames',
    };
  }

  return {
    rms,
    peak,
    clippingRatio,
    estimatedSnrDb,
    durationMs,
    activeSpeechMs,
    isUsableSpeech: true,
  };
}

/**
 * Unified Multilingual & Mixed-Script Speech Synthesis (TTS) Engine
 * Shared by Simplify Translate, Quiz Module, and Flybook Mode.
 *
 * Supports:
 * - Automatic detection and per-segment switching across languages & scripts (FR, EN, AR, ES, DE, PT, IT, RU, ZH, JA, KO, HE, HI, etc.)
 * - Mixed-script & mixed-number reading: e.g. Arabic prose with Western/French digits (reads Arabic in ar-SA and Western digits in fr-FR)
 *   and French/Latin text with embedded Arabic words or Arabic-Indic digits (reads Arabic words in ar-SA)
 * - Strict symbol/asterisk/dash sanitization via ttsSanitizer so raw text only is spoken
 * - Sequential utterance queue with mapped global character offsets for word highlighting
 * - Graceful fallback to /api/translation/tts when a browser lacks a local voice for a script
 */

import { detectDocumentLanguageLocally } from './languageDetector';
import { cleanTextForTts, classifyPlainTextBlockRole, SpeechBlockRole, StructuredSpeechBlock } from './ttsSanitizer';

const BCP47_LANGUAGE_MAP: Record<string, string> = {
  fr: 'fr-FR',
  en: 'en-US',
  ar: 'ar-SA',
  es: 'es-ES',
  de: 'de-DE',
  it: 'it-IT',
  pt: 'pt-PT',
  ru: 'ru-RU',
  zh: 'zh-CN',
  ja: 'ja-JP',
  nl: 'nl-NL',
  tr: 'tr-TR',
  hi: 'hi-IN',
  ko: 'ko-KR',
  pl: 'pl-PL',
  sv: 'sv-SE',
  he: 'he-IL',
  el: 'el-GR',
  sw: 'sw-TZ',
  ha: 'ha-NG',
  yo: 'yo-NG',
  ak: 'ak-GH',
  wo: 'wo-SN',
  ee: 'ee-GH',
  fon: 'fon-BJ',
  am: 'am-ET',
  rw: 'rw-RW',
  rn: 'rn-BI',
  om: 'om-ET',
  ti: 'ti-ER',
  mg: 'mg-MG',
  af: 'af-ZA',
};

const AFRICAN_LATIN_LANG_CODES = new Set([
  'ha', 'yo', 'ak', 'wo', 'ee', 'fon', 'rw', 'rn', 'om', 'mg', 'af', 'sw',
]);

const LATIN_LANG_CODES = new Set([
  'fr', 'en', 'es', 'pt', 'de', 'it', 'nl', 'tr', 'pl', 'sv',
  'ha', 'yo', 'ak', 'wo', 'ee', 'fon', 'rw', 'rn', 'om', 'mg', 'af', 'sw',
]);

function extractBaseLangCode(langCode?: string | null): string {
  const clean = (langCode || '').toLowerCase().trim();
  if (!clean || clean === 'auto') return '';
  return clean.split(/[-_]/)[0] || clean;
}

export function getLanguageBcp47(langCode: string): string {
  if (!langCode || langCode.toLowerCase().trim() === 'auto') return 'fr-FR';
  const cleanCode = langCode.toLowerCase().trim();
  const base = extractBaseLangCode(cleanCode);
  return BCP47_LANGUAGE_MAP[cleanCode] || BCP47_LANGUAGE_MAP[base] || cleanCode;
}

export function isSpeechSynthesisSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
}

export function getAvailableVoices(): SpeechSynthesisVoice[] {
  if (!isSpeechSynthesisSupported()) return [];
  try {
    return window.speechSynthesis.getVoices() || [];
  } catch (_e) {
    return [];
  }
}

const lockedVoiceByLang = new Map<string, string>();

function scoreVoiceQuality(v: SpeechSynthesisVoice, targetBcp47: string, baseCode: string): number {
  const vLang = (v.lang || '').toLowerCase().replace('_', '-');
  const vName = (v.name || '').toLowerCase();
  let score = 0;

  if (vLang === targetBcp47) score += 100;
  else if (vLang === baseCode || vLang.startsWith(`${baseCode}-`)) score += 60;
  else if (vLang.split(/[-_]/)[0] === baseCode) score += 30;
  else return -1;

  // Prefer natural/neural/Google/Microsoft voices over robotic espeak/compact voices
  if (vName.includes('natural') || vName.includes('neural')) score += 45;
  if (vName.includes('google')) score += 35;
  if (vName.includes('microsoft') || vName.includes('enhanced') || vName.includes('premium')) score += 25;
  // Strongly prefer male Arabic voice when speaking Arabic
  if (baseCode === 'ar') {
    if (/(hamed|maged|tarik|naayf|shakir|bassel|hamdan|ismael|ali|jamal|male|homme)/i.test(vName)) {
      score += 65;
    }
    if (/(zariyah|salma|hoda|amina|laila|rana|female|femme)/i.test(vName)) {
      score -= 25;
    }
  }
  if (vName.includes('espeak') || vName.includes('compact') || vName.includes('eloquence')) score -= 40;
  if (v.default && vLang.startsWith(baseCode)) score += 5;

  return score;
}

export function getBestVoiceForLanguage(langCode: string): SpeechSynthesisVoice | null {
  const voices = getAvailableVoices();
  if (voices.length === 0) return null;

  const targetBcp47 = getLanguageBcp47(langCode).toLowerCase();
  const baseCode = extractBaseLangCode(langCode) || 'fr';

  // Keep the exact same voice locked for this language so it never alternates between 2 voices
  const cachedUri = lockedVoiceByLang.get(baseCode);
  if (cachedUri) {
    const locked = voices.find((v) => v.voiceURI === cachedUri || v.name === cachedUri);
    if (locked) return locked;
  }

  let best: SpeechSynthesisVoice | null = null;
  let bestScore = -1;
  for (const v of voices) {
    const s = scoreVoiceQuality(v, targetBcp47, baseCode);
    if (s > bestScore) {
      bestScore = s;
      best = v;
    }
  }

  if (best) {
    lockedVoiceByLang.set(baseCode, best.voiceURI || best.name);
  }
  return best;
}

export function cleanTextForSpeech(rawText: string): string {
  return cleanTextForTts(rawText);
}

export function isSpeakableText(text: string): boolean {
  return cleanTextForSpeech(text).length > 0;
}

export interface SpeechSegment {
  text: string;
  langCode: string;
  bcp47: string;
  startOffset: number;
  endOffset: number;
  role?: SpeechBlockRole;
  pauseBeforeMs?: number;
  pauseAfterMs?: number;
}

type RawTokenKind = 'ar' | 'he' | 'ru' | 'zh' | 'ja' | 'ko' | 'hi' | 'el' | 'ethiopic' | 'latin' | 'num' | 'sep';

interface RawToken {
  kind: RawTokenKind;
  value: string;
  start: number;
  end: number;
}

function classifyChar(ch: string): RawTokenKind {
  const code = ch.charCodeAt(0);
  // Arabic letters, diacritics, Arabic-Indic digits (0660-0669, 06F0-06F9), Arabic punctuation
  if (
    (code >= 0x0600 && code <= 0x06ff) ||
    (code >= 0x0750 && code <= 0x077f) ||
    (code >= 0x08a0 && code <= 0x08ff) ||
    (code >= 0xfb50 && code <= 0xfdff) ||
    (code >= 0xfe70 && code <= 0xfeff)
  ) {
    return 'ar';
  }
  if (
    (code >= 0x1200 && code <= 0x137f) ||
    (code >= 0x1380 && code <= 0x139f) ||
    (code >= 0x2d80 && code <= 0x2ddf) ||
    (code >= 0xab00 && code <= 0xab2f)
  ) {
    return 'ethiopic';
  }
  if (code >= 0x0590 && code <= 0x05ff) return 'he';
  if (code >= 0x0400 && code <= 0x04ff) return 'ru';
  if ((code >= 0x4e00 && code <= 0x9fff) || (code >= 0x3400 && code <= 0x4dbf)) return 'zh';
  if ((code >= 0x3040 && code <= 0x309f) || (code >= 0x30a0 && code <= 0x30ff)) return 'ja';
  if ((code >= 0xac00 && code <= 0xd7af) || (code >= 0x1100 && code <= 0x11ff)) return 'ko';
  if (code >= 0x0900 && code <= 0x097f) return 'hi';
  if (code >= 0x0370 && code <= 0x03ff) return 'el';
  if (code >= 48 && code <= 57) return 'num';
  if (
    (code >= 65 && code <= 90) ||
    (code >= 97 && code <= 122) ||
    (code >= 0x00c0 && code <= 0x024f) ||
    (code >= 0x1e00 && code <= 0x1eff)
  ) {
    return 'latin';
  }
  return 'sep';
}

function tokenizeByScript(clean: string): RawToken[] {
  const tokens: RawToken[] = [];
  let i = 0;

  while (i < clean.length) {
    // Capture multi-digit numbers with optional single decimal separator (e.g. "12", "12.5", "12,5")
    if (clean[i] >= '0' && clean[i] <= '9') {
      const start = i;
      let j = i;
      while (j < clean.length && clean[j] >= '0' && clean[j] <= '9') {
        j++;
      }
      if (j + 1 < clean.length && (clean[j] === '.' || clean[j] === ',') && clean[j + 1] >= '0' && clean[j + 1] <= '9') {
        j++;
        while (j < clean.length && clean[j] >= '0' && clean[j] <= '9') {
          j++;
        }
      }
      tokens.push({ kind: 'num', value: clean.slice(start, j), start, end: j });
      i = j;
      continue;
    }

    const kind = classifyChar(clean[i]);
    const start = i;
    let j = i + 1;

    if (kind !== 'sep') {
      while (j < clean.length) {
        const nextKind = classifyChar(clean[j]);
        if (nextKind === kind) {
          j++;
          continue;
        }
        // Keep internal apostrophe/hyphen inside a Latin word (e.g., "l'école", "peut-être")
        if (
          kind === 'latin' &&
          (clean[j] === "'" || clean[j] === '’' || clean[j] === '-') &&
          j + 1 < clean.length &&
          classifyChar(clean[j + 1]) === 'latin'
        ) {
          j++;
          continue;
        }
        break;
      }
    } else {
      while (j < clean.length && classifyChar(clean[j]) === 'sep') {
        j++;
      }
    }

    tokens.push({ kind, value: clean.slice(start, j), start, end: j });
    i = j;
  }

  return tokens;
}

const DISTINCTIVE_LATIN_STOPWORDS: Record<string, RegExp> = {
  fr: /\b(les|des|dans|pour|avec|nous|vous|cette|sont|mais|donc|comme|aussi|être|très|entre|sans|sous|voici|phrase|merci|bonjour|remerciements)\b/gi,
  en: /\b(the|and|for|with|that|this|from|have|they|which|would|their|about|into|your|our|welcome|guide|complete|should|could|these|those|where|when)\b/gi,
  es: /\b(los|las|del|para|pero|está|están|también|desde|hasta|porque|cuando|muy|sobre|entre|como|todo|todos)\b/gi,
  pt: /\b(não|são|para|com|uma|dos|das|mais|está|também|você|pelo|pela|entre|sobre|muito|pode)\b/gi,
  de: /\b(der|die|das|und|nicht|eine|einem|einen|sich|dass|auch|aber|nach|über|unter|durch|wird|sind)\b/gi,
  it: /\b(gli|delle|degli|della|sono|anche|questo|questa|quello|perché|sempre|molto|tutto|tutti)\b/gi,
};

function countMatches(text: string, regex: RegExp): number {
  const m = text.match(regex);
  return m ? m.length : 0;
}

function detectLatinSegmentLanguage(latinSample: string, fallbackLatinLang: string): string {
  const trimmed = latinSample.trim();
  if (!trimmed) return fallbackLatinLang;
  if (AFRICAN_LATIN_LANG_CODES.has(fallbackLatinLang)) {
    return fallbackLatinLang;
  }

  const alphaWords = trimmed.match(/[A-Za-z\u00C0-\u024F\u1E00-\u1EFF]{2,}/g) || [];
  const hasFrenchDiacritics = /[éèêàâçôùûœ]/i.test(trimmed);
  const hasSpanishDiacritics = /[ñ¿¡]/i.test(trimmed);
  const hasGermanDiacritics = /[äöüß]/i.test(trimmed);
  const hasPortugueseDiacritics = /[ãõ]/i.test(trimmed);

  // Stay strictly in the dominant Latin language for short fragments so we NEVER alternate FR/EN voices
  if (alphaWords.length < 3 && !hasFrenchDiacritics && !hasSpanishDiacritics && !hasGermanDiacritics && !hasPortugueseDiacritics) {
    return fallbackLatinLang;
  }

  const fallbackHits = DISTINCTIVE_LATIN_STOPWORDS[fallbackLatinLang]
    ? countMatches(trimmed, DISTINCTIVE_LATIN_STOPWORDS[fallbackLatinLang])
    : 0;

  // Check if this clause clearly belongs to a different Latin language (requires strong unambiguous evidence)
  const detected = detectDocumentLanguageLocally(trimmed);
  if (!detected || !LATIN_LANG_CODES.has(detected.code) || detected.code === fallbackLatinLang) {
    return fallbackLatinLang;
  }

  const candidateHits = DISTINCTIVE_LATIN_STOPWORDS[detected.code]
    ? countMatches(trimmed, DISTINCTIVE_LATIN_STOPWORDS[detected.code])
    : 0;

  const hasCandidateDiacritics =
    (detected.code === 'fr' && hasFrenchDiacritics) ||
    (detected.code === 'es' && hasSpanishDiacritics) ||
    (detected.code === 'de' && hasGermanDiacritics) ||
    (detected.code === 'pt' && hasPortugueseDiacritics);

  // Switch away from the document's dominant Latin language ONLY when the clause strongly proves another language
  // (Prevents false French<->English voice switching on proper nouns or short phrases, while preserving genuine ES/PT/FR/EN/DE/IT quotes!)
  if (fallbackHits === 0 && (candidateHits >= 2 || (candidateHits >= 1 && hasCandidateDiacritics) || (hasCandidateDiacritics && alphaWords.length >= 2))) {
    return detected.code;
  }
  if (candidateHits >= fallbackHits + 3 && detected.confidence >= 85) {
    return detected.code;
  }

  return fallbackLatinLang;
}

/**
 * Segments cleaned text into ordered language-tagged speech chunks.
 * - Handles homogeneous texts in any language (FR, EN, AR, ES, PT, DE, etc.)
 * - Handles mixed-script passages word-by-word / clause-by-clause in reading order
 * - Reads Western digits (0-9) embedded in Arabic text in French ('fr'), and digits in Latin text in that Latin language
 */
export function segmentTextForMultilingualSpeech(
  rawText: string,
  options?: { langCode?: string; preferredLatinLang?: string; skipForeignScripts?: boolean }
): SpeechSegment[] {
  const clean = cleanTextForSpeech(rawText);
  if (!clean) return [];

  const rawLang = (options?.langCode || 'auto').toLowerCase().trim();
  const explicitLang = rawLang && rawLang !== 'auto' ? extractBaseLangCode(rawLang) : '';

  const fullDetection = detectDocumentLanguageLocally(clean);
  const docIsArabicDominant =
    explicitLang === 'ar' ||
    fullDetection.detectedScript === 'Arabic' ||
    fullDetection.code === 'ar';

  // Determine the default Latin language across all Latin portions of the passage
  const latinMatches = clean.match(/[A-Za-z\u00C0-\u024F\u1E00-\u1EFF]+(?:[\s'’-]+[A-Za-z\u00C0-\u024F\u1E00-\u1EFF]+)*/g);
  const combinedLatinSample = latinMatches ? latinMatches.join(' ') : '';

  let defaultLatinLang = extractBaseLangCode(options?.preferredLatinLang);
  if (!defaultLatinLang || !LATIN_LANG_CODES.has(defaultLatinLang)) {
    if (explicitLang && LATIN_LANG_CODES.has(explicitLang)) {
      defaultLatinLang = explicitLang;
    } else if (combinedLatinSample.trim().length > 0) {
      const latinDet = detectDocumentLanguageLocally(combinedLatinSample);
      defaultLatinLang = LATIN_LANG_CODES.has(latinDet.code) ? latinDet.code : 'fr';
    } else {
      defaultLatinLang = 'fr';
    }
  }

  const tokens = tokenizeByScript(clean);

  // First pass: assign a language code to each non-separator token
  // For Latin tokens, group contiguous Latin clauses (separated by sentence-ending punctuation or script changes)
  // so multi-language Latin texts (e.g. a French paragraph followed by an English sentence) switch accurately.
  const tokenLangs: (string | null)[] = new Array(tokens.length).fill(null);

  let idx = 0;
  while (idx < tokens.length) {
    const tok = tokens[idx];
    if (tok.kind === 'sep') {
      idx++;
      continue;
    }
    if (tok.kind !== 'latin' && tok.kind !== 'num') {
      if (tok.kind === 'ethiopic') {
        tokenLangs[idx] = explicitLang === 'ti' || fullDetection.code === 'ti' ? 'ti' : 'am';
      } else {
        tokenLangs[idx] = tok.kind; // 'ar', 'he', 'ru', 'zh', 'ja', 'ko', 'hi', 'el'
      }
      idx++;
      continue;
    }

    if (tok.kind === 'latin') {
      // Collect an entire contiguous Latin clause (latin + spaces/commas/numbers inside the clause, breaking at sentence punctuation or non-Latin script)
      const clauseIndices: number[] = [];
      let clauseText = '';
      let k = idx;
      while (k < tokens.length) {
        const t = tokens[k];
        if (t.kind === 'latin' || t.kind === 'num') {
          clauseIndices.push(k);
          clauseText += t.value;
          k++;
        } else if (t.kind === 'sep') {
          clauseText += t.value;
          if (/[.!?;:\n]/.test(t.value)) {
            k++;
            break;
          }
          k++;
        } else {
          break;
        }
      }

      const clauseLang =
        explicitLang && LATIN_LANG_CODES.has(explicitLang) && !fullDetection.isMixed
          ? explicitLang
          : detectLatinSegmentLanguage(clauseText, defaultLatinLang);

      for (const ci of clauseIndices) {
        tokenLangs[ci] = clauseLang;
      }
      idx = k;
      continue;
    }

    idx++;
  }

  // Second pass: resolve standalone Western digits not already captured inside a Latin clause
  for (let tIdx = 0; tIdx < tokens.length; tIdx++) {
    if (tokens[tIdx].kind !== 'num' || tokenLangs[tIdx] !== null) continue;

    // Look for nearest previous and next non-separator tokens
    let prevLang: string | null = null;
    for (let p = tIdx - 1; p >= 0; p--) {
      if (tokens[p].kind !== 'sep' && tokenLangs[p]) {
        prevLang = tokenLangs[p];
        break;
      }
    }
    let nextLang: string | null = null;
    for (let n = tIdx + 1; n < tokens.length; n++) {
      if (tokens[n].kind !== 'sep' && tokenLangs[n]) {
        nextLang = tokenLangs[n];
        break;
      }
    }

    if (prevLang === 'ar' || nextLang === 'ar' || docIsArabicDominant) {
      // Western digits inside Arabic text are explicitly read in French ('fr')
      tokenLangs[tIdx] = 'fr';
    } else if (nextLang && LATIN_LANG_CODES.has(nextLang)) {
      tokenLangs[tIdx] = nextLang;
    } else if (prevLang && LATIN_LANG_CODES.has(prevLang)) {
      tokenLangs[tIdx] = prevLang;
    } else {
      tokenLangs[tIdx] = explicitLang && LATIN_LANG_CODES.has(explicitLang) ? explicitLang : defaultLatinLang;
    }
  }

  // Third pass: merge consecutive tokens with the same resolved language (carrying intermediate separators cleanly)
  const segments: SpeechSegment[] = [];
  let currentLang = '';
  let segStart = 0;
  let segEnd = 0;
  let pendingSep = '';

  for (let tIdx = 0; tIdx < tokens.length; tIdx++) {
    const tok = tokens[tIdx];
    if (tok.kind === 'sep') {
      if (currentLang) {
        pendingSep += tok.value;
      }
      continue;
    }

    const lang = tokenLangs[tIdx] || defaultLatinLang;
    if (!currentLang) {
      currentLang = lang;
      segStart = tok.start;
      segEnd = tok.end;
      pendingSep = '';
    } else if (lang === currentLang) {
      segEnd = tok.end;
      pendingSep = '';
    } else {
      // Include soft trailing punctuation inside the finished segment if appropriate
      const trailingMatch = pendingSep.match(/^[,.;:!؟?]+/);
      const finishedEnd = trailingMatch ? segEnd + trailingMatch[0].length : segEnd;
      const segText = clean.slice(segStart, finishedEnd).trim();
      if (segText && /[\p{L}\p{N}]/u.test(segText)) {
        segments.push({
          text: segText,
          langCode: currentLang,
          bcp47: getLanguageBcp47(currentLang),
          startOffset: segStart,
          endOffset: finishedEnd,
        });
      }
      currentLang = lang;
      segStart = tok.start;
      segEnd = tok.end;
      pendingSep = '';
    }
  }

  if (currentLang) {
    const segText = clean.slice(segStart, Math.min(clean.length, segEnd + pendingSep.length)).trim();
    if (segText && /[\p{L}\p{N}]/u.test(segText)) {
      segments.push({
        text: segText,
        langCode: currentLang,
        bcp47: getLanguageBcp47(currentLang),
        startOffset: segStart,
        endOffset: Math.min(clean.length, segEnd + pendingSep.length),
      });
    }
  }

  if (options?.skipForeignScripts) {
    const primaryTarget =
      explicitLang && explicitLang !== 'auto'
        ? explicitLang
        : docIsArabicDominant
          ? 'ar'
          : defaultLatinLang;

    // Keep ONLY segments matching the document's primary language; skip embedded Arabic/Quranic & other foreign-language passages cleanly
    const filtered: SpeechSegment[] = [];
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      if (seg.langCode === primaryTarget) {
        filtered.push(seg);
      } else if (filtered.length > 0) {
        // Leave a short respectful silent breath where the skipped passage appeared
        const prev = filtered[filtered.length - 1];
        prev.pauseAfterMs = Math.max(prev.pauseAfterMs || 0, 260);
      }
    }
    return filtered;
  }

  return segments;
}

let activeUtterance: SpeechSynthesisUtterance | null = null;
let activeFallbackAudio: HTMLAudioElement | null = null;
let activeFallbackAudioUrl: string | null = null;
let sharedAudioElement: HTMLAudioElement | null = null;
let playbackSessionId = 0;

// In-memory LRU cache of synthesized audio blobs for instant replays without refetching
const ttsAudioBlobCache = new Map<string, Blob>();
const MAX_TTS_CACHE_ITEMS = 40;

function getSharedAudioElement(): HTMLAudioElement {
  if (!sharedAudioElement) {
    sharedAudioElement = new Audio();
    sharedAudioElement.preload = 'auto';
  }
  return sharedAudioElement;
}

function unlockSharedAudioElement(): void {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return;
  try {
    const audio = getSharedAudioElement();
    // Tiny silent WAV data URI to unlock autoplay on mobile Safari/Chrome synchronously during click
    if (!audio.src) {
      audio.src = 'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';
    }
    audio.muted = true;
    const p = audio.play();
    if (p && typeof p.then === 'function') {
      p.then(() => {
        audio.pause();
        audio.muted = false;
      }).catch(() => {
        audio.muted = false;
      });
    } else {
      audio.muted = false;
    }
  } catch (_e) {}
}

function cleanupFallbackAudio() {
  if (activeFallbackAudio) {
    try {
      activeFallbackAudio.pause();
      activeFallbackAudio.onended = null;
      activeFallbackAudio.onerror = null;
      activeFallbackAudio.ontimeupdate = null;
      activeFallbackAudio.removeAttribute('src');
    } catch (_e) {}
    activeFallbackAudio = null;
  }
  if (activeFallbackAudioUrl) {
    try {
      URL.revokeObjectURL(activeFallbackAudioUrl);
    } catch (_e) {}
    activeFallbackAudioUrl = null;
  }
}

export function stopSpeechSynthesis(): void {
  playbackSessionId++;
  activeUtterance = null;
  cleanupFallbackAudio();
  if (!isSpeechSynthesisSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch (_e) {
    // Ignore cancellation errors
  }
}

export function pauseSpeechSynthesis(): void {
  if (activeFallbackAudio && !activeFallbackAudio.paused) {
    try {
      activeFallbackAudio.pause();
    } catch (_e) {}
  }
  if (!isSpeechSynthesisSupported()) return;
  try {
    if (window.speechSynthesis.speaking && !window.speechSynthesis.paused) {
      window.speechSynthesis.pause();
    }
  } catch (_e) {}
}

export function resumeSpeechSynthesis(): void {
  if (activeFallbackAudio && activeFallbackAudio.paused) {
    try {
      void activeFallbackAudio.play();
    } catch (_e) {}
  }
  if (!isSpeechSynthesisSupported()) return;
  try {
    if (window.speechSynthesis.paused) {
      window.speechSynthesis.resume();
    }
  } catch (_e) {}
}

let currentGlobalSpeechRate = 1.0;

export function setActiveSpeechRate(rate: number): void {
  const clamped = Math.max(0.5, Math.min(2.0, Number(rate) || 1.0));
  currentGlobalSpeechRate = clamped;
  if (activeFallbackAudio) {
    try {
      activeFallbackAudio.playbackRate = clamped;
    } catch (_e) {}
  }
}

export interface SpeechPlayOptions {
  text: string;
  structuredBlocks?: StructuredSpeechBlock[];
  langCode?: string;
  preferredLatinLang?: string;
  skipForeignScripts?: boolean;
  voiceGender?: 'male' | 'female' | 'default';
  rate?: number;
  pitch?: number;
  onStart?: () => void;
  onEnd?: () => void;
  onError?: (err: any) => void;
  onBoundary?: (charIndex: number, charLength?: number, wordText?: string) => void;
  onSegmentChange?: (segment: SpeechSegment, index: number, total: number) => void;
}

async function ensureVoicesLoaded(): Promise<SpeechSynthesisVoice[]> {
  const existing = getAvailableVoices();
  if (existing.length > 0 || !isSpeechSynthesisSupported()) return existing;
  return await new Promise<SpeechSynthesisVoice[]>((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      resolve(getAvailableVoices());
    };
    try {
      const prevHandler = window.speechSynthesis.onvoiceschanged;
      window.speechSynthesis.onvoiceschanged = (ev) => {
        if (typeof prevHandler === 'function') {
          try {
            prevHandler.call(window.speechSynthesis, ev);
          } catch (_e) {}
        }
        done();
      };
    } catch (_e) {}
    setTimeout(done, 120);
  });
}

async function fetchSegmentAudioBlob(
  seg: SpeechSegment,
  voiceGender: 'male' | 'female' | 'default' = 'male'
): Promise<Blob | null> {
  const role = seg.role || 'body';
  const cacheKey = `${seg.langCode}::${role}::${voiceGender}::${seg.pauseBeforeMs || 0}::${seg.pauseAfterMs || 0}::${seg.text}`;
  const cached = ttsAudioBlobCache.get(cacheKey);
  if (cached) return cached;

  try {
    const resp = await fetch('/api/translation/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: seg.text,
        targetLang: seg.langCode,
        role,
        voiceGender,
        pauseBeforeMs: seg.pauseBeforeMs || 0,
        pauseAfterMs: seg.pauseAfterMs || 0,
        preferLinguistic: true,
      }),
    });
    const isJson = (resp.headers.get('content-type') || '').includes('application/json');
    const data = isJson ? await resp.json() : null;
    if (!resp.ok || !data?.success || !data?.audioBase64) return null;

    const mimeType = String(data.mimeType || 'audio/mpeg');
    const binaryString = window.atob(String(data.audioBase64));
    const bytes = new Uint8Array(binaryString.length);
    for (let i = 0; i < binaryString.length; i++) {
      bytes[i] = binaryString.charCodeAt(i);
    }
    const blob = new Blob([bytes], { type: mimeType });
    if (ttsAudioBlobCache.size >= MAX_TTS_CACHE_ITEMS) {
      const oldestKey = ttsAudioBlobCache.keys().next().value;
      if (oldestKey) ttsAudioBlobCache.delete(oldestKey);
    }
    ttsAudioBlobCache.set(cacheKey, blob);
    return blob;
  } catch {
    return null;
  }
}

async function playSegmentViaAudioBlob(
  seg: SpeechSegment,
  blob: Blob,
  rate: number,
  sessionId: number,
  onStartOnce: () => void,
  onBoundary?: (charIndex: number, charLength?: number, wordText?: string) => void
): Promise<boolean> {
  if (sessionId !== playbackSessionId) return true;
  const url = URL.createObjectURL(blob);

  return await new Promise<boolean>((resolve) => {
    if (sessionId !== playbackSessionId) {
      URL.revokeObjectURL(url);
      resolve(true);
      return;
    }
    cleanupFallbackAudio();
    const audio = getSharedAudioElement();
    audio.muted = false;
    audio.src = url;
    audio.playbackRate = Math.max(0.5, Math.min(2.0, rate));
    activeFallbackAudio = audio;
    activeFallbackAudioUrl = url;

    // Approximate word-level progress highlighting during natural MP3 playback
    const wordOffsets: Array<{ offset: number; length: number; word: string }> = [];
    const wordRe = /[\p{L}\p{N}'’-]+/gu;
    let m: RegExpExecArray | null;
    while ((m = wordRe.exec(seg.text)) !== null) {
      wordOffsets.push({ offset: seg.startOffset + m.index, length: m[0].length, word: m[0] });
    }
    let lastHighlightedIdx = -1;

    audio.ontimeupdate = () => {
      if (sessionId !== playbackSessionId || !onBoundary || wordOffsets.length === 0) return;
      if (audio.duration && Number.isFinite(audio.duration) && audio.duration > 0) {
        const progress = Math.min(0.999, Math.max(0, audio.currentTime / audio.duration));
        const idx = Math.min(wordOffsets.length - 1, Math.floor(progress * wordOffsets.length));
        if (idx !== lastHighlightedIdx) {
          lastHighlightedIdx = idx;
          onBoundary(wordOffsets[idx].offset, wordOffsets[idx].length, wordOffsets[idx].word);
        }
      }
    };

    audio.onended = () => {
      cleanupFallbackAudio();
      resolve(true);
    };
    audio.onerror = () => {
      cleanupFallbackAudio();
      resolve(false);
    };

    audio.play()
      .then(() => {
        onStartOnce();
        if (wordOffsets.length > 0) {
          onBoundary?.(wordOffsets[0].offset, wordOffsets[0].length, wordOffsets[0].word);
        }
      })
      .catch(() => {
        cleanupFallbackAudio();
        resolve(false);
      });
  });
}

function splitLongSegmentForNaturalPlayback(segments: SpeechSegment[], maxChars = 260): SpeechSegment[] {
  const result: SpeechSegment[] = [];
  for (const seg of segments) {
    if (seg.text.length <= maxChars) {
      result.push(seg);
      continue;
    }
    // Split long single-language passages cleanly at sentence boundaries for fast streaming & prefetching
    let cursor = 0;
    while (cursor < seg.text.length) {
      let end = Math.min(seg.text.length, cursor + maxChars);
      if (end < seg.text.length) {
        const slice = seg.text.slice(cursor, end);
        const punctBreak = Math.max(
          slice.lastIndexOf('. '),
          slice.lastIndexOf('! '),
          slice.lastIndexOf('? '),
          slice.lastIndexOf('؟ '),
          slice.lastIndexOf('؛ '),
          slice.lastIndexOf('، '),
          slice.lastIndexOf(', ')
        );
        if (punctBreak > Math.floor(maxChars * 0.4)) {
          end = cursor + punctBreak + 1;
        } else {
          const spaceBreak = slice.lastIndexOf(' ');
          if (spaceBreak > Math.floor(maxChars * 0.4)) {
            end = cursor + spaceBreak;
          }
        }
      }
      const chunkText = seg.text.slice(cursor, end).trim();
      if (chunkText) {
        const leadingSpaces = seg.text.slice(cursor, end).search(/\S/);
        const chunkStart = seg.startOffset + cursor + (leadingSpaces > 0 ? leadingSpaces : 0);
        result.push({
          text: chunkText,
          langCode: seg.langCode,
          bcp47: seg.bcp47,
          startOffset: chunkStart,
          endOffset: chunkStart + chunkText.length,
        });
      }
      cursor = end;
      while (cursor < seg.text.length && /\s/.test(seg.text[cursor])) cursor++;
    }
  }
  return result;
}

function buildSegmentsFromStructuredBlocks(
  blocks: StructuredSpeechBlock[],
  options: { langCode?: string; preferredLatinLang?: string; skipForeignScripts?: boolean }
): SpeechSegment[] {
  const allSegments: SpeechSegment[] = [];
  let runningOffset = 0;

  for (let bIdx = 0; bIdx < blocks.length; bIdx++) {
    const blk = blocks[bIdx];
    const baseOffset = typeof blk.startOffset === 'number' ? blk.startOffset : runningOffset;
    const blockSegs = segmentTextForMultilingualSpeech(blk.text, options);
    blockSegs.forEach((seg, sIdx) => {
      const isFirst = sIdx === 0;
      const isLast = sIdx === blockSegs.length - 1;
      const pauseBeforeMs = isFirst
        ? blk.role === 'title'
          ? 240
          : blk.role === 'subtitle'
            ? 180
            : 0
        : 0;
      const pauseAfterMs = isLast
        ? blk.role === 'title'
          ? 520
          : blk.role === 'subtitle'
            ? 380
            : blk.role === 'list'
              ? 280
              : 320
        : 0;
      allSegments.push({
        ...seg,
        startOffset: baseOffset + seg.startOffset,
        endOffset: baseOffset + seg.endOffset,
        role: blk.role,
        pauseBeforeMs,
        pauseAfterMs,
      });
    });
    runningOffset += blk.text.length + 2;
  }
  return allSegments;
}

export function speakTextSegment({
  text,
  structuredBlocks,
  langCode = 'auto',
  preferredLatinLang,
  skipForeignScripts = true,
  voiceGender = 'male',
  rate = 1.0,
  pitch = 1.0,
  onStart,
  onEnd,
  onError,
  onBoundary,
  onSegmentChange,
}: SpeechPlayOptions): boolean {
  const rawSegments =
    structuredBlocks && structuredBlocks.length > 0
      ? buildSegmentsFromStructuredBlocks(structuredBlocks, { langCode, preferredLatinLang, skipForeignScripts })
      : segmentTextForMultilingualSpeech(text, { langCode, preferredLatinLang, skipForeignScripts });
  const segments = splitLongSegmentForNaturalPlayback(rawSegments, 240).map((seg, idx, arr) => {
    const parentRole = seg.role || 'body';
    const isLast = idx === arr.length - 1;
    let pauseAfterMs = seg.pauseAfterMs || 0;
    if (!pauseAfterMs && !isLast) {
      if (/[.!?؟]$/.test(seg.text)) pauseAfterMs = 340;
      else if (/[,;:،؛]$/.test(seg.text)) pauseAfterMs = 170;
    }
    return { ...seg, role: parentRole, pauseAfterMs };
  });

  if (segments.length === 0) {
    onEnd?.();
    return false;
  }

  // Cancel any ongoing speech and obtain a fresh session ID
  stopSpeechSynthesis();
  const sessionId = playbackSessionId;
  currentGlobalSpeechRate = Math.max(0.5, Math.min(2.0, rate));
  const clampedPitch = Math.max(0.5, Math.min(1.5, pitch));
  let startedNotified = false;

  // Unlock shared HTMLAudioElement synchronously inside user gesture for mobile autoplay compatibility
  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
  if (isOnline) {
    unlockSharedAudioElement();
  }

  const notifyStartOnce = () => {
    if (!startedNotified && sessionId === playbackSessionId) {
      startedNotified = true;
      onStart?.();
    }
  };

  const pauseBetweenMs = async (ms: number) => {
    if (ms < 50 || sessionId !== playbackSessionId) return;
    const adjusted = Math.max(50, Math.round(ms / Math.max(0.75, currentGlobalSpeechRate)));
    await new Promise<void>((r) => setTimeout(r, adjusted));
  };

  const runQueue = async () => {
    const webSpeechOk = isSpeechSynthesisSupported();
    const voices = webSpeechOk ? await ensureVoicesLoaded() : [];
    if (sessionId !== playbackSessionId) return;

    // Prefetch queue for natural server TTS (eliminates network stalls between segments)
    const prefetchedPromises = new Map<number, Promise<Blob | null>>();
    const ensurePrefetch = (idx: number) => {
      if (idx >= segments.length || prefetchedPromises.has(idx)) return;
      prefetchedPromises.set(idx, fetchSegmentAudioBlob(segments[idx], voiceGender));
    };

    const preferServerNaturalVoice = (seg: SpeechSegment, bestVoice: SpeechSynthesisVoice | null): boolean => {
      if (!isOnline) return false;
      if (!webSpeechOk) return true;
      if (!LATIN_LANG_CODES.has(seg.langCode)) return true;
      if (!bestVoice || voices.length === 0) return true;
      return true;
    };

    for (let i = 0; i < segments.length; i++) {
      if (sessionId !== playbackSessionId) return;
      const seg = segments[i];
      onSegmentChange?.(seg, i, segments.length);

      const bestVoice = webSpeechOk ? getBestVoiceForLanguage(seg.langCode) : null;

      const isNativeAfricanSeg = new Set([
        'ha', 'yo', 'ak', 'wo', 'ee', 'fon', 'am', 'rw', 'rn', 'om', 'ti', 'mg', 'af',
      ]).has(extractBaseLangCode(seg.langCode));

      if (preferServerNaturalVoice(seg, bestVoice) || isNativeAfricanSeg) {
        ensurePrefetch(i);
        if (!isNativeAfricanSeg) {
          ensurePrefetch(i + 1);
        }
        let blob = await prefetchedPromises.get(i);
        if (sessionId !== playbackSessionId) return;

        // For native African languages, retry server neural TTS once on transient failure
        // and NEVER fall back to a robotic French/English browser voice.
        if (!blob && isNativeAfricanSeg) {
          blob = await fetchSegmentAudioBlob(seg, voiceGender);
          if (sessionId !== playbackSessionId) return;
        }

        if (blob) {
          const played = await playSegmentViaAudioBlob(
            seg,
            blob,
            currentGlobalSpeechRate,
            sessionId,
            notifyStartOnce,
            onBoundary
          );
          if (sessionId !== playbackSessionId) return;
          if (played) continue;
        }
        if (isNativeAfricanSeg) {
          onError?.(
            new Error(
              `La voix neuronale native (${seg.langCode.toUpperCase()}) est momentanément indisponible. Aucune voix robotique de substitution n’est utilisée.`
            )
          );
          return;
        }
        if (!webSpeechOk) {
          onError?.(new Error('La synthèse vocale n’est pas prise en charge sur ce navigateur.'));
          return;
        }
      }

      // Fallback: Native Web Speech API with distinct title/subtitle cadence & punctuation pauses
      if (seg.pauseBeforeMs && seg.pauseBeforeMs > 0) {
        await pauseBetweenMs(seg.pauseBeforeMs);
        if (sessionId !== playbackSessionId) return;
      }

      const roleRateFactor = seg.role === 'title' ? 0.90 : seg.role === 'subtitle' ? 0.95 : 1.0;
      const rolePitch = seg.role === 'title' ? Math.max(0.7, clampedPitch * 0.94) : clampedPitch;

      const utteranceResult = await new Promise<'ended' | 'canceled' | 'error'>((resolve) => {
        if (sessionId !== playbackSessionId) {
          resolve('canceled');
          return;
        }
        try {
          const utterance = new SpeechSynthesisUtterance(seg.text);
          utterance.lang = seg.bcp47;
          utterance.rate = Math.max(0.5, Math.min(2.0, currentGlobalSpeechRate * roleRateFactor));
          utterance.pitch = rolePitch;
          if (bestVoice) {
            utterance.voice = bestVoice;
          }

          let finished = false;
          const settle = (outcome: 'ended' | 'canceled' | 'error') => {
            if (finished) return;
            finished = true;
            if (activeUtterance === utterance) {
              activeUtterance = null;
            }
            resolve(outcome);
          };

          utterance.onstart = () => {
            notifyStartOnce();
          };

          utterance.onend = () => {
            settle('ended');
          };

          utterance.onerror = (evt) => {
            if (evt.error === 'canceled' || evt.error === 'interrupted') {
              settle('canceled');
            } else {
              settle('error');
            }
          };

          if (onBoundary) {
            utterance.onboundary = (evt) => {
              if (sessionId !== playbackSessionId) return;
              const localIdx = typeof evt.charIndex === 'number' ? evt.charIndex : 0;
              const localLen = typeof (evt as any).charLength === 'number' ? (evt as any).charLength : undefined;
              const slice = seg.text.slice(localIdx, localIdx + (localLen || 32));
              const wordMatch = slice.match(/^[\p{L}\p{N}'’-]+/u);
              onBoundary(seg.startOffset + localIdx, localLen || wordMatch?.[0]?.length, wordMatch?.[0]);
            };
          }

          activeUtterance = utterance;
          if (window.speechSynthesis.paused) {
            try { window.speechSynthesis.resume(); } catch (_e) {}
          }
          window.speechSynthesis.speak(utterance);
        } catch (_err) {
          resolve('error');
        }
      });

      if (sessionId !== playbackSessionId || utteranceResult === 'canceled') {
        return;
      }

      if (utteranceResult === 'error') {
        onError?.(new Error('Erreur de synthèse vocale.'));
        return;
      }

      if (seg.pauseAfterMs && seg.pauseAfterMs > 0) {
        await pauseBetweenMs(seg.pauseAfterMs);
        if (sessionId !== playbackSessionId) return;
      }
    }

    if (sessionId === playbackSessionId) {
      onEnd?.();
    }
  };

  void runQueue();
  return true;
}

export interface AudioExportProgress {
  completedBatches: number;
  totalBatches: number;
  percent: number;
}

function decodeBase64ToUint8Array(base64: string): Uint8Array {
  const binaryString = window.atob(base64);
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

function splitLongTextCleanly(text: string, maxChars: number): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  if (trimmed.length <= maxChars) return [trimmed];

  const out: string[] = [];
  let cursor = 0;
  while (cursor < trimmed.length) {
    let end = Math.min(trimmed.length, cursor + maxChars);
    if (end < trimmed.length) {
      const slice = trimmed.slice(cursor, end);
      const punctIdx = Math.max(
        slice.lastIndexOf('. '),
        slice.lastIndexOf('! '),
        slice.lastIndexOf('? '),
        slice.lastIndexOf('؟ '),
        slice.lastIndexOf('؛ '),
        slice.lastIndexOf('.\n'),
        slice.lastIndexOf('\n')
      );
      if (punctIdx > Math.floor(maxChars * 0.45)) {
        end = cursor + punctIdx + 1;
      } else {
        const spaceIdx = slice.lastIndexOf(' ');
        if (spaceIdx > Math.floor(maxChars * 0.45)) {
          end = cursor + spaceIdx;
        }
      }
    }
    const piece = trimmed.slice(cursor, end).trim();
    if (piece) out.push(piece);
    cursor = end;
    while (cursor < trimmed.length && /\s/.test(trimmed[cursor])) cursor++;
  }
  return out;
}

function groupSegmentsIntoBatches(
  segments: Array<{ text: string; lang: string; role?: SpeechBlockRole; pauseBeforeMs?: number; pauseAfterMs?: number }>,
  maxBatchChars = 4500
): Array<Array<{ text: string; lang: string; role?: SpeechBlockRole; pauseBeforeMs?: number; pauseAfterMs?: number }>> {
  const batches: Array<Array<{ text: string; lang: string; role?: SpeechBlockRole; pauseBeforeMs?: number; pauseAfterMs?: number }>> = [];
  let currentBatch: Array<{ text: string; lang: string; role?: SpeechBlockRole; pauseBeforeMs?: number; pauseAfterMs?: number }> = [];
  let currentChars = 0;

  for (const seg of segments) {
    const pieces = splitLongTextCleanly(seg.text, maxBatchChars);
    pieces.forEach((piece, pIdx) => {
      if (currentChars > 0 && currentChars + piece.length > maxBatchChars) {
        batches.push(currentBatch);
        currentBatch = [];
        currentChars = 0;
      }
      currentBatch.push({
        text: piece,
        lang: seg.lang,
        role: seg.role,
        pauseBeforeMs: pIdx === 0 ? seg.pauseBeforeMs : 0,
        pauseAfterMs: pIdx === pieces.length - 1 ? seg.pauseAfterMs : 0,
      });
      currentChars += piece.length;
    });
  }
  if (currentBatch.length > 0) {
    batches.push(currentBatch);
  }
  return batches;
}

export async function generateTranslatedAudioWav(
  text: string,
  targetLang: string,
  options?: {
    onProgress?: (progress: AudioExportProgress) => void;
    signal?: AbortSignal;
  }
): Promise<{ blob: Blob; extension: string; truncated: boolean }> {
  const createAbortError = () => {
    const err = new Error('Génération audio annulée.');
    err.name = 'AbortError';
    return err;
  };

  if (options?.signal?.aborted) {
    throw createAbortError();
  }

  const rawLines = String(text || '')
    .replace(/\r\n/g, '\n')
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);
  const structuredBlocks: StructuredSpeechBlock[] = [];
  for (const line of rawLines) {
    const cleanedLine = cleanTextForSpeech(line);
    if (!cleanedLine) continue;
    structuredBlocks.push({
      role: classifyPlainTextBlockRole(line),
      text: cleanedLine,
    });
  }

  const clean = cleanTextForSpeech(text);
  if (!clean && structuredBlocks.length === 0) {
    throw new Error('Aucun texte exploitable pour la génération audio.');
  }

  const normalizedTargetBase = extractBaseLangCode(targetLang);
  const preferredLatin =
    normalizedTargetBase && LATIN_LANG_CODES.has(normalizedTargetBase)
      ? normalizedTargetBase
      : undefined;

  const segments =
    structuredBlocks.length > 0
      ? buildSegmentsFromStructuredBlocks(structuredBlocks, {
          langCode: targetLang || 'auto',
          preferredLatinLang: preferredLatin,
          skipForeignScripts: true,
        })
      : segmentTextForMultilingualSpeech(clean, {
          langCode: targetLang || 'auto',
          preferredLatinLang: preferredLatin,
          skipForeignScripts: true,
        });

  const resolvedTargetLang =
    targetLang && targetLang !== 'auto'
      ? targetLang
      : segments[0]?.langCode || 'fr';

  const normalizedSegments =
    segments.length > 0
      ? segments.map((s) => ({
          text: s.text,
          lang: s.langCode,
          role: s.role || 'body',
          pauseBeforeMs: s.pauseBeforeMs || 0,
          pauseAfterMs: s.pauseAfterMs || 0,
        }))
      : [{ text: clean, lang: resolvedTargetLang, role: 'body' as SpeechBlockRole, pauseBeforeMs: 0, pauseAfterMs: 0 }];

  // Group into balanced 1800-char binary MP3 batches: fast feedback (each batch finishes in ~1-3s),
  // zero upstream rate-limit bursts, and no artificial 5-minute cutoff on long documents.
  const batches = groupSegmentsIntoBatches(normalizedSegments, 1800);
  const totalBatches = batches.length;
  if (totalBatches === 0) {
    throw new Error('Aucun texte exploitable pour la génération audio.');
  }

  options?.onProgress?.({ completedBatches: 0, totalBatches, percent: 1 });

  const fetchBatchAudio = async (
    batchSegs: Array<{ text: string; lang: string; role?: SpeechBlockRole; pauseBeforeMs?: number; pauseAfterMs?: number }>,
    depth = 0
  ): Promise<{ bytes: Uint8Array; mimeType: string; extension: string } | null> => {
    if (options?.signal?.aborted) {
      throw createAbortError();
    }

    const batchText = batchSegs.map((s) => s.text).join(' ').trim();
    if (!batchText) return null;

    const payload = {
      text: batchText,
      targetLang: resolvedTargetLang,
      voiceGender: 'male',
      segments: batchSegs,
      preferLinguistic: true,
      fastBulkExport: true,
      maxBatchMs: 70000,
      responseFormat: 'binary',
    };

    for (let attempt = 0; attempt < 4; attempt++) {
      if (options?.signal?.aborted) {
        throw createAbortError();
      }

      const reqCtrl = new AbortController();
      const timeoutId = typeof window !== 'undefined' ? window.setTimeout(() => reqCtrl.abort(), 75000) : null;
      const onParentAbort = () => reqCtrl.abort();
      options?.signal?.addEventListener('abort', onParentAbort, { once: true });

      try {
        const resp = await fetch('/api/translation/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          signal: reqCtrl.signal,
        });
        const contentType = (resp.headers.get('content-type') || '').toLowerCase();
        if (resp.ok && contentType.includes('audio/')) {
          const buf = await resp.arrayBuffer();
          if (buf.byteLength > 0) {
            const ext = resp.headers.get('x-audio-extension') || (contentType.includes('mpeg') ? 'mp3' : 'wav');
            return {
              bytes: new Uint8Array(buf),
              mimeType: contentType.split(';')[0] || 'audio/mpeg',
              extension: ext,
            };
          }
        }
        const isJson = contentType.includes('application/json');
        const data = isJson ? await resp.json() : null;
        if (resp.ok && data?.success && data?.audioBase64) {
          const mimeType = String(data.mimeType || 'audio/mpeg');
          const extension = String(data.extension || (mimeType.includes('mpeg') ? 'mp3' : 'wav'));
          return {
            bytes: decodeBase64ToUint8Array(String(data.audioBase64)),
            mimeType,
            extension,
          };
        }
      } catch (err: any) {
        if (options?.signal?.aborted) {
          throw createAbortError();
        }
      } finally {
        if (timeoutId !== null && typeof window !== 'undefined') window.clearTimeout(timeoutId);
        options?.signal?.removeEventListener('abort', onParentAbort);
      }

      if (attempt < 3) {
        const waitMs = Math.min(3500, 450 * Math.pow(2, attempt));
        await new Promise((r) => setTimeout(r, waitMs));
      }
    }

    // Resilient recursive split: break any struggling batch in two smaller halves rather than failing
    if (depth < 2) {
      if (batchSegs.length > 1) {
        const mid = Math.ceil(batchSegs.length / 2);
        const firstHalf = await fetchBatchAudio(batchSegs.slice(0, mid), depth + 1);
        const secondHalf = await fetchBatchAudio(batchSegs.slice(mid), depth + 1);
        if (firstHalf && secondHalf) {
          const combined = new Uint8Array(firstHalf.bytes.byteLength + secondHalf.bytes.byteLength);
          combined.set(firstHalf.bytes, 0);
          combined.set(secondHalf.bytes, firstHalf.bytes.byteLength);
          return { bytes: combined, mimeType: firstHalf.mimeType, extension: firstHalf.extension };
        }
        return firstHalf || secondHalf;
      }
      if (batchSegs.length === 1 && batchSegs[0].text.length > 400) {
        const seg = batchSegs[0];
        const halves = splitLongTextCleanly(seg.text, Math.ceil(seg.text.length / 2));
        if (halves.length > 1) {
          const subSegs = halves.map((t, i) => ({
            ...seg,
            text: t,
            pauseBeforeMs: i === 0 ? seg.pauseBeforeMs : 0,
            pauseAfterMs: i === halves.length - 1 ? seg.pauseAfterMs : 0,
          }));
          return fetchBatchAudio(subSegs, depth + 1);
        }
      }
    }

    return null;
  };

  // Process 3 batches concurrently while preserving exact chapter/page order and avoiding TTS rate limits
  const orderedParts: Array<Uint8Array | null> = new Array(totalBatches).fill(null);
  let resolvedMime = 'audio/mpeg';
  let resolvedExt = 'mp3';
  let completedBatches = 0;
  let failedBatches = 0;
  let nextBatchIdx = 0;

  const CONCURRENCY = Math.min(3, totalBatches);
  const workers = Array.from({ length: CONCURRENCY }, async () => {
    while (nextBatchIdx < totalBatches) {
      if (options?.signal?.aborted) {
        throw createAbortError();
      }
      const idx = nextBatchIdx++;
      const res = await fetchBatchAudio(batches[idx]);
      if (options?.signal?.aborted) {
        throw createAbortError();
      }
      if (res && res.bytes.byteLength > 0) {
        orderedParts[idx] = res.bytes;
        if (idx === 0 || resolvedMime === 'audio/mpeg') {
          resolvedMime = res.mimeType;
          resolvedExt = res.extension;
        }
      } else {
        failedBatches++;
      }
      completedBatches++;
      const percent = Math.min(99, Math.max(1, Math.round((completedBatches / totalBatches) * 100)));
      options?.onProgress?.({ completedBatches, totalBatches, percent });
    }
  });

  await Promise.all(workers);

  if (options?.signal?.aborted) {
    throw createAbortError();
  }

  const validParts = orderedParts.filter((p): p is Uint8Array => Boolean(p && p.byteLength > 0));
  if (validParts.length === 0) {
    throw new Error('Impossible de générer le fichier audio pour le moment. Vérifiez votre connexion et réessayez.');
  }

  options?.onProgress?.({ completedBatches: totalBatches, totalBatches, percent: 100 });

  return {
    blob: new Blob(validParts, { type: resolvedMime }),
    extension: resolvedExt,
    truncated: failedBatches > 0,
  };
}




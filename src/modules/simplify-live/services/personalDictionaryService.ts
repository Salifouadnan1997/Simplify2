/**
 * Simplify Live — Personal Dictionary / Custom Glossary Service
 *
 * Allows users to define:
 * - Phonetic / ASR corrections (e.g. "expliquer tu vas" -> "j'espère que tu vas", "cotono" -> "Cotonou")
 * - Protected proper nouns, acronyms & brand names (e.g. "Simplify", "Adjovi", "OHADA")
 * - Optional exact target-language translations so neural MT never mistranslates custom terms
 *
 * Persisted locally in localStorage and broadcast across Simplify Live tabs via a custom event.
 */

export interface PersonalDictionaryEntry {
  id: string;
  /** Misheard phrase or word to match in ASR transcript (case-insensitive). */
  heard: string;
  /** Exact corrected term/spelling to display in source transcript. */
  expected: string;
  /** Optional locked translation in target language (leaves MT intact if empty). */
  targetTranslation?: string;
  /** Optional ISO-639-1 source language code ('all' applies to every language). */
  sourceLang: string;
  createdAt: number;
}

export interface ServerGlossaryHint {
  heard: string;
  expected: string;
  targetTranslation?: string;
}

const STORAGE_KEY = 'simplify_live_personal_dictionary_v1';
const UPDATE_EVENT = 'simplify-live-dictionary-updated';
const MAX_ENTRIES = 120;

let memoryFallbackEntries: PersonalDictionaryEntry[] = [];

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function preserveInitialCasing(matched: string, replacement: string): string {
  if (!matched || !replacement) return replacement;
  // If user explicitly capitalized the replacement (e.g., proper noun "Cotonou", "OHADA"), keep exact casing
  if (replacement !== replacement.toLowerCase()) {
    return replacement;
  }
  if (matched[0] === matched[0].toUpperCase() && matched[0] !== matched[0].toLowerCase()) {
    return replacement.charAt(0).toUpperCase() + replacement.slice(1);
  }
  return replacement;
}

function sanitizeEntry(raw: unknown): PersonalDictionaryEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const expected = String(obj.expected || '').replace(/\s+/g, ' ').trim().slice(0, 120);
  const heard = String(obj.heard || expected).replace(/\s+/g, ' ').trim().slice(0, 120);
  if (!expected || !heard) return null;
  const targetTranslation = String(obj.targetTranslation || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  const sourceLang = String(obj.sourceLang || 'all')
    .toLowerCase()
    .trim()
    .split('-')[0] || 'all';
  const id =
    typeof obj.id === 'string' && obj.id.trim()
      ? obj.id.trim()
      : `dict_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const createdAt =
    typeof obj.createdAt === 'number' && Number.isFinite(obj.createdAt)
      ? obj.createdAt
      : Date.now();
  return {
    id,
    heard,
    expected,
    targetTranslation: targetTranslation || undefined,
    sourceLang,
    createdAt,
  };
}

export function listPersonalDictionaryEntries(): PersonalDictionaryEntry[] {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
    return memoryFallbackEntries.slice();
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const cleaned = parsed
      .map(sanitizeEntry)
      .filter((e): e is PersonalDictionaryEntry => Boolean(e))
      .slice(0, MAX_ENTRIES);
    memoryFallbackEntries = cleaned;
    return cleaned;
  } catch {
    return memoryFallbackEntries.slice();
  }
}

export function savePersonalDictionaryEntries(
  entries: PersonalDictionaryEntry[]
): PersonalDictionaryEntry[] {
  const deduped: PersonalDictionaryEntry[] = [];
  const seen = new Set<string>();
  for (const raw of entries) {
    const clean = sanitizeEntry(raw);
    if (!clean) continue;
    const key = `${clean.sourceLang}:${clean.heard.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(clean);
    if (deduped.length >= MAX_ENTRIES) break;
  }

  memoryFallbackEntries = deduped;
  if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(deduped));
      window.dispatchEvent(new CustomEvent(UPDATE_EVENT, { detail: deduped }));
    } catch {
      // Ignore storage quota errors
    }
  }
  return deduped;
}

export function addPersonalDictionaryEntry(input: {
  heard: string;
  expected: string;
  targetTranslation?: string;
  sourceLang?: string;
}): { ok: boolean; entries: PersonalDictionaryEntry[]; error?: string } {
  const expected = String(input.expected || '').replace(/\s+/g, ' ').trim();
  const heard = String(input.heard || expected).replace(/\s+/g, ' ').trim();
  if (!expected) {
    return {
      ok: false,
      entries: listPersonalDictionaryEntries(),
      error: 'Veuillez saisir le terme exact à reconnaître.',
    };
  }
  if (expected.length > 120 || heard.length > 120) {
    return {
      ok: false,
      entries: listPersonalDictionaryEntries(),
      error: 'Un terme du dictionnaire ne peut pas dépasser 120 caractères.',
    };
  }

  const current = listPersonalDictionaryEntries();
  if (current.length >= MAX_ENTRIES) {
    return {
      ok: false,
      entries: current,
      error: `Limite atteinte (${MAX_ENTRIES} entrées maximum). Supprimez un terme ancien pour en ajouter un nouveau.`,
    };
  }

  const sourceLang = (input.sourceLang || 'all').toLowerCase().trim().split('-')[0] || 'all';
  const targetTranslation = String(input.targetTranslation || '').replace(/\s+/g, ' ').trim();

  const filtered = current.filter(
    (e) => !(e.sourceLang === sourceLang && e.heard.toLowerCase() === heard.toLowerCase())
  );
  const nextEntry: PersonalDictionaryEntry = {
    id: `dict_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    heard,
    expected,
    targetTranslation: targetTranslation || undefined,
    sourceLang,
    createdAt: Date.now(),
  };

  const updated = savePersonalDictionaryEntries([nextEntry, ...filtered]);
  return { ok: true, entries: updated };
}

export function removePersonalDictionaryEntry(id: string): PersonalDictionaryEntry[] {
  const current = listPersonalDictionaryEntries();
  return savePersonalDictionaryEntries(current.filter((e) => e.id !== id));
}

export function clearPersonalDictionary(): PersonalDictionaryEntry[] {
  return savePersonalDictionaryEntries([]);
}

export function subscribePersonalDictionary(
  listener: (entries: PersonalDictionaryEntry[]) => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  const onCustom = (ev: Event) => {
    const customEv = ev as CustomEvent<PersonalDictionaryEntry[]>;
    if (Array.isArray(customEv.detail)) {
      listener(customEv.detail);
    } else {
      listener(listPersonalDictionaryEntries());
    }
  };
  const onStorage = (ev: StorageEvent) => {
    if (ev.key === STORAGE_KEY) {
      listener(listPersonalDictionaryEntries());
    }
  };
  window.addEventListener(UPDATE_EVENT, onCustom);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(UPDATE_EVENT, onCustom);
    window.removeEventListener('storage', onStorage);
  };
}

/**
 * Applies user's personal dictionary entries to a spoken ASR transcript.
 * Longest phrases are matched first to prevent partial word collisions.
 */
export function applyPersonalDictionaryToTranscript(
  text: string,
  sourceLang = 'fr',
  explicitEntries?: PersonalDictionaryEntry[]
): string {
  const raw = String(text || '');
  if (!raw.trim()) return raw;

  const lang = (sourceLang || 'fr').toLowerCase().trim().split('-')[0] || 'fr';
  const entries = (explicitEntries || listPersonalDictionaryEntries())
    .filter((e) => e.sourceLang === 'all' || e.sourceLang === lang)
    .sort((a, b) => b.heard.length - a.heard.length);

  if (entries.length === 0) return raw;

  let out = raw;
  for (const entry of entries) {
    const pattern = escapeRegex(entry.heard);
    // Match on Unicode word/punctuation boundaries so "cotono" does not alter unrelated substrings
    const re = new RegExp(`(^|[\\s,.;:!?'"«»()\\-])(${pattern})(?=$|[\\s,.;:!?'"«»()\\-])`, 'gi');
    out = out.replace(re, (_full, prefix: string, matched: string) => {
      return `${prefix}${preserveInitialCasing(matched, entry.expected)}`;
    });
  }
  return out;
}

/**
 * Computes a small relevance boost if an ASR alternative contains one of the user's expected terms.
 */
export function scorePersonalDictionaryMatch(
  candidateTranscript: string,
  sourceLang = 'fr'
): number {
  const lower = String(candidateTranscript || '').toLowerCase();
  if (!lower) return 0;
  const lang = (sourceLang || 'fr').toLowerCase().trim().split('-')[0] || 'fr';
  const entries = listPersonalDictionaryEntries().filter(
    (e) => e.sourceLang === 'all' || e.sourceLang === lang
  );
  let boost = 0;
  for (const entry of entries) {
    const expectedLower = entry.expected.toLowerCase();
    if (expectedLower.length >= 3 && lower.includes(expectedLower)) {
      boost += 0.14;
    }
  }
  return Math.min(0.42, boost);
}

/**
 * Returns compact glossary hints to send to `/api/live-interpreter/translate`.
 */
export function getPersonalDictionaryHintsForServer(sourceLang = 'fr'): ServerGlossaryHint[] {
  const lang = (sourceLang || 'fr').toLowerCase().trim().split('-')[0] || 'fr';
  return listPersonalDictionaryEntries()
    .filter((e) => e.sourceLang === 'all' || e.sourceLang === lang)
    .slice(0, 60)
    .map((e) => ({
      heard: e.heard,
      expected: e.expected,
      ...(e.targetTranslation ? { targetTranslation: e.targetTranslation } : {}),
    }));
}

/**
 * Persistent User Translation & Audio History Service
 * Compresses documents and audio payloads in the background before storing
 * in PostgreSQL (authenticated user space) and IndexedDB (fast local mirror).
 */

import localforage from 'localforage';
import { authService } from '../lib/authService';
import { SUPPORTED_LANGUAGES_CATALOG } from './languageDetector';
import {
  compressTextInBackground,
  decompressTextInBackground,
  compressBinaryFileInBackground,
  decompressBinaryToBlob,
  type CompressedDocumentPayload,
  type CompressedBinaryPayload,
} from './documentCompressionEngine';

export interface HistoryTranslationEntry {
  targetLang: string;
  targetLangName: string;
  status: 'completed' | 'paused' | 'partial';
  translatedChars: number;
  updatedAt: string;
  compressedTranslatedJson?: CompressedDocumentPayload | null;
}

export interface TranslationHistorySummary {
  id: string;
  sourceType: 'document' | 'audio' | 'voice';
  title: string;
  originalFilename: string;
  fileFormat: string;
  originalSizeBytes: number;
  compressedSizeBytes: number;
  pageCount: number;
  sourceLang: string;
  hasAudio: boolean;
  translations: HistoryTranslationEntry[];
  matchedField?: 'title' | 'source' | 'translation';
  matchedTargetLang?: string;
  matchedTargetLangName?: string;
  matchSnippet?: string;
  createdAt: string;
  updatedAt: string;
}

export interface TranslationHistoryFullItem extends TranslationHistorySummary {
  compressedSourceJson: CompressedDocumentPayload;
  compressedAudioJson?: CompressedBinaryPayload | null;
  sourceText?: string;
  audioBlob?: Blob | null;
}

const historyStore = localforage.createInstance({
  name: 'SimplifyTranslationHistory',
  storeName: 'history_records_v1',
});

function getLocalScopeKey(user?: any): string {
  const email = String(user?.email || '').trim().toLowerCase();
  if (email) return `user_${email}`;
  const uid = String(user?.id || user?.uid || '').trim().toLowerCase();
  if (uid && uid !== 'offline-guest-user') return `user_${uid}`;
  try {
    const cached = localStorage.getItem('saisie_pro_user');
    if (cached) {
      const parsed = JSON.parse(cached);
      if (parsed?.email) return `user_${String(parsed.email).trim().toLowerCase()}`;
      if (parsed?.id) return `user_${String(parsed.id).trim().toLowerCase()}`;
    }
  } catch {}
  return 'guest';
}

async function getAuthHeaders(): Promise<Record<string, string> | null> {
  try {
    const token = await authService.getFreshToken();
    if (token) {
      return {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      };
    }
  } catch {}
  return null;
}

function toSummary(item: TranslationHistoryFullItem): TranslationHistorySummary {
  return {
    id: item.id,
    sourceType: item.sourceType,
    title: item.title,
    originalFilename: item.originalFilename,
    fileFormat: item.fileFormat,
    originalSizeBytes: item.originalSizeBytes,
    compressedSizeBytes: item.compressedSizeBytes,
    pageCount: item.pageCount,
    sourceLang: item.sourceLang,
    hasAudio: Boolean(item.hasAudio || item.compressedAudioJson?.data),
    translations: (item.translations || []).map((t) => ({
      targetLang: t.targetLang,
      targetLangName: t.targetLangName,
      status: t.status,
      translatedChars: t.translatedChars,
      updatedAt: t.updatedAt,
    })),
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}

export function buildHistoryDocumentId(
  filename: string,
  size: number,
  sourceType: 'document' | 'audio' | 'voice'
): string {
  const safe = String(filename || 'doc')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .slice(0, 48);
  if (sourceType === 'voice') {
    return `hist_voice_${Date.now()}_${safe}`;
  }
  return `hist_${sourceType}_${safe}_${size}`;
}

export async function saveImportedSourceToHistory(params: {
  id: string;
  sourceType: 'document' | 'audio' | 'voice';
  title: string;
  originalFilename: string;
  fileFormat: string;
  sourceText: string;
  sourceLang: string;
  pageCount: number;
  rawFile?: File | Blob | null;
  compressedSourceOverride?: CompressedDocumentPayload;
  user?: any;
}): Promise<void> {
  const scope = getLocalScopeKey(params.user);
  const storageKey = `${scope}:${params.id}`;
  const now = new Date().toISOString();

  const existing = await historyStore.getItem<TranslationHistoryFullItem>(storageKey).catch(() => null);

  const compressedSourceJson =
    params.compressedSourceOverride || (await compressTextInBackground(params.sourceText));

  let compressedAudioJson: CompressedBinaryPayload | null =
    existing?.compressedAudioJson || null;

  // Compress audio file in the background (up to 10MB raw so it persists cleanly)
  if (
    (params.sourceType === 'audio' || params.sourceType === 'voice') &&
    params.rawFile &&
    params.rawFile.size > 0 &&
    params.rawFile.size <= 10 * 1024 * 1024
  ) {
    compressedAudioJson = await compressBinaryFileInBackground(
      params.rawFile,
      params.rawFile.type || 'audio/webm'
    );
  }

  const originalSizeBytes =
    params.rawFile?.size || compressedSourceJson.originalBytes || params.sourceText.length;
  const compressedSizeBytes =
    compressedSourceJson.compressedBytes + (compressedAudioJson?.compressedBytes || 0);

  const record: TranslationHistoryFullItem = {
    id: params.id,
    sourceType: params.sourceType,
    title: params.title || params.originalFilename || 'Document',
    originalFilename: params.originalFilename || params.title || 'document',
    fileFormat: params.fileFormat || 'DOC',
    originalSizeBytes,
    compressedSizeBytes,
    pageCount: Math.max(1, params.pageCount || 1),
    sourceLang: params.sourceLang || 'fr',
    hasAudio: Boolean(compressedAudioJson?.data),
    compressedSourceJson,
    compressedAudioJson,
    translations: existing?.translations || [],
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  };

  await historyStore.setItem(storageKey, record).catch(() => {});

  const headers = await getAuthHeaders();
  if (headers) {
    try {
      await fetch('/api/translation/history/upsert', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          id: record.id,
          sourceType: record.sourceType,
          title: record.title,
          originalFilename: record.originalFilename,
          fileFormat: record.fileFormat,
          originalSizeBytes: record.originalSizeBytes,
          compressedSizeBytes: record.compressedSizeBytes,
          pageCount: record.pageCount,
          sourceLang: record.sourceLang,
          compressedSourceJson: record.compressedSourceJson,
          compressedAudioJson: record.compressedAudioJson,
        }),
      });
    } catch {}
  }
}

export async function saveTranslationResultToHistory(params: {
  id: string;
  sourceType: 'document' | 'audio' | 'voice';
  title: string;
  originalFilename: string;
  fileFormat: string;
  sourceText: string;
  sourceLang: string;
  targetLang: string;
  translatedText: string;
  status: 'completed' | 'paused' | 'partial';
  pageCount: number;
  user?: any;
}): Promise<void> {
  if (!params.translatedText.trim()) return;

  const scope = getLocalScopeKey(params.user);
  const storageKey = `${scope}:${params.id}`;
  const now = new Date().toISOString();

  const tgtMeta = SUPPORTED_LANGUAGES_CATALOG.find((l) => l.code === params.targetLang);
  const targetLangName = tgtMeta?.name || params.targetLang.toUpperCase();

  const [compressedSourceJson, compressedTranslatedJson] = await Promise.all([
    compressTextInBackground(params.sourceText),
    compressTextInBackground(params.translatedText),
  ]);

  const existing = await historyStore.getItem<TranslationHistoryFullItem>(storageKey).catch(() => null);
  const prevTranslations = Array.isArray(existing?.translations) ? [...existing.translations] : [];
  const nextEntry: HistoryTranslationEntry = {
    targetLang: params.targetLang,
    targetLangName,
    status: params.status,
    translatedChars: params.translatedText.length,
    updatedAt: now,
    compressedTranslatedJson,
  };

  const idx = prevTranslations.findIndex((t) => t.targetLang === params.targetLang);
  if (idx >= 0) {
    prevTranslations[idx] = nextEntry;
  } else {
    prevTranslations.unshift(nextEntry);
  }

  const record: TranslationHistoryFullItem = {
    id: params.id,
    sourceType: existing?.sourceType || params.sourceType,
    title: existing?.title || params.title || 'Document',
    originalFilename: existing?.originalFilename || params.originalFilename || params.title,
    fileFormat: existing?.fileFormat || params.fileFormat || 'DOC',
    originalSizeBytes: existing?.originalSizeBytes || compressedSourceJson.originalBytes,
    compressedSizeBytes:
      (existing?.compressedSizeBytes || compressedSourceJson.compressedBytes) +
      compressedTranslatedJson.compressedBytes,
    pageCount: existing?.pageCount || Math.max(1, params.pageCount || 1),
    sourceLang: params.sourceLang,
    hasAudio: Boolean(existing?.hasAudio || existing?.compressedAudioJson?.data),
    compressedSourceJson: existing?.compressedSourceJson || compressedSourceJson,
    compressedAudioJson: existing?.compressedAudioJson || null,
    translations: prevTranslations,
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  };

  await historyStore.setItem(storageKey, record).catch(() => {});

  const headers = await getAuthHeaders();
  if (headers) {
    try {
      await fetch('/api/translation/history/upsert', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          id: record.id,
          sourceType: record.sourceType,
          title: record.title,
          originalFilename: record.originalFilename,
          fileFormat: record.fileFormat,
          originalSizeBytes: record.originalSizeBytes,
          compressedSizeBytes: record.compressedSizeBytes,
          pageCount: record.pageCount,
          sourceLang: record.sourceLang,
          compressedSourceJson: record.compressedSourceJson,
          translationEntry: nextEntry,
        }),
      });
    } catch {}
  }
}

export async function listTranslationHistory(user?: any): Promise<TranslationHistorySummary[]> {
  const scope = getLocalScopeKey(user);
  const mergedMap = new Map<string, TranslationHistorySummary>();

  // 1. Load local IndexedDB mirror scoped to user
  try {
    await historyStore.iterate<TranslationHistoryFullItem, void>((value, key) => {
      if (key.startsWith(`${scope}:`) && value?.id) {
        mergedMap.set(value.id, toSummary(value));
      }
    });
  } catch {}

  // 2. Merge authoritative server history for authenticated users
  const headers = await getAuthHeaders();
  if (headers) {
    try {
      const resp = await fetch('/api/translation/history', { headers });
      if (resp.ok) {
        const data = await resp.json();
        if (Array.isArray(data?.items)) {
          for (const srv of data.items as TranslationHistorySummary[]) {
            const localItem = mergedMap.get(srv.id);
            if (!localItem || new Date(srv.updatedAt).getTime() >= new Date(localItem.updatedAt).getTime()) {
              mergedMap.set(srv.id, srv);
            }
          }
        }
      }
    } catch {}
  }

  return Array.from(mergedMap.values()).sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
  );
}

function buildLocalSearchSnippet(text: string, query: string): string {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  const q = query.trim().toLowerCase();
  const idx = clean.toLowerCase().indexOf(q);
  if (idx < 0) return '';
  const start = Math.max(0, idx - 32);
  const end = Math.min(clean.length, idx + q.length + 52);
  return `${start > 0 ? '...' : ''}${clean.slice(start, end)}${end < clean.length ? '...' : ''}`;
}

export async function searchTranslationHistory(
  query: string,
  user?: any
): Promise<TranslationHistorySummary[]> {
  const trimmed = String(query || '').trim();
  if (!trimmed) {
    return listTranslationHistory(user);
  }

  const lowerQ = trimmed.toLowerCase();
  const scope = getLocalScopeKey(user);
  const mergedMap = new Map<string, TranslationHistorySummary>();

  // 1. Deep local search inside IndexedDB compressed texts & translations
  try {
    const localItems: TranslationHistoryFullItem[] = [];
    await historyStore.iterate<TranslationHistoryFullItem, void>((value, key) => {
      if (key.startsWith(`${scope}:`) && value?.id) {
        localItems.push(value);
      }
    });

    for (const item of localItems) {
      const summary = toSummary(item);
      if (
        item.title.toLowerCase().includes(lowerQ) ||
        item.originalFilename.toLowerCase().includes(lowerQ)
      ) {
        summary.matchedField = 'title';
        mergedMap.set(item.id, summary);
        continue;
      }

      const langMatch = (item.translations || []).find((t) =>
        (t.targetLangName || '').toLowerCase().includes(lowerQ)
      );
      if (langMatch) {
        summary.matchedField = 'title';
        summary.matchedTargetLang = langMatch.targetLang;
        summary.matchedTargetLangName = langMatch.targetLangName;
        mergedMap.set(item.id, summary);
        continue;
      }

      let foundInTranslation = false;
      for (const t of item.translations || []) {
        if (!t.compressedTranslatedJson) continue;
        const translatedText = await decompressTextInBackground(t.compressedTranslatedJson).catch(
          () => ''
        );
        if (translatedText && translatedText.toLowerCase().includes(lowerQ)) {
          summary.matchedField = 'translation';
          summary.matchedTargetLang = t.targetLang;
          summary.matchedTargetLangName = t.targetLangName;
          summary.matchSnippet = buildLocalSearchSnippet(translatedText, trimmed);
          mergedMap.set(item.id, summary);
          foundInTranslation = true;
          break;
        }
      }
      if (foundInTranslation) continue;

      if (item.compressedSourceJson) {
        const sourceText = await decompressTextInBackground(item.compressedSourceJson).catch(
          () => ''
        );
        if (sourceText && sourceText.toLowerCase().includes(lowerQ)) {
          summary.matchedField = 'source';
          summary.matchSnippet = buildLocalSearchSnippet(sourceText, trimmed);
          mergedMap.set(item.id, summary);
        }
      }
    }
  } catch {}

  // 2. Authoritative PostgreSQL full-content search when authenticated
  const headers = await getAuthHeaders();
  if (headers) {
    try {
      const resp = await fetch(`/api/translation/history?q=${encodeURIComponent(trimmed)}`, {
        headers,
      });
      if (resp.ok) {
        const data = await resp.json();
        if (Array.isArray(data?.items)) {
          for (const srv of data.items as TranslationHistorySummary[]) {
            const localItem = mergedMap.get(srv.id);
            if (
              !localItem ||
              new Date(srv.updatedAt).getTime() >= new Date(localItem.updatedAt).getTime()
            ) {
              mergedMap.set(srv.id, srv);
            }
          }
        }
      }
    } catch {}
  }

  return Array.from(mergedMap.values()).sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
  );
}

export async function loadTranslationHistoryDetail(
  id: string,
  preferredTargetLang?: string,
  user?: any
): Promise<{
  item: TranslationHistoryFullItem;
  sourceText: string;
  translatedText: string;
  targetLang: string;
  audioBlob: Blob | null;
} | null> {
  const scope = getLocalScopeKey(user);
  const storageKey = `${scope}:${id}`;

  let record: TranslationHistoryFullItem | null = null;
  const headers = await getAuthHeaders();
  if (headers) {
    try {
      const resp = await fetch(`/api/translation/history/${encodeURIComponent(id)}`, { headers });
      if (resp.ok) {
        const data = await resp.json();
        if (data?.item) {
          record = data.item;
          await historyStore.setItem(storageKey, record).catch(() => {});
        }
      }
    } catch {}
  }

  if (!record) {
    record = await historyStore.getItem<TranslationHistoryFullItem>(storageKey).catch(() => null);
  }
  if (!record) return null;

  const sourceText = await decompressTextInBackground(record.compressedSourceJson);
  const audioBlob = record.compressedAudioJson
    ? await decompressBinaryToBlob(record.compressedAudioJson)
    : null;

  const targetEntry =
    (preferredTargetLang
      ? record.translations?.find((t) => t.targetLang === preferredTargetLang)
      : null) ||
    record.translations?.[0] ||
    null;

  const translatedText = targetEntry?.compressedTranslatedJson
    ? await decompressTextInBackground(targetEntry.compressedTranslatedJson)
    : '';

  return {
    item: record,
    sourceText,
    translatedText,
    targetLang: targetEntry?.targetLang || (record.sourceLang === 'fr' ? 'en' : 'fr'),
    audioBlob,
  };
}

export async function deleteTranslationHistoryItem(id: string, user?: any): Promise<void> {
  const scope = getLocalScopeKey(user);
  const storageKey = `${scope}:${id}`;
  await historyStore.removeItem(storageKey).catch(() => {});

  const headers = await getAuthHeaders();
  if (headers) {
    try {
      await fetch(`/api/translation/history/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers,
      });
    } catch {}
  }
}

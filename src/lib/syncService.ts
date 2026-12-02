import { handleMonetizationError } from "../utils/errorHandler";
import localforage from 'localforage';
import LZString from 'lz-string';
import { SmartDocument } from '../types';
import { authService } from './authService';
import { sanitizeRichHtml } from './sanitizeHtml';

let lastSanitizedInput = "";
let lastSanitizedOutput = "";

/**
 * XSS sanitizer for rich HTML document content with memoized fast-path
 */
export function sanitizeDocumentContent(html: string): string {
  if (!html || typeof html !== 'string') return html || '';
  if (typeof window === 'undefined') return html;
  if (html === lastSanitizedInput) return lastSanitizedOutput;

  let sanitized = html;
  const trimmed = html.trim();
  if (trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        sanitized = JSON.stringify(
          parsed.map((item) =>
            typeof item === 'string' ? sanitizeRichHtml(item) : item
          )
        );
      } else {
        sanitized = sanitizeRichHtml(html);
      }
    } catch {
      // If JSON parsing fails, do not pass raw JSON-like string through DOMPurify which would corrupt quotes
      sanitized = html;
    }
  } else {
    sanitized = sanitizeRichHtml(html);
  }

  lastSanitizedInput = html;
  lastSanitizedOutput = sanitized;
  return sanitized;
}

let lastKnownUserId: string | null = null;
function getCurrentUserId(): string {
  try {
    const proStr = localStorage.getItem("saisie_pro_user");
    if (proStr) {
      const u = JSON.parse(proStr);
      if (u && (u.uid || u.id || u.email)) {
        return String(u.uid || u.id || u.email).trim();
      }
    }
    const userStr = localStorage.getItem("simplify_user");
    if (userStr) {
      const user = JSON.parse(userStr);
      if (user && (user.uid || user.id || user.email)) {
        return String(user.uid || user.id || user.email).trim();
      }
    }
  } catch(e) {}
  return "guest";
}

function getLocalDocsKey(): string {
  return `simplify_docs_${getCurrentUserId()}`;
}

function getDeletedDocsKey(): string {
  return `simplify_deleted_docs_${getCurrentUserId()}`;
}

function getLocalDeletedDocsMap(): Record<string, number> {
  try {
    const raw = localStorage.getItem(getDeletedDocsKey());
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed;
    }
  } catch {}
  return {};
}

function saveLocalDeletedDocsMap(map: Record<string, number>): void {
  try {
    localStorage.setItem(getDeletedDocsKey(), JSON.stringify(map));
  } catch {}
}

function recordLocalDeletedDocId(id: string, ts = Date.now()): void {
  if (!id) return;
  const map = getLocalDeletedDocsMap();
  map[id] = Math.max(map[id] || 0, ts);
  saveLocalDeletedDocsMap(map);
}

function removeLocalDeletedDocId(id: string): void {
  if (!id) return;
  const map = getLocalDeletedDocsMap();
  if (map[id]) {
    delete map[id];
    saveLocalDeletedDocsMap(map);
  }
}

function mergeServerDeletedDocIds(deletedIds: string[], docs: SmartDocument[]): Record<string, number> {
  const map = getLocalDeletedDocsMap();
  const activeMap = new Map<string, number>();
  for (const d of docs) {
    if (d && d.id) {
      activeMap.set(d.id, new Date(d.updatedAt || 0).getTime());
    }
  }
  const nowTs = Date.now();
  for (const delId of deletedIds) {
    if (!delId) continue;
    const activeTs = activeMap.get(delId) || 0;
    if (!activeTs) {
      map[delId] = Math.max(map[delId] || 0, nowTs);
    }
  }
  saveLocalDeletedDocsMap(map);
  return map;
}

export const db = localforage.createInstance({
  name: "SaisieIntelligente",
  storeName: "documents"
});

export const syncQueue = localforage.createInstance({
  name: "SaisieIntelligente",
  storeName: "syncQueue"
});

let memoryCachedDocs: SmartDocument[] | null = null;
let pendingLocalCacheTimer: ReturnType<typeof setTimeout> | null = null;

export function clearSyncMemoryCache(): void {
  memoryCachedDocs = null;
  lastKnownUserId = null;
  if (pendingLocalCacheTimer) {
    clearTimeout(pendingLocalCacheTimer);
    pendingLocalCacheTimer = null;
  }
}

/**
 * Merges local and cloud document arrays while strictly preserving whichever version
 * of each document is newer or has more complete multi-page data, and respecting deletion tombstones.
 */
function mergeDocumentsPreferNewest(
  localDocs: SmartDocument[],
  cloudDocs: SmartDocument[],
  deletedMap: Record<string, number> = getLocalDeletedDocsMap()
): SmartDocument[] {
  const isDeletedAndNotRecreated = (doc: SmartDocument): boolean => {
    const delTs = deletedMap[doc.id];
    if (!delTs) return false;
    const updatedTs = new Date(doc.updatedAt || 0).getTime();
    return updatedTs <= delTs;
  };

  const localMap = new Map<string, SmartDocument>();
  for (const loc of localDocs) {
    if (loc && loc.id && !isDeletedAndNotRecreated(loc)) {
      localMap.set(loc.id, loc);
    }
  }

  const result: SmartDocument[] = [];
  const seenIds = new Set<string>();

  for (const srv of cloudDocs) {
    if (!srv || !srv.id) continue;
    if (isDeletedAndNotRecreated(srv)) continue;
    seenIds.add(srv.id);
    const loc = localMap.get(srv.id);
    if (!loc) {
      result.push(srv);
      continue;
    }

    const locTime = new Date(loc.updatedAt || 0).getTime();
    const srvTime = new Date(srv.updatedAt || 0).getTime();
    const countRealBgs = (bgs?: string[]) => (bgs || []).filter(bg => bg && bg !== '#ffffff').length;
    const locRealBgCount = countRealBgs(loc.pageBackgrounds);
    const srvRealBgCount = countRealBgs(srv.pageBackgrounds);
    const locTextLayerCount = (loc.pageTextLayers || []).reduce((acc, l) => acc + (Array.isArray(l) ? l.length : 0), 0);
    const srvTextLayerCount = (srv.pageTextLayers || []).reduce((acc, l) => acc + (Array.isArray(l) ? l.length : 0), 0);
    const locImgLayerCount = (loc.pageImageLayers || []).reduce((acc, l) => acc + (Array.isArray(l) ? l.length : 0), 0);
    const srvImgLayerCount = (srv.pageImageLayers || []).reduce((acc, l) => acc + (Array.isArray(l) ? l.length : 0), 0);

    if (locTime >= srvTime) {
      result.push({
        ...srv,
        ...loc,
        pageBackgrounds: locRealBgCount >= srvRealBgCount ? loc.pageBackgrounds : srv.pageBackgrounds,
        pageTextLayers: locTextLayerCount >= srvTextLayerCount ? loc.pageTextLayers : srv.pageTextLayers,
        pageImageLayers: locImgLayerCount >= srvImgLayerCount ? loc.pageImageLayers : srv.pageImageLayers,
      });
    } else {
      result.push({
        ...loc,
        ...srv,
        pageBackgrounds: srvRealBgCount >= locRealBgCount ? srv.pageBackgrounds : loc.pageBackgrounds,
        pageTextLayers: srvTextLayerCount >= locTextLayerCount ? srv.pageTextLayers : loc.pageTextLayers,
        pageImageLayers: srvImgLayerCount >= locImgLayerCount ? srv.pageImageLayers : loc.pageImageLayers,
      });
    }
  }

  for (const loc of localDocs) {
    if (loc && loc.id && !seenIds.has(loc.id) && !isDeletedAndNotRecreated(loc)) {
      result.unshift(loc);
    }
  }

  return result;
}

/**
 * Reads local cached documents synchronously from memory or localStorage (0ms instant return)
 */
export function getLocalCachedDocuments(): SmartDocument[] {
  const currentUserId = getCurrentUserId();
  if (lastKnownUserId !== null && currentUserId !== lastKnownUserId) {
    memoryCachedDocs = null;
  }
  lastKnownUserId = currentUserId;

  const deletedMap = getLocalDeletedDocsMap();
  if (memoryCachedDocs && memoryCachedDocs.length > 0) {
    return memoryCachedDocs.filter((d) => {
      const delTs = deletedMap[d.id];
      return !delTs || new Date(d.updatedAt || 0).getTime() > delTs;
    });
  }
  try {
    let stored = localStorage.getItem(getLocalDocsKey());
    if (stored && !stored.startsWith('[') && !stored.startsWith('{')) {
        try { stored = LZString.decompressFromUTF16(stored); } catch(e){}
    }
    if (stored) {
      const docs = JSON.parse(stored);
      if (Array.isArray(docs)) {
        const mapped = docs
          .filter((doc) => {
            if (!doc || !doc.id) return false;
            const delTs = deletedMap[doc.id];
            return !delTs || new Date(doc.updatedAt || 0).getTime() > delTs;
          })
          .map(doc => ({
            ...doc,
            styleSettings: doc.styleSettings || {
              font: "Inter",
              fontSize: "md",
              lineSpacing: "normal",
              margins: "standard",
              themeId: "classic-navy"
            },
            signatures: doc.signatures || []
          }));
        memoryCachedDocs = mapped;
        return mapped;
      }
    }
  } catch (e) {
    console.error("Error reading local documents cache:", e);
  }
  return [];
}

/**
 * Saves document array into local cache without blocking the UI thread.
 * Heavy multi-page PDF backgrounds/layers are persisted immediately in IndexedDB
 * while localStorage stores a fast-boot snapshot containing all pages' text & elements.
 */
export function setLocalCachedDocuments(docs: SmartDocument[], changedDocId?: string): void {
  const currentUserId = getCurrentUserId();
  if (lastKnownUserId !== null && currentUserId !== lastKnownUserId) {
    if (currentUserId === "guest") {
      console.warn("Preventing cross-account data leak: blocked saving to guest after logout.");
      return;
    }
  }
  lastKnownUserId = currentUserId;
  memoryCachedDocs = docs;

  // 1. Immediately persist the changed document in IndexedDB so exiting or reloading never loses data
  try {
    if (changedDocId) {
      const target = docs.find(d => d.id === changedDocId);
      if (target) {
        db.setItem(`${currentUserId}_${target.id}`, target).catch(err => {
          console.warn("IndexedDB single doc sync warning:", err);
        });
      }
    } else {
      Promise.all(docs.map(doc => db.setItem(`${currentUserId}_${doc.id}`, doc))).catch(err => {
        console.warn("IndexedDB sync warning:", err);
      });
    }
  } catch (e) {
    console.warn("IndexedDB immediate write warning:", e);
  }

  if (pendingLocalCacheTimer) {
    clearTimeout(pendingLocalCacheTimer);
  }

  pendingLocalCacheTimer = setTimeout(() => {
    pendingLocalCacheTimer = null;
    try {
      // 2. Store fast-boot snapshot in localStorage while IndexedDB holds 100% of the heavy multi-page payloads
      const lightweightDocs = docs.map(d => {
        const pageCount = d.pageBackgrounds?.length || 0;
        const isMassivePdf = pageCount > 12 || (d.elements?.length || 0) > 300;
        if (isMassivePdf) {
          return {
            ...d,
            pageBackgrounds: d.pageBackgrounds ? d.pageBackgrounds.map((bg, i) => (i === 0 ? bg : '#ffffff')) : undefined,
            pageTextLayers: undefined,
            pageImageLayers: undefined,
            versions: undefined
          };
        }
        const hasHeavyPages = pageCount > 1;
        if (hasHeavyPages) {
          return {
            ...d,
            // Keep first page background for instant thumbnail preview; full pageBackgrounds array is restored from IndexedDB
            pageBackgrounds: d.pageBackgrounds ? d.pageBackgrounds.map((bg, i) => (i === 0 || bg === '#ffffff' ? bg : '#ffffff')) : undefined,
            versions: undefined
          };
        }
        return d;
      });

      const jsonStr = JSON.stringify(lightweightDocs);
      try {
        localStorage.setItem(getLocalDocsKey(), jsonStr);
      } catch (e) {
        // If still over localStorage quota because of inline element images, strip heavy element base64 only for localStorage fallback
        try {
          const ultraLightDocs = lightweightDocs.map(d => ({
            ...d,
            pageBackgrounds: d.pageBackgrounds ? d.pageBackgrounds.map(() => '#ffffff') : undefined,
            pageTextLayers: undefined,
            pageImageLayers: undefined,
            versions: undefined
          }));
          localStorage.setItem(getLocalDocsKey(), JSON.stringify(ultraLightDocs));
        } catch {}
      }
    } catch (e) {
      console.warn("Non-critical local cache write warning:", e);
    }
  }, 180);
}

/**
 * Retrieves documents with instant local cache return and background cloud sync (Stale-While-Revalidate).
 * If onCloudSync callback is passed, returns local cache in 0ms and triggers background sync.
 */
export async function getSavedDocuments(options?: { onCloudSync?: (docs: SmartDocument[]) => void; timeoutMs?: number }): Promise<SmartDocument[]> {
  let localDocs = getLocalCachedDocuments();
  const currentUserId = getCurrentUserId();
  const deletedMap = getLocalDeletedDocsMap();

  // Always merge with IndexedDB strictly scoped to currentUserId to avoid cross-account leakage
  try {
    const idbDocs: SmartDocument[] = [];
    await db.iterate((value: SmartDocument, key: string) => {
      if (key && key.startsWith(`${currentUserId}_`) && value && value.id) {
        const delTs = deletedMap[value.id];
        if (!delTs || new Date(value.updatedAt || 0).getTime() > delTs) {
          idbDocs.push(value);
        }
      }
    });
    if (idbDocs.length > 0) {
      localDocs = mergeDocumentsPreferNewest(idbDocs, localDocs, deletedMap);
      memoryCachedDocs = localDocs;
    }
  } catch (err) {
    console.warn("IndexedDB document retrieval warning:", err);
  }

  // If callback is provided, return localDocs immediately (0ms) and sync cleanly in background
  if (options?.onCloudSync) {
    syncCloudDocuments().then(cloudDocs => {
      if (Array.isArray(cloudDocs)) {
        options.onCloudSync!(cloudDocs);
      }
    }).catch(err => {
      console.warn("Background cloud sync warning:", err);
    });
    return localDocs;
  }

  // Wait for authoritative cloud sync (12s abort guard inside syncCloudDocuments) so multi-device edits & deletions are accurate
  try {
    const cloudDocs = await syncCloudDocuments();
    const finalDocs = Array.isArray(cloudDocs) ? cloudDocs : localDocs;
    memoryCachedDocs = finalDocs;
    return finalDocs;
  } catch (err) {
    console.warn("Cloud sync fallback to local docs:", err);
    return localDocs;
  }
}

/**
 * Ensures a SmartDocument selected from "Mes documents" has its full multi-page
 * pageTextLayers and elements hydrated from IndexedDB if it was loaded from a lightweight localStorage snapshot.
 */
export async function hydrateFullDocument(doc: SmartDocument): Promise<SmartDocument> {
  if (!doc || !doc.id) return doc;
  const hasTextLayers = Array.isArray(doc.pageTextLayers) && doc.pageTextLayers.length > 0;
  const hasStrippedBackgrounds =
    Array.isArray(doc.pageBackgrounds) &&
    doc.pageBackgrounds.length > 1 &&
    doc.pageBackgrounds.slice(1).some((bg) => !bg || bg === '#ffffff');
  if (hasTextLayers && !hasStrippedBackgrounds) return doc;

  try {
    const currentUserId = getCurrentUserId();
    const fromUserKey = await db.getItem<SmartDocument>(`${currentUserId}_${doc.id}`);
    if (
      fromUserKey &&
      (fromUserKey.pageTextLayers?.length ||
        fromUserKey.pageBackgrounds?.some((bg) => bg && bg !== '#ffffff') ||
        (fromUserKey.elements?.length || 0) > (doc.elements?.length || 0))
    ) {
      return {
        ...doc,
        ...fromUserKey,
        pageBackgrounds:
          fromUserKey.pageBackgrounds && fromUserKey.pageBackgrounds.length >= (doc.pageBackgrounds?.length || 0)
            ? fromUserKey.pageBackgrounds
            : doc.pageBackgrounds,
        pageTextLayers: fromUserKey.pageTextLayers || doc.pageTextLayers,
        pageImageLayers: fromUserKey.pageImageLayers || doc.pageImageLayers,
        elements: fromUserKey.elements?.length ? fromUserKey.elements : doc.elements,
        content: fromUserKey.content || doc.content,
      };
    }

    let matchedDoc: SmartDocument | null = null;
    await db.iterate((value: SmartDocument, key: string) => {
      if (
        value &&
        value.id === doc.id &&
        (value.pageTextLayers?.length ||
          value.pageBackgrounds?.some((bg) => bg && bg !== '#ffffff') ||
          (value.elements?.length || 0) > (doc.elements?.length || 0))
      ) {
        matchedDoc = value;
      } else if (key && key.endsWith(`_${doc.id}`) && value && value.id === doc.id) {
        matchedDoc = value;
      }
    });

    if (matchedDoc) {
      const m = matchedDoc as SmartDocument;
      return {
        ...doc,
        ...m,
        pageTextLayers: m.pageTextLayers || doc.pageTextLayers,
        elements: m.elements?.length ? m.elements : doc.elements,
        content: m.content || doc.content,
      };
    }
  } catch (err) {
    console.warn("hydrateFullDocument IndexedDB lookup warning:", err);
  }

  return doc;
}

/**
 * Core cloud sync function
 */
export async function syncCloudDocuments(): Promise<SmartDocument[]> {
  const currentUserId = getCurrentUserId();
  const localDocs = getLocalCachedDocuments();
  const deletedMap = getLocalDeletedDocsMap();
  const deletedDocIds = Object.keys(deletedMap);
  const token = await authService.getFreshToken();

  if (!token) {
    return localDocs;
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);

    const res = await fetch("/api/documents/sync", {
      method: "POST",
      cache: "no-store",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${token}`
      },
      body: JSON.stringify({ localDocuments: localDocs, deletedDocIds }),
      signal: controller.signal
    });
    clearTimeout(timer);

    if (res.ok) {
      const data = await res.json();
      if (data.documents && Array.isArray(data.documents)) {
        const serverDeletedIds: string[] = Array.isArray(data.deletedDocIds) ? data.deletedDocIds : [];
        const updatedDeletedMap = mergeServerDeletedDocIds(serverDeletedIds, data.documents);

        // Remove server-deleted documents from IndexedDB so deleted documents never reappear
        for (const delId of Object.keys(updatedDeletedMap)) {
          db.removeItem(`${currentUserId}_${delId}`).catch(() => {});
          db.removeItem(delId).catch(() => {});
        }

        const mergedDocs = mergeDocumentsPreferNewest(localDocs, data.documents, updatedDeletedMap);
        setLocalCachedDocuments(mergedDocs);
        return mergedDocs;
      }
    }
  } catch (err) {
    console.warn("Cloud document sync warning (offline or timeout):", err);
  }

  return localDocs;
}

/**
 * Saves or updates a document in Cloud DB and local cache.
 */
export async function saveDocument(doc: SmartDocument): Promise<SmartDocument[]> {
  const sanitizedContent = doc.content ? sanitizeDocumentContent(doc.content) : doc.content;
  const updatedDoc: SmartDocument = {
    ...doc,
    content: sanitizedContent,
    updatedAt: new Date().toISOString(),
    syncStatus: 'synced'
  };

  // Un-delete if explicitly saved
  removeLocalDeletedDocId(updatedDoc.id);

  // 1. Instantly update local cache & IndexedDB
  const current = [...getLocalCachedDocuments()];
  const idx = current.findIndex(d => d.id === doc.id);
  if (idx >= 0) {
    current[idx] = updatedDoc;
  } else {
    current.unshift(updatedDoc);
  }
  setLocalCachedDocuments(current, updatedDoc.id);

  try {
    await db.setItem(`${getCurrentUserId()}_${updatedDoc.id}`, updatedDoc);
  } catch (idbErr) {
    console.warn("IndexedDB direct save warning:", idbErr);
  }

  // 2. Send to Cloud DB
  const token = await authService.getFreshToken();
  if (token) {
    try {
      const res = await fetch("/api/documents", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({ document: updatedDoc })
      });

      if (res.ok) {
        const data = await res.json();
        if (data.documents && Array.isArray(data.documents)) {
          const merged = mergeDocumentsPreferNewest(current, data.documents);
          setLocalCachedDocuments(merged, updatedDoc.id);
          return merged;
        }
        if (data.document && data.document.id) {
          const serverDoc = data.document as SmartDocument;
          const merged = mergeDocumentsPreferNewest(current, [serverDoc]);
          setLocalCachedDocuments(merged, serverDoc.id);
          return merged;
        }
      } else {
        const errData = await res.json().catch(() => null);
        if (res.status === 402 || res.status === 429 || errData?.code === 'QUOTA_EXCEEDED' || errData?.code === 'STORAGE_LIMIT_EXCEEDED' || errData?.upgradeRequired) {
          handleMonetizationError(errData || { code: "QUOTA_EXCEEDED", error: "Limite de quota ou d'espace atteinte", upgradeRequired: true });
          throw new Error(errData?.error || "Quota dépassé");
        } else {
          console.warn("Cloud document save failed with status:", res.status, errData);
        }
      }
    } catch (err) {
      console.warn("Cloud document save warning:", err);
    }
  }

  return current;
}

/**
 * Deletes a document from Cloud DB, IndexedDB and local cache, leaving a deletion tombstone.
 */
export async function deleteDocument(id: string): Promise<SmartDocument[]> {
  const currentUserId = getCurrentUserId();
  recordLocalDeletedDocId(id, Date.now());

  // 1. Instantly update local cache & clean IndexedDB
  const current = getLocalCachedDocuments();
  const filtered = current.filter(d => d.id !== id);
  setLocalCachedDocuments(filtered);
  db.removeItem(`${currentUserId}_${id}`).catch(() => {});
  db.removeItem(id).catch(() => {});

  // 2. Send delete request to Cloud DB
  const token = await authService.getFreshToken();
  if (token) {
    try {
      const res = await fetch(`/api/documents/${id}`, {
        method: "DELETE",
        headers: {
          "Authorization": `Bearer ${token}`
        }
      });

      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.deletedDocIds)) {
          mergeServerDeletedDocIds(data.deletedDocIds, Array.isArray(data.documents) ? data.documents : filtered);
        }
        if (data.documents && Array.isArray(data.documents)) {
          const syncedFiltered = data.documents.filter((d: SmartDocument) => d.id !== id);
          setLocalCachedDocuments(syncedFiltered);
          return syncedFiltered;
        }
      }
    } catch (err) {
      console.warn("Cloud document delete warning:", err);
    }
  }

  return filtered;
}

/**
 * Trigger explicit cloud synchronization upon authentication event.
 */
export async function syncUserDocumentsOnLogin(): Promise<SmartDocument[]> {
  return await getSavedDocuments();
}

/**
 * Synchronize AI assistant chat projects with cloud DB.
 */
export async function syncAiProjects(localProjects: any[]): Promise<any[]> {
  const token = await authService.getFreshToken();
  if (!token) return localProjects;

  try {
    const res = await fetch("/api/ai-projects/sync", {
      method: "POST",
      cache: "no-store",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${token}`
      },
      body: JSON.stringify({ localProjects })
    });

    if (res.ok) {
      const data = await res.json();
      if (data.projects && Array.isArray(data.projects)) {
        localStorage.setItem("simplify_ai_projects", JSON.stringify(data.projects));
        return data.projects;
      }
    }
  } catch (err) {
    console.warn("AI projects cloud sync warning:", err);
  }

  return localProjects;
}

// Setup network & logout listeners for offline/online and session transitions
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    console.log("Network online: Syncing documents with cloud DB...");
    getSavedDocuments().catch(console.error);
  });
  window.addEventListener('simplify-auth-logout', () => {
    clearSyncMemoryCache();
  });
}

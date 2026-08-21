import localforage from 'localforage';
import { SmartDocument } from '../types';
import { authService } from './authService';

const LOCAL_DOCS_KEY = "saisie_intelligente_docs";

export const db = localforage.createInstance({
  name: "SaisieIntelligente",
  storeName: "documents"
});

export const syncQueue = localforage.createInstance({
  name: "SaisieIntelligente",
  storeName: "syncQueue"
});

/**
 * Reads local cached documents synchronously from localStorage (fallback to empty array)
 */
import LZString from 'lz-string';

export function getLocalCachedDocuments(): SmartDocument[] {
  try {
    let stored = localStorage.getItem(LOCAL_DOCS_KEY);
    if (stored && !stored.startsWith('[') && !stored.startsWith('{')) {
        try { stored = LZString.decompressFromUTF16(stored); } catch(e){}
    }
    if (stored) {
      const docs = JSON.parse(stored);
      if (Array.isArray(docs)) {
        return docs.map(doc => ({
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
      }
    }
  } catch (e) {
    console.error("Error reading local documents cache:", e);
  }
  return [];
}

/**
 * Saves document array into local cache (localStorage + IndexedDB)
 */
export function setLocalCachedDocuments(docs: SmartDocument[]): void {
  try {
    const jsonStr = JSON.stringify(docs);
    try {
        const compressed = LZString.compressToUTF16(jsonStr);
        localStorage.setItem(LOCAL_DOCS_KEY, compressed);
    } catch(e) {
        // Only try to save uncompressed if it wasn't a QuotaExceededError
        if (e instanceof DOMException && e.name === 'QuotaExceededError') {
            console.warn("localStorage quota exceeded for documents cache, relying on IndexedDB.");
        } else {
            try {
                localStorage.setItem(LOCAL_DOCS_KEY, jsonStr);
            } catch (err) {
                console.warn("Failed to save to localStorage, relying on IndexedDB.", err);
            }
        }
    }
    // Asynchronously sync to IndexedDB for extra robustness
    Promise.all(docs.map(doc => db.setItem(doc.id, doc))).catch(err => {
      console.warn("IndexedDB sync warning:", err);
    });
  } catch (e) {
    console.error("Error writing to local documents cache:", e);
  }
}

/**
 * Retrieves documents from Cloud DB (source of truth) with local cache fallback.
 * Automatically pushes local projects to cloud if logged in.
 */
export async function getSavedDocuments(): Promise<SmartDocument[]> {
  const localDocs = getLocalCachedDocuments();
  const token = await authService.getFreshToken();

  if (!token) {
    return localDocs;
  }

  try {
    const res = await fetch("/api/documents/sync", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${token}`
      },
      body: JSON.stringify({ localDocuments: localDocs })
    });

    if (res.ok) {
      const data = await res.json();
      if (data.documents && Array.isArray(data.documents)) {
        setLocalCachedDocuments(data.documents);
        return data.documents;
      }
    }
  } catch (err) {
    console.warn("Cloud document sync warning (offline or network error):", err);
  }

  return localDocs;
}

/**
 * Saves or updates a document in Cloud DB and local cache.
 */
export async function saveDocument(doc: SmartDocument): Promise<SmartDocument[]> {
  const updatedDoc: SmartDocument = {
    ...doc,
    updatedAt: new Date().toISOString(),
    syncStatus: 'synced'
  };

  // 1. Instantly update local cache
  const current = getLocalCachedDocuments();
  const idx = current.findIndex(d => d.id === doc.id);
  if (idx >= 0) {
    current[idx] = updatedDoc;
  } else {
    current.unshift(updatedDoc);
  }
  setLocalCachedDocuments(current);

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
          setLocalCachedDocuments(data.documents);
          return data.documents;
        }
      }
    } catch (err) {
      console.warn("Cloud document save warning:", err);
    }
  }

  return current;
}

/**
 * Deletes a document from Cloud DB and local cache.
 */
export async function deleteDocument(id: string): Promise<SmartDocument[]> {
  // 1. Instantly update local cache
  const current = getLocalCachedDocuments();
  const filtered = current.filter(d => d.id !== id);
  setLocalCachedDocuments(filtered);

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
        if (data.documents && Array.isArray(data.documents)) {
          setLocalCachedDocuments(data.documents);
          return data.documents;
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

// Setup network listeners for offline/online transitions
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    console.log("Network online: Syncing documents with cloud DB...");
    getSavedDocuments().catch(console.error);
  });
}

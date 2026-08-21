import fs from 'fs';
import path from 'path';
import { SmartDocument } from '../types';

const DATA_DIR = path.join(process.cwd(), 'data');
const DOCUMENTS_FILE = path.join(DATA_DIR, 'cloud_documents.json');
const AI_PROJECTS_FILE = path.join(DATA_DIR, 'cloud_ai_projects.json');

// Ensure data directory exists
if (!fs.existsSync(DATA_DIR)) {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  } catch (e) {
    console.warn("Could not create data directory:", e);
  }
}

interface StoredDocument extends SmartDocument {
  user_id: string; // The primary owner user_id / email
}

interface StoredAiProject {
  id: string;
  user_id: string;
  name: string;
  messages: any[];
  updatedAt: number;
}

// In-Memory stores initialized from disk
let memoryDocuments: StoredDocument[] = [];
let memoryAiProjects: StoredAiProject[] = [];

function loadFromDisk(): StoredDocument[] {
  try {
    if (fs.existsSync(DOCUMENTS_FILE)) {
      const raw = fs.readFileSync(DOCUMENTS_FILE, 'utf-8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed;
      }
    }
  } catch (e) {
    console.error("Error reading cloud documents from disk:", e);
  }
  return [];
}

function saveToDisk(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(DOCUMENTS_FILE, JSON.stringify(memoryDocuments, null, 2), 'utf-8');
  } catch (e) {
    console.error("Error saving cloud documents to disk:", e);
  }
}

function loadAiProjectsFromDisk(): StoredAiProject[] {
  try {
    if (fs.existsSync(AI_PROJECTS_FILE)) {
      const raw = fs.readFileSync(AI_PROJECTS_FILE, 'utf-8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (e) {
    console.error("Error reading AI projects from disk:", e);
  }
  return [];
}

function saveAiProjectsToDisk(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(AI_PROJECTS_FILE, JSON.stringify(memoryAiProjects, null, 2), 'utf-8');
  } catch (e) {
    console.error("Error saving AI projects to disk:", e);
  }
}

// Initial load on server start
memoryDocuments = loadFromDisk();
memoryAiProjects = loadAiProjectsFromDisk();

/**
 * Normalizes user identifier (prefers email, lowercased)
 */
export function normalizeUserId(user: { email?: string; id?: string; uid?: string } | string): string {
  if (typeof user === 'string') {
    return user.trim().toLowerCase();
  }
  if (user?.email) {
    return user.email.trim().toLowerCase();
  }
  if (user?.uid) {
    return user.uid.trim().toLowerCase();
  }
  if (user?.id) {
    return String(user.id).trim().toLowerCase();
  }
  return 'anonymous';
}

export const cloudDocumentStore = {
  getDocumentsForUser(user: any): SmartDocument[] {
    const userId = normalizeUserId(user);
    const userDocs = memoryDocuments.filter(d => d.user_id === userId);
    return userDocs.sort((a, b) => new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime());
  },

  getDocumentById(user: any, id: string): SmartDocument | null {
    const userId = normalizeUserId(user);
    const doc = memoryDocuments.find(d => d.id === id && d.user_id === userId);
    return doc || null;
  },

  upsertDocument(user: any, docInput: Partial<SmartDocument> & { id?: string }): SmartDocument {
    const userId = normalizeUserId(user);
    const docId = docInput.id || ("doc_" + Math.random().toString(36).substr(2, 9) + Date.now().toString(36));
    const now = new Date().toISOString();

    const existingIdx = memoryDocuments.findIndex(d => d.id === docId && d.user_id === userId);

    if (existingIdx >= 0) {
      const existing = memoryDocuments[existingIdx];
      const updated: StoredDocument = {
        ...existing,
        ...docInput,
        id: docId,
        user_id: userId,
        title: docInput.title || existing.title || "Projet sans titre",
        content: docInput.content !== undefined ? docInput.content : existing.content,
        type: docInput.type || existing.type || "Contrat",
        styleSettings: docInput.styleSettings || existing.styleSettings || {
          font: "Inter",
          fontSize: "md",
          lineSpacing: "normal",
          margins: "standard",
          themeId: "classic-navy"
        },
        signatures: docInput.signatures || existing.signatures || [],
        elements: docInput.elements || existing.elements || [],
        updatedAt: docInput.updatedAt || now
      };
      memoryDocuments[existingIdx] = updated;
      saveToDisk();
      return updated;
    } else {
      const newDoc: StoredDocument = {
        id: docId,
        user_id: userId,
        title: docInput.title || "Projet sans titre",
        content: docInput.content || "",
        createdAt: docInput.createdAt || now,
        updatedAt: docInput.updatedAt || now,
        type: docInput.type || "Contrat",
        styleSettings: docInput.styleSettings || {
          font: "Inter",
          fontSize: "md",
          lineSpacing: "normal",
          margins: "standard",
          themeId: "classic-navy"
        },
        signatures: docInput.signatures || [],
        elements: docInput.elements || [],
        pageBackgrounds: docInput.pageBackgrounds || [],
        coverImage: docInput.coverImage,
        coverSubtitle: docInput.coverSubtitle,
        coverCompanyName: docInput.coverCompanyName,
        coverDate: docInput.coverDate,
        seoMetadata: docInput.seoMetadata,
        versions: docInput.versions || [],
        syncStatus: 'synced'
      };
      memoryDocuments.unshift(newDoc);
      saveToDisk();
      return newDoc;
    }
  },

  deleteDocument(user: any, id: string): boolean {
    const userId = normalizeUserId(user);
    const initialLen = memoryDocuments.length;
    memoryDocuments = memoryDocuments.filter(d => !(d.id === id && d.user_id === userId));
    const deleted = memoryDocuments.length < initialLen;
    if (deleted) {
      saveToDisk();
    }
    return deleted;
  },

  syncUserDocuments(user: any, localDocuments: SmartDocument[]): { documents: SmartDocument[]; migratedCount: number } {
    const userId = normalizeUserId(user);
    let migratedCount = 0;

    if (Array.isArray(localDocuments)) {
      for (const locDoc of localDocuments) {
        if (!locDoc || !locDoc.id) continue;
        
        const existingIdx = memoryDocuments.findIndex(d => d.id === locDoc.id && d.user_id === userId);

        if (existingIdx === -1) {
          const newCloudDoc: StoredDocument = {
            ...locDoc,
            id: locDoc.id,
            user_id: userId,
            title: locDoc.title || "Projet sans titre",
            content: locDoc.content || "",
            createdAt: locDoc.createdAt || new Date().toISOString(),
            updatedAt: locDoc.updatedAt || new Date().toISOString(),
            type: locDoc.type || "Contrat",
            styleSettings: locDoc.styleSettings || {
              font: "Inter",
              fontSize: "md",
              lineSpacing: "normal",
              margins: "standard",
              themeId: "classic-navy"
            },
            signatures: locDoc.signatures || [],
            elements: locDoc.elements || [],
            syncStatus: 'synced'
          };
          memoryDocuments.push(newCloudDoc);
          migratedCount++;
        } else {
          const cloudDoc = memoryDocuments[existingIdx];
          const localTime = new Date(locDoc.updatedAt || 0).getTime();
          const cloudTime = new Date(cloudDoc.updatedAt || 0).getTime();

          if (localTime > cloudTime) {
            memoryDocuments[existingIdx] = {
              ...cloudDoc,
              ...locDoc,
              id: locDoc.id,
              user_id: userId,
              updatedAt: locDoc.updatedAt || new Date().toISOString(),
              syncStatus: 'synced'
            };
            migratedCount++;
          }
        }
      }
    }

    if (migratedCount > 0) {
      saveToDisk();
    }

    const allUserDocs = this.getDocumentsForUser(userId);
    return { documents: allUserDocs, migratedCount };
  }
};

export const cloudAiProjectStore = {
  getProjectsForUser(user: any): StoredAiProject[] {
    const userId = normalizeUserId(user);
    return memoryAiProjects.filter(p => p.user_id === userId).sort((a, b) => b.updatedAt - a.updatedAt);
  },

  syncUserProjects(user: any, localProjects: any[]): StoredAiProject[] {
    const userId = normalizeUserId(user);
    let updatedCount = 0;

    if (Array.isArray(localProjects)) {
      for (const locProj of localProjects) {
        if (!locProj || !locProj.id) continue;

        const idx = memoryAiProjects.findIndex(p => p.id === locProj.id && p.user_id === userId);
        if (idx === -1) {
          memoryAiProjects.push({
            id: locProj.id,
            user_id: userId,
            name: locProj.name || "Projet IA",
            messages: locProj.messages || [],
            updatedAt: locProj.updatedAt || Date.now()
          });
          updatedCount++;
        } else {
          const cloudP = memoryAiProjects[idx];
          if ((locProj.updatedAt || 0) > cloudP.updatedAt) {
            memoryAiProjects[idx] = {
              ...cloudP,
              ...locProj,
              user_id: userId,
              updatedAt: locProj.updatedAt || Date.now()
            };
            updatedCount++;
          }
        }
      }
    }

    if (updatedCount > 0) {
      saveAiProjectsToDisk();
    }

    return this.getProjectsForUser(userId);
  }
};

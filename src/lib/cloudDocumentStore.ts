import fs from 'fs';
import path from 'path';
import type { SmartDocument } from '../types.ts';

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

  upsertDocument(user: any, docInput: Partial<SmartDocument> & { id?: string }, maxDocs: number = -1): SmartDocument {
    const userId = normalizeUserId(user);
    const currentCount = memoryDocuments.filter(d => d.user_id === userId).length;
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
      if (maxDocs !== -1 && currentCount >= maxDocs) throw new Error("Document limit reached");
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

  syncUserDocuments(user: any, localDocuments: SmartDocument[], maxDocs: number = -1): { documents: SmartDocument[]; migratedCount: number } {
    const userId = normalizeUserId(user);
    let migratedCount = 0;

    if (Array.isArray(localDocuments)) {
      for (const locDoc of localDocuments) {
        if (!locDoc || !locDoc.id) continue;
        
        const existingIdx = memoryDocuments.findIndex(d => d.id === locDoc.id && d.user_id === userId);

        if (existingIdx === -1) {
          const currentCount = memoryDocuments.filter(d => d.user_id === userId).length;
          if (maxDocs !== -1 && currentCount >= maxDocs) continue; // Skip creating new ones if limit reached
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

  async syncUserProjectsAsync(user: any, localProjects: any[]): Promise<StoredAiProject[]> {
    const userId = normalizeUserId(user);
    if (!userId || userId === 'anonymous' || userId === 'guest') return [];

    // Hydrate from PostgreSQL app_settings if memory cache has nothing for this user
    try {
      const { pool } = await import('../db/index.ts');
      const settingKey = `ai_projects_${userId}`;
      const dbRes = await pool.query(`SELECT value FROM app_settings WHERE key = $1 LIMIT 1`, [settingKey]);
      const dbVal = dbRes.rows?.[0]?.value;
      const dbProjects: StoredAiProject[] = Array.isArray(dbVal) ? dbVal : (Array.isArray(dbVal?.projects) ? dbVal.projects : []);
      if (dbProjects.length > 0) {
        this.syncUserProjects(user, dbProjects);
      }
    } catch (e) {
      // ignore DB hydration fallback
    }

    const merged = this.syncUserProjects(user, localProjects);

    try {
      const { pool } = await import('../db/index.ts');
      const settingKey = `ai_projects_${userId}`;
      await pool.query(
        `INSERT INTO app_settings (key, value, updated_at)
         VALUES ($1, $2::jsonb, NOW())
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
        [settingKey, JSON.stringify({ projects: merged, updatedAt: Date.now() })]
      );
    } catch (e) {
      // ignore non-fatal DB persist error
    }

    return merged;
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

const WORKSPACES_FILE = path.join(DATA_DIR, 'cloud_workspaces.json');
let memoryWorkspaces: Record<string, any> = {};

function loadWorkspacesFromDisk(): Record<string, any> {
  try {
    if (fs.existsSync(WORKSPACES_FILE)) {
      const raw = fs.readFileSync(WORKSPACES_FILE, 'utf-8');
      return JSON.parse(raw) || {};
    }
  } catch (e) {
    console.warn("Error reading cloud workspaces from disk:", e);
  }
  return {};
}

function saveWorkspacesToDisk(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(WORKSPACES_FILE, JSON.stringify(memoryWorkspaces, null, 2), 'utf-8');
  } catch (e) {
    console.warn("Error saving cloud workspaces to disk:", e);
  }
}

memoryWorkspaces = loadWorkspacesFromDisk();

export const cloudUserWorkspaceStore = {
  getWorkspaceForUser(user: any): any | null {
    const userId = normalizeUserId(user);
    return memoryWorkspaces[userId] || null;
  },

  async getWorkspaceForUserAsync(user: any): Promise<any | null> {
    const userId = normalizeUserId(user);
    if (!userId || userId === 'guest' || userId === 'anonymous') return null;
    const memWs = memoryWorkspaces[userId] || null;
    try {
      const { pool } = await import('../db/index.ts');
      const settingKey = `workspace_${userId}`;
      const res = await pool.query(`SELECT value FROM app_settings WHERE key = $1 LIMIT 1`, [settingKey]);
      const dbWs = res.rows?.[0]?.value || null;
      if (dbWs && typeof dbWs === 'object') {
        const memTime = Number(memWs?.updatedAt || 0);
        const dbTime = Number(dbWs?.updatedAt || 0);
        if (!memWs || dbTime >= memTime) {
          memoryWorkspaces[userId] = dbWs;
          return dbWs;
        }
      }
    } catch {}
    return memWs;
  },

  saveWorkspaceForUser(user: any, workspaceData: any): any {
    const userId = normalizeUserId(user);
    if (!userId || userId === 'guest') return null;
    const existing = memoryWorkspaces[userId] || {};
    const incomingTime = Number(workspaceData?.updatedAt || 0);
    const existingTime = Number(existing?.updatedAt || 0);
    const updated = incomingTime && incomingTime < existingTime
      ? existing
      : {
          ...existing,
          ...workspaceData,
          user_id: userId,
          updatedAt: incomingTime || Date.now()
        };
    memoryWorkspaces[userId] = updated;
    saveWorkspacesToDisk();
    return updated;
  },

  async saveWorkspaceForUserAsync(user: any, workspaceData: any): Promise<any> {
    const updated = this.saveWorkspaceForUser(user, workspaceData);
    const userId = normalizeUserId(user);
    if (!updated || !userId || userId === 'guest' || userId === 'anonymous') return updated;
    try {
      const { pool } = await import('../db/index.ts');
      const settingKey = `workspace_${userId}`;
      await pool.query(
        `INSERT INTO app_settings (key, value, updated_at)
         VALUES ($1, $2::jsonb, NOW())
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
        [settingKey, JSON.stringify(updated)]
      );
    } catch {}
    return updated;
  }
};

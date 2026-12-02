/**
 * Simplify Studio Documentaire — Frontend API Client
 * Communicates exclusively with `/api/studio-documentaire/*` using fresh Firebase Bearer tokens.
 */

import { authService } from '../../../lib/authService';
import type {
  StudioAiProviderChoice,
  StudioBibliographyStyle,
  StudioJob,
  StudioJobStep,
  StudioOutlineNode,
  StudioProductionMode,
  StudioProject,
  StudioProjectBundle,
  StudioProjectInput,
  StudioQualityReport,
  StudioSection,
  StudioStatusPayload,
  StudioTemplate,
  StudioVersion,
  StudioVisualStyle,
} from '../types/studioClientTypes';

const BASE_URL = '/api/studio-documentaire';

async function getHeaders(isJson = true): Promise<Record<string, string>> {
  const headers: Record<string, string> = {};
  if (isJson) headers['Content-Type'] = 'application/json';
  const token = await authService.getFreshToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = await getHeaders(!(init?.body instanceof FormData));
  const res = await fetch(`${BASE_URL}${path}`, {
    ...init,
    headers: {
      ...headers,
      ...(init?.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data?.success === false) {
    const err = new Error(data?.error || `Erreur serveur (${res.status})`) as Error & { code?: string; status?: number };
    err.code = data?.code;
    err.status = res.status;
    throw err;
  }
  return data as T;
}

export const studioApiClient = {
  getStatus: () => apiRequest<StudioStatusPayload & { success: boolean }>('/status'),

  listTemplates: () => apiRequest<{ success: boolean; templates: StudioTemplate[] }>('/templates'),

  listProjects: () => apiRequest<{ success: boolean; projects: StudioProject[] }>('/projects'),

  createProject: (payload: {
    title: string;
    subtitle?: string;
    templateId: string;
    language?: string;
    targetPages?: number;
    productionMode?: StudioProductionMode;
    aiProvider?: StudioAiProviderChoice;
    bibliographyStyle?: StudioBibliographyStyle;
    visualStyle?: StudioVisualStyle;
    webResearchEnabled?: boolean;
  }) =>
    apiRequest<{
      success: boolean;
      project: StudioProject;
      template: StudioTemplate;
      outline: StudioOutlineNode[];
      sections: StudioSection[];
    }>('/projects', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getProjectBundle: (projectId: string) =>
    apiRequest<StudioProjectBundle & { success: boolean }>(`/projects/${encodeURIComponent(projectId)}`),

  updateProject: (projectId: string, patch: Partial<StudioProject>) =>
    apiRequest<{ success: boolean; project: StudioProject }>(`/projects/${encodeURIComponent(projectId)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  deleteProject: (projectId: string) =>
    apiRequest<{ success: boolean }>(`/projects/${encodeURIComponent(projectId)}`, {
      method: 'DELETE',
    }),

  saveInputs: (projectId: string, inputs: StudioProjectInput[]) =>
    apiRequest<{ success: boolean; inputs: StudioProjectInput[]; memory: any }>(
      `/projects/${encodeURIComponent(projectId)}/inputs`,
      {
        method: 'PUT',
        body: JSON.stringify({ inputs }),
      }
    ),

  uploadFiles: async (projectId: string, files: File[]) => {
    const fd = new FormData();
    for (const f of files) fd.append('files', f);
    return apiRequest<{
      success: boolean;
      uploaded: any[];
      files: any[];
      contradictions: Array<{ topic: string; description: string; sources: string[] }>;
    }>(`/projects/${encodeURIComponent(projectId)}/files`, {
      method: 'POST',
      body: fd,
    });
  },

  deleteFile: (projectId: string, fileId: string) =>
    apiRequest<{ success: boolean }>(
      `/projects/${encodeURIComponent(projectId)}/files/${encodeURIComponent(fileId)}`,
      { method: 'DELETE' }
    ),

  runResearch: (projectId: string, payload: { query?: string; queries?: string[]; maxSources?: number }) =>
    apiRequest<{
      success: boolean;
      sources: any[];
      queriesExecuted: string[];
      providersUsed: string[];
      warnings: string[];
    }>(`/projects/${encodeURIComponent(projectId)}/research`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteSource: (projectId: string, sourceId: string) =>
    apiRequest<{ success: boolean }>(
      `/projects/${encodeURIComponent(projectId)}/sources/${encodeURIComponent(sourceId)}`,
      { method: 'DELETE' }
    ),

  generateOutline: (projectId: string, useAi = true) =>
    apiRequest<{
      success: boolean;
      outline: StudioOutlineNode[];
      sections: StudioSection[];
      generatedWithAi: boolean;
      providerUsed: string | null;
    }>(`/projects/${encodeURIComponent(projectId)}/outline/generate`, {
      method: 'POST',
      body: JSON.stringify({ useAi }),
    }),

  saveOutline: (projectId: string, nodes: StudioOutlineNode[]) =>
    apiRequest<{ success: boolean; outline: StudioOutlineNode[]; sections: StudioSection[] }>(
      `/projects/${encodeURIComponent(projectId)}/outline`,
      {
        method: 'PUT',
        body: JSON.stringify({ nodes }),
      }
    ),

  runCalculations: (projectId: string) =>
    apiRequest<{ success: boolean; calculations: any }>(
      `/projects/${encodeURIComponent(projectId)}/calculations/run`,
      { method: 'POST' }
    ),

  estimateGeneration: (
    projectId: string,
    overrides?: {
      targetPages?: number;
      productionMode?: StudioProductionMode;
      webResearchEnabled?: boolean;
      aiProvider?: StudioAiProviderChoice;
    }
  ) =>
    apiRequest<{
      success: boolean;
      estimate: {
        estimatedCredits: number;
        estimatedSections: number;
        estimatedDurationMinutes: number;
        canProceed: boolean;
        blockingReason?: string;
      };
      quota: StudioStatusPayload['quota'];
      ai: StudioStatusPayload['ai'];
    }>(`/projects/${encodeURIComponent(projectId)}/estimate`, {
      method: 'POST',
      body: JSON.stringify(overrides || {}),
    }),

  startGeneration: (projectId: string, idempotencyKey?: string) =>
    apiRequest<{
      success: boolean;
      job: StudioJob;
      steps: StudioJobStep[];
      alreadyExisted: boolean;
    }>(`/projects/${encodeURIComponent(projectId)}/generate`, {
      method: 'POST',
      body: JSON.stringify({ idempotencyKey }),
    }),

  getJobStatus: (jobId: string) =>
    apiRequest<{
      success: boolean;
      job: StudioJob;
      steps: StudioJobStep[];
      sections: StudioSection[];
      project: StudioProject;
    }>(`/jobs/${encodeURIComponent(jobId)}`),

  /**
   * Authenticated SSE consumer using fetch() + ReadableStream so JWT Bearer tokens
   * are never placed in URL query strings. Returns an abort/cleanup function.
   */
  streamJobEvents: (
    jobId: string,
    handlers: {
      onSnapshot?: (data: {
        job: StudioJob;
        steps: StudioJobStep[];
        sections: StudioSection[];
        project: StudioProject;
      }) => void;
      onSection?: (data: {
        section: StudioSection;
        stepId: string;
        progressPercent: number;
        consumedCredits: number;
      }) => void;
      onDone?: (data: {
        job: StudioJob;
        steps: StudioJobStep[];
        sections: StudioSection[];
        project: StudioProject;
      }) => void;
      onError?: (err: Error) => void;
    }
  ): (() => void) => {
    const controller = new AbortController();

    void (async () => {
      try {
        const headers = await getHeaders(false);
        headers.Accept = 'text/event-stream';
        const res = await fetch(`${BASE_URL}/jobs/${encodeURIComponent(jobId)}/stream`, {
          headers,
          signal: controller.signal,
        });
        if (!res.ok || !res.body) {
          throw new Error(`Flux SSE indisponible (${res.status})`);
        }
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split('\n\n');
          buffer = frames.pop() || '';

          for (const frame of frames) {
            if (!frame.trim() || frame.startsWith(':')) continue;
            let eventName = 'message';
            let dataStr = '';
            for (const line of frame.split('\n')) {
              if (line.startsWith('event:')) eventName = line.slice(6).trim();
              else if (line.startsWith('data:')) dataStr += line.slice(5).trim();
            }
            if (!dataStr) continue;
            try {
              const rawParsed = JSON.parse(dataStr);
              const parsed =
                rawParsed &&
                typeof rawParsed === 'object' &&
                'payload' in rawParsed &&
                'jobId' in rawParsed &&
                rawParsed.payload &&
                typeof rawParsed.payload === 'object'
                  ? rawParsed.payload
                  : rawParsed;
              if (eventName === 'snapshot') handlers.onSnapshot?.(parsed);
              else if (eventName === 'section') handlers.onSection?.(parsed);
              else if (eventName === 'done' || eventName === 'error') handlers.onDone?.(parsed);
            } catch {
              // ignore malformed SSE chunk
            }
          }
        }
      } catch (err: any) {
        if (err?.name !== 'AbortError') {
          handlers.onError?.(err instanceof Error ? err : new Error(String(err)));
        }
      }
    })();

    return () => controller.abort();
  },

  resumeJob: (jobId: string) =>
    apiRequest<{ success: boolean; job: StudioJob; resumed: boolean }>(
      `/jobs/${encodeURIComponent(jobId)}/resume`,
      { method: 'POST' }
    ),

  cancelJob: (jobId: string) =>
    apiRequest<{ success: boolean; cancelled: boolean }>(
      `/jobs/${encodeURIComponent(jobId)}/cancel`,
      { method: 'POST' }
    ),

  createSection: (projectId: string, payload: { title: string; code?: string; level?: number; objective?: string }) =>
    apiRequest<{ success: boolean; section: StudioSection }>(
      `/projects/${encodeURIComponent(projectId)}/sections`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  updateSection: (
    projectId: string,
    sectionId: string,
    patch: Partial<{ title: string; code: string; objective: string; contentMarkdown: string; orderIndex: number }>
  ) =>
    apiRequest<{ success: boolean; section: StudioSection }>(
      `/projects/${encodeURIComponent(projectId)}/sections/${encodeURIComponent(sectionId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(patch),
      }
    ),

  deleteSection: (projectId: string, sectionId: string) =>
    apiRequest<{ success: boolean }>(
      `/projects/${encodeURIComponent(projectId)}/sections/${encodeURIComponent(sectionId)}`,
      { method: 'DELETE' }
    ),

  runSectionAiAction: (
    projectId: string,
    sectionId: string,
    payload: {
      action:
        | 'regenerate'
        | 'develop'
        | 'summarize'
        | 'reformulate'
        | 'fix_quality'
        | 'add_references'
        | 'add_table'
        | 'targeted_edit';
      instruction?: string;
      selectedPassage?: string;
    }
  ) =>
    apiRequest<{
      success: boolean;
      section: StudioSection;
      providerUsed: string;
      modelUsed: string;
      creditsCharged: number;
    }>(`/projects/${encodeURIComponent(projectId)}/sections/${encodeURIComponent(sectionId)}/ai-action`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  createVersion: (projectId: string, label?: string) =>
    apiRequest<{ success: boolean; version: StudioVersion }>(
      `/projects/${encodeURIComponent(projectId)}/versions`,
      {
        method: 'POST',
        body: JSON.stringify({ label }),
      }
    ),

  restoreVersion: (projectId: string, versionId: string) =>
    apiRequest<{ success: boolean; sections: StudioSection[]; versions: StudioVersion[] }>(
      `/projects/${encodeURIComponent(projectId)}/versions/${encodeURIComponent(versionId)}/restore`,
      { method: 'POST' }
    ),

  runQualityAudit: (projectId: string) =>
    apiRequest<{ success: boolean; report: StudioQualityReport }>(
      `/projects/${encodeURIComponent(projectId)}/quality/run`,
      { method: 'POST' }
    ),

  downloadExport: async (
    projectId: string,
    format: 'docx' | 'pdf' | 'xlsx' | 'csv',
    visualStyle: StudioVisualStyle,
    fallbackTitle: string
  ) => {
    const headers = await getHeaders(false);
    const res = await fetch(
      `${BASE_URL}/projects/${encodeURIComponent(projectId)}/export/${format}?style=${encodeURIComponent(visualStyle)}`,
      { headers }
    );
    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      throw new Error(errJson?.error || `Échec du téléchargement ${format.toUpperCase()}`);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const cleanName = fallbackTitle.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 50) || 'document_studio';
    a.download = `${cleanName}.${format}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  },
};

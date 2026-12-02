import { useSyncExternalStore } from 'react';

export type BackgroundTaskKind = 'download' | 'link';
export type BackgroundTaskFormat = 'pdf' | 'bilingual-pdf' | 'docx' | 'txt' | 'audio';
export type BackgroundTaskStatus = 'running' | 'completed' | 'error' | 'cancelled';

export interface BackgroundDownloadTask {
  id: string;
  kind: BackgroundTaskKind;
  format: BackgroundTaskFormat;
  title: string;
  stageLabel: string;
  percent: number;
  etaLabel: string;
  status: BackgroundTaskStatus;
  error?: string;
  downloadUrl?: string;
  filename?: string;
  sizeBytes?: number;
  readyBlobUrl?: string;
  startedAt: number;
  completedAt?: number;
}

export interface BackgroundDownloadState {
  tasks: BackgroundDownloadTask[];
  minimized: boolean;
  activeShareModal: {
    downloadUrl: string;
    filename: string;
    sizeBytes: number;
  } | null;
}

const MAX_KEEP_TASKS = 8;

class BackgroundDownloadManager {
  private state: BackgroundDownloadState = {
    tasks: [],
    minimized: false,
    activeShareModal: null,
  };

  private controllers = new Map<string, AbortController>();
  private listeners = new Set<() => void>();

  private emit() {
    this.listeners.forEach((l) => {
      try {
        l();
      } catch {}
    });
  }

  private setState(updater: (prev: BackgroundDownloadState) => BackgroundDownloadState) {
    this.state = updater(this.state);
    this.emit();
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = (): BackgroundDownloadState => this.state;

  startTask(params: {
    kind: BackgroundTaskKind;
    format: BackgroundTaskFormat;
    title: string;
    stageLabel: string;
    initialPercent?: number;
  }): { id: string; controller: AbortController } {
    const id = `bgdl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const controller = new AbortController();
    this.controllers.set(id, controller);

    const newTask: BackgroundDownloadTask = {
      id,
      kind: params.kind,
      format: params.format,
      title: params.title,
      stageLabel: params.stageLabel,
      percent: Math.max(1, Math.min(99, params.initialPercent ?? 2)),
      etaLabel: '',
      status: 'running',
      startedAt: Date.now(),
    };

    this.setState((prev) => {
      const trimmed = prev.tasks.slice(0, MAX_KEEP_TASKS - 1);
      // Clean up revoked object URLs for evicted tasks
      for (const old of prev.tasks.slice(MAX_KEEP_TASKS - 1)) {
        if (old.readyBlobUrl) {
          try {
            URL.revokeObjectURL(old.readyBlobUrl);
          } catch {}
        }
      }
      return {
        ...prev,
        tasks: [newTask, ...trimmed],
      };
    });

    return { id, controller };
  }

  updateTask(
    id: string,
    patch: Partial<Pick<BackgroundDownloadTask, 'stageLabel' | 'percent' | 'etaLabel' | 'title'>>
  ) {
    this.setState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => {
        if (t.id !== id || t.status !== 'running') return t;
        const nextPercent =
          typeof patch.percent === 'number'
            ? Math.max(t.percent, Math.min(99, Math.round(patch.percent)))
            : t.percent;
        return {
          ...t,
          ...patch,
          percent: nextPercent,
        };
      }),
    }));
  }

  triggerBrowserDownload(blobUrl: string, filename: string) {
    if (typeof document === 'undefined') return;
    try {
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch {}
  }

  completeDownloadTask(id: string, blob: Blob, filename: string, note?: string) {
    this.controllers.delete(id);
    const blobUrl = typeof URL !== 'undefined' ? URL.createObjectURL(blob) : '';
    if (blobUrl) {
      this.triggerBrowserDownload(blobUrl, filename);
    }

    this.setState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) =>
        t.id === id
          ? {
              ...t,
              status: 'completed',
              percent: 100,
              etaLabel: '',
              stageLabel: note || 'Téléchargement terminé',
              filename,
              sizeBytes: blob.size,
              readyBlobUrl: blobUrl || undefined,
              completedAt: Date.now(),
            }
          : t
      ),
    }));
  }

  completeLinkTask(
    id: string,
    result: { downloadUrl: string; filename: string; sizeBytes: number },
    openModalImmediately = false
  ) {
    this.controllers.delete(id);
    this.setState((prev) => ({
      ...prev,
      activeShareModal: openModalImmediately ? result : prev.activeShareModal,
      tasks: prev.tasks.map((t) =>
        t.id === id
          ? {
              ...t,
              status: 'completed',
              percent: 100,
              etaLabel: '',
              stageLabel: 'Lien prêt à partager',
              downloadUrl: result.downloadUrl,
              filename: result.filename,
              sizeBytes: result.sizeBytes,
              completedAt: Date.now(),
            }
          : t
      ),
    }));
  }

  failTask(id: string, errorMessage: string) {
    this.controllers.delete(id);
    this.setState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) =>
        t.id === id
          ? {
              ...t,
              status: 'error',
              etaLabel: '',
              error: errorMessage || 'Erreur lors de la préparation du fichier.',
              stageLabel: 'Échec du traitement',
              completedAt: Date.now(),
            }
          : t
      ),
    }));
  }

  cancelTask(id: string) {
    const ctrl = this.controllers.get(id);
    if (ctrl) {
      try {
        ctrl.abort();
      } catch {}
      this.controllers.delete(id);
    }
    this.setState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) =>
        t.id === id && t.status === 'running'
          ? {
              ...t,
              status: 'cancelled',
              etaLabel: '',
              stageLabel: 'Annulé',
              completedAt: Date.now(),
            }
          : t
      ),
    }));
  }

  dismissTask(id: string) {
    const existing = this.state.tasks.find((t) => t.id === id);
    if (existing?.status === 'running') {
      this.cancelTask(id);
    }
    if (existing?.readyBlobUrl) {
      try {
        URL.revokeObjectURL(existing.readyBlobUrl);
      } catch {}
    }
    this.setState((prev) => ({
      ...prev,
      tasks: prev.tasks.filter((t) => t.id !== id),
    }));
  }

  clearFinished() {
    this.setState((prev) => {
      for (const t of prev.tasks) {
        if (t.status !== 'running' && t.readyBlobUrl) {
          try {
            URL.revokeObjectURL(t.readyBlobUrl);
          } catch {}
        }
      }
      return {
        ...prev,
        tasks: prev.tasks.filter((t) => t.status === 'running'),
      };
    });
  }

  retriggerDownload(id: string) {
    const task = this.state.tasks.find((t) => t.id === id);
    if (!task) return;
    if (task.readyBlobUrl && task.filename) {
      this.triggerBrowserDownload(task.readyBlobUrl, task.filename);
    } else if (task.downloadUrl && task.filename) {
      this.triggerBrowserDownload(task.downloadUrl, task.filename);
    }
  }

  openShareModal(modal: { downloadUrl: string; filename: string; sizeBytes: number }) {
    this.setState((prev) => ({ ...prev, activeShareModal: modal }));
  }

  closeShareModal() {
    this.setState((prev) => ({ ...prev, activeShareModal: null }));
  }

  setMinimized(minimized: boolean) {
    this.setState((prev) => ({ ...prev, minimized }));
  }

  toggleMinimized() {
    this.setState((prev) => ({ ...prev, minimized: !prev.minimized }));
  }

  hasRunningAudioTask(): boolean {
    return this.state.tasks.some((t) => t.status === 'running' && t.format === 'audio');
  }
}

export const backgroundDownloadManager = new BackgroundDownloadManager();

export function useBackgroundDownloads(): BackgroundDownloadState {
  return useSyncExternalStore(
    backgroundDownloadManager.subscribe,
    backgroundDownloadManager.getSnapshot,
    backgroundDownloadManager.getSnapshot
  );
}

import React, { useState } from 'react';
import {
  backgroundDownloadManager,
  BackgroundDownloadTask,
  useBackgroundDownloads,
} from '../utils/backgroundDownloadManager';
import { formatReadableFileSize } from '../utils/shareDownloadLink';
import { ShareDownloadLinkModal } from './ShareDownloadLinkModal';

function getFormatEmoji(format: BackgroundDownloadTask['format'], kind: BackgroundDownloadTask['kind']): string {
  if (kind === 'link') return '🔗';
  if (format === 'audio') return '🔊';
  if (format === 'docx') return '📘';
  if (format === 'txt') return '📝';
  return '📄';
}

export const GlobalDownloadTray: React.FC = () => {
  const { tasks, minimized, activeShareModal } = useBackgroundDownloads();
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const runningTasks = tasks.filter((t) => t.status === 'running');
  const completedCount = tasks.filter((t) => t.status === 'completed').length;

  const handleCopyLink = async (task: BackgroundDownloadTask) => {
    if (!task.downloadUrl) return;
    try {
      await navigator.clipboard.writeText(task.downloadUrl);
      setCopiedId(task.id);
      window.setTimeout(() => setCopiedId((prev) => (prev === task.id ? null : prev)), 2200);
    } catch {
      backgroundDownloadManager.openShareModal({
        downloadUrl: task.downloadUrl,
        filename: task.filename || task.title,
        sizeBytes: task.sizeBytes || 0,
      });
    }
  };

  return (
    <>
      {tasks.length > 0 && (
        <div
          data-global-download-tray="true"
          className="fixed bottom-4 right-4 z-[9500] pointer-events-none flex flex-col items-end gap-2 max-w-[calc(100vw-1.5rem)]"
        >
          {minimized ? (
            <button
              type="button"
              data-download-tray-expand="true"
              onClick={() => backgroundDownloadManager.setMinimized(false)}
              className="pointer-events-auto flex items-center gap-2.5 px-4 py-2.5 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white shadow-xl border border-slate-700/80 text-xs font-bold cursor-pointer transition-all"
              title="Afficher les téléchargements en cours"
            >
              <span className="text-base">{runningTasks.length > 0 ? '⏳' : '✅'}</span>
              <span>
                {runningTasks.length > 0
                  ? `${runningTasks.length === 1 ? runningTasks[0].title : `${runningTasks.length} en cours`} (${runningTasks[0].percent}%)`
                  : `${completedCount} prêt${completedCount > 1 ? 's' : ''}`}
              </span>
              <span className="text-[11px] opacity-80">▲</span>
            </button>
          ) : (
            <div className="pointer-events-auto w-[340px] max-w-[calc(100vw-1.5rem)] bg-white/98 backdrop-blur-md rounded-2xl border border-slate-200 shadow-2xl overflow-hidden text-slate-900">
              {/* Compact header — never blocks the rest of the page */}
              <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200/80 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-base shrink-0">{runningTasks.length > 0 ? '⬇️' : '✅'}</span>
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold text-slate-900 truncate">
                      {runningTasks.length > 0
                        ? `Téléchargement en arrière-plan (${runningTasks.length})`
                        : 'Téléchargements & liens'}
                    </p>
                    <p className="text-[10px] text-slate-500 truncate">
                      Vous pouvez continuer à naviguer librement
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {runningTasks.length === 0 && tasks.length > 1 && (
                    <button
                      type="button"
                      onClick={() => backgroundDownloadManager.clearFinished()}
                      className="px-2 py-1 rounded-lg text-[10px] font-bold text-slate-600 hover:bg-slate-200/70 cursor-pointer"
                      title="Tout effacer"
                    >
                      Effacer
                    </button>
                  )}
                  <button
                    type="button"
                    data-download-tray-minimize="true"
                    onClick={() => backgroundDownloadManager.setMinimized(true)}
                    className="w-7 h-7 rounded-lg bg-slate-200/70 hover:bg-slate-200 text-slate-700 text-xs font-extrabold flex items-center justify-center cursor-pointer"
                    title="Réduire pendant la navigation"
                    aria-label="Réduire"
                  >
                    —
                  </button>
                </div>
              </div>

              {/* Tasks list */}
              <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                {tasks.map((task) => (
                  <div key={task.id} className="px-3.5 py-3 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2 min-w-0">
                        <span className="text-base leading-none mt-0.5 shrink-0">
                          {task.status === 'completed'
                            ? '✅'
                            : task.status === 'error'
                              ? '⚠️'
                              : task.status === 'cancelled'
                                ? '✖️'
                                : getFormatEmoji(task.format, task.kind)}
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 truncate">{task.title}</p>
                          <p className="text-[11px] text-slate-600 leading-snug">
                            {task.status === 'error'
                              ? task.error
                              : task.stageLabel}
                            {task.status === 'running' && task.etaLabel ? ` • ${task.etaLabel}` : ''}
                            {task.status === 'completed' && task.sizeBytes
                              ? ` • ${formatReadableFileSize(task.sizeBytes)}`
                              : ''}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          task.status === 'running'
                            ? backgroundDownloadManager.cancelTask(task.id)
                            : backgroundDownloadManager.dismissTask(task.id)
                        }
                        className="px-2 py-0.5 rounded-lg text-[11px] font-bold text-slate-500 hover:text-rose-600 hover:bg-rose-50 cursor-pointer shrink-0"
                        title={task.status === 'running' ? 'Annuler' : 'Fermer'}
                      >
                        {task.status === 'running' ? 'Annuler' : '✕'}
                      </button>
                    </div>

                    {task.status === 'running' && (
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[10px] font-bold text-slate-500">
                          <span>Progression</span>
                          <span className="text-blue-700">{task.percent}%</span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-blue-600 transition-all duration-300"
                            style={{ width: `${Math.max(4, task.percent)}%` }}
                          />
                        </div>
                      </div>
                    )}

                    {task.status === 'completed' && task.kind === 'link' && task.downloadUrl && (
                      <div className="flex items-center gap-2 pt-0.5">
                        <button
                          type="button"
                          onClick={() => handleCopyLink(task)}
                          className="flex-1 px-2.5 py-1.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-[11px] font-bold cursor-pointer"
                        >
                          {copiedId === task.id ? '✅ Lien copié' : '📋 Copier le lien'}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            backgroundDownloadManager.openShareModal({
                              downloadUrl: task.downloadUrl!,
                              filename: task.filename || task.title,
                              sizeBytes: task.sizeBytes || 0,
                            })
                          }
                          className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-bold cursor-pointer"
                        >
                          🔗 Partager
                        </button>
                      </div>
                    )}

                    {task.status === 'completed' && task.kind === 'download' && task.readyBlobUrl && (
                      <div className="flex items-center gap-2 pt-0.5">
                        <button
                          type="button"
                          onClick={() => backgroundDownloadManager.retriggerDownload(task.id)}
                          className="flex-1 px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer"
                        >
                          ⬇️ Enregistrer le fichier
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {activeShareModal && (
        <ShareDownloadLinkModal
          isOpen={Boolean(activeShareModal)}
          onClose={() => backgroundDownloadManager.closeShareModal()}
          downloadUrl={activeShareModal.downloadUrl}
          filename={activeShareModal.filename}
          sizeBytes={activeShareModal.sizeBytes}
        />
      )}
    </>
  );
};

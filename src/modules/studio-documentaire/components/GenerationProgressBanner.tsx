/**
 * Simplify Studio Documentaire — Persistent Job Progress Banner
 * Displays live step-by-step progress, resumability, and cancellation controls.
 */

import React, { useState } from 'react';
import type { StudioJob, StudioJobStep } from '../types/studioClientTypes';

interface GenerationProgressBannerProps {
  job: StudioJob | null;
  steps: StudioJobStep[];
  onResume: (jobId: string) => Promise<void>;
  onCancel: (jobId: string) => Promise<void>;
}

export const GenerationProgressBanner: React.FC<GenerationProgressBannerProps> = ({
  job,
  steps,
  onResume,
  onCancel,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!job) return null;
  if (job.status === 'completed' && !expanded) {
    return (
      <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-900">
        <span>
          ✅ Dernière génération complète réussie ({job.consumedCredits} crédit(s) utilisés).
        </span>
        <button
          type="button"
          onClick={() => setExpanded(true)}
          className="font-semibold underline hover:text-emerald-700"
        >
          Voir le journal d’étapes ({steps.length})
        </button>
      </div>
    );
  }

  const isRunning = job.status === 'running' || job.status === 'pending';
  const canResume = job.status === 'failed' || job.status === 'cancelled';

  return (
    <div
      className={`rounded-xl border p-4 space-y-3 ${
        isRunning
          ? 'border-teal-300 bg-teal-50/70'
          : job.status === 'failed'
            ? 'border-rose-300 bg-rose-50/70'
            : job.status === 'cancelled'
              ? 'border-amber-300 bg-amber-50/70'
              : 'border-emerald-200 bg-emerald-50'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-bold text-slate-900">
            {isRunning && '⚙️ Génération persistante en cours — '}
            {job.status === 'failed' && '⚠️ Génération interrompue — '}
            {job.status === 'cancelled' && '⏹️ Génération annulée — '}
            {job.status === 'completed' && '✅ Génération terminée — '}
            <span className="tabular-nums">{job.progressPercent}%</span>
          </p>
          <p className="text-xs text-slate-700 mt-0.5">
            Étape {job.currentStepIndex}/{job.totalSteps} : {job.currentStepLabel}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            {expanded ? 'Masquer étapes' : `Détails (${steps.length})`}
          </button>

          {isRunning && (
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await onCancel(job.id);
                } finally {
                  setBusy(false);
                }
              }}
              className="px-3 py-1.5 rounded-lg border border-rose-300 bg-white text-xs font-semibold text-rose-700 hover:bg-rose-50"
            >
              ⏹️ Annuler
            </button>
          )}

          {canResume && (
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await onResume(job.id);
                } finally {
                  setBusy(false);
                }
              }}
              className="px-3.5 py-1.5 rounded-lg bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800"
            >
              ▶️ Reprendre à l’étape exacte
            </button>
          )}
        </div>
      </div>

      <div className="h-2 w-full rounded-full bg-white/80 overflow-hidden border border-slate-200">
        <div
          className={`h-full transition-all duration-500 ${
            job.status === 'failed' ? 'bg-rose-500' : 'bg-teal-600'
          }`}
          style={{ width: `${Math.max(3, job.progressPercent)}%` }}
        />
      </div>

      {job.errorMessage && (
        <p className="text-xs font-medium text-rose-800 bg-white/80 rounded-lg px-3 py-2 border border-rose-200">
          {job.errorMessage}
        </p>
      )}

      {expanded && steps.length > 0 && (
        <div className="max-h-56 overflow-y-auto rounded-lg border border-slate-200 bg-white divide-y divide-slate-100 text-xs">
          {steps.map((s) => (
            <div key={s.id} className="px-3 py-2 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-semibold text-slate-800">
                  {s.status === 'completed' && '✅ '}
                  {s.status === 'running' && '⏳ '}
                  {s.status === 'failed' && '❌ '}
                  {s.status === 'skipped' && '⏭️ '}
                  {s.status === 'pending' && '⚪ '}
                  {s.stepTitle}
                </p>
                {s.outputSummary && <p className="text-slate-500 mt-0.5">{s.outputSummary}</p>}
                {s.errorMessage && <p className="text-rose-600 mt-0.5">{s.errorMessage}</p>}
              </div>
              {s.providerUsed && (
                <span className="text-[11px] font-mono text-slate-500 shrink-0">
                  {s.providerUsed}/{s.modelUsed}
                </span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

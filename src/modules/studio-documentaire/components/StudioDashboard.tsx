/**
 * Simplify Studio Documentaire — Independent Workspace Dashboard
 * Displays project filters, real quotas/credits, active jobs, recent projects, and creation CTA.
 */

import React, { useMemo, useState } from 'react';
import type { StudioProject, StudioStatusPayload } from '../types/studioClientTypes';

interface StudioDashboardProps {
  projects: StudioProject[];
  status: StudioStatusPayload | null;
  loading: boolean;
  onCreateNew: () => void;
  onOpenProject: (project: StudioProject, mode: 'wizard' | 'editor') => void;
  onDeleteProject: (projectId: string) => Promise<void>;
  onRefresh: () => void;
}

const STATUS_META: Record<
  string,
  { label: string; dot: string; tone: string }
> = {
  draft: { label: 'Brouillon', dot: 'bg-slate-400', tone: 'text-slate-700' },
  configured: { label: 'Configuré', dot: 'bg-sky-500', tone: 'text-sky-700' },
  queued: { label: 'En file', dot: 'bg-amber-500', tone: 'text-amber-700' },
  generating: { label: 'En cours', dot: 'bg-teal-500 animate-pulse', tone: 'text-teal-700' },
  completed: { label: 'Terminé', dot: 'bg-emerald-500', tone: 'text-emerald-700' },
  interrupted: { label: 'Interrompu', dot: 'bg-amber-600', tone: 'text-amber-800' },
  failed: { label: 'Échec', dot: 'bg-rose-600', tone: 'text-rose-700' },
};

export const StudioDashboard: React.FC<StudioDashboardProps> = ({
  projects,
  status,
  loading,
  onCreateNew,
  onOpenProject,
  onDeleteProject,
  onRefresh,
}) => {
  const [filterTab, setFilterTab] = useState<'all' | 'in_progress' | 'completed' | 'interrupted' | 'failed'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const counts = useMemo(() => {
    return {
      all: projects.length,
      in_progress: projects.filter((p) => ['draft', 'configured', 'queued', 'generating'].includes(p.status)).length,
      completed: projects.filter((p) => p.status === 'completed').length,
      interrupted: projects.filter((p) => p.status === 'interrupted').length,
      failed: projects.filter((p) => p.status === 'failed').length,
    };
  }, [projects]);

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return projects.filter((p) => {
      if (filterTab === 'in_progress' && !['draft', 'configured', 'queued', 'generating'].includes(p.status)) return false;
      if (filterTab === 'completed' && p.status !== 'completed') return false;
      if (filterTab === 'interrupted' && p.status !== 'interrupted') return false;
      if (filterTab === 'failed' && p.status !== 'failed') return false;
      if (q && !`${p.title} ${p.subtitle} ${p.category}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [projects, filterTab, searchQuery]);

  const activeGenerating = useMemo(
    () => projects.filter((p) => p.status === 'generating' || p.status === 'queued'),
    [projects]
  );

  const handleDelete = async (project: StudioProject) => {
    setDeletingId(project.id);
    try {
      await onDeleteProject(project.id);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Strip */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-slate-200 pb-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-teal-700">
            📚 Espace indépendant de production documentaire
          </p>
          <h1 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Simplify Studio Documentaire
          </h1>
          <p className="mt-1 text-sm text-slate-600 max-w-2xl">
            Concevez, recherchez, calculez, vérifiez et produisez des documents professionnels complets de 10 à 150 pages sans modifier vos outils classiques.
          </p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onRefresh}
            className="px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 transition"
          >
            🔄 Actualiser
          </button>
          <button
            type="button"
            onClick={onCreateNew}
            className="px-4 py-2.5 rounded-xl bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 transition shadow-sm"
          >
            ➕ Nouveau projet
          </button>
        </div>
      </div>

      {/* Key Metrics Strip (unboxed, clean tabular numerals) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">📁 Mes projets</p>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums">
            {counts.all}
            {status?.quota && (
              <span className="text-sm font-normal text-slate-400"> / {status.quota.maxProjects}</span>
            )}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {counts.completed} terminé(s) · {counts.in_progress} actif(s)
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">⚡ Crédits & Forfait</p>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums">
            {status?.quota?.isAdmin ? 'Illimité' : (status?.quota?.creditsRemaining ?? 0).toLocaleString('fr-FR')}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Offre : {status?.quota?.planName || 'Standard'} (jusqu’à {status?.quota?.maxTargetPages || 40} p.)
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">📊 Consommation Studio</p>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums">
            {(status?.usageTotals?.totalCredits ?? 0).toLocaleString('fr-FR')} cr.
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {status?.usageTotals?.monthlyJobsCount ?? 0} génération(s) ce mois-ci
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">🧠 Moteurs IA & Recherche</p>
          <p className="mt-1.5 text-sm font-semibold text-slate-900">
            {status?.ai?.anyConfigured
              ? status.ai.availableProviders.map((p) => (p === 'openai' ? 'OpenAI' : 'Gemini')).join(' + ')
              : 'Clés serveur requises'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Recherche : {status?.research?.generalWebSearchConfigured ? 'Web + Académique' : 'Sources académiques ouvertes'}
          </p>
        </div>
      </div>

      {/* Honest Server Configuration Notice if no AI keys are configured */}
      {status && !status.ai.anyConfigured && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <p className="font-semibold">⚠️ Configuration serveur IA requise pour lancer les générations automatiques</p>
          <p className="mt-1 text-amber-800">
            Vous pouvez déjà créer vos projets, remplir les formulaires intelligents, importer et analyser vos fichiers, lancer la recherche documentaire, exécuter les calculs financiers déterministes et éditer/exporter vos documents. Pour activer la rédaction IA automatique, configurez <code className="font-mono text-xs bg-amber-100 px-1.5 py-0.5 rounded">OPENAI_API_KEY</code> et/ou <code className="font-mono text-xs bg-amber-100 px-1.5 py-0.5 rounded">GEMINI_API_KEY</code> dans les secrets serveur.
          </p>
        </div>
      )}

      {/* Active Generations Banner */}
      {activeGenerating.length > 0 && (
        <div className="rounded-xl border border-teal-200 bg-teal-50 p-4">
          <p className="text-sm font-semibold text-teal-900">
            ⚙️ {activeGenerating.length} génération(s) longue(s) en cours en arrière-plan
          </p>
          <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
            {activeGenerating.map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between gap-3 rounded-lg bg-white border border-teal-200 px-3 py-2"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 truncate">{p.title}</p>
                  <p className="text-xs text-teal-700 tabular-nums">Progression : {p.progressPercent}%</p>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenProject(p, 'editor')}
                  className="text-xs font-semibold text-teal-800 hover:underline shrink-0"
                >
                  Suivre →
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Filter Bar & Search */}
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-wrap gap-1.5 border-b border-slate-200 md:border-b-0 pb-2 md:pb-0">
          {(
            [
              { id: 'all', label: `Tous (${counts.all})` },
              { id: 'in_progress', label: `En cours (${counts.in_progress})` },
              { id: 'completed', label: `Terminés (${counts.completed})` },
              { id: 'interrupted', label: `Interrompus (${counts.interrupted})` },
              { id: 'failed', label: `Échoués (${counts.failed})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterTab(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                filterTab === tab.id
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <input
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="🔍 Rechercher un projet par titre ou catégorie..."
          className="w-full md:w-80 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none"
        />
      </div>

      {/* Projects Table / Cards */}
      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          ⏳ Chargement de votre espace Simplify Studio Documentaire...
        </div>
      ) : filteredProjects.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-10 text-center">
          <p className="text-3xl">📘</p>
          <h2 className="mt-2 text-base font-semibold text-slate-900">
            {projects.length === 0
              ? 'Aucun projet documentaire pour le moment'
              : 'Aucun projet ne correspond à ce filtre'}
          </h2>
          <p className="mt-1 text-sm text-slate-600 max-w-md mx-auto">
            Lancez un mémoire universitaire, une étude de faisabilité, un business plan, un plan de projet ou un rapport stratégique guidé de bout en bout.
          </p>
          <button
            type="button"
            onClick={onCreateNew}
            className="mt-4 px-4 py-2.5 rounded-xl bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 transition"
          >
            ➕ Créer mon premier projet
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredProjects.map((project) => {
            const st = STATUS_META[project.status] || STATUS_META.draft;
            const icon = project.metadataJson?.templateIcon || '📄';
            const updatedLabel = new Date(project.updatedAt).toLocaleDateString('fr-FR', {
              day: '2-digit',
              month: 'short',
              year: 'numeric',
            });

            return (
              <article
                key={project.id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 hover:border-slate-300 transition"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
                      <span>{icon}</span>
                      <span>{project.category}</span>
                    </div>
                    <div className={`flex items-center gap-1.5 text-xs font-semibold ${st.tone}`}>
                      <span className={`h-2 w-2 rounded-full ${st.dot}`} />
                      <span>{st.label}</span>
                    </div>
                  </div>

                  <h3 className="mt-2.5 text-base font-bold text-slate-900 leading-snug line-clamp-2">
                    {project.title}
                  </h3>
                  {project.subtitle && (
                    <p className="mt-1 text-xs text-slate-500 line-clamp-2">{project.subtitle}</p>
                  )}

                  <div className="mt-4 grid grid-cols-3 gap-2 border-t border-slate-100 pt-3 text-xs text-slate-600 tabular-nums">
                    <div>
                      <span className="block text-[11px] text-slate-400">Cible</span>
                      <span className="font-semibold text-slate-800">{project.targetPages} p.</span>
                    </div>
                    <div>
                      <span className="block text-[11px] text-slate-400">Rédigé</span>
                      <span className="font-semibold text-slate-800">
                        {project.wordCount.toLocaleString('fr-FR')} mots
                      </span>
                    </div>
                    <div>
                      <span className="block text-[11px] text-slate-400">Mode</span>
                      <span className="font-semibold text-slate-800 capitalize">{project.productionMode}</span>
                    </div>
                  </div>

                  {project.progressPercent > 0 && project.progressPercent < 100 && (
                    <div className="mt-3">
                      <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full bg-teal-600 transition-all"
                          style={{ width: `${project.progressPercent}%` }}
                        />
                      </div>
                    </div>
                  )}
                </div>

                <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                  <span className="text-[11px] text-slate-400">Modifié le {updatedLabel}</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onOpenProject(project, 'wizard')}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      title="Configurer formulaire, fichiers, recherche et plan"
                    >
                      ⚙️ Cadrage
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenProject(project, 'editor')}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-900 text-xs font-semibold text-white hover:bg-slate-800"
                    >
                      ✍️ Ouvrir
                    </button>
                    <button
                      type="button"
                      disabled={deletingId === project.id}
                      onClick={() => handleDelete(project)}
                      className="px-2 py-1.5 rounded-lg text-xs text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                      title="Supprimer ce projet"
                    >
                      🗑️
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};

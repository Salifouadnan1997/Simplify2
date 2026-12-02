/**
 * Simplify Studio Documentaire — Step 4: Editable Outline, Deterministic Calculations & Autonomous Launch
 */

import React, { useEffect, useState } from 'react';
import type {
  StudioAiProviderChoice,
  StudioOutlineNode,
  StudioProductionMode,
  StudioProject,
  StudioStatusPayload,
} from '../types/studioClientTypes';

interface OutlineAndLaunchStepProps {
  project: StudioProject;
  outline: StudioOutlineNode[];
  status: StudioStatusPayload | null;
  estimate: {
    estimatedCredits: number;
    estimatedSections: number;
    estimatedDurationMinutes: number;
    canProceed: boolean;
    blockingReason?: string;
  } | null;
  supportsCalculations: boolean;
  savingOutline: boolean;
  regeneratingOutline: boolean;
  runningCalculations: boolean;
  launching: boolean;
  onSaveOutline: (nodes: StudioOutlineNode[]) => Promise<void>;
  onRegenerateOutline: () => Promise<void>;
  onRunCalculations: () => Promise<void>;
  onUpdateSettings: (patch: {
    productionMode?: StudioProductionMode;
    aiProvider?: StudioAiProviderChoice;
    targetPages?: number;
  }) => Promise<void>;
  onLaunchGeneration: () => Promise<void>;
  onOpenEditorDirect: () => void;
}

export const OutlineAndLaunchStep: React.FC<OutlineAndLaunchStepProps> = ({
  project,
  outline,
  status,
  estimate,
  supportsCalculations,
  savingOutline,
  regeneratingOutline,
  runningCalculations,
  launching,
  onSaveOutline,
  onRegenerateOutline,
  onRunCalculations,
  onUpdateSettings,
  onLaunchGeneration,
  onOpenEditorDirect,
}) => {
  const [nodes, setNodes] = useState<StudioOutlineNode[]>(outline);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    setNodes(outline);
    setDirty(false);
  }, [outline]);

  const updateNode = (index: number, patch: Partial<StudioOutlineNode>) => {
    setNodes((prev) => prev.map((n, i) => (i === index ? { ...n, ...patch } : n)));
    setDirty(true);
  };

  const moveNode = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= nodes.length) return;
    const copy = [...nodes];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    setNodes(copy.map((n, i) => ({ ...n, orderIndex: i })));
    setDirty(true);
  };

  const removeNode = (index: number) => {
    if (nodes.length <= 2) return;
    setNodes((prev) => prev.filter((_, i) => i !== index).map((n, i) => ({ ...n, orderIndex: i })));
    setDirty(true);
  };

  const addNode = () => {
    const nextCode = String(nodes.length + 1);
    setNodes((prev) => [
      ...prev,
      {
        id: `tmp_${Date.now()}`,
        code: nextCode,
        title: 'Nouveau chapitre personnalisé',
        level: 1,
        objective: 'Analyser cet aspect spécifique du projet.',
        targetWords: 800,
        sectionType: 'chapter',
        orderIndex: prev.length,
      },
    ]);
    setDirty(true);
  };

  const handleSave = async () => {
    await onSaveOutline(nodes);
    setDirty(false);
  };

  const totalTargetWords = nodes.reduce((acc, n) => acc + (Number(n.targetWords) || 0), 0);
  const fin = project.calculationsJson?.financialModel;
  const pm = project.calculationsJson?.projectManagement;

  return (
    <div className="space-y-6">
      {/* Editable Outline */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              🗺️ Plan détaillé du document ({nodes.length} sections · ~{Math.ceil(totalTargetWords / 360)} pages)
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              Renommez, réorganisez, ajoutez ou supprimez librement les chapitres avant de lancer la génération automatique complète.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={regeneratingOutline}
              onClick={onRegenerateOutline}
              className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              {regeneratingOutline ? '⏳ Planification...' : '🔄 Régénérer le plan'}
            </button>
            <button
              type="button"
              onClick={addNode}
              className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              ➕ Ajouter une section
            </button>
            {dirty && (
              <button
                type="button"
                disabled={savingOutline}
                onClick={handleSave}
                className="px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
              >
                {savingOutline ? '⏳...' : '💾 Enregistrer le plan'}
              </button>
            )}
          </div>
        </div>

        <div className="space-y-2">
          {nodes.map((node, idx) => (
            <div
              key={node.id || idx}
              className={`rounded-xl border border-slate-200 bg-slate-50 p-3 flex flex-col gap-2 ${
                node.level > 1 ? 'sm:ml-6 bg-white' : ''
              }`}
            >
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={node.code}
                  onChange={(e) => updateNode(idx, { code: e.target.value })}
                  className="w-16 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-800 text-center tabular-nums"
                  title="Numéro / Code"
                />
                <input
                  type="text"
                  value={node.title}
                  onChange={(e) => updateNode(idx, { title: e.target.value })}
                  className="flex-1 min-w-[200px] rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-sm font-semibold text-slate-900"
                />
                <input
                  type="number"
                  min={200}
                  max={5000}
                  step={100}
                  value={node.targetWords}
                  onChange={(e) => updateNode(idx, { targetWords: Number(e.target.value) || 600 })}
                  className="w-24 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700 tabular-nums"
                  title="Mots cibles"
                />
                <span className="text-[11px] text-slate-500">mots</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => moveNode(idx, -1)}
                    disabled={idx === 0}
                    className="px-2 py-1 rounded border border-slate-200 bg-white text-xs hover:bg-slate-100 disabled:opacity-30"
                    title="Monter"
                  >
                    ⬆️
                  </button>
                  <button
                    type="button"
                    onClick={() => moveNode(idx, 1)}
                    disabled={idx === nodes.length - 1}
                    className="px-2 py-1 rounded border border-slate-200 bg-white text-xs hover:bg-slate-100 disabled:opacity-30"
                    title="Descendre"
                  >
                    ⬇️
                  </button>
                  <button
                    type="button"
                    onClick={() => removeNode(idx)}
                    disabled={nodes.length <= 2}
                    className="px-2 py-1 rounded border border-rose-200 bg-white text-xs text-rose-600 hover:bg-rose-50 disabled:opacity-30"
                    title="Supprimer"
                  >
                    🗑️
                  </button>
                </div>
              </div>
              <input
                type="text"
                value={node.objective}
                onChange={(e) => updateNode(idx, { objective: e.target.value })}
                placeholder="Objectif éditorial de cette section..."
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-600"
              />
            </div>
          ))}
        </div>
      </section>

      {/* Deterministic Calculations Preview */}
      {supportsCalculations && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-slate-900">🧮 Moteur de calculs déterministes</h3>
              <p className="text-xs text-slate-600 mt-0.5">
                Calcule de façon mathématiquement vérifiée vos projections financières (Prudent / Central / Optimiste), seuils de rentabilité, budgets, Gantt et risques.
              </p>
            </div>
            <button
              type="button"
              disabled={runningCalculations}
              onClick={onRunCalculations}
              className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-50 shrink-0"
            >
              {runningCalculations ? '⏳ Calcul en cours...' : '📐 Calculer / Actualiser les modèles'}
            </button>
          </div>

          {fin && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {fin.scenarios.map((s: any) => (
                <div key={s.name} className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs space-y-1 tabular-nums">
                  <p className="font-bold text-slate-900">Scénario {s.name}</p>
                  <p className="text-slate-600">CA cumulé : <strong>{Math.round(s.totalRevenue).toLocaleString('fr-FR')} {project.calculationsJson.currency}</strong></p>
                  <p className="text-slate-600">Résultat net : <strong>{Math.round(s.totalNetResult).toLocaleString('fr-FR')} {project.calculationsJson.currency}</strong></p>
                  <p className="text-slate-600">ROI : <strong>{s.roiPercent} %</strong> · Payback : <strong>{s.paybackMonths ? `${s.paybackMonths} mois` : 'N/A'}</strong></p>
                </div>
              ))}
            </div>
          )}

          {pm && !fin && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700">
              Budget ventilé : <strong>{Math.round(pm.totalBudget).toLocaleString('fr-FR')} {project.calculationsJson.currency}</strong> · {pm.milestones.length} phases Gantt · {pm.riskMatrix.length} risques évalués · {pm.kpis.length} KPIs.
            </div>
          )}
        </section>
      )}

      {/* Cost Estimation & Launch Console */}
      <section className="rounded-xl border border-teal-200 bg-teal-50/40 p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-bold text-slate-900">🚀 Lancement de la production complète et automatique</h3>
            <p className="text-xs text-slate-600 mt-1">
              L’orchestrateur exécute toutes les étapes de bout en bout (mémoire, recherche, calculs, rédaction chapitre par chapitre, bibliographie, annexes, contrôle qualité) avec sauvegarde persistante.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <select
              value={project.productionMode}
              onChange={(e) => onUpdateSettings({ productionMode: e.target.value as StudioProductionMode })}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800"
            >
              <option value="rapide">⚡ Mode Rapide</option>
              <option value="professionnel">🎯 Mode Professionnel</option>
              <option value="approfondi">🔬 Mode Approfondi</option>
            </select>
            <select
              value={project.aiProvider}
              onChange={(e) => onUpdateSettings({ aiProvider: e.target.value as StudioAiProviderChoice })}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800"
            >
              <option value="auto">🤖 IA Auto (OpenAI + Gemini)</option>
              <option value="openai">OpenAI (GPT)</option>
              <option value="gemini">Google Gemini</option>
            </select>
          </div>
        </div>

        {estimate && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-xl border border-slate-200 bg-white p-3.5 text-xs tabular-nums">
            <div>
              <span className="text-slate-500 block">Coût estimé</span>
              <span className="text-base font-bold text-slate-900">{estimate.estimatedCredits} crédits</span>
            </div>
            <div>
              <span className="text-slate-500 block">Sections planifiées</span>
              <span className="text-base font-bold text-slate-900">{estimate.estimatedSections}</span>
            </div>
            <div>
              <span className="text-slate-500 block">Durée estimée</span>
              <span className="text-base font-bold text-slate-900">~{estimate.estimatedDurationMinutes} min</span>
            </div>
            <div>
              <span className="text-slate-500 block">Fournisseurs prêts</span>
              <span className="text-sm font-bold text-teal-700">
                {status?.ai?.anyConfigured
                  ? status.ai.availableProviders.map((p) => (p === 'openai' ? 'OpenAI' : 'Gemini')).join(' + ')
                  : 'Non configurés'}
              </span>
            </div>
          </div>
        )}

        {estimate && !estimate.canProceed && estimate.blockingReason && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 font-medium">
            ⚠️ {estimate.blockingReason}
          </div>
        )}

        {status && !status.ai.anyConfigured && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
            ⚠️ Aucune clé serveur IA détectée ({status.ai.missingEnvVars.join(', ')}). La génération automatique ne peut pas démarrer sans clé API réelle. Vous pouvez toutefois ouvrir l’éditeur complet dès maintenant pour rédiger, vérifier et exporter.
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <button
            type="button"
            onClick={onOpenEditorDirect}
            className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            ✍️ Ouvrir directement l’éditeur Studio
          </button>

          <button
            type="button"
            disabled={launching || (estimate ? !estimate.canProceed : false) || (status ? !status.ai.anyConfigured : false)}
            onClick={async () => {
              if (dirty) await handleSave();
              await onLaunchGeneration();
            }}
            className="px-6 py-3 rounded-xl bg-teal-700 text-white text-sm font-bold hover:bg-teal-800 disabled:opacity-50 transition shadow-sm"
          >
            {launching ? '⏳ Initialisation du pipeline...' : '🚀 Générer le document complet'}
          </button>
        </div>
      </section>
    </div>
  );
};

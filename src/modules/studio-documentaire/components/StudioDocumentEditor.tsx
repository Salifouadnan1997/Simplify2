/**
 * Simplify Studio Documentaire — Independent 3-Panel Studio Document Editor
 *
 * Strictly separate from legacy `DocumentEditor.tsx`.
 * - Left Panel: Interactive chapter navigation, add/delete/reorder sections, word counts
 * - Center Panel: Clean Markdown editor + live formatted preview, auto-save, passage selection
 * - Right Panel: Tabbed Studio Toolbox:
 *     🤖 Assistant IA (Regenerate, Develop, Summarize, Reformulate, Proofread, References, Table, Targeted Edit)
 *     🛡️ Qualité (Run independent 9-check quality audit & view issues)
 *     🧮 Calculs (Financial scenarios, Budget, Gantt, SWOT/PESTEL)
 *     🕒 Versions (Snapshots & one-click restore)
 *     📥 Export (DOCX, PDF, XLSX, CSV with 4 visual styles)
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import type {
  StudioJob,
  StudioJobStep,
  StudioProject,
  StudioQualityReport,
  StudioSection,
  StudioSourceItem,
  StudioVersion,
  StudioVisualStyle,
} from '../types/studioClientTypes';
import { GenerationProgressBanner } from './GenerationProgressBanner';
import { StudioChartsPanel } from './StudioChartsPanel';
import { VersionDiffModal } from './VersionDiffModal';

interface StudioDocumentEditorProps {
  project: StudioProject;
  sections: StudioSection[];
  sources: StudioSourceItem[];
  versions: StudioVersion[];
  qualityReport: StudioQualityReport | null;
  activeJob: StudioJob | null;
  activeJobSteps: StudioJobStep[];
  onBackToDashboard: () => void;
  onOpenWizard: () => void;
  onSaveSection: (sectionId: string, patch: { title?: string; contentMarkdown?: string }) => Promise<void>;
  onCreateSection: (title: string) => Promise<void>;
  onDeleteSection: (sectionId: string) => Promise<void>;
  onRunSectionAiAction: (
    sectionId: string,
    action: 'regenerate' | 'develop' | 'summarize' | 'reformulate' | 'fix_quality' | 'add_references' | 'add_table' | 'targeted_edit',
    instruction?: string,
    selectedPassage?: string
  ) => Promise<void>;
  onRunQualityAudit: () => Promise<void>;
  onRunCalculations: () => Promise<void>;
  onCreateVersion: (label: string) => Promise<void>;
  onRestoreVersion: (versionId: string) => Promise<void>;
  onDownloadExport: (format: 'docx' | 'pdf' | 'xlsx' | 'csv', style: StudioVisualStyle) => Promise<void>;
  onResumeJob: (jobId: string) => Promise<void>;
  onCancelJob: (jobId: string) => Promise<void>;
}

export const StudioDocumentEditor: React.FC<StudioDocumentEditorProps> = ({
  project,
  sections: rawSections,
  sources,
  versions,
  qualityReport,
  activeJob,
  activeJobSteps,
  onBackToDashboard,
  onOpenWizard,
  onSaveSection,
  onCreateSection,
  onDeleteSection,
  onRunSectionAiAction,
  onRunQualityAudit,
  onRunCalculations,
  onCreateVersion,
  onRestoreVersion,
  onDownloadExport,
  onResumeJob,
  onCancelJob,
}) => {
  const sections = useMemo(
    () => (Array.isArray(rawSections) ? rawSections.filter((s): s is StudioSection => Boolean(s && s.id)) : []),
    [rawSections]
  );
  const [selectedSectionId, setSelectedSectionId] = useState<string>(sections[0]?.id || '');
  const [viewMode, setViewMode] = useState<'edit' | 'preview' | 'document'>('edit');
  const [rightTab, setRightTab] = useState<'ai' | 'quality' | 'calc' | 'versions' | 'export'>('ai');
  const [draftTitle, setDraftTitle] = useState('');
  const [draftContent, setDraftContent] = useState('');
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'dirty'>('saved');
  const [newSectionTitle, setNewSectionTitle] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [customInstruction, setCustomInstruction] = useState('');
  const [selectedPassage, setSelectedPassage] = useState('');
  const [qualityBusy, setQualityBusy] = useState(false);
  const [exportStyle, setExportStyle] = useState<StudioVisualStyle>(project.visualStyle || 'professionnel');
  const [exportBusy, setExportBusy] = useState<string | null>(null);
  const [versionLabel, setVersionLabel] = useState('');
  const [showTocMobile, setShowTocMobile] = useState(false);
  const [diffVersionId, setDiffVersionId] = useState<string | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const activeSection = useMemo(
    () => sections.find((s) => s?.id === selectedSectionId) || sections[0] || null,
    [sections, selectedSectionId]
  );

  useEffect(() => {
    if (activeSection) {
      setSelectedSectionId(activeSection.id);
      setDraftTitle(activeSection.title);
      setDraftContent(activeSection.contentMarkdown);
      setSaveState('saved');
    }
  }, [activeSection?.id, activeSection?.updatedAt]);

  const scheduleAutoSave = (secId: string, nextTitle: string, nextContent: string) => {
    setSaveState('dirty');
    if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    autoSaveTimerRef.current = setTimeout(async () => {
      setSaveState('saving');
      try {
        await onSaveSection(secId, { title: nextTitle, contentMarkdown: nextContent });
        setSaveState('saved');
      } catch {
        setSaveState('dirty');
      }
    }, 1100);
  };

  const handleManualSave = async () => {
    if (!activeSection) return;
    if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    setSaveState('saving');
    try {
      await onSaveSection(activeSection.id, { title: draftTitle, contentMarkdown: draftContent });
      setSaveState('saved');
    } catch {
      setSaveState('dirty');
    }
  };

  const captureSelectedText = () => {
    const el = textareaRef.current;
    if (!el) return;
    const sel = el.value.slice(el.selectionStart, el.selectionEnd).trim();
    if (sel.length >= 10) setSelectedPassage(sel);
  };

  const triggerAiAction = async (
    action: 'regenerate' | 'develop' | 'summarize' | 'reformulate' | 'fix_quality' | 'add_references' | 'add_table' | 'targeted_edit'
  ) => {
    if (!activeSection) return;
    setAiBusy(true);
    try {
      await onRunSectionAiAction(
        activeSection.id,
        action,
        action === 'targeted_edit' ? customInstruction : undefined,
        action === 'targeted_edit' ? selectedPassage : undefined
      );
      if (action === 'targeted_edit') {
        setCustomInstruction('');
        setSelectedPassage('');
      }
    } finally {
      setAiBusy(false);
    }
  };

  const handleExport = async (format: 'docx' | 'pdf' | 'xlsx' | 'csv') => {
    setExportBusy(format);
    try {
      await onDownloadExport(format, exportStyle);
    } finally {
      setExportBusy(null);
    }
  };

  const totalWords = sections.reduce((acc, s) => acc + s.wordCount, 0);
  const estimatedPages = Math.max(1, Math.ceil(totalWords / 360));

  const sectionPageMap = useMemo(() => {
    const map = new Map<string, number>();
    let pageCursor = 3; // Page 1: Cover, Page 2: TOC, Page 3+: Body
    sections.forEach((sec, idx) => {
      if (idx > 0 && sec.level === 1) pageCursor += 1;
      map.set(sec.id, pageCursor);
      pageCursor += Math.max(0, Math.ceil(sec.wordCount / 360) - 1);
    });
    return map;
  }, [sections]);

  return (
    <div className="space-y-4">
      {/* Top Studio Editor Bar */}
      <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBackToDashboard}
            className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 shrink-0"
          >
            ← Projets
          </button>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-slate-900 truncate">{project.title}</h2>
            <p className="text-[11px] text-slate-500 tabular-nums">
              {sections.length} sections · {totalWords.toLocaleString('fr-FR')} mots (~{estimatedPages} p. / cible {project.targetPages} p.) · {sources.length} source(s)
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500">
            {saveState === 'saving' && '⏳ Sauvegarde...'}
            {saveState === 'saved' && '✅ Enregistré'}
            {saveState === 'dirty' && '✏️ Modifications non enregistrées'}
          </span>
          <button
            type="button"
            onClick={() => setShowTocMobile((v) => !v)}
            className="lg:hidden px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700"
          >
            📑 Sommaire
          </button>
          <button
            type="button"
            onClick={onOpenWizard}
            className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            ⚙️ Cadrage & Sources
          </button>
          <button
            type="button"
            onClick={handleManualSave}
            className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
          >
            💾 Sauvegarder
          </button>
        </div>
      </div>

      {/* Persistent Job Tracker */}
      <GenerationProgressBanner
        job={activeJob}
        steps={activeJobSteps}
        onResume={onResumeJob}
        onCancel={onCancelJob}
      />

      {/* 3-Column Studio Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* LEFT PANEL: Chapter Navigation */}
        <aside
          className={`lg:col-span-3 rounded-xl border border-slate-200 bg-white p-3.5 space-y-3 ${
            showTocMobile ? 'block' : 'hidden lg:block'
          }`}
        >
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">📑 Table des matières</h3>
            <span className="text-[11px] text-slate-400 tabular-nums">{sections.length}</span>
          </div>

          <div className="space-y-1 max-h-[520px] overflow-y-auto pr-1">
            {sections.map((sec) => {
              const isActive = activeSection?.id === sec.id;
              const secPage = sectionPageMap.get(sec.id) || 3;
              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => {
                    setSelectedSectionId(sec.id);
                    setShowTocMobile(false);
                    if (viewMode === 'document') {
                      const el = document.getElementById(`studio-doc-sec-${sec.id}`);
                      el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }
                  }}
                  className={`w-full text-left rounded-lg px-2.5 py-2 transition ${
                    sec.level > 1 ? 'pl-5' : ''
                  } ${
                    isActive
                      ? 'bg-teal-700 text-white'
                      : 'hover:bg-slate-100 text-slate-800'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold truncate">
                      {sec.status === 'generating' ? '⏳ ' : ''}
                      {sec.code ? `${sec.code}. ` : ''}{sec.title}
                    </span>
                    <span className={`text-[10px] tabular-nums shrink-0 ${isActive ? 'text-teal-100' : 'text-slate-400'}`}>
                      p.{secPage} · {sec.wordCount} m.
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Add New Section */}
          <div className="border-t border-slate-100 pt-3 space-y-2">
            <input
              type="text"
              value={newSectionTitle}
              onChange={(e) => setNewSectionTitle(e.target.value)}
              placeholder="Titre d’un nouveau chapitre..."
              className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900"
            />
            <button
              type="button"
              onClick={async () => {
                if (!newSectionTitle.trim()) return;
                await onCreateSection(newSectionTitle.trim());
                setNewSectionTitle('');
              }}
              className="w-full py-1.5 rounded-lg border border-slate-300 bg-slate-50 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              ➕ Ajouter cette section
            </button>
          </div>
        </aside>

        {/* CENTER PANEL: Clean Document Editor & Formatted Preview */}
        <main className="lg:col-span-6 rounded-xl border border-slate-200 bg-white overflow-hidden">
          {activeSection ? (
            <>
              <div className="border-b border-slate-200 bg-slate-50 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                  <span className="text-xs font-bold text-teal-700">{activeSection.code}</span>
                  <input
                    type="text"
                    value={draftTitle}
                    onChange={(e) => {
                      setDraftTitle(e.target.value);
                      scheduleAutoSave(activeSection.id, e.target.value, draftContent);
                    }}
                    className="flex-1 bg-transparent text-sm font-bold text-slate-900 focus:outline-none border-b border-transparent focus:border-teal-600"
                  />
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setViewMode('edit')}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold ${
                      viewMode === 'edit' ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600'
                    }`}
                  >
                    ✏️ Éditer
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('preview')}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold ${
                      viewMode === 'preview' ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600'
                    }`}
                  >
                    👁️ Aperçu
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('document')}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold ${
                      viewMode === 'document' ? 'bg-teal-700 text-white' : 'bg-white border border-slate-200 text-slate-600'
                    }`}
                  >
                    📖 Document
                  </button>
                  {sections.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onDeleteSection(activeSection.id)}
                      className="px-2 py-1 rounded-lg text-xs text-rose-600 hover:bg-rose-50"
                      title="Supprimer cette section"
                    >
                      🗑️
                    </button>
                  )}
                </div>
              </div>

              {activeSection.objective && viewMode !== 'document' && (
                <div className="border-b border-slate-100 bg-teal-50/40 px-4 py-2 text-xs text-slate-600">
                  🎯 <strong>Objectif :</strong> {activeSection.objective}
                </div>
              )}

              {viewMode === 'edit' ? (
                <textarea
                  ref={textareaRef}
                  value={draftContent}
                  onSelect={captureSelectedText}
                  onChange={(e) => {
                    setDraftContent(e.target.value);
                    scheduleAutoSave(activeSection.id, draftTitle, e.target.value);
                  }}
                  placeholder="Rédigez directement cette section en Markdown (titres ###, listes, tableaux) ou lancez la génération IA..."
                  className="w-full min-h-[540px] p-5 text-sm leading-relaxed text-slate-800 font-sans focus:outline-none resize-y"
                />
              ) : viewMode === 'preview' ? (
                <div className="min-h-[540px] p-6 prose prose-sm prose-slate max-w-none overflow-x-auto">
                  {draftContent.trim() ? (
                    <ReactMarkdown>{draftContent}</ReactMarkdown>
                  ) : (
                    <p className="text-slate-400 italic">Cette section est actuellement vide.</p>
                  )}
                </div>
              ) : (
                <div className="min-h-[540px] max-h-[680px] overflow-y-auto p-6 space-y-6 bg-slate-50/50">
                  {/* Paginated Clickable Table of Contents */}
                  <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                    <div className="border-b border-slate-100 pb-3">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-teal-700">{project.category}</p>
                      <h3 className="text-lg font-bold text-slate-900 mt-0.5">{project.title}</h3>
                      {project.subtitle && <p className="text-xs text-slate-500 mt-0.5">{project.subtitle}</p>}
                    </div>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      📑 Table des matières paginée (cliquable)
                    </h4>
                    <div className="divide-y divide-slate-100">
                      {sections.map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => {
                            setSelectedSectionId(s.id);
                            const el = document.getElementById(`studio-doc-sec-${s.id}`);
                            el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                          }}
                          className={`w-full py-1.5 flex items-baseline justify-between gap-2 text-left hover:text-teal-700 transition ${
                            s.level > 1 ? 'pl-4 text-xs text-slate-600' : 'text-xs font-bold text-slate-900'
                          }`}
                        >
                          <span className="truncate">{s.code ? `${s.code}. ` : ''}{s.title}</span>
                          <span className="flex-1 border-b border-dotted border-slate-300 mx-1" />
                          <span className="tabular-nums text-slate-500 shrink-0">p. {sectionPageMap.get(s.id) || 3}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Interactive Charts Summary */}
                  {project.calculationsJson && (
                    <div className="rounded-xl border border-slate-200 bg-white p-5">
                      <StudioChartsPanel calculations={project.calculationsJson} />
                    </div>
                  )}

                  {/* Full Formatted Document Chapters */}
                  {sections.map((s) => (
                    <article
                      key={s.id}
                      id={`studio-doc-sec-${s.id}`}
                      className="rounded-xl border border-slate-200 bg-white p-5 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
                        <h3 className="text-sm font-bold text-slate-900">
                          {s.code ? `${s.code}. ` : ''}{s.title}
                        </h3>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedSectionId(s.id);
                            setViewMode('edit');
                          }}
                          className="text-[11px] font-semibold text-teal-700 hover:underline shrink-0"
                        >
                          ✏️ Modifier
                        </button>
                      </div>
                      <div className="prose prose-sm prose-slate max-w-none overflow-x-auto">
                        {s.contentMarkdown.trim() ? (
                          <ReactMarkdown>{s.contentMarkdown}</ReactMarkdown>
                        ) : (
                          <p className="text-slate-400 italic text-xs">Chapitre non rédigé.</p>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </>
          ) : (
            <div className="p-10 text-center text-sm text-slate-500">
              Sélectionnez ou ajoutez une section pour commencer.
            </div>
          )}
        </main>

        {/* RIGHT PANEL: AI Assistant, Quality Control, Calculations, Versions & Exports */}
        <aside className="lg:col-span-3 rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="grid grid-cols-5 border-b border-slate-200 bg-slate-50 text-[11px] font-semibold">
            {(
              [
                { id: 'ai', label: '🤖 IA' },
                { id: 'quality', label: '🛡️ Qual.' },
                { id: 'calc', label: '🧮 Calc.' },
                { id: 'versions', label: '🕒 Ver.' },
                { id: 'export', label: '📥 Exp.' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setRightTab(t.id)}
                className={`py-2.5 text-center transition ${
                  rightTab === t.id
                    ? 'bg-white text-teal-800 border-b-2 border-teal-700'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="p-4 space-y-4 max-h-[600px] overflow-y-auto">
            {/* TAB 1: AI ASSISTANT */}
            {rightTab === 'ai' && (
              <div className="space-y-3">
                <p className="text-xs font-bold text-slate-900">
                  🤖 Actions ciblées sur « {activeSection?.code || ''} »
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: 'regenerate', label: '🔄 Régénérer' },
                      { id: 'develop', label: '📈 Développer' },
                      { id: 'summarize', label: '✂️ Résumer' },
                      { id: 'reformulate', label: '✨ Reformuler' },
                      { id: 'fix_quality', label: '🧹 Corriger' },
                      { id: 'add_references', label: '📚 Citer sources' },
                      { id: 'add_table', label: '📊 + Tableau' },
                    ] as const
                  ).map((btn) => (
                    <button
                      key={btn.id}
                      type="button"
                      disabled={aiBusy || !activeSection}
                      onClick={() => triggerAiAction(btn.id)}
                      className="px-2.5 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs font-medium text-slate-800 hover:bg-teal-50 hover:border-teal-300 disabled:opacity-50 text-left"
                    >
                      {btn.label}
                    </button>
                  ))}
                </div>

                <div className="border-t border-slate-100 pt-3 space-y-2">
                  <label className="block text-xs font-semibold text-slate-700">
                    🎯 Instruction sur mesure {selectedPassage ? '(passage sélectionné capturé)' : ''}
                  </label>
                  {selectedPassage && (
                    <p className="text-[11px] text-teal-800 bg-teal-50 border border-teal-200 rounded-lg p-2 line-clamp-3">
                      « {selectedPassage} »
                    </p>
                  )}
                  <textarea
                    rows={3}
                    value={customInstruction}
                    onChange={(e) => setCustomInstruction(e.target.value)}
                    placeholder="Ex. Renforcer l’argumentation réglementaire ou ajouter un exemple concret..."
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs text-slate-900"
                  />
                  <button
                    type="button"
                    disabled={aiBusy || !activeSection || !customInstruction.trim()}
                    onClick={() => triggerAiAction('targeted_edit')}
                    className="w-full py-2 rounded-lg bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 disabled:opacity-50"
                  >
                    {aiBusy ? '⏳ Traitement IA en cours...' : 'Appliquer la retouche IA'}
                  </button>
                </div>
              </div>
            )}

            {/* TAB 2: QUALITY CONTROL */}
            {rightTab === 'quality' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold text-slate-900">🛡️ Contrôle qualité</p>
                  <button
                    type="button"
                    disabled={qualityBusy}
                    onClick={async () => {
                      setQualityBusy(true);
                      try {
                        await onRunQualityAudit();
                      } finally {
                        setQualityBusy(false);
                      }
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-900 text-white text-[11px] font-semibold hover:bg-slate-800 disabled:opacity-50"
                  >
                    {qualityBusy ? '⏳...' : '🔍 Vérifier'}
                  </button>
                </div>

                {!qualityReport ? (
                  <p className="text-xs text-slate-500">
                    Lancez un audit qualité complet pour vérifier structure, répétitions, tableaux, calculs financiers et bibliographie.
                  </p>
                ) : (
                  <div className="space-y-3">
                    <div
                      className={`rounded-xl border p-3 text-xs ${
                        qualityReport.verifiedStatus === 'verified'
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                          : qualityReport.verifiedStatus === 'needs_review'
                            ? 'border-amber-200 bg-amber-50 text-amber-900'
                            : 'border-rose-200 bg-rose-50 text-rose-900'
                      }`}
                    >
                      <p className="font-bold tabular-nums">Score : {qualityReport.overallScore} / 100</p>
                      <p className="mt-1">{qualityReport.summaryText}</p>
                    </div>

                    <div className="space-y-1.5">
                      {qualityReport.checksExecutedJson.map((c) => (
                        <div key={c.key} className="rounded-lg border border-slate-200 p-2 text-[11px]">
                          <p className="font-semibold text-slate-800">
                            {c.passed ? '✅ ' : '⚠️ '}{c.label}
                          </p>
                          <p className="text-slate-500 mt-0.5">{c.details}</p>
                        </div>
                      ))}
                    </div>

                    {qualityReport.issuesJson.length > 0 && (
                      <div className="space-y-1.5 border-t border-slate-100 pt-2">
                        <p className="text-xs font-bold text-slate-800">Points d’amélioration ({qualityReport.issuesJson.length})</p>
                        {qualityReport.issuesJson.map((iss) => (
                          <div key={iss.id} className="rounded-lg border border-amber-200 bg-amber-50/50 p-2 text-[11px]">
                            <p className="font-semibold text-slate-900">{iss.title}</p>
                            <p className="text-slate-600 mt-0.5">{iss.description}</p>
                            <p className="text-teal-800 mt-0.5">💡 {iss.suggestion}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* TAB 3: DETERMINISTIC CALCULATIONS */}
            {rightTab === 'calc' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold text-slate-900">🧮 Modèles chiffrés</p>
                  <button
                    type="button"
                    onClick={onRunCalculations}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-900 text-white text-[11px] font-semibold hover:bg-slate-800"
                  >
                    🔄 Recalculer
                  </button>
                </div>

                {!project.calculationsJson ? (
                  <p className="text-xs text-slate-500">
                    Aucun calcul exécuté pour ce projet. Cliquez sur « Recalculer » pour générer les tableaux et graphiques déterministes.
                  </p>
                ) : (
                  <div className="space-y-3 text-xs">
                    <StudioChartsPanel calculations={project.calculationsJson} compact />
                    {project.calculationsJson.financialModel && (
                      <div className="space-y-2">
                        <p className="font-semibold text-slate-800">
                          Détail des scénarios ({project.calculationsJson.currency})
                        </p>
                        {project.calculationsJson.financialModel.scenarios.map((s: any) => (
                          <div key={s.name} className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 tabular-nums">
                            <p className="font-bold text-slate-900">{s.name}</p>
                            <p className="text-slate-600">CA : {Math.round(s.totalRevenue).toLocaleString('fr-FR')}</p>
                            <p className="text-slate-600">Net : {Math.round(s.totalNetResult).toLocaleString('fr-FR')}</p>
                            <p className="text-slate-600">ROI : {s.roiPercent}%</p>
                          </div>
                        ))}
                      </div>
                    )}
                    {project.calculationsJson.projectManagement && (
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                        <p className="font-bold text-slate-900">Budget & Jalons</p>
                        <p className="text-slate-600 mt-1">
                          Total : {Math.round(project.calculationsJson.projectManagement.totalBudget).toLocaleString('fr-FR')} {project.calculationsJson.currency}
                        </p>
                        <p className="text-slate-600">
                          {project.calculationsJson.projectManagement.milestones.length} phases Gantt · {project.calculationsJson.projectManagement.riskMatrix.length} risques
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* TAB 4: VERSIONS & RESTORE */}
            {rightTab === 'versions' && (
              <div className="space-y-3">
                <p className="text-xs font-bold text-slate-900">🕒 Historique des versions</p>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={versionLabel}
                    onChange={(e) => setVersionLabel(e.target.value)}
                    placeholder="Nom du point de sauvegarde..."
                    className="flex-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      await onCreateVersion(versionLabel.trim() || 'Sauvegarde manuelle');
                      setVersionLabel('');
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold"
                  >
                    💾
                  </button>
                </div>

                {versions.length === 0 ? (
                  <p className="text-xs text-slate-500">Aucune version archivée pour l’instant.</p>
                ) : (
                  <div className="space-y-2">
                    {versions.map((v) => (
                      <div key={v.id} className="rounded-lg border border-slate-200 p-2.5 text-xs space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-slate-900">v{v.versionNumber} · {v.label}</span>
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-slate-500 gap-2">
                          <span>{v.wordCount} mots · {new Date(v.createdAt).toLocaleDateString('fr-FR')}</span>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => setDiffVersionId(v.id)}
                              className="font-semibold text-slate-700 hover:underline"
                            >
                              🔍 Diff
                            </button>
                            <button
                              type="button"
                              onClick={() => onRestoreVersion(v.id)}
                              className="font-semibold text-teal-700 hover:underline"
                            >
                              ↩️ Restaurer
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* TAB 5: MULTI-FORMAT EXPORT */}
            {rightTab === 'export' && (
              <div className="space-y-3">
                <p className="text-xs font-bold text-slate-900">📥 Exporter le document complet</p>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Style visuel de mise en page
                  </label>
                  <select
                    value={exportStyle}
                    onChange={(e) => setExportStyle(e.target.value as StudioVisualStyle)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold text-slate-800"
                  >
                    <option value="professionnel">🎯 Professionnel (Teal / Slate)</option>
                    <option value="academique">🎓 Académique (Serif / Bleu sobre)</option>
                    <option value="institutionnel">🏛️ Institutionnel (Marine / Or)</option>
                    <option value="minimaliste">⚪ Minimaliste (Noir & Gris net)</option>
                  </select>
                </div>

                <div className="space-y-2 pt-1">
                  <button
                    type="button"
                    disabled={exportBusy !== null}
                    onClick={() => handleExport('docx')}
                    className="w-full py-2.5 px-3 rounded-xl bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 disabled:opacity-50 text-left flex items-center justify-between"
                  >
                    <span>📘 Télécharger Word (.docx)</span>
                    <span>{exportBusy === 'docx' ? '⏳' : '↓'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={exportBusy !== null}
                    onClick={() => handleExport('pdf')}
                    className="w-full py-2.5 px-3 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-50 text-left flex items-center justify-between"
                  >
                    <span>📕 Télécharger PDF mis en page (.pdf)</span>
                    <span>{exportBusy === 'pdf' ? '⏳' : '↓'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={exportBusy !== null}
                    onClick={() => handleExport('xlsx')}
                    className="w-full py-2.5 px-3 rounded-xl border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 disabled:opacity-50 text-left flex items-center justify-between"
                  >
                    <span>📗 Tableaux & Finances Excel (.xlsx)</span>
                    <span>{exportBusy === 'xlsx' ? '⏳' : '↓'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={exportBusy !== null}
                    onClick={() => handleExport('csv')}
                    className="w-full py-2.5 px-3 rounded-xl border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 disabled:opacity-50 text-left flex items-center justify-between"
                  >
                    <span>📄 Données tabulaires (.csv)</span>
                    <span>{exportBusy === 'csv' ? '⏳' : '↓'}</span>
                  </button>
                </div>

                <p className="text-[11px] text-slate-500">
                  Chaque export inclut page de garde, table des matières, numérotation des pages, tableaux structurés, bibliographie et annexes vérifiés avant téléchargement.
                </p>
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Side-by-Side Version Diff Modal */}
      {diffVersionId && (
        <VersionDiffModal
          versions={versions}
          currentSections={sections}
          initialVersionId={diffVersionId}
          onClose={() => setDiffVersionId(null)}
          onRestoreVersion={onRestoreVersion}
        />
      )}
    </div>
  );
};

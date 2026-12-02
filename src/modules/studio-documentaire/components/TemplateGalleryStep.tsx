/**
 * Simplify Studio Documentaire — Step 1: Template Selection & Project Initialization
 * Covers all 9 categories + Production Modes (Rapide / Professionnel / Approfondi).
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import type {
  StudioAiProviderChoice,
  StudioBibliographyStyle,
  StudioProductionMode,
  StudioTemplate,
  StudioVisualStyle,
} from '../types/studioClientTypes';

interface TemplateGalleryStepProps {
  templates: StudioTemplate[];
  loadingTemplates?: boolean;
  templatesError?: string | null;
  onReloadTemplates?: () => void;
  maxTargetPages: number;
  creating: boolean;
  onCancel: () => void;
  onCreateProject: (payload: {
    title: string;
    subtitle: string;
    templateId: string;
    language: string;
    targetPages: number;
    productionMode: StudioProductionMode;
    aiProvider: StudioAiProviderChoice;
    bibliographyStyle: StudioBibliographyStyle;
    visualStyle: StudioVisualStyle;
    webResearchEnabled: boolean;
  }) => Promise<void>;
}

const MODE_CARDS: Array<{
  id: StudioProductionMode;
  emoji: string;
  label: string;
  summary: string;
  depth: string;
}> = [
  {
    id: 'rapide',
    emoji: '⚡',
    label: 'Rapide',
    summary: 'Production accélérée, structure nette et coût en crédits optimisé.',
    depth: 'Idéal pour un premier dossier complet',
  },
  {
    id: 'professionnel',
    emoji: '🎯',
    label: 'Professionnel',
    summary: 'Équilibre optimal : rédaction approfondie, sources vérifiées et contrôle qualité complet.',
    depth: 'Recommandé pour mémoires, business plans et rapports',
  },
  {
    id: 'approfondi',
    emoji: '🔬',
    label: 'Approfondi',
    summary: 'Analyse exhaustive, modèles avancés, recherche enrichie et nuances de haut niveau.',
    depth: 'Conçu pour thèses, études bancables et dossiers 50–150 pages',
  },
];

export const TemplateGalleryStep: React.FC<TemplateGalleryStepProps> = ({
  templates,
  loadingTemplates = false,
  templatesError = null,
  onReloadTemplates,
  maxTargetPages,
  creating,
  onCancel,
  onCreateProject,
}) => {
  const categories = useMemo(
    () => ['Toutes', ...Array.from(new Set(templates.map((t) => t.category)))],
    [templates]
  );

  const [selectedCategory, setSelectedCategory] = useState('Toutes');
  // Canonical ID state prevents stale object references and stays synchronized with async template loading
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(() => templates[0]?.id || '');
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [language, setLanguage] = useState('fr');
  const [targetPages, setTargetPages] = useState(
    Math.min(templates[0]?.defaultPages || 25, maxTargetPages)
  );
  const [productionMode, setProductionMode] = useState<StudioProductionMode>('professionnel');
  const [aiProvider, setAiProvider] = useState<StudioAiProviderChoice>('auto');
  const [bibliographyStyle, setBibliographyStyle] = useState<StudioBibliographyStyle>(
    templates[0]?.defaultBibliographyStyle || 'APA'
  );
  const [visualStyle, setVisualStyle] = useState<StudioVisualStyle>(
    templates[0]?.defaultVisualStyle || 'professionnel'
  );
  const [webResearchEnabled, setWebResearchEnabled] = useState<boolean>(
    templates[0]?.recommendedWebResearch ?? true
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [errorField, setErrorField] = useState<'templateId' | 'title' | null>(null);

  // Track manually adjusted settings so selecting/syncing a template never overwrites user choices unexpectedly
  const manualOverridesRef = useRef({
    targetPages: false,
    bibliographyStyle: false,
    visualStyle: false,
    webResearchEnabled: false,
  });

  const userClearedTemplateRef = useRef(false);
  const templateSelectRef = useRef<HTMLSelectElement | null>(null);
  const titleInputRef = useRef<HTMLInputElement | null>(null);

  // Resolve the currently selected template canonically by id or slug
  const selectedTemplate = useMemo(
    () =>
      templates.find((t) => t.id === selectedTemplateId || t.slug === selectedTemplateId) || null,
    [templates, selectedTemplateId]
  );

  // Synchronize default selection as soon as async templates finish loading (fixes race condition on initial mount)
  useEffect(() => {
    if (templates.length === 0) return;

    if (!selectedTemplateId && userClearedTemplateRef.current) {
      return;
    }

    const existingMatch = templates.find(
      (t) => t.id === selectedTemplateId || t.slug === selectedTemplateId
    );
    if (existingMatch) {
      if (existingMatch.id !== selectedTemplateId) {
        setSelectedTemplateId(existingMatch.id);
      }
      return;
    }

    const first = templates[0];
    setSelectedTemplateId(first.id);
    if (!manualOverridesRef.current.targetPages) {
      setTargetPages(Math.min(first.defaultPages || 25, maxTargetPages));
    }
    if (!manualOverridesRef.current.bibliographyStyle && first.defaultBibliographyStyle) {
      setBibliographyStyle(first.defaultBibliographyStyle);
    }
    if (!manualOverridesRef.current.visualStyle && first.defaultVisualStyle) {
      setVisualStyle(first.defaultVisualStyle);
    }
    if (!manualOverridesRef.current.webResearchEnabled) {
      setWebResearchEnabled(first.recommendedWebResearch ?? true);
    }
    if (errorField === 'templateId') {
      setFormError(null);
      setErrorField(null);
    }
  }, [templates, selectedTemplateId, maxTargetPages, errorField]);

  const visibleTemplates = useMemo(() => {
    if (selectedCategory === 'Toutes') return templates;
    return templates.filter((t) => t.category === selectedCategory);
  }, [templates, selectedCategory]);

  const handleSelectTemplate = (tpl: StudioTemplate) => {
    userClearedTemplateRef.current = false;
    setSelectedTemplateId(tpl.id);
    if (!manualOverridesRef.current.targetPages) {
      setTargetPages(Math.min(tpl.defaultPages, maxTargetPages));
    }
    if (!manualOverridesRef.current.bibliographyStyle) {
      setBibliographyStyle(tpl.defaultBibliographyStyle);
    }
    if (!manualOverridesRef.current.visualStyle) {
      setVisualStyle(tpl.defaultVisualStyle);
    }
    if (!manualOverridesRef.current.webResearchEnabled) {
      setWebResearchEnabled(tpl.recommendedWebResearch);
    }
    if (errorField === 'templateId') {
      setFormError(null);
      setErrorField(null);
    }
  };

  const handleTemplateDropdownChange = (nextId: string) => {
    if (!nextId) {
      userClearedTemplateRef.current = true;
      setSelectedTemplateId('');
      return;
    }
    userClearedTemplateRef.current = false;
    const found = templates.find((t) => t.id === nextId || t.slug === nextId);
    if (found) {
      handleSelectTemplate(found);
    } else {
      setSelectedTemplateId(nextId);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setErrorField(null);

    if (!selectedTemplate || !selectedTemplate.id) {
      setFormError('Veuillez sélectionner un type de document.');
      setErrorField('templateId');
      templateSelectRef.current?.focus();
      templateSelectRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    if (title.trim().length < 3) {
      setFormError('Veuillez indiquer un titre de projet (minimum 3 caractères).');
      setErrorField('title');
      titleInputRef.current?.focus();
      titleInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    await onCreateProject({
      title: title.trim(),
      subtitle: subtitle.trim(),
      templateId: selectedTemplate.id,
      language,
      targetPages: Math.min(Math.max(5, targetPages), maxTargetPages),
      productionMode,
      aiProvider,
      bibliographyStyle,
      visualStyle,
      webResearchEnabled,
    });
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-5 sm:space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-teal-700">
            Étape 1 / 4 · Nouveau projet
          </p>
          <h2 className="mt-1 text-lg sm:text-xl font-bold text-slate-900">
            Choisissez le type de document et les paramètres
          </h2>
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 self-start"
        >
          ← Retour au tableau de bord
        </button>
      </div>

      {/* Loading / Empty State for Document Types */}
      {loadingTemplates && templates.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-center space-y-2">
          <p className="text-sm font-semibold text-slate-700">
            ⏳ Chargement des types de documents...
          </p>
          <p className="text-xs text-slate-500">
            Préparation du catalogue de modèles Simplify Studio Documentaire.
          </p>
        </div>
      ) : templates.length === 0 ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="space-y-1">
            <p className="text-sm font-bold text-amber-900">
              ⚠️ Impossible de charger la liste des types de documents
            </p>
            <p className="text-xs text-amber-800">
              {templatesError || 'Vérifiez votre connexion puis rechargez les modèles disponibles.'}
            </p>
          </div>
          {onReloadTemplates && (
            <button
              type="button"
              onClick={onReloadTemplates}
              className="px-4 py-2 rounded-xl bg-amber-800 text-white text-xs font-semibold hover:bg-amber-900 shrink-0"
            >
              🔄 Recharger les modèles
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Category Filter */}
          <div className="flex flex-wrap gap-1.5">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                  selectedCategory === cat
                    ? 'bg-teal-700 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {/* Template Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {visibleTemplates.map((tpl) => {
              const isSelected = selectedTemplate?.id === tpl.id;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  data-template-card={tpl.id}
                  aria-pressed={isSelected}
                  onClick={() => handleSelectTemplate(tpl)}
                  className={`text-left rounded-xl border p-3.5 sm:p-4 transition ${
                    isSelected
                      ? 'border-teal-700 bg-teal-50/60 ring-2 ring-teal-700/80 shadow-xs'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xl">{tpl.iconEmoji}</span>
                    <div className="flex items-center gap-1.5">
                      {isSelected && (
                        <span className="text-[11px] font-bold text-teal-800">✓ Sélectionné</span>
                      )}
                      <span className="text-[11px] font-medium text-slate-500">{tpl.category}</span>
                    </div>
                  </div>
                  <h3 className="mt-2 text-sm font-bold text-slate-900">{tpl.name}</h3>
                  <p className="mt-1 text-xs text-slate-600 leading-relaxed line-clamp-3">
                    {tpl.shortDescription}
                  </p>
                  <div className="mt-3 flex items-center justify-between text-[11px] text-slate-500 tabular-nums">
                    <span>{tpl.defaultPages} p. conseillées</span>
                    <span>
                      {tpl.supportsCalculations ? '🧮 Calculs inclus' : '📑 Rédaction avancée'}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </>
      )}

      {/* Configuration Panel */}
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 sm:p-5 space-y-5">
        {/* Synchronized Document Type Selector — Always visible & editable directly inside the config block */}
        <div>
          <label
            htmlFor="studio-document-type-select"
            className="block text-xs font-semibold text-slate-700 mb-1.5"
          >
            Type de document sélectionné *
          </label>
          <select
            id="studio-document-type-select"
            ref={templateSelectRef}
            name="templateId"
            value={selectedTemplate?.id || ''}
            onChange={(e) => handleTemplateDropdownChange(e.target.value)}
            disabled={templates.length === 0}
            aria-invalid={errorField === 'templateId'}
            className={`w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm font-medium text-slate-900 focus:outline-none ${
              errorField === 'templateId'
                ? 'border-rose-500 ring-2 ring-rose-200'
                : 'border-slate-300 focus:border-teal-600'
            }`}
          >
            <option value="">Sélectionnez un type de document...</option>
            {templates.map((tpl) => (
              <option key={tpl.id} value={tpl.id}>
                {tpl.iconEmoji} {tpl.name} ({tpl.category})
              </option>
            ))}
          </select>
          {selectedTemplate && (
            <p className="mt-1 text-[11px] text-teal-800">
              ✅ Modèle actif : <strong>{selectedTemplate.name}</strong> · {selectedTemplate.category}
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="studio-project-title"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Titre ou sujet principal du document *
            </label>
            <input
              id="studio-project-title"
              ref={titleInputRef}
              type="text"
              required
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (errorField === 'title' && e.target.value.trim().length >= 3) {
                  setFormError(null);
                  setErrorField(null);
                }
              }}
              aria-invalid={errorField === 'title'}
              placeholder="Ex. Étude de faisabilité d’une unité solaire de conservation agricole"
              className={`w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none ${
                errorField === 'title'
                  ? 'border-rose-500 ring-2 ring-rose-200'
                  : 'border-slate-300 focus:border-teal-600'
              }`}
            />
          </div>
          <div>
            <label
              htmlFor="studio-project-subtitle"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Sous-titre ou précision de contexte (optionnel)
            </label>
            <input
              id="studio-project-subtitle"
              type="text"
              value={subtitle}
              onChange={(e) => setSubtitle(e.target.value)}
              placeholder="Ex. Dossier bancable — Horizon 2026–2030"
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
            />
          </div>
        </div>

        {/* Production Mode Selector */}
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-2">
            Mode de production documentaire
          </label>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {MODE_CARDS.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setProductionMode(m.id)}
                className={`text-left rounded-xl border p-3.5 transition ${
                  productionMode === m.id
                    ? 'border-teal-700 bg-white ring-1 ring-teal-700'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <p className="text-sm font-bold text-slate-900">
                  {m.emoji} {m.label}
                </p>
                <p className="mt-1 text-xs text-slate-600">{m.summary}</p>
                <p className="mt-1.5 text-[11px] font-medium text-teal-700">{m.depth}</p>
              </button>
            ))}
          </div>
        </div>

        {/* Fine Settings — Readable on mobile without clipping option text */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
          <div>
            <label
              htmlFor="studio-target-pages"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Volume cible (pages)
            </label>
            <input
              id="studio-target-pages"
              type="number"
              min={5}
              max={maxTargetPages}
              value={targetPages}
              onChange={(e) => {
                manualOverridesRef.current.targetPages = true;
                setTargetPages(Number(e.target.value) || 15);
              }}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 tabular-nums"
            />
            <span className="text-[11px] text-slate-500">Max offre : {maxTargetPages} p.</span>
          </div>

          <div>
            <label
              htmlFor="studio-language"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Langue
            </label>
            <select
              id="studio-language"
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900"
            >
              <option value="fr">Français</option>
              <option value="en">English</option>
              <option value="es">Español</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="studio-ai-provider"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Fournisseur IA
            </label>
            <select
              id="studio-ai-provider"
              value={aiProvider}
              onChange={(e) => setAiProvider(e.target.value as StudioAiProviderChoice)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900"
            >
              <option value="auto">Automatique (Recommandé)</option>
              <option value="openai">OpenAI (GPT)</option>
              <option value="gemini">Google Gemini</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="studio-bibliography-style"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Bibliographie
            </label>
            <select
              id="studio-bibliography-style"
              value={bibliographyStyle}
              onChange={(e) => {
                manualOverridesRef.current.bibliographyStyle = true;
                setBibliographyStyle(e.target.value as StudioBibliographyStyle);
              }}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900"
            >
              {(['APA', 'MLA', 'Chicago', 'Harvard', 'IEEE', 'Vancouver'] as const).map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="studio-visual-style"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Style visuel export
            </label>
            <select
              id="studio-visual-style"
              value={visualStyle}
              onChange={(e) => {
                manualOverridesRef.current.visualStyle = true;
                setVisualStyle(e.target.value as StudioVisualStyle);
              }}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900"
            >
              <option value="professionnel">Professionnel</option>
              <option value="academique">Académique</option>
              <option value="institutionnel">Institutionnel</option>
              <option value="minimaliste">Minimaliste</option>
            </select>
          </div>
        </div>

        <label className="flex items-start gap-2.5 text-sm text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={webResearchEnabled}
            onChange={(e) => {
              manualOverridesRef.current.webResearchEnabled = true;
              setWebResearchEnabled(e.target.checked);
            }}
            className="mt-1 h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600 shrink-0"
          />
          <span>
            🌐 Activer la recherche documentaire externe vérifiée (sources et citations réelles
            uniquement)
          </span>
        </label>

        {formError && (
          <div
            role="alert"
            data-template-form-error="true"
            className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
          >
            ⚠️ {formError}
          </div>
        )}

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Annuler
          </button>
          <button
            type="submit"
            disabled={creating || (loadingTemplates && templates.length === 0)}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 disabled:opacity-60 transition"
          >
            {creating ? '⏳ Création du projet...' : 'Continuer vers le formulaire intelligent →'}
          </button>
        </div>
      </div>
    </form>
  );
};

/**
 * Simplify Studio Documentaire — Step 3: Reference Files & External Web Research
 * Multi-file upload (PDF, DOCX, XLSX, CSV, TXT, images) with structural extraction
 * + Independent external Web/Academic search with verified URLs and multi-style citations.
 */

import React, { useState } from 'react';
import type {
  StudioBibliographyStyle,
  StudioFileItem,
  StudioSourceItem,
} from '../types/studioClientTypes';

interface FilesAndResearchStepProps {
  files: StudioFileItem[];
  sources: StudioSourceItem[];
  contradictions: Array<{ topic: string; description: string; sources: string[] }>;
  bibliographyStyle: StudioBibliographyStyle;
  webResearchEnabled: boolean;
  uploadingFiles: boolean;
  searchingWeb: boolean;
  researchWarnings: string[];
  onUploadFiles: (files: File[]) => Promise<void>;
  onDeleteFile: (fileId: string) => Promise<void>;
  onRunResearch: (query: string) => Promise<void>;
  onDeleteSource: (sourceId: string) => Promise<void>;
  onChangeBibliographyStyle: (style: StudioBibliographyStyle) => Promise<void>;
  onContinue: () => void;
}

export const FilesAndResearchStep: React.FC<FilesAndResearchStepProps> = ({
  files,
  sources,
  contradictions,
  bibliographyStyle,
  webResearchEnabled,
  uploadingFiles,
  searchingWeb,
  researchWarnings,
  onUploadFiles,
  onDeleteFile,
  onRunResearch,
  onDeleteSource,
  onChangeBibliographyStyle,
  onContinue,
}) => {
  const [queryText, setQueryText] = useState('');

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const list = e.target.files ? Array.from(e.target.files) : [];
    if (!list.length) return;
    await onUploadFiles(list);
    e.target.value = '';
  };

  return (
    <div className="space-y-6">
      {/* Multi-File Import Section */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900">📎 Documents de référence (multi-fichiers)</h3>
            <p className="text-xs text-slate-600 mt-0.5">
              Importez vos PDF, Word (.docx), Excel (.xlsx), CSV, TXT ou notes. Le Studio extrait automatiquement textes, titres, tableaux, chiffres clés et détecte les divergences.
            </p>
          </div>
          <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer shrink-0">
            <span>{uploadingFiles ? '⏳ Analyse en cours...' : '📤 Importer des fichiers'}</span>
            <input
              type="file"
              multiple
              disabled={uploadingFiles}
              accept=".pdf,.docx,.xlsx,.xls,.csv,.txt,.md,.json,.png,.jpg,.jpeg,.webp"
              onChange={handleFileChange}
              className="hidden"
            />
          </label>
        </div>

        {contradictions.length > 0 && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-900 space-y-1">
            <p className="font-bold">⚠️ Divergences chiffrées détectées entre vos fichiers importés :</p>
            {contradictions.map((c, idx) => (
              <p key={idx}>• <strong>{c.topic}</strong> : {c.description}</p>
            ))}
          </div>
        )}

        {files.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-xs text-slate-500">
            Aucun fichier importé (facultatif). Vous pouvez continuer directement ou ajouter vos rapports, grilles financières ou notes terrain.
          </div>
        ) : (
          <div className="space-y-2.5">
            {files.map((f) => (
              <div
                key={f.id}
                className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm">📄</span>
                    <span className="text-sm font-semibold text-slate-900 truncate">{f.originalName}</span>
                    <span className="text-[11px] text-slate-500 tabular-nums">
                      ({Math.max(1, Math.round(f.sizeBytes / 1024))} Ko)
                    </span>
                  </div>
                  {f.analysisStatus === 'error' ? (
                    <p className="text-xs text-rose-700">⚠️ {f.errorMessage}</p>
                  ) : (
                    <>
                      <p className="text-xs text-slate-600">{f.summaryText}</p>
                      <div className="flex flex-wrap gap-3 text-[11px] text-slate-500 pt-1">
                        <span>📑 {f.detectedHeadings.length} titre(s)</span>
                        <span>📊 {f.extractedTablesJson.length} tableau(x)</span>
                        <span>🔢 {f.keyFactsJson.length} fait(s) chiffré(s)</span>
                        {f.mappedSectionCodes.length > 0 && (
                          <span className="text-teal-700 font-medium">
                            🎯 Sections liées : {f.mappedSectionCodes.join(', ')}
                          </span>
                        )}
                      </div>
                    </>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => onDeleteFile(f.id)}
                  className="text-xs text-rose-600 hover:underline self-start shrink-0"
                >
                  🗑️ Retirer
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* External Web Research Section */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900">🌐 Recherche documentaire externe & bibliographie</h3>
            <p className="text-xs text-slate-600 mt-0.5">
              Collecte des sources réelles et vérifiables (moteurs Web + publications scientifiques OpenAlex / Crossref) avec formatage bibliographique automatique.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-slate-600">Norme :</span>
            <select
              value={bibliographyStyle}
              onChange={(e) => onChangeBibliographyStyle(e.target.value as StudioBibliographyStyle)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800"
            >
              {(['APA', 'MLA', 'Chicago', 'Harvard', 'IEEE', 'Vancouver'] as const).map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder="Mots-clés de recherche personnalisés (laisser vide pour utiliser le sujet du projet)..."
            className="flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
          />
          <button
            type="button"
            disabled={searchingWeb}
            onClick={() => onRunResearch(queryText)}
            className="px-4 py-2.5 rounded-xl bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 disabled:opacity-50 shrink-0"
          >
            {searchingWeb ? '⏳ Recherche en cours...' : '🔎 Lancer la recherche vérifiée'}
          </button>
        </div>

        {researchWarnings.length > 0 && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 space-y-1">
            {researchWarnings.map((w, idx) => (
              <p key={idx}>ℹ️ {w}</p>
            ))}
          </div>
        )}

        {sources.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-xs text-slate-500">
            {webResearchEnabled
              ? 'Aucune source collectée manuellement pour le moment. Cliquez sur « Lancer la recherche vérifiée » maintenant ou laissez l’orchestrateur la lancer automatiquement.'
              : 'La recherche Web est désactivée pour ce projet. Vous pouvez tout de même lancer une recherche manuelle ci-dessus.'}
          </div>
        ) : (
          <div className="space-y-2.5">
            {sources.map((s) => (
              <div
                key={s.id}
                className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-slate-900">{s.title}</span>
                    <span className="text-[11px] font-medium text-teal-700">[{s.provider}]</span>
                  </div>
                  <p className="text-[11px] text-slate-500 break-all">
                    🔗 {s.url} {s.publicationDate ? `· ${s.publicationDate}` : ''}
                  </p>
                  <p className="text-xs text-slate-700 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 mt-1.5">
                    <strong>Citation {bibliographyStyle} :</strong>{' '}
                    {s.formattedCitationsJson?.[bibliographyStyle] || s.title}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onDeleteSource(s.id)}
                  className="text-xs text-rose-600 hover:underline self-start shrink-0"
                >
                  🗑️
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <div className="flex justify-end">
        <button
          type="button"
          onClick={onContinue}
          className="px-5 py-2.5 rounded-xl bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 transition"
        >
          Continuer vers le plan & lancement →
        </button>
      </div>
    </div>
  );
};

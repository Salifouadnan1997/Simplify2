import React, { useState, useRef, useEffect } from 'react';
import { Upload, FileSpreadsheet, Trash2, Check, X, RotateCcw, Download, Sparkles, Filter, Settings, FileDown, AlignLeft, AlertCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { compressAnyImportedAssetInBackground } from '../utils/documentCompressionEngine';

export default function ExcelAssistantPanel() {
  const { t } = useTranslation();
  const [fileId, setFileId] = useState<string | null>(null);
  const [filename, setFilename] = useState<string>('');
  const [data, setData] = useState<any[]>([]);
  const [columns, setColumns] = useState<string[]>([]);
  const [analysis, setAnalysis] = useState<any>(null);
  
  const [isUploading, setIsUploading] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setErrorMessage(null);
    setIsUploading(true);
    compressAnyImportedAssetInBackground(file, 'excel_assistant').catch(() => {});
    const formData = new FormData();
    formData.append('file', file);

    try {
        const res = await fetch('/api/excel/upload', {
            method: 'POST',
            body: formData
        });
        const json = await res.json().catch(() => ({}));
        if (res.ok && json.fileId) {
            setFileId(json.fileId);
            setFilename(json.filename);
            setColumns(json.columns);
            fetchData(json.fileId);
            runAnalysis(json.fileId);
        } else if (res.status === 401) {
            setErrorMessage('Veuillez vous connecter pour importer et traiter un fichier Excel.');
        } else {
            setErrorMessage(json.error || 'Erreur lors du téléchargement');
        }
    } catch (e: any) {
        setErrorMessage(e.message || 'Erreur réseau lors du téléchargement');
    } finally {
        setIsUploading(false);
        if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const fetchData = async (id: string) => {
      try {
          const res = await fetch('/api/excel/get-data', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ fileId: id })
          });
          const json = await res.json().catch(() => ({}));
          if (res.ok && json.data) {
              setData(json.data);
          } else if (res.status === 401 || res.status === 403) {
              setErrorMessage(json.error || 'Accès refusé à cette session Excel.');
          }
      } catch (e) {
          console.error(e);
      }
  };

  const runAnalysis = async (id: string) => {
      setIsAnalyzing(true);
      try {
        const res = await fetch('/api/excel/analyze', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ fileId: id })
        });
        const json = await res.json().catch(() => ({}));
        if (res.ok) {
            setAnalysis(json);
        } else if (res.status === 401 || res.status === 403 || res.status === 429) {
            setErrorMessage(json.error || 'Impossible d’analyser ce fichier.');
        }
      } catch (e) {
          console.error(e);
      } finally {
          setIsAnalyzing(false);
      }
  };

  const applyAction = async (action: string, params: any = {}) => {
      if (!fileId) return;
      setErrorMessage(null);
      setIsProcessing(true);
      try {
        const res = await fetch('/api/excel/apply-action', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ fileId, action, params })
        });
        const json = await res.json().catch(() => ({}));
        if (res.ok && json.success) {
            setData(json.data);
            runAnalysis(fileId);
        } else {
            setErrorMessage(json.error || "Erreur lors de l'action");
        }
      } catch (e: any) {
          setErrorMessage(e.message || "Erreur réseau lors de l'action");
      } finally {
          setIsProcessing(false);
      }
  };

  const handleUndo = async () => {
      if (!fileId) return;
      setErrorMessage(null);
      setIsProcessing(true);
      try {
        const res = await fetch('/api/excel/undo', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ fileId })
        });
        const json = await res.json().catch(() => ({}));
        if (res.ok && json.success) {
            setData(json.data);
            runAnalysis(fileId);
        } else {
            setErrorMessage(json.error || json.message || 'Rien à annuler');
        }
      } catch (e: any) {
          setErrorMessage(e.message || "Erreur lors de l'annulation");
      } finally {
          setIsProcessing(false);
      }
  };

  const handleExport = async (format: 'xlsx' | 'csv') => {
      if (!fileId) return;
      setErrorMessage(null);
      try {
          const res = await fetch('/api/excel/export', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ fileId, format })
          });
          if (!res.ok) {
              const errJson = await res.json().catch(() => ({}));
              throw new Error(errJson.error || 'Erreur export');
          }
          const blob = await res.blob();
          const url = window.URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `export_${Date.now()}.${format}`;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          document.body.appendChild(a);
          a.click();
          setTimeout(() => {
            if (document.body.contains(a)) a.remove();
            window.URL.revokeObjectURL(url);
          }, 10000);
      } catch (e: any) {
          setErrorMessage(e.message || "Erreur lors de l'exportation");
      }
  };

  if (!fileId) {
      return (
          <div className="h-full flex flex-col items-center justify-center bg-slate-50 p-6">
              <div className="max-w-md w-full bg-white rounded-2xl shadow-xl border border-slate-100 p-8 text-center space-y-6">
                  {errorMessage && (
                      <div
                          role="alert"
                          className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800 flex items-center justify-between gap-2 text-left"
                      >
                          <span>⚠️ {errorMessage}</span>
                          <button
                              type="button"
                              onClick={() => setErrorMessage(null)}
                              className="font-bold text-rose-700 hover:text-rose-950 shrink-0 cursor-pointer"
                          >
                              ✕
                          </button>
                      </div>
                  )}
                  <div className="w-16 h-16 bg-blue-50 text-blue-600 rounded-2xl flex items-center justify-center mx-auto mb-4">
                      <FileSpreadsheet size={32} />
                  </div>
                  <div>
                      <h2 className="text-2xl font-bold text-slate-800 mb-2">Simplify Excel Assistant</h2>
                      <p className="text-slate-500 text-sm">
                          Transformez vos fichiers Excel et CSV en données propres et exploitables. 
                          Sans formules, sans code, en quelques clics.
                      </p>
                  </div>
                  
                  <div 
                      className="border-2 border-dashed border-blue-200 bg-blue-50/50 hover:bg-blue-50 rounded-xl p-8 transition-colors cursor-pointer"
                      onClick={() => !isUploading && fileInputRef.current?.click()}
                  >
                      <input 
                          type="file" 
                          ref={fileInputRef} 
                          className="hidden" 
                          accept=".csv, .xlsx, .xls"
                          onChange={handleFileUpload}
                      />
                      {isUploading ? (
                          <div className="flex flex-col items-center space-y-3">
                              <Sparkles className="animate-pulse text-blue-500" size={24} />
                              <span className="text-sm font-bold text-blue-600">Importation en cours...</span>
                          </div>
                      ) : (
                          <div className="flex flex-col items-center space-y-3">
                              <Upload className="text-blue-500" size={28} />
                              <span className="text-sm font-bold text-blue-700">Importer un fichier</span>
                              <span className="text-xs text-slate-400">Glissez-déposez ou cliquez (.xlsx, .csv)</span>
                          </div>
                      )}
                  </div>
              </div>
          </div>
      );
  }

  return (
      <div className="min-h-[800px] flex flex-col bg-slate-50 overflow-hidden border border-slate-200 rounded-xl">
          {errorMessage && (
              <div
                  role="alert"
                  className="mx-4 mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800 flex items-center justify-between gap-2"
              >
                  <span>⚠️ {errorMessage}</span>
                  <button
                      type="button"
                      onClick={() => setErrorMessage(null)}
                      className="font-bold text-rose-700 hover:text-rose-950 shrink-0 cursor-pointer"
                  >
                      ✕
                  </button>
              </div>
          )}
          {/* ACTION SIDEBAR */}
          <div className="w-full bg-white border-b border-slate-200 flex flex-col shrink-0">
              <div className="p-4 border-b border-slate-100 bg-slate-50/50">
                  <div className="flex items-center space-x-3 mb-2">
                      <div className="w-10 h-10 bg-blue-600 rounded-xl flex items-center justify-center text-white shadow-md">
                          <FileSpreadsheet size={20} />
                      </div>
                      <div className="flex-1 min-w-0">
                          <h3 className="text-sm font-bold text-slate-800 truncate" title={filename}>{filename}</h3>
                          <p className="text-xs text-slate-500">{data.length} lignes • {columns.length} colonnes</p>
                      </div>
                  </div>
                  <div className="flex space-x-2 mt-4">
                      <button onClick={() => setFileId(null)} className="flex-1 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-bold transition-colors">
                          Changer fichier
                      </button>
                      <button onClick={handleUndo} disabled={isProcessing} className="flex-1 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-bold transition-colors flex items-center justify-center space-x-1 disabled:opacity-50">
                          <RotateCcw size={14} />
                          <span>Annuler</span>
                      </button>
                  </div>
              </div>

              {/* SMART SUGGESTIONS */}
              {analysis && (
                  <div className="p-4 border-b border-slate-100">
                      <h4 className="text-[11px] uppercase tracking-wider font-bold text-slate-400 mb-3 flex items-center">
                          <Sparkles size={12} className="mr-1.5 text-amber-500" /> Suggestions IA
                      </h4>
                      <div className="space-y-2">
                          {analysis.duplicateCount > 0 && (
                              <div className="p-3 bg-amber-50 border border-amber-100 rounded-xl flex items-start justify-between group">
                                  <div className="flex items-start space-x-2">
                                      <AlertCircle size={14} className="text-amber-500 mt-0.5" />
                                      <div>
                                          <p className="text-xs font-bold text-amber-900">{analysis.duplicateCount} doublons</p>
                                          <p className="text-[10px] text-amber-700">Lignes identiques détectées</p>
                                      </div>
                                  </div>
                                  <button onClick={() => applyAction('remove-duplicates')} className="text-xs font-bold text-amber-700 bg-amber-200/50 hover:bg-amber-200 px-2 py-1 rounded transition-colors">
                                      Nettoyer
                                  </button>
                              </div>
                          )}
                          {analysis.emptyRowsCount > 0 && (
                              <div className="p-3 bg-blue-50 border border-blue-100 rounded-xl flex items-start justify-between group">
                                  <div className="flex items-start space-x-2">
                                      <AlertCircle size={14} className="text-blue-500 mt-0.5" />
                                      <div>
                                          <p className="text-xs font-bold text-blue-900">{analysis.emptyRowsCount} lignes vides</p>
                                          <p className="text-[10px] text-blue-700">Lignes sans aucune donnée</p>
                                      </div>
                                  </div>
                                  <button onClick={() => applyAction('remove-empty-rows')} className="text-xs font-bold text-blue-700 bg-blue-200/50 hover:bg-blue-200 px-2 py-1 rounded transition-colors">
                                      Nettoyer
                                  </button>
                              </div>
                          )}
                          {analysis.duplicateCount === 0 && analysis.emptyRowsCount === 0 && (
                              <div className="p-3 bg-emerald-50 border border-emerald-100 rounded-xl">
                                  <p className="text-xs font-bold text-emerald-800 flex items-center">
                                      <Check size={14} className="mr-1.5" /> Votre fichier semble propre !
                                  </p>
                              </div>
                          )}
                      </div>
                  </div>
              )}

              {/* ACTIONS TOOLBAR */}
              <div className="p-4 flex-1">
                  <h4 className="text-[11px] uppercase tracking-wider font-bold text-slate-400 mb-3">Actions rapides</h4>
                  <div className="space-y-2">
                      <ActionButton 
                          icon={<AlignLeft size={16} />}
                          title="Corriger les espaces"
                          subtitle="Enlève les espaces inutiles au début/fin"
                          onClick={() => applyAction('trim-spaces')}
                      />
                      <ActionButton 
                          icon={<Trash2 size={16} />}
                          title="Supprimer les doublons"
                          subtitle="Garde uniquement les lignes uniques"
                          onClick={() => applyAction('remove-duplicates')}
                      />
                      <ActionButton 
                          icon={<Filter size={16} />}
                          title="Supprimer les lignes vides"
                          subtitle="Efface les lignes sans données"
                          onClick={() => applyAction('remove-empty-rows')}
                      />
                      <ActionButton 
                          icon={<Settings size={16} />}
                          title="Convertir en nombres"
                          subtitle="Répare les nombres stockés en texte"
                          onClick={() => applyAction('convert-numbers')}
                      />
                      <ActionButton 
                          icon={<Settings size={16} />}
                          title="Corriger les dates"
                          subtitle="Standardise au format AAAA-MM-JJ"
                          onClick={() => applyAction('fix-dates')}
                      />
                  </div>
              </div>

              {/* EXPORT */}
              <div className="p-4 bg-slate-50 border-t border-slate-200 space-y-2">
                  <h4 className="text-[11px] uppercase tracking-wider font-bold text-slate-400 mb-3">Exporter</h4>
                  <button onClick={() => handleExport('xlsx')} className="w-full flex items-center justify-center space-x-2 bg-emerald-600 hover:bg-emerald-700 text-white p-3 rounded-xl text-sm font-bold shadow-sm transition-all">
                      <FileDown size={18} />
                      <span>Télécharger (Excel)</span>
                  </button>
                  <button onClick={() => handleExport('csv')} className="w-full flex items-center justify-center space-x-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 p-3 rounded-xl text-sm font-bold shadow-sm transition-all">
                      <FileDown size={18} className="text-slate-400" />
                      <span>Télécharger (CSV)</span>
                  </button>
              </div>
          </div>

          {/* MAIN DATA VIEW */}
          <div className="flex-1 flex flex-col min-w-0 relative">
              {isProcessing && (
                  <div className="absolute inset-0 bg-white/50 backdrop-blur-sm z-10 flex items-center justify-center">
                      <div className="bg-white p-4 rounded-2xl shadow-xl flex items-center space-x-3">
                          <Loader2 size={24} className="animate-spin text-blue-600" />
                          <span className="font-bold text-slate-700">Traitement en cours...</span>
                      </div>
                  </div>
              )}
              <div className="flex-1 overflow-auto p-6 bg-slate-50">
                  <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
                      <div className="overflow-x-auto">
                          <table className="w-full text-left text-sm text-slate-600">
                              <thead className="bg-slate-100 text-xs uppercase font-bold text-slate-700 sticky top-0 z-10">
                                  <tr>
                                      <th className="px-4 py-3 border-b border-slate-200 bg-slate-100 w-16 text-center text-slate-400">#</th>
                                      {columns.map(col => (
                                          <th key={col} className="px-4 py-3 border-b border-slate-200 bg-slate-100 whitespace-nowrap">
                                              {col}
                                          </th>
                                      ))}
                                  </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                  {data.slice(0, 100).map((row, i) => (
                                      <tr key={i} className="hover:bg-slate-50">
                                          <td className="px-4 py-2 border-r border-slate-100 text-center text-slate-400 text-xs font-mono">{i + 1}</td>
                                          {columns.map(col => (
                                              <td key={col} className="px-4 py-2 whitespace-nowrap truncate max-w-xs">
                                                  {row[col]?.toString() || <span className="text-slate-300 italic">Vide</span>}
                                              </td>
                                          ))}
                                      </tr>
                                  ))}
                              </tbody>
                          </table>
                          {data.length === 0 && (
                              <div className="p-8 text-center text-slate-500">Aucune donnée à afficher.</div>
                          )}
                      </div>
                  </div>
                  {data.length > 100 && (
                      <div className="text-center mt-4 text-xs font-bold text-slate-400">
                          Affichage des 100 premières lignes sur {data.length}. L'export inclura toutes les données.
                      </div>
                  )}
              </div>
          </div>
      </div>
  );
}

function ActionButton({ icon, title, subtitle, onClick }: { icon: React.ReactNode, title: string, subtitle: string, onClick: () => void }) {
    return (
        <button 
            onClick={onClick}
            className="w-full flex items-start space-x-3 p-3 bg-white border border-slate-200 rounded-xl hover:border-blue-300 hover:bg-blue-50/30 hover:shadow-sm transition-all text-left group cursor-pointer"
        >
            <div className="p-2 bg-slate-100 text-slate-500 rounded-lg group-hover:bg-blue-100 group-hover:text-blue-600 transition-colors shrink-0 mt-0.5">
                {icon}
            </div>
            <div>
                <h5 className="text-sm font-bold text-slate-800 group-hover:text-blue-900">{title}</h5>
                <p className="text-[10px] text-slate-500 mt-0.5 leading-tight">{subtitle}</p>
            </div>
        </button>
    );
}

// Temporary inline definition since Loader2 might be missing from import above
const Loader2 = ({ size, className }: any) => <Sparkles size={size} className={className} />;

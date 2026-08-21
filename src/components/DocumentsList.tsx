import React, { useState, useRef, useEffect } from "react";
import { Folder, FileText, Plus, Trash2, Loader2, ArrowRight, X, Search, Image as ImageIcon, FileCode } from "lucide-react";
import { useTranslation } from "react-i18next";
import { SmartDocument } from "../types";
import CoverRenderer from "./CoverRenderer";

export interface SupabaseDocument {
  id: string;
  title: string;
  type: string;
  status: string;
  file_url: string | null;
  created_at: string;
  updated_at: string;
}

interface DocumentsListProps {
  documents: SmartDocument[];
  onSelectDocument: (id: string) => void;
  onCreateNewDocument: () => void;
  onCreateNewVisual?: () => void;
  onDeleteDocument: (id: string) => void;
  leftControls?: React.ReactNode;
  rightControls?: React.ReactNode;
}

export default function DocumentsList({ documents, onSelectDocument, onCreateNewDocument, onCreateNewVisual, onDeleteDocument, leftControls, rightControls }: DocumentsListProps) {
  const { t } = useTranslation();
  const [filterType, setFilterType] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [docToDelete, setDocToDelete] = useState<string | null>(null);
  const [isCreateMenuOpen, setIsCreateMenuOpen] = useState(false);
  const createMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (createMenuRef.current && !createMenuRef.current.contains(event.target as Node)) {
        setIsCreateMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const filteredDocs = documents.filter(doc => {
    if (filterType !== "all" && doc.type !== filterType) return false;
    if (searchQuery.trim() !== "") {
      return (doc.title || "").toLowerCase().includes(searchQuery.toLowerCase());
    }
    return true;
  });

  return (
    <div className="h-full flex flex-col bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 overflow-hidden">
      {/* Header bar with controls */}
      <div className="p-4 sm:p-6 border-b border-slate-200 dark:border-slate-800 flex flex-col bg-slate-50 dark:bg-slate-900/90 shrink-0 gap-4 relative z-40 overflow-visible">
        {/* Top row: Left Title & Controls + Right Header Controls (Language Selector, Profile) */}
        <div className="flex items-center justify-between w-full overflow-visible">
          <div className="flex items-center space-x-3">
            {leftControls}
            <h2 className="font-bold text-slate-800 dark:text-slate-100 flex items-center space-x-2 text-lg">
              <Folder className="text-blue-600 dark:text-blue-400" size={24} />
              <span>{t("documents.myDocuments")}</span>
            </h2>
          </div>

          {/* Right Controls Encadrée (Header top-right) */}
          <div className="flex items-center space-x-2 relative z-50 overflow-visible">
            {rightControls}
          </div>
        </div>

        {/* Second row: Search bar + Add button */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between w-full gap-3 pt-2 border-t border-slate-200/60 dark:border-slate-800/60">
          <div className="relative flex-1 max-w-md">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
              <Search size={16} className="text-slate-400 dark:text-slate-500" />
            </div>
            <input
              type="text"
              placeholder={t("documents.searchPlaceholder")}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9 pr-4 py-2 w-full border border-slate-200 dark:border-slate-700 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none bg-white dark:bg-slate-800 dark:text-slate-100 transition-all shadow-xs"
            />
            {searchQuery && (
              <button 
                onClick={() => setSearchQuery("")}
                className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
              >
                <X size={14} />
              </button>
            )}
          </div>
          
          <div className="relative" ref={createMenuRef}>
            <button 
              type="button"
              onClick={() => setIsCreateMenuOpen(!isCreateMenuOpen)}
              className="flex items-center justify-center space-x-2 bg-blue-600 hover:bg-blue-700 text-white px-5 py-2.5 rounded-lg text-sm font-bold transition-all shadow-md hover:shadow-lg active:scale-95 shrink-0 cursor-pointer"
            >
              <Plus size={18} />
              <span>{t("documents.newDocument") || "Créer"}</span>
            </button>

            {isCreateMenuOpen && (
              <div className="absolute right-0 mt-2 w-64 bg-white dark:bg-slate-800 rounded-xl shadow-2xl border border-slate-200 dark:border-slate-700 overflow-hidden z-[999] animate-in fade-in slide-in-from-top-2">
                <div className="p-2 space-y-1">
                  <button 
                    onClick={() => {
                      setIsCreateMenuOpen(false);
                      onCreateNewDocument();
                    }}
                    className="w-full flex items-start p-3 hover:bg-slate-50 dark:hover:bg-slate-700/50 rounded-lg text-left transition-colors group"
                  >
                    <div className="w-8 h-8 rounded-full bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform">
                      <FileText size={16} />
                    </div>
                    <div className="ml-3">
                      <div className="text-sm font-bold text-slate-800 dark:text-slate-100">Document texte</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-tight">A4, Contrat, Lettre, Rapport...</div>
                    </div>
                  </button>

                  <button 
                    onClick={() => {
                      setIsCreateMenuOpen(false);
                      if (onCreateNewVisual) onCreateNewVisual();
                    }}
                    className="w-full flex items-start p-3 hover:bg-slate-50 dark:hover:bg-slate-700/50 rounded-lg text-left transition-colors group"
                  >
                    <div className="w-8 h-8 rounded-full bg-indigo-100 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform">
                      <ImageIcon size={16} />
                    </div>
                    <div className="ml-3">
                      <div className="text-sm font-bold text-slate-800 dark:text-slate-100">Visuel Graphique</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-tight">Affiche, Post social, Bannière...</div>
                    </div>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-100/50 dark:bg-slate-950/50">
        {documents.length === 0 ? (
          <div className="text-center text-slate-500 dark:text-slate-400 py-16 flex flex-col items-center justify-center h-full">
            <div className="w-20 h-20 bg-white dark:bg-slate-800 rounded-full flex items-center justify-center shadow-sm mb-4">
              <FileText size={40} className="text-slate-300 dark:text-slate-600" />
            </div>
            <h3 className="text-lg font-bold text-slate-800 dark:text-slate-200 mb-2">{t("documents.noDocuments")}</h3>
            <p className="text-sm max-w-sm mb-6">{t("documents.blankDocument")}</p>
            <button 
              type="button"
              onClick={onCreateNewDocument}
              className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 px-6 py-2.5 rounded-lg text-sm font-bold shadow-sm transition-all cursor-pointer"
            >
              {t("documents.newDocument")}
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {filteredDocs.map(doc => (
              <div 
                key={doc.id} 
                className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700/80 rounded-xl overflow-hidden hover:border-blue-400 dark:hover:border-blue-500 hover:shadow-lg transition-all group cursor-pointer flex flex-col"
                onClick={() => onSelectDocument(doc.id)}
              >
                <div className="h-32 bg-slate-50 dark:bg-slate-900 border-b border-slate-100 dark:border-slate-700/50 flex items-center justify-center relative overflow-hidden shrink-0">
                  {(() => {
                    if (doc.coverImage) {
                      return doc.coverImage.startsWith('data:') || doc.coverImage.startsWith('http') || doc.coverImage.startsWith('blob:') ? (
                        <img src={doc.coverImage} alt="Cover" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                      ) : (
                        <div className="w-full h-full relative overflow-hidden transform scale-50 origin-center flex items-center justify-center pointer-events-none">
                          <CoverRenderer doc={doc} />
                        </div>
                      );
                    }
                    if (doc.content) {
                      let firstPage = "";
                      try {
                        const parsed = JSON.parse(doc.content);
                        if (Array.isArray(parsed) && parsed.length > 0) firstPage = parsed[0];
                        else firstPage = doc.content;
                      } catch {
                        firstPage = doc.content;
                      }
                      if (firstPage) {
                        const imgMatch = firstPage.match(/src=["']([^"']+)["']/);
                        if (imgMatch && imgMatch[1]) {
                          return <img src={imgMatch[1]} alt="Cover" className="w-full h-full object-cover" referrerPolicy="no-referrer" />;
                        }
                      }
                    }
                    return <FileText size={40} className="text-slate-200 dark:text-slate-700" />;
                  })()}
                  
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-900/60 to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex items-end p-4">
                    <span className="text-white text-xs font-semibold flex items-center">
                      Ouvrir <ArrowRight size={14} className="ml-1" />
                    </span>
                  </div>
                </div>
                
                <div className="p-4 flex-1 flex flex-col justify-between">
                  <div>
                    <h3 className="font-bold text-slate-800 dark:text-slate-100 text-base mb-1 truncate">{doc.title || "Projet sans titre"}</h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 uppercase tracking-wider font-semibold mb-3">{doc.type}</p>
                  </div>
                  
                  <div className="flex justify-between items-center mt-auto pt-4 border-t border-slate-100 dark:border-slate-700/50">
                    <span className="text-xs text-slate-400 dark:text-slate-500 font-mono">
                      {new Date(doc.updatedAt || doc.createdAt || Date.now()).toLocaleDateString()}
                    </span>
                    <button 
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setDocToDelete(doc.id);
                      }}
                      className="text-slate-300 dark:text-slate-600 hover:text-red-500 dark:hover:text-red-400 transition-colors p-1.5 rounded-md hover:bg-red-50 dark:hover:bg-red-950/40 z-10 relative cursor-pointer"
                      title="Supprimer"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Delete Confirmation Modal */}
      {docToDelete && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 animate-fade-in p-4" onClick={() => setDocToDelete(null)}>
          <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden animate-slide-up" onClick={e => e.stopPropagation()}>
            <div className="p-6 text-center flex flex-col items-center">
              <div className="w-16 h-16 rounded-full bg-red-50 dark:bg-red-900/30 text-red-500 flex items-center justify-center mb-4">
                <Trash2 size={32} />
              </div>
              <h3 className="text-xl font-bold text-slate-800 dark:text-slate-100 mb-2">Supprimer le projet</h3>
              <p className="text-slate-500 dark:text-slate-400 text-sm mb-6">
                Êtes-vous sûr de vouloir supprimer ce projet ? Cette action est irréversible et toutes les données associées seront perdues.
              </p>
              
              <div className="flex items-center justify-center space-x-3 w-full">
                <button
                  type="button"
                  onClick={() => setDocToDelete(null)}
                  className="flex-1 py-2.5 text-sm font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 rounded-xl transition-colors cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onDeleteDocument(docToDelete);
                    setDocToDelete(null);
                  }}
                  className="flex-1 py-2.5 text-sm font-semibold text-white bg-red-500 hover:bg-red-600 rounded-xl transition-colors cursor-pointer shadow-sm"
                >
                  Supprimer
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

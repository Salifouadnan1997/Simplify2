import React, { useState, useRef } from "react";
import { SmartDocument } from "../types";
import { FileText, Plus, FolderPlus, Layers, Search, X, CheckCircle, BookOpen, Clock, UploadCloud, ChevronRight, Loader2 } from "lucide-react";
import SimplifyLogo from "./SimplifyLogo";
import ImportLoaderModal from "./ImportLoaderModal";
import { useTranslation } from "react-i18next";

interface PdfImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  documents: SmartDocument[];
  activeDoc: SmartDocument | null;
  onImportNewDocument: (files: File[]) => Promise<void>;
  onAppendToDocument: (targetDoc: SmartDocument, files: File[]) => Promise<void>;
  isProcessing: boolean;
  progressMessage: string;
  onOpenFlipbook?: () => void;
}

export const PdfImportModal: React.FC<PdfImportModalProps> = ({
  isOpen,
  onClose,
  documents,
  activeDoc,
  onImportNewDocument,
  onAppendToDocument,
  isProcessing,
  progressMessage,
  onOpenFlipbook
}) => {
  const { t, i18n } = useTranslation();
  const dateLocale =
    i18n.language === "en"
      ? "en-US"
      : i18n.language === "es"
      ? "es-ES"
      : i18n.language === "pt"
      ? "pt-BR"
      : i18n.language === "ar"
      ? "ar-SA"
      : "fr-FR";
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedTargetDoc, setSelectedTargetDoc] = useState<SmartDocument | null>(null);
  const [importMode, setImportMode] = useState<"choose" | "new" | "existing">("choose");
  
  const newDocFileInputRef = useRef<HTMLInputElement>(null);
  const appendFileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const filteredDocs = documents.filter((doc) => {
    if (!searchQuery.trim()) return true;
    return (doc.title || "").toLowerCase().includes(searchQuery.toLowerCase());
  });

  const handleSelectFilesForNew = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length > 0) {
      onImportNewDocument(files);
    }
    e.target.value = "";
  };

  const handleSelectFilesForAppend = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length > 0 && selectedTargetDoc) {
      onAppendToDocument(selectedTargetDoc, files);
    }
    e.target.value = "";
  };

  const triggerAppendForDoc = (doc: SmartDocument) => {
    setSelectedTargetDoc(doc);
    // Directly trigger file dialog synchronously to respect user gesture and prevent browser blocking
    if (appendFileInputRef.current) {
      appendFileInputRef.current.click();
    }
  };

  const getDocPageCount = (doc: SmartDocument) => {
    if (doc.pageBackgrounds && doc.pageBackgrounds.length > 0) {
      return doc.pageBackgrounds.length;
    }
    try {
      const parsed = JSON.parse(doc.content || "[]");
      if (Array.isArray(parsed) && parsed.length > 0) return parsed.length;
    } catch {}
    return 1;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs select-none">
      {/* Hidden File Inputs supporting MULTIPLE files */}
      <input
        type="file"
        ref={newDocFileInputRef}
        multiple
        accept="application/pdf,.pdf,image/*"
        onChange={handleSelectFilesForNew}
        className="hidden"
      />
      <input
        type="file"
        ref={appendFileInputRef}
        multiple
        accept="application/pdf,.pdf,image/*"
        onChange={handleSelectFilesForAppend}
        className="hidden"
      />

      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 w-full max-w-xl max-h-[92vh] flex flex-col overflow-hidden animate-canva-slide-up">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-gradient-to-r from-blue-50/50 via-sky-50/30 to-white dark:from-slate-800/50 dark:to-slate-900">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-md shadow-blue-500/20">
              <FileText size={20} />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-slate-800 dark:text-white leading-tight">
                {t("pdfImport.title")}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t("pdfImport.subtitle")}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            disabled={isProcessing}
            className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            title={t("pdfImport.close")}
          >
            <X size={18} />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-5 overflow-y-auto flex-1 space-y-4">
          <ImportLoaderModal
            isOpen={isProcessing}
            title={t("pdfImport.loaderTitle")}
            progressMessage={progressMessage || t("pdfImport.loaderProgressDefault")}
            subMessage={t("pdfImport.loaderSubMessage")}
          />
          {isProcessing ? (
            <div className="py-12 flex flex-col items-center justify-center text-center space-y-3 bg-white dark:bg-slate-900 rounded-xl">
              <Loader2 size={32} className="animate-spin text-blue-600" />
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">{t("pdfImport.processing")}</p>
            </div>
          ) : (
            <>
              {/* Option 1 : Créer un nouveau document */}
              <div className="p-4 rounded-xl border-2 border-blue-100 dark:border-blue-900/40 bg-blue-50/40 dark:bg-blue-950/20 hover:border-blue-300 dark:hover:border-blue-700 transition-all">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start space-x-3">
                    <div className="w-9 h-9 rounded-lg bg-blue-100 dark:bg-blue-900/50 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0 mt-0.5">
                      <Plus size={20} />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-slate-800 dark:text-white flex items-center gap-1.5">
                        {t("pdfImport.newDocTitle")}
                        <span className="text-[10px] bg-blue-600 text-white font-semibold px-2 py-0.5 rounded-full">
                          {t("pdfImport.multiPdfBadge")}
                        </span>
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                        {t("pdfImport.newDocDesc")}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => newDocFileInputRef.current?.click()}
                    className="sm:self-center px-4 h-9 bg-white hover:bg-black text-black hover:text-white border border-black rounded-xs text-xs font-bold shadow-[0_1px_3px_rgba(0,0,0,0.12)] transition-all flex items-center justify-center space-x-1.5 cursor-pointer shrink-0"
                  >
                    <span>{t("pdfImport.selectPdfBtn")}</span>
                  </button>
                </div>
              </div>

              {/* Quick shortcut if an active document is already open */}
              {activeDoc && (
                <div className="p-3.5 rounded-xl border border-teal-200 dark:border-teal-900/50 bg-teal-50/50 dark:bg-teal-950/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center space-x-3 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-teal-100 dark:bg-teal-900/50 text-teal-700 dark:text-teal-300 flex items-center justify-center shrink-0">
                      <FolderPlus size={16} />
                    </div>
                    <div className="truncate">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-teal-800 dark:text-teal-300">
                        {t("pdfImport.currentDocLabel")}
                      </p>
                      <p className="text-xs font-semibold text-slate-800 dark:text-white truncate">
                        {activeDoc.title || t("pdfImport.untitledDoc")} ({getDocPageCount(activeDoc)}{" "}
                        {getDocPageCount(activeDoc) > 1 ? t("pdfImport.pagePlural") : t("pdfImport.pageSingular")})
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => triggerAppendForDoc(activeDoc)}
                    className="px-3 h-9 bg-white hover:bg-black text-black hover:text-white border border-black rounded-xs text-xs font-bold shadow-[0_1px_3px_rgba(0,0,0,0.12)] transition-all flex items-center justify-center space-x-1 cursor-pointer shrink-0"
                  >
                    <Plus size={13} />
                    <span>{t("pdfImport.addToCurrentBtn")}</span>
                  </button>
                </div>
              )}

              {/* Option 2 : Ajouter à un document existant */}
              <div className="pt-2">
                <div className="flex items-center justify-between mb-2.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
                    <Layers size={14} />
                    <span>{t("pdfImport.existingDocsHeading")}</span>
                  </h3>
                  <span className="text-[11px] text-slate-400">
                    {filteredDocs.length} {filteredDocs.length > 1 ? t("pdfImport.docPlural") : t("pdfImport.docSingular")}
                  </span>
                </div>

                {/* Search Bar */}
                {documents.length > 3 && (
                  <div className="relative mb-3">
                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder={t("pdfImport.searchPlaceholder")}
                      className="w-full pl-8 pr-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-700 dark:text-slate-200 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-500"
                    />
                  </div>
                )}

                {/* Documents List */}
                <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                  {filteredDocs.length === 0 ? (
                    <div className="text-center py-6 text-xs text-slate-400 bg-slate-50 dark:bg-slate-800/50 rounded-xl">
                      {t("pdfImport.emptyDocs")}
                    </div>
                  ) : (
                    filteredDocs.map((doc) => {
                      const pageCount = getDocPageCount(doc);
                      const isCurrent = activeDoc?.id === doc.id;
                      return (
                        <div
                          key={doc.id}
                          onClick={() => triggerAppendForDoc(doc)}
                          className={`p-2.5 rounded-xl border transition-all flex items-center justify-between gap-2 cursor-pointer group ${
                            isCurrent
                              ? "border-teal-300 dark:border-teal-700 bg-teal-50/30 dark:bg-teal-950/10"
                              : "border-slate-200 dark:border-slate-700 hover:border-blue-300 dark:hover:border-blue-600 bg-white dark:bg-slate-800/80 hover:bg-blue-50/30 dark:hover:bg-blue-950/20"
                          }`}
                        >
                          <div className="flex items-center space-x-2.5 min-w-0">
                            <div className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 group-hover:bg-blue-100 group-hover:text-blue-600 flex items-center justify-center shrink-0 transition-colors">
                              <FileText size={14} />
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-slate-800 dark:text-white truncate">
                                {doc.title || t("pdfImport.untitledDoc")}
                              </p>
                              <div className="flex items-center space-x-2 text-[10px] text-slate-400">
                                <span>
                                  {pageCount} {pageCount > 1 ? t("pdfImport.pagePlural") : t("pdfImport.pageSingular")}
                                </span>
                                <span>•</span>
                                <span>{doc.updatedAt ? new Date(doc.updatedAt).toLocaleDateString(dateLocale) : t("pdfImport.recently")}</span>
                                {isCurrent && (
                                  <span className="text-teal-600 dark:text-teal-400 font-semibold">{t("pdfImport.currentBadge")}</span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center space-x-1.5 shrink-0">
                            <span className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 group-hover:underline flex items-center gap-0.5">
                              {t("pdfImport.addPdfAction")} <ChevronRight size={12} />
                            </span>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-blue-200/80 bg-[#f0f6ff] flex items-center justify-between text-xs text-slate-700 button-section">
          <div className="flex items-center space-x-1 text-slate-600">
            <BookOpen size={13} className="text-black" />
            <span>{t("pdfImport.footerHint")}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 h-9 text-xs font-bold text-black bg-white hover:bg-black hover:text-white border border-black rounded-xs shadow-[0_1px_3px_rgba(0,0,0,0.12)] transition-colors cursor-pointer"
          >
            {t("pdfImport.cancel")}
          </button>
        </div>
      </div>
    </div>
  );
};

import React, { useState, useRef, useEffect } from "react";
import { 
  Folder, FileText, Plus, Trash2, Loader2, ArrowRight, X, Search, 
  Image as ImageIcon, FolderArchive, RotateCw, LayoutGrid, List,
  MoreVertical, Copy, Maximize2, ExternalLink, Calendar, Sparkles,
  ChevronLeft, ChevronRight, Lock, ArrowUpDown, Check
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { formatDate, formatNumber, getDocumentTypeLabel } from "../i18n";
import { SmartDocument } from "../types";
import CoverRenderer from "./CoverRenderer";
import AdBanner from "./AdBanner";
import { LanguageSelector } from "./LanguageSelector";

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
  onCreateNewVisual?: (width: number, height: number, format: string) => void;
  onImportVisualDocument?: (file: File) => void;
  onOpenPdfImport?: () => void;
  onOpenAdministrativeBinder?: () => void;
  onDeleteDocument: (id: string) => void;
  onDuplicateDocument?: (doc: SmartDocument) => void;
  leftControls?: React.ReactNode;
  rightControls?: React.ReactNode;
  onBackToTools?: () => void;
  isLoading?: boolean;
  onRefresh?: () => void;
}

const visualFormats = [
  { id: 'insta-square', labelKey: 'documents.formatSquare', width: 1080, height: 1080 },
  { id: 'insta-portrait', labelKey: 'documents.formatPortrait', width: 1080, height: 1350 },
  { id: 'story', labelKey: 'documents.formatStory', width: 1080, height: 1920 },
  { id: 'a4', labelKey: 'documents.formatA4', width: 2480, height: 3508 },
  { id: 'banner', labelKey: 'documents.formatBanner', width: 1920, height: 1080 },
];

export default function DocumentsList({
  documents,
  onSelectDocument,
  onCreateNewDocument,
  onCreateNewVisual,
  onImportVisualDocument,
  onOpenPdfImport,
  onOpenAdministrativeBinder,
  onDeleteDocument,
  onDuplicateDocument,
  leftControls,
  rightControls,
  onBackToTools,
  isLoading = false,
  onRefresh
}: DocumentsListProps) {
  const { t, i18n } = useTranslation();
  const [searchQuery, setSearchQuery] = useState("");
  const [docToDelete, setDocToDelete] = useState<string | null>(null);
  const [previewDoc, setPreviewDoc] = useState<SmartDocument | null>(null);
  const [previewPageIndex, setPreviewPageIndex] = useState<number>(0);
  const [activeMenuDocId, setActiveMenuDocId] = useState<string | null>(null);
  const [viewLayout, setViewLayout] = useState<"grid" | "list">("list");
  const [isVisualFormatMenuOpen, setIsVisualFormatMenuOpen] = useState(false);
  const [sortBy, setSortBy] = useState<"date_desc" | "date_asc" | "title_asc" | "title_desc" | "type">("date_desc");
  const [isSortMenuOpen, setIsSortMenuOpen] = useState(false);
  const sortMenuRef = useRef<HTMLDivElement>(null);
  const pdfInputRef = useRef<HTMLInputElement>(null);

  // Close popup dropdown on click outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      setActiveMenuDocId(null);
      if (sortMenuRef.current && !sortMenuRef.current.contains(e.target as Node)) {
        setIsSortMenuOpen(false);
      }
    };
    window.addEventListener("click", handleClickOutside);
    return () => window.removeEventListener("click", handleClickOutside);
  }, []);

  const handlePdfUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file && onImportVisualDocument) {
      onImportVisualDocument(file);
    }
    if (pdfInputRef.current) pdfInputRef.current.value = "";
  };

  const isDossierDoc = (d: SmartDocument) => {
    return (
      d.type === "Dossier Administratif" ||
      d.type === "Dossier" ||
      d.type === "Dossier Multi-Pages" ||
      (d.id && d.id.startsWith("dossier_")) ||
      (d.title && /dossier|classeur|recueil|administratif|multi-page/i.test(d.title)) ||
      (Array.isArray(d.pageBackgrounds) && d.pageBackgrounds.length > 1) ||
      (Array.isArray(d.pageDimensions) && d.pageDimensions.length > 1)
    );
  };

  const filteredDocs = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let list = !q 
      ? [...documents] 
      : documents.filter(doc =>
          (doc.title || "").toLowerCase().includes(q) ||
          (doc.type || "").toLowerCase().includes(q) ||
          (doc.coverSubtitle || "").toLowerCase().includes(q)
        );

    // Trier les documents selon le choix de l'utilisateur
    switch (sortBy) {
      case "date_asc":
        return list.sort((a, b) => new Date(a.updatedAt || a.createdAt || 0).getTime() - new Date(b.updatedAt || b.createdAt || 0).getTime());
      case "title_asc":
        return list.sort((a, b) => (a.title || "").localeCompare(b.title || "", undefined, { sensitivity: "base" }));
      case "title_desc":
        return list.sort((a, b) => (b.title || "").localeCompare(a.title || "", undefined, { sensitivity: "base" }));
      case "type":
        return list.sort((a, b) => (a.type || "").localeCompare(b.type || "", undefined, { sensitivity: "base" }));
      case "date_desc":
      default:
        return list.sort((a, b) => new Date(b.updatedAt || b.createdAt || 0).getTime() - new Date(a.updatedAt || a.createdAt || 0).getTime());
    }
  }, [documents, searchQuery, sortBy]);

  // Helper to extract pages list (images / backgrounds / html pages) for preview
  const getDocumentPages = (doc: SmartDocument): { type: "image" | "html" | "cover"; content: string }[] => {
    const pages: { type: "image" | "html" | "cover"; content: string }[] = [];

    // 1. Check cover
    if (doc.coverImage) {
      if (doc.coverImage.startsWith("data:") || doc.coverImage.startsWith("http") || doc.coverImage.startsWith("blob:") || doc.coverImage.startsWith("/")) {
        pages.push({ type: "image", content: doc.coverImage });
      } else {
        pages.push({ type: "cover", content: doc.coverImage });
      }
    }

    // 2. Check pageBackgrounds
    if (doc.pageBackgrounds && doc.pageBackgrounds.length > 0) {
      doc.pageBackgrounds.forEach(bg => {
        if (bg && (bg.startsWith("data:") || bg.startsWith("http") || bg.startsWith("blob:") || bg.startsWith("/"))) {
          pages.push({ type: "image", content: bg });
        }
      });
    }

    // 3. Check JSON content (pages array)
    if (typeof doc.content === "string") {
      try {
        if (doc.content.trim().startsWith("[")) {
          const parsed = JSON.parse(doc.content);
          if (Array.isArray(parsed)) {
            parsed.forEach(p => {
              if (typeof p === "string" && (p.startsWith("data:image") || p.startsWith("http") || p.startsWith("blob:"))) {
                pages.push({ type: "image", content: p });
              } else if (typeof p === "object" && p !== null && (p.bgUrl || p.imageUrl)) {
                pages.push({ type: "image", content: p.bgUrl || p.imageUrl });
              } else if (typeof p === "string" && p.trim()) {
                pages.push({ type: "html", content: p });
              }
            });
          }
        }
      } catch (e) {}
    }

    // If still empty but doc.content has HTML or plain text
    if (pages.length === 0 && doc.content) {
      pages.push({ type: "html", content: doc.content });
    }

    return pages;
  };

  /**
   * High-fidelity preview rendering:
   * Displays the genuine document page with full visual fidelity,
   * proper headers, title, and crisp typography.
   */
  const renderDocumentPreview = (doc: SmartDocument) => {
    // 1. Cover Image (URL, data URL, blob, or template)
    if (doc.coverImage) {
      if (doc.coverImage.startsWith("data:") || doc.coverImage.startsWith("http") || doc.coverImage.startsWith("blob:") || doc.coverImage.startsWith("/")) {
        return (
          <div className="w-full h-full bg-white relative overflow-hidden flex items-center justify-center">
            <img 
              src={doc.coverImage} 
              alt={doc.title || t("documents.fallbackDocument")} 
              className="w-full h-full object-contain p-1" 
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer" 
            />
          </div>
        );
      } else {
        return (
          <div className="w-full h-full bg-white relative overflow-hidden transform scale-65 origin-top flex items-center justify-center pointer-events-none">
            <CoverRenderer doc={doc} />
          </div>
        );
      }
    }

    // 2. Page background image (visuals, imported PDF, custom canvas)
    if (doc.pageBackgrounds && doc.pageBackgrounds.length > 0 && doc.pageBackgrounds[0]) {
      const bg = doc.pageBackgrounds[0];
      if (bg.startsWith("data:") || bg.startsWith("http") || bg.startsWith("blob:") || bg.startsWith("/")) {
        return (
          <div className="w-full h-full bg-white relative overflow-hidden flex items-center justify-center">
            <img 
              src={bg} 
              alt={doc.title || t("documents.fallbackDocument")} 
              className="w-full h-full object-contain p-1" 
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer" 
            />
          </div>
        );
      }
    }

    // 3. Graphic / Canvas elements
    if (doc.elements && doc.elements.length > 0) {
      const imgEl = doc.elements.find(e => e.type === "image" && e.content);
      if (imgEl && imgEl.content) {
        return (
          <div className="w-full h-full bg-white relative overflow-hidden flex items-center justify-center">
            <img 
              src={imgEl.content} 
              alt={doc.title || t("documents.fallbackDocument")} 
              className="w-full h-full object-contain p-1" 
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer" 
            />
          </div>
        );
      }
      
      const textEls = doc.elements.filter(e => e.type === "text" && e.content);
      if (textEls.length > 0) {
        return (
          <div className="w-full h-full bg-white p-3.5 flex flex-col justify-start overflow-hidden relative select-none">
            <div className="border-b-2 border-slate-900 pb-1.5 mb-2 flex items-start justify-between gap-2">
              <div>
                <h4 className="text-xs font-black uppercase tracking-wider text-slate-900 line-clamp-1">
                  {doc.title || t("documents.blankVisual")}
                </h4>
                <p className="text-[10px] text-blue-600 font-bold uppercase mt-0.5">
                  {doc.type ? getDocumentTypeLabel(doc.type, t, i18n.language) : t("documents.visualType")}
                </p>
              </div>
              <span className="text-[9px] font-bold text-slate-700 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-300 shrink-0">
                {doc.elements.length > 1
                  ? t("documents.elementPlural", { count: formatNumber(doc.elements.length, i18n.language) })
                  : t("documents.elementSingle", { count: formatNumber(doc.elements.length, i18n.language) })}
              </span>
            </div>
            <div className="space-y-1.5 overflow-hidden">
              {textEls.slice(0, 3).map((el, i) => (
                <p key={i} className="text-xs text-slate-800 font-medium line-clamp-2 leading-snug">
                  {el.content}
                </p>
              ))}
            </div>
          </div>
        );
      }
    }

    // 4. Content HTML / Text extraction for first page (bounded to avoid parsing multi-megabyte JSON arrays on every card)
    let firstPage = "";
    try {
      if (typeof doc.content === "string") {
        if (doc.content.length > 25000 && doc.content.startsWith('["')) {
          firstPage = doc.content.slice(2, 4000).replace(/\\"/g, '"').replace(/\\n/g, '\n');
        } else if (doc.content.trim().startsWith("[")) {
          const parsed = JSON.parse(doc.content);
          if (Array.isArray(parsed) && parsed.length > 0) {
            const first = parsed[0];
            if (typeof first === "string") firstPage = first;
            else if (typeof first === "object" && first !== null) {
              firstPage = first.bgUrl || first.imageUrl || first.content || "";
            }
          } else {
            firstPage = doc.content;
          }
        } else {
          firstPage = doc.content;
        }
      }
    } catch {
      firstPage = (doc.content || "").slice(0, 4000);
    }

    // Check if firstPage has an <img> tag or data URL
    if (firstPage) {
      if (firstPage.startsWith("data:image") || firstPage.startsWith("http") || firstPage.startsWith("blob:")) {
        return (
          <div className="w-full h-full bg-white relative overflow-hidden flex items-center justify-center">
            <img 
              src={firstPage} 
              alt={doc.title || t("documents.fallbackDocument")} 
              className="w-full h-full object-contain p-1" 
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer" 
            />
          </div>
        );
      }
      const imgMatch = firstPage.match(/src=["']([^"']+)["']/);
      if (imgMatch && imgMatch[1] && (imgMatch[1].startsWith("data:") || imgMatch[1].startsWith("http") || imgMatch[1].startsWith("blob:"))) {
        return (
          <div className="w-full h-full bg-white relative overflow-hidden flex items-center justify-center">
            <img 
              src={imgMatch[1]} 
              alt={doc.title || t("documents.fallbackDocument")} 
              className="w-full h-full object-contain p-1" 
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer" 
            />
          </div>
        );
      }
    }

    // Extract text from HTML / Content
    const rawContent = firstPage || doc.content || "";
    const cleanedText = rawContent
      .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
      .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
      .replace(/<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/gi, '$1\n')
      .replace(/<\/p>/gi, '\n')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/\s+/g, ' ')
      .trim();

    const subtitle = doc.coverSubtitle || doc.coverCompanyName || "";
    const dateFormatted = doc.createdAt ? formatDate(doc.createdAt, i18n.language) : "";

    return (
      <div className="w-full h-full bg-white p-3.5 sm:p-4 flex flex-col justify-start overflow-hidden relative select-none">
        {/* En-tête visible et lisible du document */}
        <div className="border-b-2 border-slate-900 pb-2 mb-2">
          <div className="flex items-start justify-between gap-2">
            <h4 className="text-xs sm:text-sm font-black text-slate-900 tracking-tight leading-snug line-clamp-1 uppercase">
              {doc.title || t("documents.professionalDoc")}
            </h4>
            <span className="text-[9px] font-black text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-200 uppercase tracking-wide shrink-0">
              {doc.type ? getDocumentTypeLabel(doc.type, t, i18n.language) : t("documents.docShort")}
            </span>
          </div>
          <div className="flex items-center justify-between text-[10px] text-slate-600 font-medium mt-1">
            <span className="truncate max-w-[65%] font-bold text-slate-700">
              {subtitle || t("documents.officialDoc")}
            </span>
            {dateFormatted && <span className="shrink-0 font-semibold text-slate-500">{dateFormatted}</span>}
          </div>
        </div>

        {/* Contenu textuel / Extrait visible de la première page */}
        {cleanedText ? (
          <div className="flex-1 overflow-hidden">
            <p className="text-[11px] sm:text-xs leading-relaxed text-slate-800 font-sans line-clamp-6 whitespace-pre-wrap break-words">
              {cleanedText}
            </p>
          </div>
        ) : (
          <div className="space-y-2 pt-1 flex-1">
            <div className="h-2.5 w-11/12 bg-slate-200 rounded"></div>
            <div className="h-2 w-full bg-slate-100 rounded"></div>
            <div className="h-2 w-4/5 bg-slate-100 rounded"></div>
            <div className="h-2 w-3/4 bg-slate-100 rounded"></div>
            <div className="h-2 w-5/6 bg-slate-100 rounded"></div>
          </div>
        )}
      </div>
    );
  };

  const previewPages = previewDoc ? getDocumentPages(previewDoc) : [];
  const currentPreviewPage = previewPages[previewPageIndex] || previewPages[0] || null;

  return (
    <div className="h-full flex flex-col bg-white text-slate-900 overflow-hidden justify-between">
      {/* SECTION ENCADRÉE: Arrière-plan blanc qui tend légèrement vers le bleu (#f0f6ff) */}
      <div className="bg-[#f0f6ff] border-b-2 border-blue-200/80 shrink-0 z-40 shadow-xs">
        <div className="px-3 sm:px-6 py-2.5 sm:py-3.5">
          <div className="flex items-center justify-between gap-2.5 sm:gap-4 flex-wrap lg:flex-nowrap">
            {/* Ligne supérieure organisée : Bouton Retour (vers page Outils) + MES Documents + Badge + Barre de recherche réduite */}
            <div className="flex items-center justify-between gap-2 sm:gap-3 w-full lg:w-auto lg:flex-1 min-w-0">
              <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
                {onBackToTools && (
                  <button
                    type="button"
                    onClick={onBackToTools}
                    className="px-2.5 sm:px-3 h-8 sm:h-9 rounded-lg shadow-[0_1px_3px_rgba(0,0,0,0.08)] hover:shadow-md transition-all flex items-center space-x-1 text-[11px] font-bold uppercase tracking-wider border border-slate-300 bg-white text-slate-900 hover:bg-slate-900 hover:text-white cursor-pointer shrink-0 group"
                    title={t("documents.backToToolsTitle")}
                  >
                    <ChevronLeft size={15} className="text-slate-900 group-hover:text-white transition-colors shrink-0" />
                    <span>{t("common.back")}</span>
                  </button>
                )}

                <div className="flex flex-col leading-tight select-none">
                  <span className="text-[9px] sm:text-[10px] font-extrabold uppercase text-slate-500 tracking-wider">
                    {t("documents.myLabel")}
                  </span>
                  <span className="text-xs sm:text-base font-black text-slate-900 tracking-tight">
                    {t("documents.documentsLabel")}
                  </span>
                </div>

                {isLoading ? (
                  <span className="flex items-center space-x-1 text-[10px] sm:text-[11px] text-blue-600 bg-blue-50 border border-blue-200 px-1.5 sm:px-2 py-0.5 rounded-full font-medium animate-pulse shrink-0">
                    <Loader2 size={11} className="animate-spin" />
                    <span className="hidden sm:inline">{t("documents.syncingShort")}</span>
                  </span>
                ) : (
                  <span className="flex items-center space-x-1 text-[10px] sm:text-[11px] font-bold text-slate-700 bg-white border border-slate-300 px-1.5 sm:px-2 py-0.5 rounded-full shadow-2xs shrink-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                    <span>{formatNumber(filteredDocs.length, i18n.language)}</span>
                  </span>
                )}
              </div>

              {/* 2. Barre de recherche réduite pour cohabiter avec le bouton Retour et le titre */}
              <div className="relative flex-1 min-w-[95px] max-w-[165px] sm:max-w-xs lg:max-w-md">
                <div className="absolute inset-y-0 left-0 pl-2.5 flex items-center pointer-events-none">
                  <Search size={14} className="text-slate-400" />
                </div>
                <input
                  type="text"
                  placeholder={t("documents.searchPlaceholder")}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-8 pr-7 py-1.5 sm:py-2 w-full border border-slate-300 rounded-lg text-xs sm:text-sm focus:ring-2 focus:ring-blue-500 outline-none bg-white text-slate-900 transition-all shadow-2xs placeholder:text-slate-400 font-medium"
                />
                {searchQuery && (
                  <button 
                    type="button"
                    onClick={() => setSearchQuery("")}
                    className="absolute inset-y-0 right-0 pr-2 flex items-center text-slate-400 hover:text-black cursor-pointer"
                    title={t("documents.clearSearch")}
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
            </div>

            {/* 3. Contrôles Vue Grille / Liste + Bouton Trier + Actions de création espacées */}
            <div className="flex items-center gap-2 sm:gap-3 flex-nowrap overflow-x-auto scrollbar-none py-1">
              {/* Toggle Grille / Liste */}
              <div className="flex items-center gap-1 bg-white p-0.5 rounded-lg border border-slate-300 shadow-2xs shrink-0">
                <button
                  type="button"
                  onClick={() => setViewLayout("grid")}
                  title={t("documents.gridView")}
                  className={`h-7 px-2 rounded-md transition-all cursor-pointer flex items-center justify-center ${viewLayout === "grid" ? "bg-slate-900 text-white font-bold" : "text-slate-700 hover:bg-slate-100"}`}
                >
                  <LayoutGrid size={14} />
                </button>
                <button
                  type="button"
                  onClick={() => setViewLayout("list")}
                  title={t("documents.listView")}
                  className={`h-7 px-2 rounded-md transition-all cursor-pointer flex items-center justify-center ${viewLayout === "list" ? "bg-slate-900 text-white font-bold" : "text-slate-700 hover:bg-slate-100"}`}
                >
                  <List size={14} />
                </button>
              </div>

              {/* Bouton de Tri compact */}
              <div ref={sortMenuRef} className="shrink-0">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsSortMenuOpen(prev => !prev);
                  }}
                  title={t("documents.sortDocuments")}
                  className={`h-8 px-2.5 rounded-lg border transition-all cursor-pointer shadow-2xs flex items-center justify-center gap-1.5 text-xs font-bold ${
                    isSortMenuOpen
                      ? "bg-slate-900 text-white border-slate-900"
                      : "bg-white text-slate-800 hover:bg-slate-50 border-slate-300"
                  }`}
                >
                  <ArrowUpDown size={13} />
                  <span>{t("documents.sortShort")}</span>
                </button>
              </div>

              <div className="h-6 w-px bg-slate-300 mx-0.5 shrink-0" />

              {/* Actions de création (Nouveau document, Visuel vierge, Importer PDF) */}
              <input
                type="file"
                ref={pdfInputRef}
                accept="application/pdf,.pdf"
                onChange={handlePdfUpload}
                className="hidden"
              />

              <button 
                type="button"
                onClick={onCreateNewDocument}
                className="flex items-center justify-center space-x-1.5 bg-slate-900 text-white hover:bg-slate-800 px-3 sm:px-3.5 h-8 rounded-lg text-xs font-bold transition-all shadow-2xs hover:shadow-xs active:scale-95 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus size={14} />
                <span>{t("documents.newShort")}</span>
              </button>

              <button 
                type="button"
                onClick={() => {
                  if (onOpenPdfImport) {
                    onOpenPdfImport();
                  } else {
                    pdfInputRef.current?.click();
                  }
                }}
                className="flex items-center justify-center space-x-1.5 bg-white text-slate-800 border border-slate-300 hover:bg-slate-50 px-3 h-8 rounded-lg text-xs font-bold transition-all shadow-2xs hover:shadow-xs active:scale-95 cursor-pointer whitespace-nowrap shrink-0"
                title={t("documents.importPdfTitle")}
              >
                <FileText size={14} className="text-blue-600" />
                <span>{t("documents.importPdfShort")}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* MODAL DU FORMAT VISUEL */}
      {isVisualFormatMenuOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-md overflow-hidden animate-in fade-in zoom-in duration-200">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-bold text-slate-800">{t("documents.visualFormatModalTitle")}</h3>
              <button 
                type="button"
                onClick={() => setIsVisualFormatMenuOpen(false)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
                title={t("common.close")}
                aria-label={t("common.close")}
              >
                ✕
              </button>
            </div>
            <div className="p-4 space-y-2 max-h-[70vh] overflow-y-auto">
              {visualFormats.map(format => (
                <button
                  key={format.id}
                  onClick={() => {
                    setIsVisualFormatMenuOpen(false);
                    if (onCreateNewVisual) {
                      onCreateNewVisual(format.width, format.height, format.id);
                    }
                  }}
                  className="w-full flex items-center justify-between p-3 rounded-lg bg-white text-black border border-black hover:bg-black hover:text-white hover:border-black transition-all group text-left cursor-pointer shadow-[0_2px_8px_rgba(0,0,0,0.08)]"
                >
                  <div>
                    <div className="font-bold text-sm text-black group-hover:text-white transition-colors">
                      {t(format.labelKey, {
                        width: formatNumber(format.width, i18n.language),
                        height: formatNumber(format.height, i18n.language)
                      })}
                    </div>
                    <div className="text-xs text-slate-500 group-hover:text-slate-300 transition-colors">
                      {t("documents.dimensionsPx", {
                        width: formatNumber(format.width, i18n.language),
                        height: formatNumber(format.height, i18n.language)
                      })}
                    </div>
                  </div>
                  <div className="text-black group-hover:text-white font-bold transition-colors">
                    →
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* SECTION DES DOCUMENTS: Arrière-plan blanc */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-white">


        {/* Barre horizontale de tri isolée (entre les boutons du haut et la liste des documents, sans aucune superposition) */}
        {isSortMenuOpen && (
          <div
            className="mb-3 p-2 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between gap-2 shadow-2xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none py-0.5">
              <span className="text-[10px] font-extrabold text-slate-500 uppercase tracking-wider px-1.5 shrink-0">
                {t("documents.sortPrefix")}
              </span>
              {[
                { id: "date_desc", label: t("documents.sortNewest") },
                { id: "date_asc", label: t("documents.sortOldest") },
                { id: "title_asc", label: t("documents.sortTitleAsc") },
                { id: "title_desc", label: t("documents.sortTitleDesc") },
                { id: "type", label: t("documents.sortType") },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    setSortBy(opt.id as any);
                    setIsSortMenuOpen(false);
                  }}
                  className={`px-2.5 py-1 text-[11px] rounded-lg flex items-center gap-1 cursor-pointer transition-all whitespace-nowrap shrink-0 border ${
                    sortBy === opt.id
                      ? "bg-blue-600 text-white border-blue-600 font-bold shadow-2xs"
                      : "bg-white text-slate-700 border-slate-200 hover:bg-black hover:text-white hover:border-black font-semibold"
                  }`}
                >
                  <span>{opt.label}</span>
                  {sortBy === opt.id && <Check size={11} className="text-white shrink-0" />}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setIsSortMenuOpen(false);
              }}
              className="w-6 h-6 rounded-md bg-white border border-slate-200 text-slate-500 hover:text-black hover:bg-slate-100 flex items-center justify-center text-xs shrink-0 cursor-pointer"
              title={t("documents.closeSort")}
              aria-label={t("documents.closeSort")}
            >
              ✕
            </button>
          </div>
        )}

        {isLoading && documents.length === 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 animate-pulse">
            {[1, 2, 3, 4, 5, 6].map(n => (
              <div key={n} className="bg-white border border-slate-200 rounded-xl overflow-hidden h-64 flex flex-col">
                <div className="h-40 bg-slate-100 flex items-center justify-center">
                  <FileText size={36} className="text-slate-200" />
                </div>
                <div className="p-4 flex-1 flex flex-col justify-between">
                  <div className="space-y-2.5">
                    <div className="h-4 bg-slate-200 rounded w-3/4" />
                    <div className="h-3 bg-slate-100 rounded w-1/3" />
                  </div>
                  <div className="h-3 bg-slate-100 rounded w-1/4 mt-4" />
                </div>
              </div>
            ))}
          </div>
        ) : documents.length === 0 ? (
          <div className="text-center text-slate-500 py-16 flex flex-col items-center justify-center h-full">
            <div className="w-20 h-20 bg-white border border-slate-200 rounded-full flex items-center justify-center shadow-xs mb-4">
              <FileText size={40} className="text-slate-300" />
            </div>
            <h3 className="text-lg font-bold text-slate-800 mb-2">{t("documents.noDocuments")}</h3>
            <p className="text-sm max-w-sm">{t("documents.blankDocument")}</p>
          </div>
        ) : viewLayout === "list" ? (
          /* VUE EN LISTE ÉLÉGANTE (Inspirée de l'image 3) */
          <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100 overflow-hidden shadow-2xs">
            {filteredDocs.map(doc => (
              <div
                key={doc.id}
                onClick={() => onSelectDocument(doc.id)}
                className="flex items-center justify-between p-3.5 sm:p-4 hover:bg-slate-50/80 transition-colors cursor-pointer group relative"
              >
                <div className="flex items-center space-x-3.5 min-w-0 flex-1">
                  {/* Miniature carrée arrondie */}
                  <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-lg bg-slate-100 border border-slate-200 overflow-hidden shrink-0 flex items-center justify-center relative shadow-2xs">
                    {renderDocumentPreview(doc)}
                  </div>

                  {/* Métadonnées du document */}
                  <div className="min-w-0 flex-1 pr-2">
                    <h3 className="font-bold text-slate-900 text-sm sm:text-base truncate group-hover:text-blue-600 transition-colors">
                      {doc.title || t("documents.untitledProject")}
                    </h3>
                    <div className="flex items-center gap-2 mt-1 flex-wrap">
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500">
                        <Lock size={11} className="text-slate-400" />
                        <span>{t("documents.privateLabel")}</span>
                      </span>
                      <span className="text-slate-300">•</span>
                      <span className="text-[11px] text-slate-500 font-medium">
                        {doc.type ? getDocumentTypeLabel(doc.type, t, i18n.language) : t("documents.fallbackDocument")}
                      </span>
                      <span className="text-slate-300">•</span>
                      <span className="text-[11px] text-slate-400 font-mono">
                        {formatDate(doc.updatedAt || doc.createdAt || Date.now(), i18n.language)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Actions droites */}
                <div className="flex items-center space-x-1 shrink-0" onClick={e => e.stopPropagation()}>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setPreviewDoc(doc);
                      setPreviewPageIndex(0);
                    }}
                    className="p-2 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
                    title={t("documents.quickPreview")}
                  >
                    <Maximize2 size={16} />
                  </button>

                  <div className="relative">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveMenuDocId(activeMenuDocId === doc.id ? null : doc.id);
                      }}
                      className="p-2 text-slate-400 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                      title={t("documents.moreActions")}
                    >
                      <MoreVertical size={16} />
                    </button>

                    {activeMenuDocId === doc.id && (
                      <div className="absolute right-0 top-full mt-1 w-44 bg-white rounded-xl shadow-xl border border-slate-200 py-1.5 z-30 animate-in fade-in zoom-in-95 duration-150">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveMenuDocId(null);
                            onSelectDocument(doc.id);
                          }}
                          className="w-full text-left px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-blue-600 flex items-center gap-2 cursor-pointer"
                        >
                          <ExternalLink size={14} />
                          <span>{t("documents.openInEditor")}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveMenuDocId(null);
                            setPreviewDoc(doc);
                            setPreviewPageIndex(0);
                          }}
                          className="w-full text-left px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-blue-600 flex items-center gap-2 cursor-pointer"
                        >
                          <Maximize2 size={14} />
                          <span>{t("documents.fullscreenPreview")}</span>
                        </button>
                        {onDuplicateDocument && (
                          <button
                            type="button"
                            onClick={() => {
                              setActiveMenuDocId(null);
                              onDuplicateDocument(doc);
                            }}
                            className="w-full text-left px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-blue-600 flex items-center gap-2 cursor-pointer"
                          >
                            <Copy size={14} />
                            <span>{t("documents.duplicate")}</span>
                          </button>
                        )}
                        <div className="my-1 border-t border-slate-100" />
                        <button
                          type="button"
                          onClick={() => {
                            setActiveMenuDocId(null);
                            setDocToDelete(doc.id);
                          }}
                          className="w-full text-left px-3.5 py-2 text-xs font-semibold text-red-600 hover:bg-red-50 flex items-center gap-2 cursor-pointer"
                        >
                          <Trash2 size={14} />
                          <span>{t("common.delete")}</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          /* VUE EN GRILLE DESIGN MODERNE PRO */
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-5">
            {filteredDocs.map(doc => (
              <div 
                key={doc.id} 
                className="bg-white border-2 border-slate-200 hover:border-blue-600 rounded-xl overflow-hidden hover:shadow-xl transition-all group cursor-pointer flex flex-col shadow-xs"
                onClick={() => onSelectDocument(doc.id)}
              >
                {/* Visual Document Page Preview */}
                <div className="h-56 sm:h-60 bg-slate-50 border-b border-slate-200/90 relative overflow-hidden shrink-0 flex flex-col items-center justify-center">
                  {isDossierDoc(doc) && (
                    <div className="absolute top-2.5 left-2.5 z-10 bg-amber-600 text-white font-black text-[10px] px-2.5 py-1 rounded shadow-md flex items-center space-x-1 uppercase tracking-wider">
                      <FolderArchive size={12} />
                      <span>{t("documents.dossierPages", { count: formatNumber(doc.pageBackgrounds?.length || 1, i18n.language) })}</span>
                    </div>
                  )}

                  {/* Bouton Aperçu Rapide (Zoom) en haut à droite */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setPreviewDoc(doc);
                      setPreviewPageIndex(0);
                    }}
                    className="absolute top-2.5 right-2.5 z-10 w-8 h-8 rounded-full bg-white/90 backdrop-blur-xs text-slate-700 hover:text-blue-600 hover:bg-white shadow-md flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer border border-slate-200/80"
                    title={t("documents.quickPreview")}
                  >
                    <Maximize2 size={14} />
                  </button>

                  {/* Contenu réel du document avec fond blanc et ombrage papier */}
                  <div className="w-full h-full flex items-center justify-center p-2">
                    <div className="w-full h-full max-h-full max-w-full bg-white rounded shadow-sm border border-slate-200/60 overflow-hidden flex items-center justify-center">
                      {renderDocumentPreview(doc)}
                    </div>
                  </div>

                  {/* Badge Ouvrir au survol */}
                  <div className="absolute bottom-2.5 right-2.5 opacity-0 group-hover:opacity-100 transition-opacity z-10 pointer-events-none">
                    <span className="bg-blue-600 text-white text-[11px] font-bold px-3 py-1.5 rounded-lg shadow-md flex items-center gap-1.5">
                      {t("documents.openShort")} <ArrowRight size={12} />
                    </span>
                  </div>
                </div>
                
                {/* Document Metadata Footer */}
                <div className="p-3.5 bg-white flex-1 flex flex-col justify-between">
                  <div>
                    <h3 className="font-bold text-slate-900 text-sm mb-1 truncate group-hover:text-blue-600 transition-colors">
                      {doc.title || t("documents.untitledProject")}
                    </h3>
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-500 font-semibold">
                      <Lock size={10} className="text-slate-400" />
                      <span>{t("documents.privateLabel")}</span>
                      <span className="text-slate-300">•</span>
                      <span className="uppercase tracking-wider">{doc.type ? getDocumentTypeLabel(doc.type, t, i18n.language) : t("documents.fallbackDocument")}</span>
                    </div>
                  </div>
                  
                  <div className="flex justify-between items-center mt-3 pt-2.5 border-t border-slate-100" onClick={e => e.stopPropagation()}>
                    <span className="text-[11px] text-slate-400 font-mono">
                      {formatDate(doc.updatedAt || doc.createdAt || Date.now(), i18n.language)}
                    </span>

                    <div className="flex items-center space-x-1">
                      {onDuplicateDocument && (
                        <button 
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDuplicateDocument(doc);
                          }}
                          className="text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors p-1.5 rounded-lg cursor-pointer"
                          title={t("documents.duplicate")}
                        >
                          <Copy size={15} />
                        </button>
                      )}

                      <button 
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setDocToDelete(doc.id);
                        }}
                        className="text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors p-1.5 rounded-lg cursor-pointer"
                        title={t("common.delete")}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Fixed Bottom Announcement Banner */}
      <div className="w-full shrink-0 z-30 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800">
        <AdBanner className="w-full shadow-xs" />
      </div>

      {/* MODAL APERÇU GRAND FORMAT PLEIN ÉCRAN SUR TOUS LES APPAREILS */}
      {previewDoc && (
        <div 
          className="fixed inset-0 z-50 flex flex-col bg-slate-950 w-full h-full animate-in fade-in duration-150"
          onClick={() => setPreviewDoc(null)}
        >
          <div 
            className="bg-white w-full h-full flex flex-col overflow-hidden"
            onClick={e => e.stopPropagation()}
          >
            {/* Header du modal plein écran */}
            <div className="px-4 sm:px-6 py-3 border-b border-slate-200 flex items-center justify-between bg-white shrink-0">
              <div className="flex items-center space-x-3 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                  <FileText size={18} />
                </div>
                <div className="min-w-0">
                  <h3 className="font-bold text-slate-900 text-sm sm:text-base truncate">
                    {previewDoc.title || t("documents.untitledDoc")}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {previewDoc.type ? getDocumentTypeLabel(previewDoc.type, t, i18n.language) : t("documents.fallbackDocument")} • {t("documents.modifiedOn", { date: formatDate(previewDoc.updatedAt || previewDoc.createdAt || Date.now(), i18n.language) })}
                  </p>
                </div>
              </div>

              <div className="flex items-center space-x-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    const id = previewDoc.id;
                    setPreviewDoc(null);
                    onSelectDocument(id);
                  }}
                  className="px-3.5 py-1.5 bg-white text-black border border-black hover:bg-black hover:text-white hover:border-black rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 shadow-[0_2px_8px_rgba(0,0,0,0.08)] hover:shadow-md cursor-pointer group"
                >
                  <ExternalLink size={14} className="text-black group-hover:text-white transition-colors" />
                  <span className="hidden sm:inline">{t("documents.openInEditor")}</span>
                  <span className="sm:hidden">{t("documents.openShort")}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewDoc(null)}
                  className="p-1.5 bg-white text-black border border-black hover:bg-black hover:text-white hover:border-black rounded-lg transition-all shadow-[0_2px_8px_rgba(0,0,0,0.08)] cursor-pointer"
                  title={t("documents.closePreview")}
                  aria-label={t("documents.closePreview")}
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Zone centrale plein écran : Grande feuille de document */}
            <div className="flex-1 bg-slate-100 p-2 sm:p-4 overflow-y-auto flex items-center justify-center relative min-h-0">
              {/* Feuille de document blanche au centre */}
              <div className="w-full max-w-4xl h-full max-h-[78vh] bg-white rounded-xl shadow-lg border border-slate-200 overflow-hidden relative flex flex-col justify-center items-center">
                {currentPreviewPage ? (
                  currentPreviewPage.type === "image" ? (
                    <img 
                      src={currentPreviewPage.content} 
                      alt={previewDoc.title || t("documents.previewAlt")} 
                      className="w-full h-full object-contain p-2"
                      referrerPolicy="no-referrer"
                    />
                  ) : currentPreviewPage.type === "cover" ? (
                    <div className="w-full h-full transform scale-75 origin-top pointer-events-none">
                      <CoverRenderer doc={previewDoc} />
                    </div>
                  ) : (
                    renderDocumentPreview(previewDoc)
                  )
                ) : (
                  renderDocumentPreview(previewDoc)
                )}
              </div>

              {/* Boutons de pagination de pages (si multi-pages) */}
              {previewPages.length > 1 && (
                <>
                  <button
                    type="button"
                    disabled={previewPageIndex <= 0}
                    onClick={() => setPreviewPageIndex(prev => Math.max(0, prev - 1))}
                    className="absolute left-4 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/90 hover:bg-white text-slate-700 disabled:opacity-30 disabled:pointer-events-none shadow-lg flex items-center justify-center border border-slate-200 cursor-pointer"
                    title={t("common.previous")}
                    aria-label={t("common.previous")}
                  >
                    <ChevronLeft size={20} />
                  </button>
                  <button
                    type="button"
                    disabled={previewPageIndex >= previewPages.length - 1}
                    onClick={() => setPreviewPageIndex(prev => Math.min(previewPages.length - 1, prev + 1))}
                    className="absolute right-4 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/90 hover:bg-white text-slate-700 disabled:opacity-30 disabled:pointer-events-none shadow-lg flex items-center justify-center border border-slate-200 cursor-pointer"
                    title={t("common.next")}
                    aria-label={t("common.next")}
                  >
                    <ChevronRight size={20} />
                  </button>
                </>
              )}
            </div>

            {/* Carrousel horizontal de vignettes en bas (comme Image 2) */}
            <div className="px-5 py-3 border-t border-slate-200 bg-white flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center space-x-2 overflow-x-auto scrollbar-none py-1 flex-1">
                {previewPages.length > 1 ? (
                  previewPages.map((page, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setPreviewPageIndex(idx)}
                      className={`h-16 w-12 rounded-md border-2 overflow-hidden shrink-0 transition-all cursor-pointer bg-white relative ${previewPageIndex === idx ? "border-blue-600 shadow-md ring-2 ring-blue-100" : "border-slate-200 hover:border-slate-400 opacity-70"}`}
                    >
                      {page.type === "image" ? (
                        <img src={page.content} alt={t("documents.pageNumber", { number: formatNumber(idx + 1, i18n.language) })} className="w-full h-full object-cover" />
                      ) : (
                        <div className="w-full h-full p-1 bg-white text-[6px] text-slate-400 leading-none overflow-hidden">
                          {t("documents.pageNumber", { number: formatNumber(idx + 1, i18n.language) })}
                        </div>
                      )}
                      <span className="absolute bottom-0.5 right-0.5 bg-slate-900/80 text-white text-[8px] font-bold px-1 rounded">
                        {formatNumber(idx + 1, i18n.language)}
                      </span>
                    </button>
                  ))
                ) : (
                  <span className="text-xs text-slate-500 font-medium">
                    {t("documents.pageOfTotal", {
                      current: formatNumber(1, i18n.language),
                      total: formatNumber(1, i18n.language)
                    })}
                  </span>
                )}
              </div>

              <div className="flex items-center space-x-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    const id = previewDoc.id;
                    setPreviewDoc(null);
                    onSelectDocument(id);
                  }}
                  className="px-4 py-2 bg-white text-black border border-black hover:bg-black hover:text-white hover:border-black rounded-lg text-xs font-bold transition-all shadow-[0_2px_8px_rgba(0,0,0,0.08)] hover:shadow-md cursor-pointer flex items-center gap-1.5 group"
                >
                  <ExternalLink size={14} className="text-black group-hover:text-white transition-colors" />
                  <span>{t("documents.openInEditor")}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {docToDelete && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 animate-fade-in p-4" onClick={() => setDocToDelete(null)}>
          <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden animate-slide-up" onClick={e => e.stopPropagation()}>
            <div className="p-6 text-center flex flex-col items-center">
              <div className="w-16 h-16 rounded-full bg-red-50 dark:bg-red-900/30 text-red-500 flex items-center justify-center mb-4">
                <Trash2 size={32} />
              </div>
              <h3 className="text-xl font-bold text-slate-800 dark:text-slate-100 mb-2">{t("documents.deleteProjectTitle")}</h3>
              <p className="text-slate-500 dark:text-slate-400 text-sm mb-6">
                {t("documents.deleteProjectConfirm")}
              </p>
              
              <div className="flex items-center justify-center space-x-3 w-full">
                <button
                  type="button"
                  onClick={() => setDocToDelete(null)}
                  className="flex-1 py-2.5 text-sm font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 rounded-xl transition-colors cursor-pointer"
                >
                  {t("common.cancel")}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onDeleteDocument(docToDelete);
                    setDocToDelete(null);
                  }}
                  className="flex-1 py-2.5 text-sm font-semibold text-white bg-red-500 hover:bg-red-600 rounded-xl transition-colors cursor-pointer shadow-sm"
                >
                  {t("common.delete")}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

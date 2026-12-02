import React, { useState, useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { sanitizeRichHtml } from "../lib/sanitizeHtml";
import {
  LayoutTemplate,
  Plus,
  Search,
  Trash2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Save,
  Star,
  Globe,
  Eye,
  Sliders,
  Sparkles,
  FilePlus2,
  FileCheck2,
  Clock,
  Upload,
  Printer,
  X,
  Palette,
  Type,
  Maximize2,
} from "lucide-react";
import {
  PROFESSIONAL_TEMPLATES_CATALOG,
  TEMPLATE_CATEGORIES,
  TEMPLATE_LANGUAGES,
  TEMPLATE_PALETTES,
  TEMPLATE_FORMATS,
  BUILTIN_PORTRAIT_AVATARS,
  ProfessionalTemplateItem,
  TemplateFamilyCode,
  SupportedTemplateLang,
  CustomTemplateData,
  TemplateLayerAdjustment,
  CustomFloatingLayer,
  createDefaultCustomData,
  renderProfessionalTemplatePages,
} from "../data/professionalTemplatesEngine";
import { USER_SYNC_UPDATED_EVENT, pushUserSyncState } from "../lib/userSyncService";

interface CustomUserTemplate {
  id: string;
  name: string;
  category: string;
  content: string;
  isCustom: true;
}

export interface GeneratedTemplateDocumentPayload {
  title: string;
  content: string;
  pageDimensions: { width: number; height: number }[];
  isVisual?: boolean;
  visualWidth?: number;
  visualHeight?: number;
}

interface TemplatesPanelProps {
  onInsertTemplate: (content: string) => void;
  onCreateNewDocumentFromTemplate?: (payload: GeneratedTemplateDocumentPayload) => void;
  onApplyTemplateToCurrentDoc?: (payload: GeneratedTemplateDocumentPayload) => void;
  onLaunchMailMerge?: (
    payload: GeneratedTemplateDocumentPayload,
    templateMeta?: { templateId?: string; templateName?: string; preservePayload?: boolean }
  ) => void;
}

const CATEGORY_EMOJI_MAP: Record<string, string> = {
  A_CV: "👤",
  B_LETTERS: "✉️",
  C_CARDS: "🪪",
  D_CERTS: "🏆",
  E_ADMIN: "🏛️",
  F_FINANCE: "🧾",
  G_HR: "👥",
  H_REPORTS: "📊",
  I_LEGAL: "⚖️",
  J_ACADEMIC: "🎓",
  K_MARKETING: "📣",
  L_CORPORATE: "🏢",
  M_RESTAURANT: "🍽️",
  N_EVENTS: "🎉",
  O_HEALTH: "🏥",
  P_PERSONAL: "🗓️",
  Q_VISUAL: "🎨",
};

const FONT_OPTIONS = [
  { id: "'Plus Jakarta Sans', sans-serif", labelKey: "templatesPanel.fontModern" },
  { id: "'Outfit', sans-serif", labelKey: "templatesPanel.fontGeometric" },
  { id: "'Manrope', sans-serif", labelKey: "templatesPanel.fontCorporate" },
  { id: "'Playfair Display', Georgia, serif", labelKey: "templatesPanel.fontEditorial" },
  { id: "'Cormorant Garamond', Georgia, serif", labelKey: "templatesPanel.fontInstitutional" },
  { id: "'Cairo', 'Plus Jakarta Sans', sans-serif", labelKey: "templatesPanel.fontArabic" },
];

export default function TemplatesPanel({
  onInsertTemplate,
  onCreateNewDocumentFromTemplate,
  onApplyTemplateToCurrentDoc,
  onLaunchMailMerge,
}: TemplatesPanelProps) {
  const { t } = useTranslation();
  // Search & Filtering States
  const [searchQuery, setSearchQuery] = useState("");
  const [activeFamily, setActiveFamily] = useState<TemplateFamilyCode>("ALL");
  const [activeSubcategory, setActiveSubcategory] = useState<string>("ALL");
  const [selectedStyleFilter, setSelectedStyleFilter] = useState<string>("ALL");
  const [selectedFormatFilter, setSelectedFormatFilter] = useState<string>("ALL");
  const [docLang, setDocLang] = useState<SupportedTemplateLang>("fr");
  const [viewFilterMode, setViewFilterMode] = useState<"all" | "favorites" | "recent" | "custom">("all");

  // Favorites, Recents & Legacy Custom Templates Preserved in localStorage
  const [favoriteIds, setFavoriteIds] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem("favorite_templates") || "[]");
    } catch {
      return [];
    }
  });

  const [recentIds, setRecentIds] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem("recent_templates_v2") || "[]");
    } catch {
      return [];
    }
  });

  const [customTemplates, setCustomTemplates] = useState<CustomUserTemplate[]>(() => {
    try {
      return JSON.parse(localStorage.getItem("custom_templates") || "[]");
    } catch {
      return [];
    }
  });

  // Custom Template Creation Modal
  const [showCreateCustomModal, setShowCreateCustomModal] = useState(false);
  const [newCustomName, setNewCustomName] = useState("");
  const [newCustomCategory, setNewCustomCategory] = useState(() => t("templatesPanel.defaultCustomCategory"));
  const [newCustomHtml, setNewCustomHtml] = useState("");

  // Guided Studio Modal State
  const [activeStudioTemplate, setActiveStudioTemplate] = useState<ProfessionalTemplateItem | null>(null);
  const [studioTab, setStudioTab] = useState<"identity" | "content" | "design" | "layers">("identity");
  const [studioPaletteId, setStudioPaletteId] = useState<string>("royal-electric");
  const [studioFormatId, setStudioFormatId] = useState<string>("a4-portrait");
  const [studioFontFamily, setStudioFontFamily] = useState<string>(FONT_OPTIONS[0].id);
  const [studioShowCropMarks, setStudioShowCropMarks] = useState<boolean>(false);
  const [studioPreviewPageIdx, setStudioPreviewPageIdx] = useState<number>(0);
  const [studioCustomData, setStudioCustomData] = useState<CustomTemplateData>(() => createDefaultCustomData());
  const [confirmOverwriteOpen, setConfirmOverwriteOpen] = useState<boolean>(false);
  const [selectedStudioLayerId, setSelectedStudioLayerId] = useState<string>("header");
  const [selectedStudioLayerLabel, setSelectedStudioLayerLabel] = useState<string>(() => t("templatesPanel.defaultLayerHeader"));
  const [newFloatingLayerText, setNewFloatingLayerText] = useState<string>("");
  const [newFloatingLayerType, setNewFloatingLayerType] = useState<"text" | "badge">("badge");
  const [showFormatCardsPopover, setShowFormatCardsPopover] = useState<boolean>(false);
  const [openCardMenuId, setOpenCardMenuId] = useState<string | null>(null);

  // Reset subcategory when family changes
  useEffect(() => {
    setActiveSubcategory("ALL");
    setOpenCardMenuId(null);
  }, [activeFamily]);

  // Listen for cross-device tool sync updates (favorites, recents, custom templates)
  useEffect(() => {
    const handleSyncUpdated = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail;
      if (!detail) return;
      if (Array.isArray(detail.favoriteTemplates)) setFavoriteIds(detail.favoriteTemplates);
      if (Array.isArray(detail.recentTemplates)) setRecentIds(detail.recentTemplates);
      if (Array.isArray(detail.customTemplates)) setCustomTemplates(detail.customTemplates);
    };
    window.addEventListener(USER_SYNC_UPDATED_EVENT, handleSyncUpdated);
    return () => window.removeEventListener(USER_SYNC_UPDATED_EVENT, handleSyncUpdated);
  }, []);

  const toggleFavorite = (id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const next = favoriteIds.includes(id)
      ? favoriteIds.filter((item) => item !== id)
      : [...favoriteIds, id];
    setFavoriteIds(next);
    try {
      localStorage.setItem("favorite_templates", JSON.stringify(next));
    } catch {}
    void pushUserSyncState({ favoriteTemplates: next });
  };

  const recordRecentTemplate = (id: string) => {
    const next = [id, ...recentIds.filter((item) => item !== id)].slice(0, 12);
    setRecentIds(next);
    try {
      localStorage.setItem("recent_templates_v2", JSON.stringify(next));
    } catch {}
    void pushUserSyncState({ recentTemplates: next });
  };

  const openGuidedStudio = (tpl: ProfessionalTemplateItem) => {
    recordRecentTemplate(tpl.id);
    const initialFmtId = selectedFormatFilter !== "ALL" ? selectedFormatFilter : tpl.defaultFormatId;
    setActiveStudioTemplate(tpl);
    setStudioPaletteId(tpl.defaultPaletteId);
    setStudioFormatId(initialFmtId);
    const langMeta = TEMPLATE_LANGUAGES.find((l) => l.code === docLang);
    setStudioFontFamily(langMeta?.defaultFont || FONT_OPTIONS[0].id);
    setStudioPreviewPageIdx(0);
    setStudioTab("identity");
    setSelectedStudioLayerId("header");
    setSelectedStudioLayerLabel(t("templatesPanel.defaultLayerHeaderMain"));
    const fmtSpec = TEMPLATE_FORMATS.find((f) => f.id === initialFmtId);
    setStudioShowCropMarks(Boolean(fmtSpec?.isPrintCard));
    setStudioCustomData(createDefaultCustomData(tpl.seedData));
    setConfirmOverwriteOpen(false);
  };

  const activeCategoryMeta = useMemo(
    () => TEMPLATE_CATEGORIES.find((c) => c.code === activeFamily) || TEMPLATE_CATEGORIES[0],
    [activeFamily]
  );

  const filteredCatalog = useMemo(() => {
    const baseList = PROFESSIONAL_TEMPLATES_CATALOG.filter((tpl) => {
      if (viewFilterMode === "favorites" && !favoriteIds.includes(tpl.id)) return false;
      if (viewFilterMode === "recent" && !recentIds.includes(tpl.id)) return false;
      if (activeFamily !== "ALL" && tpl.family !== activeFamily) return false;
      if (activeSubcategory !== "ALL" && tpl.subcategory !== activeSubcategory) return false;
      if (selectedStyleFilter !== "ALL" && tpl.styleTag !== selectedStyleFilter) return false;
      if (selectedFormatFilter !== "ALL") {
        const exactMatch = tpl.defaultFormatId === selectedFormatFilter;
        const letterFallback =
          (selectedFormatFilter === "us-letter" || selectedFormatFilter === "us-legal") &&
          tpl.defaultFormatId === "a4-portrait";
        if (!exactMatch && !letterFallback) return false;
      }

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchName = tpl.name.toLowerCase().includes(q);
        const matchSub = tpl.subcategory.toLowerCase().includes(q);
        const matchDesc = tpl.description.toLowerCase().includes(q);
        const matchStyle = tpl.styleTag.toLowerCase().includes(q);
        return matchName || matchSub || matchDesc || matchStyle;
      }
      return true;
    });

    return baseList;
  }, [
    viewFilterMode,
    favoriteIds,
    recentIds,
    activeFamily,
    activeSubcategory,
    selectedStyleFilter,
    selectedFormatFilter,
    searchQuery,
  ]);

  // Build final document payload from a template + custom data
  const buildTemplatePayload = (
    tpl: ProfessionalTemplateItem,
    dataToUse: CustomTemplateData,
    paletteId: string,
    formatId: string,
    fontFam: string,
    cropMarks: boolean
  ): GeneratedTemplateDocumentPayload => {
    const palette = TEMPLATE_PALETTES.find((p) => p.id === paletteId) || TEMPLATE_PALETTES[0];
    const format = TEMPLATE_FORMATS.find((f) => f.id === formatId) || TEMPLATE_FORMATS[0];
    const pagesHtml = renderProfessionalTemplatePages(tpl, dataToUse, {
      lang: docLang,
      palette,
      format,
      fontFamily: fontFam,
      showPrintCropMarks: cropMarks,
    });
    const dimensions = pagesHtml.map(() => ({
      width: format.widthPx,
      height: format.heightPx,
    }));
    const isNonStandardA4 = format.id !== "a4-portrait";
    return {
      title: `${tpl.name} — ${dataToUse.fullName || dataToUse.organizationName}`,
      content: JSON.stringify(pagesHtml),
      pageDimensions: dimensions,
      isVisual: isNonStandardA4,
      visualWidth: format.widthPx,
      visualHeight: format.heightPx,
    };
  };

  const handleQuickUseTemplate = (tpl: ProfessionalTemplateItem, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    recordRecentTemplate(tpl.id);
    const defaultData = createDefaultCustomData(tpl.seedData);
    const targetFmtId = selectedFormatFilter !== "ALL" ? selectedFormatFilter : tpl.defaultFormatId;
    const payload = buildTemplatePayload(
      tpl,
      defaultData,
      tpl.defaultPaletteId,
      targetFmtId,
      TEMPLATE_LANGUAGES.find((l) => l.code === docLang)?.defaultFont || FONT_OPTIONS[0].id,
      false
    );
    if (onCreateNewDocumentFromTemplate) {
      onCreateNewDocumentFromTemplate(payload);
    } else {
      onInsertTemplate(payload.content);
    }
  };

  const handleLaunchTemplateInMailMerge = (tpl: ProfessionalTemplateItem, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setOpenCardMenuId(null);
    recordRecentTemplate(tpl.id);
    const defaultData = createDefaultCustomData(tpl.seedData);
    const targetFmtId = selectedFormatFilter !== "ALL" ? selectedFormatFilter : tpl.defaultFormatId;
    const payload = buildTemplatePayload(
      tpl,
      defaultData,
      tpl.defaultPaletteId,
      targetFmtId,
      TEMPLATE_LANGUAGES.find((l) => l.code === docLang)?.defaultFont || FONT_OPTIONS[0].id,
      false
    );
    onLaunchMailMerge?.(payload, { templateId: tpl.id, templateName: tpl.name });
  };

  const handleStudioCreateNewDocument = () => {
    if (!activeStudioTemplate) return;
    const payload = buildTemplatePayload(
      activeStudioTemplate,
      studioCustomData,
      studioPaletteId,
      studioFormatId,
      studioFontFamily,
      studioShowCropMarks
    );
    setActiveStudioTemplate(null);
    if (onCreateNewDocumentFromTemplate) {
      onCreateNewDocumentFromTemplate(payload);
    } else {
      onInsertTemplate(payload.content);
    }
  };

  const handleStudioLaunchMailMerge = () => {
    if (!activeStudioTemplate || !onLaunchMailMerge) return;
    const mailMergeData = {
      ...studioCustomData,
      recipientAwardName: "{{designation}} {{nom_complet}}",
      recipientName: "{{designation}} {{nom_complet}}",
      referenceNumber: "{{numero}}",
    };
    const payload = buildTemplatePayload(
      activeStudioTemplate,
      mailMergeData,
      studioPaletteId,
      studioFormatId,
      studioFontFamily,
      studioShowCropMarks
    );
    const meta = {
      templateId: activeStudioTemplate.id,
      templateName: activeStudioTemplate.name,
      preservePayload: true,
    };
    setActiveStudioTemplate(null);
    onLaunchMailMerge(payload, meta);
  };

  const handleStudioApplyToActiveDoc = () => {
    if (!activeStudioTemplate) return;
    const payload = buildTemplatePayload(
      activeStudioTemplate,
      studioCustomData,
      studioPaletteId,
      studioFormatId,
      studioFontFamily,
      studioShowCropMarks
    );
    setConfirmOverwriteOpen(false);
    setActiveStudioTemplate(null);
    if (onApplyTemplateToCurrentDoc) {
      onApplyTemplateToCurrentDoc(payload);
    } else {
      onInsertTemplate(payload.content);
    }
  };

  const handleSaveCustomUserTemplate = () => {
    if (!newCustomName.trim() || !newCustomHtml.trim()) return;
    const created: CustomUserTemplate = {
      id: `custom_${Date.now()}`,
      name: newCustomName.trim(),
      category: newCustomCategory,
      content: `<div style="font-family:'Plus Jakarta Sans',sans-serif;padding:40px;line-height:1.6;">${newCustomHtml.replace(/\n/g, "<br/>")}</div>`,
      isCustom: true,
    };
    const next = [created, ...customTemplates];
    setCustomTemplates(next);
    try {
      localStorage.setItem("custom_templates", JSON.stringify(next));
    } catch {}
    void pushUserSyncState({ customTemplates: next });
    setNewCustomName("");
    setNewCustomHtml("");
    setShowCreateCustomModal(false);
    setViewFilterMode("custom");
  };

  const handleDeleteCustomTemplate = (id: string) => {
    const next = customTemplates.filter((c) => c.id !== id);
    setCustomTemplates(next);
    try {
      localStorage.setItem("custom_templates", JSON.stringify(next));
    } catch {}
    void pushUserSyncState({ customTemplates: next });
  };

  // Live Studio Rendered Pages
  const studioRenderedPages = useMemo(() => {
    if (!activeStudioTemplate) return [];
    const palette = TEMPLATE_PALETTES.find((p) => p.id === studioPaletteId) || TEMPLATE_PALETTES[0];
    const format = TEMPLATE_FORMATS.find((f) => f.id === studioFormatId) || TEMPLATE_FORMATS[0];
    return renderProfessionalTemplatePages(activeStudioTemplate, studioCustomData, {
      lang: docLang,
      palette,
      format,
      fontFamily: studioFontFamily,
      showPrintCropMarks: studioShowCropMarks,
    });
  }, [
    activeStudioTemplate,
    studioCustomData,
    docLang,
    studioPaletteId,
    studioFormatId,
    studioFontFamily,
    studioShowCropMarks,
  ]);

  const activeStudioFormatSpec = useMemo(
    () => TEMPLATE_FORMATS.find((f) => f.id === studioFormatId) || TEMPLATE_FORMATS[0],
    [studioFormatId]
  );

  // Category-first overview mode: shown initially when user opens Templates with no active filter
  const isCategoryOverviewMode =
    viewFilterMode === "all" &&
    activeFamily === "ALL" &&
    !searchQuery.trim() &&
    selectedStyleFilter === "ALL" &&
    selectedFormatFilter === "ALL";

  const categoryDirectoryCards = useMemo(() => {
    return TEMPLATE_CATEGORIES.filter((c) => c.code !== "ALL")
      .map((cat) => {
        const items = PROFESSIONAL_TEMPLATES_CATALOG.filter((tpl) => tpl.family === cat.code);
        const flagship = items.find((item) => item.isFeatured) || items[0] || null;
        if (!flagship) return null;
        const palette =
          TEMPLATE_PALETTES.find((p) => p.id === flagship.defaultPaletteId) || TEMPLATE_PALETTES[0];
        const format =
          TEMPLATE_FORMATS.find((f) => f.id === flagship.defaultFormatId) || TEMPLATE_FORMATS[0];
        const seedData = createDefaultCustomData(flagship.seedData);
        const pages = renderProfessionalTemplatePages(flagship, seedData, {
          lang: docLang,
          palette,
          format,
        });
        return {
          cat,
          count: items.length,
          flagship,
          format,
          previewHtml: pages[0] || "",
          emoji: CATEGORY_EMOJI_MAP[cat.code] || "📄",
        };
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null);
  }, [docLang]);

  return (
    <div className="w-full space-y-6 pb-12 select-none">
      {/* ====================================================================
          1. EN-TÊTE MONDIAL « DOCUMENTS TEMPLATE » & SÉLECTEUR DE LANGUE DU DOCUMENT
         ==================================================================== */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#071D5C] via-[#1353E8] to-[#4338CA] text-white p-6 sm:p-8 shadow-[0_20px_50px_-15px_rgba(19,83,232,0.45)] border border-white/15">
        <div className="pointer-events-none absolute -top-24 -right-24 w-80 h-80 rounded-full bg-cyan-400/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 left-1/3 w-80 h-80 rounded-full bg-amber-400/15 blur-3xl" />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div className="space-y-2.5 max-w-2xl">
            <div className="inline-flex items-center gap-2 text-xs font-bold tracking-wider uppercase text-cyan-200">
              <LayoutTemplate size={15} />
              <span>{t("templatesPanel.heroEyebrow")}</span>
            </div>
            <h2 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold tracking-tight leading-tight">
              {t("templatesPanel.heroTitle")}
            </h2>
            <p className="text-xs sm:text-sm text-blue-100/95 leading-relaxed">
              {t("templatesPanel.heroDesc")}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setShowCreateCustomModal(true)}
              className="px-4 py-2.5 rounded-xl bg-white text-[#0B2C8A] hover:bg-blue-50 text-xs font-extrabold inline-flex items-center gap-2 shadow-lg transition-all cursor-pointer"
            >
              <Plus size={15} />
              <span>{t("templatesPanel.createCustomBtn")}</span>
            </button>
          </div>
        </div>

        {/* Barre de personnalisation linguistique internationale (indépendante de la langue de l'interface) */}
        <div className="relative z-10 mt-6 pt-5 border-t border-white/15 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-bold text-blue-100 shrink-0">
            <Globe size={15} className="text-cyan-300" />
            <span>{t("templatesPanel.docLangLabel")}</span>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-1">
            {TEMPLATE_LANGUAGES.map((lang) => {
              const isSelected = docLang === lang.code;
              return (
                <button
                  key={lang.code}
                  type="button"
                  onClick={() => setDocLang(lang.code)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all flex items-center gap-1.5 cursor-pointer shrink-0 ${
                    isSelected
                      ? "bg-white text-[#0B2C8A] shadow-md scale-102"
                      : "bg-white/10 hover:bg-white/20 text-white border border-white/15"
                  }`}
                >
                  <span>{lang.flag}</span>
                  <span>{lang.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* ====================================================================
          2. BARRE DE RECHERCHE, VUES (TOUS / FAVORIS / RÉCENTS) & FILTRES
         ==================================================================== */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 p-4 sm:p-5 shadow-2xs space-y-4">
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
          {/* Search Input */}
          <div className="relative flex-1">
            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t("templatesPanel.searchPlaceholder")}
              className="w-full pl-10 pr-9 py-2.5 text-xs sm:text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:border-blue-600 focus:bg-white dark:focus:bg-slate-900 outline-none transition-all"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X size={14} />
              </button>
            )}
          </div>

          {/* Segmented View Switcher: Tous / Favoris / Récents / Mes Modèles */}
          <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl overflow-x-auto scrollbar-none shrink-0">
            <button
              type="button"
              onClick={() => setViewFilterMode("all")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                viewFilterMode === "all"
                  ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs"
                  : "text-slate-600 dark:text-slate-300 hover:text-slate-900"
              }`}
            >
              {t("templatesPanel.viewCatalog", { count: PROFESSIONAL_TEMPLATES_CATALOG.length })}
            </button>
            <button
              type="button"
              onClick={() => setViewFilterMode("favorites")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                viewFilterMode === "favorites"
                  ? "bg-white dark:bg-slate-900 text-amber-600 shadow-2xs"
                  : "text-slate-600 dark:text-slate-300 hover:text-slate-900"
              }`}
            >
              <Star size={13} className={viewFilterMode === "favorites" ? "fill-amber-500 text-amber-500" : ""} />
              <span>{t("templatesPanel.viewFavorites", { count: favoriteIds.length })}</span>
            </button>
            <button
              type="button"
              onClick={() => setViewFilterMode("recent")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                viewFilterMode === "recent"
                  ? "bg-white dark:bg-slate-900 text-blue-600 shadow-2xs"
                  : "text-slate-600 dark:text-slate-300 hover:text-slate-900"
              }`}
            >
              <Clock size={13} />
              <span>{t("templatesPanel.viewRecent", { count: recentIds.length })}</span>
            </button>
            {customTemplates.length > 0 && (
              <button
                type="button"
                onClick={() => setViewFilterMode("custom")}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                  viewFilterMode === "custom"
                    ? "bg-white dark:bg-slate-900 text-indigo-600 shadow-2xs"
                    : "text-slate-600 dark:text-slate-300 hover:text-slate-900"
                }`}
              >
                {t("templatesPanel.viewCustom", { count: customTemplates.length })}
              </button>
            )}
          </div>

          {/* Style & Format Filters */}
          <div className="flex items-center gap-2 shrink-0 relative">
            <select
              value={selectedStyleFilter}
              onChange={(e) => setSelectedStyleFilter(e.target.value)}
              className="px-3 py-2 text-xs font-bold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-700 dark:text-slate-200 outline-none cursor-pointer"
            >
              <option value="ALL">{t("templatesPanel.styleAll")}</option>
              <option value="Moderne">{t("templatesPanel.styleModerne")}</option>
              <option value="Luxe">{t("templatesPanel.styleLuxe")}</option>
              <option value="Corporate">{t("templatesPanel.styleCorporate")}</option>
              <option value="Élégant">{t("templatesPanel.styleElegant")}</option>
              <option value="Institutionnel">{t("templatesPanel.styleInstitutionnel")}</option>
              <option value="Créatif">{t("templatesPanel.styleCreatif")}</option>
              <option value="Académique">{t("templatesPanel.styleAcademique")}</option>
              <option value="Technique">{t("templatesPanel.styleTechnique")}</option>
              <option value="Commercial">{t("templatesPanel.styleCommercial")}</option>
              <option value="Minimaliste">{t("templatesPanel.styleMinimaliste")}</option>
            </select>

            <button
              type="button"
              onClick={() => setShowFormatCardsPopover((prev) => !prev)}
              className={`px-3 py-2 text-xs font-extrabold rounded-xl border flex items-center gap-2 cursor-pointer transition-all ${
                selectedFormatFilter !== "ALL" || showFormatCardsPopover
                  ? "bg-blue-50 border-blue-400 text-blue-700 shadow-2xs"
                  : "bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100"
              }`}
            >
              <span>{t("templatesPanel.formatBtnPrefix")}</span>
              <span className="text-blue-600 dark:text-blue-400">
                {selectedFormatFilter === "ALL"
                  ? t("templatesPanel.allFormats")
                  : TEMPLATE_FORMATS.find((f) => f.id === selectedFormatFilter)?.label || t("templatesPanel.allShort")}
              </span>
              <span className="text-[10px] opacity-60">▾</span>
            </button>

            {showFormatCardsPopover && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setShowFormatCardsPopover(false)}
                />
                <div className="absolute right-0 top-full mt-2 z-50 w-[330px] sm:w-[500px] max-h-[75vh] overflow-y-auto rounded-2xl bg-slate-50 border border-slate-200/90 shadow-2xl p-3 space-y-2.5">
                  <div className="flex items-center justify-between px-1">
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                      {t("templatesPanel.formatPopoverTitle")}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedFormatFilter("ALL");
                        setShowFormatCardsPopover(false);
                      }}
                      className="text-[11px] font-bold text-blue-600 hover:underline cursor-pointer"
                    >
                      {t("templatesPanel.showAll")}
                    </button>
                  </div>

                  {/* Grille compacte fond clair style Visuel */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedFormatFilter("ALL");
                        setShowFormatCardsPopover(false);
                      }}
                      className={`p-2 rounded-xl border text-left transition-all cursor-pointer flex items-center gap-2 ${
                        selectedFormatFilter === "ALL"
                          ? "bg-blue-50/90 border-blue-500 ring-1 ring-blue-400/30"
                          : "bg-white border-slate-200/90 hover:border-blue-300"
                      }`}
                    >
                      <div className="w-7 h-7 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0 text-[11px] font-black text-slate-600">
                        ALL
                      </div>
                      <div className="min-w-0">
                        <div className="text-[11px] font-bold text-slate-800 truncate">{t("templatesPanel.allFormats")}</div>
                        <div className="text-[9.5px] text-slate-400 truncate">{t("templatesPanel.fullCatalog")}</div>
                      </div>
                    </button>

                    {TEMPLATE_FORMATS.map((f) => {
                      const active = selectedFormatFilter === f.id;
                      const isWide = f.widthPx > f.heightPx * 1.3;
                      const isTall = f.heightPx > f.widthPx * 1.3;
                      const isSquare = Math.abs(f.widthPx - f.heightPx) < 100;
                      return (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => {
                            setViewFilterMode("all");
                            setActiveFamily("ALL");
                            setActiveSubcategory("ALL");
                            setSelectedFormatFilter(f.id);
                            setShowFormatCardsPopover(false);
                          }}
                          className={`relative p-2 rounded-xl border text-left transition-all cursor-pointer flex items-center gap-2 ${
                            active
                              ? "bg-blue-50/90 border-blue-500 ring-1 ring-blue-400/30 shadow-2xs"
                              : "bg-white border-slate-200/90 hover:border-blue-300 hover:bg-blue-50/30"
                          }`}
                        >
                          {f.badge && (
                            <span
                              className={`absolute -top-1.5 right-1.5 px-1.5 py-0.2 rounded-full text-[8px] font-extrabold uppercase tracking-wider shadow-2xs ${
                                f.badge === "Populaire"
                                  ? "bg-amber-100 text-amber-800 border border-amber-300"
                                  : f.badge === "Nouveau"
                                  ? "bg-emerald-100 text-emerald-800 border border-emerald-300"
                                  : "bg-blue-100 text-blue-800 border border-blue-200"
                              }`}
                            >
                              {f.badge === "Populaire"
                                ? t("templatesPanel.badgePopular")
                                : f.badge === "Nouveau"
                                ? t("templatesPanel.badgeNew")
                                : f.badge}
                            </span>
                          )}
                          <div className="w-7 h-7 rounded-lg bg-slate-50 border border-slate-200/80 flex items-center justify-center shrink-0">
                            <div
                              className={`rounded-[3px] border-2 ${
                                active ? "border-blue-600 bg-blue-100" : "border-blue-500/70 bg-blue-50/60"
                              } ${
                                isWide
                                  ? "w-5 h-2.5"
                                  : isTall
                                  ? "w-2.5 h-5"
                                  : isSquare
                                  ? "w-4 h-4"
                                  : "w-3.5 h-4.5"
                              }`}
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-[11px] font-bold text-slate-800 truncate leading-tight">
                              {f.label}
                            </div>
                            <div className="text-[9.5px] font-mono text-slate-400 truncate mt-0.5">
                              {f.widthPx}×{f.heightPx} px
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Bandeau rapide des formats (Style Visuel fond clair, taille très compacte) */}
        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none py-1 border-t border-slate-100 dark:border-slate-800">
          <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 shrink-0 mr-1">
            {t("templatesPanel.formatsStripLabel")}
          </span>
          <button
            type="button"
            onClick={() => setSelectedFormatFilter("ALL")}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap transition-all cursor-pointer shrink-0 border ${
              selectedFormatFilter === "ALL"
                ? "bg-blue-600 text-white border-blue-600 shadow-2xs"
                : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
            }`}
          >
            {t("templatesPanel.allShort")}
          </button>
          {TEMPLATE_FORMATS.map((f) => {
            const active = selectedFormatFilter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => {
                  if (active) {
                    setSelectedFormatFilter("ALL");
                  } else {
                    setViewFilterMode("all");
                    setActiveFamily("ALL");
                    setActiveSubcategory("ALL");
                    setSelectedFormatFilter(f.id);
                  }
                }}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap transition-all cursor-pointer shrink-0 border flex items-center gap-1.5 ${
                  active
                    ? "bg-blue-50 text-blue-700 border-blue-500 shadow-2xs"
                    : "bg-white text-slate-700 border-slate-200/90 hover:border-blue-300 hover:bg-slate-50"
                }`}
              >
                <span>{f.label}</span>
                <span className="text-[9.5px] font-mono text-slate-400">
                  {f.widthPx}×{f.heightPx}
                </span>
              </button>
            );
          })}
        </div>

        {/* Horizontal Family Selector (Categories A to Q) */}
        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-thin pb-1.5 pt-1">
          {TEMPLATE_CATEGORIES.map((cat) => {
            const active = activeFamily === cat.code;
            return (
              <button
                key={cat.code}
                type="button"
                onClick={() => {
                  setViewFilterMode("all");
                  setActiveFamily(cat.code);
                }}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer shrink-0 ${
                  active
                    ? "bg-slate-900 dark:bg-blue-600 text-white shadow-sm"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                }`}
              >
                {cat.shortLabel}
              </button>
            );
          })}
        </div>

        {/* Subcategories for the Selected Family */}
        {activeCategoryMeta.subcategories.length > 0 && (
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-bold text-slate-400 mr-1">{t("templatesPanel.subcategoriesLabel")}</span>
            <button
              type="button"
              onClick={() => setActiveSubcategory("ALL")}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                activeSubcategory === "ALL"
                  ? "bg-blue-600 text-white"
                  : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200"
              }`}
            >
              {t("templatesPanel.allSubcategories", { count: activeCategoryMeta.subcategories.length })}
            </button>
            {activeCategoryMeta.subcategories.map((sub) => (
              <button
                key={sub}
                type="button"
                onClick={() => setActiveSubcategory(sub)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                  activeSubcategory === sub
                    ? "bg-blue-600 text-white"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200"
                }`}
              >
                {sub}
              </button>
            ))}
          </div>
        )}
      </section>

      {/* ====================================================================
          3. GRILLE DES MODÈLES PERSONNALISÉS DE L'UTILISATEUR (COMPATIBILITÉ PRÉSERVÉE)
         ==================================================================== */}
      {viewFilterMode === "custom" ? (
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {customTemplates.map((ct) => (
            <div
              key={ct.id}
              className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 flex flex-col justify-between shadow-2xs hover:shadow-md transition-all"
            >
              <div>
                <div className="flex items-start justify-between gap-2 mb-3">
                  <div>
                    <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">{ct.name}</h3>
                    <div className="text-xs text-slate-500 mt-0.5">{ct.category} · {t("templatesPanel.savedTemplateSuffix")}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteCustomTemplate(ct.id)}
                    className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg cursor-pointer"
                    title={t("templatesPanel.deleteCustomTitle")}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>

                <div className="w-full aspect-[1/1.414] bg-slate-50 border border-slate-200 rounded-xl overflow-hidden relative pointer-events-none">
                  <div
                    className="absolute top-0 left-0 w-[400%] h-[400%] origin-top-left scale-[0.25] bg-white"
                    dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(ct.content) }}
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={() => onInsertTemplate(ct.content)}
                className="mt-4 w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <CheckCircle2 size={14} />
                <span>{t("templatesPanel.useTemplateBtn")}</span>
              </button>
            </div>
          ))}
        </section>
      ) : isCategoryOverviewMode ? (
        /* ====================================================================
           3B. ANNUAIRE VISUEL PAR CATÉGORIE (CLIQUEZ SUR UNE CATÉGORIE POUR OUVRIR LA GRILLE)
           ==================================================================== */
        <section className="space-y-4">
          <div className="flex items-center justify-between px-1">
            <div>
              <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                Catégories de modèles
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Sélectionnez une catégorie pour explorer ses modèles en grille visuelle.
              </p>
            </div>
            <span className="text-xs font-bold text-slate-500 tabular-nums">
              {categoryDirectoryCards.length} catégories
            </span>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-5">
            {categoryDirectoryCards.map(({ cat, count, format, previewHtml, emoji }) => {
              const isLandscape = format.widthPx > format.heightPx;
              const boxW = 240;
              const boxH = 175;
              const scaleFactor = Math.min((boxW - 16) / format.widthPx, (boxH - 16) / format.heightPx);
              const cleanTitle = cat.shortLabel.replace(/^[A-Z]\.\s*/, "");

              return (
                <button
                  key={cat.code}
                  type="button"
                  data-template-category={cat.code}
                  onClick={() => {
                    setViewFilterMode("all");
                    setActiveFamily(cat.code);
                  }}
                  className="group text-left rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 hover:border-blue-500 shadow-2xs hover:shadow-lg transition-all duration-200 overflow-hidden cursor-pointer flex flex-col"
                >
                  <div className="relative w-full h-[145px] sm:h-[175px] bg-slate-100/90 dark:bg-slate-800/70 flex items-center justify-center overflow-hidden p-2.5">
                    <div
                      style={{
                        width: `${Math.round(format.widthPx * scaleFactor)}px`,
                        height: `${Math.round(format.heightPx * scaleFactor)}px`,
                      }}
                      className={`relative bg-white shadow-md rounded-lg overflow-hidden shrink-0 pointer-events-none transition-transform duration-300 group-hover:scale-[1.04] ${
                        isLandscape ? "" : ""
                      }`}
                    >
                      <div
                        style={{
                          width: `${format.widthPx}px`,
                          height: `${format.heightPx}px`,
                          transform: `scale(${scaleFactor})`,
                          transformOrigin: "top left",
                        }}
                        className="absolute top-0 left-0 bg-white overflow-hidden"
                        dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(previewHtml) }}
                      />
                    </div>
                  </div>

                  <div className="p-3 sm:p-3.5 flex items-center justify-between gap-2 bg-white dark:bg-slate-900">
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white truncate group-hover:text-blue-600 transition-colors">
                        <span className="mr-1.5">{emoji}</span>
                        {cleanTitle}
                      </div>
                      <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                        {count} modèle{count > 1 ? "s" : ""}
                      </div>
                    </div>
                    <span className="text-slate-400 group-hover:text-blue-600 text-sm font-bold shrink-0">
                      →
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      ) : filteredCatalog.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-12 text-center space-y-3">
          <LayoutTemplate size={36} className="mx-auto text-slate-400" />
          <h3 className="text-base font-extrabold text-slate-800 dark:text-white">
            {t("templatesPanel.emptyTitle")}
          </h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {t("templatesPanel.emptyDesc")}
          </p>
          <button
            type="button"
            onClick={() => {
              setActiveFamily("ALL");
              setActiveSubcategory("ALL");
              setSelectedStyleFilter("ALL");
              setSelectedFormatFilter("ALL");
              setSearchQuery("");
              setViewFilterMode("all");
            }}
            className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer"
          >
            {t("templatesPanel.resetFiltersBtn")}
          </button>
        </div>
      ) : (
        /* ====================================================================
           4. GRILLE VISUELLE STYLE PINTEREST (2 COLONNES MOBILE, 3-4 COLONNES DESKTOP)
           ==================================================================== */
        <section className="space-y-4">
          {/* Barre de retour Catégories */}
          <div className="flex items-center justify-between gap-3 px-1">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => {
                  setActiveFamily("ALL");
                  setActiveSubcategory("ALL");
                  setSelectedStyleFilter("ALL");
                  setSelectedFormatFilter("ALL");
                  setSearchQuery("");
                  setViewFilterMode("all");
                }}
                className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
              >
                <span>←</span>
                <span>Catégories</span>
              </button>
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white truncate">
                {activeFamily !== "ALL"
                  ? activeCategoryMeta.shortLabel.replace(/^[A-Z]\.\s*/, "")
                  : viewFilterMode === "favorites"
                  ? "Favoris"
                  : viewFilterMode === "recent"
                  ? "Récents"
                  : "Résultats"}
              </h3>
            </div>
            <span className="text-xs font-bold text-slate-500 shrink-0 tabular-nums">
              {filteredCatalog.length} modèle{filteredCatalog.length > 1 ? "s" : ""}
            </span>
          </div>

          <div
            data-template-pinterest-grid="true"
            className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4"
          >
            {filteredCatalog.map((tpl) => {
              const palette = TEMPLATE_PALETTES.find((p) => p.id === tpl.defaultPaletteId) || TEMPLATE_PALETTES[0];
              const effectiveFmtId = selectedFormatFilter !== "ALL" ? selectedFormatFilter : tpl.defaultFormatId;
              const format = TEMPLATE_FORMATS.find((f) => f.id === effectiveFmtId) || TEMPLATE_FORMATS[0];
              const seedData = createDefaultCustomData(tpl.seedData);
              const previewPages = renderProfessionalTemplatePages(tpl, seedData, {
                lang: docLang,
                palette,
                format,
              });
              const firstPageHtml = previewPages[0] || "";
              const isLandscape = format.widthPx > format.heightPx;
              const isFav = favoriteIds.includes(tpl.id);
              const isMenuOpen = openCardMenuId === tpl.id;

              const thumbW = isLandscape ? 280 : 210;
              const thumbH = isLandscape ? 198 : 280;
              const scaleFactor = Math.min((thumbW - 8) / format.widthPx, (thumbH - 8) / format.heightPx);

              return (
                <div
                  key={tpl.id}
                  onClick={() => {
                    setOpenCardMenuId(null);
                    openGuidedStudio(tpl);
                  }}
                  className="group relative flex flex-col cursor-pointer"
                >
                  {/* Crisp Rounded Thumbnail Card (Pinterest-style) */}
                  <div
                    className={`relative w-full ${
                      isLandscape ? "aspect-[1.41/1]" : "aspect-[0.75/1]"
                    } rounded-2xl bg-slate-100/90 dark:bg-slate-800/80 border border-slate-200/90 dark:border-slate-800 group-hover:border-blue-500/80 shadow-2xs group-hover:shadow-lg transition-all duration-200 flex items-center justify-center overflow-hidden p-1.5 sm:p-2`}
                  >
                    <div
                      style={{
                        width: `${Math.round(format.widthPx * scaleFactor)}px`,
                        height: `${Math.round(format.heightPx * scaleFactor)}px`,
                        maxWidth: "100%",
                        maxHeight: "100%",
                      }}
                      className="relative bg-white shadow-sm rounded-lg overflow-hidden shrink-0 pointer-events-none transition-transform duration-300 group-hover:scale-[1.03]"
                    >
                      <div
                        style={{
                          width: `${format.widthPx}px`,
                          height: `${format.heightPx}px`,
                          transform: `scale(${scaleFactor})`,
                          transformOrigin: "top left",
                        }}
                        className="absolute top-0 left-0 bg-white overflow-hidden"
                        dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(firstPageHtml) }}
                      />
                    </div>

                    {/* Subtle favorite indicator if favorited */}
                    {isFav && (
                      <span
                        className="absolute top-2 right-2 w-6 h-6 rounded-full bg-amber-400 text-white text-[11px] flex items-center justify-center shadow-sm pointer-events-none"
                        title="Favori"
                      >
                        ★
                      </span>
                    )}
                  </div>

                  {/* Single Clean Caption Row Underneath (Title + ••• Action Button) */}
                  <div className="pt-2 px-0.5 flex items-center justify-between gap-1.5 relative">
                    <h3 className="text-xs sm:text-[13px] font-bold text-slate-800 dark:text-slate-100 truncate group-hover:text-blue-600 transition-colors">
                      {tpl.name}
                    </h3>

                    <button
                      type="button"
                      aria-label="Actions du modèle"
                      onClick={(e) => {
                        e.stopPropagation();
                        setOpenCardMenuId(isMenuOpen ? null : tpl.id);
                      }}
                      className="w-7 h-7 rounded-full hover:bg-slate-200/80 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center text-sm font-black shrink-0 cursor-pointer transition-colors"
                    >
                      •••
                    </button>

                    {isMenuOpen && (
                      <>
                        <div
                          className="fixed inset-0 z-30"
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpenCardMenuId(null);
                          }}
                        />
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="absolute right-0 bottom-8 z-40 w-48 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl p-1.5 space-y-0.5"
                        >
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setOpenCardMenuId(null);
                              openGuidedStudio(tpl);
                            }}
                            className="w-full px-3 py-2 rounded-xl text-left text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
                          >
                            <span>🎨</span>
                            <span>Personnaliser</span>
                          </button>

                          {onLaunchMailMerge && (
                            <button
                              type="button"
                              onClick={(e) => handleLaunchTemplateInMailMerge(tpl, e)}
                              className="w-full px-3 py-2 rounded-xl text-left text-xs font-bold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 flex items-center gap-2 cursor-pointer"
                            >
                              <span>📮</span>
                              <span>Publipostage</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={(e) => {
                              setOpenCardMenuId(null);
                              handleQuickUseTemplate(tpl, e);
                            }}
                            className="w-full px-3 py-2 rounded-xl text-left text-xs font-bold text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/60 flex items-center gap-2 cursor-pointer"
                          >
                            <span>⚡</span>
                            <span>Utiliser directement</span>
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              toggleFavorite(tpl.id, e);
                              setOpenCardMenuId(null);
                            }}
                            className="w-full px-3 py-2 rounded-xl text-left text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
                          >
                            <span>{isFav ? "★" : "☆"}</span>
                            <span>{isFav ? "Retirer favori" : "Ajouter favori"}</span>
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* ====================================================================
          5. STUDIO DE PERSONNALISATION GUIDÉE & PRÉVISUALISATION MULTIPAGE / RTL
         ==================================================================== */}
      {activeStudioTemplate && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-hidden">
          <div className="bg-white dark:bg-slate-900 w-full max-w-7xl h-[94dvh] rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="px-4 sm:px-6 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0 bg-slate-50/80 dark:bg-slate-900">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <span>{activeStudioTemplate.subcategory}</span>
                  <span>·</span>
                  <span>{activeStudioFormatSpec.dimensionsLabel}</span>
                </div>
                <h3 className="text-sm sm:text-lg font-extrabold text-slate-900 dark:text-white truncate">
                  {activeStudioTemplate.name}
                </h3>
              </div>

              {/* Language Quick Switcher inside Studio */}
              <div className="hidden xl:flex items-center gap-1 bg-slate-200/70 dark:bg-slate-800 p-1 rounded-xl">
                {TEMPLATE_LANGUAGES.map((l) => (
                  <button
                    key={l.code}
                    type="button"
                    onClick={() => setDocLang(l.code)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      docLang === l.code
                        ? "bg-white dark:bg-slate-900 text-blue-600 shadow-2xs"
                        : "text-slate-600 dark:text-slate-300 hover:text-slate-900"
                    }`}
                  >
                    {l.flag} {l.code.toUpperCase()}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setActiveStudioTemplate(null)}
                className="w-9 h-9 rounded-full bg-slate-200/80 dark:bg-slate-800 hover:bg-slate-300 flex items-center justify-center text-slate-700 dark:text-slate-200 cursor-pointer shrink-0"
              >
                <X size={18} />
              </button>
            </div>

            {/* Studio Split Body: Left Guided Customizer + Right Live HD Multi-Page Preview */}
            <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
              {/* LEFT: Guided Customization Controls */}
              <div className="w-full lg:w-[440px] xl:w-[480px] border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 flex flex-col min-h-0 bg-white dark:bg-slate-900 shrink-0">
                {/* 4 Guided Tabs */}
                <div className="grid grid-cols-4 gap-1 p-1.5 bg-slate-100 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 shrink-0">
                  <button
                    type="button"
                    onClick={() => setStudioTab("identity")}
                    className={`py-2 px-1.5 rounded-xl text-[11px] font-extrabold transition-all cursor-pointer ${
                      studioTab === "identity"
                        ? "bg-white dark:bg-slate-900 text-blue-600 shadow-2xs"
                        : "text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    {t("templatesPanel.tabIdentity")}
                  </button>
                  <button
                    type="button"
                    onClick={() => setStudioTab("content")}
                    className={`py-2 px-1.5 rounded-xl text-[11px] font-extrabold transition-all cursor-pointer ${
                      studioTab === "content"
                        ? "bg-white dark:bg-slate-900 text-blue-600 shadow-2xs"
                        : "text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    {t("templatesPanel.tabContent")}
                  </button>
                  <button
                    type="button"
                    onClick={() => setStudioTab("design")}
                    className={`py-2 px-1.5 rounded-xl text-[11px] font-extrabold transition-all cursor-pointer ${
                      studioTab === "design"
                        ? "bg-white dark:bg-slate-900 text-blue-600 shadow-2xs"
                        : "text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    {t("templatesPanel.tabDesign")}
                  </button>
                  <button
                    type="button"
                    onClick={() => setStudioTab("layers")}
                    className={`py-2 px-1.5 rounded-xl text-[11px] font-extrabold transition-all cursor-pointer ${
                      studioTab === "layers"
                        ? "bg-white dark:bg-slate-900 text-indigo-600 shadow-2xs"
                        : "text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    {t("templatesPanel.tabLayers")}
                  </button>
                </div>

                {/* Form Fields Scroll Area */}
                <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
                  {studioTab === "identity" && (
                    <>
                      <div className="space-y-3">
                        <div>
                          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                            {t("templatesPanel.fieldFullName")}
                          </label>
                          <input
                            type="text"
                            value={studioCustomData.fullName}
                            onChange={(e) =>
                              setStudioCustomData({ ...studioCustomData, fullName: e.target.value })
                            }
                            className="w-full px-3 py-2 text-xs border border-slate-300 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                            {t("templatesPanel.fieldJobTitle")}
                          </label>
                          <input
                            type="text"
                            value={studioCustomData.jobTitle}
                            onChange={(e) =>
                              setStudioCustomData({ ...studioCustomData, jobTitle: e.target.value })
                            }
                            className="w-full px-3 py-2 text-xs border border-slate-300 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                            {t("templatesPanel.fieldOrganization")}
                          </label>
                          <input
                            type="text"
                            value={studioCustomData.organizationName}
                            onChange={(e) =>
                              setStudioCustomData({
                                ...studioCustomData,
                                organizationName: e.target.value,
                              })
                            }
                            className="w-full px-3 py-2 text-xs border border-slate-300 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800"
                          />
                        </div>

                        <div className="grid grid-cols-2 gap-2.5">
                          <div>
                            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                              {t("templatesPanel.fieldPhone")}
                            </label>
                            <input
                              type="text"
                              value={studioCustomData.phone}
                              onChange={(e) =>
                                setStudioCustomData({ ...studioCustomData, phone: e.target.value })
                              }
                              className="w-full px-3 py-2 text-xs border border-slate-300 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                              {t("templatesPanel.fieldEmail")}
                            </label>
                            <input
                              type="text"
                              value={studioCustomData.email}
                              onChange={(e) =>
                                setStudioCustomData({ ...studioCustomData, email: e.target.value })
                              }
                              className="w-full px-3 py-2 text-xs border border-slate-300 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2.5">
                          <div>
                            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                              {t("templatesPanel.fieldLocation")}
                            </label>
                            <input
                              type="text"
                              value={studioCustomData.location}
                              onChange={(e) =>
                                setStudioCustomData({
                                  ...studioCustomData,
                                  location: e.target.value,
                                })
                              }
                              className="w-full px-3 py-2 text-xs border border-slate-300 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                              {t("templatesPanel.fieldWebsite")}
                            </label>
                            <input
                              type="text"
                              value={studioCustomData.website}
                              onChange={(e) =>
                                setStudioCustomData({
                                  ...studioCustomData,
                                  website: e.target.value,
                                })
                              }
                              className="w-full px-3 py-2 text-xs border border-slate-300 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800"
                            />
                          </div>
                        </div>

                        {/* Photo Upload & Avatar Selector (for CVs & Badges) */}
                        {(activeStudioTemplate.family === "A_CV" ||
                          activeStudioTemplate.family === "C_CARDS") && (
                          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-3">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-extrabold text-slate-800 dark:text-white">
                                {t("templatesPanel.photoSectionTitle")}
                              </span>
                              <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={studioCustomData.showPhoto}
                                  onChange={(e) =>
                                    setStudioCustomData({
                                      ...studioCustomData,
                                      showPhoto: e.target.checked,
                                    })
                                  }
                                  className="rounded"
                                />
                                <span>{t("templatesPanel.showPhotoLabel")}</span>
                              </label>
                            </div>

                            <div className="flex items-center gap-2.5">
                              <label className="px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer">
                                <Upload size={13} />
                                <span>{t("templatesPanel.importPhotoBtn")}</span>
                                <input
                                  type="file"
                                  accept="image/*"
                                  className="hidden"
                                  onChange={(e) => {
                                    const file = e.target.files?.[0];
                                    if (!file) return;
                                    const reader = new FileReader();
                                    reader.onload = (ev) => {
                                      const res = ev.target?.result as string;
                                      if (res) {
                                        setStudioCustomData({
                                          ...studioCustomData,
                                          photoUrl: res,
                                          showPhoto: true,
                                        });
                                      }
                                    };
                                    reader.readAsDataURL(file);
                                  }}
                                />
                              </label>

                              <div className="flex items-center gap-1.5">
                                {Object.entries(BUILTIN_PORTRAIT_AVATARS).map(([key, url]) => (
                                  <button
                                    key={key}
                                    type="button"
                                    onClick={() =>
                                      setStudioCustomData({
                                        ...studioCustomData,
                                        photoUrl: url,
                                        showPhoto: true,
                                      })
                                    }
                                    className={`w-8 h-8 rounded-full overflow-hidden border-2 cursor-pointer ${
                                      studioCustomData.photoUrl === url
                                        ? "border-blue-600 scale-110"
                                        : "border-slate-300"
                                    }`}
                                    title={t("templatesPanel.usePortraitTitle")}
                                  >
                                    <img src={url} alt={key} className="w-full h-full object-cover" />
                                  </button>
                                ))}
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    </>
                  )}

                  {studioTab === "content" && (
                    <div className="space-y-4">
                      {/* Domain-specific guided fields */}
                      {activeStudioTemplate.family === "A_CV" ? (
                        <>
                          <div>
                            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                              {t("templatesPanel.fieldTagline")}
                            </label>
                            <input
                              type="text"
                              value={studioCustomData.tagline}
                              onChange={(e) =>
                                setStudioCustomData({
                                  ...studioCustomData,
                                  tagline: e.target.value,
                                })
                              }
                              className="w-full px-3 py-2 text-xs border border-slate-300 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800"
                            />
                          </div>

                          <div>
                            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                              {t("templatesPanel.fieldProfileSummary")}
                            </label>
                            <textarea
                              rows={3}
                              value={studioCustomData.profileSummary}
                              onChange={(e) =>
                                setStudioCustomData({
                                  ...studioCustomData,
                                  profileSummary: e.target.value,
                                })
                              }
                              className="w-full px-3 py-2 text-xs border border-slate-300 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800"
                            />
                          </div>

                          {/* Experiences Editor */}
                          <div className="space-y-2">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-extrabold text-slate-800 dark:text-white">
                                {t("templatesPanel.experiencesTitle")}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setStudioCustomData({
                                    ...studioCustomData,
                                    experiences: [
                                      ...studioCustomData.experiences,
                                      {
                                        role: t("templatesPanel.newRoleDefault"),
                                        company: t("templatesPanel.newCompanyDefault"),
                                        period: "2024 – 2026",
                                        bullets: [t("templatesPanel.newBulletDefault")],
                                      },
                                    ],
                                  })
                                }
                                className="text-xs font-bold text-blue-600 hover:underline cursor-pointer"
                              >
                                {t("templatesPanel.addExperienceBtn")}
                              </button>
                            </div>

                            {studioCustomData.experiences.map((exp, idx) => (
                              <div
                                key={idx}
                                className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 space-y-2"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <input
                                    type="text"
                                    value={exp.role}
                                    onChange={(e) => {
                                      const next = [...studioCustomData.experiences];
                                      next[idx] = { ...exp, role: e.target.value };
                                      setStudioCustomData({ ...studioCustomData, experiences: next });
                                    }}
                                    placeholder={t("templatesPanel.placeholderRole")}
                                    className="flex-1 px-2.5 py-1.5 text-xs font-bold border border-slate-300 rounded-lg bg-white"
                                  />
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setStudioCustomData({
                                        ...studioCustomData,
                                        experiences: studioCustomData.experiences.filter(
                                          (_, i) => i !== idx
                                        ),
                                      })
                                    }
                                    className="text-rose-500 p-1 cursor-pointer"
                                  >
                                    <Trash2 size={13} />
                                  </button>
                                </div>
                                <div className="grid grid-cols-2 gap-2">
                                  <input
                                    type="text"
                                    value={exp.company}
                                    onChange={(e) => {
                                      const next = [...studioCustomData.experiences];
                                      next[idx] = { ...exp, company: e.target.value };
                                      setStudioCustomData({ ...studioCustomData, experiences: next });
                                    }}
                                    placeholder={t("templatesPanel.placeholderCompany")}
                                    className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                                  />
                                  <input
                                    type="text"
                                    value={exp.period}
                                    onChange={(e) => {
                                      const next = [...studioCustomData.experiences];
                                      next[idx] = { ...exp, period: e.target.value };
                                      setStudioCustomData({ ...studioCustomData, experiences: next });
                                    }}
                                    placeholder={t("templatesPanel.placeholderPeriod")}
                                    className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                                  />
                                </div>
                                <textarea
                                  rows={2}
                                  value={exp.bullets.join("\n")}
                                  onChange={(e) => {
                                    const next = [...studioCustomData.experiences];
                                    next[idx] = {
                                      ...exp,
                                      bullets: e.target.value.split("\n").filter(Boolean),
                                    };
                                    setStudioCustomData({ ...studioCustomData, experiences: next });
                                  }}
                                  placeholder={t("templatesPanel.placeholderBullets")}
                                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                                />
                              </div>
                            ))}
                          </div>
                        </>
                      ) : activeStudioTemplate.family === "D_CERTS" ? (
                        <>
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              {t("templatesPanel.fieldCertTitle")}
                            </label>
                            <input
                              type="text"
                              value={studioCustomData.certificateTitle}
                              onChange={(e) =>
                                setStudioCustomData({
                                  ...studioCustomData,
                                  certificateTitle: e.target.value,
                                })
                              }
                              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              {t("templatesPanel.fieldRecipientAward")}
                            </label>
                            <input
                              type="text"
                              value={studioCustomData.recipientAwardName}
                              onChange={(e) =>
                                setStudioCustomData({
                                  ...studioCustomData,
                                  recipientAwardName: e.target.value,
                                })
                              }
                              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl font-bold"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              {t("templatesPanel.fieldAchievementProgram")}
                            </label>
                            <input
                              type="text"
                              value={studioCustomData.achievementProgram}
                              onChange={(e) =>
                                setStudioCustomData({
                                  ...studioCustomData,
                                  achievementProgram: e.target.value,
                                })
                              }
                              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              {t("templatesPanel.fieldAchievementDesc")}
                            </label>
                            <textarea
                              rows={2}
                              value={studioCustomData.achievementDescription}
                              onChange={(e) =>
                                setStudioCustomData({
                                  ...studioCustomData,
                                  achievementDescription: e.target.value,
                                })
                              }
                              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl"
                            />
                          </div>
                          <div className="grid grid-cols-2 gap-2.5">
                            <div>
                              <label className="block text-xs font-bold text-slate-700 mb-1">
                                {t("templatesPanel.fieldSignatory")}
                              </label>
                              <input
                                type="text"
                                value={studioCustomData.signatoryName}
                                onChange={(e) =>
                                  setStudioCustomData({
                                    ...studioCustomData,
                                    signatoryName: e.target.value,
                                  })
                                }
                                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-bold text-slate-700 mb-1">
                                {t("templatesPanel.fieldDocDate")}
                              </label>
                              <input
                                type="text"
                                value={studioCustomData.documentDate}
                                onChange={(e) =>
                                  setStudioCustomData({
                                    ...studioCustomData,
                                    documentDate: e.target.value,
                                  })
                                }
                                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl"
                              />
                            </div>
                          </div>
                        </>
                      ) : activeStudioTemplate.archetype === "invoice_navy_gold" ? (
                        <>
                          <div className="grid grid-cols-3 gap-2">
                            <div>
                              <label className="block text-xs font-bold text-slate-700 mb-1">
                                {t("templatesPanel.fieldInvoiceNo")}
                              </label>
                              <input
                                type="text"
                                value={studioCustomData.referenceNumber}
                                onChange={(e) =>
                                  setStudioCustomData({
                                    ...studioCustomData,
                                    referenceNumber: e.target.value,
                                  })
                                }
                                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-xl"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-bold text-slate-700 mb-1">
                                {t("templatesPanel.fieldCurrency")}
                              </label>
                              <select
                                value={studioCustomData.currency}
                                onChange={(e) =>
                                  setStudioCustomData({
                                    ...studioCustomData,
                                    currency: e.target.value,
                                  })
                                }
                                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-xl bg-white"
                              >
                                <option value="FCFA">FCFA (XOF)</option>
                                <option value="€">EUR (€)</option>
                                <option value="$">USD ($)</option>
                                <option value="MAD">MAD (Dirham)</option>
                                <option value="CAD">CAD ($)</option>
                              </select>
                            </div>
                            <div>
                              <label className="block text-xs font-bold text-slate-700 mb-1">
                                {t("templatesPanel.fieldTaxRate")}
                              </label>
                              <input
                                type="number"
                                value={studioCustomData.taxRate}
                                onChange={(e) =>
                                  setStudioCustomData({
                                    ...studioCustomData,
                                    taxRate: Number(e.target.value) || 0,
                                  })
                                }
                                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-xl"
                              />
                            </div>
                          </div>

                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              {t("templatesPanel.fieldClientOrg")}
                            </label>
                            <input
                              type="text"
                              value={studioCustomData.recipientOrg}
                              onChange={(e) =>
                                setStudioCustomData({
                                  ...studioCustomData,
                                  recipientOrg: e.target.value,
                                })
                              }
                              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl"
                            />
                          </div>

                          <div className="space-y-2">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-extrabold text-slate-800">
                                {t("templatesPanel.invoiceItemsTitle")}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setStudioCustomData({
                                    ...studioCustomData,
                                    invoiceItems: [
                                      ...studioCustomData.invoiceItems,
                                      { description: t("templatesPanel.newServiceDefault"), qty: 1, unitPrice: 50000 },
                                    ],
                                  })
                                }
                                className="text-xs font-bold text-blue-600 hover:underline cursor-pointer"
                              >
                                {t("templatesPanel.addInvoiceItemBtn")}
                              </button>
                            </div>

                            {studioCustomData.invoiceItems.map((item, idx) => (
                              <div
                                key={idx}
                                className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5"
                              >
                                <div className="flex items-center gap-1.5">
                                  <input
                                    type="text"
                                    value={item.description}
                                    onChange={(e) => {
                                      const next = [...studioCustomData.invoiceItems];
                                      next[idx] = { ...item, description: e.target.value };
                                      setStudioCustomData({
                                        ...studioCustomData,
                                        invoiceItems: next,
                                      });
                                    }}
                                    className="flex-1 px-2 py-1 text-xs border border-slate-300 rounded-lg bg-white"
                                  />
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setStudioCustomData({
                                        ...studioCustomData,
                                        invoiceItems: studioCustomData.invoiceItems.filter(
                                          (_, i) => i !== idx
                                        ),
                                      })
                                    }
                                    className="text-rose-500 p-1 cursor-pointer"
                                  >
                                    <Trash2 size={13} />
                                  </button>
                                </div>
                                <div className="grid grid-cols-2 gap-2">
                                  <input
                                    type="number"
                                    value={item.qty}
                                    onChange={(e) => {
                                      const next = [...studioCustomData.invoiceItems];
                                      next[idx] = { ...item, qty: Number(e.target.value) || 1 };
                                      setStudioCustomData({
                                        ...studioCustomData,
                                        invoiceItems: next,
                                      });
                                    }}
                                    placeholder={t("templatesPanel.placeholderQty")}
                                    className="px-2 py-1 text-xs border border-slate-300 rounded-lg bg-white"
                                  />
                                  <input
                                    type="number"
                                    value={item.unitPrice}
                                    onChange={(e) => {
                                      const next = [...studioCustomData.invoiceItems];
                                      next[idx] = {
                                        ...item,
                                        unitPrice: Number(e.target.value) || 0,
                                      };
                                      setStudioCustomData({
                                        ...studioCustomData,
                                        invoiceItems: next,
                                      });
                                    }}
                                    placeholder={t("templatesPanel.placeholderUnitPrice")}
                                    className="px-2 py-1 text-xs border border-slate-300 rounded-lg bg-white"
                                  />
                                </div>
                              </div>
                            ))}
                          </div>
                        </>
                      ) : (
                        <>
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              {t("templatesPanel.fieldSubjectLine")}
                            </label>
                            <input
                              type="text"
                              value={studioCustomData.subjectLine}
                              onChange={(e) =>
                                setStudioCustomData({
                                  ...studioCustomData,
                                  subjectLine: e.target.value,
                                })
                              }
                              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl"
                            />
                          </div>
                          <div className="grid grid-cols-2 gap-2.5">
                            <div>
                              <label className="block text-xs font-bold text-slate-700 mb-1">
                                {t("templatesPanel.fieldRecipientName")}
                              </label>
                              <input
                                type="text"
                                value={studioCustomData.recipientName}
                                onChange={(e) =>
                                  setStudioCustomData({
                                    ...studioCustomData,
                                    recipientName: e.target.value,
                                  })
                                }
                                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-bold text-slate-700 mb-1">
                                {t("templatesPanel.fieldRecipientOrg")}
                              </label>
                              <input
                                type="text"
                                value={studioCustomData.recipientOrg}
                                onChange={(e) =>
                                  setStudioCustomData({
                                    ...studioCustomData,
                                    recipientOrg: e.target.value,
                                  })
                                }
                                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl"
                              />
                            </div>
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              {t("templatesPanel.fieldBodyParagraphs")}
                            </label>
                            <textarea
                              rows={6}
                              value={studioCustomData.bodyParagraphs.join("\n\n")}
                              onChange={(e) =>
                                setStudioCustomData({
                                  ...studioCustomData,
                                  bodyParagraphs: e.target.value
                                    .split(/\n\s*\n/)
                                    .map((s) => s.trim())
                                    .filter(Boolean),
                                })
                              }
                              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl leading-relaxed"
                            />
                          </div>
                        </>
                      )}
                    </div>
                  )}

                  {studioTab === "design" && (
                    <div className="space-y-5">
                      {/* Language Selector */}
                      <div>
                        <label className="block text-xs font-extrabold text-slate-800 dark:text-white mb-2">
                          {t("templatesPanel.designDocLangLabel")}
                        </label>
                        <div className="grid grid-cols-2 gap-2">
                          {TEMPLATE_LANGUAGES.map((l) => (
                            <button
                              key={l.code}
                              type="button"
                              onClick={() => setDocLang(l.code)}
                              className={`px-3 py-2 rounded-xl text-xs font-bold border text-left flex items-center justify-between cursor-pointer ${
                                docLang === l.code
                                  ? "border-blue-600 bg-blue-50 text-blue-700"
                                  : "border-slate-200 hover:bg-slate-50 text-slate-700"
                              }`}
                            >
                              <span>
                                {l.flag} {l.label}
                              </span>
                              <span className="text-[10px] opacity-75">{l.nativeLabel}</span>
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Color Palette Picker */}
                      <div>
                        <label className="block text-xs font-extrabold text-slate-800 dark:text-white mb-2">
                          {t("templatesPanel.designPaletteLabel")}
                        </label>
                        <div className="grid grid-cols-1 gap-2">
                          {TEMPLATE_PALETTES.map((pal) => (
                            <button
                              key={pal.id}
                              type="button"
                              onClick={() => setStudioPaletteId(pal.id)}
                              className={`p-2.5 rounded-xl border flex items-center justify-between cursor-pointer transition-all ${
                                studioPaletteId === pal.id
                                  ? "border-blue-600 bg-blue-50/50 ring-2 ring-blue-500/20"
                                  : "border-slate-200 hover:bg-slate-50"
                              }`}
                            >
                              <span className="text-xs font-bold text-slate-800">{pal.name}</span>
                              <div className="flex items-center gap-1.5">
                                <span
                                  className="w-5 h-5 rounded-full border border-white shadow-xs"
                                  style={{ backgroundColor: pal.primary }}
                                />
                                <span
                                  className="w-5 h-5 rounded-full border border-white shadow-xs"
                                  style={{ backgroundColor: pal.secondary }}
                                />
                                <span
                                  className="w-5 h-5 rounded-full border border-white shadow-xs"
                                  style={{ backgroundColor: pal.accent }}
                                />
                              </div>
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Typography Pairing */}
                      <div>
                        <label className="block text-xs font-extrabold text-slate-800 dark:text-white mb-1.5">
                          {t("templatesPanel.designFontLabel")}
                        </label>
                        <select
                          value={studioFontFamily}
                          onChange={(e) => setStudioFontFamily(e.target.value)}
                          className="w-full px-3 py-2.5 text-xs font-bold border border-slate-300 rounded-xl bg-white"
                        >
                          {FONT_OPTIONS.map((f) => (
                            <option key={f.id} value={f.id}>
                              {t(f.labelKey)}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Format & Print Bleed Options (Compact Light Cards like Visuel) */}
                      <div>
                        <label className="block text-xs font-extrabold text-slate-800 dark:text-white mb-2">
                          {t("templatesPanel.designFormatLabel")}
                        </label>
                        <div className="grid grid-cols-2 gap-1.5 max-h-56 overflow-y-auto p-1.5 rounded-xl bg-slate-50 border border-slate-200">
                          {TEMPLATE_FORMATS.map((fmt) => {
                            const active = studioFormatId === fmt.id;
                            const isWide = fmt.widthPx > fmt.heightPx * 1.3;
                            const isTall = fmt.heightPx > fmt.widthPx * 1.3;
                            const isSquare = Math.abs(fmt.widthPx - fmt.heightPx) < 100;
                            return (
                              <button
                                key={fmt.id}
                                type="button"
                                onClick={() => setStudioFormatId(fmt.id)}
                                className={`relative p-2 rounded-xl border text-left transition-all cursor-pointer flex items-center gap-2 ${
                                  active
                                    ? "bg-blue-50 border-blue-600 ring-1 ring-blue-500/30 shadow-2xs"
                                    : "bg-white border-slate-200/90 hover:border-blue-300"
                                }`}
                              >
                                <div className="w-6 h-6 rounded-md bg-slate-50 border border-slate-200 flex items-center justify-center shrink-0">
                                  <div
                                    className={`rounded-[2px] border-2 ${
                                      active ? "border-blue-600 bg-blue-100" : "border-blue-500/70 bg-blue-50"
                                    } ${
                                      isWide
                                        ? "w-4 h-2"
                                        : isTall
                                        ? "w-2 h-4"
                                        : isSquare
                                        ? "w-3.5 h-3.5"
                                        : "w-3 h-4"
                                    }`}
                                  />
                                </div>
                                <div className="min-w-0 flex-1">
                                  <div className="text-[11px] font-bold text-slate-800 truncate leading-tight">
                                    {fmt.label}
                                  </div>
                                  <div className="text-[9.5px] font-mono text-slate-400 truncate">
                                    {fmt.widthPx}×{fmt.heightPx} px
                                  </div>
                                </div>
                              </button>
                            );
                          })}
                        </div>

                        <label className="mt-3 flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={studioShowCropMarks}
                            onChange={(e) => setStudioShowCropMarks(e.target.checked)}
                            className="rounded"
                          />
                          <Printer size={14} className="text-blue-600" />
                          <span>
                            {t("templatesPanel.cropMarksLabel")}
                          </span>
                        </label>
                      </div>
                    </div>
                  )}

                  {studioTab === "layers" && (
                    <div className="space-y-4">
                      <div className="p-3 rounded-xl bg-indigo-50/80 border border-indigo-200 text-xs text-indigo-950 space-y-1">
                        <div className="font-extrabold flex items-center gap-1.5">
                          <Sparkles size={14} className="text-indigo-600 shrink-0" />
                          <span>{t("templatesPanel.layersBannerTitle")}</span>
                        </div>
                        <p className="text-[11px] text-indigo-800 leading-relaxed">
                          {t("templatesPanel.layersBannerDesc")}
                        </p>
                      </div>

                      {/* Quick Selectable Sections & Layers Pills */}
                      <div>
                        <label className="block text-xs font-extrabold text-slate-800 mb-1.5">
                          {t("templatesPanel.activeSectionLabel")}
                        </label>
                        <div className="flex flex-wrap gap-1.5">
                          {[
                            { id: "header", label: t("templatesPanel.layerHeader") },
                            { id: "sidebar", label: t("templatesPanel.layerSidebar") },
                            { id: "avatar", label: t("templatesPanel.layerAvatar") },
                            { id: "profile", label: t("templatesPanel.layerProfile") },
                            { id: "experience", label: t("templatesPanel.layerExperience") },
                            { id: "education", label: t("templatesPanel.layerEducation") },
                            { id: "skills", label: t("templatesPanel.layerSkills") },
                            { id: "contact", label: t("templatesPanel.layerContact") },
                            { id: "table", label: t("templatesPanel.layerTable") },
                            { id: "signature", label: t("templatesPanel.layerSignature") },
                            { id: "footer", label: t("templatesPanel.layerFooter") },
                          ].map((sec) => {
                            const active = selectedStudioLayerId === sec.id;
                            const hasAdj = Boolean(studioCustomData.layerAdjustments?.[sec.id]);
                            return (
                              <button
                                key={sec.id}
                                type="button"
                                onClick={() => {
                                  setSelectedStudioLayerId(sec.id);
                                  setSelectedStudioLayerLabel(sec.label);
                                }}
                                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-all cursor-pointer flex items-center gap-1 ${
                                  active
                                    ? "bg-indigo-600 border-indigo-600 text-white shadow-xs"
                                    : hasAdj
                                    ? "bg-indigo-50 border-indigo-300 text-indigo-800"
                                    : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                                }`}
                              >
                                <span>{sec.label}</span>
                                {hasAdj && <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Active Layer Adjustment Controls */}
                      {(() => {
                        const currentAdj: TemplateLayerAdjustment =
                          studioCustomData.layerAdjustments?.[selectedStudioLayerId] || {
                            x: 0,
                            y: 0,
                            scale: 1,
                          };
                        const updateAdj = (patch: Partial<TemplateLayerAdjustment>) => {
                          setStudioCustomData((prev) => ({
                            ...prev,
                            layerAdjustments: {
                              ...(prev.layerAdjustments || {}),
                              [selectedStudioLayerId]: {
                                ...(prev.layerAdjustments?.[selectedStudioLayerId] || { x: 0, y: 0, scale: 1 }),
                                ...patch,
                              },
                            },
                          }));
                        };
                        const resetAdj = () => {
                          setStudioCustomData((prev) => {
                            const next = { ...(prev.layerAdjustments || {}) };
                            delete next[selectedStudioLayerId];
                            return { ...prev, layerAdjustments: next };
                          });
                        };

                        return (
                          <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                              <div>
                                <span className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-600">
                                  {t("templatesPanel.selectedElementEyebrow")}
                                </span>
                                <h4 className="text-xs font-extrabold text-slate-900">
                                  {selectedStudioLayerLabel} ({selectedStudioLayerId})
                                </h4>
                              </div>
                              <button
                                type="button"
                                onClick={resetAdj}
                                className="px-2.5 py-1 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-[11px] font-bold text-slate-700 cursor-pointer"
                              >
                                {t("templatesPanel.resetBtn")}
                              </button>
                            </div>

                            {/* Directional Nudge & X / Y Position */}
                            <div className="grid grid-cols-2 gap-3">
                              <div>
                                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                                  {t("templatesPanel.posXLabel", { val: currentAdj.x || 0 })}
                                </label>
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => updateAdj({ x: (currentAdj.x || 0) - 10 })}
                                    className="px-2 py-1 rounded bg-white border border-slate-300 text-xs font-bold cursor-pointer hover:bg-slate-100"
                                  >
                                    ←
                                  </button>
                                  <input
                                    type="range"
                                    min="-300"
                                    max="300"
                                    value={currentAdj.x || 0}
                                    onChange={(e) => updateAdj({ x: Number(e.target.value) })}
                                    className="w-full"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => updateAdj({ x: (currentAdj.x || 0) + 10 })}
                                    className="px-2 py-1 rounded bg-white border border-slate-300 text-xs font-bold cursor-pointer hover:bg-slate-100"
                                  >
                                    →
                                  </button>
                                </div>
                              </div>

                              <div>
                                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                                  {t("templatesPanel.posYLabel", { val: currentAdj.y || 0 })}
                                </label>
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => updateAdj({ y: (currentAdj.y || 0) - 10 })}
                                    className="px-2 py-1 rounded bg-white border border-slate-300 text-xs font-bold cursor-pointer hover:bg-slate-100"
                                  >
                                    ↑
                                  </button>
                                  <input
                                    type="range"
                                    min="-300"
                                    max="300"
                                    value={currentAdj.y || 0}
                                    onChange={(e) => updateAdj({ y: Number(e.target.value) })}
                                    className="w-full"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => updateAdj({ y: (currentAdj.y || 0) + 10 })}
                                    className="px-2 py-1 rounded bg-white border border-slate-300 text-xs font-bold cursor-pointer hover:bg-slate-100"
                                  >
                                    ↓
                                  </button>
                                </div>
                              </div>
                            </div>

                            {/* Scale & Font Size Override */}
                            <div className="grid grid-cols-2 gap-3">
                              <div>
                                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                                  {t("templatesPanel.scaleLabel", { val: Math.round((currentAdj.scale || 1) * 100) })}
                                </label>
                                <input
                                  type="range"
                                  min="0.6"
                                  max="1.6"
                                  step="0.05"
                                  value={currentAdj.scale || 1}
                                  onChange={(e) => updateAdj({ scale: Number(e.target.value) })}
                                  className="w-full"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                                  {t("templatesPanel.fontSizeLabel", {
                                    val: currentAdj.fontSizePx ? `${currentAdj.fontSizePx} px` : t("templatesPanel.autoLabel"),
                                  })}
                                </label>
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateAdj({ fontSizePx: Math.max(9, (currentAdj.fontSizePx || 14) - 1) })
                                    }
                                    className="px-2.5 py-1 rounded bg-white border border-slate-300 text-xs font-extrabold cursor-pointer"
                                  >
                                    A-
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateAdj({ fontSizePx: Math.min(72, (currentAdj.fontSizePx || 14) + 1) })
                                    }
                                    className="px-2.5 py-1 rounded bg-white border border-slate-300 text-xs font-extrabold cursor-pointer"
                                  >
                                    A+
                                  </button>
                                  {currentAdj.fontSizePx && (
                                    <button
                                      type="button"
                                      onClick={() => updateAdj({ fontSizePx: undefined })}
                                      className="text-[10px] text-slate-500 underline cursor-pointer"
                                    >
                                      {t("templatesPanel.autoLabel")}
                                    </button>
                                  )}
                                </div>
                              </div>
                            </div>

                            {/* Text Color, Background Color & Visibility */}
                            <div className="grid grid-cols-3 gap-2 pt-1">
                              <div>
                                <label className="block text-[10px] font-bold text-slate-600 mb-1">
                                  {t("templatesPanel.textColorLabel")}
                                </label>
                                <input
                                  type="color"
                                  value={currentAdj.textColor || "#0f172a"}
                                  onChange={(e) => updateAdj({ textColor: e.target.value })}
                                  className="w-full h-8 rounded cursor-pointer border border-slate-300"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] font-bold text-slate-600 mb-1">
                                  {t("templatesPanel.bgColorLabel")}
                                </label>
                                <input
                                  type="color"
                                  value={currentAdj.bgColor || "#ffffff"}
                                  onChange={(e) => updateAdj({ bgColor: e.target.value })}
                                  className="w-full h-8 rounded cursor-pointer border border-slate-300"
                                />
                              </div>
                              <div className="flex flex-col justify-end">
                                <button
                                  type="button"
                                  onClick={() => updateAdj({ hidden: !currentAdj.hidden })}
                                  className={`h-8 px-2 rounded-lg text-[11px] font-bold border cursor-pointer ${
                                    currentAdj.hidden
                                      ? "bg-rose-600 text-white border-rose-600"
                                      : "bg-white text-slate-700 border-slate-300 hover:bg-slate-100"
                                  }`}
                                >
                                  {currentAdj.hidden ? t("templatesPanel.hiddenShowBtn") : t("templatesPanel.hideBlockBtn")}
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })()}

                      {/* Add Custom Movable Text / Badge Layer */}
                      <div className="p-3.5 rounded-2xl border border-slate-200 bg-white space-y-2.5">
                        <label className="block text-xs font-extrabold text-slate-800">
                          {t("templatesPanel.addFloatingLayerLabel")}
                        </label>
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={newFloatingLayerText}
                            onChange={(e) => setNewFloatingLayerText(e.target.value)}
                            placeholder={t("templatesPanel.floatingLayerPlaceholder")}
                            className="flex-1 px-3 py-1.5 text-xs border border-slate-300 rounded-xl"
                          />
                          <select
                            value={newFloatingLayerType}
                            onChange={(e) => setNewFloatingLayerType(e.target.value as "text" | "badge")}
                            className="px-2.5 py-1.5 text-xs font-bold border border-slate-300 rounded-xl bg-slate-50"
                          >
                            <option value="badge">{t("templatesPanel.floatingTypeBadge")}</option>
                            <option value="text">{t("templatesPanel.floatingTypeText")}</option>
                          </select>
                          <button
                            type="button"
                            onClick={() => {
                              if (!newFloatingLayerText.trim()) return;
                              const pal =
                                TEMPLATE_PALETTES.find((p) => p.id === studioPaletteId) || TEMPLATE_PALETTES[0];
                              const id = `custom_${Date.now()}`;
                              const newLayer = {
                                id,
                                text: newFloatingLayerText.trim(),
                                x: 60,
                                y: 60,
                                fontSize: newFloatingLayerType === "badge" ? 13 : 20,
                                fontWeight: 800,
                                color: newFloatingLayerType === "badge" ? "#ffffff" : pal.primary,
                                bgColor: newFloatingLayerType === "badge" ? pal.accent : "transparent",
                                padding: newFloatingLayerType === "badge" ? "6px 14px" : "4px 8px",
                                borderRadius: newFloatingLayerType === "badge" ? 999 : 6,
                              };
                              setStudioCustomData((prev) => ({
                                ...prev,
                                customLayers: [...(prev.customLayers || []), newLayer],
                              }));
                              setSelectedStudioLayerId(id);
                              setSelectedStudioLayerLabel(
                                t("templatesPanel.layerPrefix", { text: newFloatingLayerText.trim() })
                              );
                              setNewFloatingLayerText("");
                            }}
                            className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold cursor-pointer shrink-0"
                          >
                            {t("templatesPanel.addBtn")}
                          </button>
                        </div>

                        {(studioCustomData.customLayers || []).length > 0 && (
                          <div className="space-y-1.5 pt-1">
                            {(studioCustomData.customLayers || []).map((cl) => (
                              <div
                                key={cl.id}
                                className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs"
                              >
                                <input
                                  type="text"
                                  value={cl.text}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setStudioCustomData((prev) => ({
                                      ...prev,
                                      customLayers: (prev.customLayers || []).map((item) =>
                                        item.id === cl.id ? { ...item, text: val } : item
                                      ),
                                    }));
                                  }}
                                  className="flex-1 bg-white px-2 py-1 rounded border border-slate-200 text-xs font-semibold"
                                />
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedStudioLayerId(cl.id);
                                    setSelectedStudioLayerLabel(t("templatesPanel.layerPrefix", { text: cl.text }));
                                  }}
                                  className="px-2 py-1 rounded bg-indigo-50 text-indigo-700 text-[11px] font-bold cursor-pointer"
                                >
                                  {t("templatesPanel.moveBtn")}
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setStudioCustomData((prev) => ({
                                      ...prev,
                                      customLayers: (prev.customLayers || []).filter((item) => item.id !== cl.id),
                                    }))
                                  }
                                  className="p-1 text-rose-500 hover:bg-rose-50 rounded cursor-pointer"
                                >
                                  <Trash2 size={13} />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Bottom Action Buttons (Safe New Document vs Confirmed Active Doc Update) */}
                <div className="p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 space-y-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleStudioCreateNewDocument}
                    className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-[#0B46D8] to-[#1D4ED8] hover:from-[#0838B0] hover:to-[#1E40AF] text-white text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 shadow-lg cursor-pointer transition-all"
                  >
                    <FilePlus2 size={16} />
                    <span>{t("templatesPanel.openInEditorNewBtn")}</span>
                  </button>

                  {onLaunchMailMerge && (
                    <button
                      type="button"
                      onClick={handleStudioLaunchMailMerge}
                      className="w-full py-2.5 px-4 rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-800 text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer transition-all"
                    >
                      <span>📮</span>
                      <span>Générer en masse (Publipostage)</span>
                    </button>
                  )}

                  {!confirmOverwriteOpen ? (
                    <button
                      type="button"
                      onClick={() => setConfirmOverwriteOpen(true)}
                      className="w-full py-2 px-3 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 text-slate-700 dark:text-slate-300 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <FileCheck2 size={14} />
                      <span>{t("templatesPanel.applyToActiveDocBtn")}</span>
                    </button>
                  ) : (
                    <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 space-y-2">
                      <p className="text-[11px] font-bold text-amber-900">
                        {t("templatesPanel.confirmOverwriteText")}
                      </p>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleStudioApplyToActiveDoc}
                          className="flex-1 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-extrabold cursor-pointer"
                        >
                          {t("templatesPanel.confirmOverwriteYesBtn")}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmOverwriteOpen(false)}
                          className="px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-amber-900 text-xs font-bold cursor-pointer"
                        >
                          {t("templatesPanel.cancelBtn")}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* RIGHT: Live High-Definition Multi-Page / Recto-Verso Preview */}
              <div className="flex-1 bg-slate-100 dark:bg-slate-950 flex flex-col min-h-0 overflow-hidden">
                {/* Page Switcher Bar for Multi-page / Recto-Verso templates */}
                <div className="px-4 py-2.5 bg-white/85 dark:bg-slate-900/85 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0 flex-wrap">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                      {t("templatesPanel.previewHint")}
                    </span>
                    {studioRenderedPages.length > 1 && (
                      <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
                        {studioRenderedPages.map((_, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => setStudioPreviewPageIdx(idx)}
                            className={`px-3 py-1 rounded-lg text-xs font-extrabold cursor-pointer transition-all ${
                              studioPreviewPageIdx === idx
                                ? "bg-blue-600 text-white shadow-2xs"
                                : "text-slate-600 hover:text-slate-900"
                            }`}
                          >
                            {activeStudioFormatSpec.isPrintCard
                              ? idx === 0
                                ? t("templatesPanel.frontSide")
                                : t("templatesPanel.backSide")
                              : t("templatesPanel.pageOf", {
                                  current: idx + 1,
                                  total: studioRenderedPages.length,
                                })}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 text-[11px] font-extrabold border border-indigo-200">
                      {t("templatesPanel.activeBlockLabel", { label: selectedStudioLayerLabel })}
                    </span>
                    <span className="text-[11px] font-mono text-slate-500">
                      {activeStudioFormatSpec.widthPx} × {activeStudioFormatSpec.heightPx} px
                    </span>
                  </div>
                </div>

                {/* Scaled Page Canvas Viewport with Interactive Click-to-Select & Drag-to-Move */}
                <div className="flex-1 overflow-auto p-4 sm:p-8 flex items-start justify-center">
                  {(() => {
                    const currentHtml =
                      studioRenderedPages[
                        Math.min(studioPreviewPageIdx, studioRenderedPages.length - 1)
                      ] || "";
                    const maxViewportW = 680;
                    const maxViewportH = 740;
                    const scaleW = maxViewportW / activeStudioFormatSpec.widthPx;
                    const scaleH = maxViewportH / activeStudioFormatSpec.heightPx;
                    const previewScale = Math.min(0.68, Math.max(0.24, Math.min(scaleW, scaleH)));

                    return (
                      <div
                        style={{
                          width: `${Math.round(activeStudioFormatSpec.widthPx * previewScale)}px`,
                          height: `${Math.round(activeStudioFormatSpec.heightPx * previewScale)}px`,
                        }}
                        className="relative bg-white shadow-2xl rounded-lg overflow-hidden shrink-0 border border-slate-300 select-none"
                      >
                        <style>{`
                          .studio-interactive-canvas [data-tpl-layer] {
                            cursor: grab;
                            transition: outline 0.12s ease, box-shadow 0.12s ease;
                          }
                          .studio-interactive-canvas [data-tpl-layer]:hover {
                            outline: 2px dashed rgba(59, 130, 246, 0.75) !important;
                            outline-offset: 2px;
                          }
                          .studio-interactive-canvas [data-tpl-layer="${selectedStudioLayerId}"] {
                            outline: 2.5px solid #4f46e5 !important;
                            outline-offset: 2px;
                          }
                        `}</style>
                        <div
                          style={{
                            width: `${activeStudioFormatSpec.widthPx}px`,
                            height: `${activeStudioFormatSpec.heightPx}px`,
                            transform: `scale(${previewScale})`,
                            transformOrigin: "top left",
                          }}
                          className="studio-interactive-canvas absolute top-0 left-0 bg-white overflow-hidden"
                          onMouseDown={(e) => {
                            const target = e.target as HTMLElement;
                            const layerEl = target.closest("[data-tpl-layer]") as HTMLElement | null;
                            if (!layerEl) return;
                            e.preventDefault();
                            e.stopPropagation();
                            const layerId = layerEl.getAttribute("data-tpl-layer") || "header";
                            const layerLabel = layerEl.getAttribute("data-tpl-label") || layerId;
                            setSelectedStudioLayerId(layerId);
                            setSelectedStudioLayerLabel(layerLabel);

                            const startX = e.clientX;
                            const startY = e.clientY;
                            const existingAdj = studioCustomData.layerAdjustments?.[layerId] || {
                              x: 0,
                              y: 0,
                              scale: 1,
                            };
                            const origX = existingAdj.x || 0;
                            const origY = existingAdj.y || 0;

                            const handleMouseMove = (moveEv: MouseEvent) => {
                              const dx = Math.round((moveEv.clientX - startX) / previewScale);
                              const dy = Math.round((moveEv.clientY - startY) / previewScale);
                              setStudioCustomData((prev) => ({
                                ...prev,
                                layerAdjustments: {
                                  ...(prev.layerAdjustments || {}),
                                  [layerId]: {
                                    ...(prev.layerAdjustments?.[layerId] || { scale: 1 }),
                                    x: origX + dx,
                                    y: origY + dy,
                                  },
                                },
                              }));
                            };

                            const handleMouseUp = () => {
                              window.removeEventListener("mousemove", handleMouseMove);
                              window.removeEventListener("mouseup", handleMouseUp);
                            };

                            window.addEventListener("mousemove", handleMouseMove);
                            window.addEventListener("mouseup", handleMouseUp);
                          }}
                          dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(currentHtml) }}
                        />
                      </div>
                    );
                  })()}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          6. MODAL DE CRÉATION D'UN MODÈLE PERSONNALISÉ
         ==================================================================== */}
      {showCreateCustomModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-lg w-full p-6 border border-slate-200 dark:border-slate-800 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                {t("templatesPanel.customModalTitle")}
              </h3>
              <button
                type="button"
                onClick={() => setShowCreateCustomModal(false)}
                className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center text-slate-600 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {t("templatesPanel.customModalNameLabel")}
                </label>
                <input
                  type="text"
                  value={newCustomName}
                  onChange={(e) => setNewCustomName(e.target.value)}
                  placeholder={t("templatesPanel.customModalNamePlaceholder")}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {t("templatesPanel.customModalCategoryLabel")}
                </label>
                <input
                  type="text"
                  value={newCustomCategory}
                  onChange={(e) => setNewCustomCategory(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {t("templatesPanel.customModalContentLabel")}
                </label>
                <textarea
                  rows={6}
                  value={newCustomHtml}
                  onChange={(e) => setNewCustomHtml(e.target.value)}
                  placeholder={t("templatesPanel.customModalContentPlaceholder")}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCreateCustomModal(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 cursor-pointer"
              >
                {t("templatesPanel.cancelBtn")}
              </button>
              <button
                type="button"
                onClick={handleSaveCustomUserTemplate}
                disabled={!newCustomName.trim() || !newCustomHtml.trim()}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Save size={14} />
                <span>{t("templatesPanel.saveTemplateBtn")}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

import React, { useMemo, useState, useEffect, useCallback } from "react";
import { SmartDocument } from "../types";
import { useTranslation } from "react-i18next";
import { authService } from "../lib/authService";

interface FlybookToolPanelProps {
  documents: SmartDocument[];
  isLoading?: boolean;
  onSelectDocumentForFlybook: (doc: SmartDocument) => void;
  onCreateFirstDocument: () => void;
}

function getDocumentPageCount(doc: SmartDocument): number {
  if (Array.isArray(doc.pageDimensions) && doc.pageDimensions.length > 0) {
    return doc.pageDimensions.length;
  }
  try {
    const parsed = JSON.parse(doc.content || "[]");
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed.length;
    }
  } catch {}
  return 1;
}

function getPlainSnippet(doc: SmartDocument): string {
  try {
    let raw = doc.content || "";
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      raw = parsed.join(" ");
    }
    const text = String(raw)
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/gi, " ")
      .replace(/\s+/g, " ")
      .trim();
    return text;
  } catch {
    return String(doc.content || "")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }
}

function isUntouchedAutoPlaceholder(doc: SmartDocument, totalDocsCount: number): boolean {
  if (totalDocsCount !== 1) return false;
  const isDefaultTitle =
    !doc.title ||
    doc.title.trim() === "Document sans titre" ||
    doc.title.trim() === "Nouveau document";
  if (!isDefaultTitle) return false;

  const hasElements = Array.isArray(doc.elements) && doc.elements.length > 0;
  const hasSignatures = Array.isArray(doc.signatures) && doc.signatures.length > 0;
  const hasCover = Boolean(doc.coverImage);
  const hasCustomBg =
    Array.isArray(doc.pageBackgrounds) &&
    doc.pageBackgrounds.some((bg) => bg && bg !== "#ffffff" && bg !== "white");

  if (hasElements || hasSignatures || hasCover || hasCustomBg) return false;

  const snippet = getPlainSnippet(doc);
  return snippet.length === 0;
}

export const FlybookToolPanel: React.FC<FlybookToolPanelProps> = ({
  documents,
  isLoading = false,
  onSelectDocumentForFlybook,
  onCreateFirstDocument,
}) => {
  const { t, i18n } = useTranslation();
  const [reactionsByDoc, setReactionsByDoc] = useState<Record<string, { likes: number; dislikes: number }>>({});
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [sortBy, setSortBy] = useState<'recent' | 'likes' | 'dislikes' | 'title' | 'pages'>(() => {
    try {
      const saved = localStorage.getItem("simplify_flybook_sort_by");
      if (saved === "recent" || saved === "likes" || saved === "dislikes" || saved === "title" || saved === "pages") {
        return saved;
      }
    } catch {}
    return "recent";
  });
  const [likedOnly, setLikedOnly] = useState<boolean>(false);

  const handleChangeSortBy = (nextSort: 'recent' | 'likes' | 'dislikes' | 'title' | 'pages') => {
    setSortBy(nextSort);
    try {
      localStorage.setItem("simplify_flybook_sort_by", nextSort);
    } catch {}
  };

  const fetchOwnerReactions = useCallback(async () => {
    try {
      const token = await authService.getFreshToken();
      if (!token) return;
      const resp = await fetch("/api/flipbooks/my-reactions", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!resp.ok) return;
      const data = await resp.json();
      if (data?.success && data.reactionsByDocument && typeof data.reactionsByDocument === "object") {
        setReactionsByDoc(data.reactionsByDocument);
      }
    } catch {
      // Ignore silent background stats fetch error
    }
  }, []);

  useEffect(() => {
    void fetchOwnerReactions();
  }, [fetchOwnerReactions, documents.length]);

  useEffect(() => {
    const onUpdated = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail;
      if (detail?.documentId) {
        setReactionsByDoc((prev) => ({
          ...prev,
          [String(detail.documentId)]: {
            likes: Number(detail.likes || 0),
            dislikes: Number(detail.dislikes || 0),
          },
        }));
      } else {
        void fetchOwnerReactions();
      }
    };
    window.addEventListener("flipbook-reactions-updated", onUpdated);
    return () => window.removeEventListener("flipbook-reactions-updated", onUpdated);
  }, [fetchOwnerReactions]);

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

  const userDocuments = useMemo(() => {
    if (!Array.isArray(documents) || documents.length === 0) return [];
    if (documents.length === 1 && isUntouchedAutoPlaceholder(documents[0], 1)) {
      return [];
    }
    return documents;
  }, [documents]);

  const displayedDocuments = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase();
    let filtered = likedOnly
      ? userDocuments.filter((doc) => (reactionsByDoc[doc.id]?.likes || 0) > 0)
      : [...userDocuments];

    if (normalizedQuery) {
      filtered = filtered.filter((doc) => {
        const title = (doc.title || "").toLowerCase();
        if (title.includes(normalizedQuery)) return true;
        const snippet = getPlainSnippet(doc).toLowerCase();
        return snippet.includes(normalizedQuery);
      });
    }

    filtered.sort((a, b) => {
      const aStats = reactionsByDoc[a.id] || { likes: 0, dislikes: 0 };
      const bStats = reactionsByDoc[b.id] || { likes: 0, dislikes: 0 };
      if (sortBy === 'likes') {
        if (bStats.likes !== aStats.likes) return bStats.likes - aStats.likes;
        return aStats.dislikes - bStats.dislikes;
      }
      if (sortBy === 'dislikes') {
        if (bStats.dislikes !== aStats.dislikes) return bStats.dislikes - aStats.dislikes;
        return aStats.likes - bStats.likes;
      }
      if (sortBy === 'pages') {
        const diff = getDocumentPageCount(b) - getDocumentPageCount(a);
        if (diff !== 0) return diff;
      }
      if (sortBy === 'title') {
        return (a.title || '').localeCompare(b.title || '', dateLocale);
      }
      const aTime = a.updatedAt ? new Date(a.updatedAt).getTime() : 0;
      const bTime = b.updatedAt ? new Date(b.updatedAt).getTime() : 0;
      return bTime - aTime;
    });

    return filtered;
  }, [userDocuments, reactionsByDoc, sortBy, likedOnly, searchQuery, dateLocale]);

  if (isLoading) {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-12 text-center shadow-xs">
        <div className="w-10 h-10 border-3 border-indigo-600 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
        <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
          {t("flybookTool.loadingDocs")}
        </p>
      </div>
    );
  }

  if (userDocuments.length === 0) {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-8 sm:p-14 text-center shadow-xs max-w-2xl mx-auto my-6">
        <div className="w-16 h-16 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-100 dark:border-indigo-800/60 flex items-center justify-center text-3xl mx-auto mb-5 shadow-2xs">
          📖
        </div>
        <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white mb-3">
          {t("flybookTool.emptyTitle")}
        </h2>
        <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 max-w-lg mx-auto leading-relaxed mb-7">
          {t("flybookTool.emptyDesc")}
        </p>
        <button
          type="button"
          onClick={onCreateFirstDocument}
          className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-2xl bg-slate-900 hover:bg-indigo-600 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white text-sm font-bold shadow-md transition-all cursor-pointer"
        >
          <span>✨</span>
          <span>{t("flybookTool.createFirstBtn")}</span>
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4 pb-8">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 px-4 py-3.5 space-y-3 shadow-2xs">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <span>📖</span>
              <span>{t("flybookTool.heading")}</span>
            </h2>
            <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {t("flybookTool.subtitle")}
            </p>
          </div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-bold shrink-0">
            <span>📚</span>
            <span>
              {displayedDocuments.length} {displayedDocuments.length > 1 ? t("flybookTool.docPlural") : t("flybookTool.docSingular")}
            </span>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <div className="relative flex-1 min-w-0">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs pointer-events-none select-none">
              🔍
            </span>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Rechercher un document par titre ou mot-clé..."
              aria-label="Rechercher un document Flybook"
              className="w-full pl-8 pr-8 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-400"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Effacer la recherche"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer px-1"
              >
                ✕
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <select
              aria-label="Trier les documents Flybook"
              value={sortBy}
              onChange={(e) => handleChangeSortBy(e.target.value as 'recent' | 'likes' | 'dislikes' | 'title' | 'pages')}
              className="flex-1 sm:flex-initial px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-xs font-bold cursor-pointer focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
            >
              <option value="recent">🕒 Plus récents</option>
              <option value="likes">👍 Plus aimés</option>
              <option value="dislikes">👎 Plus dislikés</option>
              <option value="pages">📄 Plus de pages</option>
              <option value="title">🔤 A → Z</option>
            </select>

            <button
              type="button"
              onClick={() => setLikedOnly((prev) => !prev)}
              className={`inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                likedOnly
                  ? "bg-emerald-600 text-white border-emerald-700"
                  : "bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
              }`}
              title="Afficher uniquement les documents avec au moins un J'aime"
            >
              <span>👍</span>
              <span>Aimés</span>
            </button>
          </div>
        </div>
      </div>

      {displayedDocuments.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-8 text-center shadow-2xs">
          <div className="text-2xl mb-2">{searchQuery.trim() ? "🔍" : "👍"}</div>
          <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
            {searchQuery.trim()
              ? `Aucun document ne correspond à « ${searchQuery.trim()} »`
              : "Aucun document n’a encore reçu de « J’aime »"}
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery("");
              setLikedOnly(false);
            }}
            className="mt-3 px-4 py-1.5 rounded-xl bg-slate-900 hover:bg-indigo-600 text-white text-xs font-bold cursor-pointer transition-colors"
          >
            Réinitialiser les filtres
          </button>
        </div>
      ) : (
      <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-8 gap-1.5 sm:gap-2">
        {displayedDocuments.map((doc) => {
          const pagesCount = getDocumentPageCount(doc);
          const stats = reactionsByDoc[doc.id] || { likes: 0, dislikes: 0 };
          const formattedDate = doc.updatedAt
            ? new Date(doc.updatedAt).toLocaleDateString(dateLocale, {
                day: "2-digit",
                month: "2-digit",
              })
            : "";

          return (
            <button
              key={doc.id}
              type="button"
              onClick={() => onSelectDocumentForFlybook(doc)}
              className="group text-left bg-white dark:bg-slate-900 rounded-lg border border-slate-200/90 dark:border-slate-800 hover:border-indigo-500 dark:hover:border-indigo-500 p-1.5 sm:p-2 shadow-2xs hover:shadow-xs transition-all flex flex-col justify-between cursor-pointer"
            >
              <div>
                <div className="flex items-center justify-between gap-1 mb-1">
                  <div className="w-5 h-5 rounded-md bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-100 dark:border-indigo-900 text-[10px] flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                    📖
                  </div>
                  <span className="inline-flex items-center px-1 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[9px] font-bold text-slate-600 dark:text-slate-300 leading-none">
                    {pagesCount}p
                  </span>
                </div>

                <h3 className="text-[10px] sm:text-[11px] font-bold text-slate-900 dark:text-white group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors line-clamp-1 leading-tight">
                  {doc.title || t("flybookTool.untitled")}
                </h3>

                <div className="mt-1.5 flex items-center gap-1.5 text-[9px] font-bold">
                  <span
                    className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/50"
                    title="J'aime"
                  >
                    <span>👍</span>
                    <span className="font-mono">{stats.likes}</span>
                  </span>
                  <span
                    className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200/70 dark:border-rose-800/50"
                    title="Je n'aime pas"
                  >
                    <span>👎</span>
                    <span className="font-mono">{stats.dislikes}</span>
                  </span>
                </div>
              </div>

              <div className="mt-1.5 pt-1 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-[9px] leading-none">
                <span className="text-slate-400 dark:text-slate-500 font-medium truncate">
                  {formattedDate || t("flybookTool.docShort")}
                </span>
                <span className="font-bold text-indigo-600 dark:text-indigo-400 shrink-0">
                  {t("flybookTool.readAction")}
                </span>
              </div>
            </button>
          );
        })}
      </div>
      )}
    </div>
  );
};
export default FlybookToolPanel;

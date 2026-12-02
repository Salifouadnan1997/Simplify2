/**
 * Reusable History View for Imported Documents, Audios, and Translations
 * Used both inside User Space (UserProfile) and inside DocumentTranslatorPanel.
 */

import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { SUPPORTED_LANGUAGES_CATALOG } from '../utils/languageDetector';
import {
  listTranslationHistory,
  searchTranslationHistory,
  deleteTranslationHistoryItem,
  type TranslationHistorySummary,
} from '../utils/translationHistoryService';

interface TranslationHistoryPanelProps {
  currentUser?: any;
  onSelectHistoryItem: (itemId: string, preferredTargetLang?: string) => void;
  compact?: boolean;
}

export const TranslationHistoryPanel: React.FC<TranslationHistoryPanelProps> = ({
  currentUser,
  onSelectHistoryItem,
  compact = false,
}) => {
  const { t, i18n } = useTranslation();
  const dateLocale =
    i18n.language === 'en'
      ? 'en-US'
      : i18n.language === 'es'
      ? 'es-ES'
      : i18n.language === 'pt'
      ? 'pt-BR'
      : i18n.language === 'ar'
      ? 'ar-SA'
      : 'fr-FR';
  const [items, setItems] = useState<TranslationHistorySummary[]>([]);
  const [contentMatchedItems, setContentMatchedItems] = useState<
    TranslationHistorySummary[] | null
  >(null);
  const [isSearchingContent, setIsSearchingContent] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [filterType, setFilterType] = useState<'all' | 'document' | 'audio'>('all');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadHistory = async () => {
    setLoading(true);
    try {
      const list = await listTranslationHistory(currentUser);
      setItems(list);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadHistory();
  }, [currentUser?.email, currentUser?.id]);

  // Debounced deep search inside source text & all translated versions (Proposition 1)
  useEffect(() => {
    const trimmed = searchTerm.trim();
    if (trimmed.length < 2) {
      setContentMatchedItems(null);
      setIsSearchingContent(false);
      return;
    }

    let cancelled = false;
    setIsSearchingContent(true);
    const timer = window.setTimeout(async () => {
      try {
        const results = await searchTranslationHistory(trimmed, currentUser);
        if (!cancelled) {
          setContentMatchedItems(results);
        }
      } finally {
        if (!cancelled) {
          setIsSearchingContent(false);
        }
      }
    }, 200);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchTerm, currentUser?.email, currentUser?.id]);

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    try {
      await deleteTranslationHistoryItem(id, currentUser);
      setItems((prev) => prev.filter((item) => item.id !== id));
      setContentMatchedItems((prev) =>
        prev ? prev.filter((item) => item.id !== id) : null
      );
    } finally {
      setDeletingId(null);
    }
  };

  const baseList = contentMatchedItems ?? items;
  const filteredItems = baseList.filter((item) => {
    if (filterType === 'document' && item.sourceType !== 'document') return false;
    if (filterType === 'audio' && item.sourceType === 'document') return false;
    if (searchTerm.trim() && contentMatchedItems === null) {
      const q = searchTerm.toLowerCase();
      const inTitle = item.title.toLowerCase().includes(q);
      const inFile = item.originalFilename.toLowerCase().includes(q);
      const inLangs = item.translations.some((t) =>
        t.targetLangName.toLowerCase().includes(q)
      );
      if (!inTitle && !inFile && !inLangs) return false;
    }
    return true;
  });

  const getLangFlag = (code: string) =>
    SUPPORTED_LANGUAGES_CATALOG.find((l) => l.code === code)?.flag || '🌐';

  const getLangName = (code: string) =>
    SUPPORTED_LANGUAGES_CATALOG.find((l) => l.code === code)?.name || code.toUpperCase();

  return (
    <div className="space-y-4">
      {/* Search & Filter Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => setFilterType('all')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
              filterType === 'all'
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            {t('translationHistory.filterAll', { count: items.length })}
          </button>
          <button
            type="button"
            onClick={() => setFilterType('document')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
              filterType === 'document'
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            {t('translationHistory.filterDocs')}
          </button>
          <button
            type="button"
            onClick={() => setFilterType('audio')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
              filterType === 'audio'
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            {t('translationHistory.filterAudios')}
          </button>
        </div>

        <div className="relative w-full sm:w-72">
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder={t('translationHistory.searchPlaceholder')}
            className="w-full px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 focus:outline-none focus:border-blue-500"
          />
          {isSearchingContent && (
            <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] animate-spin">
              ⏳
            </span>
          )}
        </div>
      </div>

      {/* Content */}
      {loading ? (
        <div className="py-12 text-center text-xs font-semibold text-slate-500 space-y-2">
          <div className="text-2xl animate-spin inline-block">⏳</div>
          <p>{t('translationHistory.loading')}</p>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="py-12 px-4 text-center bg-slate-50 border border-slate-200/80 rounded-2xl text-slate-500 space-y-2">
          <div className="text-3xl">📭</div>
          <p className="text-xs font-bold text-slate-700">
            {items.length === 0
              ? t('translationHistory.emptyNone')
              : t('translationHistory.emptyNoMatch')}
          </p>
          <p className="text-[11px] text-slate-500">
            {t('translationHistory.emptyHint')}
          </p>
        </div>
      ) : (
        <div className={`space-y-2.5 ${compact ? 'max-h-[60vh] overflow-y-auto pr-1' : ''}`}>
          {filteredItems.map((item) => {
            const isAudio = item.sourceType !== 'document';
            const dateStr = new Date(item.updatedAt).toLocaleDateString(dateLocale, {
              day: '2-digit',
              month: 'short',
              year: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            });

            return (
              <div
                key={item.id}
                className="p-3.5 rounded-2xl bg-white border border-slate-200 hover:border-blue-300 shadow-2xs transition-all space-y-2.5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-base shrink-0">{isAudio ? '🎙️' : '📄'}</span>
                      <h4 className="text-xs sm:text-sm font-extrabold text-slate-900 truncate">
                        {item.title}
                      </h4>
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10px] font-black uppercase">
                        {item.fileFormat}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-800 text-[10px] font-bold">
                        {getLangFlag(item.sourceLang)} {getLangName(item.sourceLang)}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      {dateStr} • {t('translationHistory.pageCount', { count: item.pageCount })}
                      {item.hasAudio ? ` • ${t('translationHistory.audioSaved')}` : ''}
                    </p>
                    {item.matchSnippet && (
                      <p className="text-[11px] text-indigo-800 bg-indigo-50/80 border border-indigo-100 rounded-lg px-2.5 py-1 mt-1">
                        <span className="font-bold">
                          {item.matchedField === 'translation' && item.matchedTargetLangName
                            ? t('translationHistory.matchedInTranslation', { lang: item.matchedTargetLangName })
                            : t('translationHistory.matchedInOriginal')}
                        </span>
                        <span className="italic">« {item.matchSnippet} »</span>
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onSelectHistoryItem(item.id, item.matchedTargetLang)}
                      className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold cursor-pointer transition-colors"
                    >
                      {t('translationHistory.openBtn')}
                    </button>
                    <button
                      type="button"
                      disabled={deletingId === item.id}
                      onClick={() => handleDelete(item.id)}
                      className="px-2.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold cursor-pointer disabled:opacity-40"
                      title={t('translationHistory.deleteTooltip')}
                    >
                      🗑️
                    </button>
                  </div>
                </div>

                {/* All Translations Done for this Document */}
                {item.translations.length > 0 ? (
                  <div className="flex items-center gap-1.5 flex-wrap pt-1 border-t border-slate-100">
                    <span className="text-[11px] font-bold text-slate-500 mr-1">
                      {t('translationHistory.translationsLabel', { count: item.translations.length })}
                    </span>
                    {item.translations.map((tr) => (
                      <button
                        key={`${item.id}-${tr.targetLang}`}
                        type="button"
                        onClick={() => onSelectHistoryItem(item.id, tr.targetLang)}
                        className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 text-[11px] font-bold cursor-pointer transition-colors flex items-center gap-1"
                        title={t('translationHistory.openTranslationTooltip', { lang: tr.targetLangName })}
                      >
                        <span>{getLangFlag(tr.targetLang)}</span>
                        <span>{tr.targetLangName}</span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="pt-1 border-t border-slate-100 text-[11px] text-slate-400">
                    {t('translationHistory.notYetTranslated')}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

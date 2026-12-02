import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Link2,
  Bookmark,
  FileText,
  ExternalLink,
  Trash2,
  Plus,
  Check,
  X,
  Compass,
  ListOrdered,
  ArrowRight,
  Sparkles,
  ChevronRight,
  ChevronDown,
  Edit3,
} from 'lucide-react';
import { DocumentBookmark, DocumentElement, DocumentLink } from '../types';

export interface LinkEditorModalProps {
  isOpen: boolean;
  onClose: () => void;
  totalPages: number;
  currentPageIndex?: number;
  elements?: DocumentElement[];
  element?: DocumentElement | null;
  doc?: any;
  pageIds?: string[];
  initialLinkData?: DocumentLink;
  initialUrl?: string;
  targetLabel?: string;
  onApplyLink?: (linkData: DocumentLink | null, clickableText?: string) => void;
  onSaveLink?: (linkData: DocumentLink | null, clickableText?: string) => void;
  onNavigatePreview?: (pageIndex: number, targetY?: number, targetElementId?: string) => void;
  onTestLink?: (pageIndex: number, targetY?: number, targetElementId?: string) => void;
}

export const LinkEditorModal: React.FC<LinkEditorModalProps> = ({
  isOpen,
  onClose,
  totalPages,
  currentPageIndex = 0,
  element,
  doc,
  pageIds: propPageIds,
  initialLinkData: propInitialLinkData,
  initialUrl: propInitialUrl,
  onApplyLink,
  onSaveLink,
}) => {
  const { t } = useTranslation();
  const pageIds = propPageIds || doc?.pageIds;
  const initialLinkData = propInitialLinkData || element?.linkData;
  const initialUrl = propInitialUrl || element?.link;

  const [clickableText, setClickableText] = useState<string>('');
  const [externalUrl, setExternalUrl] = useState<string>('');
  const [targetPageIndex, setTargetPageIndex] = useState<number>(0);

  useEffect(() => {
    if (!isOpen) return;

    const existingText =
      element?.type === 'text'
        ? (element.content || '').trim()
        : (initialLinkData?.label || '').trim();
    setClickableText(existingText || t('linkAndBookmark.defaultClickableText'));

    if (
      (initialLinkData?.linkType === 'external' || initialLinkData?.type === 'external') &&
      initialLinkData?.url
    ) {
      setExternalUrl(initialLinkData.url);
    } else if (initialUrl && !initialUrl.startsWith('#page-')) {
      setExternalUrl(initialUrl);
    } else {
      setExternalUrl('');
    }

    if (initialLinkData && typeof initialLinkData.targetPageIndex === 'number') {
      setTargetPageIndex(Math.max(0, Math.min(Math.max(0, totalPages - 1), initialLinkData.targetPageIndex)));
    } else if (initialUrl) {
      const m = initialUrl.match(/^#page-(\d+)/i);
      if (m) {
        setTargetPageIndex(Math.max(0, Math.min(Math.max(0, totalPages - 1), parseInt(m[1], 10) - 1)));
      } else {
        setTargetPageIndex(currentPageIndex > 0 ? 0 : Math.min(Math.max(0, totalPages - 1), 1));
      }
    } else {
      setTargetPageIndex(currentPageIndex > 0 ? 0 : Math.min(Math.max(0, totalPages - 1), 1));
    }
  }, [isOpen, element, initialLinkData, initialUrl, currentPageIndex, totalPages]);

  if (!isOpen) return null;

  const safeTotalPages = Math.max(1, totalPages);

  const handleSave = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmedUrl = externalUrl.trim();
    const validPageIdx = Math.max(0, Math.min(safeTotalPages - 1, targetPageIndex));

    if (trimmedUrl.length > 0) {
      const normalizedUrl = /^(https?:\/\/|mailto:|tel:|\/)/i.test(trimmedUrl)
        ? trimmedUrl
        : `https://${trimmedUrl}`;
      const finalText = clickableText.trim() || trimmedUrl;
      const newLinkData: DocumentLink = {
        type: 'external',
        linkType: 'external',
        url: normalizedUrl,
        label: finalText,
      };
      if (onApplyLink) onApplyLink(newLinkData, finalText);
      if (onSaveLink) onSaveLink(newLinkData, finalText);
      onClose();
      return;
    }

    const finalText = clickableText.trim() || t('linkAndBookmark.pageNum', { num: validPageIdx + 1 });
    const newLinkData: DocumentLink = {
      type: 'internal',
      linkType: 'internal',
      targetPageIndex: validPageIdx,
      targetPageId: pageIds?.[validPageIdx],
      targetX: 0,
      targetY: 0,
      label: finalText,
    };

    if (onApplyLink) onApplyLink(newLinkData, finalText);
    if (onSaveLink) onSaveLink(newLinkData, finalText);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <form
        onSubmit={handleSave}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Link2 className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              {t('linkAndBookmark.linkModalTitle')}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            title={t('linkAndBookmark.closeTitle')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body: 3 Fields + Save Button */}
        <div className="p-4 space-y-3.5">
          {/* Champ 1 : Texte cliquable */}
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
              {t('linkAndBookmark.clickableTextLabel')}
            </label>
            <input
              type="text"
              value={clickableText}
              onChange={(e) => setClickableText(e.target.value)}
              placeholder={t('linkAndBookmark.clickableTextPlaceholder')}
              autoFocus
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {/* Champ 2 : Lien de redirection (Site web / URL) */}
          <div>
            <label className="flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
              <span className="flex items-center gap-1.5">
                <ExternalLink className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span>{t('linkAndBookmark.externalUrlLabel')}</span>
              </span>
              {externalUrl.trim().length > 0 && (
                <button
                  type="button"
                  onClick={() => setExternalUrl('')}
                  className="text-[10px] font-semibold text-slate-400 hover:text-red-500 cursor-pointer"
                >
                  {t('linkAndBookmark.clearBtn')}
                </button>
              )}
            </label>
            <input
              type="text"
              value={externalUrl}
              onChange={(e) => setExternalUrl(e.target.value)}
              placeholder={t('linkAndBookmark.externalUrlPlaceholder')}
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {/* Champ 3 : Lien interne (Page du document) */}
          <div className={externalUrl.trim().length > 0 ? 'opacity-60 transition-opacity' : ''}>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
              {t('linkAndBookmark.internalPageLabel')}
            </label>
            <select
              value={targetPageIndex}
              onChange={(e) => {
                setTargetPageIndex(parseInt(e.target.value, 10));
                if (externalUrl.trim().length > 0) {
                  setExternalUrl('');
                }
              }}
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
            >
              {Array.from({ length: safeTotalPages }).map((_, idx) => (
                <option key={idx} value={idx}>
                  {t('linkAndBookmark.pageNum', { num: idx + 1 })}
                </option>
              ))}
            </select>
          </div>

          {/* Bouton : Enregistrer */}
          <button
            type="submit"
            className="w-full py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm transition-colors cursor-pointer flex items-center justify-center gap-1.5"
          >
            <Check className="w-4 h-4" />
            <span>{t('linkAndBookmark.saveBtn')}</span>
          </button>
        </div>
      </form>
    </div>
  );
};

export interface BookmarksAndTocModalProps {
  isOpen: boolean;
  onClose: () => void;
  bookmarks?: DocumentBookmark[];
  doc?: any;
  totalPages: number;
  currentPageIndex?: number;
  activePageIndex?: number;
  pageIds?: string[];
  onUpdateBookmarks: (nextBookmarks: DocumentBookmark[]) => void;
  onNavigateToBookmark?: (pageIndex: number, targetY?: number, targetElementId?: string) => void;
  onNavigateToPage?: (pageIndex: number, targetY?: number, targetElementId?: string) => void;
  onGenerateInteractiveToc: (targetPageIndex: number) => void;
  onCreateTestDocument?: () => void;
  onLoadTestDocument?: () => void;
}

export const BookmarksAndTocModal: React.FC<BookmarksAndTocModalProps> = ({
  isOpen,
  onClose,
  bookmarks: propBookmarks,
  doc,
  totalPages,
  currentPageIndex: propCurrentPageIndex,
  activePageIndex,
  pageIds: propPageIds,
  onUpdateBookmarks,
  onNavigateToBookmark,
  onNavigateToPage,
  onGenerateInteractiveToc,
  onCreateTestDocument,
  onLoadTestDocument,
}) => {
  const { t } = useTranslation();
  const bookmarks = propBookmarks || doc?.bookmarks || [];
  const currentPageIndex = propCurrentPageIndex !== undefined ? propCurrentPageIndex : (activePageIndex !== undefined ? activePageIndex : 0);
  const pageIds = propPageIds || doc?.pageIds;

  const handleNavigate = (pIdx: number, y?: number, elId?: string) => {
    if (onNavigateToBookmark) onNavigateToBookmark(pIdx, y, elId);
    if (onNavigateToPage) onNavigateToPage(pIdx, y, elId);
  };

  const handleCreateTest = () => {
    if (onCreateTestDocument) onCreateTestDocument();
    if (onLoadTestDocument) onLoadTestDocument();
  };

  const [newTitle, setNewTitle] = useState('');
  const [newPageIdx, setNewPageIdx] = useState(currentPageIndex);
  const [newTargetY, setNewTargetY] = useState(0);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');

  useEffect(() => {
    if (isOpen) {
      setNewPageIdx(currentPageIndex);
    }
  }, [isOpen, currentPageIndex]);

  if (!isOpen) return null;

  const handleAddBookmark = () => {
    const title = newTitle.trim() || t('linkAndBookmark.defaultBookmarkTitle', { num: newPageIdx + 1 });
    const item: DocumentBookmark = {
      id: `bm-${Date.now().toString(36)}`,
      title,
      pageIndex: Math.max(0, Math.min(totalPages - 1, newPageIdx)),
      pageId: pageIds?.[newPageIdx],
      targetY: newTargetY,
    };
    onUpdateBookmarks([...(bookmarks || []), item]);
    setNewTitle('');
  };

  const handleDeleteBookmark = (id: string) => {
    const filterTree = (list: DocumentBookmark[]): DocumentBookmark[] =>
      list
        .filter((b) => b.id !== id)
        .map((b) => ({
          ...b,
          children: b.children ? filterTree(b.children) : undefined,
        }));
    onUpdateBookmarks(filterTree(bookmarks || []));
  };

  const handleRenameSave = (id: string) => {
    if (!editingTitle.trim()) {
      setEditingId(null);
      return;
    }
    const mapTree = (list: DocumentBookmark[]): DocumentBookmark[] =>
      list.map((b) =>
        b.id === id
          ? { ...b, title: editingTitle.trim() }
          : { ...b, children: b.children ? mapTree(b.children) : undefined }
      );
    onUpdateBookmarks(mapTree(bookmarks || []));
    setEditingId(null);
  };

  const renderBookmarkNode = (bm: DocumentBookmark, depth = 0) => (
    <div
      key={bm.id}
      style={{ marginLeft: `${depth * 16}px` }}
      className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/80 hover:border-blue-400 transition-all"
    >
      <div className="flex items-center gap-2 min-w-0 flex-1">
        <Bookmark className="w-4 h-4 text-blue-600 shrink-0" />
        {editingId === bm.id ? (
          <input
            type="text"
            value={editingTitle}
            onChange={(e) => setEditingTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleRenameSave(bm.id);
              if (e.key === 'Escape') setEditingId(null);
            }}
            autoFocus
            className="flex-1 px-2 py-1 text-xs rounded border border-blue-500 bg-white dark:bg-slate-900"
          />
        ) : (
          <button
            type="button"
            onClick={() => {
              onNavigateToBookmark(bm.pageIndex, bm.targetY, bm.targetElementId);
              onClose();
            }}
            className="text-left min-w-0 flex-1 group"
          >
            <div className="text-xs font-bold text-slate-800 dark:text-slate-100 group-hover:text-blue-600 truncate">
              {bm.title}
            </div>
            <div className="text-[10px] text-slate-500">
              {t('linkAndBookmark.pageNum', { num: bm.pageIndex + 1 })}{' '}
              {bm.targetY ? t('linkAndBookmark.positionSuffix', { pct: Math.round(bm.targetY) }) : ''}
            </div>
          </button>
        )}
      </div>

      <div className="flex items-center gap-1 shrink-0">
        {editingId === bm.id ? (
          <button
            type="button"
            onClick={() => handleRenameSave(bm.id)}
            className="p-1.5 rounded-lg bg-blue-600 text-white hover:bg-blue-700"
            title={t('linkAndBookmark.validateTitle')}
          >
            <Check className="w-3.5 h-3.5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              setEditingId(bm.id);
              setEditingTitle(bm.title);
            }}
            className="p-1.5 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-blue-50"
            title={t('linkAndBookmark.renameTitle')}
          >
            <Edit3 className="w-3.5 h-3.5" />
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            handleNavigate(bm.pageIndex, bm.targetY, bm.targetElementId);
            onClose();
          }}
          className="px-2 py-1 rounded-lg bg-blue-600/10 text-blue-600 hover:bg-blue-600 hover:text-white text-[11px] font-bold transition-colors"
        >
          {t('linkAndBookmark.goToPageShort', { num: bm.pageIndex + 1 })}
        </button>
        <button
          type="button"
          onClick={() => handleDeleteBookmark(bm.id)}
          className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50"
          title={t('linkAndBookmark.deleteTitle')}
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-xl overflow-hidden animate-in fade-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 bg-slate-900 text-white">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-400">
              <Bookmark className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold tracking-tight">{t('linkAndBookmark.bookmarksTitle')}</h3>
              <p className="text-[11px] text-slate-400">
                {t('linkAndBookmark.bookmarksSubtitle')}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-5 max-h-[78vh] overflow-y-auto">
          {/* Quick Actions: Generate Interactive Sommaire + Load Test Document */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => {
                onGenerateInteractiveToc(currentPageIndex);
                onClose();
              }}
              className="flex items-center gap-2.5 p-3 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 text-white text-left shadow-md hover:opacity-95 transition-opacity"
            >
              <ListOrdered className="w-5 h-5 shrink-0" />
              <div>
                <div className="text-xs font-bold">{t('linkAndBookmark.generateTocTitle')}</div>
                <div className="text-[10px] text-blue-100">
                  {t('linkAndBookmark.generateTocDesc', { num: currentPageIndex + 1 })}
                </div>
              </div>
            </button>

            {(onCreateTestDocument || onLoadTestDocument) && (
              <button
                type="button"
                onClick={() => {
                  handleCreateTest();
                  onClose();
                }}
                className="flex items-center gap-2.5 p-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-left border border-slate-700 transition-colors"
              >
                <Sparkles className="w-5 h-5 text-amber-400 shrink-0" />
                <div>
                  <div className="text-xs font-bold">{t('linkAndBookmark.openTestDocTitle')}</div>
                  <div className="text-[10px] text-slate-300">
                    {t('linkAndBookmark.openTestDocDesc')}
                  </div>
                </div>
              </button>
            )}
          </div>

          {/* Add New Bookmark Form */}
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-3">
            <div className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
              <Plus className="w-4 h-4 text-blue-600" />
              {t('linkAndBookmark.addBookmarkHeading')}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <input
                type="text"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder={t('linkAndBookmark.bookmarkInputPlaceholder')}
                className="sm:col-span-6 px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
              <select
                value={newPageIdx}
                onChange={(e) => setNewPageIdx(parseInt(e.target.value, 10))}
                className="sm:col-span-3 px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold"
              >
                {Array.from({ length: totalPages }).map((_, idx) => (
                  <option key={idx} value={idx}>
                    {t('linkAndBookmark.pageNum', { num: idx + 1 })}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleAddBookmark}
                className="sm:col-span-3 inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                {t('linkAndBookmark.addBtn')}
              </button>
            </div>
          </div>

          {/* Bookmarks Tree List */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                {t('linkAndBookmark.savedBookmarksCount', { count: (bookmarks || []).length })}
              </span>
            </div>

            {(!bookmarks || bookmarks.length === 0) ? (
              <div className="text-center py-8 px-4 rounded-xl border border-dashed border-slate-200 dark:border-slate-700 text-slate-500 text-xs">
                {t('linkAndBookmark.noBookmarks')}
              </div>
            ) : (
              <div className="space-y-2">
                {bookmarks.map((bm) => (
                  <React.Fragment key={bm.id}>
                    {renderBookmarkNode(bm, 0)}
                    {bm.children &&
                      bm.children.map((child) => (
                        <React.Fragment key={child.id}>
                          {renderBookmarkNode(child, 1)}
                        </React.Fragment>
                      ))}
                  </React.Fragment>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end px-5 py-3 bg-slate-50 dark:bg-slate-800/70 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-900 dark:bg-white text-white dark:text-slate-900"
          >
            {t('linkAndBookmark.closeBtn')}
          </button>
        </div>
      </div>
    </div>
  );
};

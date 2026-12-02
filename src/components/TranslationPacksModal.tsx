/**
 * Modal for Managing Translation Languages
 * Clean, user-focused interface without technical jargon
 */

import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import {
  TranslationPackMeta,
  getInstalledTranslationPacks,
  saveTranslationPacksState,
  syncInstalledPacksWithCache,
} from '../utils/translationPackManager';
import {
  hasNeuralModelForPair,
  loadNeuralTranslationPipeline,
  translateTextWithNeuralModel,
} from '../utils/neuralTranslationService';

interface TranslationPacksModalProps {
  isOpen: boolean;
  onClose: () => void;
  onPacksUpdated?: (packs: TranslationPackMeta[]) => void;
}

export const TranslationPacksModal: React.FC<TranslationPacksModalProps> = ({
  isOpen,
  onClose,
  onPacksUpdated,
}) => {
  const { t } = useTranslation();
  const [packs, setPacks] = useState<TranslationPackMeta[]>(() => getInstalledTranslationPacks());
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [searchFilter, setSearchFilter] = useState('');
  const [activeFilter, setActiveFilter] = useState<'all' | 'installed'>('all');

  useEffect(() => {
    if (isOpen) {
      syncInstalledPacksWithCache().then((synced) => {
        setPacks(synced);
        onPacksUpdated?.(synced);
      });
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleInstallPack = async (packId: string) => {
    setErrorMessage(null);
    const targetPack = packs.find((p) => p.id === packId);
    if (!targetPack) return;

    if (!hasNeuralModelForPair(targetPack.sourceLang, targetPack.targetLang)) {
      setErrorMessage(t('translationPacks.errUnavailable', { pair: targetPack.pairLabel }));
      return;
    }

    setDownloadingId(packId);

    try {
      await loadNeuralTranslationPipeline(
        targetPack.sourceLang,
        targetPack.targetLang,
        (progressInfo) => {
          const pct = progressInfo.progress || 50;
          setPacks((prev) =>
            prev.map((p) => (p.id === packId ? { ...p, downloadProgress: pct } : p))
          );
        }
      );

      const sampleWord = targetPack.sourceLang === 'ar' ? 'مرحبا' : 'Bonjour';
      const verifiedOut = await translateTextWithNeuralModel(
        sampleWord,
        targetPack.sourceLang,
        targetPack.targetLang
      );

      if (!verifiedOut || !verifiedOut.trim()) {
        throw new Error(t('translationPacks.errActivate'));
      }

      setPacks((prev) => {
        const updated = prev.map((p) =>
          p.id === packId
            ? {
                ...p,
                isInstalled: true,
                downloadProgress: 100,
                installedAt: new Date().toISOString().split('T')[0],
              }
            : p
        );
        saveTranslationPacksState(updated);
        setTimeout(() => {
          onPacksUpdated?.(updated);
        }, 0);
        return updated;
      });
    } catch (err: any) {
      setErrorMessage(
        err?.message || t('translationPacks.errInstall')
      );
      setPacks((prev) =>
        prev.map((p) => (p.id === packId ? { ...p, isInstalled: false, downloadProgress: 0 } : p))
      );
    } finally {
      setDownloadingId(null);
    }
  };

  const handleDeletePack = (packId: string) => {
    setPacks((prev) => {
      const updated = prev.map((p) =>
        p.id === packId
          ? {
              ...p,
              isInstalled: false,
              downloadProgress: 0,
              installedAt: undefined,
            }
          : p
      );
      saveTranslationPacksState(updated);
      setTimeout(() => {
        onPacksUpdated?.(updated);
      }, 0);
      return updated;
    });
  };

  const filteredPacks = packs.filter((p) => {
    const matchesSearch =
      p.pairLabel.toLowerCase().includes(searchFilter.toLowerCase()) ||
      p.sourceName.toLowerCase().includes(searchFilter.toLowerCase()) ||
      p.targetName.toLowerCase().includes(searchFilter.toLowerCase());

    if (!matchesSearch) return false;
    if (activeFilter === 'installed') return p.isInstalled;
    return true;
  });

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-xl max-h-[85vh] flex flex-col overflow-hidden animate-in fade-in duration-200">
        {/* Clean Header */}
        <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-2xl bg-indigo-50 border border-indigo-200 flex items-center justify-center text-lg">
              🌐
            </span>
            <h2 className="text-base font-extrabold text-slate-900">
              {t('translationPacks.title')}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 font-extrabold flex items-center justify-center cursor-pointer"
          >
            ✖
          </button>
        </div>

        {/* Error banner */}
        {errorMessage && (
          <div className="mx-4 mt-3 p-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900 text-xs font-bold flex items-center justify-between gap-2">
            <span>⚠️ {errorMessage}</span>
            <button
              type="button"
              onClick={() => setErrorMessage(null)}
              className="text-rose-700 font-extrabold cursor-pointer"
            >
              ✖
            </button>
          </div>
        )}

        {/* Filter bar */}
        <div className="p-3 sm:p-4 bg-slate-50 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
              placeholder={t('translationPacks.searchPlaceholder')}
              className="flex-1 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs focus:outline-none focus:border-indigo-600"
            />
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setActiveFilter('all')}
                className={`px-3 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                  activeFilter === 'all'
                    ? 'bg-slate-900 text-white'
                    : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                }`}
              >
                {t('translationPacks.filterAll', { count: packs.length })}
              </button>
              <button
                type="button"
                onClick={() => setActiveFilter('installed')}
                className={`px-3 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                  activeFilter === 'installed'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                }`}
              >
                {t('translationPacks.filterInstalled', { count: packs.filter((p) => p.isInstalled).length })}
              </button>
            </div>
          </div>
        </div>

        {/* Clean Language List (No technical model IDs or descriptions) */}
        <div className="p-3 sm:p-4 overflow-y-auto space-y-2.5 flex-1">
          {filteredPacks.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              {t('translationPacks.emptySearch')}
            </div>
          ) : (
            filteredPacks.map((pack) => {
              const isBusy = downloadingId === pack.id;

              return (
                <div
                  key={pack.id}
                  className={`p-3.5 rounded-2xl border transition-all flex items-center justify-between gap-3 ${
                    pack.isInstalled
                      ? 'bg-emerald-50/40 border-emerald-200'
                      : 'bg-white border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <span className="text-sm font-extrabold text-slate-900">
                    {pack.pairLabel}
                  </span>

                  <div className="flex items-center gap-2 shrink-0">
                    {pack.isInstalled ? (
                      <>
                        <span className="px-3 py-1.5 rounded-xl bg-emerald-100 text-emerald-800 text-xs font-extrabold flex items-center gap-1">
                          {t('translationPacks.installedBadge')}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleDeletePack(pack.id)}
                          className="px-2.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold cursor-pointer"
                          title={t('translationPacks.removeTooltip')}
                        >
                          🗑️
                        </button>
                      </>
                    ) : isBusy ? (
                      <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-indigo-50 text-indigo-700 text-xs font-bold">
                        <span className="inline-block animate-spin">⏳</span>
                        <span>{t('translationPacks.installing')}</span>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={Boolean(downloadingId)}
                        onClick={() => handleInstallPack(pack.id)}
                        className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-extrabold cursor-pointer flex items-center gap-1.5"
                      >
                        {t('translationPacks.installBtn')}
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Clean Footer */}
        <div className="p-3 sm:p-4 bg-slate-50 border-t border-slate-100 flex items-center justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold cursor-pointer"
          >
            {t('translationPacks.close')}
          </button>
        </div>
      </div>
    </div>
  );
};

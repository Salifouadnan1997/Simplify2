import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  SYSTEM_ENGINE_MODES_META,
  fetchSystemEngineMode,
  getCachedSystemEngineConfig,
  getCachedSystemEngineMode,
  getLocalizedEngineModeMeta,
  setUserPreferredEngineMode,
  subscribeSystemEngineMode,
  type SystemEngineConfig,
  type SystemEngineMode,
} from '../services/systemEngineModeService';
import {
  LOCAL_ONNX_CATALOG,
  clearLocalOnnxCache,
  downloadLocalOpusMtOnnx,
  downloadLocalWhisperOnnx,
  isLocalOnnxMtReadyForPair,
  isLocalOnnxReadyForPair,
  listDownloadedOnnxIds,
  resolveMtStepsForPair,
  subscribeLocalOnnxRegistry,
  type OnnxDownloadProgress,
} from '../modules/simplify-live/services/browserOnnxRuntime';
import { getOnnxCatalogDisplay } from '../modules/simplify-live/utils/liveI18n';
import { formatNumber } from '../i18n/formatters';

interface UserEngineModeSelectorProps {
  sourceLang?: string;
  targetLang?: string;
  includeAsr?: boolean;
  bidirectional?: boolean;
  compact?: boolean;
}

function formatMb(bytes: number | undefined, locale: string): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return formatNumber(0, locale);
  const mb = bytes / (1024 * 1024);
  return formatNumber(Number(mb.toFixed(1)), locale, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
}

export const UserEngineModeSelector: React.FC<UserEngineModeSelectorProps> = ({
  sourceLang = 'fr',
  targetLang = 'en',
  includeAsr = true,
  bidirectional = true,
  compact = false,
}) => {
  const { t, i18n } = useTranslation();
  const isRtlUi = i18n.dir() === 'rtl';

  const [config, setConfig] = useState<SystemEngineConfig>(() =>
    getCachedSystemEngineConfig()
  );
  const [activeMode, setActiveMode] = useState<SystemEngineMode>(() =>
    getCachedSystemEngineMode()
  );
  const [downloadedIds, setDownloadedIds] = useState<string[]>(() =>
    listDownloadedOnnxIds()
  );
  const [isDownloading, setIsDownloading] = useState<boolean>(false);
  const [stepLabel, setStepLabel] = useState<string>('');
  const [progress, setProgress] = useState<OnnxDownloadProgress | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [downloadSuccess, setDownloadSuccess] = useState<string | null>(null);
  const [confirmClearCache, setConfirmClearCache] = useState<boolean>(false);

  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    let mounted = true;
    void fetchSystemEngineMode().then((res) => {
      if (!mounted) return;
      setConfig({
        defaultMode: res.defaultMode,
        enabledModes: res.enabledModes,
        updatedAt: res.updatedAt,
      });
      setActiveMode(res.mode);
    });

    const unsubMode = subscribeSystemEngineMode((nextMode, nextConfig) => {
      if (!mounted) return;
      setConfig(nextConfig);
      setActiveMode(nextMode);
    });

    const unsubRegistry = subscribeLocalOnnxRegistry(() => {
      if (!mounted) return;
      setDownloadedIds(listDownloadedOnnxIds());
    });

    return () => {
      mounted = false;
      unsubMode();
      unsubRegistry();
    };
  }, []);

  const requiredMtSteps = useMemo(() => {
    const forward = resolveMtStepsForPair(sourceLang, targetLang);
    const reverse = bidirectional
      ? resolveMtStepsForPair(targetLang, sourceLang)
      : [];
    const seen = new Set<string>();
    const combined: Array<{ itemId: string; modelId: string }> = [];
    for (const s of [...forward, ...reverse]) {
      if (!seen.has(s.itemId)) {
        seen.add(s.itemId);
        combined.push(s);
      }
    }
    return combined;
  }, [bidirectional, sourceLang, targetLang]);

  const approxTotalMb = useMemo(() => {
    let total = 0;
    if (includeAsr && !downloadedIds.includes('asr-whisper-base')) {
      total += 4;
    }
    for (const step of requiredMtSteps) {
      if (!downloadedIds.includes(step.itemId)) {
        const meta = LOCAL_ONNX_CATALOG.find((c) => c.id === step.itemId);
        total += meta?.approxSizeMb || 2;
      }
    }
    return total;
  }, [downloadedIds, includeAsr, requiredMtSteps]);

  const isOfflinePairReady = useMemo(() => {
    if (includeAsr) {
      const forwardReady = isLocalOnnxReadyForPair(sourceLang, targetLang).allReady;
      if (!bidirectional) return forwardReady;
      return (
        forwardReady && isLocalOnnxReadyForPair(targetLang, sourceLang).allReady
      );
    }
    const forwardMt = isLocalOnnxMtReadyForPair(sourceLang, targetLang);
    if (!bidirectional) return forwardMt;
    return forwardMt && isLocalOnnxMtReadyForPair(targetLang, sourceLang);
  }, [bidirectional, downloadedIds, includeAsr, sourceLang, targetLang]);

  const handleSelectMode = (modeId: SystemEngineMode) => {
    if (!config.enabledModes.includes(modeId)) return;
    setDownloadError(null);
    setConfirmClearCache(false);
    const applied = setUserPreferredEngineMode(modeId);
    setActiveMode(applied);
  };

  const handleStartOfflineDownload = async () => {
    if (isDownloading) return;
    const controller = new AbortController();
    abortControllerRef.current = controller;
    setIsDownloading(true);
    setDownloadError(null);
    setDownloadSuccess(null);
    setConfirmClearCache(false);

    const mbUnit = t('engineMode.download.mbUnit');

    try {
      const needsAsr = includeAsr && !downloadedIds.includes('asr-whisper-base');
      const missingMtIds = requiredMtSteps
        .map((s) => s.itemId)
        .filter((id) => !downloadedIds.includes(id));
      const totalSteps = (needsAsr ? 1 : 0) + missingMtIds.length;
      let currentStep = 0;

      if (needsAsr) {
        currentStep += 1;
        setStepLabel(
          t('engineMode.download.stepWhisper', {
            current: formatNumber(currentStep, i18n.language),
            total: formatNumber(totalSteps, i18n.language),
            size: formatNumber(4, i18n.language),
            unit: mbUnit,
          })
        );
        await downloadLocalWhisperOnnx(
          (p) => setProgress(p),
          controller.signal
        );
        setDownloadedIds(listDownloadedOnnxIds());
      }

      for (const itemId of missingMtIds) {
        currentStep += 1;
        const catalogMeta = LOCAL_ONNX_CATALOG.find((c) => c.id === itemId);
        const catalogDisplay = catalogMeta
          ? getOnnxCatalogDisplay(catalogMeta, t, i18n.language)
          : null;
        const modelLabel = (catalogDisplay?.label || itemId).replace(/\s*\(OPUS-MT ONNX\)/, '');
        setStepLabel(
          t('engineMode.download.stepModel', {
            current: formatNumber(currentStep, i18n.language),
            total: formatNumber(totalSteps, i18n.language),
            model: modelLabel || itemId,
          })
        );
        await downloadLocalOpusMtOnnx(
          itemId,
          (p) => setProgress(p),
          controller.signal
        );
        setDownloadedIds(listDownloadedOnnxIds());
      }

      if (totalSteps === 0 && requiredMtSteps.length === 0 && sourceLang !== targetLang) {
        setDownloadError(
          t('engineMode.download.noOfflineModelForPair', {
            src: sourceLang.toUpperCase(),
            tgt: targetLang.toUpperCase(),
          })
        );
      } else {
        setDownloadSuccess(t('engineMode.download.offlineReadySuccess'));
      }
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === 'AbortError') {
        setDownloadError(t('engineMode.download.downloadCancelled'));
      } else {
        setDownloadError(
          err instanceof Error
            ? err.message
            : t('engineMode.download.downloadFailed')
        );
      }
    } finally {
      abortControllerRef.current = null;
      setIsDownloading(false);
      setProgress(null);
      setStepLabel('');
    }
  };

  const handleCancelDownload = () => {
    abortControllerRef.current?.abort();
  };

  const handleConfirmClearCache = async () => {
    await clearLocalOnnxCache();
    setDownloadedIds([]);
    setConfirmClearCache(false);
    setDownloadSuccess(null);
    setDownloadError(null);
  };

  const activeMeta = getLocalizedEngineModeMeta(activeMode, t);
  const mbUnit = t('engineMode.download.mbUnit');
  const displayApproxMb = formatNumber(approxTotalMb > 0 ? approxTotalMb : 8, i18n.language);

  return (
    <div
      dir={isRtlUi ? 'rtl' : 'ltr'}
      className="bg-slate-50/90 border border-slate-200 rounded-2xl p-3 space-y-2.5"
    >
      {/* 3 Horizontal Mode Buttons (Locked or Unlocked per Admin config) */}
      <div
        className="grid grid-cols-3 gap-1.5 sm:gap-2 w-full"
        role="group"
        aria-label={t('engineMode.selectorAria')}
      >
        {SYSTEM_ENGINE_MODES_META.map((item) => {
          const isUnlocked = config.enabledModes.includes(item.id);
          const isActive = activeMode === item.id;
          const localized = getLocalizedEngineModeMeta(item.id, t);

          return (
            <button
              key={item.id}
              type="button"
              disabled={!isUnlocked}
              onClick={() => handleSelectMode(item.id)}
              title={
                isUnlocked
                  ? `${localized.shortLabel}: ${localized.advantage}`
                  : t('engineMode.lockedTooltip')
              }
              className={`px-2 py-2 rounded-xl border text-[11px] sm:text-xs font-extrabold transition-all flex items-center justify-center gap-1 min-w-0 ${
                !isUnlocked
                  ? 'bg-slate-100 border-slate-200 text-slate-400 opacity-65 cursor-not-allowed'
                  : isActive
                    ? 'bg-indigo-600 border-indigo-600 text-white shadow-xs cursor-pointer'
                    : 'bg-white border-slate-300 text-slate-700 hover:border-indigo-400 hover:text-indigo-700 cursor-pointer'
              }`}
            >
              {!isUnlocked && (
                <span aria-hidden="true" className="shrink-0">
                  🔒
                </span>
              )}
              <span aria-hidden="true" className="shrink-0">
                {localized.icon}
              </span>
              <span className="truncate">{localized.shortLabel}</span>
            </button>
          );
        })}
      </div>

      {/* Brief Advantage of the Active Mode (hidden in compact Settings view to avoid clutter) */}
      {!compact && (
        <div className="flex items-start gap-1.5 text-[11px] text-slate-600 px-0.5 text-start leading-relaxed">
          <span aria-hidden="true" className="shrink-0">
            💡
          </span>
          <p className="min-w-0">
            <strong className="text-slate-800 inline-flex items-center gap-1">
              <span aria-hidden="true">{activeMeta.icon}</span>
              <span>{activeMeta.shortLabel}</span>
            </strong>
            <span className="mx-1 text-slate-500">:</span>
            <span>{activeMeta.advantage}</span>
          </p>
        </div>
      )}

      {/* Offline ONNX Downloader — Displayed ONLY after switching to Offline Mode */}
      {activeMode === 'client_local' && (
        <div className="pt-2.5 border-t border-slate-200/80 space-y-2">
          {isDownloading ? (
            <div className="bg-white border border-indigo-200 rounded-xl p-2.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-indigo-800">
                <span className="truncate">
                  ⏳ {stepLabel || t('engineMode.download.preparing')}
                </span>
                <span className="shrink-0" dir="ltr">
                  {formatNumber(progress?.percent ?? 0, i18n.language)}%
                  {progress?.totalBytes
                    ? ` (${formatMb(progress.loadedBytes, i18n.language)}/${formatMb(
                        progress.totalBytes,
                        i18n.language
                      )} ${mbUnit})`
                    : ''}
                </span>
              </div>
              <div className="w-full h-2 bg-indigo-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-indigo-600 transition-all duration-150"
                  style={{ width: `${Math.max(4, progress?.percent ?? 4)}%` }}
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleCancelDownload}
                  className="px-2.5 py-1 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-[11px] font-bold text-slate-700 cursor-pointer"
                >
                  ✕ {t('engineMode.download.cancel')}
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-[11px] font-semibold">
                {isOfflinePairReady ? (
                  <span className="text-emerald-700 inline-flex items-center gap-1 flex-wrap">
                    <span aria-hidden="true">✅</span>
                    <span>{compact ? 'Prêt hors ligne' : t('engineMode.download.onnxReady')}</span>
                    <span dir="ltr" className="inline-block font-bold">
                      ({sourceLang.toUpperCase()} {bidirectional ? '⇄' : '➜'}{' '}
                      {targetLang.toUpperCase()})
                    </span>
                  </span>
                ) : (
                  <span className="text-amber-800 inline-flex items-center gap-1">
                    <span aria-hidden="true">📱</span>
                    <span>
                      {t('engineMode.download.downloadRequired', {
                        size: displayApproxMb,
                        unit: mbUnit,
                      })}
                    </span>
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {!isOfflinePairReady && (
                  <button
                    type="button"
                    onClick={() => void handleStartOfflineDownload()}
                    className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold cursor-pointer transition-colors inline-flex items-center gap-1"
                  >
                    <span aria-hidden="true">📥</span>
                    <span>
                      {t('engineMode.download.downloadOffline', {
                        size: displayApproxMb,
                        unit: mbUnit,
                      })}
                    </span>
                  </button>
                )}

                {downloadedIds.length > 0 && !confirmClearCache && (
                  <button
                    type="button"
                    onClick={() => setConfirmClearCache(true)}
                    className="px-2.5 py-1.5 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 text-rose-700 text-[11px] font-bold cursor-pointer inline-flex items-center gap-1"
                  >
                    <span aria-hidden="true">🗑️</span>
                    <span>
                      {t('engineMode.download.clearCache', {
                        count: formatNumber(downloadedIds.length, i18n.language),
                      })}
                    </span>
                  </button>
                )}

                {confirmClearCache && (
                  <div className="flex flex-wrap items-center gap-1.5 bg-rose-50 border border-rose-200 rounded-xl px-2.5 py-1">
                    <span className="text-[11px] font-bold text-rose-800">
                      ⚠️ {t('engineMode.download.confirmClearPrompt')}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleConfirmClearCache()}
                      className="px-2 py-0.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-extrabold cursor-pointer"
                    >
                      {t('engineMode.download.confirmClearYes')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClearCache(false)}
                      className="px-2 py-0.5 rounded-lg bg-white border border-slate-300 text-slate-700 text-[11px] font-bold cursor-pointer"
                    >
                      {t('engineMode.download.cancel')}
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {downloadError && (
            <div className="text-[11px] font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-1.5 text-start">
              ⚠️ {downloadError}
            </div>
          )}
          {downloadSuccess && !downloadError && (
            <div className="text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-1.5 text-start">
              ✅ {downloadSuccess}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

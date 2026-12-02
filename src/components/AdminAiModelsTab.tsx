import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  SYSTEM_ENGINE_MODES_META,
  fetchSystemEngineMode,
  getCachedSystemEngineConfig,
  getLocalizedEngineModeMeta,
  subscribeSystemEngineMode,
  updateAdminSystemEngineConfig,
  type SystemEngineConfig,
  type SystemEngineMode,
} from '../services/systemEngineModeService';
import {
  LOCAL_ONNX_CATALOG,
  clearLocalOnnxCache,
  downloadLocalOpusMtOnnx,
  downloadLocalWhisperOnnx,
  listDownloadedOnnxIds,
  type OnnxDownloadProgress,
} from '../modules/simplify-live/services/browserOnnxRuntime';
import { useCapabilityProbe } from '../modules/simplify-live/hooks/useCapabilityProbe';

interface AdminAiModelsTabProps {
  getHeaders: () => Record<string, string>;
}

interface EngineReadyDetail {
  ready: boolean;
  modelId?: string;
  reason?: string;
  reachable?: boolean;
}

interface PythonHealthSnapshot {
  reachable: boolean;
  operational?: boolean;
  profile: string;
  detail: string;
  engines?: {
    asr?: EngineReadyDetail;
    mt?: EngineReadyDetail;
    tts?: EngineReadyDetail;
  };
}

export const AdminAiModelsTab: React.FC<AdminAiModelsTabProps> = ({ getHeaders }) => {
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
  const { report: deviceReport } = useCapabilityProbe();

  const [savedConfig, setSavedConfig] = useState<SystemEngineConfig>(() =>
    getCachedSystemEngineConfig()
  );
  const [draftEnabledModes, setDraftEnabledModes] = useState<SystemEngineMode[]>(() =>
    getCachedSystemEngineConfig().enabledModes
  );
  const [draftDefaultMode, setDraftDefaultMode] = useState<SystemEngineMode>(() =>
    getCachedSystemEngineConfig().defaultMode
  );
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(
    () => getCachedSystemEngineConfig().updatedAt || null
  );

  const [isLoadingMode, setIsLoadingMode] = useState<boolean>(true);
  const [isSavingMode, setIsSavingMode] = useState<boolean>(false);
  const [modeFeedback, setModeFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [pythonHealth, setPythonHealth] = useState<PythonHealthSnapshot | null>(null);
  const [downloadedIds, setDownloadedIds] = useState<string[]>(() =>
    listDownloadedOnnxIds()
  );
  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [downloadProgress, setDownloadProgress] =
    useState<OnnxDownloadProgress | null>(null);
  const [onnxNotice, setOnnxNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [confirmClearCache, setConfirmClearCache] = useState<boolean>(false);

  const loadDiagnostics = async () => {
    setIsLoadingMode(true);
    try {
      const [configRes, statusRes] = await Promise.all([
        fetchSystemEngineMode(),
        fetch('/api/live-interpreter/status').catch(() => null),
      ]);
      const loadedConfig: SystemEngineConfig = {
        defaultMode: configRes.defaultMode,
        enabledModes: configRes.enabledModes,
        updatedAt: configRes.updatedAt,
      };
      setSavedConfig(loadedConfig);
      setDraftEnabledModes(loadedConfig.enabledModes);
      setDraftDefaultMode(loadedConfig.defaultMode);
      if (loadedConfig.updatedAt) setLastUpdatedAt(loadedConfig.updatedAt);

      if (statusRes && statusRes.ok) {
        const json = (await statusRes.json()) as { health?: PythonHealthSnapshot };
        if (json?.health) {
          setPythonHealth(json.health);
        }
      }
    } finally {
      setIsLoadingMode(false);
    }
  };

  useEffect(() => {
    void loadDiagnostics();
    const unsub = subscribeSystemEngineMode((_effectiveMode, nextConfig) => {
      setSavedConfig(nextConfig);
      setDraftEnabledModes(nextConfig.enabledModes);
      setDraftDefaultMode(nextConfig.defaultMode);
      if (nextConfig.updatedAt) setLastUpdatedAt(nextConfig.updatedAt);
    });
    return () => {
      unsub();
    };
  }, []);

  const persistEngineConfig = async (
    nextEnabled: SystemEngineMode[],
    nextDefault: SystemEngineMode
  ) => {
    if (nextEnabled.length === 0) {
      setModeFeedback({
        type: 'error',
        text: t('adminAiModels.errSelectOne'),
      });
      return;
    }

    const previousSaved = savedConfig;
    const resolvedDefault = nextEnabled.includes(nextDefault)
      ? nextDefault
      : nextEnabled[0];

    setDraftEnabledModes(nextEnabled);
    setDraftDefaultMode(resolvedDefault);
    setIsSavingMode(true);
    setModeFeedback(null);

    try {
      const saved = await updateAdminSystemEngineConfig(
        {
          enabledModes: nextEnabled,
          defaultMode: resolvedDefault,
        },
        getHeaders()
      );
      setSavedConfig(saved);
      setDraftEnabledModes(saved.enabledModes);
      setDraftDefaultMode(saved.defaultMode);
      if (saved.updatedAt) setLastUpdatedAt(saved.updatedAt);

      const enabledLabels = saved.enabledModes
        .map((id) => getLocalizedEngineModeMeta(id, t).shortLabel)
        .join(' + ');

      setModeFeedback({
        type: 'success',
        text:
          saved.enabledModes.length > 1
            ? t('adminAiModels.syncMultiSuccess', {
                labels: enabledLabels,
                defaultLabel: getLocalizedEngineModeMeta(saved.defaultMode, t).shortLabel,
              })
            : t('adminAiModels.syncSingleSuccess', { labels: enabledLabels }),
      });
    } catch (err: unknown) {
      setDraftEnabledModes(previousSaved.enabledModes);
      setDraftDefaultMode(previousSaved.defaultMode);
      setModeFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : t('adminAiModels.syncError'),
      });
    } finally {
      setIsSavingMode(false);
    }
  };

  const handleToggleModeEnabled = (modeId: SystemEngineMode) => {
    if (isSavingMode) return;
    setModeFeedback(null);
    const isCurrentlyEnabled = draftEnabledModes.includes(modeId);

    if (isCurrentlyEnabled) {
      if (draftEnabledModes.length <= 1) {
        setModeFeedback({
          type: 'error',
          text: t('adminAiModels.errMinOneActive'),
        });
        return;
      }
      const nextEnabled = draftEnabledModes.filter((m) => m !== modeId);
      const nextDefault = draftDefaultMode === modeId ? nextEnabled[0] : draftDefaultMode;
      void persistEngineConfig(nextEnabled, nextDefault);
    } else {
      const nextEnabled = [...draftEnabledModes, modeId];
      void persistEngineConfig(nextEnabled, draftDefaultMode);
    }
  };

  const handleSetDefaultMode = (modeId: SystemEngineMode) => {
    if (isSavingMode) return;
    setModeFeedback(null);
    const nextEnabled = draftEnabledModes.includes(modeId)
      ? draftEnabledModes
      : [...draftEnabledModes, modeId];
    void persistEngineConfig(nextEnabled, modeId);
  };

  const handleSaveGlobalConfig = async () => {
    if (isSavingMode) return;
    await persistEngineConfig(draftEnabledModes, draftDefaultMode);
  };

  const handleDownloadOnnxItem = async (itemId: string) => {
    if (busyItemId) return;
    setBusyItemId(itemId);
    setOnnxNotice(null);
    setDownloadProgress(null);

    try {
      if (itemId === 'asr-whisper-base') {
        await downloadLocalWhisperOnnx((p) => setDownloadProgress(p));
      } else {
        await downloadLocalOpusMtOnnx(itemId, (p) => setDownloadProgress(p));
      }
      setDownloadedIds(listDownloadedOnnxIds());
      setOnnxNotice({
        type: 'success',
        text: t('adminAiModels.onnxDownloaded'),
      });
    } catch (err: unknown) {
      setOnnxNotice({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : t('adminAiModels.onnxDownloadError'),
      });
    } finally {
      setBusyItemId(null);
      setDownloadProgress(null);
    }
  };

  const handleClearOnnxCache = async () => {
    await clearLocalOnnxCache();
    setDownloadedIds([]);
    setConfirmClearCache(false);
    setOnnxNotice({
      type: 'success',
      text: t('adminAiModels.onnxCacheCleared'),
    });
  };

  return (
    <div className="space-y-6">
      {/* Header & Multi-Mode Switcher */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
              <span>🎛️</span>
              <span>{t('adminAiModels.headerTitle')}</span>
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              {t('adminAiModels.headerDesc')}
            </p>
          </div>

          <button
            type="button"
            onClick={() => void loadDiagnostics()}
            disabled={isLoadingMode}
            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-700 cursor-pointer self-start sm:self-auto"
          >
            {t('adminAiModels.refreshBtn')}
          </button>
        </div>

        {modeFeedback && (
          <div
            className={`p-3 rounded-xl border text-xs font-bold ${
              modeFeedback.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            {modeFeedback.type === 'success' ? '✅ ' : '⚠️ '}
            {modeFeedback.text}
          </div>
        )}

        {/* 3 Selectable Model Cards */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {SYSTEM_ENGINE_MODES_META.map((item) => {
            const loc = getLocalizedEngineModeMeta(item.id, t);
            const isEnabled = draftEnabledModes.includes(item.id);
            const isDefault = draftDefaultMode === item.id;
            const isSavedActive = savedConfig.enabledModes.includes(item.id);
            const pythonStatusBadge =
              item.id === 'internal_server'
                ? pythonHealth?.operational
                  ? t('adminAiModels.pyOperational')
                  : pythonHealth?.reachable
                    ? t('adminAiModels.pyReachableNoEngines')
                    : t('adminAiModels.pyOffline')
                : null;
            const pythonStatusClass = pythonHealth?.operational
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : pythonHealth?.reachable
                ? 'bg-amber-50 border-amber-200 text-amber-800'
                : 'bg-rose-50 border-rose-200 text-rose-800';

            return (
              <div
                key={item.id}
                className={`p-4 rounded-2xl border-2 transition-all flex flex-col justify-between gap-3 ${
                  isEnabled
                    ? 'border-indigo-600 bg-indigo-50/35 shadow-xs'
                    : 'border-slate-200 bg-slate-50/60 opacity-85'
                }`}
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <h4 className="text-sm font-extrabold text-slate-900">
                      {loc.title}
                    </h4>
                    {isSavedActive && (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-extrabold shrink-0">
                        {savedConfig.defaultMode === item.id
                          ? t('adminAiModels.badgeActiveDefault')
                          : t('adminAiModels.badgeActive')}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10px] font-bold">
                      {loc.badge}
                    </span>
                    {pythonStatusBadge && (
                      <span className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${pythonStatusClass}`}>
                        {pythonStatusBadge}
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-slate-600 leading-relaxed">
                    {loc.description}
                  </p>

                  {item.id === 'internal_server' && pythonHealth?.engines && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[10px] font-bold">
                      <span
                        className={`px-2 py-0.5 rounded border ${
                          pythonHealth.engines.asr?.ready
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                            : 'bg-slate-100 border-slate-200 text-slate-600'
                        }`}
                      >
                        {pythonHealth.engines.asr?.ready
                          ? t('adminAiModels.asrReady')
                          : t('adminAiModels.asrNotMounted')}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded border ${
                          pythonHealth.engines.mt?.ready
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                            : 'bg-slate-100 border-slate-200 text-slate-600'
                        }`}
                      >
                        {pythonHealth.engines.mt?.ready
                          ? t('adminAiModels.mtReady')
                          : t('adminAiModels.mtNotMounted')}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded border ${
                          pythonHealth.engines.tts?.ready
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                            : 'bg-slate-100 border-slate-200 text-slate-600'
                        }`}
                      >
                        {pythonHealth.engines.tts?.ready
                          ? t('adminAiModels.ttsReady')
                          : t('adminAiModels.ttsNotMounted')}
                      </span>
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-slate-200/80 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      disabled={isSavingMode}
                      onClick={() => handleToggleModeEnabled(item.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer disabled:opacity-60 transition-colors ${
                        isEnabled
                          ? 'bg-indigo-600 hover:bg-indigo-700 text-white'
                          : 'bg-white border border-slate-300 hover:bg-slate-100 text-slate-700'
                      }`}
                    >
                      {isEnabled ? t('adminAiModels.enabledForUsers') : t('adminAiModels.enableModeBtn')}
                    </button>

                    <button
                      type="button"
                      disabled={isSavingMode}
                      onClick={() => handleSetDefaultMode(item.id)}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer disabled:opacity-60 transition-colors ${
                        isDefault
                          ? 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                          : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      {isDefault ? t('adminAiModels.defaultBadge') : t('adminAiModels.setDefaultBtn')}
                    </button>
                  </div>

                  <div className="text-[11px] font-semibold text-slate-500">
                    {item.requiresInternet ? t('adminAiModels.requiresInternet') : t('adminAiModels.worksOffline')}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <div className="text-xs text-slate-600 space-y-0.5">
            <div>
              <strong>{t('adminAiModels.activeModesLabel')}</strong>{' '}
              <span className="text-slate-900 font-bold">
                {savedConfig.enabledModes
                  .map((id) => getLocalizedEngineModeMeta(id, t).label)
                  .join('  •  ')}
              </span>
            </div>
            <div>
              <strong>{t('adminAiModels.defaultModeLabel')}</strong>{' '}
              <span className="text-indigo-700 font-bold">
                {getLocalizedEngineModeMeta(savedConfig.defaultMode, t).label}
              </span>
              {lastUpdatedAt && (
                <span className="ml-2 text-[11px] text-slate-400">
                  {t('adminAiModels.updatedAt', { date: new Date(lastUpdatedAt).toLocaleString(dateLocale) })}
                </span>
              )}
            </div>
          </div>

          <button
            type="button"
            disabled={isSavingMode}
            onClick={() => void handleSaveGlobalConfig()}
            className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-extrabold cursor-pointer transition-colors shrink-0"
          >
            {isSavingMode
              ? t('adminAiModels.applyingBtn')
              : t('adminAiModels.saveAndApplyBtn')}
          </button>
        </div>
      </div>

      {/* Offline ONNX Neural Models Downloader Section */}
      <div className="bg-slate-50 border border-slate-200 rounded-xl p-5 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
              <span>📱</span>
              <span>{t('adminAiModels.onnxTitle')}</span>
            </h3>
            <p className="text-xs text-slate-600 mt-1">
              {t('adminAiModels.onnxDescPrefix')}<strong>Whisper ONNX</strong> {t('adminAiModels.onnxDescWhisper')}<strong>OPUS-MT ONNX</strong> {t('adminAiModels.onnxDescOpus')}
            </p>
          </div>

          {downloadedIds.length > 0 && !confirmClearCache && (
            <button
              type="button"
              disabled={Boolean(busyItemId)}
              onClick={() => setConfirmClearCache(true)}
              className="px-3 py-1.5 rounded-lg border border-rose-200 bg-white hover:bg-rose-50 text-rose-700 text-xs font-bold cursor-pointer self-start sm:self-auto"
            >
              {t('adminAiModels.clearCacheBtn', { count: downloadedIds.length })}
            </button>
          )}
          {confirmClearCache && (
            <div className="flex flex-wrap items-center gap-1.5 bg-rose-50 border border-rose-200 rounded-xl px-3 py-1.5 self-start sm:self-auto">
              <span className="text-xs font-bold text-rose-800">
                {t('adminAiModels.confirmDeleteModels')}
              </span>
              <button
                type="button"
                onClick={() => void handleClearOnnxCache()}
                className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold cursor-pointer"
              >
                {t('adminAiModels.confirmDeleteYes')}
              </button>
              <button
                type="button"
                onClick={() => setConfirmClearCache(false)}
                className="px-2.5 py-1 rounded-lg bg-white border border-slate-300 text-slate-700 text-xs font-bold cursor-pointer"
              >
                {t('adminAiModels.cancelBtn')}
              </button>
            </div>
          )}
        </div>

        {/* Device Hardware Diagnostic */}
        <div className="p-3 rounded-xl bg-white border border-slate-200 text-xs text-slate-700 flex flex-wrap items-center justify-between gap-2">
          <span>
            <strong>{t('adminAiModels.currentDeviceLabel')}</strong>{' '}
            {deviceReport
              ? `${t('adminAiModels.cores', { count: deviceReport.hardwareConcurrency })} • ${
                  deviceReport.deviceMemoryGb
                    ? t('adminAiModels.ramGb', { gb: deviceReport.deviceMemoryGb })
                    : t('adminAiModels.ramHidden')
                } • ${
                  deviceReport.hasWebGpu ? t('adminAiModels.webGpuActive') : t('adminAiModels.wasmCpu')
                } • ${
                  deviceReport.storageQuotaMb !== null
                    ? t('adminAiModels.freeStorageMb', { mb: deviceReport.storageQuotaMb })
                    : t('adminAiModels.storageOk')
                }`
              : t('adminAiModels.analyzingHardware')}
          </span>
          <span
            className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${
              deviceReport?.offlineEligible
                ? 'bg-emerald-50 text-emerald-700'
                : 'bg-amber-50 text-amber-800'
            }`}
          >
            {deviceReport?.offlineEligible
              ? t('adminAiModels.compatibleOnnx')
              : t('adminAiModels.modestDevice')}
          </span>
        </div>

        {onnxNotice && (
          <div
            className={`p-3 rounded-xl border text-xs font-bold ${
              onnxNotice.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            {onnxNotice.type === 'success' ? '✅ ' : '⚠️ '}
            {onnxNotice.text}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {LOCAL_ONNX_CATALOG.map((item) => {
            const isReady = downloadedIds.includes(item.id);
            const isBusy = busyItemId === item.id;
            const progressPct =
              isBusy && downloadProgress ? downloadProgress.percent : 0;

            return (
              <div
                key={item.id}
                className={`p-3.5 rounded-xl border flex flex-col justify-between gap-2.5 ${
                  isReady
                    ? 'bg-emerald-50/50 border-emerald-200'
                    : 'bg-white border-slate-200'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-extrabold text-slate-900">
                      {item.label}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {t('adminAiModels.sizeLicense', { size: item.approxSizeMb, license: item.license })}
                    </div>
                  </div>
                  {isReady && (
                    <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 text-[10px] font-extrabold shrink-0">
                      {t('adminAiModels.offlineReady')}
                    </span>
                  )}
                </div>

                {isBusy ? (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] font-bold text-indigo-700">
                      <span>{t('adminAiModels.downloadingFile', { file: downloadProgress?.file || '...' })}</span>
                      <span>{progressPct}%</span>
                    </div>
                    <div className="w-full h-2 bg-indigo-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-indigo-600 transition-all duration-150"
                        style={{ width: `${Math.max(5, progressPct)}%` }}
                      />
                    </div>
                  </div>
                ) : (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={Boolean(busyItemId)}
                      onClick={() => void handleDownloadOnnxItem(item.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer disabled:opacity-50 ${
                        isReady
                          ? 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                          : 'bg-indigo-600 hover:bg-indigo-700 text-white'
                      }`}
                    >
                      {isReady
                        ? t('adminAiModels.recheckBtn')
                        : t('adminAiModels.downloadBtn', { size: item.approxSizeMb })}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

import { getLocalCachedDocuments, setLocalCachedDocuments } from '../lib/syncService';
import React, { useState, useEffect, useCallback } from "react";
import { useTranslation } from "react-i18next";
import {
  Trash2,
  Zap,
  RefreshCw,
  AlertTriangle,
  ToggleLeft,
  ToggleRight,
  Play,
  CheckCircle,
  Terminal,
  Sparkles
} from "lucide-react";

interface OptimizerPanelProps {
  onRefreshDocs?: () => void;
}

const CACHE_ITEM_DEFS = [
  { key: "saisie_intelligente_docs", labelKey: "optimizerPanel.items.docs" },
  { key: "handwriting_scan_history", labelKey: "optimizerPanel.items.ocr" },
  { key: "cloned_voices", labelKey: "optimizerPanel.items.voices" },
  { key: "simplify_voice_reviews", labelKey: "optimizerPanel.items.reviews" },
  { key: "saisie_intelligente_signatures", labelKey: "optimizerPanel.items.signatures" },
  { key: "document_templates_custom", labelKey: "optimizerPanel.items.templates" }
] as const;

export default function OptimizerPanel({ onRefreshDocs }: OptimizerPanelProps) {
  const { t } = useTranslation();
  const [cacheItems, setCacheItems] = useState<{
    key: string;
    labelKey: string;
    count: number;
    sizeKb: number;
  }[]>([]);
  const [totalSizeKb, setTotalSizeKb] = useState(0);
  const [autoCleanEnabled, setAutoCleanEnabled] = useState(false);
  const [maxAgeDays, setMaxAgeDays] = useState(7);
  const [maxDocsToKeep, setMaxDocsToKeep] = useState(5);
  const [logs, setLogs] = useState<string[]>([]);
  const [isCleaning, setIsCleaning] = useState(false);
  const [cleanupSuccess, setCleanupSuccess] = useState(false);

  const addLog = useCallback((message: string) => {
    const timestamp = new Date().toLocaleTimeString();
    setLogs((prev) => [`[${timestamp}] ${message}`, ...prev].slice(0, 50));
  }, []);

  const calculateCacheMetrics = useCallback(() => {
    let calculatedTotal = 0;
    const mapped = CACHE_ITEM_DEFS.map((item) => {
      const value = localStorage.getItem(item.key);
      let count = 0;
      let sizeKb = 0;

      if (value) {
        try {
          const parsed = JSON.parse(value);
          count = Array.isArray(parsed) ? parsed.length : 1;
        } catch {
          count = 1;
        }
        sizeKb = Math.round((value.length * 2) / 102.4) / 10;
      }
      calculatedTotal += sizeKb;

      return {
        key: item.key,
        labelKey: item.labelKey,
        count,
        sizeKb
      };
    });

    setCacheItems(mapped);
    setTotalSizeKb(Math.round(calculatedTotal * 10) / 10);
  }, []);

  const runAutoCleanup = useCallback((ageDays: number, keepDocsCount: number, isManual = false) => {
    if (isManual) {
      setIsCleaning(true);
      setCleanupSuccess(false);
    }

    addLog(t("optimizerPanel.logs.started", { days: ageDays, count: keepDocsCount }));

    let clearedItemsCount = 0;
    let spaceRecoveredBytes = 0;

    // 1. Pruning Documents
    const docs = getLocalCachedDocuments();
    if (docs) {
      try {
        if (Array.isArray(docs) && docs.length > keepDocsCount) {
          const sorted = [...docs].sort((a, b) => {
            const dateA = new Date(a.updatedAt || a.createdAt || 0).getTime();
            const dateB = new Date(b.updatedAt || b.createdAt || 0).getTime();
            return dateB - dateA;
          });

          const keptDocs = sorted.slice(0, keepDocsCount);
          const prunedDocs = sorted.slice(keepDocsCount);

          setLocalCachedDocuments(keptDocs);
          clearedItemsCount += prunedDocs.length;

          const sizeSaved = JSON.stringify(docs).length - JSON.stringify(keptDocs).length;
          spaceRecoveredBytes += sizeSaved;

          addLog(
            t("optimizerPanel.logs.prunedDrafts", {
              kept: keepDocsCount,
              pruned: prunedDocs.length
            })
          );
        }
      } catch {
        addLog(t("optimizerPanel.logs.docsError"));
      }
    }

    // 2. Clear handwriting scan history older than a few days
    const ocrStr = localStorage.getItem("handwriting_scan_history");
    if (ocrStr) {
      try {
        const ocrHistory = JSON.parse(ocrStr);
        if (Array.isArray(ocrHistory) && ocrHistory.length > 3) {
          const keptHistory = ocrHistory.slice(0, 3);
          localStorage.setItem("handwriting_scan_history", JSON.stringify(keptHistory));
          clearedItemsCount += ocrHistory.length - 3;
          spaceRecoveredBytes += ocrStr.length - JSON.stringify(keptHistory).length;
          addLog(t("optimizerPanel.logs.prunedOcr"));
        }
      } catch {
        // ignore
      }
    }

    // 3. Clear transient speech reviews
    const voiceReviews = localStorage.getItem("simplify_voice_reviews");
    if (voiceReviews) {
      localStorage.removeItem("simplify_voice_reviews");
      spaceRecoveredBytes += voiceReviews.length;
      clearedItemsCount += 1;
      addLog(t("optimizerPanel.logs.clearedAudio"));
    }

    setTimeout(() => {
      calculateCacheMetrics();
      if (isManual) {
        setIsCleaning(false);
        setCleanupSuccess(true);
        setTimeout(() => setCleanupSuccess(false), 3000);
      }

      const savedKb = Math.round((spaceRecoveredBytes * 2) / 102.4) / 10;
      addLog(
        t("optimizerPanel.logs.finished", {
          kb: savedKb > 0 ? savedKb : 0,
          count: clearedItemsCount
        })
      );

      if (onRefreshDocs) {
        onRefreshDocs();
      }
    }, isManual ? 1200 : 300);
  }, [addLog, calculateCacheMetrics, onRefreshDocs, t]);

  useEffect(() => {
    calculateCacheMetrics();

    const savedAutoClean = localStorage.getItem("simplify_auto_clean_enabled") === "true";
    const savedMaxAge = localStorage.getItem("simplify_auto_clean_max_age");
    const savedMaxDocs = localStorage.getItem("simplify_auto_clean_max_docs");

    setAutoCleanEnabled(savedAutoClean);
    if (savedMaxAge) setMaxAgeDays(parseInt(savedMaxAge, 10));
    if (savedMaxDocs) setMaxDocsToKeep(parseInt(savedMaxDocs, 10));

    addLog(t("optimizerPanel.logs.initialized"));
    if (savedAutoClean) {
      addLog(t("optimizerPanel.logs.autoOnMount"));
      setTimeout(() => {
        runAutoCleanup(
          parseInt(savedMaxAge || "7", 10),
          parseInt(savedMaxDocs || "5", 10),
          false
        );
      }, 1000);
    } else {
      addLog(t("optimizerPanel.logs.autoOffMount"));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleToggleAutoClean = () => {
    const newValue = !autoCleanEnabled;
    setAutoCleanEnabled(newValue);
    localStorage.setItem("simplify_auto_clean_enabled", String(newValue));

    if (newValue) {
      addLog(t("optimizerPanel.logs.autoEnabled"));
      runAutoCleanup(maxAgeDays, maxDocsToKeep, false);
    } else {
      addLog(t("optimizerPanel.logs.autoDisabled"));
    }
  };

  const handleMaxAgeChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const val = parseInt(e.target.value, 10);
    setMaxAgeDays(val);
    localStorage.setItem("simplify_auto_clean_max_age", String(val));
    addLog(t("optimizerPanel.logs.ageUpdated", { days: val }));
    if (autoCleanEnabled) {
      runAutoCleanup(val, maxDocsToKeep, false);
    }
  };

  const handleMaxDocsChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const val = parseInt(e.target.value, 10);
    setMaxDocsToKeep(val);
    localStorage.setItem("simplify_auto_clean_max_docs", String(val));
    addLog(t("optimizerPanel.logs.docsUpdated", { count: val }));
    if (autoCleanEnabled) {
      runAutoCleanup(maxAgeDays, val, false);
    }
  };

  const simulateCacheBloat = () => {
    addLog(t("optimizerPanel.logs.simulating"));

    const currentDocs: any[] = getLocalCachedDocuments() || [];

    const extraDocs = Array.from({ length: 10 }).map((_, i) => ({
      id: `sim_doc_${Date.now()}_${i}`,
      title: `[Demo] Archive ${i + 1}`,
      content: "Lorem ipsum dolor sit amet, consectetur adipiscing elit. " + "A".repeat(5000),
      createdAt: new Date(Date.now() - (i + 5) * 24 * 60 * 60 * 1000).toISOString(),
      updatedAt: new Date(Date.now() - (i + 5) * 24 * 60 * 60 * 1000).toISOString(),
      type: "Note",
      styleSettings: { font: "Inter", fontSize: "md", lineSpacing: "normal", margins: "standard", themeId: "modern" },
      signatures: []
    }));

    const bloatedDocs = [...currentDocs, ...extraDocs];
    setLocalCachedDocuments(bloatedDocs);

    const mockOcr = Array.from({ length: 12 }).map((_, i) => ({
      id: `sim_ocr_${i}`,
      date: new Date().toISOString(),
      text: "OCR Mock text content ".repeat(100),
      snippet: "OCR Mock " + i
    }));
    localStorage.setItem("handwriting_scan_history", JSON.stringify(mockOcr));

    localStorage.setItem("simplify_voice_reviews", JSON.stringify({
      reviews: "B".repeat(25000)
    }));

    addLog(`⚠️ ${t("optimizerPanel.logs.bloated")}`);
    calculateCacheMetrics();

    if (autoCleanEnabled) {
      addLog(`🤖 ${t("optimizerPanel.logs.aiTriggered")}`);
      setTimeout(() => {
        runAutoCleanup(maxAgeDays, maxDocsToKeep, false);
      }, 1500);
    }
  };

  const handleForceWipe = () => {
    if (window.confirm(t("optimizerPanel.factoryResetConfirm"))) {
      localStorage.removeItem("handwriting_scan_history");
      localStorage.removeItem("simplify_voice_reviews");
      localStorage.removeItem("cloned_voices");
      localStorage.removeItem("saisie_intelligente_signatures");
      localStorage.removeItem("document_templates_custom");

      const docs = getLocalCachedDocuments();
      if (docs) {
        try {
          if (Array.isArray(docs)) {
            setLocalCachedDocuments(docs.slice(0, 2));
          }
        } catch {}
      }

      addLog(t("optimizerPanel.logs.wipeoutDone"));
      calculateCacheMetrics();
      if (onRefreshDocs) onRefreshDocs();
    }
  };

  return (
    <div className="flex flex-col h-full bg-slate-950 text-slate-100 flex-1 overflow-y-auto p-4 space-y-4 custom-scrollbar select-none">

      {/* Header Banner */}
      <div className="relative p-4 rounded-xl overflow-hidden bg-gradient-to-br from-indigo-900/40 via-purple-950/30 to-slate-900 border border-indigo-500/20 shadow-lg">
        <div className="absolute top-0 right-0 w-24 h-24 bg-indigo-500/10 blur-xl rounded-full" />
        <div className="flex items-center gap-3 relative z-10">
          <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-indigo-500 to-indigo-600 flex items-center justify-center text-white shadow-md shadow-indigo-500/10">
            <Zap className="w-5 h-5 animate-pulse text-yellow-300" />
          </div>
          <div>
            <h2 className="text-sm font-extrabold text-white uppercase tracking-wider flex items-center gap-1.5">
              {t("optimizerPanel.title")}
            </h2>
            <p className="text-[10px] text-slate-400 font-medium">
              {t("optimizerPanel.subtitle")}
            </p>
          </div>
        </div>
      </div>

      {/* Storage Meter Ring */}
      <div className="grid grid-cols-2 gap-3">
        <div className="bg-slate-900/60 p-3 rounded-xl border border-slate-800 flex flex-col justify-between">
          <span className="text-[9px] font-extrabold text-slate-500 uppercase tracking-wider block">
            {t("optimizerPanel.localStorageUsed")}
          </span>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="text-2xl font-black text-indigo-400 tracking-tight">{totalSizeKb}</span>
            <span className="text-[10px] font-bold text-slate-400 uppercase">KB</span>
          </div>
          <div className="w-full bg-slate-800 h-1.5 rounded-full mt-2 overflow-hidden">
            <div
              className="bg-indigo-500 h-full rounded-full transition-all duration-500"
              style={{ width: `${Math.min(100, (totalSizeKb / 5120) * 100)}%` }}
            />
          </div>
          <span className="text-[8px] text-slate-500 font-semibold mt-1">
            {t("optimizerPanel.browserQuota")}
          </span>
        </div>

        <div className="bg-slate-900/60 p-3 rounded-xl border border-slate-800 flex flex-col justify-between">
          <span className="text-[9px] font-extrabold text-slate-500 uppercase tracking-wider block">
            {t("optimizerPanel.globalStatus")}
          </span>
          <div className="mt-2 flex items-center gap-2 relative">
            <div className={`w-3 h-3 rounded-full ${totalSizeKb < 300 ? "bg-emerald-500" : totalSizeKb < 1500 ? "bg-amber-500" : "bg-red-500"} animate-ping absolute`} />
            <div className={`w-3 h-3 rounded-full ${totalSizeKb < 300 ? "bg-emerald-500" : totalSizeKb < 1500 ? "bg-amber-500" : "bg-red-500"} relative z-10`} />
            <span className="text-xs font-black text-white tracking-wide">
              {totalSizeKb < 300
                ? t("optimizerPanel.statusExcellent")
                : totalSizeKb < 1500
                  ? t("optimizerPanel.statusOptimal")
                  : t("optimizerPanel.statusCrowded")}
            </span>
          </div>
          <p className="text-[9px] text-slate-400 mt-2 font-medium">
            {totalSizeKb < 300
              ? t("optimizerPanel.descExcellent")
              : totalSizeKb < 1500
                ? t("optimizerPanel.descOptimal")
                : t("optimizerPanel.descCrowded")}
          </p>
        </div>
      </div>

      {/* Auto Clean Toggle */}
      <div className="bg-slate-900/80 p-3 rounded-xl border border-slate-800 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-indigo-400" />
            <div>
              <span className="text-[10px] font-black text-indigo-300 uppercase tracking-wider block">
                {t("optimizerPanel.autoCleanTitle")}
              </span>
              <span className="text-[9px] text-slate-400 font-medium">
                {t("optimizerPanel.autoCleanDesc")}
              </span>
            </div>
          </div>
          <button
            onClick={handleToggleAutoClean}
            className="text-slate-400 hover:text-white transition-colors cursor-pointer"
          >
            {autoCleanEnabled ? (
              <ToggleRight className="w-9 h-9 text-indigo-400" />
            ) : (
              <ToggleLeft className="w-9 h-9 text-slate-600" />
            )}
          </button>
        </div>

        {autoCleanEnabled && (
          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-800 animate-fade-in">
            <div className="space-y-1">
              <label className="text-[8px] font-extrabold text-slate-500 uppercase tracking-wider">
                {t("optimizerPanel.draftLifetime")}
              </label>
              <select
                value={maxAgeDays}
                onChange={handleMaxAgeChange}
                className="w-full bg-slate-950 border border-slate-800 text-xs font-bold text-slate-300 rounded px-2 py-1 focus:outline-none focus:border-indigo-500 cursor-pointer"
              >
                <option value="3">{t("optimizerPanel.maxDays", { days: 3 })}</option>
                <option value="7">{t("optimizerPanel.maxDays", { days: 7 })}</option>
                <option value="15">{t("optimizerPanel.maxDays", { days: 15 })}</option>
                <option value="30">{t("optimizerPanel.maxDays", { days: 30 })}</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-[8px] font-extrabold text-slate-500 uppercase tracking-wider">
                {t("optimizerPanel.maxDraftsKeep")}
              </label>
              <select
                value={maxDocsToKeep}
                onChange={handleMaxDocsChange}
                className="w-full bg-slate-950 border border-slate-800 text-xs font-bold text-slate-300 rounded px-2 py-1 focus:outline-none focus:border-indigo-500 cursor-pointer"
              >
                <option value="3">{t("optimizerPanel.keepMax", { count: 3 })}</option>
                <option value="5">{t("optimizerPanel.keepMax", { count: 5 })}</option>
                <option value="10">{t("optimizerPanel.keepMax", { count: 10 })}</option>
              </select>
            </div>
          </div>
        )}
      </div>

      {/* Cache Itemized List */}
      <div className="bg-slate-900/40 rounded-xl border border-slate-800 p-3 space-y-2">
        <span className="text-[9px] font-extrabold text-slate-400 uppercase tracking-wider block">
          {t("optimizerPanel.cachedResourcesTitle")}
        </span>
        <div className="space-y-1.5">
          {cacheItems.map((item) => (
            <div key={item.key} className="flex items-center justify-between p-2 bg-slate-950/40 rounded border border-slate-900 hover:border-slate-800 transition-all">
              <div className="flex flex-col">
                <span className="text-[10px] font-bold text-slate-300">{t(item.labelKey)}</span>
                <span className="text-[8px] text-slate-500 font-semibold uppercase">
                  {t("optimizerPanel.itemCount", { count: item.count })}
                </span>
              </div>
              <span className="text-[10px] font-mono font-bold text-indigo-400">{item.sizeKb} KB</span>
            </div>
          ))}
        </div>
      </div>

      {/* Action Buttons */}
      <div className="grid grid-cols-2 gap-2">
        <button
          onClick={() => runAutoCleanup(maxAgeDays, maxDocsToKeep, true)}
          disabled={isCleaning}
          className="flex items-center justify-center gap-1.5 py-2.5 px-3 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white rounded-lg text-[10px] font-extrabold uppercase tracking-wider transition-all shadow-sm cursor-pointer"
        >
          {isCleaning ? (
            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
          ) : cleanupSuccess ? (
            <CheckCircle className="w-3.5 h-3.5 text-emerald-300" />
          ) : (
            <Trash2 className="w-3.5 h-3.5" />
          )}
          <span>
            {isCleaning
              ? t("optimizerPanel.cleaning")
              : cleanupSuccess
                ? t("optimizerPanel.cleaned")
                : t("optimizerPanel.cleanNow")}
          </span>
        </button>

        <button
          onClick={simulateCacheBloat}
          className="flex items-center justify-center gap-1.5 py-2.5 px-3 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-[10px] font-extrabold uppercase tracking-wider border border-slate-700 transition-all cursor-pointer"
          title={t("optimizerPanel.simulateBloatTitle")}
        >
          <Play className="w-3.5 h-3.5 text-amber-400" />
          <span>{t("optimizerPanel.simulateBloat")}</span>
        </button>
      </div>

      <button
        onClick={handleForceWipe}
        className="w-full flex items-center justify-center gap-1 py-1.5 text-red-500 hover:text-red-400 text-[8px] font-extrabold uppercase tracking-widest hover:bg-red-950/10 rounded transition-all cursor-pointer border border-transparent hover:border-red-950/30"
      >
        <AlertTriangle className="w-3 h-3" />
        <span>{t("optimizerPanel.factoryReset")}</span>
      </button>

      {/* Logging Terminal */}
      <div className="bg-slate-950 border border-slate-800 rounded-lg p-2.5 flex-1 flex flex-col min-h-[140px] overflow-hidden">
        <span className="text-[8px] font-black text-indigo-400 uppercase tracking-widest mb-1.5 flex items-center gap-1">
          <Terminal className="w-3 h-3" /> {t("optimizerPanel.terminalTitle")}
        </span>
        <div className="flex-1 overflow-y-auto font-mono text-[9px] text-emerald-400/90 space-y-1 custom-scrollbar pe-1">
          {logs.length === 0 ? (
            <p className="text-slate-600">{t("optimizerPanel.noLogs")}</p>
          ) : (
            logs.map((log, idx) => (
              <p key={idx} className="leading-normal break-all">
                {log}
              </p>
            ))
          )}
        </div>
      </div>

    </div>
  );
}

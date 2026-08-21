import { getLocalCachedDocuments, setLocalCachedDocuments } from '../lib/syncService';
import React, { useState, useEffect } from "react";
import { 
  Trash2, 
  Settings, 
  Zap, 
  HardDrive, 
  RefreshCw, 
  ShieldCheck, 
  AlertTriangle, 
  ToggleLeft, 
  ToggleRight, 
  Play, 
  Layers, 
  CheckCircle,
  Clock,
  Terminal,
  Sparkles
} from "lucide-react";

interface OptimizerPanelProps {
  onRefreshDocs?: () => void;
}

export default function OptimizerPanel({ onRefreshDocs }: OptimizerPanelProps) {
  const [cacheItems, setCacheItems] = useState<{
    key: string;
    label: string;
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

  // Add a log entry
  const addLog = (message: string) => {
    const timestamp = new Date().toLocaleTimeString();
    setLogs((prev) => [`[${timestamp}] ${message}`, ...prev].slice(0, 50));
  };

  // Calculate size of items in localStorage
  const calculateCacheMetrics = () => {
    const items = [
      { key: "saisie_intelligente_docs", label: "Brouillons de Documents" },
      { key: "handwriting_scan_history", label: "Historique OCR & Manuscrit" },
      { key: "cloned_voices", label: "Voix Synthétiques Clonées" },
      { key: "simplify_voice_reviews", label: "Avis & Réponses Vocales" },
      { key: "saisie_intelligente_signatures", label: "Signatures & Tampons Pro" },
      { key: "document_templates_custom", label: "Modèles Personnalisés" }
    ];

    let calculatedTotal = 0;
    const mapped = items.map(item => {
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
        // Character count as estimation for UTF-16 bytes (approx 2 bytes per char)
        sizeKb = Math.round((value.length * 2) / 102.4) / 10;
      }
      calculatedTotal += sizeKb;

      return {
        key: item.key,
        label: item.label,
        count,
        sizeKb
      };
    });

    setCacheItems(mapped);
    setTotalSizeKb(Math.round(calculatedTotal * 10) / 10);
  };

  // Load settings on mount
  useEffect(() => {
    calculateCacheMetrics();

    const savedAutoClean = localStorage.getItem("simplify_auto_clean_enabled") === "true";
    const savedMaxAge = localStorage.getItem("simplify_auto_clean_max_age");
    const savedMaxDocs = localStorage.getItem("simplify_auto_clean_max_docs");

    setAutoCleanEnabled(savedAutoClean);
    if (savedMaxAge) setMaxAgeDays(parseInt(savedMaxAge));
    if (savedMaxDocs) setMaxDocsToKeep(parseInt(savedMaxDocs));

    addLog("Extension d'optimisation de cache initialisée.");
    if (savedAutoClean) {
      addLog("Nettoyage automatique activé en arrière-plan.");
      // Trigger auto clean automatically on mount if enabled
      setTimeout(() => {
        runAutoCleanup(
          parseInt(savedMaxAge || "7"),
          parseInt(savedMaxDocs || "5"),
          false
        );
      }, 1000);
    } else {
      addLog("Nettoyage automatique désactivé.");
    }
  }, []);

  // Set Auto-clean configurations
  const handleToggleAutoClean = () => {
    const newValue = !autoCleanEnabled;
    setAutoCleanEnabled(newValue);
    localStorage.setItem("simplify_auto_clean_enabled", String(newValue));
    
    if (newValue) {
      addLog("Nettoyage automatique ACTIVÉ.");
      runAutoCleanup(maxAgeDays, maxDocsToKeep, false);
    } else {
      addLog("Nettoyage automatique DÉSACTIVÉ.");
    }
  };

  const handleMaxAgeChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const val = parseInt(e.target.value);
    setMaxAgeDays(val);
    localStorage.setItem("simplify_auto_clean_max_age", String(val));
    addLog(`Seuil d'ancienneté mis à jour : ${val} jours.`);
    if (autoCleanEnabled) {
      runAutoCleanup(val, maxDocsToKeep, false);
    }
  };

  const handleMaxDocsChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const val = parseInt(e.target.value);
    setMaxDocsToKeep(val);
    localStorage.setItem("simplify_auto_clean_max_docs", String(val));
    addLog(`Seuil de conservation de brouillons mis à jour : ${val} documents.`);
    if (autoCleanEnabled) {
      runAutoCleanup(maxAgeDays, val, false);
    }
  };

  // Perform pruning logic
  const runAutoCleanup = (ageDays: number, keepDocsCount: number, isManual = false) => {
    if (isManual) {
      setIsCleaning(true);
      setCleanupSuccess(false);
    }
    
    addLog(`Démarrage du processus de nettoyage (Seuil: ${ageDays}j, MaxDocs: ${keepDocsCount})...`);

    let clearedItemsCount = 0;
    let spaceRecoveredBytes = 0;

    // 1. Pruning Documents
    const docs = getLocalCachedDocuments();
    if (docs) {
      try {
        if (Array.isArray(docs) && docs.length > keepDocsCount) {
          const originalLength = docs.length;
          
          // Sort by updatedAt descending
          const sorted = [...docs].sort((a, b) => {
            const dateA = new Date(a.updatedAt || a.createdAt || 0).getTime();
            const dateB = new Date(b.updatedAt || b.createdAt || 0).getTime();
            return dateB - dateA;
          });

          // Keep only the most recent keepDocsCount
          const keptDocs = sorted.slice(0, keepDocsCount);
          const prunedDocs = sorted.slice(keepDocsCount);

          setLocalCachedDocuments(keptDocs);
          clearedItemsCount += prunedDocs.length;
          
          const sizeSaved = JSON.stringify(docs).length - JSON.stringify(keptDocs).length;
          spaceRecoveredBytes += sizeSaved;

          addLog(`[Brouillons] Conservé les ${keepDocsCount} documents les plus récents. Pruné ${prunedDocs.length} anciens brouillons.`);
        }
      } catch (e) {
        addLog("Erreur lors de l'analyse des documents locaux.");
      }
    }

    // 2. Clear handwriting scan history older than a few days
    const ocrStr = localStorage.getItem("handwriting_scan_history");
    if (ocrStr) {
      try {
        const ocrHistory = JSON.parse(ocrStr);
        if (Array.isArray(ocrHistory) && ocrHistory.length > 3) {
          const keptHistory = ocrHistory.slice(0, 3); // Keep only the last 3 ocr records
          localStorage.setItem("handwriting_scan_history", JSON.stringify(keptHistory));
          clearedItemsCount += (ocrHistory.length - 3);
          spaceRecoveredBytes += (ocrStr.length - JSON.stringify(keptHistory).length);
          addLog("[Historique OCR] Archivé les anciennes numérisations (limite à 3 entrées).");
        }
      } catch (e) {
        // ignore
      }
    }

    // 3. Clear transient speech reviews
    const voiceReviews = localStorage.getItem("simplify_voice_reviews");
    if (voiceReviews) {
      localStorage.removeItem("simplify_voice_reviews");
      spaceRecoveredBytes += JSON.stringify(docs).length;
      clearedItemsCount += 1;
      addLog("[Audio] Supprimé le cache temporaire des avis de synthèse vocale.");
    }

    // Finished
    setTimeout(() => {
      calculateCacheMetrics();
      if (isManual) {
        setIsCleaning(false);
        setCleanupSuccess(true);
        setTimeout(() => setCleanupSuccess(false), 3000);
      }
      
      const savedKb = Math.round((spaceRecoveredBytes * 2) / 102.4) / 10;
      addLog(`Optimisation terminée. Récupéré : ${savedKb > 0 ? savedKb : 0} KB (${clearedItemsCount} éléments purgés).`);
      
      if (onRefreshDocs) {
        onRefreshDocs();
      }
    }, isManual ? 1200 : 300);
  };

  // Simulate bloat for the user to test the auto-cleaner!
  const simulateCacheBloat = () => {
    addLog("Simulation : Remplissage artificiel du cache en cours...");
    
    // Simulate multiple draft documents to exceed the limit
    let currentDocs: any[] = getLocalCachedDocuments() || [];

    // Generate 10 dummy old documents with large payloads
    const extraDocs = Array.from({ length: 10 }).map((_, i) => ({
      id: `sim_doc_${Date.now()}_${i}`,
      title: `[Simulé] Document Archive ${i + 1}`,
      content: "Lorem ipsum dolor sit amet, consectetur adipiscing elit. " + "A".repeat(5000), // make it heavy
      createdAt: new Date(Date.now() - (i + 5) * 24 * 60 * 60 * 1000).toISOString(), // old
      updatedAt: new Date(Date.now() - (i + 5) * 24 * 60 * 60 * 1000).toISOString(),
      type: "Note",
      styleSettings: { font: "Inter", fontSize: "md", lineSpacing: "normal", margins: "standard", themeId: "modern" },
      signatures: []
    }));

    const bloatedDocs = [...currentDocs, ...extraDocs];
    setLocalCachedDocuments(bloatedDocs);

    // Also add large ocr scans
    const mockOcr = Array.from({ length: 12 }).map((_, i) => ({
      id: `sim_ocr_${i}`,
      date: new Date().toISOString(),
      text: "OCR Mock text content ".repeat(100),
      snippet: "OCR Mock " + i
    }));
    localStorage.setItem("handwriting_scan_history", JSON.stringify(mockOcr));

    // Also add voice reviews
    localStorage.setItem("simplify_voice_reviews", JSON.stringify({
      reviews: "B".repeat(25000)
    }));

    addLog("⚠️ Cache encombré ! Plus de 12 brouillons fictifs et historiques volumineux injectés (+250 KB).");
    calculateCacheMetrics();

    // If auto-clean is enabled, trigger it immediately with short delay to demonstrate the auto feature!
    if (autoCleanEnabled) {
      addLog("🤖 [IA Optimiseur] Encombrement détecté. Déclenchement automatique de l'extension de nettoyage...");
      setTimeout(() => {
        runAutoCleanup(maxAgeDays, maxDocsToKeep, false);
      }, 1500);
    }
  };

  // Complete force manual wipeout of ALL non-essential parameters
  const handleForceWipe = () => {
    if (window.confirm("Êtes-vous sûr de vouloir vider TOUT le cache ? Cela conservera vos documents récents mais supprimera l'historique complet des signatures, voix personnalisées, modèles, et historiques OCR.")) {
      localStorage.removeItem("handwriting_scan_history");
      localStorage.removeItem("simplify_voice_reviews");
      localStorage.removeItem("cloned_voices");
      localStorage.removeItem("saisie_intelligente_signatures");
      localStorage.removeItem("document_templates_custom");
      
      // also keep only top 2 documents
      const docs = getLocalCachedDocuments();
      if (docs) {
        try {
          if (Array.isArray(docs)) {
            setLocalCachedDocuments(docs.slice(0, 2));
          }
        } catch {}
      }

      addLog("Wipeout complet effectué. Réinitialisé aux paramètres optimaux d'usine.");
      calculateCacheMetrics();
      if (onRefreshDocs) onRefreshDocs();
    }
  };

  return (
    <div className="flex flex-col h-full bg-slate-950 text-slate-100 flex-1 overflow-y-auto p-4 space-y-4 custom-scrollbar select-none">
      
      {/* Header Banner */}
      <div className="relative p-4 rounded-xl overflow-hidden bg-gradient-to-br from-indigo-900/40 via-purple-950/30 to-slate-900 border border-indigo-500/20 shadow-lg">
        <div className="absolute top-0 right-0 w-24 h-24 bg-indigo-500/10 blur-xl rounded-full" />
        <div className="flex items-center space-x-3 relative z-10">
          <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-indigo-500 to-indigo-600 flex items-center justify-center text-white shadow-md shadow-indigo-500/10">
            <Zap className="w-5 h-5 animate-pulse text-yellow-300" />
          </div>
          <div>
            <h2 className="text-sm font-extrabold text-white uppercase tracking-wider flex items-center gap-1.5">
              Optimiseur IA & Vide-Cache
            </h2>
            <p className="text-[10px] text-slate-400 font-medium">
              Extension d'optimisation intelligente de la mémoire locale et des brouillons.
            </p>
          </div>
        </div>
      </div>

      {/* Storage Meter Ring */}
      <div className="grid grid-cols-2 gap-3">
        <div className="bg-slate-900/60 p-3 rounded-xl border border-slate-800 flex flex-col justify-between">
          <span className="text-[9px] font-extrabold text-slate-500 uppercase tracking-wider block">Stockage Local Utilisé</span>
          <div className="mt-2 flex items-baseline space-x-1.5">
            <span className="text-2xl font-black text-indigo-400 tracking-tight">{totalSizeKb}</span>
            <span className="text-[10px] font-bold text-slate-400 uppercase">KB</span>
          </div>
          <div className="w-full bg-slate-800 h-1.5 rounded-full mt-2 overflow-hidden">
            <div 
              className="bg-indigo-500 h-full rounded-full transition-all duration-500" 
              style={{ width: `${Math.min(100, (totalSizeKb / 5120) * 100)}%` }} // 5MB localStorage limit
            />
          </div>
          <span className="text-[8px] text-slate-500 font-semibold mt-1">Limite : 5120 KB (Quota Navigateur)</span>
        </div>

        <div className="bg-slate-900/60 p-3 rounded-xl border border-slate-800 flex flex-col justify-between">
          <span className="text-[9px] font-extrabold text-slate-500 uppercase tracking-wider block">État Global</span>
          <div className="mt-2 flex items-center space-x-2">
            <div className={`w-3 h-3 rounded-full ${totalSizeKb < 300 ? "bg-emerald-500" : totalSizeKb < 1500 ? "bg-amber-500" : "bg-red-500"} animate-ping absolute`} />
            <div className={`w-3 h-3 rounded-full ${totalSizeKb < 300 ? "bg-emerald-500" : totalSizeKb < 1500 ? "bg-amber-500" : "bg-red-500"} relative z-10`} />
            <span className="text-xs font-black text-white tracking-wide">
              {totalSizeKb < 300 ? "EXCELLENT" : totalSizeKb < 1500 ? "OPTIMAL" : "ENCOMBRÉ"}
            </span>
          </div>
          <p className="text-[9px] text-slate-400 mt-2 font-medium">
            {totalSizeKb < 300 
              ? "Mémoire vive d'application légère et rapide." 
              : totalSizeKb < 1500 
                ? "Performances de calcul de formule optimales." 
                : "Activez le vide-cache IA automatique."}
          </p>
        </div>
      </div>

      {/* Auto Clean Toggle */}
      <div className="bg-slate-900/80 p-3 rounded-xl border border-slate-800 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <Sparkles className="w-4 h-4 text-indigo-400" />
            <div>
              <span className="text-[10px] font-black text-indigo-300 uppercase tracking-wider block">Vider le cache automatiquement</span>
              <span className="text-[9px] text-slate-400 font-medium">Géré automatiquement par l'extension IA</span>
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
              <label className="text-[8px] font-extrabold text-slate-500 uppercase tracking-wider">Durée de vie brouillons</label>
              <select
                value={maxAgeDays}
                onChange={handleMaxAgeChange}
                className="w-full bg-slate-950 border border-slate-800 text-xs font-bold text-slate-300 rounded px-2 py-1 focus:outline-none focus:border-indigo-500 cursor-pointer"
              >
                <option value="3">Max 3 jours</option>
                <option value="7">Max 7 jours</option>
                <option value="15">Max 15 jours</option>
                <option value="30">Max 30 jours</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-[8px] font-extrabold text-slate-500 uppercase tracking-wider">Max brouillons à garder</label>
              <select
                value={maxDocsToKeep}
                onChange={handleMaxDocsChange}
                className="w-full bg-slate-950 border border-slate-800 text-xs font-bold text-slate-300 rounded px-2 py-1 focus:outline-none focus:border-indigo-500 cursor-pointer"
              >
                <option value="3">Conserver 3 max</option>
                <option value="5">Conserver 5 max</option>
                <option value="10">Conserver 10 max</option>
              </select>
            </div>
          </div>
        )}
      </div>

      {/* Cache Itemized List */}
      <div className="bg-slate-900/40 rounded-xl border border-slate-800 p-3 space-y-2">
        <span className="text-[9px] font-extrabold text-slate-400 uppercase tracking-wider block">Détails des ressources en cache</span>
        <div className="space-y-1.5">
          {cacheItems.map((item) => (
            <div key={item.key} className="flex items-center justify-between p-2 bg-slate-950/40 rounded border border-slate-900 hover:border-slate-800 transition-all">
              <div className="flex flex-col">
                <span className="text-[10px] font-bold text-slate-300">{item.label}</span>
                <span className="text-[8px] text-slate-500 font-semibold uppercase">{item.count} élément{item.count > 1 ? "s" : ""}</span>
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
          className="flex items-center justify-center space-x-1.5 py-2.5 px-3 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white rounded-lg text-[10px] font-extrabold uppercase tracking-wider transition-all shadow-sm cursor-pointer"
        >
          {isCleaning ? (
            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
          ) : cleanupSuccess ? (
            <CheckCircle className="w-3.5 h-3.5 text-emerald-300" />
          ) : (
            <Trash2 className="w-3.5 h-3.5" />
          )}
          <span>{isCleaning ? "Nettoyage..." : cleanupSuccess ? "Nettoyé !" : "Vider Maintenant"}</span>
        </button>

        <button
          onClick={simulateCacheBloat}
          className="flex items-center justify-center space-x-1.5 py-2.5 px-3 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-[10px] font-extrabold uppercase tracking-wider border border-slate-700 transition-all cursor-pointer"
          title="Génère de gros brouillons d'archives simulés pour tester l'auto-nettoyant"
        >
          <Play className="w-3.5 h-3.5 text-amber-400" />
          <span>Simuler Encombrement</span>
        </button>
      </div>

      <button
        onClick={handleForceWipe}
        className="w-full flex items-center justify-center space-x-1 py-1.5 text-red-500 hover:text-red-400 text-[8px] font-extrabold uppercase tracking-widest hover:bg-red-950/10 rounded transition-all cursor-pointer border border-transparent hover:border-red-950/30"
      >
        <AlertTriangle className="w-3 h-3" />
        <span>Rétablir les valeurs d'usine</span>
      </button>

      {/* Logging Terminal */}
      <div className="bg-slate-950 border border-slate-800 rounded-lg p-2.5 flex-1 flex flex-col min-h-[140px] overflow-hidden">
        <span className="text-[8px] font-black text-indigo-400 uppercase tracking-widest block mb-1.5 flex items-center gap-1">
          <Terminal className="w-3 h-3" /> Journal d'Analyse IA & Cache
        </span>
        <div className="flex-1 overflow-y-auto font-mono text-[9px] text-emerald-400/90 space-y-1 custom-scrollbar pr-1">
          {logs.length === 0 ? (
            <p className="text-slate-600">Aucun log enregistré.</p>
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

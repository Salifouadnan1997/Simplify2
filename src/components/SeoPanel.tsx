import React, { useState, useEffect } from "react";
import { 
  Globe, 
  Search, 
  Sparkles, 
  CheckCircle, 
  AlertCircle, 
  Eye, 
  Settings, 
  Share2, 
  FileText, 
  RefreshCw, 
  ChevronRight, 
  Layers, 
  Check, 
  AlertTriangle,
  Info
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { SmartDocument } from "../types";

interface SeoPanelProps {
  documents: SmartDocument[];
  activeDocumentId: string | null;
  onUpdateDocument: (docId: string, updatedFields: Partial<SmartDocument>) => void;
  onRefreshDocs?: () => void;
}

export default function SeoPanel({ 
  documents, 
  activeDocumentId, 
  onUpdateDocument,
  onRefreshDocs 
}: SeoPanelProps) {
  const { t } = useTranslation();
  // Find current document
  const currentDoc = documents.find(d => d.id === activeDocumentId) || documents[0] || null;

  // Local state for the selected document's SEO metadata
  const [seoTitle, setSeoTitle] = useState("");
  const [seoDescription, setSeoDescription] = useState("");
  const [seoKeywords, setSeoKeywords] = useState("");
  const [seoRobots, setSeoRobots] = useState("index, follow");
  const [seoCanonical, setSeoCanonical] = useState("");
  const [seoScore, setSeoScore] = useState(0);
  
  // Open Graph Social Preview metadata
  const [ogTitle, setOgTitle] = useState("");
  const [ogDescription, setOgDescription] = useState("");
  const [ogImage, setOgImage] = useState("");

  // Subtabs within the SEO Panel
  const [activeSubTab, setActiveSubTab] = useState<"tags" | "preview" | "ai">("tags");
  
  // AI analysis state
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [aiSuggestions, setAiSuggestions] = useState<{
    suggestedTitle: string;
    suggestedDescription: string;
    keywords: string;
    seoScore: number;
    recommendations: string[];
  } | null>(null);
  const [aiError, setAiError] = useState("");

  // Sync state with selected document
  useEffect(() => {
    if (currentDoc) {
      const meta = currentDoc.seoMetadata || {};
      setSeoTitle(meta.title || currentDoc.title || "");
      setSeoDescription(meta.description || currentDoc.content?.substring(0, 155).replace(/[#*`]/g, "") || "");
      setSeoKeywords(meta.keywords || "");
      setSeoRobots(meta.robots || "index, follow");
      setSeoCanonical(meta.canonicalUrl || `https://simplify.app/docs/${currentDoc.id}`);
      setSeoScore(meta.score || 35); // base score if unoptimized
      setOgTitle(meta.ogTitle || meta.title || currentDoc.title || "");
      setOgDescription(meta.ogDescription || meta.description || "");
      setOgImage(meta.ogImage || "https://images.unsplash.com/photo-1460925895917-afdab827c52f?w=600&auto=format&fit=crop&q=60");
    }
  }, [currentDoc, activeDocumentId]);

  // Handle local save of metadata to document
  const saveSeoMetadata = (updatedFields: Partial<NonNullable<SmartDocument["seoMetadata"]>>) => {
    if (!currentDoc) return;
    
    const existingMeta = currentDoc.seoMetadata || {};
    const newMeta = {
      ...existingMeta,
      title: seoTitle,
      description: seoDescription,
      keywords: seoKeywords,
      robots: seoRobots,
      canonicalUrl: seoCanonical,
      score: seoScore,
      ogTitle,
      ogDescription,
      ogImage,
      ...updatedFields
    };

    onUpdateDocument(currentDoc.id, {
      seoMetadata: newMeta
    });

    if (onRefreshDocs) {
      onRefreshDocs();
    }
  };

  // Launch Gemini-based AI SEO Optimizer
  const runAiSertOptimization = async () => {
    if (!currentDoc) return;
    setIsAnalyzing(true);
    setAiError("");
    setAiSuggestions(null);

    try {
      const response = await fetch("/api/gemini/analyze-seo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: currentDoc.title,
          content: currentDoc.content || "Contenu vide."
        })
      });

      if (!response.ok) {
        throw new Error("Impossible d'obtenir l'analyse de l'optimiseur SEO.");
      }

      const data = await response.json();
      setAiSuggestions(data);
      setActiveSubTab("ai");
    } catch (err: any) {
      console.error(err);
      setAiError(err.message || "Erreur de connexion avec l'IA.");
    } finally {
      setIsAnalyzing(false);
    }
  };

  // Apply AI Suggestions directly
  const applyAiSuggestions = () => {
    if (!aiSuggestions) return;

    setSeoTitle(aiSuggestions.suggestedTitle);
    setSeoDescription(aiSuggestions.suggestedDescription);
    setSeoKeywords(aiSuggestions.keywords);
    setSeoScore(aiSuggestions.seoScore);
    
    // Auto sync OG to matches
    setOgTitle(aiSuggestions.suggestedTitle);
    setOgDescription(aiSuggestions.suggestedDescription);

    // Persist directly to DB / Local state
    saveSeoMetadata({
      title: aiSuggestions.suggestedTitle,
      description: aiSuggestions.suggestedDescription,
      keywords: aiSuggestions.keywords,
      score: aiSuggestions.seoScore,
      ogTitle: aiSuggestions.suggestedTitle,
      ogDescription: aiSuggestions.suggestedDescription
    });

    setAiSuggestions(null);
    setActiveSubTab("tags");
  };

  if (!currentDoc) {
    return (
      <div className="flex flex-col items-center justify-center h-full bg-slate-950 p-6 text-center text-slate-400">
        <FileText className="w-12 h-12 text-slate-600 mb-3 animate-pulse" />
        <p className="text-xs font-semibold">Aucun document actif à optimiser.</p>
        <p className="text-[10px] text-slate-500 mt-1">Créez ou sélectionnez d'abord un document.</p>
      </div>
    );
  }

  // Length warnings
  const titleLength = seoTitle.length;
  const descLength = seoDescription.length;

  return (
    <div className="flex flex-col h-full bg-slate-950 text-slate-100 flex-1 overflow-y-auto p-4 space-y-4 custom-scrollbar select-none">
      
      {/* Banner */}
      <div className="relative p-4 rounded-xl overflow-hidden bg-gradient-to-br from-indigo-900/30 via-slate-900 to-slate-950 border border-indigo-500/15 shadow-md">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="w-9 h-9 rounded-lg bg-indigo-600/20 border border-indigo-500/40 flex items-center justify-center text-indigo-400">
              <Globe className="w-4 h-4 text-indigo-300" />
            </div>
            <div>
              <h2 className="text-xs font-extrabold text-white uppercase tracking-wider flex items-center gap-1">
                Optimiseur SEO & Métadonnées
              </h2>
              <p className="text-[9px] text-slate-400 font-medium max-w-[210px] truncate">
                Document : {currentDoc.title}
              </p>
            </div>
          </div>

          {/* SEO circular indicator */}
          <div className="relative flex items-center justify-center">
            <svg className="w-12 h-12 transform -rotate-90">
              <circle cx="24" cy="24" r="20" stroke="#1e293b" strokeWidth="3" fill="transparent" />
              <circle 
                cx="24" 
                cy="24" 
                r="20" 
                stroke={seoScore > 75 ? "#10b981" : seoScore > 50 ? "#f59e0b" : "#ef4444"} 
                strokeWidth="3.5" 
                fill="transparent" 
                strokeDasharray={2 * Math.PI * 20}
                strokeDashoffset={2 * Math.PI * 20 * (1 - seoScore / 100)}
                className="transition-all duration-1000 ease-out"
              />
            </svg>
            <span className="absolute text-[10px] font-black text-white">{seoScore}%</span>
          </div>
        </div>
      </div>

      {/* Mode SubTabs */}
      <div className="flex bg-slate-900/60 p-1 rounded-lg border border-slate-800">
        <button
          onClick={() => setActiveSubTab("tags")}
          className={`flex-1 py-1.5 text-center text-[10px] font-bold rounded-md transition-all cursor-pointer flex items-center justify-center space-x-1 ${
            activeSubTab === "tags" ? "bg-indigo-600 text-white shadow" : "text-slate-400 hover:text-white"
          }`}
        >
          <Settings className="w-3 h-3" />
          <span>Balises</span>
        </button>
        <button
          onClick={() => setActiveSubTab("preview")}
          className={`flex-1 py-1.5 text-center text-[10px] font-bold rounded-md transition-all cursor-pointer flex items-center justify-center space-x-1 ${
            activeSubTab === "preview" ? "bg-indigo-600 text-white shadow" : "text-slate-400 hover:text-white"
          }`}
        >
          <Eye className="w-3 h-3" />
          <span>Previews</span>
        </button>
        <button
          onClick={() => setActiveSubTab("ai")}
          className={`flex-1 py-1.5 text-center text-[10px] font-bold rounded-md transition-all cursor-pointer flex items-center justify-center space-x-1 ${
            activeSubTab === "ai" ? "bg-indigo-600 text-white shadow" : "text-slate-400 hover:text-white"
          }`}
        >
          <Sparkles className="w-3 h-3 text-yellow-300" />
          <span>Optimiseur IA</span>
        </button>
      </div>

      {/* Main tab screens */}
      {activeSubTab === "tags" && (
        <div className="space-y-4 animate-fade-in">
          
          {/* Metadata forms */}
          <div className="space-y-3 bg-slate-900/40 p-3 rounded-xl border border-slate-800/80">
            <span className="text-[9px] font-extrabold text-indigo-400 uppercase tracking-wider block">Balises HTML Standards</span>
            
            {/* Title Tag */}
            <div className="space-y-1">
              <div className="flex justify-between items-center">
                <label className="text-[9px] font-bold text-slate-400 flex items-center gap-1">
                  Meta Title <span className="text-slate-600 text-[8px]">(Balise &lt;title&gt;)</span>
                </label>
                <span className={`text-[8px] font-mono font-bold ${
                  titleLength >= 50 && titleLength <= 60 ? "text-emerald-400" : "text-amber-400"
                }`}>
                  {titleLength} / 60 ch
                </span>
              </div>
              <input
                type="text"
                value={seoTitle}
                onChange={(e) => {
                  setSeoTitle(e.target.value);
                  saveSeoMetadata({ title: e.target.value });
                }}
                className="w-full bg-slate-950 border border-slate-800 text-xs text-slate-200 rounded px-2.5 py-1.5 focus:outline-none focus:border-indigo-500"
                placeholder="Titre de la page optimisé pour Google..."
              />
            </div>

            {/* Description Tag */}
            <div className="space-y-1">
              <div className="flex justify-between items-center">
                <label className="text-[9px] font-bold text-slate-400">
                  Meta Description
                </label>
                <span className={`text-[8px] font-mono font-bold ${
                  descLength >= 140 && descLength <= 160 ? "text-emerald-400" : "text-amber-400"
                }`}>
                  {descLength} / 160 ch
                </span>
              </div>
              <textarea
                value={seoDescription}
                onChange={(e) => {
                  setSeoDescription(e.target.value);
                  saveSeoMetadata({ description: e.target.value });
                }}
                rows={3}
                className="w-full bg-slate-950 border border-slate-800 text-xs text-slate-200 rounded p-2 focus:outline-none focus:border-indigo-500 resize-none"
                placeholder="Description concise et attractive pour Google Search..."
              />
            </div>

            {/* Keywords Tag */}
            <div className="space-y-1">
              <label className="text-[9px] font-bold text-slate-400 block">Mots-clés SEO</label>
              <input
                type="text"
                value={seoKeywords}
                onChange={(e) => {
                  setSeoKeywords(e.target.value);
                  saveSeoMetadata({ keywords: e.target.value });
                }}
                className="w-full bg-slate-950 border border-slate-800 text-xs text-slate-200 rounded px-2.5 py-1.5 focus:outline-none focus:border-indigo-500"
                placeholder="mots, cles, seo, references, separés, par, virgule"
              />
            </div>
          </div>

          {/* Advanced Configurations */}
          <div className="space-y-3 bg-slate-900/40 p-3 rounded-xl border border-slate-800/80">
            <span className="text-[9px] font-extrabold text-indigo-400 uppercase tracking-wider block">Avancé & Robotique</span>

            <div className="grid grid-cols-2 gap-2">
              {/* Robots directive */}
              <div className="space-y-1">
                <label className="text-[8px] font-extrabold text-slate-500 uppercase">Indexation Robots</label>
                <select
                  value={seoRobots}
                  onChange={(e) => {
                    setSeoRobots(e.target.value);
                    saveSeoMetadata({ robots: e.target.value });
                  }}
                  className="w-full bg-slate-950 border border-slate-800 text-[10px] font-bold text-slate-300 rounded px-2 py-1.5 focus:outline-none focus:border-indigo-500 cursor-pointer"
                >
                  <option value="index, follow">Index, Follow (Par défaut)</option>
                  <option value="noindex, follow">Noindex, Follow</option>
                  <option value="index, nofollow">Index, Nofollow</option>
                  <option value="noindex, nofollow">Noindex, Nofollow (Privé)</option>
                </select>
              </div>

              {/* Canonical URL */}
              <div className="space-y-1">
                <label className="text-[8px] font-extrabold text-slate-500 uppercase">URL Canonique</label>
                <input
                  type="text"
                  value={seoCanonical}
                  onChange={(e) => {
                    setSeoCanonical(e.target.value);
                    saveSeoMetadata({ canonicalUrl: e.target.value });
                  }}
                  className="w-full bg-slate-950 border border-slate-800 text-[10px] text-slate-300 rounded px-2 py-1 focus:outline-none"
                  placeholder="https://mon-site.com/page"
                />
              </div>
            </div>
          </div>

          {/* AI Quick Button */}
          <button
            onClick={runAiSertOptimization}
            disabled={isAnalyzing}
            className="w-full flex items-center justify-center space-x-2 py-2 px-4 bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white rounded-lg text-xs font-extrabold uppercase tracking-wide cursor-pointer disabled:opacity-50 transition-all shadow-md shadow-indigo-500/10"
          >
            {isAnalyzing ? (
              <RefreshCw className="w-4 h-4 animate-spin text-white" />
            ) : (
              <Sparkles className="w-4 h-4 text-yellow-300" />
            )}
            <span>{isAnalyzing ? "Analyse du document..." : "Optimiser Métadonnées avec l'IA"}</span>
          </button>

        </div>
      )}

      {activeSubTab === "preview" && (
        <div className="space-y-4 animate-fade-in">
          
          {/* Google Search Snippet Mockup */}
          <div className="space-y-2">
            <span className="text-[9px] font-extrabold text-slate-400 uppercase tracking-wider block">Aperçu de recherche Google</span>
            
            <div className="bg-white p-4 rounded-xl shadow border border-slate-200 text-left select-text">
              {/* Canonical Breadcrumbs */}
              <div className="flex items-center space-x-1 text-slate-600 text-xs truncate font-sans">
                <span className="text-[#202124]">Simplify Docs</span>
                <span className="text-slate-400 text-[9px]">&rsaquo;</span>
                <span className="text-[#5f6368] truncate max-w-[160px]">{seoCanonical || "docs"}</span>
              </div>

              {/* Blue Google Link */}
              <h3 className="text-[#1a0dab] hover:underline text-[16px] leading-[1.3] font-medium font-sans mt-0.5 break-words cursor-pointer">
                {seoTitle || currentDoc.title || "Veuillez configurer un Meta Title"}
              </h3>

              {/* Grey Description Snippet */}
              <p className="text-[#4d5156] text-xs font-sans mt-1.5 break-words leading-relaxed">
                {seoDescription || "Configurez une meta description accrocheuse pour maximiser le taux de clic (CTR) dans les résultats Google."}
              </p>
            </div>
          </div>

          {/* Open Graph Social Sharing Mockup */}
          <div className="space-y-2">
            <span className="text-[9px] font-extrabold text-slate-400 uppercase tracking-wider block">Aperçu sur les réseaux sociaux (Facebook, X)</span>
            
            <div className="bg-[#18191a] border border-[#2f3031] rounded-xl overflow-hidden text-left shadow-lg">
              {/* Simulated Card Image */}
              <div className="h-28 relative bg-slate-800">
                {ogImage ? (
                  <img 
                    src={ogImage} 
                    alt="Social preview" 
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center bg-slate-900 text-slate-600 text-[10px]">
                    Pas d'image configurée
                  </div>
                )}
                <div className="absolute top-2 left-2 bg-black/60 px-2 py-0.5 rounded text-[8px] text-white uppercase tracking-wider font-bold">
                  og:image
                </div>
              </div>

              {/* Card Meta Content */}
              <div className="p-3 space-y-1">
                <span className="text-[#b0b3b8] text-[9px] uppercase tracking-wider font-extrabold block">SIMPLIFY.APP</span>
                <h4 className="text-white text-xs font-bold leading-tight line-clamp-1">{ogTitle || seoTitle || currentDoc.title}</h4>
                <p className="text-[#b0b3b8] text-[10px] leading-snug line-clamp-2">{ogDescription || seoDescription}</p>
              </div>
            </div>

            {/* Social Customization Fields */}
            <div className="bg-slate-900/40 p-3 rounded-xl border border-slate-800 space-y-2.5">
              <span className="text-[9px] font-extrabold text-slate-400 uppercase tracking-wider block">Personnaliser Partage Social</span>
              
              <div className="space-y-1">
                <label className="text-[8px] font-extrabold text-slate-500 uppercase">og:title (Réseaux Sociaux)</label>
                <input
                  type="text"
                  value={ogTitle}
                  onChange={(e) => {
                    setOgTitle(e.target.value);
                    saveSeoMetadata({ ogTitle: e.target.value });
                  }}
                  className="w-full bg-slate-950 border border-slate-800 text-[10px] text-slate-300 rounded px-2 py-1 focus:outline-none"
                  placeholder="Partager un titre percutant..."
                />
              </div>

              <div className="space-y-1">
                <label className="text-[8px] font-extrabold text-slate-500 uppercase">Image de couverture (URL)</label>
                <input
                  type="text"
                  value={ogImage}
                  onChange={(e) => {
                    setOgImage(e.target.value);
                    saveSeoMetadata({ ogImage: e.target.value });
                  }}
                  className="w-full bg-slate-950 border border-slate-800 text-[10px] text-slate-300 rounded px-2 py-1 focus:outline-none font-mono"
                  placeholder="https://images.unsplash.com/..."
                />
              </div>
            </div>
          </div>

        </div>
      )}

      {activeSubTab === "ai" && (
        <div className="space-y-4 animate-fade-in">
          
          {/* If suggestions loaded */}
          {aiSuggestions ? (
            <div className="space-y-3">
              
              {/* Score card */}
              <div className="p-3 bg-gradient-to-br from-indigo-900/20 via-purple-950/10 to-slate-900 border border-indigo-500/25 rounded-xl space-y-2 flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-extrabold text-indigo-300 uppercase tracking-wider block">Score d'Optimisation Potentiel</span>
                  <p className="text-[9px] text-slate-400 mt-0.5">Basé sur l'intégration des suggestions de l'IA.</p>
                </div>
                <div className="text-right">
                  <span className="text-2xl font-black text-emerald-400 tracking-tight">{aiSuggestions.seoScore}%</span>
                  <span className="text-[9px] text-slate-500 uppercase block font-semibold">Analyse Gemini</span>
                </div>
              </div>

              {/* Suggestions items */}
              <div className="space-y-3 bg-slate-900/60 p-3 rounded-xl border border-slate-800 text-left">
                <div className="flex items-center justify-between border-b border-slate-800 pb-2 mb-1">
                  <span className="text-[10px] font-extrabold text-slate-300 uppercase tracking-wider flex items-center gap-1">
                    <Sparkles className="w-3.5 h-3.5 text-yellow-300" /> Métadonnées suggérées
                  </span>
                </div>

                <div className="space-y-2.5">
                  <div className="space-y-0.5">
                    <span className="text-[8px] font-extrabold text-indigo-400 uppercase">Titre Suggéré</span>
                    <p className="text-xs font-semibold text-white bg-slate-950 p-2 rounded border border-slate-900 leading-snug">{aiSuggestions.suggestedTitle}</p>
                  </div>

                  <div className="space-y-0.5">
                    <span className="text-[8px] font-extrabold text-indigo-400 uppercase">Description Suggérée</span>
                    <p className="text-[11px] text-slate-300 bg-slate-950 p-2 rounded border border-slate-900 leading-normal">{aiSuggestions.suggestedDescription}</p>
                  </div>

                  <div className="space-y-0.5">
                    <span className="text-[8px] font-extrabold text-indigo-400 uppercase">Mots-clés extraits</span>
                    <p className="text-[10px] text-slate-400 font-mono bg-slate-950 p-2 rounded border border-slate-900 break-words">{aiSuggestions.keywords}</p>
                  </div>
                </div>
              </div>

              {/* Recommendations list */}
              <div className="space-y-2 bg-slate-900/40 p-3 rounded-xl border border-slate-800">
                <span className="text-[9px] font-extrabold text-indigo-400 uppercase tracking-wider block">Recommandations Éditoriales</span>
                <ul className="space-y-1.5 text-left">
                  {aiSuggestions.recommendations.map((rec, i) => (
                    <li key={i} className="flex items-start space-x-2 text-[10px] text-slate-300 leading-normal">
                      <ChevronRight className="w-3.5 h-3.5 text-indigo-500 shrink-0 mt-0.5" />
                      <span>{rec}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Action Apply */}
              <button
                onClick={applyAiSuggestions}
                className="w-full flex items-center justify-center space-x-2 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-extrabold uppercase tracking-wider cursor-pointer transition-all shadow-md shadow-indigo-500/10"
              >
                <Check className="w-4 h-4 text-emerald-300" />
                <span>Appliquer les suggestions IA</span>
              </button>

            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-6 text-center space-y-4">
              <Sparkles className="w-12 h-12 text-indigo-400 animate-pulse" />
              <div className="space-y-1 px-4">
                <h4 className="text-xs font-bold text-white">Analyseur IA SEO inactif</h4>
                <p className="text-[10px] text-slate-400 leading-relaxed">
                  L'IA analysera l'intégralité du document en tenant compte du titre et du contenu pour proposer les balises SEO optimales.
                </p>
              </div>

              <button
                onClick={runAiSertOptimization}
                disabled={isAnalyzing}
                className="flex items-center space-x-2 py-2 px-6 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-extrabold uppercase tracking-wide cursor-pointer disabled:opacity-50 transition-all shadow-md"
              >
                {isAnalyzing ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5 text-yellow-300" />
                )}
                <span>{isAnalyzing ? "Analyse en cours..." : "Lancer l'Optimiseur IA"}</span>
              </button>

              {aiError && (
                <div className="flex items-center space-x-2 p-2 bg-red-950/20 border border-red-900/30 rounded text-[10px] text-red-400 max-w-xs">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{aiError}</span>
                </div>
              )}
            </div>
          )}

        </div>
      )}

      {/* Info notice */}
      <div className="bg-indigo-950/25 border border-indigo-900/30 rounded-xl p-3 flex items-start space-x-2.5 text-left">
        <Info className="w-4 h-4 text-indigo-400 shrink-0 mt-0.5" />
        <div className="space-y-0.5">
          <span className="text-[9px] font-extrabold text-indigo-300 uppercase tracking-wider block">Importance du SEO</span>
          <p className="text-[9px] text-slate-400 leading-normal">
            La balise Meta Title et la Meta Description sont l'unique vitrine de votre document sur les moteurs de recherche. Les configurer avec soin augmente le taux de clic et l'autorité de votre page.
          </p>
        </div>
      </div>

    </div>
  );
}

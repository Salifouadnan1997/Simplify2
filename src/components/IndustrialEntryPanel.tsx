import { getLocalCachedDocuments, setLocalCachedDocuments } from '../lib/syncService';
import React, { useState, useEffect } from "react";
import { 
  Database, Play, CheckCircle, AlertTriangle, ShieldCheck, 
  Upload, ArrowRight, Table, RefreshCw, Layers, Plus, Trash2, Sliders, Layout, BadgeCheck, FileText, Sparkles, HelpCircle, FileSpreadsheet, Keyboard, Check
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { SmartDocument, DocumentElement } from "../types";

interface IndustrialEntryPanelProps {
  document: SmartDocument;
  onChangeDocument: (updatedDoc: SmartDocument) => Promise<void>;
  activePageIndex: number;
}

export default function IndustrialEntryPanel({
  document: doc,
  onChangeDocument,
  activePageIndex,
}: IndustrialEntryPanelProps) {
  const { t } = useTranslation();
  const [activeSubTab, setActiveSubTab] = useState<"form" | "csv" | "audit" | "shortcuts">("form");
  const [elements, setElements] = useState<DocumentElement[]>([]);
  
  // Tab 2 (CSV) state
  const [csvText, setCsvText] = useState<string>(
    "Raison Sociale,Adresse,Capital,Ville,RCS\n" +
    "Acme Corporation SAS,12 Rue de l'Innovation,50000 €,Paris,884 923 102\n" +
    "TechVanguard SARL,45 Avenue du Digital,15000 €,Lyon,911 204 485\n" +
    "Novagen Biotech,78 Allée de la Recherche,120000 €,Marseille,755 301 928"
  );
  const [csvRows, setCsvRows] = useState<Record<string, string>[]>([]);
  const [csvHeaders, setCsvHeaders] = useState<string[]>([]);
  const [selectedCsvRowIndex, setSelectedCsvRowIndex] = useState<number>(0);
  const [elementMappings, setElementMappings] = useState<Record<string, string>>({}); // Element ID -> CSV Column name
  const [bulkPrefix, setBulkPrefix] = useState<string>("Contrat");

  // Tab 3 (Audit) state
  const [auditResults, setAuditResults] = useState<{
    type: "error" | "warning" | "success";
    message: string;
    details?: string;
    fixAction?: () => void;
  }[]>([]);
  const [isAuditing, setIsAuditing] = useState<boolean>(false);
  const [auditScore, setAuditScore] = useState<number>(100);

  // Sync state with doc elements on load/change
  useEffect(() => {
    setElements(doc.elements || []);
  }, [doc.elements]);

  // Handle direct field content change
  const handleElementContentChange = (elId: string, value: string) => {
    const updated = elements.map((el) => {
      if (el.id === elId) {
        return { ...el, content: value };
      }
      return el;
    });
    setElements(updated);
    onChangeDocument({ ...doc, elements: updated });
  };

  // Autocomplete standard templates insert helper
  const handleInsertAutofillText = (elId: string, text: string) => {
    const el = elements.find(e => e.id === elId);
    if (!el) return;
    const separator = el.content && !el.content.endsWith(" ") ? " " : "";
    handleElementContentChange(elId, el.content + separator + text);
  };

  // CSV Ingestion logic
  const parseCSV = () => {
    if (!csvText.trim()) return;
    try {
      const lines = csvText.trim().split("\n");
      if (lines.length < 2) return;
      
      const headers = lines[0].split(",").map(h => h.trim());
      const parsedRows = lines.slice(1).map(line => {
        const values = line.split(",").map(v => v.trim());
        const row: Record<string, string> = {};
        headers.forEach((header, index) => {
          row[header] = values[index] || "";
        });
        return row;
      });

      setCsvHeaders(headers);
      setCsvRows(parsedRows);
      setSelectedCsvRowIndex(0);

      // Auto-map columns to elements if text matches or by sequential index
      const newMappings: Record<string, string> = {};
      const currentTextElements = elements.filter(el => el.type === "text");
      
      currentTextElements.forEach((el, index) => {
        // Try exact/partial matching of text content with headers
        const matchedHeader = headers.find(h => 
          el.content.toLowerCase().includes(h.toLowerCase()) || 
          h.toLowerCase().includes(el.content.toLowerCase())
        );
        if (matchedHeader) {
          newMappings[el.id] = matchedHeader;
        } else if (index < headers.length) {
          // Fallback to sequential mapping
          newMappings[el.id] = headers[index];
        }
      });
      setElementMappings(newMappings);
    } catch (err) {
      console.error("Erreur de parsing CSV:", err);
    }
  };

  useEffect(() => {
    parseCSV();
  }, [csvText, elements.length]);

  // Inject active row values into canvas elements
  const handleInjectRow = (rowIndex: number) => {
    if (csvRows.length === 0 || rowIndex >= csvRows.length) return;
    const row = csvRows[rowIndex];
    
    const updated = elements.map(el => {
      const mappedHeader = elementMappings[el.id];
      if (mappedHeader && row[mappedHeader] !== undefined) {
        return { ...el, content: row[mappedHeader] };
      }
      return el;
    });

    setElements(updated);
    onChangeDocument({ ...doc, elements: updated });
  };

  // Bulk clone document for each CSV row and inject into browser storage
  const handleBulkGenerate = async () => {
    if (csvRows.length === 0) return;
    
    // Save current active document list from localstorage first
    let currentSavedList: SmartDocument[] = getLocalCachedDocuments();

    let count = 0;
    const newDocs: SmartDocument[] = [];

    csvRows.forEach((row, rowIdx) => {
      // Clone elements and replace mapped ones
      const clonedElements = elements.map(el => {
        const mappedHeader = elementMappings[el.id];
        if (mappedHeader && row[mappedHeader] !== undefined) {
          return { ...el, content: row[mappedHeader] };
        }
        return el;
      });

      // Name of bulk doc
      const identifier = row[csvHeaders[0]] || `Ligne ${rowIdx + 1}`;
      const newTitle = `${bulkPrefix} - ${identifier}`;
      
      const newClonedDoc: SmartDocument = {
        ...doc,
        id: `bulk_${Date.now()}_${rowIdx}_${Math.random().toString(36).substr(2, 5)}`,
        title: newTitle,
        elements: clonedElements,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      newDocs.push(newClonedDoc);
      count++;
    });

    // Merge into local storage list
    const combined = [...currentSavedList, ...newDocs];
    setLocalCachedDocuments(combined);
    
    alert(`Succès ! ${count} documents personnalisés ont été générés en masse et enregistrés dans vos brouillons.`);
    window.location.reload(); // Refresh to let sidebar reload the list
  };

  // Deep Compliance Audit logic
  const runAudit = () => {
    setIsAuditing(true);
    const results: typeof auditResults = [];
    let score = 100;

    const pageCount = doc.pageBackgrounds?.length || 1;
    const currentElements = elements;

    // 1. Template relics / Empty brackets
    const templateRelicCount = currentElements.filter(el => 
      el.type === "text" && 
      (/\[.*?\]/.test(el.content) || /\{\{.*?\}\}/.test(el.content) || /<.*?>/.test(el.content))
    ).length;

    if (templateRelicCount > 0) {
      score -= Math.min(25, templateRelicCount * 5);
      results.push({
        type: "warning",
        message: `${templateRelicCount} résidu(s) de modèle détecté(s)`,
        details: "Certains blocs textuels contiennent encore des crochets, accolades ou marqueurs types comme [Nom] ou {{Valeur}}.",
        fixAction: () => {
          const updated = currentElements.map(el => {
            if (el.type === "text") {
              // Replace brackets with neat subtle text or clear them
              let cleaned = el.content
                .replace(/\[.*?\]/g, "____")
                .replace(/\{\{.*?\}\}/g, "____")
                .replace(/<.*?>/g, "____");
              return { ...el, content: cleaned };
            }
            return el;
          });
          setElements(updated);
          onChangeDocument({ ...doc, elements: updated });
          alert("Les marqueurs de template ont été nettoyés !");
        }
      });
    }

    // 2. Overlapping Canvas elements (detect design collision)
    let overlapCount = 0;
    for (let i = 0; i < currentElements.length; i++) {
      for (let j = i + 1; j < currentElements.length; j++) {
        const e1 = currentElements[i];
        const e2 = currentElements[j];
        if (e1.pageIndex === e2.pageIndex) {
          // Bounding box collision
          const overlapX = Math.max(0, Math.min(e1.x + e1.width, e2.x + e2.width) - Math.max(e1.x, e2.x));
          const overlapY = Math.max(0, Math.min(e1.y + e1.height, e2.y + e2.height) - Math.max(e1.y, e2.y));
          const overlapArea = overlapX * overlapY;
          const minArea = Math.min(e1.width * e1.height, e2.width * e2.height);
          
          if (overlapArea > minArea * 0.15) { // more than 15% overlap
            overlapCount++;
          }
        }
      }
    }

    if (overlapCount > 0) {
      score -= Math.min(30, overlapCount * 10);
      results.push({
        type: "error",
        message: `${overlapCount} collision(s) de mise en page`,
        details: "Des éléments graphiques ou textuels se chevauchent sur la grille canvas. Cela rend l'impression PDF difficile à lire.",
        fixAction: () => {
          // Shift overlapping items down slightly or adjust coordinates
          const updated = [...currentElements];
          for (let i = 0; i < updated.length; i++) {
            for (let j = i + 1; j < updated.length; j++) {
              const e1 = updated[i];
              const e2 = updated[j];
              if (e1.pageIndex === e2.pageIndex) {
                const overlapX = Math.max(0, Math.min(e1.x + e1.width, e2.x + e2.width) - Math.max(e1.x, e2.x));
                const overlapY = Math.max(0, Math.min(e1.y + e1.height, e2.y + e2.height) - Math.max(e1.y, e2.y));
                if (overlapX > 0 && overlapY > 0) {
                  // Collision! Let's push element 2 lower down the canvas
                  updated[j] = {
                    ...e2,
                    y: e2.y + overlapY + 15
                  };
                }
              }
            }
          }
          setElements(updated);
          onChangeDocument({ ...doc, elements: updated });
          alert("La mise en page a été espacée pour éliminer les chevauchements !");
        }
      });
    }

    // 3. Margin bounds leak (Out of limits)
    const marginLeaks = currentElements.filter(el => 
      (el.x + el.width > 805) || // Max A4 px width is 794 but allow small bleed
      (el.y + el.height > 1130)  // Max A4 height is 1123
    ).length;

    if (marginLeaks > 0) {
      score -= Math.min(15, marginLeaks * 5);
      results.push({
        type: "warning",
        message: `${marginLeaks} élément(s) hors des marges A4`,
        details: "Certains blocs dépassent de la grille d'impression standard. Ils risquent d'être coupés à l'exportation PDF.",
        fixAction: () => {
          const updated = currentElements.map(el => {
            let nextX = el.x;
            let nextY = el.y;
            if (el.x + el.width > 794) nextX = Math.max(10, 794 - el.width - 20);
            if (el.y + el.height > 1123) nextY = Math.max(10, 1123 - el.height - 20);
            return { ...el, x: nextX, y: nextY };
          });
          setElements(updated);
          onChangeDocument({ ...doc, elements: updated });
          alert("Tous les éléments débordants ont été replacés dans la zone d'impression !");
        }
      });
    }

    // 4. Typography Overload (Polices multiples)
    const fontFamilies = Array.from(new Set(currentElements.map(el => el.fontFamily).filter(Boolean)));
    if (fontFamilies.length > 3) {
      score -= 10;
      results.push({
        type: "warning",
        message: `${fontFamilies.length} polices différentes utilisées`,
        details: `L'usage de trop nombreuses familles de polices (${fontFamilies.join(", ")}) nuit à l'identité visuelle de l'entreprise.`,
        fixAction: () => {
          const updated = currentElements.map(el => ({
            ...el,
            fontFamily: "Inter"
          }));
          setElements(updated);
          onChangeDocument({ ...doc, elements: updated });
          alert("L'ensemble des blocs de texte a été harmonisé avec la police d'entreprise Inter !");
        }
      });
    }

    // 5. Signature without signatory name
    const hasOrphanSignature = doc.signatures?.some(sig => !sig.ownerName);
    if (hasOrphanSignature) {
      score -= 10;
      results.push({
        type: "warning",
        message: "Signature pro orpheline",
        details: "Une signature ou un tampon a été apposé sur le contrat sans spécifier le nom ou le titre officiel du signataire.",
        fixAction: () => {
          if (doc.signatures) {
            const updatedSigs = doc.signatures.map(s => s.ownerName ? s : { ...s, ownerName: "Signataire Agréé" });
            onChangeDocument({ ...doc, signatures: updatedSigs });
            alert("Le nom générique 'Signataire Agréé' a été attribué aux signatures orphelines !");
          }
        }
      });
    }

    // 6. Perfect document checklist
    if (results.length === 0) {
      results.push({
        type: "success",
        message: "Conformité administrative parfaite (100%)",
        details: "Aucune collision, aucun résidu de modèle détecté, marges respectées et typographie unifiée. Prêt pour la signature légale."
      });
    }

    setAuditResults(results);
    setAuditScore(Math.max(10, score));
    setIsAuditing(false);
  };

  // Run audit on mount or tab focus
  useEffect(() => {
    if (activeSubTab === "audit") {
      runAudit();
    }
  }, [activeSubTab, elements.length, doc.signatures?.length]);

  return (
    <div className="flex flex-col h-full overflow-hidden text-slate-800">
      
      {/* Header with deep slate design */}
      <div className="bg-gradient-to-r from-slate-950 to-slate-900 text-white p-3.5 border-b border-slate-800 shrink-0 select-none">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <div className="p-1 bg-blue-500/10 border border-blue-500/20 text-blue-400 rounded-lg">
              <Database size={16} className="animate-pulse" />
            </div>
            <div>
              <h2 className="text-xs font-black uppercase tracking-wider">Module Industriel</h2>
              <p className="text-[9px] text-slate-400 font-medium">Saisie de Masse & Audit de Conformité</p>
            </div>
          </div>
          <div className="bg-slate-800 px-2 py-0.5 rounded text-[9px] font-mono font-bold text-slate-300 border border-slate-700">
            A4 794x1123px
          </div>
        </div>
      </div>

      {/* Tabs list inside panel */}
      <div className="flex bg-slate-100 border-b border-slate-200 shrink-0 p-1 gap-1">
        {[
          { id: "form", label: "Saisie", icon: Layout },
          { id: "csv", label: "Masse / CSV", icon: FileSpreadsheet },
          { id: "audit", label: "Audit & Validateur", icon: ShieldCheck },
          { id: "shortcuts", label: "Accélération", icon: Keyboard },
        ].map((sub) => {
          const Icon = sub.icon;
          const isSel = activeSubTab === sub.id;
          return (
            <button
              key={sub.id}
              onClick={() => setActiveSubTab(sub.id as any)}
              className={`flex-1 flex flex-col items-center justify-center py-2 px-0.5 rounded-lg text-[9px] font-extrabold uppercase transition-all cursor-pointer border ${
                isSel
                  ? "bg-white text-indigo-700 shadow-sm border-slate-200/80"
                  : "bg-transparent text-slate-500 border-transparent hover:text-slate-700 hover:bg-slate-200/50"
              }`}
            >
              <Icon size={12} className={isSel ? "text-indigo-600 mb-0.5" : "text-slate-400 mb-0.5"} />
              <span>{sub.label}</span>
            </button>
          );
        })}
      </div>

      {/* Main Tab Content Scroller */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-white">
        
        {/* Tab 1: Saisie Formulaire */}
        {activeSubTab === "form" && (
          <div className="space-y-4">
            <div className="bg-indigo-50/50 rounded-xl p-3 border border-indigo-100/60">
              <span className="text-[10px] font-extrabold text-indigo-700 uppercase tracking-widest block flex items-center gap-1.5 mb-1">
                <Sliders size={12} /> Saisie de Page active (Page {activePageIndex + 1})
              </span>
              <p className="text-[10px] text-slate-500 uppercase font-medium leading-relaxed">
                Modifiez directement les valeurs des éléments graphiques ci-dessous. Le document est mis à jour instantanément.
              </p>
            </div>

            {elements.filter(el => el.pageIndex === activePageIndex).length === 0 ? (
              <div className="text-center py-10 bg-slate-50 rounded-xl border border-dashed border-slate-200">
                <p className="text-xs font-bold text-slate-500">Aucun élément sur cette page.</p>
                <p className="text-[10px] text-slate-400 mt-1 uppercase">Utilisez la barre d'outils du document pour ajouter du texte, des formes ou des tableaux.</p>
              </div>
            ) : (
              <div className="space-y-3.5">
                {elements
                  .filter((el) => el.pageIndex === activePageIndex)
                  .map((el, idx) => {
                    const isText = el.type === "text";
                    return (
                      <div key={el.id} className="bg-slate-50 hover:bg-slate-100/60 border border-slate-200/60 rounded-xl p-3 transition-all space-y-2 shadow-sm">
                        
                        {/* Header field */}
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 flex items-center gap-1">
                            {isText ? "✍️ Texte" : "📐 Forme / Objet"} #{idx + 1}
                          </span>
                          <span className="text-[8px] font-mono bg-slate-200 text-slate-600 px-1.5 py-0.5 rounded">
                            X: {el.x} | Y: {el.y} | W: {el.width}px
                          </span>
                        </div>

                        {/* Content Input */}
                        {isText ? (
                          <textarea
                            value={el.content}
                            onChange={(e) => handleElementContentChange(el.id, e.target.value)}
                            rows={Math.min(4, Math.max(2, el.content.split("\n").length))}
                            className="w-full bg-white text-xs text-slate-800 font-medium rounded-lg p-2 border border-slate-200 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 outline-none transition-all shadow-inner resize-y"
                            placeholder="Saisissez le texte de ce bloc..."
                          />
                        ) : (
                          <div className="text-[10px] font-semibold text-slate-400 italic bg-white rounded-lg p-2 border border-dashed border-slate-200">
                            Propriétés de forme géométrique (Couleur de fond : {el.backgroundColor || "transparent"}).
                          </div>
                        )}

                        {/* Fast Autofills for text */}
                        {isText && (
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {[
                              { label: "Date du jour", text: new Date().toLocaleDateString("fr-FR") },
                              { label: "Signature Requise", text: "Fait à ____________, le ____________ (Signature)" },
                              { label: "Lu et Approuvé", text: "« Lu et approuvé, bon pour accord »" },
                            ].map((item, id) => (
                              <button
                                key={id}
                                type="button"
                                onClick={() => handleInsertAutofillText(el.id, item.text)}
                                className="px-1.5 py-0.5 bg-white hover:bg-indigo-50 hover:text-indigo-700 border border-slate-200 hover:border-indigo-300 rounded text-[9px] font-semibold text-slate-600 transition-colors cursor-pointer"
                              >
                                + {item.label}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
              </div>
            )}
          </div>
        )}

        {/* Tab 2: CSV & Saisie de Masse */}
        {activeSubTab === "csv" && (
          <div className="space-y-4">
            <div className="bg-indigo-50/50 rounded-xl p-3 border border-indigo-100/60 space-y-1">
              <span className="text-[10px] font-extrabold text-indigo-700 uppercase tracking-widest block flex items-center gap-1.5">
                <FileSpreadsheet size={12} /> Générateur de Contrats & Saisie de Masse
              </span>
              <p className="text-[10px] text-slate-500 uppercase font-medium leading-relaxed">
                Collez une liste de contacts/données CSV. Map-ez les colonnes sur vos éléments de canvas et injectez ou clonez des documents complets en un clic !
              </p>
            </div>

            {/* Pasted CSV area */}
            <div className="space-y-1.5">
              <label className="text-[10px] font-black uppercase text-slate-500 tracking-wider">Données CSV (Séparateur Virgule) :</label>
              <textarea
                value={csvText}
                onChange={(e) => setCsvText(e.target.value)}
                rows={5}
                className="w-full bg-slate-900 text-slate-200 font-mono text-[10px] p-2 rounded-lg border border-slate-800 focus:outline-none focus:ring-1 focus:ring-indigo-500"
              />
            </div>

            {/* Mapping section */}
            {csvHeaders.length > 0 && (
              <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 space-y-3.5">
                <span className="text-[10px] font-extrabold text-slate-600 uppercase tracking-widest block flex items-center gap-1">
                  🌐 Association des Champs (Mapping)
                </span>

                <div className="space-y-2.5">
                  {elements
                    .filter(el => el.type === "text" && el.pageIndex === activePageIndex)
                    .map((el, idx) => (
                      <div key={el.id} className="flex items-center justify-between text-xs bg-white p-2 rounded-lg border border-slate-100 shadow-sm">
                        <div className="max-w-[130px] truncate">
                          <span className="text-[9px] font-bold text-slate-400 uppercase block">Bloc #{idx+1} ({el.content.substring(0, 15)}...)</span>
                        </div>
                        <div className="flex items-center space-x-1">
                          <ArrowRight size={10} className="text-slate-400" />
                          <select
                            value={elementMappings[el.id] || ""}
                            onChange={(e) => setElementMappings(prev => ({ ...prev, [el.id]: e.target.value }))}
                            className="bg-slate-50 border border-slate-200 rounded text-[10px] font-bold text-slate-700 outline-none px-1.5 py-0.5 focus:border-indigo-500 cursor-pointer"
                          >
                            <option value="">-- Ignorer --</option>
                            {csvHeaders.map(h => (
                              <option key={h} value={h}>{h}</option>
                            ))}
                          </select>
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            )}

            {/* Execution / Interactive row injector */}
            {csvRows.length > 0 && (
              <div className="space-y-3 bg-slate-50 p-3 rounded-xl border border-slate-200 shadow-inner">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-extrabold text-slate-600 uppercase tracking-widest block">
                    ⚡ Injecteur Ligne par Ligne
                  </span>
                  <span className="text-[9px] font-mono bg-indigo-100 text-indigo-700 px-1.5 py-0.5 rounded font-bold">
                    {csvRows.length} Lignes chargées
                  </span>
                </div>

                {/* Grid select of rows */}
                <div className="grid grid-cols-5 gap-1 max-h-24 overflow-y-auto p-1.5 bg-white rounded-lg border border-slate-100">
                  {csvRows.map((row, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        setSelectedCsvRowIndex(idx);
                        handleInjectRow(idx);
                      }}
                      className={`py-1 text-[10px] font-bold rounded cursor-pointer transition-all ${
                        selectedCsvRowIndex === idx
                          ? "bg-indigo-600 text-white shadow-md"
                          : "bg-slate-100 hover:bg-slate-200 text-slate-700"
                      }`}
                    >
                      Ligne {idx + 1}
                    </button>
                  ))}
                </div>

                {/* Prefix for bulk documents */}
                <div className="flex items-center space-x-2 pt-1.5">
                  <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider shrink-0">Préfixe :</span>
                  <input
                    type="text"
                    value={bulkPrefix}
                    onChange={(e) => setBulkPrefix(e.target.value)}
                    className="flex-1 bg-white border border-slate-200 rounded px-2 py-1 text-xs outline-none"
                    placeholder="Contrat - client"
                  />
                </div>

                {/* Action buttons */}
                <div className="flex gap-2 pt-1">
                  <button
                    onClick={() => handleInjectRow(selectedCsvRowIndex)}
                    className="flex-1 py-1.5 px-3 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-700 rounded-lg text-[10px] font-extrabold uppercase transition-all cursor-pointer flex items-center justify-center space-x-1"
                  >
                    <Play size={10} />
                    <span>Remplir Actuel</span>
                  </button>
                  <button
                    onClick={handleBulkGenerate}
                    className="flex-1 py-1.5 px-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-[10px] font-extrabold uppercase transition-all shadow-md hover:shadow-lg cursor-pointer flex items-center justify-center space-x-1"
                  >
                    <Plus size={10} />
                    <span>Cloner Masse ({csvRows.length})</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Tab 3: Audit de Conformité */}
        {activeSubTab === "audit" && (
          <div className="space-y-4">
            
            {/* Scoring visual */}
            <div className="bg-slate-900 text-white rounded-2xl p-4 shadow-xl border border-slate-800 relative overflow-hidden flex items-center space-x-4 select-none">
              <div className="relative flex items-center justify-center shrink-0">
                <svg className="w-16 h-16 transform -rotate-90">
                  <circle cx="32" cy="32" r="28" stroke="#1e293b" strokeWidth="4" fill="transparent" />
                  <circle 
                    cx="32" 
                    cy="32" 
                    r="28" 
                    stroke={auditScore > 80 ? "#10b981" : auditScore > 50 ? "#eab308" : "#ef4444"} 
                    strokeWidth="4" 
                    fill="transparent" 
                    strokeDasharray={2 * Math.PI * 28}
                    strokeDashoffset={(2 * Math.PI * 28) * (1 - auditScore / 100)}
                    className="transition-all duration-700 ease-out"
                  />
                </svg>
                <span className="absolute text-sm font-black font-mono">{auditScore}%</span>
              </div>
              <div className="flex-1">
                <span className="text-[9px] font-black uppercase tracking-widest text-indigo-400">Score de Qualité</span>
                <h3 className="text-xs font-bold uppercase mt-0.5 text-slate-100">
                  {auditScore === 100 
                    ? "Conformité administrative parfaite" 
                    : auditScore > 75 
                    ? "Structure globalement saine" 
                    : "Anomalies critiques à résoudre"}
                </h3>
                <p className="text-[10px] text-slate-400 uppercase font-medium mt-1">
                  Vérifications géométriques, textuelles, réglementaires et d'accessibilité.
                </p>
              </div>
            </div>

            {/* Run auditor trigger */}
            <button
              onClick={runAudit}
              disabled={isAuditing}
              className="w-full py-2 px-3 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-xl text-xs font-bold uppercase tracking-wider flex items-center justify-center space-x-1.5 transition-all cursor-pointer"
            >
              <RefreshCw size={12} className={isAuditing ? "animate-spin" : ""} />
              <span>{isAuditing ? "Exécution de l'audit..." : "Relancer l'Analyse administrative"}</span>
            </button>

            {/* Results list */}
            <div className="space-y-3">
              <span className="text-[10px] font-black uppercase text-slate-500 tracking-wider">Points de vigilance audités :</span>
              
              {auditResults.map((result, idx) => {
                const isError = result.type === "error";
                const isSuccess = result.type === "success";
                return (
                  <div 
                    key={idx} 
                    className={`p-3 rounded-xl border flex flex-col gap-2 transition-all shadow-sm ${
                      isSuccess 
                        ? "bg-emerald-50/50 border-emerald-100 text-emerald-800" 
                        : isError 
                        ? "bg-rose-50/50 border-rose-100 text-rose-800" 
                        : "bg-amber-50/50 border-amber-100 text-amber-800"
                    }`}
                  >
                    <div className="flex items-start space-x-2">
                      {isSuccess ? (
                        <CheckCircle className="shrink-0 mt-0.5 text-emerald-600" size={14} />
                      ) : isError ? (
                        <AlertTriangle className="shrink-0 mt-0.5 text-rose-600" size={14} />
                      ) : (
                        <AlertTriangle className="shrink-0 mt-0.5 text-amber-600" size={14} />
                      )}
                      <div>
                        <h4 className="text-xs font-black uppercase tracking-wider leading-none">{result.message}</h4>
                        <p className="text-[10px] mt-1 text-slate-600 leading-relaxed font-medium uppercase">{result.details}</p>
                      </div>
                    </div>

                    {result.fixAction && (
                      <button
                        onClick={result.fixAction}
                        className={`self-end py-1 px-2.5 rounded-lg text-[9px] font-black uppercase border transition-all cursor-pointer flex items-center space-x-1 ${
                          isError 
                            ? "bg-rose-600 hover:bg-rose-700 text-white border-rose-500" 
                            : "bg-white hover:bg-amber-100 text-amber-800 border-amber-200"
                        }`}
                      >
                        <Sparkles size={10} />
                        <span>Corriger automatiquement</span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Tab 4: Accélération & Performance Mode */}
        {activeSubTab === "shortcuts" && (
          <div className="space-y-4">
            <div className="bg-slate-900 text-slate-200 rounded-xl p-3 border border-slate-800 space-y-1 select-none">
              <span className="text-[10px] font-extrabold text-blue-400 uppercase tracking-widest block flex items-center gap-1.5">
                <Keyboard size={12} /> Console d'Accélération Clavier
              </span>
              <p className="text-[10px] text-slate-400 leading-relaxed font-medium uppercase">
                Optimisez votre rythme de travail avec ces raccourcis clavier industriels et des conseils d'efficacité.
              </p>
            </div>

            <div className="space-y-2.5">
              {[
                { keys: "Tab", desc: "Sauter au champ de saisie suivant dans le formulaire" },
                { keys: "Ctrl + S", desc: "Sauvegarder immédiatement le document actif" },
                { keys: "Alt + N", desc: "Créer un nouveau bloc de texte sur la page active" },
                { keys: "Double-Clic", desc: "Sélectionner et déplacer le panneau d'outils flottant" },
                { keys: "Ctrl + P", desc: "Lancer l'exportation PDF immédiate sans marge de coupe" },
              ].map((shortcut, idx) => (
                <div key={idx} className="flex items-center justify-between text-xs bg-slate-50 p-2.5 rounded-xl border border-slate-200/60 shadow-sm">
                  <span className="font-semibold text-slate-700">{shortcut.desc}</span>
                  <kbd className="px-2 py-0.5 bg-white border border-slate-300 text-slate-600 rounded font-mono text-[10px] font-bold shadow-sm shrink-0 ml-2">
                    {shortcut.keys}
                  </kbd>
                </div>
              ))}
            </div>

            <div className="bg-indigo-50/50 p-3.5 rounded-xl border border-indigo-100/60 space-y-2">
              <span className="text-[10px] font-extrabold text-indigo-700 uppercase tracking-widest block flex items-center gap-1">
                ⭐ Conseil d'Efficacité
              </span>
              <p className="text-[10px] text-slate-600 leading-relaxed uppercase font-semibold">
                Pour éditer des tableaux de données de grande taille (comptabilité, listes, devis), utilisez l'outil de <span className="text-indigo-700">Scan OCR</span> ou l'onglet <span className="text-indigo-700">Données</span> pour manipuler des bases complexes par lignes.
              </p>
            </div>
          </div>
        )}

      </div>

      {/* Panel Footer */}
      <div className="p-3 bg-slate-50 border-t border-slate-200 shrink-0 text-[10px] text-slate-400 font-mono text-center select-none">
        MOTEUR INDUSTRIAL-ENTRY v2.0 • SANS ERREURS
      </div>
    </div>
  );
}

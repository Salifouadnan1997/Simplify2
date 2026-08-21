import React, { useState, useRef, useEffect } from "react";
import { Table, Download, FilePlus, Loader2, Sparkles, AlertCircle, Upload, X, Calculator, Plus, Check, Sigma } from "lucide-react";
import { evaluateCell, exportTableToCSV, validateTableCell, idxToColStr, buildTotalOrAverageRow, evaluateTableCellDisplay } from "../utils/tableUtils";

interface TableExtractorPanelProps {
  documentContent: string;
  onInsertContent: (content: string) => void;
}

export default function TableExtractorPanel({ documentContent, onInsertContent }: TableExtractorPanelProps) {
  const [extractedData, setExtractedData] = useState<any[] | null>(null);
  const [headers, setHeaders] = useState<string[]>([]);
  const [rows, setRows] = useState<string[][]>([]);
  const [columnFormulas, setColumnFormulas] = useState<Record<number, string>>({});
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<{ name: string; data: string; type: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Sync extracted JSON array into headers and 2D rows
  useEffect(() => {
    if (!extractedData || extractedData.length === 0) {
      setHeaders([]);
      setRows([]);
      return;
    }
    const allKeys = new Set<string>();
    extractedData.forEach(row => {
      Object.keys(row).forEach(key => allKeys.add(key));
    });
    const parsedHeaders = Array.from(allKeys);
    setHeaders(parsedHeaders);

    const parsedRows = extractedData.map(row => {
      return parsedHeaders.map(h => (row[h] !== undefined && row[h] !== null ? String(row[h]) : ""));
    });
    setRows(parsedRows);
  }, [extractedData]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const validTypes = ["application/pdf", "image/jpeg", "image/png", "image/webp"];
    if (!validTypes.includes(file.type)) {
      setError("Format de fichier non supporté. Veuillez utiliser un PDF ou une image (JPEG, PNG).");
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setError("Le fichier est trop volumineux (max 5 MB).");
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      setSelectedFile({
        name: file.name,
        data: event.target?.result as string,
        type: file.type
      });
      setError(null);
    };
    reader.readAsDataURL(file);
    
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleExtract = async () => {
    if (!documentContent.trim() && !selectedFile) {
      setError("Veuillez fournir du texte dans le document ou importer un fichier à analyser.");
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      const payload: any = {};
      if (selectedFile) {
        payload.fileData = selectedFile.data;
        payload.mimeType = selectedFile.type;
      } else {
        payload.text = documentContent;
      }

      const response = await fetch("/api/gemini/extract-table", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });

      if (!response.ok) {
        throw new Error("Erreur lors de l'extraction des données.");
      }

      const { data } = await response.json();
      
      if (!data || data.length === 0) {
        setError("Aucune donnée structurée n'a pu être trouvée.");
        setExtractedData(null);
      } else {
        setExtractedData(data);
      }
    } catch (err: any) {
      console.error(err);
      setError(err.message || "Une erreur est survenue.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleCellChange = (rIdx: number, cIdx: number, val: string) => {
    const updated = [...rows];
    updated[rIdx] = [...updated[rIdx]];
    updated[rIdx][cIdx] = val;
    setRows(updated);
  };

  const handleAddTotalRow = (formulaType: "SOMME" | "MOYENNE" = "SOMME") => {
    if (headers.length === 0 || rows.length === 0) return;
    const { newRows } = buildTotalOrAverageRow(headers, rows, formulaType, false);
    setRows(newRows);
  };

  const handleAddTotalAllColsRow = () => {
    if (headers.length === 0 || rows.length === 0) return;
    const { newRows } = buildTotalOrAverageRow(headers, rows, "SOMME", true);
    setRows(newRows);
  };

  const applyColumnFormula = (colIndex: number, formulaType: "none" | "somme" | "moyenne" | "soustraction") => {
    setColumnFormulas(prev => ({ ...prev, [colIndex]: formulaType }));
    if (formulaType === "none") return;

    const colLetter = idxToColStr(colIndex);
    const updatedRows = [...rows];

    // Check if total row exists
    let totalRowIdx = updatedRows.findIndex(r => (r[0] || "").toLowerCase().includes("total") || (r[0] || "").toLowerCase().includes("moyenne"));
    
    if (totalRowIdx === -1) {
      // Append a total row
      const newRow = headers.map((_, cIdx) => cIdx === 0 ? "Total Général" : "");
      updatedRows.push(newRow);
      totalRowIdx = updatedRows.length - 1;
    }

    if (formulaType === "somme") {
      updatedRows[totalRowIdx][colIndex] = `=SOMME(${colLetter}1:${colLetter}${totalRowIdx})`;
    } else if (formulaType === "moyenne") {
      updatedRows[totalRowIdx][colIndex] = `=MOYENNE(${colLetter}1:${colLetter}${totalRowIdx})`;
    } else if (formulaType === "soustraction") {
      if (colIndex > 0) {
        const prevColLetter = idxToColStr(colIndex - 1);
        for (let r = 0; r < totalRowIdx; r++) {
          const rowNum = r + 1;
          updatedRows[r][colIndex] = `=${prevColLetter}${rowNum}-${colLetter}${rowNum}`;
        }
      }
    }
    setRows(updatedRows);
  };

  const handleDownloadCSV = () => {
    if (headers.length === 0 || rows.length === 0) return;
    exportTableToCSV(headers, rows, "donnees_extraites_tableau.csv");
  };

  const handleInsertMarkdown = () => {
    if (headers.length === 0 || rows.length === 0) return;
    
    let markdown = "\n\n| " + headers.join(" | ") + " |\n";
    markdown += "| " + headers.map(() => "---").join(" | ") + " |\n";
    
    for (const row of rows) {
      const evalRow = row.map(cell => cell.trim().startsWith("=") ? evaluateCell(cell, rows) : cell);
      markdown += "| " + evalRow.join(" | ") + " |\n";
    }
    
    onInsertContent(markdown + "\n");
  };

  return (
    <div className="h-full flex flex-col bg-slate-50 overflow-hidden">
      <div className="p-4 bg-white border-b border-slate-200 flex items-center space-x-2 shrink-0">
        <Table className="text-blue-600" size={20} />
        <h2 className="font-bold text-slate-800">Extraction & Calculs de Tableaux</h2>
      </div>

      <div className="p-4 flex-1 overflow-y-auto space-y-6">
        <div>
          <p className="text-sm text-slate-600 mb-4">
            Utilisez l'IA pour extraire automatiquement les tableaux de vos documents, puis appliquez des formules mathématiques (Somme, Moyenne, Soustraction) avec calcul en temps réel.
          </p>
          
          <div className="flex flex-col space-y-3 mb-4">
            <input 
              type="file" 
              ref={fileInputRef} 
              onChange={handleFileChange} 
              accept=".pdf,image/jpeg,image/png,image/webp" 
              className="hidden" 
            />
            {!selectedFile ? (
              <button
                onClick={() => fileInputRef.current?.click()}
                className="w-full flex justify-center items-center space-x-2 bg-white border-2 border-dashed border-slate-300 hover:border-blue-400 text-slate-600 p-3 rounded-md font-medium transition-colors cursor-pointer"
              >
                <Upload size={18} />
                <span>Importer un document à analyser (PDF, Image)</span>
              </button>
            ) : (
              <div className="w-full flex justify-between items-center bg-blue-50 border border-blue-200 text-blue-700 p-3 rounded-md">
                <div className="flex items-center space-x-2 overflow-hidden">
                  <FilePlus size={18} className="shrink-0" />
                  <span className="truncate text-sm font-medium">{selectedFile.name}</span>
                </div>
                <button 
                  onClick={() => setSelectedFile(null)}
                  className="p-1 hover:bg-blue-100 rounded-full shrink-0 cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>
            )}
            
            <button
              onClick={handleExtract}
              disabled={isLoading || (!documentContent.trim() && !selectedFile)}
              className="w-full flex justify-center items-center space-x-2 bg-blue-600 hover:bg-blue-700 text-white p-3 rounded-md font-medium transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
            >
              {isLoading ? (
                <>
                  <Loader2 size={18} className="animate-spin" />
                  <span>Analyse du document en cours...</span>
                </>
              ) : (
                <>
                  <Sparkles size={18} />
                  <span>Extraire les données sous forme de tableau</span>
                </>
              )}
            </button>
          </div>
          
          {error && (
            <div className="mt-2 p-3 bg-red-50 text-red-700 rounded-md text-sm flex items-start space-x-2 border border-red-200">
              <AlertCircle size={16} className="mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}
        </div>

        {rows.length > 0 && (
          <div className="space-y-4">
            <div className="flex flex-col space-y-2 sm:flex-row sm:space-y-0 sm:space-x-2">
              <button
                onClick={handleDownloadCSV}
                className="flex-1 flex justify-center items-center space-x-2 bg-green-700 hover:bg-green-800 text-white p-2.5 rounded-lg font-bold text-xs transition-all shadow-sm cursor-pointer"
              >
                <Download size={15} />
                <span>Exporter vers Excel (.CSV)</span>
              </button>
              <button
                onClick={handleInsertMarkdown}
                className="flex-1 flex justify-center items-center space-x-2 bg-slate-800 hover:bg-slate-900 text-white p-2.5 rounded-lg font-bold text-xs transition-all shadow-sm cursor-pointer"
              >
                <FilePlus size={15} />
                <span>Insérer dans le Document</span>
              </button>
            </div>

            {/* Quick Math Formula toolbar */}
            <div className="p-3 bg-indigo-50/80 border border-indigo-200 rounded-lg space-y-2">
              <div className="flex items-center justify-between text-xs font-bold text-indigo-900">
                <span className="flex items-center gap-1.5">
                  <Calculator size={16} className="text-indigo-600" />
                  Formules Automatiques & Totaux :
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => handleAddTotalRow("SOMME")}
                  className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-md transition-colors flex items-center gap-1 cursor-pointer shadow-2xs"
                >
                  <Sigma size={13} />
                  <span>+ Ligne Total (=SOMME)</span>
                </button>
                <button
                  onClick={handleAddTotalAllColsRow}
                  className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-md transition-colors flex items-center gap-1 cursor-pointer shadow-2xs"
                  title="Calculer la somme de toutes les colonnes"
                >
                  <Sigma size={13} />
                  <span>Somme des Colonnes (=SOMME)</span>
                </button>
                <button
                  onClick={() => handleAddTotalRow("MOYENNE")}
                  className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-md transition-colors flex items-center gap-1 cursor-pointer shadow-2xs"
                >
                  <Calculator size={13} />
                  <span>+ Ligne Moyenne (=MOYENNE)</span>
                </button>
              </div>
            </div>

            {/* Interactive Grid with Live Formulas & Visual Validation */}
            <div className="border border-slate-200 rounded-lg overflow-x-auto bg-white shadow-xs">
              <table className="min-w-full divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-100">
                  <tr>
                    <th className="px-2 py-2 text-center text-xs font-extrabold text-slate-500 uppercase tracking-wider w-10 border-r border-slate-200">
                      #
                    </th>
                    {headers.map((header, colIdx) => (
                      <th key={colIdx} className="px-3 py-2 text-left text-xs font-bold text-slate-700 uppercase tracking-wider border-r border-slate-200">
                        <div className="flex flex-col space-y-1">
                          <div className="flex items-center justify-between gap-1">
                            <span>{header}</span>
                            <span className="bg-indigo-100 text-indigo-800 text-[9px] px-1 rounded font-mono font-bold">
                              {idxToColStr(colIdx)}
                            </span>
                          </div>
                          {/* Column formula dropdown */}
                          <select
                            value={columnFormulas[colIdx] || "none"}
                            onChange={(e) => applyColumnFormula(colIdx, e.target.value as any)}
                            className="text-[10px] bg-white border border-slate-300 rounded px-1 py-0.5 text-slate-700 font-semibold outline-none cursor-pointer"
                          >
                            <option value="none">Formule: Aucune</option>
                            <option value="somme">∑ SOMME</option>
                            <option value="moyenne">x̄ MOYENNE</option>
                            <option value="soustraction">- SOUSTRACTION</option>
                          </select>
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-slate-200">
                  {rows.map((row, rIdx) => (
                    <tr key={rIdx} className="hover:bg-slate-50/70">
                      <td className="px-2 py-2 text-center text-xs font-mono font-bold text-slate-400 bg-slate-50 border-r border-slate-200 select-none">
                        {rIdx + 1}
                      </td>
                      {row.map((cell, cIdx) => {
                        const valRes = validateTableCell(cell, rIdx, cIdx, rows);
                        const isTotalCell = valRes.isTotal;

                        const cellBg = isTotalCell
                          ? (valRes.isValid ? "bg-emerald-50 text-emerald-950 border-l-2 border-l-emerald-500 font-bold" : "bg-amber-100 text-amber-950 border-l-2 border-l-amber-500 font-extrabold")
                          : "text-slate-700";

                        return (
                          <td key={cIdx} className={`px-2 py-1 whitespace-nowrap border-r border-slate-200 ${cellBg} transition-colors`}>
                            <div className="flex flex-col">
                              <input
                                type="text"
                                value={cell}
                                onChange={(e) => handleCellChange(rIdx, cIdx, e.target.value)}
                                className="w-full text-xs font-medium px-2 py-1 outline-none bg-transparent font-mono focus:bg-blue-50/50 rounded"
                                placeholder="-"
                              />
                              {cell.trim().startsWith("=") && (
                                <div className="text-[10px] font-mono font-bold text-indigo-700 bg-indigo-50 px-1.5 py-0.5 rounded flex items-center justify-between mt-0.5">
                                  <span className="text-[8px] text-indigo-500">Calcul:</span>
                                  <span>{evaluateCell(cell, rows)}</span>
                                </div>
                              )}
                              {isTotalCell && (
                                valRes.isValid ? (
                                  <div className="text-[9px] font-mono font-bold text-emerald-800 flex items-center gap-1 mt-0.5">
                                    <Check size={11} className="text-emerald-600" />
                                    <span>Total Validé ({valRes.cellVal})</span>
                                  </div>
                                ) : (
                                  <div className="text-[9px] font-mono font-extrabold text-amber-900 bg-amber-200/90 px-1 py-0.5 rounded flex items-center justify-between mt-0.5 border border-amber-300">
                                    <span>⚠️ Écart</span>
                                    <span>Attendu: {valRes.expectedSum}</span>
                                  </div>
                                )
                              )}
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

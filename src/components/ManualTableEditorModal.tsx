import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { X, Plus, Trash2, Save, FileSpreadsheet, Info, Check, CornerDownRight, Calculator, Sigma, Sparkles, HelpCircle, Download, AlertCircle } from "lucide-react";
import { evaluateCell, idxToColStr, validateTableCell, exportTableToCSV, buildTotalOrAverageRow, evaluateTableCellDisplay } from "../utils/tableUtils";

interface ManualTableEditorModalProps {
  initialContent: string;
  onClose: () => void;
  onSave: (newContent: string) => void;
}

export default function ManualTableEditorModal({
  initialContent,
  onClose,
  onSave
}: ManualTableEditorModalProps) {
  const { t } = useTranslation();
  let parsedData = {
    headers: ["A", "B", "C"],
    rows: [
      ["", "", ""],
      ["", "", ""],
      ["", "", ""]
    ],
    colWidths: [120, 120, 120],
    styles: {
      themeColor: "#4f46e5",
      headerBg: "#f1f5f9",
      textColor: "#1e293b",
      borderColor: "#e2e8f0"
    }
  };

  try {
    const parsed = JSON.parse(initialContent);
    if (parsed && parsed.headers && parsed.rows) {
      parsedData = parsed;
    }
  } catch (e) {
    console.error("Failed to parse initial table data:", e);
  }

  const [headers, setHeaders] = useState<string[]>([...parsedData.headers]);
  const [rows, setRows] = useState<string[][]>(parsedData.rows.map(r => [...r]));
  const [showFormulaHelp, setShowFormulaHelp] = useState(false);
  const [styles, setStyles] = useState(parsedData.styles || {
    themeColor: "#4f46e5",
    headerBg: "#f1f5f9",
    textColor: "#1e293b",
    borderColor: "#e2e8f0"
  });

  const handleHeaderChange = (idx: number, val: string) => {
    const updated = [...headers];
    updated[idx] = val;
    setHeaders(updated);
  };

  const handleCellChange = (rIdx: number, cIdx: number, val: string) => {
    const updated = rows.map((row, i) => {
      if (i === rIdx) {
        const newRow = [...row];
        newRow[cIdx] = val;
        return newRow;
      }
      return row;
    });
    setRows(updated);
  };

  const handleAddRow = () => {
    setRows([...rows, Array(headers.length).fill("")]);
  };

  const handleRemoveRow = (rIdx: number) => {
    if (rows.length <= 1) return;
    setRows(rows.filter((_, i) => i !== rIdx));
  };

  const handleAddCol = () => {
    const nextChar = String.fromCharCode(65 + headers.length);
    setHeaders([...headers, nextChar]);
    setRows(rows.map(row => [...row, ""]));
  };

  const handleRemoveCol = (cIdx: number) => {
    if (headers.length <= 1) return;
    setHeaders(headers.filter((_, i) => i !== cIdx));
    setRows(rows.map(row => row.filter((_, j) => j !== cIdx)));
  };

  // Quick Action: Add Total Row with =SOMME
  const handleAddTotalRow = () => {
    const { newRows } = buildTotalOrAverageRow(headers, rows, "SOMME", false);
    setRows(newRows);
  };

  // Quick Action: Calculate Sum for ALL 3 columns (including Col A, B, C)
  const handleAddTotalAllColsRow = () => {
    const { newRows } = buildTotalOrAverageRow(headers, rows, "SOMME", true);
    setRows(newRows);
  };

  // Quick Action: Auto-Multiply Quantity x Price (e.g., =B2*C2 in Col D)
  const handleAutoMultiplyRow = () => {
    if (headers.length < 3) return;
    const targetColIdx = headers.length - 1; // Last column
    const colB = idxToColStr(1); // Col B
    const colC = idxToColStr(2); // Col C

    const updated = rows.map((row, rIdx) => {
      const newRow = [...row];
      newRow[targetColIdx] = `=${colB}${rIdx + 1}*${colC}${rIdx + 1}`;
      return newRow;
    });
    setRows(updated);
  };

  // Quick Action: Add Average Row
  const handleAddAverageRow = () => {
    const { newRows } = buildTotalOrAverageRow(headers, rows, "MOYENNE");
    setRows(newRows);
  };

  const handleSave = () => {
    const updatedContent = {
      ...parsedData,
      headers,
      rows,
      colWidths: headers.map((_, i) => parsedData.colWidths?.[i] || 120),
      styles
    };
    onSave(JSON.stringify(updatedContent));
    onClose();
  };

  const changeTheme = (themeId: string) => {
    let newStyles = { ...styles };
    switch (themeId) {
      case "indigo":
        newStyles = { themeColor: "#4f46e5", headerBg: "#f1f5f9", textColor: "#1e293b", borderColor: "#e2e8f0" };
        break;
      case "emerald":
        newStyles = { themeColor: "#059669", headerBg: "#ecfdf5", textColor: "#065f46", borderColor: "#a7f3d0" };
        break;
      case "rose":
        newStyles = { themeColor: "#dc2626", headerBg: "#fef2f2", textColor: "#991b1b", borderColor: "#fecaca" };
        break;
      case "amber":
        newStyles = { themeColor: "#d97706", headerBg: "#fffbeb", textColor: "#78350f", borderColor: "#fef3c7" };
        break;
      case "blue":
        newStyles = { themeColor: "#2563eb", headerBg: "#eff6ff", textColor: "#1e40af", borderColor: "#bfdbfe" };
        break;
      case "dark":
        newStyles = { themeColor: "#1e293b", headerBg: "#f8fafc", textColor: "#0f172a", borderColor: "#cbd5e1" };
        break;
    }
    setStyles(newStyles);
  };

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 animate-fade-in">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl overflow-hidden flex flex-col h-[92vh] border border-slate-200">
        {/* Header */}
        <div className="p-4 md:p-5 border-b border-slate-100 flex items-center justify-between bg-slate-50">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-600 flex items-center justify-center text-white shadow-md shadow-indigo-500/20">
              <Calculator className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2">
                {t("manualTable.headerTitle")}
                <span className="text-[10px] bg-emerald-100 text-emerald-800 font-extrabold px-2 py-0.5 rounded-full uppercase tracking-wider">
                  {t("manualTable.excelBadge")}
                </span>
              </h2>
              <p className="text-xs text-slate-500">
                {t("manualTable.headerDescPrefix")}<code className="font-mono text-indigo-600 font-bold">=SOMME</code>, <code className="font-mono text-indigo-600 font-bold">=MOYENNE</code>, <code className="font-mono text-indigo-600 font-bold">=B2*C2</code>{t("manualTable.headerDescSuffix")}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Action & Formula Toolbar */}
        <div className="px-5 py-3 bg-indigo-50/60 border-b border-indigo-100/80 flex flex-wrap items-center justify-between gap-3 text-xs">
          {/* Automatic calculation helpers */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-extrabold text-indigo-900 flex items-center gap-1 mr-1">
              <Sigma className="w-4 h-4 text-indigo-600" /> {t("manualTable.quickCalcLabel")}
            </span>

            <button
              onClick={handleAddTotalRow}
              className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg transition-all shadow-sm flex items-center gap-1.5 cursor-pointer"
              title={t("manualTable.addTotalRowTitle")}
            >
              <Sigma className="w-3.5 h-3.5" />
              <span>{t("manualTable.addTotalRowBtn")}</span>
            </button>

            <button
              onClick={handleAddTotalAllColsRow}
              className="px-2.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-lg transition-all shadow-sm flex items-center gap-1.5 cursor-pointer"
              title={t("manualTable.sumAllColsTitle")}
            >
              <Sigma className="w-3.5 h-3.5" />
              <span>{t("manualTable.sumAllColsBtn")}</span>
            </button>

            <button
              onClick={handleAutoMultiplyRow}
              className="px-2.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-lg transition-all shadow-sm flex items-center gap-1.5 cursor-pointer"
              title={t("manualTable.autoMultiplyTitle")}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{t("manualTable.autoMultiplyBtn")}</span>
            </button>

            <button
              onClick={handleAddAverageRow}
              className="px-2.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-lg transition-all shadow-sm flex items-center gap-1.5 cursor-pointer"
              title={t("manualTable.addAvgRowTitle")}
            >
              <Calculator className="w-3.5 h-3.5" />
              <span>{t("manualTable.addAvgRowBtn")}</span>
            </button>

            <button
              onClick={() => setShowFormulaHelp(!showFormulaHelp)}
              className="px-2.5 py-1.5 bg-white hover:bg-indigo-100 text-indigo-800 font-bold rounded-lg border border-indigo-200 transition-colors flex items-center gap-1 cursor-pointer ml-1"
            >
              <HelpCircle className="w-3.5 h-3.5 text-indigo-600" />
              <span>{t("manualTable.formulaGuideBtn")}</span>
            </button>
          </div>

          {/* Quick theme colors select */}
          <div className="flex items-center space-x-2">
            <span className="font-bold text-slate-600 whitespace-nowrap">{t("manualTable.themeLabel")}</span>
            <div className="flex gap-1.5">
              {[
                { id: "indigo", bg: "bg-indigo-500", label: t("manualTable.themeIndigo") },
                { id: "emerald", bg: "bg-emerald-500", label: t("manualTable.themeEmerald") },
                { id: "rose", bg: "bg-rose-500", label: t("manualTable.themeRose") },
                { id: "amber", bg: "bg-amber-500", label: t("manualTable.themeAmber") },
                { id: "blue", bg: "bg-blue-500", label: t("manualTable.themeBlue") },
                { id: "dark", bg: "bg-slate-800", label: t("manualTable.themeDark") },
              ].map((theme) => (
                <button
                  key={theme.id}
                  onClick={() => changeTheme(theme.id)}
                  className={`w-5 h-5 rounded-full ${theme.bg} border border-white hover:scale-110 shadow-sm transition-transform cursor-pointer`}
                  title={theme.label}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Formula Guide Collapsible */}
        {showFormulaHelp && (
          <div className="px-6 py-4 bg-slate-900 text-white text-xs border-b border-slate-800 animate-fade-in">
            <div className="flex items-center justify-between mb-2">
              <span className="font-extrabold text-amber-400 flex items-center gap-1.5 uppercase text-[11px] tracking-wide">
                <Info className="w-4 h-4" /> {t("manualTable.guideHeading")}
              </span>
              <button onClick={() => setShowFormulaHelp(false)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-[11px] font-mono">
              <div className="bg-slate-800/80 p-2.5 rounded border border-slate-700">
                <span className="text-emerald-400 font-bold font-sans block mb-1">{t("manualTable.guideSumTitle")}</span>
                <div><code className="text-amber-300">=SOMME(B1:B5)</code> : {t("manualTable.guideSumRange")}</div>
                <div><code className="text-amber-300">=MOYENNE(B1:B5)</code> : {t("manualTable.guideAvgRange")}</div>
                <div><code className="text-amber-300">=SUM(B1; B3)</code> : {t("manualTable.guideSumCells")}</div>
              </div>

              <div className="bg-slate-800/80 p-2.5 rounded border border-slate-700">
                <span className="text-blue-400 font-bold font-sans block mb-1">{t("manualTable.guideOpsTitle")}</span>
                <div><code className="text-amber-300">=B2*C2</code> : {t("manualTable.guideMulRow")}</div>
                <div><code className="text-amber-300">=B2*1.20</code> : {t("manualTable.guideVat")}</div>
                <div><code className="text-amber-300">=B2+C2-D2</code> : {t("manualTable.guideAddSub")}</div>
              </div>

              <div className="bg-slate-800/80 p-2.5 rounded border border-slate-700">
                <span className="text-purple-400 font-bold font-sans block mb-1">{t("manualTable.guideStatsTitle")}</span>
                <div><code className="text-amber-300">=PRODUIT(B2:C2)</code> : {t("manualTable.guideProduct")}</div>
                <div><code className="text-amber-300">=MAX(B1:B5)</code> / <code className="text-amber-300">=MIN(B1:B5)</code></div>
                <div><code className="text-amber-300">=ARRONDI(SOMME(B1:B5); 2)</code></div>
              </div>
            </div>
          </div>
        )}

        {/* Content Sheet */}
        <div className="flex-1 overflow-auto p-6 bg-slate-50/70">
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden min-w-[700px]">
            <table className="w-full border-collapse">
              <thead>
                <tr style={{ backgroundColor: styles.headerBg }}>
                  <th className="border border-slate-200 p-2 text-slate-400 font-mono text-[10px] text-center w-12 bg-slate-50">
                    #
                  </th>
                  {headers.map((header, cIdx) => (
                    <th
                      key={cIdx}
                      className="border border-slate-200 p-1 text-xs font-bold relative group"
                      style={{ color: styles.textColor }}
                    >
                      <div className="flex items-center justify-between px-2">
                        <input
                          type="text"
                          value={header}
                          onChange={(e) => handleHeaderChange(cIdx, e.target.value)}
                          className="w-full bg-transparent text-center border-b border-transparent focus:border-blue-500 font-bold outline-none text-xs text-slate-800 px-1 py-1"
                        />
                        <button
                          onClick={() => handleRemoveCol(cIdx)}
                          className="text-slate-400 hover:text-red-500 p-0.5 rounded opacity-0 group-hover:opacity-100 transition-opacity ml-1"
                          title={t("manualTable.removeColTitle")}
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                      <span className="absolute -top-1 -right-1 bg-indigo-100 text-indigo-800 px-1 rounded text-[8px] font-bold">
                        {String.fromCharCode(65 + cIdx)}
                      </span>
                    </th>
                  ))}
                  <th className="border border-slate-200 p-2 w-12 text-center bg-slate-50">
                    <button
                      onClick={handleAddCol}
                      className="p-1.5 bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-600 rounded-lg transition-colors cursor-pointer"
                      title={t("manualTable.addColTitle")}
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, rIdx) => (
                  <tr key={rIdx} className="hover:bg-slate-50/50">
                    {/* Index column */}
                    <td className="border border-slate-200 p-2 text-slate-400 font-mono text-[10px] text-center bg-slate-50 font-bold relative group">
                      <span className="group-hover:hidden">{rIdx + 1}</span>
                      <button
                        onClick={() => handleRemoveRow(rIdx)}
                        className="hidden group-hover:inline-flex text-red-500 hover:bg-red-50 p-1 rounded transition-colors absolute inset-0 items-center justify-center cursor-pointer"
                        title={t("manualTable.removeRowTitle")}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                    {row.map((cell, cIdx) => {
                      const valRes = validateTableCell(cell, rIdx, cIdx, rows);
                      const isTotalCell = valRes.isTotal;
                      const cellBgClass = isTotalCell
                        ? valRes.isValid
                          ? "bg-emerald-50/80 border border-emerald-300"
                          : "bg-amber-100/90 border-2 border-amber-400"
                        : "border border-slate-200";

                      return (
                        <td key={cIdx} className={`p-1 relative ${cellBgClass} transition-colors`}>
                          <div className="flex flex-col">
                            <input
                              type="text"
                              value={cell}
                              onChange={(e) => handleCellChange(rIdx, cIdx, e.target.value)}
                              className="w-full text-xs text-slate-800 font-semibold px-2 py-1.5 outline-none rounded focus:bg-blue-50/50 focus:ring-1 focus:ring-blue-400 transition-all font-mono"
                              placeholder="-"
                            />
                            {cell.trim().startsWith("=") && !isTotalCell && (
                              <div className="flex items-center justify-between text-[9px] text-emerald-800 bg-emerald-50/90 px-1.5 py-0.5 rounded mt-1 border border-emerald-200/80 font-mono font-bold shadow-2xs">
                                <span className="flex items-center gap-0.5 text-[8px] text-emerald-600">
                                  <CornerDownRight className="w-2.5 h-2.5 shrink-0" />
                                  {t("manualTable.resultLabel")}
                                </span>
                                <span className="text-emerald-900 bg-emerald-100/90 px-1 rounded font-extrabold">
                                  {evaluateCell(cell, rows)}
                                </span>
                              </div>
                            )}

                            {isTotalCell && (
                              valRes.isValid ? (
                                <div className="flex items-center justify-between text-[9px] text-emerald-900 bg-emerald-100/90 px-1.5 py-1 rounded mt-1 border border-emerald-300 font-mono font-bold shadow-2xs">
                                  <span className="flex items-center gap-1 text-[8.5px] text-emerald-800">
                                    <Check className="w-3 h-3 text-emerald-700 shrink-0" />
                                    {t("manualTable.totalValidated")}
                                  </span>
                                  <span className="bg-emerald-200/90 text-emerald-950 px-1 rounded font-extrabold">
                                    {valRes.cellVal}
                                  </span>
                                </div>
                              ) : (
                                <div className="flex items-center justify-between text-[9px] text-amber-950 bg-amber-100 px-1.5 py-1 rounded mt-1 border border-amber-400 font-mono font-bold shadow-2xs">
                                  <span className="flex items-center gap-0.5 text-[8.5px] text-amber-900 font-bold">
                                    <AlertCircle className="w-3 h-3 text-amber-600 shrink-0" />
                                    {t("manualTable.discrepancy")}
                                  </span>
                                  <span className="bg-amber-200 text-amber-950 px-1 rounded font-extrabold" title={t("manualTable.expectedTitle", { val: valRes.expectedSum })}>
                                    {valRes.cellVal} ({t("manualTable.expectedShort", { val: valRes.expectedSum })})
                                  </span>
                                </div>
                              )
                            )}
                          </div>
                        </td>
                      );
                    })}
                    <td className="border border-slate-200 p-2 bg-slate-50/20" />
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={handleAddRow}
                className="flex items-center space-x-2 px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-lg text-xs font-bold transition-all shadow-md cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{t("manualTable.addRowBtn")}</span>
              </button>

              <button
                onClick={handleAddTotalRow}
                className="flex items-center space-x-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition-all shadow-md cursor-pointer"
              >
                <Sigma className="w-4 h-4" />
                <span>{t("manualTable.addTotalRowLargeBtn")}</span>
              </button>

              <button
                onClick={() => exportTableToCSV(headers, rows)}
                className="flex items-center space-x-2 px-4 py-2 bg-green-700 hover:bg-green-800 text-white rounded-lg text-xs font-bold transition-all shadow-md cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>{t("manualTable.exportCsvBtn")}</span>
              </button>
            </div>

            <div className="text-xs text-slate-500 font-semibold">
              {t("manualTable.dimensionsPrefix")} <span className="text-indigo-600 font-bold">{rows.length}</span> {t("manualTable.rowsWord")} × <span className="text-indigo-600 font-bold">{headers.length}</span> {t("manualTable.colsWord")}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 md:p-5 border-t border-slate-100 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
          <button
            onClick={() => exportTableToCSV(headers, rows)}
            className="px-4 py-2.5 text-xs font-bold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 rounded-lg transition-colors flex items-center space-x-2 cursor-pointer"
          >
            <Download className="w-4 h-4 text-emerald-600" />
            <span>{t("manualTable.exportExcelCsvFooterBtn")}</span>
          </button>

          <div className="flex items-center space-x-3">
            <button
              onClick={onClose}
              className="px-5 py-2.5 text-sm font-semibold text-slate-600 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
            >
              {t("manualTable.cancelBtn")}
            </button>
            <button
              onClick={handleSave}
              className="px-6 py-2.5 text-sm font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-all flex items-center space-x-2 shadow-lg shadow-indigo-500/20 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>{t("manualTable.saveBtn")}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

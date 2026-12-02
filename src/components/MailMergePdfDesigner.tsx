import React, { useRef, useState } from "react";
import {
  CORE_MAIL_MERGE_CHIPS,
  type MailMergeRecipient,
  type MailMergeSharedFields,
  type PdfMergeField,
  renderPdfFirstPageToDataUrl,
  resolveRecipientVariables,
} from "../utils/mailMergeEngine";

interface MailMergePdfDesignerProps {
  pdfBgDataUrl: string | null;
  pdfFileName: string;
  pdfWidthPx: number;
  pdfHeightPx: number;
  fields: PdfMergeField[];
  customColumns: string[];
  sampleRecipient: MailMergeRecipient | null;
  sharedFields: MailMergeSharedFields;
  onPdfLoaded: (payload: {
    bgDataUrl: string;
    fileName: string;
    widthPx: number;
    heightPx: number;
  }) => void;
  onChangeFields: (fields: PdfMergeField[]) => void;
  onNotify: (type: "success" | "error", message: string) => void;
}

const COLOR_SWATCHES = [
  "#0F172A",
  "#1E3A8A",
  "#065F46",
  "#7C2D12",
  "#991B1B",
  "#4C1D95",
  "#B45309",
  "#FFFFFF",
];

export default function MailMergePdfDesigner({
  pdfBgDataUrl,
  pdfFileName,
  pdfWidthPx,
  pdfHeightPx,
  fields,
  customColumns,
  sampleRecipient,
  sharedFields,
  onPdfLoaded,
  onChangeFields,
  onNotify,
}: MailMergePdfDesignerProps) {
  const pdfInputRef = useRef<HTMLInputElement | null>(null);
  const canvasBoxRef = useRef<HTMLDivElement | null>(null);
  const [isLoadingPdf, setIsLoadingPdf] = useState(false);
  const [selectedFieldId, setSelectedFieldId] = useState<string>(fields[0]?.id || "");
  const [draggingId, setDraggingId] = useState<string | null>(null);

  const selectedField = fields.find((f) => f.id === selectedFieldId) || fields[0] || null;

  const sampleVars = sampleRecipient
    ? resolveRecipientVariables(sampleRecipient, sharedFields, 0)
    : null;

  const resolvePreviewText = (template: string): string => {
    if (!sampleVars) return template;
    let out = template.replace(
      /\{\{\s*designation\s*\}\}\s+\{\{\s*nom_complet\s*\}\}/gi,
      sampleVars.identite_complete
    );
    out = out.replace(/\{\{\s*([a-zA-Z0-9_À-ÿ -]+)\s*\}\}/g, (_m, rawKey) => {
      const k = String(rawKey || "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "");
      return k in sampleVars ? sampleVars[k] : "";
    });
    return out || template;
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".pdf") && file.type !== "application/pdf") {
      onNotify("error", "Veuillez sélectionner un fichier PDF (.pdf).");
      return;
    }
    setIsLoadingPdf(true);
    try {
      const rendered = await renderPdfFirstPageToDataUrl(file);
      onPdfLoaded({
        bgDataUrl: rendered.bgDataUrl,
        fileName: file.name,
        widthPx: rendered.widthPx,
        heightPx: rendered.heightPx,
      });
      onNotify(
        "success",
        `Modèle PDF « ${file.name} » importé (${rendered.widthPx}×${rendered.heightPx}px). Déplacez les champs où vous le souhaitez.`
      );
    } catch (err: any) {
      onNotify("error", err?.message || "Impossible de charger ce fichier PDF.");
    } finally {
      setIsLoadingPdf(false);
    }
  };

  const updateField = (id: string, patch: Partial<PdfMergeField>) => {
    onChangeFields(fields.map((f) => (f.id === id ? { ...f, ...patch } : f)));
  };

  const addField = (label: string, template: string) => {
    const created: PdfMergeField = {
      id: `pdf_f_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      label,
      template,
      xPercent: 50,
      yPercent: 55,
      fontSizePx: 22,
      color: "#0F172A",
      bold: true,
      italic: false,
      align: "center",
      fontFamily: "'Plus Jakarta Sans', sans-serif",
    };
    onChangeFields([...fields, created]);
    setSelectedFieldId(created.id);
  };

  const removeField = (id: string) => {
    const next = fields.filter((f) => f.id !== id);
    onChangeFields(next);
    if (selectedFieldId === id) {
      setSelectedFieldId(next[0]?.id || "");
    }
  };

  const handlePointerMoveOnCanvas = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingId || !canvasBoxRef.current) return;
    const rect = canvasBoxRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const xPct = Math.max(2, Math.min(98, Math.round(((e.clientX - rect.left) / rect.width) * 1000) / 10));
    const yPct = Math.max(2, Math.min(98, Math.round(((e.clientY - rect.top) / rect.height) * 1000) / 10));
    updateField(draggingId, { xPercent: xPct, yPercent: yPct });
  };

  const handlePointerUpCanvas = () => {
    if (draggingId) setDraggingId(null);
  };

  const previewScale = Math.min(580 / Math.max(1, pdfWidthPx), 420 / Math.max(1, pdfHeightPx), 0.56);

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4 shadow-2xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
            📕 Importer votre propre modèle PDF
          </h3>
          <p className="text-xs text-slate-500">
            Importez votre certificat, diplôme ou attestation PDF puis positionnez les champs automatiques par glisser-déposer.
          </p>
        </div>
        <div>
          <input
            ref={pdfInputRef}
            type="file"
            accept=".pdf,application/pdf"
            onChange={handleFileChange}
            className="hidden"
          />
          <button
            type="button"
            disabled={isLoadingPdf}
            onClick={() => pdfInputRef.current?.click()}
            className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-extrabold shadow-sm cursor-pointer flex items-center gap-1.5"
          >
            <span>{isLoadingPdf ? "⏳" : "📤"}</span>
            <span>
              {isLoadingPdf
                ? "Chargement du PDF..."
                : pdfBgDataUrl
                  ? "Changer le fichier PDF"
                  : "Choisir un fichier PDF"}
            </span>
          </button>
        </div>
      </div>

      {!pdfBgDataUrl ? (
        <button
          type="button"
          disabled={isLoadingPdf}
          onClick={() => pdfInputRef.current?.click()}
          className="w-full py-12 px-4 rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 hover:bg-blue-50/40 hover:border-blue-400 transition-all cursor-pointer flex flex-col items-center justify-center gap-2 text-center"
        >
          <span className="text-4xl">📕</span>
          <span className="text-sm font-extrabold text-slate-800 dark:text-slate-100">
            Cliquez ici pour importer votre modèle PDF
          </span>
          <span className="text-xs text-slate-500 max-w-md">
            Le fond de votre PDF est conservé à l'identique (paysage ou portrait) et chaque candidat recevra son document pré-rempli automatiquement.
          </span>
        </button>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Interactive Drag & Drop Canvas */}
          <div className="lg:col-span-7 space-y-2">
            <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
              <span>📄 {pdfFileName}</span>
              <span>✋ Glissez les textes directement sur le PDF</span>
            </div>

            <div className="w-full bg-slate-100 dark:bg-slate-950 rounded-2xl p-3 flex items-center justify-center overflow-hidden select-none">
              <div
                ref={canvasBoxRef}
                onPointerMove={handlePointerMoveOnCanvas}
                onPointerUp={handlePointerUpCanvas}
                onPointerLeave={handlePointerUpCanvas}
                style={{
                  width: `${Math.round(pdfWidthPx * previewScale)}px`,
                  height: `${Math.round(pdfHeightPx * previewScale)}px`,
                  maxWidth: "100%",
                  touchAction: "none",
                }}
                className="relative bg-white shadow-lg rounded-lg overflow-hidden border border-slate-300 shrink-0"
              >
                <img
                  src={pdfBgDataUrl}
                  alt="Aperçu modèle PDF"
                  draggable={false}
                  className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none"
                />

                {fields.map((field) => {
                  const isSelected = selectedField?.id === field.id;
                  const transformX =
                    field.align === "center" ? "-50%" : field.align === "right" ? "-100%" : "0%";
                  return (
                    <div
                      key={field.id}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        setSelectedFieldId(field.id);
                        setDraggingId(field.id);
                      }}
                      style={{
                        position: "absolute",
                        left: `${field.xPercent}%`,
                        top: `${field.yPercent}%`,
                        transform: `translate(${transformX}, -50%)`,
                        fontSize: `${Math.max(8, Math.round(field.fontSizePx * previewScale))}px`,
                        color: field.color,
                        fontWeight: field.bold ? 800 : 500,
                        fontStyle: field.italic ? "italic" : "normal",
                        fontFamily: field.fontFamily || "'Plus Jakarta Sans', sans-serif",
                        textAlign: field.align,
                        whiteSpace: "nowrap",
                        cursor: draggingId === field.id ? "grabbing" : "grab",
                        zIndex: isSelected ? 20 : 12,
                      }}
                      className={`px-1.5 py-0.5 rounded transition-shadow ${
                        isSelected
                          ? "ring-2 ring-blue-600 bg-blue-50/40 shadow-sm"
                          : "hover:ring-1 hover:ring-blue-400"
                      }`}
                    >
                      {resolvePreviewText(field.template)}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Field Inspector & Controls */}
          <div className="lg:col-span-5 space-y-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-2xl p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-slate-800 dark:text-slate-100">
                🎯 Champs sur le PDF ({fields.length})
              </span>
              <button
                type="button"
                onClick={() => addField("Nouveau champ", "{{mention}}")}
                className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-extrabold cursor-pointer"
              >
                ➕ Champ
              </button>
            </div>

            {/* Field selector pills */}
            <div className="flex flex-wrap gap-1.5">
              {fields.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setSelectedFieldId(f.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer transition-all ${
                    selectedField?.id === f.id
                      ? "bg-slate-900 text-white border-slate-900"
                      : "bg-white text-slate-700 border-slate-200 hover:border-blue-300"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {selectedField ? (
              <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-700">
                <div className="flex items-center justify-between gap-2">
                  <input
                    type="text"
                    value={selectedField.label}
                    onChange={(e) => updateField(selectedField.id, { label: e.target.value })}
                    className="flex-1 px-2.5 py-1.5 text-xs font-bold rounded-lg border border-slate-300 bg-white text-slate-900"
                    placeholder="Libellé du champ"
                  />
                  <button
                    type="button"
                    onClick={() => removeField(selectedField.id)}
                    className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold cursor-pointer"
                    title="Supprimer ce champ"
                  >
                    🗑️
                  </button>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Texte / Variable à afficher
                  </label>
                  <input
                    type="text"
                    value={selectedField.template}
                    onChange={(e) => updateField(selectedField.id, { template: e.target.value })}
                    className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 bg-white text-slate-900"
                  />
                  <div className="flex flex-wrap gap-1 mt-1.5">
                    {[
                      ...CORE_MAIL_MERGE_CHIPS.slice(0, 8),
                      ...customColumns.map((c) => ({ token: `{{${c}}}`, label: c, example: c })),
                    ].map((chip) => (
                      <button
                        key={chip.token}
                        type="button"
                        onClick={() =>
                          updateField(selectedField.id, {
                            template: `${selectedField.template ? `${selectedField.template} ` : ""}${chip.token}`,
                          })
                        }
                        className="px-1.5 py-0.5 rounded bg-indigo-50 hover:bg-indigo-100 text-indigo-800 text-[10px] font-bold cursor-pointer"
                      >
                        + {chip.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                      Position X ({selectedField.xPercent}%)
                    </label>
                    <input
                      type="range"
                      min={2}
                      max={98}
                      step={0.5}
                      value={selectedField.xPercent}
                      onChange={(e) =>
                        updateField(selectedField.id, { xPercent: Number(e.target.value) })
                      }
                      className="w-full accent-blue-600"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                      Position Y ({selectedField.yPercent}%)
                    </label>
                    <input
                      type="range"
                      min={2}
                      max={98}
                      step={0.5}
                      value={selectedField.yPercent}
                      onChange={(e) =>
                        updateField(selectedField.id, { yPercent: Number(e.target.value) })
                      }
                      className="w-full accent-blue-600"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 items-center">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                      Taille ({selectedField.fontSizePx} px)
                    </label>
                    <input
                      type="range"
                      min={10}
                      max={64}
                      value={selectedField.fontSizePx}
                      onChange={(e) =>
                        updateField(selectedField.id, { fontSizePx: Number(e.target.value) })
                      }
                      className="w-full accent-blue-600"
                    />
                  </div>
                  <div className="flex items-center gap-1 pt-3">
                    <button
                      type="button"
                      onClick={() => updateField(selectedField.id, { bold: !selectedField.bold })}
                      className={`px-2 py-1 rounded text-xs font-black border cursor-pointer ${
                        selectedField.bold
                          ? "bg-slate-900 text-white border-slate-900"
                          : "bg-white text-slate-700 border-slate-200"
                      }`}
                    >
                      B
                    </button>
                    <button
                      type="button"
                      onClick={() => updateField(selectedField.id, { italic: !selectedField.italic })}
                      className={`px-2 py-1 rounded text-xs italic font-bold border cursor-pointer ${
                        selectedField.italic
                          ? "bg-slate-900 text-white border-slate-900"
                          : "bg-white text-slate-700 border-slate-200"
                      }`}
                    >
                      I
                    </button>
                    {(["left", "center", "right"] as const).map((al) => (
                      <button
                        key={al}
                        type="button"
                        onClick={() => updateField(selectedField.id, { align: al })}
                        className={`px-2 py-1 rounded text-[10px] font-bold border cursor-pointer ${
                          selectedField.align === al
                            ? "bg-blue-600 text-white border-blue-600"
                            : "bg-white text-slate-700 border-slate-200"
                        }`}
                      >
                        {al === "left" ? "⬅️" : al === "center" ? "↔️" : "➡️"}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[10px] font-bold text-slate-600 mr-1">Couleur :</span>
                  {COLOR_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => updateField(selectedField.id, { color: hex })}
                      style={{ backgroundColor: hex }}
                      className={`w-5 h-5 rounded-full border border-slate-300 cursor-pointer ${
                        selectedField.color.toLowerCase() === hex.toLowerCase()
                          ? "ring-2 ring-offset-1 ring-blue-600 scale-110"
                          : ""
                      }`}
                    />
                  ))}
                  <input
                    type="color"
                    value={selectedField.color}
                    onChange={(e) => updateField(selectedField.id, { color: e.target.value })}
                    className="w-6 h-6 rounded cursor-pointer border-0 bg-transparent"
                  />
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500 text-center py-4">
                Ajoutez un champ pour placer du texte dynamique sur votre PDF.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

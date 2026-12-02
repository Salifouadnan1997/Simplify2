import React, { useState, useRef } from "react";
import { Upload, FileImage, ShieldAlert, CheckCircle2, Sparkles, Plus, Copy, ListFilter, RefreshCw, Zap } from "lucide-react";
import { useTranslation } from "react-i18next";
import { DetectedField } from "../types";
import { checkQuota, incrementUsage } from "../lib/quotaService";
import { performLocalOcr } from "../utils/localOcr";
import { compressAnyImportedAssetInBackground } from "../utils/documentCompressionEngine";

interface OcrPanelProps {
  onInsertText: (text: string) => void;
  onSetTitle: (title: string) => void;
}

export default function OcrPanel({ onInsertText, onSetTitle }: OcrPanelProps) {
  const { t, i18n } = useTranslation();
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [loadingStatus, setLoadingStatus] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [extractedText, setExtractedText] = useState<string | null>(null);
  const [detectedFields, setDetectedFields] = useState<DetectedField[]>([]);
  const [docType, setDocType] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Drag and drop event handlers
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const files = e.dataTransfer.files;
    if (files && files.length > 0) {
      processFile(files[0]);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      processFile(files[0]);
    }
  };

  const triggerFileInput = () => {
    fileInputRef.current?.click();
  };

  // Convert uploaded image to base64 and set preview
  const processFile = async (file: File) => {
    if (!file.type.startsWith("image/")) {
      setError("Seuls les formats d'image (PNG, JPG, JPEG, WEBP) sont autorisés pour la numérisation OCR.");
      return;
    }

    setError(null);
    const compressed = await compressAnyImportedAssetInBackground(file, "ocr_panel").catch(() => null);
    const workingFile = compressed?.optimizedFile || file;
    const reader = new FileReader();
    reader.onload = () => {
      setImagePreview(reader.result as string);
    };
    reader.onerror = () => {
      setError("Erreur lors de la lecture de l'image.");
    };
    reader.readAsDataURL(workingFile);
  };

  // Local 100% In-Browser OCR (No API, zero quota used)
  const handleLocalOcr = async () => {
    if (!imagePreview) return;

    setIsLoading(true);
    setError(null);
    setLoadingStatus("Initialisation OCR local...");

    try {
      const result = await performLocalOcr(imagePreview, {
        language: i18n.language === "ar" ? "ara+eng" : i18n.language === "es" ? "spa+eng" : i18n.language === "pt" ? "por+eng" : "fra+eng",
        onProgress: (pct, msg) => setLoadingStatus(`${msg}`)
      });

      setExtractedText(result.text);
      setDocType("Texte Local Reconnu");
      setDetectedFields([]);
    } catch (err: any) {
      console.error(err);
      setError(err.message || "Erreur lors de l'OCR local. Vous pouvez essayer l'analyse IA.");
    } finally {
      setIsLoading(false);
      setLoadingStatus("");
    }
  };

  // Trigger OCR API via Express server (AI Vision + Form fields)
  const handleScanImage = async () => {
    if (!imagePreview) return;

    const quota = await checkQuota('ocr');
    if (!quota.allowed) {
      window.dispatchEvent(new CustomEvent('upgradeRequested'));
      return;
    }

    setIsLoading(true);
    setError(null);
    setLoadingStatus("Analyse experte IA par Gemini Vision...");

    try {
      const response = await fetch("/api/gemini/ocr", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          image: imagePreview,
          mimeType: "image/png",
        }),
      });

      if (!response.ok) {
        setLoadingStatus("Passage automatique à l'OCR local...");
        const localRes = await performLocalOcr(imagePreview, {
          language: i18n.language === "ar" ? "ara+eng" : i18n.language === "es" ? "spa+eng" : i18n.language === "pt" ? "por+eng" : "fra+eng",
          onProgress: (_pct, msg) => setLoadingStatus(`${msg}`)
        });
        setExtractedText(localRes.text);
        setDocType("Texte Reconnu");
        setDetectedFields([]);
        return;
      }

      const result = await response.json();
      if (result.fallbackLocal || !result.text) {
        setLoadingStatus("Passage automatique à l'OCR local...");
        const localRes = await performLocalOcr(imagePreview, {
          language: i18n.language === "ar" ? "ara+eng" : i18n.language === "es" ? "spa+eng" : i18n.language === "pt" ? "por+eng" : "fra+eng",
          onProgress: (_pct, msg) => setLoadingStatus(`${msg}`)
        });
        setExtractedText(localRes.text);
        setDocType("Texte Reconnu");
        setDetectedFields([]);
        return;
      }

      await incrementUsage('ocr');
      setExtractedText(result.text);
      setDocType(result.documentType);
      setDetectedFields(result.detectedFields || []);

      // Auto propose setting the document title to the first field or docType
      if (result.documentType) {
        const titleField = (result.detectedFields || []).find((f: any) => f.name.toLowerCase().includes("titre") || f.name.toLowerCase().includes("sujet"));
        if (titleField && titleField.value) {
          onSetTitle(`${result.documentType} - ${titleField.value}`);
        } else {
          onSetTitle(`${result.documentType} Numérisé`);
        }
      }
    } catch (err: any) {
      try {
        const localRes = await performLocalOcr(imagePreview, {
          language: i18n.language === "ar" ? "ara+eng" : i18n.language === "es" ? "spa+eng" : i18n.language === "pt" ? "por+eng" : "fra+eng",
          onProgress: (_pct, msg) => setLoadingStatus(`${msg}`)
        });
        setExtractedText(localRes.text);
        setDocType("Texte Reconnu");
        setDetectedFields([]);
      } catch (fallbackErr: any) {
        console.error(fallbackErr);
        setError(fallbackErr.message || "Impossible de numériser le document.");
      }
    } finally {
      setIsLoading(false);
      setLoadingStatus("");
    }
  };

  const handleInsertAllText = () => {
    if (extractedText) {
      onInsertText(extractedText);
    }
  };

  const handleInsertField = (field: DetectedField) => {
    onInsertText(`\n**${field.name}** : ${field.value}\n`);
  };

  const handleReset = () => {
    setImagePreview(null);
    setExtractedText(null);
    setDetectedFields([]);
    setDocType(null);
    setError(null);
  };

  return (
    <div className="space-y-6">
      {/* Intro info */}
      <div>
        <h3 className="text-sm font-bold text-slate-950 uppercase tracking-tight flex items-center">
          <Sparkles className="mr-2 text-blue-600" size={16} />
          Numérisation & Saisie OCR
        </h3>
        <p className="text-[10px] text-slate-500 mt-1 uppercase tracking-wide">
          Choisissez l'OCR local instantané (100% dans le navigateur, gratuit et illimité) ou l'analyse experte par IA.
        </p>
      </div>

      {!imagePreview ? (
        // File upload drag & drop area
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          onClick={triggerFileInput}
          className={`border-2 border-dashed rounded-sm p-8 flex flex-col items-center justify-center text-center cursor-pointer transition-all ${
            isDragging
              ? "border-blue-500 bg-blue-50/50 scale-[0.99]"
              : "border-slate-300 hover:border-blue-400 hover:bg-slate-50/50"
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleFileChange}
            className="hidden"
          />
          <div className="p-3 bg-blue-50 text-blue-600 rounded-sm mb-4 group-hover:scale-105 transition-transform">
            <Upload size={24} />
          </div>
          <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
            Déposez votre capture ou image ici
          </span>
          <span className="text-[10px] text-slate-400 mt-1 max-w-[240px]">
            Formats PNG, JPG ou JPEG. Cliquez pour parcourir vos dossiers locaux.
          </span>
        </div>
      ) : (
        // Image preview and actions
        <div className="space-y-4">
          <div className="relative border border-slate-250 bg-slate-50 rounded-sm overflow-hidden group">
            <img
              src={imagePreview}
              alt="Aperçu document importé"
              className="max-h-[220px] w-full object-contain mx-auto"
            />
            {!extractedText && !isLoading && (
              <div className="absolute inset-0 bg-slate-900/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                <button
                  onClick={handleReset}
                  className="px-3 py-1.5 bg-white text-slate-800 rounded-sm text-[10px] font-bold uppercase tracking-wider shadow-md hover:bg-slate-100 cursor-pointer"
                >
                  Remplacer l'image
                </button>
              </div>
            )}
          </div>

          {!extractedText && !isLoading && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleLocalOcr}
                className="py-2.5 px-3 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white rounded-sm text-xs font-bold uppercase tracking-wider flex items-center justify-center space-x-1.5 shadow-sm transition-all border-b border-emerald-800 cursor-pointer"
              >
                <Zap size={14} />
                <span>OCR Local (Gratuit & Rapide)</span>
              </button>

              <button
                type="button"
                onClick={handleScanImage}
                className="py-2.5 px-3 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white rounded-sm text-xs font-bold uppercase tracking-wider flex items-center justify-center space-x-1.5 shadow-sm transition-all border-b border-blue-800 cursor-pointer"
              >
                <Sparkles size={14} />
                <span>Analyse IA (Champs & Structure)</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Loading Overlay State */}
      {isLoading && (
        <div className="flex flex-col items-center justify-center py-12 space-y-4 border border-slate-200 bg-slate-50/80 rounded-sm">
          <RefreshCw className="text-blue-600 animate-spin" size={28} />
          <div className="text-center px-4">
            <p className="text-xs font-bold text-slate-800 uppercase tracking-wider">
              {loadingStatus || "Traitement en cours..."}
            </p>
            <p className="text-[10px] text-slate-400 mt-1 font-mono uppercase">
              Extraction des caractères et structuration directe sur votre document.
            </p>
          </div>
        </div>
      )}

      {/* Error messaging */}
      {error && (
        <div className="flex items-start p-3 bg-red-50 border border-red-200 text-red-800 rounded-sm text-xs space-x-2">
          <ShieldAlert className="shrink-0 mt-0.5" size={14} />
          <span>{error}</span>
        </div>
      )}

      {/* OCR Outputs & Fields Drawer */}
      {extractedText && (
        <div className="space-y-4 animate-fadeIn">
          {/* Document Type badge */}
          {docType && (
            <div className="flex items-center space-x-1.5">
              <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Type détecté :</span>
              <span className="px-2.5 py-0.5 bg-blue-50 text-blue-700 text-[10px] font-bold rounded-sm border border-blue-200 uppercase tracking-wider">
                {docType}
              </span>
            </div>
          )}

          {/* Extracted Fields */}
          {detectedFields.length > 0 && (
            <div className="space-y-2 border border-slate-200 rounded-sm p-4 bg-slate-50/50">
              <span className="text-[10px] font-bold text-slate-600 uppercase tracking-wider flex items-center">
                <ListFilter className="mr-1.5" size={12} /> Données de formulaire extraites
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                {detectedFields.map((field, idx) => (
                  <div
                    key={idx}
                    onClick={() => handleInsertField(field)}
                    className="flex flex-col p-2 bg-white border border-slate-150 rounded-sm text-left cursor-pointer hover:border-blue-400 hover:shadow-sm transition-all"
                  >
                    <span className="text-[8px] font-mono font-bold text-slate-400 uppercase">{field.name}</span>
                    <span className="text-[11px] font-bold text-slate-700 mt-0.5 truncate">{field.value}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Full transcribed text block */}
          <div className="space-y-2">
            <span className="text-[10px] font-bold text-slate-700 uppercase tracking-wider">Texte Transcrit</span>
            <div className="max-h-[200px] overflow-y-auto bg-slate-950 text-slate-200 p-4 rounded-sm text-xs font-mono leading-relaxed shadow-inner border border-slate-800">
              {extractedText}
            </div>
          </div>

          {/* Integration controls */}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleInsertAllText}
              className="flex-1 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-sm text-xs font-bold uppercase tracking-wider flex items-center justify-center space-x-1.5 shadow-sm border-b border-blue-800 cursor-pointer"
            >
              <Plus size={14} />
              <span>Injecter dans l'éditeur</span>
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-sm text-xs font-bold uppercase tracking-wider border border-slate-200 cursor-pointer"
            >
              Nouveau Scan
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

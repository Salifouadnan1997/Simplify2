import React, { useRef, useState } from "react";
import { Camera, Loader2, Zap } from "lucide-react";
import { useTranslation } from "react-i18next";
import { performLocalOcr, formatOcrTextToHtmlOrMarkdown } from "../utils/localOcr";
import { compressAnyImportedAssetInBackground } from "../utils/documentCompressionEngine";

interface ScanButtonProps {
  onScanSuccess: (text: string) => void;
}

export const ScanButton: React.FC<ScanButtonProps> = ({ onScanSuccess }) => {
  const { t, i18n } = useTranslation();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [scanStatus, setScanStatus] = useState<string>("");

  const handleFileSelection = async (rawFile: File) => {
    setIsScanning(true);
    setScanStatus("Préparation...");

    const compressed = await compressAnyImportedAssetInBackground(rawFile, "scan_button").catch(() => null);
    const file = compressed?.processedFile || rawFile;

    if (file.size > 25 * 1024 * 1024) {
      alert("Le fichier est trop volumineux (limite: 25 Mo).");
      setIsScanning(false);
      setScanStatus("");
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    setScanStatus("Lecture...");

    try {
      let extractedResult = "";

      // 1. PDF or Image File: Perform OCR or extract
      setScanStatus("OCR Local...");
      const res = await performLocalOcr(file, {
        language: i18n.language === "ar" ? "ara+eng" : i18n.language === "es" ? "spa+eng" : i18n.language === "pt" ? "por+eng" : "fra+eng",
        onProgress: (pct) => {
          setScanStatus(`${pct}%`);
        }
      });
      extractedResult = res.formattedHtml || res.text;

      if (extractedResult && extractedResult.trim().length > 0) {
        onScanSuccess(extractedResult);
      } else {
        throw new Error("Aucun texte lisible détecté sur le document.");
      }
    } catch (err: any) {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        window.dispatchEvent(new CustomEvent('show-error-toast', {
          detail: { message: "Connexion requise pour l'analyse IA de ce document. L'importation de documents (PDF, images, Word, Excel) reste 100% active hors ligne." }
        }));
        return;
      }
      try {
        setScanStatus("Analyse IA...");
        const reader = new FileReader();
        const base64Data = await new Promise<string>((resolve, reject) => {
          reader.onload = () => resolve(reader.result as string);
          reader.onerror = reject;
          reader.readAsDataURL(file);
        });

        const response = await fetch("/api/gemini/analyze-document", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ 
            fileData: base64Data,
            mimeType: file.type || "image/jpeg",
            domain: "Général",
            customInstruction: "Extraire tout le texte lisible avec sa structure originelle pour saisie rapide."
          })
        });

        if (response.ok) {
          const data = await response.json();
          if (data.text) {
            onScanSuccess(data.text);
            return;
          }
        }
      } catch (apiErr) {
        console.error("API Fallback failed too:", apiErr);
      }

      window.dispatchEvent(new CustomEvent('show-error-toast', {
        detail: { message: err.message || "L'extraction du document a échoué." }
      }));
    } finally {
      setIsScanning(false);
      setScanStatus("");
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  return (
    <>
      <input 
        type="file" 
        ref={fileInputRef} 
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleFileSelection(file);
        }} 
        accept=".pdf,image/*,.png,.jpg,.jpeg,.webp" 
        className="hidden" 
      />
      <button 
        type="button"
        onClick={() => fileInputRef.current?.click()}
        disabled={isScanning}
        className="px-3 h-9 bg-white hover:bg-black text-black hover:text-white border border-black rounded-xs shadow-[0_1px_3px_rgba(0,0,0,0.12)] hover:shadow transition-all flex items-center space-x-1.5 text-xs font-bold uppercase tracking-wider cursor-pointer"
        title="Saisie ultra-rapide par Scan OCR local (100% dans votre navigateur, sans coût d'API)"
      >
        {isScanning ? (
          <>
            <Loader2 size={13} className="animate-spin" />
            <span className="text-[10px] font-mono">{scanStatus || "Scan..."}</span>
          </>
        ) : (
          <>
            <Camera size={14} />
            <span className="hidden sm:inline text-[10px]">Scanner</span>
            <span className="hidden md:inline-flex items-center text-[8px] bg-slate-100 px-1 py-0.2 rounded-xs font-bold">
              <Zap size={8} className="mr-0.5" /> Direct
            </span>
          </>
        )}
      </button>
    </>
  );
};

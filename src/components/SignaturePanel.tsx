import { compressImage } from "../utils";
import React, { useRef, useState, useEffect } from "react";
import { PenTool, Upload, RefreshCw, CheckCircle2, ShieldAlert, Sparkles, Trash2, Layers, Award, Sliders, RotateCw } from "lucide-react";
import { useTranslation } from "react-i18next";
import { removeImageBackground } from "../utils";
import { UserProfile, SavedSignature, authService } from "../lib/authService";
import { USER_SYNC_UPDATED_EVENT, pushUserSyncState, readLocalUserToolState } from "../lib/userSyncService";
import { SmartDocument, DocumentSignature } from "../types";
import { stampsAndBadges, StampTemplate } from "../data/stamps";
import { sanitizeSvgMarkup } from "../lib/sanitizeHtml";

interface SignaturePanelProps {
  onSelectSignatureForStamping: (signatureBase64: string | null) => void;
  activeSignatureId: string | null;
  currentUser?: UserProfile | null;
  onUpdateUser?: (updatedUser: UserProfile) => void;
  activeDocument?: SmartDocument;
  onUpdateSignatures?: (signatures: DocumentSignature[]) => void;
}

const PRESET_STAMP_COLORS = [
  { name: "Rouge Officiel", value: "#dc2626" },
  { name: "Bleu Sûreté", value: "#1e3a8a" },
  { name: "Vert Conforme", value: "#16a34a" },
  { name: "Orange Alerte", value: "#ea580c" },
  { name: "Or Premium", value: "#bf953f" },
  { name: "Noir Standard", value: "#1e293b" },
  { name: "Violet Royal", value: "#7c3aed" }
];

export default function SignaturePanel({
  onSelectSignatureForStamping,
  activeSignatureId,
  currentUser,
  onUpdateUser,
  activeDocument,
  onUpdateSignatures
}: SignaturePanelProps) {
  const { t } = useTranslation();
  // Main Panel Tab: signature (handwritten) vs stamp (professional cachet)
  const [panelTab, setPanelTab] = useState<"signature" | "stamp">("signature");

  // Signature States (Draw or Upload)
  const [sigMode, setSigMode] = useState<"draw" | "upload">("draw");
  const [lineWidth, setLineWidth] = useState(3);
  const [inkColor, setInkColor] = useState("#000000");
  const [uploadedImage, setUploadedImage] = useState<string | null>(null);
  const [isProcessingBg, setIsProcessingBg] = useState(false);
  const [savedSignatures, setSavedSignatures] = useState<SavedSignature[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [variantName, setVariantName] = useState("Principale");

  // Stamp Customization States (Template or Import Stamp)
  const [stampSubMode, setStampSubMode] = useState<"customize" | "import-stamp">("customize");
  const [selectedTemplate, setSelectedTemplate] = useState<StampTemplate>(stampsAndBadges[0]);
  const [stampColor, setStampColor] = useState<string>("#bf953f");
  const [stampRotation, setStampRotation] = useState<number>(0);
  const [stampTexts, setStampTexts] = useState<{
    id: string;
    original: string;
    current: string;
    label: string;
    isPath: boolean;
  }[]>([]);
  const [customStampName, setCustomStampName] = useState<string>("");

  // Auto Positioning Sidebar States
  const [sidebarPageIdx, setSidebarPageIdx] = useState<number>(0);
  const [sidebarPlacement, setSidebarPlacement] = useState<string>("bottom-right");

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [isDrawing, setIsDrawing] = useState(false);

  // Parse document content pages to get total pages
  let sidebarPages: string[] = [];
  if (activeDocument) {
    try {
      const parsed = JSON.parse(activeDocument.content);
      if (Array.isArray(parsed)) {
        sidebarPages = parsed;
      } else {
        sidebarPages = [activeDocument.content || "<p><br/></p>"];
      }
    } catch (e) {
      sidebarPages = [activeDocument.content || "<p><br/></p>"];
    }
  }

  // Parse SVG texts helper
  const parseSvgTexts = (svgMarkup: string) => {
    const texts: { id: string; original: string; current: string; label: string; isPath: boolean }[] = [];
    
    // 1. Find textPath elements
    const textPathRegex = /<textPath\s+href="([^"]+)"[^>]*>([^<]+)<\/textPath>/gi;
    let match;
    while ((match = textPathRegex.exec(svgMarkup)) !== null) {
      const href = match[1];
      const textVal = match[2];
      const isTop = href.toLowerCase().includes("top");
      texts.push({
        id: href,
        original: textVal,
        current: textVal,
        label: isTop ? "Texte Arc Supérieur" : "Texte Arc Inférieur",
        isPath: true
      });
    }
    
    // 2. Find standard <text> elements that do not contain <textPath>
    const cleanSvg = svgMarkup.replace(/<textPath[^>]*>[\s\S]*?<\/textPath>/gi, "");
    const textRegex = /<text\s+([^>]*>)([^<]+)<\/text>/gi;
    let idx = 1;
    while ((match = textRegex.exec(cleanSvg)) !== null) {
      const textVal = match[2].trim();
      if (textVal) {
        texts.push({
          id: `text_${idx}`,
          original: textVal,
          current: textVal,
          label: idx === 1 ? "Texte Central" : `Texte Secondaire ${idx - 1}`,
          isPath: false
        });
      }
      idx++;
    }
    return texts;
  };

  // Recolor SVG helper
  const applyColorToSvg = (svg: string, newColor: string) => {
    const hexMatches = svg.match(/#[0-9a-fA-F]{6}|#[0-9a-fA-F]{3}/g) || [];
    const uniqueColors = Array.from(new Set(hexMatches)).filter(c => {
      const low = c.toLowerCase();
      return low !== "#ffffff" && low !== "#fff" && low !== "#000000" && low !== "#000";
    });
    
    let result = svg;
    uniqueColors.forEach(oldColor => {
      const regex = new RegExp(oldColor, "gi");
      result = result.replace(regex, newColor);
    });
    return result;
  };

  // Rotate SVG content helper
  const applyRotationToSvg = (svg: string, angle: number) => {
    if (angle === 0) return svg;
    
    let cx = 70;
    let cy = 70;
    const viewBoxMatch = svg.match(/viewBox="\d+\s+\d+\s+(\d+)\s+(\d+)"/i);
    if (viewBoxMatch) {
      const width = parseInt(viewBoxMatch[1], 10);
      const height = parseInt(viewBoxMatch[2], 10);
      cx = width / 2;
      cy = height / 2;
    }
    
    const svgStartMatch = svg.match(/<svg[^>]*>/i);
    if (!svgStartMatch) return svg;
    
    const svgStart = svgStartMatch[0];
    let remaining = svg.slice(svgStartMatch.index! + svgStart.length);
    
    const defsMatch = remaining.match(/<defs>[\s\S]*?<\/defs>/i);
    let defs = "";
    if (defsMatch) {
      defs = defsMatch[0];
      remaining = remaining.replace(defsMatch[0], "");
    }
    
    remaining = remaining.replace(/<\/svg>\s*$/i, "");
    
    return `${svgStart}${defs}<g transform="rotate(${angle}, ${cx}, ${cy})">${remaining}</g></svg>`;
  };

  // Generate finalized customized SVG string
  const getCustomizedSvg = () => {
    if (!selectedTemplate) return "";
    let svg = selectedTemplate.svg;
    
    // Replace text elements
    stampTexts.forEach(item => {
      if (item.current.trim()) {
        const escapedOriginal = item.original.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
        const regex = new RegExp(escapedOriginal, "g");
        svg = svg.replace(regex, item.current.toUpperCase());
      }
    });
    
    // Recolor
    svg = applyColorToSvg(svg, stampColor);
    
    // Rotate
    svg = applyRotationToSvg(svg, stampRotation);
    
    return svg;
  };

  // Trigger when a new template stamp is selected
  useEffect(() => {
    if (selectedTemplate) {
      const parsed = parseSvgTexts(selectedTemplate.svg);
      setStampTexts(parsed);
      setCustomStampName(selectedTemplate.name);
      
      const hexMatches = (selectedTemplate.svg.match(/#[0-9a-fA-F]{6}|#[0-9a-fA-F]{3}/g) || []) as string[];
      const primaryColor = hexMatches.find((c: string) => {
        const low = c.toLowerCase();
        return low !== "#ffffff" && low !== "#fff" && low !== "#000000" && low !== "#000";
      }) || "#dc2626";
      
      setStampColor(primaryColor);
      setStampRotation(0);
    }
  }, [selectedTemplate]);

  // Load saved signatures/stamps on mount & listen for cross-device sync updates
  useEffect(() => {
    const hydrateSignatures = (incoming?: SavedSignature[]) => {
      if (incoming && incoming.length > 0) {
        setSavedSignatures(incoming);
        return;
      }
      if (currentUser?.savedSignatures && currentUser.savedSignatures.length > 0) {
        setSavedSignatures(currentUser.savedSignatures);
        return;
      }
      const fromSync = readLocalUserToolState().savedSignatures;
      if (fromSync && fromSync.length > 0) {
        setSavedSignatures(fromSync);
        return;
      }
      const defaultSignatures = localStorage.getItem("saisie_intelligente_signatures");
      if (defaultSignatures) {
        try {
          const parsed = JSON.parse(defaultSignatures);
          if (parsed.length > 0 && typeof parsed[0] === "string") {
            const migrated = parsed.map((img: string, idx: number) => ({
              id: `sig_${Date.now()}_${idx}`,
              name: `Signature ${idx + 1}`,
              image: img
            }));
            setSavedSignatures(migrated);
          } else if (Array.isArray(parsed)) {
            setSavedSignatures(parsed);
          }
        } catch (e) {
          // Ignore
        }
      }
    };

    hydrateSignatures();

    const handleSyncUpdated = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail;
      if (detail && Array.isArray(detail.savedSignatures)) {
        setSavedSignatures(detail.savedSignatures);
      } else {
        hydrateSignatures();
      }
    };
    window.addEventListener(USER_SYNC_UPDATED_EVENT, handleSyncUpdated);
    return () => window.removeEventListener(USER_SYNC_UPDATED_EVENT, handleSyncUpdated);
  }, [currentUser]);

  // Canvas context initializer
  useEffect(() => {
    if (panelTab !== "signature" || sigMode !== "draw") return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = lineWidth;
  }, [panelTab, sigMode, inkColor, lineWidth]);

  const startDrawing = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    setIsDrawing(true);
    const coords = getEventCoords(e, canvas);
    ctx.beginPath();
    ctx.moveTo(coords.x, coords.y);
  };

  const draw = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    e.preventDefault();
    const coords = getEventCoords(e, canvas);
    ctx.lineTo(coords.x, coords.y);
    ctx.stroke();
  };

  const stopDrawing = () => {
    setIsDrawing(false);
  };

  const getEventCoords = (e: any, canvas: HTMLCanvasElement) => {
    const rect = canvas.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;

    return {
      x: ((clientX - rect.left) / rect.width) * canvas.width,
      y: ((clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  };

  const handleSaveDrawnSignature = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const base64 = canvas.toDataURL("image/png");
    saveToPalette(base64, variantName || "Signature Dessinée");
    clearCanvas();
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setError(null);
    const reader = new FileReader();
    reader.onload = async () => {
      let srcBase64 = reader.result as string;
      srcBase64 = await compressImage(srcBase64, 400, 0.7);
      setUploadedImage(srcBase64);
      handleRemoveBackground(srcBase64);
    };
    reader.readAsDataURL(file);
  };

  const handleRemoveBackground = async (base64Img: string) => {
    setIsProcessingBg(true);
    setError(null);
    try {
      const processed = await removeImageBackground(base64Img, {
        tolerance: 40,
        bgMode: 'subject',
        detectMainSubject: true,
        protectInterior: true,
        feather: 1.5
      });
      saveToPalette(processed, variantName || "Cachet Importé");
      setUploadedImage(null);
    } catch (err) {
      console.error(err);
      setError("Erreur lors du détourage. Assurez-vous que l'image possède un bon contraste.");
    } finally {
      setIsProcessingBg(false);
    }
  };

  const handleSaveUploadedSignature = () => {
    if (uploadedImage) {
      saveToPalette(uploadedImage, variantName || "Cachet Importé");
      setUploadedImage(null);
    }
  };

  const saveToPalette = async (signatureBase64: string, name: string) => {
    const newSignature: SavedSignature = {
      id: `sig_${Date.now()}`,
      name: name.trim() || `Élément ${savedSignatures.length + 1}`,
      image: signatureBase64
    };
    
    const updated = [newSignature, ...savedSignatures];
    setSavedSignatures(updated);
    try {
      localStorage.setItem("saisie_intelligente_signatures", JSON.stringify(updated));
    } catch(e) { console.warn("Quota exceeded", e); }
    setVariantName("Principale");

    if (currentUser) {
      try {
        await pushUserSyncState({ savedSignatures: updated });
        if (onUpdateUser) {
          const updatedUser = await authService.updateProfile({ savedSignatures: updated });
          onUpdateUser(updatedUser);
        }
      } catch (err) {
        console.error("Failed to save to profile:", err);
      }
    }
  };

  const deleteSavedSignature = async (indexToDelete: number, e: React.MouseEvent) => {
    e.stopPropagation();
    
    if (activeSignatureId === savedSignatures[indexToDelete].image) {
      onSelectSignatureForStamping(null);
    }

    const updated = savedSignatures.filter((_, idx) => idx !== indexToDelete);
    setSavedSignatures(updated);
    try {
      localStorage.setItem("saisie_intelligente_signatures", JSON.stringify(updated));
    } catch(e) { console.warn("Quota exceeded", e); }

    if (currentUser) {
      try {
        await pushUserSyncState({ savedSignatures: updated });
        if (onUpdateUser) {
          const updatedUser = await authService.updateProfile({ savedSignatures: updated });
          onUpdateUser(updatedUser);
        }
      } catch (err) {
        console.error("Failed to update profile after deletion:", err);
      }
    }
  };

  // Convert custom SVG stamp to data URL
  const convertSvgToDataUrl = (svgString: string) => {
    let formattedSvg = svgString;
    // SVGs used as img sources MUST have the xmlns attribute, otherwise they render as broken images
    if (!formattedSvg.includes("xmlns=")) {
      formattedSvg = formattedSvg.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"');
    }
    
    try {
      // Use standard modern approach: safe base64 encoding of UTF-8 strings
      const utf8Bytes = new TextEncoder().encode(formattedSvg);
      let binary = "";
      for (let i = 0; i < utf8Bytes.length; i++) {
        binary += String.fromCharCode(utf8Bytes[i]);
      }
      return `data:image/svg+xml;base64,${btoa(binary)}`;
    } catch (e) {
      // Fallback
      const base64 = btoa(unescape(encodeURIComponent(formattedSvg)));
      return `data:image/svg+xml;base64,${base64}`;
    }
  };

  // Add signature/stamp directly to document with intelligent sizing
  const handleApplySignatureFromSidebar = (
    signatureImage: string,
    pageIdx: number,
    placement: string,
    customWidth?: number,
    customHeight?: number,
    customName?: string
  ) => {
    if (!activeDocument || !onUpdateSignatures) return;

    let xPercent = 70;
    let yPercent = 82;

    if (placement === "bottom-left") {
      xPercent = 10;
      yPercent = 82;
    } else if (placement === "bottom-center-left") {
      xPercent = 30;
      yPercent = 82;
    } else if (placement === "bottom-center-right") {
      xPercent = 50;
      yPercent = 82;
    } else if (placement === "center") {
      xPercent = 40;
      yPercent = 45;
    } else if (placement === "center-left") {
      xPercent = 10;
      yPercent = 45;
    } else if (placement === "center-right") {
      xPercent = 70;
      yPercent = 45;
    } else if (placement === "lower-left") {
      xPercent = 10;
      yPercent = 65;
    } else if (placement === "lower-center-left") {
      xPercent = 30;
      yPercent = 65;
    } else if (placement === "lower-center-right") {
      xPercent = 50;
      yPercent = 65;
    } else if (placement === "lower-right") {
      xPercent = 70;
      yPercent = 65;
    } else if (placement === "top-right") {
      xPercent = 70;
      yPercent = 10;
    } else if (placement === "top-left") {
      xPercent = 10;
      yPercent = 10;
    }

    const isCircular = customName?.toLowerCase().includes("circulaire") || (customWidth === customHeight);

    const newSig: DocumentSignature = {
      id: `sig_${Date.now()}`,
      name: customName || "Cachet/Signature",
      image: signatureImage,
      pageIndex: pageIdx,
      x: xPercent,
      y: yPercent,
      width: customWidth || (isCircular ? 110 : 160),
      height: customHeight || (isCircular ? 110 : 80)
    };

    const currentSigs = activeDocument.signatures || [];
    onUpdateSignatures([...currentSigs, newSig]);

    onSelectSignatureForStamping(signatureImage);

    setTimeout(() => {
      const wrapper = document.getElementById("document-wrapper");
      if (wrapper) {
        const pagesEls = wrapper.querySelectorAll("[id^='document-page-container-']");
        if (pagesEls && pagesEls[pageIdx]) {
          pagesEls[pageIdx].scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
        }
      }
    }, 150);
  };

  const handleApplyCustomizedStampDirectly = () => {
    const svgStr = getCustomizedSvg();
    const dataUrl = convertSvgToDataUrl(svgStr);
    
    // Determine dimensions from template type
    const isCircular = selectedTemplate.svg.includes("viewBox=\"0 0 140 140\"");
    const w = isCircular ? 110 : 160;
    const h = isCircular ? 110 : 80;

    handleApplySignatureFromSidebar(
      dataUrl,
      sidebarPageIdx,
      sidebarPlacement,
      w,
      h,
      customStampName || selectedTemplate.name
    );
  };

  const handleSaveCustomizedStampToPalette = () => {
    const svgStr = getCustomizedSvg();
    const dataUrl = convertSvgToDataUrl(svgStr);
    saveToPalette(dataUrl, customStampName || selectedTemplate.name);
  };

  return (
    <div className="space-y-6">
      {/* Intro Header */}
      <div>
        <h3 className="text-sm font-bold text-slate-950 uppercase tracking-tight flex items-center">
          <Award className="mr-2 text-blue-600 animate-pulse" size={16} />
          Simplify Sign — Signatures & Tampons Numériques
        </h3>
        <p className="text-[10px] text-slate-500 mt-1 uppercase tracking-wide">
          Personnalisez et posez des signatures manuscrites ou des tampons d'entreprise certifiés sur vos documents.
        </p>
      </div>

      {/* Main Tab Navigation */}
      <div className="grid grid-cols-2 gap-2 border-b border-slate-200 pb-2">
        <button
          onClick={() => setPanelTab("signature")}
          className={`py-2 text-xs font-bold uppercase tracking-wider transition-all flex items-center justify-center space-x-1.5 border-b-2 ${
            panelTab === "signature"
              ? "border-blue-600 text-blue-600"
              : "border-transparent text-slate-500 hover:text-slate-800"
          }`}
        >
          <PenTool size={14} />
          <span>Signature</span>
        </button>
        <button
          onClick={() => setPanelTab("stamp")}
          className={`py-2 text-xs font-bold uppercase tracking-wider transition-all flex items-center justify-center space-x-1.5 border-b-2 ${
            panelTab === "stamp"
              ? "border-blue-600 text-blue-600"
              : "border-transparent text-slate-500 hover:text-slate-800"
          }`}
        >
          <Award size={14} />
          <span>Tampon Pro</span>
        </button>
      </div>

      {/* SIGNATURE PANEL CONTENT */}
      {panelTab === "signature" && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2 bg-slate-100 p-1 rounded-sm">
            <button
              onClick={() => setSigMode("draw")}
              className={`py-1.5 text-xs font-bold uppercase tracking-wider rounded-sm transition-all flex items-center justify-center space-x-1.5 ${
                sigMode === "draw" ? "bg-white text-slate-800 shadow-sm" : "text-slate-600 hover:text-slate-800"
              }`}
            >
              <PenTool size={13} />
              <span>Dessiner</span>
            </button>
            <button
              onClick={() => setSigMode("upload")}
              className={`py-1.5 text-xs font-bold uppercase tracking-wider rounded-sm transition-all flex items-center justify-center space-x-1.5 ${
                sigMode === "upload" ? "bg-white text-slate-800 shadow-sm" : "text-slate-600 hover:text-slate-800"
              }`}
            >
              <Upload size={13} />
              <span>Importer</span>
            </button>
          </div>

          {/* Draw Signature */}
          {sigMode === "draw" && (
            <div className="space-y-4">
              <div className="border border-slate-200 rounded-sm overflow-hidden bg-white shadow-inner">
                <canvas
                  ref={canvasRef}
                  width={500}
                  height={220}
                  className="w-full h-[220px] block cursor-crosshair touch-none bg-slate-50/50"
                  onMouseDown={startDrawing}
                  onMouseMove={draw}
                  onMouseUp={stopDrawing}
                  onMouseLeave={stopDrawing}
                  onTouchStart={startDrawing}
                  onTouchMove={draw}
                  onTouchEnd={stopDrawing}
                />
              </div>

              <div className="flex items-center justify-between gap-4 bg-slate-50 p-3 rounded-sm border border-slate-200">
                <div className="flex items-center space-x-3">
                  <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Encre:</span>
                  <button
                    onClick={() => setInkColor("#000000")}
                    className={`w-5 h-5 rounded-full bg-black ring-2 ring-offset-2 ${
                      inkColor === "#000000" ? "ring-blue-500" : "ring-transparent"
                    }`}
                  />
                  <button
                    onClick={() => setInkColor("#0f172a")}
                    className={`w-5 h-5 rounded-full bg-slate-900 ring-2 ring-offset-2 ${
                      inkColor === "#0f172a" ? "ring-blue-500" : "ring-transparent"
                    }`}
                  />
                  <button
                    onClick={() => setInkColor("#1d4ed8")}
                    className={`w-5 h-5 rounded-full bg-blue-700 ring-2 ring-offset-2 ${
                      inkColor === "#1d4ed8" ? "ring-blue-500" : "ring-transparent"
                    }`}
                  />
                </div>

                <div className="flex items-center space-x-2 flex-1 max-w-[160px]">
                  <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider whitespace-nowrap">Épaisseur:</span>
                  <input
                    type="range"
                    min="1"
                    max="8"
                    value={lineWidth}
                    onChange={(e) => setLineWidth(Number(e.target.value))}
                    className="w-full accent-blue-600 h-1.5 bg-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="flex flex-col space-y-2">
                <input
                  type="text"
                  value={variantName}
                  onChange={(e) => setVariantName(e.target.value)}
                  placeholder="Nom de l'étiquette (ex: Signature Principale)"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:ring-1 focus:ring-blue-500 focus:outline-none"
                />
                <div className="flex space-x-2">
                  <button
                    onClick={handleSaveDrawnSignature}
                    className="flex-1 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold uppercase tracking-wider border-b border-blue-800"
                  >
                    Enregistrer au catalogue
                  </button>
                  <button
                    onClick={clearCanvas}
                    className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-lg text-xs font-bold uppercase tracking-wider border border-slate-200"
                  >
                    Effacer
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Upload Signature */}
          {sigMode === "upload" && (
            <div className="space-y-4">
              {!uploadedImage ? (
                <div className="border-2 border-dashed border-slate-300 rounded-lg p-8 flex flex-col items-center justify-center text-center cursor-pointer hover:border-blue-400 hover:bg-slate-50/50 transition-all relative">
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleImageUpload}
                    className="absolute inset-0 opacity-0 cursor-pointer"
                  />
                  <div className="p-3 bg-blue-50 text-blue-600 rounded-sm mb-3">
                    <Upload size={22} />
                  </div>
                  <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">Importer signature</span>
                  <span className="text-[10px] text-slate-400 mt-1 max-w-[200px]">
                    Prenez une photo sur feuille blanche. PNG, JPG supportés. Détourage de l'arrière-plan automatique.
                  </span>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="p-4 bg-slate-100 border border-slate-200 rounded-lg flex items-center justify-center min-h-[140px] relative">
                    {isProcessingBg ? (
                      <div className="flex flex-col items-center space-y-2">
                        <RefreshCw className="animate-spin text-blue-600" size={24} />
                        <span className="text-[10px] text-slate-500 font-mono uppercase">Détourage transparent en cours...</span>
                      </div>
                    ) : (
                      <div className="relative">
                        <img src={uploadedImage} alt="Signature traitée" className="max-h-[120px] object-contain select-none" />
                        <div className="absolute -top-3.5 -right-3.5 bg-blue-600 text-white p-1 rounded-full text-xs shadow" title="Arrière-plan supprimé">
                          <Sparkles size={11} />
                        </div>
                      </div>
                    )}
                  </div>

                  {error && (
                    <div className="flex items-start p-3 bg-red-50 border border-red-200 text-red-800 rounded-sm text-xs space-x-2">
                      <ShieldAlert className="shrink-0 mt-0.5" size={14} />
                      <span>{error}</span>
                    </div>
                  )}

                  <div className="flex flex-col space-y-2">
                    <input
                      type="text"
                      value={variantName}
                      onChange={(e) => setVariantName(e.target.value)}
                      placeholder="Nom du cachet (ex: Cachet Entreprise)"
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:ring-1 focus:ring-blue-500 focus:outline-none"
                    />
                    <div className="flex space-x-2">
                      <button
                        onClick={handleSaveUploadedSignature}
                        disabled={isProcessingBg}
                        className="flex-1 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold uppercase tracking-wider disabled:bg-blue-400 border-b border-blue-800"
                      >
                        Enregistrer la signature
                      </button>
                      <button
                        onClick={() => setUploadedImage(null)}
                        className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-lg text-xs font-bold uppercase tracking-wider border border-slate-200"
                      >
                        Remplacer
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAMPON PRO PANEL CONTENT */}
      {panelTab === "stamp" && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2 bg-slate-100 p-1 rounded-sm">
            <button
              onClick={() => setStampSubMode("customize")}
              className={`py-1.5 text-xs font-bold uppercase tracking-wider rounded-sm transition-all flex items-center justify-center space-x-1.5 ${
                stampSubMode === "customize" ? "bg-white text-slate-800 shadow-sm" : "text-slate-600 hover:text-slate-800"
              }`}
            >
              <Award size={13} />
              <span>Personnaliser</span>
            </button>
            <button
              onClick={() => setStampSubMode("import-stamp")}
              className={`py-1.5 text-xs font-bold uppercase tracking-wider rounded-sm transition-all flex items-center justify-center space-x-1.5 ${
                stampSubMode === "import-stamp" ? "bg-white text-slate-800 shadow-sm" : "text-slate-600 hover:text-slate-800"
              }`}
            >
              <Upload size={13} />
              <span>Importer Tampon</span>
            </button>
          </div>

          {/* Customize Premium Templates */}
          {stampSubMode === "customize" && (
            <div className="space-y-4 animate-fade-in">
              {/* Template Stamp selector grid */}
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-2">
                  1. Choisir un Modèle de Tampon ({stampsAndBadges.length}) :
                </label>
                <div className="grid grid-cols-4 gap-2 max-h-[160px] overflow-y-auto p-1.5 border border-slate-200 rounded-lg bg-slate-50">
                  {stampsAndBadges.map((tmpl, idx) => (
                    <button
                      key={tmpl.type || idx}
                      onClick={() => setSelectedTemplate(tmpl)}
                      className={`relative aspect-square p-1 bg-white rounded-lg border-2 flex items-center justify-center hover:border-blue-400 hover:shadow-sm transition-all cursor-pointer ${
                        selectedTemplate?.type === tmpl.type ? "border-blue-600 bg-blue-50/20 shadow-inner scale-95" : "border-slate-200"
                      }`}
                      title={tmpl.name}
                    >
                      <div className="w-full h-full flex items-center justify-center" dangerouslySetInnerHTML={{ __html: sanitizeSvgMarkup(tmpl.svg) }} />
                      {selectedTemplate?.type === tmpl.type && (
                        <span className="absolute top-0.5 right-0.5 bg-blue-600 text-white p-0.5 rounded-full scale-75">
                          <CheckCircle2 size={10} />
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </div>

              {/* Dynamic customization fields */}
              {selectedTemplate && (
                <div className="space-y-3 p-3 bg-slate-50 border border-slate-200 rounded-lg">
                  <div className="flex items-center space-x-1.5 text-slate-800 mb-1">
                    <Sliders size={13} className="text-blue-600" />
                    <span className="text-[10px] font-extrabold uppercase tracking-wider">2. Configurer le Texte & l'Allure</span>
                  </div>

                  {/* Stamp Label Name */}
                  <div className="space-y-1">
                    <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider">Nom de Sauvegarde :</label>
                    <input
                      type="text"
                      value={customStampName}
                      onChange={(e) => setCustomStampName(e.target.value)}
                      placeholder="Nom de sauvegarde du tampon"
                      className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs font-semibold focus:ring-1 focus:ring-blue-500 focus:outline-none bg-white shadow-sm"
                    />
                  </div>

                  {/* Dynamic texts fields */}
                  {stampTexts.map((textItem, tIdx) => (
                    <div key={textItem.id || tIdx} className="space-y-1">
                      <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                        {textItem.label} :
                      </label>
                      <input
                        type="text"
                        value={textItem.current}
                        onChange={(e) => {
                          const updated = [...stampTexts];
                          updated[tIdx].current = e.target.value;
                          setStampTexts(updated);
                        }}
                        className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs font-semibold focus:ring-1 focus:ring-blue-500 focus:outline-none bg-white shadow-sm"
                        placeholder={textItem.original}
                      />
                    </div>
                  ))}

                  {/* Colors Selector */}
                  <div className="space-y-1.5">
                    <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider">Couleur d'Encre :</label>
                    <div className="flex flex-wrap gap-2 pt-0.5">
                      {PRESET_STAMP_COLORS.map((c) => (
                        <button
                          key={c.value}
                          onClick={() => setStampColor(c.value)}
                          className={`w-6 h-6 rounded-full border-2 transition-all flex items-center justify-center ${
                            stampColor === c.value ? "border-slate-800 scale-110 shadow-sm" : "border-transparent"
                          }`}
                          style={{ backgroundColor: c.value }}
                          title={c.name}
                        >
                          {stampColor === c.value && <div className="w-1.5 h-1.5 bg-white rounded-full" />}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Rotation control */}
                  <div className="space-y-1.5">
                    <div className="flex justify-between items-center">
                      <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider">Rotation du Tampon :</label>
                      <span className="text-[9px] font-mono font-bold text-slate-600 bg-slate-200/60 px-1.5 py-0.5 rounded">
                        {stampRotation}°
                      </span>
                    </div>
                    <div className="flex items-center space-x-2">
                      <RotateCw size={13} className="text-slate-400" />
                      <input
                        type="range"
                        min="0"
                        max="360"
                        value={stampRotation}
                        onChange={(e) => setStampRotation(Number(e.target.value))}
                        className="w-full accent-blue-600 h-1.5 bg-slate-200 rounded-lg"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* LIVE PREVIEW BOX */}
              {selectedTemplate && (
                <div className="space-y-2">
                  <span className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider">Aperçu en Direct du Tampon :</span>
                  <div className="flex items-center justify-center p-6 bg-white border border-slate-200 rounded-xl min-h-[160px] shadow-sm relative group overflow-hidden">
                    {/* Tiny grid pattern for premium draft canvas look */}
                    <div className="absolute inset-0 opacity-[0.03] bg-[linear-gradient(to_right,#808080_1px,transparent_1px),linear-gradient(to_bottom,#808080_1px,transparent_1px)] bg-[size:10px_10px]" />
                    <div
                      className="w-36 h-36 flex items-center justify-center relative transition-transform duration-100"
                      dangerouslySetInnerHTML={{ __html: sanitizeSvgMarkup(getCustomizedSvg()) }}
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-2">
                    <button
                      onClick={handleApplyCustomizedStampDirectly}
                      className="py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold uppercase tracking-wider border-b-2 border-emerald-800 transition-colors shadow-sm hover:shadow"
                    >
                      Poser sur le document
                    </button>
                    <button
                      onClick={handleSaveCustomizedStampToPalette}
                      className="py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold uppercase tracking-wider border-b-2 border-blue-800 transition-colors shadow-sm hover:shadow"
                    >
                      Sauver au catalogue
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Import custom stamp as image */}
          {stampSubMode === "import-stamp" && (
            <div className="space-y-4 animate-fade-in">
              {!uploadedImage ? (
                <div className="border-2 border-dashed border-slate-300 rounded-lg p-8 flex flex-col items-center justify-center text-center cursor-pointer hover:border-blue-400 hover:bg-slate-50/50 transition-all relative">
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleImageUpload}
                    className="absolute inset-0 opacity-0 cursor-pointer"
                  />
                  <div className="p-3 bg-rose-50 text-rose-600 rounded-sm mb-3">
                    <Upload size={22} />
                  </div>
                  <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">Importer image de Tampon</span>
                  <span className="text-[10px] text-slate-400 mt-1 max-w-[200px]">
                    PNG, JPG, SVG supportés. Notre algorithme effacera l'arrière-plan blanc pour le rendre transparent.
                  </span>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="p-4 bg-slate-100 border border-slate-200 rounded-lg flex items-center justify-center min-h-[140px] relative">
                    {isProcessingBg ? (
                      <div className="flex flex-col items-center space-y-2">
                        <RefreshCw className="animate-spin text-blue-600" size={24} />
                        <span className="text-[10px] text-slate-500 font-mono uppercase">Détourage transparent en cours...</span>
                      </div>
                    ) : (
                      <div className="relative">
                        <img src={uploadedImage} alt="Tampon importé" className="max-h-[120px] object-contain select-none" />
                        <div className="absolute -top-3.5 -right-3.5 bg-blue-600 text-white p-1 rounded-full text-xs shadow" title="Arrière-plan supprimé">
                          <Sparkles size={11} />
                        </div>
                      </div>
                    )}
                  </div>

                  {error && (
                    <div className="flex items-start p-3 bg-red-50 border border-red-200 text-red-800 rounded-sm text-xs space-x-2">
                      <ShieldAlert className="shrink-0 mt-0.5" size={14} />
                      <span>{error}</span>
                    </div>
                  )}

                  <div className="flex flex-col space-y-2">
                    <input
                      type="text"
                      value={variantName}
                      onChange={(e) => setVariantName(e.target.value)}
                      placeholder="Nom du tampon (ex: Tampon Officiel SAS)"
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:ring-1 focus:ring-blue-500 focus:outline-none"
                    />
                    <div className="flex space-x-2">
                      <button
                        onClick={handleSaveUploadedSignature}
                        disabled={isProcessingBg}
                        className="flex-1 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold uppercase tracking-wider disabled:bg-blue-400 border-b border-blue-800"
                      >
                        Sauver au catalogue
                      </button>
                      <button
                        onClick={() => setUploadedImage(null)}
                        className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-lg text-xs font-bold uppercase tracking-wider border border-slate-200"
                      >
                        Remplacer
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* SHARED PALETTE / CATALOGUE */}
      <div className="space-y-3 pt-2 border-t border-slate-200">
        <div className="flex justify-between items-center">
          <span className="text-[10px] font-extrabold text-slate-700 uppercase tracking-widest block text-left">
            Catalogue de Signatures & Tampons ({savedSignatures.length})
          </span>
          <span className="text-[9px] text-slate-400 font-bold uppercase">Sauvegardé</span>
        </div>

        {savedSignatures.length > 0 ? (
          <div className="grid grid-cols-2 gap-3 max-h-[220px] overflow-y-auto p-1.5 border border-slate-100 rounded-lg bg-slate-50/50">
            {savedSignatures.map((sig, idx) => {
              const isSelected = activeSignatureId === sig.image;
              return (
                <div
                  key={sig.id || idx}
                  onClick={() => onSelectSignatureForStamping(isSelected ? null : sig.image)}
                  className={`relative group border-2 p-2.5 rounded-xl flex flex-col items-center justify-center bg-white min-h-[90px] cursor-pointer transition-all ${
                    isSelected
                      ? "border-blue-600 bg-blue-50/10 shadow-sm scale-[0.98]"
                      : "border-slate-200 hover:border-slate-400 hover:shadow-sm"
                  }`}
                >
                  {/* Selected indicator badge */}
                  {isSelected && (
                    <span className="absolute top-1.5 right-1.5 text-blue-600 bg-blue-50 p-0.5 rounded-full">
                      <CheckCircle2 size={12} />
                    </span>
                  )}

                  <img src={sig.image} alt={sig.name} className="max-h-[54px] max-w-[110px] object-contain mb-1.5" />
                  <span className="text-[9px] font-bold text-slate-600 text-center truncate w-full">{sig.name}</span>

                  {/* Delete button */}
                  <button
                    onClick={(e) => deleteSavedSignature(idx, e)}
                    className="absolute bottom-1.5 right-1.5 p-1 bg-red-50 text-red-500 hover:bg-red-500 hover:text-white rounded-md opacity-0 group-hover:opacity-100 transition-all shadow-sm"
                    title="Supprimer"
                  >
                    <Trash2 size={10} />
                  </button>

                  <span className="absolute top-1 left-1.5 text-[8px] text-slate-400 font-mono uppercase font-bold">
                    {isSelected ? "Actif" : "Choisir"}
                  </span>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="border border-slate-200 p-6 rounded-xl bg-slate-50/30 text-center">
            <p className="text-[10px] text-slate-400 italic uppercase tracking-wider">Aucun élément enregistré.</p>
          </div>
        )}
      </div>

      {/* AUTO PLACEMENT WIDGET */}
      {activeSignatureId && activeDocument && onUpdateSignatures && (
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-3 animate-fade-in">
          <div className="flex items-center space-x-1.5 text-blue-600">
            <Layers size={14} className="animate-pulse" />
            <span className="text-[10px] font-bold uppercase tracking-wider">Positionner automatiquement</span>
          </div>
          
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[9px] font-bold text-slate-500 uppercase tracking-wider mb-1">Page :</label>
              <select
                value={sidebarPageIdx}
                onChange={(e) => setSidebarPageIdx(Number(e.target.value))}
                className="w-full bg-white border border-slate-200 text-slate-800 rounded-lg p-1.5 text-xs font-semibold focus:ring-1 focus:ring-blue-500 focus:outline-none shadow-sm"
              >
                {sidebarPages.map((_, pIdx) => (
                  <option key={pIdx} value={pIdx}>
                    Page {pIdx + 1}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[9px] font-bold text-slate-500 uppercase tracking-wider mb-1">Endroit :</label>
              <select
                value={sidebarPlacement}
                onChange={(e) => setSidebarPlacement(e.target.value)}
                className="w-full bg-white border border-slate-200 text-slate-800 rounded-lg p-1.5 text-xs font-semibold focus:ring-1 focus:ring-blue-500 focus:outline-none shadow-sm"
              >
                <option value="bottom-right">Bas droite (Conseillé)</option>
                <option value="bottom-center-right">Bas milieu droite</option>
                <option value="bottom-center-left">Bas milieu gauche</option>
                <option value="bottom-left">Bas gauche</option>
                <option value="lower-right">Milieu-bas droite</option>
                <option value="lower-center-right">Milieu-bas centre droite</option>
                <option value="lower-center-left">Milieu-bas centre gauche</option>
                <option value="lower-left">Milieu-bas gauche</option>
                <option value="center-right">Milieu droite</option>
                <option value="center">Au milieu</option>
                <option value="center-left">Milieu gauche</option>
                <option value="top-right">Haut droite</option>
                <option value="top-left">Haut gauche</option>
              </select>
            </div>
          </div>

          <button
            onClick={() => handleApplySignatureFromSidebar(activeSignatureId, sidebarPageIdx, sidebarPlacement)}
            className="w-full py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold uppercase tracking-wider border-b-2 border-emerald-800 transition-colors shadow-sm hover:shadow"
          >
            Poser sur le document
          </button>
        </div>
      )}

      {/* ADJUST EXISTING PLACED SIGNATURES & STAMPS */}
      {activeDocument && activeDocument.signatures && activeDocument.signatures.length > 0 && onUpdateSignatures && (
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-3 animate-fade-in">
          <div className="flex items-center space-x-1.5 text-slate-800">
            <span className="text-[10px] font-bold uppercase tracking-wider">Ajuster les Éléments Posés ({activeDocument.signatures.length})</span>
          </div>
          
          <div className="space-y-2 max-h-[200px] overflow-y-auto pr-1">
            {activeDocument.signatures.map((sig, idx) => (
              <div key={sig.id} className="flex flex-col p-2 bg-white border border-slate-200 rounded-lg shadow-sm space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <div className="w-8 h-8 flex items-center justify-center bg-slate-50 rounded border border-slate-100 overflow-hidden shrink-0">
                      <img src={sig.image} alt={sig.name || "Cachet"} className="max-w-full max-h-full object-contain" />
                    </div>
                    <div className="flex flex-col">
                      <span className="text-[9px] font-bold text-slate-700 uppercase truncate max-w-[60px]">{sig.name || `Élément ${idx + 1}`}</span>
                      <span className="text-[8px] font-semibold text-slate-400 uppercase">Page {sig.pageIndex + 1}</span>
                    </div>
                  </div>
                  
                  <div className="flex items-center space-x-1 shrink-0">
                    <button
                      onClick={() => {
                        const updated = activeDocument.signatures.map(s => {
                          if (s.id === sig.id) {
                            return {
                              ...s,
                              width: Math.max(30, s.width - 15),
                              height: Math.max(15, s.height - 15)
                            };
                          }
                          return s;
                        });
                        onUpdateSignatures(updated);
                      }}
                      className="w-6 h-6 flex items-center justify-center bg-slate-100 hover:bg-slate-200 text-slate-700 rounded transition-colors font-bold"
                      title="Diminuer"
                    >
                      -
                    </button>
                    <button
                      onClick={() => {
                        const updated = activeDocument.signatures.map(s => {
                          if (s.id === sig.id) {
                            return {
                              ...s,
                              width: Math.max(30, s.width + 15),
                              height: Math.max(15, s.height + 15)
                            };
                          }
                          return s;
                        });
                        onUpdateSignatures(updated);
                      }}
                      className="w-6 h-6 flex items-center justify-center bg-slate-100 hover:bg-slate-200 text-slate-700 rounded transition-colors font-bold"
                      title="Agrandir"
                    >
                      +
                    </button>
                    <button
                      onClick={() => {
                        const updated = activeDocument.signatures.filter(s => s.id !== sig.id);
                        onUpdateSignatures(updated);
                      }}
                      className="w-6 h-6 flex items-center justify-center bg-slate-100 hover:bg-red-100 text-red-600 rounded transition-colors font-bold ml-1"
                      title="Supprimer"
                    >
                      <Trash2 size={10} />
                    </button>
                  </div>
                </div>
                <div className="pt-1 border-t border-slate-100 flex flex-col space-y-1.5">
                  <input
                    type="text"
                    value={sig.ownerName || ""}
                    onChange={(e) => {
                      const updated = activeDocument.signatures.map(s => {
                        if (s.id === sig.id) {
                          return { ...s, ownerName: e.target.value };
                        }
                        return s;
                      });
                      onUpdateSignatures(updated);
                    }}
                    placeholder="Nom du signataire (ex: M. Dupont)"
                    className="w-full bg-slate-50 border border-slate-200 text-slate-800 rounded p-1.5 text-[9px] font-semibold focus:ring-1 focus:ring-blue-500 focus:outline-none placeholder-slate-400"
                  />
                  {sig.ownerName && (
                    <div className="flex items-center space-x-1 justify-between">
                      <div className="flex items-center space-x-1">
                        <span className="text-[8px] font-bold text-slate-500 uppercase mr-0.5">Taille:</span>
                        <button
                          onClick={() => {
                            const updated = activeDocument.signatures.map(s => {
                              if (s.id === sig.id) {
                                return { ...s, ownerNameFontSize: Math.max(10, (s.ownerNameFontSize || 24) - 2) };
                              }
                              return s;
                            });
                            onUpdateSignatures(updated);
                          }}
                          className="w-5 h-5 flex items-center justify-center bg-slate-100 hover:bg-slate-200 text-slate-700 rounded transition-colors font-bold text-[10px]"
                          title="Diminuer texte"
                        >
                          -
                        </button>
                        <button
                          onClick={() => {
                            const updated = activeDocument.signatures.map(s => {
                              if (s.id === sig.id) {
                                return { ...s, ownerNameFontSize: Math.min(64, (s.ownerNameFontSize || 24) + 2) };
                              }
                              return s;
                            });
                            onUpdateSignatures(updated);
                          }}
                          className="w-5 h-5 flex items-center justify-center bg-slate-100 hover:bg-slate-200 text-slate-700 rounded transition-colors font-bold text-[10px]"
                          title="Agrandir texte"
                        >
                          +
                        </button>
                      </div>
                      <div className="flex items-center space-x-1">
                        <span className="text-[8px] font-bold text-slate-500 uppercase mr-0.5">Style:</span>
                        <button
                          onClick={() => {
                            const updated = activeDocument.signatures.map(s => {
                              if (s.id === sig.id) {
                                return { ...s, ownerNameFontWeight: 400 };
                              }
                              return s;
                            });
                            onUpdateSignatures(updated);
                          }}
                          className={`w-auto px-1.5 h-5 flex items-center justify-center rounded transition-colors font-bold text-[9px] ${
                            (sig.ownerNameFontWeight || 700) === 400 
                              ? 'bg-blue-100 text-blue-700 border border-blue-200' 
                              : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                          }`}
                          title="Plus fine"
                        >
                          Fin
                        </button>
                        <button
                          onClick={() => {
                            const updated = activeDocument.signatures.map(s => {
                              if (s.id === sig.id) {
                                return { ...s, ownerNameFontWeight: 700 };
                              }
                              return s;
                            });
                            onUpdateSignatures(updated);
                          }}
                          className={`w-auto px-1.5 h-5 flex items-center justify-center rounded transition-colors font-bold text-[9px] ${
                            (sig.ownerNameFontWeight || 700) === 700
                              ? 'bg-blue-100 text-blue-700 border border-blue-200' 
                              : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                          }`}
                          title="Plus épais"
                        >
                          Gras
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Usage Helper Guidelines */}
      <div className="bg-blue-50 border border-blue-100 text-blue-800 rounded-lg p-3 text-[10px] font-mono uppercase leading-relaxed">
        <span className="font-bold block mb-0.5">Comment poser sur le document ?</span>
        Choisissez un élément actif dans votre catalogue (en bleu), puis double-cliquez n'importe où sur l'éditeur de document pour l'apposer instantanément, ou utilisez le positionneur automatique.
      </div>
    </div>
  );
}

import React, { useState, useRef, useEffect } from "react";
import { importPdfAsEditableDocument, isPdfFile, isImageFile } from '../utils/pdfExtractor';
import { importPdfAsVisualDocument } from '../utils/pdfVisualExtractor';
import { extractFromWordFile, autoFormatExtractedText } from '../utils/contentExtractor';
import { 
  Upload, FileText, Sparkles, RefreshCw, FilePlus, BookOpen, 
  Sliders, Bot, ArrowRight, Check, PlusCircle, AlertCircle, Edit3, Layers,
  ChevronLeft, ChevronRight, Plus, Trash2, Scissors, Combine, Save, Database, History, HelpCircle, X, Wand2, Camera,
  FileUp, Palette, FolderArchive
} from "lucide-react";
import { useTranslation } from "react-i18next";
import localforage from "localforage";
import { ImportLoaderModal } from "./ImportLoaderModal";
import { compressAnyImportedAssetInBackground } from "../utils/documentCompressionEngine";
import { sanitizeRichHtml } from "../lib/sanitizeHtml";

// Create a dedicated storage space for imported drafts
const importsDb = localforage.createInstance({
  name: "SaisieIntelligente",
  storeName: "imported_drafts"
});

import { SmartDocument } from '../types';

interface ImportPanelProps {
  onInsertText: (text: string) => void;
  onReplaceContent: (text: string) => void;
  onCreateNewDocument: (title: string, content: string, charsPerPage?: number, coverImage?: string) => void;
  onImportVisualDocument?: (doc: SmartDocument) => void;
  onOpenAdministrativeBinder?: () => void;
}

interface ImportedDraft {
  id: string;
  name: string;
  pages: string[];
  currentPageIndex: number;
  fileType: string;
  createdAt: string;
  updatedAt: string;
}

export default function ImportPanel({ 
  onInsertText, 
  onReplaceContent, 
  onCreateNewDocument,
  onImportVisualDocument,
  onOpenAdministrativeBinder
}: ImportPanelProps) {
  const { t } = useTranslation();
  const [step, setStep] = useState<"upload" | "preview" | "personalize">("upload");
  const [personalizeMode, setPersonalizeMode] = useState<"ai" | "manual">("ai");
  
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [showExpertOptions, setShowExpertOptions] = useState(false);
  const [expertDomain, setExpertDomain] = useState("Général");
  const [customInstruction, setCustomInstruction] = useState("");

  // Storage state
  const [savedDrafts, setSavedDrafts] = useState<ImportedDraft[]>([]);
  const [currentDraftId, setCurrentDraftId] = useState<string | null>(null);
  const [isAutosaving, setIsAutosaving] = useState(false);

  const [isLoading, setIsLoading] = useState(false);
  const [loadingMsg, setLoadingMsg] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  
  // Document state
  const [fileDetails, setFileDetails] = useState<{ name: string; type: string } | null>(null);
  const [pages, setPages] = useState<string[]>([""]);
  const [currentPageIndex, setCurrentPageIndex] = useState<number>(0);
  const [extractedCoverImage, setExtractedCoverImage] = useState<string | null>(null);
  
  // AI personalization state
  const [aiCustomInstruction, setAiCustomInstruction] = useState("");
  const [aiPreset, setAiPreset] = useState<string | null>(null);
  const [applyToWholeDoc, setApplyToWholeDoc] = useState(false);
  
  // Dynamic pagination variables
  const [charsPerPage, setCharsPerPage] = useState<number>(1400);

  // Manual replacements state
  const [placeholders, setPlaceholders] = useState<string[]>([]);
  const [replacements, setReplacements] = useState<Record<string, string>>({});
  
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  // Dedicated Visual PDF (Canva-style) state and handler
  const [isVisualPdfLoading, setIsVisualPdfLoading] = useState(false);
  const [visualPdfStatus, setVisualPdfStatus] = useState("");
  const visualPdfInputRef = useRef<HTMLInputElement>(null);

  const handleVisualPdfSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      setError("Veuillez sélectionner un document PDF valide.");
      return;
    }
    setIsVisualPdfLoading(true);
    setVisualPdfStatus("Téléversement et affichage fidèle du PDF...");
    setError(null);
    try {
      const uniqueDocId = "doc_" + Date.now() + "_" + Math.random().toString(36).substring(2, 9);
      const pdfDoc = await importPdfAsEditableDocument(
        file,
        uniqueDocId,
        (msg) => setVisualPdfStatus(msg)
      );
      if (onImportVisualDocument) {
        onImportVisualDocument(pdfDoc);
      } else {
        onCreateNewDocument(pdfDoc.title, pdfDoc.content, undefined, undefined);
      }
    } catch (err: any) {
      console.error("PDF import error:", err);
      setError("Erreur lors de l'importation du PDF: " + (err.message || "Erreur de lecture"));
    } finally {
      setIsVisualPdfLoading(false);
      setVisualPdfStatus("");
      if (visualPdfInputRef.current) visualPdfInputRef.current.value = "";
    }
  };

  // Load saved drafts on mount
  useEffect(() => {
    loadSavedDrafts();
  }, []);

  const loadSavedDrafts = async () => {
    try {
      const keys = await importsDb.keys();
      const drafts: ImportedDraft[] = [];
      for (const key of keys) {
        const draft = await importsDb.getItem<ImportedDraft>(key);
        if (draft) drafts.push(draft);
      }
      // Sort by updatedAt descending
      drafts.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
      setSavedDrafts(drafts);
    } catch (err) {
      console.error("Erreur lors du chargement des brouillons importés :", err);
    }
  };

  // Autosave when pages, currentPageIndex, or fileDetails change
  useEffect(() => {
    if (step === "upload" || !fileDetails || pages.length === 0) return;

    const timer = setTimeout(() => {
      triggerAutosave();
    }, 1000); // Debounce autosave

    return () => clearTimeout(timer);
  }, [pages, currentPageIndex, fileDetails, step]);

  const triggerAutosave = async () => {
    if (!fileDetails) return;
    setIsAutosaving(true);
    
    const draftId = currentDraftId || "draft_" + Math.random().toString(36).substr(2, 9);
    if (!currentDraftId) {
      setCurrentDraftId(draftId);
    }

    const newDraft: ImportedDraft = {
      id: draftId,
      name: fileDetails.name,
      pages,
      currentPageIndex,
      fileType: fileDetails.type,
      createdAt: new Date().toISOString(), // Keep original if exists
      updatedAt: new Date().toISOString()
    };

    try {
      // Fetch existing if we want to preserve original createdAt
      const existing = await importsDb.getItem<ImportedDraft>(draftId);
      if (existing) {
        newDraft.createdAt = existing.createdAt;
      }
      
      await importsDb.setItem(draftId, newDraft);
      await loadSavedDrafts();
      
      setSuccessMsg("Modifications enregistrées automatiquement");
      setTimeout(() => setSuccessMsg(null), 3000);
    } catch (err) {
      console.error("Autosave failed:", err);
    } finally {
      setIsAutosaving(false);
    }
  };

  // Auto-scan for bracketed placeholders inside the active page
  useEffect(() => {
    const activeText = pages[currentPageIndex] || "";
    if (!activeText) {
      setPlaceholders([]);
      return;
    }
    
    // Regex matches [Something], [[Something]], {{Something}}
    const regex = /\[\[?([^\]]+)\]?\]|\{\{([^}]+)\}\}/g;
    const found: string[] = [];
    let match;
    
    while ((match = regex.exec(activeText)) !== null) {
      const placeholderName = (match[1] || match[2] || "").trim();
      if (placeholderName && !found.includes(placeholderName)) {
        found.push(placeholderName);
      }
    }
    
    setPlaceholders(found);
    
    // Initialize or keep existing replacements
    const initialReps: Record<string, string> = { ...replacements };
    found.forEach(p => {
      if (initialReps[p] === undefined) {
        initialReps[p] = "";
      }
    });
    setReplacements(initialReps);
  }, [pages, currentPageIndex]);

  // Clean raw HTML to plain text for parsing
  const cleanHtmlToPlainText = (html: string): string => {
    const temp = document.createElement("div");
    temp.innerHTML = sanitizeRichHtml(html);
    return temp.textContent || temp.innerText || "";
  };

  // Split long text or HTML into paragraphs/blocks, then pack them into pages
  const paginateText = (text: string, charsCount: number): string[] => {
    if (!text || !text.trim()) return [""];

    const isHtml = /<[a-z][\s\S]*>/i.test(text);
    let blocks: string[] = [];

    if (isHtml) {
      const rawBlocks = text.split(/(?=<(?:p|h[1-6]|div|table|ul|ol|blockquote)[\s>])/i);
      blocks = rawBlocks.map(b => b.trim()).filter(Boolean);
    } else {
      blocks = text.split(/\n+/).map(b => b.trim()).filter(Boolean);
    }

    if (blocks.length === 0) return [text];

    const paginated: string[] = [];
    let currentPageContent = "";

    blocks.forEach(block => {
      const glue = isHtml ? "" : "\n\n";
      if ((currentPageContent + glue + block).length > charsCount && currentPageContent.trim().length > 0) {
        paginated.push(currentPageContent.trim());
        currentPageContent = block;
      } else {
        if (currentPageContent.trim().length === 0) {
          currentPageContent = block;
        } else {
          currentPageContent += glue + block;
        }
      }
    });

    if (currentPageContent.trim().length > 0) {
      paginated.push(currentPageContent.trim());
    }

    return paginated.length > 0 ? paginated : [text];
  };

  // Re-paginate the entire document dynamically
  const handleRePaginate = () => {
    const fullText = pages.join("\n\n");
    const newPages = paginateText(fullText, charsPerPage);
    setPages(newPages);
    setCurrentPageIndex(0);
    setSuccessMsg(`Document re-paginé en ${newPages.length} page(s)`);
    setTimeout(() => setSuccessMsg(null), 3500);
  };

  // File drop/selection handler
  const handleFileSelection = (file: File) => {
    setPendingFile(file);
    setShowExpertOptions(false);
  };


  const compressImageFile = async (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const img = new Image();
      const objectUrl = URL.createObjectURL(file);
      
      const fallbackToFileReader = () => {
        URL.revokeObjectURL(objectUrl);
        const reader = new FileReader();
        reader.onload = (e) => resolve(e.target?.result as string);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      };

      img.onload = () => {
        try {
          URL.revokeObjectURL(objectUrl);
          const canvas = document.createElement('canvas');
          let { width, height } = img;
          const maxDim = 1500;
          if (width > maxDim || height > maxDim) {
            if (width > height) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            } else {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }
          }
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(img, 0, 0, width, height);
            resolve(canvas.toDataURL('image/jpeg', 0.8));
          } else {
            fallbackToFileReader();
          }
        } catch (err) {
          console.warn("Canvas compression failed, falling back to base64", err);
          fallbackToFileReader();
        }
      };
      
      img.onerror = (e) => {
        console.warn("Image load failed for compression, falling back to FileReader", e);
        fallbackToFileReader();
      };
      
      img.src = objectUrl;
    });
  };

  const processStandardImport = async (file: File) => {
    setError(null);
    setIsLoading(true);
    setLoadingMsg('Analyse du document...');
    setFileDetails({ name: file.name, type: file.type });
    setCurrentDraftId(null); // New import gets a new ID

    try {
      const compressedAsset = await compressAnyImportedAssetInBackground(file, "import_panel_standard");
      const workingFile = compressedAsset.optimizedFile;
      file = workingFile;

      const extension = file.name.split(".").pop()?.toLowerCase();
      const audioExtensions = ["mp3", "wav", "m4a", "ogg", "webm", "flac", "aac", "wma"];
      const imageExtensions = ["jpg", "jpeg", "png", "webp", "heic", "heif"];
      
      const isAudio = file.type.startsWith("audio/") || audioExtensions.includes(extension || "");
      const isImage = file.type.startsWith("image/") || imageExtensions.includes(extension || "");

      // Limites de taille de fichier pour éviter les dépassements de mémoire du serveur ou du navigateur
      const maxAudioSize = 10 * 1024 * 1024; // 10 Mo
      const maxPdfSize = 10 * 1024 * 1024;   // 10 Mo
      const maxDocxSize = 15 * 1024 * 1024;  // 15 Mo
      const maxImageSize = 10 * 1024 * 1024; // 10 Mo

      if (isAudio && file.size > maxAudioSize) {
        throw new Error(`Le fichier audio est trop volumineux (${(file.size / (1024 * 1024)).toFixed(1)} Mo). Pour garantir une transcription rapide par l'IA sans déconnexion, veuillez utiliser un fichier de moins de 10 Mo.`);
      }
      // Images are resized on the client-side to avoid memory limits and payload errors
      /* if (isImage && file.size > maxImageSize) {
        throw new Error(`L'image est trop volumineuse (${(file.size / (1024 * 1024)).toFixed(1)} Mo). Veuillez utiliser une image de moins de 10 Mo.`);
      } */
      if (extension === "pdf" && file.size > maxPdfSize) {
        throw new Error(`Le fichier PDF est trop volumineux (${(file.size / (1024 * 1024)).toFixed(1)} Mo). La taille maximale autorisée pour l'extraction de structure par l'IA est de 10 Mo.`);
      }
      if (extension === "docx" && file.size > maxDocxSize) {
        throw new Error(`Le fichier Word est trop volumineux (${(file.size / (1024 * 1024)).toFixed(1)} Mo). La taille maximale autorisée est de 15 Mo.`);
      }

      if (extension === "txt" || extension === "md" || extension === "html" || extension === "htm") {
        const reader = new FileReader();
        reader.onload = (e) => {
          const text = e.target?.result as string;
          const paginated = paginateText(text, charsPerPage);
          setPages(paginated);
          setCurrentPageIndex(0);
          setStep("preview");
          setIsLoading(false);
        };
        reader.onerror = () => {
          setError("Erreur de lecture du fichier texte/HTML.");
          setIsLoading(false);
        };
        reader.readAsText(file);
      } 
      else if (extension === "pdf") {
        setLoadingMsg("Téléversement et affichage fidèle du PDF...");
        const pdfDoc = await importPdfAsEditableDocument(file, undefined, (msg) => setLoadingMsg(msg));
        if (onImportVisualDocument) {
          onImportVisualDocument(pdfDoc);
        } else {
          onCreateNewDocument(pdfDoc.title, pdfDoc.content, undefined, undefined);
        }
        setIsLoading(false);
        setPendingFile(null);
        return;
      }
      else if (extension === "docx") {
        setLoadingMsg("Extraction et mise en forme du document Word (.docx)...");
        const wordResult = await extractFromWordFile(file);
        const extractedHtml = wordResult.formattedHtml || "";
        const plainFromDocx = (wordResult.rawText || extractedHtml)
          .replace(/<\/(p|div|h[1-6]|li|tr)>/gi, "\n\n")
          .replace(/<br\s*\/?>/gi, "\n")
          .replace(/<[^>]+>/g, " ")
          .replace(/[ \t]+/g, " ")
          .replace(/\n{3,}/g, "\n\n")
          .trim();
        const paginated = paginateText(plainFromDocx || extractedHtml, charsPerPage);
        setPages(paginated.length > 0 ? paginated : [extractedHtml]);
        setCurrentPageIndex(0);
        setPendingFile(file);
        setStep("preview");
        setIsLoading(false);
      }
      else if (isAudio) {
        const reader = new FileReader();
        reader.onload = async (e) => {
          try {
            const base64Data = e.target?.result as string;
            
            const response = await fetch("/api/gemini/transcribe", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ 
                audioData: base64Data,
                mimeType: file.type || `audio/${extension === "mp3" ? "mpeg" : (extension || "webm")}`
              })
            });

            if (!response.ok) {
              const err = await response.json();
              throw new Error(err.error || "Erreur de transcription de l'audio");
            }

            const data = await response.json();
            const paginated = paginateText(data.text || "", charsPerPage);
            setPages(paginated);
            setCurrentPageIndex(0);
            setStep("preview");
          } catch (err: any) {
            console.error("Audio Transcription error:", err);
            setError(err.message || "La transcription de l'audio par l'IA Simplify a échoué.");
          } finally {
            setIsLoading(false);
          }
        };
        reader.onerror = () => {
          setError("Erreur de lecture du fichier audio.");
          setIsLoading(false);
        };
        reader.readAsDataURL(file);
      }

      else if (isImage) {
        try {
          const base64Data = await compressImageFile(file);
          setExtractedCoverImage(base64Data);

          let extractedOcrText = "";
          try {
            const response = await fetch("/api/gemini/ocr", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ 
                image: base64Data,
                mimeType: base64Data.startsWith("data:image/jpeg") ? "image/jpeg" : (file.type || "image/jpeg")
              })
            });
            if (response.ok) {
              const data = await response.json();
              extractedOcrText = data.text || "";
            }
          } catch (ocrErr) {
            console.warn("Image OCR non disponible, ouverture directe de l'image:", ocrErr);
          }

          const paginated = paginateText(extractedOcrText, charsPerPage);
          setPages(paginated);
          setCurrentPageIndex(0);
          setStep("preview");
        } catch (err: any) {
          console.error("Image import error:", err);
          setError(err.message || "Erreur lors du chargement de l'image.");
        } finally {
          setIsLoading(false);
        }
      }
      else {
        throw new Error("Format non pris en charge. PDF, DOCX, TXT, MD, Images ou Audio uniquement.");
      }
    } catch (err: any) {
      console.error(err);
      setError(err.message || "Une erreur est survenue lors de l'importation.");
      setIsLoading(false);
    }
  };

  const processSmartImport = async (file: File, domain: string) => {
    setError(null);
    setIsLoading(true);
    setFileDetails({ name: file.name, type: file.type });
    setCurrentDraftId(null);
    
    try {
      const compressedAsset = await compressAnyImportedAssetInBackground(file, "import_panel_smart");
      file = compressedAsset.optimizedFile;

      if (file.type.startsWith("image/") || file.name.match(/\.(jpg|jpeg|png|webp|heic|heif)$/i)) {
        try {
          const base64Data = await compressImageFile(file);
          const response = await fetch("/api/gemini/analyze-document", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ 
              fileData: base64Data,
              mimeType: base64Data.startsWith("data:image/jpeg") ? "image/jpeg" : (file.type || "image/jpeg"),
              domain: domain,
              customInstruction: customInstruction
            })
          });
          if (!response.ok) {
            const err = await response.json();
            throw new Error(err.error || "Erreur d'analyse experte");
          }
          const data = await response.json();
          setExtractedCoverImage(base64Data);
          const paginated = paginateText(data.text || "", charsPerPage);
          setPages(paginated);
          setCurrentPageIndex(0);
          setStep("preview");
        } catch (err: any) {
          console.error("Expert Analysis error:", err);
          setError(err.message || "L'Analyse Experte a échoué.");
          setPendingFile(null);
        } finally {
          setIsLoading(false);
        }
      } else {
        const reader = new FileReader();
        reader.onload = async (e) => {
          try {
            const base64Data = e.target?.result as string;
            
            const response = await fetch("/api/gemini/analyze-document", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ 
                fileData: base64Data,
                mimeType: file.type || 'application/pdf',
                domain: domain, customInstruction: customInstruction
              })
            });
          
            if (!response.ok) {
              const err = await response.json();
              throw new Error(err.error || "Erreur d'analyse experte");
            }
            const data = await response.json();
            
            if (file.type.startsWith("image/")) {
              setExtractedCoverImage(base64Data);
            }
            
            const paginated = paginateText(data.text || "", charsPerPage);
            setPages(paginated);
            setCurrentPageIndex(0);
            setStep("preview");
          } catch (err: any) {
            console.error("Expert Analysis error:", err);
            setError(err.message || "L'Analyse Experte a échoué.");
            setPendingFile(null);
          } finally {
            setIsLoading(false);
          }
        };
        reader.onerror = () => {
          setError("Impossible de lire le fichier");
          setIsLoading(false);
        };
        reader.readAsDataURL(file);
      }
  } catch (err: any) {
      console.error(err);
      setError(err.message || "Une erreur est survenue lors de l'analyse.");
      setPendingFile(null);
      setIsLoading(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) handleFileSelection(file);
    e.target.value = "";
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (file) handleFileSelection(file);
  };

  // Resume editing a saved draft from user storage space
  const resumeDraft = (draft: ImportedDraft) => {
    setFileDetails({ name: draft.name, type: draft.fileType });
    setPages(draft.pages.length > 0 ? draft.pages : [""]);
    setCurrentPageIndex(draft.currentPageIndex < draft.pages.length ? draft.currentPageIndex : 0);
    setCurrentDraftId(draft.id);
    setStep("preview");
    setError(null);
  };

  // Delete draft from user storage
  const deleteDraft = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirm("Voulez-vous vraiment supprimer ce document du stockage ?")) return;
    try {
      await importsDb.removeItem(id);
      if (currentDraftId === id) {
        handleReset();
      } else {
        await loadSavedDrafts();
      }
    } catch (err) {
      console.error("Failed to delete draft:", err);
    }
  };

  // Page manipulation helpers
  const handlePageTextChange = (text: string) => {
    const updated = [...pages];
    updated[currentPageIndex] = text;
    setPages(updated);
  };

  const addEmptyPage = () => {
    const updated = [...pages];
    updated.splice(currentPageIndex + 1, 0, "");
    setPages(updated);
    setCurrentPageIndex(currentPageIndex + 1);
  };

  const deleteCurrentPage = () => {
    if (pages.length <= 1) {
      setError("Un document doit posséder au moins une page.");
      return;
    }
    const updated = [...pages];
    updated.splice(currentPageIndex, 0);
    const newPages = pages.filter((_, idx) => idx !== currentPageIndex);
    setPages(newPages);
    setCurrentPageIndex(Math.max(0, currentPageIndex - 1));
  };

  const splitPage = () => {
    const text = pages[currentPageIndex] || "";
    const halfIndex = Math.floor(text.length / 2);
    const part1 = text.substring(0, halfIndex);
    const part2 = text.substring(halfIndex);

    const updated = [...pages];
    updated[currentPageIndex] = part1;
    updated.splice(currentPageIndex + 1, 0, part2);
    setPages(updated);
    setCurrentPageIndex(currentPageIndex + 1);
    setSuccessMsg("Page scindée en deux parties");
    setTimeout(() => setSuccessMsg(null), 2500);
  };

  const mergeWithNext = () => {
    if (currentPageIndex >= pages.length - 1) {
      setError("Il n'y a pas de page suivante à fusionner.");
      return;
    }
    const updated = [...pages];
    updated[currentPageIndex] = updated[currentPageIndex] + "\n\n" + updated[currentPageIndex + 1];
    updated.splice(currentPageIndex + 1, 1);
    setPages(updated);
    setSuccessMsg("Page fusionnée avec la suivante");
    setTimeout(() => setSuccessMsg(null), 2500);
  };

  // AI-powered personalization (active page or whole document)
  const handleAIPersonalization = async (presetText?: string) => {
    setIsLoading(true);
    setError(null);
    
    const instruction = presetText || aiCustomInstruction;
    if (!instruction.trim()) {
      setError("Veuillez saisir une consigne de personnalisation pour l'IA.");
      setIsLoading(false);
      return;
    }

    const textToProcess = applyToWholeDoc ? pages.join("\n\n") : pages[currentPageIndex];

    try {
      const response = await fetch("/api/gemini/personalize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          documentText: textToProcess,
          customStyleInstruction: instruction
        })
      });

      if (!response.ok) {
        const err = await response.json();
        throw new Error(err.error || "La personnalisation IA a échoué.");
      }

      const data = await response.json();
      
      if (applyToWholeDoc) {
        // Re-paginate the returned bulk personalized text
        const processedPages = paginateText(data.personalizedText, charsPerPage);
        setPages(processedPages);
        setCurrentPageIndex(0);
        setSuccessMsg("Document complet personnalisé par l'IA");
      } else {
        // Update only active page
        const updated = [...pages];
        updated[currentPageIndex] = data.personalizedText;
        setPages(updated);
        setSuccessMsg("Page active personnalisée par l'IA");
      }
      setTimeout(() => setSuccessMsg(null), 3000);
      setStep("preview");
    } catch (err: any) {
      console.error(err);
      setError(err.message || "Erreur de communication avec l'IA. Veuillez réessayer.");
    } finally {
      setIsLoading(false);
    }
  };

  // Manual placeholder replacements application
  const applyManualReplacements = () => {
    const updated = [...pages];

    const replaceInText = (text: string): string => {
      let result = text;
      Object.entries(replacements).forEach(([key, value]) => {
        if (!value.trim()) return;
        const escapedKey = key.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
        const regex = new RegExp(`\\[\\[?${escapedKey}\\]?\\]|\\{\\{${escapedKey}\\}\\}`, 'g');
        result = result.replace(regex, value);
      });
      return result;
    };

    if (applyToWholeDoc) {
      const processed = updated.map(p => replaceInText(p));
      setPages(processed);
      setSuccessMsg("Variables remplacées dans tout le document !");
    } else {
      updated[currentPageIndex] = replaceInText(updated[currentPageIndex]);
      setPages(updated);
      setSuccessMsg("Variables remplacées dans la page active !");
    }

    setTimeout(() => setSuccessMsg(null), 3000);
  };

  // Export actions to main canvas with clean readable typography and Markdown-to-HTML formatting
  const formatTextForInsert = (text: string): string => {
    const raw = (text || "").trim();
    if (!raw) return "<p class=\"mb-4 leading-relaxed text-slate-900\"></p>";
    if (raw.includes("<p") || raw.includes("<div") || raw.includes("<h1") || raw.includes("<h2") || raw.includes("<table")) {
      return raw;
    }

    const escapeHtml = (str: string) =>
      str
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");

    const formatInlineMarkdown = (line: string) =>
      escapeHtml(line)
        .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
        .replace(/\*([^*]+)\*/g, "<em>$1</em>")
        .replace(/`([^`]+)`/g, "<code>$1</code>");

    // If text uses Markdown headings, lists, or bold markers, convert cleanly to structured HTML
    if (/^(#{1,4}\s|[-*•]\s|\d+\.\s|\|.+\|)/m.test(raw) || raw.includes("**")) {
      const lines = raw.split(/\r?\n/);
      const htmlBlocks: string[] = [];
      let inList = false;

      const closeList = () => {
        if (inList) {
          htmlBlocks.push("</ul>");
          inList = false;
        }
      };

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line) {
          closeList();
          continue;
        }
        if (/^#{1}\s+/.test(line)) {
          closeList();
          htmlBlocks.push(
            `<h1 style="font-size:18pt;font-weight:800;color:#0f172a;margin:14px 0 8px 0;line-height:1.3;">${formatInlineMarkdown(line.replace(/^#{1}\s+/, ""))}</h1>`
          );
        } else if (/^#{2}\s+/.test(line)) {
          closeList();
          htmlBlocks.push(
            `<h2 style="font-size:15pt;font-weight:700;color:#1e293b;margin:12px 0 6px 0;line-height:1.35;">${formatInlineMarkdown(line.replace(/^#{2}\s+/, ""))}</h2>`
          );
        } else if (/^#{3,4}\s+/.test(line)) {
          closeList();
          htmlBlocks.push(
            `<h3 style="font-size:13pt;font-weight:700;color:#334155;margin:10px 0 4px 0;line-height:1.4;">${formatInlineMarkdown(line.replace(/^#{3,4}\s+/, ""))}</h3>`
          );
        } else if (/^[-*•]\s+/.test(line)) {
          if (!inList) {
            htmlBlocks.push('<ul style="margin:8px 0 12px 20px;list-style-type:disc;color:#0f172a;line-height:1.6;">');
            inList = true;
          }
          htmlBlocks.push(`<li style="margin-bottom:4px;">${formatInlineMarkdown(line.replace(/^[-*•]\s+/, ""))}</li>`);
        } else {
          closeList();
          htmlBlocks.push(
            `<p style="margin:0 0 10px 0;line-height:1.65;color:#0f172a;font-size:11.5pt;">${formatInlineMarkdown(line)}</p>`
          );
        }
      }
      closeList();
      return htmlBlocks.join("\n");
    }

    return autoFormatExtractedText(raw).formattedHtml;
  };

  const handleInsertActivePage = () => {
    onInsertText(formatTextForInsert(pages[currentPageIndex]));
  };

  const handleReplaceActiveDoc = () => {
    const formatted = pages.map(p => formatTextForInsert(p));
    onReplaceContent(JSON.stringify(formatted));
  };

  const handleCreateNewDraft = () => {
    const formatted = pages.map(p => formatTextForInsert(p));
    const docTitle = fileDetails ? `Import - ${fileDetails.name.split('.')[0]}` : "Document Importé";
    onCreateNewDocument(docTitle, JSON.stringify(formatted), undefined, extractedCoverImage || undefined);
  };

  const handleReset = () => {
    setStep("upload");
    setPages([""]);
    setCurrentPageIndex(0);
    setFileDetails(null);
    setCurrentDraftId(null);
    setExtractedCoverImage(null);
    setError(null);
    setSuccessMsg(null);
    setAiCustomInstruction("");
    setAiPreset(null);
    setPlaceholders([]);
    setReplacements({});
  };

  const aiPresets = [
    { label: "Style Juridique Contractuel", desc: "Formel, précis et structuré", prompt: "Réécris ce document dans un style hautement juridique, formel, précis et élégant. Renforce la rigueur des clauses et expressions sans omettre de détails." },
    { label: "Vulgarisation Simple", desc: "Clair pour les non-initiés", prompt: "Reformule ce texte de manière fluide et simple, accessible à tous, tout en préservant le sens professionnel original." },
    { label: "Proposition Commerciale", desc: "Persuasif et engageant", prompt: "Améliore ce texte pour lui donner une touche persuasive, valorisante et dynamique, idéale pour une présentation commerciale." },
    { label: "Correction d'Orthographe", desc: "Syntaxe et grammaire soignées", prompt: "Corrige parfaitement l'orthographe, la ponctuation, la grammaire et le niveau de vocabulaire de ce document." }
  ];

  return (
    <div className="space-y-4 flex flex-col h-full bg-white text-slate-800">
      <ImportLoaderModal 
        isOpen={isVisualPdfLoading || isLoading}
        title="Traitement du Document PDF"
        progressMessage={visualPdfStatus || loadingMsg || "Extraction et affichage fidèle du PDF..."}
        subMessage="Conversion et mise en page..."
      />
      
      {/* Header Panel */}
      <div className="flex items-center justify-between pb-3 border-b border-slate-100 shrink-0">
        <div className="flex items-center space-x-2.5">
          <div className="bg-indigo-50 p-1.5 rounded-lg text-indigo-600">
            <BookOpen size={16} />
          </div>
          <div>
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-700">Import & Analyse IA</h2>
            <p className="text-[10px] text-slate-400">Extraction, analyse experte et structuration par IA</p>
          </div>
        </div>

        {isAutosaving && (
          <div className="flex items-center space-x-1 text-[10px] text-emerald-600 font-bold bg-emerald-50 px-2 py-0.5 rounded-full animate-pulse">
            <Save size={10} />
            <span>Sauvegarde auto...</span>
          </div>
        )}
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-800 rounded-sm p-3 text-xs flex items-start space-x-2 shrink-0">
          <AlertCircle size={14} className="shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {successMsg && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-sm p-2.5 text-[11px] font-medium flex items-center space-x-1.5 shrink-0 animate-fade-in">
          <Check size={13} className="text-emerald-600 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* STEP 1: UPLOAD & USER STORAGE SPACE */}
      {step === "upload" && (
        <div className="flex-1 flex flex-col space-y-4 overflow-y-auto pr-1">
          <div className="text-xs text-slate-500 leading-relaxed bg-slate-50 p-3 rounded-sm border border-slate-200">
            <strong>Assistant d'Importation :</strong> Importez vos fichiers (PDF, Word, Texte, Image, Audio) pour les traiter selon vos besoins. Choisissez l'<strong>Extraction Standard</strong> pour récupérer le contenu original, ou l'<strong>Analyse Experte</strong> pour laisser l'IA structurer vos données (résumés, tableaux) selon votre domaine métier.
          </div>

          <input 
            type="file" 
            ref={fileInputRef} 
            onChange={handleFileChange} onClick={(e) => { (e.target as any).value = ''; }} 
            accept=".pdf,.docx,.txt,.md,.mp3,.wav,.m4a,.ogg,.webm,.flac,.aac,.wma,audio/*,image/*,.png,.jpg,.jpeg,.webp" 
            className="hidden" 
          />
          <input 
            type="file" 
            ref={cameraInputRef} 
            onChange={handleFileChange} onClick={(e) => { (e.target as any).value = ''; }} 
            accept="image/*"
            capture="environment"
            className="hidden" 
          />
          <input 
            type="file" 
            ref={visualPdfInputRef} 
            onChange={handleVisualPdfSelect} onClick={(e) => { (e.target as any).value = ''; }} 
            accept="application/pdf,.pdf" 
            className="hidden" 
          />

          {/* DEDICATED PDF IMPORTER CARD */}
          {!pendingFile && (
            <div className="bg-gradient-to-r from-blue-500/10 via-indigo-500/10 to-purple-500/10 border-2 border-blue-200 dark:border-blue-800/60 rounded-xl p-4 shadow-xs space-y-3">
              <div className="flex items-start space-x-3">
                <div className="p-2.5 bg-blue-600 text-white rounded-lg shadow-xs shrink-0 mt-0.5">
                  <FileText size={20} />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center space-x-2">
                    <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm">
                      Téléverser un Document PDF
                    </h3>
                    <span className="text-[9px] bg-blue-100 text-blue-800 font-bold px-1.5 py-0.5 rounded-full">
                      100% Fidèle & Prêt à Personnaliser
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                    Affiche votre PDF original sans aucune altération (textes, polices, couleurs et mise en page 100% préservés), prêt à être signé, annoté et personnalisé dans l'espace de travail.
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={isVisualPdfLoading}
                onClick={() => visualPdfInputRef.current?.click()}
                className="w-full bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-bold text-xs py-2.5 px-4 rounded-lg shadow-sm hover:shadow flex items-center justify-center space-x-2 transition-all cursor-pointer disabled:opacity-50"
              >
                {isVisualPdfLoading ? (
                  <>
                    <RefreshCw size={15} className="animate-spin" />
                    <span>{visualPdfStatus || "Téléversement et affichage du PDF..."}</span>
                  </>
                ) : (
                  <>
                    <FileUp size={15} />
                    <span>Sélectionner un fichier PDF à téléverser et personnaliser</span>
                  </>
                )}
              </button>
            </div>
          )}

          {/* DEDICATED ADMINISTRATIVE BINDER / REGROUPEMENT FLIPBOOK CARD */}
          {onOpenAdministrativeBinder && !pendingFile && (
            <div className="bg-gradient-to-r from-amber-500/15 via-orange-500/10 to-amber-600/15 border-2 border-amber-300 dark:border-amber-700/60 rounded-xl p-4 shadow-xs space-y-3">
              <div className="flex items-start space-x-3">
                <div className="p-2.5 bg-gradient-to-br from-amber-600 to-amber-800 text-white rounded-lg shadow-xs shrink-0 mt-0.5">
                  <FolderArchive size={20} />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center space-x-2">
                    <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm">
                      Regrouper des Documents Administratifs
                    </h3>
                    <span className="text-[9px] bg-amber-100 text-amber-900 font-extrabold px-1.5 py-0.5 rounded-full uppercase tracking-wider">
                      Nouveau • Flipbook
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                    Rassemblez facilement plusieurs pièces (Acte de naissance, Carte Nationale d'Identité, diplômes, factures) en un classeur officiel unique ou Flipbook 3D interactif avec page de couverture et sommaire automatique.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onOpenAdministrativeBinder}
                className="w-full bg-gradient-to-r from-amber-600 to-amber-700 hover:from-amber-700 hover:to-amber-800 text-white font-bold text-xs py-2.5 px-4 rounded-lg shadow-sm hover:shadow flex items-center justify-center space-x-2 transition-all cursor-pointer ring-2 ring-amber-400/30 active:scale-98"
              >
                <FolderArchive size={15} />
                <span>Ouvrir l'outil de Regroupement (Dossier Flipbook)</span>
              </button>
            </div>
          )}

          {pendingFile ? (
            <div className="bg-white border border-slate-200 rounded-lg p-5 shadow-sm space-y-4 relative">
                <button onClick={() => setPendingFile(null)} className="absolute top-3 right-3 text-slate-400 hover:text-slate-600 p-1">
                  <X size={16} />
                </button>
                
                {/* File Verification & Identification */}
                {(() => {
                  const isPdf = isPdfFile(pendingFile);
                  const isImage = isImageFile(pendingFile);

                  return (
                    <div className="space-y-3">
                      <div className="text-center space-y-1 border-b border-slate-100 pb-3">
                        <div className="flex justify-center mb-1.5">
                          {isPdf ? (
                            <div className="p-3 bg-blue-50 text-blue-600 rounded-xl">
                              <FileText size={32} />
                            </div>
                          ) : isImage ? (
                            <div className="p-3 bg-purple-50 text-purple-600 rounded-xl">
                              <Camera size={32} />
                            </div>
                          ) : (
                            <div className="p-3 bg-slate-100 text-slate-600 rounded-xl">
                              <FileText size={32} />
                            </div>
                          )}
                        </div>
                        <h3 className="font-bold text-slate-800 text-sm truncate max-w-[280px] mx-auto">{pendingFile.name}</h3>
                        <p className="text-xs text-slate-500">{(pendingFile.size / 1024 / 1024).toFixed(2)} Mo</p>
                      </div>

                      {/* Format Verification Badge */}
                      {isPdf ? (
                        <div className="p-3 bg-blue-50/80 border border-blue-200 rounded-lg flex items-start space-x-2.5 text-left">
                          <div className="p-1.5 bg-blue-600 text-white rounded-md shrink-0 mt-0.5">
                            <Check size={14} />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-bold text-blue-900">Format vérifié : Document PDF Original</div>
                            <p className="text-[11px] text-blue-700 mt-0.5 leading-snug">
                              Le document PDF sera affiché intégralement comme l'original (images, graphismes, blocs de texte), avec modification directe du texte (aucun doublon) et lecture Flipbook 3D.
                            </p>
                          </div>
                        </div>
                      ) : isImage ? (
                        <div className="p-3 bg-purple-50/80 border border-purple-200 rounded-lg flex items-start space-x-2.5 text-left">
                          <div className="p-1.5 bg-purple-600 text-white rounded-md shrink-0 mt-0.5">
                            <Camera size={14} />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-bold text-purple-900">Format vérifié : Fichier Image</div>
                            <p className="text-[11px] text-purple-700 mt-0.5 leading-snug">
                              Ce fichier est une image (photo ou document scanné). Vous pouvez transcrire son texte par OCR IA pour le modifier, ou l'utiliser comme image.
                            </p>
                          </div>
                        </div>
                      ) : (
                        <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 flex items-center space-x-2">
                          <FileText size={16} className="text-slate-500" />
                          <span>Format vérifié : Document texte / bureautique</span>
                        </div>
                      )}
                    </div>
                  );
                })()}

                {isLoading ? (
                  <div className="flex flex-col items-center justify-center py-6 space-y-3">
                    <RefreshCw size={24} className="text-blue-600 animate-spin" />
                    <p className="text-xs font-medium text-slate-600">{loadingMsg || "Traitement en cours..."}</p>
                  </div>
                ) : (
                  <div className="flex flex-col gap-2.5 pt-1">
                    {/* PDF specific action */}
                    {(pendingFile?.type === 'application/pdf' || pendingFile?.name.toLowerCase().endsWith('.pdf')) && (
                      <button 
                        onClick={async () => {
                          setIsLoading(true);
                          setLoadingMsg("Chargement du PDF original...");
                          try {
                            const pdfDoc = await importPdfAsEditableDocument(
                              pendingFile!,
                              undefined,
                              (msg) => setLoadingMsg(msg)
                            );
                            if (onImportVisualDocument) {
                              onImportVisualDocument(pdfDoc);
                            } else {
                              onCreateNewDocument(pdfDoc.title, pdfDoc.content, undefined, undefined);
                            }
                            setPendingFile(null);
                          } catch (err: any) {
                            console.error("PDF import error:", err);
                            setError("Erreur lors de l'importation du PDF : " + (err.message || "Erreur de lecture"));
                          } finally {
                            setIsLoading(false);
                            setLoadingMsg("");
                          }
                        }}
                        className="flex flex-col text-left p-3.5 rounded-lg border-2 border-blue-500 hover:border-blue-600 bg-blue-50/40 hover:bg-blue-50 transition-all group cursor-pointer shadow-xs"
                      >
                        <div className="flex items-center space-x-2 mb-1">
                          <div className="p-1.5 bg-blue-600 text-white rounded-md group-hover:scale-105 transition-transform">
                            <FileText size={16} />
                          </div>
                          <span className="font-bold text-sm text-slate-900">Ouvrir & Modifier le PDF Original</span>
                          <span className="text-[9px] bg-blue-600 text-white font-bold px-2 py-0.5 rounded-full ml-auto">Fidèle & Modifiable</span>
                        </div>
                        <p className="text-[11px] text-slate-600 leading-relaxed">
                          Affiche le PDF intégralement comme l'original avec son texte modifiable directement et accès au <strong>Flipbook 3D</strong>.
                        </p>
                      </button>
                    )}

                    {/* Image specific action (OCR) */}
                    {(pendingFile?.type.startsWith("image/") || /\.(jpg|jpeg|png|webp|gif|svg|bmp)$/i.test(pendingFile?.name || "")) && (
                      <button 
                        onClick={() => processStandardImport(pendingFile!)}
                        className="flex flex-col text-left p-3.5 rounded-lg border-2 border-purple-400 hover:border-purple-600 bg-purple-50/40 hover:bg-purple-50 transition-all group cursor-pointer shadow-xs"
                      >
                        <div className="flex items-center space-x-2 mb-1">
                          <div className="p-1.5 bg-purple-600 text-white rounded-md group-hover:scale-105 transition-transform">
                            <Sparkles size={16} />
                          </div>
                          <span className="font-bold text-sm text-slate-900">Reconnaissance de texte (OCR IA)</span>
                          <span className="text-[9px] bg-purple-600 text-white font-bold px-2 py-0.5 rounded-full ml-auto">Vers Document</span>
                        </div>
                        <p className="text-[11px] text-slate-600 leading-relaxed">
                          Lit et retranscrit tout le texte de l'image pour créer des pages de document directement modifiables.
                        </p>
                      </button>
                    )}

                    {/* Standard Extraction for other files */}
                    {!pendingFile?.name.toLowerCase().endsWith('.pdf') && !pendingFile?.type.startsWith("image/") && (
                      <button 
                        onClick={() => processStandardImport(pendingFile!)}
                        className="flex flex-col text-left p-3 rounded-lg border border-slate-200 hover:border-blue-400 hover:bg-blue-50/50 transition-all group"
                      >
                        <div className="flex items-center space-x-2 mb-1.5">
                          <div className="p-1.5 bg-blue-100 text-blue-700 rounded-md group-hover:scale-110 transition-transform">
                            <FileText size={16} />
                          </div>
                          <span className="font-bold text-sm text-slate-800">Extraction Standard</span>
                        </div>
                        <p className="text-[10px] text-slate-500 leading-relaxed">
                          Restitue fidèlement le contenu original du document. Idéal pour de l'archivage ou de la relecture.
                        </p>
                      </button>
                    )}

                    {/* Option: Analyse Experte IA */}
                    <div className={`flex flex-col rounded-lg border transition-all overflow-hidden ${showExpertOptions ? 'border-indigo-400 ring-1 ring-indigo-400' : 'border-slate-200 hover:border-indigo-300'}`}>
                      <button 
                        onClick={() => setShowExpertOptions(!showExpertOptions)}
                        className="flex flex-col text-left p-3 hover:bg-indigo-50/30 transition-colors group w-full"
                      >
                        <div className="flex items-center space-x-2 mb-1">
                          <div className="p-1.5 bg-indigo-100 text-indigo-700 rounded-md group-hover:scale-105 transition-transform">
                            <Wand2 size={16} />
                          </div>
                          <span className="font-bold text-sm text-slate-800">Restructuration & Analyse IA</span>
                        </div>
                        <p className="text-[10px] text-slate-500 leading-relaxed">
                          L'IA analyse le fichier pour synthétiser, traduire, réorganiser ou corriger les données.
                        </p>
                      </button>
                      
                      {showExpertOptions && (
                        <div className="p-3 bg-indigo-50/30 border-t border-indigo-100 space-y-2.5">
                          <label className="text-[10px] font-bold text-slate-600 uppercase tracking-wider">Instructions pour l'IA (optionnel)</label>
                          <textarea
                            value={customInstruction}
                            onChange={(e) => setCustomInstruction(e.target.value)}
                            placeholder="Ex: Traduis ce document, classe les données dans un tableau, reformule..."
                            className="w-full text-xs p-2 bg-white border border-indigo-200 rounded-md focus:outline-none focus:ring-1 focus:ring-indigo-400 resize-none min-h-[60px]"
                          />
                          
                          <label className="text-[10px] font-bold text-slate-600 uppercase tracking-wider mt-2 block">Domaine d'analyse</label>
                          <select 
                            value={expertDomain}
                            onChange={(e) => setExpertDomain(e.target.value)}
                            className="w-full text-xs p-2 bg-white border border-indigo-200 rounded-md focus:outline-none focus:ring-1 focus:ring-indigo-400"
                          >
                            <option value="Général">🏢 Général (Synthèse, Structuration)</option>
                            <option value="Médical">👩‍⚕️ Médical (Anamnèse, Constantes)</option>
                            <option value="Finance">📊 Finance & Comptabilité (Bilans, KPIs)</option>
                            <option value="Sciences">📐 Mathématiques & Sciences (Formules)</option>
                          </select>

                          <button 
                            onClick={() => processSmartImport(pendingFile!, expertDomain)}
                            className="w-full bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold py-2 rounded-md transition-colors flex items-center justify-center space-x-2 shadow-xs cursor-pointer"
                          >
                            <Sparkles size={14} />
                            <span>Lancer l'Analyse IA</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                )}
            </div>
          ) : (
            <>
            <div
              onDragOver={handleDragOver}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[140px] border-2 border-dashed border-slate-300 hover:border-indigo-500 hover:bg-slate-50/50 rounded-lg flex flex-col items-center justify-center p-5 text-center cursor-pointer transition-all space-y-2.5"
            >
              <>
                <Upload size={26} className="text-slate-400 animate-bounce" />
                <div className="space-y-0.5">
                  <span className="text-xs font-bold text-slate-700 block">Glissez-déposez un document, une image ou un audio ici</span>
                  <span className="text-[10px] text-slate-400 block">ou cliquez pour choisir un fichier</span>
                </div>
                <div className="flex justify-center space-x-1 text-[8px] font-bold text-slate-400 uppercase tracking-widest pt-1">
                  <span className="px-1.5 py-0.5 bg-slate-100 rounded-sm">PDF</span>
                  <span className="px-1.5 py-0.5 bg-slate-100 rounded-sm">DOCX</span>
                  <span className="px-1.5 py-0.5 bg-indigo-50 text-indigo-600 rounded-sm">IMAGE</span>
                  <span className="px-1.5 py-0.5 bg-purple-50 text-purple-600 rounded-sm">AUDIO</span>
                </div>
              </>
            </div>
            
            <button
              type="button"
              onClick={() => cameraInputRef.current?.click()}
              className="w-full mt-2 bg-slate-800 hover:bg-slate-900 text-white p-3 rounded-lg text-xs font-bold uppercase tracking-wider flex items-center justify-center space-x-2 transition-all shadow-sm cursor-pointer"
            >
              <Camera size={16} />
              <span>Scanner avec l'appareil photo</span>
            </button>

            {onOpenAdministrativeBinder && (
              <button
                type="button"
                onClick={onOpenAdministrativeBinder}
                className="w-full mt-2 bg-gradient-to-r from-amber-600 via-amber-700 to-amber-800 hover:from-amber-700 hover:to-amber-900 text-white p-3 rounded-lg text-xs font-extrabold flex items-center justify-center space-x-2 transition-all shadow-md ring-2 ring-amber-400/30 cursor-pointer"
                title="Rassembler vos pièces administratives (Acte de naissance, CNI, justificatifs...) en un classeur Flipbook 3D"
              >
                <FolderArchive size={16} />
                <span>Rassembler mes documents (Flipbook 3D)</span>
              </button>
            )}
            </>
          )}

          {/* USER STORAGE SPACE / BRUILLONS IMPORTÉS */}
          <div className="space-y-2 pt-2 border-t border-slate-100 flex-1 flex flex-col min-h-[200px]">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center space-x-1">
                <Database size={11} className="text-indigo-500" />
                <span>Espace de Stockage Utilisateur ({savedDrafts.length})</span>
              </span>
            </div>

            {savedDrafts.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center border border-dashed border-slate-200 rounded-lg p-6 text-center text-slate-400 space-y-2 bg-slate-50/30">
                <History size={20} className="opacity-50" />
                <div className="space-y-0.5">
                  <p className="text-xs font-semibold">Aucun document importé</p>
                  <p className="text-[9px] max-w-[200px] leading-normal">Les documents que vous importez et modifiez apparaîtront ici automatiquement.</p>
                </div>
              </div>
            ) : (
              <div className="space-y-2 overflow-y-auto max-h-[250px] pr-1 flex-1">
                {savedDrafts.map((draft) => (
                  <div
                    key={draft.id}
                    onClick={() => resumeDraft(draft)}
                    className="p-3 border border-slate-200 hover:border-indigo-400 hover:bg-slate-50/50 rounded-lg cursor-pointer transition-all flex items-center justify-between group"
                  >
                    <div className="space-y-1 min-w-0 flex-1 pr-2">
                      <div className="flex items-center space-x-1.5">
                        <FileText size={13} className="text-slate-500 shrink-0" />
                        <span className="text-xs font-bold text-slate-700 truncate block">
                          {draft.name}
                        </span>
                      </div>
                      <div className="flex items-center space-x-2 text-[9px] font-semibold text-slate-400">
                        <span className="bg-slate-100 text-slate-600 px-1 py-0.2 rounded font-mono">
                          {draft.pages.length} page(s)
                        </span>
                        <span>•</span>
                        <span>Mise à jour : {new Date(draft.updatedAt).toLocaleDateString("fr-FR")}</span>
                      </div>
                    </div>
                    
                    <button
                      onClick={(e) => deleteDraft(draft.id, e)}
                      className="text-slate-400 hover:text-red-600 p-1 rounded-md opacity-0 group-hover:opacity-100 hover:bg-slate-100 transition-all cursor-pointer"
                      title="Supprimer du stockage"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* STEP 2: MULTI-PAGE VIEW & EDIT OPTIONS */}
      {step !== "upload" && (
        <div className="flex-1 flex flex-col space-y-3 min-h-0 overflow-y-auto pr-1">
          
          {/* Top Info Banner */}
          <div className="flex items-center justify-between bg-slate-50 border border-slate-200 rounded-lg p-2 text-xs shrink-0">
            <div className="flex items-center space-x-2 truncate">
              <FileText size={14} className="text-indigo-600" />
              <span className="font-bold text-slate-700 truncate">{fileDetails?.name}</span>
            </div>
            <button 
              onClick={handleReset}
              className="text-[9px] font-bold text-red-500 hover:text-red-700 uppercase tracking-wider pl-2 shrink-0 border-l border-slate-200 cursor-pointer"
            >
              Fermer l'import
            </button>
          </div>

          {/* PAGE NAVIGATION SYSTEM */}
          <div className="bg-slate-900 text-white rounded-lg p-3 shrink-0 space-y-2.5 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-extrabold uppercase tracking-widest text-indigo-300">
                Navigation du Document
              </span>
              <span className="text-xs font-bold bg-slate-800 px-2 py-0.5 rounded-full text-slate-200 font-mono">
                Page {currentPageIndex + 1} / {pages.length}
              </span>
            </div>

            {/* Left/Right Buttons */}
            <div className="flex items-center justify-between space-x-2">
              <button
                disabled={currentPageIndex === 0}
                onClick={() => setCurrentPageIndex(currentPageIndex - 1)}
                className="flex-1 bg-slate-800 hover:bg-slate-700 disabled:opacity-30 disabled:hover:bg-slate-800 p-2 rounded-md flex items-center justify-center text-xs font-bold transition-all cursor-pointer"
              >
                <ChevronLeft size={16} className="mr-0.5" />
                <span>Précédent</span>
              </button>

              <button
                disabled={currentPageIndex === pages.length - 1}
                onClick={() => setCurrentPageIndex(currentPageIndex + 1)}
                className="flex-1 bg-slate-800 hover:bg-slate-700 disabled:opacity-30 disabled:hover:bg-slate-800 p-2 rounded-md flex items-center justify-center text-xs font-bold transition-all cursor-pointer"
              >
                <span>Suivant</span>
                <ChevronRight size={16} className="ml-0.5" />
              </button>
            </div>

            {/* Pagination settings & actions row */}
            <div className="grid grid-cols-4 gap-1.5 pt-1.5 border-t border-slate-800 text-[10px] font-bold uppercase text-slate-300">
              <button
                onClick={addEmptyPage}
                className="bg-slate-800 hover:bg-indigo-900 p-1.5 rounded flex flex-col items-center justify-center space-y-0.5 cursor-pointer"
                title="Ajouter une page vide"
              >
                <Plus size={12} />
                <span className="text-[8px]">Ajouter</span>
              </button>

              <button
                onClick={deleteCurrentPage}
                disabled={pages.length <= 1}
                className="bg-slate-800 hover:bg-red-950 disabled:opacity-30 p-1.5 rounded flex flex-col items-center justify-center space-y-0.5 cursor-pointer"
                title="Supprimer la page active"
              >
                <Trash2 size={12} />
                <span className="text-[8px]">Supprimer</span>
              </button>

              <button
                onClick={splitPage}
                className="bg-slate-800 hover:bg-indigo-900 p-1.5 rounded flex flex-col items-center justify-center space-y-0.5 cursor-pointer"
                title="Diviser cette page en deux parties égales"
              >
                <Scissors size={12} />
                <span className="text-[8px]">Scinder</span>
              </button>

              <button
                onClick={mergeWithNext}
                disabled={currentPageIndex >= pages.length - 1}
                className="bg-slate-800 hover:bg-indigo-900 disabled:opacity-30 p-1.5 rounded flex flex-col items-center justify-center space-y-0.5 cursor-pointer"
                title="Fusionner avec la page suivante"
              >
                <Combine size={12} />
                <span className="text-[8px]">Fusionner</span>
              </button>
            </div>
          </div>

          {/* DYNAMIC RE-PAGINATION SETTINGS (SLIDER) */}
          <div className="p-2.5 border border-slate-200 bg-slate-50/60 rounded-lg space-y-2">
            <div className="flex items-center justify-between text-[10px] font-bold text-slate-500 uppercase">
              <span>Densité par Page :</span>
              <span className="font-mono text-indigo-600">{charsPerPage} caractères</span>
            </div>
            <div className="flex items-center space-x-3">
              <input
                type="range"
                min="500"
                max="3000"
                step="100"
                value={charsPerPage}
                onChange={(e) => setCharsPerPage(parseInt(e.target.value))}
                className="flex-1 accent-indigo-600 cursor-pointer h-1 bg-slate-200 rounded-lg appearance-none"
              />
              <button
                onClick={handleRePaginate}
                className="bg-indigo-50 text-indigo-600 hover:bg-indigo-100 text-[10px] font-bold uppercase tracking-wider px-2 py-1 rounded border border-indigo-200 cursor-pointer"
                title="Re- découper le document entier avec ce seuil"
              >
                Re-paginer
              </button>
            </div>
          </div>

          {/* MODE SELECTOR */}
          <div className="flex border-b border-slate-200 shrink-0">
            <button
              onClick={() => {
                setStep("personalize");
                setPersonalizeMode("ai");
              }}
              className={`flex-1 pb-2 text-xs font-bold uppercase tracking-wider border-b-2 transition-all flex items-center justify-center space-x-1 cursor-pointer ${
                step === "personalize" && personalizeMode === "ai"
                  ? "border-indigo-600 text-indigo-600"
                  : "border-transparent text-slate-400 hover:text-slate-600"
              }`}
            >
              <Bot size={13} />
              <span>Personnaliser IA</span>
            </button>
            <button
              onClick={() => {
                setStep("personalize");
                setPersonalizeMode("manual");
              }}
              className={`flex-1 pb-2 text-xs font-bold uppercase tracking-wider border-b-2 transition-all flex items-center justify-center space-x-1 cursor-pointer ${
                step === "personalize" && personalizeMode === "manual"
                  ? "border-indigo-600 text-indigo-600"
                  : "border-transparent text-slate-400 hover:text-slate-600"
              }`}
            >
              <Sliders size={13} />
              <span>Saisie Manuelle</span>
            </button>
            <button
              onClick={() => setStep("preview")}
              className={`flex-1 pb-2 text-xs font-bold uppercase tracking-wider border-b-2 transition-all flex items-center justify-center space-x-1 cursor-pointer ${
                step === "preview"
                  ? "border-indigo-600 text-indigo-600"
                  : "border-transparent text-slate-400 hover:text-slate-600"
              }`}
            >
              <Edit3 size={13} />
              <span>Éditer Texte</span>
            </button>
          </div>

          {/* ACTIVE STEP CONTAINER */}
          <div className="flex-1 min-h-[160px] overflow-y-auto pr-0.5">
            
            {/* AI Personalization tab */}
            {step === "personalize" && personalizeMode === "ai" && (
              <div className="space-y-3">
                <div className="flex items-center justify-between text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                  <span>Sélectionnez un ajustement IA :</span>
                </div>
                
                <div className="grid grid-cols-1 gap-1.5">
                  {aiPresets.map((p, idx) => (
                    <button
                      key={idx}
                      onClick={() => {
                        setAiPreset(p.prompt);
                        setAiCustomInstruction(p.prompt);
                      }}
                      className={`text-left p-2.5 border rounded-lg transition-all flex flex-col space-y-0.5 cursor-pointer ${
                        aiPreset === p.prompt 
                          ? "border-indigo-600 bg-indigo-50/50" 
                          : "border-slate-200 hover:border-indigo-300 hover:bg-slate-50/50"
                      }`}
                    >
                      <span className="text-xs font-bold text-slate-700 flex items-center justify-between">
                        <span>{p.label}</span>
                        {aiPreset === p.prompt && <Check size={11} className="text-indigo-600" />}
                      </span>
                      <span className="text-[9px] text-slate-400 leading-normal">{p.desc}</span>
                    </button>
                  ))}
                </div>

                <div className="space-y-1.5 pt-1">
                  <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
                    Consigne personnalisée pour l'IA :
                  </label>
                  <textarea
                    value={aiCustomInstruction}
                    onChange={(e) => {
                      setAiCustomInstruction(e.target.value);
                      setAiPreset(null);
                    }}
                    placeholder="Ex: Traduis en anglais, ajoute une clause d'accord de confidentialité, remplace le nom du prestataire..."
                    className="w-full text-xs font-mono p-2.5 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500 h-[70px] resize-none"
                  />
                </div>

                {/* Scope selector */}
                <div className="flex items-center space-x-3 p-1.5 bg-slate-50 border border-slate-100 rounded-lg text-xs font-semibold text-slate-600 shrink-0">
                  <span className="text-[10px] font-bold text-slate-400 uppercase">Portée :</span>
                  <label className="flex items-center space-x-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="ai-scope"
                      checked={!applyToWholeDoc}
                      onChange={() => setApplyToWholeDoc(false)}
                      className="accent-indigo-600"
                    />
                    <span>Page active</span>
                  </label>
                  <label className="flex items-center space-x-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="ai-scope"
                      checked={applyToWholeDoc}
                      onChange={() => setApplyToWholeDoc(true)}
                      className="accent-indigo-600"
                    />
                    <span>Document entier</span>
                  </label>
                </div>

                <button
                  onClick={() => handleAIPersonalization()}
                  disabled={isLoading}
                  className="w-full bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white p-2.5 rounded-lg text-xs font-bold uppercase tracking-wider flex items-center justify-center space-x-1.5 transition-colors cursor-pointer"
                >
                  {isLoading ? (
                    <>
                      <RefreshCw size={13} className="animate-spin" />
                      <span>Génération en cours...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles size={13} />
                      <span>Personnaliser par IA</span>
                    </>
                  )}
                </button>
              </div>
            )}

            {/* Manual Saisie Tab */}
            {step === "personalize" && personalizeMode === "manual" && (
              <div className="space-y-3">
                <p className="text-[10px] text-slate-500 leading-relaxed bg-slate-50 border border-slate-100 p-2.5 rounded-lg">
                  <Layers size={13} className="inline mr-1 text-slate-400" />
                  Remplissez les variables trouvées pour les intégrer instantanément.
                </p>

                {/* Scope selector */}
                <div className="flex items-center space-x-3 p-1.5 bg-slate-50 border border-slate-100 rounded-lg text-xs font-semibold text-slate-600 shrink-0">
                  <span className="text-[10px] font-bold text-slate-400 uppercase">Appliquer à :</span>
                  <label className="flex items-center space-x-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="manual-scope"
                      checked={!applyToWholeDoc}
                      onChange={() => setApplyToWholeDoc(false)}
                      className="accent-indigo-600"
                    />
                    <span>Page active</span>
                  </label>
                  <label className="flex items-center space-x-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="manual-scope"
                      checked={applyToWholeDoc}
                      onChange={() => setApplyToWholeDoc(true)}
                      className="accent-indigo-600"
                    />
                    <span>Document entier</span>
                  </label>
                </div>

                {placeholders.length === 0 ? (
                  <div className="text-center py-5 text-xs text-slate-400 italic">
                    Aucune variable générique (ex: [Nom]) détectée sur cette page.
                  </div>
                ) : (
                  <div className="space-y-3 max-h-[160px] overflow-y-auto pr-1">
                    <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
                      Variables de la page active :
                    </span>
                    {placeholders.map((p, idx) => (
                      <div key={idx} className="space-y-1">
                        <label className="text-[9px] font-bold text-slate-600 font-mono block">
                          {p} :
                        </label>
                        <input
                          type="text"
                          value={replacements[p] || ""}
                          onChange={(e) => {
                            const updated = { ...replacements, [p]: e.target.value };
                            setReplacements(updated);
                          }}
                          placeholder={`Remplacer ${p}...`}
                          className="w-full text-xs px-2.5 py-1.5 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500"
                        />
                      </div>
                    ))}
                  </div>
                )}

                {placeholders.length > 0 && (
                  <button
                    onClick={applyManualReplacements}
                    className="w-full bg-slate-800 hover:bg-slate-900 text-white p-2.5 rounded-lg text-xs font-bold uppercase tracking-wider flex items-center justify-center space-x-1.5 transition-colors cursor-pointer"
                  >
                    <Check size={13} />
                    <span>Remplacer les variables</span>
                  </button>
                )}
              </div>
            )}

            {/* Manual Page Textarea Editing */}
            {step === "preview" && (
              <div className="space-y-2 flex flex-col h-full">
                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
                  Contenu de la page active :
                </span>
                <textarea
                  value={pages[currentPageIndex] || ""}
                  onChange={(e) => handlePageTextChange(e.target.value)}
                  placeholder="Écrivez le texte de cette page ici..."
                  className="w-full flex-1 text-xs font-mono p-3 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500 h-[170px] resize-none overflow-y-auto bg-slate-50/50"
                />
              </div>
            )}

          </div>

          {/* EXPORT OPTIONS TO MAIN APP CONTAINER */}
          <div className="border-t border-slate-100 pt-3 space-y-2 shrink-0">
            <span className="text-[9px] font-extrabold text-slate-400 uppercase tracking-widest block mb-0.5">
              Exporter vers votre Editeur :
            </span>
            
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={handleInsertActivePage}
                className="bg-white border border-slate-300 hover:border-indigo-500 text-slate-700 hover:text-indigo-600 p-2.5 rounded-lg text-[10px] font-bold uppercase tracking-wider flex items-center justify-center space-x-1 transition-all cursor-pointer"
                title="Insère le texte de la page courante au niveau du curseur"
              >
                <PlusCircle size={12} />
                <span>Page Courante</span>
              </button>

              <button
                onClick={handleReplaceActiveDoc}
                className="bg-white border border-slate-300 hover:border-indigo-500 text-slate-700 hover:text-indigo-600 p-2.5 rounded-lg text-[10px] font-bold uppercase tracking-wider flex items-center justify-center space-x-1 transition-all cursor-pointer"
                title="Écrase toutes les pages du brouillon actif avec ces pages importées"
              >
                <RefreshCw size={12} />
                <span>Remplacer Doc</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                onClick={() => handleCreateNewDraft()}
                className="w-full bg-slate-800 hover:bg-slate-900 text-white p-2.5 rounded-lg text-xs font-bold uppercase tracking-wider flex items-center justify-center space-x-1.5 transition-all shadow-sm cursor-pointer"
                title="Crée un tout nouveau document et l'ouvre dans l'éditeur"
              >
                <FilePlus size={13} />
                <span>Créer en Éditeur</span>
              </button>

              
            </div>
          </div>

        </div>
      )}
    </div>
  );
}

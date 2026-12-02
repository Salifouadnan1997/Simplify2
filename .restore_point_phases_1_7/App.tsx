import React, { useState, useEffect, useRef, useCallback } from "react";
import { handleMonetizationError } from "./utils/errorHandler";
import LZString from 'lz-string';
import { socket } from "./lib/socketClient";
import { useTranslation } from "react-i18next";
import { LanguageSelector } from "./components/LanguageSelector";
import { 
  createNewBlankDocument, 
  isSupabaseConfigured,
  paginateHtml,
  getPagePadding,
  getFontSizePixels,
  getLineHeightValue
} from "./utils";
import {
  getSavedDocuments,
  saveDocument,
  deleteDocument,
  setLocalCachedDocuments,
  getLocalCachedDocuments
} from "./lib/syncService";
import { checkQuota, setPlan as updatePlan, getCurrentPlan } from "./lib/quotaService";
import { SmartDocument, DocumentSignature, DocumentStyleSettings, SaisieTab, AdConfiguration } from "./types";
import { getAdConfig } from "./lib/adConfigService";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { ErrorToast, showErrorToast } from "./components/ErrorToast";
import type { SupabaseDocument } from "./components/DocumentsList";
import { ScanButton } from "./components/ScanButton";
import { AuthPage } from "./components/AuthPage";
import { UserProfile } from "./components/UserProfile";
import { authService } from "./lib/authService";
import SimplifyLogo from "./components/SimplifyLogo";
import SymbolBand from "./components/SymbolBand";
import ImportLoaderModal from "./components/ImportLoaderModal";
import { PWAInstallButton } from "./components/PWAInstallButton";
import { PWAInstallNotification } from "./components/PWAInstallNotification";
import { OfflineIndicator } from "./components/OfflineIndicator";
import { 
  importPdfAsVisualDocument, 
  importMultiplePdfsAsDocument, 
  appendPdfsToExistingDocument 
} from "./utils/pdfVisualExtractor";
import { importPdfAsEditableDocument, isPdfFile, isImageFile } from "./utils/pdfExtractor";

import LandingPage from "./components/LandingPage";
import DocumentEditor from "./components/DocumentEditor";
import FormsRegistrationsPanel from "./components/FormsRegistrationsPanel";
import PublicFormView from "./components/PublicFormView";
import { MarketplacePublicView } from "./components/MarketplacePublicView";

// Helper for resilient lazy chunk loading with auto-retry on transient network or compilation delays
const lazyWithRetry = <T extends React.ComponentType<any>>(
  factory: () => Promise<{ default: T }>
) =>
  React.lazy(async () => {
    let lastErr: any = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        return await factory();
      } catch (err: any) {
        lastErr = err;
        console.warn(`[App] Chunk load error (attempt ${attempt + 1}/3), retrying module import...`, err);
        if (attempt === 0 && typeof window !== 'undefined' && 'caches' in window) {
          try {
            const keys = await caches.keys();
            await Promise.all(keys.map(k => caches.delete(k)));
          } catch {}
        }
        await new Promise((resolve) => setTimeout(resolve, (attempt + 1) * 400));
      }
    }
    throw lastErr;
  });

const DocumentsList = lazyWithRetry(() => import("./components/DocumentsList"));

// Secondary panels and heavy modals loaded lazily to reduce initial bundle size and speed up startup
const SmartTemplate = lazyWithRetry(() => import("./components/SmartTemplate").then(m => ({ default: m.SmartTemplate })));
const VariablesPanel = lazyWithRetry(() => import("./components/VariablesPanel"));
const SignaturePanel = lazyWithRetry(() => import("./components/SignaturePanel"));
const FormattingPanel = lazyWithRetry(() => import("./components/FormattingPanel"));
const MonerooPanel = lazyWithRetry(() => import("./components/MonerooPanel"));
const DrivePanel = lazyWithRetry(() => import("./components/DrivePanel"));
const AIAssistantPanel = lazyWithRetry(() => import("./components/AIAssistantPanel"));
const TemplatesPanel = lazyWithRetry(() => import("./components/TemplatesPanel"));
const VisualPanel = lazyWithRetry(() => import("./components/VisualPanel"));
const LayersPanel = lazyWithRetry(() => import("./components/LayersPanel"));
const SummaryPanel = lazyWithRetry(() => import("./components/SummaryPanel"));
const OptimizerPanel = lazyWithRetry(() => import("./components/OptimizerPanel"));
const SeoPanel = lazyWithRetry(() => import("./components/SeoPanel"));
const PricingModal = lazyWithRetry(() => import("./components/PricingModal").then(m => ({ default: m.PricingModal })));
const ShareModal = lazyWithRetry(() => import("./components/ShareModal").then(m => ({ default: m.ShareModal })));
const AdministrativeBinderModal = lazyWithRetry(() => import("./components/AdministrativeBinderModal"));
const PdfImportModal = lazyWithRetry(() => import("./components/PdfImportModal").then(m => ({ default: m.PdfImportModal })));
const GraphicEditor = lazyWithRetry(() => import("./components/graphic-editor/GraphicEditor"));
const FlipbookViewer = lazyWithRetry(() => import("./components/flipbook/FlipbookViewer").then(m => ({ default: m.FlipbookViewer })));
const ExcelAssistantPanel = lazyWithRetry(() => import("./components/ExcelAssistantPanel"));
const AdminPanel = lazyWithRetry(() => import("./components/AdminPanel"));
const ImportPanel = lazyWithRetry(() => import("./components/ImportPanel"));
const TableExtractorPanel = lazyWithRetry(() => import("./components/TableExtractorPanel"));
const DocumentDetail = lazyWithRetry(() => import("./components/DocumentDetail"));
const OcrPanel = lazyWithRetry(() => import("./components/OcrPanel"));
const HandwritingPanel = lazyWithRetry(() => import("./components/HandwritingPanel"));
const IndustrialEntryPanel = lazyWithRetry(() => import("./components/IndustrialEntryPanel"));
import { 
  Sparkles, 
  Layers, 
  Sliders, 
  PenTool, 
  CreditCard, 
  Plus, 
  Trash2, 
  FolderOpen, 
  Zap, 
  Check, 
  AlertCircle,
  HardDrive,
  Bot,
  Table,
  BookOpen,
  Eye,
  LayoutTemplate,
  FileText,
  FolderPlus, Share2,
  Globe,
  Lock,
  ChevronLeft,
  ChevronRight,
  Database,
  WifiOff,
  X as XIcon,
  Tag,
  Sun,
  Moon,
  Loader2,
  Image as ImageIcon,
  SquareStack,
  Palette,
  RefreshCw,
  KeyRound,
  LogOut,
  User,
  ClipboardList,
} from "lucide-react";

export default function App() {
  const { t, i18n } = useTranslation();
  const [documents, setDocuments] = useState<SmartDocument[]>(() => {
    try {
      return getLocalCachedDocuments();
    } catch (e) {
      return [];
    }
  });
  const [activeDocId, setActiveDocId] = useState<string>(() => {
    try {
      const cached = getLocalCachedDocuments();
      return cached.length > 0 ? cached[0].id : "";
    } catch (e) {
      return "";
    }
  });
  const [isSyncingDocs, setIsSyncingDocs] = useState<boolean>(false);
  const [activePageIndex, setActivePageIndex] = useState<number>(0);
  const [activeTab, setActiveTab] = useState<SaisieTab>("assistant");
  const [clickedTab, setClickedTab] = useState<string | null>(null);
  const [isAppSidebarOpen, setIsAppSidebarOpen] = useState(false);
  const [activeStampImage, setActiveStampImage] = useState<string | null>(null);
  const debounceSaveTimerRef = useRef<NodeJS.Timeout | null>(null);
  const latestDocToSaveRef = useRef<SmartDocument | null>(null);
  const [plan, setPlan] = useState<string>(getCurrentPlan());
  const [supabaseConnected, setSupabaseConnected] = useState(false);
  const [isOnline, setIsOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [viewMode, setViewMode] = useState<"editor" | "documentsList" | "documentDetail" | "flipbook">(() => {
    try {
      if (typeof window !== "undefined") {
        const urlParams = new URLSearchParams(window.location.search);
        if (urlParams.get("flipbook") === "true" || urlParams.has("flipbookId") || urlParams.get("view") === "flipbook" || window.location.hash.includes("flipbook") || window.location.pathname.includes("/flipbook")) {
          return "flipbook";
        }
        if (urlParams.get("view") === "documentsList" || urlParams.get("view") === "list") {
          return "documentsList";
        }
        if (urlParams.get("docId") || urlParams.get("doc") || urlParams.get("id") || urlParams.get("docData")) {
          return "editor";
        }
        const savedView = localStorage.getItem("simplify_default_view");
        if (savedView && ["editor", "documentsList", "flipbook"].includes(savedView)) {
          return savedView as any;
        }
      }
    } catch (e) {}
    return "editor"; // Affichage par défaut: Éditeur
  });

  useEffect(() => {
    try {
      if (typeof window !== "undefined" && viewMode) {
        localStorage.setItem("simplify_default_view", viewMode);
      }
    } catch (e) {}
  }, [viewMode]);
  const [showPricing, setShowPricing] = useState(false);
  const [paymentSuccessMessage, setPaymentSuccessMessage] = useState<string | null>(null);
  
  const [selectedElementIds, setSelectedElementIds] = useState<string[]>([]);
  const [globalAdConfig, setGlobalAdConfig] = useState<AdConfiguration | null>(null);
  const [isConvertingVisualPdf, setIsConvertingVisualPdf] = useState(false);
  const [visualPdfProgressMsg, setVisualPdfProgressMsg] = useState("");
  const globalVisualPdfInputRef = useRef<HTMLInputElement>(null);
  const [isAdministrativeBinderOpen, setIsAdministrativeBinderOpen] = useState(false);
  const [isPdfImportModalOpen, setIsPdfImportModalOpen] = useState(false);

  const handleCompleteAdministrativeBinder = async (dossierDoc: SmartDocument, openInFlipbook: boolean) => {
    try {
      setIsAdministrativeBinderOpen(false);
      // Immediately add to React state so user sees and accesses dossier instantly
      setDocuments(prev => [dossierDoc, ...prev.filter(d => d.id !== dossierDoc.id)]);
      setActiveDocId(dossierDoc.id);
      if (openInFlipbook) {
        setViewMode("flipbook");
      } else {
        setViewMode("editor");
      }
      // Persist in IndexedDB/cache/cloud in background
      saveDocument(dossierDoc).then(updatedDocs => {
        if (updatedDocs && Array.isArray(updatedDocs)) setDocuments(updatedDocs);
      }).catch(console.warn);
    } catch (err) {
      console.error("Erreur lors de la sauvegarde du dossier administratif:", err);
    }
  };

  useEffect(() => {
    getAdConfig().then(setGlobalAdConfig);
    const handler = () => setShowPricing(true);
    window.addEventListener('upgradeRequested', handler);
    return () => window.removeEventListener('upgradeRequested', handler);
  }, []);
  const getWordCount = (content: string) => {
    try {
      let text = "";
      const parsed = JSON.parse(content);
      if (Array.isArray(parsed)) {
        text = parsed.join(" ");
      } else {
        text = String(parsed || "");
      }
      const plainText = text.replace(/<[^>]+>/g, ' ').trim();
      if (!plainText) return 0;
      return plainText.split(/\s+/).filter(w => w.length > 0).length;
    } catch (e) {
      const plainText = (content || "").replace(/<[^>]+>/g, ' ').trim();
      if (!plainText) return 0;
    }
  };

  const [showLandingPage, setShowLandingPage] = useState(true);
  const [authInitialMode, setAuthInitialMode] = useState<"login" | "register">("login");
  const [selectedSupabaseDoc, setSelectedSupabaseDoc] = useState<SupabaseDocument | null>(null);
  const [mobileActiveView, setMobileActiveView] = useState<"tools" | "document">("document");
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [saveStatus, setSaveStatus] = useState<"saved" | "saving" | "error">("saved");
  const [lastSavedTime, setLastSavedTime] = useState<Date | null>(new Date());
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const [isAccountModalOpen, setIsAccountModalOpen] = useState(false);
  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("saisie_intelligente_theme");
      if (saved === "dark") return true;
      if (saved === "light") return false;
      return false; // Default strictly to Light Mode
    }
    return false;
  });

  useEffect(() => {
    if (isDarkMode) {
      document.documentElement.classList.add("dark");
      document.body?.classList.add("dark");
      document.documentElement.style.colorScheme = "dark";
      localStorage.setItem("saisie_intelligente_theme", "dark");
    } else {
      document.documentElement.classList.remove("dark");
      document.body?.classList.remove("dark");
      document.documentElement.style.colorScheme = "light";
      localStorage.setItem("saisie_intelligente_theme", "light");
    }
  }, [isDarkMode]);

  const handleToggleFullscreen = () => { setIsFullscreen(!isFullscreen); };


  const documentsRef = useRef<SmartDocument[]>(documents);
  useEffect(() => {
    documentsRef.current = documents;
  }, [documents]);

  const handleActivePageChangeStable = useCallback((idx: number) => {
    setActivePageIndex(prev => (prev === idx ? prev : idx));
  }, []);

  useEffect(() => {
    socket.connect();

    socket.on("document-updated", (data) => {
      if (data.documentId === activeDocId) {
        setDocuments(prev => prev.map(doc => {
          if (doc.id === data.documentId) {
            return { ...doc, content: data.content, elements: data.elements, title: data.title };
          }
          return doc;
        }));
      }
    });

    socket.on("peer-joined", (targetSocketId) => {
      const activeDoc = documentsRef.current.find(d => d.id === activeDocId);
      if (activeDoc) {
        socket.emit("send-state", {
           documentId: activeDoc.id,
           content: activeDoc.content,
           elements: activeDoc.elements,
           title: activeDoc.title,
           targetSocketId
        });
      }
    });

    return () => {
      socket.off("document-updated");
      socket.off("peer-joined");
    };
  }, [activeDocId]);

  useEffect(() => {
    if (activeDocId) {
      socket.emit("join-document", activeDocId);
    }
    return () => {
      if (activeDocId) {
        socket.emit("leave-document", activeDocId);
      }
    };
  }, [activeDocId]);

  const activeDoc = documents.find((doc) => doc.id === activeDocId) || documents[0];


  const handleCollaborate = useCallback(async () => {
    if (!activeDocId) return;
    try {
      const { authService } = await import('./lib/authService');
      const token = (await authService.getFreshToken()) || 'session-token-salifouadnan1997gmailcom';

      await fetch('/api/share/authorize', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ documentId: activeDocId })
      }).catch(() => {});

      setIsShareModalOpen(true);
    } catch (err) {
      setIsShareModalOpen(true);
    }
  }, [activeDocId]);

  const handleSaveDoc = async (docToSave: SmartDocument) => {
    setSaveStatus("saving");
    try {
      let docWithHistory = {
        ...docToSave,
        updatedAt: new Date().toISOString()
      };
      const versions = docWithHistory.versions || [];
      const now = Date.now();
      
      const lastVersion = versions[0];
      // Save version if no versions, or if 60 seconds have passed since last version
      if (!lastVersion || (now - lastVersion.timestamp > 60000)) {
         const newVersion = {
           timestamp: now,
           content: docWithHistory.content,
           elements: docWithHistory.elements || [],
           signatures: docWithHistory.signatures || [],
           coverImage: docWithHistory.coverImage,
           title: docWithHistory.title
         };
         
         // Only save if content actually changed compared to the last version
         if (!lastVersion || lastVersion.content !== newVersion.content || lastVersion.elements?.length !== newVersion.elements?.length) {
            docWithHistory.versions = [newVersion, ...versions].slice(0, 5); // keeping last 5
         }
      }

      // Synchronously update React state AND local storage / IndexedDB cache (0ms)
      // so exiting the editor or reloading never loses the latest edits
      const currentList = documentsRef.current || [];
      const existingIdx = currentList.findIndex((d) => d.id === docWithHistory.id);
      const updatedDocs = existingIdx >= 0
        ? currentList.map((d, i) => (i === existingIdx ? docWithHistory : d))
        : [docWithHistory, ...currentList];
      documentsRef.current = updatedDocs;
      setDocuments(updatedDocs);
      setLocalCachedDocuments(updatedDocs, docWithHistory.id);

      latestDocToSaveRef.current = docWithHistory;

      if (debounceSaveTimerRef.current) {
        clearTimeout(debounceSaveTimerRef.current);
      }

      return new Promise((resolve, reject) => {
        debounceSaveTimerRef.current = setTimeout(async () => {
          try {
            const docToSync = latestDocToSaveRef.current;
            if (docToSync) {
               if (socket.connected) {
                 socket.emit("document-update", {
                   documentId: docToSync.id,
                   content: docToSync.content,
                   elements: docToSync.elements,
                   title: docToSync.title
                 });
               }
               const newList = await saveDocument(docToSync);
               setSaveStatus("saved");
               setLastSavedTime(new Date());
               resolve(newList);
            }
          } catch (err) {
            console.error("Save error:", err);
            setSaveStatus("error");
            reject(err);
          }
        }, 250);
      });
    } catch (err) {
      console.error("Save error:", err);
      setSaveStatus("error");
      throw err;
    }
  };

  const loadDocs = useCallback(async () => {
    // 1. Instant local hydration (0ms) so documents history is displayed immediately
    const initialLocal = getLocalCachedDocuments();
    if (initialLocal.length > 0) {
      setDocuments(initialLocal);
      setActiveDocId(prev => prev || initialLocal[0].id);
    }
    setIsSyncingDocs(true);

    try {
      const saved = await getSavedDocuments();
      const urlParams = new URLSearchParams(window.location.search);
      const reqDocId = urlParams.get("docId") || urlParams.get("doc") || urlParams.get("id");
      const reqDocData = urlParams.get("docData") || urlParams.get("data");
      const flipbookId = urlParams.get("flipbookId");
      
      const isSharedLink = urlParams.get("flipbook") === "true" || 
                           urlParams.has("flipbookId") ||
                           urlParams.get("view") === "flipbook" ||
                           window.location.hash.includes("flipbook") ||
                           window.location.pathname.includes("/flipbook");


      let allDocs = [...saved];

      // Restore from local auto backup in localStorage or localforage if available
      try {
        const localforage = (await import('localforage')).default;
        let autoBackupStr = await localforage.getItem(`simplify_auto_backup_${(() => { try { const u = JSON.parse(localStorage.getItem("simplify_user") || "{}"); return u.uid || "guest"; } catch(e) { return "guest"; } })()}`) as string;
        if (!autoBackupStr) {
          autoBackupStr = localStorage.getItem(`simplify_auto_backup_${(() => { try { const u = JSON.parse(localStorage.getItem("simplify_user") || "{}"); return u.uid || "guest"; } catch(e) { return "guest"; } })()}`) || "";
        }
        if (autoBackupStr && !autoBackupStr.startsWith('{') && !autoBackupStr.startsWith('[')) {
            try {
                autoBackupStr = LZString.decompressFromUTF16(autoBackupStr) || autoBackupStr;
            } catch(e) { console.error("LZString decompress error:", e); }
        }
        if (autoBackupStr) {
          const autoBackup = JSON.parse(autoBackupStr);
          const backupDocs = [];
          if (autoBackup && Array.isArray(autoBackup.documents)) {
             backupDocs.push(...autoBackup.documents);
          }
          if (autoBackup && autoBackup.activeDoc) {
             backupDocs.push(autoBackup.activeDoc);
          }
          
          if (backupDocs.length > 0) {
            backupDocs.forEach((bDoc: SmartDocument) => {
              const idx = allDocs.findIndex(d => d.id === bDoc.id);
              if (idx >= 0) {
                const currentDoc = allDocs[idx];
                const backupTime = bDoc.updatedAt ? new Date(bDoc.updatedAt).getTime() : 0;
                const currentTime = currentDoc.updatedAt ? new Date(currentDoc.updatedAt).getTime() : 0;
                if (backupTime >= currentTime || (bDoc.content && bDoc.content !== currentDoc.content)) {
                  allDocs[idx] = { ...currentDoc, ...bDoc };
                }
              } else {
                allDocs.push(bDoc);
              }
            });
          }
        }
      } catch (e) {
        console.warn("Erreur lors du chargement de la sauvegarde automatique locale:", e);
      }

      let selectedDocId = "";

      if (isSharedLink || reqDocId || reqDocData || flipbookId) {
        let parsedPayload: any = null;

        // 0. Fetch short link payload
        if (flipbookId) {
          try {
            const res = await fetch(`/api/flipbooks/${flipbookId}`);
            const data = await res.json();
            if (data.success && data.payload) {
              parsedPayload = data.payload;
            }
          } catch (e) {
            console.error("Failed to load flipbook via short link", e);
          }
        }

        // 1. Process explicit encoded docData payload in URL (fallback)
        if (!parsedPayload && reqDocData) {
          try {
            const jsonStr = decodeURIComponent(escape(atob(reqDocData)));
            parsedPayload = JSON.parse(jsonStr);
          } catch (e) {
            console.warn("Could not decode docData from URL", e);
          }
        }

        if (parsedPayload && (parsedPayload.title || parsedPayload.content)) {
          const sharedDoc: SmartDocument = {
            id: parsedPayload.id || flipbookId || reqDocId || ("shared-" + Date.now()),
            title: parsedPayload.title || "Document Partagé",
            content: typeof parsedPayload.content === 'string' 
              ? parsedPayload.content 
              : JSON.stringify(parsedPayload.customPageContents || parsedPayload.content || []),
            coverImage: parsedPayload.coverImage,
            elements: parsedPayload.elements || [],
            signatures: [],
            styleSettings: {
              font: "Inter",
              fontSize: "16px",
              lineSpacing: "normal",
              margins: "standard",
              themeId: "modern_blue",
              alignment: "left"
            },
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            type: "document",
            syncStatus: "synced"
          };
          const existingIdx = allDocs.findIndex(d => d.id === sharedDoc.id);
          if (existingIdx >= 0) {
            allDocs[existingIdx] = sharedDoc;
          } else {
            allDocs.unshift(sharedDoc);
          }
          selectedDocId = sharedDoc.id;

          try {
            localStorage.setItem("published_flipbook_" + sharedDoc.id, JSON.stringify(parsedPayload));
            localStorage.setItem("published_flipbook_latest", JSON.stringify(parsedPayload));
          } catch (e) {}
        }

        // 2. Process requested docId from saved list or published localStorage cache
        if (!selectedDocId && reqDocId) {
          try {
            const cachedStr = localStorage.getItem("published_flipbook_" + reqDocId);
            if (cachedStr) {
              const cached = JSON.parse(cachedStr);
              if (cached && (cached.title || cached.content)) {
                const cachedDoc: SmartDocument = {
                  id: reqDocId,
                  title: cached.title || urlParams.get("title") || "Document",
                  content: typeof cached.content === 'string'
                    ? cached.content
                    : JSON.stringify(cached.customPageContents || cached.content || []),
                  coverImage: cached.coverImage,
                  elements: cached.elements || [],
                  signatures: [],
                  styleSettings: {
                    font: "Inter",
                    fontSize: "16px",
                    lineSpacing: "normal",
                    margins: "standard",
                    themeId: "modern_blue",
                    alignment: "left"
                  },
                  createdAt: new Date().toISOString(),
                  updatedAt: new Date().toISOString(),
                  type: "document",
                  syncStatus: "synced"
                };
                const existingIdx = allDocs.findIndex(d => d.id === cachedDoc.id);
                if (existingIdx >= 0) {
                  allDocs[existingIdx] = cachedDoc;
                } else {
                  allDocs.unshift(cachedDoc);
                }
                selectedDocId = cachedDoc.id;
              }
            }
          } catch (e) {}

          if (!selectedDocId) {
            const foundSaved = allDocs.find(d => d.id === reqDocId);
            if (foundSaved) {
              selectedDocId = foundSaved.id;
            }
          }
        }

        // 3. Fallback for shared links: derive exclusively from URL payload parameters or published_flipbook_latest
        if (!selectedDocId) {
          const reqTitle = urlParams.get("title") || urlParams.get("name") || "Document Partagé";
          const reqContent = urlParams.get("content") || urlParams.get("text");
          const targetId = reqDocId || ("shared-" + Date.now());

          let fallbackContent = reqContent || "";
          let fallbackCover: string | undefined = urlParams.get("cover") || undefined;

          if (!fallbackContent) {
            try {
              const latestStr = localStorage.getItem("published_flipbook_latest");
              if (latestStr) {
                const latestObj = JSON.parse(latestStr);
                if (latestObj) {
                  if (latestObj.content) fallbackContent = typeof latestObj.content === 'string' ? latestObj.content : JSON.stringify(latestObj.content);
                  if (latestObj.coverImage) fallbackCover = latestObj.coverImage;
                }
              }
            } catch (e) {}
          }

          if (!fallbackContent) {
            fallbackContent = `<h1>${reqTitle}</h1><p>Document interactif.</p>`;
          }

          const sharedDoc: SmartDocument = {
            id: targetId,
            title: reqTitle,
            content: fallbackContent,
            coverImage: fallbackCover,
            elements: [],
            signatures: [],
            styleSettings: {
              font: "Inter",
              fontSize: "16px",
              lineSpacing: "normal",
              margins: "standard",
              themeId: "modern_blue",
              alignment: "left"
            },
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            type: "document",
            syncStatus: "synced"
          };

          const existingIdx = allDocs.findIndex(d => d.id === sharedDoc.id);
          if (existingIdx >= 0) {
            allDocs[existingIdx] = sharedDoc;
          } else {
            allDocs.unshift(sharedDoc);
          }
          selectedDocId = sharedDoc.id;
        }

        if (selectedDocId) {
          setDocuments(allDocs);
          setActiveDocId(selectedDocId);
          setShowLandingPage(false);
          setViewMode(isSharedLink ? "flipbook" : "editor");
          setActiveTab("assistant");
          return;
        }
      }

      if (allDocs.length > 0) {
        setDocuments(allDocs);
        setActiveDocId(prev => prev || allDocs[0].id);
      } else if (initialLocal.length === 0) {
        const blank = createNewBlankDocument("Nouveau Contrat de Prestation");
        const updated = await saveDocument(blank);
        setDocuments(updated);
        setActiveDocId(blank.id);
      }
    } catch (err) {
      console.warn("Document load/sync warning:", err);
    } finally {
      setIsSyncingDocs(false);
    }
  }, []);

  // Load documents, authentication and configuration on mount
  useEffect(() => {
    const initApp = async () => {
      try {
        const user = await authService.getCurrentUser();
        setCurrentUser(user);
        
        // SÉCURITÉ: On met à jour le plan dans l'UI depuis la réponse du serveur
        if (user && (user as any).subscription) {
           setPlan((user as any).subscription.plan);
           // Update localStorage so quotaService sees it for immediate checks (display mostly)
           updatePlan((user as any).subscription.plan);
        }
        
        if (user && user.language) {
          i18n.changeLanguage(user.language);
        }
      } catch (err) {
        console.warn("Authentication check failed on mount:", err);
      } finally {
        setAuthLoading(false);
      }
    };
    initApp();
    loadDocs();

    // Load active subscription plan
    const savedPlan = localStorage.getItem("simplify_plan");
    if (savedPlan) {
      setPlan(savedPlan);
    }

    // Handle Moneroo payment return
    const urlParams = new URLSearchParams(window.location.search);
    const monerooStatus = urlParams.get("monerooPaymentStatus");
    const newPlan = urlParams.get("plan");
    if (monerooStatus === "success" && newPlan) {
      // Optimistic local update so the UI isn't blocked while the webhook processes
      setPlan(newPlan);
      localStorage.setItem("simplify_plan", newPlan);
      setPaymentSuccessMessage(newPlan);
      window.history.replaceState({}, document.title, window.location.pathname);
      
      // Polling mechanism to wait for the webhook to update the database
      let attempts = 0;
      const checkPlan = () => {
        authService.getCurrentUser().then(user => {
           const subPlan = (user as any)?.subscription?.plan;
           if (subPlan && subPlan !== 'free') {
              setPlan(subPlan);
              localStorage.setItem("simplify_plan", subPlan);
           } else if (attempts < 5) {
              attempts++;
              setTimeout(checkPlan, 3000);
           }
        }).catch(err => console.error("Poll error", err));
      };
      checkPlan();
    }

    // Automatically open flipbook reader in full screen when shared or view links are opened
    const isSharedLink = urlParams.get("flipbook") === "true" || 
                         urlParams.has("flipbookId") ||
                         urlParams.get("mode") === "reader" || 
                         urlParams.get("share") === "true" || 
                         urlParams.get("view") === "flipbook" ||
                         window.location.hash.includes("flipbook") ||
                         window.location.pathname.includes("/flipbook");
    
    if (isSharedLink) {
      setShowLandingPage(false);
      setViewMode("flipbook");
      
      // Auto trigger full screen for fluid link navigation
      setTimeout(() => {
        try {
          if (document.documentElement.requestFullscreen && !document.fullscreenElement) {
            document.documentElement.requestFullscreen().catch(() => {
              // Browser touch gesture policy fallback
            });
          }
        } catch (e) {}
      }, 600);
    }

    setSupabaseConnected(isSupabaseConfigured());
    
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);
  
  // Global Keyboard Shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ctrl+N for new document
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'n' && !e.shiftKey) {
        e.preventDefault();
        handleCreateNewDocument();
      }
      
      // Ctrl+S to save current document
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && !e.shiftKey) {
        e.preventDefault();
        if (activeDoc) {
          handleSaveDoc(activeDoc);
        }
      }
    };
    
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeDoc, documents.length]);

  // Sauvegarde automatique locale toutes les 30 secondes (100% asynchrone, sans blocage du thread principal)
  useEffect(() => {
    const autoSaveInterval = setInterval(() => {
      const currentDocs = documentsRef.current;
      if (!currentDocs || currentDocs.length === 0) return;

      try {
        // 1. Mise à jour non-bloquante du cache du document actif
        const currentActive = currentDocs.find(d => d.id === activeDocId) || currentDocs[0];
        setLocalCachedDocuments(currentDocs, currentActive?.id);

        // 2. Sauvegarde de secours horodatée directement dans IndexedDB (Structured Clone sans JSON.stringify/LZString)
        if (currentActive) {
          const backupPayload = {
            timestamp: Date.now(),
            activeDocId,
            activeDoc: currentActive
          };
          import('localforage').then(mod => {
            const uid = (() => {
              try {
                const u = JSON.parse(localStorage.getItem("simplify_user") || "{}");
                return u.uid || "guest";
              } catch (e) {
                return "guest";
              }
            })();
            mod.default.setItem(`simplify_auto_backup_${uid}`, backupPayload).catch(() => {});
          }).catch(() => {});
        }

        setLastSavedTime(new Date());
        setSaveStatus("saved");
      } catch (err) {
        console.error("[Auto-Save 30s] Erreur lors de la sauvegarde automatique locale:", err);
      }
    }, 30000);

    return () => clearInterval(autoSaveInterval);
  }, [activeDocId]);

  // Sauvegarde d'urgence d'appoint avant rechargement ou fermeture accidentelle de la page
  useEffect(() => {
    const handleBeforeUnload = () => {
      const currentDocs = documentsRef.current;
      if (currentDocs && currentDocs.length > 0) {
        try {
          setLocalCachedDocuments(currentDocs, activeDocId);
        } catch (e) {
          console.error("Erreur de sauvegarde d'urgence beforeunload:", e);
        }
      }
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [activeDocId]);

  const activeDocHtml = React.useMemo(() => {
    if (!activeDoc) return "";
    try {
      const parsed = JSON.parse(activeDoc.content);
      if (Array.isArray(parsed)) {
        return parsed.join("\n") || activeDoc.content || "";
      }
    } catch (e) {}
    return activeDoc.content || "";
  }, [activeDoc?.content]);

  // Save the current document state and refresh the document collection
  const handleUpdateContent = async (content: string) => {
    if (!activeDoc) return;
    
    let finalContent = content;
    let isJsonArray = false;
    let pagesArray: string[] = [];
    try {
      const parsed = JSON.parse(content);
      if (Array.isArray(parsed)) {
        isJsonArray = true;
        pagesArray = parsed;
      }
    } catch (e) {}

    const padFirst = getPagePadding(activeDoc.styleSettings, true);
    const padOther = getPagePadding(activeDoc.styleSettings, false);
    const BOTTOM_SAFE_MARGIN = 10;
    const firstPageHeight = Math.max(1122 - parseInt(padFirst.paddingTop || "24") - parseInt(padFirst.paddingBottom || "50") - BOTTOM_SAFE_MARGIN, 200);
    const otherPageHeight = Math.max(1122 - parseInt(padOther.paddingTop || "24") - parseInt(padOther.paddingBottom || "50") - BOTTOM_SAFE_MARGIN, 200);

    const fontSizePx = getFontSizePixels(activeDoc.styleSettings?.fontSize || '14px');
    const lineHeightVal = getLineHeightValue(activeDoc.styleSettings?.lineSpacing || 'normal');
    const estimatedMaxChars = Math.max(600, Math.min(4500, Math.floor((2200 * (14 / fontSizePx) * (14 / fontSizePx)) / (lineHeightVal / 1.3))));
    const effectiveMaxChars = activeDoc.styleSettings?.charsPerPage || estimatedMaxChars;

    if (isJsonArray) {
      // Preserve each explicit page in pagesArray independently without merging across pages
      // or popping trailing blank/visual pages added by the user.
      const normalizedPages = pagesArray.map((p) =>
        typeof p === "string" && p.length > 0 ? p : "<p><br/></p>"
      );
      finalContent = JSON.stringify(normalizedPages);
    } else {
      // Raw HTML string
      const hasStructuralTags = /<\/?(p|br|div|h[1-6]|span|ul|ol|li)\b[^>]*>/i.test(content) || content.includes("&nbsp;");
      if (content.trim() || hasStructuralTags) {
        const paginatedPages = paginateHtml(content, {
          ...activeDoc.styleSettings,
          firstPageHeight,
          otherPageHeight
        }, effectiveMaxChars);

        const validPages = (paginatedPages && paginatedPages.length > 0) 
          ? paginatedPages 
          : [content];
        finalContent = JSON.stringify(validPages);
      }
    }

    const updated = { ...activeDoc, content: finalContent };
    await handleSaveDoc(updated);
  };

  const handleUpdateTitle = async (title: string) => {
    if (!activeDoc) return;
    const updated = { ...activeDoc, title };
    await handleSaveDoc(updated);
  };

  const handleUpdateCoverImage = async (coverImage: string) => {
    if (!activeDoc) return;
    const updated = { ...activeDoc, coverImage };
    await handleSaveDoc(updated);
  };

  const handleUpdateDocument = async (updatedDoc: SmartDocument) => {
    await handleSaveDoc(updatedDoc);
  };

  const handleUpdateStyle = async (styleSettings: DocumentStyleSettings) => {
    if (!activeDoc) return;
    const updated = { ...activeDoc, styleSettings };
    await handleSaveDoc(updated);
  };

  const handleUpdateSignatures = async (signatures: DocumentSignature[]) => {
    if (!activeDoc) return;
    const updated = { ...activeDoc, signatures };
    await handleSaveDoc(updated);
  };

  const handleUpdateElements = async (elements: any[]) => {
    if (!activeDoc) return;
    const updated = { ...activeDoc, elements };
    await handleSaveDoc(updated);
  };

  const handleUpdateContentAndSignatures = async (content: string, signatures: DocumentSignature[]) => {
    if (!activeDoc) return;
    const updated = { ...activeDoc, content, signatures };
    await handleSaveDoc(updated);
  };


  const handleScanSuccess = async (scannedText: string) => {
    if (!activeDoc) return;
    
    const isVisual = activeDoc.type === "Visuel" || activeDoc.styleSettings?.isVisualMode;
    let updatedDoc = { ...activeDoc };
    
    if (isVisual) {
      const newElement = {
        id: `el_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
        type: "text" as const,
        content: scannedText,
        pageIndex: activePageIndex,
        x: 10,
        y: 10,
        width: 400,
        height: 200,
        fontFamily: "Inter",
        fontSize: 16,
        fontWeight: "normal",
        fontStyle: "normal",
        textDecoration: "none",
        color: "#1e293b",
        backgroundColor: "transparent",
        borderColor: "transparent",
        borderWidth: 0,
        borderRadius: 0,
        textAlign: "left",
        zIndex: 100,
        rotation: 0
      };
      updatedDoc.elements = [...(updatedDoc.elements || []), newElement];
    } else {
      let currentContent = activeDoc.content || "";
      let isJsonArray = false;
      let pagesArray: string[] = [];

      try {
        const parsed = JSON.parse(currentContent);
        if (Array.isArray(parsed)) {
          isJsonArray = true;
          pagesArray = parsed;
        }
      } catch (e) {}

      if (isJsonArray) {
        const targetIdx = Math.min(Math.max(0, activePageIndex), Math.max(0, pagesArray.length - 1));
        if (pagesArray.length > 0) {
           pagesArray[targetIdx] = pagesArray[targetIdx] + `<br/><br/><p>${scannedText.replace(/\n/g, '<br/>')}</p>`;
        } else {
           pagesArray.push(`<p>${scannedText.replace(/\n/g, '<br/>')}</p>`);
        }
        updatedDoc.content = JSON.stringify(pagesArray);
      } else {
        updatedDoc.content = currentContent + `<br/><br/><p>${scannedText.replace(/\n/g, '<br/>')}</p>`;
      }
    }
    
    await handleUpdateDocument(updatedDoc);
  };

  const handleCreateNewDocument = async () => {
    const quota = await checkQuota('documents', documents.length);
    if (!quota.allowed) {
      handleMonetizationError(quota.reason || "Quota dépassé");
      setActiveTab("moneroo");
      setViewMode("editor");
      setMobileActiveView("document");
      return;
    }
    const newDoc = createNewBlankDocument();
    await handleSaveDoc(newDoc);
    setActiveDocId(newDoc.id);
    setActiveTab("assistant");
    setViewMode("editor");
    setMobileActiveView("document");
    setIsAppSidebarOpen(false);
  };

  const handleCreateNewVisual = async (width: number = 1080, height: number = 1080, format: string = "instagram-post") => {
    const quota = await checkQuota('documents', documents.length);
    if (!quota.allowed) {
      handleMonetizationError(quota.reason || "Quota dépassé");
      setActiveTab("moneroo");
      setViewMode("editor");
      return;
    }
    const newDoc = createNewBlankDocument("Nouveau Visuel", true, width, height, format);
    await handleSaveDoc(newDoc);
    setActiveDocId(newDoc.id);
    setViewMode("editor");
    setMobileActiveView("document");
    setIsAppSidebarOpen(false); // Hide app sidebar to give space to graphic editor
  };

  const handleDeleteDocument = async () => {
    if (!confirm("Voulez-vous vraiment supprimer ce document ? Cette action est irréversible.")) return;
    if (!activeDoc) return;
    const newList = await deleteDocument(activeDoc.id);
    setDocuments(newList);
    setViewMode("documentsList");
    if (newList.length > 0) {
      setActiveDocId(newList[0].id);
    } else {
      const blank = createNewBlankDocument();
      const resetList = await saveDocument(blank);
      setDocuments(resetList);
      setActiveDocId(blank.id);
    }
  };

  // Upgrades plan status
  const handleUpgradePlan = (planName: string) => {
    setPlan(planName);
    localStorage.setItem("simplify_plan", planName);
  };

  // Utility to insert text at the active cursor position in the textarea
  const handleAppendText = (htmlText: string) => {
    setMobileActiveView("document");
    const targetDocId = activeDocId || (documents.length > 0 ? documents[0].id : null);
    if (!targetDocId) return;

    setDocuments(prevDocs => {
      const docIndex = prevDocs.findIndex(d => d.id === targetDocId);
      if (docIndex === -1) return prevDocs;
      
      const doc = prevDocs[docIndex];
      let pages: string[] = [];
      try {
        pages = JSON.parse(doc.content);
        if (!Array.isArray(pages)) {
          pages = [doc.content];
        }
      } catch (e) {
        pages = [doc.content];
      }

      const targetIndex = Math.min(Math.max(0, activePageIndex), Math.max(0, pages.length - 1));

      if (pages.length === 0) {
        pages.push(htmlText);
      } else {
        const targetPage = pages[targetIndex] || "";
        const isDefaultText = targetPage.includes("Écrivez ou dictez votre texte ici") || targetPage.includes("Le présent contrat est établi");
        
        if (isDefaultText) {
          pages[targetIndex] = htmlText;
        } else {
          pages[targetIndex] = targetPage + htmlText;
        }
      }
      
      const updatedDoc = { ...doc, content: JSON.stringify(pages) };
      
      // Fire and forget persistence so we don't block
      saveDocument(updatedDoc).catch(e => console.error("Error saving doc after append:", e));
      
      const newList = [...prevDocs];
      newList[docIndex] = updatedDoc;
      return newList;
    });
  };

  const handleReplaceContent = async (htmlTemplate: string) => {
    setMobileActiveView("document");
    
    let targetDocId = activeDocId;
    if (!targetDocId && documents.length > 0) {
      targetDocId = documents[0].id;
    }

    let preParsedPages: string[] = [];
    try {
      if (typeof htmlTemplate === "string" && htmlTemplate.trim().startsWith("[")) {
        const parsed = JSON.parse(htmlTemplate);
        if (Array.isArray(parsed) && parsed.length > 0) {
          preParsedPages = parsed.map(p => (typeof p === "string" ? p : JSON.stringify(p)));
        }
      }
    } catch (e) {
      // Not a JSON array, proceed with raw template
    }
    
    if (!targetDocId) {
      const newDoc = createNewBlankDocument("Nouveau document (IA)");
      let validPages = preParsedPages;
      if (validPages.length === 0) {
        const paginatedPages = paginateHtml(htmlTemplate, newDoc.styleSettings);
        validPages = (paginatedPages && paginatedPages.length > 0 && paginatedPages.some(p => p.trim())) 
          ? paginatedPages 
          : [htmlTemplate];
      }
      newDoc.content = JSON.stringify(validPages);
      const updatedDocs = await saveDocument(newDoc);
      setDocuments(updatedDocs);
      setActiveDocId(newDoc.id);
      setActivePageIndex(0);
      return;
    }

    setDocuments(prevDocs => {
      const docIndex = prevDocs.findIndex(d => d.id === targetDocId);
      if (docIndex === -1) return prevDocs;
      
      const doc = prevDocs[docIndex];
      let validPages = preParsedPages;
      if (validPages.length === 0) {
        const paginatedPages = paginateHtml(htmlTemplate, doc.styleSettings);
        validPages = (paginatedPages && paginatedPages.length > 0 && paginatedPages.some(p => p.trim())) 
          ? paginatedPages 
          : [htmlTemplate];
      }

      const updatedDoc = { 
        ...doc, 
        content: JSON.stringify(validPages), 
        signatures: [], // CLEAR ALL OLD SIGNATURES/STAMPS
        templateVersion: (doc.templateVersion || 0) + 1 
      };
      saveDocument(updatedDoc).catch(e => console.error(e));
      
      const newList = [...prevDocs];
      newList[docIndex] = updatedDoc;
      return newList;
    });
  };

  const handleImportVisualDocument = async (visualDoc: SmartDocument) => {
    setMobileActiveView("document");
    setSelectedElementIds([]);
    setActivePageIndex(0);
    setActiveStampImage(null);
    
    // Ensure guaranteed unique ID for every import
    const uniqueDocId = "doc_" + Date.now() + "_" + Math.random().toString(36).substring(2, 9);
    visualDoc.id = uniqueDocId;
    
    // Instant display (0ms)
    setDocuments(prev => [visualDoc, ...prev.filter(d => d.id !== uniqueDocId)]);
    setActiveDocId(uniqueDocId);
    setViewMode("editor");
    setIsAppSidebarOpen(false);

    // Save and sync in background
    saveDocument(visualDoc).then(updatedDocs => {
      if (updatedDocs && Array.isArray(updatedDocs)) setDocuments(updatedDocs);
    }).catch(console.warn);
  };

  const handleImportMultiplePdfs = async (files: File[]) => {
    if (!files || files.length === 0) return;
    try {
      setSelectedElementIds([]);
      setActivePageIndex(0);
      setActiveStampImage(null);
      setIsConvertingVisualPdf(true);
      setVisualPdfProgressMsg(`Lecture et conversion de ${files.length} document(s)...`);
      
      const uniqueDocId = "doc_" + Date.now() + "_" + Math.random().toString(36).substring(2, 9);
      const multiPdfDoc = await importMultiplePdfsAsDocument(
        files,
        uniqueDocId,
        (msg) => setVisualPdfProgressMsg(msg)
      );
      
      // Instant display: open PDF immediately!
      setDocuments(prev => [multiPdfDoc, ...prev.filter(d => d.id !== multiPdfDoc.id)]);
      setActiveDocId(multiPdfDoc.id);
      setViewMode("editor");
      setMobileActiveView("document");
      setIsAppSidebarOpen(false);
      setIsPdfImportModalOpen(false);
      setIsConvertingVisualPdf(false);

      // Save and sync in background
      saveDocument(multiPdfDoc).then(updatedDocs => {
        if (updatedDocs && Array.isArray(updatedDocs)) setDocuments(updatedDocs);
      }).catch(console.warn);
    } catch (err: any) {
      console.error("PDF multi-import error:", err);
      alert("Erreur lors de l'importation des PDF : " + (err.message || "Fichier invalide"));
    } finally {
      setIsConvertingVisualPdf(false);
      setVisualPdfProgressMsg("");
    }
  };

  const handleAppendPdfsToDoc = async (targetDoc: SmartDocument, files: File[]) => {
    if (!files || files.length === 0 || !targetDoc) return;
    try {
      setSelectedElementIds([]);
      setActiveStampImage(null);
      setIsConvertingVisualPdf(true);
      setVisualPdfProgressMsg(`Ajout de ${files.length} document(s) à "${targetDoc.title}"...`);

      const updatedDoc = await appendPdfsToExistingDocument(
        targetDoc,
        files,
        (msg) => setVisualPdfProgressMsg(msg)
      );

      // Instant display
      setDocuments(prev => prev.map(d => d.id === updatedDoc.id ? updatedDoc : d));
      setActiveDocId(updatedDoc.id);
      setViewMode("editor");
      setMobileActiveView("document");
      setIsAppSidebarOpen(false);
      setIsPdfImportModalOpen(false);
      setIsConvertingVisualPdf(false);

      // Save and sync in background
      saveDocument(updatedDoc).then(updatedDocs => {
        if (updatedDocs && Array.isArray(updatedDocs)) setDocuments(updatedDocs);
      }).catch(console.warn);
    } catch (err: any) {
      console.error("Error appending PDFs to document:", err);
      alert("Erreur lors de l'ajout des PDF : " + (err.message || "Fichier invalide"));
    } finally {
      setIsConvertingVisualPdf(false);
      setVisualPdfProgressMsg("");
    }
  };

  const handleImportVisualPdf = async (file: File) => {
    await handleImportMultiplePdfs([file]);
  };

  const handleCreateNewDocumentFromImport = async (title: string, content: string, charsPerPage?: number, coverImage?: string) => {
    setMobileActiveView("document");
    const isPureImage = Boolean(coverImage && (!content || !content.trim() || content === '[""]' || content === '[]'));
    const newDoc = createNewBlankDocument(title, isPureImage);
    if (coverImage) {
      newDoc.coverImage = coverImage;
      if (isPureImage) {
        newDoc.type = "Visuel";
        newDoc.styleSettings.isVisualMode = true;
        newDoc.content = "";
        newDoc.pageBackgrounds = [coverImage];
        newDoc.styleSettings.visualBackgroundImage = coverImage;
      }
      newDoc.elements = [
        ...(newDoc.elements || []),
        {
          id: `el_img_import_${Date.now()}`,
          type: "image",
          content: coverImage,
          pageIndex: 0,
          x: 5,
          y: 5,
          width: 720,
          height: 540,
          zIndex: 30,
          rotation: 0,
          lockAspectRatio: true,
          aspectRatio: 720 / 540,
        },
      ];
    }
    if (charsPerPage) {
      newDoc.styleSettings.charsPerPage = charsPerPage;
    }

    let validPages: string[] = [];
    try {
      if (typeof content === "string" && content.trim().startsWith("[")) {
        const parsed = JSON.parse(content);
        if (Array.isArray(parsed) && parsed.length > 0) {
          validPages = parsed.map(p => (typeof p === "string" ? p : JSON.stringify(p)));
        }
      }
    } catch (e) {
      // Not a pre-paginated JSON array
    }

    if (validPages.length === 0) {
      const paginatedPages = paginateHtml(content, newDoc.styleSettings, charsPerPage);
      validPages = (paginatedPages && paginatedPages.length > 0 && paginatedPages.some(p => p.trim())) 
        ? paginatedPages 
        : [content];
    }

    newDoc.content = JSON.stringify(validPages);
    const updatedDocs = await saveDocument(newDoc);
    setDocuments(updatedDocs);
    setActiveDocId(newDoc.id);
    setActivePageIndex(0);
    
    setActiveTab("assistant");
    setViewMode("editor");
  };

  const handleInsertTextAtCursor = async (htmlTemplate: string) => {
    setMobileActiveView("document");
    
    let targetDocId = activeDocId;
    if (!targetDocId && documents.length > 0) {
      targetDocId = documents[0].id;
    }
    
    if (!targetDocId) {
      const newDoc = createNewBlankDocument("Nouveau document (IA)");
      newDoc.content = htmlTemplate;
      const updatedDocs = await saveDocument(newDoc);
      setDocuments(updatedDocs);
      setActiveDocId(newDoc.id);
      setActivePageIndex(0);
      return;
    }

    setDocuments(prevDocs => {
      const docIndex = prevDocs.findIndex(d => d.id === targetDocId);
      if (docIndex === -1) return prevDocs;
      
      const doc = prevDocs[docIndex];
      let pages: string[] = [];
      try {
        pages = JSON.parse(doc.content);
        if (!Array.isArray(pages)) {
          pages = [doc.content];
        }
      } catch (e) {
        pages = [doc.content];
      }

      const targetIndex = Math.min(Math.max(0, activePageIndex), Math.max(0, pages.length - 1));

      if (pages.length === 0) {
        pages.push(htmlTemplate);
      } else {
        const targetPage = pages[targetIndex] || "";
        
        // Explicitly check if insertion template is a line break or empty paragraph (<br />, <p>&nbsp;</p>, etc.)
        const isExplicitBreak = htmlTemplate === "<br />" || htmlTemplate === "<br>" || htmlTemplate === "<p>&nbsp;</p>" || htmlTemplate === "<p><br/></p>" || htmlTemplate === "<p><br></p>";

        const isDefaultText = targetPage.includes("Écrivez ou dictez votre texte ici") || targetPage.includes("Le présent contrat est établi");
        
        // A page is completely empty if it has no text, no image, no style, and no structural tags (<p>, <br>)
        const textOnly = targetPage.replace(/<[^>]+>/g, "").trim();
        const hasStructuralTags = /<\/?(p|br|div|h[1-6])\b[^>]*>/i.test(targetPage) || targetPage.includes("&nbsp;");
        const isCompletelyEmpty = textOnly === "" && !targetPage.includes("<img") && !targetPage.includes("style=") && !hasStructuralTags;

        if ((isCompletelyEmpty || isDefaultText) && !isExplicitBreak) {
          pages[targetIndex] = htmlTemplate;
        } else {
          // Explicitly append the template (including <br />, <p>&nbsp;</p>, or new paragraph tags)
          pages[targetIndex] = targetPage + htmlTemplate;
        }
      }
      
      const updatedDoc = { ...doc, content: JSON.stringify(pages) };
      
      // Fire and forget persistence so we don't block
      saveDocument(updatedDoc).catch(e => console.error("Error saving doc after insert:", e));
      
      const newList = [...prevDocs];
      newList[docIndex] = updatedDoc;
      return newList;
    });
    
    // Try to scroll to the newly added page if it was appended
    setTimeout(() => {
      const container = document.getElementById('document-editor-container');
      if (container) {
        // Find the active page element and scroll to it
        const pageElements = container.children;
        if (pageElements && pageElements[activePageIndex]) {
           pageElements[activePageIndex].scrollIntoView({ behavior: 'auto', block: 'nearest', inline: 'center' });
        }
      }
    }, 50);
  };

  useEffect(() => {
    if (viewMode === "editor") {
      setMobileActiveView("document");
    }
  }, [viewMode]);

  const handleBackNavigation = (e: React.SyntheticEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (debounceSaveTimerRef.current) {
      clearTimeout(debounceSaveTimerRef.current);
      debounceSaveTimerRef.current = null;
    }
    if (latestDocToSaveRef.current) {
      const pendingDoc = latestDocToSaveRef.current;
      saveDocument(pendingDoc).then(() => {
        setSaveStatus("saved");
        setLastSavedTime(new Date());
      }).catch((err) => {
        console.error("Flush save on exit error:", err);
      });
    }
    setIsAppSidebarOpen(false);
    if (viewMode === "editor" || viewMode === "flipbook") {
      setViewMode("documentsList");
      setMobileActiveView("document");
    } else {
      if (activeDocId) {
        setViewMode("editor");
        setMobileActiveView("document");
      } else {
        setViewMode("documentsList");
        setMobileActiveView("document");
      }
    }
  };

  const backBtn = React.useMemo(() => (
    <button
      type="button"
      onClick={handleBackNavigation}
      className="px-3 sm:px-3.5 h-9 rounded-lg shadow-[0_1px_3px_rgba(0,0,0,0.08)] hover:shadow-md transition-all flex items-center space-x-1.5 text-xs font-bold uppercase tracking-wider border border-black/20 bg-white text-black hover:bg-black hover:text-white cursor-pointer shrink-0 group"
      title={viewMode === "editor" ? "Retour à mes documents" : "Retour à l'éditeur"}
    >
      <ChevronLeft size={16} className="text-black group-hover:text-white transition-colors" />
      <span className="text-[11px] font-bold text-black group-hover:text-white transition-colors">
        {viewMode === "editor" ? (t("common.back") || "Mes Documents") : (t("common.backToEditor") || "Éditeur")}
      </span>
    </button>
  ), [viewMode, t]);

  const newDocBtn = React.useMemo(() => (
    <div className="flex items-center flex-nowrap shrink-0 gap-2">
      <ScanButton onScanSuccess={handleScanSuccess} />
      <button
        type="button" onClick={handleCreateNewDocument}
        className="px-2.5 h-9 bg-white text-black border border-black/20 hover:bg-black hover:text-white rounded-lg shadow-[0_1px_3px_rgba(0,0,0,0.08)] hover:shadow-md transition-all flex items-center justify-center cursor-pointer shrink-0 group"
        title={t("common.add")}
      >
        <Plus size={14} className="text-black group-hover:text-white transition-colors" />
      </button>
      <input 
        type="file"
        ref={globalVisualPdfInputRef}
        multiple
        accept="application/pdf,.pdf,image/*"
        onChange={(e) => {
          const files = Array.from(e.target.files || []);
          if (files.length > 0) handleImportMultiplePdfs(files);
          e.target.value = "";
        }}
        className="hidden"
      />
      <button
        type="button"
        onClick={() => setIsPdfImportModalOpen(true)}
        className="px-3 h-9 bg-white text-black border border-black/20 hover:bg-black hover:text-white rounded-lg shadow-[0_1px_3px_rgba(0,0,0,0.08)] hover:shadow-md transition-all flex items-center space-x-1.5 text-xs font-bold tracking-wider cursor-pointer shrink-0 group"
        title="Importer des documents PDF (fusion multi-pages & Flipbook)"
      >
        <FileText size={14} className="text-black group-hover:text-white transition-colors" />
        <span className="hidden md:inline text-black group-hover:text-white transition-colors">Importer PDF</span>
      </button>
    </div>
  ), [t]);

  const isOfflineGuest = !currentUser || currentUser?.id === "offline-guest-user";

  const profileBtn = React.useMemo(() => (
    <div className="flex items-center gap-2 relative z-50 overflow-visible shrink-0">
      {isOfflineGuest ? (
        <button
          type="button"
          onClick={() => {
            setAuthInitialMode("login");
            setCurrentUser(null);
            setShowLandingPage(false);
          }}
          className="flex items-center space-x-1.5 px-3 sm:px-3.5 h-9 rounded-lg shadow-[0_1px_3px_rgba(0,0,0,0.1)] hover:shadow-md transition-all border border-blue-600 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold uppercase tracking-wider cursor-pointer shrink-0"
          title="Se connecter avec un compte Simplify"
        >
          <KeyRound size={14} className="text-white" />
          <span className="text-[11px] font-bold">Connexion</span>
        </button>
      ) : (
        <button
          id="profile_tab_trigger"
          type="button"
          onClick={() => {
            setIsAccountModalOpen(true);
          }}
          className="flex items-center space-x-2 px-2.5 sm:px-3 h-9 rounded-lg shadow-[0_1px_3px_rgba(0,0,0,0.08)] hover:shadow-md transition-all border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:border-blue-500 text-xs font-semibold cursor-pointer shrink-0"
          title="Mon compte & Options de connexion"
        >
          <span className="w-5 h-5 bg-gradient-to-tr from-blue-600 to-indigo-600 text-white rounded-full flex items-center justify-center text-[10px] font-black shrink-0 shadow-xs">
            {String(currentUser?.email || "U").substring(0, 1).toUpperCase()}
          </span>
          <span className="hidden sm:inline text-[11px] font-medium max-w-[120px] truncate">
            {currentUser?.email ? currentUser.email.split('@')[0] : (currentUser?.role === "admin" ? t("nav.admin") : t("nav.profile"))}
          </span>
          <span className="inline-block w-2 h-2 rounded-full bg-emerald-500 shrink-0 ring-2 ring-white dark:ring-slate-800" title="Connecté" />
        </button>
      )}
      <PWAInstallButton />
      <button
        type="button"
        onClick={() => setIsDarkMode(prev => !prev)}
        className="h-9 w-9 rounded-lg bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 transition-all flex items-center justify-center cursor-pointer shadow-[0_1px_3px_rgba(0,0,0,0.08)] shrink-0"
        title={isDarkMode ? t("common.lightMode") || "Passer au mode clair" : t("common.darkMode") || "Passer au mode sombre"}
      >
        {isDarkMode ? <Sun size={15} /> : <Moon size={15} />}
      </button>
      <LanguageSelector variant="compact" />
    </div>
  ), [isOfflineGuest, currentUser, isDarkMode, t]);

  const leftToolbarControls = React.useMemo(() => (
    <div className="flex items-center flex-nowrap space-x-2 md:space-x-3 shrink-0">
      {backBtn}

      <button
        type="button"
        onClick={() => {
          setViewMode("documentsList");
        }}
        className="px-3 h-9 bg-white hover:bg-slate-900 text-slate-800 hover:text-white border border-slate-300 rounded-lg shadow-2xs transition-all flex items-center space-x-1.5 text-xs font-bold uppercase tracking-wider cursor-pointer shrink-0"
        title="Ouvrir la liste de mes documents"
      >
        <FolderOpen size={14} />
        <span>Mes documents</span>
      </button>

      <LanguageSelector variant="horizontal" className="hidden sm:block" />
      {newDocBtn}

      <button
        type="button"
        onClick={handleCollaborate}
        className="px-3 h-9 bg-white hover:bg-black text-black hover:text-white border border-black/20 rounded-lg shadow-[0_1px_3px_rgba(0,0,0,0.08)] transition-all flex items-center space-x-1.5 text-xs font-bold uppercase tracking-wider cursor-pointer shrink-0"
        title="Collaborer en temps réel"
      >
        <Share2 size={14} />
        <span className="hidden sm:inline text-[11px]">Collaborer</span>
      </button>

      <button
        type="button"
        onClick={() => {
          setActiveTab("importer");
          setIsAppSidebarOpen(true);
          setMobileActiveView("tools"); setIsFullscreen(false);
        }}
        className="px-3 h-9 bg-white hover:bg-black text-black hover:text-white border border-black/20 rounded-lg shadow-[0_1px_3px_rgba(0,0,0,0.08)] transition-all flex items-center space-x-1.5 text-xs font-bold uppercase tracking-wider cursor-pointer shrink-0"
        title="Importer et analyser un document avec l'IA (PDF, Word, Image, Audio)"
      >
        <FolderPlus size={14} />
        <span className="hidden sm:inline text-[11px]">Import & Analyse IA</span>
      </button>

      {/* Switcher segmented control with distinct spacing */}
      <div className="flex items-center gap-2.5 shrink-0 ml-1">
        <button
          type="button"
          onClick={() => {
            setMobileActiveView("tools"); setIsFullscreen(false);
            setIsAppSidebarOpen(true);
          }}
          className={`px-3 h-9 text-xs font-bold uppercase tracking-wider rounded-lg border transition-all flex items-center space-x-1.5 cursor-pointer shadow-2xs ${
            isAppSidebarOpen || mobileActiveView === "tools"
              ? "border-blue-600 bg-blue-50 text-blue-700 font-extrabold"
              : "border-slate-300 bg-white hover:bg-slate-50 text-slate-700"
          }`}
          title="Afficher les Outils & Saisie"
        >
          <Sparkles size={13} className="text-blue-600" />
          <span className="hidden sm:inline">Outils</span>
          <span className="inline sm:hidden">Outils</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setMobileActiveView("document");
            setIsAppSidebarOpen(false);
          }}
          className={`px-3 h-9 text-xs font-bold uppercase tracking-wider rounded-lg border transition-all flex items-center space-x-1.5 cursor-pointer shadow-2xs ${
            !isAppSidebarOpen && mobileActiveView === "document"
              ? "border-blue-600 bg-blue-50 text-blue-700 font-extrabold"
              : "border-slate-300 bg-white hover:bg-slate-50 text-slate-700"
          }`}
          title="Afficher le Document & Mise en forme"
        >
          <FileText size={13} className="text-blue-600" />
          <span className="hidden sm:inline">Mise en forme</span>
          <span className="inline sm:hidden">Doc</span>
        </button>
      </div>
    </div>
  ), [backBtn, newDocBtn, handleCollaborate]);

  const [publicFormToken, setPublicFormToken] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    const match = window.location.pathname.match(/^\/forms\/[^/]+\/([a-zA-Z0-9_-]+)/);
    if (match && match[1]) return match[1];
    const urlParams = new URLSearchParams(window.location.search);
    return urlParams.get("publicForm") || null;
  });

  const [marketplaceRoute, setMarketplaceRoute] = useState<{
    active: boolean;
    slug?: string;
    id?: string;
  }>(() => {
    if (typeof window === "undefined") return { active: false };
    const detailMatch = window.location.pathname.match(/^\/emplois\/([^/]+)\/([^/]+)/);
    if (detailMatch) {
      return {
        active: true,
        slug: decodeURIComponent(detailMatch[1]),
        id: decodeURIComponent(detailMatch[2]),
      };
    }
    if (window.location.pathname === "/emplois" || window.location.pathname.startsWith("/emplois/")) {
      return { active: true };
    }
    return { active: false };
  });

  useEffect(() => {
    const onPopState = () => {
      const formMatch = window.location.pathname.match(/^\/forms\/[^/]+\/([a-zA-Z0-9_-]+)/);
      if (formMatch && formMatch[1]) {
        setPublicFormToken(formMatch[1]);
        setMarketplaceRoute({ active: false });
        return;
      }
      setPublicFormToken(null);
      const detailMatch = window.location.pathname.match(/^\/emplois\/([^/]+)\/([^/]+)/);
      if (detailMatch) {
        setMarketplaceRoute({
          active: true,
          slug: decodeURIComponent(detailMatch[1]),
          id: decodeURIComponent(detailMatch[2]),
        });
      } else if (window.location.pathname === "/emplois" || window.location.pathname.startsWith("/emplois/")) {
        setMarketplaceRoute({ active: true });
      } else {
        setMarketplaceRoute({ active: false });
      }
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  if (marketplaceRoute.active) {
    return (
      <ErrorBoundary>
        <MarketplacePublicView
          initialSlug={marketplaceRoute.slug}
          initialListingId={marketplaceRoute.id}
          isDarkMode={isDarkMode}
          currentUser={currentUser}
          onNavigateHome={() => {
            window.history.pushState({}, "", "/");
            setMarketplaceRoute({ active: false });
          }}
          onOpenApplyForm={(formSlug, token) => {
            window.history.pushState({}, "", `/forms/${encodeURIComponent(formSlug)}/${encodeURIComponent(token)}`);
            setMarketplaceRoute({ active: false });
            setPublicFormToken(token);
          }}
          onNavigateCreateForm={() => {
            window.history.pushState({}, "", "/");
            setMarketplaceRoute({ active: false });
            if (currentUser) {
              setViewMode("editor");
              setActiveTab("forms");
              setIsAppSidebarOpen(true);
              setMobileActiveView("tools");
            } else {
              setAuthInitialMode("login");
              setShowLandingPage(false);
            }
          }}
        />
      </ErrorBoundary>
    );
  }

  if (publicFormToken) {
    return (
      <ErrorBoundary>
        <React.Suspense
          fallback={
            <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-3">
              <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-blue-600" />
              <span className="text-sm text-slate-600 font-semibold">Chargement du formulaire...</span>
            </div>
          }
        >
          <PublicFormView publicToken={publicFormToken} />
        </React.Suspense>
      </ErrorBoundary>
    );
  }

  if (authLoading) {
    return (
      <div id="auth_loading_screen" className="min-h-screen bg-white flex flex-col items-center justify-center font-sans select-none">
        <div className="relative flex items-center justify-center">
          {/* Cercle de rotation fluide et bien visible autour du logo */}
          <div 
            className="absolute w-36 h-36 sm:w-44 sm:h-44 rounded-full border-[3.5px] border-slate-100 border-t-blue-600 border-r-teal-500 animate-spin" 
            style={{ animationDuration: '1.2s' }} 
          />
          {/* Anneau lumineux externe concentrique */}
          <div 
            className="absolute w-44 h-44 sm:w-52 sm:h-52 rounded-full border border-blue-400/25 border-dashed animate-spin" 
            style={{ animationDuration: '6s', animationDirection: 'reverse' }} 
          />
          {/* Halo doux */}
          <div className="absolute w-28 h-28 bg-gradient-to-tr from-blue-500/10 to-teal-400/10 rounded-full blur-xl" />

          {/* Logo animé zoom devant / zoom derrière */}
          <div className="relative z-10 flex items-center justify-center animate-logo-zoom drop-shadow-sm">
            <SimplifyLogo size={92} isLoader={false} />
          </div>
        </div>
      </div>
    );
  }

  if (!currentUser && viewMode !== "flipbook") {
    if (showLandingPage) {
      return (
        <>
          <LandingPage 
            onStart={() => {
              setAuthInitialMode("register");
              setShowLandingPage(false);
            }} 
            onLogin={() => {
              setAuthInitialMode("login");
              setShowLandingPage(false);
            }}
            onExploreMarketplace={() => {
              window.history.pushState({}, "", "/emplois");
              setMarketplaceRoute({ active: true });
            }}
          />
          <PWAInstallNotification />
        </>
      );
    }
    return (
      <ErrorBoundary>
        <AuthPage 
          initialMode={authInitialMode}
          onLoginSuccess={(user) => {
            setCurrentUser(user);
            setShowLandingPage(false);
            setViewMode("editor");
            setMobileActiveView("tools");
            setIsAppSidebarOpen(true);
            if (user?.role === 'admin') {
              setActiveTab('admin');
            } else {
              setActiveTab('assistant');
            }
            loadDocs();
          }} 
          onBack={() => {
            if (documents.length > 0) {
              const offlineUser = {
                id: "offline-guest-user",
                email: "hors-ligne@simplify.local",
                role: "standard" as const,
                organization: "Mode Hors-ligne",
                savedSignatures: []
              };
              setCurrentUser(offlineUser);
            } else {
              setShowLandingPage(true);
            }
          }} 
          onContinueOffline={() => {
            const offlineUser = {
              id: "offline-guest-user",
              email: "hors-ligne@simplify.local",
              role: "standard" as const,
              organization: "Mode Hors-ligne",
              savedSignatures: []
            };
            setCurrentUser(offlineUser);
            setShowLandingPage(false);
          }}
        />
        <PWAInstallNotification />
      </ErrorBoundary>
    );
  }

  return (
    <div className={`h-[100dvh] overflow-hidden bg-white text-slate-800 flex flex-col font-sans relative`}>
      <ErrorToast />

      

      {/* Main Fullscreen Workspace Area */}

      <main className="flex-1 flex flex-col lg:flex-row overflow-hidden max-w-full">
        <React.Suspense fallback={
          <div className="flex-1 flex items-center justify-center h-full w-full bg-slate-50 dark:bg-slate-900">
            <div className="flex flex-col items-center gap-3">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600"></div>
              <span className="text-xs text-slate-500 font-medium">Chargement...</span>
            </div>
          </div>
        }>
        
        {viewMode === "documentsList" && (
          <div className="flex-1 w-full h-full">
            <DocumentsList 
              documents={documents}
              isLoading={isSyncingDocs}
              onRefresh={() => loadDocs()}
              onSelectDocument={(id) => {
                setActiveDocId(id);
                setViewMode("editor");
                setMobileActiveView("document");
                setIsAppSidebarOpen(true);
              }}
              onCreateNewDocument={handleCreateNewDocument}
              onCreateNewVisual={handleCreateNewVisual}
              onImportVisualDocument={handleImportVisualPdf}
              onOpenPdfImport={() => setIsPdfImportModalOpen(true)}
              onOpenAdministrativeBinder={() => setIsAdministrativeBinderOpen(true)}
              onDeleteDocument={async (id) => {
                const newList = await deleteDocument(id);
                setDocuments(newList);
                if (activeDocId === id) {
                  setActiveDocId(newList.length > 0 ? newList[0].id : "");
                }
              }}
              onDuplicateDocument={async (doc) => {
                const duplicate: SmartDocument = {
                  ...doc,
                  id: "doc_" + Date.now() + "_" + Math.random().toString(36).substring(2, 7),
                  title: `${doc.title || "Document"} (Copie)`,
                  createdAt: new Date().toISOString(),
                  updatedAt: new Date().toISOString()
                };
                const updatedList = await saveDocument(duplicate);
                setDocuments(updatedList);
              }}
              leftControls={backBtn}
              rightControls={profileBtn}
            />
          </div>
        )}

        
        {viewMode === "flipbook" && activeDoc && (
          <div className="flex-1 w-full h-full">
            <FlipbookViewer 
              document={activeDoc} 
              onClose={() => {
                const urlParams = new URLSearchParams(window.location.search);
                const isShared = urlParams.get("flipbook") === "true" || urlParams.has("flipbookId") || urlParams.get("view") === "flipbook" || window.location.pathname.includes("/flipbook");
                if (isShared) {
                   window.location.href = "/";
                } else {
                   setViewMode("editor");
                }
              }} 
            />
          </div>
        )}

        {viewMode === "documentDetail" && selectedSupabaseDoc && (
          <div className="flex-1 w-full h-full">
            <DocumentDetail 
              document={selectedSupabaseDoc}
              onBack={() => setViewMode("documentsList")}
              onDocumentUpdated={(updated) => setSelectedSupabaseDoc(updated)}
              onDocumentDeleted={() => {
                setSelectedSupabaseDoc(null);
                setViewMode("documentsList");
              }}
            />
          </div>
        )}

        {viewMode === "editor" && (
          <>
            {/* Left Side control column panel (Draft Selector + Intelligent Tools) */}
            {!isFullscreen && ((isAppSidebarOpen || mobileActiveView === "tools") ? (
            <div className={`w-full ${activeTab === "forms" || activeTab === "admin" ? "lg:w-[880px] xl:w-[1040px]" : "lg:w-[450px]"} bg-white border-b lg:border-b-0 lg:border-r border-slate-200 flex-col lg:flex-row shrink-0 h-full relative z-20 ${
              mobileActiveView === "tools" ? "flex flex-1" : "hidden lg:flex"
            }`}>
              <button 
                onClick={() => setIsAppSidebarOpen(false)}
                className="absolute top-4 -right-4 w-8 h-8 bg-white border border-slate-200 rounded-full shadow-md hidden lg:flex items-center justify-center text-slate-500 hover:text-blue-600 hover:bg-slate-50 z-50 cursor-pointer transition-all"
                title="Masquer les outils"
              >
                <ChevronLeft size={16} />
              </button>
              
              {/* Mobile Only Header for Tools */}
              <div className="flex lg:hidden h-14 bg-white border-b border-slate-200 items-center justify-between px-2 shrink-0 shadow-sm z-30">
                <div className="flex items-center space-x-2">
                  {backBtn}
                </div>
                <div className="bg-slate-100 p-0.5 rounded-lg flex border border-slate-200 shadow-sm shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setMobileActiveView("tools"); setIsFullscreen(false);
                      setIsAppSidebarOpen(true);
                    }}
                    className="px-3 py-1 text-[11px] font-bold uppercase tracking-wider rounded-md transition-all flex items-center space-x-1 cursor-pointer bg-white text-blue-600 shadow-sm font-extrabold"
                  >
                    <Sparkles size={11} className="text-blue-500 animate-pulse" />
                    <span className="inline">{t("common.tools")}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileActiveView("document");
                      setIsAppSidebarOpen(false);
                    }}
                    className="px-3 py-1 text-[11px] font-bold uppercase tracking-wider rounded-md transition-all flex items-center space-x-1 cursor-pointer text-slate-500 hover:text-slate-700"
                  >
                    <FileText size={11} />
                    <span className="inline">{t("editor.formatting")}</span>
                  </button>
                </div>
              </div>
              
              <div className="flex w-full h-full overflow-hidden flex-col lg:flex-row">
              {/* Main Saisie Tool Navigation Bar (Tabs) - Rectangular buttons centered vertically with breathing room */}
              <div className="flex lg:flex-col items-center border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900 overflow-x-auto lg:overflow-y-auto custom-scrollbar shrink-0 w-full lg:w-[165px] lg:h-full px-3.5 py-3.5 lg:py-4 lg:px-2.5 gap-3" onWheel={(e) => {
                if (window.innerWidth < 1024 && e.deltaY !== 0) {
                  e.currentTarget.scrollLeft += e.deltaY;
                }
              }}>
                {[
                  { id: "forms", label: "Formulaires & Inscriptions", icon: ClipboardList },
                  { id: "marketplace", label: "Offre d'emploi", icon: Globe },
                  { id: "importer", label: t("common.import"), icon: FolderPlus },
                  { id: "templates", label: t("nav.templates"), icon: LayoutTemplate },
                  { id: "visuals", label: "Visuels", icon: ImageIcon },
                  { id: "layers", label: "Calques", icon: SquareStack },
                  { id: "assistant", label: t("nav.aiAssistant"), icon: Bot },
                  { id: "summary", label: t("ai.summarize"), icon: FileText },
                  { id: "handwriting", label: t("nav.ocrHandwriting"), icon: BookOpen },
                  { id: "excel", label: t("tools.excelTitle"), icon: Table },
                  { id: "signature", label: t("tools.signatureTitle"), icon: PenTool },
                  { id: "optimizer", label: t("common.clear"), icon: Trash2 },
                  { id: "moneroo", label: t("nav.pricing"), icon: CreditCard },
                  ...(currentUser && currentUser.role === "admin" ? [
                    { id: "seo", label: t("tools.seoTitle"), icon: Globe },
                    { id: "admin", label: t("nav.admin"), icon: Lock }
                  ] : [])
                ].map((tab) => {
                  const Icon = tab.icon;
                  const isSelected = activeTab === tab.id;
                  const isLockedForFree = plan === 'free' && currentUser?.role !== 'admin' && ["assistant", "summary", "seo", "layers"].includes(tab.id);

                  return (
                    <button
                      key={tab.id}
                      type="button"
                      data-active={isSelected ? "true" : "false"}
                      onClick={() => {
                        if (tab.id === 'marketplace') {
                          window.history.pushState({}, "", "/emplois");
                          setMarketplaceRoute({ active: true });
                          return;
                        }
                        if (tab.id === 'moneroo') {
                          setShowPricing(true);
                          return;
                        }
                        if (isLockedForFree) {
                          setShowPricing(true);
                          return;
                        }
                        setActiveTab(tab.id as SaisieTab);
                      }}
                      className={`btn-compact shrink-0 lg:w-full px-4 py-2 h-9 rounded-lg text-[10px] font-bold uppercase tracking-wider border transition-all flex flex-row items-center justify-center lg:justify-start gap-2 whitespace-nowrap cursor-pointer relative shadow-2xs ${
                        isSelected 
                           ? "active border-slate-900 dark:border-blue-500 text-white bg-slate-900 dark:bg-blue-600 shadow-xs" 
                           : "border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700"
                      }`}
                    >
                      <div className="relative flex items-center justify-center shrink-0">
                        <Icon size={14} className={`${isSelected ? "text-white" : "text-slate-500 dark:text-slate-400"} ${clickedTab === tab.id ? "rotate-animation" : ""}`} />
                        {isLockedForFree && (
                          <div className="absolute -top-1.5 -right-1.5 bg-slate-900 text-white rounded-full p-0.5 shadow-sm">
                            <Lock size={8} />
                          </div>
                        )}
                      </div>
                      <span className="text-[10px] font-bold tracking-wide leading-none">{tab.label}</span>
                    </button>
                  );
                })}
              </div>
              {/* Panel Drawer Content */}
              <div className="flex-1 flex flex-col overflow-hidden h-full">
                  <div className="p-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between shrink-0">
                    <div className="flex items-center space-x-2 flex-1 min-w-0">
                      <FolderOpen size={14} className="text-slate-400 shrink-0" />
                      <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider shrink-0 hidden sm:inline-block">{t("common.details")} :</span>
                      <select
                        value={activeDocId}
                        onChange={(e) => setActiveDocId(e.target.value)}
                        className="flex-1 min-w-0 w-full bg-transparent text-xs font-bold text-slate-700 outline-none border-none py-0.5 focus:ring-0 cursor-pointer"
                      >
                      {documents.map((doc) => (
                        <option key={doc.id} value={doc.id}>
                          {doc.title || t("documents.untitledDoc")} ({doc.type})
                        </option>
                      ))}
                    </select>
                    <button
                      onClick={handleDeleteDocument}
                      title={t("common.delete")}
                      className="p-1 shrink-0 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-sm transition-colors mr-2"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>

                {/* Active Tool Panel Content Drawer */}
                <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-white dark:bg-slate-900">
                  {activeTab === "forms" && (
                    <FormsRegistrationsPanel
                      currentUser={currentUser}
                      onRequestUpgrade={() => setShowPricing(true)}
                      onOpenPublicMarketplace={() => {
                        window.history.pushState({}, "", "/emplois");
                        setMarketplaceRoute({ active: true });
                      }}
                    />
                  )}

                  {activeTab === "importer" && (
                    <ImportPanel 
                      onInsertText={handleInsertTextAtCursor}
                      onReplaceContent={handleReplaceContent}
                      onCreateNewDocument={handleCreateNewDocumentFromImport}
                      onImportVisualDocument={handleImportVisualDocument}
                      onOpenAdministrativeBinder={() => setIsAdministrativeBinderOpen(true)}
                    />
                  )}
                  
                  {activeTab === "ocr" && (
                    <OcrPanel 
                      onInsertText={handleInsertTextAtCursor} 
                      onSetTitle={handleUpdateTitle}
                    />
                  )}

                  {activeTab === "handwriting" && (
                    <HandwritingPanel 
                      onInsertText={handleInsertTextAtCursor} 
                    />
                  )}

                  {activeTab === "assistant" && (
                    <AIAssistantPanel 
                      documentContent={activeDocHtml} 
                      onReplaceContent={handleReplaceContent}
                      onInsertContent={handleInsertTextAtCursor}
                      onCreateNewDocument={handleCreateNewDocumentFromImport}
                      onBack={() => {
                        setMobileActiveView("document");
                        setIsAppSidebarOpen(false);
                      }}
                    />
                  )}

                  {activeTab === "summary" && (
                    <SummaryPanel 
                      documentContent={activeDocHtml} 
                      onInsertContent={handleInsertTextAtCursor}
                    />
                  )}

                  {activeTab === "table" && (
                    <TableExtractorPanel 
                      documentContent={activeDocHtml} 
                      onInsertContent={handleInsertTextAtCursor}
                    />
                  )}

                  {activeTab === "visuals" && activeDoc && (
                    <VisualPanel 
                      document={activeDoc}
                      onUpdateStyle={handleUpdateStyle}
                      onUpdateDocument={handleUpdateDocument}
                      onExport={(fmt) => {
                        window.dispatchEvent(new CustomEvent("trigger-doc-export", { detail: { format: fmt } }));
                      }}
                    />
                  )}

                  {activeTab === "layers" && activeDoc && (
                    <LayersPanel 
                      document={activeDoc}
                      onUpdateElements={handleUpdateElements}
                      selectedElementIds={selectedElementIds}
                      onSelectElement={(id) => {
                        setSelectedElementIds(prev => {
                          if (prev.includes(id)) {
                            return prev.filter(i => i !== id);
                          } else {
                            return [id];
                          }
                        });
                      }}
                    />
                  )}

                  {activeTab === "templates" && (
                    <TemplatesPanel 
                      onInsertTemplate={handleReplaceContent}
                    />
                  )}
                  
                  {activeTab === "smart_template" && (
                    <SmartTemplate
                      content={activeDocHtml}
                      onApplyTemplate={handleReplaceContent}
                    />
                  )}
                  
                  {activeTab === "variables" && (
                    <VariablesPanel 
                      documentContent={activeDocHtml} 
                      onUpdateContent={handleUpdateContent} 
                    />
                  )}

                  {activeTab === "industrial" && activeDoc && (
                    <IndustrialEntryPanel 
                      document={activeDoc} 
                      onChangeDocument={handleUpdateDocument}
                      activePageIndex={activePageIndex}
                    />
                  )}
                  
                  {activeTab === "excel" && (
                    <ExcelAssistantPanel />
                  )}
                  
                  {activeTab === "signature" && (
                    <SignaturePanel 
                      onSelectSignatureForStamping={(sigId) => {
                        if (activeStampImage === sigId) {
                          // Force a re-trigger so the editor knows this is a "new" stamping session
                          setActiveStampImage(null);
                          setTimeout(() => setActiveStampImage(sigId), 10);
                        } else {
                          setActiveStampImage(sigId);
                        }
                        setMobileActiveView("document");
                      }} 
                      activeSignatureId={activeStampImage}
                      currentUser={currentUser}
                      onUpdateUser={setCurrentUser}
                      activeDocument={activeDoc || undefined}
                      onUpdateSignatures={handleUpdateSignatures}
                    />
                  )}

                  {activeTab === "moneroo" && (
                    <MonerooPanel 
                      currentPlan={plan} 
                      onUpgradeSuccess={handleUpgradePlan}
                    />
                  )}

                  {activeTab === "drive" && (
                    <DrivePanel 
                      onInsertContent={handleInsertTextAtCursor} 
                      onSetTitle={handleUpdateTitle}
                    />
                  )}

                  {activeTab === "optimizer" && (
                    <OptimizerPanel 
                      onRefreshDocs={async () => {
                        const saved = await getSavedDocuments();
                        if (saved.length > 0) {
                          setDocuments(saved);
                        }
                      }}
                    />
                  )}

                  {activeTab === "seo" && (
                    <SeoPanel 
                      documents={documents}
                      activeDocumentId={activeDocId}
                      onUpdateDocument={async (docId, updatedFields) => {
                        const docToUpdate = documents.find(d => d.id === docId);
                        if (docToUpdate) {
                          const updated = { ...docToUpdate, ...updatedFields };
                          await handleUpdateDocument(updated);
                        }
                      }}
                      onRefreshDocs={async () => {
                        const saved = await getSavedDocuments();
                        if (saved.length > 0) {
                          setDocuments(saved);
                        }
                      }}
                    />
                  )}

                  {activeTab === "admin" && (
                    <AdminPanel />
                  )}


                  {activeTab === "profile" && (
                    <UserProfile 
                      user={currentUser} 
                      onUpdateSuccess={(updated) => setCurrentUser(updated)} 
                      onLogout={async () => {
                        await authService.logout();
                        setDocuments([]);
                        setActiveDocId(null);
                        setLocalCachedDocuments([]);
                        setCurrentUser(null);
                      }} 
                      onOpenPricing={() => setShowPricing(true)}
                    />
                  )}
                </div>
              </div>
              </div>

            </div>
            ) : (
            <div className="hidden lg:flex w-12 bg-white border-r border-slate-200 flex-col shrink-0 h-full overflow-visible items-center pt-4 relative shadow-md z-20">
              <button 
                onClick={() => setIsAppSidebarOpen(true)}
                className="absolute top-4 -right-4 w-8 h-8 bg-white border border-slate-200 rounded-full shadow-md flex items-center justify-center text-slate-500 hover:text-blue-600 hover:bg-slate-50 z-50 cursor-pointer transition-all"
                title="Afficher les outils"
              >
                <ChevronRight size={16} />
              </button>
              <div className="mt-12 text-[10px] font-bold text-slate-400 tracking-widest uppercase" style={{ writingMode: "vertical-rl", textOrientation: "mixed" }}>
                Outils & IA
              </div>
            </div>
            ))}

        {/* Right Side Workspace paper column */}
        <div className={`flex-1 h-full min-h-0 bg-slate-50 flex-col overflow-hidden ${
          mobileActiveView === "document" ? "flex" : "hidden lg:flex"
        }`}>
          {activeDoc ? (
            <ErrorBoundary>
              <DocumentEditor 
                document={activeDoc} 
              isFullscreen={isFullscreen}
              onToggleFullscreen={handleToggleFullscreen} 
              selectedElementIds={selectedElementIds}
              onSelectElements={setSelectedElementIds}
              onOpenAdministrativeBinder={() => setIsAdministrativeBinderOpen(true)}
              onOpenPdfImport={() => setIsPdfImportModalOpen(true)}
              saveStatus={saveStatus}
              lastSavedTime={lastSavedTime}
              onChangeContent={handleUpdateContent}
              onChangeTitle={handleUpdateTitle}
              onChangeCoverImage={handleUpdateCoverImage}
              onChangeDocument={handleUpdateDocument}
              onRequestUpgrade={() => setShowPricing(true)}
              onUpdateSignatures={handleUpdateSignatures}
              onUpdateContentAndSignatures={handleUpdateContentAndSignatures}
              activeSignatureId={activeStampImage}
              onActivePageChange={handleActivePageChangeStable}
              onClearActiveSignature={() => setActiveStampImage(null)}
              onUpdateStyle={handleUpdateStyle}
              leftToolbarControls={leftToolbarControls}
              rightToolbarControls={profileBtn}
            />
            </ErrorBoundary>
          ) : (
            <div className="flex-1 flex flex-col bg-slate-100">
              <div className="flex lg:hidden h-14 bg-white border-b border-slate-200 items-center justify-between px-2 shrink-0 shadow-sm z-30">
                <div className="flex items-center space-x-2">
                  {backBtn}
                  {newDocBtn}
                </div>
                <div className="bg-slate-100 p-0.5 rounded-lg flex border border-slate-200 shadow-sm shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setMobileActiveView("tools"); setIsFullscreen(false);
                      setIsAppSidebarOpen(true);
                    }}
                    className={`px-3 py-1 text-[11px] font-bold uppercase tracking-wider rounded-md transition-all flex items-center space-x-1 cursor-pointer ${
                      (isAppSidebarOpen || mobileActiveView === "tools")
                        ? "bg-white text-blue-600 shadow-sm font-extrabold"
                        : "text-slate-500 hover:text-slate-700"
                    }`}
                  >
                    <Sparkles size={11} className={(isAppSidebarOpen || mobileActiveView === "tools") ? "text-blue-500 animate-pulse" : ""} />
                    <span className="inline">Outils</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileActiveView("document");
                      setIsAppSidebarOpen(false);
                    }}
                    className={`px-3 py-1 text-[11px] font-bold uppercase tracking-wider rounded-md transition-all flex items-center space-x-1 cursor-pointer ${
                      (!isAppSidebarOpen && mobileActiveView === "document")
                        ? "bg-white text-blue-600 shadow-sm font-extrabold"
                        : "text-slate-500 hover:text-slate-700"
                    }`}
                  >
                    <FileText size={11} className={(!isAppSidebarOpen && mobileActiveView === "document") ? "text-blue-500" : ""} />
                    <span className="inline">Doc</span>
                  </button>
                </div>
              </div>
              <div className="hidden lg:flex h-14 bg-white border-b border-slate-200 items-center px-4 shrink-0 shadow-sm z-30">
                {!isAppSidebarOpen && (
                  <button
                    onClick={() => setIsAppSidebarOpen(true)}
                    className="flex items-center space-x-2 px-3 py-1.5 bg-white border border-slate-200 text-slate-700 rounded-md hover:bg-slate-50 text-xs font-bold transition-all shadow-sm"
                  >
                    <ChevronRight size={14} />
                    <span>Afficher les outils</span>
                  </button>
                )}
              </div>
              <div className="flex-1 flex items-center justify-center text-slate-400 text-xs uppercase tracking-wider font-mono">
                Sélectionnez ou créez d'abord un document.
              </div>
            </div>
          )}
        </div>
        </>
        )}
        </React.Suspense>

      </main>

      <SymbolBand />

      {/* Real-time Collaboration & Multi-App Share Dialog */}
      <React.Suspense fallback={null}>
        {isShareModalOpen && (
          <ShareModal
            isOpen={isShareModalOpen}
            onClose={() => setIsShareModalOpen(false)}
            title={activeDoc?.title || "Document"}
            docId={activeDocId}
          />
        )}

        {showPricing && (
          <PricingModal onClose={() => setShowPricing(false)} />
        )}
      </React.Suspense>

      {/* Dedicated Account & Authentication Modal */}
      {isAccountModalOpen && (
        <div 
          className="fixed inset-0 z-[500] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150"
          onClick={() => setIsAccountModalOpen(false)}
        >
          <div 
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl max-w-sm sm:max-w-md w-full overflow-hidden text-slate-800 dark:text-slate-100 animate-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50">
              <div className="flex items-center space-x-2">
                <User className="text-blue-600 dark:text-blue-400" size={18} />
                <h3 className="font-bold text-sm tracking-tight text-slate-800 dark:text-slate-100">
                  Mon Compte & Session
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsAccountModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                title="Fermer"
              >
                <XIcon size={18} />
              </button>
            </div>

            {/* User Identity Card */}
            <div className="p-5 space-y-4">
              <div className="flex items-center space-x-3.5 p-3.5 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200/80 dark:border-slate-700/60">
                <div className="w-12 h-12 rounded-full bg-gradient-to-tr from-blue-600 to-indigo-600 text-white flex items-center justify-center text-lg font-black shrink-0 shadow-sm">
                  {String(currentUser?.email || "U").substring(0, 1).toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-sm truncate text-slate-900 dark:text-white" title={currentUser?.email}>
                    {currentUser?.email || "Utilisateur"}
                  </p>
                  <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                      currentUser?.role === "admin" 
                        ? "bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300" 
                        : "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300"
                    }`}>
                      {currentUser?.role === "admin" ? "Administrateur" : "Utilisateur Standard"}
                    </span>
                    {currentUser?.organization && (
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[130px]">
                        • {currentUser.organization}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Quick Navigation Items */}
              <div className="space-y-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setIsAccountModalOpen(false);
                    setActiveTab("profile");
                    setIsAppSidebarOpen(true);
                    setMobileActiveView("tools");
                    if (viewMode !== "editor" && viewMode !== "flipbook") setViewMode("editor");
                  }}
                  className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors border border-transparent hover:border-slate-200 dark:hover:border-slate-700 cursor-pointer text-left"
                >
                  <span className="flex items-center gap-2.5">
                    <Sliders size={15} className="text-blue-600 shrink-0" />
                    <span>Paramètres du profil & Historique</span>
                  </span>
                  <ChevronRight size={14} className="text-slate-400 shrink-0" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setIsAccountModalOpen(false);
                    setShowPricing(true);
                  }}
                  className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors border border-transparent hover:border-slate-200 dark:hover:border-slate-700 cursor-pointer text-left"
                >
                  <span className="flex items-center gap-2.5">
                    <CreditCard size={15} className="text-emerald-600 shrink-0" />
                    <span>Formules d'abonnement & Quota ({plan})</span>
                  </span>
                  <ChevronRight size={14} className="text-slate-400 shrink-0" />
                </button>
              </div>

              {/* Primary Actions: Se déconnecter / Se connecter */}
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                {/* Déconnexion Button */}
                <button
                  type="button"
                  onClick={async () => {
                    setIsAccountModalOpen(false);
                    try {
                      await authService.logout();
                    } catch (e) {
                      console.warn("Logout error:", e);
                    }
                    setDocuments([]);
                    setActiveDocId(null);
                    setLocalCachedDocuments([]);
                    setCurrentUser(null);
                    setAuthInitialMode("login");
                    setShowLandingPage(false);
                  }}
                  className="w-full flex items-center justify-center space-x-2 px-4 py-2.5 rounded-xl bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-900/60 font-bold text-xs transition-colors border border-red-200 dark:border-red-900/50 cursor-pointer active:scale-98"
                >
                  <LogOut size={15} />
                  <span>Se déconnecter (Déconnexion)</span>
                </button>

                {/* Reconnect / Change Account Button */}
                <button
                  type="button"
                  onClick={() => {
                    setIsAccountModalOpen(false);
                    setAuthInitialMode("login");
                    setCurrentUser(null);
                    setShowLandingPage(false);
                  }}
                  className="w-full flex items-center justify-center space-x-2 px-4 py-2 rounded-xl text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 font-medium text-xs transition-colors cursor-pointer"
                >
                  <KeyRound size={14} />
                  <span>Changer de compte / Se connecter</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <React.Suspense fallback={null}>
        {isAdministrativeBinderOpen && (
          <AdministrativeBinderModal
            isOpen={isAdministrativeBinderOpen}
            onClose={() => setIsAdministrativeBinderOpen(false)}
            onComplete={handleCompleteAdministrativeBinder}
            existingDocuments={documents}
          />
        )}

        {isPdfImportModalOpen && (
          <PdfImportModal
            isOpen={isPdfImportModalOpen}
            onClose={() => setIsPdfImportModalOpen(false)}
            documents={documents}
            activeDoc={activeDoc}
            onImportNewDocument={handleImportMultiplePdfs}
            onAppendToDocument={handleAppendPdfsToDoc}
            isProcessing={isConvertingVisualPdf}
            progressMessage={visualPdfProgressMsg}
            onOpenFlipbook={() => setViewMode("flipbook")}
          />
        )}
      </React.Suspense>

      {paymentSuccessMessage && (
        <div className="fixed inset-0 z-[600] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
          <div className="bg-white rounded-2xl p-8 max-w-md w-full text-center shadow-2xl relative animate-scale-in">
            <div className="w-20 h-20 bg-green-100 text-green-600 rounded-full flex items-center justify-center mx-auto mb-6">
              <svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="20 6 9 17 4 12"></polyline>
              </svg>
            </div>
            <h2 className="text-2xl font-black text-slate-800 mb-2">Paiement Réussi !</h2>
            <p className="text-slate-600 mb-8">
              Félicitations, vous avez souscrit avec succès au forfait <strong className="text-slate-900">{paymentSuccessMessage}</strong>. Toutes vos fonctionnalités Premium sont débloquées.
            </p>
            <button 
              onClick={() => setPaymentSuccessMessage(null)}
              className="w-full py-3 px-4 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl transition-colors shadow-md shadow-indigo-200"
            >
              Commencer à l'utiliser
            </button>
          </div>
        </div>
      )}

      {/* PDF Visual Import Progress Overlay */}
      <ImportLoaderModal
        isOpen={isConvertingVisualPdf}
        title="Traitement du Document PDF"
        progressMessage={visualPdfProgressMsg || "Extraction et assemblage haute fidélité..."}
        subMessage="Conversion et mise en page..."
      />
      <OfflineIndicator />
      <PWAInstallNotification />
    </div>
  );
}

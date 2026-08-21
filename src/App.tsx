import LZString from 'lz-string';
import React, { useState, useEffect, useRef } from "react";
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
  setLocalCachedDocuments
} from "./lib/syncService";
import { checkQuota, updatePlan, incrementQuota } from "./lib/quotaService";
import { SmartDocument, DocumentSignature, DocumentStyleSettings, SaisieTab } from "./types";
import DocumentEditor from "./components/DocumentEditor";
import { ErrorToast, showErrorToast } from "./components/ErrorToast";
import OcrPanel from "./components/OcrPanel";
import HandwritingPanel from "./components/HandwritingPanel";
import { SmartTemplate } from "./components/SmartTemplate";
import VariablesPanel from "./components/VariablesPanel";
import SignaturePanel from "./components/SignaturePanel";
import FormattingPanel from "./components/FormattingPanel";
import MonerooPanel from "./components/MonerooPanel";
import DrivePanel from "./components/DrivePanel";

import AIAssistantPanel from "./components/AIAssistantPanel";
import TableExtractorPanel from "./components/TableExtractorPanel";
import DocumentsList, { SupabaseDocument } from "./components/DocumentsList";
import LandingPage from "./components/LandingPage";
import DocumentDetail from "./components/DocumentDetail";
import TemplatesPanel from "./components/TemplatesPanel";
import VisualPanel from "./components/VisualPanel";
import LayersPanel from "./components/LayersPanel";
import SummaryPanel from "./components/SummaryPanel";
import ImportPanel from "./components/ImportPanel";
import OptimizerPanel from "./components/OptimizerPanel";
import SeoPanel from "./components/SeoPanel";
import AdminPanel from "./components/AdminPanel";
import IndustrialEntryPanel from "./components/IndustrialEntryPanel";
import ExcelAssistantPanel from "./components/ExcelAssistantPanel";
import { AuthPage } from "./components/AuthPage";
import { UserProfile } from "./components/UserProfile";
import { authService } from "./lib/authService";
import SimplifyLogo from "./components/SimplifyLogo";
import SymbolBand from "./components/SymbolBand";
import { FlipbookViewer } from "./components/flipbook/FlipbookViewer";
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
} from "lucide-react";

export default function App() {
  const { t, i18n } = useTranslation();
  const [documents, setDocuments] = useState<SmartDocument[]>([]);
  const [activeDocId, setActiveDocId] = useState<string>("");
  const [activePageIndex, setActivePageIndex] = useState<number>(0);
  const [activeTab, setActiveTab] = useState<SaisieTab>("assistant");
  const [clickedTab, setClickedTab] = useState<string | null>(null);
  const [isAppSidebarOpen, setIsAppSidebarOpen] = useState(true);
  const [activeStampImage, setActiveStampImage] = useState<string | null>(null);
  const debounceSaveTimerRef = useRef<NodeJS.Timeout | null>(null);
  const latestDocToSaveRef = useRef<SmartDocument | null>(null);
  const [plan, setPlan] = useState<string>("Gratuit");
  const [supabaseConnected, setSupabaseConnected] = useState(false);
  const [isOnline, setIsOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [viewMode, setViewMode] = useState<"editor" | "documentsList" | "documentDetail" | "flipbook">("editor");
  const [selectedElementIds, setSelectedElementIds] = useState<string[]>([]);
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
      return plainText.split(/\s+/).filter(w => w.length > 0).length;
    }
  };
const [showLandingPage, setShowLandingPage] = useState(true);
  const [selectedSupabaseDoc, setSelectedSupabaseDoc] = useState<SupabaseDocument | null>(null);
  const [mobileActiveView, setMobileActiveView] = useState<"tools" | "document">("document");
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [saveStatus, setSaveStatus] = useState<"saved" | "saving" | "error">("saved");
  const [lastSavedTime, setLastSavedTime] = useState<Date | null>(new Date());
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
      localStorage.setItem("saisie_intelligente_theme", "dark");
    } else {
      document.documentElement.classList.remove("dark");
      localStorage.setItem("saisie_intelligente_theme", "light");
    }
  }, [isDarkMode]);

  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  const handleToggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(err => {
        console.error("Erreur plein écran:", err);
      });
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen();
      }
    }
  };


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
      const activeDoc = documents.find(d => d.id === activeDocId);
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
  }, [activeDocId, documents]); // Need documents in dep to send current state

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


  const handleCollaborate = () => {
    if (!activeDocId) return;
    const url = new URL(window.location.href);
    url.searchParams.set("docId", activeDocId);
    navigator.clipboard.writeText(url.toString());
    alert("Lien de collaboration copié dans le presse-papiers ! Partagez-le avec vos collaborateurs pour une édition en temps réel.");
  };

  const handleSaveDoc = async (docToSave: SmartDocument) => {
    if (socket.connected) {
      socket.emit("document-update", {
        documentId: docToSave.id,
        content: docToSave.content,
        elements: docToSave.elements,
        title: docToSave.title
      });
    }
    setSaveStatus("saving");
    try {
      let docWithHistory = { ...docToSave };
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
         if (!lastVersion || lastVersion.content !== newVersion.content || JSON.stringify(lastVersion.elements) !== JSON.stringify(newVersion.elements)) {
            docWithHistory.versions = [newVersion, ...versions].slice(0, 5); // keeping last 5
         }
      }

      // Synchronously update React state first so UI updates immediately
      setDocuments((prev) => {
        const idx = prev.findIndex((d) => d.id === docWithHistory.id);
        if (idx >= 0) {
          const updated = [...prev];
          updated[idx] = docWithHistory;
          return updated;
        }
        return [docWithHistory, ...prev];
      });

      latestDocToSaveRef.current = docWithHistory;

      if (debounceSaveTimerRef.current) {
        clearTimeout(debounceSaveTimerRef.current);
      }

      return new Promise((resolve, reject) => {
        debounceSaveTimerRef.current = setTimeout(async () => {
          try {
            const docToSync = latestDocToSaveRef.current;
            if (docToSync) {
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
        }, 1000); // 1s debounce to avoid heavy LZString compression & sync on every keystroke
      });
    } catch (err) {
      console.error("Save error:", err);
      setSaveStatus("error");
      throw err;
    }
  };

  // Load documents, authentication and configuration on mount
  useEffect(() => {
    const initApp = async () => {
      try {
        const user = await authService.getCurrentUser();
        setCurrentUser(user);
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

    const loadDocs = async () => {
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
        let autoBackupStr = await localforage.getItem("saisie_intelligente_auto_backup") as string;
        if (!autoBackupStr) {
          autoBackupStr = localStorage.getItem("saisie_intelligente_auto_backup") || "";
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
        setActiveDocId(allDocs[0].id);
        setViewMode("documentsList");
      } else {
        const blank = createNewBlankDocument("Nouveau Contrat de Prestation");
        const updated = await saveDocument(blank);
        setDocuments(updated);
        setActiveDocId(blank.id);
      }
    };
    loadDocs();

    // Load active subscription plan
    const savedPlan = localStorage.getItem("saisie_intelligente_plan");
    if (savedPlan) {
      setPlan(savedPlan);
    }

    // Handle Moneroo payment return
    const urlParams = new URLSearchParams(window.location.search);
    const monerooStatus = urlParams.get("monerooPaymentStatus");
    const newPlan = urlParams.get("plan");
    if (monerooStatus === "success" && newPlan) {
      updatePlan(newPlan).then(() => {
        setPlan(newPlan);
        alert(`Paiement réussi ! Vous avez souscrit au plan : ${newPlan}`);
        window.history.replaceState({}, document.title, window.location.pathname);
      });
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

  // Sauvegarde automatique locale toutes les 30 secondes en utilisant localStorage
  useEffect(() => {
    if (!documents || documents.length === 0) return;

    const autoSaveInterval = setInterval(() => {
      try {
        // 1. Mise à jour synchrone du cache de tous les documents dans localStorage
        setLocalCachedDocuments(documents);

        // 2. Sauvegarde de secours (backup draft) horodatée dans localStorage
        const backupPayload = {
          timestamp: Date.now(),
          activeDocId,
          activeDoc: activeDoc || null
        };
        try {
          const jsonStr = JSON.stringify(backupPayload);
          const compressed = LZString.compressToUTF16(jsonStr);
          
          import('localforage').then(mod => {
            mod.default.setItem("saisie_intelligente_auto_backup", compressed).catch(err => {
              console.warn("[Auto-Save] localforage error:", err);
            });
          });
        } catch (err) {
          console.warn("[Auto-Save] Compression/Storage error:", err);
        }

        // 3. Sauvegarde automatique du document actif
        if (activeDoc) {
          handleSaveDoc(activeDoc).catch((err) => {
            console.warn("[Auto-Save 30s] Sauvegarde réseau/locale partielle:", err);
          });
        }

        setLastSavedTime(new Date());
        setSaveStatus("saved");
      } catch (err) {
        console.error("[Auto-Save 30s] Erreur lors de la sauvegarde automatique locale:", err);
        setSaveStatus("error");
      }
    }, 30000); // Exécution toutes les 30 secondes

    return () => clearInterval(autoSaveInterval);
  }, [documents, activeDoc, activeDocId]);

  // Sauvegarde d'urgence d'appoint avant rechargement ou fermeture accidentelle de la page
  useEffect(() => {
    const handleBeforeUnload = () => {
      if (documents && documents.length > 0) {
        try {
          setLocalCachedDocuments(documents);
          try {
            const jsonStr = JSON.stringify({
              timestamp: Date.now(),
              activeDocId,
              activeDoc: documents.find((d: any) => d.id === activeDocId) || null
            });
            import('lz-string').then(LZString => {
               try {
                 localStorage.setItem("saisie_intelligente_auto_backup", LZString.default.compressToUTF16(jsonStr));
               } catch (storageErr) {
                 import('localforage').then(mod => {
                   mod.default.setItem("saisie_intelligente_auto_backup", LZString.default.compressToUTF16(jsonStr)).catch(() => {});
                 });
               }
            }).catch(() => {});
          } catch(e) {}
        } catch (e) {
          console.error("Erreur de sauvegarde d'urgence beforeunload:", e);
        }
      }
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [documents, activeDoc, activeDocId]);

  const activeDocHtml = (() => {
    if (!activeDoc) {
      console.log("[DIAGNOSTIC App.tsx activeDocHtml] Aucun document actif (activeDoc est null/undefined)");
      return "";
    }
    console.log("[DIAGNOSTIC App.tsx activeDocHtml] Document actif ID:", activeDoc.id, "| Titre:", activeDoc.title);
    console.log("[DIAGNOSTIC App.tsx activeDocHtml] Contenu brut (longueur " + (activeDoc.content || "").length + "):", (activeDoc.content || "").slice(0, 300));

    try {
      const parsed = JSON.parse(activeDoc.content);
      console.log("[DIAGNOSTIC App.tsx activeDocHtml] Résultat JSON.parse:", Array.isArray(parsed) ? `Tableau de ${parsed.length} pages` : typeof parsed, parsed);
      if (Array.isArray(parsed)) {
        const joined = parsed.join("\n");
        console.log("[DIAGNOSTIC App.tsx activeDocHtml] Contenu extrait des pages (longueur " + joined.length + "):", joined.slice(0, 200));
        return joined || activeDoc.content || "";
      }
    } catch (e) {
      console.log("[DIAGNOSTIC App.tsx activeDocHtml] activeDoc.content n'est pas du JSON, utilisation de la chaîne brute");
    }

    // Direct raw content fallback for verification
    return activeDoc.content || "";
  })();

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
      let needsRepagination = false;
      const isCover = pagesArray.length > 0 && (pagesArray[0].includes('data-cover-page="true"') || pagesArray[0].includes('cover-page-wrapper') || pagesArray[0].includes('light-cover'));
      const textPagesToCheck = isCover ? pagesArray.slice(1) : pagesArray;

      // Check if any text page severely exceeds page character capacity
      for (const pageHtml of textPagesToCheck) {
        const plainText = (pageHtml || "").replace(/<[^>]+>/g, '').trim();
        if (plainText.length > effectiveMaxChars * 1.15) {
          needsRepagination = true;
          break;
        }
      }

      if (needsRepagination) {
        const fullHtml = textPagesToCheck.join('<div class="page-boundary"></div>');
        const paginatedPages = paginateHtml(fullHtml, {
          ...activeDoc.styleSettings,
          firstPageHeight,
          otherPageHeight
        }, effectiveMaxChars);

        const finalPages = isCover ? [pagesArray[0], ...paginatedPages] : paginatedPages;
        finalContent = JSON.stringify(finalPages);
      } else {
        // Trim trailing empty pages if content shrank (keep cover + at least 1 text page)
        const minPages = isCover ? 2 : 1;
        let cleanedPages = [...pagesArray];
        while (cleanedPages.length > minPages) {
          const lastIndex = cleanedPages.length - 1;
          const lastPageText = (cleanedPages[lastIndex] || "").replace(/<[^>]+>/g, '').trim();
          const hasMedia = /<(img|svg|table|iframe|canvas)\b/i.test(cleanedPages[lastIndex] || "");
          if (lastPageText.length === 0 && !hasMedia) {
            cleanedPages.pop();
          } else {
            break;
          }
        }
        finalContent = JSON.stringify(cleanedPages);
      }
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

  const handleCreateNewDocument = async () => {
    const quota = await checkQuota('documentsCreated', documents.length);
    if (!quota.allowed) {
      showErrorToast(quota.message || "Limite atteinte. Veuillez passer à un forfait supérieur.");
      setActiveTab("moneroo");
      setViewMode("editor");
      return;
    }
    const newDoc = createNewBlankDocument();
    await handleSaveDoc(newDoc);
    setActiveDocId(newDoc.id);
    setActiveTab("assistant");
    setViewMode("editor");
  };

  const handleCreateNewVisual = async () => {
    const quota = await checkQuota('documentsCreated', documents.length);
    if (!quota.allowed) {
      showErrorToast(quota.message || "Limite atteinte. Veuillez passer à un forfait supérieur.");
      setActiveTab("moneroo");
      setViewMode("editor");
      return;
    }
    const newDoc = createNewBlankDocument("Nouveau Visuel", true, 1080, 1080, "instagram-post");
    await handleSaveDoc(newDoc);
    setActiveDocId(newDoc.id);
    setActiveTab("templates"); // Open templates by default for visuals
    setViewMode("editor");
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
    localStorage.setItem("saisie_intelligente_plan", planName);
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

  const handleCreateNewDocumentFromImport = async (title: string, content: string, charsPerPage?: number, coverImage?: string) => {
    setMobileActiveView("document");
    const newDoc = createNewBlankDocument(title);
    if (coverImage) {
      newDoc.coverImage = coverImage;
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
           pageElements[activePageIndex].scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
        }
      }
    }, 150);
  };

  if (authLoading) {
    return (
      <div id="auth_loading_screen" className="min-h-screen bg-slate-50 flex flex-col items-center justify-center font-sans">
        <SimplifyLogo size={80} isLoader={true} className="mb-6" />
        <p className="text-sm font-bold text-slate-800 tracking-tight">Initialisation sécurisée...</p>
        <p className="text-xs text-slate-400 mt-1 uppercase tracking-wider font-mono">Connexion au serveur Simplify</p>
      </div>
    );
  }

  if (!currentUser && viewMode !== "flipbook") {
    if (showLandingPage) {
      return <LandingPage onStart={() => setShowLandingPage(false)} />;
    }
    return <AuthPage onLoginSuccess={(user) => setCurrentUser(user)} onBack={() => setShowLandingPage(true)} />;
  }

  const backBtn = (
    <button
      type="button"
      onClick={(e) => { e.preventDefault(); e.stopPropagation(); setViewMode(viewMode === "editor" ? "documentsList" : "editor"); }}
      className={`px-3 h-8 rounded-sm shadow-sm transition-all flex items-center space-x-1 text-xs font-semibold uppercase tracking-wider border ${
        viewMode !== "editor" 
          ? "bg-slate-800 text-white border-slate-900" 
          : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
      }`}
    >
      <ChevronLeft size={14} className={viewMode !== "editor" ? "text-slate-300" : "text-slate-500"} />
      <span className="hidden sm:inline text-[10px]">
        {viewMode === "editor" ? t("common.back") : t("common.backToEditor")}
      </span>
    </button>
  );

  const newDocBtn = (
    <button
      onClick={handleCreateNewDocument}
      className="px-3 h-8 bg-blue-600 hover:bg-blue-700 text-white rounded-sm shadow-sm hover:shadow transition-all flex items-center space-x-1 text-xs font-semibold uppercase tracking-wider border-b border-blue-800"
    >
      <Plus size={13} />
      <span className="hidden sm:inline text-[10px]">{t("common.add")}</span>
    </button>
  );

  const profileBtn = (
    <div className="flex items-center space-x-2 relative z-50 overflow-visible">
      <button
        type="button"
        onClick={() => setIsDarkMode(!isDarkMode)}
        className="p-1.5 h-8 w-8 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 transition-all flex items-center justify-center cursor-pointer shadow-xs active:scale-95 shrink-0"
        title={isDarkMode ? t("common.lightMode") || "Passer au mode clair" : t("common.darkMode") || "Passer au mode sombre"}
      >
        {isDarkMode ? <Sun size={15} className="text-amber-400" /> : <Moon size={15} className="text-indigo-600 dark:text-indigo-300" />}
      </button>
      <LanguageSelector variant="compact" />
      <button
        id="profile_tab_trigger"
        onClick={() => {
          
          setActiveTab("profile");
          if (viewMode !== "editor" && viewMode !== "flipbook") setViewMode("editor");

          if (mobileActiveView !== "tools") setMobileActiveView("tools");
        }}
        className={`flex items-center space-x-1.5 px-3 h-8 rounded-lg shadow-xs transition-all border text-xs font-semibold uppercase tracking-wider cursor-pointer shrink-0 ${
          activeTab === "profile"
            ? "bg-blue-50 dark:bg-blue-900/40 border-blue-300 dark:border-blue-700 text-blue-700 dark:text-blue-300 font-bold"
            : "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200"
        }`}
      >
        <span className="w-4 h-4 bg-blue-600 text-white rounded-full flex items-center justify-center text-[9px] font-bold shrink-0">
          {String(currentUser?.email || "U").substring(0, 1).toUpperCase()}
        </span>
        <span className="hidden sm:inline text-[10px]">
          {currentUser?.role === "admin" ? t("nav.admin") : t("nav.profile")}
        </span>
      </button>
    </div>
  );

  return (
    <div className={`h-[100dvh] overflow-hidden bg-slate-100 dark:bg-slate-950 text-slate-800 dark:text-slate-100 flex flex-col font-sans relative ${isFullscreen ? "" : "md:border-8 border-slate-200 dark:border-slate-800"}`}>
      <ErrorToast />

      

      {/* Main Fullscreen Workspace Area */}

      <main className="flex-1 flex flex-col lg:flex-row overflow-hidden max-w-full">
        
        {viewMode === "documentsList" && (
          <div className="flex-1 w-full h-full">
            <DocumentsList 
              documents={documents}
              onSelectDocument={(id) => {
                setActiveDocId(id);
                setViewMode("editor");
              }}
              onCreateNewDocument={handleCreateNewDocument}
              onCreateNewVisual={handleCreateNewVisual}
              onDeleteDocument={async (id) => {
                const newList = await deleteDocument(id);
                setDocuments(newList);
                if (activeDocId === id) {
                  setActiveDocId(newList.length > 0 ? newList[0].id : "");
                }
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
            {!isFullscreen && (isAppSidebarOpen ? (
            <div className={`w-full lg:w-[450px] bg-white border-b lg:border-b-0 lg:border-r border-slate-200 flex-col lg:flex-row shrink-0 h-full relative z-20 ${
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
                      setMobileActiveView("tools");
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
              {/* Main Saisie Tool Navigation Bar (Tabs) - Styled to look like sleek sidebar navigation */}
              <div className="flex lg:flex-col border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 overflow-x-auto lg:overflow-y-auto custom-scrollbar shrink-0 w-full lg:w-[76px] lg:h-full py-0 lg:py-2 touch-pan-x" onWheel={(e) => {
                if (window.innerWidth < 1024 && e.deltaY !== 0) {
                  e.currentTarget.scrollLeft += e.deltaY;
                }
              }}>
                {[
                  { id: "importer", label: t("common.import"), icon: FolderPlus, Share2 },
                  ...(activeDoc?.styleSettings?.isVisualMode ? [
                    { id: "visuals", label: "Visuels", icon: ImageIcon },
                    { id: "layers", label: "Calques", icon: SquareStack }
                  ] : []),
                  { id: "ocr", label: t("tools.ocrTitle"), icon: Sparkles },
                  { id: "handwriting", label: t("nav.ocrHandwriting"), icon: BookOpen },
                  { id: "assistant", label: t("nav.aiAssistant"), icon: Bot },
                  { id: "summary", label: t("ai.summarize"), icon: FileText },
                  { id: "table", label: t("editor.table"), icon: Table },
                  { id: "templates", label: t("nav.templates"), icon: LayoutTemplate },
                  { id: "smart_template", label: "Smart Templates", icon: Tag },
                  { id: "variables", label: t("variables.title"), icon: Layers },
                  { id: "industrial", label: t("nav.industrial"), icon: Database },

                  { id: "excel", label: t("tools.excelTitle"), icon: Table },
                  { id: "signature", label: t("tools.signatureTitle"), icon: PenTool },
                  { id: "drive", label: t("nav.drive"), icon: HardDrive },
                  { id: "moneroo", label: t("nav.pricing"), icon: CreditCard },
                  { id: "optimizer", label: t("common.clear"), icon: Trash2 },
                  ...(currentUser && currentUser.role === "admin" ? [
                    { id: "seo", label: t("tools.seoTitle"), icon: Globe },
                    { id: "admin", label: t("nav.admin"), icon: Lock }
                  ] : [])
                ].map((tab) => {
                  const Icon = tab.icon;
                  const isSelected = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      onClick={(e) => {
                        setClickedTab(tab.id);
                        setTimeout(() => setClickedTab(null), 600);
                        setActiveTab(tab.id as SaisieTab);
                        if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                        }
                      }}
                      className={`flex-1 lg:flex-none py-3 px-1 lg:py-4 text-xs font-bold uppercase tracking-wider border-b-2 lg:border-b-0 lg:border-l-4 transition-all flex flex-col items-center justify-center space-y-1 min-w-[76px] lg:min-w-0 cursor-pointer ${
                        isSelected 
                          ? "border-blue-600 text-blue-700 dark:text-white bg-white dark:bg-slate-800 shadow-xs" 
                          : "border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-200/50 dark:hover:bg-slate-800/50"
                      }`}
                    >
                      <Icon size={14} className={`${isSelected ? "text-blue-600 dark:text-blue-400" : "text-slate-400 dark:text-slate-400"} ${clickedTab === tab.id ? "rotate-animation" : ""}`} />
                      <span className="text-[9px] tracking-tight">{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Panel Drawer Content */}
              <div className="flex-1 flex flex-col overflow-hidden h-full">
                {/* Document History Selector */}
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
                <div className="flex-1 overflow-y-auto p-6 bg-white">
                  {activeTab === "importer" && (
                    <ImportPanel 
                      onInsertText={handleInsertTextAtCursor}
                      onReplaceContent={handleReplaceContent}
                      onCreateNewDocument={handleCreateNewDocumentFromImport}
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
                        setCurrentUser(null);
                      }} 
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

            <DocumentEditor 
              document={activeDoc} 
              isFullscreen={isFullscreen}
              onToggleFullscreen={handleToggleFullscreen} 
              selectedElementIds={selectedElementIds}
              onSelectElements={setSelectedElementIds}
              saveStatus={saveStatus}
              lastSavedTime={lastSavedTime}
              onChangeContent={handleUpdateContent}
              onChangeTitle={handleUpdateTitle}
              onChangeCoverImage={handleUpdateCoverImage}
              onChangeDocument={handleUpdateDocument}
              onUpdateSignatures={handleUpdateSignatures}
              onUpdateContentAndSignatures={handleUpdateContentAndSignatures}
              activeSignatureId={activeStampImage}
              onActivePageChange={setActivePageIndex}
              onClearActiveSignature={() => setActiveStampImage(null)}
              onUpdateStyle={handleUpdateStyle}
              leftToolbarControls={
                <div className="flex items-center space-x-2 md:space-x-3 shrink-0">
                  {backBtn}
                  <LanguageSelector variant="horizontal" className="hidden sm:block" />
                  {newDocBtn}

                  <button
                    type="button"
                    onClick={handleCollaborate}
                    className="px-2.5 h-8 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-sm shadow-sm hover:shadow transition-all flex items-center space-x-1 text-xs font-bold uppercase tracking-wider cursor-pointer"
                    title="Collaborer en temps réel"
                  >
                    <Share2 size={13} />
                    <span className="hidden sm:inline text-[10px]">Collaborer</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab("importer");
                      setIsAppSidebarOpen(true);
                      setMobileActiveView("tools");
                    }}
                    className={`px-2.5 h-8 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-sm shadow-sm hover:shadow transition-all flex items-center space-x-1 text-xs font-bold uppercase tracking-wider cursor-pointer ${
                      activeTab === "importer" && isAppSidebarOpen ? "bg-indigo-600 text-white border-indigo-700" : ""
                    }`}
                    title="Importer un document Word, PDF, image ou texte"
                  >
                    <FolderPlus size={13} />
                    <span className="hidden sm:inline text-[10px]">Importer</span>
                  </button>
                  {/* Switcher segmented control */}
                  <div className="bg-slate-100 p-0.5 rounded-lg flex border border-slate-200 shadow-sm shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setMobileActiveView("tools");
                        setIsAppSidebarOpen(true);
                      }}
                      className={`px-3 py-1 text-[11px] font-bold uppercase tracking-wider rounded-md transition-all flex items-center space-x-1 cursor-pointer ${
                        (isAppSidebarOpen || mobileActiveView === "tools")
                          ? "bg-white text-blue-600 shadow-sm font-extrabold"
                          : "text-slate-500 hover:text-slate-700"
                      }`}
                      title="Afficher les Outils & Saisie"
                    >
                      <Sparkles size={11} className={(isAppSidebarOpen || mobileActiveView === "tools") ? "text-blue-500 animate-pulse" : ""} />
                      <span className="hidden sm:inline">Outils & Saisie</span>
                      <span className="inline sm:hidden">Outils</span>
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
                      title="Masquer les outils pour voir le Document"
                    >
                      <FileText size={11} className={(!isAppSidebarOpen && mobileActiveView === "document") ? "text-blue-500" : ""} />
                      <span className="hidden sm:inline">Document</span>
                      <span className="inline sm:hidden">Doc</span>
                    </button>
                  </div>
                </div>
              }
              rightToolbarControls={null}
            />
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
                      setMobileActiveView("tools");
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

      </main>

      {/* Global Footer Status bar - Geometric Balance Signature */}
      <footer className="h-8 bg-slate-50 border-t border-slate-200 flex items-center justify-between px-6 shrink-0 z-40">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-1.5">
            <div className={`w-1.5 h-1.5 rounded-full ${isOnline ? "bg-green-500" : "bg-blue-500"}`}></div>
            <span className="text-[9px] font-mono uppercase text-slate-500">
              {isOnline ? "Connecté (Synchro. Auto)" : "Hors-ligne (Stockage local avec IndexedDB)"}
            </span>
          </div>
          <div className="w-px h-3 bg-slate-200"></div>
          <span className="text-[9px] font-mono text-slate-400">BUILD 2026.07.11-STABLE</span>
          
          {activeDoc && (
            <>
              <div className="w-px h-3 bg-slate-200"></div>
              <div className="flex items-center gap-1.5 text-[9px] font-mono uppercase text-slate-500">
                <span>{getWordCount(activeDoc.content)} mots</span>
              </div>
              <div className="w-px h-3 bg-slate-200"></div>
              <div className="flex items-center gap-1.5 text-[9px] font-mono uppercase">
                {saveStatus === "saving" ? (
                  <span className="text-blue-500 flex items-center gap-1">
                    <Loader2 size={10} className="animate-spin" /> Enregistrement...
                  </span>
                ) : saveStatus === "saved" ? (
                  <span className="text-emerald-600 flex items-center gap-1" title={lastSavedTime ? "Dernière sauvegarde à " + lastSavedTime.toLocaleTimeString() : ""}>
                    <Check size={10} /> Enregistré
                  </span>
                ) : saveStatus === "error" ? (
                  <span className="text-red-500 flex items-center gap-1">
                    <AlertCircle size={10} /> Erreur
                  </span>
                ) : null}
              </div>
            </>
          )}
        </div>
        <div className="text-[9px] text-slate-400 font-mono uppercase tracking-wider hidden sm:block">
          &copy; 2026 Simplify • Chiffrement de bout en bout
        </div>
      </footer>
      <SymbolBand />

    </div>
  );
}

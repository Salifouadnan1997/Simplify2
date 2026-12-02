import React, { useState, useEffect, useRef, useCallback } from "react";
import { handleMonetizationError } from "./utils/errorHandler";
import LZString from 'lz-string';
import { socket, syncSocketUserRoom } from "./lib/socketClient";
import { useTranslation } from "react-i18next";
import { applyUserLanguageIfNoManualChoice } from "./i18n";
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
  getLocalCachedDocuments,
  clearSyncMemoryCache
} from "./lib/syncService";
import { fetchAndApplyUserSyncState, dispatchUserSyncUpdate } from "./lib/userSyncService";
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
import { OfflineIndicator } from "./components/OfflineIndicator";
import { 
  importPdfAsVisualDocument, 
  importMultiplePdfsAsDocument, 
  appendPdfsToExistingDocument 
} from "./utils/pdfVisualExtractor";
import { importPdfAsEditableDocument, isPdfFile, isImageFile } from "./utils/pdfExtractor";
import { compressAnyFilesBatchInBackground } from "./utils/documentCompressionEngine";
import { AdminStepUpModal } from "./components/AdminStepUpModal";

import LandingPage from "./components/LandingPage";
import DocumentEditor from "./components/DocumentEditor";
import FormsRegistrationsPanel from "./components/FormsRegistrationsPanel";
import PublicFormView from "./components/PublicFormView";
import QuizModulePanel from "./components/QuizModulePanel";
import PublicQuizView from "./components/PublicQuizView";
import { DocumentTranslatorPanel } from "./components/DocumentTranslatorPanel";
import { SimplifyLivePanel } from "./modules/simplify-live/components/SimplifyLivePanel";
import { SimplifyEvaluationPanel } from "./modules/simplify-evaluation/components/SimplifyEvaluationPanel";
import { SimplifyStudioDocumentaireShell } from "./modules/studio-documentaire/components/SimplifyStudioDocumentaireShell";
import { PublicEvaluationView } from "./modules/simplify-evaluation/components/PublicEvaluationView";
import { LiveGuestJoinView } from "./modules/simplify-live/components/LiveGuestJoinView";
import { isClientStagingIsolated } from "./lib/stagingIsolationGuard";
import { MarketplacePublicView } from "./components/MarketplacePublicView";
import { ToolsHubSection } from "./components/ToolsHubSection";
import { FlybookToolPanel } from "./components/FlybookToolPanel";

import DocumentsList from "./components/DocumentsList";
import { SmartTemplate } from "./components/SmartTemplate";
import VariablesPanel from "./components/VariablesPanel";
import SignaturePanel from "./components/SignaturePanel";
import FormattingPanel from "./components/FormattingPanel";
import MonerooPanel from "./components/MonerooPanel";
import DrivePanel from "./components/DrivePanel";
import AIAssistantPanel from "./components/AIAssistantPanel";
import TemplatesPanel from "./components/TemplatesPanel";
import MailMergePanel, { extractFirstPageFromDoc, type MailMergeInitialTemplate } from "./components/MailMergePanel";
import VisualPanel from "./components/VisualPanel";
import LayersPanel from "./components/LayersPanel";
import SummaryPanel from "./components/SummaryPanel";
import OptimizerPanel from "./components/OptimizerPanel";
import SeoPanel from "./components/SeoPanel";
import { PricingModal } from "./components/PricingModal";
import { ShareModal } from "./components/ShareModal";
import AdministrativeBinderModal from "./components/AdministrativeBinderModal";
import { PdfImportModal } from "./components/PdfImportModal";
import GraphicEditor from "./components/graphic-editor/GraphicEditor";
import { FlipbookViewer } from "./components/flipbook/FlipbookViewer";
import ExcelAssistantPanel from "./components/ExcelAssistantPanel";
import AdminPanel from "./components/AdminPanel";
import type { AdminAccessInfo } from "./components/AdminCollaboratorsTab";
import ImportPanel from "./components/ImportPanel";
import TableExtractorPanel from "./components/TableExtractorPanel";
import DocumentDetail from "./components/DocumentDetail";
import OcrPanel from "./components/OcrPanel";
import HandwritingPanel from "./components/HandwritingPanel";
import IndustrialEntryPanel from "./components/IndustrialEntryPanel";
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
  Mic,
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

// Helper to read cached navigation state for returning users
const getStoredSessionState = () => {
  try {
    if (typeof window !== "undefined") {
      const raw = localStorage.getItem("simplify_last_session");
      if (raw) {
        return JSON.parse(raw);
      }
    }
  } catch (e) {}
  return null;
};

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
      const stored = getStoredSessionState();
      const cached = getLocalCachedDocuments();
      if (stored?.activeDocId && cached.some((d) => d.id === stored.activeDocId)) {
        return stored.activeDocId;
      }
      return cached.length > 0 ? cached[0].id : "";
    } catch (e) {
      return "";
    }
  });
  const [isSyncingDocs, setIsSyncingDocs] = useState<boolean>(false);
  const [activePageIndex, setActivePageIndex] = useState<number>(0);
  const [activeTab, setActiveTab] = useState<SaisieTab>(() => {
    try {
      const stored = getStoredSessionState();
      if (stored?.activeTab) return stored.activeTab as SaisieTab;
    } catch (e) {}
    return "assistant";
  });
  const [openedToolPage, setOpenedToolPage] = useState<SaisieTab | null>(() => {
    try {
      const stored = getStoredSessionState();
      if (stored && stored.openedToolPage !== undefined) return stored.openedToolPage as SaisieTab | null;
    } catch (e) {}
    return null;
  });
  const [pendingToolDocSelection, setPendingToolDocSelection] = useState<"translator" | "quiz" | null>(null);
  const [mailMergeInitialTemplate, setMailMergeInitialTemplate] = useState<MailMergeInitialTemplate | null>(null);
  const [toolSelectedDocument, setToolSelectedDocument] = useState<SmartDocument | null>(null);
  const [selectedTranslationHistoryItem, setSelectedTranslationHistoryItem] = useState<{
    id: string;
    targetLang?: string;
  } | null>(null);
  const [clickedTab, setClickedTab] = useState<string | null>(null);
  const [isAppSidebarOpen, setIsAppSidebarOpen] = useState<boolean>(() => {
    try {
      const stored = getStoredSessionState();
      if (stored && typeof stored.isAppSidebarOpen === "boolean") return stored.isAppSidebarOpen;
    } catch (e) {}
    return false;
  });
  const [activeStampImage, setActiveStampImage] = useState<string | null>(null);
  const debounceSaveTimerRef = useRef<NodeJS.Timeout | null>(null);
  const latestDocToSaveRef = useRef<SmartDocument | null>(null);
  const [plan, setPlan] = useState<string>(getCurrentPlan());
  const [supabaseConnected, setSupabaseConnected] = useState(false);
  const [isOnline, setIsOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [currentUser, setCurrentUser] = useState<any>(() => authService.getCachedUser());
  const [authLoading, setAuthLoading] = useState<boolean>(() => !authService.getCachedUser());
  const [adminAccess, setAdminAccess] = useState<AdminAccessInfo | null>(null);
  const refreshAdminAccess = useCallback(async () => {
    if (!currentUser || currentUser.uid === "offline_guest") {
      setAdminAccess(null);
      return null;
    }
    try {
      const token = (await authService.getFreshToken()) || authService.getToken();
      if (!token) {
        setAdminAccess(null);
        return null;
      }
      const res = await fetch("/api/admin/me-access", {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      if (!res.ok) {
        setAdminAccess(null);
        return null;
      }
      const data = await res.json();
      const resolved: AdminAccessInfo = {
        level: data.level || "none",
        isPrimaryAdmin: Boolean(data.isPrimaryAdmin),
        isAdminCollaborator: Boolean(data.isAdminCollaborator),
        hasAdminAccess: Boolean(data.hasAdminAccess),
        permissions: Array.isArray(data.permissions) ? data.permissions : [],
        collaborator: data.collaborator || null,
      };
      setAdminAccess(resolved);
      return resolved;
    } catch {
      setAdminAccess(null);
      return null;
    }
  }, [currentUser]);

  useEffect(() => {
    void refreshAdminAccess();
  }, [refreshAdminAccess]);

  const isPrimaryAdmin = Boolean(
    (currentUser && currentUser.role === "admin") || adminAccess?.isPrimaryAdmin
  );
  const canOpenAdminConsole = Boolean(isPrimaryAdmin || adminAccess?.hasAdminAccess);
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
        const stored = getStoredSessionState();
        if (stored?.viewMode && ["editor", "documentsList", "documentDetail", "flipbook"].includes(stored.viewMode)) {
          return stored.viewMode as any;
        }
        const savedView = localStorage.getItem("simplify_default_view");
        if (savedView && ["editor", "documentsList", "flipbook"].includes(savedView)) {
          return savedView as any;
        }
      }
    } catch (e) {}
    return "editor"; // Affichage par défaut: Éditeur
  });
  const [mobileActiveView, setMobileActiveView] = useState<"tools" | "document">(() => {
    try {
      const stored = getStoredSessionState();
      if (stored?.mobileActiveView === "tools" || stored?.mobileActiveView === "document") {
        return stored.mobileActiveView;
      }
    } catch (e) {}
    return "document";
  });

  const getUserWorkspaceKey = useCallback((userObj: any) => {
    const rawId = userObj?.email || userObj?.uid || userObj?.id || "";
    return rawId ? `simplify_user_workspace_${String(rawId).trim().toLowerCase()}` : "";
  }, []);

  const applyUserWorkspaceNavigation = useCallback((userObj: any, forceNewUser: boolean = false) => {
    if (!userObj) return;

    try {
      const wsKey = getUserWorkspaceKey(userObj);
      const savedRaw = (wsKey ? localStorage.getItem(wsKey) : null) || localStorage.getItem("simplify_last_session");
      const defaultTab: SaisieTab = userObj?.role === "admin" ? "admin" : "assistant";

      let isNewUser = forceNewUser;
      let parsedSaved: any = null;

      if (savedRaw) {
        try {
          parsedSaved = JSON.parse(savedRaw);
          if (!parsedSaved || (parsedSaved.hasVisitedBefore !== true && parsedSaved.initialized !== true)) {
            isNewUser = true;
          }
        } catch (e) {
          isNewUser = true;
        }
      } else {
        // Pas d'historique sauvegardé pour cet utilisateur = premier passage / nouvel utilisateur
        isNewUser = true;
      }

      // 1. CAS NOUVEL UTILISATEUR :
      // Redirigé par défaut sur la page de mise en page (Éditeur de document)
      if (isNewUser) {
        setViewMode("editor");
        setMobileActiveView("document");
        setIsAppSidebarOpen(false);
        setOpenedToolPage(null);
        setActiveTab(defaultTab);

        const initialSession = {
          initialized: true,
          hasVisitedBefore: true,
          viewMode: "editor",
          mobileActiveView: "document",
          isAppSidebarOpen: false,
          activeTab: defaultTab,
          openedToolPage: null,
          activeDocId: activeDocId || "",
          updatedAt: Date.now(),
        };

        if (wsKey) {
          localStorage.setItem(wsKey, JSON.stringify(initialSession));
        }
        localStorage.setItem("simplify_last_session", JSON.stringify(initialSession));
        return;
      }

      // 2. CAS ANCIEN UTILISATEUR (Utilisateur récurrent) :
      // On le redirige automatiquement sur la page ou le projet où il était exactement !
      if (parsedSaved) {
        if (parsedSaved.activeDocId) {
          setActiveDocId(parsedSaved.activeDocId);
        }
        if (parsedSaved.viewMode && ["editor", "documentsList", "documentDetail", "flipbook"].includes(parsedSaved.viewMode)) {
          setViewMode(parsedSaved.viewMode);
        }
        if (parsedSaved.mobileActiveView === "tools" || parsedSaved.mobileActiveView === "document") {
          setMobileActiveView(parsedSaved.mobileActiveView);
        }
        if (typeof parsedSaved.isAppSidebarOpen === "boolean") {
          setIsAppSidebarOpen(parsedSaved.isAppSidebarOpen);
        }
        if (parsedSaved.openedToolPage !== undefined) {
          setOpenedToolPage(parsedSaved.openedToolPage);
        }
        if (parsedSaved.activeTab) {
          setActiveTab(parsedSaved.activeTab as SaisieTab);
        }
      }
    } catch (e) {
      console.warn("Could not apply user workspace navigation:", e);
    }
  }, [getUserWorkspaceKey, activeDocId]);

  useEffect(() => {
    try {
      if (!currentUser || currentUser.id === "offline-guest-user") return;
      if (typeof window !== "undefined" && viewMode) {
        localStorage.setItem("simplify_default_view", viewMode);
      }
      const sessionData = {
        initialized: true,
        hasVisitedBefore: true,
        viewMode,
        mobileActiveView,
        isAppSidebarOpen,
        activeTab,
        openedToolPage,
        activeDocId: activeDocId || "",
        updatedAt: Date.now(),
      };

      // Sauvegarde globale pour reprise immédiate après fermeture / rafraîchissement
      localStorage.setItem("simplify_last_session", JSON.stringify(sessionData));

      if (currentUser && currentUser.id !== "offline-guest-user") {
        const wsKey = getUserWorkspaceKey(currentUser);
        if (wsKey) {
          localStorage.setItem(wsKey, JSON.stringify(sessionData));
        }

        // Synchronisation Cloud pour retrouver la session sur n'importe quel appareil
        authService.getFreshToken().then((token) => {
          if (token) {
            fetch("/api/user/workspace", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "Authorization": `Bearer ${token}`
              },
              body: JSON.stringify(sessionData)
            }).catch(() => {});
          }
        }).catch(() => {});
      }
    } catch (e) {}
  }, [viewMode, mobileActiveView, isAppSidebarOpen, activeTab, openedToolPage, activeDocId, currentUser, getUserWorkspaceKey]);
  const [showPricing, setShowPricing] = useState(false);
  const [pricingInitialTab, setPricingInitialTab] = useState<'plans' | 'packs'>('plans');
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
    const handler = () => {
      setPricingInitialTab('plans');
      setShowPricing(true);
    };
    const paygHandler = () => {
      setPricingInitialTab('packs');
      setShowPricing(true);
    };
    window.addEventListener('upgradeRequested', handler);
    window.addEventListener('open-payg-packs', paygHandler);
    const reauthHandler = () => {
      setAdminAccess(null);
      setCurrentUser(null);
      setAuthInitialMode("login");
      setShowLandingPage(false);
    };
    window.addEventListener('simplify-auth-reauth-required', reauthHandler);
    return () => {
      window.removeEventListener('upgradeRequested', handler);
      window.removeEventListener('open-payg-packs', paygHandler);
      window.removeEventListener('simplify-auth-reauth-required', reauthHandler);
    };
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

  const [showLandingPage, setShowLandingPage] = useState<boolean>(() => {
    if (typeof window !== "undefined") {
      const p = new URLSearchParams(window.location.search);
      if (p.get("verifyEmailToken")) return false;
    }
    return !authService.getCachedUser();
  });
  const [authInitialMode, setAuthInitialMode] = useState<"login" | "register">("login");
  const [pendingVerifyEmailToken, setPendingVerifyEmailToken] = useState<string | null>(null);
  const [selectedSupabaseDoc, setSelectedSupabaseDoc] = useState<SupabaseDocument | null>(null);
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

  const applyCloudWorkspacePayload = useCallback((cloudWs: any, targetUser?: any) => {
    if (!cloudWs || typeof cloudWs !== "object") return;
    try {
      const wsKey = getUserWorkspaceKey(targetUser || currentUser);
      if (wsKey) {
        const localWsRaw = localStorage.getItem(wsKey);
        const localParsed = localWsRaw ? JSON.parse(localWsRaw) : null;
        if (localParsed && localParsed.updatedAt && cloudWs.updatedAt && cloudWs.updatedAt <= localParsed.updatedAt) {
          return;
        }
        localStorage.setItem(wsKey, JSON.stringify({ ...cloudWs, hasVisitedBefore: true }));
      }
      if (cloudWs.activeDocId) {
        setActiveDocId(cloudWs.activeDocId);
      }
      if (cloudWs.viewMode && ["editor", "documentsList", "documentDetail", "flipbook"].includes(cloudWs.viewMode)) {
        setViewMode(cloudWs.viewMode);
      }
      if (cloudWs.mobileActiveView === "tools" || cloudWs.mobileActiveView === "document") {
        setMobileActiveView(cloudWs.mobileActiveView);
      }
      if (typeof cloudWs.isAppSidebarOpen === "boolean") {
        setIsAppSidebarOpen(cloudWs.isAppSidebarOpen);
      }
      if (cloudWs.openedToolPage !== undefined) {
        setOpenedToolPage(cloudWs.openedToolPage);
      }
      if (cloudWs.activeTab) {
        setActiveTab(cloudWs.activeTab as SaisieTab);
      }
    } catch {}
  }, [currentUser, getUserWorkspaceKey]);

  const syncCloudWorkspaceForUser = useCallback(async (targetUser: any) => {
    if (!targetUser || targetUser.id === "offline-guest-user") return;
    try {
      const token = await authService.getFreshToken();
      if (!token) return;
      const wsRes = await fetch("/api/user/workspace", {
        cache: "no-store",
        headers: { "Authorization": `Bearer ${token}` }
      });
      const wsData = await wsRes.json();
      if (wsData?.success && wsData?.workspace) {
        applyCloudWorkspacePayload(wsData.workspace, targetUser);
      }
    } catch {}
  }, [applyCloudWorkspacePayload]);

  useEffect(() => {
    socket.connect();
    if (currentUser?.email) {
      syncSocketUserRoom(currentUser.email);
    }

    const handleDocUpdated = (data: any) => {
      if (data.documentId === activeDocId) {
        setDocuments(prev => prev.map(doc => {
          if (doc.id === data.documentId) {
            return { ...doc, content: data.content, elements: data.elements, title: data.title };
          }
          return doc;
        }));
      }
    };

    const handlePeerJoined = (targetSocketId: string) => {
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
    };

    const handleUserDocumentsUpdated = () => {
      void loadDocs();
    };

    const handleUserSyncStateUpdated = (payload: any) => {
      if (payload?.state) {
        dispatchUserSyncUpdate(payload.state);
        if (Array.isArray(payload.state.savedSignatures)) {
          setCurrentUser((prev) => (prev ? { ...prev, savedSignatures: payload.state.savedSignatures } : prev));
        }
      }
    };

    const handleWorkspaceUpdated = (payload: any) => {
      if (payload?.workspace) {
        applyCloudWorkspacePayload(payload.workspace);
      }
    };

    const handleAdminSettingsUpdated = (payload: any) => {
      const key = payload?.key;
      if (!key || key === "ads" || key === "ad_config") {
        getAdConfig().then(setGlobalAdConfig);
      }
      window.dispatchEvent(new CustomEvent("simplify-admin-settings-updated", { detail: payload }));
    };

    socket.on("document-updated", handleDocUpdated);
    socket.on("peer-joined", handlePeerJoined);
    socket.on("documents-updated", handleUserDocumentsUpdated);
    socket.on("user-sync-state-updated", handleUserSyncStateUpdated);
    socket.on("workspace-updated", handleWorkspaceUpdated);
    socket.on("admin-settings-updated", handleAdminSettingsUpdated);

    return () => {
      socket.off("document-updated", handleDocUpdated);
      socket.off("peer-joined", handlePeerJoined);
      socket.off("documents-updated", handleUserDocumentsUpdated);
      socket.off("user-sync-state-updated", handleUserSyncStateUpdated);
      socket.off("workspace-updated", handleWorkspaceUpdated);
      socket.off("admin-settings-updated", handleAdminSettingsUpdated);
    };
  }, [activeDocId, currentUser?.email, applyCloudWorkspacePayload]);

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
      const token = await authService.getFreshToken();
      if (token) {
        await fetch('/api/share/authorize', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify({ documentId: activeDocId })
        }).catch(() => {});
      }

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
      const isHeavyMultiPageDoc =
        (docWithHistory.pageBackgrounds?.length || 0) > 12 ||
        (docWithHistory.elements?.length || 0) > 250;

      if (!isHeavyMultiPageDoc) {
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

          if (!lastVersion || lastVersion.content !== newVersion.content || lastVersion.elements?.length !== newVersion.elements?.length) {
            docWithHistory.versions = [newVersion, ...versions].slice(0, 5);
          }
        }
      } else {
        docWithHistory.versions = undefined;
      }

      // Synchronously update React state AND local storage / IndexedDB cache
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
               if (socket.connected && !isHeavyMultiPageDoc) {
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
        }, isHeavyMultiPageDoc ? 600 : 250);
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
            title: parsedPayload.title || t("shell.sharedDocumentFallback"),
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
                  title: cached.title || urlParams.get("title") || t("shell.documentShort"),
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
          const reqTitle = urlParams.get("title") || urlParams.get("name") || t("shell.sharedDocumentFallback");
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
            fallbackContent = `<h1>${reqTitle}</h1><p>${t("shell.interactiveDocumentDesc")}</p>`;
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
        setActiveDocId(prev => {
          if (prev && allDocs.some(d => d.id === prev)) return prev;
          try {
            const rawUser = JSON.parse(localStorage.getItem("simplify_user") || "{}");
            const wsKey = rawUser?.email || rawUser?.uid || rawUser?.id
              ? `simplify_user_workspace_${String(rawUser.email || rawUser.uid || rawUser.id).trim().toLowerCase()}`
              : "";
            if (wsKey) {
              const savedWs = JSON.parse(localStorage.getItem(wsKey) || "{}");
              if (savedWs?.activeDocId && allDocs.some(d => d.id === savedWs.activeDocId)) {
                return savedWs.activeDocId;
              }
            }
          } catch {}
          return allDocs[0].id;
        });
      } else if (initialLocal.length === 0) {
        const blank = createNewBlankDocument(t("shell.newDefaultDocTitle"));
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
    const urlParamsInit = new URLSearchParams(window.location.search);
    const isSharedFlipbookInit =
      urlParamsInit.get("flipbook") === "true" ||
      urlParamsInit.has("flipbookId") ||
      urlParamsInit.get("mode") === "reader" ||
      urlParamsInit.get("share") === "true" ||
      urlParamsInit.get("view") === "flipbook" ||
      window.location.hash.includes("flipbook") ||
      window.location.pathname.includes("/flipbook");

    const verifyEmailTokenParam = urlParamsInit.get("verifyEmailToken");

    const initApp = async () => {
      try {
        if (verifyEmailTokenParam) {
          window.history.replaceState({}, document.title, window.location.pathname);
          const verifyRes = await authService.confirmEmail({ token: verifyEmailTokenParam });
          if (!verifyRes.ok) {
            setPendingVerifyEmailToken(verifyEmailTokenParam);
            setShowLandingPage(false);
          } else if (verifyRes.user) {
            setCurrentUser({ ...verifyRes.user, emailVerified: true });
            setShowLandingPage(false);
            window.dispatchEvent(
              new CustomEvent("show-success-toast", {
                detail: { message: "✅ Votre adresse e-mail est confirmée. Bienvenue sur Simplify !" },
              })
            );
          }
        }

        const cached = authService.getCachedUser();
        if (cached && !(cached.emailVerified === false && cached.role !== "admin")) {
          setShowLandingPage(false);
          applyUserWorkspaceNavigation(cached, false);
        }

        const user = (await authService.getCurrentUser()) || cached;
        setCurrentUser(user);
        const needsVerification = Boolean(user && user.emailVerified === false && user.role !== "admin");
        if (user && !needsVerification) {
          setShowLandingPage(false);
          try {
            localStorage.setItem("simplify_user", JSON.stringify({ uid: user.id, email: user.email, role: user.role }));
          } catch {}
          syncSocketUserRoom(user.email);
          applyUserWorkspaceNavigation(user, false);
          loadDocs();
          // Synchroniser workspace + outils utilisateur en arrière-plan depuis le Cloud
          void syncCloudWorkspaceForUser(user);
          void fetchAndApplyUserSyncState();
        } else if (needsVerification) {
          setShowLandingPage(false);
        } else if (isSharedFlipbookInit) {
          loadDocs();
        } else if (!verifyEmailTokenParam) {
          setShowLandingPage(true);
        }

        // SÉCURITÉ: On met à jour le plan dans l'UI depuis la réponse du serveur
        if (user && !needsVerification && (user as any).subscription) {
           setPlan((user as any).subscription.plan);
           // Update localStorage so quotaService sees it for immediate checks (display mostly)
           updatePlan((user as any).subscription.plan);
        }

        if (user && !needsVerification && user.language) {
          void applyUserLanguageIfNoManualChoice(user.language);
        }
      } catch (err) {
        console.warn("Authentication check failed on mount:", err);
      } finally {
        setAuthLoading(false);
      }
    };
    initApp();

    // Load active subscription plan
    const savedPlan = localStorage.getItem("simplify_plan");
    if (savedPlan) {
      setPlan(savedPlan);
    }

    // Handle Moneroo payment return — NEVER grant plan or credits optimistically from URL query parameters
    const urlParams = new URLSearchParams(window.location.search);
    const monerooStatus = urlParams.get("monerooPaymentStatus");
    const requestedPlanParam = urlParams.get("plan");
    const requestedPackParam = urlParams.get("pack");
    if (monerooStatus === "success" || monerooStatus === "pending") {
      // Immediately clear payment query params from the URL
      window.history.replaceState({}, document.title, window.location.pathname);

      if (requestedPackParam) {
        // Verify PAYG credit pack strictly against authoritative backend (/api/monetization/me)
        let packAttempts = 0;
        const maxPackAttempts = 6;
        const pollDelaysMs = [1200, 2000, 3000, 4000, 5000, 6000];
        const verifyServerPack = async () => {
          try {
            const token = await authService.getFreshToken();
            if (!token || token === 'guest-local-session') return;
            const res = await fetch('/api/monetization/me', {
              method: 'GET',
              cache: 'no-store',
              headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`,
              },
            });
            if (res.ok) {
              const data = await res.json();
              const ledgerEntries = Array.isArray(data?.recentLedger) ? data.recentLedger : [];
              const matchingRecentPack = ledgerEntries.find((entry: any) => {
                if (entry?.bucket !== 'purchased' || entry?.entryType !== 'grant') return false;
                if (entry?.metadata?.packId !== requestedPackParam) return false;
                const createdMs = entry?.createdAt ? new Date(entry.createdAt).getTime() : 0;
                return Date.now() - createdMs < 15 * 60 * 1000;
              });
              if (matchingRecentPack) {
                setPaymentSuccessMessage(`Pack +${matchingRecentPack.amountDelta} crédits`);
                return;
              }
            }
          } catch (err) {
            console.warn('Credit pack verification poll error:', err);
          }

          if (packAttempts < maxPackAttempts - 1) {
            const delay = pollDelaysMs[packAttempts] || 3000;
            packAttempts++;
            setTimeout(verifyServerPack, delay);
          } else {
            window.dispatchEvent(
              new CustomEvent('show-error-toast', {
                detail: {
                  message:
                    'Achat du pack en attente de confirmation serveur. Vos crédits seront ajoutés automatiquement dès réception du webhook Moneroo.',
                },
              })
            );
          }
        };
        void verifyServerPack();
      } else {
        // Verify subscription strictly against the authoritative backend (/api/auth/me)
        let attempts = 0;
        const maxAttempts = 6;
        const pollDelaysMs = [1000, 2000, 3000, 4000, 5000, 6000];
        const verifyServerPlan = async () => {
          try {
            const token = await authService.getFreshToken();
            if (!token || token === 'guest-local-session') return;
            const res = await fetch('/api/auth/me', {
              method: 'GET',
              cache: 'no-store',
              headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`,
              },
            });
            if (res.ok) {
              const data = await res.json();
              const serverPlan = String(data?.subscription?.plan || '').trim();
              const serverStatus = String(data?.subscription?.status || '').trim().toLowerCase();
              if (
                serverPlan &&
                serverPlan !== 'free' &&
                (serverStatus === 'active' || serverStatus === '')
              ) {
                setPlan(serverPlan);
                localStorage.setItem('simplify_plan', serverPlan);
                setPaymentSuccessMessage(serverPlan);
                return;
              }
            }
          } catch (err) {
            console.warn('Payment verification poll error:', err);
          }

          if (attempts < maxAttempts - 1) {
            const delay = pollDelaysMs[attempts] || 3000;
            attempts++;
            setTimeout(verifyServerPlan, delay);
          } else if (requestedPlanParam) {
            window.dispatchEvent(
              new CustomEvent('show-error-toast', {
                detail: {
                  message:
                    'Paiement en attente de confirmation serveur. Votre abonnement sera activé automatiquement dès réception du webhook Moneroo.',
                },
              })
            );
          }
        };
        void verifyServerPlan();
      }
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

  // Periodic & foreground focus cross-device sync refresh (throttled to avoid spamming)
  useEffect(() => {
    if (!currentUser || currentUser.id === "offline-guest-user") return;
    let lastSyncTs = Date.now();
    const runForegroundSync = () => {
      if (document.visibilityState !== "visible") return;
      const now = Date.now();
      if (now - lastSyncTs < 8000) return;
      lastSyncTs = now;
      void loadDocs();
      void fetchAndApplyUserSyncState();
      void syncCloudWorkspaceForUser(currentUser);
      getAdConfig().then(setGlobalAdConfig);
    };
    window.addEventListener("focus", runForegroundSync);
    document.addEventListener("visibilitychange", runForegroundSync);
    return () => {
      window.removeEventListener("focus", runForegroundSync);
      document.removeEventListener("visibilitychange", runForegroundSync);
    };
  }, [currentUser, loadDocs, syncCloudWorkspaceForUser]);
  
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
      handleMonetizationError(quota.reason || t("errors.quotaExceeded"));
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
      handleMonetizationError(quota.reason || t("errors.quotaExceeded"));
      setActiveTab("moneroo");
      setViewMode("editor");
      return;
    }
    const newDoc = createNewBlankDocument(t("shell.newVisualTitle"), true, width, height, format);
    await handleSaveDoc(newDoc);
    setActiveDocId(newDoc.id);
    setViewMode("editor");
    setMobileActiveView("document");
    setIsAppSidebarOpen(false); // Hide app sidebar to give space to graphic editor
  };

  const handleDeleteDocument = async () => {
    if (!confirm(t("documents.deleteConfirm"))) return;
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
      const newDoc = createNewBlankDocument(t("shell.newAiDocTitle"));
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
      setVisualPdfProgressMsg(t("shell.readingConvertingPdfs", { count: files.length }));
      
      const uniqueDocId = "doc_" + Date.now() + "_" + Math.random().toString(36).substring(2, 9);
      const optimizedFiles = await compressAnyFilesBatchInBackground(files, 'pdf_import_modal').catch(() => files);
      const multiPdfDoc = await importMultiplePdfsAsDocument(
        optimizedFiles,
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
      alert(t("shell.pdfImportError", { message: err.message || t("shell.invalidFile") }));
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
      setVisualPdfProgressMsg(t("shell.appendingPdfs", { count: files.length, title: targetDoc.title }));

      const optimizedFiles = await compressAnyFilesBatchInBackground(files, 'pdf_append_modal').catch(() => files);
      const updatedDoc = await appendPdfsToExistingDocument(
        targetDoc,
        optimizedFiles,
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
      alert(t("shell.pdfAppendError", { message: err.message || t("shell.invalidFile") }));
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
    const strippedContent = (content || "")
      .replace(/^\s*\[\s*""\s*\]\s*$/, "")
      .replace(/<[^>]+>/g, "")
      .trim();
    const isPureImage = Boolean(coverImage && !strippedContent);
    const newDoc = createNewBlankDocument(title, isPureImage);
    newDoc.styleSettings.textColor = "#0f172a";
    if (coverImage) {
      newDoc.coverImage = coverImage;
      if (isPureImage) {
        newDoc.type = "Visuel";
        newDoc.styleSettings.isVisualMode = true;
        newDoc.content = "";
        newDoc.pageBackgrounds = [coverImage];
        newDoc.styleSettings.visualBackgroundImage = coverImage;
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
      } else {
        newDoc.styleSettings.isVisualMode = false;
      }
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
      const newDoc = createNewBlankDocument(t("shell.newAiDocTitle"));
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
    if (viewMode === "editor" || viewMode === "flipbook") {
      setIsAppSidebarOpen(false);
      setViewMode("documentsList");
      setMobileActiveView("document");
    } else {
      if (pendingToolDocSelection) {
        const targetTool = pendingToolDocSelection;
        setPendingToolDocSelection(null);
        setActiveTab(targetTool);
        setOpenedToolPage(targetTool);
      }
      setViewMode("editor");
      setMobileActiveView("tools");
      setIsAppSidebarOpen(true);
    }
  };

  const backBtn = React.useMemo(() => (
    <button
      type="button"
      onClick={handleBackNavigation}
      className="px-3 sm:px-3.5 h-9 rounded-lg shadow-[0_1px_3px_rgba(0,0,0,0.08)] hover:shadow-md transition-all flex items-center space-x-1.5 text-xs font-bold uppercase tracking-wider border border-black/20 bg-white text-black hover:bg-black hover:text-white cursor-pointer shrink-0 group"
      title={viewMode === "editor" ? t("shell.backToMyDocsTitle") : t("shell.backToEditorTitle")}
    >
      <ChevronLeft size={16} className="text-black group-hover:text-white transition-colors" />
      <span className="text-[11px] font-bold text-black group-hover:text-white transition-colors">
        {viewMode === "editor" ? t("common.back") : t("common.backToEditor")}
      </span>
    </button>
  ), [viewMode, t]);

  const newDocBtn = React.useMemo(() => (
    <div className="flex items-center flex-nowrap shrink-0 gap-2">
      <ScanButton onScanSuccess={handleScanSuccess} />
      <button
        type="button" onClick={handleCreateNewDocument}
        className="px-2.5 h-9 bg-white text-black border border-black/20 hover:bg-black hover:text-white rounded-lg shadow-[0_1px_3px_rgba(0,0,0,0.08)] hover:shadow-md transition-all flex items-center justify-center cursor-pointer shrink-0 group"
        title="Nouveau Document Standard (A4)"
      >
        <Plus size={14} className="text-black group-hover:text-white transition-colors" />
      </button>
      <button
        type="button"
        onClick={() => handleCreateNewVisual(1080, 1080, "instagram-post")}
        className="px-3 h-9 bg-white text-black border border-black/20 hover:bg-black hover:text-white rounded-lg shadow-[0_1px_3px_rgba(0,0,0,0.08)] hover:shadow-md transition-all flex items-center space-x-1.5 text-xs font-bold tracking-wider cursor-pointer shrink-0 group"
        title="Nouveau Visuel / Cadre Graphique"
      >
        <span>🖼️</span>
        <span className="text-black group-hover:text-white transition-colors">Visuel</span>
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
        title={t("shell.importPdfTitle")}
      >
        <FileText size={14} className="text-black group-hover:text-white transition-colors" />
        <span className="hidden md:inline text-black group-hover:text-white transition-colors">{t("shell.importPdf")}</span>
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
          title={t("shell.loginWithSimplify")}
        >
          <KeyRound size={14} className="text-white" />
          <span className="text-[11px] font-bold">{t("nav.login")}</span>
        </button>
      ) : (
        <button
          id="profile_tab_trigger"
          type="button"
          onClick={() => {
            setIsAccountModalOpen(true);
          }}
          className="flex items-center space-x-2 px-2.5 sm:px-3 h-9 rounded-lg shadow-[0_1px_3px_rgba(0,0,0,0.08)] hover:shadow-md transition-all border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:border-blue-500 text-xs font-semibold cursor-pointer shrink-0"
          title={t("shell.myAccountTitle")}
        >
          <span className="w-5 h-5 bg-gradient-to-tr from-blue-600 to-indigo-600 text-white rounded-full flex items-center justify-center text-[10px] font-black shrink-0 shadow-xs">
            {String(currentUser?.email || "U").substring(0, 1).toUpperCase()}
          </span>
          <span className="hidden sm:inline text-[11px] font-medium max-w-[120px] truncate">
            {currentUser?.email ? currentUser.email.split('@')[0] : (currentUser?.role === "admin" ? t("nav.admin") : t("nav.profile"))}
          </span>
          <span className="inline-block w-2 h-2 rounded-full bg-emerald-500 shrink-0 ring-2 ring-white dark:ring-slate-800" title={t("shell.connectedStatus")} />
        </button>
      )}
      <PWAInstallButton />
      <button
        type="button"
        onClick={() => setIsDarkMode(prev => !prev)}
        className="h-9 w-9 rounded-lg bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 transition-all flex items-center justify-center cursor-pointer shadow-[0_1px_3px_rgba(0,0,0,0.08)] shrink-0"
        title={isDarkMode ? t("common.lightMode") : t("common.darkMode")}
      >
        {isDarkMode ? <Sun size={15} /> : <Moon size={15} />}
      </button>
      <LanguageSelector variant="compact" />
    </div>
  ), [isOfflineGuest, currentUser, isDarkMode, t]);

  const leftToolbarControls = React.useMemo(() => (
    <div className="flex items-center flex-nowrap space-x-2 md:space-x-3 shrink-0">
      <button
        type="button"
        data-no-dark-click="true"
        data-active={isAppSidebarOpen || mobileActiveView === "tools" ? "true" : "false"}
        onClick={() => {
          setOpenedToolPage(null);
          setMobileActiveView("tools");
          setIsFullscreen(false);
          setIsAppSidebarOpen(true);
        }}
        className="group relative px-3.5 sm:px-4 h-9 text-xs font-extrabold tracking-wide rounded-xl bg-gradient-to-r from-[#0A38B8] via-[#1353E8] to-[#6D28D9] hover:from-[#082E9A] hover:via-[#0F46CC] hover:to-[#5B21B6] text-white border border-blue-400/40 shadow-[0_6px_18px_-3px_rgba(19,83,232,0.55)] hover:shadow-[0_10px_24px_-3px_rgba(19,83,232,0.75)] hover:-translate-y-0.5 active:scale-95 transition-all flex items-center gap-2 cursor-pointer shrink-0"
        title={t("shell.exploreToolsTitle")}
      >
        <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-white/20 text-amber-300 shadow-inner shrink-0">
          <Sparkles size={12} className="text-amber-300" />
        </span>
        <span className="whitespace-nowrap">🚀 {t("shell.exploreTools")}</span>
        <ChevronRight size={14} className="text-blue-100 group-hover:translate-x-0.5 transition-transform shrink-0" />
      </button>

      <button
        type="button"
        data-active={viewMode === "documentsList" ? "true" : "false"}
        onClick={() => {
          setViewMode("documentsList");
        }}
        className={`px-3 h-9 bg-white hover:bg-slate-900 text-slate-800 hover:text-white border border-slate-300 rounded-lg shadow-2xs transition-all flex items-center space-x-1.5 text-xs font-bold uppercase tracking-wider cursor-pointer shrink-0 ${
          viewMode === "documentsList" ? "active bg-slate-900 text-white border-slate-900" : ""
        }`}
        title={t("shell.openDocsListTitle")}
      >
        <FolderOpen size={14} />
        <span>{t("documents.myDocuments")}</span>
      </button>

      {newDocBtn}

      <button
        type="button"
        onClick={handleCollaborate}
        className="px-3 h-9 bg-white hover:bg-black text-black hover:text-white border border-black/20 rounded-lg shadow-[0_1px_3px_rgba(0,0,0,0.08)] transition-all flex items-center space-x-1.5 text-xs font-bold uppercase tracking-wider cursor-pointer shrink-0"
        title={t("shell.collaborateTitle")}
      >
        <Share2 size={14} />
        <span className="hidden sm:inline text-[11px]">{t("shell.collaborate")}</span>
      </button>

      <button
        type="button"
        data-active={openedToolPage === "importer" && (isAppSidebarOpen || mobileActiveView === "tools") ? "true" : "false"}
        onClick={() => {
          setActiveTab("importer");
          setOpenedToolPage("importer");
          setIsAppSidebarOpen(true);
          setMobileActiveView("tools");
          setIsFullscreen(false);
        }}
        className={`px-3 h-9 bg-white hover:bg-black text-black hover:text-white border border-black/20 rounded-lg shadow-[0_1px_3px_rgba(0,0,0,0.08)] transition-all flex items-center space-x-1.5 text-xs font-bold uppercase tracking-wider cursor-pointer shrink-0 ${
          openedToolPage === "importer" && (isAppSidebarOpen || mobileActiveView === "tools") ? "active bg-slate-900 text-white border-slate-900" : ""
        }`}
        title={t("shell.importAnalyzeTitle")}
      >
        <FolderPlus size={14} />
        <span className="hidden sm:inline text-[11px]">{t("common.import")}</span>
      </button>

      <button
        type="button"
        data-active={openedToolPage === "layers" && (isAppSidebarOpen || mobileActiveView === "tools") ? "true" : "false"}
        onClick={() => {
          if (plan === "free" && currentUser?.role !== "admin") {
            setShowPricing(true);
            return;
          }
          setActiveTab("layers");
          setOpenedToolPage("layers");
          setIsAppSidebarOpen(true);
          setMobileActiveView("tools");
          setIsFullscreen(false);
        }}
        className={`px-3 h-9 bg-white hover:bg-black text-black hover:text-white border border-black/20 rounded-lg shadow-[0_1px_3px_rgba(0,0,0,0.08)] transition-all flex items-center space-x-1.5 text-xs font-bold uppercase tracking-wider cursor-pointer shrink-0 ${
          openedToolPage === "layers" && (isAppSidebarOpen || mobileActiveView === "tools") ? "active bg-slate-900 text-white border-slate-900" : ""
        }`}
        title={t("shell.layersTitle")}
      >
        <SquareStack size={14} />
        <span className="text-[11px]">{t("shell.layers")}</span>
      </button>
    </div>
  ), [isAppSidebarOpen, mobileActiveView, viewMode, openedToolPage, newDocBtn, handleCollaborate, plan, currentUser, t]);

  // Global listener so any button clicked/touched on the page shows a clear dark active state (O(1) reference tracking)
  useEffect(() => {
    let lastClickedBtn: HTMLElement | null = null;
    const handleGlobalButtonClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      const btn = target.closest("button");
      if (!btn) return;
      if (btn.closest("#auth_page_container") || btn.closest("#landing_page_container")) return;
      if (lastClickedBtn && lastClickedBtn !== btn) {
        lastClickedBtn.removeAttribute("data-recently-clicked");
      }
      if (!btn.hasAttribute("data-active") && !btn.hasAttribute("data-no-dark-click")) {
        btn.setAttribute("data-recently-clicked", "true");
        lastClickedBtn = btn;
      } else {
        lastClickedBtn = null;
      }
    };
    document.addEventListener("click", handleGlobalButtonClick, true);
    return () => document.removeEventListener("click", handleGlobalButtonClick, true);
  }, []);

  const [publicFormToken, setPublicFormToken] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    const match = window.location.pathname.match(/^\/forms\/[^/]+\/([a-zA-Z0-9_-]+)/);
    if (match && match[1]) return match[1];
    const urlParams = new URLSearchParams(window.location.search);
    return urlParams.get("publicForm") || null;
  });

  const [publicQuizSlug, setPublicQuizSlug] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    const match = window.location.pathname.match(/^\/quiz\/([a-zA-Z0-9_-]+)/);
    if (match && match[1]) return decodeURIComponent(match[1]);
    const urlParams = new URLSearchParams(window.location.search);
    return urlParams.get("quiz") || null;
  });

  const [publicEvaluationToken, setPublicEvaluationToken] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    const match = window.location.pathname.match(/^\/eval\/([a-zA-Z0-9_-]+)/);
    if (match && match[1]) return decodeURIComponent(match[1]);
    const urlParams = new URLSearchParams(window.location.search);
    return urlParams.get("eval") || null;
  });

  const [publicLiveInvite, setPublicLiveInvite] = useState<{
    sessionId: string;
    guestToken: string;
  } | null>(() => {
    if (typeof window === "undefined") return null;
    const urlParams = new URLSearchParams(window.location.search);
    const token = urlParams.get("token");
    const match = window.location.pathname.match(/^\/live\/([a-zA-Z0-9_-]+)/);
    if (match && match[1] && token) {
      return { sessionId: decodeURIComponent(match[1]), guestToken: token };
    }
    const qSession = urlParams.get("liveSession");
    if (qSession && token) {
      return { sessionId: qSession, guestToken: token };
    }
    return null;
  });

  const [publicAdminInviteToken, setPublicAdminInviteToken] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    const urlParams = new URLSearchParams(window.location.search);
    if (window.location.pathname === "/admin-invite" && urlParams.get("token")) {
      return urlParams.get("token");
    }
    try {
      const pending = sessionStorage.getItem("simplify_pending_admin_invite");
      if (pending) return pending;
    } catch {}
    return null;
  });
  const [adminInviteBusy, setAdminInviteBusy] = useState(false);
  const [adminInviteFeedback, setAdminInviteFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [quizCreateInitialTrigger, setQuizCreateInitialTrigger] = useState<boolean>(() => {
    try {
      return localStorage.getItem("simplify_pending_quiz_create") === "1";
    } catch {
      return false;
    }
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

  const [jobOfferShortcutTrigger, setJobOfferShortcutTrigger] = useState(0);

  useEffect(() => {
    const onPopState = (event: PopStateEvent) => {
      if (!authService.isAuthenticated()) {
        setShowLandingPage(!Boolean((event.state as any)?.simplifyAuthScreen));
      }

      const urlParams = new URLSearchParams(window.location.search);
      const liveMatch = window.location.pathname.match(/^\/live\/([a-zA-Z0-9_-]+)/);
      const liveToken = urlParams.get("token");
      if (liveMatch && liveMatch[1] && liveToken) {
        setPublicLiveInvite({
          sessionId: decodeURIComponent(liveMatch[1]),
          guestToken: liveToken,
        });
        setPublicQuizSlug(null);
        setPublicFormToken(null);
        setMarketplaceRoute({ active: false });
        return;
      }
      setPublicLiveInvite(null);

      if (window.location.pathname === "/admin-invite" && liveToken) {
        setPublicAdminInviteToken(liveToken);
        setPublicQuizSlug(null);
        setPublicFormToken(null);
        setMarketplaceRoute({ active: false });
        return;
      }
      setPublicAdminInviteToken(null);

      const quizMatch = window.location.pathname.match(/^\/quiz\/([a-zA-Z0-9_-]+)/);
      if (quizMatch && quizMatch[1]) {
        setPublicQuizSlug(decodeURIComponent(quizMatch[1]));
        setPublicFormToken(null);
        setMarketplaceRoute({ active: false });
        return;
      }
      setPublicQuizSlug(null);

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

  if (publicLiveInvite) {
    return (
      <ErrorBoundary>
        <LiveGuestJoinView
          sessionId={publicLiveInvite.sessionId}
          guestToken={publicLiveInvite.guestToken}
          onExitGuest={() => {
            window.history.pushState({}, "", "/");
            setPublicLiveInvite(null);
          }}
        />
      </ErrorBoundary>
    );
  }

  if (publicAdminInviteToken) {
    const isSignedInRealUser = Boolean(currentUser && currentUser.uid !== "offline_guest");
    const handleAcceptAdminInvite = async () => {
      setAdminInviteBusy(true);
      setAdminInviteFeedback(null);
      try {
        const token = (await authService.getFreshToken()) || authService.getToken();
        const res = await fetch("/api/admin/collaborators/accept-invite", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token || ""}`,
          },
          body: JSON.stringify({ inviteToken: publicAdminInviteToken }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data?.error || "Impossible d’accepter cette invitation.");
        }
        try {
          sessionStorage.removeItem("simplify_pending_admin_invite");
        } catch {}
        await refreshAdminAccess();
        setAdminInviteFeedback({
          type: "success",
          text:
            data?.message ||
            "Invitation acceptée ! Vos permissions administratives sont maintenant actives.",
        });
      } catch (err: any) {
        setAdminInviteFeedback({
          type: "error",
          text: err?.message || "Erreur lors de l’activation de l’invitation.",
        });
      } finally {
        setAdminInviteBusy(false);
      }
    };

    return (
      <ErrorBoundary>
        <div className="min-h-[100dvh] bg-slate-100 flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-white rounded-3xl border border-slate-200 shadow-xl p-6 space-y-4">
            <div className="flex items-center gap-3">
              <span className="text-3xl">🛡️</span>
              <div>
                <h1 className="text-base font-extrabold text-slate-900">
                  Invitation Collaborateur Administratif
                </h1>
                <p className="text-xs text-slate-500">
                  Console Administration globale Simplify
                </p>
              </div>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              Vous avez été invité à rejoindre la console d’administration Simplify avec des
              permissions ciblées définies par l’administrateur principal.
            </p>

            {adminInviteFeedback && (
              <div
                className={`rounded-xl border px-3.5 py-2.5 text-xs font-bold ${
                  adminInviteFeedback.type === "success"
                    ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                    : "bg-rose-50 border-rose-200 text-rose-800"
                }`}
              >
                {adminInviteFeedback.type === "success" ? "✅ " : "⚠️ "}
                {adminInviteFeedback.text}
              </div>
            )}

            {!isSignedInRealUser ? (
              <div className="space-y-3 pt-1">
                <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900 font-semibold">
                  🔑 Connectez-vous d’abord avec l’adresse email invitée pour activer votre accès.
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      try {
                        sessionStorage.setItem(
                          "simplify_pending_admin_invite",
                          publicAdminInviteToken
                        );
                      } catch {}
                      setPublicAdminInviteToken(null);
                      setAuthInitialMode("login");
                      setCurrentUser(null);
                      setShowLandingPage(false);
                    }}
                    className="flex-1 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold cursor-pointer"
                  >
                    🔑 Se connecter
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      try {
                        sessionStorage.removeItem("simplify_pending_admin_invite");
                      } catch {}
                      window.history.pushState({}, "", "/");
                      setPublicAdminInviteToken(null);
                    }}
                    className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-bold cursor-pointer"
                  >
                    Annuler
                  </button>
                </div>
              </div>
            ) : adminInviteFeedback?.type === "success" ? (
              <button
                type="button"
                onClick={() => {
                  window.history.pushState({}, "", "/");
                  setPublicAdminInviteToken(null);
                  setActiveTab("admin");
                  setOpenedToolPage("admin");
                  setMobileActiveView("tools");
                  setIsAppSidebarOpen(true);
                }}
                className="w-full px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold cursor-pointer"
              >
                🛡️ Ouvrir la Console Administration
              </button>
            ) : (
              <div className="space-y-3 pt-1">
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-700">
                  Compte connecté : <strong className="font-mono">{currentUser?.email}</strong>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={adminInviteBusy}
                    onClick={() => void handleAcceptAdminInvite()}
                    className="flex-1 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold cursor-pointer disabled:opacity-50"
                  >
                    {adminInviteBusy ? "⏳ Activation..." : "✅ Accepter l’invitation"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      try {
                        sessionStorage.removeItem("simplify_pending_admin_invite");
                      } catch {}
                      window.history.pushState({}, "", "/");
                      setPublicAdminInviteToken(null);
                    }}
                    className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-bold cursor-pointer"
                  >
                    Fermer
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </ErrorBoundary>
    );
  }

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
            if (!currentUser) {
              setShowLandingPage(true);
            }
          }}
          onLogin={() => {
            window.history.pushState({}, "", "/");
            setMarketplaceRoute({ active: false });
            setAuthInitialMode("login");
            setShowLandingPage(false);
          }}
          onRegister={() => {
            window.history.pushState({}, "", "/");
            setMarketplaceRoute({ active: false });
            setAuthInitialMode("register");
            setShowLandingPage(false);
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
              setOpenedToolPage("forms");
              setIsAppSidebarOpen(true);
              setMobileActiveView("tools");
              setJobOfferShortcutTrigger((prev) => prev + 1);
            } else {
              setAuthInitialMode("login");
              setShowLandingPage(false);
            }
          }}
        />
      </ErrorBoundary>
    );
  }

  if (publicEvaluationToken) {
    return (
      <ErrorBoundary>
        <PublicEvaluationView
          publicToken={publicEvaluationToken}
          onExit={() => {
            window.history.pushState({}, "", "/");
            setPublicEvaluationToken(null);
          }}
        />
      </ErrorBoundary>
    );
  }

  if (publicQuizSlug) {
    return (
      <ErrorBoundary>
        <PublicQuizView
          slug={publicQuizSlug}
          onCreateOwnQuiz={(quizId, sessionId) => {
            const originSlug = publicQuizSlug;
            window.history.pushState({}, "", "/");
            setPublicQuizSlug(null);
            if (currentUser) {
              try {
                localStorage.removeItem("simplify_pending_quiz_create");
                localStorage.removeItem("simplify_pending_quiz_meta");
              } catch {}
              setQuizCreateInitialTrigger(true);
              setViewMode("editor");
              setActiveTab("quiz");
              setOpenedToolPage("quiz");
              setIsAppSidebarOpen(true);
              setMobileActiveView("tools");
            } else {
              try {
                localStorage.setItem("simplify_pending_quiz_create", "1");
                if (quizId) {
                  localStorage.setItem(
                    "simplify_pending_quiz_meta",
                    JSON.stringify({ slug: originSlug, quizId, sessionId: sessionId || null })
                  );
                }
              } catch {}
              setQuizCreateInitialTrigger(true);
              setAuthInitialMode("register");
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
              <span className="text-sm text-slate-600 font-semibold">{t("shell.loadingForm")}</span>
            </div>
          }
        >
          <PublicFormView publicToken={publicFormToken} />
        </React.Suspense>
      </ErrorBoundary>
    );
  }

  if (isClientStagingIsolated()) {
    return (
      <ErrorBoundary>
        <div className="min-h-screen bg-slate-50 p-3 sm:p-6">
          <div className="max-w-5xl mx-auto">
            <SimplifyLivePanel
              onRequestLogin={() => {
                setAuthInitialMode("login");
                setCurrentUser(null);
                setShowLandingPage(false);
              }}
            />
          </div>
          <ErrorToast />
        </div>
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

  const isExplicitSharedFlipbookUrl = (() => {
    if (typeof window === "undefined") return false;
    const urlParams = new URLSearchParams(window.location.search);
    return (
      urlParams.get("flipbook") === "true" ||
      urlParams.has("flipbookId") ||
      urlParams.get("mode") === "reader" ||
      urlParams.get("share") === "true" ||
      urlParams.get("view") === "flipbook" ||
      window.location.hash.includes("flipbook") ||
      window.location.pathname.includes("/flipbook")
    );
  })();

  const requiresEmailConfirmation = Boolean(
    currentUser && currentUser.emailVerified === false && currentUser.role !== "admin"
  );

  if ((!currentUser || requiresEmailConfirmation) && !(viewMode === "flipbook" && isExplicitSharedFlipbookUrl)) {
    if (showLandingPage && !requiresEmailConfirmation && !pendingVerifyEmailToken) {
      return (
        <>
          <LandingPage 
            onStart={() => {
              setAuthInitialMode("register");
              window.history.pushState({ simplifyAuthScreen: true }, "");
              setShowLandingPage(false);
            }} 
            onLogin={() => {
              setAuthInitialMode("login");
              window.history.pushState({ simplifyAuthScreen: true }, "");
              setShowLandingPage(false);
            }}
            onExploreMarketplace={() => {
              window.history.pushState({}, "", "/emplois");
              setMarketplaceRoute({ active: true });
            }}
          />
        </>
      );
    }
    return (
      <ErrorBoundary>
        <AuthPage 
          initialMode={authInitialMode}
          pendingVerificationUser={requiresEmailConfirmation ? currentUser : null}
          initialVerifyToken={pendingVerifyEmailToken}
          onVerificationCleared={() => {
            setCurrentUser(null);
            setPendingVerifyEmailToken(null);
          }}
          onLoginSuccess={async (user) => {
            clearSyncMemoryCache();
            setPendingVerifyEmailToken(null);
            setCurrentUser(user);
            setShowLandingPage(false);
            try {
              localStorage.setItem("simplify_user", JSON.stringify({ uid: user.id, email: user.email, role: user.role }));
            } catch {}
            syncSocketUserRoom(user.email);
            if ((user as any)?.subscription?.plan) {
              setPlan((user as any).subscription.plan);
              updatePlan((user as any).subscription.plan);
            }
            if ((user as any)?.language) {
              void applyUserLanguageIfNoManualChoice((user as any).language);
            }
            const pendingQuizCreate = (() => {
              try {
                return localStorage.getItem("simplify_pending_quiz_create") === "1";
              } catch {
                return false;
              }
            })();
            if (pendingQuizCreate) {
              try {
                const rawMeta = localStorage.getItem("simplify_pending_quiz_meta");
                localStorage.removeItem("simplify_pending_quiz_create");
                localStorage.removeItem("simplify_pending_quiz_meta");
                if (rawMeta) {
                  const parsedMeta = JSON.parse(rawMeta);
                  if (parsedMeta?.quizId) {
                    fetch(`/api/public/quiz/${encodeURIComponent(parsedMeta.slug || "quiz")}/conversion`, {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({
                        quizId: parsedMeta.quizId,
                        sessionId: parsedMeta.sessionId || null,
                        eventType: "signup_completed",
                        convertedUserId: typeof user?.id === "number" ? user.id : null,
                      }),
                    }).catch(() => {});
                  }
                }
              } catch {}
              setQuizCreateInitialTrigger(true);
              setViewMode("editor");
              setActiveTab("quiz");
              setOpenedToolPage("quiz");
              setIsAppSidebarOpen(true);
              setMobileActiveView("tools");
            } else {
              await syncCloudWorkspaceForUser(user);
              applyUserWorkspaceNavigation(user, authInitialMode === "register");
            }
            void fetchAndApplyUserSyncState();
            loadDocs();
          }} 
          onBack={() => {
            setShowLandingPage(true);
            if (window.history.state?.simplifyAuthScreen) {
              window.history.back();
            }
          }}
        />
      </ErrorBoundary>
    );
  }

  const toolsCatalogList = [
    {
      id: "studio_documentaire",
      label: "Simplify Studio Documentaire",
      description: "Production autonome de documents longs (mémoires, études de faisabilité, business plans, 10–150 pages)",
      icon: BookOpen,
    },
    {
      id: "forms",
      label: t("toolsHub.formsLabel"),
      description: t("toolsHub.formsDesc"),
      icon: ClipboardList,
    },
    {
      id: "quiz",
      label: t("toolsHub.learnLabel"),
      description: t("toolsHub.learnShortDesc"),
      icon: BookOpen,
    },
    {
      id: "simplify_evaluation",
      label: t("toolsHub.evalLabel"),
      description: t("toolsHub.evalShortDesc"),
      icon: ClipboardList,
    },
    {
      id: "translator",
      label: t("toolsHub.translatorLabel"),
      description: t("toolsHub.translatorShortDesc"),
      icon: Globe,
    },
    {
      id: "simplify_live",
      label: t("toolsHub.liveLabel"),
      description: t("toolsHub.liveShortDesc"),
      icon: Mic,
    },
    {
      id: "marketplace",
      label: t("toolsHub.marketplaceLabel"),
      description: t("toolsHub.marketplaceDesc"),
      icon: Globe,
    },
    {
      id: "importer",
      label: t("toolsHub.importerLabel"),
      description: t("toolsHub.importerDesc"),
      icon: FolderPlus,
    },
    {
      id: "templates",
      label: t("toolsHub.templatesLabel"),
      description: t("toolsHub.templatesShortDesc"),
      icon: LayoutTemplate,
    },
    {
      id: "mail_merge",
      label: "Publipostage",
      description: "Certificats, diplômes et documents personnalisés en lot (le nommé / la nommée)",
      icon: LayoutTemplate,
    },
    {
      id: "flybook",
      label: t("toolsHub.flybookLabel"),
      description: t("toolsHub.flybookShortDesc"),
      icon: BookOpen,
    },
    {
      id: "layers",
      label: t("toolsHub.layersLabel"),
      description: t("toolsHub.layersDesc"),
      icon: SquareStack,
    },
    {
      id: "assistant",
      label: t("nav.aiAssistant"),
      description: t("toolsHub.assistantShortDesc"),
      icon: Bot,
    },
    {
      id: "summary",
      label: t("toolsHub.summaryLabel"),
      description: t("toolsHub.summaryDesc"),
      icon: FileText,
    },
    {
      id: "handwriting",
      label: t("toolsHub.handwritingLabel"),
      description: t("toolsHub.handwritingDesc"),
      icon: BookOpen,
    },
    {
      id: "excel",
      label: t("toolsHub.excelLabel"),
      description: t("toolsHub.excelDesc"),
      icon: Table,
    },
    {
      id: "signature",
      label: t("toolsHub.signatureLabel"),
      description: t("toolsHub.signatureDesc"),
      icon: PenTool,
    },
    {
      id: "optimizer",
      label: t("toolsHub.optimizerLabel"),
      description: t("toolsHub.optimizerDesc"),
      icon: Trash2,
    },
    {
      id: "moneroo",
      label: t("toolsHub.pricingLabel"),
      description: t("toolsHub.pricingDesc"),
      icon: CreditCard,
    },
    ...(isPrimaryAdmin
      ? [
          {
            id: "seo",
            label: t("toolsHub.seoLabel"),
            description: t("toolsHub.seoDesc"),
            icon: Globe,
          },
        ]
      : []),
    ...(canOpenAdminConsole
      ? [
          {
            id: "admin",
            label: t("toolsHub.adminLabel"),
            description: t("toolsHub.adminDesc"),
            icon: Lock,
          },
        ]
      : []),
  ];

  const activeToolMeta =
    toolsCatalogList.find((item) => item.id === (openedToolPage || activeTab)) ||
    (openedToolPage === "profile"
      ? { id: "profile", label: t("shell.profileAndSettings"), description: "", icon: User }
      : toolsCatalogList[0]);

  const isDocumentBoundTool = Boolean(
    openedToolPage &&
      ["importer", "templates", "visuals", "layers", "assistant", "summary", "handwriting", "signature", "seo"].includes(
        openedToolPage
      )
  );

  return (
    <div className={`h-[100dvh] overflow-hidden bg-white text-slate-800 flex flex-col font-sans relative`}>
      <ErrorToast />

      {/* Main Fullscreen Workspace Area */}
      <main className="flex-1 flex flex-col lg:flex-row overflow-hidden max-w-full">
        <React.Suspense fallback={
          <div className="flex-1 flex items-center justify-center h-full w-full bg-slate-50 dark:bg-slate-900">
            <div className="flex flex-col items-center gap-3">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600"></div>
              <span className="text-xs text-slate-500 font-medium">{t("common.loading")}</span>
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
                if (pendingToolDocSelection) {
                  const chosen = documents.find((d) => d.id === id) || null;
                  const targetTool = pendingToolDocSelection;
                  setPendingToolDocSelection(null);
                  setToolSelectedDocument(chosen);
                  setActiveTab(targetTool);
                  setOpenedToolPage(targetTool);
                  setViewMode("editor");
                  setMobileActiveView("tools");
                  setIsAppSidebarOpen(true);
                } else {
                  setOpenedToolPage(null);
                  setViewMode("editor");
                  setMobileActiveView("document");
                  setIsAppSidebarOpen(false);
                }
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
                  title: `${doc.title || t("shell.documentShort")} ${t("shell.copySuffix")}`,
                  createdAt: new Date().toISOString(),
                  updatedAt: new Date().toISOString()
                };
                const updatedList = await saveDocument(duplicate);
                setDocuments(updatedList);
              }}
              leftControls={backBtn}
              rightControls={profileBtn}
              onBackToTools={() => {
                if (pendingToolDocSelection) {
                  const targetTool = pendingToolDocSelection;
                  setPendingToolDocSelection(null);
                  setActiveTab(targetTool);
                  setOpenedToolPage(targetTool);
                } else {
                  setOpenedToolPage(null);
                }
                setViewMode("editor");
                setMobileActiveView("tools");
                setIsAppSidebarOpen(true);
              }}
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
            {/* ====================================================================
                CASE 1: A SPECIFIC TOOL IS OPENED ON ITS OWN DEDICATED FULL-SCREEN PAGE
               ==================================================================== */}
            {!isFullscreen && (isAppSidebarOpen || mobileActiveView === "tools") && openedToolPage !== null ? (
              <div className="flex-1 w-full h-full flex flex-col bg-slate-50 dark:bg-slate-950 overflow-hidden z-30">
                {/* Slim Minimal Header for Dedicated Tool Pages */}
                <header className="h-11 sm:h-12 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-2.5 sm:px-4 flex items-center justify-between gap-2 shrink-0 shadow-2xs">
                  <button
                    type="button"
                    data-testid="tool-header-back-btn"
                    onClick={() => setOpenedToolPage(null)}
                    className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-900 hover:text-white hover:border-slate-900 text-slate-800 dark:text-slate-100 text-base font-extrabold inline-flex items-center justify-center transition-all cursor-pointer shrink-0 shadow-2xs"
                    title={t("shell.backToToolsTitle")}
                    aria-label={t("shell.backToTools")}
                  >
                    ←
                  </button>

                  <div
                    id="simplify-tool-header-slot"
                    className="flex-1 flex items-center justify-end gap-2 min-w-0"
                  />
                </header>

                {/* Dedicated Full-Page Body for the Selected Tool */}
                <div
                  className={`flex-1 overflow-y-auto overflow-x-hidden min-w-0 w-full max-w-full ${
                    openedToolPage === "studio_documentaire"
                      ? "p-1.5 sm:p-6 lg:p-8"
                      : "p-4 sm:p-6 lg:p-8"
                  }`}
                >
                  <div className="max-w-6xl mx-auto w-full min-w-0">
                    {openedToolPage === "forms" && (
                      <FormsRegistrationsPanel
                        currentUser={currentUser}
                        onRequestUpgrade={() => setShowPricing(true)}
                        jobOfferShortcutTrigger={jobOfferShortcutTrigger}
                        onOpenPublicMarketplace={() => {
                          window.history.pushState({}, "", "/emplois");
                          setMarketplaceRoute({ active: true });
                        }}
                      />
                    )}

                    {openedToolPage === "translator" && (
                      <DocumentTranslatorPanel
                        currentUser={currentUser}
                        onClose={() => setOpenedToolPage(null)}
                        onRequireAuth={() => {
                          setAuthInitialMode("login");
                          setShowLandingPage(false);
                          setCurrentUser(null);
                        }}
                        onOpenDocumentInEditor={(docId, createdDoc, updatedDocs) => {
                          if (Array.isArray(updatedDocs) && updatedDocs.length > 0) {
                            setDocuments(updatedDocs);
                            documentsRef.current = updatedDocs;
                          } else if (createdDoc) {
                            setDocuments((prev) => {
                              const next = [createdDoc, ...prev.filter((d) => d.id !== createdDoc.id)];
                              documentsRef.current = next;
                              return next;
                            });
                          }
                          setActiveDocId(docId);
                          setActivePageIndex(0);
                          setOpenedToolPage(null);
                          setMobileActiveView("document");
                          setIsAppSidebarOpen(false);
                          setViewMode("editor");
                        }}
                        onRequestOpenMyDocumentsPage={() => {
                          setPendingToolDocSelection("translator");
                          setIsAppSidebarOpen(false);
                          setViewMode("documentsList");
                          setMobileActiveView("document");
                        }}
                        selectedDocumentFromLibrary={toolSelectedDocument}
                        onConsumeSelectedDocument={() => setToolSelectedDocument(null)}
                        initialHistorySelection={selectedTranslationHistoryItem}
                        onConsumeHistorySelection={() => setSelectedTranslationHistoryItem(null)}
                      />
                    )}

                    {openedToolPage === "simplify_live" && (
                      <SimplifyLivePanel
                        onClose={() => setOpenedToolPage(null)}
                        onRequestLogin={() => {
                          setAuthInitialMode("login");
                          setCurrentUser(null);
                          setShowLandingPage(false);
                        }}
                      />
                    )}

                    {openedToolPage === "simplify_evaluation" && (
                      <SimplifyEvaluationPanel
                        currentUser={currentUser}
                        onRequireAuth={() => {
                          setAuthInitialMode("login");
                          setShowLandingPage(false);
                        }}
                        onClose={() => setOpenedToolPage(null)}
                      />
                    )}

                    {openedToolPage === "studio_documentaire" && (
                      <SimplifyStudioDocumentaireShell
                        currentUser={currentUser}
                        onRequestLogin={() => {
                          setAuthInitialMode("login");
                          setShowLandingPage(false);
                        }}
                        onClose={() => setOpenedToolPage(null)}
                      />
                    )}

                    {openedToolPage === "flybook" && (
                      <FlybookToolPanel
                        documents={documents}
                        isLoading={isSyncingDocs}
                        onCreateFirstDocument={() => {
                          setOpenedToolPage(null);
                          setIsAppSidebarOpen(false);
                          setMobileActiveView("document");
                          setViewMode("editor");
                          if (!activeDocId && documents.length === 0) {
                            void handleCreateNewDocument();
                          }
                        }}
                        onSelectDocumentForFlybook={async (doc) => {
                          const quota = await checkQuota("flipbooks", 0);
                          if (!quota.allowed) {
                            window.dispatchEvent(new CustomEvent("upgradeRequested"));
                            return;
                          }
                          setActiveDocId(doc.id);
                          setViewMode("flipbook");
                        }}
                      />
                    )}

                    {openedToolPage === "quiz" && (
                      <QuizModulePanel
                        currentUser={currentUser}
                        initialOpenCreate={quizCreateInitialTrigger}
                        onRequireAuth={() => {
                          setAuthInitialMode("login");
                          setShowLandingPage(false);
                          setCurrentUser(null);
                        }}
                        onRequestOpenMyDocumentsPage={() => {
                          setPendingToolDocSelection("quiz");
                          setIsAppSidebarOpen(false);
                          setViewMode("documentsList");
                          setMobileActiveView("document");
                        }}
                        selectedDocumentFromLibrary={toolSelectedDocument}
                        onConsumeSelectedDocument={() => setToolSelectedDocument(null)}
                      />
                    )}

                    {openedToolPage === "importer" && (
                      <ImportPanel 
                        onInsertText={(txt) => {
                          setOpenedToolPage(null);
                          setIsAppSidebarOpen(false);
                          handleInsertTextAtCursor(txt);
                        }}
                        onReplaceContent={(txt) => {
                          setOpenedToolPage(null);
                          setIsAppSidebarOpen(false);
                          handleReplaceContent(txt);
                        }}
                        onCreateNewDocument={(title, content, cpp, cover) => {
                          setOpenedToolPage(null);
                          setIsAppSidebarOpen(false);
                          handleCreateNewDocumentFromImport(title, content, cpp, cover);
                        }}
                        onImportVisualDocument={(vDoc) => {
                          setOpenedToolPage(null);
                          setIsAppSidebarOpen(false);
                          handleImportVisualDocument(vDoc);
                        }}
                        onOpenAdministrativeBinder={() => setIsAdministrativeBinderOpen(true)}
                      />
                    )}

                    {openedToolPage === "ocr" && (
                      <OcrPanel 
                        onInsertText={(txt) => {
                          setOpenedToolPage(null);
                          setIsAppSidebarOpen(false);
                          handleInsertTextAtCursor(txt);
                        }} 
                        onSetTitle={handleUpdateTitle}
                      />
                    )}

                    {openedToolPage === "handwriting" && (
                      <HandwritingPanel 
                        onInsertText={(txt) => {
                          setOpenedToolPage(null);
                          setIsAppSidebarOpen(false);
                          handleInsertTextAtCursor(txt);
                        }} 
                      />
                    )}

                    {openedToolPage === "assistant" && (
                      <AIAssistantPanel 
                        documentContent={activeDocHtml} 
                        onReplaceContent={(txt) => {
                          setOpenedToolPage(null);
                          setIsAppSidebarOpen(false);
                          handleReplaceContent(txt);
                        }}
                        onInsertContent={(txt) => {
                          setOpenedToolPage(null);
                          setIsAppSidebarOpen(false);
                          handleInsertTextAtCursor(txt);
                        }}
                        onCreateNewDocument={(title, content, cpp, cover) => {
                          setOpenedToolPage(null);
                          setIsAppSidebarOpen(false);
                          handleCreateNewDocumentFromImport(title, content, cpp, cover);
                        }}
                        onBack={() => setOpenedToolPage(null)}
                      />
                    )}

                    {openedToolPage === "summary" && (
                      <SummaryPanel 
                        documentContent={activeDocHtml} 
                        onInsertContent={(txt) => {
                          setOpenedToolPage(null);
                          setIsAppSidebarOpen(false);
                          handleInsertTextAtCursor(txt);
                        }}
                      />
                    )}

                    {openedToolPage === "table" && (
                      <TableExtractorPanel 
                        documentContent={activeDocHtml} 
                        onInsertContent={(txt) => {
                          setOpenedToolPage(null);
                          setIsAppSidebarOpen(false);
                          handleInsertTextAtCursor(txt);
                        }}
                      />
                    )}

                    {openedToolPage === "visuals" && activeDoc && (
                      <VisualPanel 
                        document={activeDoc}
                        onUpdateStyle={handleUpdateStyle}
                        onUpdateDocument={handleUpdateDocument}
                        onExport={(fmt) => {
                          window.dispatchEvent(new CustomEvent("trigger-doc-export", { detail: { format: fmt } }));
                        }}
                      />
                    )}

                    {openedToolPage === "layers" && activeDoc && (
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

                    {openedToolPage === "templates" && (
                      <TemplatesPanel 
                        onInsertTemplate={(tpl) => {
                          setOpenedToolPage(null);
                          setIsAppSidebarOpen(false);
                          setMobileActiveView("document");
                          handleReplaceContent(tpl);
                        }}
                        onCreateNewDocumentFromTemplate={async (payload) => {
                          const newDoc = createNewBlankDocument(
                            payload.title || t("documents.newDocument"),
                            false,
                            payload.visualWidth || 794,
                            payload.visualHeight || 1122
                          );
                          newDoc.content = payload.content;
                          if (payload.pageDimensions) {
                            newDoc.pageDimensions = payload.pageDimensions;
                          }
                          newDoc.styleSettings = {
                            ...newDoc.styleSettings,
                            margins: "narrow",
                            marginTop: 0,
                            marginBottom: 0,
                            marginLeft: 0,
                            marginRight: 0,
                            visualWidth: payload.visualWidth || 794,
                            visualHeight: payload.visualHeight || 1122,
                          };
                          await handleSaveDoc(newDoc);
                          setActiveDocId(newDoc.id);
                          setOpenedToolPage(null);
                          setIsAppSidebarOpen(false);
                          setMobileActiveView("document");
                          setViewMode("editor");
                        }}
                        onApplyTemplateToCurrentDoc={async (payload) => {
                          if (!activeDoc) return;
                          const updatedDoc: SmartDocument = {
                            ...activeDoc,
                            title: payload.title || activeDoc.title,
                            content: payload.content,
                            pageDimensions: payload.pageDimensions || activeDoc.pageDimensions,
                            styleSettings: {
                              ...activeDoc.styleSettings,
                              margins: "narrow",
                              marginTop: 0,
                              marginBottom: 0,
                              marginLeft: 0,
                              marginRight: 0,
                              visualWidth: payload.visualWidth || activeDoc.styleSettings?.visualWidth || 794,
                              visualHeight: payload.visualHeight || activeDoc.styleSettings?.visualHeight || 1122,
                            },
                            updatedAt: new Date().toISOString(),
                          };
                          await handleSaveDoc(updatedDoc);
                          setOpenedToolPage(null);
                          setIsAppSidebarOpen(false);
                          setMobileActiveView("document");
                          setViewMode("editor");
                        }}
                        onLaunchMailMerge={(payload, templateMeta) => {
                          setMailMergeInitialTemplate({
                            payload,
                            templateId: templateMeta?.templateId,
                            templateName: templateMeta?.templateName,
                            preservePayload: templateMeta?.preservePayload,
                          });
                          setOpenedToolPage("mail_merge");
                          setActiveTab("mail_merge");
                        }}
                      />
                    )}

                    {openedToolPage === "mail_merge" && (
                      <MailMergePanel
                        documents={documents}
                        activeDoc={activeDoc}
                        currentUser={currentUser}
                        initialTemplate={mailMergeInitialTemplate}
                        onClearInitialTemplate={() => setMailMergeInitialTemplate(null)}
                        onOpenSimplifySign={() => {
                          setActiveTab("signature");
                          setOpenedToolPage("signature");
                        }}
                        onOpenMergedInEditor={async (payload) => {
                          const newDoc = createNewBlankDocument(
                            payload.title || t("documents.newDocument"),
                            false,
                            payload.visualWidth || 1122,
                            payload.visualHeight || 794
                          );
                          newDoc.content = payload.content;
                          if (payload.pageDimensions) {
                            newDoc.pageDimensions = payload.pageDimensions;
                          }
                          newDoc.styleSettings = {
                            ...newDoc.styleSettings,
                            margins: "narrow",
                            marginTop: 0,
                            marginBottom: 0,
                            marginLeft: 0,
                            marginRight: 0,
                            visualWidth: payload.visualWidth || 1122,
                            visualHeight: payload.visualHeight || 794,
                          };
                          await handleSaveDoc(newDoc);
                          setActiveDocId(newDoc.id);
                          setOpenedToolPage(null);
                          setIsAppSidebarOpen(false);
                          setMobileActiveView("document");
                          setViewMode("editor");
                        }}
                      />
                    )}

                    {openedToolPage === "smart_template" && (
                      <SmartTemplate
                        content={activeDocHtml}
                        onApplyTemplate={(tpl) => {
                          setOpenedToolPage(null);
                          setIsAppSidebarOpen(false);
                          handleReplaceContent(tpl);
                        }}
                      />
                    )}

                    {openedToolPage === "variables" && (
                      <VariablesPanel 
                        documentContent={activeDocHtml} 
                        onUpdateContent={handleUpdateContent} 
                      />
                    )}

                    {openedToolPage === "industrial" && activeDoc && (
                      <IndustrialEntryPanel 
                        document={activeDoc} 
                        onChangeDocument={handleUpdateDocument}
                        activePageIndex={activePageIndex}
                      />
                    )}

                    {openedToolPage === "excel" && (
                      <ExcelAssistantPanel />
                    )}

                    {openedToolPage === "signature" && (
                      <SignaturePanel 
                        onSelectSignatureForStamping={(sigId) => {
                          if (activeStampImage === sigId) {
                            setActiveStampImage(null);
                            setTimeout(() => setActiveStampImage(sigId), 10);
                          } else {
                            setActiveStampImage(sigId);
                          }
                          setOpenedToolPage(null);
                          setIsAppSidebarOpen(false);
                          setMobileActiveView("document");
                        }} 
                        activeSignatureId={activeStampImage}
                        currentUser={currentUser}
                        onUpdateUser={setCurrentUser}
                        activeDocument={activeDoc || undefined}
                        onUpdateSignatures={handleUpdateSignatures}
                      />
                    )}

                    {openedToolPage === "moneroo" && (
                      <MonerooPanel 
                        currentPlan={plan} 
                        onUpgradeSuccess={handleUpgradePlan}
                      />
                    )}

                    {openedToolPage === "drive" && (
                      <DrivePanel 
                        onInsertContent={(txt) => {
                          setOpenedToolPage(null);
                          setIsAppSidebarOpen(false);
                          handleInsertTextAtCursor(txt);
                        }} 
                        onSetTitle={handleUpdateTitle}
                      />
                    )}

                    {openedToolPage === "optimizer" && (
                      <OptimizerPanel 
                        onRefreshDocs={async () => {
                          const saved = await getSavedDocuments();
                          if (saved.length > 0) {
                            setDocuments(saved);
                          }
                        }}
                      />
                    )}

                    {openedToolPage === "seo" && (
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

                    {openedToolPage === "admin" && canOpenAdminConsole && (
                      <AdminPanel adminAccess={adminAccess} />
                    )}

                    {openedToolPage === "profile" && (
                      <UserProfile 
                        user={currentUser} 
                        onUpdateSuccess={(updated) => setCurrentUser(updated)} 
                        onLogout={async () => {
                          await authService.logout();
                          clearSyncMemoryCache();
                          syncSocketUserRoom(null);
                          setDocuments([]);
                          setActiveDocId(null);
                          setLocalCachedDocuments([]);
                          setCurrentUser(null);
                        }} 
                        onOpenPricing={() => setShowPricing(true)}
                        onOpenTranslationHistoryItem={(historyId, targetLang) => {
                          setSelectedTranslationHistoryItem({ id: historyId, targetLang });
                          setActiveTab("translator");
                          setOpenedToolPage("translator");
                          setMobileActiveView("tools");
                          setIsAppSidebarOpen(true);
                        }}
                      />
                    )}
                  </div>
                </div>
              </div>
            ) : !isFullscreen && (isAppSidebarOpen || mobileActiveView === "tools") ? (
              /* ====================================================================
                  CASE 2: DEDICATED TOOLS HUB PAGE (CATALOGUE DES OUTILS)
                  No tool interface is rendered underneath the buttons here!
                 ==================================================================== */
              <div className="flex-1 w-full h-full flex flex-col bg-[#F4F7FE] dark:bg-slate-950 overflow-hidden z-20">
                {/* Single Non-Overlapping Scrollable Header for the Tools Catalogue Page */}
                <header className="h-16 bg-white dark:bg-slate-900 border-b border-slate-200/90 dark:border-slate-800 px-3 sm:px-6 flex items-center justify-between gap-3 shrink-0 shadow-2xs overflow-x-auto scrollbar-none">
                  {/* Left: Back button */}
                  <div className="flex items-center gap-2.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setMobileActiveView("document");
                        setIsAppSidebarOpen(false);
                      }}
                      className="px-3.5 py-2 h-9 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-900 hover:text-white hover:border-slate-900 text-slate-800 dark:text-slate-100 text-xs font-bold inline-flex items-center gap-1.5 transition-all cursor-pointer shrink-0 shadow-2xs"
                      title={t("shell.backToDocEditorTitle")}
                    >
                      <ChevronLeft size={15} />
                      <span>{t("common.back")}</span>
                    </button>
                  </div>

                  {/* Right: Well-spaced action buttons, moved utility/admin buttons, login & language selector */}
                  <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setIsAppSidebarOpen(false);
                        setViewMode("documentsList");
                        setMobileActiveView("document");
                      }}
                      className="px-3.5 py-2 h-9 bg-white dark:bg-slate-800 hover:bg-slate-900 text-slate-800 dark:text-slate-100 hover:text-white border border-slate-300 dark:border-slate-700 rounded-xl shadow-2xs transition-all inline-flex items-center gap-1.5 text-xs font-bold cursor-pointer shrink-0"
                      title={t("shell.openAllDocsListTitle")}
                    >
                      <FolderOpen size={14} />
                      <span className="whitespace-nowrap">{t("documents.myDocuments")}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setMobileActiveView("document");
                        setIsAppSidebarOpen(false);
                      }}
                      className="px-3.5 py-2 h-9 text-xs font-bold rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-900 hover:text-white transition-all inline-flex items-center gap-1.5 cursor-pointer shrink-0 shadow-2xs"
                      title={t("shell.goToLayoutTitle")}
                    >
                      <FileText size={14} />
                      <span className="whitespace-nowrap">{t("editor.formatting")}</span>
                    </button>

                    {/* Moved from Tools grid to Tools Header per user request: Effacer (optimizer) */}
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab("optimizer");
                        setOpenedToolPage("optimizer");
                      }}
                      className="px-3.5 py-2 h-9 text-xs font-bold rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-900 hover:text-white transition-all inline-flex items-center gap-1.5 cursor-pointer shrink-0 shadow-2xs"
                      title={t("shell.cleanOptimizeTitle")}
                    >
                      <Trash2 size={14} />
                      <span className="whitespace-nowrap">{t("common.clear")}</span>
                    </button>

                    {/* Moved from Tools grid to Tools Header per user request: Tarifs & Plans (moneroo) */}
                    <button
                      type="button"
                      onClick={() => setShowPricing(true)}
                      className="px-3.5 py-2 h-9 text-xs font-bold rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-900 hover:text-white transition-all inline-flex items-center gap-1.5 cursor-pointer shrink-0 shadow-2xs"
                      title={t("shell.viewPricingTitle")}
                    >
                      <CreditCard size={14} />
                      <span className="whitespace-nowrap">{t("nav.pricing")}</span>
                    </button>

                    {/* Admin-only tools moved to Tools Header: Optimiseur SEO (Primary Admin) & Administration (Primary Admin + Active Admin Collaborators) */}
                    {canOpenAdminConsole && (
                      <>
                        {isPrimaryAdmin && (
                          <button
                            type="button"
                            onClick={() => {
                              setActiveTab("seo");
                              setOpenedToolPage("seo");
                            }}
                            className="px-3.5 py-2 h-9 text-xs font-bold rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-900 hover:text-white transition-all inline-flex items-center gap-1.5 cursor-pointer shrink-0 shadow-2xs"
                            title={t("shell.seoOptimizerTitle")}
                          >
                            <Globe size={14} />
                            <span className="whitespace-nowrap">{t("shell.seoShort")}</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => {
                            setActiveTab("admin");
                            setOpenedToolPage("admin");
                          }}
                          className="px-3.5 py-2 h-9 text-xs font-bold rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-900 hover:text-white transition-all inline-flex items-center gap-1.5 cursor-pointer shrink-0 shadow-2xs"
                          title={t("shell.adminTitle")}
                        >
                          <Lock size={14} />
                          <span className="whitespace-nowrap">{t("nav.admin")}</span>
                        </button>
                      </>
                    )}

                    {/* Login / Mon Compte button */}
                    {isOfflineGuest ? (
                      <button
                        type="button"
                        onClick={() => {
                          setAuthInitialMode("login");
                          setCurrentUser(null);
                          setShowLandingPage(false);
                        }}
                        className="px-3.5 py-2 h-9 rounded-xl shadow-2xs hover:shadow-md transition-all border border-blue-600 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                        title={t("shell.loginWithSimplify")}
                      >
                        <KeyRound size={14} className="text-white" />
                        <span className="whitespace-nowrap">{t("nav.login")}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setIsAccountModalOpen(true)}
                        className="px-3 py-2 h-9 rounded-xl shadow-2xs hover:shadow-md transition-all border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:border-blue-500 text-xs font-bold inline-flex items-center gap-2 cursor-pointer shrink-0"
                        title={t("shell.myAccountTitle")}
                      >
                        <span className="w-5 h-5 bg-gradient-to-tr from-blue-600 to-indigo-600 text-white rounded-full flex items-center justify-center text-[10px] font-black shrink-0">
                          {String(currentUser?.email || "U").substring(0, 1).toUpperCase()}
                        </span>
                        <span className="max-w-[110px] truncate">
                          {currentUser?.email ? currentUser.email.split("@")[0] : t("shell.myAccountShort")}
                        </span>
                        <span className="inline-block w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                      </button>
                    )}

                    {/* Language Selector */}
                    <div className="shrink-0">
                      <LanguageSelector variant="compact" />
                    </div>

                    {/* PWA Install Button */}
                    <div className="shrink-0">
                      <PWAInstallButton />
                    </div>
                  </div>
                </header>

                {/* Redesigned Modern Tools Hub Body */}
                <div className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
                  <ToolsHubSection
                    plan={plan}
                    isAdmin={canOpenAdminConsole}
                    onSelectTool={(toolId) => {
                      setClickedTab(toolId);
                      if (toolId === "marketplace") {
                        window.history.pushState({}, "", "/emplois");
                        setMarketplaceRoute({ active: true });
                        return;
                      }
                      if (toolId === "moneroo") {
                        setShowPricing(true);
                        return;
                      }
                      const isLocked =
                        plan === "free" &&
                        currentUser?.role !== "admin" &&
                        ["assistant", "summary"].includes(toolId);
                      if (isLocked) {
                        setShowPricing(true);
                        return;
                      }
                      setActiveTab(toolId as SaisieTab);
                      setOpenedToolPage(toolId as SaisieTab);
                    }}
                  />
                </div>
              </div>
            ) : (
              /* ====================================================================
                  CASE 3: DOCUMENT EDITOR VIEW (FULL WORKSPACE)
                 ==================================================================== */
              <div className="flex-1 h-full min-h-0 bg-slate-50 flex flex-col overflow-hidden">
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
                      onOpenSimplifySign={() => {
                        setActiveTab("signature");
                        setOpenedToolPage("signature");
                        setMobileActiveView("tools");
                      }}
                      onSendToMailMerge={(editorDoc) => {
                        const extracted = extractFirstPageFromDoc(editorDoc);
                        const pageDim = editorDoc.pageDimensions?.[0] || {
                          width: extracted.widthPx,
                          height: extracted.heightPx,
                        };
                        setMailMergeInitialTemplate({
                          payload: {
                            title: editorDoc.title || "Modèle personnalisé",
                            content: JSON.stringify([extracted.html]),
                            pageDimensions: [{ width: pageDim.width, height: pageDim.height }],
                            visualWidth: extracted.widthPx,
                            visualHeight: extracted.heightPx,
                          },
                          templateName: editorDoc.title || "Modèle personnalisé",
                          preservePayload: true,
                        });
                        setActiveTab("mail_merge");
                        setOpenedToolPage("mail_merge");
                        setMobileActiveView("tools");
                      }}
                      leftToolbarControls={leftToolbarControls}
                      rightToolbarControls={profileBtn}
                    />
                  </ErrorBoundary>
                ) : (
                  <div className="flex-1 flex flex-col bg-slate-100">
                    <div className="flex h-14 bg-white border-b border-slate-200 items-center justify-between gap-2 px-4 shrink-0 shadow-sm z-30 overflow-x-auto scrollbar-none">
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setOpenedToolPage(null);
                            setMobileActiveView("tools");
                            setIsFullscreen(false);
                            setIsAppSidebarOpen(true);
                          }}
                          className="px-3 h-9 text-xs font-bold uppercase tracking-wider rounded-lg border border-black/20 bg-white text-black hover:bg-black hover:text-white transition-all flex items-center space-x-1.5 cursor-pointer shrink-0"
                        >
                          <Sparkles size={13} />
                          <span className="whitespace-nowrap">{t("common.tools")}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setIsAppSidebarOpen(false);
                            setViewMode("documentsList");
                            setMobileActiveView("document");
                          }}
                          className="px-3 h-9 bg-white hover:bg-black text-black hover:text-white border border-black/20 rounded-lg shadow-[0_1px_3px_rgba(0,0,0,0.08)] transition-all flex items-center space-x-1.5 text-xs font-bold uppercase tracking-wider cursor-pointer shrink-0 group"
                          title={t("shell.openAllDocsListTitle")}
                        >
                          <FolderOpen size={14} className="text-black group-hover:text-white transition-colors" />
                          <span className="whitespace-nowrap">{t("documents.myDocuments")}</span>
                        </button>
                        {newDocBtn}
                      </div>
                    </div>
                    <div className="flex-1 flex items-center justify-center text-slate-400 text-xs uppercase tracking-wider font-mono">
                      {t("shell.selectOrCreateDocFirst")}
                    </div>
                  </div>
                )}
              </div>
            )}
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
            title={activeDoc?.title || t("shell.documentShort")}
            docId={activeDocId}
          />
        )}

        {showPricing && (
          <PricingModal
            initialTab={pricingInitialTab}
            onClose={() => setShowPricing(false)}
          />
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
                  {t("shell.accountSessionTitle")}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsAccountModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                title={t("common.close")}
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
                    {currentUser?.email || t("shell.userDefault")}
                  </p>
                  <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                      currentUser?.role === "admin" 
                        ? "bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300" 
                        : "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300"
                    }`}>
                      {currentUser?.role === "admin" ? t("shell.roleAdmin") : t("shell.roleUser")}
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
                    setOpenedToolPage("profile");
                    setIsAppSidebarOpen(true);
                    setMobileActiveView("tools");
                    if (viewMode !== "editor" && viewMode !== "flipbook") setViewMode("editor");
                  }}
                  className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors border border-transparent hover:border-slate-200 dark:hover:border-slate-700 cursor-pointer text-left"
                >
                  <span className="flex items-center gap-2.5">
                    <Sliders size={15} className="text-blue-600 shrink-0" />
                    <span>{t("shell.profileSettingsHistory")}</span>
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
                    <span>{t("shell.plansAndQuota", { plan })}</span>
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
                    clearSyncMemoryCache();
                    syncSocketUserRoom(null);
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
                  <span>{t("shell.signOutFull")}</span>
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
                  <span>{t("shell.switchAccount")}</span>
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
            <h2 className="text-2xl font-black text-slate-800 mb-2">{t("shell.paymentSuccessTitle")}</h2>
            <p className="text-slate-600 mb-8">
              {t("shell.paymentSuccessBodyPrefix")} <strong className="text-slate-900">{paymentSuccessMessage}</strong>. {t("shell.paymentSuccessBodySuffix")}
            </p>
            <button 
              onClick={() => setPaymentSuccessMessage(null)}
              className="w-full py-3 px-4 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl transition-colors shadow-md shadow-indigo-200"
            >
              {t("shell.startUsingNow")}
            </button>
          </div>
        </div>
      )}

      {/* PDF Visual Import Progress Overlay */}
      <ImportLoaderModal
        isOpen={isConvertingVisualPdf}
        title={t("shell.pdfProcessingTitle")}
        progressMessage={visualPdfProgressMsg || t("shell.pdfProcessingDefaultMsg")}
        subMessage={t("shell.pdfProcessingSubMsg")}
      />


      {canOpenAdminConsole && <AdminStepUpModal />}
      <OfflineIndicator />
    </div>
  );
}

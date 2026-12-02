import React, { useState, useEffect, useRef } from "react";
import { 
  Users, 
  BarChart3, 
  CreditCard, 
  UserPlus, 
  Plus, 
  Trash2, 
  Edit, 
  Check, 
  Activity, 
  TrendingUp, 
  FileText, 
  Lock, 
  ShieldCheck, 
  DollarSign, 
  RefreshCw, 
  X, 
  Search, 
  AlertCircle,
  Sparkles,
  Upload,
  Image as ImageIcon,
  Megaphone,
  Radio,
  Eye,
  Layers,
  Sliders,
  CheckCircle2,
  Zap,
  Play,
  ArrowRight,
  ExternalLink,
  Copy,
  Globe,
  Share2,
  MessageSquare,
  Phone,
  Mail,
  Building2,
  CheckCircle
} from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  getRoleLabel,
  getShortPlanName,
  getPlanName,
  getPlanFeatureLabel,
  getStatusLabel,
  formatCurrency
} from "../i18n";
import { authService, requestSessionReauth } from "../lib/authService";
import { socket } from "../lib/socketClient";
import { getAdConfig, saveAdConfig, defaultAdItems, defaultAdConfig } from '../lib/adConfigService';
import { AdConfiguration, AdvertisementItem, AdDisplayStyle } from '../types';
import AdBanner from "./AdBanner";
import { ShareModal } from "./ShareModal";
import { AdminAiModelsTab } from "./AdminAiModelsTab";
import { AdminCollaboratorsTab, type AdminAccessInfo } from "./AdminCollaboratorsTab";
import AdminReconciliationTab from "./AdminReconciliationTab";
import AdminMarginsTab from "./AdminMarginsTab";
import AdminGuardrailsTab from "./AdminGuardrailsTab";
import AdminReadinessTab from "./AdminReadinessTab";
import AdminSecurityTab from "./AdminSecurityTab";
import { adminFetchWithStepUp, registerNavigateToSecurityTab } from "../lib/adminStepUp";

interface UserRecord {
  id: string;
  email: string;
  role: string;
  plan: string;
  created_at: string;
  createdAt?: string;
}

interface SubscriptionPlan {
  id: string;
  name: string;
  price: number;
  period: string;
  features: string[];
}

interface AnalyticsData {
  summary: {
    totalUsers: number;
    thisMonthUsers?: number;
    totalDocuments: number;
    thisMonthDocuments?: number;
    mrr: number;
    activeSubscribers: number;
    aiSuccessRate: number;
    totalAiCalls?: number;
  };
  documentActivity: { date: string; documents: number; aiCalls: number }[];
  plansDistribution: { name: string; value: number; count?: number }[];
}

const emptyAnalytics: AnalyticsData = {
  summary: {
    totalUsers: 0,
    thisMonthUsers: 0,
    totalDocuments: 0,
    thisMonthDocuments: 0,
    mrr: 0,
    activeSubscribers: 0,
    aiSuccessRate: 100,
    totalAiCalls: 0
  },
  documentActivity: [],
  plansDistribution: [
    { name: "Gratuit", value: 0, count: 0 },
    { name: "Pro", value: 0, count: 0 },
    { name: "Business", value: 0, count: 0 }
  ]
};

interface AdminPanelProps {
  adminAccess?: AdminAccessInfo | null;
}

type AdminSubTab =
  | "analytics"
  | "users"
  | "plans"
  | "ads"
  | "marketplace"
  | "ai_models"
  | "reconciliation"
  | "margins"
  | "guardrails"
  | "readiness"
  | "collaborators"
  | "security";

export default function AdminPanel({ adminAccess }: AdminPanelProps) {
  const { t, i18n } = useTranslation();
  const isPrimaryAdmin = adminAccess ? adminAccess.isPrimaryAdmin : true;
  const collaboratorPermSet = new Set(adminAccess?.permissions || []);
  const hasAdminPerm = (perm: string) => isPrimaryAdmin || collaboratorPermSet.has(perm);

  const canTabAnalytics = hasAdminPerm("analytics.read");
  const canTabUsers = hasAdminPerm("users.read") || hasAdminPerm("users.manage");
  const canTabPlans =
    hasAdminPerm("plans.manage") ||
    hasAdminPerm("subscriptions.read") ||
    hasAdminPerm("subscriptions.manage");
  const canTabAds = hasAdminPerm("ads.manage");
  const canTabMarketplace =
    hasAdminPerm("content.moderate") || hasAdminPerm("support.manage");
  const canTabAiModels = isPrimaryAdmin;
  const canTabCollaborators = isPrimaryAdmin;

  const [activeSubTab, setActiveSubTab] = useState<AdminSubTab>("analytics");
  const [copiedMarketplaceUrl, setCopiedMarketplaceUrl] = useState(false);
  const [isShareMarketplaceOpen, setIsShareMarketplaceOpen] = useState(false);
  const [usersList, setUsersList] = useState<UserRecord[]>([]);
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null);
  const [guardrailAlertSummary, setGuardrailAlertSummary] = useState<{
    openAlertsCount: number;
    criticalOpenCount: number;
    suspendedCount: number;
  } | null>(null);

  const handleCopyMarketplaceUrl = () => {
    const url = `${window.location.origin}/emplois`;
    navigator.clipboard?.writeText(url);
    setCopiedMarketplaceUrl(true);
    setTimeout(() => setCopiedMarketplaceUrl(false), 2500);
  };
  
  // Ad settings
  const [adConfig, setAdConfig] = useState<AdConfiguration | null>(null);
  const [savingAd, setSavingAd] = useState(false);
  const [adSaveSuccess, setAdSaveSuccess] = useState<string | null>(null);
  const [showAddAdModal, setShowAddAdModal] = useState(false);
  const [editingAdItem, setEditingAdItem] = useState<AdvertisementItem | null>(null);

  // Form states for creating/editing an announcement
  const [adItemTitle, setAdItemTitle] = useState("");
  const [adItemSubtitle, setAdItemSubtitle] = useState("");
  const [adItemLink, setAdItemLink] = useState("");
  const [adItemLinkText, setAdItemLinkText] = useState("Découvrir");
  const [adItemBadgeText, setAdItemBadgeText] = useState("PROMO");
  const [adItemBgColor, setAdItemBgColor] = useState("#0f172a");
  const [adItemTextColor, setAdItemTextColor] = useState("#ffffff");
  const [adItemAccentColor, setAdItemAccentColor] = useState("#f43f5e");
  const [adItemImageUrl, setAdItemImageUrl] = useState("");
  const [adItemIsActive, setAdItemIsActive] = useState(true);
  const adFileInputRef = useRef<HTMLInputElement>(null);
  
  // Loading & error states
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [loadingPlans, setLoadingPlans] = useState(false);
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // User Creation form states
  const [showAddUserModal, setShowAddUserModal] = useState(false);
  const [newUserEmail, setNewUserEmail] = useState("");
  const [newUserPassword, setNewUserPassword] = useState("");
  const [newUserRole, setNewUserRole] = useState("standard");
  const [newUserPlan, setNewUserPlan] = useState("Gratuit");
  const [creatingUser, setCreatingUser] = useState(false);
  const [createUserSuccess, setCreateUserSuccess] = useState<string | null>(null);

  // Plan Management states
  const [showAddPlanModal, setShowAddPlanModal] = useState(false);
  const [editingPlan, setEditingPlan] = useState<SubscriptionPlan | null>(null);
  const [planName, setPlanName] = useState("");
  const [planPrice, setPlanPrice] = useState(0);
  const [planPeriod, setPlanPeriod] = useState("mois");
  const [planFeatures, setPlanFeatures] = useState<string[]>([]);
  const [newFeatureText, setNewFeatureText] = useState("");
  const [savingPlan, setSavingPlan] = useState(false);

  // Filters
  const [userSearchTerm, setUserSearchTerm] = useState("");

  const [previewAttachment, setPreviewAttachment] = useState<{
    fileName?: string;
    label?: string;
    mimeType?: string;
    dataUrl: string;
  } | null>(null);
  const [requestVerifTargetUser, setRequestVerifTargetUser] = useState<UserRecord | null>(null);
  const [requestVerifOrgName, setRequestVerifOrgName] = useState("");
  const [requestVerifNotes, setRequestVerifNotes] = useState(
    "Merci de soumettre vos pièces justificatives (RCCM, IFU et pièce d'identité du représentant) pour activer la publication sur la Marketplace."
  );
  const [sendingVerifRequest, setSendingVerifRequest] = useState(false);
  const [verifActionToast, setVerifActionToast] = useState<string | null>(null);

  const getHeaders = () => {
    const token = authService.getToken();
    return token
      ? {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        }
      : {
          "Content-Type": "application/json"
        };
  };

  const getFreshHeaders = async () => {
    const token = (await authService.getFreshToken()) || authService.getToken();
    if (!token) {
      throw new Error("Session expirée ou jeton d'authentification manquant. Veuillez vous reconnecter.");
    }
    return {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${token}`
    };
  };

  const fetchAnalytics = async () => {
    setLoadingAnalytics(true);
    try {
      const headers = await getFreshHeaders();
      const res = await fetch("/api/admin/analytics", { headers, cache: "no-store" });
      if (!res.ok) throw new Error("Impossible de charger les données d'analyse.");
      const data = await res.json();
      if (data && data.summary && Array.isArray(data.documentActivity)) {
        setAnalytics(data);
      } else {
        setAnalytics(emptyAnalytics);
      }
    } catch (err: any) {
      console.warn("Analytics error:", err);
      setAnalytics((prev) => prev || emptyAnalytics);
    } finally {
      setLoadingAnalytics(false);
    }
  };

  const fetchUsers = async (search?: string) => {
    setLoadingUsers(true);
    try {
      const headers = await getFreshHeaders();
      const params = new URLSearchParams({ limit: "100" });
      if (search && search.trim()) {
        params.set("search", search.trim());
      }
      const res = await fetch(`/api/admin/users?${params.toString()}`, { headers, cache: "no-store" });
      if (!res.ok) throw new Error("Impossible de charger la liste des utilisateurs.");
      const data = await res.json();
      const rawUsers = Array.isArray(data)
        ? data
        : Array.isArray(data?.users)
        ? data.users
        : [];
      const normalizedUsers: UserRecord[] = rawUsers.map((u: any) => ({
        ...u,
        id: String(u.id),
        plan: u.plan || "Gratuit",
        created_at: u.created_at || u.createdAt || new Date().toISOString(),
      }));
      setUsersList(normalizedUsers);
    } catch (err: any) {
      console.warn("Users fetch error:", err);
      setUsersList([]);
    } finally {
      setLoadingUsers(false);
    }
  };

  useEffect(() => {
    if (activeSubTab !== "users") return;
    if (!userSearchTerm.trim()) {
      void fetchUsers();
      return;
    }
    const t = setTimeout(() => {
      void fetchUsers(userSearchTerm);
    }, 220);
    return () => clearTimeout(t);
  }, [userSearchTerm, activeSubTab]);

  const handleRequestUserVerification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requestVerifTargetUser) return;
    setSendingVerifRequest(true);
    setError(null);
    try {
      const headers = await getFreshHeaders();
      const res = await fetch(`/api/admin/users/${encodeURIComponent(requestVerifTargetUser.id)}/request-verification`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          notes: requestVerifNotes.trim() || undefined,
          organizationName: requestVerifOrgName.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data?.error || "Impossible d'envoyer la demande de vérification.");
      }
      setVerifActionToast(`Demande de vérification envoyée à ${requestVerifTargetUser.email}.`);
      setRequestVerifTargetUser(null);
      setRequestVerifOrgName("");
      void fetchVerificationRequests();
      setTimeout(() => setVerifActionToast(null), 5000);
    } catch (err: any) {
      setError(err?.message || "Erreur lors de l'envoi de la demande.");
    } finally {
      setSendingVerifRequest(false);
    }
  };

  const fetchPlans = async () => {
    setLoadingPlans(true);
    try {
      const res = await fetch("/api/admin/plans", { cache: "no-store" });
      if (!res.ok) throw new Error("Impossible de charger les forfaits d'abonnement.");
      const data = await res.json();
      setPlans(Array.isArray(data) ? data : []);
    } catch (err: any) {
      console.warn("Plans fetch error:", err);
    } finally {
      setLoadingPlans(false);
    }
  };

  // WhatsApp Official Contact Settings for Organization Verification
  const [whatsappPhone, setWhatsappPhone] = useState("+2290166336546");
  const [whatsappFormatted, setWhatsappFormatted] = useState("+229 01 66 33 65 46");
  const [whatsappMessage, setWhatsappMessage] = useState(
    "Bonjour l'équipe Simplify. Je souhaite faire vérifier mon organisation afin d'obtenir l'autorisation de publier des offres d'emploi et des opportunités sur votre Marketplace. Pourriez-vous m'indiquer la procédure à suivre ?"
  );
  const [loadingWhatsApp, setLoadingWhatsApp] = useState(false);
  const [savingWhatsApp, setSavingWhatsApp] = useState(false);
  const [whatsappSaveSuccess, setWhatsappSaveSuccess] = useState<string | null>(null);
  const [whatsappSaveError, setWhatsappSaveError] = useState<string | null>(null);

  // Organization Verification Requests (Dossiers)
  const [verificationRequests, setVerificationRequests] = useState<any[]>([]);
  const [loadingVerificationRequests, setLoadingVerificationRequests] = useState(false);
  const [verificationFilter, setVerificationFilter] = useState<'all' | 'pending' | 'documents_requested' | 'approved' | 'rejected' | 'suspended'>('all');
  const [selectedDossier, setSelectedDossier] = useState<any | null>(null);
  const [updatingDossierId, setUpdatingDossierId] = useState<string | null>(null);
  const [adminDossierNotes, setAdminDossierNotes] = useState<string>('');

  // Admin Configuration of Required Verification Documents (Pièces à joindre)
  const [verificationDocsConfig, setVerificationDocsConfig] = useState<
    Array<{
      id: string;
      name: string;
      description: string;
      required: boolean;
      allowedFormats: string[];
      maxSizeMb: number;
    }>
  >([
    {
      id: 'doc_rccm',
      name: 'Extrait du Registre de Commerce (RCCM)',
      description: "Copie officielle du RCCM ou récépissé d'immatriculation de l'entreprise",
      required: true,
      allowedFormats: ['pdf', 'jpg', 'jpeg', 'png', 'doc', 'docx'],
      maxSizeMb: 10,
    },
    {
      id: 'doc_ifu',
      name: "Attestation d'Identifiant Fiscal Unique (IFU)",
      description: 'Attestation fiscale IFU délivrée par la Direction Générale des Impôts',
      required: true,
      allowedFormats: ['pdf', 'jpg', 'jpeg', 'png', 'doc', 'docx'],
      maxSizeMb: 10,
    },
    {
      id: 'doc_id_rep',
      name: "Pièce d'identité du représentant légal (CIP / CNI / Passeport)",
      description: "Pièce d'identité en cours de validité du représentant de l'organisation",
      required: true,
      allowedFormats: ['pdf', 'jpg', 'jpeg', 'png', 'doc', 'docx'],
      maxSizeMb: 10,
    },
  ]);
  const [newVerifDocName, setNewVerifDocName] = useState('');
  const [newVerifDocDesc, setNewVerifDocDesc] = useState('');
  const [newVerifDocRequired, setNewVerifDocRequired] = useState(true);
  const [savingVerifDocs, setSavingVerifDocs] = useState(false);
  const [verifDocsMessage, setVerifDocsMessage] = useState<string | null>(null);

  // Marketplace Offers Moderation Queue
  const [adminMarketplaceListings, setAdminMarketplaceListings] = useState<any[]>([]);
  const [loadingAdminListings, setLoadingAdminListings] = useState(false);
  const [moderatingListingId, setModeratingListingId] = useState<string | null>(null);

  const fetchWhatsAppSettings = async () => {
    setLoadingWhatsApp(true);
    try {
      const res = await fetch("/api/settings/whatsapp-verification", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        if (data?.settings) {
          if (data.settings.phoneNumber) setWhatsappPhone(data.settings.phoneNumber);
          if (data.settings.formattedPhone) setWhatsappFormatted(data.settings.formattedPhone);
          if (data.settings.prefilledMessage) setWhatsappMessage(data.settings.prefilledMessage);
        }
      }
    } catch (e) {
      console.warn("Could not fetch WhatsApp settings:", e);
    } finally {
      setLoadingWhatsApp(false);
    }
  };

  const handleSaveWhatsAppSettings = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setSavingWhatsApp(true);
    setWhatsappSaveSuccess(null);
    setWhatsappSaveError(null);
    try {
      const headers = await getFreshHeaders();
      const res = await fetch("/api/settings/whatsapp-verification", {
        method: "PUT",
        headers,
        body: JSON.stringify({
          phoneNumber: whatsappPhone.trim(),
          formattedPhone: whatsappFormatted.trim(),
          prefilledMessage: whatsappMessage.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data?.error || "Erreur lors de l'enregistrement.");
      }
      setWhatsappSaveSuccess("Configuration WhatsApp enregistrée avec succès.");
      if (data.settings) {
        setWhatsappPhone(data.settings.phoneNumber);
        setWhatsappFormatted(data.settings.formattedPhone);
        setWhatsappMessage(data.settings.prefilledMessage);
      }
      setTimeout(() => setWhatsappSaveSuccess(null), 3500);
    } catch (err: any) {
      setWhatsappSaveError(err.message || "Erreur de sauvegarde.");
    } finally {
      setSavingWhatsApp(false);
    }
  };

  const fetchVerificationRequests = async (statusFilter = verificationFilter) => {
    setLoadingVerificationRequests(true);
    try {
      const url = statusFilter !== 'all' 
        ? `/api/admin/verification-requests?status=${statusFilter}` 
        : `/api/admin/verification-requests`;
      const headers = await getFreshHeaders();
      const res = await fetch(url, { headers, cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setVerificationRequests(Array.isArray(data?.requests) ? data.requests : []);
      }
    } catch (e) {
      console.warn("Could not fetch verification requests:", e);
    } finally {
      setLoadingVerificationRequests(false);
    }
  };

  const handleUpdateDossierStatus = async (
    id: string,
    status: 'unverified' | 'pending' | 'documents_requested' | 'approved' | 'rejected' | 'suspended',
    notes?: string
  ) => {
    setUpdatingDossierId(id);
    try {
      const headers = await getFreshHeaders();
      const res = await fetch(`/api/admin/verification-requests/${id}/status`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ status, notes }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setVerificationRequests((prev) =>
          prev.map((item) => (item.id === id ? { ...item, status, adminNotes: notes || item.adminNotes } : item))
        );
        if (selectedDossier?.id === id) {
          setSelectedDossier((prev: any) => prev ? { ...prev, status, adminNotes: notes || prev.adminNotes } : null);
        }
      }
    } catch (e) {
      console.warn("Error updating dossier status:", e);
    } finally {
      setUpdatingDossierId(null);
    }
  };

  const fetchAdminMarketplaceListings = async () => {
    setLoadingAdminListings(true);
    try {
      const headers = await getFreshHeaders();
      const res = await fetch('/api/admin/marketplace/listings', { headers, cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setAdminMarketplaceListings(Array.isArray(data?.listings) ? data.listings : []);
      }
    } catch (e) {
      console.warn('Could not fetch admin marketplace listings:', e);
    } finally {
      setLoadingAdminListings(false);
    }
  };

  const handleModerateMarketplaceListing = async (
    listingId: string,
    moderationStatus: 'approved' | 'rejected' | 'pending'
  ) => {
    setModeratingListingId(listingId);
    try {
      const headers = await getFreshHeaders();
      const res = await fetch(`/api/admin/marketplace/listings/${listingId}/moderation`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ moderationStatus }),
      });
      if (res.ok) {
        await fetchAdminMarketplaceListings();
      }
    } catch (e) {
      console.warn('Error moderating listing:', e);
    } finally {
      setModeratingListingId(null);
    }
  };

  const fetchVerificationDocsConfig = async () => {
    try {
      const res = await fetch('/api/marketplace/verification-documents-config', { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        if (data?.success && Array.isArray(data.documents)) {
          setVerificationDocsConfig(data.documents);
        }
      }
    } catch (e) {
      console.warn('Could not fetch verification documents config:', e);
    }
  };

  const persistVerificationDocsConfig = async (
    nextList: Array<{
      id: string;
      name: string;
      description: string;
      required: boolean;
      allowedFormats: string[];
      maxSizeMb: number;
    }>
  ) => {
    setSavingVerifDocs(true);
    setVerifDocsMessage(null);
    try {
      const headers = await getFreshHeaders();
      const res = await fetch('/api/admin/verification-documents-config', {
        method: 'PUT',
        headers,
        body: JSON.stringify({ documents: nextList }),
      });
      const data = await res.json();
      if (res.ok && data?.success && Array.isArray(data.documents)) {
        setVerificationDocsConfig(data.documents);
        setVerifDocsMessage('Configuration des pièces à joindre enregistrée.');
        setTimeout(() => setVerifDocsMessage(null), 3000);
      }
    } catch (e) {
      console.warn('Error saving verification documents config:', e);
    } finally {
      setSavingVerifDocs(false);
    }
  };

  const handleAddVerificationDocConfig = async () => {
    if (!newVerifDocName.trim()) return;
    const newItem = {
      id: `vdoc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: newVerifDocName.trim(),
      description: newVerifDocDesc.trim() || "Document justificatif demandé pour la vérification de l'entreprise",
      required: newVerifDocRequired,
      allowedFormats: ['pdf', 'jpg', 'jpeg', 'png', 'doc', 'docx'],
      maxSizeMb: 10,
    };
    const nextList = [...verificationDocsConfig, newItem];
    setVerificationDocsConfig(nextList);
    setNewVerifDocName('');
    setNewVerifDocDesc('');
    setNewVerifDocRequired(true);
    await persistVerificationDocsConfig(nextList);
  };

  const handleRemoveVerificationDocConfig = async (docId: string) => {
    const nextList = verificationDocsConfig.filter((d) => d.id !== docId);
    setVerificationDocsConfig(nextList);
    await persistVerificationDocsConfig(nextList);
  };

  const handleToggleVerificationDocRequired = async (docId: string) => {
    const nextList = verificationDocsConfig.map((d) =>
      d.id === docId ? { ...d, required: !d.required } : d
    );
    setVerificationDocsConfig(nextList);
    await persistVerificationDocsConfig(nextList);
  };

  const handleTestWhatsAppLink = () => {
    const cleanDigits = whatsappPhone.replace(/[^0-9]/g, '');
    const url = `https://wa.me/${cleanDigits || '2290166336546'}?text=${encodeURIComponent(whatsappMessage)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  useEffect(() => {
    void authService.getFreshToken();
    const refreshTokenOnFocus = () => {
      void authService.getFreshToken();
    };
    window.addEventListener("focus", refreshTokenOnFocus);
    return () => window.removeEventListener("focus", refreshTokenOnFocus);
  }, []);

  useEffect(() => {
    const allowedTabs: AdminSubTab[] = [];
    if (canTabAnalytics) allowedTabs.push("analytics");
    if (canTabUsers) allowedTabs.push("users");
    if (canTabPlans) allowedTabs.push("plans");
    if (canTabAds) allowedTabs.push("ads");
    if (canTabMarketplace) allowedTabs.push("marketplace");
    if (canTabCollaborators) allowedTabs.push("collaborators");
    if (canTabAiModels) {
      allowedTabs.push("ai_models");
      allowedTabs.push("reconciliation");
      allowedTabs.push("margins");
      allowedTabs.push("guardrails");
      allowedTabs.push("readiness");
    }
    allowedTabs.push("security");
    if (allowedTabs.length > 0 && !allowedTabs.includes(activeSubTab)) {
      setActiveSubTab(allowedTabs[0]);
    }
  }, [
    activeSubTab,
    canTabAnalytics,
    canTabUsers,
    canTabPlans,
    canTabAds,
    canTabMarketplace,
    canTabCollaborators,
    canTabAiModels,
  ]);

  useEffect(() => {
    void authService.getFreshToken().finally(() => {
      if (canTabPlans) fetchPlans();
      if (canTabUsers) void fetchUsers();
      if (activeSubTab === "analytics" && canTabAnalytics) {
        fetchAnalytics();
      } else if (activeSubTab === "ads" && canTabAds) {
        getAdConfig().then(setAdConfig);
      } else if (activeSubTab === "marketplace" && canTabMarketplace) {
        fetchWhatsAppSettings();
        fetchVerificationDocsConfig();
        fetchVerificationRequests();
        fetchAdminMarketplaceListings();
      }
    });
  }, [activeSubTab, canTabPlans, canTabUsers, canTabAnalytics, canTabAds, canTabMarketplace]);

  useEffect(() => {
    if (!canTabAiModels) return;
    let cancelled = false;
    const loadGuardrailAlertSummary = async () => {
      try {
        const token = await authService.getFreshToken();
        const headers: Record<string, string> = {};
        if (token) headers.Authorization = `Bearer ${token}`;
        const res = await fetch("/api/monetization/guardrails", { headers });
        if (!res.ok) return;
        const data = await res.json();
        const ov = data?.overview || data;
        if (!cancelled && ov) {
          setGuardrailAlertSummary({
            openAlertsCount: Number(ov.openAlertsCount || 0),
            criticalOpenCount: Number(ov.criticalOpenCount || 0),
            suspendedCount: Number(ov.suspendedCount || 0),
          });
        }
      } catch {
        // Silent background check for admin alert banner
      }
    };
    void loadGuardrailAlertSummary();
    return () => {
      cancelled = true;
    };
  }, [canTabAiModels]);

  useEffect(() => {
    const handleVerificationSubmitted = () => {
      void fetchVerificationRequests();
    };
    const handleAdminSettingsChanged = (payload: any) => {
      const key = payload?.key;
      if (!key || key === "whatsapp_verification") void fetchWhatsAppSettings();
      if (!key || key === "verification_documents") void fetchVerificationDocsConfig();
      if (!key || key === "plans" || key === "subscription_plans") void fetchPlans();
      if (!key || key === "ads" || key === "ad_config") {
        getAdConfig().then(setAdConfig);
      }
    };
    const handleMarketplaceUpdated = () => {
      void fetchAdminMarketplaceListings();
    };
    socket.on("verification-request-submitted", handleVerificationSubmitted);
    socket.on("verification-status-updated", handleVerificationSubmitted);
    socket.on("admin-settings-updated", handleAdminSettingsChanged);
    socket.on("marketplace-listings-updated", handleMarketplaceUpdated);
    return () => {
      socket.off("verification-request-submitted", handleVerificationSubmitted);
      socket.off("verification-status-updated", handleVerificationSubmitted);
      socket.off("admin-settings-updated", handleAdminSettingsChanged);
      socket.off("marketplace-listings-updated", handleMarketplaceUpdated);
    };
  }, [verificationFilter]);

  useEffect(() => {
    registerNavigateToSecurityTab(() => setActiveSubTab("security"));
    return () => registerNavigateToSecurityTab(null);
  }, []);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUserEmail || !newUserPassword) {
      setError("L'adresse email et le mot de passe sont requis.");
      return;
    }

    setCreatingUser(true);
    setCreateUserSuccess(null);
    setError(null);

    try {
      const res = await adminFetchWithStepUp("/api/admin/create-user", {
        method: "POST",
        headers: getHeaders(),
        body: JSON.stringify({
          email: newUserEmail,
          password: newUserPassword,
          role: newUserRole,
          plan: newUserPlan
        })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Une erreur est survenue lors de la création.");

      setCreateUserSuccess(`L'utilisateur ${newUserEmail} a été créé et activé avec succès dans Firebase Authentication.`);
      setNewUserEmail("");
      setNewUserPassword("");
      fetchUsers(); // Refresh list
      
      // Auto close after 3s
      setTimeout(() => {
        setShowAddUserModal(false);
        setCreateUserSuccess(null);
      }, 3000);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setCreatingUser(false);
    }
  };

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!planName) {
      setError("Le nom de forfait est requis.");
      return;
    }

    setSavingPlan(true);
    setError(null);

    try {
      const url = editingPlan 
        ? `/api/admin/plans/${editingPlan.id}` 
        : "/api/admin/plans";
      const method = editingPlan ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: getHeaders(),
        body: JSON.stringify({
          name: planName,
          price: planPrice,
          period: planPeriod,
          features: planFeatures
        })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Erreur de sauvegarde de forfait.");

      fetchPlans(); // Refresh
      setShowAddPlanModal(false);
      setEditingPlan(null);
      resetPlanForm();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSavingPlan(false);
    }
  };

  const resetPlanForm = () => {
    setPlanName("");
    setPlanPrice(0);
    setPlanPeriod("mois");
    setPlanFeatures([]);
    setNewFeatureText("");
  };

  const handleDeletePlan = async (id: string) => {
    if (!confirm("Voulez-vous vraiment supprimer ce forfait d'abonnement ?")) return;

    try {
      const res = await fetch(`/api/admin/plans/${id}`, {
        method: "DELETE",
        headers: getHeaders()
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Erreur de suppression.");
      }

      fetchPlans();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleEditPlanClick = (plan: SubscriptionPlan) => {
    setEditingPlan(plan);
    setPlanName(plan.name);
    setPlanPrice(plan.price);
    setPlanPeriod(plan.period);
    setPlanFeatures(plan.features || []);
    setShowAddPlanModal(true);
  };

  const addFeatureToken = () => {
    if (!newFeatureText.trim()) return;
    setPlanFeatures([...planFeatures, newFeatureText.trim()]);
    setNewFeatureText("");
  };

  const removeFeatureToken = (index: number) => {
    setPlanFeatures(planFeatures.filter((_, idx) => idx !== index));
  };

  const handleAdImageUpload = (file: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      const dataUrl = e.target?.result as string;
      if (!dataUrl) return;

      const img = new Image();
      img.onload = () => {
        const maxDim = 400;
        let width = img.width;
        let height = img.height;
        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height);
          const compressed = canvas.toDataURL("image/jpeg", 0.85);
          setAdItemImageUrl(compressed);
        } else {
          setAdItemImageUrl(dataUrl);
        }
      };
      img.onerror = () => {
        setAdItemImageUrl(dataUrl);
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  const handleOpenAddAdModal = () => {
    setEditingAdItem(null);
    setAdItemTitle("");
    setAdItemSubtitle("");
    setAdItemLink("https://");
    setAdItemLinkText("En profiter");
    setAdItemBadgeText("PROMO");
    setAdItemBgColor("#0f172a");
    setAdItemTextColor("#ffffff");
    setAdItemAccentColor("#f43f5e");
    setAdItemImageUrl("");
    setAdItemIsActive(true);
    setShowAddAdModal(true);
  };

  const handleOpenEditAdModal = (item: AdvertisementItem) => {
    setEditingAdItem(item);
    setAdItemTitle(item.title);
    setAdItemSubtitle(item.subtitle || "");
    setAdItemLink(item.link || "https://");
    setAdItemLinkText(item.linkText || "Découvrir");
    setAdItemBadgeText(item.badgeText || "");
    setAdItemBgColor(item.backgroundColor || "#0f172a");
    setAdItemTextColor(item.textColor || "#ffffff");
    setAdItemAccentColor(item.accentColor || "#f43f5e");
    setAdItemImageUrl(item.imageUrl || "");
    setAdItemIsActive(item.isActive !== false);
    setShowAddAdModal(true);
  };

  const handleSaveAdItemForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adItemTitle.trim() || !adConfig) return;

    const currentItems = Array.isArray(adConfig.items) ? [...adConfig.items] : [];

    let updatedItems: AdvertisementItem[];
    if (editingAdItem) {
      updatedItems = currentItems.map(item => {
        if (item.id === editingAdItem.id) {
          return {
            ...item,
            title: adItemTitle,
            subtitle: adItemSubtitle,
            link: adItemLink,
            linkText: adItemLinkText,
            badgeText: adItemBadgeText,
            backgroundColor: adItemBgColor,
            textColor: adItemTextColor,
            accentColor: adItemAccentColor,
            imageUrl: adItemImageUrl,
            isActive: adItemIsActive
          };
        }
        return item;
      });
    } else {
      const newItem: AdvertisementItem = {
        id: `ad_${Date.now()}`,
        title: adItemTitle,
        subtitle: adItemSubtitle,
        link: adItemLink,
        linkText: adItemLinkText,
        badgeText: adItemBadgeText,
        backgroundColor: adItemBgColor,
        textColor: adItemTextColor,
        accentColor: adItemAccentColor,
        imageUrl: adItemImageUrl,
        isActive: adItemIsActive,
        createdAt: new Date().toISOString()
      };
      updatedItems = [newItem, ...currentItems];
    }

    const newConfig: AdConfiguration = {
      ...adConfig,
      items: updatedItems
    };

    setAdConfig(newConfig);
    setSavingAd(true);
    await saveAdConfig(newConfig);
    setSavingAd(false);

    setShowAddAdModal(false);
    setEditingAdItem(null);
    setAdSaveSuccess(editingAdItem ? "Annonce mise à jour avec succès !" : "Nouvelle annonce créée et activée !");
    setTimeout(() => setAdSaveSuccess(null), 3500);
  };

  const handleDeleteAdItem = async (id: string) => {
    if (!adConfig) return;
    if (!confirm("Voulez-vous vraiment supprimer cette annonce ?")) return;

    const filtered = (adConfig.items || []).filter(item => item.id !== id);
    const newConfig: AdConfiguration = { ...adConfig, items: filtered };
    setAdConfig(newConfig);
    await saveAdConfig(newConfig);
    setAdSaveSuccess("Annonce supprimée.");
    setTimeout(() => setAdSaveSuccess(null), 3000);
  };

  const handleToggleAdItemActive = async (id: string) => {
    if (!adConfig) return;
    const updated = (adConfig.items || []).map(item => {
      if (item.id === id) {
        return { ...item, isActive: !item.isActive };
      }
      return item;
    });
    const newConfig: AdConfiguration = { ...adConfig, items: updated };
    setAdConfig(newConfig);
    await saveAdConfig(newConfig);
  };

  const handleSaveAdConfig = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!adConfig) return;
    setSavingAd(true);
    setAdSaveSuccess(null);
    const success = await saveAdConfig(adConfig);
    setSavingAd(false);
    if (success) {
      setAdSaveSuccess("Configuration des annonces et styles enregistrés avec succès !");
      setTimeout(() => setAdSaveSuccess(null), 4000);
    }
  };

  // Filter users
  const filteredUsers = (Array.isArray(usersList) ? usersList : []).filter(u => 
    (u.email || "").toLowerCase().includes(userSearchTerm.toLowerCase()) ||
    (u.role || "").toLowerCase().includes(userSearchTerm.toLowerCase()) ||
    (u.plan || "").toLowerCase().includes(userSearchTerm.toLowerCase())
  );

  return (
    <div className="space-y-6 animate-fadeIn pb-12 w-full max-w-full min-w-0 overflow-x-hidden">
      {/* Admin Title */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 border-b border-slate-100 pb-4 w-full max-w-full min-w-0">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg sm:text-xl font-bold text-slate-950 uppercase tracking-tight flex items-center">
              <Lock className="mr-2 text-rose-600 shrink-0" size={22} />
              <span className="truncate">Console Administration Simplify</span>
            </h2>
            <span
              className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider border ${
                isPrimaryAdmin
                  ? "bg-rose-50 text-rose-700 border-rose-200"
                  : "bg-teal-50 text-teal-800 border-teal-200"
              }`}
            >
              {isPrimaryAdmin
                ? "👑 Administrateur principal"
                : `🤝 Collaborateur administratif${
                    adminAccess?.collaborator?.fullName
                      ? ` · ${adminAccess.collaborator.fullName}`
                      : ""
                  }`}
            </span>
          </div>
          <p className="text-xs text-slate-500 uppercase tracking-wider mt-1">
            {isPrimaryAdmin
              ? "Gérez les comptes clients, déléguez des collaborateurs administratifs, configurez les forfaits et analysez les métriques."
              : "Accès administratif délégué limité exclusivement aux permissions accordées par l'administrateur principal."}
          </p>
        </div>

        {/* Global actions/Subtabs navigation — Horizontally scrollable on mobile */}
        <div className="flex flex-nowrap overflow-x-auto no-scrollbar gap-1.5 bg-slate-100 p-1.5 rounded-lg text-xs font-bold uppercase tracking-wider w-full md:w-auto max-w-full min-w-0">
          {canTabAnalytics && (
            <button
              onClick={() => setActiveSubTab("analytics")}
              className={`shrink-0 whitespace-nowrap px-3 py-2 rounded-md transition-all flex items-center space-x-1.5 cursor-pointer ${
                activeSubTab === "analytics"
                  ? "bg-white text-slate-950 shadow-xs"
                  : "text-slate-600 hover:text-slate-950"
              }`}
            >
              <BarChart3 size={14} className="shrink-0" />
              <span>Tableau Analytique</span>
            </button>
          )}
          {canTabUsers && (
            <button
              onClick={() => setActiveSubTab("users")}
              className={`shrink-0 whitespace-nowrap px-3 py-2 rounded-md transition-all flex items-center space-x-1.5 cursor-pointer ${
                activeSubTab === "users"
                  ? "bg-white text-slate-950 shadow-xs"
                  : "text-slate-600 hover:text-slate-950"
              }`}
            >
              <Users size={14} className="shrink-0" />
              <span>Utilisateurs ({analytics?.summary?.totalUsers ?? usersList.length})</span>
            </button>
          )}
          {canTabPlans && (
            <button
              onClick={() => setActiveSubTab("plans")}
              className={`shrink-0 whitespace-nowrap px-3 py-2 rounded-md transition-all flex items-center space-x-1.5 cursor-pointer ${
                activeSubTab === "plans"
                  ? "bg-white text-slate-950 shadow-xs"
                  : "text-slate-600 hover:text-slate-950"
              }`}
            >
              <CreditCard size={14} className="shrink-0" />
              <span>Tarifs & Plans</span>
            </button>
          )}
          {canTabAds && (
            <button
              onClick={() => setActiveSubTab("ads")}
              className={`shrink-0 whitespace-nowrap px-3 py-2 rounded-md transition-all flex items-center space-x-1.5 cursor-pointer ${
                activeSubTab === "ads"
                  ? "bg-white text-slate-950 shadow-xs"
                  : "text-slate-600 hover:text-slate-950"
              }`}
            >
              <Sparkles size={14} className="shrink-0" />
              <span>Annonces</span>
            </button>
          )}
          {canTabMarketplace && (
            <button
              onClick={() => setActiveSubTab("marketplace")}
              className={`shrink-0 whitespace-nowrap px-3 py-2 rounded-md transition-all flex items-center space-x-1.5 cursor-pointer ${
                activeSubTab === "marketplace"
                  ? "bg-white text-blue-700 shadow-xs font-bold"
                  : "text-slate-600 hover:text-slate-950"
              }`}
            >
              <Globe size={14} className="text-blue-600 shrink-0" />
              <span>Marketplace</span>
            </button>
          )}
          {canTabCollaborators && (
            <button
              onClick={() => setActiveSubTab("collaborators")}
              className={`shrink-0 whitespace-nowrap px-3 py-2 rounded-md transition-all flex items-center space-x-1.5 cursor-pointer ${
                activeSubTab === "collaborators"
                  ? "bg-white text-indigo-700 shadow-xs font-bold"
                  : "text-slate-600 hover:text-slate-950"
              }`}
            >
              <span className="shrink-0">🛡️</span>
              <span>Collaborateurs</span>
            </button>
          )}
          {canTabAiModels && (
            <button
              onClick={() => setActiveSubTab("ai_models")}
              className={`shrink-0 whitespace-nowrap px-3 py-2 rounded-md transition-all flex items-center space-x-1.5 cursor-pointer ${
                activeSubTab === "ai_models"
                  ? "bg-white text-indigo-700 shadow-xs font-bold"
                  : "text-slate-600 hover:text-slate-950"
              }`}
            >
              <span className="shrink-0">🎛️</span>
              <span>Moteurs IA</span>
            </button>
          )}
          {canTabAiModels && (
            <button
              onClick={() => setActiveSubTab("reconciliation")}
              className={`shrink-0 whitespace-nowrap px-3 py-2 rounded-md transition-all flex items-center space-x-1.5 cursor-pointer ${
                activeSubTab === "reconciliation"
                  ? "bg-white text-amber-700 shadow-xs font-bold"
                  : "text-slate-600 hover:text-slate-950"
              }`}
            >
              <span className="shrink-0">⚖️</span>
              <span>Réconciliation IA</span>
            </button>
          )}
          {canTabAiModels && (
            <button
              onClick={() => setActiveSubTab("margins")}
              className={`shrink-0 whitespace-nowrap px-3 py-2 rounded-md transition-all flex items-center space-x-1.5 cursor-pointer ${
                activeSubTab === "margins"
                  ? "bg-white text-emerald-700 shadow-xs font-bold"
                  : "text-slate-600 hover:text-slate-950"
              }`}
            >
              <span className="shrink-0">📈</span>
              <span>Marges & Coûts IA</span>
            </button>
          )}
          {canTabAiModels && (
            <button
              onClick={() => setActiveSubTab("guardrails")}
              className={`shrink-0 whitespace-nowrap px-3 py-2 rounded-md transition-all flex items-center space-x-1.5 cursor-pointer ${
                activeSubTab === "guardrails"
                  ? "bg-white text-rose-700 shadow-xs font-bold"
                  : "text-slate-600 hover:text-slate-950"
              }`}
            >
              <span className="shrink-0">🛡️</span>
              <span>
                Garde-fous & Alertes
                {guardrailAlertSummary && guardrailAlertSummary.openAlertsCount > 0
                  ? ` (${guardrailAlertSummary.openAlertsCount})`
                  : ""}
              </span>
            </button>
          )}
          {canTabAiModels && (
            <button
              onClick={() => setActiveSubTab("readiness")}
              className={`shrink-0 whitespace-nowrap px-3 py-2 rounded-md transition-all flex items-center space-x-1.5 cursor-pointer ${
                activeSubTab === "readiness"
                  ? "bg-white text-slate-900 shadow-xs font-bold"
                  : "text-slate-600 hover:text-slate-950"
              }`}
            >
              <span className="shrink-0">✅</span>
              <span>Audit & Export</span>
            </button>
          )}
          <button
            onClick={() => setActiveSubTab("security")}
            className={`shrink-0 whitespace-nowrap px-3 py-2 rounded-md transition-all flex items-center space-x-1.5 cursor-pointer ${
              activeSubTab === "security"
                ? "bg-white text-indigo-700 shadow-xs font-bold"
                : "text-slate-600 hover:text-slate-950"
            }`}
          >
            <span className="shrink-0">🔐</span>
            <span>Sécurité</span>
          </button>
        </div>
      </div>

      {canTabAiModels &&
        guardrailAlertSummary &&
        (guardrailAlertSummary.openAlertsCount > 0 || guardrailAlertSummary.suspendedCount > 0) &&
        activeSubTab !== "guardrails" && (
          <div
            className={`rounded-xl border p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
              guardrailAlertSummary.criticalOpenCount > 0 || guardrailAlertSummary.suspendedCount > 0
                ? "bg-rose-50 border-rose-200 text-rose-900"
                : "bg-amber-50 border-amber-200 text-amber-900"
            }`}
          >
            <div className="flex items-start gap-2.5 text-xs sm:text-sm">
              <span className="text-base leading-none mt-0.5 shrink-0">
                {guardrailAlertSummary.criticalOpenCount > 0 || guardrailAlertSummary.suspendedCount > 0
                  ? "🚨"
                  : "⚠️"}
              </span>
              <div className="space-y-0.5">
                <p className="font-bold">
                  {guardrailAlertSummary.suspendedCount > 0
                    ? `${guardrailAlertSummary.suspendedCount} service(s) ou fournisseur(s) actuellement suspendu(s)`
                    : `${guardrailAlertSummary.openAlertsCount} alerte(s) budgétaire(s) ou d'anomalie ouverte(s)`}
                </p>
                <p className="text-xs opacity-90 tabular-nums">
                  {guardrailAlertSummary.openAlertsCount} alerte(s) ouverte(s)
                  {guardrailAlertSummary.criticalOpenCount > 0
                    ? ` dont ${guardrailAlertSummary.criticalOpenCount} critique(s)`
                    : ""}
                  . Consultez les garde-fous pour ajuster les budgets ou réactiver un fournisseur.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActiveSubTab("guardrails")}
              className={`shrink-0 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                guardrailAlertSummary.criticalOpenCount > 0 || guardrailAlertSummary.suspendedCount > 0
                  ? "bg-rose-700 hover:bg-rose-800 text-white"
                  : "bg-amber-700 hover:bg-amber-800 text-white"
              }`}
            >
              Ouvrir les garde-fous →
            </button>
          </div>
        )}

      {error && (
        <div className="bg-rose-50 border-l-2 border-rose-600 p-3 text-xs text-rose-700 flex flex-wrap items-center gap-2 font-medium">
          <AlertCircle size={16} className="shrink-0" />
          <span className="flex-1 min-w-[200px]">{error}</span>
          {(error.toLowerCase().includes("authentification") || error.toLowerCase().includes("jeton") || error.toLowerCase().includes("reconnecter") || error.toLowerCase().includes("session")) && (
            <button
              type="button"
              onClick={() => requestSessionReauth(error)}
              className="px-3 py-1 rounded-lg bg-slate-900 text-white text-[11px] font-bold hover:bg-slate-800 cursor-pointer"
            >
              🔑 Se reconnecter
            </button>
          )}
          <button onClick={() => setError(null)} className="ml-auto text-rose-500 hover:text-rose-700 font-bold">×</button>
        </div>
      )}

      {/* SUBTAB 1: ANALYTICS */}
      {activeSubTab === "analytics" && (
        <div className="space-y-6 min-w-0">
          {loadingAnalytics && !analytics ? (
            <div className="py-20 flex flex-col items-center justify-center space-y-3">
              <RefreshCw className="animate-spin text-rose-600" size={32} />
              <span className="text-xs text-slate-500 font-mono uppercase tracking-widest">Vérification des données réelles...</span>
            </div>
          ) : analytics ? (
            <>
              {/* Adresse publique de la Marketplace Simplify */}
              <div className="rounded-xl border border-blue-200 bg-gradient-to-r from-blue-50/90 via-indigo-50/70 to-white p-4 sm:p-5 shadow-xs">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="space-y-1 min-w-0">
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-blue-100 text-blue-700">
                      <Globe size={12} />
                      <span>Adresse publique permanente</span>
                    </div>
                    <h4 className="text-sm sm:text-base font-extrabold text-slate-900">
                      Adresse publique de la Marketplace
                    </h4>
                    <p className="text-xs text-slate-600 max-w-2xl">
                      Lien d'accès officiel, permanent et public (/emplois), consultable sans compte ni connexion.
                    </p>
                  </div>

                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0 min-w-0">
                    <div className="px-3 py-2 rounded-lg bg-white border border-slate-200 text-xs font-mono text-slate-700 truncate max-w-full sm:max-w-xs select-all shadow-2xs">
                      {typeof window !== 'undefined' ? `${window.location.origin}/emplois` : '/emplois'}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleCopyMarketplaceUrl}
                        className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold transition-all shadow-2xs cursor-pointer ${
                          copiedMarketplaceUrl
                            ? 'bg-emerald-600 text-white'
                            : 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-200'
                        }`}
                        title="Copier l'adresse de la Marketplace"
                      >
                        {copiedMarketplaceUrl ? <Check size={14} className="text-white" /> : <Copy size={14} />}
                        <span>{copiedMarketplaceUrl ? 'Lien copié !' : 'Copier le lien'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => window.open('/emplois', '_blank')}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#1457D9] hover:bg-[#0E46B4] text-white text-xs font-bold transition-all shadow-2xs cursor-pointer"
                        title="Ouvrir la Marketplace"
                      >
                        <ExternalLink size={14} />
                        <span>Ouvrir la Marketplace</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setIsShareMarketplaceOpen(true)}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition-all shadow-2xs cursor-pointer"
                        title="Partager la Marketplace"
                      >
                        <Share2 size={14} />
                        <span>Partager</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Highlights cards (100% Real Verified Data) */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                <div className="bg-white border border-slate-200 p-4 sm:p-5 rounded-sm relative overflow-hidden shadow-xs">
                  <div className="text-slate-400 uppercase text-[9px] font-mono tracking-widest flex items-center justify-between">
                    <span>Utilisateurs Actifs</span>
                    <Users size={14} className="text-rose-600 shrink-0" />
                  </div>
                  <div className="mt-2 text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
                    {analytics?.summary?.totalUsers ?? 0}
                  </div>
                  <div className="mt-1 flex items-center text-[10px] text-emerald-600 font-bold uppercase">
                    <TrendingUp size={10} className="mr-1 shrink-0" />
                    <span>
                      {(analytics?.summary?.thisMonthUsers ?? 0) > 0
                        ? `+${analytics.summary.thisMonthUsers} ce mois`
                        : `${analytics?.summary?.totalUsers ?? 0} compte(s) vérifié(s)`}
                    </span>
                  </div>
                </div>

                <div className="bg-white border border-slate-200 p-4 sm:p-5 rounded-sm relative overflow-hidden shadow-xs">
                  <div className="text-slate-400 uppercase text-[9px] font-mono tracking-widest flex items-center justify-between">
                    <span>Documents Créés</span>
                    <FileText size={14} className="text-blue-600 shrink-0" />
                  </div>
                  <div className="mt-2 text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
                    {analytics?.summary?.totalDocuments ?? 0}
                  </div>
                  <div className="mt-1 flex items-center text-[10px] text-emerald-600 font-bold uppercase">
                    <TrendingUp size={10} className="mr-1 shrink-0" />
                    <span>
                      {(analytics?.summary?.thisMonthDocuments ?? 0) > 0
                        ? `+${analytics.summary.thisMonthDocuments} ce mois`
                        : `${analytics?.summary?.totalDocuments ?? 0} enregistré(s)`}
                    </span>
                  </div>
                </div>

                <div className="bg-white border border-slate-200 p-4 sm:p-5 rounded-sm relative overflow-hidden shadow-xs">
                  <div className="text-slate-400 uppercase text-[9px] font-mono tracking-widest flex items-center justify-between">
                    <span>Revenus (MRR)</span>
                    <DollarSign size={14} className="text-emerald-600 shrink-0" />
                  </div>
                  <div className="mt-2 text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
                    {(analytics?.summary?.mrr ?? 0).toLocaleString()} <span className="text-xs sm:text-sm font-semibold text-slate-500">FCFA</span>
                  </div>
                  <div className="mt-1 flex items-center text-[10px] text-slate-500 font-bold uppercase">
                    <span>
                      {(analytics?.summary?.activeSubscribers ?? 0) > 0
                        ? `${analytics.summary.activeSubscribers} abonné(s) payant(s)`
                        : "0 abonnement payant actif"}
                    </span>
                  </div>
                </div>

                <div className="bg-white border border-slate-200 p-4 sm:p-5 rounded-sm relative overflow-hidden shadow-xs">
                  <div className="text-slate-400 uppercase text-[9px] font-mono tracking-widest flex items-center justify-between">
                    <span>Taux de Succès IA</span>
                    <Activity size={14} className="text-violet-600 shrink-0" />
                  </div>
                  <div className="mt-2 text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
                    {analytics?.summary?.aiSuccessRate ?? 100}%
                  </div>
                  <div className="mt-1 flex items-center text-[10px] text-emerald-600 font-bold uppercase">
                    <span>
                      {(analytics?.summary?.totalAiCalls ?? 0) > 0
                        ? `${analytics.summary.totalAiCalls} opération(s) vérifiée(s)`
                        : "Disponibilité optimale"}
                    </span>
                  </div>
                </div>
              </div>

              {/* Dynamic SVGs Charts */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                
                {/* Chart 1: Document activity over 7 days */}
                <div className="bg-white border border-slate-200 p-5 rounded-sm lg:col-span-2 shadow-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 mb-4">
                    <h3 className="text-xs font-mono uppercase tracking-widest text-slate-800 flex items-center">
                      <Activity size={14} className="text-rose-600 mr-1.5 shrink-0" />
                      Activité : Documents & IA (7 derniers jours)
                    </h3>
                    <div className="flex items-center space-x-3 text-[10px] font-bold uppercase">
                      <div className="flex items-center">
                        <span className="w-2.5 h-2.5 bg-blue-500 rounded-full mr-1"></span>
                        <span className="text-slate-600">Documents</span>
                      </div>
                      <div className="flex items-center">
                        <span className="w-2.5 h-2.5 bg-violet-500 rounded-full mr-1"></span>
                        <span className="text-slate-600">Appels IA</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          void fetchAnalytics();
                          void fetchUsers();
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-bold cursor-pointer transition-colors"
                        title="Actualiser les données en temps réel"
                      >
                        <RefreshCw size={11} className={loadingAnalytics ? "animate-spin" : ""} />
                        <span>Actualiser</span>
                      </button>
                    </div>
                  </div>

                  {/* Responsive Custom SVG Line & Bar graph */}
                  <div className="h-64 relative flex items-end">
                    <svg className="w-full h-full" viewBox="0 0 500 200" preserveAspectRatio="none">
                      {/* Grid lines */}
                      <line x1="0" y1="50" x2="500" y2="50" stroke="#f1f5f9" strokeWidth="1" strokeDasharray="3" />
                      <line x1="0" y1="100" x2="500" y2="100" stroke="#f1f5f9" strokeWidth="1" strokeDasharray="3" />
                      <line x1="0" y1="150" x2="500" y2="150" stroke="#f1f5f9" strokeWidth="1" strokeDasharray="3" />

                      {/* Render Bars (Documents) and Line (AI calls) */}
                      {(() => {
                        const days = analytics?.documentActivity || [];
                        const maxDocVal = Math.max(1, ...days.map((d) => d.documents || 0));
                        const maxAiVal = Math.max(1, ...days.map((d) => d.aiCalls || 0));
                        return days.map((day, idx) => {
                          const x = 35 + idx * 70;
                          const barHeight = Math.min(130, Math.round((day.documents / maxDocVal) * 120));
                          const barY = 170 - barHeight;

                          const nextDay = days[idx + 1];
                          const lineY1 = 170 - Math.min(130, Math.round((day.aiCalls / maxAiVal) * 120));
                          const lineY2 = nextDay
                            ? 170 - Math.min(130, Math.round((nextDay.aiCalls / maxAiVal) * 120))
                            : lineY1;
                          const nextX = 35 + (idx + 1) * 70;

                          return (
                            <g key={idx}>
                              {/* Bar representing documents created */}
                              <rect 
                                x={x - 12} 
                                y={barY} 
                                width="24" 
                                height={Math.max(day.documents > 0 ? 4 : 0, barHeight)} 
                                className="fill-blue-500/80 hover:fill-blue-600 transition-colors cursor-pointer" 
                                rx="1"
                              >
                                <title>{`${day.date} : ${day.documents} document(s)`}</title>
                              </rect>
                              {/* Line connecting AI usage points */}
                              {idx < days.length - 1 && (
                                <line 
                                  x1={x} 
                                  y1={lineY1} 
                                  x2={nextX} 
                                  y2={lineY2} 
                                  stroke="#8b5cf6" 
                                  strokeWidth="3" 
                                  strokeLinecap="round"
                                />
                              )}
                              {/* Bullet indicator on the line */}
                              <circle 
                                cx={x} 
                                cy={lineY1} 
                                r="4" 
                                fill="#7c3aed" 
                                stroke="#ffffff" 
                                strokeWidth="1.5" 
                              >
                                <title>{`${day.date} : ${day.aiCalls} appel(s) IA`}</title>
                              </circle>
                            </g>
                          );
                        });
                      })()}
                    </svg>

                    {/* Labels under the chart */}
                    <div className="absolute bottom-0 w-full flex justify-between px-4 text-[9px] font-mono text-slate-400">
                      {(analytics?.documentActivity || []).map((day, idx) => (
                        <div key={idx} className="w-[70px] text-center font-bold">{day.date}</div>
                      ))}
                    </div>
                  </div>
                  
                  <div className="mt-4 text-[10px] text-slate-500 text-center font-mono uppercase">
                    Données réelles vérifiées en temps réel depuis la base PostgreSQL Simplify.
                  </div>
                </div>

                {/* Chart 2: Real Plan distribution */}
                {(() => {
                  const dist = analytics?.plansDistribution || [];
                  const freeItem = dist.find((d) => d.name.toLowerCase().includes("gratuit")) || { name: "Gratuit", value: 0, count: 0 };
                  const proItem = dist.find((d) => d.name.toLowerCase().includes("pro")) || { name: "Pro", value: 0, count: 0 };
                  const bizItem = dist.find((d) => d.name.toLowerCase().includes("business")) || { name: "Business", value: 0, count: 0 };

                  const freePct = Math.max(0, Math.min(100, Number(freeItem.value) || 0));
                  const proPct = Math.max(0, Math.min(100, Number(proItem.value) || 0));
                  const bizPct = Math.max(0, Math.min(100, Number(bizItem.value) || 0));

                  const freeCount = freeItem.count !== undefined ? freeItem.count : Math.round(((analytics?.summary?.totalUsers || 0) * freePct) / 100);
                  const proCount = proItem.count !== undefined ? proItem.count : Math.round(((analytics?.summary?.totalUsers || 0) * proPct) / 100);
                  const bizCount = bizItem.count !== undefined ? bizItem.count : Math.round(((analytics?.summary?.totalUsers || 0) * bizPct) / 100);

                  const proOffset = 25 - freePct;
                  const bizOffset = proOffset - proPct;

                  return (
                    <div className="bg-white border border-slate-200 p-5 rounded-sm shadow-xs flex flex-col justify-between">
                      <div>
                        <h3 className="text-xs font-mono uppercase tracking-widest text-slate-800 border-b border-slate-100 pb-3 mb-4 flex items-center">
                          <CreditCard size={14} className="text-emerald-600 mr-1.5 shrink-0" />
                          Distribution des Abonnements
                        </h3>
                        
                        {/* Circle diagram in SVG */}
                        <div className="flex items-center justify-center py-6">
                          <svg className="w-36 h-36" viewBox="0 0 36 36">
                            <circle cx="18" cy="18" r="15.915" fill="none" stroke="#f1f5f9" strokeWidth="3" />
                            
                            {freePct > 0 && (
                              <circle 
                                cx="18" 
                                cy="18" 
                                r="15.915" 
                                fill="none" 
                                stroke="#94a3b8" 
                                strokeWidth="3.2" 
                                strokeDasharray={`${freePct} ${100 - freePct}`} 
                                strokeDashoffset="25" 
                              />
                            )}
                            {proPct > 0 && (
                              <circle 
                                cx="18" 
                                cy="18" 
                                r="15.915" 
                                fill="none" 
                                stroke="#2563eb" 
                                strokeWidth="3.2" 
                                strokeDasharray={`${proPct} ${100 - proPct}`} 
                                strokeDashoffset={String(proOffset)} 
                              />
                            )}
                            {bizPct > 0 && (
                              <circle 
                                cx="18" 
                                cy="18" 
                                r="15.915" 
                                fill="none" 
                                stroke="#10b981" 
                                strokeWidth="3.2" 
                                strokeDasharray={`${bizPct} ${100 - bizPct}`} 
                                strokeDashoffset={String(bizOffset)} 
                              />
                            )}
                          </svg>
                        </div>
                      </div>

                      <div className="space-y-2 text-[10px] font-mono uppercase text-slate-600">
                        <div className="flex justify-between items-center bg-slate-50 p-2 border border-slate-150">
                          <span className="flex items-center font-bold">
                            <span className="w-2.5 h-2.5 bg-slate-400 rounded-xs mr-2"></span>
                            Gratuit ({freePct}%)
                          </span>
                          <span className="font-extrabold text-slate-900">
                            {freeCount} {freeCount > 1 ? "Comptes" : "Compte"}
                          </span>
                        </div>
                        <div className="flex justify-between items-center bg-slate-50 p-2 border border-slate-150">
                          <span className="flex items-center font-bold text-blue-600">
                            <span className="w-2.5 h-2.5 bg-blue-600 rounded-xs mr-2"></span>
                            Pro ({proPct}%)
                          </span>
                          <span className="font-extrabold text-slate-900">
                            {proCount} {proCount > 1 ? "Comptes" : "Compte"}
                          </span>
                        </div>
                        <div className="flex justify-between items-center bg-slate-50 p-2 border border-slate-150">
                          <span className="flex items-center font-bold text-emerald-600">
                            <span className="w-2.5 h-2.5 bg-emerald-500 rounded-xs mr-2"></span>
                            Business ({bizPct}%)
                          </span>
                          <span className="font-extrabold text-slate-900">
                            {bizCount} {bizCount > 1 ? "Comptes" : "Compte"}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })()}

              </div>
            </>
          ) : null}
        </div>
      )}

      {/* SUBTAB 2: USERS LIST */}
      {activeSubTab === "users" && (
        <div className="space-y-4">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 bg-slate-50 border border-slate-200 p-3 rounded-sm">
            
            {/* Search Bar */}
            <div className="relative flex-1 max-w-md">
              <Search className="absolute left-3 top-2.5 text-slate-400" size={16} />
              <input
                type="text"
                placeholder="Rechercher par email, rôle, forfait..."
                value={userSearchTerm}
                onChange={(e) => setUserSearchTerm(e.target.value)}
                className="w-full bg-white text-xs text-slate-800 pl-9 pr-4 py-2 border border-slate-200 rounded-sm focus:outline-hidden focus:border-rose-500 transition-all font-medium"
              />
            </div>

            {/* Quick action: Create a user (Primary Admin ONLY) */}
            {isPrimaryAdmin && (
              <button
                onClick={() => {
                  setCreateUserSuccess(null);
                  setError(null);
                  setShowAddUserModal(true);
                }}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs uppercase tracking-wider rounded-sm shadow-xs flex items-center space-x-1 transition-all border-b border-rose-800 cursor-pointer"
              >
                <UserPlus size={14} />
                <span>Créer un Compte</span>
              </button>
            )}
          </div>

          {verifActionToast && (
            <div className="bg-emerald-50 border-l-2 border-emerald-600 p-3 text-xs text-emerald-800 flex items-center justify-between font-semibold rounded-xs">
              <span>{verifActionToast}</span>
              <button onClick={() => setVerifActionToast(null)} className="text-emerald-600 hover:text-emerald-900 font-bold cursor-pointer">×</button>
            </div>
          )}

          {loadingUsers ? (
            <div className="py-20 flex flex-col items-center justify-center space-y-3">
              <RefreshCw className="animate-spin text-rose-600" size={32} />
              <span className="text-xs text-slate-500 font-mono uppercase tracking-widest">Récupération des comptes Firebase...</span>
            </div>
          ) : (
            <div className="border border-slate-200 rounded-sm overflow-x-auto bg-white shadow-xs">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-mono uppercase text-slate-500">
                    <th className="p-3 font-extrabold">Identifiant / Email</th>
                    <th className="p-3 font-extrabold">Rôle</th>
                    <th className="p-3 font-extrabold">Abonnement</th>
                    <th className="p-3 font-extrabold">Date de Création</th>
                    <th className="p-3 font-extrabold">Statut Firebase</th>
                    <th className="p-3 font-extrabold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredUsers.length > 0 ? (
                    filteredUsers.map((user) => {
                      const isAdmin = user.role === "admin";
                      const isSubscriber = user.plan !== "Gratuit" && user.plan !== "Standard";
                      return (
                        <tr key={user.id} className="hover:bg-slate-50/50 transition-colors">
                          <td className="p-3 font-bold text-slate-900 font-mono">
                            {user.email}
                            {isAdmin && (
                              <span className="ml-2 px-1.5 py-0.5 bg-rose-50 text-rose-700 text-[9px] font-extrabold uppercase rounded border border-rose-100">
                                Propriétaire
                              </span>
                            )}
                          </td>
                          <td className="p-3">
                            <span className={`px-2 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wide ${
                              isAdmin ? "bg-rose-100 text-rose-800" : "bg-slate-100 text-slate-700"
                            }`}>
                              {getRoleLabel(user.role, t, i18n.language)}
                            </span>
                          </td>
                          <td className="p-3">
                            <span className={`px-2 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wide ${
                              isSubscriber ? "bg-emerald-100 text-emerald-850" : "bg-slate-150 text-slate-600"
                            }`}>
                              {getShortPlanName(user.plan, t, i18n.language)}
                            </span>
                          </td>
                          <td className="p-3 text-slate-500 font-mono text-[11px]">
                            {new Date(user.created_at || user.createdAt || Date.now()).toLocaleDateString("fr-FR", {
                              day: "2-digit",
                              month: "2-digit",
                              year: "numeric",
                              hour: "2-digit",
                              minute: "2-digit"
                            })}
                          </td>
                          <td className="p-3">
                            <span className="flex items-center text-[10px] text-emerald-600 font-bold uppercase space-x-1">
                              <ShieldCheck size={14} />
                              <span>Actif</span>
                            </span>
                          </td>
                          <td className="p-3 text-right">
                            {!isAdmin && hasAdminPerm("users.manage") && (
                              <button
                                type="button"
                                onClick={() => {
                                  setRequestVerifTargetUser(user);
                                  setRequestVerifOrgName("");
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-sm bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-[10px] font-bold uppercase tracking-wide transition-colors cursor-pointer"
                              >
                                <Building2 size={12} />
                                <span>Demander vérification</span>
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan={6} className="p-8 text-center text-slate-400 font-mono uppercase text-xs">
                        Aucun utilisateur trouvé correspondant à vos filtres.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* SUBTAB 3: SUBSCRIPTION PLANS */}
      {activeSubTab === "plans" && (
        <div className="space-y-6">
          <div className="flex items-center justify-between bg-slate-50 border border-slate-200 p-3 rounded-sm">
            <div className="text-[10px] font-mono uppercase text-slate-500">
              Configurez les prix des forfaits Moneroo de Simplify et leurs fonctionnalités.
            </div>
            
            <button
              onClick={() => {
                setEditingPlan(null);
                resetPlanForm();
                setError(null);
                setShowAddPlanModal(true);
              }}
              className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs uppercase tracking-wider rounded-sm shadow-xs flex items-center space-x-1 transition-all border-b border-rose-800 cursor-pointer"
            >
              <Plus size={14} />
              <span>Créer un Forfait</span>
            </button>
          </div>

          {loadingPlans ? (
            <div className="py-20 flex flex-col items-center justify-center space-y-3">
              <RefreshCw className="animate-spin text-rose-600" size={32} />
              <span className="text-xs text-slate-500 font-mono uppercase tracking-widest">Mise à jour des tarifs...</span>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {plans.map((p) => {
                const isFree = p.price === 0;
                return (
                  <div 
                    key={p.id} 
                    className={`border rounded-sm p-6 flex flex-col shadow-xs bg-white transition-all relative ${
                      p.name === "Pro" ? "border-rose-500 ring-1 ring-rose-200" : "border-slate-200"
                    }`}
                  >
                    {p.name === "Pro" && (
                      <div className="absolute top-0 right-4 -translate-y-1/2 bg-rose-600 text-white px-2 py-0.5 text-[8px] font-extrabold uppercase tracking-widest rounded-full shadow-xs">
                        Populaire
                      </div>
                    )}

                    <div className="mb-4">
                      <div className="flex items-center justify-between">
                        <h4 className="text-sm font-extrabold text-slate-900 uppercase tracking-tight">{getPlanName(p.id || p.name, t, i18n.language)}</h4>
                        
                        {/* Plan Actions */}
                        <div className="flex items-center space-x-1">
                          <button
                            onClick={() => handleEditPlanClick(p)}
                            title="Modifier ce forfait"
                            className="p-1 hover:bg-slate-100 text-slate-500 hover:text-slate-950 transition-colors"
                          >
                            <Edit size={12} />
                          </button>
                          <button
                            onClick={() => handleDeletePlan(p.id)}
                            title="Supprimer ce forfait"
                            className="p-1 hover:bg-rose-50 text-rose-500 hover:text-rose-700 transition-colors"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>

                      <div className="flex items-end mt-2">
                        <span className="text-2xl font-extrabold text-slate-900">
                          {formatCurrency(p.price, 'XOF', i18n.language)}
                        </span>
                        <span className="text-[10px] text-slate-500 mb-0.5 ml-1 font-bold">
                          / {/an|year|yr/i.test(p.period || '') ? t('pricing.year') : t('pricing.month')}
                        </span>
                      </div>
                    </div>

                    <div className="flex-1 space-y-2.5 mb-6">
                      {(p.features || []).map((feature, idx) => (
                        <div key={idx} className="flex items-start space-x-2 text-[11px] text-slate-700">
                          <Check className="text-rose-600 shrink-0 mt-0.5" size={12} />
                          <span>{getPlanFeatureLabel(feature, t, i18n.language)}</span>
                        </div>
                      ))}
                    </div>

                    <div className="py-2 bg-slate-50 text-slate-500 font-bold uppercase tracking-wider rounded-sm text-[10px] text-center border border-slate-200">
                      ID: {p.id}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SUBTAB 4: ADS CONFIGURATION */}
      {activeSubTab === "ads" && (
        <div className="space-y-6 animate-fadeIn">
          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-sm border border-slate-200 shadow-xs">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 tracking-tight flex items-center space-x-2">
                <Megaphone size={18} className="text-rose-600 animate-pulse" />
                <span>Gestion Multi-Annonces & Bandeau Défilant</span>
              </h3>
              <p className="text-[11px] text-slate-500 font-medium mt-0.5">
                Créez plusieurs annonces avec images téléversées depuis votre galerie, styles d'affichage et rotation automatique.
              </p>
            </div>

            <div className="flex items-center space-x-2">
              <button
                type="button"
                onClick={handleOpenAddAdModal}
                className="px-3.5 py-2 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs uppercase tracking-wider rounded-sm shadow-xs flex items-center space-x-1.5 transition-all cursor-pointer border-b border-rose-800"
              >
                <Plus size={14} />
                <span>Nouvelle Annonce</span>
              </button>

              <button
                type="button"
                onClick={() => handleSaveAdConfig()}
                disabled={savingAd}
                className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs uppercase tracking-wider rounded-sm shadow-xs flex items-center space-x-1.5 transition-all cursor-pointer"
              >
                {savingAd ? <RefreshCw size={12} className="animate-spin" /> : <Check size={14} className="text-emerald-400" />}
                <span>{savingAd ? "Enregistrement..." : "Enregistrer Tout"}</span>
              </button>
            </div>
          </div>

          {/* Success toast / notification */}
          {adSaveSuccess && (
            <div className="bg-emerald-50 border-l-4 border-emerald-500 p-3.5 rounded-sm flex items-center justify-between text-emerald-800 text-xs font-semibold animate-fadeIn shadow-xs">
              <div className="flex items-center space-x-2">
                <CheckCircle2 size={18} className="text-emerald-600 shrink-0" />
                <span>{adSaveSuccess}</span>
              </div>
              <button onClick={() => setAdSaveSuccess(null)} className="text-emerald-700 hover:text-emerald-950 font-bold">
                <X size={14} />
              </button>
            </div>
          )}

          {adConfig ? (
            <div className="space-y-6">
              
              {/* LIVE INTERACTIVE PREVIEW */}
              <div className="bg-slate-950 rounded-sm border border-slate-800 p-4 space-y-3 shadow-md">
                <div className="flex items-center justify-between text-slate-300">
                  <div className="flex items-center space-x-2 text-xs font-bold uppercase tracking-wider">
                    <Eye size={15} className="text-amber-400" />
                    <span>Aperçu en direct du Bandeau Publicitaire</span>
                  </div>
                  <span className="text-[10px] text-slate-400 font-mono">
                    Style : <strong className="text-white uppercase">{adConfig.displayStyle || "slide"}</strong> • Vitesse : <strong>{adConfig.transitionSpeed || 5}s</strong>
                  </span>
                </div>

                <div className="rounded-md overflow-hidden border border-slate-700/80 bg-slate-900 shadow-inner">
                  <AdBanner initialConfig={adConfig} className="border-0" />
                </div>
              </div>

              {/* GLOBAL BANNER SETTINGS */}
              <div className="bg-white border border-slate-200 rounded-sm p-5 shadow-xs space-y-5">
                <div className="border-b border-slate-100 pb-3 flex items-center justify-between">
                  <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center space-x-2">
                    <Sliders size={14} className="text-slate-600" />
                    <span>Réglages Globaux & Styles d'Affichage</span>
                  </h4>

                  {/* Main Toggle */}
                  <label className="flex items-center space-x-2.5 cursor-pointer">
                    <span className="text-xs font-bold text-slate-700">
                      {adConfig.isActive ? (
                        <span className="text-emerald-600 flex items-center space-x-1">
                          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                          <span>Bandeau Actif</span>
                        </span>
                      ) : (
                        <span className="text-slate-400">Bandeau Inactif</span>
                      )}
                    </span>
                    <input 
                      type="checkbox" 
                      className="sr-only peer" 
                      checked={adConfig.isActive}
                      onChange={(e) => {
                        const newConfig = { ...adConfig, isActive: e.target.checked };
                        setAdConfig(newConfig);
                        saveAdConfig(newConfig);
                      }}
                    />
                    <div className="w-10 h-5 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-600"></div>
                  </label>
                </div>

                {/* 1. Display Style Cards */}
                <div className="space-y-2">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-700">
                    Style d'Affichage & Animation
                  </label>
                  
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-2.5">
                    {[
                      { id: "slide", label: "Carrousel Diaporama", desc: "Transition latérale avec flèches", icon: Layers },
                      { id: "fade", label: "Fondu Enchaîné", desc: "Transition d'opacité douce", icon: Sparkles },
                      { id: "marquee", label: "Bandeau Défilant", desc: "Ticker continu sans interruption", icon: Megaphone },
                      { id: "badge_cta", label: "Badge & Carte CTA", desc: "Bouton proéminent mis en avant", icon: Zap },
                      { id: "neon", label: "Flash & Urgence", desc: "Halo lumineux & contour vibrant", icon: Activity }
                    ].map((st) => {
                      const Icon = st.icon;
                      const isSelected = (adConfig.displayStyle || "slide") === st.id;
                      return (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => {
                            const newConfig: AdConfiguration = { ...adConfig, displayStyle: st.id as AdDisplayStyle };
                            setAdConfig(newConfig);
                            saveAdConfig(newConfig);
                          }}
                          className={`p-3 rounded-sm border text-left transition-all flex flex-col justify-between cursor-pointer ${
                            isSelected 
                              ? "bg-slate-900 text-white border-slate-900 shadow-sm ring-2 ring-rose-500/50" 
                              : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100 hover:border-slate-300"
                          }`}
                        >
                          <div className="flex items-center justify-between mb-2">
                            <Icon size={16} className={isSelected ? "text-rose-400" : "text-slate-500"} />
                            {isSelected && <Check size={14} className="text-emerald-400" />}
                          </div>
                          <div>
                            <div className="text-xs font-bold">{st.label}</div>
                            <div className={`text-[9px] mt-0.5 ${isSelected ? "text-slate-300" : "text-slate-500"}`}>
                              {st.desc}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 2. Transition Speed, Height & Controls */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 pt-2 border-t border-slate-100">
                  
                  {/* Height Preset */}
                  <div className="space-y-1">
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-700">
                      Hauteur du Bandeau
                    </label>
                    <select
                      value={adConfig.heightPreset || "compact"}
                      onChange={(e) => {
                        const val = e.target.value as "compact" | "standard" | "spacious";
                        const newConfig = { ...adConfig, heightPreset: val };
                        setAdConfig(newConfig);
                        saveAdConfig(newConfig);
                      }}
                      className="w-full bg-slate-50 text-xs text-slate-800 px-3 py-2 border border-slate-200 rounded-sm focus:outline-hidden focus:border-rose-500 font-medium"
                    >
                      <option value="compact">Ultra-fin (32px - Recommandé)</option>
                      <option value="standard">Standard (38px)</option>
                      <option value="spacious">Aéré (48px)</option>
                    </select>
                  </div>

                  {/* Speed */}
                  <div className="space-y-1">
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-700">
                      Vitesse de Défilement
                    </label>
                    <select
                      value={adConfig.transitionSpeed || 5}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        const newConfig = { ...adConfig, transitionSpeed: val };
                        setAdConfig(newConfig);
                        saveAdConfig(newConfig);
                      }}
                      className="w-full bg-slate-50 text-xs text-slate-800 px-3 py-2 border border-slate-200 rounded-sm focus:outline-hidden focus:border-rose-500 font-medium"
                    >
                      <option value={2}>2 secondes (Très rapide)</option>
                      <option value={3}>3 secondes (Dynamique)</option>
                      <option value={5}>5 secondes (Recommandé)</option>
                      <option value={8}>8 secondes (Modéré)</option>
                      <option value={10}>10 secondes (Long)</option>
                      <option value={15}>15 secondes (Très long)</option>
                    </select>
                  </div>

                  {/* Show Arrows */}
                  <div className="flex items-center space-x-2 pt-4 sm:pt-6">
                    <input
                      type="checkbox"
                      id="showArrowsCheck"
                      checked={adConfig.showArrows !== false}
                      onChange={(e) => {
                        const newConfig = { ...adConfig, showArrows: e.target.checked };
                        setAdConfig(newConfig);
                        saveAdConfig(newConfig);
                      }}
                      className="rounded-xs text-rose-600 focus:ring-rose-500 h-4 w-4 border-slate-300"
                    />
                    <label htmlFor="showArrowsCheck" className="text-xs font-semibold text-slate-700 cursor-pointer">
                      Flèches Précédent/Suivant
                    </label>
                  </div>

                  {/* Show Dots */}
                  <div className="flex items-center space-x-2 pt-4 sm:pt-6">
                    <input
                      type="checkbox"
                      id="showDotsCheck"
                      checked={adConfig.showDots !== false}
                      onChange={(e) => {
                        const newConfig = { ...adConfig, showDots: e.target.checked };
                        setAdConfig(newConfig);
                        saveAdConfig(newConfig);
                      }}
                      className="rounded-xs text-rose-600 focus:ring-rose-500 h-4 w-4 border-slate-300"
                    />
                    <label htmlFor="showDotsCheck" className="text-xs font-semibold text-slate-700 cursor-pointer">
                      Indicateurs (Puces)
                    </label>
                  </div>

                  {/* Pause on Hover */}
                  <div className="flex items-center space-x-2 pt-4 sm:pt-6">
                    <input
                      type="checkbox"
                      id="pauseHoverCheck"
                      checked={adConfig.pauseOnHover !== false}
                      onChange={(e) => {
                        const newConfig = { ...adConfig, pauseOnHover: e.target.checked };
                        setAdConfig(newConfig);
                        saveAdConfig(newConfig);
                      }}
                      className="rounded-xs text-rose-600 focus:ring-rose-500 h-4 w-4 border-slate-300"
                    />
                    <label htmlFor="pauseHoverCheck" className="text-xs font-semibold text-slate-700 cursor-pointer">
                      Pause au survol
                    </label>
                  </div>
                </div>

              </div>

              {/* LIST OF ANNOUNCEMENTS */}
              <div className="bg-white border border-slate-200 rounded-sm p-5 shadow-xs space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <div>
                    <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center space-x-2">
                      <Layers size={14} className="text-rose-600" />
                      <span>Liste des Annonces ({((adConfig.items || []).length)})</span>
                    </h4>
                    <p className="text-[10px] text-slate-500 mt-0.5">
                      {(adConfig.items || []).filter(i => i.isActive !== false).length} annonce(s) active(s) en rotation
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={handleOpenAddAdModal}
                    className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs uppercase tracking-wider rounded-sm flex items-center space-x-1 transition-all cursor-pointer"
                  >
                    <Plus size={13} className="text-rose-600" />
                    <span>Ajouter une annonce</span>
                  </button>
                </div>

                {/* Grid of Ad items */}
                <div className="space-y-2.5">
                  {(adConfig.items || []).map((item, index) => (
                    <div 
                      key={item.id || index}
                      className={`p-3.5 rounded-sm border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        item.isActive !== false 
                          ? "bg-slate-50/70 border-slate-200 hover:border-slate-300" 
                          : "bg-slate-100/50 border-slate-200 opacity-60"
                      }`}
                    >
                      <div className="flex items-center space-x-3 min-w-0">
                        {/* Thumbnail */}
                        {item.imageUrl ? (
                          <div className="w-16 h-12 rounded-md overflow-hidden border border-slate-300 shrink-0 bg-slate-900 shadow-xs flex items-center justify-center p-0.5">
                            <img src={item.imageUrl} alt="" className="max-h-full max-w-full w-auto h-auto object-contain" />
                          </div>
                        ) : (
                          <div 
                            className="w-16 h-12 rounded-md flex items-center justify-center shrink-0 border border-slate-300 shadow-xs"
                            style={{ backgroundColor: item.backgroundColor || '#0f172a', color: item.textColor || '#ffffff' }}
                          >
                            <Sparkles size={18} style={{ color: item.accentColor || '#f43f5e' }} />
                          </div>
                        )}

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center space-x-2 flex-wrap">
                            {item.badgeText && (
                              <span 
                                className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded-xs"
                                style={{ backgroundColor: item.accentColor || '#f43f5e', color: '#ffffff' }}
                              >
                                {item.badgeText}
                              </span>
                            )}
                            <h5 className="text-xs font-bold text-slate-900 truncate">
                              {item.title}
                            </h5>
                          </div>

                          {item.subtitle && (
                            <p className="text-[10px] text-slate-500 truncate mt-0.5">
                              {item.subtitle}
                            </p>
                          )}

                          <div className="flex items-center space-x-3 text-[10px] text-slate-400 font-mono mt-1">
                            <span className="truncate max-w-[200px] text-blue-600 flex items-center space-x-1">
                              <ExternalLink size={10} />
                              <span>{item.link}</span>
                            </span>
                            <span>• CTA : <strong>{item.linkText || "Découvrir"}</strong></span>
                          </div>
                        </div>
                      </div>

                      {/* Controls */}
                      <div className="flex items-center space-x-2 shrink-0 justify-end">
                        {/* Active toggle */}
                        <button
                          type="button"
                          onClick={() => handleToggleAdItemActive(item.id)}
                          className={`px-2 py-1 text-[10px] font-bold uppercase rounded-xs transition-colors cursor-pointer ${
                            item.isActive !== false
                              ? "bg-emerald-100 text-emerald-800 hover:bg-emerald-200"
                              : "bg-slate-200 text-slate-600 hover:bg-slate-300"
                          }`}
                          title="Activer ou désactiver cette annonce"
                        >
                          {item.isActive !== false ? "Active" : "Désactivée"}
                        </button>

                        {/* Edit */}
                        <button
                          type="button"
                          onClick={() => handleOpenEditAdModal(item)}
                          className="p-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-sm transition-colors cursor-pointer"
                          title="Modifier cette annonce"
                        >
                          <Edit size={13} />
                        </button>

                        {/* Delete */}
                        <button
                          type="button"
                          onClick={() => handleDeleteAdItem(item.id)}
                          className="p-1.5 bg-white hover:bg-rose-50 text-rose-600 border border-slate-200 rounded-sm transition-colors cursor-pointer"
                          title="Supprimer cette annonce"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  ))}

                  {(adConfig.items || []).length === 0 && (
                    <div className="text-center py-8 bg-slate-50 border border-dashed border-slate-200 rounded-sm space-y-2">
                      <Megaphone size={24} className="mx-auto text-slate-400" />
                      <p className="text-xs text-slate-500 font-medium">Aucune annonce créée pour le moment.</p>
                      <button
                        type="button"
                        onClick={handleOpenAddAdModal}
                        className="px-3 py-1.5 bg-rose-600 text-white rounded-sm text-xs font-bold uppercase cursor-pointer"
                      >
                        Créer une première annonce
                      </button>
                    </div>
                  )}
                </div>
              </div>

            </div>
          ) : (
            <div className="py-12 flex flex-col items-center justify-center bg-white border border-slate-200 rounded-sm">
              <RefreshCw className="animate-spin text-slate-400 mb-2" size={24} />
              <span className="text-xs text-slate-500 uppercase tracking-wider font-bold">Chargement de la configuration des annonces...</span>
            </div>
          )}
        </div>
      )}

      {/* SUBTAB 5: MARKETPLACE (Point 2 — Adresse publique permanente) */}
      {activeSubTab === "marketplace" && (
        <div className="space-y-6">
          <div className="rounded-xl border border-blue-200 bg-gradient-to-r from-blue-50/90 via-indigo-50/70 to-white p-6 shadow-xs">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
              <div className="space-y-2 min-w-0">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold uppercase tracking-wider bg-blue-100 text-blue-700">
                  <Globe size={14} />
                  <span>Adresse publique permanente</span>
                </div>
                <h3 className="text-xl font-extrabold text-slate-900">
                  Adresse publique de la Marketplace Simplify
                </h3>
                <p className="text-sm text-slate-600 max-w-2xl leading-relaxed">
                  Cette adresse canonique unique (<span className="font-mono font-bold text-blue-700">/emplois</span>) est accessible publiquement par tous les visiteurs sans compte, sans connexion préalable et sans redirection vers la page de connexion (fonctionne parfaitement en navigation privée / incognito).
                </p>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
                <div className="px-4 py-2.5 rounded-xl bg-white border border-slate-200 text-sm font-mono text-slate-800 select-all shadow-2xs font-semibold">
                  {typeof window !== 'undefined' ? `${window.location.origin}/emplois` : '/emplois'}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopyMarketplaceUrl}
                    className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all shadow-2xs cursor-pointer ${
                      copiedMarketplaceUrl
                        ? 'bg-emerald-600 text-white'
                        : 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-200'
                    }`}
                  >
                    {copiedMarketplaceUrl ? <Check size={16} className="text-white" /> : <Copy size={16} />}
                    <span>{copiedMarketplaceUrl ? 'Lien copié !' : 'Copier le lien'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => window.open('/emplois', '_blank')}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#1457D9] hover:bg-[#0E46B4] text-white text-xs font-bold transition-all shadow-2xs cursor-pointer"
                  >
                    <ExternalLink size={16} />
                    <span>Ouvrir la Marketplace</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsShareMarketplaceOpen(true)}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition-all shadow-2xs cursor-pointer"
                  >
                    <Share2 size={16} />
                    <span>Partager la Marketplace</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Feature checklist */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="p-5 rounded-xl bg-white border border-slate-200 shadow-xs space-y-2">
              <div className="w-9 h-9 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center">
                <Globe size={18} />
              </div>
              <h4 className="text-sm font-bold text-slate-900">Accès Public & Incognito</h4>
              <p className="text-xs text-slate-500 leading-relaxed">
                Accessible à 100% des visiteurs sans obligation de créer un compte ni de se connecter. Aucune redirection indésirable.
              </p>
            </div>

            <div className="p-5 rounded-xl bg-white border border-slate-200 shadow-xs space-y-2">
              <div className="w-9 h-9 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center">
                <CheckCircle2 size={18} />
              </div>
              <h4 className="text-sm font-bold text-slate-900">Synchronisation Visuelle</h4>
              <p className="text-xs text-slate-500 leading-relaxed">
                Reprend fidèlement les bannières configurées (photos ou modèles) et les descriptions complètes de chaque opportunité.
              </p>
            </div>

            <div className="p-5 rounded-xl bg-white border border-slate-200 shadow-xs space-y-2">
              <div className="w-9 h-9 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center">
                <ArrowRight size={18} />
              </div>
              <h4 className="text-sm font-bold text-slate-900">Candidatures Directes</h4>
              <p className="text-xs text-slate-500 leading-relaxed">
                Chaque offre dispose d’un bouton « Postuler » redirigeant directement vers le formulaire interactif sécurisé (/forms/:slug/:token).
              </p>
            </div>
          </div>

          {/* CARD 1: CONFIGURATION DU CONTACT WHATSAPP OFFICIEL */}
          <div className="rounded-2xl border-2 border-emerald-500/25 bg-gradient-to-br from-emerald-50/50 via-white to-slate-50 p-6 sm:p-7 shadow-xs space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-xs font-bold uppercase tracking-wider">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  Paramètre Administrable Simplify
                </div>
                <h3 className="text-lg sm:text-xl font-black text-slate-900 flex items-center gap-2">
                  <span>Contact WhatsApp Officiel pour la Vérification des Organisations</span>
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 max-w-2xl leading-relaxed">
                  Ce numéro WhatsApp officiel est utilisé par défaut sur la page publique « Devenir une organisation autorisée sur Simplify ». Vous pouvez le modifier à tout moment ci-dessous sans intervention technique.
                </p>
              </div>

              <button
                type="button"
                onClick={handleTestWhatsAppLink}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#25D366] hover:bg-[#20BD5A] text-white text-xs font-bold shadow-xs transition-all self-start sm:self-auto cursor-pointer"
              >
                <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
                  <path d="M12.031 2C6.516 2 2.029 6.487 2.029 12.002c0 1.947.558 3.771 1.527 5.32L2 22l4.825-1.516a9.972 9.972 0 0 0 5.206 1.518c5.516 0 10.003-4.487 10.003-10.002S17.547 2 12.031 2zm0 18.283c-1.637 0-3.177-.488-4.48-1.328l-.322-.206-3.136.985.999-3.057-.221-.336A8.257 8.257 0 0 1 3.78 12c0-4.552 3.702-8.254 8.251-8.254 4.55 0 8.252 3.702 8.252 8.254 0 4.551-3.702 8.283-8.252 8.283zm4.524-6.196c-.248-.124-1.468-.724-1.696-.807-.228-.083-.393-.124-.559.124-.165.248-.642.807-.786.973-.145.165-.29.186-.538.062-.248-.124-1.048-.387-1.996-1.233-.739-.659-1.238-1.474-1.383-1.722-.145-.248-.016-.382.108-.506.112-.111.248-.29.373-.434.124-.145.165-.248.248-.414.083-.165.041-.31-.021-.434-.062-.124-.559-1.347-.766-1.844-.201-.484-.405-.418-.558-.426-.145-.008-.31-.01-.476-.01s-.434.062-.661.31c-.228.248-.869.849-.869 2.07s.89 2.4 1.014 2.566c.124.165 1.751 2.674 4.242 3.75 2.491 1.076 2.491.718 2.937.677.447-.041 1.468-.6 1.675-1.179.207-.579.207-1.076.145-1.179-.062-.103-.228-.165-.476-.289z" />
                </svg>
                <span>Tester le lien WhatsApp</span>
                <ExternalLink size={14} />
              </button>
            </div>

            {whatsappSaveSuccess && (
              <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2">
                <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
                <span>{whatsappSaveSuccess}</span>
              </div>
            )}

            {whatsappSaveError && (
              <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-semibold flex items-center gap-2">
                <AlertCircle size={16} className="text-red-600 shrink-0" />
                <span>{whatsappSaveError}</span>
              </div>
            )}

            <form onSubmit={handleSaveWhatsAppSettings} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-800 uppercase tracking-wider">
                    Numéro WhatsApp Officiel (format international) *
                  </label>
                  <div className="relative">
                    <Phone className="absolute left-3 top-2.5 w-4 h-4 text-emerald-600" />
                    <input
                      type="text"
                      required
                      value={whatsappPhone}
                      onChange={(e) => setWhatsappPhone(e.target.value)}
                      placeholder="+2290166336546"
                      className="w-full pl-9 pr-3 py-2 text-xs font-mono font-bold rounded-xl border border-slate-200 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Numéro par défaut configuré : <span className="font-mono font-bold text-emerald-700">+2290166336546</span>
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-800 uppercase tracking-wider">
                    Affichage formaté dans l'interface
                  </label>
                  <input
                    type="text"
                    value={whatsappFormatted}
                    onChange={(e) => setWhatsappFormatted(e.target.value)}
                    placeholder="+229 01 66 33 65 46"
                    className="w-full px-3 py-2 text-xs font-semibold rounded-xl border border-slate-200 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                  <p className="text-[11px] text-slate-500">
                    Format convivial affiché aux recruteurs et organisations partenaires.
                  </p>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-800 uppercase tracking-wider">
                  Message prérempli lors du clic sur le bouton *
                </label>
                <textarea
                  rows={3}
                  required
                  value={whatsappMessage}
                  onChange={(e) => setWhatsappMessage(e.target.value)}
                  placeholder="Bonjour l'équipe Simplify..."
                  className="w-full px-3 py-2.5 text-xs rounded-xl border border-slate-200 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 resize-none font-medium leading-relaxed"
                />
              </div>

              {/* Live Link Preview */}
              <div className="p-3.5 rounded-xl bg-slate-100 border border-slate-200 text-xs space-y-1 font-mono break-all text-slate-700">
                <span className="font-sans font-bold text-slate-500 uppercase text-[10px] tracking-wider block">
                  Lien généré dynamiquement :
                </span>
                <span className="text-emerald-700 select-all">
                  https://wa.me/{whatsappPhone.replace(/[^0-9]/g, '') || '2290166336546'}?text={encodeURIComponent(whatsappMessage)}
                </span>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="submit"
                  disabled={savingWhatsApp}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0B1F4D] hover:bg-[#1457D9] text-white text-xs font-bold shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                >
                  {savingWhatsApp ? (
                    <>
                      <RefreshCw size={14} className="animate-spin" />
                      <span>Enregistrement...</span>
                    </>
                  ) : (
                    <>
                      <Check size={14} />
                      <span>Enregistrer la configuration WhatsApp</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>

          {/* CARD 1B: CONFIGURATION DES PIÈCES À JOINDRE POUR LA VÉRIFICATION D'ENTREPRISE */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-7 shadow-xs space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
              <div>
                <div className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-indigo-100 text-indigo-700 text-xs font-bold uppercase tracking-wider mb-1">
                  <FileText size={12} />
                  <span>Pièces justificatives requises</span>
                </div>
                <h3 className="text-lg sm:text-xl font-black text-slate-900">
                  Configurer les pièces à joindre (Vérification d'entreprise)
                </h3>
                <p className="text-xs sm:text-sm text-slate-500">
                  Ajoutez, retirez ou définissez comme obligatoires/facultatives les pièces que l'entreprise doit joindre à sa demande de vérification.
                </p>
              </div>

              <button
                type="button"
                disabled={savingVerifDocs}
                onClick={() => persistVerificationDocsConfig(verificationDocsConfig)}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#1457D9] hover:bg-[#0E46B4] text-white text-xs font-bold shadow-2xs cursor-pointer shrink-0 disabled:opacity-50"
              >
                {savingVerifDocs ? <RefreshCw size={14} className="animate-spin" /> : <Check size={14} />}
                <span>Enregistrer les pièces</span>
              </button>
            </div>

            {verifDocsMessage && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-2">
                <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
                <span>{verifDocsMessage}</span>
              </div>
            )}

            {/* List of currently configured pieces */}
            <div className="space-y-2.5">
              {verificationDocsConfig.length === 0 ? (
                <div className="p-4 rounded-xl bg-slate-50 border border-dashed border-slate-300 text-xs text-slate-500 text-center">
                  Aucune pièce exigée pour le moment. Utilisez le formulaire ci-dessous pour ajouter une pièce à joindre.
                </div>
              ) : (
                verificationDocsConfig.map((doc) => (
                  <div
                    key={doc.id}
                    className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs sm:text-sm font-extrabold text-slate-900">{doc.name}</span>
                        <button
                          type="button"
                          onClick={() => handleToggleVerificationDocRequired(doc.id)}
                          className={`px-2.5 py-0.5 rounded text-[10px] font-extrabold border cursor-pointer transition-colors ${
                            doc.required
                              ? 'bg-red-100 text-red-700 border-red-200 hover:bg-red-200'
                              : 'bg-slate-200 text-slate-700 border-slate-300 hover:bg-slate-300'
                          }`}
                          title="Cliquez pour basculer entre Obligatoire et Facultatif"
                        >
                          {doc.required ? 'Obligatoire' : 'Facultatif'}
                        </button>
                      </div>
                      {doc.description && (
                        <p className="text-xs text-slate-500 mt-0.5">{doc.description}</p>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => handleRemoveVerificationDocConfig(doc.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold cursor-pointer shrink-0"
                    >
                      <Trash2 size={13} />
                      <span>Retirer</span>
                    </button>
                  </div>
                ))
              )}
            </div>

            {/* Form to add a new required/optional piece */}
            <div className="p-4 rounded-2xl bg-blue-50/60 border border-blue-200/80 space-y-3">
              <div className="text-xs font-extrabold text-slate-900">
                Ajouter une nouvelle pièce à joindre au formulaire de vérification :
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={newVerifDocName}
                  onChange={(e) => setNewVerifDocName(e.target.value)}
                  placeholder="Nom de la pièce (ex: Extrait RCCM, Attestation fiscale, Statuts...)"
                  className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-900"
                />
                <input
                  type="text"
                  value={newVerifDocDesc}
                  onChange={(e) => setNewVerifDocDesc(e.target.value)}
                  placeholder="Instruction / description pour l'entreprise (optionnel)"
                  className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-xs text-slate-900"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newVerifDocRequired}
                    onChange={(e) => setNewVerifDocRequired(e.target.checked)}
                    className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span>Pièce obligatoire pour valider la demande</span>
                </label>

                <button
                  type="button"
                  onClick={handleAddVerificationDocConfig}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
                >
                  <Plus size={14} />
                  <span>Ajouter cette pièce</span>
                </button>
              </div>
            </div>
          </div>

          {/* CARD 2: FILE DES DEMANDES DE VÉRIFICATION D'ORGANISATIONS */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-7 shadow-xs space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
              <div>
                <div className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-blue-100 text-blue-700 text-xs font-bold uppercase tracking-wider mb-1">
                  <Building2 size={12} />
                  <span>Accréditations & Recruteurs</span>
                </div>
                <h3 className="text-lg sm:text-xl font-black text-slate-900">
                  Dossiers de vérification d'organisations
                </h3>
                <p className="text-xs sm:text-sm text-slate-500">
                  Examinez et validez les organisations candidates pour la publication sur la Marketplace.
                </p>
              </div>

              {/* Status Filter Tabs */}
              <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-slate-100 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => {
                    setVerificationFilter('all');
                    fetchVerificationRequests('all');
                  }}
                  className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                    verificationFilter === 'all'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  Toutes ({verificationRequests.length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setVerificationFilter('pending');
                    fetchVerificationRequests('pending');
                  }}
                  className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                    verificationFilter === 'pending'
                      ? 'bg-amber-500 text-white shadow-2xs'
                      : 'text-amber-700 hover:text-amber-900'
                  }`}
                >
                  En attente
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setVerificationFilter('documents_requested');
                    fetchVerificationRequests('documents_requested');
                  }}
                  className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                    verificationFilter === 'documents_requested'
                      ? 'bg-blue-600 text-white shadow-2xs'
                      : 'text-blue-700 hover:text-blue-900'
                  }`}
                >
                  Pièces demandées
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setVerificationFilter('approved');
                    fetchVerificationRequests('approved');
                  }}
                  className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                    verificationFilter === 'approved'
                      ? 'bg-emerald-600 text-white shadow-2xs'
                      : 'text-emerald-700 hover:text-emerald-900'
                  }`}
                >
                  Approuvées
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setVerificationFilter('rejected');
                    fetchVerificationRequests('rejected');
                  }}
                  className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                    verificationFilter === 'rejected'
                      ? 'bg-rose-600 text-white shadow-2xs'
                      : 'text-rose-700 hover:text-rose-900'
                  }`}
                >
                  Rejetées
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setVerificationFilter('suspended');
                    fetchVerificationRequests('suspended');
                  }}
                  className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                    verificationFilter === 'suspended'
                      ? 'bg-slate-800 text-white shadow-2xs'
                      : 'text-slate-700 hover:text-slate-900'
                  }`}
                >
                  Suspendues
                </button>
              </div>
            </div>

            {loadingVerificationRequests ? (
              <div className="py-12 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
                <RefreshCw size={16} className="animate-spin text-[#1457D9]" />
                <span>Chargement des dossiers de vérification...</span>
              </div>
            ) : verificationRequests.length === 0 ? (
              <div className="py-12 text-center text-slate-500 text-xs space-y-2">
                <Building2 size={32} className="mx-auto text-slate-300" />
                <p className="font-semibold">Aucun dossier de vérification trouvé dans cette catégorie.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {verificationRequests.map((req) => {
                  const isSelected = selectedDossier?.id === req.id;
                  const statusLabel =
                    req.status === 'pending'
                      ? 'En attente'
                      : req.status === 'documents_requested'
                      ? 'Pièces demandées'
                      : req.status === 'approved'
                      ? 'Approuvé'
                      : req.status === 'suspended'
                      ? 'Suspendu'
                      : req.status === 'rejected'
                      ? 'Rejeté'
                      : 'Non vérifié';

                  return (
                    <div
                      key={req.id}
                      className="rounded-3xl border-2 border-emerald-500/25 bg-emerald-50/40 p-5 sm:p-6 space-y-4 shadow-sm hover:shadow-md transition-all relative overflow-hidden"
                    >
                      {/* Top Header matching exact screenshot template */}
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2 text-emerald-900 font-bold text-xs sm:text-sm">
                          <MessageSquare className="w-4 h-4 text-emerald-600 shrink-0" />
                          <span>Notification Simplify</span>
                        </div>
                        <span className="text-[11px] font-semibold text-emerald-700/80 bg-emerald-100/80 px-2 py-0.5 rounded-md">
                          {statusLabel}
                        </span>
                      </div>

                      {/* Title matching exact screenshot */}
                      <div className="space-y-1">
                        <h4 className="text-xl sm:text-2xl font-black text-emerald-950 tracking-tight leading-snug">
                          Nouvelle demande de vérification !
                        </h4>
                        <p className="text-xs text-slate-700 leading-relaxed">
                          Bonjour Administrateur,<br />
                          Une nouvelle organisation vient de soumettre une demande de vérification sur Simplify.
                        </p>
                      </div>

                      {/* Structured Details Box */}
                      <div className="space-y-1.5 text-xs text-slate-800 bg-white/70 p-3.5 rounded-2xl border border-emerald-200/60">
                        <div className="flex items-baseline gap-1.5">
                          <span className="font-black text-slate-900 min-w-28">Organisation :</span>
                          <span className="font-bold text-slate-900">{req.organizationName}</span>
                        </div>
                        <div className="flex items-baseline gap-1.5">
                          <span className="font-black text-slate-900 min-w-28">Représentant :</span>
                          <span>{req.representativeName}</span>
                        </div>
                        {req.ifuRcmNumber && (
                          <div className="flex items-baseline gap-1.5">
                            <span className="font-black text-slate-900 min-w-28">IFU / RCCM :</span>
                            <span className="font-mono font-bold text-indigo-800">{req.ifuRcmNumber}</span>
                          </div>
                        )}
                        <div className="flex items-baseline gap-1.5">
                          <span className="font-black text-slate-900 min-w-28">Pièces jointes :</span>
                          <span className="font-bold text-blue-700">
                            {Array.isArray(req.verificationAttachments) ? req.verificationAttachments.length : 0} fichier(s)
                          </span>
                        </div>
                        <div className="flex items-baseline gap-1.5">
                          <span className="font-black text-slate-900 min-w-28">Ville :</span>
                          <span>{req.city} ({req.country || 'Bénin'})</span>
                        </div>
                        {(req.formattedAddress || (req.latitude !== null && req.latitude !== undefined && req.longitude !== null && req.longitude !== undefined)) && (
                          <div className="flex items-baseline gap-1.5">
                            <span className="font-black text-slate-900 min-w-28">Géolocalisation :</span>
                            <span className="text-emerald-800 font-medium">
                              {req.formattedAddress || `${Number(req.latitude).toFixed(5)}, ${Number(req.longitude).toFixed(5)}`}
                            </span>
                          </div>
                        )}
                        <div className="flex items-baseline gap-1.5">
                          <span className="font-black text-slate-900 min-w-28">Date :</span>
                          <span>{new Date(req.createdAt).toLocaleDateString('fr-FR')}</span>
                        </div>
                        <div className="flex items-baseline gap-1.5">
                          <span className="font-black text-slate-900 min-w-28">Statut :</span>
                          <span className={`font-bold ${
                            req.status === 'pending'
                              ? 'text-amber-700'
                              : req.status === 'documents_requested'
                              ? 'text-blue-700'
                              : req.status === 'approved'
                              ? 'text-emerald-700'
                              : 'text-rose-700'
                          }`}>
                            {req.status === 'pending'
                              ? "En attente d'examen."
                              : req.status === 'documents_requested'
                              ? "Documents complémentaires demandés."
                              : req.status === 'approved'
                              ? "Approuvé et autorisé."
                              : req.status === 'suspended'
                              ? "Organisation suspendue."
                              : "Rejeté."}
                          </span>
                        </div>
                      </div>

                      {/* Callout Notice */}
                      <div className="text-xs font-bold text-emerald-900">
                        Une action administrative est nécessaire.
                      </div>

                      {/* Primary Button: Consulter le dossier dans Simplify */}
                      <div>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedDossier(isSelected ? null : req);
                            setAdminDossierNotes(req.adminNotes || '');
                          }}
                          className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-emerald-100 hover:bg-emerald-200 text-emerald-900 text-sm font-black transition-colors cursor-pointer border border-emerald-300/80 shadow-2xs"
                        >
                          <Building2 size={16} />
                          <span>{isSelected ? 'Masquer les détails du dossier' : 'Consulter le dossier dans Simplify'}</span>
                        </button>
                        <p className="text-[10px] text-slate-500 text-center mt-2 italic leading-relaxed">
                          Le bouton représente un lien sécurisé vers l'administration, pas une action de validation WhatsApp.
                        </p>
                      </div>

                      {/* Expanded Review Controls */}
                      {isSelected && (
                        <div className="pt-3 border-t border-emerald-200/80 space-y-3 bg-white p-4 rounded-2xl animate-in fade-in duration-150">
                          <div className="space-y-1 text-xs text-slate-600">
                            <div><span className="font-bold text-slate-800">E-mail :</span> {req.email}</div>
                            <div><span className="font-bold text-slate-800">Téléphone / WhatsApp :</span> {req.phone}</div>
                            {req.ifuRcmNumber && <div><span className="font-bold text-slate-800">N° IFU / RCCM :</span> {req.ifuRcmNumber}</div>}
                            {req.sector && <div><span className="font-bold text-slate-800">Secteur :</span> {req.sector}</div>}
                            {req.website && <div><span className="font-bold text-slate-800">Site :</span> <a href={req.website} target="_blank" rel="noreferrer" className="text-blue-600 underline">{req.website}</a></div>}
                            {req.formattedAddress && (
                              <div><span className="font-bold text-slate-800">Adresse Mapbox :</span> {req.formattedAddress}</div>
                            )}
                            {req.latitude !== null && req.latitude !== undefined && req.longitude !== null && req.longitude !== undefined && (
                              <div>
                                <span className="font-bold text-slate-800">Coordonnées GPS ({req.geolocationProvider || 'mapbox'}) :</span>{' '}
                                <a
                                  href={`https://www.google.com/maps?q=${req.latitude},${req.longitude}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="text-emerald-700 font-semibold underline"
                                >
                                  {Number(req.latitude).toFixed(5)}, {Number(req.longitude).toFixed(5)} (Ouvrir sur la carte)
                                </a>
                              </div>
                            )}
                            {req.description && (
                              <div className="mt-2 p-2 rounded-lg bg-slate-50 text-[11px] leading-relaxed text-slate-700">
                                {req.description}
                              </div>
                            )}
                            {Array.isArray(req.verificationAttachments) && req.verificationAttachments.length > 0 && (
                              <div className="mt-3 pt-2 border-t border-slate-100 space-y-2">
                                <div className="font-bold text-slate-800 text-xs">
                                  Pièces justificatives jointes ({req.verificationAttachments.length}) :
                                </div>
                                {req.verificationAttachments.map((att: any) => {
                                  const isImage =
                                    typeof att?.mimeType === 'string' && att.mimeType.startsWith('image/');
                                  return (
                                    <div
                                      key={att.id || att.fileName}
                                      className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2"
                                    >
                                      <div className="flex items-center gap-2.5 min-w-0">
                                        {att.dataUrl && isImage ? (
                                          <img
                                            src={att.dataUrl}
                                            alt={att.fileName || att.label}
                                            onClick={() => setPreviewAttachment(att)}
                                            className="w-10 h-10 rounded-lg object-cover border border-slate-300 shrink-0 cursor-pointer hover:opacity-90"
                                          />
                                        ) : (
                                          <div className="w-10 h-10 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center shrink-0">
                                            <FileText size={16} className="text-blue-600" />
                                          </div>
                                        )}
                                        <div className="min-w-0">
                                          <div className="font-bold text-slate-900 truncate">{att.label || att.fileName}</div>
                                          <div className="text-[10px] text-slate-500 truncate">{att.fileName}</div>
                                        </div>
                                      </div>
                                      {att.dataUrl && (
                                        <div className="flex items-center gap-1.5 shrink-0">
                                          <button
                                            type="button"
                                            onClick={() => setPreviewAttachment(att)}
                                            className="px-2.5 py-1 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-800 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                                          >
                                            <Eye size={12} />
                                            <span>Aperçu</span>
                                          </button>
                                          <a
                                            href={att.dataUrl}
                                            download={att.fileName || 'piece-justificative'}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold shrink-0"
                                          >
                                            Télécharger
                                          </a>
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>

                          <div className="space-y-1">
                            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600">
                              Note / Motif administratif (transmis à l'organisation)
                            </label>
                            <input
                              type="text"
                              value={adminDossierNotes}
                              onChange={(e) => setAdminDossierNotes(e.target.value)}
                              placeholder="Ex: Merci de fournir votre extrait RCCM ou IFU..."
                              className="w-full px-3 py-1.5 text-xs rounded-xl border border-slate-200 bg-slate-50 text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                            />
                          </div>

                          {/* Action Buttons for the Admin (All 6 statuses supported) */}
                          <div className="pt-2 flex flex-wrap items-center gap-2">
                            {req.status !== 'approved' && (
                              <button
                                type="button"
                                disabled={updatingDossierId === req.id}
                                onClick={() => handleUpdateDossierStatus(req.id, 'approved', adminDossierNotes.trim() || "Organisation validée par l'administrateur")}
                                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors cursor-pointer shadow-2xs"
                              >
                                <CheckCircle size={14} />
                                <span>Approuver</span>
                              </button>
                            )}

                            {req.status !== 'documents_requested' && (
                              <button
                                type="button"
                                disabled={updatingDossierId === req.id}
                                onClick={() => handleUpdateDossierStatus(req.id, 'documents_requested', adminDossierNotes.trim() || "Veuillez fournir les justificatifs complémentaires (RCCM / IFU).")}
                                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition-colors cursor-pointer shadow-2xs"
                              >
                                <AlertCircle size={14} />
                                <span>Demander des pièces</span>
                              </button>
                            )}

                            {req.status !== 'rejected' && (
                              <button
                                type="button"
                                disabled={updatingDossierId === req.id}
                                onClick={() => handleUpdateDossierStatus(req.id, 'rejected', adminDossierNotes.trim() || "Dossier incomplet ou non conforme")}
                                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-colors cursor-pointer shadow-2xs"
                              >
                                <X size={14} />
                                <span>Rejeter</span>
                              </button>
                            )}

                            {req.status !== 'suspended' && (
                              <button
                                type="button"
                                disabled={updatingDossierId === req.id}
                                onClick={() => handleUpdateDossierStatus(req.id, 'suspended', adminDossierNotes.trim() || "Organisation suspendue par l'administration.")}
                                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold transition-colors cursor-pointer shadow-2xs"
                              >
                                <AlertCircle size={14} />
                                <span>Suspendre</span>
                              </button>
                            )}

                            {req.status !== 'pending' && (
                              <button
                                type="button"
                                disabled={updatingDossierId === req.id}
                                onClick={() => handleUpdateDossierStatus(req.id, 'pending', adminDossierNotes.trim() || undefined)}
                                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-bold transition-colors cursor-pointer"
                              >
                                <RefreshCw size={13} />
                                <span>En attente</span>
                              </button>
                            )}

                            {/* Direct WhatsApp chat with the applicant */}
                            <button
                              type="button"
                              onClick={() => {
                                const cleanDigits = req.phone.replace(/[^0-9]/g, '');
                                const msg = `Bonjour ${req.representativeName}, concernant votre demande d'accréditation Simplify pour ${req.organizationName}...`;
                                window.open(`https://wa.me/${cleanDigits}?text=${encodeURIComponent(msg)}`, '_blank');
                              }}
                              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#25D366] hover:bg-[#20BD5A] text-white text-xs font-bold transition-colors cursor-pointer shadow-2xs ml-auto"
                            >
                              <MessageSquare size={13} />
                              <span>Contacter sur WhatsApp</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* CARD 3: MODÉRATION DES OFFRES SOUMISES À LA MARKETPLACE */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-7 shadow-xs space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
              <div>
                <div className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-amber-100 text-amber-800 text-xs font-bold uppercase tracking-wider mb-1">
                  <CheckCircle2 size={12} />
                  <span>Modération des Offres Marketplace</span>
                </div>
                <h3 className="text-lg sm:text-xl font-black text-slate-900">
                  Validation administrative des offres soumises
                </h3>
                <p className="text-xs sm:text-sm text-slate-500">
                  Les offres soumises par les organisations vérifiées sont placées en statut « En attente de validation » (pending_review) et n'apparaissent publiquement sur /emplois qu'après votre approbation.
                </p>
              </div>
              <button
                type="button"
                onClick={fetchAdminMarketplaceListings}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors cursor-pointer self-start sm:self-auto"
              >
                <RefreshCw size={14} className={loadingAdminListings ? 'animate-spin' : ''} />
                <span>Actualiser les offres</span>
              </button>
            </div>

            {loadingAdminListings ? (
              <div className="py-10 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
                <RefreshCw size={16} className="animate-spin text-blue-600" />
                <span>Chargement des offres Marketplace...</span>
              </div>
            ) : adminMarketplaceListings.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">
                Aucune offre soumise à la Marketplace pour le moment.
              </div>
            ) : (
              <div className="space-y-3">
                {adminMarketplaceListings.map((listing) => {
                  const isPendingMod = listing.moderationStatus === 'pending' || listing.status === 'pending_review';
                  const isApprovedMod = listing.moderationStatus === 'approved' && listing.status === 'published';
                  return (
                    <div
                      key={listing.id}
                      className="p-4 rounded-2xl border border-slate-200 bg-slate-50/70 flex flex-col md:flex-row md:items-center justify-between gap-4"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-black text-slate-900">{listing.title}</span>
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider ${
                              isApprovedMod
                                ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                : isPendingMod
                                ? 'bg-amber-100 text-amber-800 border border-amber-200'
                                : 'bg-rose-100 text-rose-800 border border-rose-200'
                            }`}
                          >
                            {isApprovedMod
                              ? getStatusLabel('approved', false, t, i18n.language)
                              : isPendingMod
                              ? getStatusLabel('pending_review', false, t, i18n.language)
                              : getStatusLabel(listing.moderationStatus || listing.status, false, t, i18n.language)}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 font-semibold">
                          Organisation : <span className="text-slate-900">{listing.organizationName || listing.companyName}</span> • Lieu : {listing.location || listing.locationCity || 'Cotonou'}, {listing.country || listing.locationCountry || 'Bénin'}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 flex-wrap">
                        {!isApprovedMod && (
                          <button
                            type="button"
                            disabled={moderatingListingId === listing.id}
                            onClick={() => handleModerateMarketplaceListing(listing.id, 'approved')}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors cursor-pointer shadow-2xs disabled:opacity-50"
                          >
                            <CheckCircle2 size={14} />
                            <span>Approuver et publier</span>
                          </button>
                        )}
                        {listing.moderationStatus !== 'rejected' && (
                          <button
                            type="button"
                            disabled={moderatingListingId === listing.id}
                            onClick={() => handleModerateMarketplaceListing(listing.id, 'rejected')}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-colors cursor-pointer shadow-2xs disabled:opacity-50"
                          >
                            <X size={14} />
                            <span>Rejeter l'offre</span>
                          </button>
                        )}
                        {!isPendingMod && (
                          <button
                            type="button"
                            disabled={moderatingListingId === listing.id}
                            onClick={() => handleModerateMarketplaceListing(listing.id, 'pending')}
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-900 text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
                          >
                            <span>Remettre en attente</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUBTAB 6: 3-MODEL SYSTEM ENGINE SWITCHER & ONNX DOWNLOADER (Primary Admin ONLY) */}
      {activeSubTab === "ai_models" && canTabAiModels && (
        <AdminAiModelsTab getHeaders={getHeaders} />
      )}

      {/* SUBTAB 7: AI OPERATIONS RECONCILIATION (Primary Admin ONLY) */}
      {activeSubTab === "reconciliation" && canTabAiModels && (
        <AdminReconciliationTab />
      )}

      {/* SUBTAB 7B: AI COSTS & MARGINS ANALYTICS (Primary Admin ONLY) */}
      {activeSubTab === "margins" && canTabAiModels && (
        <AdminMarginsTab />
      )}

      {/* SUBTAB 7C: FINANCIAL GUARDRAILS & AUTOMATIC ALERTS (Primary Admin ONLY) */}
      {activeSubTab === "guardrails" && canTabAiModels && (
        <AdminGuardrailsTab onAlertsChanged={setGuardrailAlertSummary} />
      )}

      {/* SUBTAB 7D: PRODUCTION READINESS AUDIT & ACCOUNTING CSV EXPORTS (Primary Admin ONLY) */}
      {activeSubTab === "readiness" && canTabAiModels && (
        <AdminReadinessTab />
      )}

      {/* SUBTAB 8: ADMINISTRATIVE COLLABORATORS (Primary Admin ONLY) */}
      {activeSubTab === "collaborators" && canTabCollaborators && (
        <AdminCollaboratorsTab />
      )}

      {/* SUBTAB 9: SECURITY, 2FA TOTP & SESSIONS */}
      {activeSubTab === "security" && (
        <AdminSecurityTab isPrimaryAdmin={isPrimaryAdmin} />
      )}

      {/* MODAL: CREATE / EDIT ANNOUNCEMENT */}
      {showAddAdModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fadeIn">
          <div className="bg-white rounded-sm border border-slate-200 shadow-2xl max-w-xl w-full p-6 space-y-4 animate-scaleUp relative max-h-[90vh] overflow-y-auto">
            
            <button
              type="button"
              onClick={() => setShowAddAdModal(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              <X size={18} />
            </button>

            <div className="flex items-center space-x-2 text-rose-600">
              <Megaphone size={20} />
              <h3 className="text-sm font-extrabold uppercase tracking-widest">
                {editingAdItem ? "Modifier l'Annonce" : "Créer une Nouvelle Annonce"}
              </h3>
            </div>

            <form onSubmit={handleSaveAdItemForm} className="space-y-4">
              
              {/* Titre */}
              <div className="space-y-1">
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-700">
                  Titre de l'Annonce <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="ex: Offre Spéciale Simplify Pro -50%"
                  value={adItemTitle}
                  onChange={(e) => setAdItemTitle(e.target.value)}
                  className="w-full bg-slate-50 text-xs text-slate-800 px-3 py-2 border border-slate-200 rounded-sm focus:outline-hidden focus:border-rose-500 transition-all font-medium"
                />
              </div>

              {/* Sous-titre */}
              <div className="space-y-1">
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-700">
                  Sous-titre / Message Explicatif
                </label>
                <input
                  type="text"
                  placeholder="ex: Débloquez l'OCR illimité, la signature multi-pages et les exports 3D"
                  value={adItemSubtitle}
                  onChange={(e) => setAdItemSubtitle(e.target.value)}
                  className="w-full bg-slate-50 text-xs text-slate-800 px-3 py-2 border border-slate-200 rounded-sm focus:outline-hidden focus:border-rose-500 transition-all font-medium"
                />
              </div>

              {/* Destination URL & CTA Text */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-700">
                    Lien / URL de Destination <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="url"
                    required
                    placeholder="https://..."
                    value={adItemLink}
                    onChange={(e) => setAdItemLink(e.target.value)}
                    className="w-full bg-slate-50 text-xs text-slate-800 px-3 py-2 border border-slate-200 rounded-sm focus:outline-hidden focus:border-rose-500 transition-all font-medium"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-700">
                    Texte du Bouton d'Action (CTA)
                  </label>
                  <input
                    type="text"
                    placeholder="ex: En profiter, Découvrir..."
                    value={adItemLinkText}
                    onChange={(e) => setAdItemLinkText(e.target.value)}
                    className="w-full bg-slate-50 text-xs text-slate-800 px-3 py-2 border border-slate-200 rounded-sm focus:outline-hidden focus:border-rose-500 transition-all font-medium"
                  />
                </div>
              </div>

              {/* Badge promotionnel */}
              <div className="space-y-1">
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-700">
                  Badge Promotionnel (Optionnel)
                </label>
                <div className="flex items-center space-x-2">
                  <input
                    type="text"
                    placeholder="ex: PROMO -50%, NOUVEAUTÉ, VIP, FLASH"
                    value={adItemBadgeText}
                    onChange={(e) => setAdItemBadgeText(e.target.value)}
                    className="flex-1 bg-slate-50 text-xs text-slate-800 px-3 py-2 border border-slate-200 rounded-sm focus:outline-hidden focus:border-rose-500 transition-all font-medium"
                  />
                  {adItemBadgeText && (
                    <span 
                      className="text-[10px] font-black uppercase px-2 py-1 rounded-xs shrink-0 shadow-xs"
                      style={{ backgroundColor: adItemAccentColor, color: '#ffffff' }}
                    >
                      {adItemBadgeText}
                    </span>
                  )}
                </div>
              </div>

              {/* IMAGE UPLOAD / URL FROM DEVICE GALLERY */}
              <div className="space-y-2 pt-1">
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-700 flex items-center justify-between">
                  <span>Image de l'Annonce (Galerie ou Lien Web)</span>
                  {adItemImageUrl && (
                    <button
                      type="button"
                      onClick={() => setAdItemImageUrl("")}
                      className="text-rose-500 hover:text-rose-700 text-[10px] font-bold lowercase underline cursor-pointer"
                    >
                      supprimer l'image
                    </button>
                  )}
                </label>

                {/* Hidden File Input */}
                <input
                  type="file"
                  ref={adFileInputRef}
                  accept="image/*"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handleAdImageUpload(file);
                  }}
                  className="hidden"
                />

                {adItemImageUrl ? (
                  <div className="flex items-center space-x-3 p-3 bg-emerald-50/70 border border-emerald-200 rounded-sm">
                    <div className="w-16 h-14 rounded-xs border border-emerald-300 shadow-xs shrink-0 bg-slate-900 flex items-center justify-center p-0.5 overflow-hidden">
                      <img 
                        src={adItemImageUrl} 
                        alt="Aperçu annonce" 
                        className="max-h-full max-w-full w-auto h-auto object-contain" 
                      />
                    </div>
                    <div className="space-y-1 flex-1 min-w-0">
                      <span className="text-xs font-bold text-emerald-900 block truncate">Image associée avec succès</span>
                      <div className="flex items-center space-x-2">
                        <button
                          type="button"
                          onClick={() => adFileInputRef.current?.click()}
                          className="px-2 py-0.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-xs text-[10px] font-bold uppercase tracking-wider cursor-pointer"
                        >
                          Changer
                        </button>
                        <button
                          type="button"
                          onClick={() => setAdItemImageUrl("")}
                          className="px-2 py-0.5 bg-rose-100 hover:bg-rose-200 text-rose-800 rounded-xs text-[10px] font-bold uppercase tracking-wider cursor-pointer"
                        >
                          Retirer
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div 
                      onClick={() => adFileInputRef.current?.click()}
                      className="border-2 border-dashed border-slate-300 hover:border-rose-500 hover:bg-rose-50/20 p-3.5 rounded-sm text-center cursor-pointer transition-all space-y-1"
                    >
                      <div className="w-7 h-7 rounded-full bg-slate-100 flex items-center justify-center mx-auto text-slate-500">
                        <ImageIcon size={15} />
                      </div>
                      <div className="text-xs font-bold text-slate-800">
                        Choisir une image dans votre galerie / appareil
                      </div>
                      <div className="text-[10px] text-slate-400">
                        Formats JPG, PNG, WebP, GIF (optimisé automatiquement)
                      </div>
                    </div>

                    {/* Direct URL Input fallback */}
                    <div className="flex items-center space-x-2">
                      <input
                        type="url"
                        placeholder="Ou collez l'URL directe d'une image (https://...)"
                        value={adItemImageUrl}
                        onChange={(e) => setAdItemImageUrl(e.target.value)}
                        className="w-full bg-slate-50 text-[11px] text-slate-800 px-3 py-1.5 border border-slate-200 rounded-sm focus:outline-hidden focus:border-rose-500 font-mono"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* COLOR THEME PRESETS & CUSTOM PICKERS */}
              <div className="space-y-2 pt-2 border-t border-slate-100">
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-700">
                  Palette de Couleurs & Thème
                </label>

                {/* Preset Themes */}
                <div className="flex flex-wrap gap-1.5 mb-3">
                  {[
                    { name: "Nuit Noire", bg: "#0f172a", text: "#f8fafc", accent: "#f43f5e" },
                    { name: "Indigo Élite", bg: "#1e1b4b", text: "#ffffff", accent: "#6366f1" },
                    { name: "Émeraude", bg: "#064e3b", text: "#ecfdf5", accent: "#10b981" },
                    { name: "Carmin VIP", bg: "#881337", text: "#fff1f2", accent: "#e11d48" },
                    { name: "Ambre Chaud", bg: "#78350f", text: "#fef3c7", accent: "#f59e0b" },
                    { name: "Violet", bg: "#581c87", text: "#faf5ff", accent: "#a855f7" }
                  ].map((preset, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        setAdItemBgColor(preset.bg);
                        setAdItemTextColor(preset.text);
                        setAdItemAccentColor(preset.accent);
                      }}
                      className="px-2 py-1 rounded-xs border text-[10px] font-bold uppercase flex items-center space-x-1.5 transition-transform hover:scale-105 cursor-pointer"
                      style={{ backgroundColor: preset.bg, color: preset.text, borderColor: preset.accent }}
                    >
                      <span className="w-2 h-2 rounded-full" style={{ backgroundColor: preset.accent }}></span>
                      <span>{preset.name}</span>
                    </button>
                  ))}
                </div>

                {/* Custom Pickers */}
                <div className="grid grid-cols-3 gap-2">
                  <div className="space-y-1">
                    <label className="block text-[9px] font-bold uppercase text-slate-600">Fond</label>
                    <div className="flex items-center space-x-1">
                      <input
                        type="color"
                        value={adItemBgColor}
                        onChange={(e) => setAdItemBgColor(e.target.value)}
                        className="h-7 w-8 cursor-pointer rounded-xs border border-slate-300"
                      />
                      <span className="text-[10px] font-mono">{adItemBgColor}</span>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[9px] font-bold uppercase text-slate-600">Texte</label>
                    <div className="flex items-center space-x-1">
                      <input
                        type="color"
                        value={adItemTextColor}
                        onChange={(e) => setAdItemTextColor(e.target.value)}
                        className="h-7 w-8 cursor-pointer rounded-xs border border-slate-300"
                      />
                      <span className="text-[10px] font-mono">{adItemTextColor}</span>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[9px] font-bold uppercase text-slate-600">Bouton/Accent</label>
                    <div className="flex items-center space-x-1">
                      <input
                        type="color"
                        value={adItemAccentColor}
                        onChange={(e) => setAdItemAccentColor(e.target.value)}
                        className="h-7 w-8 cursor-pointer rounded-xs border border-slate-300"
                      />
                      <span className="text-[10px] font-mono">{adItemAccentColor}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Active Switch */}
              <div className="flex items-center space-x-2 pt-2">
                <input
                  type="checkbox"
                  id="adItemActiveCheck"
                  checked={adItemIsActive}
                  onChange={(e) => setAdItemIsActive(e.target.checked)}
                  className="rounded-xs text-rose-600 focus:ring-rose-500 h-4 w-4 border-slate-300"
                />
                <label htmlFor="adItemActiveCheck" className="text-xs font-bold text-slate-800 cursor-pointer">
                  Activer immédiatement cette annonce dans la boucle
                </label>
              </div>

              {/* LIVE MODAL PREVIEW */}
              <div className="p-3 bg-slate-900 rounded-sm border border-slate-700 space-y-1.5">
                <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400 flex items-center space-x-1">
                  <Eye size={12} className="text-amber-400" />
                  <span>Aperçu dans la bande d'annonce :</span>
                </div>
                <div 
                  className="px-3 py-1.5 rounded-xs flex items-center justify-between gap-2 shadow-xs border border-white/10"
                  style={{ backgroundColor: adItemBgColor, color: adItemTextColor }}
                >
                  <div className="flex items-center space-x-2 min-w-0 flex-1 overflow-hidden">
                    {adItemImageUrl ? (
                      <img 
                        src={adItemImageUrl} 
                        alt="" 
                        className="w-6 h-6 object-cover rounded-2xs border border-white/30 shrink-0" 
                      />
                    ) : (
                      <div className="w-5 h-5 rounded-2xs bg-black/20 flex items-center justify-center shrink-0">
                        <Sparkles size={11} style={{ color: adItemAccentColor }} />
                      </div>
                    )}
                    {adItemBadgeText && (
                      <span 
                        className="text-[8.5px] font-black uppercase px-1.5 py-0.5 rounded-2xs shrink-0"
                        style={{ backgroundColor: adItemAccentColor, color: '#ffffff' }}
                      >
                        {adItemBadgeText}
                      </span>
                    )}
                    <span className="text-xs font-bold truncate">{adItemTitle || "Titre de l'annonce"}</span>
                    {adItemSubtitle && (
                      <span className="text-[10px] opacity-75 truncate hidden sm:inline">— {adItemSubtitle}</span>
                    )}
                  </div>
                  <span 
                    className="px-2 py-0.5 rounded-2xs text-[9.5px] font-black uppercase shrink-0 shadow-2xs"
                    style={{ backgroundColor: adItemAccentColor, color: '#ffffff' }}
                  >
                    {adItemLinkText || "Découvrir"}
                  </span>
                </div>
              </div>

              {/* Modal Actions */}
              <div className="flex justify-end space-x-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowAddAdModal(false)}
                  className="px-4 py-2 hover:bg-slate-50 text-slate-600 font-bold text-xs uppercase tracking-wider rounded-sm transition-all"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs uppercase tracking-wider rounded-sm shadow-xs flex items-center space-x-1.5 transition-all border-b border-rose-800 cursor-pointer"
                >
                  <Check size={14} />
                  <span>{editingAdItem ? "Sauvegarder les modifications" : "Enregistrer l'Annonce"}</span>
                </button>
              </div>

            </form>

          </div>
        </div>
      )}

      {/* USER CREATION MODAL */}
      {showAddUserModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fadeIn">
          <div className="bg-white rounded-sm border border-slate-200 shadow-xl max-w-md w-full p-6 space-y-4 animate-scaleUp relative">
            
            <button
              onClick={() => setShowAddUserModal(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              <X size={18} />
            </button>

            <div className="flex items-center space-x-2 text-rose-600">
              <UserPlus size={20} />
              <h3 className="text-sm font-extrabold uppercase tracking-widest">Nouveau Compte Simplify</h3>
            </div>

            <p className="text-[11px] text-slate-500 uppercase tracking-wider">
              En soumettant ce formulaire, l'utilisateur sera automatiquement enregistré et activé dans la console **Firebase Authentication**.
            </p>

            {createUserSuccess ? (
              <div className="bg-emerald-50 border-l-2 border-emerald-500 p-4 rounded-sm text-emerald-800 text-xs font-medium space-y-1.5">
                <div className="flex items-center space-x-1.5 font-bold">
                  <Check className="text-emerald-600" size={16} />
                  <span>Activation automatique Firebase réussie !</span>
                </div>
                <p>{createUserSuccess}</p>
              </div>
            ) : (
              <form onSubmit={handleCreateUser} className="space-y-4">
                
                {/* Email */}
                <div className="space-y-1">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-700">Adresse Email</label>
                  <input
                    type="email"
                    required
                    placeholder="exemple@adresse.com"
                    value={newUserEmail}
                    onChange={(e) => setNewUserEmail(e.target.value)}
                    className="w-full bg-slate-50 text-xs text-slate-800 px-3 py-2 border border-slate-200 rounded-sm focus:outline-hidden focus:border-rose-500 transition-all font-medium"
                  />
                </div>

                {/* Password */}
                <div className="space-y-1">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-700">Mot de Passe</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    placeholder="Minimum 6 caractères"
                    value={newUserPassword}
                    onChange={(e) => setNewUserPassword(e.target.value)}
                    className="w-full bg-slate-50 text-xs text-slate-800 px-3 py-2 border border-slate-200 rounded-sm focus:outline-hidden focus:border-rose-500 transition-all font-medium"
                  />
                </div>

                {/* Role & Plan */}
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-700">Rôle</label>
                    <select
                      value={newUserRole}
                      onChange={(e) => setNewUserRole(e.target.value)}
                      className="w-full bg-slate-50 text-xs text-slate-800 px-3 py-2 border border-slate-200 rounded-sm focus:outline-hidden focus:border-rose-500 transition-all font-medium"
                    >
                      <option value="standard">Standard</option>
                      <option value="admin">Administrateur</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-700">Forfait</label>
                    <select
                      value={newUserPlan}
                      onChange={(e) => setNewUserPlan(e.target.value)}
                      className="w-full bg-slate-50 text-xs text-slate-800 px-3 py-2 border border-slate-200 rounded-sm focus:outline-hidden focus:border-rose-500 transition-all font-medium"
                    >
                      <option value="Gratuit">Gratuit (Défaut)</option>
                      <option value="Pro">Pro</option>
                      <option value="Business">Business</option>
                    </select>
                  </div>
                </div>

                {/* Action buttons */}
                <div className="flex justify-end space-x-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setShowAddUserModal(false)}
                    className="px-4 py-2 hover:bg-slate-50 text-slate-600 font-bold text-xs uppercase tracking-wider rounded-sm transition-all"
                  >
                    Annuler
                  </button>
                  <button
                    type="submit"
                    disabled={creatingUser}
                    className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs uppercase tracking-wider rounded-sm shadow-xs flex items-center space-x-1.5 transition-all border-b border-rose-800 cursor-pointer"
                  >
                    {creatingUser && <RefreshCw size={12} className="animate-spin" />}
                    <span>Créer et Activer</span>
                  </button>
                </div>

              </form>
            )}

          </div>
        </div>
      )}

      {/* PLAN ADD / EDIT MODAL */}
      {showAddPlanModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fadeIn">
          <div className="bg-white rounded-sm border border-slate-200 shadow-xl max-w-lg w-full p-6 space-y-4 animate-scaleUp relative">
            
            <button
              onClick={() => setShowAddPlanModal(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              <X size={18} />
            </button>

            <div className="flex items-center space-x-2 text-rose-600">
              <CreditCard size={20} />
              <h3 className="text-sm font-extrabold uppercase tracking-widest">
                {editingPlan ? "Modifier le Forfait" : "Créer un Forfait d'abonnement"}
              </h3>
            </div>

            <form onSubmit={handleSavePlan} className="space-y-4">
              
              {/* Name */}
              <div className="space-y-1">
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-700">Nom du Forfait</label>
                <input
                  type="text"
                  required
                  placeholder="ex: Pro, Business, VIP..."
                  value={planName}
                  onChange={(e) => setPlanName(e.target.value)}
                  className="w-full bg-slate-50 text-xs text-slate-800 px-3 py-2 border border-slate-200 rounded-sm focus:outline-hidden focus:border-rose-500 transition-all font-medium"
                />
              </div>

              {/* Price & Period */}
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-700">Tarif (FCFA)</label>
                  <input
                    type="number"
                    min={0}
                    placeholder="ex: 2500"
                    value={planPrice}
                    onChange={(e) => setPlanPrice(Number(e.target.value))}
                    className="w-full bg-slate-50 text-xs text-slate-800 px-3 py-2 border border-slate-200 rounded-sm focus:outline-hidden focus:border-rose-500 transition-all font-medium"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-700">Périodicité</label>
                  <select
                    value={planPeriod}
                    onChange={(e) => setPlanPeriod(e.target.value)}
                    className="w-full bg-slate-50 text-xs text-slate-800 px-3 py-2 border border-slate-200 rounded-sm focus:outline-hidden focus:border-rose-500 transition-all font-medium"
                  >
                    <option value="mois">Mensuel</option>
                    <option value="an">Annuel</option>
                  </select>
                </div>
              </div>

              {/* Features Builder */}
              <div className="space-y-2">
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-700">Fonctionnalités Incluses</label>
                
                <div className="flex space-x-1.5">
                  <input
                    type="text"
                    placeholder="ex: OCR et Synthèse Vocale Illimités"
                    value={newFeatureText}
                    onChange={(e) => setNewFeatureText(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addFeatureToken(); } }}
                    className="flex-1 bg-slate-50 text-xs text-slate-800 px-3 py-2 border border-slate-200 rounded-sm focus:outline-hidden focus:border-rose-500 transition-all font-medium"
                  />
                  <button
                    type="button"
                    onClick={addFeatureToken}
                    className="px-3 bg-slate-850 hover:bg-slate-950 text-white rounded-sm text-xs font-bold uppercase"
                  >
                    Ajouter
                  </button>
                </div>

                {/* Features tokens list */}
                <div className="space-y-1.5 max-h-36 overflow-y-auto pt-1">
                  {planFeatures.map((feat, idx) => (
                    <div key={idx} className="flex items-center justify-between bg-slate-50 border border-slate-200 p-2 text-xs font-medium rounded-sm">
                      <span className="truncate pr-4 text-slate-800">{feat}</span>
                      <button
                        type="button"
                        onClick={() => removeFeatureToken(idx)}
                        className="text-rose-500 hover:text-rose-700 font-bold"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                  {planFeatures.length === 0 && (
                    <p className="text-[10px] text-slate-400 font-mono uppercase text-center py-2">
                      Aucune fonctionnalité ajoutée pour le moment.
                    </p>
                  )}
                </div>
              </div>

              {/* Actions */}
              <div className="flex justify-end space-x-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowAddPlanModal(false)}
                  className="px-4 py-2 hover:bg-slate-50 text-slate-600 font-bold text-xs uppercase tracking-wider rounded-sm transition-all"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={savingPlan}
                  className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs uppercase tracking-wider rounded-sm shadow-xs flex items-center space-x-1.5 transition-all border-b border-rose-800 cursor-pointer"
                >
                  {savingPlan && <RefreshCw size={12} className="animate-spin" />}
                  <span>{editingPlan ? "Sauvegarder" : "Créer le Forfait"}</span>
                </button>
              </div>

            </form>

          </div>
        </div>
      )}

      {/* Modal de demande de vérification ciblée pour un utilisateur */}
      {requestVerifTargetUser && (
        <div className="fixed inset-0 z-[260] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="bg-white border border-slate-200 rounded-xl shadow-2xl w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 bg-slate-50">
              <div className="flex items-center gap-2">
                <Building2 size={16} className="text-blue-600" />
                <span className="font-bold text-sm text-slate-900">Demander une vérification d&apos;organisation</span>
              </div>
              <button
                type="button"
                onClick={() => setRequestVerifTargetUser(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleRequestUserVerification} className="p-4 space-y-3 text-xs">
              <div className="p-2.5 rounded-lg bg-blue-50 border border-blue-200 text-blue-900">
                Destinataire : <span className="font-mono font-bold">{requestVerifTargetUser.email}</span>
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                  Nom de l&apos;organisation (optionnel)
                </label>
                <input
                  type="text"
                  value={requestVerifOrgName}
                  onChange={(e) => setRequestVerifOrgName(e.target.value)}
                  placeholder="Ex: Entreprise SARL"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-slate-50 text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                  Instructions transmises à l&apos;utilisateur
                </label>
                <textarea
                  rows={3}
                  value={requestVerifNotes}
                  onChange={(e) => setRequestVerifNotes(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-slate-50 text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setRequestVerifTargetUser(null)}
                  className="px-3.5 py-2 rounded-lg text-slate-600 hover:bg-slate-100 font-bold cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={sendingVerifRequest}
                  className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {sendingVerifRequest && <RefreshCw size={12} className="animate-spin" />}
                  <span>Envoyer la demande</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal d'aperçu d'une pièce justificative jointe */}
      {previewAttachment && (
        <div className="fixed inset-0 z-[270] flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs">
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 bg-slate-50">
              <div className="min-w-0">
                <div className="font-bold text-sm text-slate-900 truncate">
                  {previewAttachment.label || previewAttachment.fileName || 'Pièce justificative'}
                </div>
                <div className="text-[11px] text-slate-500 truncate">{previewAttachment.fileName}</div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={previewAttachment.dataUrl}
                  download={previewAttachment.fileName || 'piece-justificative'}
                  className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold"
                >
                  Télécharger
                </a>
                <button
                  type="button"
                  onClick={() => setPreviewAttachment(null)}
                  className="p-1.5 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-700 cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-auto p-4 bg-slate-100 flex items-center justify-center">
              {previewAttachment.mimeType?.startsWith('image/') ? (
                <img
                  src={previewAttachment.dataUrl}
                  alt={previewAttachment.fileName || 'Aperçu'}
                  className="max-w-full max-h-[72vh] object-contain rounded-lg shadow-sm bg-white"
                />
              ) : (
                <iframe
                  src={previewAttachment.dataUrl}
                  title={previewAttachment.fileName || 'Aperçu du document'}
                  className="w-full h-[70vh] rounded-lg border border-slate-200 bg-white"
                />
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal de partage direct de la Marketplace (WhatsApp, Facebook, LinkedIn, Telegram, etc.) */}
      <ShareModal
        isOpen={isShareMarketplaceOpen}
        onClose={() => setIsShareMarketplaceOpen(false)}
        title="Marketplace Simplify — Emplois & Opportunités"
        customUrl={typeof window !== 'undefined' ? `${window.location.origin}/emplois` : '/emplois'}
        description="Découvrez toutes les offres d'emploi, stages, formations et opportunités professionnelles sur la Marketplace Simplify."
      />
    </div>
  );
}

import React, { useState, useEffect, useCallback } from 'react';
import { saveAs } from 'file-saver';
import { buildXlsxBuffer, objectsToCsvString, rowsFromObjects } from '../lib/excelWorkbook';
import { adminFetchWithStepUp } from '../lib/adminStepUp';
import {
  Briefcase,
  GraduationCap,
  Calendar,
  Users,
  Building2,
  FileText,
  Search,
  ChevronRight,
  ChevronLeft,
  CheckCircle2,
  Copy,
  Check,
  Share2,
  QrCode,
  Eye,
  Download,
  Lock,
  Unlock,
  Archive,
  Trash2,
  BarChart3,
  Clock,
  AlertCircle,
  Plus,
  Settings,
  MessageSquare,
  History,
  Upload,
  ExternalLink,
  Sparkles,
  FolderOpen,
  UserCheck,
  Award,
  FileCheck,
  Mic,
  Presentation,
  Wrench,
  Trophy,
  UserPlus,
  Rocket,
  Handshake,
  Truck,
  Loader2,
  Filter,
  ArrowUpDown,
  Image as ImageIcon,
  EyeOff,
  RotateCcw,
  Globe,
  ShieldCheck,
  Flag,
  Database,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { getStatusLabel, getVisibilityLabel } from '../i18n';
import { authService } from '../lib/authService';
import { socket } from '../lib/socketClient';
import {
  INITIAL_FORM_CATEGORIES,
  INITIAL_FORM_TEMPLATES,
  getTemplateDefaultBanner,
  PRESET_FORM_BANNERS,
  type FormCategory,
  type FormTemplate,
  type FormConfiguration,
  type FormFieldConfig,
  type FormDocumentRequirement,
} from '../data/formTemplatesCatalog';
import PublicFormView from './PublicFormView';
import { ShareModal } from './ShareModal';
import OrganizationVerificationModal, {
  type OrganizationVerificationAccess,
} from './OrganizationVerificationModal';

type ModuleScreen =
  | 'dashboard'
  | 'library'
  | 'template_detail'
  | 'customize'
  | 'preview'
  | 'published_share'
  | 'submissions_list'
  | 'submission_detail'
  | 'form_stats'
  | 'my_marketplace'
  | 'admin_marketplace'
  | 'admin_catalog';

interface FormsRegistrationsPanelProps {
  currentUser?: any;
  onRequestUpgrade?: () => void;
  onOpenPublicMarketplace?: () => void;
  jobOfferShortcutTrigger?: number;
}

const MARKETPLACE_CATEGORY_OPTIONS = [
  { slug: 'offres-emploi', label: "Offres d'emploi" },
  { slug: 'stages-apprentissages', label: 'Stages et apprentissages' },
  { slug: 'formations-certifications', label: 'Formations et certifications' },
  { slug: 'bourses-programmes', label: 'Bourses et programmes' },
  { slug: 'evenements-conferences', label: 'Événements et conférences' },
  { slug: 'adhesions-communautes', label: 'Adhésions et communautés' },
  { slug: 'appels-projets-candidatures', label: 'Appels à projets et candidatures' },
];

const ICON_MAP: Record<string, React.ComponentType<any>> = {
  Briefcase,
  GraduationCap,
  Calendar,
  Users,
  Building2,
  FileText,
  FolderOpen,
  UserCheck,
  Sparkles,
  Award,
  FileCheck,
  Mic,
  Presentation,
  Wrench,
  Trophy,
  UserPlus,
  Rocket,
  Handshake,
  Truck,
};

const MarketplacePublicAddressSection: React.FC<{
  onOpenPublicMarketplace?: () => void;
  onOpenShareModal: () => void;
  copied: boolean;
  onCopy: () => void;
}> = ({ onOpenPublicMarketplace, onOpenShareModal, copied, onCopy }) => {
  const publicUrl = typeof window !== 'undefined' ? `${window.location.origin}/emplois` : '/emplois';

  return (
    <div className="rounded-2xl border border-blue-200 bg-gradient-to-r from-blue-50/90 via-indigo-50/70 to-white dark:from-slate-850 dark:via-blue-950/40 dark:to-slate-900 dark:border-blue-900/50 p-4 sm:p-5 shadow-xs">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-blue-100 text-blue-700 dark:bg-blue-900/60 dark:text-blue-300">
            <Globe size={12} />
            <span>Adresse publique permanente</span>
          </div>
          <h4 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
            Adresse publique de la Marketplace
          </h4>
          <p className="text-xs text-slate-600 dark:text-slate-300 max-w-2xl">
            Lien d'accès direct et permanent, accessible à tous les visiteurs sans compte ni connexion. Vos offres approuvées y sont visibles et permettent de postuler directement.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
          <div className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-mono text-slate-700 dark:text-slate-200 truncate max-w-[260px] sm:max-w-[280px] shadow-2xs select-all">
            {publicUrl}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onCopy}
              className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-all shadow-2xs cursor-pointer ${
                copied
                  ? 'bg-emerald-600 text-white'
                  : 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-200'
              }`}
              title="Copier le lien public"
            >
              {copied ? <Check size={14} className="text-white" /> : <Copy size={14} />}
              <span>{copied ? 'Lien copié !' : 'Copier le lien'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (onOpenPublicMarketplace) {
                  onOpenPublicMarketplace();
                } else {
                  window.open('/emplois', '_blank');
                }
              }}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#1457D9] hover:bg-[#0E46B4] text-white text-xs font-bold transition-all shadow-2xs cursor-pointer"
              title="Ouvrir la Marketplace publique"
            >
              <ExternalLink size={14} />
              <span>Ouvrir la Marketplace</span>
            </button>

            <button
              type="button"
              onClick={onOpenShareModal}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition-all shadow-2xs cursor-pointer"
              title="Partager la Marketplace (WhatsApp, Facebook, LinkedIn, Telegram)"
            >
              <Share2 size={14} />
              <span>Partager la Marketplace</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export const FormsRegistrationsPanel: React.FC<FormsRegistrationsPanelProps> = ({
  currentUser,
  onRequestUpgrade,
  onOpenPublicMarketplace,
  jobOfferShortcutTrigger,
}) => {
  const { t, i18n } = useTranslation();
  const [orgAccess, setOrgAccess] = useState<OrganizationVerificationAccess | null>(null);
  const [verificationModalBanner, setVerificationModalBanner] = useState<string | null>(null);
  const isAdmin = Boolean(currentUser?.role === 'admin' || orgAccess?.isSystemAdmin);

  const [screen, setScreen] = useState<ModuleScreen>('dashboard');
  const [categories, setCategories] = useState<FormCategory[]>(INITIAL_FORM_CATEGORIES);
  const [templates, setTemplates] = useState<FormTemplate[]>(INITIAL_FORM_TEMPLATES);

  // Dashboard state
  const [dashboardStats, setDashboardStats] = useState({
    totalForms: 0,
    publishedForms: 0,
    closedForms: 0,
    draftForms: 0,
    archivedForms: 0,
    totalSubmissions: 0,
    newSubmissions: 0,
    completeSubmissions: 0,
    incompleteSubmissions: 0,
  });
  const [myForms, setMyForms] = useState<any[]>([]);
  const [loadingDashboard, setLoadingDashboard] = useState<boolean>(false);

  // Library filters
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Active template & form customization
  const [selectedTemplate, setSelectedTemplate] = useState<FormTemplate | null>(null);
  const [editingForm, setEditingForm] = useState<any | null>(null);
  const [customizationValues, setCustomizationValues] = useState<Record<string, any>>({});
  const [customConfig, setCustomConfig] = useState<FormConfiguration | null>(null);
  const [showBannerPicker, setShowBannerPicker] = useState<boolean>(false);

  // Add/Exclude fields & documents interactive states
  const [addingFieldSectionId, setAddingFieldSectionId] = useState<string | null>(null);
  const [newFieldLabel, setNewFieldLabel] = useState<string>('');
  const [newFieldType, setNewFieldType] = useState<FormFieldConfig['type']>('text');
  const [newFieldOptions, setNewFieldOptions] = useState<string>('');
  const [newFieldRequired, setNewFieldRequired] = useState<boolean>(true);

  const [showAddSectionForm, setShowAddSectionForm] = useState<boolean>(false);
  const [newSectionTitle, setNewSectionTitle] = useState<string>('');

  const [showAddDocForm, setShowAddDocForm] = useState<boolean>(false);
  const [newDocName, setNewDocName] = useState<string>('');
  const [newDocDescription, setNewDocDescription] = useState<string>('');
  const [newDocRequired, setNewDocRequired] = useState<boolean>(true);
  const [newDocFormats, setNewDocFormats] = useState<string>('pdf, jpg, jpeg, png, doc, docx');

  const [isSavingForm, setIsSavingForm] = useState<boolean>(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  // Active published/selected form
  const [activeForm, setActiveForm] = useState<any | null>(null);
  const [activeMarketplaceListing, setActiveMarketplaceListing] = useState<any | null>(null);
  const [copiedLink, setCopiedLink] = useState<boolean>(false);
  const [copiedMarketplaceLink, setCopiedMarketplaceLink] = useState<boolean>(false);
  const [isShareMarketplaceOpen, setIsShareMarketplaceOpen] = useState<boolean>(false);
  const [showQrModal, setShowQrModal] = useState<boolean>(false);
  const [showVerificationModal, setShowVerificationModal] = useState<boolean>(false);

  // Voluntary Marketplace Publication state (in customize flow)
  const [publishToMarketplace, setPublishToMarketplace] = useState<boolean>(false);
  const [marketplaceCategorySlug, setMarketplaceCategorySlug] = useState<string>('offres-emploi');
  const [marketplaceContractType, setMarketplaceContractType] = useState<string>('CDI');
  const [marketplaceCountry, setMarketplaceCountry] = useState<string>('Bénin');
  const [marketplaceShortDescription, setMarketplaceShortDescription] = useState<string>('');
  const [marketplaceMissions, setMarketplaceMissions] = useState<string>('');
  const [marketplaceProfileSought, setMarketplaceProfileSought] = useState<string>('');
  const [marketplaceSkills, setMarketplaceSkills] = useState<string>('');
  const [marketplaceConditions, setMarketplaceConditions] = useState<string>('');
  const [marketplaceAdditionalInfo, setMarketplaceAdditionalInfo] = useState<string>('');
  const [marketplaceVisibility, setMarketplaceVisibility] = useState<'private_link' | 'public_marketplace' | 'suspended'>('public_marketplace');

  // Company Marketplace Listings ("Mes opportunités publiées")
  const [myMarketplaceListings, setMyMarketplaceListings] = useState<any[]>([]);
  const [loadingMyMarketplace, setLoadingMyMarketplace] = useState<boolean>(false);

  const handleCopyMarketplaceUrl = () => {
    const url = `${window.location.origin}/emplois`;
    navigator.clipboard?.writeText(url);
    setCopiedMarketplaceLink(true);
    setTimeout(() => setCopiedMarketplaceLink(false), 2500);
  };

  // Admin Marketplace Moderation & Reports & Backups
  const [adminMarketplaceTab, setAdminMarketplaceTab] = useState<'listings' | 'reports' | 'backups'>('listings');
  const [adminListings, setAdminListings] = useState<any[]>([]);
  const [adminModerationFilter, setAdminModerationFilter] = useState<string>('ALL');
  const [adminReports, setAdminReports] = useState<any[]>([]);
  const [loadingAdminMarketplace, setLoadingAdminMarketplace] = useState<boolean>(false);
  const [storageAuditResult, setStorageAuditResult] = useState<any | null>(null);
  const [lastBackupResult, setLastBackupResult] = useState<any | null>(null);
  const [restoreVerifyResult, setRestoreVerifyResult] = useState<any | null>(null);

  // Submissions state
  const [submissions, setSubmissions] = useState<any[]>([]);
  const [subSearch, setSubSearch] = useState<string>('');
  const [subStatusFilter, setSubStatusFilter] = useState<string>('ALL');
  const [subSortOrder, setSubSortOrder] = useState<'desc' | 'asc'>('desc');
  const [loadingSubmissions, setLoadingSubmissions] = useState<boolean>(false);

  // Submission detail state
  const [activeSubmissionDetail, setActiveSubmissionDetail] = useState<{
    form: any;
    submission: any;
    files: any[];
    notes: any[];
    history: any[];
  } | null>(null);
  const [newNoteText, setNewNoteText] = useState<string>('');
  const [downloadingFileId, setDownloadingFileId] = useState<string | null>(null);

  // Statistics state
  const [formStatsData, setFormStatsData] = useState<any | null>(null);

  // Admin template editor state
  const [adminEditingTemplate, setAdminEditingTemplate] = useState<FormTemplate | null>(null);

  const getAuthHeaders = useCallback(async (): Promise<Record<string, string>> => {
    const token = await authService.getFreshToken();
    if (token && token !== 'null' && token !== 'undefined') {
      return {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      };
    }
    return {
      'Content-Type': 'application/json',
    };
  }, []);

  const fetchOrganizationAccess = useCallback(async (): Promise<OrganizationVerificationAccess | null> => {
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/organization-verification/my-status', { headers, cache: 'no-store' });
      const data = await res.json();
      if (res.ok && data?.success && data?.access) {
        setOrgAccess(data.access);
        return data.access as OrganizationVerificationAccess;
      }
    } catch {}
    return null;
  }, [getAuthHeaders]);

  const fetchCatalog = useCallback(async () => {
    try {
      const res = await fetch('/api/forms/catalog');
      const data = await res.json();
      if (res.ok && data.success) {
        if (Array.isArray(data.categories) && data.categories.length > 0) {
          setCategories(data.categories);
        }
        if (Array.isArray(data.templates) && data.templates.length > 0) {
          setTemplates(data.templates);
        }
      }
    } catch {}
  }, []);

  const fetchDashboard = useCallback(async () => {
    setLoadingDashboard(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/forms/dashboard', { headers, cache: 'no-store' });
      const data = await res.json();
      if (res.ok && data.success) {
        setDashboardStats(data.stats || dashboardStats);
        setMyForms(data.forms || []);
      }
    } catch {} finally {
      setLoadingDashboard(false);
    }
  }, [getAuthHeaders]);

  useEffect(() => {
    fetchCatalog();
    fetchDashboard();
    fetchOrganizationAccess();
  }, [fetchCatalog, fetchDashboard, fetchOrganizationAccess]);

  useEffect(() => {
    const handleVerificationUpdated = (payload: any) => {
      const targetEm = payload?.email || payload?.userEmail;
      if (!targetEm || !currentUser?.email || targetEm.toLowerCase() === currentUser.email.toLowerCase()) {
        void fetchOrganizationAccess();
      }
    };
    const handleFormSubmissionCreated = (payload: any) => {
      void fetchDashboard();
      if (screen === 'submissions_list' && activeForm && (!payload?.formId || payload.formId === activeForm.id)) {
        void handleOpenSubmissions(activeForm);
      }
    };
    const handleMarketplaceUpdated = () => {
      void fetchDashboard();
      if (screen === 'my_marketplace') {
        void fetchMyMarketplaceListings();
      }
    };
    const handleFocusRefresh = () => {
      if (document.visibilityState === 'visible') {
        void fetchOrganizationAccess();
        void fetchDashboard();
      }
    };
    socket.on('verification-status-updated', handleVerificationUpdated);
    socket.on('form-submission-created', handleFormSubmissionCreated);
    socket.on('marketplace-listings-updated', handleMarketplaceUpdated);
    window.addEventListener('focus', handleFocusRefresh);
    document.addEventListener('visibilitychange', handleFocusRefresh);
    return () => {
      socket.off('verification-status-updated', handleVerificationUpdated);
      socket.off('form-submission-created', handleFormSubmissionCreated);
      socket.off('marketplace-listings-updated', handleMarketplaceUpdated);
      window.removeEventListener('focus', handleFocusRefresh);
      document.removeEventListener('visibilitychange', handleFocusRefresh);
    };
  }, [fetchOrganizationAccess, fetchDashboard, currentUser?.email, screen, activeForm]);

  const getPublicFormUrl = (formObj: any) => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    return `${origin}/forms/${formObj.slug || 'formulaire'}/${formObj.publicToken}`;
  };

  const getPublicMarketplaceListingUrl = (listingObj: any) => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    return `${origin}/emplois/${encodeURIComponent(listingObj.slug || 'opportunite')}/${encodeURIComponent(listingObj.id)}`;
  };

  const suggestMarketplaceCategoryFromTemplate = (tpl: FormTemplate): string => {
    const slug = (tpl.slug || '').toLowerCase();
    if (slug.includes('stage') || slug.includes('alternance')) return 'stages-apprentissages';
    if (tpl.categoryId === 'recrutement') return 'offres-emploi';
    if (slug.includes('bourse')) return 'bourses-programmes';
    if (tpl.categoryId === 'education') return 'formations-certifications';
    if (tpl.categoryId === 'evenements') return 'evenements-conferences';
    if (tpl.categoryId === 'associations') return 'adhesions-communautes';
    return 'appels-projets-candidatures';
  };

  const fetchMyMarketplaceListings = useCallback(async () => {
    setLoadingMyMarketplace(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/forms/marketplace/my-listings', { headers });
      const data = await res.json();
      if (res.ok && data.success) {
        setMyMarketplaceListings(data.listings || []);
      }
    } catch {} finally {
      setLoadingMyMarketplace(false);
    }
  }, [getAuthHeaders]);

  const fetchAdminMarketplaceData = useCallback(async (modFilter = adminModerationFilter) => {
    if (!isAdmin) return;
    setLoadingAdminMarketplace(true);
    try {
      const headers = await getAuthHeaders();
      const params = new URLSearchParams();
      if (modFilter && modFilter !== 'ALL') params.set('moderationStatus', modFilter);
      const [listRes, repRes] = await Promise.all([
        fetch(`/api/admin/marketplace/listings?${params.toString()}`, { headers }),
        fetch('/api/admin/marketplace/reports', { headers }),
      ]);
      const listData = await listRes.json();
      const repData = await repRes.json();
      if (listRes.ok && listData.success) setAdminListings(listData.items || []);
      if (repRes.ok && repData.success) setAdminReports(repData.reports || []);
    } catch {} finally {
      setLoadingAdminMarketplace(false);
    }
  }, [isAdmin, adminModerationFilter, getAuthHeaders]);

  const initTemplateState = (tpl: FormTemplate, preserveExistingIfSame = false, preActivateMarketplace = false) => {
    const isSameTpl = preserveExistingIfSame && selectedTemplate?.id === tpl.id && customConfig;
    const defaultBanner = getTemplateDefaultBanner(tpl);
    setSelectedTemplate(tpl);
    setEditingForm(null);
    setShowBannerPicker(false);
    setAddingFieldSectionId(null);
    setShowAddDocForm(false);
    setShowAddSectionForm(false);

    if (!isSameTpl) {
      const clonedConfig: FormConfiguration = JSON.parse(JSON.stringify(tpl.configuration));
      clonedConfig.bannerImage = clonedConfig.bannerImage || defaultBanner;
      setCustomConfig(clonedConfig);

      const defaults: Record<string, any> = {
        bannerImage: defaultBanner,
      };
      for (const field of tpl.customizationSchema || []) {
        if (field.defaultValue) {
          defaults[field.key] = field.defaultValue;
        } else if (field.key === 'contactEmail' && currentUser?.email && !currentUser.email.includes('simplify.local')) {
          defaults[field.key] = currentUser.email;
        } else if (field.key === 'organizationName') {
          if (orgAccess?.organization?.name) {
            defaults[field.key] = orgAccess.organization.name;
          } else if (currentUser?.organization && currentUser.organization !== 'Mode Hors-ligne') {
            defaults[field.key] = currentUser.organization;
          }
        }
      }
      setCustomizationValues(defaults);

      setPublishToMarketplace(preActivateMarketplace);
      setMarketplaceCategorySlug(suggestMarketplaceCategoryFromTemplate(tpl));
      setMarketplaceContractType(tpl.categoryId === 'recrutement' ? 'CDI' : 'Programme');
      setMarketplaceCountry(orgAccess?.organization?.country || 'Bénin');
      setMarketplaceShortDescription('');
      setMarketplaceMissions('');
      setMarketplaceProfileSought('');
      setMarketplaceSkills('');
      setMarketplaceConditions('');
      setMarketplaceAdditionalInfo('');
      setMarketplaceVisibility('public_marketplace');
      setActiveMarketplaceListing(null);
    } else if (preActivateMarketplace) {
      setPublishToMarketplace(true);
      setMarketplaceVisibility('public_marketplace');
    }
    setActionError(null);
  };

  /**
   * Phase 3: Shortcut « Offre d'emploi »
   * - unverified -> opens verification flow
   * - pending / documents_requested / rejected -> opens follow-up status modal
   * - suspended -> blocks submission and explains suspension
   * - approved (with authorized collaborator role) -> opens job offer form directly with Marketplace destination pre-activated
   */
  const handleTriggerJobOfferShortcut = useCallback(async () => {
    const jobTpl =
      templates.find((t) => t.id === 'tpl_recrutement_personnel') ||
      templates.find((t) => t.categoryId === 'recrutement') ||
      INITIAL_FORM_TEMPLATES[0];

    if (jobTpl) {
      initTemplateState(jobTpl, false, true);
      setScreen('customize');
    }
  }, [templates]);

  useEffect(() => {
    if (jobOfferShortcutTrigger && jobOfferShortcutTrigger > 0) {
      handleTriggerJobOfferShortcut();
    }
  }, [jobOfferShortcutTrigger]);

  const handleOpenTemplateDetail = (tpl: FormTemplate) => {
    initTemplateState(tpl, false, false);
    setScreen('template_detail');
  };

  const handleSelectTemplateForUse = (tpl: FormTemplate, preserveFromDetail = false) => {
    initTemplateState(tpl, preserveFromDetail, false);
    setScreen('customize');
  };

  const handleEditExistingForm = async (formObj: any) => {
    const tpl = templates.find(t => t.id === formObj.templateId) || INITIAL_FORM_TEMPLATES[0];
    setSelectedTemplate(tpl);
    setEditingForm(formObj);
    const savedVals = { ...(formObj.customizationValues || {}) };
    const defaultBanner =
      savedVals.bannerImage ||
      formObj.configurationSnapshot?.bannerImage ||
      getTemplateDefaultBanner(tpl);
    savedVals.bannerImage = defaultBanner;
    setCustomizationValues(savedVals);

    const savedCustomConfig: FormConfiguration = savedVals._customConfig
      ? JSON.parse(JSON.stringify(savedVals._customConfig))
      : formObj.configurationSnapshot
      ? JSON.parse(JSON.stringify(formObj.configurationSnapshot))
      : JSON.parse(JSON.stringify(tpl.configuration));
    savedCustomConfig.bannerImage = defaultBanner;
    setCustomConfig(savedCustomConfig);

    // Check if this form already has a Marketplace listing
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/forms/marketplace/my-listings', { headers });
      const data = await res.json();
      const existingMp = (data.listings || []).find((l: any) => l.formId === formObj.id);
      if (existingMp) {
        setPublishToMarketplace(existingMp.visibility === 'public_marketplace');
        setMarketplaceCategorySlug(existingMp.categorySlug || suggestMarketplaceCategoryFromTemplate(tpl));
        setMarketplaceContractType(existingMp.contractOrProgramType || 'CDI');
        setMarketplaceCountry(existingMp.country || 'Bénin');
        setMarketplaceShortDescription(existingMp.shortDescription || '');
        setMarketplaceMissions(existingMp.missions || '');
        setMarketplaceProfileSought(existingMp.profileSought || '');
        setMarketplaceSkills(Array.isArray(existingMp.skillsRequired) ? existingMp.skillsRequired.join(', ') : '');
        setMarketplaceConditions(existingMp.conditions || '');
        setMarketplaceAdditionalInfo(existingMp.additionalInfo || '');
        setMarketplaceVisibility(existingMp.visibility || 'public_marketplace');
        setActiveMarketplaceListing(existingMp);
      } else {
        setPublishToMarketplace(false);
        setMarketplaceCategorySlug(suggestMarketplaceCategoryFromTemplate(tpl));
        setActiveMarketplaceListing(null);
      }
    } catch {
      setPublishToMarketplace(false);
    }

    setShowBannerPicker(false);
    setAddingFieldSectionId(null);
    setShowAddDocForm(false);
    setActionError(null);
    setScreen('customize');
  };

  const validateCustomization = (): boolean => {
    if (!selectedTemplate) return false;
    for (const field of selectedTemplate.customizationSchema) {
      if (field.required) {
        const val = customizationValues[field.key];
        if (!val || String(val).trim() === '') {
          setActionError(`Veuillez renseigner le champ obligatoire : « ${field.label} ».`);
          return false;
        }
      }
    }
    setActionError(null);
    return true;
  };

  const handleSaveOrPublishForm = async (
    publishNow: boolean,
    mode?: 'private_link' | 'marketplace'
  ) => {
    if (!selectedTemplate) return;
    if (!validateCustomization()) return;

    const effectiveConfig: FormConfiguration = customConfig
      ? JSON.parse(JSON.stringify(customConfig))
      : JSON.parse(JSON.stringify(selectedTemplate.configuration));

    const activeSections = (effectiveConfig.sections || [])
      .map(s => ({ ...s, fields: (s.fields || []).filter(f => !f.excluded) }))
      .filter(s => s.fields.length > 0);
    if (activeSections.length === 0) {
      setActionError('Veuillez conserver au moins une information à demander aux candidats.');
      return;
    }

    const bannerUrl =
      customizationValues.bannerImage ||
      effectiveConfig.bannerImage ||
      getTemplateDefaultBanner(selectedTemplate);
    effectiveConfig.bannerImage = bannerUrl;

    const payloadCustValues = {
      ...customizationValues,
      bannerImage: bannerUrl,
      _customConfig: effectiveConfig,
    };

    const isMarketplaceSubmit =
      publishNow &&
      (mode === 'marketplace' ||
        (!mode && publishToMarketplace && marketplaceVisibility === 'public_marketplace'));
    const isPrivateLinkSubmit = publishNow && mode === 'private_link';

    if (isMarketplaceSubmit) {
      setPublishToMarketplace(true);
      setMarketplaceVisibility('public_marketplace');
    } else if (isPrivateLinkSubmit) {
      setPublishToMarketplace(false);
      setMarketplaceVisibility('private_link');
    }

    setIsSavingForm(true);
    setActionError(null);
    try {
      // Check organization verification ONLY when the user clicks "Soumettre mon offre" (Marketplace)
      if (isMarketplaceSubmit) {
        const latestAccess = (await fetchOrganizationAccess()) || orgAccess;
        if (!latestAccess?.canSubmitMarketplaceOffer) {
          setVerificationModalBanner(
            `${
              latestAccess?.denialMessage ||
              "Votre entreprise doit être vérifiée pour publier une offre sur la Marketplace."
            } Vos informations saisies pour cette offre sont intégralement conservées : veuillez renseigner et soumettre le formulaire de vérification ci-dessous.`
          );
          setShowVerificationModal(true);
          setIsSavingForm(false);
          return;
        }
      }

      const headers = await getAuthHeaders();
      let savedForm: any = null;

      const shouldIncludeMarketplacePayload =
        isMarketplaceSubmit || isPrivateLinkSubmit || publishToMarketplace || Boolean(activeMarketplaceListing);

      const marketplaceOptionsPayload = shouldIncludeMarketplacePayload
        ? {
            publishToMarketplace: Boolean(isMarketplaceSubmit),
            visibility: isMarketplaceSubmit ? 'public_marketplace' : 'private_link',
            categoryId: marketplaceCategorySlug,
            title: customizationValues.jobTitle || customizationValues.operationTitle || editingForm?.title || selectedTemplate?.name,
            organizationName: customizationValues.organizationName || editingForm?.organizationName || 'Mon Organisation',
            logoDataUrl: customizationValues.organizationLogo || null,
            bannerDataUrl: bannerUrl || null,
            location: customizationValues.location || customizationValues.city || '',
            country: marketplaceCountry || 'Bénin',
            employmentType: marketplaceContractType || 'CDI',
            description: marketplaceShortDescription || customizationValues.description || editingForm?.description || '',
            shortDescription: marketplaceShortDescription || customizationValues.description || editingForm?.description || '',
            fullDescription: customizationValues.description || marketplaceShortDescription || editingForm?.description || '',
            missions: marketplaceMissions || null,
            profileSought: marketplaceProfileSought || null,
            skills: marketplaceSkills || null,
            conditions: marketplaceConditions || null,
            additionalInfo: marketplaceAdditionalInfo || null,
            startsAt: customizationValues.startsAt || null,
            applicationDeadline: customizationValues.closesAt || null,
          }
        : undefined;

      if (editingForm) {
        const res = await fetch(`/api/forms/${editingForm.id}`, {
          method: 'PUT',
          headers,
          body: JSON.stringify({
            customizationValues: payloadCustValues,
            customConfiguration: effectiveConfig,
            status: publishNow ? 'published' : editingForm.status,
            closesAt: customizationValues.closesAt || null,
            maxSubmissions: customizationValues.maxSubmissions
              ? Number(customizationValues.maxSubmissions)
              : null,
            marketplaceOptions: marketplaceOptionsPayload,
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          if (data.code && String(data.code).startsWith('ORGANIZATION_')) {
            setVerificationModalBanner(
              `${data.error} Vos modifications sur ce formulaire sont intégralement conservées.`
            );
            setShowVerificationModal(true);
          }
          throw new Error(data.error || 'Erreur lors de la mise à jour du formulaire.');
        }
        savedForm = data.form;
        setActiveMarketplaceListing(data.marketplaceListing || null);
      } else {
        const res = await fetch('/api/forms', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            templateId: selectedTemplate.id,
            customizationValues: payloadCustValues,
            customConfiguration: effectiveConfig,
            publishNow,
            marketplaceOptions: marketplaceOptionsPayload,
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          if (data.code && String(data.code).startsWith('ORGANIZATION_')) {
            setVerificationModalBanner(
              `${data.error} Votre formulaire saisi reste conservé à l'écran : vous pouvez faire vérifier votre organisation ou le publier en lien privé uniquement.`
            );
            setShowVerificationModal(true);
          }
          throw new Error(data.error || 'Erreur lors de la génération du formulaire.');
        }
        savedForm = data.form;
        setActiveMarketplaceListing(data.marketplaceListing || null);
      }

      setActiveForm(savedForm);
      setScreen(publishNow ? 'published_share' : 'dashboard');
      try {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } catch {}
      fetchDashboard();
    } catch (e: any) {
      setActionError(e.message || 'Erreur lors de l’enregistrement.');
    } finally {
      setIsSavingForm(false);
    }
  };

  const handleChangeFormStatus = async (
    formId: string,
    newStatus: 'published' | 'closed' | 'archived'
  ) => {
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/forms/${formId}`, {
        method: 'PUT',
        headers,
        body: JSON.stringify({ status: newStatus }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        if (activeForm?.id === formId) setActiveForm(data.form);
        await fetchDashboard();
        setActionSuccess(
          newStatus === 'published'
            ? 'Formulaire publié et ouvert aux inscriptions.'
            : newStatus === 'closed'
            ? 'Inscriptions fermées pour ce formulaire.'
            : 'Formulaire archivé.'
        );
        setTimeout(() => setActionSuccess(null), 3000);
      }
    } catch {}
  };

  const handleDeleteForm = async (formId: string) => {
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/forms/${formId}`, {
        method: 'DELETE',
        headers,
      });
      if (res.ok) {
        await fetchDashboard();
      }
    } catch {}
  };

  const handleOpenSubmissions = useCallback(
    async (
      formObj: any,
      search = subSearch,
      status = subStatusFilter,
      sort = subSortOrder
    ) => {
      setActiveForm(formObj);
      setScreen('submissions_list');
      setLoadingSubmissions(true);
      try {
        const headers = await getAuthHeaders();
        const params = new URLSearchParams({
          search,
          status,
          sortOrder: sort,
        });
        const res = await fetch(`/api/forms/${formObj.id}/submissions?${params.toString()}`, {
          headers,
        });
        const data = await res.json();
        if (res.ok && data.success) {
          setSubmissions(data.submissions || []);
        }
      } catch {} finally {
        setLoadingSubmissions(false);
      }
    },
    [subSearch, subStatusFilter, subSortOrder]
  );

  const [previewAttachment, setPreviewAttachment] = useState<{
    originalFilename: string;
    mimeType: string;
    blobUrl: string;
  } | null>(null);
  const [previewingFileId, setPreviewingFileId] = useState<string | null>(null);

  const dataUrlToBlobUrl = (dataUrl: string, fallbackMime = 'application/octet-stream'): string => {
    if (!dataUrl.startsWith('data:')) return dataUrl;
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx === -1) return dataUrl;
    const meta = dataUrl.slice(5, commaIdx);
    const mime = meta.split(';')[0] || fallbackMime;
    const isBase64 = meta.includes(';base64');
    const raw = dataUrl.slice(commaIdx + 1);
    const bytes = isBase64 ? atob(raw) : decodeURIComponent(raw);
    const arr = new Uint8Array(bytes.length);
    for (let i = 0; i < bytes.length; i++) arr[i] = bytes.charCodeAt(i);
    return URL.createObjectURL(new Blob([arr], { type: mime }));
  };

  const handleOpenSubmissionDetail = async (submissionId: string) => {
    setActionError(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/forms/submissions/${submissionId}`, { headers, cache: 'no-store' });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setActionError(data?.error || 'Impossible d’ouvrir ce dossier candidat.');
        return;
      }
      setActiveSubmissionDetail({
        form: data.form,
        submission: data.submission,
        files: data.files || [],
        notes: data.notes || [],
        history: data.history || [],
      });
      setScreen('submission_detail');
    } catch (err: any) {
      setActionError(err?.message || 'Erreur réseau lors du chargement du dossier candidat.');
    }
  };

  const handleUpdateSubmissionStatus = async (submissionId: string, status: string) => {
    setActionError(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/forms/submissions/${submissionId}/status`, {
        method: 'PUT',
        headers,
        body: JSON.stringify({ status }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setActionError(data?.error || 'Impossible de mettre à jour le statut.');
        return;
      }
      if (activeSubmissionDetail) {
        setActiveSubmissionDetail({
          ...activeSubmissionDetail,
          submission: { ...activeSubmissionDetail.submission, ...data.submission },
          history: [data.historyItem, ...activeSubmissionDetail.history],
        });
        fetchDashboard();
      }
    } catch (err: any) {
      setActionError(err?.message || 'Erreur lors de la mise à jour du statut.');
    }
  };

  const handleAddSubmissionNote = async () => {
    if (!activeSubmissionDetail || !newNoteText.trim()) return;
    setActionError(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(
        `/api/forms/submissions/${activeSubmissionDetail.submission.id}/notes`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify({ content: newNoteText.trim() }),
        }
      );
      const data = await res.json();
      if (!res.ok || !data.success) {
        setActionError(data?.error || "Impossible d'ajouter la note interne.");
        return;
      }
      setActiveSubmissionDetail({
        ...activeSubmissionDetail,
        notes: [data.note, ...activeSubmissionDetail.notes],
      });
      setNewNoteText('');
    } catch (err: any) {
      setActionError(err?.message || "Erreur lors de l'ajout de la note.");
    }
  };

  const handleDownloadPrivateFile = async (fileId: string, filename: string) => {
    setDownloadingFileId(fileId);
    setActionError(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/forms/files/${fileId}/download`, { headers, cache: 'no-store' });
      const data = await res.json();
      if (!res.ok || !data.success || !data.file?.fileData) {
        setActionError(data?.error || 'Impossible de télécharger cette pièce jointe.');
        return;
      }
      const blobUrl = dataUrlToBlobUrl(data.file.fileData, data.file.mimeType);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = data.file.originalFilename || filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      if (blobUrl.startsWith('blob:')) {
        setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
      }
    } catch (err: any) {
      setActionError(err?.message || 'Erreur lors du téléchargement du fichier.');
    } finally {
      setDownloadingFileId(null);
    }
  };

  const handlePreviewPrivateFile = async (fileId: string, filename: string) => {
    setPreviewingFileId(fileId);
    setActionError(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/forms/files/${fileId}/download`, { headers, cache: 'no-store' });
      const data = await res.json();
      if (!res.ok || !data.success || !data.file?.fileData) {
        setActionError(data?.error || 'Impossible de prévisualiser cette pièce jointe.');
        return;
      }
      if (previewAttachment?.blobUrl?.startsWith('blob:')) {
        URL.revokeObjectURL(previewAttachment.blobUrl);
      }
      const blobUrl = dataUrlToBlobUrl(data.file.fileData, data.file.mimeType);
      setPreviewAttachment({
        originalFilename: data.file.originalFilename || filename,
        mimeType: data.file.mimeType || 'application/octet-stream',
        blobUrl,
      });
    } catch (err: any) {
      setActionError(err?.message || 'Erreur lors de la prévisualisation du fichier.');
    } finally {
      setPreviewingFileId(null);
    }
  };

  const handleOpenFormStats = async (formObj: any) => {
    setActiveForm(formObj);
    setScreen('form_stats');
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/forms/${formObj.id}/stats`, { headers });
      const data = await res.json();
      if (res.ok && data.success) {
        setFormStatsData(data);
      }
    } catch {}
  };

  const handleExportSubmissions = async (format: 'csv' | 'xlsx') => {
    if (!activeForm || submissions.length === 0) return;
    const rows = submissions.map(s => {
      const row: Record<string, any> = {
        Référence: s.referenceNumber,
        Candidat: s.candidateName,
        Email: s.candidateEmail || '',
        Téléphone: s.candidatePhone || '',
        Statut: s.status,
        'Date de soumission': new Date(s.submittedAt).toLocaleString('fr-FR'),
        'Pièces jointes': s.filesCount || 0,
      };
      if (s.answers && typeof s.answers === 'object') {
        for (const [k, v] of Object.entries(s.answers)) {
          row[k] = String(v ?? '');
        }
      }
      return row;
    });

    const safeName = (activeForm.slug || 'inscriptions').replace(/[^a-z0-9-_]/gi, '_');
    if (format === 'csv') {
      const csvStr = objectsToCsvString(rows);
      const blob = new Blob([csvStr], { type: 'text/csv;charset=utf-8' });
      saveAs(blob, `${safeName}_inscriptions.csv`);
    } else {
      const { headers, rows: matrixRows } = rowsFromObjects(rows);
      const xlsxBuf = await buildXlsxBuffer([
        {
          name: 'Inscriptions',
          rows: headers.length > 0 ? [headers, ...matrixRows] : [],
          autoColumnWidth: true,
        },
      ]);
      const blob = new Blob([xlsxBuf as BlobPart], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      saveAs(blob, `${safeName}_inscriptions.xlsx`);
    }
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setCustomizationValues(prev => ({
        ...prev,
        organizationLogo: String(reader.result || ''),
      }));
    };
    reader.readAsDataURL(file);
  };

  const handleBannerUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      setCustomizationValues(prev => ({ ...prev, bannerImage: dataUrl }));
      setCustomConfig(prev => (prev ? { ...prev, bannerImage: dataUrl } : prev));
      setShowBannerPicker(false);
    };
    reader.readAsDataURL(file);
  };

  const handleSelectPresetBanner = (url: string) => {
    setCustomizationValues(prev => ({ ...prev, bannerImage: url }));
    setCustomConfig(prev => (prev ? { ...prev, bannerImage: url } : prev));
    setShowBannerPicker(false);
  };

  const handleResetDefaultBanner = () => {
    if (!selectedTemplate) return;
    const defUrl = getTemplateDefaultBanner(selectedTemplate);
    setCustomizationValues(prev => ({ ...prev, bannerImage: defUrl }));
    setCustomConfig(prev => (prev ? { ...prev, bannerImage: defUrl } : prev));
    setShowBannerPicker(false);
  };

  const handleToggleExcludeField = (sectionId: string, fieldId: string) => {
    setCustomConfig(prev => {
      if (!prev) return prev;
      return {
        ...prev,
        sections: prev.sections.map(sec => {
          if (sec.id !== sectionId) return sec;
          return {
            ...sec,
            fields: sec.fields.map(f =>
              f.id === fieldId ? { ...f, excluded: !f.excluded } : f
            ),
          };
        }),
      };
    });
  };

  const handleDeleteCustomField = (sectionId: string, fieldId: string) => {
    setCustomConfig(prev => {
      if (!prev) return prev;
      return {
        ...prev,
        sections: prev.sections.map(sec => {
          if (sec.id !== sectionId) return sec;
          return {
            ...sec,
            fields: sec.fields.filter(f => f.id !== fieldId),
          };
        }),
      };
    });
  };

  const handleToggleFieldRequired = (sectionId: string, fieldId: string) => {
    setCustomConfig(prev => {
      if (!prev) return prev;
      return {
        ...prev,
        sections: prev.sections.map(sec => {
          if (sec.id !== sectionId) return sec;
          return {
            ...sec,
            fields: sec.fields.map(f =>
              f.id === fieldId ? { ...f, required: !f.required } : f
            ),
          };
        }),
      };
    });
  };

  const handleAddCustomFieldToSection = (sectionId: string) => {
    if (!newFieldLabel.trim()) return;
    const slugId =
      'custom_' +
      newFieldLabel
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '_')
        .slice(0, 24) +
      '_' +
      Math.random().toString(36).slice(2, 6);

    const parsedOptions =
      newFieldType === 'select' || newFieldType === 'radio'
        ? newFieldOptions
            .split(',')
            .map(o => o.trim())
            .filter(Boolean)
        : undefined;

    const newField: FormFieldConfig = {
      id: slugId,
      label: newFieldLabel.trim(),
      type: newFieldType,
      required: newFieldRequired,
      options: parsedOptions && parsedOptions.length > 0 ? parsedOptions : ['Option 1', 'Option 2'],
      isCustom: true,
      excluded: false,
    };

    setCustomConfig(prev => {
      if (!prev) return prev;
      return {
        ...prev,
        sections: prev.sections.map(sec =>
          sec.id === sectionId
            ? { ...sec, fields: [...sec.fields, newField] }
            : sec
        ),
      };
    });

    setNewFieldLabel('');
    setNewFieldOptions('');
    setNewFieldType('text');
    setNewFieldRequired(true);
    setAddingFieldSectionId(null);
  };

  const handleAddCustomSection = () => {
    if (!newSectionTitle.trim()) return;
    const secId = 'sec_custom_' + Math.random().toString(36).slice(2, 7);
    setCustomConfig(prev => {
      if (!prev) return prev;
      return {
        ...prev,
        sections: [
          ...prev.sections,
          {
            id: secId,
            title: newSectionTitle.trim(),
            isCustom: true,
            fields: [],
          },
        ],
      };
    });
    setNewSectionTitle('');
    setShowAddSectionForm(false);
    setAddingFieldSectionId(secId);
  };

  const handleToggleExcludeDocument = (docId: string) => {
    setCustomConfig(prev => {
      if (!prev) return prev;
      return {
        ...prev,
        documents: prev.documents.map(d =>
          d.id === docId ? { ...d, excluded: !d.excluded } : d
        ),
      };
    });
  };

  const handleDeleteCustomDocument = (docId: string) => {
    setCustomConfig(prev => {
      if (!prev) return prev;
      return {
        ...prev,
        documents: prev.documents.filter(d => d.id !== docId),
      };
    });
  };

  const handleToggleDocumentRequired = (docId: string) => {
    setCustomConfig(prev => {
      if (!prev) return prev;
      return {
        ...prev,
        documents: prev.documents.map(d =>
          d.id === docId ? { ...d, required: !d.required } : d
        ),
      };
    });
  };

  const handleAddCustomDocument = () => {
    if (!newDocName.trim()) return;
    const docId =
      'doc_custom_' +
      newDocName
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '_')
        .slice(0, 20) +
      '_' +
      Math.random().toString(36).slice(2, 6);

    const formats = newDocFormats
      .split(',')
      .map(s => s.trim().toLowerCase().replace(/^\./, ''))
      .filter(Boolean);

    const newDoc: FormDocumentRequirement = {
      id: docId,
      name: newDocName.trim(),
      description: newDocDescription.trim() || 'Joignez un fichier lisible et à jour.',
      required: newDocRequired,
      allowedFormats: formats.length > 0 ? formats : ['pdf', 'jpg', 'jpeg', 'png', 'doc', 'docx'],
      maxSizeMb: 10,
      maxFiles: 2,
      isCustom: true,
      excluded: false,
    };

    setCustomConfig(prev => {
      if (!prev) return prev;
      return {
        ...prev,
        documents: [...prev.documents, newDoc],
      };
    });

    setNewDocName('');
    setNewDocDescription('');
    setNewDocRequired(true);
    setShowAddDocForm(false);
  };

  const renderBannerAndStructureEditor = () => {
    if (!selectedTemplate) return null;
    const cfg = customConfig || selectedTemplate.configuration;
    const activeBanner =
      customizationValues.bannerImage ||
      cfg.bannerImage ||
      getTemplateDefaultBanner(selectedTemplate);

    const includedFieldsCount = cfg.sections.reduce(
      (acc, s) => acc + s.fields.filter(f => !f.excluded).length,
      0
    );
    const includedDocsCount = cfg.documents.filter(d => !d.excluded).length;

    return (
      <div className="space-y-5">
        {/* 1. BANNIÈRE DU MODÈLE & PERSONNALISATION DE LA BANNIÈRE */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden bg-slate-50 dark:bg-slate-900/50">
          <div className="relative h-40 sm:h-52 w-full bg-gradient-to-r from-slate-900 via-blue-950 to-slate-900 overflow-hidden flex items-center justify-center">
            <img
              src={activeBanner}
              alt={selectedTemplate.name}
              className={`w-full h-full object-center ${
                activeBanner.startsWith('data:image/svg+xml')
                  ? 'object-contain sm:object-cover'
                  : 'object-cover'
              }`}
            />
          </div>

          {/* Barre de campagne Simplify + Actions de personnalisation de la bannière */}
          <div className="p-3.5 bg-slate-900 text-white border-t border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
                <Sparkles size={12} className="text-amber-400 shrink-0" />
                <span>Formulaire réalisé par Simplify • Bannière officielle</span>
              </div>
              <h4 className="text-xs sm:text-sm font-extrabold text-white mt-0.5">
                {customizationValues.jobTitle ||
                  customizationValues.operationTitle ||
                  selectedTemplate.name}
              </h4>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="min-h-[36px] px-3 py-1.5 rounded-xl bg-white text-slate-900 hover:bg-blue-50 text-xs font-extrabold cursor-pointer inline-flex items-center justify-center gap-1.5 shadow-xs">
                <Upload size={13} className="text-blue-600 shrink-0" />
                <span>Changer la bannière</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleBannerUpload}
                />
              </label>
              <button
                type="button"
                onClick={() => setShowBannerPicker(prev => !prev)}
                className="min-h-[36px] px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 text-xs font-bold inline-flex items-center justify-center gap-1.5"
              >
                <ImageIcon size={13} className="shrink-0" />
                <span>Modèles de bannières</span>
              </button>
              <button
                type="button"
                onClick={handleResetDefaultBanner}
                className="min-h-[36px] px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 text-xs font-bold inline-flex items-center justify-center gap-1"
                title="Rétablir la bannière par défaut du modèle"
              >
                <RotateCcw size={12} className="shrink-0" />
                <span>Par défaut</span>
              </button>
            </div>
          </div>

          {showBannerPicker && (
            <div className="p-3.5 bg-white dark:bg-slate-800 border-t border-slate-200 dark:border-slate-700 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold text-slate-700 dark:text-slate-200">
                  Choisissez une bannière parmi la galerie ou importez votre propre image :
                </span>
                <button
                  type="button"
                  onClick={() => setShowBannerPicker(false)}
                  className="text-xs font-bold text-slate-500 hover:text-slate-800"
                >
                  Fermer
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {PRESET_FORM_BANNERS.map(b => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => handleSelectPresetBanner(b.url)}
                    className={`group rounded-xl overflow-hidden border-2 text-left transition-all ${
                      activeBanner === b.url
                        ? 'border-blue-600 ring-2 ring-blue-500/30'
                        : 'border-slate-200 dark:border-slate-700 hover:border-blue-400'
                    }`}
                  >
                    <div className="h-20 w-full overflow-hidden bg-gradient-to-r from-slate-900 via-blue-950 to-slate-900">
                      <img src={b.url} alt={b.label} className="w-full h-full object-contain object-center" />
                    </div>
                    <div className="p-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-200 truncate bg-white dark:bg-slate-800">
                      {b.label}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* 2. SECTIONS & INFORMATIONS DEMANDÉES (EXCLURE OU AJOUTER) */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                Informations demandées aux candidats ({includedFieldsCount} actives)
              </h4>
              <p className="text-[11px] text-slate-500">
                Vous pouvez exclure certaines informations (ex: Nom, Prénom, Pays...) ou en ajouter d’autres selon vos besoins.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowAddSectionForm(prev => !prev)}
              className="btn-compact px-3 py-1.5 h-8 rounded-lg border border-blue-200 bg-blue-50 text-blue-700 text-xs font-extrabold flex items-center gap-1"
            >
              <Plus size={13} />
              <span>Ajouter une section</span>
            </button>
          </div>

          {showAddSectionForm && (
            <div className="p-3.5 rounded-xl bg-blue-50/70 dark:bg-slate-800 border border-blue-200 dark:border-slate-700 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <input
                type="text"
                value={newSectionTitle}
                onChange={e => setNewSectionTitle(e.target.value)}
                placeholder="Titre de la nouvelle section (ex: Informations complémentaires)"
                className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs font-semibold"
              />
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleAddCustomSection}
                  className="btn-compact btn-primary px-3.5 py-2 h-8 rounded-lg bg-blue-600 text-white text-xs font-bold"
                >
                  Créer la section
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddSectionForm(false)}
                  className="btn-compact px-2.5 py-2 h-8 rounded-lg border border-slate-300 text-xs font-bold"
                >
                  Annuler
                </button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3.5">
            {cfg.sections.map((sec, idx) => (
              <div
                key={sec.id}
                className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200/80 dark:border-slate-700">
                  <div className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white">
                    {idx + 1}. {sec.title}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setAddingFieldSectionId(addingFieldSectionId === sec.id ? null : sec.id);
                      setNewFieldLabel('');
                    }}
                    className="btn-compact px-2.5 py-1 h-7 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold flex items-center gap-1"
                  >
                    <Plus size={12} />
                    <span>Ajouter une information</span>
                  </button>
                </div>

                {/* List of fields in this section */}
                <div className="space-y-2">
                  {sec.fields.map(f => {
                    const isExcluded = Boolean(f.excluded);
                    return (
                      <div
                        key={f.id}
                        className={`p-2.5 rounded-lg border flex flex-wrap items-center justify-between gap-2 transition-all ${
                          isExcluded
                            ? 'bg-slate-100/70 dark:bg-slate-800/40 border-slate-200 dark:border-slate-700 opacity-60'
                            : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`text-xs font-bold ${
                              isExcluded
                                ? 'line-through text-slate-400'
                                : 'text-slate-800 dark:text-slate-100'
                            }`}
                          >
                            {f.label}
                          </span>
                          {isExcluded && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-extrabold uppercase">
                              Exclu
                            </span>
                          )}
                          {f.isCustom && !isExcluded && (
                            <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 text-[10px] font-bold">
                              Ajouté
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {!isExcluded && (
                            <button
                              type="button"
                              onClick={() => handleToggleFieldRequired(sec.id, f.id)}
                              className={`px-2 py-0.5 rounded text-[10px] font-extrabold cursor-pointer border transition-all ${
                                f.required
                                  ? 'bg-red-50 text-red-700 border-red-200 hover:bg-red-100'
                                  : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'
                              }`}
                              title="Cliquez pour basculer entre Obligatoire et Facultatif"
                            >
                              {f.required ? 'Obligatoire' : 'Facultatif'}
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => handleToggleExcludeField(sec.id, f.id)}
                            className={`btn-compact px-2.5 py-1 h-7 rounded-md text-[11px] font-bold flex items-center gap-1 border ${
                              isExcluded
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:text-amber-700 hover:border-amber-300'
                            }`}
                          >
                            {isExcluded ? (
                              <>
                                <Check size={11} />
                                <span>Ré-inclure</span>
                              </>
                            ) : (
                              <>
                                <EyeOff size={11} />
                                <span>Exclure</span>
                              </>
                            )}
                          </button>

                          {f.isCustom && (
                            <button
                              type="button"
                              onClick={() => handleDeleteCustomField(sec.id, f.id)}
                              className="p-1 text-red-500 hover:bg-red-50 rounded"
                              title="Supprimer cette information ajoutée"
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Inline form to add a field to this section */}
                {addingFieldSectionId === sec.id && (
                  <div className="p-3 rounded-xl bg-blue-50/80 dark:bg-slate-800 border border-blue-200 dark:border-slate-700 space-y-2.5">
                    <div className="text-xs font-extrabold text-blue-900 dark:text-blue-300">
                      Ajouter une nouvelle information dans « {sec.title} »
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <input
                        type="text"
                        value={newFieldLabel}
                        onChange={e => setNewFieldLabel(e.target.value)}
                        placeholder="Nom de l'information (ex: Nationalité, CNI...)"
                        className="sm:col-span-2 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs font-medium"
                      />
                      <select
                        value={newFieldType}
                        onChange={e => setNewFieldType(e.target.value as FormFieldConfig['type'])}
                        className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs font-semibold"
                      >
                        <option value="text">Texte court</option>
                        <option value="textarea">Texte long / Paragraphe</option>
                        <option value="number">Nombre</option>
                        <option value="date">Date</option>
                        <option value="tel">Téléphone</option>
                        <option value="email">E-mail</option>
                        <option value="select">Liste de choix</option>
                      </select>
                    </div>

                    {newFieldType === 'select' && (
                      <input
                        type="text"
                        value={newFieldOptions}
                        onChange={e => setNewFieldOptions(e.target.value)}
                        placeholder="Options séparées par des virgules (ex: Oui, Non, En cours)"
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs"
                      />
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={newFieldRequired}
                          onChange={e => setNewFieldRequired(e.target.checked)}
                          className="rounded border-slate-300 text-blue-600"
                        />
                        <span>Rendre cette information obligatoire</span>
                      </label>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleAddCustomFieldToSection(sec.id)}
                          className="btn-compact btn-primary px-3.5 py-1.5 h-8 rounded-lg bg-blue-600 text-white text-xs font-bold"
                        >
                          Ajouter
                        </button>
                        <button
                          type="button"
                          onClick={() => setAddingFieldSectionId(null)}
                          className="btn-compact px-2.5 py-1.5 h-8 rounded-lg border border-slate-300 text-xs font-bold"
                        >
                          Annuler
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* 3. DOCUMENTS ET PIÈCES JUSTIFICATIVES DEMANDÉS (EXCLURE OU AJOUTER) */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                Documents et pièces justificatives demandés ({includedDocsCount} actifs)
              </h4>
              <p className="text-[11px] text-slate-500">
                Excluez les pièces dont vous n’avez pas besoin ou ajoutez d’autres documents à fournir par les candidats.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowAddDocForm(prev => !prev)}
              className="btn-compact btn-primary px-3 py-1.5 h-8 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold flex items-center gap-1.5"
            >
              <Plus size={13} />
              <span>Ajouter un document</span>
            </button>
          </div>

          {showAddDocForm && (
            <div className="p-4 rounded-xl bg-blue-50/80 dark:bg-slate-800 border border-blue-200 dark:border-slate-700 space-y-3">
              <div className="text-xs font-extrabold text-blue-900 dark:text-blue-300">
                Ajouter un nouveau document ou pièce justificative à fournir
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  value={newDocName}
                  onChange={e => setNewDocName(e.target.value)}
                  placeholder="Nom du document (ex: Casier judiciaire, Certificat médical, RIB...)"
                  className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs font-semibold"
                />
                <input
                  type="text"
                  value={newDocDescription}
                  onChange={e => setNewDocDescription(e.target.value)}
                  placeholder="Consigne / précision (ex: Datant de moins de 3 mois)"
                  className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newDocRequired}
                    onChange={e => setNewDocRequired(e.target.checked)}
                    className="rounded border-slate-300 text-blue-600"
                  />
                  <span>Document obligatoire</span>
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleAddCustomDocument}
                    className="btn-compact btn-primary px-4 py-1.5 h-8 rounded-lg bg-blue-600 text-white text-xs font-bold"
                  >
                    Ajouter ce document
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAddDocForm(false)}
                    className="btn-compact px-3 py-1.5 h-8 rounded-lg border border-slate-300 text-xs font-bold"
                  >
                    Annuler
                  </button>
                </div>
              </div>
            </div>
          )}

          {cfg.documents.length === 0 ? (
            <p className="text-xs text-slate-500">
              Aucun document requis. Cliquez sur « Ajouter un document » si vous souhaitez demander une pièce jointe.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {cfg.documents.map(doc => {
                const isExcluded = Boolean(doc.excluded);
                return (
                  <div
                    key={doc.id}
                    className={`p-3.5 rounded-xl border flex flex-col justify-between gap-2.5 transition-all ${
                      isExcluded
                        ? 'bg-slate-100/70 dark:bg-slate-800/40 border-slate-200 dark:border-slate-700 opacity-60'
                        : 'bg-blue-50/50 dark:bg-slate-900 border-blue-100 dark:border-slate-700'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div
                          className={`text-xs sm:text-sm font-extrabold ${
                            isExcluded
                              ? 'line-through text-slate-400'
                              : 'text-slate-900 dark:text-white'
                          }`}
                        >
                          {doc.name}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">{doc.description}</div>
                        <div className="text-[10px] text-slate-400 mt-1">
                          Formats : {doc.allowedFormats.join(', ').toUpperCase()} (Max {doc.maxSizeMb} Mo)
                        </div>
                      </div>

                      {!isExcluded ? (
                        <button
                          type="button"
                          onClick={() => handleToggleDocumentRequired(doc.id)}
                          className={`px-2.5 py-0.5 rounded text-[10px] font-extrabold shrink-0 cursor-pointer border transition-all ${
                            doc.required
                              ? 'bg-red-100 text-red-700 border-red-200 hover:bg-red-200'
                              : 'bg-slate-200 text-slate-700 border-slate-300 hover:bg-slate-300'
                          }`}
                          title="Cliquez pour basculer entre Obligatoire et Facultatif"
                        >
                          {doc.required ? 'Obligatoire' : 'Facultatif'}
                        </button>
                      ) : (
                        <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-extrabold uppercase shrink-0">
                          Exclu
                        </span>
                      )}
                    </div>

                    <div className="pt-2 border-t border-blue-100/80 dark:border-slate-800 flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => handleToggleExcludeDocument(doc.id)}
                        className={`btn-compact px-2.5 py-1 h-7 rounded-lg text-[11px] font-bold flex items-center gap-1 border ${
                          isExcluded
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                            : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:text-amber-700 hover:border-amber-300'
                        }`}
                      >
                        {isExcluded ? (
                          <>
                            <Check size={12} />
                            <span>Ré-inclure ce document</span>
                          </>
                        ) : (
                          <>
                            <EyeOff size={12} />
                            <span>Exclure ce document</span>
                          </>
                        )}
                      </button>

                      {doc.isCustom && (
                        <button
                          type="button"
                          onClick={() => handleDeleteCustomDocument(doc.id)}
                          className="btn-compact px-2 py-1 h-7 rounded-lg border border-red-200 text-red-600 text-[11px] font-bold flex items-center gap-1"
                        >
                          <Trash2 size={12} />
                          <span>Supprimer</span>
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
    );
  };

  // Filtered templates for the Library view
  const filteredTemplates = templates.filter(tpl => {
    if (!tpl.isActive) return false;
    if (selectedCategoryId !== 'ALL' && tpl.categoryId !== selectedCategoryId) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      return (
        tpl.name.toLowerCase().includes(q) ||
        tpl.description.toLowerCase().includes(q)
      );
    }
    return true;
  });

  // Preview Mode Screen
  if (screen === 'preview' && selectedTemplate) {
    const rawPreviewConfig: FormConfiguration = customConfig
      ? JSON.parse(JSON.stringify(customConfig))
      : JSON.parse(JSON.stringify(selectedTemplate.configuration));
    const previewConfig: FormConfiguration = {
      ...rawPreviewConfig,
      bannerImage:
        customizationValues.bannerImage ||
        rawPreviewConfig.bannerImage ||
        getTemplateDefaultBanner(selectedTemplate),
      sections: (rawPreviewConfig.sections || [])
        .map(s => ({ ...s, fields: (s.fields || []).filter(f => !f.excluded) }))
        .filter(s => s.fields.length > 0),
      documents: (rawPreviewConfig.documents || []).filter(d => !d.excluded),
    };
    if (customizationValues.confirmationMessage) {
      previewConfig.defaultConfirmationMessage = customizationValues.confirmationMessage;
    }
    return (
      <div className="space-y-4">
        <PublicFormView
          previewForm={{
            id: editingForm?.id || 'preview',
            publicToken: editingForm?.publicToken || 'preview-token',
            slug: selectedTemplate.slug,
            title:
              customizationValues.jobTitle ||
              customizationValues.operationTitle ||
              `${selectedTemplate.name} — ${customizationValues.organizationName || 'Mon Organisation'}`,
            description: customizationValues.description || selectedTemplate.description,
            organizationName: customizationValues.organizationName || 'Mon Organisation',
            organizationLogo: customizationValues.organizationLogo,
            configuration: previewConfig,
            customizationValues: {
              ...customizationValues,
              bannerImage: previewConfig.bannerImage,
            },
            status: 'published',
            startsAt: customizationValues.startsAt || null,
            closesAt: customizationValues.closesAt || null,
            maxSubmissions: customizationValues.maxSubmissions
              ? Number(customizationValues.maxSubmissions)
              : null,
            isOpen: true,
          }}
          onExitPreview={() => setScreen('customize')}
          onPublishFromPreview={() => handleSaveOrPublishForm(true)}
        />
      </div>
    );
  }

  const getScreenTitle = (scr: ModuleScreen): string => {
    switch (scr) {
      case 'library':
        return 'Bibliothèque des 19 Modèles Officiels';
      case 'template_detail':
        return selectedTemplate?.name || 'Détails du modèle';
      case 'customize':
        return publishToMarketplace ? "Publier une offre sur la Marketplace" : 'Personnalisation du formulaire';
      case 'published_share':
        return 'Partage & Diffusion du formulaire';
      case 'submissions_list':
        return 'Dossiers de candidatures reçus';
      case 'submission_detail':
        return 'Examen détaillé du dossier';
      case 'form_stats':
        return 'Statistiques & Performances';
      case 'my_marketplace':
        return 'Mes opportunités publiées sur la Marketplace';
      case 'admin_marketplace':
        return 'Modération Marketplace & Vérification des entreprises';
      case 'admin_catalog':
        return 'Administration centralisée des modèles';
      default:
        return 'Formulaires et inscriptions';
    }
  };

  const handleBackFromSubScreen = () => {
    if (screen === 'template_detail') {
      setScreen('library');
    } else if (screen === 'submission_detail' && activeSubmissionDetail?.form) {
      handleOpenSubmissions(activeSubmissionDetail.form);
    } else if (screen === 'customize' && !editingForm && !publishToMarketplace) {
      setScreen('library');
    } else {
      fetchDashboard();
      setScreen('dashboard');
    }
  };

  return (
    <div className="space-y-5 text-slate-800 dark:text-slate-100">
      {/* Module Top Header: Dashboard shows hub actions; Sub-screens show a clean dedicated page header with Retour button */}
      {screen === 'dashboard' ? (
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
              Tableau de bord — Formulaires & Opportunités
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Sélectionnez une action ci-dessous pour ouvrir sa page dédiée.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setScreen('library')}
              className="btn-compact px-3.5 py-2 h-9 rounded-xl text-xs font-bold flex items-center gap-1.5 border bg-white hover:bg-slate-900 hover:text-white hover:border-slate-900 dark:bg-slate-800 text-slate-800 dark:text-slate-100 border-slate-300 dark:border-slate-700 transition-all cursor-pointer shadow-2xs"
            >
              <Sparkles size={13} className="text-blue-600" />
              <span>Bibliothèque des 19 Modèles</span>
            </button>

            <button
              type="button"
              onClick={handleTriggerJobOfferShortcut}
              className="btn-compact px-3.5 py-2 h-9 rounded-xl text-xs font-bold flex items-center gap-1.5 border bg-blue-600 hover:bg-blue-700 text-white border-blue-600 transition-all cursor-pointer shadow-2xs"
            >
              <Plus size={13} />
              <span>Publier une offre</span>
            </button>

            <button
              type="button"
              onClick={() => {
                fetchMyMarketplaceListings();
                setScreen('my_marketplace');
              }}
              className="btn-compact px-3.5 py-2 h-9 rounded-xl text-xs font-bold flex items-center gap-1.5 border bg-white hover:bg-slate-900 hover:text-white hover:border-slate-900 dark:bg-slate-800 text-slate-800 dark:text-slate-100 border-slate-300 dark:border-slate-700 transition-all cursor-pointer shadow-2xs"
            >
              <Globe size={13} className="text-indigo-600" />
              <span>Mes opportunités publiées</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setVerificationModalBanner(null);
                setShowVerificationModal(true);
              }}
              className={`btn-compact px-3.5 py-2 h-9 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition-all cursor-pointer shadow-2xs ${
                orgAccess?.verificationStatus === 'documents_requested' || orgAccess?.verificationStatus === 'rejected'
                  ? 'bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-300'
                  : orgAccess?.verificationStatus === 'approved'
                  ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border-emerald-300'
                  : 'bg-white hover:bg-slate-900 hover:text-white hover:border-slate-900 dark:bg-slate-800 text-slate-800 dark:text-slate-100 border-slate-300 dark:border-slate-700'
              }`}
            >
              <span>
                {orgAccess?.verificationStatus === 'documents_requested'
                  ? '🔔 Pièces demandées'
                  : orgAccess?.verificationStatus === 'pending'
                  ? '⏳ Vérification en attente'
                  : orgAccess?.verificationStatus === 'approved'
                  ? '✅ Organisation vérifiée'
                  : orgAccess?.verificationStatus === 'rejected'
                  ? '⚠️ Dossier à corriger'
                  : '🏢 Vérifier mon organisation'}
              </span>
            </button>

            {isAdmin && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    fetchAdminMarketplaceData();
                    setScreen('admin_marketplace');
                  }}
                  className="btn-compact px-3.5 py-2 h-9 rounded-xl text-xs font-bold flex items-center gap-1.5 border bg-white hover:bg-slate-900 hover:text-white hover:border-slate-900 dark:bg-slate-800 text-slate-800 dark:text-slate-100 border-slate-300 dark:border-slate-700 transition-all cursor-pointer shadow-2xs"
                >
                  <ShieldCheck size={13} className="text-emerald-600" />
                  <span>Modération Marketplace</span>
                </button>

                <button
                  type="button"
                  onClick={() => setScreen('admin_catalog')}
                  className="btn-compact px-3.5 py-2 h-9 rounded-xl text-xs font-bold flex items-center gap-1.5 border bg-white hover:bg-slate-900 hover:text-white hover:border-slate-900 dark:bg-slate-800 text-slate-800 dark:text-slate-100 border-slate-300 dark:border-slate-700 transition-all cursor-pointer shadow-2xs"
                >
                  <Settings size={13} />
                  <span>Admin Modèles</span>
                </button>
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-3 pb-3.5 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={handleBackFromSubScreen}
              className="px-3.5 py-2 h-9 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-900 hover:text-white hover:border-slate-900 text-slate-800 dark:text-slate-100 text-xs font-bold inline-flex items-center gap-1.5 transition-all cursor-pointer shrink-0 shadow-2xs"
            >
              <ChevronLeft size={15} />
              <span>Retour</span>
            </button>
            <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white truncate">
              {getScreenTitle(screen)}
            </h2>
          </div>

          <button
            type="button"
            onClick={() => {
              fetchDashboard();
              setScreen('dashboard');
            }}
            className="px-3 py-1.5 h-8 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
          >
            Tableau de bord
          </button>
        </div>
      )}

      {actionSuccess && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-2">
          <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
          <span>{actionSuccess}</span>
        </div>
      )}

      {(orgAccess?.verificationStatus === 'documents_requested' || orgAccess?.verificationStatus === 'rejected') && (
        <div className="p-4 rounded-2xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="text-xs font-extrabold text-blue-900 dark:text-blue-200">
              {orgAccess.verificationStatus === 'documents_requested'
                ? '📢 Demande de vérification administrative reçue'
                : '⚠️ Action requise sur votre dossier de vérification'}
            </div>
            {(orgAccess.latestRequest?.adminNotes || orgAccess.organization?.verificationNotes) && (
              <p className="text-xs text-slate-700 dark:text-slate-300">
                {orgAccess.latestRequest?.adminNotes || orgAccess.organization?.verificationNotes}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              setVerificationModalBanner(null);
              setShowVerificationModal(true);
            }}
            className="px-4 py-2 rounded-xl bg-[#1457D9] hover:bg-[#0E46B4] text-white text-xs font-bold shrink-0 cursor-pointer"
          >
            Compléter / Envoyer mes pièces
          </button>
        </div>
      )}

      {/* ====================================================================
          SCREEN 1: COMPANY DASHBOARD (Section 12)
         ==================================================================== */}
      {screen === 'dashboard' && (
        <div className="space-y-5">
          {/* 7 Key Indicators */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
            {[
              { label: 'Formulaires créés', value: dashboardStats.totalForms, color: 'text-slate-900 dark:text-white' },
              { label: 'Publiés', value: dashboardStats.publishedForms, color: 'text-emerald-600' },
              { label: 'Fermés', value: dashboardStats.closedForms, color: 'text-amber-600' },
              { label: 'Total inscriptions', value: dashboardStats.totalSubmissions, color: 'text-blue-600' },
              { label: 'Nouveaux dossiers', value: dashboardStats.newSubmissions, color: 'text-indigo-600' },
              { label: 'Dossiers complets', value: dashboardStats.completeSubmissions, color: 'text-teal-600' },
              { label: 'Incomplets', value: dashboardStats.incompleteSubmissions, color: 'text-rose-600' },
            ].map(kpi => (
              <div
                key={kpi.label}
                className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700"
              >
                <div className={`text-lg sm:text-xl font-extrabold ${kpi.color}`}>
                  {kpi.value}
                </div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mt-0.5">
                  {kpi.label}
                </div>
              </div>
            ))}
          </div>

          {/* Section d'accès direct et permanent à la Marketplace Simplify */}
          <MarketplacePublicAddressSection
            onOpenPublicMarketplace={onOpenPublicMarketplace}
            onOpenShareModal={() => setIsShareMarketplaceOpen(true)}
            copied={copiedMarketplaceLink}
            onCopy={handleCopyMarketplaceUrl}
          />

          {/* CTA Banner to select a pre-designed template */}
          <div className="p-4 rounded-2xl bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-slate-800 dark:to-slate-800 border border-blue-200 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                Lancer une nouvelle collecte d’inscriptions ou de candidatures
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                Choisissez parmi nos 19 modèles professionnels préconçus (Recrutement, Éducation, Événements, Associations, Entreprises).
              </p>
            </div>
            <button
              type="button"
              onClick={() => setScreen('library')}
              className="btn-compact btn-primary px-4 py-2 h-9 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 shrink-0 shadow-xs"
            >
              <Sparkles size={14} />
              <span>Choisir un modèle préconçu</span>
            </button>
          </div>

          {/* List of Company Forms */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                Mes formulaires ({myForms.length})
              </h3>
            </div>

            {loadingDashboard ? (
              <div className="py-10 text-center text-xs text-slate-400 flex flex-col items-center gap-2">
                <Loader2 size={20} className="animate-spin text-blue-600" />
                <span>Chargement de vos formulaires...</span>
              </div>
            ) : myForms.length === 0 ? (
              <div className="p-8 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 text-center bg-slate-50/50 dark:bg-slate-800/40">
                <FileText size={28} className="mx-auto text-slate-400 mb-2" />
                <div className="text-sm font-bold text-slate-800 dark:text-slate-200 mb-1">
                  Aucun formulaire généré pour le moment
                </div>
                <p className="text-xs text-slate-500 max-w-md mx-auto mb-4">
                  Sélectionnez un modèle prêt à l’emploi dans la bibliothèque Simplify pour générer automatiquement votre premier formulaire et obtenir son lien public.
                </p>
                <button
                  type="button"
                  onClick={() => setScreen('library')}
                  className="btn-compact btn-primary px-4 py-2 h-9 rounded-xl bg-blue-600 text-white text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Sparkles size={14} />
                  <span>Explorer la bibliothèque des modèles</span>
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {myForms.map(f => {
                  const statusBadge =
                    f.status === 'published'
                      ? { label: 'Publié', cls: 'bg-emerald-100 text-emerald-800 border-emerald-200' }
                      : f.status === 'closed'
                      ? { label: 'Fermé', cls: 'bg-amber-100 text-amber-800 border-amber-200' }
                      : f.status === 'archived'
                      ? { label: 'Archivé', cls: 'bg-slate-200 text-slate-700 border-slate-300' }
                      : { label: 'Brouillon', cls: 'bg-blue-100 text-blue-800 border-blue-200' };

                  return (
                    <div
                      key={f.id}
                      className="p-4 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-2xs hover:border-blue-300 transition-all"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2 mb-1">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-extrabold uppercase border ${statusBadge.cls}`}
                            >
                              {statusBadge.label}
                            </span>
                            <span className="text-[11px] font-bold text-blue-600 dark:text-blue-400">
                              {f.categoryName} • {f.templateName} (v{f.templateVersion || 1})
                            </span>
                          </div>
                          <h4 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white truncate">
                            {f.title}
                          </h4>
                          <div className="text-[11px] text-slate-500 mt-1 flex flex-wrap items-center gap-3">
                            <span>Organisation : <strong>{f.organizationName}</strong></span>
                            <span>Créé le {new Date(f.createdAt).toLocaleDateString('fr-FR')}</span>
                            {f.closesAt && (
                              <span className="text-amber-700 font-semibold">
                                Date limite : {new Date(f.closesAt).toLocaleDateString('fr-FR')}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleOpenSubmissions(f)}
                            className="btn-compact px-3 py-1.5 h-8 rounded-lg bg-blue-50 text-blue-700 border border-blue-200 text-xs font-extrabold flex items-center gap-1.5"
                          >
                            <FolderOpen size={13} />
                            <span>
                              Dossiers ({f.submissionsCount || 0})
                              {f.newSubmissionsCount > 0 ? ` • ${f.newSubmissionsCount} nouv.` : ''}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setActiveForm(f);
                              setScreen('published_share');
                            }}
                            className="btn-compact px-2.5 py-1.5 h-8 rounded-lg border border-slate-200 text-xs font-bold flex items-center gap-1"
                            title="Partager & Copier le lien public"
                          >
                            <Share2 size={13} />
                            <span>Lien</span>
                          </button>
                        </div>
                      </div>

                      {/* Secondary Actions Row */}
                      <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleEditExistingForm(f)}
                            className="btn-compact px-2.5 py-1 h-7 rounded border border-slate-200 font-semibold"
                          >
                            Modifier infos
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenFormStats(f)}
                            className="btn-compact px-2.5 py-1 h-7 rounded border border-slate-200 font-semibold flex items-center gap-1"
                          >
                            <BarChart3 size={11} />
                            <span>Statistiques</span>
                          </button>
                          {f.status === 'published' ? (
                            <button
                              type="button"
                              onClick={() => handleChangeFormStatus(f.id, 'closed')}
                              className="btn-compact px-2.5 py-1 h-7 rounded border border-amber-200 text-amber-700 font-semibold flex items-center gap-1"
                            >
                              <Lock size={11} />
                              <span>Fermer inscriptions</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleChangeFormStatus(f.id, 'published')}
                              className="btn-compact px-2.5 py-1 h-7 rounded border border-emerald-200 text-emerald-700 font-semibold flex items-center gap-1"
                            >
                              <Unlock size={11} />
                              <span>Réouvrir / Publier</span>
                            </button>
                          )}
                          {f.status !== 'archived' && (
                            <button
                              type="button"
                              onClick={() => handleChangeFormStatus(f.id, 'archived')}
                              className="btn-compact px-2.5 py-1 h-7 rounded border border-slate-200 text-slate-600 font-semibold flex items-center gap-1"
                            >
                              <Archive size={11} />
                              <span>Archiver</span>
                            </button>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => handleDeleteForm(f.id)}
                          className="btn-compact px-2 py-1 h-7 rounded border border-red-200 text-red-600 font-semibold flex items-center gap-1"
                        >
                          <Trash2 size={11} />
                          <span>Supprimer</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ====================================================================
          SCREEN 2: LIBRARY OF 19 PRE-DESIGNED TEMPLATES (Sections 4 & 5)
         ==================================================================== */}
      {screen === 'library' && (
        <div className="space-y-4">
          {/* Search & Category Filter Bar */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <div className="relative flex-1">
              <Search
                size={15}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Rechercher un modèle (ex: Candidature emploi, Stage, Scolaire, Conférence, Fournisseurs...)"
                className="w-full pl-9 pr-3 py-2 h-9 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium outline-none focus:border-blue-600"
              />
            </div>
          </div>

          {/* 5 Categories Horizontal Filter */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1 custom-scrollbar">
            <button
              type="button"
              data-active={selectedCategoryId === 'ALL' ? 'true' : 'false'}
              onClick={() => setSelectedCategoryId('ALL')}
              className={`btn-compact px-3 py-1.5 h-8 rounded-lg text-xs font-bold shrink-0 border ${
                selectedCategoryId === 'ALL'
                  ? 'active bg-slate-900 text-white border-slate-900'
                  : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
              }`}
            >
              Toutes les catégories ({templates.filter(t => t.isActive).length})
            </button>
            {categories.map(cat => {
              const IconComp = ICON_MAP[cat.icon] || Briefcase;
              const count = templates.filter(
                t => t.isActive && t.categoryId === cat.id
              ).length;
              return (
                <button
                  key={cat.id}
                  type="button"
                  data-active={selectedCategoryId === cat.id ? 'true' : 'false'}
                  onClick={() => setSelectedCategoryId(cat.id)}
                  className={`btn-compact px-3 py-1.5 h-8 rounded-lg text-xs font-bold shrink-0 border flex items-center gap-1.5 ${
                    selectedCategoryId === cat.id
                      ? 'active bg-slate-900 text-white border-slate-900'
                      : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <IconComp size={13} />
                  <span>
                    {cat.name} ({count})
                  </span>
                </button>
              );
            })}
          </div>

          {/* Templates Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {filteredTemplates.map(tpl => {
              const cat = categories.find(c => c.id === tpl.categoryId);
              const IconComp = ICON_MAP[tpl.thumbnail] || ICON_MAP[cat?.icon || ''] || FileText;
              const secCount = tpl.configuration?.sections?.length || 0;
              const docCount = tpl.configuration?.documents?.length || 0;
              const bannerUrl = getTemplateDefaultBanner(tpl);

              return (
                <div
                  key={tpl.id}
                  className="rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-2xs hover:border-blue-400 transition-all overflow-hidden flex flex-col justify-between"
                >
                  <div>
                    {/* Template Visual Banner */}
                    <div className="relative h-32 w-full bg-gradient-to-r from-slate-900 via-blue-950 to-slate-900 overflow-hidden border-b border-slate-200 dark:border-slate-700 flex items-center justify-center">
                      <img
                        src={bannerUrl}
                        alt={tpl.name}
                        className={`w-full h-full object-center ${
                          bannerUrl.startsWith('data:image/svg+xml')
                            ? 'object-contain sm:object-cover'
                            : 'object-cover'
                        }`}
                      />
                      <div className="absolute top-2 right-2 px-2 py-0.5 rounded bg-black/60 backdrop-blur-xs text-[10px] font-mono font-bold text-white">
                        v{tpl.version}
                      </div>
                    </div>
                    <div className="bg-slate-950 px-3 py-1.5 flex items-center justify-center gap-1.5 text-center border-b border-slate-800">
                      <Sparkles size={11} className="text-amber-400 shrink-0" />
                      <span className="text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
                        Formulaire réalisé par Simplify
                      </span>
                    </div>

                    <div className="p-4 pb-2">
                      <div className="flex items-start justify-between gap-3 mb-2">
                        <div className="flex items-center gap-2.5">
                          <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-slate-700 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                            <IconComp size={18} />
                          </div>
                          <div>
                            <span className="text-[10px] font-extrabold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                              {cat?.name}
                            </span>
                            <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white leading-snug">
                              {tpl.name}
                            </h3>
                          </div>
                        </div>
                      </div>

                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed mb-3">
                        {tpl.description}
                      </p>

                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 mb-2">
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-700/70 font-semibold">
                          {secCount} section{secCount > 1 ? 's' : ''} structurée{secCount > 1 ? 's' : ''}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-700/70 font-semibold">
                          {docCount > 0
                            ? `${docCount} document${docCount > 1 ? 's' : ''} demandé${docCount > 1 ? 's' : ''}`
                            : 'Sans pièce jointe requise'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="px-4 py-3 border-t border-slate-100 dark:border-slate-700 flex items-center justify-between gap-2 bg-slate-50/50 dark:bg-slate-800/50">
                    <button
                      type="button"
                      onClick={() => handleOpenTemplateDetail(tpl)}
                      className="btn-compact px-3 py-1.5 h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold flex items-center gap-1.5"
                    >
                      <Eye size={13} />
                      <span>Aperçu & Détails</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSelectTemplateForUse(tpl, false)}
                      className="btn-compact btn-primary px-3.5 py-1.5 h-8 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5"
                    >
                      <span>Utiliser ce modèle</span>
                      <ChevronRight size={14} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ====================================================================
          SCREEN 3: TEMPLATE DETAILS & STRUCTURE PREVIEW (Section 5)
         ==================================================================== */}
      {screen === 'template_detail' && selectedTemplate && (
        <div className="space-y-5">
          <button
            type="button"
            onClick={() => setScreen('library')}
            className="btn-compact px-3 py-1.5 h-8 rounded-lg border border-slate-200 text-xs font-bold flex items-center gap-1.5"
          >
            <ChevronLeft size={14} />
            <span>Retour à la bibliothèque des modèles</span>
          </button>

          <div className="p-5 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-xs space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-700">
              <div>
                <span className="text-xs font-extrabold uppercase tracking-wider text-blue-600">
                  Modèle officiel Simplify • Version {selectedTemplate.version}
                </span>
                <h3 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white mt-0.5">
                  {selectedTemplate.name}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                  {selectedTemplate.description}
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleSelectTemplateForUse(selectedTemplate, true)}
                className="btn-compact btn-primary px-5 py-2.5 h-10 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold uppercase tracking-wider flex items-center gap-2 shrink-0"
              >
                <span>Utiliser ce modèle</span>
                <ChevronRight size={15} />
              </button>
            </div>

            {renderBannerAndStructureEditor()}

            <div className="pt-3 border-t border-slate-100 dark:border-slate-700 flex justify-end">
              <button
                type="button"
                onClick={() => handleSelectTemplateForUse(selectedTemplate, true)}
                className="btn-compact btn-primary px-5 py-2.5 h-10 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold uppercase tracking-wider flex items-center gap-2"
              >
                <span>Continuer et personnaliser ce formulaire</span>
                <ChevronRight size={15} />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          SCREEN 4: CUSTOMIZATION OF SELECTED TEMPLATE (Section 6)
         ==================================================================== */}
      {screen === 'customize' && selectedTemplate && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setScreen(editingForm ? 'dashboard' : 'library')}
              className="btn-compact px-3 py-1.5 h-8 rounded-lg border border-slate-200 text-xs font-bold flex items-center gap-1.5"
            >
              <ChevronLeft size={14} />
              <span>Retour</span>
            </button>
            <span className="text-xs font-bold text-blue-600">
              Modèle : {selectedTemplate.name}
            </span>
          </div>

          <div className="p-5 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-xs space-y-6">
            <div className="border-b border-slate-100 dark:border-slate-700 pb-3">
              <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                Personnaliser votre formulaire, sa bannière et ses informations
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Personnalisez la bannière, renseignez les paramètres de votre structure et excluez ou ajoutez les informations et documents souhaités.
              </p>
            </div>

            {actionError && (
              <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold flex items-center gap-2">
                <AlertCircle size={15} className="shrink-0" />
                <span>{actionError}</span>
              </div>
            )}

            {/* Paramètres généraux de l'entreprise / organisation */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {selectedTemplate.customizationSchema.map(param => {
                const isFull =
                  param.type === 'textarea' ||
                  param.type === 'logo' ||
                  param.key === 'availablePositions';
                const val = customizationValues[param.key] ?? '';

                return (
                  <div
                    key={param.key}
                    className={isFull ? 'sm:col-span-2' : 'col-span-1'}
                  >
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                      {param.label}{' '}
                      {param.required ? (
                        <span className="text-red-500">*</span>
                      ) : (
                        <span className="text-slate-400 font-normal">(facultatif)</span>
                      )}
                    </label>

                    {param.type === 'logo' ? (
                      <div className="flex items-center gap-3">
                        {val ? (
                          <img
                            src={val}
                            alt="Logo"
                            className="w-12 h-12 rounded-xl object-contain border border-slate-200 bg-white p-1"
                          />
                        ) : (
                          <div className="w-12 h-12 rounded-xl bg-slate-100 dark:bg-slate-700 flex items-center justify-center text-slate-400">
                            <Building2 size={20} />
                          </div>
                        )}
                        <label className="btn-compact px-3.5 py-2 h-9 rounded-lg border border-slate-300 text-xs font-bold cursor-pointer inline-flex items-center gap-1.5">
                          <Upload size={13} />
                          <span>Choisir un logo</span>
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={handleLogoUpload}
                          />
                        </label>
                        {val && (
                          <button
                            type="button"
                            onClick={() =>
                              setCustomizationValues(prev => ({
                                ...prev,
                                organizationLogo: '',
                              }))
                            }
                            className="btn-compact px-2.5 py-1.5 h-8 rounded text-xs text-red-600"
                          >
                            Retirer
                          </button>
                        )}
                      </div>
                    ) : param.type === 'textarea' ? (
                      <textarea
                        rows={3}
                        value={val}
                        placeholder={param.placeholder || ''}
                        onChange={e =>
                          setCustomizationValues(prev => ({
                            ...prev,
                            [param.key]: e.target.value,
                          }))
                        }
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm outline-none focus:border-blue-600"
                      />
                    ) : (
                      <input
                        type={param.type}
                        value={val}
                        placeholder={param.placeholder || ''}
                        onChange={e =>
                          setCustomizationValues(prev => ({
                            ...prev,
                            [param.key]: e.target.value,
                          }))
                        }
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm outline-none focus:border-blue-600"
                      />
                    )}
                  </div>
                );
              })}

              {/* Si le modèle n'avait pas déjà availablePositions dans son schéma, on propose aussi à l'entreprise de lister les postes disponibles */}
              {!selectedTemplate.customizationSchema.some(p => p.key === 'availablePositions') && (
                <div className="sm:col-span-2 p-3.5 rounded-xl bg-blue-50/50 dark:bg-slate-900/60 border border-blue-200/80 dark:border-slate-700">
                  <label className="block text-xs font-bold text-slate-800 dark:text-slate-100 mb-1">
                    Postes disponibles dans l’entreprise (séparés par des virgules){' '}
                    <span className="text-slate-400 font-normal">(facultatif)</span>
                  </label>
                  <p className="text-[11px] text-slate-500 mb-2">
                    Si vous recrutez sur un ou plusieurs postes, listez-les ici : les candidats pourront choisir parmi ces postes disponibles ou écrire le poste qu’ils souhaitent occuper au sein de l’entreprise.
                  </p>
                  <input
                    type="text"
                    value={customizationValues.availablePositions ?? ''}
                    placeholder="Ex: Assistant administratif, Comptable, Commercial, Responsable RH..."
                    onChange={e =>
                      setCustomizationValues(prev => ({
                        ...prev,
                        availablePositions: e.target.value,
                      }))
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm outline-none focus:border-blue-600"
                  />
                </div>
              )}
            </div>

            {/* Éditeur interactif : Bannière + Exclure/Ajouter des informations + Exclure/Ajouter des documents */}
            <div className="pt-4 border-t border-slate-100 dark:border-slate-700">
              {renderBannerAndStructureEditor()}
            </div>

            {/* DÉTAILS COMPLÉMENTAIRES DE L'OFFRE / OPPORTUNITÉ (Continuité directe de la configuration sans bloc d'interception) */}
            <div className="pt-5 border-t border-slate-200 dark:border-slate-700">
              <div className="p-4 sm:p-5 rounded-2xl bg-slate-50/70 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                    Catégorie dans la Marketplace *
                  </label>
                  <select
                    value={marketplaceCategorySlug}
                    onChange={(e) => setMarketplaceCategorySlug(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold"
                  >
                    {MARKETPLACE_CATEGORY_OPTIONS.map((c) => (
                      <option key={c.slug} value={c.slug}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                    Type de contrat ou de programme
                  </label>
                  <select
                    value={marketplaceContractType}
                    onChange={(e) => setMarketplaceContractType(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold"
                  >
                    <option value="CDI">CDI (Temps plein)</option>
                    <option value="CDD">CDD</option>
                    <option value="Stage">Stage / Apprentissage</option>
                    <option value="Alternance">Alternance</option>
                    <option value="Freelance">Freelance / Indépendant</option>
                    <option value="Consultant">Consultation / Mission</option>
                    <option value="Temps_partiel">Temps partiel</option>
                    <option value="Formation">Formation / Certification</option>
                    <option value="Bourse">Bourse / Financement</option>
                    <option value="Programme">Programme / Incubateur</option>
                    <option value="Evenement">Événement / Conférence</option>
                    <option value="Adhesion">Adhésion / Communauté</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                    Pays
                  </label>
                  <input
                    type="text"
                    value={marketplaceCountry}
                    onChange={(e) => setMarketplaceCountry(e.target.value)}
                    placeholder="Ex: Bénin, Sénégal, Côte d'Ivoire, France..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                    Résumé court pour la carte d’opportunité (facultatif)
                  </label>
                  <input
                    type="text"
                    value={marketplaceShortDescription}
                    onChange={(e) => setMarketplaceShortDescription(e.target.value)}
                    placeholder="Résumé attractif en 1 ou 2 phrases affiché dans la liste des opportunités..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                    Missions ou objectifs principaux (facultatif)
                  </label>
                  <textarea
                    rows={2}
                    value={marketplaceMissions}
                    onChange={(e) => setMarketplaceMissions(e.target.value)}
                    placeholder="Détaillez les missions confiées ou les objectifs du programme..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                    Profil recherché (facultatif)
                  </label>
                  <textarea
                    rows={2}
                    value={marketplaceProfileSought}
                    onChange={(e) => setMarketplaceProfileSought(e.target.value)}
                    placeholder="Niveau d'études, expérience souhaitée, qualités attendues..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                    Compétences clés attendues (séparées par des virgules, facultatif)
                  </label>
                  <input
                    type="text"
                    value={marketplaceSkills}
                    onChange={(e) => setMarketplaceSkills(e.target.value)}
                    placeholder="Ex: Gestion de projet, Comptabilité, Communication, React, Anglais..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                    Conditions de participation / modalités (facultatif)
                  </label>
                  <input
                    type="text"
                    value={marketplaceConditions}
                    onChange={(e) => setMarketplaceConditions(e.target.value)}
                    placeholder="Ex: Disponibilité immédiate, dossier complet..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                    Informations complémentaires (facultatif)
                  </label>
                  <input
                    type="text"
                    value={marketplaceAdditionalInfo}
                    onChange={(e) => setMarketplaceAdditionalInfo(e.target.value)}
                    placeholder="Ex: Rémunération selon profil, avantages..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                  />
                </div>
              </div>
            </div>

            {actionError && (
              <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold flex items-center gap-2">
                <AlertCircle size={15} className="shrink-0" />
                <span>{actionError}</span>
              </div>
            )}

            <div className="pt-4 border-t border-slate-100 dark:border-slate-700 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleSaveOrPublishForm(false)}
                  disabled={isSavingForm}
                  className="btn-compact px-4 py-2 h-9 rounded-xl border border-slate-300 text-xs font-bold cursor-pointer"
                >
                  Enregistrer en brouillon
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (validateCustomization()) {
                      setScreen('preview');
                      try {
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      } catch {}
                    }
                  }}
                  className="btn-compact px-4 py-2 h-9 rounded-xl border border-blue-300 text-blue-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Eye size={14} />
                  <span>Aperçu final du formulaire</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => handleSaveOrPublishForm(true, 'private_link')}
                  disabled={isSavingForm}
                  className="btn-compact px-4 py-2 h-9 rounded-xl bg-slate-900 hover:bg-slate-800 text-white border border-slate-900 text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-2xs"
                >
                  <Share2 size={14} />
                  <span>Mon lien privé</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleSaveOrPublishForm(true, 'marketplace')}
                  disabled={isSavingForm}
                  className="btn-compact btn-primary px-5 py-2 h-9 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold uppercase tracking-wider flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  {isSavingForm ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <CheckCircle2 size={14} />
                  )}
                  <span>Soumettre mon offre</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          SCREEN 6: PUBLICATION CONFIRMATION & PUBLIC LINK SHARING (Section 9)
         ==================================================================== */}
      {screen === 'published_share' && activeForm && (() => {
        const publicUrl = getPublicFormUrl(activeForm);
        const shareText = `Formulaire officiel — ${activeForm.title} (${activeForm.organizationName}) : ${publicUrl}`;
        const isMarketplaceSubmission = Boolean(
          activeMarketplaceListing && activeMarketplaceListing.visibility === 'public_marketplace'
        );
        const isPendingModeration =
          isMarketplaceSubmission && activeMarketplaceListing?.moderationStatus === 'pending';

        return (
          <div className="space-y-5">
            <button
              type="button"
              onClick={() => setScreen('dashboard')}
              className="btn-compact px-3 py-1.5 h-8 rounded-lg border border-slate-200 text-xs font-bold flex items-center gap-1.5"
            >
              <ChevronLeft size={14} />
              <span>Retour au tableau de bord</span>
            </button>

            <div className="p-6 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-xs text-center space-y-5">
              <div
                className={`w-14 h-14 rounded-full flex items-center justify-center mx-auto ${
                  isPendingModeration
                    ? 'bg-amber-100 text-amber-600'
                    : 'bg-emerald-100 text-emerald-600'
                }`}
              >
                {isPendingModeration ? <Clock size={30} /> : <CheckCircle2 size={30} />}
              </div>

              <div>
                <span
                  className={`px-2.5 py-0.5 rounded text-[11px] font-extrabold uppercase tracking-wider ${
                    isPendingModeration
                      ? 'bg-amber-50 text-amber-800 border border-amber-200'
                      : isMarketplaceSubmission && activeMarketplaceListing?.moderationStatus === 'approved'
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {isPendingModeration
                    ? 'Offre soumise à la modération Simplify'
                    : isMarketplaceSubmission && activeMarketplaceListing?.moderationStatus === 'approved'
                    ? 'Offre publiée sur la Marketplace Simplify'
                    : 'Formulaire publié en lien privé uniquement'}
                </span>
                <h3 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white mt-1">
                  {activeForm.title}
                </h3>
                {isMarketplaceSubmission ? (
                  <div className="max-w-xl mx-auto mt-2 p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs sm:text-sm font-semibold text-amber-900 dark:text-amber-200">
                    {activeMarketplaceListing?.moderationStatus === 'approved'
                      ? 'Votre offre a été approuvée et est désormais visible publiquement sur la Marketplace Simplify.'
                      : "Votre offre a été transmise à l'équipe Simplify pour validation. Elle apparaîtra sur la Marketplace après approbation."}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 mt-1 max-w-lg mx-auto">
                    Ce formulaire est accessible uniquement via son lien privé ci-dessous (il n'est pas affiché sur la Marketplace publique). Partagez librement ce lien avec vos candidats.
                  </p>
                )}
              </div>

              {/* Public URL Copy Box */}
              <div className="max-w-xl mx-auto p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={publicUrl}
                  className="flex-1 px-3 py-2 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-mono text-slate-800 dark:text-slate-100"
                />
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(publicUrl);
                    setCopiedLink(true);
                    setTimeout(() => setCopiedLink(false), 2000);
                  }}
                  className="btn-compact btn-primary px-4 py-2 h-9 rounded-lg bg-blue-600 text-white text-xs font-bold flex items-center justify-center gap-1.5 shrink-0"
                >
                  {copiedLink ? <Check size={14} /> : <Copy size={14} />}
                  <span>{copiedLink ? 'Lien copié !' : 'Copier le lien'}</span>
                </button>
              </div>

              {/* Multi-Channel Share Buttons */}
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-compact px-3.5 py-2 h-9 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Share2 size={13} />
                  <span>WhatsApp</span>
                </a>

                <a
                  href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(publicUrl)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-compact px-3.5 py-2 h-9 rounded-xl bg-blue-50 text-blue-700 border border-blue-200 text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Share2 size={13} />
                  <span>Facebook</span>
                </a>

                <a
                  href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(publicUrl)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-compact px-3.5 py-2 h-9 rounded-xl bg-sky-50 text-sky-700 border border-sky-200 text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Share2 size={13} />
                  <span>LinkedIn</span>
                </a>

                <a
                  href={`https://t.me/share/url?url=${encodeURIComponent(publicUrl)}&text=${encodeURIComponent(activeForm.title)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-compact px-3.5 py-2 h-9 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Share2 size={13} />
                  <span>Telegram</span>
                </a>

                <a
                  href={`mailto:?subject=${encodeURIComponent(activeForm.title)}&body=${encodeURIComponent(shareText)}`}
                  className="btn-compact px-3.5 py-2 h-9 rounded-xl bg-slate-100 text-slate-700 border border-slate-200 text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <span>Par E-mail</span>
                </a>

                {typeof navigator !== 'undefined' && navigator.share && (
                  <button
                    type="button"
                    onClick={() => {
                      navigator
                        .share({
                          title: activeForm.title,
                          text: shareText,
                          url: publicUrl,
                        })
                        .catch(() => {});
                    }}
                    className="btn-compact px-3.5 py-2 h-9 rounded-xl bg-purple-50 text-purple-700 border border-purple-200 text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <Share2 size={13} />
                    <span>Autres réseaux...</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setShowQrModal(prev => !prev)}
                  className="btn-compact px-3.5 py-2 h-9 rounded-xl border border-slate-300 text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <QrCode size={14} />
                  <span>QR Code</span>
                </button>

                <a
                  href={publicUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-compact px-3.5 py-2 h-9 rounded-xl border border-blue-300 text-blue-700 text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <ExternalLink size={13} />
                  <span>Ouvrir le formulaire public</span>
                </a>
              </div>

              {showQrModal && (
                <div className="max-w-xs mx-auto p-4 rounded-xl bg-slate-50 border border-slate-200 text-center">
                  <div className="text-xs font-bold text-slate-700 mb-2">
                    QR Code d’accès rapide au formulaire
                  </div>
                  <img
                    src={`https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(publicUrl)}`}
                    alt="QR Code Formulaire"
                    className="w-40 h-40 mx-auto rounded-lg border border-slate-200 bg-white p-2"
                  />
                  <p className="text-[11px] text-slate-500 mt-2">
                    Scannez avec l’appareil photo d’un smartphone pour ouvrir directement le formulaire.
                  </p>
                </div>
              )}

              {/* Marketplace Listing Share Box if published to Marketplace */}
              {activeMarketplaceListing && (
                <div className="mt-6 pt-5 border-t border-slate-200 dark:border-slate-700 max-w-xl mx-auto text-left space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                      <Globe size={14} />
                      <span>Annonce Marketplace Simplify</span>
                    </div>
                    <span
                      className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold ${
                        activeMarketplaceListing.moderationStatus === 'approved'
                          ? 'bg-emerald-100 text-emerald-800'
                          : activeMarketplaceListing.moderationStatus === 'rejected'
                          ? 'bg-red-100 text-red-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {activeMarketplaceListing.moderationStatus === 'approved'
                        ? 'Publiée et approuvée'
                        : activeMarketplaceListing.moderationStatus === 'rejected'
                        ? 'Refusée par la modération'
                        : 'En attente de validation par la modération'}
                    </span>
                  </div>

                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Lien de la fiche descriptive de votre opportunité sur la Marketplace Simplify :
                  </p>

                  <div className="p-2.5 rounded-xl bg-blue-50/70 dark:bg-slate-900 border border-blue-200 dark:border-slate-700 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={getPublicMarketplaceListingUrl(activeMarketplaceListing)}
                      className="flex-1 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(getPublicMarketplaceListingUrl(activeMarketplaceListing));
                        setCopiedMarketplaceLink(true);
                        setTimeout(() => setCopiedMarketplaceLink(false), 2000);
                      }}
                      className="btn-compact px-3.5 py-1.5 h-8 rounded-lg bg-blue-600 text-white text-xs font-bold flex items-center justify-center gap-1.5 shrink-0"
                    >
                      {copiedMarketplaceLink ? <Check size={13} /> : <Copy size={13} />}
                      <span>{copiedMarketplaceLink ? 'Copié !' : 'Copier lien offre'}</span>
                    </button>
                    <a
                      href={getPublicMarketplaceListingUrl(activeMarketplaceListing)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-compact px-3 py-1.5 h-8 rounded-lg border border-blue-300 text-blue-700 text-xs font-bold inline-flex items-center justify-center gap-1 shrink-0"
                    >
                      <ExternalLink size={12} />
                      <span>Voir l’offre</span>
                    </a>
                  </div>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* ====================================================================
          SCREEN 8: SUBMISSIONS RECEIVED LIST (Section 13)
         ==================================================================== */}
      {screen === 'submissions_list' && activeForm && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                fetchDashboard();
                setScreen('dashboard');
              }}
              className="btn-compact px-3 py-1.5 h-8 rounded-lg border border-slate-200 text-xs font-bold flex items-center gap-1.5"
            >
              <ChevronLeft size={14} />
              <span>Retour aux formulaires</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleExportSubmissions('csv')}
                disabled={submissions.length === 0}
                className="btn-compact px-3 py-1.5 h-8 rounded-lg border border-slate-200 text-xs font-bold flex items-center gap-1.5 disabled:opacity-40"
              >
                <Download size={13} />
                <span>Exporter CSV</span>
              </button>
              <button
                type="button"
                onClick={() => handleExportSubmissions('xlsx')}
                disabled={submissions.length === 0}
                className="btn-compact px-3 py-1.5 h-8 rounded-lg border border-emerald-200 text-emerald-700 bg-emerald-50 text-xs font-bold flex items-center gap-1.5 disabled:opacity-40"
              >
                <Download size={13} />
                <span>Exporter Excel</span>
              </button>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-xs space-y-4">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-blue-600">
                Dossiers reçus • {activeForm.organizationName}
              </span>
              <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                {activeForm.title} ({submissions.length} dossier{submissions.length > 1 ? 's' : ''})
              </h3>
            </div>

            {/* Search, Filter by Status & Sort Bar */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              <div className="relative flex-1">
                <Search
                  size={14}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  type="text"
                  value={subSearch}
                  onChange={e => {
                    setSubSearch(e.target.value);
                    handleOpenSubmissions(activeForm, e.target.value, subStatusFilter, subSortOrder);
                  }}
                  placeholder="Rechercher par nom, numéro de référence, e-mail..."
                  className="w-full pl-8 pr-3 py-1.5 h-9 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs outline-none"
                />
              </div>

              <select
                value={subStatusFilter}
                onChange={e => {
                  setSubStatusFilter(e.target.value);
                  handleOpenSubmissions(activeForm, subSearch, e.target.value, subSortOrder);
                }}
                className="px-3 py-1.5 h-9 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold"
              >
                <option value="ALL">Tous les statuts</option>
                {(activeForm.configurationSnapshot?.statuses || []).map((st: string) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => {
                  const nextSort = subSortOrder === 'desc' ? 'asc' : 'desc';
                  setSubSortOrder(nextSort);
                  handleOpenSubmissions(activeForm, subSearch, subStatusFilter, nextSort);
                }}
                className="btn-compact px-3 py-1.5 h-9 rounded-xl border border-slate-300 text-xs font-bold flex items-center gap-1.5"
              >
                <ArrowUpDown size={13} />
                <span>{subSortOrder === 'desc' ? 'Plus récents' : 'Plus anciens'}</span>
              </button>
            </div>

            {loadingSubmissions ? (
              <div className="py-8 text-center text-xs text-slate-400">
                Chargement des dossiers...
              </div>
            ) : submissions.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">
                Aucun dossier trouvé pour ces critères.
              </div>
            ) : (
              <div className="space-y-2.5">
                {submissions.map(sub => (
                  <div
                    key={sub.id}
                    onClick={() => handleOpenSubmissionDetail(sub.id)}
                    className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-blue-400 bg-slate-50/60 dark:bg-slate-900/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 cursor-pointer transition-all"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2 mb-1">
                        <span className="px-2 py-0.5 rounded bg-slate-900 text-white text-[10px] font-mono font-bold">
                          {sub.referenceNumber}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-800 text-[10px] font-extrabold">
                          {getStatusLabel(sub.status, false, t, i18n.language)}
                        </span>
                        <span className="text-[11px] text-slate-400">
                          {new Date(sub.submittedAt).toLocaleString('fr-FR')}
                        </span>
                      </div>
                      <div className="text-sm font-extrabold text-slate-900 dark:text-white">
                        {sub.candidateName}
                      </div>
                      <div className="text-xs text-slate-500 flex flex-wrap items-center gap-3 mt-0.5">
                        {sub.candidateEmail && <span>✉️ {sub.candidateEmail}</span>}
                        {sub.candidatePhone && <span>📞 {sub.candidatePhone}</span>}
                        <span>📎 {sub.filesCount || 0} pièce(s) jointe(s)</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      className="btn-compact px-3 py-1.5 h-8 rounded-lg bg-white border border-slate-200 text-xs font-bold flex items-center gap-1 self-start sm:self-center"
                    >
                      <span>Ouvrir le dossier</span>
                      <ChevronRight size={14} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ====================================================================
          SCREEN 9: SUBMISSION DETAIL, FILES, STATUS & INTERNAL NOTES (Sections 13 & 14)
         ==================================================================== */}
      {screen === 'submission_detail' && activeSubmissionDetail && (() => {
        const { form, submission, files, notes, history } = activeSubmissionDetail;
        const config = submission.structureVersionSnapshot || form.configurationSnapshot;
        const statuses: string[] = config?.statuses || [
          'Nouveau',
          "En cours d'examen",
          'Dossier incomplet',
          'Présélectionné',
          'Retenu',
          'Non retenu',
          'Archivé',
        ];

        return (
          <div className="space-y-4">
            <button
              type="button"
              onClick={() => handleOpenSubmissions(form)}
              className="btn-compact px-3 py-1.5 h-8 rounded-lg border border-slate-200 text-xs font-bold flex items-center gap-1.5"
            >
              <ChevronLeft size={14} />
              <span>Retour à la liste des dossiers</span>
            </button>

            {/* Candidate Header & Status Selector */}
            <div className="p-5 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-xs space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-700">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <span className="px-2.5 py-0.5 rounded bg-slate-900 text-white text-xs font-mono font-bold">
                      {submission.referenceNumber}
                    </span>
                    <span className="text-xs text-slate-500">
                      Soumis le {new Date(submission.submittedAt).toLocaleString('fr-FR')}
                    </span>
                  </div>
                  <h3 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white">
                    {submission.candidateName}
                  </h3>
                  <div className="text-xs text-slate-500 flex flex-wrap gap-3 mt-0.5">
                    {submission.candidateEmail && <span>E-mail : {submission.candidateEmail}</span>}
                    {submission.candidatePhone && <span>Tél : {submission.candidatePhone}</span>}
                  </div>
                </div>

                <div className="flex flex-col items-start sm:items-end gap-1">
                  <label className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                    Statut du dossier
                  </label>
                  <select
                    value={submission.status}
                    onChange={e => handleUpdateSubmissionStatus(submission.id, e.target.value)}
                    className="px-3 py-1.5 h-9 rounded-xl border border-blue-300 bg-blue-50 text-blue-900 text-xs font-extrabold cursor-pointer"
                  >
                    {statuses.map(st => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Answers Organized by Section + any extra custom answers */}
              {(() => {
                const knownFieldIds = new Set<string>();
                const sections = config?.sections || [];
                sections.forEach((sec: any) =>
                  (sec.fields || []).forEach((f: any) => {
                    if (f?.id) knownFieldIds.add(f.id);
                  })
                );
                const formatAnswerVal = (val: any): string => {
                  if (val === undefined || val === null || val === '') return '—';
                  if (typeof val === 'boolean') return val ? 'Oui' : 'Non';
                  if (Array.isArray(val)) return val.length > 0 ? val.join(', ') : '—';
                  if (typeof val === 'object') return JSON.stringify(val);
                  return String(val);
                };
                const extraEntries = Object.entries(submission.answers || {}).filter(
                  ([key, val]) => !knownFieldIds.has(key) && val !== undefined && val !== null && String(val).trim() !== ''
                );

                return (
                  <div className="space-y-3.5">
                    {sections.map((sec: any) => (
                      <div
                        key={sec.id}
                        className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700"
                      >
                        <h4 className="text-xs font-extrabold uppercase tracking-wider text-blue-600 mb-2.5">
                          {sec.title}
                        </h4>
                        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2.5 text-xs">
                          {(sec.fields || []).filter((f: any) => !f.excluded).map((f: any) => (
                            <div key={f.id}>
                              <dt className="text-slate-400 font-medium">{f.label}</dt>
                              <dd className="font-bold text-slate-900 dark:text-white mt-0.5 whitespace-pre-line">
                                {formatAnswerVal(submission.answers?.[f.id])}
                              </dd>
                            </div>
                          ))}
                        </dl>
                      </div>
                    ))}
                    {extraEntries.length > 0 && (
                      <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700">
                        <h4 className="text-xs font-extrabold uppercase tracking-wider text-blue-600 mb-2.5">
                          Informations complémentaires
                        </h4>
                        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2.5 text-xs">
                          {extraEntries.map(([key, val]) => (
                            <div key={key}>
                              <dt className="text-slate-400 font-medium">{key}</dt>
                              <dd className="font-bold text-slate-900 dark:text-white mt-0.5 whitespace-pre-line">
                                {formatAnswerVal(val)}
                              </dd>
                            </div>
                          ))}
                        </dl>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Attached Documents Section */}
              <div className="p-4 rounded-xl bg-blue-50/50 dark:bg-slate-900 border border-blue-100 dark:border-slate-700">
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-slate-200 mb-3">
                  Pièces jointes et documents du dossier ({files.length})
                </h4>
                {files.length === 0 ? (
                  <p className="text-xs text-slate-500">Aucune pièce jointe transmise.</p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {files.map(file => (
                      <div
                        key={file.id}
                        className="p-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                            {file.fieldLabel}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {file.originalFilename} ({Math.max(1, Math.round(file.fileSize / 1024))} Ko)
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {(file.mimeType?.startsWith('image/') || file.mimeType === 'application/pdf') && (
                            <button
                              type="button"
                              onClick={() => handlePreviewPrivateFile(file.id, file.originalFilename)}
                              disabled={previewingFileId === file.id}
                              className="btn-compact px-2.5 py-1.5 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold flex items-center gap-1 shrink-0"
                              title="Aperçu du document"
                            >
                              {previewingFileId === file.id ? (
                                <Loader2 size={12} className="animate-spin" />
                              ) : (
                                <Eye size={12} />
                              )}
                              <span>Voir</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              handleDownloadPrivateFile(file.id, file.originalFilename)
                            }
                            disabled={downloadingFileId === file.id}
                            className="btn-compact px-3 py-1.5 h-8 rounded-lg bg-blue-600 text-white text-xs font-bold flex items-center gap-1 shrink-0"
                          >
                            {downloadingFileId === file.id ? (
                              <Loader2 size={12} className="animate-spin" />
                            ) : (
                              <Download size={12} />
                            )}
                            <span>Télécharger</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {previewAttachment && (
                  <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4">
                    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
                      <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2">
                        <span className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                          📎 {previewAttachment.originalFilename}
                        </span>
                        <div className="flex items-center gap-2 shrink-0">
                          <a
                            href={previewAttachment.blobUrl}
                            download={previewAttachment.originalFilename}
                            className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-bold"
                          >
                            Télécharger
                          </a>
                          <button
                            type="button"
                            onClick={() => {
                              if (previewAttachment.blobUrl.startsWith('blob:')) {
                                URL.revokeObjectURL(previewAttachment.blobUrl);
                              }
                              setPreviewAttachment(null);
                            }}
                            className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold"
                          >
                            Fermer
                          </button>
                        </div>
                      </div>
                      <div className="flex-1 overflow-auto bg-slate-100 dark:bg-slate-950 p-3 flex items-center justify-center min-h-[60vh]">
                        {previewAttachment.mimeType.startsWith('image/') ? (
                          <img
                            src={previewAttachment.blobUrl}
                            alt={previewAttachment.originalFilename}
                            className="max-w-full max-h-[75vh] rounded-lg object-contain shadow"
                          />
                        ) : (
                          <iframe
                            src={previewAttachment.blobUrl}
                            title={previewAttachment.originalFilename}
                            className="w-full h-[75vh] rounded-lg bg-white border border-slate-200"
                          />
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Internal Notes (Private to Company) & Status History */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                {/* Internal Notes */}
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 space-y-3">
                  <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                    <MessageSquare size={14} className="text-blue-600" />
                    <span>Notes internes (Privées entreprise)</span>
                  </div>

                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newNoteText}
                      onChange={e => setNewNoteText(e.target.value)}
                      placeholder="Ajouter une observation interne sur ce candidat..."
                      className="flex-1 px-3 py-1.5 h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                    />
                    <button
                      type="button"
                      onClick={handleAddSubmissionNote}
                      className="btn-compact px-3 py-1.5 h-9 rounded-lg bg-slate-900 text-white text-xs font-bold"
                    >
                      Ajouter
                    </button>
                  </div>

                  <div className="space-y-2 max-h-48 overflow-y-auto">
                    {notes.length === 0 ? (
                      <p className="text-[11px] text-slate-400 italic">
                        Aucune note interne pour ce dossier.
                      </p>
                    ) : (
                      notes.map(n => (
                        <div
                          key={n.id}
                          className="p-2.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                        >
                          <div className="text-slate-800 dark:text-slate-100 font-medium">
                            {n.content}
                          </div>
                          <div className="text-[10px] text-slate-400 mt-1">
                            Par {n.authorEmail || 'Entreprise'} •{' '}
                            {new Date(n.createdAt).toLocaleString('fr-FR')}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* Status History */}
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 space-y-3">
                  <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                    <History size={14} className="text-blue-600" />
                    <span>Historique des statuts</span>
                  </div>

                  <div className="space-y-2 max-h-56 overflow-y-auto">
                    {history.map(h => (
                      <div
                        key={h.id}
                        className="p-2.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs flex items-center justify-between gap-2"
                      >
                        <div>
                          <span className="font-bold text-slate-900 dark:text-white">
                            {h.oldStatus ? `${h.oldStatus} → ${h.newStatus}` : h.newStatus}
                          </span>
                          <div className="text-[10px] text-slate-400">
                            {h.changedByEmail || 'Entreprise'}
                          </div>
                        </div>
                        <span className="text-[10px] text-slate-400 shrink-0">
                          {new Date(h.createdAt).toLocaleString('fr-FR')}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ====================================================================
          SCREEN 10: FORM STATISTICS & PARAMETERS (Section 16)
         ==================================================================== */}
      {screen === 'form_stats' && activeForm && (
        <div className="space-y-4">
          <button
            type="button"
            onClick={() => setScreen('dashboard')}
            className="btn-compact px-3 py-1.5 h-8 rounded-lg border border-slate-200 text-xs font-bold flex items-center gap-1.5"
          >
            <ChevronLeft size={14} />
            <span>Retour au tableau de bord</span>
          </button>

          <div className="p-5 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-xs space-y-5">
            <div>
              <span className="text-xs font-extrabold uppercase tracking-wider text-blue-600">
                Statistiques & Paramètres
              </span>
              <h3 className="text-lg font-extrabold text-slate-900 dark:text-white">
                {activeForm.title}
              </h3>
            </div>

            {formStatsData && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                    <div className="text-2xl font-extrabold text-slate-900 dark:text-white">
                      {formStatsData.viewsCount}
                    </div>
                    <div className="text-xs font-bold text-slate-500">
                      Consultations du formulaire
                    </div>
                  </div>
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                    <div className="text-2xl font-extrabold text-blue-600">
                      {formStatsData.submissionsCount}
                    </div>
                    <div className="text-xs font-bold text-slate-500">
                      Soumissions complètes reçues
                    </div>
                  </div>
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                    <div className="text-2xl font-extrabold text-emerald-600">
                      {formStatsData.conversionRate}%
                    </div>
                    <div className="text-xs font-bold text-slate-500">
                      Taux de soumission
                    </div>
                  </div>
                </div>

                <div>
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 mb-2.5">
                    Répartition des dossiers par statut
                  </h4>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {Object.entries(formStatsData.byStatus || {}).map(([st, count]) => (
                      <div
                        key={st}
                        className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-between"
                      >
                        <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                          {st}
                        </span>
                        <span className="text-sm font-extrabold text-blue-600">
                          {String(count)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* ====================================================================
          ADMIN SCREEN: CENTRALIZED MANAGEMENT OF 19 TEMPLATES (Section 17)
         ==================================================================== */}
      {screen === 'admin_catalog' && isAdmin && (
        <div className="space-y-4">
          <div className="p-4 rounded-2xl bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-extrabold uppercase tracking-wider">
                Administration centralisée des modèles Simplify
              </h3>
              <p className="text-xs text-slate-300 mt-0.5">
                Toute modification d’un modèle incrémente automatiquement sa version sans altérer les formulaires déjà publiés par les entreprises.
              </p>
            </div>
          </div>

          {adminEditingTemplate ? (
            <div className="p-5 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 space-y-4">
              <h4 className="text-sm font-extrabold">
                Modifier le modèle : {adminEditingTemplate.name} (v{adminEditingTemplate.version} → v{adminEditingTemplate.version + 1})
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold mb-1">Nom du modèle</label>
                  <input
                    type="text"
                    value={adminEditingTemplate.name}
                    onChange={e =>
                      setAdminEditingTemplate({
                        ...adminEditingTemplate,
                        name: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">Catégorie</label>
                  <select
                    value={adminEditingTemplate.categoryId}
                    onChange={e =>
                      setAdminEditingTemplate({
                        ...adminEditingTemplate,
                        categoryId: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                  >
                    {categories.map(c => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold mb-1">Description</label>
                  <textarea
                    rows={2}
                    value={adminEditingTemplate.description}
                    onChange={e =>
                      setAdminEditingTemplate({
                        ...adminEditingTemplate,
                        description: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                  />
                </div>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAdminEditingTemplate(null)}
                  className="btn-compact px-3 py-1.5 h-8 rounded-lg border text-xs font-bold"
                >
                  Annuler
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const headers = await getAuthHeaders();
                    const res = await fetch('/api/admin/forms/templates', {
                      method: 'POST',
                      headers,
                      body: JSON.stringify(adminEditingTemplate),
                    });
                    if (res.ok) {
                      setAdminEditingTemplate(null);
                      fetchCatalog();
                    }
                  }}
                  className="btn-compact btn-primary px-4 py-1.5 h-8 rounded-lg bg-blue-600 text-white text-xs font-bold"
                >
                  Enregistrer nouvelle version
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              {templates.map(tpl => (
                <div
                  key={tpl.id}
                  className="p-3.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="text-xs font-extrabold text-slate-900 dark:text-white">
                      {tpl.name}{' '}
                      <span className="text-blue-600 font-mono">(v{tpl.version})</span>
                    </div>
                    <div className="text-[11px] text-slate-500">{tpl.description}</div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setAdminEditingTemplate(tpl)}
                      className="btn-compact px-3 py-1 h-7 rounded border text-xs font-bold"
                    >
                      Éditer (v{tpl.version + 1})
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ====================================================================
          COMPANY SCREEN: MES OPPORTUNITÉS PUBLIÉES (MARKETPLACE)
         ==================================================================== */}
      {screen === 'my_marketplace' && (
        <div className="space-y-4">
          <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-slate-900 via-blue-950 to-indigo-950 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-blue-300">
                <Globe size={13} />
                <span>Espace Entreprise • Marketplace Simplify</span>
              </div>
              <h3 className="text-base sm:text-lg font-extrabold mt-0.5">
                Mes opportunités publiées ({myMarketplaceListings.length})
              </h3>
              <p className="text-xs text-slate-300 mt-0.5">
                Gérez la visibilité de vos annonces sur la Marketplace publique sans jamais perdre vos formulaires ni les candidatures reçues.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setScreen('library')}
                className="btn-compact px-3.5 py-2 h-9 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5"
              >
                <Plus size={14} />
                <span>Nouvelle opportunité</span>
              </button>
            </div>
          </div>

          {/* Section d'accès direct et permanent à la Marketplace Simplify */}
          <MarketplacePublicAddressSection
            onOpenPublicMarketplace={onOpenPublicMarketplace}
            onOpenShareModal={() => setIsShareMarketplaceOpen(true)}
            copied={copiedMarketplaceLink}
            onCopy={handleCopyMarketplaceUrl}
          />

          {loadingMyMarketplace ? (
            <div className="py-10 text-center text-xs text-slate-400 flex flex-col items-center gap-2">
              <Loader2 size={20} className="animate-spin text-blue-600" />
              <span>Chargement de vos opportunités Marketplace...</span>
            </div>
          ) : myMarketplaceListings.length === 0 ? (
            <div className="p-8 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 text-center bg-slate-50/50 dark:bg-slate-800/40 space-y-3">
              <Globe size={28} className="mx-auto text-slate-400" />
              <div className="text-sm font-bold text-slate-800 dark:text-slate-200">
                Aucune opportunité publiée dans la Marketplace pour le moment
              </div>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Pour publier une offre dans la Marketplace publique, créez ou modifiez un formulaire et activez l’option « Publier cette opportunité sur la Marketplace Simplify ».
              </p>
              <button
                type="button"
                onClick={() => setScreen('dashboard')}
                className="btn-compact px-4 py-2 h-9 rounded-xl bg-blue-600 text-white text-xs font-bold inline-flex items-center gap-1.5"
              >
                <span>Voir mes formulaires</span>
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {myMarketplaceListings.map((item) => {
                const publicUrl = getPublicMarketplaceListingUrl(item);
                const linkedForm = myForms.find((f) => f.id === item.formId);

                return (
                  <div
                    key={item.id}
                    className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-2xs space-y-3"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          {/* Status Badge */}
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-extrabold uppercase ${
                              item.isExpired
                                ? 'bg-red-100 text-red-800'
                                : item.visibility === 'private_link'
                                ? 'bg-slate-200 text-slate-700'
                                : item.status === 'published'
                                ? 'bg-emerald-100 text-emerald-800'
                                : item.status === 'closed'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-blue-100 text-blue-800'
                            }`}
                          >
                            {item.isExpired
                              ? 'Expirée'
                              : item.visibility === 'private_link'
                              ? 'Lien privé uniquement'
                              : item.status === 'published'
                              ? 'Publiée'
                              : item.status === 'closed'
                              ? 'Clôturée'
                              : item.status === 'suspended'
                              ? 'Suspendue'
                              : 'En revue'}
                          </span>

                          {/* Moderation Badge */}
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              item.moderationStatus === 'approved'
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : item.moderationStatus === 'rejected'
                                ? 'bg-red-50 text-red-700 border border-red-200'
                                : 'bg-amber-50 text-amber-700 border border-amber-200'
                            }`}
                          >
                            {item.moderationStatus === 'approved'
                              ? 'Modération : Approuvée'
                              : item.moderationStatus === 'rejected'
                              ? 'Modération : Refusée'
                              : 'Modération : En attente'}
                          </span>

                          <span className="text-xs font-bold text-blue-600 dark:text-blue-400">
                            {item.categoryLabel}
                          </span>
                        </div>

                        <h4 className="text-base font-extrabold text-slate-900 dark:text-white">
                          {item.title}
                        </h4>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 tabular-nums">
                          <span>Entreprise : <strong>{item.organizationName}</strong></span>
                          {item.location && <span>Lieu : {item.location}, {item.country}</span>}
                          <span>Consultations : <strong>{item.viewsCount || 0}</strong></span>
                          <span>Candidatures reçues : <strong>{item.applicationsCount || 0}</strong></span>
                          {item.applicationDeadline && (
                            <span className="text-amber-700 dark:text-amber-400 font-semibold">
                              Date limite : {new Date(item.applicationDeadline).toLocaleDateString('fr-FR')}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <a
                          href={publicUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn-compact px-3 py-1.5 h-8 rounded-lg border border-blue-200 bg-blue-50 text-blue-700 text-xs font-bold inline-flex items-center gap-1.5"
                        >
                          <ExternalLink size={13} />
                          <span>Page publique</span>
                        </a>

                        {linkedForm && (
                          <button
                            type="button"
                            onClick={() => handleOpenSubmissions(linkedForm)}
                            className="btn-compact px-3 py-1.5 h-8 rounded-lg bg-slate-900 text-white text-xs font-bold inline-flex items-center gap-1.5"
                          >
                            <FolderOpen size={13} />
                            <span>Candidatures ({item.applicationsCount || 0})</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Action Controls Row */}
                    <div className="pt-3 border-t border-slate-100 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {linkedForm && (
                          <button
                            type="button"
                            onClick={() => handleEditExistingForm(linkedForm)}
                            className="btn-compact px-2.5 py-1 h-7 rounded border border-slate-200 font-semibold"
                          >
                            Modifier l’annonce
                          </button>
                        )}

                        {item.visibility !== 'public_marketplace' || item.status === 'suspended' ? (
                          <button
                            type="button"
                            onClick={async () => {
                              const headers = await getAuthHeaders();
                              const res = await fetch(`/api/forms/marketplace/${item.id}/status`, {
                                method: 'PUT',
                                headers,
                                body: JSON.stringify({
                                  visibility: 'public_marketplace',
                                  status: 'published',
                                }),
                              });
                              if (res.ok) {
                                fetchMyMarketplaceListings();
                                setActionSuccess('Annonce réactivée sur la Marketplace.');
                                setTimeout(() => setActionSuccess(null), 3000);
                              }
                            }}
                            className="btn-compact px-2.5 py-1 h-7 rounded border border-emerald-200 text-emerald-700 font-semibold"
                          >
                            Publier sur la Marketplace
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={async () => {
                              const headers = await getAuthHeaders();
                              const res = await fetch(`/api/forms/marketplace/${item.id}/status`, {
                                method: 'PUT',
                                headers,
                                body: JSON.stringify({
                                  visibility: 'suspended',
                                  status: 'suspended',
                                }),
                              });
                              if (res.ok) {
                                fetchMyMarketplaceListings();
                                setActionSuccess('Publication temporairement suspendue.');
                                setTimeout(() => setActionSuccess(null), 3000);
                              }
                            }}
                            className="btn-compact px-2.5 py-1 h-7 rounded border border-amber-200 text-amber-700 font-semibold"
                          >
                            Suspendre
                          </button>
                        )}

                        {item.visibility !== 'private_link' && (
                          <button
                            type="button"
                            onClick={async () => {
                              const headers = await getAuthHeaders();
                              const res = await fetch(`/api/forms/marketplace/${item.id}/status`, {
                                method: 'PUT',
                                headers,
                                body: JSON.stringify({
                                  visibility: 'private_link',
                                }),
                              });
                              if (res.ok) {
                                fetchMyMarketplaceListings();
                                setActionSuccess('Annonce retirée de la Marketplace (le lien privé du formulaire reste actif).');
                                setTimeout(() => setActionSuccess(null), 3500);
                              }
                            }}
                            className="btn-compact px-2.5 py-1 h-7 rounded border border-slate-200 text-slate-600 font-semibold"
                          >
                            Retirer (Lien privé seul)
                          </button>
                        )}

                        {item.status !== 'closed' && (
                          <button
                            type="button"
                            onClick={async () => {
                              const headers = await getAuthHeaders();
                              const res = await fetch(`/api/forms/marketplace/${item.id}/status`, {
                                method: 'PUT',
                                headers,
                                body: JSON.stringify({
                                  status: 'closed',
                                }),
                              });
                              if (res.ok) {
                                fetchMyMarketplaceListings();
                                fetchDashboard();
                                setActionSuccess('Candidatures clôturées.');
                                setTimeout(() => setActionSuccess(null), 3000);
                              }
                            }}
                            className="btn-compact px-2.5 py-1 h-7 rounded border border-red-200 text-red-600 font-semibold"
                          >
                            Clôturer les candidatures
                          </button>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(publicUrl);
                            setActionSuccess('Lien de l’offre copié dans le presse-papiers !');
                            setTimeout(() => setActionSuccess(null), 2500);
                          }}
                          className="btn-compact px-2.5 py-1 h-7 rounded border border-slate-200 font-semibold flex items-center gap-1"
                        >
                          <Copy size={11} />
                          <span>Copier lien offre</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ====================================================================
          ADMIN SCREEN: MODÉRATION MARKETPLACE, SIGNALEMENTS & SAUVEGARDES
         ==================================================================== */}
      {screen === 'admin_marketplace' && isAdmin && (
        <div className="space-y-4">
          <div className="p-4 rounded-2xl bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-extrabold uppercase tracking-wider flex items-center gap-2">
                <ShieldCheck size={16} className="text-blue-400" />
                <span>Modération Marketplace & Sécurité des données</span>
              </h3>
              <p className="text-xs text-slate-300 mt-0.5">
                Validez ou refusez les opportunités soumises, traitez les signalements visiteurs et vérifiez les sauvegardes PostgreSQL isolées.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                data-active={adminMarketplaceTab === 'listings' ? 'true' : 'false'}
                onClick={() => setAdminMarketplaceTab('listings')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                  adminMarketplaceTab === 'listings' ? 'active bg-slate-900 text-white' : 'bg-slate-800 text-slate-300'
                }`}
              >
                Annonces ({adminListings.length})
              </button>
              <button
                type="button"
                data-active={adminMarketplaceTab === 'reports' ? 'true' : 'false'}
                onClick={() => setAdminMarketplaceTab('reports')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                  adminMarketplaceTab === 'reports' ? 'active bg-slate-900 text-white' : 'bg-slate-800 text-slate-300'
                }`}
              >
                Signalements ({adminReports.length})
              </button>
              <button
                type="button"
                data-active={adminMarketplaceTab === 'backups' ? 'true' : 'false'}
                onClick={() => setAdminMarketplaceTab('backups')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                  adminMarketplaceTab === 'backups' ? 'active bg-slate-900 text-white' : 'bg-slate-800 text-slate-300'
                }`}
              >
                Sauvegardes & Audit
              </button>
            </div>
          </div>

          {/* Section d'accès direct et permanent à la Marketplace Simplify */}
          <MarketplacePublicAddressSection
            onOpenPublicMarketplace={onOpenPublicMarketplace}
            onOpenShareModal={() => setIsShareMarketplaceOpen(true)}
            copied={copiedMarketplaceLink}
            onCopy={handleCopyMarketplaceUrl}
          />

          {adminMarketplaceTab === 'listings' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {(['ALL', 'pending', 'approved', 'rejected'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      data-active={adminModerationFilter === st ? 'true' : 'false'}
                      onClick={() => {
                        setAdminModerationFilter(st);
                        fetchAdminMarketplaceData(st);
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${
                        adminModerationFilter === st
                          ? 'active bg-slate-900 text-white border-slate-900'
                          : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {st === 'ALL'
                        ? 'Toutes'
                        : st === 'pending'
                        ? 'En attente'
                        : st === 'approved'
                        ? 'Approuvées'
                        : 'Refusées'}
                    </button>
                  ))}
                </div>
              </div>

              {loadingAdminMarketplace ? (
                <div className="py-8 text-center text-xs text-slate-400">Chargement des annonces...</div>
              ) : adminListings.length === 0 ? (
                <div className="p-8 rounded-2xl border text-center text-xs text-slate-500">
                  Aucune annonce trouvée pour ce filtre.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {adminListings.map((item) => (
                    <div
                      key={item.id}
                      className="p-4 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-extrabold uppercase ${
                              item.moderationStatus === 'approved'
                                ? 'bg-emerald-100 text-emerald-800'
                                : item.moderationStatus === 'rejected'
                                ? 'bg-red-100 text-red-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {getStatusLabel(item.moderationStatus, false, t, i18n.language)}
                          </span>
                          <span className="text-xs font-bold text-blue-600">{item.categoryLabel}</span>
                          <span className="text-xs text-slate-500">• {item.organizationName}</span>
                        </div>
                        <div className="text-sm font-extrabold text-slate-900 dark:text-white">
                          {item.title}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Visibilité : <strong>{getVisibilityLabel(item.visibility, t, i18n.language)}</strong> | Statut : <strong>{getStatusLabel(item.status, false, t, i18n.language)}</strong> | Candidatures : <strong>{item.applicationsCount || 0}</strong>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={async () => {
                            const headers = await getAuthHeaders();
                            const res = await fetch(`/api/admin/marketplace/listings/${item.id}/moderate`, {
                              method: 'PUT',
                              headers,
                              body: JSON.stringify({ action: 'approve' }),
                            });
                            if (res.ok) {
                              fetchAdminMarketplaceData();
                              setActionSuccess('Annonce approuvée et publiée sur la Marketplace.');
                              setTimeout(() => setActionSuccess(null), 3000);
                            }
                          }}
                          className="btn-compact px-3 py-1.5 h-8 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                        >
                          Approuver
                        </button>

                        <button
                          type="button"
                          onClick={async () => {
                            const headers = await getAuthHeaders();
                            const res = await fetch(`/api/admin/marketplace/listings/${item.id}/moderate`, {
                              method: 'PUT',
                              headers,
                              body: JSON.stringify({ action: 'suspend', note: 'Suspendue par un administrateur' }),
                            });
                            if (res.ok) {
                              fetchAdminMarketplaceData();
                              setActionSuccess('Annonce suspendue.');
                              setTimeout(() => setActionSuccess(null), 3000);
                            }
                          }}
                          className="btn-compact px-3 py-1.5 h-8 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold"
                        >
                          Suspendre
                        </button>

                        <button
                          type="button"
                          onClick={async () => {
                            const headers = await getAuthHeaders();
                            const res = await fetch(`/api/admin/marketplace/listings/${item.id}/moderate`, {
                              method: 'PUT',
                              headers,
                              body: JSON.stringify({ action: 'reject', note: 'Non conforme aux règles de la Marketplace Simplify' }),
                            });
                            if (res.ok) {
                              fetchAdminMarketplaceData();
                              setActionSuccess('Annonce refusée.');
                              setTimeout(() => setActionSuccess(null), 3000);
                            }
                          }}
                          className="btn-compact px-3 py-1.5 h-8 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold"
                        >
                          Refuser
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {adminMarketplaceTab === 'reports' && (
            <div className="space-y-2.5">
              {adminReports.length === 0 ? (
                <div className="p-8 rounded-2xl border text-center text-xs text-slate-500">
                  Aucun signalement visiteur enregistré.
                </div>
              ) : (
                adminReports.map((rep) => (
                  <div
                    key={rep.id}
                    className="p-4 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded bg-red-100 text-red-800 text-[10px] font-extrabold uppercase">
                          Motif : {rep.reason}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-bold">
                          Statut : {getStatusLabel(rep.status, false, t, i18n.language)}
                        </span>
                        <span className="text-[11px] text-slate-400">
                          {new Date(rep.createdAt).toLocaleString('fr-FR')}
                        </span>
                      </div>
                      <div className="text-xs font-bold text-slate-900 dark:text-white">
                        Annonce signalée : {rep.listingTitle || rep.listingId} ({rep.organizationName || 'Organisation'})
                      </div>
                      {rep.description && (
                        <p className="text-xs text-slate-600 dark:text-slate-300">{rep.description}</p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={async () => {
                          const headers = await getAuthHeaders();
                          const res = await fetch(`/api/admin/marketplace/reports/${rep.id}/review`, {
                            method: 'PUT',
                            headers,
                            body: JSON.stringify({ status: 'dismissed' }),
                          });
                          if (res.ok) fetchAdminMarketplaceData();
                        }}
                        className="btn-compact px-3 py-1.5 h-8 rounded-lg border border-slate-200 text-xs font-bold"
                      >
                        Classer sans suite
                      </button>

                      <button
                        type="button"
                        onClick={async () => {
                          const headers = await getAuthHeaders();
                          const res = await fetch(`/api/admin/marketplace/reports/${rep.id}/review`, {
                            method: 'PUT',
                            headers,
                            body: JSON.stringify({ status: 'action_taken', suspendListing: true }),
                          });
                          if (res.ok) {
                            fetchAdminMarketplaceData();
                            setActionSuccess('Annonce suspendue suite au signalement.');
                            setTimeout(() => setActionSuccess(null), 3000);
                          }
                        }}
                        className="btn-compact px-3 py-1.5 h-8 rounded-lg bg-red-600 text-white text-xs font-bold"
                      >
                        Suspendre l’annonce
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {adminMarketplaceTab === 'backups' && (
            <div className="p-5 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h4 className="text-sm font-extrabold flex items-center gap-2">
                    <Database size={16} className="text-blue-600" />
                    <span>Sauvegarde externe PostgreSQL (SHA-256) & Test de restauration isolé</span>
                  </h4>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Générez une archive externe vérifiée par empreinte SHA-256 et testez sa restauration dans un schéma PostgreSQL isolé.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      const headers = await getAuthHeaders();
                      const res = await adminFetchWithStepUp('/api/admin/system/backups', {
                        method: 'POST',
                        headers,
                        body: JSON.stringify({ label: 'manual_admin_backup' }),
                      });
                      const data = await res.json();
                      if (res.ok && data.success) {
                        setLastBackupResult(data.backup);
                        setActionSuccess(`Sauvegarde créée (SHA-256 : ${data.backup.checksumSha256.slice(0, 16)}...)`);
                        setTimeout(() => setActionSuccess(null), 4000);
                      }
                    }}
                    className="btn-compact px-3.5 py-2 h-9 rounded-xl bg-blue-600 text-white text-xs font-bold"
                  >
                    Créer une sauvegarde vérifiée
                  </button>

                  {lastBackupResult?.backupId && (
                    <button
                      type="button"
                      onClick={async () => {
                        const headers = await getAuthHeaders();
                        const res = await adminFetchWithStepUp(`/api/admin/system/backups/${lastBackupResult.backupId}/verify-restore`, {
                          method: 'POST',
                          headers,
                        });
                        const data = await res.json();
                        if (res.ok && data.success) {
                          setRestoreVerifyResult(data.verification);
                          setActionSuccess('Test de restauration dans un schéma isolé réussi !');
                          setTimeout(() => setActionSuccess(null), 4000);
                        }
                      }}
                      className="btn-compact px-3.5 py-2 h-9 rounded-xl bg-emerald-600 text-white text-xs font-bold"
                    >
                      Tester la restauration isolée
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={async () => {
                      const headers = await getAuthHeaders();
                      const res = await fetch('/api/admin/system/storage-audit', { headers });
                      const data = await res.json();
                      if (res.ok && data.success) {
                        setStorageAuditResult(data.audit);
                      }
                    }}
                    className="btn-compact px-3.5 py-2 h-9 rounded-xl border border-slate-300 text-xs font-bold"
                  >
                    Exécuter l’audit comparatif
                  </button>
                </div>
              </div>

              {lastBackupResult && (
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-mono space-y-1">
                  <div className="font-bold text-blue-600">Dernière sauvegarde : {lastBackupResult.backupId}</div>
                  <div>SHA-256 : {lastBackupResult.checksumSha256}</div>
                  <div>Archive externe : {lastBackupResult.externalArchivePath}</div>
                  <div>Compteurs : {JSON.stringify(lastBackupResult.rowCounts)}</div>
                </div>
              )}

              {restoreVerifyResult && (
                <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 text-xs font-mono space-y-1">
                  <div className="font-bold text-emerald-700">
                    Restauration isolée vérifiée ({restoreVerifyResult.isolatedSchemaName})
                  </div>
                  <div>Compteurs restaurés : {JSON.stringify(restoreVerifyResult.restoredCounts)}</div>
                </div>
              )}

              {storageAuditResult && (
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-mono space-y-1">
                  <div className="font-bold text-indigo-600">Audit comparatif PostgreSQL / Cache JSON (lecture seule)</div>
                  <div>PostgreSQL : {JSON.stringify(storageAuditResult.postgresCounts)}</div>
                  <div>Cache JSON : {JSON.stringify(storageAuditResult.jsonCacheCounts)}</div>
                </div>
              )}
            </div>
          )}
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

      {/* Modal d'accréditation et de contact WhatsApp officiel pour les organisations */}
      <OrganizationVerificationModal
        isOpen={showVerificationModal}
        onClose={() => {
          setShowVerificationModal(false);
          setVerificationModalBanner(null);
        }}
        currentUser={currentUser}
        contextBannerMessage={verificationModalBanner}
        initialAccess={orgAccess}
        onStatusUpdated={(nextAccess) => setOrgAccess(nextAccess)}
        onNavigatePublish={() => {
          const jobTpl =
            templates.find((t) => t.id === 'tpl_recrutement_personnel') ||
            templates.find((t) => t.categoryId === 'recrutement') ||
            INITIAL_FORM_TEMPLATES[0];
          if (jobTpl) {
            initTemplateState(jobTpl, false, true);
            setScreen('customize');
          }
        }}
      />
    </div>
  );
};

export default FormsRegistrationsPanel;

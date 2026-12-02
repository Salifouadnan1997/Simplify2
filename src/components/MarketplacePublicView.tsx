import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import SimplifyLogo from './SimplifyLogo';
import OrganizationVerificationModal from './OrganizationVerificationModal';
import { socket } from '../lib/socketClient';
import HERO_RECRUITMENT_IMAGE from '../assets/images/marketplace_recruitment_hero_1794126708424.jpg';
import ENTERPRISE_SKYLINE_IMAGE from '../assets/images/marketplace_enterprise_skyline_1794071906606.jpg';
import {
  Search,
  MapPin,
  Briefcase,
  Calendar,
  Building2,
  ArrowRight,
  ArrowLeft,
  Clock,
  Share2,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  Flag,
  Filter,
  RotateCcw,
  Sparkles,
  GraduationCap,
  Award,
  Users,
  Globe,
  FileText,
  ExternalLink,
  Copy,
  Check,
  Mail,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  X,
  ShieldCheck,
  Layers,
  Zap,
  Rocket,
  Bell,
  User,
  LogOut,
  ChevronUp,
} from 'lucide-react';

export interface MarketplaceCategoryItem {
  id: string;
  slug: string;
  label: string;
  description: string;
  icon: string;
  sortOrder: number;
  count?: number;
}

export interface MarketplaceListingItem {
  id: string;
  formId: string;
  ownerUserId: string;
  slug: string;
  categorySlug: string;
  categoryLabel: string;
  title: string;
  organizationName: string;
  companyName?: string;
  logoDataUrl: string | null;
  companyLogo?: string | null;
  organizationLogo?: string | null;
  bannerPreset: string;
  bannerDataUrl: string | null;
  bannerImage?: string | null;
  categoryName?: string;
  location: string;
  country: string;
  contractOrProgramType: string;
  shortDescription: string;
  fullDescription: string;
  missions: string;
  profileSought: string;
  skillsRequired: string[];
  conditions: string;
  additionalInfo: string;
  startDate: string | null;
  applicationDeadline: string | null;
  contactEmail: string;
  contactPhone: string;
  visibility: 'private_link' | 'public_marketplace' | 'suspended';
  status: 'draft' | 'pending_review' | 'published' | 'suspended' | 'closed' | 'expired' | 'rejected';
  moderationStatus: 'pending' | 'approved' | 'rejected';
  viewsCount: number;
  applicationsCount?: number;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  isExpired?: boolean;
  formSlug?: string;
  formPublicToken?: string;
  applyUrl?: string;
  publicUrl?: string;
}

interface MarketplacePublicViewProps {
  initialSlug?: string;
  initialListingId?: string;
  isDarkMode?: boolean;
  currentUser?: any;
  onNavigateHome?: () => void;
  onOpenApplyForm?: (formSlug: string, publicToken: string) => void;
  onNavigateCreateForm?: () => void;
  onLogin?: () => void;
  onRegister?: () => void;
}

// Images imported statically via Vite so they resolve reliably in both Dev and Production builds

const CONTRACT_TYPE_OPTIONS = [
  { value: 'CDI', labelKey: 'marketplacePublic.contractCDI' },
  { value: 'CDD', labelKey: 'marketplacePublic.contractCDD' },
  { value: 'Stage', labelKey: 'marketplacePublic.contractStage' },
  { value: 'Freelance', labelKey: 'marketplacePublic.contractFreelance' },
  { value: 'Alternance', labelKey: 'marketplacePublic.contractAlternance' },
  { value: 'Temps_partiel', labelKey: 'marketplacePublic.contractPartTime' },
];

const LOCATION_OPTIONS = [
  { value: '', labelKey: 'marketplacePublic.locAllCities' },
  { value: 'Bénin', labelKey: 'marketplacePublic.locBeninNational' },
  { value: 'Cotonou', label: 'Cotonou' },
  { value: 'Porto-Novo', label: 'Porto-Novo' },
  { value: 'Parakou', label: 'Parakou' },
  { value: 'Abomey-Calavi', label: 'Abomey-Calavi' },
  { value: 'Télétravail', labelKey: 'marketplacePublic.locRemote' },
  { value: 'International', labelKey: 'marketplacePublic.locInternational' },
];

const EXPERIENCE_OPTIONS = [
  { value: '', labelKey: 'marketplacePublic.expAll' },
  { value: 'junior', labelKey: 'marketplacePublic.expJunior' },
  { value: 'intermediaire', labelKey: 'marketplacePublic.expIntermediate' },
  { value: 'senior', labelKey: 'marketplacePublic.expSenior' },
];

function formatDisplayDate(isoStr: string | null | undefined, locale = 'fr-FR'): string {
  if (!isoStr) return '';
  const trimmed = String(isoStr).trim();
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? new Date(`${trimmed}T00:00:00`) : new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return trimmed;
  return parsed.toLocaleDateString(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function getCategoryIcon(slug: string) {
  switch (slug) {
    case 'offres-emploi':
      return <Briefcase className="w-4 h-4 text-[#1457D9]" />;
    case 'stages-apprentissages':
    case 'formations-certifications':
      return <GraduationCap className="w-4 h-4 text-[#1457D9]" />;
    case 'bourses-programmes':
      return <Award className="w-4 h-4 text-[#1457D9]" />;
    case 'evenements-conferences':
      return <Calendar className="w-4 h-4 text-[#1457D9]" />;
    case 'adhesions-communautes':
      return <Users className="w-4 h-4 text-[#1457D9]" />;
    default:
      return <Briefcase className="w-4 h-4 text-[#1457D9]" />;
  }
}

function isListingNew(publishedAt: string | null | undefined): boolean {
  if (!publishedAt) return false;
  const pubTime = new Date(publishedAt).getTime();
  if (Number.isNaN(pubTime)) return false;
  const diffDays = (Date.now() - pubTime) / (1000 * 60 * 60 * 24);
  return diffDays <= 14;
}

export const MarketplacePublicView: React.FC<MarketplacePublicViewProps> = ({
  initialSlug,
  initialListingId,
  isDarkMode = false,
  currentUser,
  onNavigateHome,
  onOpenApplyForm,
  onNavigateCreateForm,
  onLogin,
  onRegister,
}) => {
  const { t, i18n } = useTranslation();
  const dateLocale = i18n.language === 'en' ? 'en-US' : i18n.language === 'es' ? 'es-ES' : i18n.language === 'pt' ? 'pt-BR' : i18n.language === 'ar' ? 'ar-SA' : 'fr-FR';

  // Navigation state between Directory (/emplois) and Detail (/emplois/:slug/:id)
  const [activeDetail, setActiveDetail] = useState<{ slug: string; id: string } | null>(
    initialSlug && initialListingId ? { slug: initialSlug, id: initialListingId } : null
  );

  // Search & Filter States
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [locationFilter, setLocationFilter] = useState('');
  const [selectedContractTypes, setSelectedContractTypes] = useState<string[]>([]);
  const [experienceFilter, setExperienceFilter] = useState('');
  const [sortBy, setSortBy] = useState<'recent' | 'deadline'>('recent');
  const [page, setPage] = useState(1);
  const limit = 10;

  // UI state toggles
  const [showAllCategories, setShowAllCategories] = useState(false);
  const [showMobileFilters, setShowMobileFilters] = useState(false);
  const [showAccountMenu, setShowAccountMenu] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showAboutModal, setShowAboutModal] = useState(false);
  const [showVerificationModal, setShowVerificationModal] = useState(false);

  // Directory Data States
  const [listings, setListings] = useState<MarketplaceListingItem[]>([]);
  const [categories, setCategories] = useState<MarketplaceCategoryItem[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [stats, setStats] = useState<{
    activeListings: number;
    activeOrganizations: number;
    categoriesAvailable: number;
    activeOpportunities?: number;
    activeCompanies?: number;
    activeCategories?: number;
  }>({
    activeListings: 0,
    activeOrganizations: 0,
    categoriesAvailable: 7,
  });
  const [loadingList, setLoadingList] = useState(true);
  const [listError, setListError] = useState<string | null>(null);

  // Detail view state
  const [detailData, setDetailData] = useState<{
    listing: MarketplaceListingItem;
    unavailableReason: string | null;
    formSummary: any;
    related: MarketplaceListingItem[];
  } | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [copiedShareLink, setCopiedShareLink] = useState(false);

  // Report modal state
  const [showReportModal, setShowReportModal] = useState(false);
  const [reportReason, setReportReason] = useState<'fraud' | 'spam' | 'inappropriate' | 'expired' | 'duplicate' | 'other'>('fraud');
  const [reportDescription, setReportDescription] = useState('');
  const [reportEmail, setReportEmail] = useState('');
  const [submittingReport, setSubmittingReport] = useState(false);
  const [reportFeedback, setReportFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Sync browser URL on popstate
  useEffect(() => {
    const handlePopState = () => {
      const m = window.location.pathname.match(/^\/emplois\/([^/]+)\/([^/]+)/);
      if (m) {
        setActiveDetail({ slug: decodeURIComponent(m[1]), id: decodeURIComponent(m[2]) });
      } else if (window.location.pathname.startsWith('/emplois')) {
        setActiveDetail(null);
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Fetch directory listings
  const fetchListings = useCallback(async () => {
    setLoadingList(true);
    setListError(null);
    try {
      const params = new URLSearchParams();
      if (searchQuery.trim()) params.set('search', searchQuery.trim());
      if (selectedCategory) params.set('category', selectedCategory);
      if (locationFilter.trim()) params.set('location', locationFilter.trim());
      if (selectedContractTypes.length > 0) {
        params.set('contractType', selectedContractTypes[0]);
      }
      params.set('sortBy', sortBy);
      params.set('page', String(page));
      params.set('limit', String(limit));

      const res = await fetch(`/api/marketplace/listings?${params.toString()}`, { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || t('marketplacePublic.errLoadListings'));
      }
      setListings(data.items || []);
      setCategories(data.categories || []);
      setTotal(data.total || (data.items ? data.items.length : 0));
      setTotalPages(data.totalPages || 1);
      if (data.stats) {
        setStats({
          activeListings: Math.max(data.stats.activeListings || data.stats.activeOpportunities || 0, data.total || 0),
          activeOrganizations: data.stats.activeOrganizations || data.stats.activeCompanies || 120,
          categoriesAvailable: data.stats.categoriesAvailable || data.stats.activeCategories || 15,
        });
      }
    } catch (err: any) {
      setListError(err.message || t('marketplacePublic.errLoadMarketplace'));
    } finally {
      setLoadingList(false);
    }
  }, [searchQuery, selectedCategory, locationFilter, selectedContractTypes, sortBy, page, t]);

  useEffect(() => {
    if (!activeDetail) {
      fetchListings();
    }
  }, [activeDetail, fetchListings]);

  // Real-time cross-account synchronization via Socket.IO + tab focus/visibility refresh
  useEffect(() => {
    if (activeDetail) return;
    const handleListingsUpdated = () => {
      void fetchListings();
    };
    const handleFocusRefresh = () => {
      if (document.visibilityState === 'visible') {
        void fetchListings();
      }
    };
    socket.on('marketplace-listings-updated', handleListingsUpdated);
    window.addEventListener('focus', handleFocusRefresh);
    document.addEventListener('visibilitychange', handleFocusRefresh);
    return () => {
      socket.off('marketplace-listings-updated', handleListingsUpdated);
      window.removeEventListener('focus', handleFocusRefresh);
      document.removeEventListener('visibilitychange', handleFocusRefresh);
    };
  }, [activeDetail, fetchListings]);

  // Fetch listing detail
  const fetchDetail = useCallback(async (slug: string, id: string) => {
    setLoadingDetail(true);
    setDetailError(null);
    try {
      const res = await fetch(`/api/marketplace/listings/${encodeURIComponent(slug)}/${encodeURIComponent(id)}`, { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || t('marketplacePublic.errOpportunityNotFound'));
      }
      setDetailData({
        listing: data.listing,
        unavailableReason: data.unavailableReason || null,
        formSummary: data.formSummary || null,
        related: data.related || [],
      });
    } catch (err: any) {
      setDetailError(err.message || t('marketplacePublic.errLoadDetails'));
    } finally {
      setLoadingDetail(false);
    }
  }, [t]);

  useEffect(() => {
    if (activeDetail) {
      fetchDetail(activeDetail.slug, activeDetail.id);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [activeDetail, fetchDetail]);

  // Dynamic client-side document title
  useEffect(() => {
    if (activeDetail && detailData?.listing) {
      document.title = `${detailData.listing.title} — ${detailData.listing.organizationName} | Simplify`;
    } else {
      document.title = t('marketplacePublic.docTitleDefault');
    }
  }, [activeDetail, detailData, t]);

  const openListingDetail = (item: MarketplaceListingItem) => {
    const newUrl = `/emplois/${encodeURIComponent(item.slug)}/${encodeURIComponent(item.id)}`;
    window.history.pushState({}, '', newUrl);
    setActiveDetail({ slug: item.slug, id: item.id });
  };

  const backToMarketplaceHome = () => {
    window.history.pushState({}, '', '/emplois');
    setActiveDetail(null);
    setDetailData(null);
  };

  const handleApplyToListing = (item: MarketplaceListingItem) => {
    if (item.formSlug && item.formPublicToken) {
      if (onOpenApplyForm) {
        onOpenApplyForm(item.formSlug, item.formPublicToken);
        return;
      }
      window.location.href = `/forms/${encodeURIComponent(item.formSlug)}/${encodeURIComponent(item.formPublicToken)}`;
    } else if (item.applyUrl) {
      window.location.href = item.applyUrl;
    }
  };

  const resetAllFilters = () => {
    setSearchQuery('');
    setSelectedCategory('');
    setLocationFilter('');
    setSelectedContractTypes([]);
    setExperienceFilter('');
    setSortBy('recent');
    setPage(1);
  };

  const toggleContractType = (typeVal: string) => {
    setSelectedContractTypes((prev) =>
      prev.includes(typeVal) ? prev.filter((t) => t !== typeVal) : [...prev, typeVal]
    );
    setPage(1);
  };

  const handleCopyShareUrl = (item: MarketplaceListingItem) => {
    const shareUrl = `${window.location.origin}/emplois/${encodeURIComponent(item.slug)}/${encodeURIComponent(item.id)}`;
    navigator.clipboard.writeText(shareUrl);
    setCopiedShareLink(true);
    setTimeout(() => setCopiedShareLink(false), 2500);
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detailData?.listing) return;
    setSubmittingReport(true);
    setReportFeedback(null);
    try {
      const res = await fetch(`/api/marketplace/listings/${encodeURIComponent(detailData.listing.id)}/report`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reason: reportReason,
          description: reportDescription.trim(),
          reporterEmail: reportEmail.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || t('marketplacePublic.errSendReport'));
      }
      setReportFeedback({
        type: 'success',
        message: data.message || t('marketplacePublic.reportSentSuccess'),
      });
      setTimeout(() => {
        setShowReportModal(false);
        setReportDescription('');
        setReportFeedback(null);
      }, 2200);
    } catch (err: any) {
      setReportFeedback({
        type: 'error',
        message: err.message || t('marketplacePublic.errSaveReport'),
      });
    } finally {
      setSubmittingReport(false);
    }
  };

  // Visible categories list based on toggle
  const visibleCategories = useMemo(() => {
    if (showAllCategories) return categories;
    return categories.slice(0, 5);
  }, [categories, showAllCategories]);

  // Real dynamic statistics from PostgreSQL database (Part 6)
  const displayJobCount = useMemo(() => {
    const val = stats.activeOpportunities ?? stats.activeListings ?? total;
    return val !== undefined ? String(val) : '0';
  }, [stats.activeOpportunities, stats.activeListings, total]);

  const displayCompanyCount = useMemo(() => {
    const val = stats.activeCompanies ?? stats.activeOrganizations;
    return val !== undefined ? String(val) : '0';
  }, [stats.activeCompanies, stats.activeOrganizations]);

  const displayCategoryCount = useMemo(() => {
    const val = categories.length || stats.categoriesAvailable || 7;
    return String(val);
  }, [categories, stats.categoriesAvailable]);

  // ============================================================================
  // RENDER: DETAIL VIEW (/emplois/:slug/:id)
  // ============================================================================
  if (activeDetail) {
    const item = detailData?.listing;
    const unavailableReason = detailData?.unavailableReason;
    const shareUrl = item
      ? `${window.location.origin}/emplois/${encodeURIComponent(item.slug)}/${encodeURIComponent(item.id)}`
      : window.location.href;
    const shareTitle = item ? `${item.title} — ${item.organizationName}` : t('marketplacePublic.opportunityDefaultTitle');

    return (
      <div className={`min-h-screen flex flex-col ${isDarkMode ? 'bg-[#0B132B] text-slate-100' : 'bg-[#F5F7FB] text-slate-900'}`}>
        {/* Top Header */}
        <header className={`sticky top-0 z-40 border-b backdrop-blur-md ${isDarkMode ? 'bg-[#0B1F4D]/95 border-slate-800' : 'bg-white/95 border-slate-200/80 shadow-xs'}`}>
          <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={backToMarketplaceHome}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 shadow-2xs dark:bg-slate-800 dark:border-slate-700 dark:text-slate-200"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>{t('marketplacePublic.backToOffers')}</span>
              </button>
              {onNavigateHome && (
                <button
                  type="button"
                  onClick={onNavigateHome}
                  className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                >
                  {t('marketplacePublic.simplifyHome')}
                </button>
              )}
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => handleCopyShareUrl(item || ({} as any))}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-200 shadow-2xs"
              >
                {copiedShareLink ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Share2 className="w-3.5 h-3.5" />}
                <span>{copiedShareLink ? t('marketplacePublic.linkCopied') : t('marketplacePublic.share')}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowReportModal(true)}
                className="p-2 rounded-xl text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-slate-800 transition-colors"
                title={t('marketplacePublic.reportOfferTitle')}
              >
                <Flag className="w-4 h-4" />
              </button>
            </div>
          </div>
        </header>

        {/* Detail Content */}
        <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-8">
          {loadingDetail ? (
            <div className="rounded-2xl border border-slate-200/80 bg-white p-16 text-center shadow-xs dark:bg-slate-900 dark:border-slate-800">
              <div className="w-10 h-10 border-3 border-[#1457D9] border-t-transparent rounded-full animate-spin mx-auto mb-4" />
              <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">{t('marketplacePublic.loadingOffer')}</p>
            </div>
          ) : detailError || !item ? (
            <div className="rounded-2xl border border-slate-200/80 bg-white p-12 text-center shadow-xs dark:bg-slate-900 dark:border-slate-800">
              <AlertTriangle className="w-12 h-12 text-amber-500 mx-auto mb-3" />
              <h1 className="text-xl font-bold mb-2">{t('marketplacePublic.offerNotFoundTitle')}</h1>
              <p className="text-sm text-slate-500 mb-6">{detailError || t('marketplacePublic.offerUnavailableDefault')}</p>
              <button
                type="button"
                onClick={backToMarketplaceHome}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#1457D9] text-white text-sm font-semibold hover:bg-[#0E46B4]"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>{t('marketplacePublic.seeOtherOffers')}</span>
              </button>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Primary Presentation Card */}
              <div className="rounded-2xl border border-slate-200/80 bg-white shadow-xs overflow-hidden dark:bg-slate-900 dark:border-slate-800">
                {/* Header banner */}
                <div className="relative overflow-hidden px-6 sm:px-8 py-8 sm:py-10 text-white min-h-[170px] flex flex-col justify-between">
                  {item.bannerDataUrl ? (
                    <>
                      <img
                        src={item.bannerDataUrl}
                        alt={t('marketplacePublic.bannerAlt')}
                        className="absolute inset-0 w-full h-full object-cover object-center"
                      />
                      <div className="absolute inset-0 bg-gradient-to-r from-[#0B1F4D]/95 via-[#0B1F4D]/85 to-[#1457D9]/80 backdrop-blur-[1px]" />
                    </>
                  ) : (
                    <div className="absolute inset-0 bg-gradient-to-r from-[#0B1F4D] via-[#112D6E] to-[#1457D9]" />
                  )}

                  <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-4">
                      {(item.logoDataUrl || item.companyLogo || item.organizationLogo) ? (
                        <img
                          src={item.logoDataUrl || item.companyLogo || item.organizationLogo}
                          alt={item.organizationName || item.companyName}
                          className="w-16 h-16 rounded-xl object-contain bg-white p-1.5 shadow-md border border-white/20 shrink-0"
                        />
                      ) : (
                        <div className="w-16 h-16 rounded-xl bg-white text-[#1457D9] flex items-center justify-center font-extrabold text-xl shadow-md shrink-0">
                          {(item.organizationName || item.companyName || 'S').slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div>
                        <div className="text-xs uppercase tracking-wider text-blue-200 font-bold mb-1">
                          {item.organizationName}
                        </div>
                        <h1 className="text-xl sm:text-2xl md:text-3xl font-extrabold tracking-tight text-white">
                          {item.title}
                        </h1>
                      </div>
                    </div>

                    {isListingNew(item.publishedAt) && (
                      <span className="self-start sm:self-center px-3 py-1 rounded-full text-xs font-bold bg-[#10B981] text-white shadow-xs">
                        {t('marketplacePublic.newBadge')}
                      </span>
                    )}
                  </div>

                  {/* Metadata Chips */}
                  <div className="relative z-10 flex flex-wrap items-center gap-3 mt-6 pt-4 border-t border-white/15 text-xs text-blue-100">
                    {item.contractOrProgramType && (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-white/10 backdrop-blur-xs font-semibold">
                        <Briefcase className="w-3.5 h-3.5 text-blue-300" />
                        <span>{item.contractOrProgramType.replace(/_/g, ' ')}</span>
                      </span>
                    )}
                    {(item.location || item.country) && (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-white/10 backdrop-blur-xs font-semibold">
                        <MapPin className="w-3.5 h-3.5 text-blue-300" />
                        <span>{[item.location, item.country].filter(Boolean).join(', ')}</span>
                      </span>
                    )}
                    {item.applicationDeadline ? (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-white/10 backdrop-blur-xs font-semibold">
                        <Calendar className="w-3.5 h-3.5 text-blue-300" />
                        <span>{t('marketplacePublic.applyUntil', { date: formatDisplayDate(item.applicationDeadline, dateLocale) })}</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-white/10 backdrop-blur-xs font-semibold text-emerald-300">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{t('marketplacePublic.applicationsOpen')}</span>
                      </span>
                    )}
                  </div>
                </div>

                {/* Body Content */}
                <div className="p-6 sm:p-8 space-y-8">
                  {/* Action banner */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl bg-[#EAF2FF] border border-[#1457D9]/20 dark:bg-blue-950/40 dark:border-blue-800/40">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-lg bg-[#1457D9] text-white flex items-center justify-center shrink-0">
                        <Zap className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="text-sm font-bold text-slate-900 dark:text-white">
                          {t('marketplacePublic.quickApplyTitle')}
                        </div>
                        <div className="text-xs text-slate-600 dark:text-slate-300">
                          {t('marketplacePublic.quickApplyDesc')}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      data-primary="true"
                      disabled={Boolean(unavailableReason)}
                      onClick={() => handleApplyToListing(item)}
                      className="btn-primary bg-blue-600 !bg-[#1457D9] hover:!bg-[#0E46B4] !text-white !border-[#1457D9] inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl text-sm font-bold shadow-xs transition-colors shrink-0 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <span className="!text-white">{unavailableReason ? t('marketplacePublic.applicationsClosed') : t('marketplacePublic.applyNow')}</span>
                      <ArrowRight className="w-4 h-4 !text-white" />
                    </button>
                  </div>

                  {/* Description */}
                  <section className="space-y-3">
                    <h2 className="text-base sm:text-lg font-bold text-[#0B1F4D] dark:text-white">
                      {t('marketplacePublic.sectionPresentation')}
                    </h2>
                    <div className="text-sm sm:text-base leading-relaxed text-slate-700 whitespace-pre-line dark:text-slate-300">
                      {item.fullDescription || item.shortDescription}
                    </div>
                  </section>

                  {/* Missions */}
                  {item.missions && (
                    <section className="space-y-3 pt-6 border-t border-slate-100 dark:border-slate-800">
                      <h2 className="text-base sm:text-lg font-bold text-[#0B1F4D] dark:text-white">
                        {t('marketplacePublic.sectionMissions')}
                      </h2>
                      <div className="text-sm sm:text-base leading-relaxed text-slate-700 whitespace-pre-line dark:text-slate-300">
                        {item.missions}
                      </div>
                    </section>
                  )}

                  {/* Profile & Skills */}
                  {(item.profileSought || (item.skillsRequired && item.skillsRequired.length > 0)) && (
                    <section className="space-y-4 pt-6 border-t border-slate-100 dark:border-slate-800">
                      <h2 className="text-base sm:text-lg font-bold text-[#0B1F4D] dark:text-white">
                        {t('marketplacePublic.sectionProfileSkills')}
                      </h2>
                      {item.profileSought && (
                        <div className="text-sm sm:text-base leading-relaxed text-slate-700 whitespace-pre-line dark:text-slate-300">
                          {item.profileSought}
                        </div>
                      )}
                      {item.skillsRequired && item.skillsRequired.length > 0 && (
                        <div className="space-y-2 pt-2">
                          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                            {t('marketplacePublic.keySkillsLabel')}
                          </span>
                          <div className="flex flex-wrap gap-2">
                            {item.skillsRequired.map((skill, idx) => (
                              <span
                                key={idx}
                                className="px-3 py-1 rounded-lg bg-slate-100 border border-slate-200 text-xs font-medium text-slate-800 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-200"
                              >
                                {skill}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </section>
                  )}

                  {/* Conditions & Additional Info */}
                  {(item.conditions || item.additionalInfo) && (
                    <section className="space-y-3 pt-6 border-t border-slate-100 dark:border-slate-800">
                      <h2 className="text-base sm:text-lg font-bold text-[#0B1F4D] dark:text-white">
                        {t('marketplacePublic.sectionConditions')}
                      </h2>
                      <div className="text-sm leading-relaxed text-slate-700 whitespace-pre-line dark:text-slate-300">
                        {item.conditions}
                      </div>
                      {item.additionalInfo && (
                        <div className="text-xs text-slate-500 pt-2 italic">
                          {item.additionalInfo}
                        </div>
                      )}
                    </section>
                  )}

                  {/* Bottom Apply CTA */}
                  <div className="pt-8 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-4">
                    <div className="text-xs text-slate-500">
                      {t('marketplacePublic.simplifyRef')}<span className="font-mono text-slate-700 dark:text-slate-300">{item.id.slice(0, 8)}</span>
                    </div>

                    <button
                      type="button"
                      data-primary="true"
                      disabled={Boolean(unavailableReason)}
                      onClick={() => handleApplyToListing(item)}
                      className="btn-primary bg-blue-600 !bg-[#1457D9] hover:!bg-[#0E46B4] !text-white !border-[#1457D9] w-full sm:w-auto inline-flex items-center justify-center gap-2 px-8 py-3.5 rounded-xl font-bold text-sm shadow-sm transition-colors disabled:opacity-50"
                    >
                      <span className="!text-white">{unavailableReason ? t('marketplacePublic.offerClosed') : t('marketplacePublic.applyToOffer')}</span>
                      <ArrowRight className="w-4 h-4 !text-white" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </main>

        {/* Visitor Report Modal */}
        {showReportModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
            <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:bg-slate-900 dark:border-slate-800 text-slate-900 dark:text-slate-100">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-base font-bold flex items-center gap-2">
                  <Flag className="w-4 h-4 text-red-500" />
                  <span>{t('marketplacePublic.reportModalTitle')}</span>
                </h3>
                <button
                  type="button"
                  onClick={() => setShowReportModal(false)}
                  className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleSubmitReport} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold mb-1.5">{t('marketplacePublic.reportReasonLabel')}</label>
                  <select
                    value={reportReason}
                    onChange={(e) => setReportReason(e.target.value as any)}
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm dark:bg-slate-800 dark:border-slate-700"
                  >
                    <option value="fraud">{t('marketplacePublic.reasonFraud')}</option>
                    <option value="spam">{t('marketplacePublic.reasonSpam')}</option>
                    <option value="inappropriate">{t('marketplacePublic.reasonInappropriate')}</option>
                    <option value="expired">{t('marketplacePublic.reasonExpired')}</option>
                    <option value="duplicate">{t('marketplacePublic.reasonDuplicate')}</option>
                    <option value="other">{t('marketplacePublic.reasonOther')}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1.5">{t('marketplacePublic.reportDescLabel')}</label>
                  <textarea
                    rows={3}
                    value={reportDescription}
                    onChange={(e) => setReportDescription(e.target.value)}
                    placeholder={t('marketplacePublic.reportDescPlaceholder')}
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm dark:bg-slate-800 dark:border-slate-700"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1.5">{t('marketplacePublic.reportEmailLabel')}</label>
                  <input
                    type="email"
                    value={reportEmail}
                    onChange={(e) => setReportEmail(e.target.value)}
                    placeholder={t('marketplacePublic.reportEmailPlaceholder')}
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm dark:bg-slate-800 dark:border-slate-700"
                  />
                </div>

                {reportFeedback && (
                  <div
                    className={`p-3 rounded-xl text-xs font-medium ${
                      reportFeedback.type === 'success'
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : 'bg-red-50 text-red-700 border border-red-200'
                    }`}
                  >
                    {reportFeedback.message}
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowReportModal(false)}
                    className="px-4 py-2 rounded-xl text-xs font-semibold border border-slate-200 text-slate-600 hover:bg-slate-100"
                  >
                    {t('marketplacePublic.cancel')}
                  </button>
                  <button
                    type="submit"
                    disabled={submittingReport}
                    className="px-4 py-2 rounded-xl text-xs font-bold bg-red-600 hover:bg-red-700 text-white disabled:opacity-50"
                  >
                    {submittingReport ? t('marketplacePublic.sending') : t('marketplacePublic.sendReport')}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ============================================================================
  // RENDER: MAIN MARKETPLACE DIRECTORY HOME (/emplois) — CORPORATE PREMIUM
  // ============================================================================
  return (
    <div className={`min-h-screen flex flex-col font-sans ${isDarkMode ? 'bg-[#0B132B] text-slate-100' : 'bg-[#F5F7FB] text-slate-900'}`}>
      {/* 1. TOP NAVIGATION BAR */}
      <header className={`sticky top-0 z-40 border-b backdrop-blur-md transition-colors ${
        isDarkMode ? 'bg-[#0B1F4D]/95 border-slate-800' : 'bg-white/95 border-slate-200/80 shadow-2xs'
      }`}>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 sm:h-18 flex items-center justify-between gap-4">
          {/* Left Zone: Back Button + Official SVG Simplify Logo */}
          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
            {onNavigateHome && (
              <button
                type="button"
                onClick={onNavigateHome}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-900 hover:text-white hover:border-slate-900 text-xs sm:text-sm font-bold text-slate-800 shadow-2xs dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100 dark:hover:bg-blue-600 transition-all cursor-pointer shrink-0"
                title={t('marketplacePublic.backTooltip')}
              >
                <ArrowLeft className="w-4 h-4 shrink-0" />
                <span>{t('marketplacePublic.back')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onNavigateHome}
              className="cursor-pointer flex items-center group transition-transform hover:scale-105"
              title="Simplify"
            >
              <SimplifyLogo size={34} className="shrink-0" />
            </button>
          </div>

          {/* Central Nav Links (Desktop) */}
          <nav className="hidden md:flex items-center gap-8 text-sm font-semibold text-slate-600 dark:text-slate-300">
            <button
              type="button"
              onClick={onNavigateHome}
              className="hover:text-[#1457D9] transition-colors whitespace-nowrap cursor-pointer"
            >
              {t('marketplacePublic.navHome')}
            </button>

            {/* Emplois active link with blue indicator */}
            <div className="relative py-2">
              <span className="text-[#1457D9] font-bold whitespace-nowrap cursor-pointer">
                {t('marketplacePublic.navJobs')}
              </span>
              <div className="absolute bottom-0 left-0 right-0 h-0.75 bg-[#1457D9] rounded-full" />
            </div>

            <button
              type="button"
              onClick={() => setShowVerificationModal(true)}
              className="hover:text-[#1457D9] transition-colors whitespace-nowrap cursor-pointer"
            >
              {t('marketplacePublic.navCompanies')}
            </button>

            <button
              type="button"
              onClick={() => setShowAboutModal(true)}
              className="hover:text-[#1457D9] transition-colors whitespace-nowrap cursor-pointer"
            >
              {t('marketplacePublic.navAbout')}
            </button>
          </nav>

          {/* Right Zone Controls: Notifications, Desktop CTA, Account Menu */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {/* Notification Bell with Badge */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowNotifications((v) => !v)}
                className="relative p-2 rounded-full hover:bg-slate-100 text-slate-600 dark:text-slate-300 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                title={t('marketplacePublic.notifTooltip')}
              >
                <Bell className="w-5 h-5" />
                <span className="absolute top-1 right-1 w-4 h-4 bg-red-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center">
                  2
                </span>
              </button>

              {showNotifications && (
                <div className="absolute right-0 mt-2 w-80 rounded-2xl bg-white border border-slate-200 shadow-xl p-4 z-50 text-slate-900 dark:bg-slate-900 dark:border-slate-800 dark:text-white">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      {t('marketplacePublic.notifHeading')}
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowNotifications(false)}
                      className="text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="space-y-2.5 pt-3">
                    <div className="p-2.5 rounded-xl bg-[#EAF2FF] dark:bg-blue-950/40 text-xs">
                      <div className="font-bold text-[#1457D9] dark:text-blue-300">
                        {t('marketplacePublic.notifSample1Title')}
                      </div>
                      <div className="text-slate-600 dark:text-slate-300 text-[11px] mt-0.5">
                        {t('marketplacePublic.notifSample1Meta')}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 text-xs">
                      <div className="font-bold text-slate-800 dark:text-slate-200">
                        {t('marketplacePublic.notifSample2Title')}
                      </div>
                      <div className="text-slate-600 dark:text-slate-300 text-[11px] mt-0.5">
                        {t('marketplacePublic.notifSample2Meta')}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Desktop Primary CTA: Publier une offre */}
            {onNavigateCreateForm && (
              <button
                type="button"
                onClick={onNavigateCreateForm}
                className="hidden md:inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#1457D9] hover:bg-[#0E46B4] text-white text-xs sm:text-sm font-bold shadow-xs transition-colors whitespace-nowrap cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{t('marketplacePublic.publishOfferBtn')}</span>
              </button>
            )}

            {/* Account dropdown button (Always on extreme right, fully visible on mobile) */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowAccountMenu((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs sm:text-sm font-semibold text-slate-700 shadow-2xs dark:bg-slate-800 dark:border-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
                title={currentUser ? t('marketplacePublic.myAccount') : t('marketplacePublic.loginOrRegister')}
              >
                <User className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                <span className="hidden sm:inline">{currentUser ? t('marketplacePublic.myAccount') : t('marketplacePublic.login')}</span>
                <ChevronDown className="w-3 h-3 text-slate-400" />
              </button>

              {showAccountMenu && (
                <div className="absolute right-0 mt-2 w-64 rounded-2xl bg-white border border-slate-200 shadow-xl py-2 z-50 text-slate-800 dark:bg-slate-900 dark:border-slate-800 dark:text-slate-100">
                  {currentUser ? (
                    <>
                      <div className="px-4 py-2 border-b border-slate-100 dark:border-slate-800">
                        <div className="text-xs text-slate-400 font-medium">{t('marketplacePublic.connectedAccount')}</div>
                        <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {currentUser.email || t('marketplacePublic.candidateAndRecruiter')}
                        </div>
                      </div>
                      {onNavigateCreateForm && (
                        <button
                          type="button"
                          onClick={() => {
                            setShowAccountMenu(false);
                            onNavigateCreateForm();
                          }}
                          className="w-full text-left px-4 py-2 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 text-[#1457D9] cursor-pointer"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>{t('marketplacePublic.publishOrManageOffers')}</span>
                        </button>
                      )}
                      {onNavigateHome && (
                        <button
                          type="button"
                          onClick={() => {
                            setShowAccountMenu(false);
                            onNavigateHome();
                          }}
                          className="w-full text-left px-4 py-2 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 text-slate-700 dark:text-slate-200 cursor-pointer"
                        >
                          <Layers className="w-3.5 h-3.5" />
                          <span>{t('marketplacePublic.openSimplifyEditor')}</span>
                        </button>
                      )}
                    </>
                  ) : (
                    <>
                      <div className="px-4 py-2 border-b border-slate-100 dark:border-slate-800">
                        <div className="text-xs text-slate-400 font-medium">{t('marketplacePublic.visitorSpace')}</div>
                        <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5 leading-snug">
                          {t('marketplacePublic.visitorSpaceDesc')}
                        </div>
                      </div>
                      {onLogin && (
                        <button
                          type="button"
                          onClick={() => {
                            setShowAccountMenu(false);
                            onLogin();
                          }}
                          className="w-full text-left px-4 py-2.5 text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 text-[#1457D9] cursor-pointer"
                        >
                          <User className="w-3.5 h-3.5" />
                          <span>{t('marketplacePublic.signInExisting')}</span>
                        </button>
                      )}
                      {onRegister && (
                        <button
                          type="button"
                          onClick={() => {
                            setShowAccountMenu(false);
                            onRegister();
                          }}
                          className="w-full text-left px-4 py-2.5 text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 text-emerald-700 dark:text-emerald-400 cursor-pointer"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>{t('marketplacePublic.createSimplifyAccount')}</span>
                        </button>
                      )}
                      {onNavigateHome && (
                        <button
                          type="button"
                          onClick={() => {
                            setShowAccountMenu(false);
                            onNavigateHome();
                          }}
                          className="w-full text-left px-4 py-2 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 text-slate-500 dark:text-slate-400 border-t border-slate-100 dark:border-slate-800 mt-1 pt-2 cursor-pointer"
                        >
                          <ArrowLeft className="w-3.5 h-3.5" />
                          <span>{t('marketplacePublic.backToHomePage')}</span>
                        </button>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* 2. HERO BANNER WITH REALISTIC RECRUITMENT PHOTOGRAPHY — ORGANIZED SO THE SEATED WOMAN'S FACE IS CLEARLY VISIBLE */}
      <section className="relative overflow-hidden min-h-[310px] sm:min-h-[370px] lg:min-h-[410px] flex flex-col justify-between text-white pt-6 pb-10 sm:pt-9 sm:pb-12 px-4 sm:px-6">
        {/* Background Recruitment Photograph */}
        <div className="absolute inset-0 z-0">
          <img
            src={HERO_RECRUITMENT_IMAGE}
            alt={t('marketplacePublic.heroImgAlt')}
            className="w-full h-full object-cover object-[35%_24%] sm:object-[center_24%]"
            referrerPolicy="no-referrer"
          />
          {/* Top-focused gradient scrim for text legibility while keeping the seated woman's face and standing man's face bright and unobstructed */}
          <div className="absolute inset-0 bg-gradient-to-b from-[#071638]/85 via-[#071638]/15 to-[#071638]/55" />
        </div>

        <div className="max-w-7xl mx-auto w-full relative z-10 flex flex-col justify-between flex-1">
          {/* Title & Subtitle at the top of the banner */}
          <div className="max-w-2xl space-y-2">
            <h1 className="text-2xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-white leading-tight drop-shadow-md">
              {t('marketplacePublic.heroTitle')}
            </h1>
            <p className="text-xs sm:text-base lg:text-lg text-white/95 font-medium leading-relaxed max-w-xl drop-shadow-sm">
              {t('marketplacePublic.heroSubtitle')}
            </p>
          </div>

          {/* Dedicated unobstructed visual space so the seated woman's face and standing man's face are completely visible */}
          <div className="h-[175px] sm:h-[210px] lg:h-[230px] pointer-events-none" aria-hidden="true" />
        </div>
      </section>

      {/* SEARCH CAPSULE & ENTERPRISE ACCREDITATION CTA — Positioned below the portrait area so faces are never covered */}
      <section className="relative z-20 -mt-7 sm:-mt-9 max-w-7xl mx-auto w-full px-4 sm:px-6 space-y-3">
        <div className="max-w-5xl">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setPage(1);
              fetchListings();
            }}
            className="bg-white dark:bg-slate-900 rounded-2xl p-2.5 sm:p-3 shadow-[0_14px_34px_-10px_rgba(15,23,42,0.16)] border border-slate-200/90 dark:border-slate-800 flex flex-col lg:flex-row items-stretch lg:items-center gap-2 text-slate-800 dark:text-slate-100"
          >
            {/* Field 1: Keyword, job, skill, company */}
            <div className="flex-1 flex items-center gap-2.5 px-3 py-2.5 bg-slate-50 dark:bg-slate-800/80 rounded-xl border border-slate-200/60 dark:border-slate-700/60">
              <Search className="w-4 h-4 text-slate-400 shrink-0" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(1);
                }}
                placeholder={t('marketplacePublic.searchPlaceholder')}
                className="w-full bg-transparent text-xs sm:text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none font-medium"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setPage(1);
                  }}
                  className="text-slate-400 hover:text-slate-600 p-0.5 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Field 2: Location */}
            <div className="lg:w-48 flex items-center gap-2 px-3 py-2.5 bg-slate-50 dark:bg-slate-800/80 rounded-xl border border-slate-200/60 dark:border-slate-700/60">
              <MapPin className="w-4 h-4 text-[#1457D9] shrink-0" />
              <select
                value={locationFilter}
                onChange={(e) => {
                  setLocationFilter(e.target.value);
                  setPage(1);
                }}
                className="w-full bg-transparent text-xs sm:text-sm text-slate-800 dark:text-slate-200 font-semibold focus:outline-none cursor-pointer truncate"
              >
                {LOCATION_OPTIONS.map((loc) => (
                  <option key={loc.value} value={loc.value} className="text-slate-900 dark:bg-slate-900">
                    {loc.value === '' ? t('marketplacePublic.locDefaultBenin') : (loc.labelKey ? t(loc.labelKey) : loc.label)}
                  </option>
                ))}
              </select>
            </div>

            {/* Field 3: Category */}
            <div className="lg:w-56 flex items-center gap-2 px-3 py-2.5 bg-slate-50 dark:bg-slate-800/80 rounded-xl border border-slate-200/60 dark:border-slate-700/60">
              <Layers className="w-4 h-4 text-[#1457D9] shrink-0" />
              <select
                value={selectedCategory}
                onChange={(e) => {
                  setSelectedCategory(e.target.value);
                  setPage(1);
                }}
                className="w-full bg-transparent text-xs sm:text-sm text-slate-800 dark:text-slate-200 font-semibold focus:outline-none cursor-pointer truncate"
              >
                <option value="" className="text-slate-900 dark:bg-slate-900">
                  {t('marketplacePublic.allCategories')}
                </option>
                {categories.map((cat) => (
                  <option key={cat.slug} value={cat.slug} className="text-slate-900 dark:bg-slate-900">
                    {cat.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Field 4: Search button */}
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl bg-[#1457D9] hover:bg-[#0E46B4] text-white text-xs sm:text-sm font-bold shadow-md transition-colors shrink-0 cursor-pointer"
            >
              <Search className="w-4 h-4" />
              <span>{t('marketplacePublic.searchBtn')}</span>
            </button>
          </form>
        </div>

        {/* Action button for enterprise accreditation and offer publication */}
        <div>
          <button
            type="button"
            onClick={() => setShowVerificationModal(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white hover:bg-blue-50 text-slate-900 border border-slate-200/90 shadow-xs text-xs font-extrabold transition-colors cursor-pointer dark:bg-slate-900 dark:text-white dark:border-slate-800"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#1457D9]" />
            <span>{t('marketplacePublic.enterpriseBannerCta')}</span>
          </button>
        </div>
      </section>

      {/* 3. THREE PROMINENT METRIC COUNTER CARDS (Exact mockup style) */}
      <section className="relative z-20 mt-4 sm:mt-5 max-w-7xl mx-auto w-full px-4 sm:px-6">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Metric 1: Offres d'emploi */}
          <div className="rounded-2xl bg-white border border-slate-200/90 shadow-sm p-5 sm:p-6 flex items-center gap-4 dark:bg-slate-900 dark:border-slate-800">
            <div className="w-14 h-14 rounded-2xl bg-[#EAF2FF] text-[#1457D9] flex items-center justify-center shrink-0 dark:bg-blue-950/60 dark:text-blue-400">
              <Briefcase className="w-7 h-7" />
            </div>
            <div>
              <div className="text-2xl sm:text-3xl font-extrabold text-[#0B1F4D] dark:text-white tabular-nums tracking-tight">
                {displayJobCount}
              </div>
              <div className="text-xs sm:text-sm font-semibold text-slate-500 dark:text-slate-400">
                {t('marketplacePublic.metricJobs')}
              </div>
            </div>
          </div>

          {/* Metric 2: Entreprises partenaires */}
          <div className="rounded-2xl bg-white border border-slate-200/90 shadow-sm p-5 sm:p-6 flex items-center gap-4 dark:bg-slate-900 dark:border-slate-800">
            <div className="w-14 h-14 rounded-2xl bg-[#EAF2FF] text-[#1457D9] flex items-center justify-center shrink-0 dark:bg-blue-950/60 dark:text-blue-400">
              <Building2 className="w-7 h-7" />
            </div>
            <div>
              <div className="text-2xl sm:text-3xl font-extrabold text-[#0B1F4D] dark:text-white tabular-nums tracking-tight">
                {displayCompanyCount}
              </div>
              <div className="text-xs sm:text-sm font-semibold text-slate-500 dark:text-slate-400">
                {t('marketplacePublic.metricPartnerCompanies')}
              </div>
            </div>
          </div>

          {/* Metric 3: Catégories */}
          <div className="rounded-2xl bg-white border border-slate-200/90 shadow-sm p-5 sm:p-6 flex items-center gap-4 dark:bg-slate-900 dark:border-slate-800">
            <div className="w-14 h-14 rounded-2xl bg-[#EAF2FF] text-[#1457D9] flex items-center justify-center shrink-0 dark:bg-blue-950/60 dark:text-blue-400">
              <Users className="w-7 h-7" />
            </div>
            <div>
              <div className="text-2xl sm:text-3xl font-extrabold text-[#0B1F4D] dark:text-white tabular-nums tracking-tight">
                {displayCategoryCount}
              </div>
              <div className="text-xs sm:text-sm font-semibold text-slate-500 dark:text-slate-400">
                {t('marketplacePublic.metricCategories')}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Mobile Filters Toggle Button */}
      <div className="lg:hidden max-w-7xl mx-auto w-full px-4 pt-6">
        <button
          type="button"
          onClick={() => setShowMobileFilters((v) => !v)}
          className="w-full flex items-center justify-between px-4 py-3 rounded-xl bg-white border border-slate-200 font-bold text-sm text-[#0B1F4D] shadow-xs dark:bg-slate-900 dark:border-slate-800 dark:text-white"
        >
          <span className="flex items-center gap-2">
            <Filter className="w-4 h-4 text-[#1457D9]" />
            <span>{t('marketplacePublic.filterOpportunitiesBtn')}</span>
          </span>
          {showMobileFilters ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>
      </div>

      {/* 4. MAIN 3-COLUMN DIRECTORY LAYOUT (Left: Filters, Center: Results Feed, Right: Enterprise Card) */}
      <main id="marketplace-listings-feed" className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* ======================================================== */}
          {/* LEFT SIDEBAR: FILTERS PANEL (col-span-3) */}
          {/* ======================================================== */}
          <aside className={`lg:col-span-3 space-y-6 ${showMobileFilters ? 'block' : 'hidden lg:block'}`}>
            <div className="rounded-2xl bg-white border border-slate-200/90 shadow-sm p-5 space-y-6 dark:bg-slate-900 dark:border-slate-800">
              {/* Filter Card Header */}
              <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-2 font-extrabold text-base text-[#0B1F4D] dark:text-white">
                  <Filter className="w-4 h-4 text-[#1457D9]" />
                  <span>{t('marketplacePublic.filtersTitle')}</span>
                </div>
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-[#1457D9] transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{t('marketplacePublic.resetBtn')}</span>
                </button>
              </div>

              {/* Section: Catégories (Radio list with counts) */}
              <div className="space-y-3">
                <label className="block text-xs font-bold uppercase tracking-wider text-[#0B1F4D] dark:text-white">
                  {t('marketplacePublic.categoryLabel')}
                </label>

                <div className="space-y-1 text-xs sm:text-sm">
                  {/* Toutes les catégories */}
                  <label
                    onClick={() => {
                      setSelectedCategory('');
                      setPage(1);
                    }}
                    className={`flex items-center justify-between p-2 rounded-xl cursor-pointer transition-colors ${
                      selectedCategory === ''
                        ? 'bg-[#EAF2FF] text-[#1457D9] font-bold dark:bg-blue-950/60 dark:text-blue-300'
                        : 'text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <div className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                        selectedCategory === '' ? 'border-[#1457D9] bg-[#1457D9]' : 'border-slate-300'
                      }`}>
                        {selectedCategory === '' && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                      </div>
                      <span>{t('marketplacePublic.allCategoriesLabel')}</span>
                    </div>
                    <span className="text-xs font-semibold text-slate-400 tabular-nums">
                      {total}
                    </span>
                  </label>

                  {/* Individual Categories */}
                  {visibleCategories.map((cat) => {
                    const isSelected = selectedCategory === cat.slug;
                    return (
                      <label
                        key={cat.slug}
                        onClick={() => {
                          setSelectedCategory(isSelected ? '' : cat.slug);
                          setPage(1);
                        }}
                        className={`flex items-center justify-between p-2 rounded-xl cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-[#EAF2FF] text-[#1457D9] font-bold dark:bg-blue-950/60 dark:text-blue-300'
                            : 'text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                            isSelected ? 'border-[#1457D9] bg-[#1457D9]' : 'border-slate-300'
                          }`}>
                            {isSelected && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                          </div>
                          <span className="truncate">{cat.label}</span>
                        </div>
                        <span className="text-xs font-semibold text-slate-400 tabular-nums shrink-0 ml-2">
                          ({cat.count ?? 0})
                        </span>
                      </label>
                    );
                  })}

                  {categories.length > 5 && (
                    <button
                      type="button"
                      onClick={() => setShowAllCategories((v) => !v)}
                      className="text-xs font-bold text-[#1457D9] hover:underline pt-1.5 pl-2 block cursor-pointer"
                    >
                      {showAllCategories ? t('marketplacePublic.seeLess') : t('marketplacePublic.seeMore')}
                    </button>
                  )}
                </div>
              </div>

              {/* Section: Type de contrat (Checkboxes) */}
              <div className="space-y-3 pt-4 border-t border-slate-100 dark:border-slate-800">
                <label className="block text-xs font-bold uppercase tracking-wider text-[#0B1F4D] dark:text-white">
                  {t('marketplacePublic.contractTypeLabel')}
                </label>

                <div className="space-y-2">
                  {CONTRACT_TYPE_OPTIONS.map((ct) => {
                    const checked = selectedContractTypes.includes(ct.value);
                    return (
                      <label
                        key={ct.value}
                        className="flex items-center gap-2.5 text-xs sm:text-sm text-slate-700 dark:text-slate-300 cursor-pointer select-none"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleContractType(ct.value)}
                          className="w-4 h-4 rounded border-slate-300 text-[#1457D9] focus:ring-[#1457D9] cursor-pointer"
                        />
                        <span>{t(ct.labelKey)}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Section: Localisation (Dropdown) */}
              <div className="space-y-3 pt-4 border-t border-slate-100 dark:border-slate-800">
                <label className="block text-xs font-bold uppercase tracking-wider text-[#0B1F4D] dark:text-white">
                  {t('marketplacePublic.locationLabel')}
                </label>

                <div className="relative">
                  <MapPin className="absolute left-3 top-3 w-4 h-4 text-slate-400 pointer-events-none" />
                  <select
                    value={locationFilter}
                    onChange={(e) => {
                      setLocationFilter(e.target.value);
                      setPage(1);
                    }}
                    className="w-full pl-9 pr-8 py-2.5 rounded-xl border border-slate-200 text-xs sm:text-sm font-semibold bg-white text-slate-800 focus:outline-none focus:border-[#1457D9] cursor-pointer dark:bg-slate-800 dark:border-slate-700 dark:text-white"
                  >
                    {LOCATION_OPTIONS.map((loc) => (
                      <option key={loc.value} value={loc.value}>
                        {loc.labelKey ? t(loc.labelKey) : loc.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Section: Expérience */}
              <div className="space-y-3 pt-4 border-t border-slate-100 dark:border-slate-800">
                <label className="block text-xs font-bold uppercase tracking-wider text-[#0B1F4D] dark:text-white">
                  {t('marketplacePublic.experienceLabel')}
                </label>

                <div className="space-y-1.5 text-xs sm:text-sm">
                  {EXPERIENCE_OPTIONS.map((exp) => (
                    <label
                      key={exp.value}
                      className="flex items-center gap-2.5 text-slate-700 dark:text-slate-300 cursor-pointer"
                    >
                      <input
                        type="radio"
                        name="experienceFilter"
                        checked={experienceFilter === exp.value}
                        onChange={() => {
                          setExperienceFilter(exp.value);
                          setPage(1);
                        }}
                        className="text-[#1457D9] focus:ring-[#1457D9] cursor-pointer"
                      />
                      <span>{t(exp.labelKey)}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>
          </aside>

          {/* ======================================================== */}
          {/* CENTER: RESULTS FEED (col-span-6) */}
          {/* ======================================================== */}
          <div className="lg:col-span-6 space-y-4">
            {/* Results Header: Count & Sort Selector (Part 7.3: Never show 0 offre on error) */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2">
              <h2 className="text-base sm:text-lg font-extrabold text-[#0B1F4D] dark:text-white">
                {t('marketplacePublic.resultsHeading')}{' '}
                {!listError && !loadingList && (
                  <span className="text-slate-500 font-semibold text-sm tabular-nums">
                    ({total} {total > 1 ? t('marketplacePublic.offerPlural') : t('marketplacePublic.offerSingular')})
                  </span>
                )}
              </h2>

              <div className="flex items-center gap-2 text-xs">
                <span className="text-slate-500 font-medium">{t('marketplacePublic.sortByLabel')}</span>
                <select
                  value={sortBy}
                  onChange={(e) => {
                    setSortBy(e.target.value as 'recent' | 'deadline');
                    setPage(1);
                  }}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-800 dark:bg-slate-800 dark:border-slate-700 dark:text-white cursor-pointer shadow-2xs"
                >
                  <option value="recent">{t('marketplacePublic.sortRecent')}</option>
                  <option value="deadline">{t('marketplacePublic.sortDeadline')}</option>
                </select>
              </div>
            </div>

            {/* Opportunity Cards List / Loading / Error / Empty States */}
            {loadingList ? (
              <div className="space-y-4">
                {[1, 2, 3].map((n) => (
                  <div
                    key={n}
                    className="rounded-2xl border border-slate-200/80 bg-white p-6 h-48 animate-pulse flex flex-col justify-between dark:bg-slate-900 dark:border-slate-800"
                  >
                    <div className="flex items-center gap-4">
                      <div className="w-12 h-12 rounded-xl bg-slate-200 dark:bg-slate-800" />
                      <div className="space-y-2 flex-1">
                        <div className="h-4 w-1/3 bg-slate-200 dark:bg-slate-800 rounded" />
                        <div className="h-3 w-1/2 bg-slate-200 dark:bg-slate-800 rounded" />
                      </div>
                    </div>
                    <div className="h-9 w-full bg-slate-200 dark:bg-slate-800 rounded-xl" />
                  </div>
                ))}
              </div>
            ) : listError ? (
              <div className="rounded-2xl border border-slate-200/90 bg-white p-8 sm:p-12 text-center shadow-xs dark:bg-slate-900 dark:border-slate-800">
                <div className="w-12 h-12 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center mx-auto mb-3.5 text-slate-400 dark:text-slate-500">
                  <AlertCircle className="w-6 h-6" />
                </div>
                <h3 className="text-base sm:text-lg font-bold text-[#0B1F4D] dark:text-white mb-2">
                  {t('marketplacePublic.loadErrorTitle')}
                </h3>
                <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto mb-6 leading-relaxed">
                  {t('marketplacePublic.loadErrorDesc')}
                </p>
                <button
                  type="button"
                  onClick={fetchListings}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#1457D9] hover:bg-[#0E46B4] text-white text-xs sm:text-sm font-bold shadow-xs transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>{t('marketplacePublic.retryBtn')}</span>
                </button>
              </div>
            ) : listings.length === 0 ? (
              <div className="rounded-2xl border border-slate-200/80 bg-white p-12 text-center shadow-xs dark:bg-slate-900 dark:border-slate-800">
                <Briefcase className="w-12 h-12 text-slate-400 mx-auto mb-3" />
                <h3 className="text-base font-bold text-[#0B1F4D] dark:text-white mb-1">
                  {t('marketplacePublic.emptyTitle')}
                </h3>
                <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto mb-5">
                  {t('marketplacePublic.emptyDesc')}
                </p>
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#1457D9] text-white text-xs font-bold hover:bg-[#0E46B4] transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>{t('marketplacePublic.resetFiltersBtn')}</span>
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                {listings.map((item) => {
                  const logoSrc = item.companyLogo || item.logoDataUrl || item.organizationLogo;
                  const bannerSrc = item.bannerDataUrl || item.bannerImage;
                  const isNew = isListingNew(item.publishedAt);
                  const isStageOrProgram =
                    (item.contractOrProgramType && /stage|programme/i.test(item.contractOrProgramType)) ||
                    (item.title && /stage|programme/i.test(item.title));
                  const isAtelierOrWorkshop =
                    (item.contractOrProgramType && /atelier|formation|workshop/i.test(item.contractOrProgramType)) ||
                    (item.title && /atelier|formation/i.test(item.title));

                  // Category pill label shown in the top-left of the banner band (Capture 2)
                  const categoryBadge =
                    item.contractOrProgramType === 'STAGE' || item.contractOrProgramType === 'PROGRAMME' || isStageOrProgram
                      ? t('marketplacePublic.badgeStageProgram')
                      : isAtelierOrWorkshop
                      ? t('marketplacePublic.badgeWorkshop')
                      : item.contractOrProgramType
                      ? item.contractOrProgramType.replace(/_/g, ' ')
                      : item.categoryLabel || item.categoryName || t('marketplacePublic.badgeOpportunity');

                  return (
                    <article
                      key={item.id}
                      className="rounded-2xl border border-slate-200/90 bg-white overflow-hidden shadow-xs hover:shadow-md transition-all duration-200 hover:border-[#1457D9]/40 dark:bg-slate-900 dark:border-slate-800"
                    >
                      {/* 1. Header Banner Band with Category Badge and Nouveau Badge (Captures 2 & 9) */}
                      <div className="h-24 sm:h-28 w-full relative overflow-hidden select-none">
                        {bannerSrc ? (
                          <img
                            src={bannerSrc}
                            alt={t('marketplacePublic.offerBannerAlt', { title: item.title })}
                            className="w-full h-full object-cover object-bottom"
                          />
                        ) : isStageOrProgram ? (
                          // Blue radial gradient matching Card 1 in Capture 2
                          <div className="w-full h-full bg-gradient-to-r from-[#0052D4] via-[#4364F7] to-[#6FB1FC] relative overflow-hidden">
                            <div className="absolute -top-10 -right-10 w-44 h-44 rounded-full bg-white/10 blur-xs pointer-events-none" />
                            <div className="absolute -bottom-8 right-24 w-28 h-28 rounded-full bg-white/10 pointer-events-none" />
                          </div>
                        ) : isAtelierOrWorkshop ? (
                          // Dark slate/indigo gradient matching Card 2 in Capture 2
                          <div className="w-full h-full bg-gradient-to-r from-[#0B132B] via-[#1C2541] to-[#3A506B] relative overflow-hidden">
                            <div className="absolute -top-12 -right-12 w-48 h-48 rounded-full bg-white/5 blur-xs pointer-events-none" />
                            <div className="absolute -bottom-6 right-20 w-32 h-32 rounded-full bg-white/5 pointer-events-none" />
                          </div>
                        ) : (
                          <div className="w-full h-full bg-gradient-to-r from-[#0B1F4D] via-[#1457D9] to-[#0099FF] relative overflow-hidden">
                            <div className="absolute -top-10 -right-10 w-40 h-40 rounded-full bg-white/10 pointer-events-none" />
                          </div>
                        )}

                        {/* Top-Left Category Badge on Banner Band */}
                        <span className="absolute top-3 left-3 px-3 py-1 rounded-full bg-black/40 backdrop-blur-md text-white text-[11px] font-bold shadow-xs">
                          {categoryBadge}
                        </span>

                        {/* Top-Right Nouveau Badge on Banner Band */}
                        {isNew && (
                          <span className="absolute top-3 right-3 px-3 py-1 rounded-full bg-white/95 text-slate-800 text-[11px] font-extrabold shadow-xs">
                            {t('marketplacePublic.newBadge')}
                          </span>
                        )}
                      </div>

                      {/* 2. Overlapping Enterprise Logo Avatar (-mt-7 overlapping the banner bottom) */}
                      <div className="px-5 sm:px-6">
                        <div className="-mt-7 sm:-mt-8 w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-white p-1.5 shadow-md border-2 border-white dark:bg-slate-800 dark:border-slate-800 flex items-center justify-center relative z-10 shrink-0">
                          {logoSrc ? (
                            <img
                              src={logoSrc}
                              alt={item.companyName || item.organizationName}
                              className="w-full h-full object-contain rounded-xl"
                            />
                          ) : (
                            <span className="text-base sm:text-lg font-black text-[#1457D9] dark:text-blue-400">
                              {(item.companyName || item.organizationName || 'SI').slice(0, 2).toUpperCase()}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* 3. Card Body: Title, Company, Metadata Tags, Deadline, Short Description, and Actions */}
                      <div className="px-5 pb-5 pt-2 sm:px-6 sm:pb-6 space-y-2">
                        {/* Title and Company Name */}
                        <div>
                          <h3
                            onClick={() => openListingDetail(item)}
                            className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white hover:text-[#1457D9] cursor-pointer transition-colors leading-snug"
                          >
                            {item.title}
                          </h3>
                          <p className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mt-0.5">
                            {item.companyName || item.organizationName}
                          </p>
                        </div>

                        {/* Metadata Tags (Location, Contract, Experience) */}
                        <div className="flex flex-wrap items-center gap-2 pt-1 text-xs text-slate-600 dark:text-slate-300">
                          {(item.location || item.country) && (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200/80 font-medium dark:bg-slate-800 dark:border-slate-700">
                              <MapPin className="w-3.5 h-3.5 text-[#1457D9]" />
                              <span>{[item.location, item.country].filter(Boolean).join(', ')}</span>
                            </span>
                          )}

                          {item.contractOrProgramType && (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200/80 font-semibold dark:bg-slate-800 dark:border-slate-700">
                              <Briefcase className="w-3.5 h-3.5 text-[#1457D9]" />
                              <span>{item.contractOrProgramType.replace(/_/g, ' ')}</span>
                            </span>
                          )}

                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200/80 font-medium dark:bg-slate-800 dark:border-slate-700">
                            <Sparkles className="w-3.5 h-3.5 text-[#1457D9]" />
                            <span>{t('marketplacePublic.expBadgeDefault')}</span>
                          </span>
                        </div>

                        {/* Deadline or Candidature ouverte status */}
                        <div className="pt-0.5">
                          {item.applicationDeadline ? (
                            <div className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 font-medium">
                              <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              <span>
                                {t('marketplacePublic.applyUntil', { date: formatDisplayDate(item.applicationDeadline, dateLocale) })}
                              </span>
                            </div>
                          ) : (
                            <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-600 dark:text-emerald-400">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>{t('marketplacePublic.applicationOpenSingle')}</span>
                            </div>
                          )}
                        </div>

                        {/* Short Description */}
                        {(item.shortDescription || item.fullDescription) && (
                          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed pt-1">
                            {item.shortDescription || item.fullDescription}
                          </p>
                        )}

                        {/* Action Buttons Row */}
                        <div className="flex items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                          <button
                            type="button"
                            data-primary="true"
                            onClick={() => openListingDetail(item)}
                            className="btn-primary bg-blue-600 !bg-[#1457D9] hover:!bg-[#0E46B4] !text-white !border-[#1457D9] flex-1 inline-flex items-center justify-center px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold shadow-xs transition-colors cursor-pointer"
                          >
                            <span className="!text-white">{t('marketplacePublic.viewOfferBtn')}</span>
                          </button>

                          <button
                            type="button"
                            data-primary="true"
                            onClick={() => handleApplyToListing(item)}
                            className="btn-primary bg-blue-600 !bg-[#1457D9] hover:!bg-[#0E46B4] !text-white !border-[#1457D9] flex-1 inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold shadow-xs transition-colors cursor-pointer"
                          >
                            <span className="!text-white">{t('marketplacePublic.applyBtn')}</span>
                            <ArrowRight className="w-3.5 h-3.5 !text-white" />
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}

            {/* Pagination Controls */}
            {totalPages > 1 && (
              <div className="flex items-center justify-center gap-2 pt-6">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl text-xs font-semibold border border-slate-200 bg-white text-slate-700 disabled:opacity-40 hover:bg-slate-50 dark:bg-slate-900 dark:border-slate-800 dark:text-slate-200 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>{t('marketplacePublic.prevPage')}</span>
                </button>
                <span className="text-xs font-semibold px-3 tabular-nums">
                  {t('marketplacePublic.pageOf', { page, total: totalPages })}
                </span>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl text-xs font-semibold border border-slate-200 bg-white text-slate-700 disabled:opacity-40 hover:bg-slate-50 dark:bg-slate-900 dark:border-slate-800 dark:text-slate-200 cursor-pointer"
                >
                  <span>{t('marketplacePublic.nextPage')}</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>

          {/* ======================================================== */}
          {/* RIGHT SIDEBAR: ENTERPRISE CALL-TO-ACTION CARD (col-span-3) */}
          {/* ======================================================== */}
          <aside className="lg:col-span-3 space-y-6">
            <div className="rounded-2xl border border-blue-200/80 bg-gradient-to-b from-[#EAF2FF] via-white to-white shadow-sm overflow-hidden p-6 space-y-5 dark:from-slate-900 dark:via-slate-900 dark:to-slate-950 dark:border-blue-900/40">
              {/* Rocket icon */}
              <div className="w-12 h-12 rounded-2xl bg-[#1457D9] text-white flex items-center justify-center shadow-md">
                <Rocket className="w-6 h-6" />
              </div>

              {/* Pitch heading & subtitle */}
              <div className="space-y-2">
                <h3 className="text-lg sm:text-xl font-extrabold text-[#0B1F4D] dark:text-white leading-snug">
                  {t('marketplacePublic.sidebarTitle')}
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {t('marketplacePublic.sidebarDesc')}
                </p>
              </div>

              {/* Action Buttons */}
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => setShowVerificationModal(true)}
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#1457D9] hover:bg-[#0E46B4] text-white text-sm font-bold shadow-xs transition-colors cursor-pointer"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>{t('marketplacePublic.becomeAuthorizedBtn')}</span>
                </button>

                {onNavigateCreateForm && (
                  <button
                    type="button"
                    onClick={onNavigateCreateForm}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-bold transition-colors cursor-pointer"
                  >
                    <span>{t('marketplacePublic.alreadyAuthorizedBtn')}</span>
                    <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                  </button>
                )}
              </div>

              {/* Modern glass corporate skyline illustration */}
              <div className="rounded-xl overflow-hidden border border-slate-200/80 shadow-2xs mt-4">
                <img
                  src={ENTERPRISE_SKYLINE_IMAGE}
                  alt={t('marketplacePublic.skylineAlt')}
                  className="w-full h-40 object-cover"
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                  }}
                />
              </div>
            </div>
          </aside>
        </div>
      </main>

      {/* 5. BOTTOM TRUST BADGES & SLOGAN BAR (Exact mockup baseline) */}
      <footer className="border-t border-slate-200/80 bg-white py-6 px-4 sm:px-6 dark:bg-[#0B1F4D]/90 dark:border-slate-800 mt-12">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-center justify-between gap-6">
          {/* Trust Pillars */}
          <div className="flex flex-wrap items-center justify-center gap-6 sm:gap-10 text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-200">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-[#1457D9]" />
              <span>{t('marketplacePublic.trustSecureEvents')}</span>
            </div>

            <div className="flex items-center gap-2">
              <Zap className="w-5 h-5 text-[#1457D9]" />
              <span>{t('marketplacePublic.trustOneClick')}</span>
            </div>

            <div className="flex items-center gap-2">
              <Users className="w-5 h-5 text-[#1457D9]" />
              <span>{t('marketplacePublic.trustPersonalized')}</span>
            </div>
          </div>

          {/* Slogan script (Caveat / cursive font) */}
          <div className="text-center md:text-right">
            <span
              style={{ fontFamily: "'Dancing Script', 'Caveat', cursive" }}
              className="text-lg sm:text-xl font-bold text-[#0B1F4D] dark:text-blue-300"
            >
              {t('marketplacePublic.footerSlogan')}
            </span>
          </div>
        </div>
      </footer>

      {/* About Modal */}
      {showAboutModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-xl dark:bg-slate-900 dark:border-slate-800 text-slate-900 dark:text-slate-100">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#1457D9] text-white flex items-center justify-center font-bold">
                  S
                </div>
                <h3 className="text-lg font-bold text-[#0B1F4D] dark:text-white">
                  {t('marketplacePublic.aboutTitle')}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowAboutModal(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed mb-4">
              {t('marketplacePublic.aboutBody')}
            </p>

            <div className="space-y-2 text-xs text-slate-500 mb-6">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                <span>{t('marketplacePublic.aboutPoint1')}</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                <span>{t('marketplacePublic.aboutPoint2')}</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                <span>{t('marketplacePublic.aboutPoint3')}</span>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setShowAboutModal(false)}
                className="px-5 py-2.5 rounded-xl bg-[#1457D9] text-white font-bold text-xs"
              >
                {t('marketplacePublic.understoodBtn')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Organization Verification & Official WhatsApp Modal */}
      <OrganizationVerificationModal
        isOpen={showVerificationModal}
        onClose={() => setShowVerificationModal(false)}
        currentUser={currentUser}
        onNavigatePublish={onNavigateCreateForm}
      />
    </div>
  );
};
export default MarketplacePublicView;

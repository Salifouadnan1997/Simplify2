import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  ShieldCheck,
  Copy,
  Check,
  ExternalLink,
  X,
  Building2,
  User,
  Mail,
  Phone,
  MapPin,
  Globe,
  Clock,
  Send,
  Loader2,
  CheckCircle,
  AlertTriangle,
  FileWarning,
  Ban,
  Users,
  Plus,
  Trash2,
  RefreshCw,
  Paperclip,
  Upload,
  FileText,
} from 'lucide-react';
import { authService } from '../lib/authService';
import { socket } from '../lib/socketClient';
import { useTranslation } from 'react-i18next';

export interface VerificationDocumentRequirement {
  id: string;
  name: string;
  description: string;
  required: boolean;
  allowedFormats: string[];
  maxSizeMb: number;
}

export interface VerificationAttachmentItem {
  id: string;
  requirementId?: string;
  label: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  dataUrl: string;
  uploadedAt: string;
}

const DEFAULT_REQUIRED_DOCS: VerificationDocumentRequirement[] = [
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
];

export type OrganizationVerificationStatus =
  | 'unverified'
  | 'pending'
  | 'documents_requested'
  | 'approved'
  | 'rejected'
  | 'suspended';

export type CollaboratorRole = 'owner' | 'admin' | 'publisher' | 'viewer';

export interface OrganizationMemberItem {
  id: string;
  organizationId: string;
  userId?: number;
  memberEmail: string;
  memberRole: CollaboratorRole;
  status: 'active' | 'invited' | 'revoked';
  createdAt: string;
}

export interface OrganizationVerificationAccess {
  isAuthenticated: boolean;
  userId: number | null;
  userEmail: string | null;
  isSystemAdmin: boolean;
  organization: {
    id: string;
    name: string;
    slug: string;
    representativeName: string;
    city: string;
    country: string;
    email: string;
    phone: string;
    sector?: string;
    description?: string;
    website?: string;
    verificationStatus: OrganizationVerificationStatus;
    verificationNotes?: string;
  } | null;
  memberRole: CollaboratorRole | 'system_admin' | null;
  verificationStatus: OrganizationVerificationStatus;
  canSubmitMarketplaceOffer: boolean;
  latestRequest: {
    id: string;
    organizationName: string;
    representativeName: string;
    city: string;
    country: string;
    email: string;
    phone: string;
    sector?: string;
    description?: string;
    website?: string;
    status: OrganizationVerificationStatus;
    adminNotes?: string;
    createdAt: string;
    updatedAt: string;
  } | null;
  members: OrganizationMemberItem[];
  denialCode?: string;
  denialMessage?: string;
}

interface WhatsAppSettings {
  phoneNumber: string;
  formattedPhone: string;
  prefilledMessage: string;
  whatsappUrl: string;
}

const DEFAULT_SETTINGS: WhatsAppSettings = {
  phoneNumber: '+2290166336546',
  formattedPhone: '+229 01 66 33 65 46',
  prefilledMessage:
    "Bonjour l'équipe Simplify. Je souhaite faire vérifier mon organisation afin d'obtenir l'autorisation de publier des offres d'emploi et des opportunités sur votre Marketplace. Pourriez-vous m'indiquer la procédure à suivre ?",
  whatsappUrl:
    'https://wa.me/2290166336546?text=Bonjour%20l%27%C3%A9quipe%20Simplify.%20Je%20souhaite%20faire%20v%C3%A9rifier%20mon%20organisation%20afin%20d%27obtenir%20l%27autorisation%20de%20publier%20des%20offres%20d%27emploi%20et%20des%20opportunit%C3%A9s%20sur%20votre%20Marketplace.%20Pourriez-vous%20m%27indiquer%20la%20proc%C3%A9dure%20%C3%A0%20suivre%20%3F',
};

interface OrganizationVerificationModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser?: { id?: number; email?: string; name?: string } | null;
  onNavigatePublish?: () => void;
  contextBannerMessage?: string | null;
  initialAccess?: OrganizationVerificationAccess | null;
  onStatusUpdated?: (access: OrganizationVerificationAccess) => void;
}

async function resolveClientAuthHeaders(_currentUser?: { email?: string } | null): Promise<Record<string, string>> {
  try {
    const freshToken = await authService.getFreshToken();
    if (freshToken && freshToken !== 'null' && freshToken !== 'undefined') {
      return {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${freshToken}`,
      };
    }
  } catch {}
  const stored = authService.getToken();
  if (stored) {
    return {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${stored}`,
    };
  }
  return { 'Content-Type': 'application/json' };
}

export default function OrganizationVerificationModal({
  isOpen,
  onClose,
  currentUser,
  onNavigatePublish,
  contextBannerMessage,
  initialAccess,
  onStatusUpdated,
}: OrganizationVerificationModalProps) {
  const { t, i18n } = useTranslation();
  const dateLocale =
    i18n.language === 'en'
      ? 'en-US'
      : i18n.language === 'es'
      ? 'es-ES'
      : i18n.language === 'pt'
      ? 'pt-BR'
      : i18n.language === 'ar'
      ? 'ar-SA'
      : 'fr-FR';

  const getLocalizedDocName = (reqDoc: VerificationDocumentRequirement) => {
    if (reqDoc.id === 'doc_rccm') return t('orgVerification.docRccmName');
    if (reqDoc.id === 'doc_ifu') return t('orgVerification.docIfuName');
    if (reqDoc.id === 'doc_id_rep') return t('orgVerification.docIdRepName');
    return reqDoc.name;
  };

  const getLocalizedDocDesc = (reqDoc: VerificationDocumentRequirement) => {
    if (reqDoc.id === 'doc_rccm') return t('orgVerification.docRccmDesc');
    if (reqDoc.id === 'doc_ifu') return t('orgVerification.docIfuDesc');
    if (reqDoc.id === 'doc_id_rep') return t('orgVerification.docIdRepDesc');
    return reqDoc.description;
  };

  const [activeTab, setActiveTab] = useState<'status' | 'form' | 'collaborators'>('form');
  const [settings, setSettings] = useState<WhatsAppSettings>(DEFAULT_SETTINGS);
  const [access, setAccess] = useState<OrganizationVerificationAccess | null>(initialAccess || null);
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [copiedPhone, setCopiedPhone] = useState(false);
  const [copiedMessage, setCopiedMessage] = useState(false);

  // Verification form state
  const [formData, setFormData] = useState({
    organizationName: '',
    representativeName: currentUser?.name || '',
    city: 'Cotonou',
    country: 'Bénin',
    email: currentUser?.email || '',
    phone: '',
    ifuRcmNumber: '',
    formattedAddress: '',
    latitude: null as number | null,
    longitude: null as number | null,
    geolocationProvider: '',
    verificationAttachments: [] as VerificationAttachmentItem[],
    sector: 'Technologies & Digital',
    description: '',
    website: '',
  });
  const [requiredDocsConfig, setRequiredDocsConfig] = useState<VerificationDocumentRequirement[]>(DEFAULT_REQUIRED_DOCS);
  const [customAttachmentLabel, setCustomAttachmentLabel] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [adminNotificationData, setAdminNotificationData] = useState<{
    phoneNumber: string;
    formattedPhone: string;
    message: string;
    whatsappUrl: string;
    adminReviewUrl: string;
    autoDispatched: boolean;
  } | null>(null);

  // Mapbox Geolocation state
  const [locatingGps, setLocatingGps] = useState(false);
  const [addressQuery, setAddressQuery] = useState('');
  const [searchingAddress, setSearchingAddress] = useState(false);
  const [addressSuggestions, setAddressSuggestions] = useState<any[]>([]);
  const [geoStatusMessage, setGeoStatusMessage] = useState<string | null>(null);

  // Collaborators state
  const [newCollabEmail, setNewCollabEmail] = useState('');
  const [newCollabRole, setNewCollabRole] = useState<CollaboratorRole>('publisher');
  const [collabLoading, setCollabLoading] = useState(false);
  const [collabError, setCollabError] = useState<string | null>(null);
  const [collabSuccess, setCollabSuccess] = useState<string | null>(null);

  const onStatusUpdatedRef = useRef(onStatusUpdated);
  useEffect(() => {
    onStatusUpdatedRef.current = onStatusUpdated;
  }, [onStatusUpdated]);

  const hasAutoSelectedTabRef = useRef(false);

  const fetchMyVerificationStatus = useCallback(async (allowAutoSelectTab = false) => {
    setLoadingStatus(true);
    try {
      const headers = await resolveClientAuthHeaders(currentUser);
      const res = await fetch('/api/organization-verification/my-status', { headers, cache: 'no-store' });
      const data = await res.json();
      if (data?.success && data?.access) {
        const nextAccess: OrganizationVerificationAccess = data.access;
        setAccess(nextAccess);
        onStatusUpdatedRef.current?.(nextAccess);

        // Pre-populate form if existing request/organization data is present
        const src: any = nextAccess.organization || nextAccess.latestRequest;
        if (src) {
          setFormData((prev) => ({
            organizationName: prev.organizationName || ('name' in src ? src.name : src.organizationName) || '',
            representativeName: prev.representativeName || src.representativeName || currentUser?.name || '',
            city: prev.city || src.city || 'Cotonou',
            country: prev.country || src.country || 'Bénin',
            email: prev.email || src.email || currentUser?.email || '',
            phone: prev.phone || src.phone || '',
            ifuRcmNumber: prev.ifuRcmNumber || src.ifuRcmNumber || '',
            formattedAddress: prev.formattedAddress || src.formattedAddress || '',
            latitude: prev.latitude ?? src.latitude ?? null,
            longitude: prev.longitude ?? src.longitude ?? null,
            geolocationProvider: prev.geolocationProvider || src.geolocationProvider || '',
            verificationAttachments:
              prev.verificationAttachments && prev.verificationAttachments.length > 0
                ? prev.verificationAttachments
                : Array.isArray(src.verificationAttachments)
                ? src.verificationAttachments
                : [],
            sector: src.sector || prev.sector || 'Technologies & Digital',
            description: src.description || prev.description || '',
            website: src.website || prev.website || '',
          }));
        }

        if (allowAutoSelectTab && !hasAutoSelectedTabRef.current) {
          hasAutoSelectedTabRef.current = true;
          if (nextAccess.verificationStatus !== 'unverified') {
            setActiveTab('status');
          } else {
            setActiveTab('form');
          }
        }
      }
    } catch {
      // ignore network error
    } finally {
      setLoadingStatus(false);
    }
  }, [currentUser]);

  useEffect(() => {
    if (!isOpen) {
      hasAutoSelectedTabRef.current = false;
      return;
    }
    let isMounted = true;

    const loadAdminConfiguredData = () => {
      fetch('/api/settings/whatsapp-verification', { cache: 'no-store' })
        .then((res) => res.json())
        .then((data) => {
          if (isMounted && data?.success && data?.settings) {
            setSettings(data.settings);
          }
        })
        .catch(() => {});

      fetch('/api/marketplace/verification-documents-config', { cache: 'no-store' })
        .then((res) => res.json())
        .then((data) => {
          if (isMounted && data?.success && Array.isArray(data?.documents)) {
            setRequiredDocsConfig(data.documents);
          }
        })
        .catch(() => {});
    };

    loadAdminConfiguredData();
    void fetchMyVerificationStatus(true);

    const handleAdminSettingsUpdated = (payload: any) => {
      if (!payload || payload.key === 'whatsapp_verification' || payload.key === 'verification_documents') {
        loadAdminConfiguredData();
      }
    };
    const handleVerificationUpdated = (payload: any) => {
      const targetEm = payload?.email || payload?.userEmail;
      if (!targetEm || !currentUser?.email || targetEm.toLowerCase() === currentUser.email.toLowerCase()) {
        void fetchMyVerificationStatus(false);
      }
    };
    const handleFocusRefresh = () => {
      if (document.visibilityState === 'visible') {
        loadAdminConfiguredData();
        void fetchMyVerificationStatus(false);
      }
    };

    socket.on('admin-settings-updated', handleAdminSettingsUpdated);
    socket.on('verification-status-updated', handleVerificationUpdated);
    window.addEventListener('focus', handleFocusRefresh);
    document.addEventListener('visibilitychange', handleFocusRefresh);

    return () => {
      isMounted = false;
      socket.off('admin-settings-updated', handleAdminSettingsUpdated);
      socket.off('verification-status-updated', handleVerificationUpdated);
      window.removeEventListener('focus', handleFocusRefresh);
      document.removeEventListener('visibilitychange', handleFocusRefresh);
    };
  }, [isOpen, fetchMyVerificationStatus, currentUser?.email]);

  if (!isOpen) return null;

  const vStatus: OrganizationVerificationStatus = access?.verificationStatus || 'unverified';
  const latestReq: any = access?.latestRequest || null;
  const org: any = access?.organization || null;
  const adminNote = org?.verificationNotes || latestReq?.adminNotes || null;
  const canManageCollaborators =
    Boolean(org) &&
    (access?.isSystemAdmin || access?.memberRole === 'owner' || access?.memberRole === 'admin');

  const handleCopyPhone = () => {
    navigator.clipboard?.writeText(settings.phoneNumber);
    setCopiedPhone(true);
    setTimeout(() => setCopiedPhone(false), 2000);
  };

  const handleCopyMessage = () => {
    navigator.clipboard?.writeText(adminNotificationData?.message || settings.prefilledMessage);
    setCopiedMessage(true);
    setTimeout(() => setCopiedMessage(false), 2000);
  };

  const handleOpenWhatsApp = () => {
    if (adminNotificationData?.whatsappUrl) {
      window.open(adminNotificationData.whatsappUrl, '_blank', 'noopener,noreferrer');
      return;
    }
    const cleanDigits = settings.phoneNumber.replace(/[^0-9]/g, '');
    const orgTitle = formData.organizationName || org?.name || latestReq?.organizationName || t('orgVerification.defaultCompanyName');
    const repTitle = formData.representativeName || org?.representativeName || latestReq?.representativeName || '';
    const cityTitle = formData.city || org?.city || latestReq?.city || 'Cotonou';
    const dynamicMsg = [
      t('orgVerification.waNotifHeader'),
      t('orgVerification.waNotifTitle'),
      ``,
      t('orgVerification.waNotifGreeting'),
      t('orgVerification.waNotifIntro'),
      ``,
      t('orgVerification.waNotifOrg', { value: orgTitle }),
      t('orgVerification.waNotifRep', { value: repTitle }),
      ...(formData.ifuRcmNumber ? [t('orgVerification.waNotifIfu', { value: formData.ifuRcmNumber })] : []),
      t('orgVerification.waNotifCity', { city: cityTitle, country: formData.country || 'Bénin' }),
      ...(formData.formattedAddress ? [t('orgVerification.waNotifAddress', { value: formData.formattedAddress })] : []),
      t('orgVerification.waNotifDate', { value: new Date().toLocaleDateString(dateLocale) }),
      t('orgVerification.waNotifStatus'),
      ``,
      t('orgVerification.waNotifAction'),
    ].join('\n');

    const url = `https://wa.me/${cleanDigits || '2290166336546'}?text=${encodeURIComponent(dynamicMsg)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  // Mapbox Geolocation via GPS + Server Secret API
  const handleGeolocateWithMapbox = () => {
    setGeoStatusMessage(null);
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoStatusMessage(t('orgVerification.geoUnsupported'));
      return;
    }
    setLocatingGps(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const { latitude, longitude } = pos.coords;
          const res = await fetch(
            `/api/geolocation/mapbox/reverse?lat=${encodeURIComponent(latitude)}&lng=${encodeURIComponent(longitude)}`
          );
          const data = await res.json();
          if (res.ok && data?.success && data?.location) {
            const loc = data.location;
            setFormData((prev) => ({
              ...prev,
              city: loc.city || prev.city,
              country: loc.country || prev.country,
              formattedAddress: loc.formattedAddress || `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`,
              latitude: loc.latitude ?? latitude,
              longitude: loc.longitude ?? longitude,
              geolocationProvider: loc.provider || 'mapbox_secret_api',
            }));
            setAddressQuery(loc.formattedAddress || '');
            setGeoStatusMessage(t('orgVerification.geoCertified', { address: loc.formattedAddress }));
          } else {
            setFormData((prev) => ({
              ...prev,
              latitude,
              longitude,
              formattedAddress: `GPS (${latitude.toFixed(5)}, ${longitude.toFixed(5)})`,
              geolocationProvider: 'gps_coordinates',
            }));
            setGeoStatusMessage(t('orgVerification.geoCoordsSaved', { lat: latitude.toFixed(5), lng: longitude.toFixed(5) }));
          }
        } catch {
          setGeoStatusMessage(t('orgVerification.geoResolveError'));
        } finally {
          setLocatingGps(false);
        }
      },
      () => {
        setLocatingGps(false);
        setGeoStatusMessage(t('orgVerification.geoDenied'));
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  // Mapbox Forward Geocoding Address Search
  const handleSearchMapboxAddress = async (queryText: string) => {
    setAddressQuery(queryText);
    if (queryText.trim().length < 3) {
      setAddressSuggestions([]);
      return;
    }
    setSearchingAddress(true);
    try {
      const res = await fetch(`/api/geolocation/mapbox/search?q=${encodeURIComponent(queryText.trim())}`);
      const data = await res.json();
      if (res.ok && data?.success && Array.isArray(data.results)) {
        setAddressSuggestions(data.results);
      }
    } catch {
      // ignore
    } finally {
      setSearchingAddress(false);
    }
  };

  // Helper to compress large camera photos (JPEG/PNG/WebP) before base64 encoding
  // so mobile verification submissions stay fast and never trigger socket write EPIPE
  const readAndOptimizeAttachmentFile = (
    file: File
  ): Promise<{ dataUrl: string; mimeType: string; fileSize: number }> => {
    return new Promise((resolve, reject) => {
      const isCompressibleImage =
        file.type === 'image/jpeg' || file.type === 'image/png' || file.type === 'image/webp';

      const reader = new FileReader();
      reader.onerror = () => reject(new Error(t('orgVerification.errReadFile')));
      reader.onload = () => {
        const rawDataUrl = String(reader.result || '');
        // Only compress images larger than 280 KB
        if (!isCompressibleImage || file.size <= 280 * 1024) {
          resolve({
            dataUrl: rawDataUrl,
            mimeType: file.type || 'application/octet-stream',
            fileSize: file.size,
          });
          return;
        }

        const img = new Image();
        img.onerror = () => {
          resolve({
            dataUrl: rawDataUrl,
            mimeType: file.type || 'application/octet-stream',
            fileSize: file.size,
          });
        };
        img.onload = () => {
          try {
            const maxDim = 1500;
            let width = img.width || 1200;
            let height = img.height || 1200;
            if (width > maxDim || height > maxDim) {
              if (width >= height) {
                height = Math.round((height * maxDim) / width);
                width = maxDim;
              } else {
                width = Math.round((width * maxDim) / height);
                height = maxDim;
              }
            }
            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d');
            if (!ctx) {
              resolve({
                dataUrl: rawDataUrl,
                mimeType: file.type || 'application/octet-stream',
                fileSize: file.size,
              });
              return;
            }
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(0, 0, width, height);
            ctx.drawImage(img, 0, 0, width, height);
            const compressedDataUrl = canvas.toDataURL('image/jpeg', 0.8);
            const estimatedBytes = Math.round((compressedDataUrl.length * 3) / 4);
            resolve({
              dataUrl: compressedDataUrl,
              mimeType: 'image/jpeg',
              fileSize: estimatedBytes < file.size ? estimatedBytes : file.size,
            });
          } catch {
            resolve({
              dataUrl: rawDataUrl,
              mimeType: file.type || 'application/octet-stream',
              fileSize: file.size,
            });
          }
        };
        img.src = rawDataUrl;
      };
      reader.readAsDataURL(file);
    });
  };

  // Attachment upload handlers for required/optional verification pieces
  const handleAttachFileForRequirement = async (
    reqDoc: VerificationDocumentRequirement,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const maxBytes = (reqDoc.maxSizeMb || 10) * 1024 * 1024;
    if (file.size > maxBytes) {
      setSubmitError(t('orgVerification.errFileTooLarge', { name: file.name, max: reqDoc.maxSizeMb || 10 }));
      return;
    }
    try {
      const optimized = await readAndOptimizeAttachmentFile(file);
      const newItem: VerificationAttachmentItem = {
        id: `vatt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        requirementId: reqDoc.id,
        label: getLocalizedDocName(reqDoc),
        fileName: file.name,
        mimeType: optimized.mimeType,
        fileSize: optimized.fileSize,
        dataUrl: optimized.dataUrl,
        uploadedAt: new Date().toISOString(),
      };
      setFormData((prev) => ({
        ...prev,
        verificationAttachments: [
          ...prev.verificationAttachments.filter((a) => a.requirementId !== reqDoc.id),
          newItem,
        ],
      }));
      setSubmitError(null);
    } catch (err: any) {
      setSubmitError(err?.message || t('orgVerification.errLoadAttachment'));
    }
  };

  const handleAttachAdditionalFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setSubmitError(t('orgVerification.errFileTooLarge', { name: file.name, max: 10 }));
      return;
    }
    try {
      const optimized = await readAndOptimizeAttachmentFile(file);
      const label = customAttachmentLabel.trim() || file.name;
      const newItem: VerificationAttachmentItem = {
        id: `vatt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        label,
        fileName: file.name,
        mimeType: optimized.mimeType,
        fileSize: optimized.fileSize,
        dataUrl: optimized.dataUrl,
        uploadedAt: new Date().toISOString(),
      };
      setFormData((prev) => ({
        ...prev,
        verificationAttachments: [...prev.verificationAttachments, newItem],
      }));
      setCustomAttachmentLabel('');
      setSubmitError(null);
    } catch (err: any) {
      setSubmitError(err?.message || t('orgVerification.errLoadAttachment'));
    }
  };

  const handleRemoveAttachment = (attachmentId: string) => {
    setFormData((prev) => ({
      ...prev,
      verificationAttachments: prev.verificationAttachments.filter((a) => a.id !== attachmentId),
    }));
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    if (!formData.organizationName.trim()) {
      setSubmitError(t('orgVerification.errOrgNameRequired'));
      return;
    }
    if (!formData.representativeName.trim()) {
      setSubmitError(t('orgVerification.errRepNameRequired'));
      return;
    }
    if (!formData.email.trim() || !formData.phone.trim()) {
      setSubmitError(t('orgVerification.errContactRequired'));
      return;
    }

    // Validate mandatory attachments configured by the administrator
    for (const reqDoc of requiredDocsConfig) {
      if (reqDoc.required) {
        const hasAttached = formData.verificationAttachments.some(
          (a) =>
            a.requirementId === reqDoc.id ||
            a.label.toLowerCase() === reqDoc.name.toLowerCase() ||
            a.label.toLowerCase() === getLocalizedDocName(reqDoc).toLowerCase()
        );
        if (!hasAttached) {
          setSubmitError(t('orgVerification.errDocRequired', { name: getLocalizedDocName(reqDoc) }));
          return;
        }
      }
    }

    setSubmitting(true);
    try {
      const headers = await resolveClientAuthHeaders(currentUser);
      const res = await fetch('/api/marketplace/verification-requests', {
        method: 'POST',
        headers,
        body: JSON.stringify(formData),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data?.error || t('orgVerification.errSendRequest'));
      }
      if (data.adminWhatsAppNotification) {
        setAdminNotificationData(data.adminWhatsAppNotification);
      }
      setSubmitSuccess(true);
      await fetchMyVerificationStatus();
    } catch (err: any) {
      setSubmitError(err.message || t('orgVerification.errGeneric'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddCollaborator = async (e: React.FormEvent) => {
    e.preventDefault();
    setCollabError(null);
    setCollabSuccess(null);
    if (!newCollabEmail.trim() || !newCollabEmail.includes('@')) {
      setCollabError(t('orgVerification.errInvalidEmail'));
      return;
    }
    setCollabLoading(true);
    try {
      const headers = await resolveClientAuthHeaders(currentUser);
      const res = await fetch('/api/organization-verification/collaborators', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          organizationId: org?.id,
          collaboratorEmail: newCollabEmail.trim(),
          collaboratorRole: newCollabRole,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data?.error || t('orgVerification.errAddCollab'));
      }
      setNewCollabEmail('');
      setCollabSuccess(t('orgVerification.collabAddedSuccess'));
      await fetchMyVerificationStatus();
    } catch (err: any) {
      setCollabError(err.message || t('orgVerification.errUpdateCollabs'));
    } finally {
      setCollabLoading(false);
    }
  };

  const handleRemoveCollaborator = async (memberId: string) => {
    setCollabError(null);
    setCollabSuccess(null);
    setCollabLoading(true);
    try {
      const headers = await resolveClientAuthHeaders(currentUser);
      const res = await fetch(`/api/organization-verification/collaborators/${encodeURIComponent(memberId)}`, {
        method: 'DELETE',
        headers,
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data?.error || t('orgVerification.errRemoveCollab'));
      }
      setCollabSuccess(t('orgVerification.collabRevokedSuccess'));
      await fetchMyVerificationStatus();
    } catch (err: any) {
      setCollabError(err.message || t('orgVerification.errRevokeCollab'));
    } finally {
      setCollabLoading(false);
    }
  };

  const statusMeta: Record<
    OrganizationVerificationStatus,
    { label: string; badgeBg: string; badgeText: string; summary: string }
  > = {
    unverified: {
      label: t('orgVerification.statusUnverifiedLabel'),
      badgeBg: 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700',
      badgeText: 'text-slate-700 dark:text-slate-300',
      summary: t('orgVerification.statusUnverifiedSummary'),
    },
    pending: {
      label: t('orgVerification.statusPendingLabel'),
      badgeBg: 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800',
      badgeText: 'text-amber-800 dark:text-amber-300',
      summary: t('orgVerification.statusPendingSummary'),
    },
    documents_requested: {
      label: t('orgVerification.statusDocsRequestedLabel'),
      badgeBg: 'bg-blue-50 dark:bg-blue-950/40 border-blue-300 dark:border-blue-800',
      badgeText: 'text-blue-800 dark:text-blue-300',
      summary: t('orgVerification.statusDocsRequestedSummary'),
    },
    approved: {
      label: t('orgVerification.statusApprovedLabel'),
      badgeBg: 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-800',
      badgeText: 'text-emerald-800 dark:text-emerald-300',
      summary: t('orgVerification.statusApprovedSummary'),
    },
    rejected: {
      label: t('orgVerification.statusRejectedLabel'),
      badgeBg: 'bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-800',
      badgeText: 'text-rose-800 dark:text-rose-300',
      summary: t('orgVerification.statusRejectedSummary'),
    },
    suspended: {
      label: t('orgVerification.statusSuspendedLabel'),
      badgeBg: 'bg-red-100 dark:bg-red-950/60 border-red-400 dark:border-red-800',
      badgeText: 'text-red-900 dark:text-red-200',
      summary: t('orgVerification.statusSuspendedSummary'),
    },
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
      <div className="relative w-full max-w-2xl bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden my-auto animate-in fade-in zoom-in-95 duration-200">
        {/* Top Header Banner */}
        <div className="bg-gradient-to-r from-[#0B1F4D] via-[#1457D9] to-[#1E6BFF] text-white p-6 sm:p-7 relative overflow-hidden">
          <div className="absolute -top-12 -right-12 w-48 h-48 bg-white/10 rounded-full blur-2xl pointer-events-none" />
          <div className="absolute -bottom-8 -left-8 w-36 h-36 bg-blue-400/20 rounded-full blur-xl pointer-events-none" />

          <button
            type="button"
            onClick={onClose}
            className="absolute top-5 right-5 w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors cursor-pointer"
            title={t('orgVerification.close')}
          >
            <X className="w-5 h-5" />
          </button>

          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-2xl bg-white/20 backdrop-blur-md border border-white/30 flex items-center justify-center shrink-0 shadow-inner">
              <ShieldCheck className="w-7 h-7 text-white" />
            </div>
            <div>
              <div className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-emerald-400/20 text-emerald-300 text-xs font-bold uppercase tracking-wider mb-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                {t('orgVerification.headerBadge')}
              </div>
              <h2 className="text-xl sm:text-2xl font-black text-white leading-tight">
                {t('orgVerification.headerTitle')}
              </h2>
              <p className="text-blue-100/90 text-xs sm:text-sm mt-1 max-w-lg leading-relaxed">
                {t('orgVerification.headerSubtitle')}
              </p>
            </div>
          </div>
        </div>

        {/* Optional preservation banner when redirected from form editor */}
        {contextBannerMessage && (
          <div className="bg-amber-50 dark:bg-amber-950/50 border-b border-amber-200 dark:border-amber-800 px-6 py-3 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div className="font-medium leading-relaxed">{contextBannerMessage}</div>
          </div>
        )}

        {/* Tab switcher */}
        <div className="flex flex-wrap border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/50 px-4 sm:px-6 pt-3 gap-1.5">
          {vStatus !== 'unverified' && (
            <button
              type="button"
              onClick={() => setActiveTab('status')}
              className={`pb-3 px-3 text-xs sm:text-sm font-bold border-b-2 transition-all flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'status'
                  ? 'border-[#1457D9] text-[#1457D9] dark:text-blue-400'
                  : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <Clock className="w-4 h-4" />
              <span>{t('orgVerification.tabStatus')}</span>
            </button>
          )}

          {vStatus !== 'suspended' && (
            <button
              type="button"
              onClick={() => {
                setSubmitSuccess(false);
                setActiveTab('form');
              }}
              className={`pb-3 px-3 text-xs sm:text-sm font-bold border-b-2 transition-all flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'form'
                  ? 'border-[#1457D9] text-[#1457D9] dark:text-blue-400'
                  : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <Building2 className="w-4 h-4" />
              <span>
                {vStatus === 'rejected' || vStatus === 'documents_requested'
                  ? t('orgVerification.tabUpdateDossier')
                  : t('orgVerification.tabForm')}
              </span>
            </button>
          )}

          {canManageCollaborators && (
            <button
              type="button"
              onClick={() => setActiveTab('collaborators')}
              className={`pb-3 px-3 text-xs sm:text-sm font-bold border-b-2 transition-all flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'collaborators'
                  ? 'border-[#1457D9] text-[#1457D9] dark:text-blue-400'
                  : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <Users className="w-4 h-4" />
              <span>{t('orgVerification.tabCollaborators', { count: access?.members?.length || 1 })}</span>
            </button>
          )}
        </div>

        {/* Modal Body */}
        <div className="p-6 sm:p-7 max-h-[72vh] overflow-y-auto space-y-6">
          {/* TAB 1: SUIVI DU STATUT DE L'ORGANISATION */}
          {activeTab === 'status' && (
            <div className="space-y-5">
              <div className={`p-5 rounded-2xl border ${statusMeta[vStatus].badgeBg} space-y-3`}>
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2.5">
                    {vStatus === 'approved' && <CheckCircle className="w-6 h-6 text-emerald-600 shrink-0" />}
                    {vStatus === 'pending' && <Clock className="w-6 h-6 text-amber-600 shrink-0" />}
                    {vStatus === 'documents_requested' && <FileWarning className="w-6 h-6 text-blue-600 shrink-0" />}
                    {vStatus === 'rejected' && <AlertTriangle className="w-6 h-6 text-rose-600 shrink-0" />}
                    {vStatus === 'suspended' && <Ban className="w-6 h-6 text-red-600 shrink-0" />}
                    <div>
                      <span className={`text-sm sm:text-base font-black ${statusMeta[vStatus].badgeText}`}>
                        {statusMeta[vStatus].label}
                      </span>
                      {(org?.name || latestReq?.organizationName) && (
                        <div className="text-xs font-bold text-slate-600 dark:text-slate-400">
                          {t('orgVerification.orgLabel', { name: org?.name || latestReq?.organizationName })}
                          {access?.memberRole && (
                            <span className="ml-2 px-2 py-0.5 rounded-md bg-white/80 dark:bg-slate-800 text-[11px] font-bold">
                              {t('orgVerification.roleLabel', { role: access.memberRole })}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void fetchMyVerificationStatus(false)}
                    disabled={loadingStatus}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loadingStatus ? 'animate-spin' : ''}`} />
                    <span>{t('orgVerification.refresh')}</span>
                  </button>
                </div>

                <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                  {statusMeta[vStatus].summary}
                </p>

                {adminNote && (
                  <div className="p-3.5 rounded-xl bg-white/90 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-700 space-y-1">
                    <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                      {t('orgVerification.adminNoteLabel')}
                    </div>
                    <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white whitespace-pre-wrap">
                      {adminNote}
                    </p>
                  </div>
                )}
              </div>

              {/* Details of the latest request */}
              {(org || latestReq) && (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 text-xs">
                    <div>
                      <span className="text-slate-400 block">{t('orgVerification.fieldOrg')}</span>
                      <span className="font-bold text-slate-900 dark:text-white">
                        {org?.name || latestReq?.organizationName}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">{t('orgVerification.fieldRep')}</span>
                      <span className="font-bold text-slate-900 dark:text-white">
                        {org?.representativeName || latestReq?.representativeName || '—'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">{t('orgVerification.fieldLocMapbox')}</span>
                      <span className="font-bold text-slate-900 dark:text-white">
                        {org?.city || latestReq?.city || 'Cotonou'}, {org?.country || latestReq?.country || 'Bénin'}
                        {(org?.formattedAddress || latestReq?.formattedAddress) && (
                          <span className="block text-[11px] text-emerald-700 dark:text-emerald-400 font-medium">
                            📍 {org?.formattedAddress || latestReq?.formattedAddress}
                          </span>
                        )}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">{t('orgVerification.fieldContactIfu')}</span>
                      <span className="font-bold text-slate-900 dark:text-white">
                        {org?.email || latestReq?.email} • {org?.phone || latestReq?.phone}
                        {(org?.ifuRcmNumber || latestReq?.ifuRcmNumber) && (
                          <span className="block text-[11px] text-blue-700 dark:text-blue-400 font-mono">
                            IFU/RCCM : {org?.ifuRcmNumber || latestReq?.ifuRcmNumber}
                          </span>
                        )}
                      </span>
                    </div>
                  </div>

                  {(() => {
                    const submittedAttachments: VerificationAttachmentItem[] =
                      (Array.isArray(latestReq?.verificationAttachments) && latestReq.verificationAttachments.length > 0
                        ? latestReq.verificationAttachments
                        : Array.isArray(org?.verificationAttachments) && org.verificationAttachments.length > 0
                        ? org.verificationAttachments
                        : formData.verificationAttachments) || [];
                    if (submittedAttachments.length === 0) return null;
                    return (
                      <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 space-y-2">
                        <div className="text-xs font-extrabold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                          <Paperclip className="w-3.5 h-3.5 text-blue-600" />
                          <span>{t('orgVerification.submittedAttachmentsTitle', { count: submittedAttachments.length })}</span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {submittedAttachments.map((att) => (
                            <div
                              key={att.id || att.fileName}
                              className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2 text-xs"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                {att.dataUrl && att.mimeType?.startsWith('image/') ? (
                                  <img
                                    src={att.dataUrl}
                                    alt={att.fileName}
                                    className="w-8 h-8 rounded object-cover border border-slate-200 shrink-0"
                                  />
                                ) : (
                                  <FileText className="w-4 h-4 text-blue-600 shrink-0" />
                                )}
                                <div className="min-w-0">
                                  <div className="font-bold text-slate-900 dark:text-white truncate">
                                    {att.label || att.fileName}
                                  </div>
                                  <div className="text-[10px] text-slate-500 truncate">{att.fileName}</div>
                                </div>
                              </div>
                              {att.dataUrl && (
                                <a
                                  href={att.dataUrl}
                                  download={att.fileName || 'piece-justificative'}
                                  className="px-2 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-bold text-[11px] hover:bg-blue-100 shrink-0"
                                >
                                  {t('orgVerification.viewBtn')}
                                </a>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })()}
                </div>
              )}

              {/* Action buttons according to status */}
              <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
                {vStatus === 'approved' && onNavigatePublish && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onNavigatePublish();
                    }}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold shadow-sm cursor-pointer"
                  >
                    <CheckCircle className="w-4 h-4" />
                    <span>{t('orgVerification.createAndSubmitOfferBtn')}</span>
                  </button>
                )}

                {(vStatus === 'documents_requested' || vStatus === 'rejected') && (
                  <button
                    type="button"
                    onClick={() => {
                      setSubmitSuccess(false);
                      setActiveTab('form');
                    }}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#1457D9] hover:bg-[#0E46B4] text-white text-xs font-bold cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                    <span>{t('orgVerification.completeResendBtn')}</span>
                  </button>
                )}

                {vStatus !== 'approved' && (
                  <button
                    type="button"
                    onClick={handleOpenWhatsApp}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#25D366] hover:bg-[#20BD5A] text-white text-xs font-bold cursor-pointer"
                  >
                    <span>{t('orgVerification.notifyAdminWhatsappBtn')}</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: FORMULAIRE DE VÉRIFICATION DE L'ENTREPRISE EN LIGNE */}
          {activeTab === 'form' && (
            <div>
              {submitSuccess ? (
                <div className="py-4 space-y-5">
                  {/* Official Notification Simplify Card (Exact layout for Administrator WhatsApp Notification) */}
                  <div className="rounded-3xl border-2 border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-950/30 p-5 sm:p-6 space-y-4 shadow-sm">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-emerald-900 dark:text-emerald-300 font-bold text-xs sm:text-sm">
                        <span className="w-3 h-3 rounded-full border-2 border-emerald-600 bg-emerald-400/40 inline-block" />
                        <span>{t('orgVerification.notifCardBrand')}</span>
                      </div>
                      <span className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 bg-emerald-100 dark:bg-emerald-900/60 px-2.5 py-0.5 rounded-md">
                        {t('orgVerification.notifCardSentBadge')}
                      </span>
                    </div>

                    <div className="space-y-1">
                      <h3 className="text-xl sm:text-2xl font-black text-emerald-950 dark:text-white tracking-tight">
                        {t('orgVerification.notifCardTitle')}
                      </h3>
                      <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                        {t('orgVerification.notifCardGreeting')}<br />
                        {t('orgVerification.notifCardIntro')}
                      </p>
                    </div>

                    <div className="space-y-1.5 text-xs sm:text-sm text-slate-800 dark:text-slate-200 bg-white/85 dark:bg-slate-900/80 p-4 rounded-2xl border border-emerald-200/80 dark:border-emerald-800/60">
                      <div>
                        <span className="font-black text-slate-900 dark:text-white">{t('orgVerification.notifCardOrg')}</span>
                        <span>{formData.organizationName}</span>
                      </div>
                      <div>
                        <span className="font-black text-slate-900 dark:text-white">{t('orgVerification.notifCardRep')}</span>
                        <span>{formData.representativeName}</span>
                      </div>
                      {formData.ifuRcmNumber && (
                        <div>
                          <span className="font-black text-slate-900 dark:text-white">{t('orgVerification.notifCardIfu')}</span>
                          <span>{formData.ifuRcmNumber}</span>
                        </div>
                      )}
                      <div>
                        <span className="font-black text-slate-900 dark:text-white">{t('orgVerification.notifCardCity')}</span>
                        <span>{formData.city} ({formData.country})</span>
                      </div>
                      {formData.formattedAddress && (
                        <div>
                          <span className="font-black text-slate-900 dark:text-white">{t('orgVerification.notifCardGeo')}</span>
                          <span>{formData.formattedAddress}</span>
                        </div>
                      )}
                      <div>
                        <span className="font-black text-slate-900 dark:text-white">{t('orgVerification.notifCardDate')}</span>
                        <span>{new Date().toLocaleDateString(dateLocale)}</span>
                      </div>
                      <div>
                        <span className="font-black text-slate-900 dark:text-white">{t('orgVerification.notifCardStatus')}</span>
                        <span className="font-bold text-amber-700 dark:text-amber-400">{t('orgVerification.notifCardPending')}</span>
                      </div>
                    </div>

                    <div className="text-xs sm:text-sm font-bold text-emerald-950 dark:text-emerald-200">
                      {t('orgVerification.notifCardAction')}
                    </div>

                    <div className="pt-1 flex flex-col sm:flex-row items-center gap-2.5">
                      <button
                        type="button"
                        onClick={handleOpenWhatsApp}
                        className="w-full sm:flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-[#25D366] hover:bg-[#20BD5A] text-white text-xs sm:text-sm font-black transition-all shadow-md cursor-pointer"
                      >
                        <span>{t('orgVerification.sendAdminWhatsappBtn', { phone: settings.formattedPhone })}</span>
                        <ExternalLink size={15} />
                      </button>

                      <button
                        type="button"
                        onClick={() => setActiveTab('status')}
                        className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-3 rounded-2xl bg-emerald-200/80 hover:bg-emerald-300/80 text-emerald-950 text-xs sm:text-sm font-black transition-all cursor-pointer"
                      >
                        <Clock size={15} />
                        <span>{t('orgVerification.trackDossierBtn')}</span>
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSubmitForm} className="space-y-4">
                  {submitError && (
                    <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 text-xs">
                      {submitError}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        {t('orgVerification.formOrgNameLabel')}
                      </label>
                      <div className="relative">
                        <Building2 className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" />
                        <input
                          type="text"
                          required
                          value={formData.organizationName}
                          onChange={(e) => setFormData({ ...formData, organizationName: e.target.value })}
                          placeholder={t('orgVerification.formOrgNamePlaceholder')}
                          className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1457D9]"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        {t('orgVerification.formRepNameLabel')}
                      </label>
                      <div className="relative">
                        <User className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" />
                        <input
                          type="text"
                          required
                          value={formData.representativeName}
                          onChange={(e) => setFormData({ ...formData, representativeName: e.target.value })}
                          placeholder={t('orgVerification.formRepNamePlaceholder')}
                          className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1457D9]"
                        />
                      </div>
                    </div>
                  </div>

                  {/* MAPBOX SECRET API GEOLOCATION BLOCK */}
                  <div className="p-3.5 rounded-2xl bg-blue-50/70 dark:bg-slate-800/70 border border-blue-200/80 dark:border-slate-700 space-y-2.5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <span className="text-xs font-extrabold text-[#0B1F4D] dark:text-white flex items-center gap-1.5">
                          <MapPin className="w-4 h-4 text-[#1457D9]" />
                          <span>{t('orgVerification.mapboxTitle')}</span>
                        </span>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {t('orgVerification.mapboxSubtitle')}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleGeolocateWithMapbox}
                        disabled={locatingGps}
                        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1457D9] hover:bg-[#0E46B4] text-white text-xs font-bold shadow-2xs transition-colors cursor-pointer shrink-0 disabled:opacity-50"
                      >
                        {locatingGps ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span>{t('orgVerification.mapboxLocating')}</span>
                          </>
                        ) : (
                          <>
                            <MapPin className="w-3.5 h-3.5" />
                            <span>{t('orgVerification.mapboxLocateBtn')}</span>
                          </>
                        )}
                      </button>
                    </div>

                    <div className="relative">
                      <input
                        type="text"
                        value={addressQuery}
                        onChange={(e) => handleSearchMapboxAddress(e.target.value)}
                        placeholder={t('orgVerification.mapboxSearchPlaceholder')}
                        className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1457D9]"
                      />
                      {searchingAddress && (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600 absolute right-3 top-2.5" />
                      )}
                      {addressSuggestions.length > 0 && (
                        <div className="absolute z-20 left-0 right-0 mt-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-lg max-h-44 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                          {addressSuggestions.map((item) => (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => {
                                setFormData((prev) => ({
                                  ...prev,
                                  city: item.city || prev.city,
                                  country: item.country || prev.country,
                                  formattedAddress: item.formattedAddress || item.placeName,
                                  latitude: item.latitude,
                                  longitude: item.longitude,
                                  geolocationProvider: item.provider || 'mapbox_secret_api',
                                }));
                                setAddressQuery(item.formattedAddress || item.placeName);
                                setAddressSuggestions([]);
                                setGeoStatusMessage(t('orgVerification.geoSelected', { address: item.formattedAddress || item.placeName }));
                              }}
                              className="w-full text-left px-3 py-2 text-xs hover:bg-blue-50 dark:hover:bg-slate-800 flex items-start gap-2 cursor-pointer"
                            >
                              <MapPin className="w-3.5 h-3.5 text-[#1457D9] shrink-0 mt-0.5" />
                              <div>
                                <div className="font-bold text-slate-900 dark:text-white">{item.placeName}</div>
                                <div className="text-[10px] text-slate-500">
                                  {item.city}, {item.country}
                                  {item.latitude != null && item.longitude != null
                                    ? ` • GPS : ${ Number(item.latitude).toFixed(4)}, ${Number(item.longitude).toFixed(4)}`
                                    : ''}
                                </div>
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    {(geoStatusMessage || formData.formattedAddress) && (
                      <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                        <CheckCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {geoStatusMessage || t('orgVerification.mapboxCertifiedAddress', { address: formData.formattedAddress })}
                          {formData.latitude != null && formData.longitude != null && (
                            <span className="ml-1 font-mono text-[10px] text-slate-500">
                              [{formData.latitude.toFixed(5)}, {formData.longitude.toFixed(5)}]
                            </span>
                          )}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        {t('orgVerification.formCityLabel')}
                      </label>
                      <div className="relative">
                        <MapPin className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" />
                        <input
                          type="text"
                          required
                          value={formData.city}
                          onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                          placeholder={t('orgVerification.formCityPlaceholder')}
                          className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1457D9]"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        {t('orgVerification.formCountryLabel')}
                      </label>
                      <input
                        type="text"
                        value={formData.country}
                        onChange={(e) => setFormData({ ...formData, country: e.target.value })}
                        className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1457D9]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        {t('orgVerification.formEmailLabel')}
                      </label>
                      <div className="relative">
                        <Mail className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" />
                        <input
                          type="email"
                          required
                          value={formData.email}
                          onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                          placeholder="contact@exemple-benin.bj"
                          className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1457D9]"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        {t('orgVerification.formPhoneLabel')}
                      </label>
                      <div className="relative">
                        <Phone className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" />
                        <input
                          type="tel"
                          required
                          value={formData.phone}
                          onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                          placeholder="+229 01 66 33 65 46"
                          className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1457D9]"
                        />
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      {t('orgVerification.formIfuLabel')}
                    </label>
                    <input
                      type="text"
                      value={formData.ifuRcmNumber}
                      onChange={(e) => setFormData({ ...formData, ifuRcmNumber: e.target.value })}
                      placeholder={t('orgVerification.formIfuPlaceholder')}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1457D9]"
                    />
                  </div>

                  {/* PIÈCES JOINTES DE VÉRIFICATION CONFIGURÉES PAR L'ADMINISTRATEUR */}
                  <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <span className="text-xs font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                          <Paperclip className="w-4 h-4 text-[#1457D9]" />
                          <span>{t('orgVerification.attachmentsTitle')}</span>
                        </span>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {t('orgVerification.attachmentsSubtitle')}
                        </p>
                      </div>
                      <span className="px-2.5 py-0.5 rounded-full bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300 text-[10px] font-extrabold">
                        {t('orgVerification.attachmentsCount', { count: formData.verificationAttachments.length })}
                      </span>
                    </div>

                    <div className="space-y-2.5">
                      {requiredDocsConfig.map((reqDoc) => {
                        const attached = formData.verificationAttachments.find(
                          (a) => a.requirementId === reqDoc.id
                        );
                        const docName = getLocalizedDocName(reqDoc);
                        const docDesc = getLocalizedDocDesc(reqDoc);
                        return (
                          <div
                            key={reqDoc.id}
                            className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 transition-all ${
                              attached
                                ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-800'
                                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-xs font-bold text-slate-900 dark:text-white">
                                  {docName}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded text-[10px] font-extrabold ${
                                    reqDoc.required
                                      ? 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300'
                                      : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                                  }`}
                                >
                                  {reqDoc.required ? t('orgVerification.requiredBadge') : t('orgVerification.optionalBadge')}
                                </span>
                              </div>
                              {docDesc && (
                                <p className="text-[11px] text-slate-500 mt-0.5">{docDesc}</p>
                              )}
                              {attached && (
                                <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                                  <CheckCircle className="w-3.5 h-3.5 shrink-0" />
                                  <span className="truncate max-w-[220px]">{attached.fileName}</span>
                                  <span className="text-[10px] text-slate-400 font-normal">
                                    ({t('orgVerification.kbUnit', { size: (attached.fileSize / 1024).toFixed(0) })})
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveAttachment(attached.id)}
                                    className="text-rose-600 hover:underline text-[10px] font-bold cursor-pointer ml-1"
                                  >
                                    {t('orgVerification.removeBtn')}
                                  </button>
                                </div>
                              )}
                            </div>

                            <label className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#1457D9] hover:bg-[#0E46B4] text-white text-xs font-bold cursor-pointer shrink-0 shadow-2xs">
                              <Upload className="w-3.5 h-3.5" />
                              <span>{attached ? t('orgVerification.replaceBtn') : t('orgVerification.attachDocBtn')}</span>
                              <input
                                type="file"
                                accept=".pdf,.jpg,.jpeg,.png,.doc,.docx"
                                className="hidden"
                                onChange={(e) => handleAttachFileForRequirement(reqDoc, e)}
                              />
                            </label>
                          </div>
                        );
                      })}
                    </div>

                    {/* Additional custom attachments uploaded by the user */}
                    {formData.verificationAttachments.filter((a) => !a.requirementId).length > 0 && (
                      <div className="pt-2 border-t border-slate-200 dark:border-slate-700 space-y-1.5">
                        <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                          {t('orgVerification.otherAttachmentsLabel')}
                        </div>
                        {formData.verificationAttachments
                          .filter((a) => !a.requirementId)
                          .map((att) => (
                            <div
                              key={att.id}
                              className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2 text-xs"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <FileText className="w-4 h-4 text-blue-600 shrink-0" />
                                <div className="truncate">
                                  <span className="font-bold text-slate-800 dark:text-slate-200">{att.label}</span>
                                  <span className="text-slate-400 text-[11px] ml-1.5">({att.fileName})</span>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleRemoveAttachment(att.id)}
                                className="text-rose-600 hover:bg-rose-50 p-1 rounded-lg cursor-pointer"
                                title={t('orgVerification.deleteAttachmentTitle')}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))}
                      </div>
                    )}

                    {/* Add an extra document */}
                    <div className="pt-2 border-t border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                      <input
                        type="text"
                        value={customAttachmentLabel}
                        onChange={(e) => setCustomAttachmentLabel(e.target.value)}
                        placeholder={t('orgVerification.customAttachmentPlaceholder')}
                        className="flex-1 px-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                      />
                      <label className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold cursor-pointer shrink-0">
                        <Plus className="w-3.5 h-3.5" />
                        <span>{t('orgVerification.addOtherDocBtn')}</span>
                        <input
                          type="file"
                          accept=".pdf,.jpg,.jpeg,.png,.doc,.docx"
                          className="hidden"
                          onChange={handleAttachAdditionalFile}
                        />
                      </label>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        {t('orgVerification.sectorLabel')}
                      </label>
                      <select
                        value={formData.sector}
                        onChange={(e) => setFormData({ ...formData, sector: e.target.value })}
                        className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1457D9]"
                      >
                        <option value="Technologies & Digital">{t('orgVerification.sectorTech')}</option>
                        <option value="Banque, Finance & Assurance">{t('orgVerification.sectorFinance')}</option>
                        <option value="Marketing & Communication">{t('orgVerification.sectorMarketing')}</option>
                        <option value="Santé & Social">{t('orgVerification.sectorHealth')}</option>
                        <option value="Éducation & Formation">{t('orgVerification.sectorEducation')}</option>
                        <option value="BTP & Immobilier">{t('orgVerification.sectorConstruction')}</option>
                        <option value="Commerce & Distribution">{t('orgVerification.sectorCommerce')}</option>
                        <option value="Autre">{t('orgVerification.sectorOther')}</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        {t('orgVerification.websiteLabel')}
                      </label>
                      <div className="relative">
                        <Globe className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" />
                        <input
                          type="url"
                          value={formData.website}
                          onChange={(e) => setFormData({ ...formData, website: e.target.value })}
                          placeholder="https://exemple.bj"
                          className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1457D9]"
                        />
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      {t('orgVerification.needsLabel')}
                    </label>
                    <textarea
                      rows={3}
                      value={formData.description}
                      onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                      placeholder={t('orgVerification.needsPlaceholder')}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1457D9] resize-none"
                    />
                  </div>

                  <div className="pt-2 flex items-center justify-end">
                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[#1457D9] hover:bg-[#0E46B4] text-white text-xs sm:text-sm font-bold shadow-md transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {submitting ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>{t('orgVerification.submittingBtn')}</span>
                        </>
                      ) : (
                        <>
                          <Send className="w-4 h-4" />
                          <span>{t('orgVerification.submitFormBtn')}</span>
                        </>
                      )}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {/* TAB 4: COLLABORATEURS AUTORISÉS DE L'ORGANISATION */}
          {activeTab === 'collaborators' && canManageCollaborators && (
            <div className="space-y-5">
              <div className="p-4 rounded-2xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 space-y-1">
                <h4 className="text-xs sm:text-sm font-black text-slate-900 dark:text-white">
                  {t('orgVerification.collabsHeading', { org: org?.name })}
                </h4>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {t('orgVerification.collabsIntro')}
                </p>
              </div>

              {collabError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
                  {collabError}
                </div>
              )}
              {collabSuccess && (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold">
                  {collabSuccess}
                </div>
              )}

              <form onSubmit={handleAddCollaborator} className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="email"
                  required
                  value={newCollabEmail}
                  onChange={(e) => setNewCollabEmail(e.target.value)}
                  placeholder={t('orgVerification.collabEmailPlaceholder')}
                  className="flex-1 px-3.5 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
                <select
                  value={newCollabRole}
                  onChange={(e) => setNewCollabRole(e.target.value as CollaboratorRole)}
                  className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-semibold"
                >
                  <option value="publisher">{t('orgVerification.rolePublisherOption')}</option>
                  <option value="admin">{t('orgVerification.roleAdminOption')}</option>
                  <option value="viewer">{t('orgVerification.roleViewerOption')}</option>
                </select>
                <button
                  type="submit"
                  disabled={collabLoading}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#1457D9] hover:bg-[#0E46B4] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  <Plus className="w-4 h-4" />
                  <span>{t('orgVerification.addBtn')}</span>
                </button>
              </form>

              <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                {(access?.members || []).map((m) => (
                  <div
                    key={m.id}
                    className="px-4 py-3 bg-white dark:bg-slate-900 flex items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <div className="font-bold text-slate-900 dark:text-white">{m.memberEmail}</div>
                      <div className="text-[11px] text-slate-500">
                        {t('orgVerification.roleLabel', {
                          role:
                            m.memberRole === 'owner'
                              ? t('orgVerification.roleOwner')
                              : m.memberRole === 'admin'
                              ? t('orgVerification.roleAdmin')
                              : m.memberRole === 'publisher'
                              ? t('orgVerification.rolePublisher')
                              : t('orgVerification.roleViewer'),
                        })}
                      </div>
                    </div>
                    {m.memberRole !== 'owner' && (
                      <button
                        type="button"
                        onClick={() => handleRemoveCollaborator(m.id)}
                        disabled={collabLoading}
                        className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                        title={t('orgVerification.revokeCollabTitle')}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="bg-slate-50 dark:bg-slate-900/80 border-t border-slate-200 dark:border-slate-800 px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-500" />
            <span>{t('orgVerification.footerSupport')}</span>
          </div>
          <div className="flex items-center gap-3">
            {vStatus === 'approved' && onNavigatePublish && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onNavigatePublish();
                }}
                className="font-bold text-[#1457D9] dark:text-blue-400 hover:underline cursor-pointer"
              >
                {t('orgVerification.footerVerifiedCta')}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-lg bg-slate-200/80 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold transition-colors cursor-pointer"
            >
              {t('orgVerification.close')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

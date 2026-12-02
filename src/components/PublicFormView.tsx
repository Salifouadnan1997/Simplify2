import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Upload,
  FileText,
  Trash2,
  AlertCircle,
  Save,
  RotateCcw,
  Copy,
  Check,
  Building2,
  Calendar,
  MapPin,
  Mail,
  Phone,
  ShieldCheck,
  Loader2,
  Eye,
  Sparkles,
  Briefcase,
} from 'lucide-react';
import type { FormConfiguration } from '../data/formTemplatesCatalog';

export interface PublicFormPayload {
  id: string;
  publicToken: string;
  slug: string;
  title: string;
  description: string;
  organizationName: string;
  organizationLogo?: string;
  configuration: FormConfiguration;
  customizationValues: Record<string, any>;
  status: string;
  startsAt?: string | null;
  closesAt?: string | null;
  maxSubmissions?: number | null;
  isOpen: boolean;
  closedReason?: string | null;
}

interface AttachedFileItem {
  fieldId: string;
  fieldLabel: string;
  originalFilename: string;
  mimeType: string;
  fileSize: number;
  fileData: string;
}

interface PublicFormViewProps {
  publicToken?: string;
  previewForm?: PublicFormPayload;
  onExitPreview?: () => void;
  onPublishFromPreview?: () => void;
}

export const PublicFormView: React.FC<PublicFormViewProps> = ({
  publicToken,
  previewForm,
  onExitPreview,
  onPublishFromPreview,
}) => {
  const { t, i18n } = useTranslation();
  const dateLocale = i18n.language === 'en' ? 'en-US' : i18n.language === 'es' ? 'es-ES' : i18n.language === 'pt' ? 'pt-BR' : i18n.language === 'ar' ? 'ar-SA' : 'fr-FR';
  const isPreview = Boolean(previewForm);
  const [form, setForm] = useState<PublicFormPayload | null>(previewForm || null);
  const [loading, setLoading] = useState<boolean>(!previewForm);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [currentStep, setCurrentStep] = useState<number>(0);
  const [answers, setAnswers] = useState<Record<string, any>>({});
  const [attachedFiles, setAttachedFiles] = useState<AttachedFileItem[]>([]);
  const [uploadingFieldId, setUploadingFieldId] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [consentAccepted, setConsentAccepted] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  // Draft save / resume state
  const [resumeToken, setResumeToken] = useState<string>('');
  const [resumeInputToken, setResumeInputToken] = useState<string>('');
  const [showResumeBox, setShowResumeBox] = useState<boolean>(false);
  const [draftStatusMsg, setDraftStatusMsg] = useState<string | null>(null);
  const [isSavingDraft, setIsSavingDraft] = useState<boolean>(false);
  const [copiedRef, setCopiedRef] = useState<boolean>(false);

  // Submission success state
  const [submittedResult, setSubmittedResult] = useState<{
    referenceNumber: string;
    operationTitle: string;
    organizationName: string;
    submittedAt: string;
    confirmationMessage: string;
  } | null>(null);

  useEffect(() => {
    if (previewForm) {
      setForm(previewForm);
      setLoading(false);
      return;
    }
    if (!publicToken) return;

    let cancelled = false;
    setLoading(true);
    fetch(`/api/public/forms/${encodeURIComponent(publicToken)}`)
      .then(async res => {
        const data = await res.json();
        if (!res.ok || !data.success) {
          throw new Error(data.error || t('publicForm.loadErrorDefault'));
        }
        if (!cancelled) {
          setForm(data.form);
          // Check if candidate has a local saved draft on this phone
          try {
            const localDraftRaw = localStorage.getItem(`simplify_form_draft_${publicToken}`);
            if (localDraftRaw) {
              const parsed = JSON.parse(localDraftRaw);
              if (parsed.answers && typeof parsed.answers === 'object') {
                setAnswers(parsed.answers);
              }
              if (parsed.resumeToken) {
                setResumeToken(parsed.resumeToken);
              }
            }
          } catch {}
        }
      })
      .catch(err => {
        if (!cancelled) {
          setLoadError(err.message || t('publicForm.networkLoadError'));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [publicToken, previewForm]);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6">
        <Loader2 className="w-10 h-10 text-blue-600 animate-spin mb-3" />
        <p className="text-sm font-semibold text-slate-600">{t('publicForm.loadingText')}</p>
      </div>
    );
  }

  if (loadError || !form) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 shadow-sm p-6 text-center">
          <div className="w-12 h-12 rounded-full bg-red-50 text-red-600 flex items-center justify-center mx-auto mb-4">
            <AlertCircle size={24} />
          </div>
          <h2 className="text-lg font-bold text-slate-900 mb-2">{t('publicForm.unavailableTitle')}</h2>
          <p className="text-sm text-slate-600 mb-6">{loadError || t('publicForm.unavailableDefault')}</p>
          <a
            href="/"
            className="inline-flex items-center justify-center px-5 py-2.5 rounded-xl bg-blue-600 text-white text-xs font-bold uppercase tracking-wider hover:bg-blue-700 transition-all"
          >
            {t('publicForm.backHome')}
          </a>
        </div>
      </div>
    );
  }

  const sections = form.configuration?.sections || [];
  const documents = form.configuration?.documents || [];
  const hasDocumentsStep = documents.length > 0;

  // Steps: [0..sections.length-1] = Sections, [sections.length if hasDocumentsStep] = Documents, [last] = Verification & Submit
  const totalSteps = sections.length + (hasDocumentsStep ? 1 : 0) + 1;
  const documentsStepIndex = hasDocumentsStep ? sections.length : -1;
  const reviewStepIndex = totalSteps - 1;

  const formatFileSize = (bytes: number) => {
    if (bytes < 1024) return t('publicForm.sizeBytes', { value: bytes });
    if (bytes < 1024 * 1024) return t('publicForm.sizeKb', { value: (bytes / 1024).toFixed(1) });
    return t('publicForm.sizeMb', { value: (bytes / (1024 * 1024)).toFixed(2) });
  };

  const validateCurrentStep = (): boolean => {
    setGlobalError(null);
    const errors: Record<string, string> = {};

    if (currentStep < sections.length) {
      const sec = sections[currentStep];
      for (const field of sec.fields) {
        const val = answers[field.id];
        if (field.required && (val === undefined || val === null || String(val).trim() === '')) {
          errors[field.id] = t('publicForm.errFieldRequired', { label: field.label });
        } else if (val && field.type === 'email') {
          const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
          if (!emailRegex.test(String(val).trim())) {
            errors[field.id] = t('publicForm.errInvalidEmail');
          }
        }
      }
    } else if (currentStep === documentsStepIndex) {
      for (const docReq of documents) {
        const count = attachedFiles.filter(f => f.fieldId === docReq.id).length;
        if (docReq.required && count === 0) {
          errors[docReq.id] = t('publicForm.errDocRequired', { name: docReq.name });
        }
      }
    }

    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      setGlobalError(t('publicForm.errFixFields'));
      return false;
    }
    return true;
  };

  const handleNextStep = () => {
    if (!validateCurrentStep()) return;
    setCurrentStep(prev => Math.min(totalSteps - 1, prev + 1));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handlePrevStep = () => {
    setFieldErrors({});
    setGlobalError(null);
    setCurrentStep(prev => Math.max(0, prev - 1));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleFileSelect = async (
    docReq: FormConfiguration['documents'][0],
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;

    const file = fileList[0];
    e.target.value = '';

    const ext = (file.name.split('.').pop() || '').toLowerCase();
    const allowed = (docReq.allowedFormats || ['pdf', 'jpg', 'jpeg', 'png', 'doc', 'docx']).map(f =>
      f.toLowerCase()
    );

    if (!allowed.includes(ext)) {
      setFieldErrors(prev => ({
        ...prev,
        [docReq.id]: t('publicForm.errFormatNotAllowed', { ext, formats: allowed.join(', ').toUpperCase() }),
      }));
      return;
    }

    const maxBytes = (docReq.maxSizeMb || 10) * 1024 * 1024;
    if (file.size > maxBytes) {
      setFieldErrors(prev => ({
        ...prev,
        [docReq.id]: t('publicForm.errFileTooLarge', { max: docReq.maxSizeMb || 10 }),
      }));
      return;
    }

    setUploadingFieldId(docReq.id);
    try {
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error(t('publicForm.errFileRead')));
        reader.readAsDataURL(file);
      });

      setAttachedFiles(prev => {
        const existingForDoc = prev.filter(f => f.fieldId === docReq.id);
        const others = prev.filter(f => f.fieldId !== docReq.id);
        const newItem: AttachedFileItem = {
          fieldId: docReq.id,
          fieldLabel: docReq.name,
          originalFilename: file.name,
          mimeType: file.type || 'application/octet-stream',
          fileSize: file.size,
          fileData: base64Data,
        };
        if ((docReq.maxFiles || 1) <= 1) {
          return [...others, newItem];
        }
        return [...others, ...existingForDoc.slice(0, (docReq.maxFiles || 1) - 1), newItem];
      });

      setFieldErrors(prev => {
        const copy = { ...prev };
        delete copy[docReq.id];
        return copy;
      });
    } catch (err: any) {
      setFieldErrors(prev => ({
        ...prev,
        [docReq.id]: err?.message || t('publicForm.errFileLoad'),
      }));
    } finally {
      setUploadingFieldId(null);
    }
  };

  const handleRemoveFile = (fieldId: string, filename: string) => {
    setAttachedFiles(prev =>
      prev.filter(f => !(f.fieldId === fieldId && f.originalFilename === filename))
    );
  };

  const handleSaveTemporaryDraft = async () => {
    if (isPreview) {
      setDraftStatusMsg(t('publicForm.previewDraftNotice'));
      return;
    }
    const token = form.publicToken || publicToken;
    if (!token) return;

    setIsSavingDraft(true);
    setDraftStatusMsg(null);
    try {
      const res = await fetch(`/api/public/forms/${encodeURIComponent(token)}/draft`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          answers,
          currentStep,
          resumeToken: resumeToken || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || t('publicForm.draftSaveError'));
      }
      setResumeToken(data.resumeToken);
      try {
        localStorage.setItem(
          `simplify_form_draft_${token}`,
          JSON.stringify({ answers, resumeToken: data.resumeToken, savedAt: new Date().toISOString() })
        );
      } catch {}
      setDraftStatusMsg(t('publicForm.draftSavedCode', { code: data.resumeToken }));
    } catch (e: any) {
      setDraftStatusMsg(e.message || t('publicForm.draftSaveTempError'));
    } finally {
      setIsSavingDraft(false);
    }
  };

  const handleLoadTemporaryDraft = async () => {
    const token = form.publicToken || publicToken;
    if (!token || !resumeInputToken.trim()) return;

    setIsSavingDraft(true);
    setDraftStatusMsg(null);
    try {
      const res = await fetch(`/api/public/forms/${encodeURIComponent(token)}/draft/load`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ resumeToken: resumeInputToken.trim() }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || t('publicForm.draftNotFound'));
      }
      setAnswers(data.answers || {});
      setCurrentStep(Math.min(totalSteps - 1, Number(data.currentStep) || 0));
      setResumeToken(resumeInputToken.trim());
      setShowResumeBox(false);
      setDraftStatusMsg(t('publicForm.draftRestored'));
    } catch (e: any) {
      setDraftStatusMsg(e.message || t('publicForm.draftLoadError'));
    } finally {
      setIsSavingDraft(false);
    }
  };

  const handleSubmitDossier = async () => {
    if (isPreview) {
      setGlobalError(t('publicForm.previewSubmitError'));
      return;
    }
    if (!consentAccepted) {
      setGlobalError(t('publicForm.consentRequiredError'));
      return;
    }

    const token = form.publicToken || publicToken;
    if (!token) return;

    setIsSubmitting(true);
    setGlobalError(null);
    try {
      const res = await fetch(`/api/public/forms/${encodeURIComponent(token)}/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          answers,
          files: attachedFiles,
          consentAccepted: true,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || t('publicForm.submitError'));
      }
      try {
        localStorage.removeItem(`simplify_form_draft_${token}`);
      } catch {}
      setSubmittedResult(data.submission);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e: any) {
      setGlobalError(e.message || t('publicForm.submitGenericError'));
    } finally {
      setIsSubmitting(false);
    }
  };

  // Confirmation Screen after submission
  if (submittedResult) {
    const formattedDate = new Date(submittedResult.submittedAt).toLocaleDateString(dateLocale, {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
    return (
      <div className="min-h-screen bg-slate-50 py-8 px-4 sm:px-6 flex items-center justify-center">
        <div className="max-w-xl w-full bg-white rounded-2xl border border-slate-200 shadow-lg p-6 sm:p-8 text-center">
          <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto mb-5">
            <CheckCircle2 size={34} />
          </div>
          <span className="inline-block px-3 py-1 rounded-md bg-emerald-50 text-emerald-700 text-xs font-bold uppercase tracking-wider mb-2">
            {t('publicForm.submittedBadge')}
          </span>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 mb-2">
            {submittedResult.operationTitle}
          </h1>
          <p className="text-xs font-semibold text-slate-500 mb-5">
            {t('publicForm.submittedOn', { org: submittedResult.organizationName, date: formattedDate })}
          </p>

          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 mb-6 text-left">
            <p className="text-sm text-slate-700 leading-relaxed">
              {submittedResult.confirmationMessage}
            </p>
          </div>

          <div className="bg-blue-50/80 border border-blue-200 rounded-xl p-4 mb-6">
            <div className="text-[11px] font-bold uppercase tracking-wider text-blue-700 mb-1">
              {t('publicForm.refNumberLabel')}
            </div>
            <div className="flex items-center justify-center gap-3">
              <span className="text-lg sm:text-xl font-mono font-extrabold text-slate-900 tracking-wider">
                {submittedResult.referenceNumber}
              </span>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(submittedResult.referenceNumber);
                  setCopiedRef(true);
                  setTimeout(() => setCopiedRef(false), 2000);
                }}
                className="btn-compact px-2.5 py-1.5 rounded-lg bg-white border border-blue-200 text-blue-700 text-xs font-bold flex items-center gap-1 hover:bg-blue-100"
              >
                {copiedRef ? <Check size={13} /> : <Copy size={13} />}
                <span>{copiedRef ? t('publicForm.copied') : t('publicForm.copy')}</span>
              </button>
            </div>
            <p className="text-[11px] text-slate-500 mt-2">
              {t('publicForm.keepRefHint', { org: submittedResult.organizationName })}
            </p>
          </div>
        </div>
      </div>
    );
  }

  const cust = form.customizationValues || {};
  const bannerSrc = cust.bannerImage || form.configuration?.bannerImage || '';
  const isSvgBanner = bannerSrc.startsWith('data:image/svg+xml');

  // Parse available positions defined by the company
  const rawPositions = String(cust.availablePositions || '').trim();
  const availablePositionsList: string[] = rawPositions
    ? rawPositions
        .split(/[,;\n]+/)
        .map(s => s.trim())
        .filter(Boolean)
    : cust.jobTitle
    ? [String(cust.jobTitle).trim()]
    : [];

  const hasExplicitPositionField = sections.some(s =>
    s.fields.some(f => f.id === 'poste_souhaite' || f.id === 'poste_concerne')
  );

  return (
    <div className="min-h-screen bg-slate-100/80 dark:bg-slate-900 py-4 sm:py-8 px-3 sm:px-6 overflow-y-auto">
      <div className="max-w-3xl mx-auto">
        {/* Preview Banner if company is previewing before publishing */}
        {isPreview && (
          <div className="mb-4 bg-slate-900 text-white rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 shadow-md border border-slate-800">
            <div className="flex items-start sm:items-center gap-3">
              <Eye size={20} className="text-blue-400 shrink-0 mt-0.5 sm:mt-0" />
              <div>
                <div className="text-xs font-extrabold uppercase tracking-wider text-white">
                  {t('publicForm.previewBannerTitle')}
                </div>
                <div className="text-[11px] sm:text-xs text-slate-300 mt-0.5 leading-relaxed">
                  {t('publicForm.previewBannerDesc')}
                </div>
              </div>
            </div>
            <div className="grid grid-cols-2 sm:flex items-stretch sm:items-center gap-2.5 w-full sm:w-auto shrink-0">
              {onExitPreview && (
                <button
                  type="button"
                  onClick={onExitPreview}
                  className="min-h-[42px] px-3.5 py-2 rounded-xl bg-white text-slate-900 border border-white text-xs font-extrabold hover:bg-slate-100 flex items-center justify-center text-center leading-tight shadow-xs transition-all cursor-pointer"
                >
                  {t('publicForm.editCustomizationBtn')}
                </button>
              )}
              {onPublishFromPreview && (
                <button
                  type="button"
                  onClick={onPublishFromPreview}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-blue-600 text-white border border-blue-500 text-xs font-extrabold hover:bg-blue-500 flex items-center justify-center text-center leading-tight shadow-xs transition-all cursor-pointer"
                >
                  {t('publicForm.publishNowBtn')}
                </button>
              )}
            </div>
          </div>
        )}

        {/* Organization & Operation Header Card */}
        <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-xs overflow-hidden mb-5">
          {bannerSrc && (
            <div className="w-full bg-gradient-to-r from-slate-900 via-blue-950 to-slate-900 relative overflow-hidden border-b border-slate-200 dark:border-slate-700">
              <div className="w-full h-40 sm:h-52 flex items-center justify-center overflow-hidden">
                <img
                  src={bannerSrc}
                  alt={form.title}
                  className={`w-full h-full object-center ${
                    isSvgBanner ? 'object-contain sm:object-cover' : 'object-cover'
                  }`}
                />
              </div>
              {/* Campagne Simplify sur chaque bannière */}
              <div className="bg-slate-950/90 backdrop-blur-xs border-t border-white/10 px-3.5 py-2 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-center">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
                  <Sparkles size={12} className="text-amber-400 shrink-0" />
                  <span>{t('publicForm.bannerMadeBy')}</span>
                </span>
                <span className="hidden sm:inline text-white/30">•</span>
                <span className="text-[11px] font-medium text-slate-200">
                  {t('publicForm.bannerTagline')}
                </span>
              </div>
            </div>
          )}
          <div className="p-5 sm:p-7">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-700">
              <div className="flex items-center gap-3.5">
                {form.organizationLogo ? (
                  <img
                    src={form.organizationLogo}
                    alt={form.organizationName}
                    className="w-14 h-14 rounded-xl object-contain border border-slate-200 bg-white p-1 shrink-0"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-xl bg-blue-50 dark:bg-slate-700 border border-blue-100 dark:border-slate-600 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                    <Building2 size={24} />
                  </div>
                )}
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                    {form.organizationName}
                  </div>
                  <h1 className="text-lg sm:text-2xl font-extrabold text-slate-900 dark:text-white leading-tight">
                    {form.title}
                  </h1>
                </div>
              </div>
            </div>

            {form.description && (
              <p className="mt-4 text-sm text-slate-600 dark:text-slate-300 whitespace-pre-line leading-relaxed">
                {form.description}
              </p>
            )}

            {/* Postes disponibles affichés dans l'en-tête si renseignés par l'entreprise */}
            {availablePositionsList.length > 0 && (
              <div className="mt-4 p-3.5 rounded-xl bg-indigo-50/70 dark:bg-slate-700/50 border border-indigo-100 dark:border-slate-600">
                <div className="flex items-center gap-1.5 text-xs font-extrabold text-indigo-950 dark:text-indigo-200 mb-2">
                  <Briefcase size={14} className="text-indigo-600 dark:text-indigo-400 shrink-0" />
                  <span>
                    {availablePositionsList.length > 1
                      ? t('publicForm.positionsMultipleTitle')
                      : t('publicForm.positionsSingleTitle')}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {availablePositionsList.map(pos => (
                    <span
                      key={pos}
                      className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-indigo-200 dark:border-slate-600 text-xs font-bold text-indigo-700 dark:text-indigo-300 shadow-2xs"
                    >
                      {pos}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Metadata Badges (Location, Dates, Contact) */}
            <div className="mt-4 flex flex-wrap items-center gap-2.5 text-xs text-slate-600 dark:text-slate-300">
              {cust.location && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-100 dark:bg-slate-700/70 font-medium">
                  <MapPin size={13} className="text-slate-500" />
                  <span>{cust.location}</span>
                </span>
              )}
              {form.closesAt && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 font-semibold">
                  <Calendar size={13} />
                  <span>{t('publicForm.deadlinePrefix', { date: new Date(form.closesAt).toLocaleDateString(dateLocale) })}</span>
                </span>
              )}
              {cust.contactEmail && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-100 dark:bg-slate-700/70 font-medium">
                  <Mail size={13} className="text-slate-500" />
                  <span>{cust.contactEmail}</span>
                </span>
              )}
              {cust.contactPhone && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-100 dark:bg-slate-700/70 font-medium">
                  <Phone size={13} className="text-slate-500" />
                  <span>{cust.contactPhone}</span>
                </span>
              )}
            </div>

            {cust.instructions && (
              <div className="mt-4 p-3.5 rounded-xl bg-blue-50/70 dark:bg-slate-700/50 border border-blue-100 dark:border-slate-600 text-xs text-slate-700 dark:text-slate-200">
                <strong className="font-bold text-slate-900 dark:text-white">{t('publicForm.instructionsLabel')}</strong>
                {cust.instructions}
              </div>
            )}

            {/* Resume Draft Box */}
            {showResumeBox && (
              <div className="mt-4 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <input
                  type="text"
                  value={resumeInputToken}
                  onChange={e => setResumeInputToken(e.target.value)}
                  placeholder={t('publicForm.resumePlaceholder')}
                  className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono"
                />
                <button
                  type="button"
                  onClick={handleLoadTemporaryDraft}
                  disabled={isSavingDraft}
                  className="px-4 py-2 min-h-[36px] rounded-lg bg-blue-600 text-white text-xs font-bold"
                >
                  {t('publicForm.restoreDossierBtn')}
                </button>
              </div>
            )}

            {draftStatusMsg && (
              <div className="mt-3 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center justify-between gap-2">
                <span>{draftStatusMsg}</span>
                {resumeToken && (
                  <button
                    type="button"
                    onClick={() => navigator.clipboard?.writeText(resumeToken)}
                    className="px-2.5 py-1 rounded bg-white border border-emerald-300 text-[11px] font-bold"
                  >
                    {t('publicForm.copyCodeBtn')}
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Closed Form State */}
        {!form.isOpen && !isPreview ? (
          <div className="bg-white dark:bg-slate-800 rounded-2xl border border-amber-200 p-6 sm:p-8 text-center shadow-xs">
            <div className="w-12 h-12 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center mx-auto mb-3">
              <AlertCircle size={24} />
            </div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white mb-2">
              {t('publicForm.closedTitle')}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {form.closedReason || t('publicForm.closedDefault')}
            </p>
          </div>
        ) : (
          /* Main Step-by-Step Form Body */
          <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-xs p-5 sm:p-7">
            {/* Step Progress Bar */}
            <div className="mb-6">
              <div className="flex items-center justify-between text-xs font-bold text-slate-600 dark:text-slate-300 mb-2">
                <span>
                  {t('publicForm.stepOf', { current: currentStep + 1, total: totalSteps })}
                  <strong className="text-slate-900 dark:text-white">
                    {currentStep < sections.length
                      ? sections[currentStep].title
                      : currentStep === documentsStepIndex
                      ? t('publicForm.stepDocsTitle')
                      : t('publicForm.stepReviewTitle')}
                  </strong>
                </span>
                <span>{Math.round(((currentStep + 1) / totalSteps) * 100)}%</span>
              </div>
              <div className="w-full h-2 bg-slate-100 dark:bg-slate-700 rounded-full overflow-hidden">
                <div
                  className="h-full bg-blue-600 transition-all duration-300 rounded-full"
                  style={{ width: `${((currentStep + 1) / totalSteps) * 100}%` }}
                />
              </div>
            </div>

            {globalError && (
              <div className="mb-5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold flex items-start gap-2.5">
                <AlertCircle size={16} className="shrink-0 mt-0.5" />
                <span>{globalError}</span>
              </div>
            )}

            {/* STEP TYPE 1: Section Fields */}
            {currentStep < sections.length && (() => {
              const sec = sections[currentStep];
              return (
                <div className="space-y-4">
                  <div className="border-b border-slate-100 dark:border-slate-700 pb-3">
                    <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                      {sec.title}
                    </h2>
                    {sec.description && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {sec.description}
                      </p>
                    )}
                  </div>

                  {/* Si l'entreprise a défini des postes disponibles mais que ce modèle n'avait pas de champ poste_souhaite, on l'affiche dès la 1ère étape */}
                  {currentStep === 0 && !hasExplicitPositionField && availablePositionsList.length > 0 && (
                    <div className="p-4 rounded-xl bg-blue-50/60 dark:bg-slate-900 border border-blue-200 dark:border-slate-700 space-y-3">
                      <label className="block text-xs font-extrabold text-slate-800 dark:text-slate-100">
                        {t('publicForm.desiredPositionLabel')}{' '}
                        <span className="text-red-500">*</span>
                      </label>
                      <div>
                        <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                          {t('publicForm.desiredPositionHint')}
                        </div>
                        <div className="flex flex-wrap gap-1.5 mb-2.5">
                          {availablePositionsList.map(pos => {
                            const isSelected = answers['poste_souhaite'] === pos;
                            return (
                              <button
                                key={pos}
                                type="button"
                                onClick={() =>
                                  setAnswers(prev => ({ ...prev, poste_souhaite: pos }))
                                }
                                className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                                  isSelected
                                    ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                                    : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-600 hover:border-blue-400'
                                }`}
                              >
                                {pos}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                      <input
                        type="text"
                        value={answers['poste_souhaite'] ?? ''}
                        onChange={e =>
                          setAnswers(prev => ({ ...prev, poste_souhaite: e.target.value }))
                        }
                        placeholder={t('publicForm.desiredPositionPlaceholder')}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white outline-none focus:border-blue-600"
                      />
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {sec.fields.map(field => {
                      const isPositionField =
                        field.id === 'poste_souhaite' ||
                        field.id === 'poste_concerne' ||
                        field.label.toLowerCase().includes('poste');
                      const isFullWidth =
                        field.type === 'textarea' ||
                        field.type === 'radio' ||
                        sec.fields.length === 1 ||
                        (isPositionField && availablePositionsList.length > 0);
                      const err = fieldErrors[field.id];
                      const val = answers[field.id] ?? '';

                      return (
                        <div
                          key={field.id}
                          className={isFullWidth ? 'sm:col-span-2' : 'col-span-1'}
                        >
                          <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                            {field.label}{' '}
                            {field.required ? (
                              <span className="text-red-500">*</span>
                            ) : (
                              <span className="text-slate-400 font-normal">{t('publicForm.optionalTag')}</span>
                            )}
                          </label>

                          {/* Si c'est un champ de poste et que l'entreprise a renseigné des postes disponibles, afficher le sélecteur rapide + saisie libre */}
                          {isPositionField && availablePositionsList.length > 0 && (
                            <div className="mb-2.5 p-3 rounded-xl bg-blue-50/60 dark:bg-slate-900/70 border border-blue-200/80 dark:border-slate-700">
                              <div className="text-[11px] font-bold text-blue-900 dark:text-blue-300 mb-1.5 flex items-center gap-1.5">
                                <Briefcase size={12} className="text-blue-600 shrink-0" />
                                <span>
                                  {t('publicForm.quickPositionHint')}
                                </span>
                              </div>
                              <div className="flex flex-wrap gap-1.5">
                                {availablePositionsList.map(pos => {
                                  const isSelected = val === pos;
                                  return (
                                    <button
                                      key={pos}
                                      type="button"
                                      onClick={() => {
                                        setAnswers(prev => ({ ...prev, [field.id]: pos }));
                                        if (err) {
                                          setFieldErrors(prev => {
                                            const c = { ...prev };
                                            delete c[field.id];
                                            return c;
                                          });
                                        }
                                      }}
                                      className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                                        isSelected
                                          ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                                          : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-600 hover:border-blue-400'
                                      }`}
                                    >
                                      {pos}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          {field.type === 'textarea' ? (
                            <textarea
                              rows={3}
                              value={val}
                              placeholder={field.placeholder || ''}
                              onChange={e => {
                                setAnswers(prev => ({ ...prev, [field.id]: e.target.value }));
                                if (err) {
                                  setFieldErrors(prev => {
                                    const c = { ...prev };
                                    delete c[field.id];
                                    return c;
                                  });
                                }
                              }}
                              className={`w-full px-3.5 py-2.5 rounded-xl border text-sm bg-white dark:bg-slate-900 text-slate-900 dark:text-white outline-none transition-all ${
                                err
                                  ? 'border-red-500 ring-1 ring-red-500'
                                  : 'border-slate-300 dark:border-slate-700 focus:border-blue-600'
                              }`}
                            />
                          ) : field.type === 'select' ? (
                            <select
                              value={val}
                              onChange={e => {
                                setAnswers(prev => ({ ...prev, [field.id]: e.target.value }));
                                if (err) {
                                  setFieldErrors(prev => {
                                    const c = { ...prev };
                                    delete c[field.id];
                                    return c;
                                  });
                                }
                              }}
                              className={`w-full px-3.5 py-2.5 rounded-xl border text-sm bg-white dark:bg-slate-900 text-slate-900 dark:text-white outline-none transition-all ${
                                err
                                  ? 'border-red-500 ring-1 ring-red-500'
                                  : 'border-slate-300 dark:border-slate-700 focus:border-blue-600'
                              }`}
                            >
                              <option value="">{t('publicForm.selectOptionPlaceholder')}</option>
                              {(field.options || []).map(opt => (
                                <option key={opt} value={opt}>
                                  {opt}
                                </option>
                              ))}
                            </select>
                          ) : field.type === 'radio' ? (
                            <div className="flex flex-wrap gap-3 pt-1">
                              {(field.options || []).map(opt => (
                                <label
                                  key={opt}
                                  className={`flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-bold cursor-pointer transition-all ${
                                    val === opt
                                      ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                                  }`}
                                >
                                  <input
                                    type="radio"
                                    name={field.id}
                                    value={opt}
                                    checked={val === opt}
                                    onChange={() =>
                                      setAnswers(prev => ({ ...prev, [field.id]: opt }))
                                    }
                                  />
                                  <span>{opt}</span>
                                </label>
                              ))}
                            </div>
                          ) : (
                            <input
                              type={field.type}
                              value={val}
                              placeholder={
                                isPositionField
                                  ? t('publicForm.positionInputPlaceholder')
                                  : field.placeholder || ''
                              }
                              onChange={e => {
                                setAnswers(prev => ({ ...prev, [field.id]: e.target.value }));
                                if (err) {
                                  setFieldErrors(prev => {
                                    const c = { ...prev };
                                    delete c[field.id];
                                    return c;
                                  });
                                }
                              }}
                              className={`w-full px-3.5 py-2.5 rounded-xl border text-sm bg-white dark:bg-slate-900 text-slate-900 dark:text-white outline-none transition-all ${
                                err
                                  ? 'border-red-500 ring-1 ring-red-500'
                                  : 'border-slate-300 dark:border-slate-700 focus:border-blue-600'
                              }`}
                            />
                          )}

                          {err && (
                            <p className="mt-1 text-[11px] font-semibold text-red-600">{err}</p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()}

            {/* STEP TYPE 2: Required & Optional Document Attachments */}
            {currentStep === documentsStepIndex && (
              <div className="space-y-4">
                <div className="border-b border-slate-100 dark:border-slate-700 pb-3">
                  <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                    {t('publicForm.docsStepHeading')}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {t('publicForm.docsStepSubheading')}
                  </p>
                </div>

                <div className="space-y-3.5">
                  {documents.map(docReq => {
                    const filesForDoc = attachedFiles.filter(f => f.fieldId === docReq.id);
                    const err = fieldErrors[docReq.id];
                    const isUploading = uploadingFieldId === docReq.id;
                    const acceptAttr = (docReq.allowedFormats || ['pdf', 'jpg', 'jpeg', 'png', 'doc', 'docx'])
                      .map(ext => `.${ext}`)
                      .join(',');

                    return (
                      <div
                        key={docReq.id}
                        className={`p-4 rounded-xl border transition-all ${
                          err
                            ? 'border-red-400 bg-red-50/30'
                            : 'border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-900/50'
                        }`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-bold text-slate-900 dark:text-white">
                                {docReq.name}
                              </span>
                              {docReq.required ? (
                                <span className="px-2 py-0.5 rounded bg-red-100 text-red-700 text-[10px] font-extrabold uppercase">
                                  {t('publicForm.requiredBadge')}
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded bg-slate-200 text-slate-600 text-[10px] font-semibold">
                                  {t('publicForm.optionalBadge')}
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-500 mt-0.5">{docReq.description}</p>
                            <p className="text-[11px] text-slate-400 mt-0.5">
                              {t('publicForm.formatsMaxMeta', {
                                formats: (docReq.allowedFormats || []).join(', ').toUpperCase(),
                                max: docReq.maxSizeMb || 10,
                              })}
                            </p>
                          </div>

                          <label className="btn-compact inline-flex items-center justify-center gap-1.5 px-3.5 py-2 h-9 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-xs font-bold text-slate-800 dark:text-slate-100 cursor-pointer hover:bg-slate-100 shrink-0">
                            {isUploading ? (
                              <Loader2 size={14} className="animate-spin text-blue-600" />
                            ) : (
                              <Upload size={14} className="text-blue-600" />
                            )}
                            <span>
                              {filesForDoc.length > 0 ? t('publicForm.replaceOrAddBtn') : t('publicForm.chooseFileBtn')}
                            </span>
                            <input
                              type="file"
                              accept={acceptAttr}
                              className="hidden"
                              onChange={e => handleFileSelect(docReq, e)}
                            />
                          </label>
                        </div>

                        {filesForDoc.length > 0 && (
                          <div className="mt-2 space-y-1.5">
                            {filesForDoc.map(f => (
                              <div
                                key={f.originalFilename}
                                className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white dark:bg-slate-800 border border-emerald-200 dark:border-emerald-800 text-xs"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <FileText size={14} className="text-emerald-600 shrink-0" />
                                  <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                                    {f.originalFilename}
                                  </span>
                                  <span className="text-[11px] text-slate-400 shrink-0">
                                    ({formatFileSize(f.fileSize)})
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveFile(docReq.id, f.originalFilename)}
                                  className="btn-compact p-1 text-red-500 hover:bg-red-50 rounded"
                                  title={t('publicForm.removeFileTitle')}
                                >
                                  <Trash2 size={13} />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}

                        {err && (
                          <p className="mt-1.5 text-[11px] font-semibold text-red-600">{err}</p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* STEP TYPE 3: Final Review & Consent before Submission */}
            {currentStep === reviewStepIndex && (
              <div className="space-y-5">
                <div className="border-b border-slate-100 dark:border-slate-700 pb-3">
                  <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                    {t('publicForm.reviewStepHeading')}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {t('publicForm.reviewStepSubheading')}
                  </p>
                </div>

                <div className="space-y-4">
                  {!hasExplicitPositionField && availablePositionsList.length > 0 && answers['poste_souhaite'] && (
                    <div className="p-4 rounded-xl bg-blue-50/70 dark:bg-slate-900/60 border border-blue-200 dark:border-slate-700">
                      <div className="flex items-center justify-between mb-1">
                        <h3 className="text-xs font-extrabold uppercase tracking-wider text-blue-800 dark:text-blue-300">
                          {t('publicForm.reviewDesiredPosition')}
                        </h3>
                        <button
                          type="button"
                          onClick={() => setCurrentStep(0)}
                          className="px-2 py-1 rounded text-[11px] font-bold text-blue-600"
                        >
                          {t('publicForm.editBtn')}
                        </button>
                      </div>
                      <p className="text-xs font-bold text-slate-900 dark:text-white">
                        {answers['poste_souhaite']}
                      </p>
                    </div>
                  )}

                  {sections.map((sec, sIdx) => (
                    <div
                      key={sec.id}
                      className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700"
                    >
                      <div className="flex items-center justify-between mb-2.5">
                        <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                          {sec.title}
                        </h3>
                        <button
                          type="button"
                          onClick={() => setCurrentStep(sIdx)}
                          className="btn-compact px-2 py-1 rounded text-[11px] font-bold text-blue-600"
                        >
                          {t('publicForm.editBtn')}
                        </button>
                      </div>
                      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2 text-xs">
                        {sec.fields.map(f => (
                          <div key={f.id}>
                            <dt className="text-slate-400 font-medium">{f.label} :</dt>
                            <dd className="font-semibold text-slate-800 dark:text-slate-100 break-words">
                              {answers[f.id] || '—'}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                  ))}

                  {hasDocumentsStep && (
                    <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700">
                      <div className="flex items-center justify-between mb-2.5">
                        <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                          {t('publicForm.attachedDocsCount', { count: attachedFiles.length })}
                        </h3>
                        <button
                          type="button"
                          onClick={() => setCurrentStep(documentsStepIndex)}
                          className="btn-compact px-2 py-1 rounded text-[11px] font-bold text-blue-600"
                        >
                          {t('publicForm.editBtn')}
                        </button>
                      </div>
                      {attachedFiles.length === 0 ? (
                        <p className="text-xs text-slate-400 italic">{t('publicForm.noAttachedDocs')}</p>
                      ) : (
                        <ul className="space-y-1 text-xs">
                          {attachedFiles.map((f, i) => (
                            <li
                              key={`${f.fieldId}-${i}`}
                              className="flex items-center justify-between text-slate-700 dark:text-slate-200"
                            >
                              <span>
                                <strong>{f.fieldLabel} :</strong> {f.originalFilename}
                              </span>
                              <span className="text-slate-400">{formatFileSize(f.fileSize)}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </div>

                {/* Privacy & Data Consent */}
                <label className="flex items-start gap-3 p-4 rounded-xl bg-blue-50/70 dark:bg-slate-900 border border-blue-200 dark:border-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={consentAccepted}
                    onChange={e => setConsentAccepted(e.target.checked)}
                    className="mt-0.5 w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <div className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                    <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5 mb-0.5">
                      <ShieldCheck size={14} className="text-blue-600" />
                      <span>{t('publicForm.consentTitle')}</span>
                    </div>
                    {t('publicForm.consentTextBefore')}
                    <strong>{form.organizationName}</strong>
                    {t('publicForm.consentTextAfter')}
                  </div>
                </label>
              </div>
            )}

            {/* Navigation Footer */}
            <div className="mt-7 pt-4 border-t border-slate-100 dark:border-slate-700 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                {currentStep > 0 && (
                  <button
                    type="button"
                    onClick={handlePrevStep}
                    className="btn-compact px-4 py-2 h-10 rounded-xl border border-slate-300 dark:border-slate-600 text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5"
                  >
                    <ChevronLeft size={15} />
                    <span>{t('publicForm.prevBtn')}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleSaveTemporaryDraft}
                  disabled={isSavingDraft}
                  className="btn-compact px-3.5 py-2 h-10 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1.5"
                  title={t('publicForm.saveDraftTitle')}
                >
                  <Save size={14} />
                  <span>{t('publicForm.saveDraftBtn')}</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                {currentStep < reviewStepIndex ? (
                  <button
                    type="button"
                    onClick={handleNextStep}
                    className="btn-compact btn-primary px-5 py-2.5 h-10 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 shadow-sm"
                  >
                    <span>
                      {currentStep === reviewStepIndex - 1
                        ? t('publicForm.reviewInfoBtn')
                        : t('publicForm.continueBtn')}
                    </span>
                    <ChevronRight size={15} />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleSubmitDossier}
                    disabled={isSubmitting}
                    className="btn-compact btn-primary px-6 py-2.5 h-10 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold uppercase tracking-wider flex items-center gap-2 shadow-sm disabled:opacity-50"
                  >
                    {isSubmitting ? (
                      <Loader2 size={15} className="animate-spin" />
                    ) : (
                      <CheckCircle2 size={16} />
                    )}
                    <span>{isSubmitting ? t('publicForm.submittingBtn') : t('publicForm.submitDossierBtn')}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Campagne Simplify Footer */}
        <div className="mt-5 p-4 rounded-2xl bg-gradient-to-r from-slate-900 via-blue-950 to-slate-900 text-white border border-slate-800 shadow-xs flex flex-col sm:flex-row items-center justify-between gap-3 text-center sm:text-left">
          <div className="flex flex-col sm:flex-row items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-600/30 border border-blue-400/40 flex items-center justify-center shrink-0">
              <Sparkles size={15} className="text-amber-300" />
            </div>
            <div>
              <div className="text-xs font-extrabold tracking-wide text-white">
                {t('publicForm.footerMadeBy')}
              </div>
              <div className="text-[11px] text-slate-300">
                {t('publicForm.footerTagline')}
              </div>
            </div>
          </div>
          <a
            href="/"
            className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-[11px] font-extrabold text-amber-300 shrink-0 transition-all"
          >
            {t('publicForm.discoverSimplifyBtn')}
          </a>
        </div>
      </div>
    </div>
  );
};

export default PublicFormView;

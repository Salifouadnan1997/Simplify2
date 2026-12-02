import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  CheckCircle2,
  Copy,
  Check,
  ExternalLink,
  X,
  Building2,
  User,
  Mail,
  Phone,
  MapPin,
  Briefcase,
  Globe,
  Sparkles,
  ArrowRight,
  Clock,
  Send,
  Loader2,
  CheckCircle,
} from 'lucide-react';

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
}

export default function OrganizationVerificationModal({
  isOpen,
  onClose,
  currentUser,
  onNavigatePublish,
}: OrganizationVerificationModalProps) {
  const [activeTab, setActiveTab] = useState<'whatsapp' | 'form'>('whatsapp');
  const [settings, setSettings] = useState<WhatsAppSettings>(DEFAULT_SETTINGS);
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
    sector: 'Technologies & Digital',
    description: '',
    website: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Fetch official settings on mount or open
  useEffect(() => {
    if (!isOpen) return;
    let isMounted = true;
    fetch('/api/settings/whatsapp-verification')
      .then((res) => res.json())
      .then((data) => {
        if (isMounted && data?.success && data?.settings) {
          setSettings(data.settings);
        }
      })
      .catch(() => {
        // Fallback to DEFAULT_SETTINGS
      });
    return () => {
      isMounted = false;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const handleCopyPhone = () => {
    navigator.clipboard?.writeText(settings.phoneNumber);
    setCopiedPhone(true);
    setTimeout(() => setCopiedPhone(false), 2000);
  };

  const handleCopyMessage = () => {
    navigator.clipboard?.writeText(settings.prefilledMessage);
    setCopiedMessage(true);
    setTimeout(() => setCopiedMessage(false), 2000);
  };

  const handleOpenWhatsApp = () => {
    // Generate fresh link in case settings updated
    const cleanDigits = settings.phoneNumber.replace(/[^0-9]/g, '');
    const url = `https://wa.me/${cleanDigits || '2290166336546'}?text=${encodeURIComponent(
      settings.prefilledMessage || DEFAULT_SETTINGS.prefilledMessage
    )}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    if (!formData.organizationName.trim()) {
      setSubmitError("Veuillez saisir le nom de votre organisation.");
      return;
    }
    if (!formData.representativeName.trim()) {
      setSubmitError("Veuillez saisir le nom du représentant.");
      return;
    }
    if (!formData.email.trim() || !formData.phone.trim()) {
      setSubmitError("L'adresse e-mail et le numéro de téléphone sont obligatoires.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/marketplace/verification-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data?.error || "Erreur lors de l'envoi de la demande.");
      }
      setSubmitSuccess(true);
    } catch (err: any) {
      setSubmitError(err.message || 'Une erreur est survenue.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
      <div className="relative w-full max-w-2xl bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden my-auto animate-in fade-in zoom-in-95 duration-200">
        {/* Top Header Banner */}
        <div className="bg-gradient-to-r from-[#0B1F4D] via-[#1457D9] to-[#1E6BFF] text-white p-6 sm:p-7 relative overflow-hidden">
          {/* Subtle Decorative Elements */}
          <div className="absolute -top-12 -right-12 w-48 h-48 bg-white/10 rounded-full blur-2xl pointer-events-none" />
          <div className="absolute -bottom-8 -left-8 w-36 h-36 bg-blue-400/20 rounded-full blur-xl pointer-events-none" />

          {/* Close Button */}
          <button
            type="button"
            onClick={onClose}
            className="absolute top-5 right-5 w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors cursor-pointer"
            title="Fermer"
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
                Accréditation Recruteurs & Entreprises
              </div>
              <h2 className="text-xl sm:text-2xl font-black text-white leading-tight">
                Devenir une organisation autorisée sur Simplify
              </h2>
              <p className="text-blue-100/90 text-xs sm:text-sm mt-1 max-w-lg leading-relaxed">
                Obtenez le badge d'accréditation Simplify pour publier vos offres d'emploi, stages et opportunités directement sur la Marketplace officielle.
              </p>
            </div>
          </div>
        </div>

        {/* Tab switcher */}
        <div className="flex border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/50 px-6 pt-3 gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('whatsapp')}
            className={`pb-3 px-4 text-xs sm:text-sm font-bold border-b-2 transition-all flex items-center gap-2 cursor-pointer ${
              activeTab === 'whatsapp'
                ? 'border-[#1457D9] text-[#1457D9] dark:text-blue-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
            <span>Contact WhatsApp Officiel</span>
            <span className="px-1.5 py-0.5 text-[10px] rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 font-extrabold">
              Instantané
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('form')}
            className={`pb-3 px-4 text-xs sm:text-sm font-bold border-b-2 transition-all flex items-center gap-2 cursor-pointer ${
              activeTab === 'form'
                ? 'border-[#1457D9] text-[#1457D9] dark:text-blue-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <Building2 className="w-4 h-4" />
            <span>Formulaire de demande en ligne</span>
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 sm:p-7 max-h-[72vh] overflow-y-auto space-y-6">
          {activeTab === 'whatsapp' && (
            <div className="space-y-6">
              {/* WhatsApp Highlight Box */}
              <div className="rounded-2xl border-2 border-emerald-500/30 bg-emerald-50/60 dark:bg-emerald-950/20 p-5 sm:p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-md">
                      {/* WhatsApp Icon */}
                      <svg className="w-7 h-7 fill-current" viewBox="0 0 24 24">
                        <path d="M12.031 2C6.516 2 2.029 6.487 2.029 12.002c0 1.947.558 3.771 1.527 5.32L2 22l4.825-1.516a9.972 9.972 0 0 0 5.206 1.518c5.516 0 10.003-4.487 10.003-10.002S17.547 2 12.031 2zm0 18.283c-1.637 0-3.177-.488-4.48-1.328l-.322-.206-3.136.985.999-3.057-.221-.336A8.257 8.257 0 0 1 3.78 12c0-4.552 3.702-8.254 8.251-8.254 4.55 0 8.252 3.702 8.252 8.254 0 4.551-3.702 8.283-8.252 8.283zm4.524-6.196c-.248-.124-1.468-.724-1.696-.807-.228-.083-.393-.124-.559.124-.165.248-.642.807-.786.973-.145.165-.29.186-.538.062-.248-.124-1.048-.387-1.996-1.233-.739-.659-1.238-1.474-1.383-1.722-.145-.248-.016-.382.108-.506.112-.111.248-.29.373-.434.124-.145.165-.248.248-.414.083-.165.041-.31-.021-.434-.062-.124-.559-1.347-.766-1.844-.201-.484-.405-.418-.558-.426-.145-.008-.31-.01-.476-.01s-.434.062-.661.31c-.228.248-.869.849-.869 2.07s.89 2.4 1.014 2.566c.124.165 1.751 2.674 4.242 3.75 2.491 1.076 2.491.718 2.937.677.447-.041 1.468-.6 1.675-1.179.207-.579.207-1.076.145-1.179-.062-.103-.228-.165-.476-.289z" />
                      </svg>
                    </div>
                    <div>
                      <div className="text-xs font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                        Canal Officiel Direct Simplify
                      </div>
                      <div className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
                        {settings.formattedPhone || '+229 01 66 33 65 46'}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleCopyPhone}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-xs font-bold hover:bg-slate-100 transition-colors shadow-2xs self-start sm:self-auto cursor-pointer"
                  >
                    {copiedPhone ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                    <span>{copiedPhone ? 'Copié !' : 'Copier le numéro'}</span>
                  </button>
                </div>

                {/* Pre-filled Message Card */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-300">
                    <span>Message officiel prérempli :</span>
                    <button
                      type="button"
                      onClick={handleCopyMessage}
                      className="text-emerald-700 dark:text-emerald-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      {copiedMessage ? <Check size={12} /> : <Copy size={12} />}
                      <span>{copiedMessage ? 'Message copié' : 'Copier le texte'}</span>
                    </button>
                  </div>
                  <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-900/60 text-xs sm:text-sm text-slate-800 dark:text-slate-200 italic leading-relaxed">
                    « {settings.prefilledMessage} »
                  </div>
                </div>

                {/* Primary WhatsApp Action Button */}
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={handleOpenWhatsApp}
                    className="w-full inline-flex items-center justify-center gap-3 px-6 py-4 rounded-2xl bg-[#25D366] hover:bg-[#20BD5A] text-white text-base sm:text-lg font-black shadow-lg shadow-emerald-500/25 hover:shadow-xl hover:shadow-emerald-500/30 transition-all cursor-pointer transform hover:-translate-y-0.5 active:translate-y-0"
                  >
                    <svg className="w-6 h-6 fill-current shrink-0" viewBox="0 0 24 24">
                      <path d="M12.031 2C6.516 2 2.029 6.487 2.029 12.002c0 1.947.558 3.771 1.527 5.32L2 22l4.825-1.516a9.972 9.972 0 0 0 5.206 1.518c5.516 0 10.003-4.487 10.003-10.002S17.547 2 12.031 2zm0 18.283c-1.637 0-3.177-.488-4.48-1.328l-.322-.206-3.136.985.999-3.057-.221-.336A8.257 8.257 0 0 1 3.78 12c0-4.552 3.702-8.254 8.251-8.254 4.55 0 8.252 3.702 8.252 8.254 0 4.551-3.702 8.283-8.252 8.283zm4.524-6.196c-.248-.124-1.468-.724-1.696-.807-.228-.083-.393-.124-.559.124-.165.248-.642.807-.786.973-.145.165-.29.186-.538.062-.248-.124-1.048-.387-1.996-1.233-.739-.659-1.238-1.474-1.383-1.722-.145-.248-.016-.382.108-.506.112-.111.248-.29.373-.434.124-.145.165-.248.248-.414.083-.165.041-.31-.021-.434-.062-.124-.559-1.347-.766-1.844-.201-.484-.405-.418-.558-.426-.145-.008-.31-.01-.476-.01s-.434.062-.661.31c-.228.248-.869.849-.869 2.07s.89 2.4 1.014 2.566c.124.165 1.751 2.674 4.242 3.75 2.491 1.076 2.491.718 2.937.677.447-.041 1.468-.6 1.675-1.179.207-.579.207-1.076.145-1.179-.062-.103-.228-.165-.476-.289z" />
                    </svg>
                    <span>Contacter Simplify sur WhatsApp</span>
                    <ExternalLink className="w-4 h-4 ml-1 opacity-80" />
                  </button>
                  <p className="text-center text-[11px] text-slate-500 dark:text-slate-400 mt-2">
                    Compatible ordinateur (WhatsApp Web/Desktop) et smartphones (iOS & Android).
                  </p>
                </div>
              </div>

              {/* Steps / Why get accredited */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-800 space-y-1.5">
                  <div className="w-8 h-8 rounded-xl bg-blue-100 dark:bg-blue-950 text-[#1457D9] flex items-center justify-center font-black text-sm">
                    1
                  </div>
                  <h4 className="text-xs font-bold text-slate-900 dark:text-white">Contact & Justificatif</h4>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                    Envoyez un message WhatsApp avec le nom de votre entreprise ou institution.
                  </p>
                </div>

                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-800 space-y-1.5">
                  <div className="w-8 h-8 rounded-xl bg-blue-100 dark:bg-blue-950 text-[#1457D9] flex items-center justify-center font-black text-sm">
                    2
                  </div>
                  <h4 className="text-xs font-bold text-slate-900 dark:text-white">Validation sous 24h</h4>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                    Notre équipe examine vos informations et active le statut Recruteur Vérifié.
                  </p>
                </div>

                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-800 space-y-1.5">
                  <div className="w-8 h-8 rounded-xl bg-blue-100 dark:bg-blue-950 text-[#1457D9] flex items-center justify-center font-black text-sm">
                    3
                  </div>
                  <h4 className="text-xs font-bold text-slate-900 dark:text-white">Publication Illimitée</h4>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                    Diffusez vos offres, stages et bourses auprès de milliers de talents qualifiés.
                  </p>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'form' && (
            <div>
              {submitSuccess ? (
                <div className="py-8 text-center space-y-4">
                  <div className="w-16 h-16 rounded-3xl bg-emerald-100 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400 mx-auto flex items-center justify-center">
                    <CheckCircle className="w-10 h-10" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-xl font-black text-slate-900 dark:text-white">
                      Demande transmise avec succès !
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
                      Votre dossier a bien été enregistré dans le système d'accréditation Simplify. Notre équipe administrative examine votre demande sous 24 heures.
                    </p>
                  </div>

                  <div className="pt-3 flex flex-col sm:flex-row items-center justify-center gap-2.5">
                    <button
                      type="button"
                      onClick={handleOpenWhatsApp}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#25D366] hover:bg-[#20BD5A] text-white text-xs font-bold transition-all shadow-xs cursor-pointer"
                    >
                      <span>Accélérer sur WhatsApp</span>
                      <ExternalLink size={14} />
                    </button>

                    <button
                      type="button"
                      onClick={onClose}
                      className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors cursor-pointer"
                    >
                      Fermer
                    </button>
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
                        Nom de l'organisation / Entreprise *
                      </label>
                      <div className="relative">
                        <Building2 className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" />
                        <input
                          type="text"
                          required
                          value={formData.organizationName}
                          onChange={(e) => setFormData({ ...formData, organizationName: e.target.value })}
                          placeholder="Ex : Exemple Bénin SARL"
                          className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1457D9]"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Nom & Prénom du représentant *
                      </label>
                      <div className="relative">
                        <User className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" />
                        <input
                          type="text"
                          required
                          value={formData.representativeName}
                          onChange={(e) => setFormData({ ...formData, representativeName: e.target.value })}
                          placeholder="Ex : Jean Dupont"
                          className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1457D9]"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Ville *
                      </label>
                      <div className="relative">
                        <MapPin className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" />
                        <input
                          type="text"
                          required
                          value={formData.city}
                          onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                          placeholder="Ex : Cotonou"
                          className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1457D9]"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Pays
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
                        E-mail professionnel *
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
                        Téléphone / WhatsApp *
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

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Secteur d'activité
                      </label>
                      <select
                        value={formData.sector}
                        onChange={(e) => setFormData({ ...formData, sector: e.target.value })}
                        className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1457D9]"
                      >
                        <option value="Technologies & Digital">Technologies & Digital</option>
                        <option value="Banque, Finance & Assurance">Banque, Finance & Assurance</option>
                        <option value="Marketing & Communication">Marketing & Communication</option>
                        <option value="Santé & Social">Santé & Social</option>
                        <option value="Éducation & Formation">Éducation & Formation</option>
                        <option value="BTP & Immobilier">BTP & Immobilier</option>
                        <option value="Commerce & Distribution">Commerce & Distribution</option>
                        <option value="Autre">Autre</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Site web ou lien LinkedIn (optionnel)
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
                      Présentation de vos besoins de recrutement
                    </label>
                    <textarea
                      rows={3}
                      value={formData.description}
                      onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                      placeholder="Indiquez les types de postes, stages ou opportunités que vous souhaitez diffuser sur Simplify..."
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1457D9] resize-none"
                    />
                  </div>

                  <div className="pt-2 flex items-center justify-end gap-3">
                    <button
                      type="button"
                      onClick={() => setActiveTab('whatsapp')}
                      className="px-4 py-2.5 text-xs font-bold text-slate-600 dark:text-slate-400 hover:text-slate-900 cursor-pointer"
                    >
                      Préférer WhatsApp
                    </button>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#1457D9] hover:bg-[#0E46B4] text-white text-xs font-bold shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {submitting ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Transmission en cours...</span>
                        </>
                      ) : (
                        <>
                          <Send className="w-4 h-4" />
                          <span>Soumettre mon dossier</span>
                        </>
                      )}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="bg-slate-50 dark:bg-slate-900/80 border-t border-slate-200 dark:border-slate-800 px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-500" />
            <span>Assistance Simplify Bénin • Service Recruteurs Officiel</span>
          </div>
          <div className="flex items-center gap-3">
            {onNavigatePublish && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onNavigatePublish();
                }}
                className="font-bold text-[#1457D9] dark:text-blue-400 hover:underline cursor-pointer"
              >
                Déjà autorisé ? Publier directement
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-lg bg-slate-200/80 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold transition-colors cursor-pointer"
            >
              Fermer
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

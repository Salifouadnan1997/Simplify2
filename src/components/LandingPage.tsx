import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  ChevronRight,
  FileText,
  PenTool,
  Cloud,
  Shield,
  Zap,
  Sparkles,
  Mic,
  CircleCheck,
  Lock,
  Star,
  X,
  MessageCircle,
  Mail,
  KeyRound,
  Briefcase,
} from 'lucide-react';
import SimplifyLogo from './SimplifyLogo';
import ChatbotWidget from './ChatbotWidget';
import { LanguageSelector } from './LanguageSelector';
import { PWAInstallButton } from './PWAInstallButton';
import AdBanner from './AdBanner';

const testimonials = [
  {
    name: 'Kofi Mensah',
    roleKey: 'landing.t1Role',
    avatar: 'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=crop&q=80&w=120&h=120',
    textKey: 'landing.t1Text',
    rating: 5,
  },
  {
    name: 'Dr. Fatoumata Diallo',
    roleKey: 'landing.t2Role',
    avatar: 'https://images.unsplash.com/photo-1508214751196-bcfd4ca60f91?auto=format&fit=crop&q=80&w=120&h=120',
    textKey: 'landing.t2Text',
    rating: 5,
  },
  {
    name: 'Ousmane Kane',
    roleKey: 'landing.t3Role',
    avatar: 'https://images.unsplash.com/photo-1566492031773-4f4e44671857?auto=format&fit=crop&q=80&w=120&h=120',
    textKey: 'landing.t3Text',
    rating: 5,
  },
  {
    name: 'Kadiatou Touré',
    roleKey: 'landing.t4Role',
    avatar: 'https://images.unsplash.com/photo-1531123897727-8f129e1688ce?auto=format&fit=crop&q=80&w=120&h=120',
    textKey: 'landing.t4Text',
    rating: 5,
  },
  {
    name: 'Amadi Diop',
    roleKey: 'landing.t5Role',
    avatar: 'https://images.unsplash.com/photo-1522075469751-3a6694fb2f61?auto=format&fit=crop&q=80&w=120&h=120',
    textKey: 'landing.t5Text',
    rating: 5,
  },
  {
    name: 'Amina Sow',
    roleKey: 'landing.t6Role',
    avatar: 'https://images.unsplash.com/photo-1531746020798-e6953c6e8e04?auto=format&fit=crop&q=80&w=120&h=120',
    textKey: 'landing.t6Text',
    rating: 5,
  },
  {
    name: 'Jean-Baptiste Zongo',
    roleKey: 'landing.t7Role',
    avatar: 'https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?auto=format&fit=crop&q=80&w=120&h=120',
    textKey: 'landing.t7Text',
    rating: 5,
  },
  {
    name: 'Chantal Mensah',
    roleKey: 'landing.t8Role',
    avatar: 'https://images.unsplash.com/photo-1573497019940-1c28c88b4f3e?auto=format&fit=crop&q=80&w=120&h=120',
    textKey: 'landing.t8Text',
    rating: 5,
  },
  {
    name: 'Moussa Traoré',
    roleKey: 'landing.t9Role',
    avatar: 'https://images.unsplash.com/photo-1518020382113-a7e8fc38eac9?auto=format&fit=crop&q=80&w=120&h=120',
    textKey: 'landing.t9Text',
    rating: 5,
  },
];

const PLATFORM_TOOLS_SHOWCASE = [
  {
    emoji: '📚',
    title: 'Studio Documentaire (10–150 pages)',
    badge: 'Nouveau',
    description:
      'Production autonome et structurée de mémoires, études de faisabilité, business plans et rapports longs avec sommaire et sources.',
  },
  {
    emoji: '📝',
    title: 'Éditeur Texte, Graphique & Retouche PDF',
    badge: 'Populaire',
    description:
      'Saisie paginée A4, mode visuel par calques de style Canva et modification directe des textes et images dans vos PDF importés.',
  },
  {
    emoji: '🌍',
    title: 'Simplify Translate (Traducteur Documentaire)',
    badge: 'Nouveau',
    description:
      'Traduction intégrale de documents multi-pages vers des dizaines de langues en conservant strictement la mise en page et les tableaux.',
  },
  {
    emoji: '🎙️',
    title: 'Simplify Live (Interprète Vocal Temps Réel)',
    badge: 'Nouveau',
    description:
      'Interprétation vocale bidirectionnelle en direct et salles de réunion multilingues avec lien invité, QR Code et transcription.',
  },
  {
    emoji: '🎓',
    title: 'Simplify Learn (Quiz & Révision)',
    badge: 'Nouveau',
    description:
      'Transformation instantanée de vos cours et PDF en quiz interactifs (QCM, Vrai/Faux) avec explications pédagogiques et partage public.',
  },
  {
    emoji: '📋',
    title: 'Simplify Évaluation (Examens Surveillés)',
    badge: 'Nouveau',
    description:
      'Organisation d’épreuves chronométrées, concours et tests RH en ligne avec surveillance anti-triche et notation automatisée.',
  },
  {
    emoji: '📨',
    title: 'Publipostage & Certificats en Lot',
    badge: 'Nouveau',
    description:
      'Génération en série de certificats, diplômes et courriers personnalisés depuis Excel avec accords grammaticaux (le nommé / la nommée).',
  },
  {
    emoji: '✒️',
    title: 'Signature Électronique & Cachets Certifiés',
    badge: 'Populaire',
    description:
      'Signature manuscrite transparente au doigt ou à la souris, détourage photo et générateur de cachets officiels d’entreprise.',
  },
  {
    emoji: '📖',
    title: 'Flybook 3D (Livre Numérique Feuilletable)',
    badge: 'Nouveau',
    description:
      'Conversion de vos documents et catalogues PDF en magazines interactifs 3D feuilletables avec lien de partage et réactions.',
  },
  {
    emoji: '🗳️',
    title: 'Formulaires, Inscriptions & Enquêtes',
    badge: 'Populaire',
    description:
      'Création de formulaires publics personnalisés, collecte de réponses et pièces jointes en temps réel avec export Excel et PDF.',
  },
  {
    emoji: '💼',
    title: 'Emplois, Stages & Appels d’Offres',
    badge: 'Nouveau',
    description:
      'Portail public et espace recruteur pour publier des offres d’emploi, recevoir les dossiers de candidature et suivre les talents.',
  },
  {
    emoji: '📊',
    title: 'Assistant Excel, OCR & Écriture Manuscrite',
    badge: 'Complet',
    description:
      'Édition et formules Excel (.xlsx/.csv), extraction OCR de textes/tableaux photographiés, modèles de contrats et variables dynamiques.',
  },
];

interface LandingPageProps {
  onStart: () => void;
  onLogin?: () => void;
  onExploreMarketplace?: () => void;
}

export default function LandingPage({ onStart, onLogin, onExploreMarketplace }: LandingPageProps) {
  const { t } = useTranslation();
  const [activeModal, setActiveModal] = React.useState<'legal' | 'privacy' | 'terms' | 'contact' | null>(null);
  const carouselRef = React.useRef<HTMLDivElement>(null);

  const [allTestimonials] = React.useState(() => {
    const defaultList = [...testimonials];
    try {
      const saved = localStorage.getItem('simplify_user_testimonials');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          const activeParsed = parsed.filter((r: any) => !r.isBlocked);
          return [...activeParsed, ...defaultList];
        }
      }
    } catch (e) {
      console.error('Error reading simplify_user_testimonials from localStorage', e);
    }
    return defaultList;
  });

  React.useEffect(() => {
    const interval = setInterval(() => {
      if (carouselRef.current) {
        const { scrollLeft, scrollWidth, clientWidth } = carouselRef.current;
        const firstChild = carouselRef.current.children[0] as HTMLElement;
        if (firstChild) {
          const itemWidth = firstChild.offsetWidth + 20;
          let nextScroll = scrollLeft + itemWidth;

          if (nextScroll + clientWidth >= scrollWidth + 10) {
            nextScroll = 0;
          }

          carouselRef.current.scrollTo({ left: nextScroll, behavior: 'smooth' });
        }
      }
    }, 10000);

    return () => clearInterval(interval);
  }, [allTestimonials]);

  return (
    <div className="min-h-screen bg-white flex flex-col font-sans pb-12 sm:pb-14 overflow-x-hidden w-full max-w-full">
      {/* Header */}
      <header className="bg-[#f0f6ff] border-b border-blue-200/80 sticky top-0 z-40 w-full overflow-hidden">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 shrink-0">
            <SimplifyLogo size={36} className="w-8 h-8 sm:w-9 sm:h-9" />
            <span className="font-extrabold text-lg sm:text-xl tracking-tight text-transparent bg-clip-text bg-gradient-to-r from-blue-600 via-sky-500 to-teal-500">
              Simplify
            </span>
          </div>
          <div
            className="flex items-center gap-1.5 sm:gap-2.5 overflow-x-auto overscroll-contain touch-pan-x flex-nowrap py-1 scrollbar-none max-w-[calc(100vw-125px)] sm:max-w-none shrink"
            style={{
              WebkitOverflowScrolling: 'touch',
              overscrollBehaviorX: 'contain',
            }}
          >
            <PWAInstallButton />
            <LanguageSelector variant="compact" />
            <a
              href="/emplois"
              onClick={(e) => {
                if (onExploreMarketplace) {
                  e.preventDefault();
                  onExploreMarketplace();
                }
              }}
              className="text-[11px] sm:text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 border border-blue-600 rounded-lg px-2.5 sm:px-3 h-8 shadow-xs transition-all cursor-pointer inline-flex items-center justify-center gap-1 shrink-0 whitespace-nowrap"
              title={t('landing.jobsTooltip')}
            >
              <Briefcase size={13} />
              <span>{t('landing.jobsAndOpportunities')}</span>
            </a>
            <button
              onClick={onLogin || onStart}
              className="text-[11px] sm:text-xs font-bold text-black bg-white hover:bg-black hover:text-white border border-black rounded-lg px-2.5 sm:px-3.5 h-8 shadow-xs transition-all cursor-pointer inline-flex items-center justify-center gap-1 shrink-0 whitespace-nowrap"
              title={t('landing.loginTooltip')}
            >
              <KeyRound size={13} className="text-blue-600" />
              <span>{t('nav.login')}</span>
            </button>
            <button
              onClick={onStart}
              className="bg-white hover:bg-black text-black hover:text-white border border-black px-2.5 sm:px-3.5 h-8 rounded-lg text-[11px] sm:text-xs font-bold shadow-xs transition-all flex items-center justify-center gap-1 cursor-pointer shrink-0 whitespace-nowrap"
            >
              <span>{t('landing.getStarted')}</span>
              <ChevronRight size={14} />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 bg-white w-full overflow-x-hidden">
        {/* Hero Section — Strictly centered on mobile/tablet and overflow-safe */}
        <section className="relative overflow-hidden bg-white pt-8 pb-12 sm:pt-14 sm:pb-16 lg:pt-16 lg:pb-20 border-b border-slate-200 w-full">
          <div className="absolute inset-0 bg-[linear-gradient(to_right,#f1f5f9_1px,transparent_1px),linear-gradient(to_bottom,#f1f5f9_1px,transparent_1px)] bg-[size:3.5rem_3.5rem] [mask-image:radial-gradient(ellipse_60%_50%_at_50%_0%,#000_70%,transparent_100%)] opacity-25 pointer-events-none"></div>

          <div className="relative max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 w-full">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-8 items-center w-full">
              {/* Left Column: Centered on mobile & tablet */}
              <div className="lg:col-span-6 flex flex-col items-center text-center lg:items-start lg:text-left w-full max-w-xl mx-auto lg:mx-0">
                <div className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1 bg-[#f0f6ff] border border-blue-200 rounded-md text-slate-900 text-[10px] sm:text-xs font-bold mb-4 uppercase tracking-wider">
                  <Sparkles size={12} className="text-blue-600 animate-pulse shrink-0" />
                  <span>{t('landing.versionAI')}</span>
                </div>

                <h1 className="text-2xl sm:text-3xl md:text-4xl lg:text-4xl font-extrabold text-slate-900 tracking-tight mb-3.5 leading-snug break-words w-full">
                  {t('landing.heroTitle')}
                </h1>

                <p className="text-xs sm:text-sm md:text-base text-slate-600 mb-6 leading-relaxed max-w-lg mx-auto lg:mx-0">
                  {t('landing.heroSubtitle')}
                </p>

                {/* Hero Action Buttons — Centered & responsive */}
                <div className="p-2.5 bg-[#f0f6ff] border border-blue-200/80 rounded-xl button-section flex flex-col sm:flex-row flex-wrap items-center justify-center lg:justify-start gap-2.5 w-full sm:w-auto max-w-md sm:max-w-none mx-auto lg:mx-0">
                  <button
                    onClick={onLogin || onStart}
                    className="w-full sm:w-auto bg-white hover:bg-black text-black hover:text-white border border-black px-4 h-9 sm:h-10 rounded-lg text-xs font-bold shadow-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <KeyRound size={14} className="text-blue-600 shrink-0" />
                    <span>{t('nav.login')}</span>
                  </button>
                  <button
                    onClick={onStart}
                    className="w-full sm:w-auto bg-white hover:bg-black text-black hover:text-white border border-black px-4 h-9 sm:h-10 rounded-lg text-xs font-bold shadow-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <span>{t('landing.accessApp')}</span>
                    <ChevronRight size={15} className="shrink-0" />
                  </button>
                  <a
                    href="/emplois"
                    onClick={(e) => {
                      if (onExploreMarketplace) {
                        e.preventDefault();
                        onExploreMarketplace();
                      }
                    }}
                    className="w-full sm:w-auto bg-blue-600 hover:bg-blue-700 text-white border border-blue-600 px-4 h-9 sm:h-10 rounded-lg text-xs font-bold shadow-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Briefcase size={14} className="shrink-0" />
                    <span>{t('landing.jobsAndOpportunitiesLower')}</span>
                  </a>
                </div>

                {/* Micro social proof badges — Centered */}
                <div className="mt-6 pt-5 border-t border-slate-100 flex flex-wrap justify-center lg:justify-start items-center gap-x-4 gap-y-2 w-full">
                  <div className="flex items-center gap-1 text-[10px] sm:text-xs font-bold text-slate-500 uppercase tracking-wide">
                    <CircleCheck size={13} className="text-emerald-500 shrink-0" />
                    <span>{t('landing.secure')}</span>
                  </div>
                  <div className="w-1 h-1 bg-slate-300 rounded-full hidden sm:block"></div>
                  <div className="flex items-center gap-1 text-[10px] sm:text-xs font-bold text-slate-500 uppercase tracking-wide">
                    <CircleCheck size={13} className="text-emerald-500 shrink-0" />
                    <span>{t('landing.cloudSync')}</span>
                  </div>
                  <div className="w-1 h-1 bg-slate-300 rounded-full hidden sm:block"></div>
                  <div className="flex items-center gap-1 text-[10px] sm:text-xs font-bold text-slate-500 uppercase tracking-wide">
                    <CircleCheck size={13} className="text-emerald-500 shrink-0" />
                    <span>{t('landing.offlineSupport')}</span>
                  </div>
                </div>
              </div>

              {/* Right Column: Centered & bounded CSS Dashboard Mockup (no negative horizontal overflow) */}
              <div className="lg:col-span-6 relative w-full max-w-sm sm:max-w-md lg:max-w-lg mx-auto">
                <div className="relative bg-slate-900/5 p-3 sm:p-4 rounded-2xl border border-slate-200/60 backdrop-blur-sm shadow-lg overflow-hidden">
                  <div className="absolute -top-20 -right-20 w-40 h-40 bg-blue-500/10 blur-3xl rounded-full pointer-events-none"></div>
                  <div className="absolute -bottom-20 -left-20 w-40 h-40 bg-teal-500/10 blur-3xl rounded-full pointer-events-none"></div>

                  {/* Mock Window Card */}
                  <div className="relative bg-white rounded-xl shadow-xl border border-slate-200/80 overflow-hidden">
                    {/* Window Header */}
                    <div className="bg-slate-50 border-b border-slate-200/80 px-3 py-2 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="w-2.5 h-2.5 rounded-full bg-rose-400 inline-block"></span>
                        <span className="w-2.5 h-2.5 rounded-full bg-amber-400 inline-block"></span>
                        <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 inline-block"></span>
                      </div>
                      <div className="bg-white border border-slate-200/80 rounded px-2.5 py-0.5 text-[9px] text-slate-400 font-mono flex items-center gap-1 truncate max-w-[180px] sm:max-w-none">
                        <Lock size={9} className="text-slate-400 shrink-0" />
                        <span className="truncate">simplify.app/studio</span>
                      </div>
                      <div className="inline-flex items-center gap-1 bg-slate-900 text-white rounded-md py-0.5 px-2 shrink-0">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping"></span>
                        <span className="text-[8px] font-mono font-bold uppercase tracking-wider">
                          {t('landing.cloudSyncedBadge')}
                        </span>
                      </div>
                    </div>

                    {/* Window Body Layout */}
                    <div className="flex h-60 sm:h-68">
                      {/* Mock Sidebar Tabs */}
                      <div className="w-11 sm:w-12 bg-slate-950 border-r border-slate-900 flex flex-col items-center py-3 gap-3 shrink-0">
                        <div className="w-7 h-7 rounded-lg bg-blue-600/15 border border-blue-500/30 flex items-center justify-center text-blue-400">
                          <Mic size={14} className="animate-pulse" />
                        </div>
                        <div className="w-7 h-7 rounded-lg bg-slate-800 flex items-center justify-center text-slate-400">
                          <FileText size={14} />
                        </div>
                        <div className="w-7 h-7 rounded-lg bg-slate-800 flex items-center justify-center text-slate-400">
                          <PenTool size={14} />
                        </div>
                        <div className="w-7 h-7 rounded-lg bg-slate-800 flex items-center justify-center text-slate-400">
                          <Zap size={14} />
                        </div>
                      </div>

                      {/* Mock Workspace Paper */}
                      <div className="flex-1 bg-slate-50 p-3 overflow-hidden relative flex flex-col justify-between">
                        <div className="bg-white border border-slate-200 shadow-2xs p-3.5 rounded-lg flex-1 flex flex-col justify-between relative overflow-hidden">
                          <div>
                            <div className="w-20 h-1.5 bg-blue-600 rounded mb-2"></div>
                            <div className="w-36 sm:w-44 h-2.5 bg-slate-800 rounded mb-3"></div>
                            <div className="space-y-1.5">
                              <div className="w-full h-1.5 bg-slate-200 rounded"></div>
                              <div className="w-11/12 h-1.5 bg-slate-200 rounded"></div>
                              <div className="w-10/12 h-1.5 bg-slate-200 rounded"></div>
                              <div className="w-full h-1.5 bg-slate-200 rounded"></div>
                            </div>
                          </div>

                          {/* Stamp & Signature area */}
                          <div className="flex items-end justify-between mt-3">
                            <div className="space-y-1">
                              <div className="w-14 h-1 bg-slate-200 rounded"></div>
                              <div className="text-[7px] text-slate-400 font-bold uppercase">
                                {t('landing.signedApproved')}
                              </div>
                              <div className="relative h-5 w-14">
                                <svg viewBox="0 0 100 40" fill="none" className="absolute inset-0 text-blue-600">
                                  <path
                                    d="M10,25 C30,5 40,35 60,15 C80,5 90,30 95,20"
                                    stroke="currentColor"
                                    strokeWidth="3"
                                    strokeLinecap="round"
                                  />
                                </svg>
                              </div>
                            </div>

                            <div className="w-11 h-11 rounded-full border-2 border-dashed border-rose-500 flex flex-col items-center justify-center text-[5px] text-rose-500 font-bold tracking-tighter opacity-80 rotate-12 shrink-0">
                              <span>SIMPLIFY</span>
                              <div className="w-7 h-px bg-rose-500 my-0.5"></div>
                              <span>{t('landing.certifiedStamp')}</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Active Dictation Notification Widget */}
                    <div className="absolute bottom-2.5 right-2.5 bg-white border border-slate-200 shadow-md rounded-lg p-2 flex items-center gap-2 max-w-[175px] border-l-4 border-l-blue-600">
                      <div className="w-6 h-6 bg-blue-100 rounded-full flex items-center justify-center text-blue-600 shrink-0">
                        <Mic size={12} />
                      </div>
                      <div className="min-w-0">
                        <div className="text-[8px] font-bold text-slate-400 uppercase tracking-wider truncate">
                          {t('landing.voiceDictationBadge')}
                        </div>
                        <div className="text-[9px] font-bold text-slate-800 truncate">
                          {t('landing.mockupSampleQuote')}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Updated Complete Suite of New & Core Simplify Tools */}
        <section id="features" className="py-12 sm:py-16 bg-slate-50 border-b border-slate-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="text-center mb-10 max-w-2xl mx-auto">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-blue-50 border border-blue-200 rounded-full text-blue-700 text-[10px] sm:text-xs font-bold uppercase tracking-wider mb-2.5">
                🧰 Suite Complète • 17+ Outils Intégrés
              </span>
              <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
                Tous les outils de la plateforme Simplify
              </h2>
              <p className="mt-2 text-slate-600 text-xs sm:text-sm leading-relaxed">
                Découvrez les nouveaux modules et outils intelligents réunis dans Simplify pour produire, traduire, signer, évaluer et automatiser tous vos documents.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
              {PLATFORM_TOOLS_SHOWCASE.map((tool, index) => (
                <div
                  key={index}
                  className="bg-white p-5 rounded-xl border border-slate-200/90 shadow-2xs hover:shadow-md hover:border-blue-300 transition-all flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <div className="w-10 h-10 bg-[#f0f6ff] border border-blue-100 rounded-xl flex items-center justify-center text-lg shrink-0">
                        <span>{tool.emoji}</span>
                      </div>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider ${
                          tool.badge === 'Nouveau'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : tool.badge === 'Populaire'
                            ? 'bg-blue-50 text-blue-700 border border-blue-200'
                            : 'bg-slate-100 text-slate-700 border border-slate-200'
                        }`}
                      >
                        {tool.badge}
                      </span>
                    </div>
                    <h3 className="text-sm sm:text-base font-bold text-slate-900 mb-1.5 leading-snug">
                      {tool.title}
                    </h3>
                    <p className="text-xs text-slate-600 leading-relaxed">{tool.description}</p>
                  </div>
                </div>
              ))}
            </div>

            {/* Compact CTA Banner under tools */}
            <div className="mt-8 bg-slate-900 p-5 sm:p-6 rounded-2xl border border-slate-800 shadow-sm flex flex-col sm:flex-row items-center justify-between gap-4 text-center sm:text-left">
              <div>
                <h3 className="text-sm sm:text-base font-bold text-white">{t('landing.feature6Title')}</h3>
                <p className="text-xs text-slate-300 mt-0.5">
                  Accédez immédiatement à tous les outils sur mobile, tablette et ordinateur.
                </p>
              </div>
              <div className="p-1.5 bg-[#f0f6ff] border border-blue-200/80 rounded-lg shrink-0 w-full sm:w-auto">
                <button
                  onClick={onStart}
                  className="bg-white hover:bg-black text-black hover:text-white border border-black px-5 h-9 rounded-md text-xs font-bold shadow-2xs transition-all w-full sm:w-auto cursor-pointer flex items-center justify-center"
                >
                  {t('landing.registerCTA')}
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Core Pillars Section (Compact Typography) */}
        <section className="py-12 bg-white border-b border-slate-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="text-center mb-8">
              <h2 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
                {t('landing.featuresTitle')}
              </h2>
              <p className="mt-1.5 text-slate-600 max-w-xl mx-auto text-xs sm:text-sm">
                {t('landing.featuresSubtitle')}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div className="bg-slate-50 p-5 rounded-xl border border-slate-200/80">
                <div className="w-9 h-9 bg-blue-100 text-blue-600 rounded-lg flex items-center justify-center mb-3">
                  <FileText size={18} />
                </div>
                <h3 className="text-sm font-bold text-slate-900 mb-1.5">{t('landing.feature1Title')}</h3>
                <p className="text-xs text-slate-600 leading-relaxed">{t('landing.feature1Desc')}</p>
              </div>

              <div className="bg-slate-50 p-5 rounded-xl border border-slate-200/80">
                <div className="w-9 h-9 bg-teal-100 text-teal-600 rounded-lg flex items-center justify-center mb-3">
                  <PenTool size={18} />
                </div>
                <h3 className="text-sm font-bold text-slate-900 mb-1.5">{t('landing.feature2Title')}</h3>
                <p className="text-xs text-slate-600 leading-relaxed">{t('landing.feature2LandingDesc')}</p>
              </div>

              <div className="bg-slate-50 p-5 rounded-xl border border-slate-200/80">
                <div className="w-9 h-9 bg-indigo-100 text-indigo-600 rounded-lg flex items-center justify-center mb-3">
                  <Cloud size={18} />
                </div>
                <h3 className="text-sm font-bold text-slate-900 mb-1.5">{t('landing.feature3Title')}</h3>
                <p className="text-xs text-slate-600 leading-relaxed">{t('landing.feature3Desc')}</p>
              </div>

              <div className="bg-slate-50 p-5 rounded-xl border border-slate-200/80">
                <div className="w-9 h-9 bg-purple-100 text-purple-600 rounded-lg flex items-center justify-center mb-3">
                  <Shield size={18} />
                </div>
                <h3 className="text-sm font-bold text-slate-900 mb-1.5">{t('landing.feature4Title')}</h3>
                <p className="text-xs text-slate-600 leading-relaxed">{t('landing.feature4Desc')}</p>
              </div>

              <div className="bg-slate-50 p-5 rounded-xl border border-slate-200/80 sm:col-span-2 lg:col-span-2">
                <div className="w-9 h-9 bg-amber-100 text-amber-600 rounded-lg flex items-center justify-center mb-3">
                  <Zap size={18} />
                </div>
                <h3 className="text-sm font-bold text-slate-900 mb-1.5">{t('landing.feature5Title')}</h3>
                <p className="text-xs text-slate-600 leading-relaxed">{t('landing.feature5Desc')}</p>
              </div>
            </div>
          </div>
        </section>

        {/* Testimonials Marquee Section */}
        <section id="testimonials" className="py-12 sm:py-16 bg-white border-b border-slate-200 overflow-hidden relative">
          <style
            dangerouslySetInnerHTML={{
              __html: `
            .hide-scrollbar::-webkit-scrollbar {
              display: none;
            }
            .hide-scrollbar {
              -ms-overflow-style: none;
              scrollbar-width: none;
            }
          `,
            }}
          />

          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mb-8">
            <div className="text-center">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-blue-50 border border-blue-100 rounded-full text-blue-700 text-[10px] font-bold uppercase tracking-wider mb-3">
                <Star size={11} className="fill-blue-500 text-blue-500 animate-pulse" />
                <span>{t('landing.testimonials')}</span>
              </span>
              <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
                {t('landing.testimonialsTitle')}
              </h2>
              <p className="mt-2 text-slate-600 max-w-xl mx-auto text-xs sm:text-sm">
                {t('landing.testimonialsSubtitle')}
              </p>
            </div>
          </div>

          <div className="relative w-full">
            <div className="absolute inset-y-0 left-0 w-8 sm:w-16 bg-gradient-to-r from-white via-white/80 to-transparent pointer-events-none z-10"></div>
            <div className="absolute inset-y-0 right-0 w-8 sm:w-16 bg-gradient-to-l from-white via-white/80 to-transparent pointer-events-none z-10"></div>

            <div
              ref={carouselRef}
              className="flex overflow-x-auto w-full relative gap-4 sm:gap-5 py-3 px-6 sm:px-16 snap-x snap-mandatory hide-scrollbar scroll-smooth"
            >
              {allTestimonials.map((item: any, idx) => (
                <div
                  key={`t1-${idx}`}
                  className="w-[270px] sm:w-[340px] bg-slate-50 border border-slate-100 p-5 rounded-2xl shadow-2xs hover:shadow-md hover:border-slate-200/80 transition-all duration-300 shrink-0 flex flex-col justify-between snap-center cursor-grab active:cursor-grabbing"
                >
                  <div>
                    <div className="flex gap-1 mb-3 text-amber-400">
                      {[...Array(item.rating)].map((_, i) => (
                        <Star key={i} size={13} className="fill-amber-400 text-amber-400" />
                      ))}
                    </div>
                    <p className="text-slate-600 text-xs italic leading-relaxed mb-4 font-medium">
                      "{item.textKey ? t(item.textKey) : item.text}"
                    </p>
                  </div>
                  <div className="flex items-center gap-3 pt-3 border-t border-slate-200/50">
                    <img
                      src={item.avatar}
                      alt={item.name}
                      referrerPolicy="no-referrer"
                      className="w-10 h-10 rounded-full object-cover border-2 border-white shadow-2xs ring-2 ring-blue-500/10 shrink-0"
                    />
                    <div className="min-w-0">
                      <h4 className="font-bold text-slate-900 text-xs truncate">{item.name}</h4>
                      <p className="text-[11px] font-semibold text-blue-600 truncate">
                        {item.roleKey ? t(item.roleKey) : item.role}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="bg-white border-t border-slate-200 py-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col md:flex-row justify-between items-center gap-4 text-center md:text-left">
          <div className="flex items-center gap-2.5">
            <SimplifyLogo size={30} className="w-8 h-8" />
            <span className="font-extrabold text-lg tracking-tight text-transparent bg-clip-text bg-gradient-to-r from-blue-600 via-sky-500 to-teal-500">
              Simplify
            </span>
          </div>
          <p className="text-slate-500 text-xs">
            &copy; {new Date().getFullYear()} Simplify. {t('common.rightsReserved')}
          </p>
          <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-slate-500 justify-center md:justify-end">
            <button onClick={() => setActiveModal('legal')} className="hover:text-slate-900 transition-colors cursor-pointer">
              {t('common.legal')}
            </button>
            <button onClick={() => setActiveModal('privacy')} className="hover:text-slate-900 transition-colors cursor-pointer">
              {t('common.privacy')}
            </button>
            <button onClick={() => setActiveModal('terms')} className="hover:text-slate-900 transition-colors cursor-pointer">
              {t('common.terms')}
            </button>
            <button onClick={() => setActiveModal('contact')} className="hover:text-slate-900 transition-colors cursor-pointer">
              {t('common.contact')}
            </button>
          </div>
        </div>
      </footer>

      {/* Bottom Ad Announcement Banner */}
      <div className="sticky bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-xs border-t border-slate-200 shadow-md">
        <AdBanner className="w-full shadow-xs" />
      </div>

      {/* Floating Chatbot Action Button */}
      <ChatbotWidget />

      {/* Modal System */}
      {activeModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 md:p-10 bg-slate-900/60 backdrop-blur-sm"
          onClick={() => setActiveModal(null)}
        >
          <div
            className="bg-white rounded-2xl shadow-xl border border-slate-100 max-w-2xl w-full max-h-[85vh] flex flex-col overflow-hidden relative"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="border-b border-slate-100 px-5 py-3.5 flex items-center justify-between bg-slate-50">
              <div className="flex items-center gap-2">
                <SimplifyLogo size={24} className="w-6 h-6" />
                <h3 className="font-extrabold text-base sm:text-lg text-slate-900 tracking-tight">
                  {activeModal === 'legal' && t('common.legal')}
                  {activeModal === 'privacy' && t('common.privacy')}
                  {activeModal === 'terms' && t('common.terms')}
                  {activeModal === 'contact' && t('common.contact')}
                </h3>
              </div>
              <button
                onClick={() => setActiveModal(null)}
                className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-200/50 transition-colors cursor-pointer"
                aria-label={t('common.close')}
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-5 text-slate-600 text-xs sm:text-sm leading-relaxed">
              {activeModal === 'legal' && (
                <>
                  <section>
                    <h4 className="font-bold text-slate-900 text-sm mb-1.5">{t('landing.legalSec1Title')}</h4>
                    <p>{t('landing.legalSec1Body')}</p>
                    <ul className="list-disc pl-5 mt-2 space-y-1">
                      <li>
                        <strong>{t('landing.legalSec1Item1Label')}</strong> : {t('landing.legalSec1Item1Value')}
                      </li>
                      <li>
                        <strong>{t('landing.legalSec1Item2Label')}</strong> : {t('landing.legalSec1Item2Value')}
                      </li>
                    </ul>
                  </section>

                  <section>
                    <h4 className="font-bold text-slate-900 text-sm mb-1.5">{t('landing.legalSec2Title')}</h4>
                    <p>
                      <strong>{t('landing.legalSec2DirectorLabel')}</strong> : {t('landing.legalSec2DirectorValue')}
                    </p>
                    <p className="mt-1">
                      {t('landing.legalSec2ContactText')}{' '}
                      <a href="mailto:support@simplify-app.com" className="text-blue-600 hover:underline font-semibold">
                        support@simplify-app.com
                      </a>
                      .
                    </p>
                  </section>

                  <section>
                    <h4 className="font-bold text-slate-900 text-sm mb-1.5">{t('landing.legalSec3Title')}</h4>
                    <p>{t('landing.legalSec3Intro')}</p>
                    <p className="mt-1 font-medium text-slate-800">
                      {t('landing.legalSec3HostLine1')}
                      <br />
                      {t('landing.legalSec3HostLine2')}
                      <br />
                      {t('landing.legalSec3HostLine3')}
                    </p>
                  </section>

                  <section>
                    <h4 className="font-bold text-slate-900 text-sm mb-1.5">{t('landing.legalSec4Title')}</h4>
                    <p>{t('landing.legalSec4Body')}</p>
                  </section>
                </>
              )}

              {activeModal === 'privacy' && (
                <>
                  <p className="text-slate-500 italic">{t('landing.privacyUpdated')}</p>

                  <section>
                    <h4 className="font-bold text-slate-900 text-sm mb-1.5">{t('landing.privacySec1Title')}</h4>
                    <p>{t('landing.privacySec1Intro')}</p>
                    <ul className="list-disc pl-5 mt-2 space-y-1">
                      <li>
                        <strong>{t('landing.privacySec1Item1Label')}</strong> : {t('landing.privacySec1Item1Value')}
                      </li>
                      <li>
                        <strong>{t('landing.privacySec1Item2Label')}</strong> : {t('landing.privacySec1Item2Value')}
                      </li>
                      <li>
                        <strong>{t('landing.privacySec1Item3Label')}</strong> : {t('landing.privacySec1Item3Value')}
                      </li>
                    </ul>
                  </section>

                  <section>
                    <h4 className="font-bold text-slate-900 text-sm mb-1.5">{t('landing.privacySec2Title')}</h4>
                    <p>{t('landing.privacySec2Body')}</p>
                  </section>

                  <section>
                    <h4 className="font-bold text-slate-900 text-sm mb-1.5">{t('landing.privacySec3Title')}</h4>
                    <p>{t('landing.privacySec3Body')}</p>
                  </section>

                  <section>
                    <h4 className="font-bold text-slate-900 text-sm mb-1.5">{t('landing.privacySec4Title')}</h4>
                    <p>
                      {t('landing.privacySec4Body')}{' '}
                      <a href="mailto:support@simplify-app.com" className="text-blue-600 hover:underline font-semibold">
                        support@simplify-app.com
                      </a>
                      .
                    </p>
                  </section>
                </>
              )}

              {activeModal === 'terms' && (
                <>
                  <p className="text-slate-500 italic">{t('landing.termsIntro')}</p>

                  <section>
                    <h4 className="font-bold text-slate-900 text-sm mb-1.5">{t('landing.termsSec1Title')}</h4>
                    <p>{t('landing.termsSec1Body')}</p>
                  </section>

                  <section>
                    <h4 className="font-bold text-slate-900 text-sm mb-1.5">{t('landing.termsSec2Title')}</h4>
                    <p>{t('landing.termsSec2Body')}</p>
                  </section>

                  <section>
                    <h4 className="font-bold text-slate-900 text-sm mb-1.5">{t('landing.termsSec3Title')}</h4>
                    <p>{t('landing.termsSec3Body')}</p>
                  </section>

                  <section>
                    <h4 className="font-bold text-slate-900 text-sm mb-1.5">{t('landing.termsSec4Title')}</h4>
                    <p>{t('landing.termsSec4Body')}</p>
                  </section>
                </>
              )}

              {activeModal === 'contact' && (
                <>
                  <div className="bg-blue-50/70 border border-blue-100 rounded-xl p-4 text-center flex flex-col items-center">
                    <div className="w-10 h-10 rounded-full bg-blue-100 flex items-center justify-center text-blue-600 mb-2">
                      <SimplifyLogo size={20} />
                    </div>
                    <h4 className="font-bold text-slate-900 text-sm mb-1">{t('landing.teamListeningTitle')}</h4>
                    <p className="text-slate-600 text-xs max-w-sm">{t('landing.contactTeamSubtitle')}</p>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-3">
                    <a
                      href="https://wa.me/2290191903566"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex flex-col items-center p-4 bg-emerald-50 hover:bg-emerald-100/80 border border-emerald-100 rounded-xl text-center transition-all group cursor-pointer"
                    >
                      <div className="w-10 h-10 rounded-full bg-emerald-500 flex items-center justify-center text-white mb-2 group-hover:scale-110 transition-transform">
                        <MessageCircle size={22} className="fill-white text-emerald-500" />
                      </div>
                      <span className="font-bold text-emerald-800 text-xs">{t('landing.whatsappSupport')}</span>
                      <span className="text-emerald-600 text-xs mt-1 font-mono font-bold">+229 01 91 90 35 66</span>
                      <span className="text-[11px] text-slate-500 mt-1.5">{t('landing.clickToChat')}</span>
                    </a>

                    <a
                      href="mailto:support@simplify-app.com"
                      className="flex flex-col items-center p-4 bg-blue-50 hover:bg-blue-100/80 border border-blue-100 rounded-xl text-center transition-all group cursor-pointer"
                    >
                      <div className="w-10 h-10 rounded-full bg-blue-600 flex items-center justify-center text-white mb-2 group-hover:scale-110 transition-transform">
                        <Mail size={20} className="text-white" />
                      </div>
                      <span className="font-bold text-blue-800 text-xs">{t('landing.officialEmail')}</span>
                      <span className="text-blue-600 text-xs mt-1 font-semibold">support@simplify-app.com</span>
                      <span className="text-[11px] text-slate-500 mt-1.5">{t('landing.replyUnder24h')}</span>
                    </a>
                  </div>

                  <div className="border-t border-slate-100 pt-4 text-center text-xs text-slate-400">
                    <p>{t('landing.companyFooterAddress')}</p>
                  </div>
                </>
              )}
            </div>

            <div className="border-t border-blue-200/80 px-5 py-3.5 bg-[#f0f6ff] button-section flex justify-end">
              <button
                onClick={() => setActiveModal(null)}
                className="bg-white hover:bg-black text-black hover:text-white border border-black text-xs font-bold px-4 h-8 rounded-xs transition-all cursor-pointer shadow-[0_1px_3px_rgba(0,0,0,0.12)]"
              >
                {t('landing.gotIt')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

import React from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronRight, FileText, PenTool, Cloud, Shield, Zap, Sparkles, Mic, CircleCheck, Lock, Star, X, MessageCircle, Mail } from 'lucide-react';
import SimplifyLogo from './SimplifyLogo';
import ChatbotWidget from './ChatbotWidget';
import { LanguageSelector } from './LanguageSelector';

const testimonials = [
  {
    name: "Kofi Mensah",
    role: "Avocat Associé, Cabinet Mensah & Diallo (Abidjan)",
    avatar: "https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=crop&q=80&w=120&h=120",
    text: "Simplify a complètement transformé la gestion des dossiers de notre cabinet. Plus besoin d'imprimer pour faire signer, la synchro cloud et la signature électronique intégrée nous font gagner un temps précieux chaque jour.",
    rating: 5
  },
  {
    name: "Dr. Fatoumata Diallo",
    role: "Médecin Généraliste, Centre Médical de Dakar",
    avatar: "https://images.unsplash.com/photo-1508214751196-bcfd4ca60f91?auto=format&fit=crop&q=80&w=120&h=120",
    text: "La dictée vocale de Simplify est d'une précision chirurgicale ! Je rédige mes comptes-rendus médicaux deux fois plus vite, tout en sachant que les ordonnances de mes patients restent hautement sécurisées.",
    rating: 5
  },
  {
    name: "Ousmane Kane",
    role: "Directeur Administratif & Financier, Sahel Corp",
    avatar: "https://images.unsplash.com/photo-1566492031773-4f4e44671857?auto=format&fit=crop&q=80&w=120&h=120",
    text: "La fluidité de l'interface et l'OCR intégré ont divisé par trois le temps de traitement de nos contrats types. C'est l'outil indispensable pour piloter nos équipes en Afrique de l'Ouest.",
    rating: 5
  },
  {
    name: "Kadiatou Touré",
    role: "Notaire Associée, Office Notarial de Bamako",
    avatar: "https://images.unsplash.com/photo-1531123897727-8f129e1688ce?auto=format&fit=crop&q=80&w=120&h=120",
    text: "Un outil d'une élégance rare et d'une efficacité redoutable pour sécuriser nos actes authentiques. Nos clients adorent pouvoir signer leurs documents de manière fluide depuis leur mobile.",
    rating: 5
  },
  {
    name: "Amadi Diop",
    role: "Consultant Senior, West Africa Partners",
    avatar: "https://images.unsplash.com/photo-1522075469751-3a6694fb2f61?auto=format&fit=crop&q=80&w=120&h=120",
    text: "De Conakry à Cotonou, Simplify facilite tous nos processus de validation de contrats. La signature manuscrite avec chiffrement de bout en bout nous apporte une sérénité totale.",
    rating: 5
  },
  {
    name: "Amina Sow",
    role: "Directrice des Ressources Humaines, Afritech Group",
    avatar: "https://images.unsplash.com/photo-1531746020798-e6953c6e8e04?auto=format&fit=crop&q=80&w=120&h=120",
    text: "La gestion dynamique des variables et la création simplifiée de modèles ont révolutionné l'onboarding de nos collaborateurs. Une suite logicielle d'un très haut niveau.",
    rating: 5
  },
  {
    name: "Jean-Baptiste Zongo",
    role: "Chef de Projet IT, Ouagadougou Tech",
    avatar: "https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?auto=format&fit=crop&q=80&w=120&h=120",
    text: "Un outil remarquable pour la centralisation de nos documents. La fiabilité du cloud et la gestion fine des permissions ont grandement amélioré notre productivité en équipe.",
    rating: 5
  },
  {
    name: "Chantal Mensah",
    role: "Directrice d'Agence Immobilière, Lomé",
    avatar: "https://images.unsplash.com/photo-1573497019940-1c28c88b4f3e?auto=format&fit=crop&q=80&w=120&h=120",
    text: "Depuis que nous utilisons Simplify pour nos baux, nos locataires signent directement depuis leur smartphone. Le processus est intuitif, rapide et parfaitement sécurisé.",
    rating: 5
  },
  {
    name: "Moussa Traoré",
    role: "Fondateur de StartUp, Cotonou",
    avatar: "https://images.unsplash.com/photo-1518020382113-a7e8fc38eac9?auto=format&fit=crop&q=80&w=120&h=120",
    text: "Je cherchais une solution complète pour la gestion administrative sans me ruiner. Simplify a dépassé toutes mes attentes, avec un support client particulièrement réactif.",
    rating: 5
  }
];

interface LandingPageProps {
  onStart: () => void;
}

export default function LandingPage({ onStart }: LandingPageProps) {
  const { t } = useTranslation();
  const [activeModal, setActiveModal] = React.useState<'legal' | 'privacy' | 'terms' | 'contact' | null>(null);
  const carouselRef = React.useRef<HTMLDivElement>(null);

  // Charger les avis utilisateurs personnalisés dynamiques
  const [allTestimonials, setAllTestimonials] = React.useState(() => {
    const defaultList = [...testimonials];
    try {
      const saved = localStorage.getItem("simplify_user_testimonials");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          // Filtrer les avis bloqués
          const activeParsed = parsed.filter((r: any) => !r.isBlocked);
          // Mettre les nouveaux avis en premier
          return [...activeParsed, ...defaultList];
        }
      }
    } catch (e) {
      console.error("Error reading simplify_user_testimonials from localStorage", e);
    }
    return defaultList;
  });

  React.useEffect(() => {
    const interval = setInterval(() => {
      if (carouselRef.current) {
        const { scrollLeft, scrollWidth, clientWidth } = carouselRef.current;
        const firstChild = carouselRef.current.children[0] as HTMLElement;
        if (firstChild) {
          const itemWidth = firstChild.offsetWidth + 24; // item width + 24px gap (gap-6)
          let nextScroll = scrollLeft + itemWidth;
          
          if (nextScroll + clientWidth >= scrollWidth + 10) {
            nextScroll = 0;
          }
          
          carouselRef.current.scrollTo({ left: nextScroll, behavior: 'smooth' });
        }
      }
    }, 10000); // 10 seconds
    
    return () => clearInterval(interval);
  }, [allTestimonials]);

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col font-sans">
      {/* Header */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3.5">
            <SimplifyLogo size={46} className="w-11.5 h-11.5" />
            <span className="font-extrabold text-2xl tracking-tight text-transparent bg-clip-text bg-gradient-to-r from-blue-600 via-sky-500 to-teal-500">Simplify</span>
          </div>
          <div className="flex items-center gap-3 sm:gap-4">
            <LanguageSelector variant="compact" />
            <button 
              onClick={onStart}
              className="text-sm font-semibold text-slate-600 hover:text-slate-900 transition-colors cursor-pointer hidden sm:inline-block"
            >
              {t("nav.login")}
            </button>
            <button 
              onClick={onStart}
              className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-md text-sm font-semibold shadow-sm transition-all flex items-center gap-2 cursor-pointer"
            >
              {t("landing.getStarted")} <ChevronRight size={16} />
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <main className="flex-1">
        <section className="relative overflow-hidden bg-white pt-16 pb-20 sm:pt-20 sm:pb-24 lg:pt-24 lg:pb-28 border-b border-slate-200">
          {/* Background grid lines */}
          <div className="absolute inset-0 bg-[linear-gradient(to_right,#f1f5f9_1px,transparent_1px),linear-gradient(to_bottom,#f1f5f9_1px,transparent_1px)] bg-[size:4rem_4rem] [mask-image:radial-gradient(ellipse_60%_50%_at_50%_0%,#000_70%,transparent_100%)] opacity-20"></div>
          
          <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="grid lg:grid-cols-12 gap-12 lg:gap-8 items-center">
              
              {/* Left Column: Headlines & Action buttons */}
              <div className="lg:col-span-6 text-center lg:text-left">
                <div className="inline-flex items-center gap-2 px-3 py-1 bg-blue-50 border border-blue-100 rounded-full text-blue-700 text-xs font-bold mb-6 uppercase tracking-wider">
                  <Sparkles size={14} className="text-blue-500 animate-pulse" />
                  <span>{t("landing.versionAI")}</span>
                </div>
                
                <h1 className="text-4xl sm:text-5xl md:text-6xl lg:text-5xl xl:text-6xl font-extrabold text-slate-900 tracking-tight mb-6 leading-tight">
                  {t("landing.heroTitle")}
                </h1>
                
                <p className="max-w-2xl mx-auto lg:mx-0 text-base sm:text-lg text-slate-600 mb-8 leading-relaxed">
                  {t("landing.heroSubtitle")}
                </p>
                
                <div className="flex flex-col sm:flex-row items-center justify-center lg:justify-start gap-4">
                  <button 
                    onClick={onStart}
                    className="w-full sm:w-auto bg-blue-600 hover:bg-blue-700 text-white px-8 py-3.5 rounded-xl text-base font-bold shadow-lg shadow-blue-600/20 hover:shadow-blue-600/30 transition-all flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {t("landing.accessApp")} <ChevronRight size={18} />
                  </button>
                  <a 
                    href="#features"
                    className="w-full sm:w-auto bg-white border border-slate-200 hover:border-slate-300 hover:bg-slate-50 text-slate-700 px-8 py-3.5 rounded-xl text-base font-bold transition-all flex items-center justify-center"
                  >
                    {t("landing.discover")}
                  </a>
                </div>

                {/* Micro social proof under buttons to balance empty space */}
                <div className="mt-8 pt-8 border-t border-slate-100 flex flex-wrap justify-center lg:justify-start items-center gap-x-6 gap-y-3">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-400 uppercase tracking-wider">
                    <CircleCheck size={15} className="text-emerald-500" />
                    <span>{t("landing.secure")}</span>
                  </div>
                  <div className="w-1 h-1 bg-slate-300 rounded-full hidden sm:block"></div>
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-400 uppercase tracking-wider">
                    <CircleCheck size={15} className="text-emerald-500" />
                    <span>{t("landing.cloudSync")}</span>
                  </div>
                  <div className="w-1 h-1 bg-slate-300 rounded-full hidden sm:block"></div>
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-400 uppercase tracking-wider">
                    <CircleCheck size={15} className="text-emerald-500" />
                    <span>{t("landing.offlineSupport")}</span>
                  </div>
                </div>
              </div>

              {/* Right Column: Premium CSS Dashboard Mockup (Solves empty space!) */}
              <div className="lg:col-span-6 relative w-full max-w-md sm:max-w-lg lg:max-w-none mx-auto">
                <div className="relative bg-slate-900/5 p-4 rounded-3xl border border-slate-200/50 backdrop-blur-sm shadow-xl overflow-hidden">
                  
                  {/* Decorative background light source */}
                  <div className="absolute -top-24 -right-24 w-48 h-48 bg-blue-500/10 blur-3xl rounded-full"></div>
                  <div className="absolute -bottom-24 -left-24 w-48 h-48 bg-teal-500/10 blur-3xl rounded-full"></div>
                  
                  {/* Mock Window Card */}
                  <div className="relative bg-white rounded-2xl shadow-2xl border border-slate-200/80 overflow-hidden">
                    {/* Window Header */}
                    <div className="bg-slate-50 border-b border-slate-200/80 px-4 py-3 flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <span className="w-3 h-3 rounded-full bg-rose-400 inline-block"></span>
                        <span className="w-3 h-3 rounded-full bg-amber-400 inline-block"></span>
                        <span className="w-3 h-3 rounded-full bg-emerald-400 inline-block"></span>
                      </div>
                      <div className="bg-white border border-slate-200/80 rounded px-4 py-1 text-[10px] text-slate-400 font-mono flex items-center gap-1">
                        <Lock size={10} className="text-slate-400" />
                        <span>simplify.app/editor/contrat-01</span>
                      </div>
                      <div className="w-10"></div>
                    </div>

                    {/* Window Body Layout */}
                    <div className="flex h-80">
                      {/* Mock Sidebar Tabs */}
                      <div className="w-14 bg-slate-950 border-r border-slate-900 flex flex-col items-center py-4 gap-4 shrink-0">
                        <div className="w-8 h-8 rounded-lg bg-blue-600/10 border border-blue-500/30 flex items-center justify-center text-blue-400">
                          <Mic size={16} className="animate-pulse" />
                        </div>
                        <div className="w-8 h-8 rounded-lg bg-slate-800 flex items-center justify-center text-slate-400">
                          <FileText size={16} />
                        </div>
                        <div className="w-8 h-8 rounded-lg bg-slate-800 flex items-center justify-center text-slate-400">
                          <PenTool size={16} />
                        </div>
                        <div className="w-8 h-8 rounded-lg bg-slate-800 flex items-center justify-center text-slate-400">
                          <Zap size={16} />
                        </div>
                      </div>

                      {/* Mock Workspace Paper */}
                      <div className="flex-1 bg-slate-50 p-4 overflow-hidden relative flex flex-col justify-between">
                        
                        {/* Paper Sheet */}
                        <div className="bg-white border border-slate-200 shadow-sm p-4 rounded-lg flex-1 flex flex-col justify-between relative overflow-hidden">
                          {/* Sheet Heading */}
                          <div>
                            <div className="w-24 h-2 bg-blue-600 rounded mb-2"></div>
                            <div className="w-48 h-3.5 bg-slate-800 rounded mb-4"></div>
                            <div className="space-y-1.5">
                              <div className="w-full h-1.5 bg-slate-200 rounded"></div>
                              <div className="w-11/12 h-1.5 bg-slate-200 rounded"></div>
                              <div className="w-10/12 h-1.5 bg-slate-200 rounded"></div>
                              <div className="w-full h-1.5 bg-slate-200 rounded"></div>
                            </div>
                          </div>

                          {/* Stamp & Signature area */}
                          <div className="flex items-end justify-between mt-4">
                            {/* Signature lines */}
                            <div className="space-y-1">
                              <div className="w-16 h-1 bg-slate-200 rounded"></div>
                              <div className="text-[7px] text-slate-400 font-bold uppercase">{t("landing.signedApproved")}</div>
                              {/* Blue ink signature loop */}
                              <div className="relative h-6 w-16">
                                <svg viewBox="0 0 100 40" fill="none" className="absolute inset-0 text-blue-600">
                                  <path d="M10,25 C30,5 40,35 60,15 C80,5 90,30 95,20" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
                                </svg>
                              </div>
                            </div>

                            {/* Red Round Stamp Seal */}
                            <div className="w-12 h-12 rounded-full border-2 border-dashed border-rose-500 flex flex-col items-center justify-center text-[5px] text-rose-500 font-bold tracking-tighter opacity-80 rotate-12 shrink-0">
                              <span>SIMPLIFY</span>
                              <div className="w-8 h-px bg-rose-500 my-0.5"></div>
                              <span>CERTIFIÉ</span>
                            </div>
                          </div>

                          {/* Accent watermark strip */}
                          <div className="absolute right-0 top-0 w-12 h-12 bg-gradient-to-tr from-transparent to-blue-500/10 rounded-bl-full"></div>
                        </div>

                      </div>
                    </div>

                    {/* Active Dictation Notification Widget */}
                    <div className="absolute bottom-4 right-4 bg-white border border-slate-200 shadow-xl rounded-xl p-3 flex items-center gap-3 max-w-[200px] border-l-4 border-l-blue-600 animate-bounce">
                      <div className="w-7 h-7 bg-blue-100 rounded-full flex items-center justify-center text-blue-600 animate-pulse shrink-0">
                        <Mic size={14} />
                      </div>
                      <div className="min-w-0">
                        <div className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Dictée Vocale</div>
                        <div className="text-[10px] font-bold text-slate-800 truncate">"...mon contrat pro"</div>
                      </div>
                    </div>

                    {/* Active Verification Status Widget */}
                    <div className="absolute top-20 -left-6 bg-slate-900 text-white rounded-xl py-2 px-3 flex items-center gap-2 shadow-xl border border-slate-800">
                      <div className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-ping"></div>
                      <span className="text-[9px] font-mono font-bold uppercase tracking-wider">Cloud synchronisé</span>
                    </div>

                  </div>
                </div>
              </div>

            </div>
          </div>
        </section>

        {/* Features Section */}
        <section id="features" className="py-20 bg-slate-50">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="text-center mb-16">
              <h2 className="text-3xl font-bold text-slate-900 tracking-tight">{t("landing.featuresTitle")}</h2>
              <p className="mt-4 text-slate-600 max-w-2xl mx-auto text-lg">
                {t("landing.featuresSubtitle")}
              </p>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-8">
              {/* Feature 1 */}
              <div className="bg-white p-8 rounded-2xl border border-slate-200 shadow-sm hover:shadow-md transition-shadow">
                <div className="w-12 h-12 bg-blue-100 text-blue-600 rounded-xl flex items-center justify-center mb-6">
                  <FileText size={24} />
                </div>
                <h3 className="text-xl font-bold text-slate-900 mb-3">{t("landing.feature1Title")}</h3>
                <p className="text-slate-600 leading-relaxed">
                  {t("landing.feature1Desc")}
                </p>
              </div>

              {/* Feature 2 */}
              <div className="bg-white p-8 rounded-2xl border border-slate-200 shadow-sm hover:shadow-md transition-shadow">
                <div className="w-12 h-12 bg-teal-100 text-teal-600 rounded-xl flex items-center justify-center mb-6">
                  <PenTool size={24} />
                </div>
                <h3 className="text-xl font-bold text-slate-900 mb-3">Signature Électronique</h3>
                <p className="text-slate-600 leading-relaxed">
                  Apposez vos tampons professionnels et signatures manuscrites directement sur le document avant export.
                </p>
              </div>

              {/* Feature 3 */}
              <div className="bg-white p-8 rounded-2xl border border-slate-200 shadow-sm hover:shadow-md transition-shadow">
                <div className="w-12 h-12 bg-indigo-100 text-indigo-600 rounded-xl flex items-center justify-center mb-6">
                  <Cloud size={24} />
                </div>
                <h3 className="text-xl font-bold text-slate-900 mb-3">{t("landing.feature3Title")}</h3>
                <p className="text-slate-600 leading-relaxed">
                  {t("landing.feature3Desc")}
                </p>
              </div>

              {/* Feature 4 */}
              <div className="bg-white p-8 rounded-2xl border border-slate-200 shadow-sm hover:shadow-md transition-shadow">
                <div className="w-12 h-12 bg-purple-100 text-purple-600 rounded-xl flex items-center justify-center mb-6">
                  <Shield size={24} />
                </div>
                <h3 className="text-xl font-bold text-slate-900 mb-3">{t("landing.feature4Title")}</h3>
                <p className="text-slate-600 leading-relaxed">
                  {t("landing.feature4Desc")}
                </p>
              </div>

              {/* Feature 5 */}
              <div className="bg-white p-8 rounded-2xl border border-slate-200 shadow-sm hover:shadow-md transition-shadow">
                <div className="w-12 h-12 bg-amber-100 text-amber-600 rounded-xl flex items-center justify-center mb-6">
                  <Zap size={24} />
                </div>
                <h3 className="text-xl font-bold text-slate-900 mb-3">{t("landing.feature5Title")}</h3>
                <p className="text-slate-600 leading-relaxed">
                  {t("landing.feature5Desc")}
                </p>
              </div>
              
               {/* Feature 6 */}
              <div className="bg-slate-900 p-8 rounded-2xl border border-slate-800 shadow-sm flex flex-col justify-center items-center text-center">
                <h3 className="text-xl font-bold text-white mb-4">{t("landing.feature6Title")}</h3>
                <button 
                  onClick={onStart}
                  className="bg-blue-600 hover:bg-blue-500 text-white px-6 py-3 rounded-lg text-sm font-bold shadow-sm transition-all w-full cursor-pointer"
                >
                  {t("landing.registerCTA")}
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Testimonials Marquee Section */}
        <section id="testimonials" className="py-20 bg-white border-b border-slate-200 overflow-hidden relative">
          <style dangerouslySetInnerHTML={{ __html: `
            .hide-scrollbar::-webkit-scrollbar {
              display: none;
            }
            .hide-scrollbar {
              -ms-overflow-style: none;
              scrollbar-width: none;
            }
          `}} />

          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mb-12">
            <div className="text-center">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-blue-50 border border-blue-100 rounded-full text-blue-700 text-xs font-bold uppercase tracking-wider mb-4">
                <Star size={12} className="fill-blue-500 text-blue-500 animate-pulse" />
                <span>{t("landing.testimonials")}</span>
              </span>
              <h2 className="text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight">
                {t("landing.testimonialsTitle")}
              </h2>
              <p className="mt-4 text-slate-600 max-w-2xl mx-auto text-lg">
                {t("landing.testimonialsSubtitle")}
              </p>
            </div>
          </div>

          <div className="relative w-full">
            {/* Elegant Fading Overlays on Left/Right */}
            <div className="absolute inset-y-0 left-0 w-12 sm:w-24 bg-gradient-to-r from-white via-white/80 to-transparent pointer-events-none z-10"></div>
            <div className="absolute inset-y-0 right-0 w-12 sm:w-24 bg-gradient-to-l from-white via-white/80 to-transparent pointer-events-none z-10"></div>

            {/* Track 1 (Manual Scroll with Auto-Play - Single Continuous Line) */}
            <div 
              ref={carouselRef}
              className="flex overflow-x-auto w-full relative gap-6 py-4 px-12 sm:px-24 snap-x snap-mandatory hide-scrollbar scroll-smooth"
            >
              {allTestimonials.map((item, idx) => (
                <div 
                  key={`t1-${idx}`}
                  className="w-[320px] sm:w-[420px] bg-slate-50 border border-slate-100 p-6 rounded-2xl shadow-sm hover:shadow-md hover:border-slate-200/80 transition-all duration-300 shrink-0 flex flex-col justify-between snap-center cursor-grab active:cursor-grabbing"
                >
                    <div>
                      <div className="flex gap-1 mb-4 text-amber-400">
                        {[...Array(item.rating)].map((_, i) => (
                          <Star key={i} size={15} className="fill-amber-400 text-amber-400" />
                        ))}
                      </div>
                      <p className="text-slate-600 text-sm italic leading-relaxed mb-6 font-medium">
                        "{item.text}"
                      </p>
                    </div>
                    <div className="flex items-center gap-3.5 pt-4 border-t border-slate-200/50">
                      <img 
                        src={item.avatar} 
                        alt={item.name}
                        referrerPolicy="no-referrer"
                        className="w-12 h-12 rounded-full object-cover border-2 border-white shadow-sm ring-2 ring-blue-500/10 shrink-0"
                      />
                      <div className="min-w-0">
                        <h4 className="font-bold text-slate-900 text-sm truncate">{item.name}</h4>
                        <p className="text-xs font-semibold text-blue-600 truncate">{item.role}</p>
                      </div>
                    </div>
                  </div>
                ))}
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="bg-white border-t border-slate-200 py-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col md:flex-row justify-between items-center gap-6">
          <div className="flex items-center gap-3.5">
            <SimplifyLogo size={36} className="w-9 h-9" />
            <span className="font-extrabold text-2xl tracking-tight text-transparent bg-clip-text bg-gradient-to-r from-blue-600 via-sky-500 to-teal-500">Simplify</span>
          </div>
          <p className="text-slate-500 text-sm">
            &copy; {new Date().getFullYear()} Simplify. {t("common.rightsReserved")}
          </p>
          <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-slate-500 justify-center md:justify-end">
            <button onClick={() => setActiveModal('legal')} className="hover:text-slate-900 transition-colors cursor-pointer">{t("common.legal")}</button>
            <button onClick={() => setActiveModal('privacy')} className="hover:text-slate-900 transition-colors cursor-pointer">{t("common.privacy")}</button>
            <button onClick={() => setActiveModal('terms')} className="hover:text-slate-900 transition-colors cursor-pointer">{t("common.terms")}</button>
            <button onClick={() => setActiveModal('contact')} className="hover:text-slate-900 transition-colors cursor-pointer">{t("common.contact")}</button>
          </div>
        </div>
      </footer>

      {/* Floating Chatbot Action Button */}
      <ChatbotWidget />

      {/* Modal System */}
      {activeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 md:p-10 bg-slate-900/60 backdrop-blur-sm" onClick={() => setActiveModal(null)}>
          <div 
            className="bg-white rounded-2xl shadow-xl border border-slate-100 max-w-2xl w-full max-h-[85vh] flex flex-col overflow-hidden relative"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="border-b border-slate-100 px-6 py-4 flex items-center justify-between bg-slate-50">
              <div className="flex items-center gap-2">
                <SimplifyLogo size={28} className="w-7 h-7" />
                <h3 className="font-extrabold text-lg sm:text-xl text-slate-900 tracking-tight">
                  {activeModal === 'legal' && t("common.legal")}
                  {activeModal === 'privacy' && t("common.privacy")}
                  {activeModal === 'terms' && t("common.terms")}
                  {activeModal === 'contact' && t("common.contact")}
                </h3>
              </div>
              <button 
                onClick={() => setActiveModal(null)}
                className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-200/50 transition-colors cursor-pointer"
                aria-label="Fermer"
              >
                <X size={20} />
              </button>
            </div>

            {/* Modal Body (Scrollable) */}
            <div className="p-6 overflow-y-auto space-y-6 text-slate-600 text-sm leading-relaxed">
              {activeModal === 'legal' && (
                <>
                  <section>
                    <h4 className="font-bold text-slate-900 text-base mb-2">1. Édition de la plateforme</h4>
                    <p>
                      L'application <strong>Simplify</strong> est éditée par la société Simplify Technologies Benin, Société par Actions Simplifiée (SAS) au capital de 5 000 000 FCFA.
                    </p>
                    <ul className="list-disc pl-5 mt-2 space-y-1">
                      <li><strong>Siège social</strong> : Quartier Cadjehoun, Avenue Jean-Paul II, Cotonou, Bénin.</li>
                      <li><strong>Enregistrement</strong> : Registre du Commerce et du Crédit Mobilier de Cotonou sous le numéro RCCM CI-COT-03-2026-B13-09412.</li>
                    </ul>
                  </section>

                  <section>
                    <h4 className="font-bold text-slate-900 text-base mb-2">2. Responsabilité éditoriale</h4>
                    <p>
                      <strong>Directeur de la publication</strong> : M. Salifou Adnan, en sa qualité de Directeur Général de Simplify Technologies Benin.
                    </p>
                    <p className="mt-1">
                      Pour toute question, réclamation ou signalement de contenu illicite, vous pouvez nous écrire à l'adresse e-mail dédiée : <a href="mailto:support@simplify-app.com" className="text-blue-600 hover:underline font-semibold">support@simplify-app.com</a>.
                    </p>
                  </section>

                  <section>
                    <h4 className="font-bold text-slate-900 text-base mb-2">3. Hébergement de l'application</h4>
                    <p>
                      La plateforme Simplify et l'ensemble de ses infrastructures de stockage sécurisé sont hébergées par :
                    </p>
                    <p className="mt-1 font-medium text-slate-800">
                      Google Cloud Platform, LLC (GCP)<br />
                      Adresse : 1600 Amphitheatre Parkway, Mountain View, CA 94043, USA.<br />
                      Serveurs localisés en zone sécurisée européenne et africaine.
                    </p>
                  </section>

                  <section>
                    <h4 className="font-bold text-slate-900 text-base mb-2">4. Propriété intellectuelle</h4>
                    <p>
                      L'ensemble du contenu de l'application, incluant sans limitation les logos, chartes graphiques, animations du logo, codes sources, technologies de signature manuscrite cryptographique, et algorithmes d'analyse vocale et de détection intelligente de variables, est la propriété exclusive de Simplify. Toute reproduction ou distribution sans accord écrit est passible de poursuites judiciaires.
                    </p>
                  </section>
                </>
              )}

              {activeModal === 'privacy' && (
                <>
                  <p className="text-slate-500 italic">
                    Dernière mise à jour : Juillet 2026. Chez Simplify, la protection de vos données professionnelles et de votre vie privée est notre priorité absolue.
                  </p>

                  <section>
                    <h4 className="font-bold text-slate-900 text-base mb-2">1. Données à caractère personnel collectées</h4>
                    <p>Nous collectons uniquement les informations indispensables au bon fonctionnement de notre service de traitement de documents :</p>
                    <ul className="list-disc pl-5 mt-2 space-y-1">
                      <li><strong>Identifiants de compte</strong> : Nom, prénom, adresse e-mail professionnelle.</li>
                      <li><strong>Contenu des documents</strong> : Textes rédigés, modèles de contrats, valeurs de variables personnalisées et signatures associées.</li>
                      <li><strong>Données de dictée vocale</strong> : Votre voix est convertie en texte instantanément sur nos serveurs de traitement de la parole, et le flux audio brut est immédiatement détruit après conversion sans être stocké.</li>
                    </ul>
                  </section>

                  <section>
                    <h4 className="font-bold text-slate-900 text-base mb-2">2. Chiffrement de bout en bout et stockage</h4>
                    <p>
                      Tous les documents créés et les tracés géométriques de signature manuscrite sont chiffrés sur nos serveurs à l'aide d'algorithmes de pointe (AES-256). Vos données ne sont à aucun moment lisibles par des tiers non autorisés, ni vendues à des régies publicitaires.
                    </p>
                  </section>

                  <section>
                    <h4 className="font-bold text-slate-900 text-base mb-2">3. Destinataires des données</h4>
                    <p>
                      Vos données personnelles restent confidentielles au sein de Simplify et ne sont en aucun cas transférées à des tiers, sauf obligation légale ou ordonnance judiciaire.
                    </p>
                  </section>

                  <section>
                    <h4 className="font-bold text-slate-900 text-base mb-2">4. Droits des utilisateurs</h4>
                    <p>
                      Conformément à la législation internationale sur la protection des données (RGPD) et aux réglementations locales de la CEDEAO, vous bénéficiez de droits d'accès, de rectification, de portabilité et de suppression de vos données. Pour exercer l'un de ces droits, vous pouvez contacter notre délégué à la protection des données par courriel à <a href="mailto:support@simplify-app.com" className="text-blue-600 hover:underline font-semibold">support@simplify-app.com</a>.
                    </p>
                  </section>
                </>
              )}

              {activeModal === 'terms' && (
                <>
                  <p className="text-slate-500 italic">
                    Bienvenue sur l'application Simplify. En accédant ou en utilisant nos services de rédaction et de signature, vous acceptez sans réserve les présentes conditions d'utilisation.
                  </p>

                  <section>
                    <h4 className="font-bold text-slate-900 text-base mb-2">1. Description du Service</h4>
                    <p>
                      Simplify est un outil logiciel complet d'édition de documents qui propose la gestion dynamique des variables contractuelles, la dictée de textes vocale haute fidélité, l'export PDF intelligent, et la signature manuscrite à valeur probatoire via une interface optimisée pour le bureau et le mobile.
                    </p>
                  </section>

                  <section>
                    <h4 className="font-bold text-slate-900 text-base mb-2">2. Conditions d'accès et sécurité</h4>
                    <p>
                      L'accès au service s'effectue via une authentification sécurisée par mot de passe. L'utilisateur est seul responsable de la protection de son mot de passe et de tout usage de son compte. Tout acte de piratage ou d'accès frauduleux entraînera la suppression immédiate du compte et d'éventuelles poursuites.
                    </p>
                  </section>

                  <section>
                    <h4 className="font-bold text-slate-900 text-base mb-2">3. Validité et valeur légale des signatures</h4>
                    <p>
                      Le module de signature de Simplify permet d'apposer une signature manuscrite numérisée et sécurisée sur vos documents. L'utilisateur reconnaît que l'utilisation de cet outil n'équivaut pas à une signature électronique qualifiée au sens européen strict mais constitue un accord de volonté valide pour les actes sous seing privé. Il incombe à l'utilisateur de vérifier l'adéquation de ce mode de signature avec la réglementation applicable à ses contrats.
                    </p>
                  </section>

                  <section>
                    <h4 className="font-bold text-slate-900 text-base mb-2">4. Limitation de responsabilité</h4>
                    <p>
                      Simplify met en œuvre tous les moyens nécessaires pour assurer la disponibilité de son service 24h/24 et 7j/7. Néanmoins, l'éditeur ne saurait être tenu pour responsable des interruptions temporaires liées à la maintenance technique ou des pannes d'infrastructure externe indépendantes de sa volonté.
                    </p>
                  </section>
                </>
              )}

              {activeModal === 'contact' && (
                <>
                  <div className="bg-blue-50/70 border border-blue-100 rounded-xl p-5 text-center flex flex-col items-center">
                    <div className="w-12 h-12 rounded-full bg-blue-100 flex items-center justify-center text-blue-600 mb-3">
                      <SimplifyLogo size={24} />
                    </div>
                    <h4 className="font-bold text-slate-900 text-base mb-1">Notre équipe est à votre écoute</h4>
                    <p className="text-slate-600 text-sm max-w-sm">
                      Une question technique ou besoin d'un forfait sur mesure ? Nous vous répondons rapidement.
                    </p>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-4">
                    {/* WhatsApp option */}
                    <a 
                      href="https://wa.me/2290191903566" 
                      target="_blank" 
                      rel="noopener noreferrer"
                      className="flex flex-col items-center p-5 bg-emerald-50 hover:bg-emerald-100/80 border border-emerald-100 rounded-2xl text-center transition-all group cursor-pointer"
                    >
                      <div className="w-12 h-12 rounded-full bg-emerald-500 flex items-center justify-center text-white mb-3 group-hover:scale-110 transition-transform">
                        <MessageCircle size={26} className="fill-white text-emerald-500" />
                      </div>
                      <span className="font-bold text-emerald-800 text-sm">Support WhatsApp</span>
                      <span className="text-emerald-600 text-xs mt-1 font-mono font-bold">+229 01 91 90 35 66</span>
                      <span className="text-xs text-slate-500 mt-2">Cliquez pour lancer la discussion</span>
                    </a>

                    {/* Email option */}
                    <a 
                      href="mailto:support@simplify-app.com"
                      className="flex flex-col items-center p-5 bg-blue-50 hover:bg-blue-100/80 border border-blue-100 rounded-2xl text-center transition-all group cursor-pointer"
                    >
                      <div className="w-12 h-12 rounded-full bg-blue-600 flex items-center justify-center text-white mb-3 group-hover:scale-110 transition-transform">
                        <Mail size={24} className="text-white" />
                      </div>
                      <span className="font-bold text-blue-800 text-sm">E-mail Officiel</span>
                      <span className="text-blue-600 text-xs mt-1 font-semibold">support@simplify-app.com</span>
                      <span className="text-xs text-slate-500 mt-2">Réponse sous 24h ouvrées</span>
                    </a>
                  </div>

                  <div className="border-t border-slate-100 pt-5 text-center text-xs text-slate-400">
                    <p>Simplify Technologies Benin — Cadjehoun, Cotonou, Bénin</p>
                  </div>
                </>
              )}
            </div>

            {/* Modal Footer */}
            <div className="border-t border-slate-100 px-6 py-4 bg-slate-50 flex justify-end">
              <button 
                onClick={() => setActiveModal(null)}
                className="bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold px-4 py-2 rounded-xl transition-all cursor-pointer shadow-sm"
              >
                Compris
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}


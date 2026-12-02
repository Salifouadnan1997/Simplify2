import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ArrowRight,
  Lock,
  MessageCircle,
  Mail,
  X,
  Sparkles,
} from "lucide-react";
import SimplifyLogo from "./SimplifyLogo";

export interface ToolHubItem {
  id: string;
  label: string;
  description: string;
  badge?: {
    text: string;
    type: "popular" | "new";
  };
  accentGradient: string;
  glowColor: string;
  borderHover: string;
  illustration: "studio_documentaire" | "templates" | "mail_merge" | "forms" | "marketplace" | "quiz" | "simplify_evaluation" | "translator" | "simplify_live" | "flybook" | "importer" | "assistant" | "summary" | "handwriting" | "excel" | "signature";
  cornerDecor?: "docs" | "chart" | "sparkles" | null;
}

interface ToolsHubSectionProps {
  onSelectTool: (toolId: string) => void;
  plan: string;
  isAdmin: boolean;
}

export const ToolsHubSection: React.FC<ToolsHubSectionProps> = ({
  onSelectTool,
  plan,
  isAdmin,
}) => {
  const { t } = useTranslation();
  const [isSupportModalOpen, setIsSupportModalOpen] = useState(false);

  const tools: ToolHubItem[] = [
    {
      id: "studio_documentaire",
      label: "Studio Documentaire",
      description: "Production autonome de documents longs (mémoires, études de faisabilité, business plans, 10–150 pages).",
      badge: { text: t("toolsHub.badgeNew"), type: "new" },
      accentGradient: "from-[#0F766E] via-[#0D9488] to-[#0F172A]",
      glowColor: "shadow-[0_14px_30px_-6px_rgba(13,148,136,0.45)]",
      borderHover: "hover:border-teal-400/90",
      illustration: "studio_documentaire",
      cornerDecor: "docs",
    },
    {
      id: "translator",
      label: t("toolsHub.translatorLabel"),
      description: t("toolsHub.translatorDesc"),
      badge: { text: t("toolsHub.badgeNew"), type: "new" },
      accentGradient: "from-[#2563EB] via-[#4F46E5] to-[#7C3AED]",
      glowColor: "shadow-[0_14px_30px_-6px_rgba(79,70,229,0.45)]",
      borderHover: "hover:border-indigo-400/90",
      illustration: "translator",
      cornerDecor: "sparkles",
    },
    {
      id: "simplify_live",
      label: t("toolsHub.liveLabel"),
      description: t("toolsHub.liveDesc"),
      badge: { text: t("toolsHub.badgeNew"), type: "new" },
      accentGradient: "from-[#0F172A] via-[#312E81] to-[#4F46E5]",
      glowColor: "shadow-[0_14px_30px_-6px_rgba(49,46,129,0.45)]",
      borderHover: "hover:border-indigo-400/90",
      illustration: "simplify_live",
      cornerDecor: "sparkles",
    },
    {
      id: "quiz",
      label: t("toolsHub.learnLabel"),
      description: t("toolsHub.learnDesc"),
      badge: { text: t("toolsHub.badgeNew"), type: "new" },
      accentGradient: "from-[#3B82F6] via-[#2563EB] to-[#1D4ED8]",
      glowColor: "shadow-[0_14px_30px_-6px_rgba(37,99,235,0.45)]",
      borderHover: "hover:border-blue-400/90",
      illustration: "quiz",
      cornerDecor: "sparkles",
    },
    {
      id: "simplify_evaluation",
      label: t("toolsHub.evalLabel"),
      description: t("toolsHub.evalDesc"),
      badge: { text: t("toolsHub.badgeNew"), type: "new" },
      accentGradient: "from-[#0F172A] via-[#1E3A8A] to-[#059669]",
      glowColor: "shadow-[0_14px_30px_-6px_rgba(5,150,105,0.42)]",
      borderHover: "hover:border-emerald-400/90",
      illustration: "simplify_evaluation",
      cornerDecor: "sparkles",
    },
    {
      id: "templates",
      label: t("toolsHub.templatesLabel"),
      description: t("toolsHub.templatesDesc"),
      badge: { text: t("toolsHub.badgeNew"), type: "new" },
      accentGradient: "from-[#38BDF8] via-[#2563EB] to-[#1E3A8A]",
      glowColor: "shadow-[0_14px_30px_-6px_rgba(37,99,235,0.45)]",
      borderHover: "hover:border-blue-400/90",
      illustration: "templates",
      cornerDecor: "docs",
    },
    {
      id: "mail_merge",
      label: "Publipostage",
      description: "Générez automatiquement vos certificats, diplômes et documents personnalisés en lot (le nommé / la nommée).",
      badge: { text: t("toolsHub.badgeNew"), type: "new" },
      accentGradient: "from-[#0F766E] via-[#047857] to-[#065F46]",
      glowColor: "shadow-[0_14px_30px_-6px_rgba(4,120,87,0.42)]",
      borderHover: "hover:border-emerald-400/90",
      illustration: "mail_merge",
      cornerDecor: "docs",
    },
    {
      id: "signature",
      label: t("toolsHub.signatureLabel"),
      description: t("toolsHub.signatureDesc"),
      badge: { text: t("toolsHub.badgePopular"), type: "popular" },
      accentGradient: "from-[#818CF8] via-[#6366F1] to-[#4338CA]",
      glowColor: "shadow-[0_14px_30px_-6px_rgba(99,102,241,0.42)]",
      borderHover: "hover:border-indigo-300/90",
      illustration: "signature",
      cornerDecor: "sparkles",
    },
    {
      id: "flybook",
      label: t("toolsHub.flybookLabel"),
      description: t("toolsHub.flybookDesc"),
      badge: { text: t("toolsHub.badgeNew"), type: "new" },
      accentGradient: "from-[#6366F1] via-[#4F46E5] to-[#312E81]",
      glowColor: "shadow-[0_14px_30px_-6px_rgba(79,70,229,0.45)]",
      borderHover: "hover:border-indigo-400/90",
      illustration: "flybook",
      cornerDecor: "docs",
    },
    {
      id: "forms",
      label: t("toolsHub.formsLabel"),
      description: t("toolsHub.formsDesc"),
      badge: { text: t("toolsHub.badgePopular"), type: "popular" },
      accentGradient: "from-[#22B8FF] via-[#2B66F6] to-[#5B46F5]",
      glowColor: "shadow-[0_14px_30px_-6px_rgba(43,102,246,0.45)]",
      borderHover: "hover:border-blue-300/90",
      illustration: "forms",
      cornerDecor: "sparkles",
    },
    {
      id: "marketplace",
      label: t("toolsHub.marketplaceLabel"),
      description: t("toolsHub.marketplaceDesc"),
      badge: { text: t("toolsHub.badgeNew"), type: "new" },
      accentGradient: "from-[#12E6A5] via-[#10B981] to-[#059669]",
      glowColor: "shadow-[0_14px_30px_-6px_rgba(16,185,129,0.42)]",
      borderHover: "hover:border-emerald-300/90",
      illustration: "marketplace",
      cornerDecor: null,
    },
    {
      id: "importer",
      label: t("toolsHub.importerLabel"),
      description: t("toolsHub.importerDesc"),
      accentGradient: "from-[#FFB52E] via-[#F97316] to-[#EA580C]",
      glowColor: "shadow-[0_14px_30px_-6px_rgba(249,115,22,0.42)]",
      borderHover: "hover:border-orange-300/90",
      illustration: "importer",
      cornerDecor: "docs",
    },
    {
      id: "assistant",
      label: t("toolsHub.assistantHubLabel"),
      description: t("toolsHub.assistantDesc"),
      accentGradient: "from-[#B45AF9] via-[#8B3DFF] to-[#6821E8]",
      glowColor: "shadow-[0_14px_30px_-6px_rgba(139,61,255,0.42)]",
      borderHover: "hover:border-purple-300/90",
      illustration: "assistant",
      cornerDecor: "chart",
    },
    {
      id: "summary",
      label: t("toolsHub.summaryLabel"),
      description: t("toolsHub.summaryDesc"),
      accentGradient: "from-[#06B6D4] via-[#0284C7] to-[#1D4ED8]",
      glowColor: "shadow-[0_14px_30px_-6px_rgba(2,132,199,0.4)]",
      borderHover: "hover:border-cyan-300/90",
      illustration: "summary",
      cornerDecor: null,
    },
    {
      id: "handwriting",
      label: t("toolsHub.handwritingLabel"),
      description: t("toolsHub.handwritingDesc"),
      accentGradient: "from-[#FB7185] via-[#E11D48] to-[#BE123C]",
      glowColor: "shadow-[0_14px_30px_-6px_rgba(225,29,72,0.38)]",
      borderHover: "hover:border-rose-300/90",
      illustration: "handwriting",
      cornerDecor: null,
    },
    {
      id: "excel",
      label: t("toolsHub.excelLabel"),
      description: t("toolsHub.excelDesc"),
      accentGradient: "from-[#34D399] via-[#10B981] to-[#047857]",
      glowColor: "shadow-[0_14px_30px_-6px_rgba(16,185,129,0.38)]",
      borderHover: "hover:border-teal-300/90",
      illustration: "excel",
      cornerDecor: null,
    },
  ];

  const renderTool3DIllustration = (type: ToolHubItem["illustration"]) => {
    switch (type) {
      case "templates":
        return (
          <svg viewBox="0 0 64 64" className="w-11 h-11 sm:w-12 sm:h-12 drop-shadow-[0_6px_10px_rgba(0,0,0,0.24)]">
            {/* Back Gold Certificate Card */}
            <rect x="18" y="9" width="32" height="38" rx="5" fill="#FDE047" opacity="0.85" transform="rotate(8 34 28)" />
            {/* Front CV & Document Template Card */}
            <rect x="13" y="12" width="34" height="42" rx="6" fill="#FFFFFF" />
            {/* Blue Header Wave */}
            <path d="M13 18C13 14.6863 15.6863 12 19 12H41C44.3137 12 47 14.6863 47 18V23H13V18Z" fill="#1D4ED8" />
            {/* Avatar circle */}
            <circle cx="22" cy="23" r="5" fill="#38BDF8" stroke="#FFFFFF" strokeWidth="2" />
            {/* Template layout blocks */}
            <rect x="18" y="32" width="10" height="16" rx="2" fill="#DBEAFE" />
            <rect x="31" y="32" width="12" height="3.2" rx="1.5" fill="#1E3A8A" />
            <rect x="31" y="38" width="10" height="3" rx="1.5" fill="#60A5FA" />
            <rect x="31" y="44" width="12" height="3" rx="1.5" fill="#93C5FD" />
            {/* Gold Seal Star */}
            <circle cx="46" cy="46" r="7" fill="#F59E0B" stroke="#FFFFFF" strokeWidth="1.5" />
          </svg>
        );
      case "forms":
        return (
          <svg viewBox="0 0 64 64" className="w-11 h-11 sm:w-12 sm:h-12 drop-shadow-[0_6px_10px_rgba(0,0,0,0.22)]">
            <defs>
              <linearGradient id="docGradForms" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#FFFFFF" />
                <stop offset="100%" stopColor="#DBEAFE" />
              </linearGradient>
            </defs>
            {/* Back sheet */}
            <rect x="16" y="10" width="28" height="36" rx="5" fill="#93C5FD" opacity="0.55" transform="rotate(-6 30 28)" />
            {/* Main sheet */}
            <path d="M16 12C16 9.79086 17.7909 8 20 8H36L46 18V46C46 48.2091 44.2091 50 42 50H20C17.7909 50 16 48.2091 16 46V12Z" fill="url(#docGradForms)" />
            <path d="M36 8V15C36 16.6569 37.3431 18 39 18H46L36 8Z" fill="#93C5FD" />
            {/* Lines */}
            <rect x="22" y="23" width="16" height="3.2" rx="1.6" fill="#2563EB" />
            <rect x="22" y="30" width="12" height="3.2" rx="1.6" fill="#3B82F6" opacity="0.85" />
            <rect x="22" y="37" width="10" height="3.2" rx="1.6" fill="#60A5FA" opacity="0.85" />
            {/* Plus circle badge */}
            <circle cx="43" cy="43" r="10" fill="#1E40AF" opacity="0.25" />
            <circle cx="42" cy="42" r="9" fill="#FFFFFF" />
            <path d="M42 37.5V46.5M37.5 42H46.5" stroke="#1D4ED8" strokeWidth="3" strokeLinecap="round" />
          </svg>
        );
      case "marketplace":
        return (
          <svg viewBox="0 0 64 64" className="w-11 h-11 sm:w-12 sm:h-12 drop-shadow-[0_6px_10px_rgba(0,0,0,0.2)]">
            <defs>
              <linearGradient id="briefcaseGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#FFFFFF" />
                <stop offset="100%" stopColor="#D1FAE5" />
              </linearGradient>
            </defs>
            {/* Handle */}
            <path d="M24 19V15C24 12.7909 25.7909 11 28 11H36C38.2091 11 40 12.7909 40 15V19" stroke="#FFFFFF" strokeWidth="4" strokeLinecap="round" />
            {/* Briefcase body */}
            <rect x="11" y="18" width="42" height="32" rx="7" fill="url(#briefcaseGrad)" />
            {/* Top flap */}
            <path d="M11 25C11 21.134 14.134 18 18 18H46C49.866 18 53 21.134 53 25V29C53 31.2091 51.2091 33 49 33H15C12.7909 33 11 31.2091 11 29V25Z" fill="#FFFFFF" />
            <path d="M11 32H53" stroke="#10B981" strokeWidth="2.2" opacity="0.4" />
            {/* Clasp */}
            <rect x="28" y="29" width="8" height="7" rx="2.5" fill="#059669" />
          </svg>
        );
      case "importer":
        return (
          <svg viewBox="0 0 64 64" className="w-11 h-11 sm:w-12 sm:h-12 drop-shadow-[0_6px_10px_rgba(0,0,0,0.22)]">
            {/* Arrow shaft & head */}
            <path d="M32 13V39" stroke="#FFFFFF" strokeWidth="6.5" strokeLinecap="round" />
            <path d="M21 29L32 40L43 29" stroke="#FFFFFF" strokeWidth="6.5" strokeLinecap="round" strokeLinejoin="round" />
            {/* Tray */}
            <rect x="16" y="46" width="32" height="5.5" rx="2.75" fill="#FFFFFF" />
          </svg>
        );
      case "assistant":
        return (
          <svg viewBox="0 0 64 64" className="w-11 h-11 sm:w-12 sm:h-12 drop-shadow-[0_6px_10px_rgba(0,0,0,0.22)]">
            {/* 3D Bar chart matching reference screenshot */}
            <rect x="15" y="34" width="8" height="16" rx="3" fill="#F3E8FF" />
            <rect x="28" y="24" width="8" height="26" rx="3" fill="#FFFFFF" />
            <rect x="41" y="15" width="8" height="35" rx="3" fill="#FFFFFF" />
          </svg>
        );
      case "summary":
        return (
          <svg viewBox="0 0 64 64" className="w-11 h-11 sm:w-12 sm:h-12 drop-shadow-[0_6px_10px_rgba(0,0,0,0.22)]">
            <rect x="14" y="11" width="36" height="42" rx="6" fill="#FFFFFF" />
            <rect x="21" y="20" width="22" height="4" rx="2" fill="#0284C7" />
            <rect x="21" y="29" width="18" height="4" rx="2" fill="#38BDF8" />
            <rect x="21" y="38" width="13" height="4" rx="2" fill="#7DD3FC" />
            <circle cx="44" cy="42" r="8" fill="#FDE047" />
          </svg>
        );
      case "handwriting":
        return (
          <svg viewBox="0 0 64 64" className="w-11 h-11 sm:w-12 sm:h-12 drop-shadow-[0_6px_10px_rgba(0,0,0,0.22)]">
            <rect x="14" y="12" width="32" height="40" rx="5" fill="#FFFFFF" />
            <path d="M20 26C24 23 27 29 32 25" stroke="#E11D48" strokeWidth="3" strokeLinecap="round" />
            <path d="M20 35C25 33 28 37 35 34" stroke="#FB7185" strokeWidth="3" strokeLinecap="round" />
            {/* Stylus pen */}
            <path d="M36 42L49 17L54 20L41 45L35 47L36 42Z" fill="#FFE4E6" stroke="#FFFFFF" strokeWidth="1.5" />
          </svg>
        );
      case "excel":
        return (
          <svg viewBox="0 0 64 64" className="w-11 h-11 sm:w-12 sm:h-12 drop-shadow-[0_6px_10px_rgba(0,0,0,0.22)]">
            <rect x="13" y="13" width="38" height="38" rx="6" fill="#FFFFFF" />
            <path d="M13 25H51M13 37H51M28 13V51" stroke="#10B981" strokeWidth="3" />
          </svg>
        );
      case "signature":
        return (
          <svg viewBox="0 0 64 64" className="w-11 h-11 sm:w-12 sm:h-12 drop-shadow-[0_6px_10px_rgba(0,0,0,0.22)]">
            <path d="M14 45C20 36 25 46 31 39C36 33 39 42 50 35" stroke="#FFFFFF" strokeWidth="4" strokeLinecap="round" fill="none" />
            <path d="M35 28L45 14L51 19L41 33L33 36L35 28Z" fill="#FFFFFF" />
          </svg>
        );
      case "quiz":
        return (
          <div className="w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center text-3xl drop-shadow-[0_6px_10px_rgba(0,0,0,0.24)]">
            🧠
          </div>
        );
      case "translator":
        return (
          <div className="w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center text-3xl drop-shadow-[0_6px_10px_rgba(0,0,0,0.24)]">
            🌐
          </div>
        );
      case "simplify_live":
        return (
          <div className="w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center text-3xl drop-shadow-[0_6px_10px_rgba(0,0,0,0.24)]">
            🎙️
          </div>
        );
      case "flybook":
        return (
          <div className="w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center text-3xl drop-shadow-[0_6px_10px_rgba(0,0,0,0.24)]">
            📖
          </div>
        );
      case "simplify_evaluation":
        return (
          <div className="w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center text-3xl drop-shadow-[0_6px_10px_rgba(0,0,0,0.24)]">
            🎓
          </div>
        );
      case "mail_merge":
        return (
          <div className="w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center text-3xl drop-shadow-[0_6px_10px_rgba(0,0,0,0.24)]">
            📮
          </div>
        );
      case "studio_documentaire":
        return (
          <div className="w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center text-3xl drop-shadow-[0_6px_10px_rgba(0,0,0,0.24)]">
            📚
          </div>
        );
    }
  };

  return (
    <div className="w-full max-w-5xl mx-auto space-y-6 sm:space-y-8 pb-10 select-none">
      {/*Scoped animations respecting prefers-reduced-motion*/}
      <style>{`
        @keyframes simplifyFloatSlow {
          0%, 100% { transform: translateY(0px) rotate(0deg); }
          50% { transform: translateY(-6px) rotate(1.5deg); }
        }
        @keyframes simplifyFloatReverse {
          0%, 100% { transform: translateY(0px) rotate(0deg); }
          50% { transform: translateY(5px) rotate(-1.5deg); }
        }
        @keyframes simplifyCardEnter {
          from {
            opacity: 0;
            transform: translateY(14px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
        @media (prefers-reduced-motion: no-preference) {
          .simplify-float-slow {
            animation: simplifyFloatSlow 4.8s ease-in-out infinite;
          }
          .simplify-float-reverse {
            animation: simplifyFloatReverse 5.4s ease-in-out infinite;
          }
          .simplify-card-enter {
            animation: simplifyCardEnter 0.45s cubic-bezier(0.16, 1, 0.3, 1) both;
          }
        }
      `}</style>

      {/* ====================================================================
          1. GRANDE BANNIÈRE D'INTRODUCTION « NOS OUTILS 🚀 »
         ==================================================================== */}
      <section className="relative overflow-hidden rounded-[26px] sm:rounded-[32px] bg-gradient-to-br from-[#072B9B] via-[#1353E8] to-[#5236F4] text-white shadow-[0_20px_50px_-12px_rgba(19,83,232,0.45)] border border-white/15">
        {/* Background luminous halos & wave effects */}
        <div className="pointer-events-none absolute -top-24 -left-24 w-80 h-80 rounded-full bg-cyan-400/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-28 right-1/4 w-96 h-96 rounded-full bg-fuchsia-500/25 blur-3xl" />
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_75%_50%,rgba(255,255,255,0.16),transparent_60%)]" />

        {/* Subtle bottom wave curve */}
        <svg
          viewBox="0 0 1200 120"
          preserveAspectRatio="none"
          className="pointer-events-none absolute bottom-0 left-0 w-full h-7 sm:h-10 text-[#F4F7FE] dark:text-slate-950 opacity-20"
        >
          <path
            d="M0,64 C320,120 520,10 1200,80 L1200,120 L0,120 Z"
            fill="currentColor"
          />
        </svg>

        <div className="relative z-10 px-6 py-7 sm:px-10 sm:py-9 lg:px-12 lg:py-10 flex flex-col md:flex-row items-center justify-between gap-7 md:gap-6">
          {/* Left Content: Title, Description, CTA */}
          <div className="w-full md:max-w-[54%] text-left space-y-3.5 sm:space-y-4">
            <h2 className="text-2xl sm:text-4xl lg:text-[42px] font-extrabold tracking-tight leading-tight flex items-center gap-3">
              <span>{t("toolsHub.heroTitle")}</span>
              <span className="inline-block simplify-float-slow drop-shadow-[0_6px_12px_rgba(0,0,0,0.3)]">
                🚀
              </span>
            </h2>

            <p className="text-sm sm:text-base lg:text-[17px] text-blue-100/95 font-medium leading-relaxed max-w-lg">
              {t("toolsHub.heroSubtitle")}
            </p>

            <div className="pt-1.5">
              <button
                type="button"
                data-no-dark-click="true"
                onClick={() => {
                  const gridEl = document.getElementById("simplify-tools-grid");
                  if (gridEl) {
                    gridEl.scrollIntoView({ behavior: "smooth", block: "start" });
                  }
                }}
                className="group inline-flex items-center gap-2.5 px-6 py-3 rounded-full bg-white text-[#0B35A8] hover:bg-blue-50 font-extrabold text-xs sm:text-sm shadow-[0_10px_25px_rgba(0,0,0,0.2)] hover:shadow-[0_14px_30px_rgba(0,0,0,0.28)] active:scale-95 transition-all cursor-pointer"
              >
                <span>{t("toolsHub.exploreToolsCta")}</span>
                <ArrowRight
                  size={16}
                  className="text-[#1353E8] group-hover:translate-x-1 transition-transform"
                />
              </button>
            </div>
          </div>

          {/* Right Content: 3D Tech Laptop Illustration with Simplify Logo & Floating 3D Badges */}
          <div className="w-full md:w-[46%] flex items-center justify-center relative min-h-[180px] sm:min-h-[210px]">
            {/* Glowing orbital ellipse ring */}
            <div className="pointer-events-none absolute w-64 sm:w-80 h-24 sm:h-28 rounded-full border-2 border-cyan-300/40 shadow-[0_0_25px_rgba(103,232,249,0.45)] -rotate-6" />

            {/* Floating 3D Badge 1: Top-Left Purple Briefcase */}
            <div className="simplify-float-slow absolute -top-2 left-3 sm:left-6 z-20 w-13 h-13 sm:w-15 sm:h-15 rounded-2xl bg-gradient-to-br from-[#C4B5FD] via-[#8B5CF6] to-[#5B21B6] p-0.5 shadow-[0_12px_24px_rgba(76,29,149,0.5)] -rotate-12">
              <div className="w-full h-full rounded-[14px] bg-gradient-to-br from-white/30 to-transparent flex items-center justify-center">
                <svg viewBox="0 0 40 40" className="w-8 h-8 drop-shadow">
                  <path d="M15 13V11C15 9.89543 15.8954 9 17 9H23C24.1046 9 25 9.89543 25 11V13" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" />
                  <rect x="8" y="13" width="24" height="18" rx="4" fill="#1E1B4B" opacity="0.2" />
                  <rect x="8" y="12" width="24" height="18" rx="4" fill="#3B82F6" />
                  <path d="M8 17H32" stroke="#93C5FD" strokeWidth="1.5" />
                  <rect x="18" y="15.5" width="4" height="4" rx="1" fill="#FDE047" />
                </svg>
              </div>
            </div>

            {/* Floating 3D Badge 2: Top-Right Cyan Document */}
            <div className="simplify-float-reverse absolute -top-3 right-3 sm:right-5 z-20 w-11 h-11 sm:w-13 sm:h-13 rounded-2xl bg-gradient-to-br from-[#67E8F9] via-[#0EA5E9] to-[#1D4ED8] p-0.5 shadow-[0_12px_24px_rgba(14,165,233,0.45)] rotate-12">
              <div className="w-full h-full rounded-[14px] bg-gradient-to-br from-white/30 to-transparent flex items-center justify-center">
                <svg viewBox="0 0 40 40" className="w-7 h-7 drop-shadow">
                  <rect x="11" y="8" width="18" height="24" rx="3" fill="#FFFFFF" />
                  <rect x="14" y="13" width="10" height="2.5" rx="1.2" fill="#0284C7" />
                  <rect x="14" y="18" width="12" height="2.5" rx="1.2" fill="#38BDF8" />
                  <rect x="14" y="23" width="8" height="2.5" rx="1.2" fill="#7DD3FC" />
                </svg>
              </div>
            </div>

            {/* Floating 3D Badge 3: Bottom-Right Gold/Green Chart */}
            <div className="simplify-float-slow absolute bottom-1 right-2 sm:right-4 z-20 w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-gradient-to-br from-[#FDE047] via-[#F59E0B] to-[#D97706] p-0.5 shadow-[0_12px_24px_rgba(217,119,6,0.5)] rotate-12">
              <div className="w-full h-full rounded-[14px] bg-gradient-to-br from-white/35 to-transparent flex items-center justify-center">
                <svg viewBox="0 0 40 40" className="w-7 h-7 drop-shadow">
                  <rect x="10" y="22" width="5" height="9" rx="1.5" fill="#15803D" />
                  <rect x="17.5" y="16" width="5" height="15" rx="1.5" fill="#16A34A" />
                  <rect x="25" y="11" width="5" height="20" rx="1.5" fill="#22C55E" />
                </svg>
              </div>
            </div>

            {/* Central 3D Laptop Illustration with Simplify "S" Logo */}
            <div className="relative z-10 w-56 sm:w-68">
              <svg viewBox="0 0 320 210" className="w-full h-auto drop-shadow-[0_18px_28px_rgba(4,12,48,0.55)]">
                <defs>
                  <linearGradient id="screenBg" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#07153B" />
                    <stop offset="60%" stopColor="#0D2970" />
                    <stop offset="100%" stopColor="#1E40AF" />
                  </linearGradient>
                  <linearGradient id="simplifyS" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#60A5FA" />
                    <stop offset="50%" stopColor="#3B82F6" />
                    <stop offset="100%" stopColor="#1D4ED8" />
                  </linearGradient>
                  <linearGradient id="metalBase" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#E2E8F0" />
                    <stop offset="50%" stopColor="#F8FAFC" />
                    <stop offset="100%" stopColor="#94A3B8" />
                  </linearGradient>
                </defs>

                {/* Laptop Screen Lid */}
                <path
                  d="M78 22 C78 15, 84 10, 91 11 L262 28 C269 29, 274 35, 272 42 L254 142 C253 148, 247 152, 240 151 L69 130 C63 129, 59 123, 60 117 Z"
                  fill="#CBD5E1"
                />
                <path
                  d="M82 26 C82 21, 86 17, 92 18 L256 34 C261 35, 265 39, 264 45 L247 137 C246 142, 241 145, 236 144 L73 124 C68 123, 65 119, 66 114 Z"
                  fill="url(#screenBg)"
                />

                {/* Screen Gloss Reflection */}
                <path
                  d="M90 20 L165 27 L115 128 L72 123 Z"
                  fill="#FFFFFF"
                  opacity="0.06"
                />

                {/* Glowing Simplify "S" Ribbon on Screen */}
                <g transform="translate(132, 46)">
                  <path
                    d="M42 12 C24 8, 12 18, 14 30 C16 42, 46 40, 48 54 C50 68, 34 78, 12 72"
                    stroke="url(#simplifyS)"
                    strokeWidth="16"
                    strokeLinecap="round"
                    fill="none"
                  />
                  <path
                    d="M42 12 C24 8, 12 18, 14 30 C16 42, 46 40, 48 54 C50 68, 34 78, 12 72"
                    stroke="#93C5FD"
                    strokeWidth="4"
                    strokeLinecap="round"
                    fill="none"
                    opacity="0.65"
                  />
                </g>

                {/* Laptop Keyboard Base (3D perspective) */}
                <path
                  d="M65 129 L248 148 L208 188 C201 194, 191 196, 180 194 L18 164 C11 162, 10 156, 16 151 Z"
                  fill="url(#metalBase)"
                />
                {/* Base Bottom Rim for 3D Thickness */}
                <path
                  d="M13 158 L180 190 C191 192, 201 190, 208 184 L248 148 L248 155 L209 192 C202 198, 191 200, 180 198 L14 166 Z"
                  fill="#64748B"
                />
                {/* Keyboard Grid */}
                <path
                  d="M68 136 L226 153 L198 176 L38 152 Z"
                  fill="#1E293B"
                />
                {/* Trackpad */}
                <path
                  d="M92 164 L136 171 L126 181 L82 173 Z"
                  fill="#94A3B8"
                  opacity="0.7"
                />
              </svg>
            </div>
          </div>
        </div>
      </section>

      {/* ====================================================================
          2. GRILLE DES CARTES DES OUTILS (COMPACTE : 3 PAR LIGNE SUR MOBILE)
         ==================================================================== */}
      <section
        id="simplify-tools-grid"
        className="grid grid-cols-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2.5 sm:gap-4 pt-1"
      >
        {tools.map((tool, index) => {
          const isLockedForFree =
            plan === "free" &&
            !isAdmin &&
            ["assistant", "summary"].includes(tool.id);

          return (
            <div
              key={tool.id}
              style={{ animationDelay: `${index * 45}ms` }}
              onClick={() => onSelectTool(tool.id)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onSelectTool(tool.id);
                }
              }}
              className={`simplify-card-enter group relative rounded-2xl sm:rounded-[22px] bg-gradient-to-b from-white to-[#F8FAFF] dark:from-slate-900 dark:to-slate-900/95 border border-slate-200/90 dark:border-slate-800 ${tool.borderHover} p-2.5 sm:p-4 shadow-[0_6px_20px_-8px_rgba(15,23,42,0.08)] hover:shadow-[0_14px_28px_-10px_rgba(37,99,235,0.18)] hover:-translate-y-0.5 active:scale-[0.98] transition-all duration-200 cursor-pointer flex flex-col items-center text-center justify-between gap-2`}
            >
              {/* Top-Right Compact Badge */}
              {tool.badge && (
                <div
                  className={`
                  ${
                    tool.badge.type === "popular"
                      ? "bg-gradient-to-r from-[#FF8A00] to-[#F97316] text-white"
                      : "bg-gradient-to-r from-[#00D68F] to-[#10B981] text-white"
                  }
                  absolute -top-2 right-2 px-1.5 sm:px-2.5 py-0.5 rounded-full text-[9px] sm:text-[10px] font-extrabold tracking-wide flex items-center gap-0.5 z-10 shadow-xs`}
                >
                  <span>{tool.badge.type === "popular" ? "🔥" : "★"}</span>
                  <span className="hidden sm:inline">{tool.badge.text}</span>
                </div>
              )}

              {!tool.badge && isLockedForFree && (
                <div className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[9px] font-bold inline-flex items-center gap-0.5">
                  <Lock size={9} />
                  <span>{t("toolsHub.badgePro")}</span>
                </div>
              )}

              {/* Compact Rounded Square with 3D Illustration */}
              <div className="relative shrink-0 mt-1">
                <div
                  className={`w-11 h-11 sm:w-14 sm:h-14 rounded-2xl bg-gradient-to-br ${tool.accentGradient} ${tool.glowColor} p-0.5 flex items-center justify-center group-hover:scale-105 transition-transform duration-200`}
                >
                  <div className="w-full h-full rounded-[14px] bg-gradient-to-b from-white/25 via-transparent to-black/10 flex items-center justify-center relative overflow-hidden scale-75 sm:scale-90">
                    <div className="pointer-events-none absolute -top-4 -left-4 w-12 h-10 rounded-full bg-white/25 blur-md" />
                    {renderTool3DIllustration(tool.illustration)}
                  </div>
                </div>
              </div>

              {/* Compact Tool Title & Optional Desktop Subtitle */}
              <div className="w-full min-w-0 flex-1 flex flex-col justify-center">
                <h3 className="text-[11px] sm:text-sm font-extrabold text-slate-900 dark:text-white group-hover:text-[#1353E8] dark:group-hover:text-blue-400 transition-colors leading-tight line-clamp-2">
                  {tool.label}
                </h3>
                <p className="hidden sm:line-clamp-2 text-[11px] text-slate-500 dark:text-slate-400 mt-1 leading-snug">
                  {tool.description}
                </p>
              </div>

              {/* Compact Bottom Action Pill */}
              <div className="w-full pt-1 flex items-center justify-center">
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#EEF4FF] dark:bg-slate-800 group-hover:bg-[#1353E8] text-[#1353E8] dark:text-blue-400 group-hover:text-white text-[10px] sm:text-[11px] font-extrabold transition-all">
                  <span>{t("toolsHub.openCta")}</span>
                  <ArrowRight size={11} className="group-hover:translate-x-0.5 transition-transform" />
                </span>
              </div>
            </div>
          );
        })}
      </section>

      {/* ====================================================================
          3. BANDEAU « BESOIN D'AIDE ? » EN BAS DE LA SECTION
         ==================================================================== */}
      <section className="relative overflow-hidden rounded-[26px] bg-gradient-to-r from-[#EEF4FF] via-[#F5F8FF] to-[#E8F0FE] dark:from-slate-900 dark:via-slate-900 dark:to-slate-800 border border-blue-200/70 dark:border-slate-800 px-5 py-5 sm:px-8 sm:py-6 shadow-[0_12px_32px_-12px_rgba(30,64,175,0.12)]">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-5">
          {/* Left: 3D Glowing Lightbulb + Text */}
          <div className="flex items-center gap-4 sm:gap-5 text-center sm:text-left flex-col sm:flex-row">
            {/* 3D Lightbulb SVG */}
            <div className="relative w-14 h-14 sm:w-16 sm:h-16 flex items-center justify-center shrink-0 simplify-float-slow">
              <div className="pointer-events-none absolute inset-0 rounded-full bg-amber-400/30 blur-xl" />
              <svg viewBox="0 0 64 64" className="w-14 h-14 drop-shadow-[0_6px_12px_rgba(245,158,11,0.4)]">
                <defs>
                  <radialGradient id="bulbGlow" cx="40%" cy="35%" r="65%">
                    <stop offset="0%" stopColor="#FEF08A" />
                    <stop offset="55%" stopColor="#FBBF24" />
                    <stop offset="100%" stopColor="#D97706" />
                  </radialGradient>
                </defs>
                {/* Rays */}
                <path d="M32 4V9M12 14L16 17M52 14L48 17M6 30H11M53 30H58" stroke="#F59E0B" strokeWidth="3" strokeLinecap="round" />
                {/* Bulb */}
                <path
                  d="M32 12C22.0589 12 14 20.0589 14 30C14 36.4 17.35 42.02 22.4 45.2C23.7 46.02 24.5 47.45 24.5 49V51H39.5V49C39.5 47.45 40.3 46.02 41.6 45.2C46.65 42.02 50 36.4 50 30C50 20.0589 41.9411 12 32 12Z"
                  fill="url(#bulbGlow)"
                />
                {/* Base */}
                <rect x="25" y="50" width="14" height="4" rx="2" fill="#475569" />
                <rect x="27" y="55" width="10" height="4" rx="2" fill="#334155" />
              </svg>
            </div>

            <div>
              <h3 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white">
                {t("toolsHub.needHelpTitle")}
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-0.5 font-medium">
                {t("toolsHub.needHelpSubtitle")}
              </p>
            </div>
          </div>

          {/* Center/Right: CTA Button + 3D Support Assistant Illustration */}
          <div className="flex items-center gap-4 sm:gap-6">
            <button
              type="button"
              data-no-dark-click="true"
              onClick={() => setIsSupportModalOpen(true)}
              className="group inline-flex items-center gap-2.5 px-6 py-3 rounded-full bg-gradient-to-r from-[#0B5CFF] to-[#1D4ED8] hover:from-[#084CD6] hover:to-[#1E40AF] text-white font-extrabold text-xs sm:text-sm shadow-[0_10px_24px_-4px_rgba(11,92,255,0.45)] hover:shadow-[0_14px_28px_-4px_rgba(11,92,255,0.6)] active:scale-95 transition-all cursor-pointer shrink-0"
            >
              <span>{t("toolsHub.contactSupportCta")}</span>
              <ArrowRight
                size={16}
                className="group-hover:translate-x-1 transition-transform"
              />
            </button>

            {/* 3D Support Assistant with Headset Illustration */}
            <div className="hidden sm:flex items-center justify-center w-16 h-16 shrink-0">
              <svg viewBox="0 0 80 80" className="w-16 h-16 drop-shadow-md">
                {/* Shoulders / Blue Blazer */}
                <path d="M16 74C16 59 27 52 40 52C53 52 64 59 64 74" fill="#1D4ED8" />
                <path d="M33 52L40 68L47 52" fill="#FFFFFF" />
                {/* Hair back */}
                <circle cx="40" cy="32" r="20" fill="#1E1B18" />
                {/* Head */}
                <circle cx="40" cy="34" r="14" fill="#8D5524" />
                {/* Smile & Eyes */}
                <circle cx="35" cy="32" r="1.8" fill="#1E1B18" />
                <circle cx="45" cy="32" r="1.8" fill="#1E1B18" />
                <path d="M35 39C37 41.5 43 41.5 45 39" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" fill="none" />
                {/* Blue Headset */}
                <path d="M24 34C24 23 31 16 40 16C49 16 56 23 56 34" stroke="#2563EB" strokeWidth="4" fill="none" />
                <rect x="21" y="29" width="6" height="11" rx="3" fill="#3B82F6" />
                <rect x="53" y="29" width="6" height="11" rx="3" fill="#3B82F6" />
                <path d="M55 38C55 43 49 45 43 45" stroke="#1E293B" strokeWidth="2.2" strokeLinecap="round" fill="none" />
              </svg>
            </div>
          </div>
        </div>
      </section>

      {/* ====================================================================
          MODAL OFFICIEL DE SUPPORT SIMPLIFY (WhatsApp + E-mail)
         ==================================================================== */}
      {isSupportModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-lg w-full overflow-hidden shadow-2xl border border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <Sparkles size={18} className="text-blue-600" />
                <h3 className="font-extrabold text-slate-900 dark:text-white text-base">
                  {t("toolsHub.supportModalTitle")}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsSupportModalOpen(false)}
                className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 flex items-center justify-center text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-6 space-y-5">
              <div className="bg-blue-50/70 dark:bg-blue-950/40 border border-blue-100 dark:border-blue-900 rounded-2xl p-5 text-center flex flex-col items-center">
                <div className="w-12 h-12 rounded-full bg-blue-100 dark:bg-blue-900/60 flex items-center justify-center text-blue-600 mb-3">
                  <SimplifyLogo size={24} />
                </div>
                <h4 className="font-bold text-slate-900 dark:text-white text-base mb-1">
                  {t("landing.teamListeningTitle")}
                </h4>
                <p className="text-slate-600 dark:text-slate-300 text-sm max-w-sm">
                  {t("toolsHub.supportTeamSubtitle")}
                </p>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <a
                  href="https://wa.me/2290191903566"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex flex-col items-center p-5 bg-emerald-50 hover:bg-emerald-100/80 border border-emerald-200 rounded-2xl text-center transition-all group cursor-pointer"
                >
                  <div className="w-12 h-12 rounded-full bg-emerald-500 flex items-center justify-center text-white mb-3 group-hover:scale-110 transition-transform">
                    <MessageCircle size={26} className="fill-white text-emerald-500" />
                  </div>
                  <span className="font-bold text-emerald-900 text-sm">
                    {t("landing.whatsappSupport")}
                  </span>
                  <span className="text-emerald-700 text-xs mt-1 font-mono font-bold">
                    +229 01 91 90 35 66
                  </span>
                  <span className="text-xs text-slate-500 mt-2">
                    {t("toolsHub.clickToDiscuss")}
                  </span>
                </a>

                <a
                  href="mailto:support@simplify-app.com"
                  className="flex flex-col items-center p-5 bg-blue-50 hover:bg-blue-100/80 border border-blue-200 rounded-2xl text-center transition-all group cursor-pointer"
                >
                  <div className="w-12 h-12 rounded-full bg-blue-600 flex items-center justify-center text-white mb-3 group-hover:scale-110 transition-transform">
                    <Mail size={24} className="text-white" />
                  </div>
                  <span className="font-bold text-blue-900 text-sm">
                    {t("landing.officialEmail")}
                  </span>
                  <span className="text-blue-700 text-xs mt-1 font-semibold">
                    support@simplify-app.com
                  </span>
                  <span className="text-xs text-slate-500 mt-2">
                    {t("landing.replyUnder24h")}
                  </span>
                </a>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

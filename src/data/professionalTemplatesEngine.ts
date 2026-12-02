import {
  CERTIFICATE_TEMPLATES_30,
  EXTENDED_CERTIFICATE_ARCHETYPES,
  renderExtendedCertificatePage,
  type ExtendedCertificateArchetype,
} from "./certificateTemplatesCatalog";

export type SupportedTemplateLang = "fr" | "en" | "es" | "pt" | "de" | "it" | "ar" | "zh";

export interface TemplateLanguageMeta {
  code: SupportedTemplateLang;
  label: string;
  nativeLabel: string;
  dir: "ltr" | "rtl";
  flag: string;
  defaultFont: string;
}

export const TEMPLATE_LANGUAGES: TemplateLanguageMeta[] = [
  { code: "fr", label: "Français", nativeLabel: "Français", dir: "ltr", flag: "🇫🇷", defaultFont: "'Plus Jakarta Sans', sans-serif" },
  { code: "en", label: "Anglais", nativeLabel: "English", dir: "ltr", flag: "🇬🇧", defaultFont: "'Plus Jakarta Sans', sans-serif" },
  { code: "es", label: "Espagnol", nativeLabel: "Español", dir: "ltr", flag: "🇪🇸", defaultFont: "'Plus Jakarta Sans', sans-serif" },
  { code: "pt", label: "Portugais", nativeLabel: "Português", dir: "ltr", flag: "🇵🇹", defaultFont: "'Plus Jakarta Sans', sans-serif" },
  { code: "de", label: "Allemand", nativeLabel: "Deutsch", dir: "ltr", flag: "🇩🇪", defaultFont: "'Plus Jakarta Sans', sans-serif" },
  { code: "it", label: "Italien", nativeLabel: "Italiano", dir: "ltr", flag: "🇮🇹", defaultFont: "'Plus Jakarta Sans', sans-serif" },
  { code: "ar", label: "Arabe (RTL)", nativeLabel: "العربية", dir: "rtl", flag: "🇸🇦", defaultFont: "'Cairo', 'Plus Jakarta Sans', sans-serif" },
  { code: "zh", label: "Chinois", nativeLabel: "中文", dir: "ltr", flag: "🇨🇳", defaultFont: "'Noto Sans SC', 'Plus Jakarta Sans', sans-serif" },
];

export interface TemplateFormatSpec {
  id: string;
  label: string;
  dimensionsLabel: string;
  widthPx: number;
  heightPx: number;
  isPrintCard?: boolean;
  isVisualFormat?: boolean;
  badge?: string;
  bleedMm?: number;
  safeMarginMm?: number;
}

export const TEMPLATE_FORMATS: TemplateFormatSpec[] = [
  // 11 Éléments du Visuel (avec fond clair et cartes compactes)
  { id: "business-card", label: "Carte de visite pro", dimensionsLabel: "1050 × 600 px", widthPx: 1050, heightPx: 600, isPrintCard: true, isVisualFormat: true, badge: "Populaire", bleedMm: 3, safeMarginMm: 5 },
  { id: "web-banner", label: "Bannière web", dimensionsLabel: "1200 × 400 px", widthPx: 1200, heightPx: 400, isVisualFormat: true, bleedMm: 0, safeMarginMm: 10 },
  { id: "youtube-banner", label: "Bannière YouTube", dimensionsLabel: "2560 × 1440 px", widthPx: 2560, heightPx: 1440, isVisualFormat: true, badge: "Populaire", bleedMm: 0, safeMarginMm: 20 },
  { id: "social-square", label: "Post carré", dimensionsLabel: "1080 × 1080 px", widthPx: 1080, heightPx: 1080, isVisualFormat: true, bleedMm: 0, safeMarginMm: 12 },
  { id: "flyer-a5", label: "Affiche flyer", dimensionsLabel: "800 × 1200 px", widthPx: 800, heightPx: 1200, isVisualFormat: true, bleedMm: 3, safeMarginMm: 10 },
  { id: "id-badge-vertical", label: "Carte de visite verticale", dimensionsLabel: "600 × 1050 px", widthPx: 600, heightPx: 1050, isPrintCard: true, isVisualFormat: true, badge: "Nouveau", bleedMm: 3, safeMarginMm: 5 },
  { id: "linkedin-banner", label: "Bannière LinkedIn", dimensionsLabel: "1584 × 396 px", widthPx: 1584, heightPx: 396, isVisualFormat: true, badge: "Nouveau", bleedMm: 0, safeMarginMm: 10 },
  { id: "promo-banner", label: "Bannière promo", dimensionsLabel: "1200 × 628 px", widthPx: 1200, heightPx: 628, isVisualFormat: true, badge: "Nouveau", bleedMm: 0, safeMarginMm: 10 },
  { id: "short", label: "Short", dimensionsLabel: "1080 × 1920 px", widthPx: 1080, heightPx: 1920, isVisualFormat: true, badge: "Populaire", bleedMm: 0, safeMarginMm: 15 },
  { id: "story", label: "Story", dimensionsLabel: "1080 × 1920 px", widthPx: 1080, heightPx: 1920, isVisualFormat: true, badge: "Populaire", bleedMm: 0, safeMarginMm: 15 },
  { id: "tiktok", label: "TikTok", dimensionsLabel: "1080 × 1920 px", widthPx: 1080, heightPx: 1920, isVisualFormat: true, badge: "Populaire", bleedMm: 0, safeMarginMm: 15 },
  // Formats Documents Standards existants
  { id: "a4-portrait", label: "A4 Portrait", dimensionsLabel: "794 × 1122 px · 210 × 297 mm", widthPx: 800, heightPx: 1122, badge: "Standard", bleedMm: 3, safeMarginMm: 12 },
  { id: "a4-landscape", label: "A4 Paysage", dimensionsLabel: "1122 × 794 px · Certificat / Présentation", widthPx: 1122, heightPx: 794, bleedMm: 3, safeMarginMm: 12 },
  { id: "us-letter", label: "Lettre US", dimensionsLabel: "816 × 1056 px · 216 × 279 mm", widthPx: 816, heightPx: 1056, bleedMm: 3, safeMarginMm: 12 },
  { id: "us-legal", label: "Legal US", dimensionsLabel: "816 × 1344 px · 216 × 356 mm", widthPx: 816, heightPx: 1344, bleedMm: 3, safeMarginMm: 12 },
  { id: "a5-portrait", label: "A5 Livret", dimensionsLabel: "560 × 794 px · 148 × 210 mm", widthPx: 560, heightPx: 794, bleedMm: 3, safeMarginMm: 8 },
  { id: "a3-poster", label: "A3 Grand Format", dimensionsLabel: "1122 × 1587 px · 297 × 420 mm", widthPx: 1122, heightPx: 1587, bleedMm: 5, safeMarginMm: 15 },
];

export interface TemplateColorPalette {
  id: string;
  name: string;
  primary: string;
  secondary: string;
  accent: string;
  darkBg: string;
  lightBg: string;
  textMain: string;
  textMuted: string;
}

export const TEMPLATE_PALETTES: TemplateColorPalette[] = [
  {
    id: "royal-electric",
    name: "Bleu Électrique Simplify",
    primary: "#1353E8",
    secondary: "#0A2875",
    accent: "#00B4D8",
    darkBg: "#0B1938",
    lightBg: "#F0F6FF",
    textMain: "#0F172A",
    textMuted: "#475569",
  },
  {
    id: "obsidian-gold",
    name: "Obsidienne & Or Prestige",
    primary: "#D4AF37",
    secondary: "#111827",
    accent: "#F59E0B",
    darkBg: "#0F141C",
    lightBg: "#FFFBEB",
    textMain: "#111827",
    textMuted: "#6B7280",
  },
  {
    id: "emerald-corporate",
    name: "Émeraude Corporate",
    primary: "#059669",
    secondary: "#064E3B",
    accent: "#10B981",
    darkBg: "#052E24",
    lightBg: "#ECFDF5",
    textMain: "#0F172A",
    textMuted: "#475569",
  },
  {
    id: "amethyst-creative",
    name: "Améthyste & Violet",
    primary: "#6D28D9",
    secondary: "#3B0764",
    accent: "#A855F7",
    darkBg: "#1E1035",
    lightBg: "#F5F3FF",
    textMain: "#1E1B4B",
    textMuted: "#64748B",
  },
  {
    id: "coral-editorial",
    name: "Ambre & Corail Moderne",
    primary: "#EA580C",
    secondary: "#7C2D12",
    accent: "#F97316",
    darkBg: "#27120B",
    lightBg: "#FFF7ED",
    textMain: "#1C1917",
    textMuted: "#57534E",
  },
  {
    id: "navy-gold-seal",
    name: "Marine Impérial & Or",
    primary: "#1E3A8A",
    secondary: "#0F172A",
    accent: "#D97706",
    darkBg: "#0A192F",
    lightBg: "#F8FAFC",
    textMain: "#0F172A",
    textMuted: "#475569",
  },
  {
    id: "bordeaux-institutional",
    name: "Bordeaux Institutionnel",
    primary: "#9F1239",
    secondary: "#4C0519",
    accent: "#E11D48",
    darkBg: "#2A0812",
    lightBg: "#FFF1F2",
    textMain: "#1E293B",
    textMuted: "#64748B",
  },
  {
    id: "cyan-executive",
    name: "Azur & Cyan Technologie",
    primary: "#0284C7",
    secondary: "#0C4A6E",
    accent: "#06B6D4",
    darkBg: "#082F49",
    lightBg: "#F0F9FF",
    textMain: "#0F172A",
    textMuted: "#475569",
  },
  {
    id: "monochrome-minimal",
    name: "Monochrome Minimaliste",
    primary: "#18181B",
    secondary: "#27272A",
    accent: "#52525B",
    darkBg: "#09090B",
    lightBg: "#FAFAFA",
    textMain: "#09090B",
    textMuted: "#52525B",
  },
];

export type TemplateFamilyCode =
  | "ALL"
  | "A_CV"
  | "B_LETTERS"
  | "C_CARDS"
  | "D_CERTS"
  | "E_ADMIN"
  | "F_FINANCE"
  | "G_HR"
  | "H_REPORTS"
  | "I_LEGAL"
  | "J_ACADEMIC"
  | "K_MARKETING"
  | "L_CORPORATE"
  | "M_EVENTS"
  | "N_HOSPITALITY"
  | "O_REALESTATE"
  | "P_HEALTH"
  | "Q_PERSONAL";

export interface TemplateCategoryInfo {
  code: TemplateFamilyCode;
  shortLabel: string;
  fullLabel: string;
  description: string;
  subcategories: string[];
}

export const TEMPLATE_CATEGORIES: TemplateCategoryInfo[] = [
  {
    code: "ALL",
    shortLabel: "Tous les modèles",
    fullLabel: "Catalogue International Complet (A–Q)",
    description: "Explorez l'ensemble des modèles professionnels, multilingues et 100 % éditables.",
    subcategories: [],
  },
  {
    code: "A_CV",
    shortLabel: "A. CV & Carrières",
    fullLabel: "A. CV, carrières et recherche d'emploi",
    description: "CV modernes, classiques, minimalistes, exécutifs, développeurs, étudiants et portfolios.",
    subcategories: [
      "CV moderne",
      "CV professionnel classique",
      "CV élégant avec photographie",
      "CV sans photographie",
      "CV pour cadres et dirigeants",
      "CV pour développeurs & ingénieurs",
      "CV créatif & UX/UI",
      "CV étudiant & jeune diplômé",
      "CV académique & chercheur",
      "Portfolio & Fiche de compétences",
    ],
  },
  {
    code: "B_LETTERS",
    shortLabel: "B. Lettres & Courriers",
    fullLabel: "B. Lettres et correspondances professionnelles",
    description: "Lettres de motivation, recommandation, stage, démission, partenariat, réclamation et mise en demeure.",
    subcategories: [
      "Lettre de motivation",
      "Lettre de recommandation",
      "Lettre de demande de stage",
      "Lettre de candidature spontanée",
      "Lettre de démission",
      "Lettre commerciale & partenariat",
      "Lettre de demande de financement",
      "Lettre administrative & mise en demeure",
    ],
  },
  {
    code: "C_CARDS",
    shortLabel: "C. Cartes & Badges",
    fullLabel: "C. Cartes professionnelles et cartes d'identification",
    description: "Cartes de visite recto/verso, badges d'employés avec QR Code, cartes d'étudiant, membre et fidélité.",
    subcategories: [
      "Carte de visite recto verso",
      "Carte de visite premium",
      "Badge d'employé",
      "Carte d'étudiant & scolaire",
      "Badge d'événement & visiteur",
      "Carte de membre & fidélité",
    ],
  },
  {
    code: "D_CERTS",
    shortLabel: "D. Certificats & Attestations",
    fullLabel: "D. Certificats, diplômes et attestations",
    description: "Certificats de formation, réussite, excellence, attestations de stage, de travail et de présence.",
    subcategories: [
      "Certificat de formation",
      "Certificat de réussite",
      "Certificat d'excellence & mérite",
      "Attestation de stage",
      "Attestation de travail",
      "Diplôme de formation interne",
    ],
  },
  {
    code: "E_ADMIN",
    shortLabel: "E. Administratif",
    fullLabel: "E. Documents administratifs et professionnels",
    description: "Notes de service, procès-verbaux, comptes rendus, ordres de mission, convocations et bordereaux.",
    subcategories: [
      "Note de service",
      "Procès-verbal & Compte rendu",
      "Ordre de mission",
      "Convocation & Décision",
      "Bordereau de transmission",
      "Fiche de renseignements",
    ],
  },
  {
    code: "F_FINANCE",
    shortLabel: "F. Factures & Devis",
    fullLabel: "F. Documents commerciaux et financiers",
    description: "Factures professionnelles, pro forma, devis, reçus de paiement, bons de commande et budgets.",
    subcategories: [
      "Facture",
      "Facture pro forma",
      "Devis commercial",
      "Reçu de paiement & Quittance",
      "Bon de commande & livraison",
      "Budget prévisionnel & Trésorerie",
    ],
  },
  {
    code: "G_HR",
    shortLabel: "G. Ressources Humaines",
    fullLabel: "G. Documents RH et gestion du personnel",
    description: "Contrats de travail, fiches de poste, évaluations, demandes de congé, certificats de travail et organigrammes.",
    subcategories: [
      "Contrat de travail",
      "Fiche de poste",
      "Fiche d'évaluation",
      "Demande de congé & absence",
      "Certificat de travail & Solde",
      "Organigramme d'entreprise",
    ],
  },
  {
    code: "H_REPORTS",
    shortLabel: "H. Rapports & Études",
    fullLabel: "H. Rapports, études et documents techniques",
    description: "Rapports d'activité multipages, audits QHSE, cahiers des charges, études de marché et analyses SWOT.",
    subcategories: [
      "Rapport d'activité",
      "Rapport de stage & mission",
      "Rapport d'audit & QHSE",
      "Cahier des charges",
      "Étude de marché & SWOT",
      "Plan d'action & Feuille de route",
    ],
  },
  {
    code: "I_LEGAL",
    shortLabel: "I. Juridique & Contrats",
    fullLabel: "I. Documents juridiques et contractuels",
    description: "Contrats de prestation, NDA, partenariat, bail de location, CGV/CGU et conventions.",
    subcategories: [
      "Contrat de prestation de services",
      "Contrat de confidentialité (NDA)",
      "Contrat de partenariat",
      "Conditions générales de vente (CGV)",
      "Contrat de location",
      "Convention de stage",
    ],
  },
  {
    code: "J_ACADEMIC",
    shortLabel: "J. Scolaire & Université",
    fullLabel: "J. Documents scolaires, universitaires et pédagogiques",
    description: "Pages de garde de mémoire, bulletins scolaires, relevés de notes, plans de cours et certificats de scolarité.",
    subcategories: [
      "Page de garde de mémoire",
      "Bulletin scolaire & Relevé de notes",
      "Plan de cours & Fiche pédagogique",
      "Certificat de scolarité",
    ],
  },
  {
    code: "K_MARKETING",
    shortLabel: "K. Marketing & Pub",
    fullLabel: "K. Marketing, communication et publicité",
    description: "Flyers publicitaires, affiches événementielles, brochures, communiqués de presse et visuels sociaux.",
    subcategories: [
      "Flyer publicitaire",
      "Affiche événementielle",
      "Communiqué de presse",
      "Publication réseaux sociaux",
      "Catalogue & Brochure",
    ],
  },
  {
    code: "L_CORPORATE",
    shortLabel: "L. Entreprise & Gestion",
    fullLabel: "L. Documents d'entreprise et de gestion",
    description: "Business plans, profils d'entreprise, dossiers de financement, chartes graphiques et propositions.",
    subcategories: [
      "Business plan",
      "Profil & Présentation d'entreprise",
      "Dossier de financement",
      "Charte graphique & Manuel de marque",
    ],
  },
  {
    code: "M_EVENTS",
    shortLabel: "M. Événementiel",
    fullLabel: "M. Événementiel et invitations",
    description: "Invitations de conférence, mariage, cérémonie, programmes d'événement et tickets d'entrée.",
    subcategories: [
      "Invitation de conférence & séminaire",
      "Invitation de mariage & cérémonie",
      "Programme d'événement",
      "Ticket d'entrée",
    ],
  },
  {
    code: "N_HOSPITALITY",
    shortLabel: "N. Restauration & Hôtel",
    fullLabel: "N. Commerce, restauration et hôtellerie",
    description: "Menus de restaurant, cartes de boissons, fiches produits, bons cadeaux et fiches de réservation.",
    subcategories: [
      "Menu de restaurant",
      "Fiche produit & Catalogue",
      "Bon cadeau",
      "Fiche de réservation hôtelière",
    ],
  },
  {
    code: "O_REALESTATE",
    shortLabel: "O. Immobilier & BTP",
    fullLabel: "O. Immobilier et construction",
    description: "Fiches de bien immobilier, devis de travaux BTP, rapports de chantier et projets architecturaux.",
    subcategories: [
      "Fiche de bien immobilier",
      "Devis & Facture de travaux",
      "Rapport de chantier",
    ],
  },
  {
    code: "P_HEALTH",
    shortLabel: "P. Santé & Services",
    fullLabel: "P. Santé, bien-être et services",
    description: "Fiches de renseignements administratives, cartes de rendez-vous et brochures de sensibilisation.",
    subcategories: [
      "Fiche de renseignements client",
      "Carte & Fiche de rendez-vous",
      "Brochure de sensibilisation",
    ],
  },
  {
    code: "Q_PERSONAL",
    shortLabel: "Q. Vie Quotidienne",
    fullLabel: "Q. Modèles personnels et quotidiens",
    description: "Budgets familiaux, plannings hebdomadaires, listes d'objectifs, lettres personnelles et cartes de vœux.",
    subcategories: [
      "Budget familial",
      "Planning hebdomadaire",
      "Lettre & Invitation personnelle",
    ],
  },
];

export type AestheticStyleTag =
  | "Moderne"
  | "Minimaliste"
  | "Corporate"
  | "Luxe"
  | "Élégant"
  | "Institutionnel"
  | "Créatif"
  | "Géométrique"
  | "Éditorial"
  | "Académique"
  | "Technique"
  | "Tech"
  | "Commercial";

export type TemplateArchetype =
  | "cv_wave_sidebar"
  | "cv_royal_split"
  | "cv_executive_dark"
  | "cv_emerald_modern"
  | "cv_purple_tech"
  | "cv_coral_creative"
  | "cv_academic_clean"
  | "cv_swiss_grid"
  | "letter_wave_modern"
  | "letter_gold_seal"
  | "card_visit_recto_verso"
  | "card_modern_left_band"
  | "card_curved_wave_avatar"
  | "card_minimal_swiss_frame"
  | "card_vertical_pro_arch"
  | "card_harper_russo"
  | "card_juliana_luxury"
  | "card_dani_tech"
  | "card_kimberly_auto"
  | "card_murad_eco"
  | "card_vertical_botanical"
  | "card_vertical_monochrome"
  | "card_vertical_nodes"
  | "card_vertical_split_modern"
  | "badge_vertical_qr"
  | "certificate_landscape_gold"
  | "certificate_geometric_frame"
  | "certificate_sidebar_seal"
  | ExtendedCertificateArchetype
  | "invoice_navy_gold"
  | "report_multipage_cover"
  | "contract_multipage_legal"
  | "admin_official_memo"
  | "menu_gastronomic"
  | "flyer_event_promo"
  | "planner_grid_table"
  | "visual_youtube_banner"
  | "visual_story_reel"
  | "visual_social_square"
  | "visual_wide_banner";

export interface TemplateLayerAdjustment {
  id?: string;
  label?: string;
  x?: number; // px offset
  y?: number; // px offset
  scale?: number; // 0.5 to 2.0
  fontSizePx?: number; // direct font size px
  fontSizeDelta?: number; // px delta
  textColor?: string;
  bgColor?: string;
  borderColor?: string;
  borderRadius?: number;
  opacity?: number;
  hidden?: boolean;
  customText?: string;
}

export interface CustomFloatingLayer {
  id: string;
  type?: "text" | "badge" | "section";
  kind?: "text" | "badge" | "box" | string;
  label?: string;
  text: string;
  x: number;
  y: number;
  width?: number;
  fontSize?: number;
  fontSizePx?: number;
  fontWeight?: number | string;
  color?: string;
  textColor?: string;
  bgColor?: string;
  padding?: string;
  borderRadius?: number;
  borderRadiusPx?: number;
  pageIndex?: number;
}

export interface InvoiceItemRow {
  description: string;
  qty: number;
  unitPrice: number;
}

export interface ExperienceItem {
  role: string;
  company: string;
  period: string;
  bullets: string[];
}

export interface EducationItem {
  degree: string;
  school: string;
  period: string;
}

export interface SkillItem {
  name: string;
  level: number;
}

export interface CustomTemplateData {
  // Common / Identity
  fullName: string;
  jobTitle: string;
  tagline: string;
  phone: string;
  email: string;
  location: string;
  website: string;
  photoUrl: string;
  showPhoto: boolean;
  organizationName: string;
  organizationSub: string;
  // CV Specific
  profileSummary: string;
  experiences: ExperienceItem[];
  educations: EducationItem[];
  skills: SkillItem[];
  languagesList: string[];
  interestsList: string[];
  // Letter / Admin / Legal Specific
  recipientName: string;
  recipientRole: string;
  recipientOrg: string;
  documentDate: string;
  documentCity: string;
  subjectLine: string;
  referenceNumber: string;
  bodyParagraphs: string[];
  signatoryName: string;
  signatoryRole: string;
  // Certificate Specific
  certificateTitle: string;
  certificateSubtitle: string;
  recipientAwardName: string;
  achievementProgram: string;
  achievementDescription: string;
  // Card / Badge Specific
  badgeRoleLabel: string;
  matriculeId: string;
  qrPayload: string;
  // Invoice / Commercial Specific
  currency: string;
  taxRate: number;
  invoiceItems: InvoiceItemRow[];
  paymentTerms: string;
  // Interactive Section, Layer & Text Customizations
  layerAdjustments?: Record<string, TemplateLayerAdjustment>;
  customLayers?: CustomFloatingLayer[];
}

export interface ProfessionalTemplateItem {
  id: string;
  name: string;
  family: TemplateFamilyCode;
  subcategory: string;
  styleTag: AestheticStyleTag;
  archetype: TemplateArchetype;
  defaultPaletteId: string;
  defaultFormatId: string;
  pageCount: number;
  isFeatured?: boolean;
  isNew?: boolean;
  legalDisclaimer?: boolean;
  nonOfficialIdDisclaimer?: boolean;
  nonClinicalDisclaimer?: boolean;
  description: string;
  seedData: Partial<CustomTemplateData>;
}

/**
 * High-precision SVG Portrait Avatars (Data URLs) so templates never suffer from broken external URLs,
 * and users can replace them with their own uploaded photo in 1 click.
 */
export const BUILTIN_PORTRAIT_AVATARS: Record<string, string> = {
  male_exec_1: `data:image/svg+xml;utf8,${encodeURIComponent(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240">
      <defs>
        <linearGradient id="bg1" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#DBEAFE"/>
          <stop offset="100%" stop-color="#93C5FD"/>
        </linearGradient>
      </defs>
      <rect width="240" height="240" rx="120" fill="url(#bg1)"/>
      <!-- Suit shoulders -->
      <path d="M36 240 C42 178, 82 162, 120 162 C158 162, 198 178, 204 240 Z" fill="#0F172A"/>
      <!-- White shirt & tie -->
      <polygon points="98,162 120,218 142,162" fill="#FFFFFF"/>
      <polygon points="115,172 125,172 128,225 120,235 112,225" fill="#1D4ED8"/>
      <!-- Neck -->
      <rect x="102" y="135" width="36" height="34" rx="12" fill="#6F4228"/>
      <!-- Head -->
      <ellipse cx="120" cy="100" rx="42" ry="50" fill="#7C4A2D"/>
      <!-- Hair & Beard -->
      <path d="M78 92 C78 56, 162 56, 162 92 C156 72, 84 72, 78 92 Z" fill="#18181B"/>
      <path d="M84 118 C88 148, 152 148, 156 118 C150 136, 90 136, 84 118 Z" fill="#18181B" opacity="0.85"/>
      <!-- Glasses -->
      <rect x="89" y="88" width="26" height="17" rx="4" fill="none" stroke="#1E293B" stroke-width="3.5"/>
      <rect x="125" y="88" width="26" height="17" rx="4" fill="none" stroke="#1E293B" stroke-width="3.5"/>
      <line x1="115" y1="95" x2="125" y2="95" stroke="#1E293B" stroke-width="3.5"/>
      <!-- Eyes & Smile -->
      <circle cx="102" cy="96" r="3" fill="#111827"/>
      <circle cx="138" cy="96" r="3" fill="#111827"/>
      <path d="M106 122 Q120 131 134 122" fill="none" stroke="#FFFFFF" stroke-width="3.5" stroke-linecap="round"/>
    </svg>
  `)}`,
  female_exec_1: `data:image/svg+xml;utf8,${encodeURIComponent(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240">
      <defs>
        <linearGradient id="bg2" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#E0E7FF"/>
          <stop offset="100%" stop-color="#BFDBFE"/>
        </linearGradient>
      </defs>
      <rect width="240" height="240" rx="120" fill="url(#bg2)"/>
      <!-- Back hair -->
      <ellipse cx="120" cy="116" rx="58" ry="64" fill="#18181B"/>
      <!-- Blazer shoulders -->
      <path d="M38 240 C45 180, 82 165, 120 165 C158 165, 195 180, 202 240 Z" fill="#1E3A8A"/>
      <polygon points="96,165 120,214 144,165" fill="#F8FAFC"/>
      <!-- Neck -->
      <rect x="104" y="136" width="32" height="34" rx="12" fill="#824F33"/>
      <!-- Head -->
      <ellipse cx="120" cy="100" rx="39" ry="47" fill="#8D5538"/>
      <!-- Front hair -->
      <path d="M78 96 C80 54, 160 54, 162 96 C144 72, 102 72, 78 96 Z" fill="#18181B"/>
      <!-- Eyes & Warm Smile -->
      <circle cx="104" cy="98" r="3.2" fill="#111827"/>
      <circle cx="136" cy="98" r="3.2" fill="#111827"/>
      <path d="M105 120 Q120 131 135 120" fill="none" stroke="#FFFFFF" stroke-width="3.8" stroke-linecap="round"/>
    </svg>
  `)}`,
  female_green_2: `data:image/svg+xml;utf8,${encodeURIComponent(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240">
      <rect width="240" height="240" rx="120" fill="#D1FAE5"/>
      <ellipse cx="120" cy="112" rx="56" ry="60" fill="#1C1917"/>
      <path d="M38 240 C45 180, 82 165, 120 165 C158 165, 195 180, 202 240 Z" fill="#047857"/>
      <polygon points="98,165 120,212 142,165" fill="#FFFFFF"/>
      <rect x="104" y="136" width="32" height="34" rx="12" fill="#7C4A2D"/>
      <ellipse cx="120" cy="100" rx="38" ry="46" fill="#8D5538"/>
      <path d="M80 94 C82 54, 158 54, 160 94 C142 72, 100 72, 80 94 Z" fill="#1C1917"/>
      <circle cx="104" cy="98" r="3.2" fill="#111827"/>
      <circle cx="136" cy="98" r="3.2" fill="#111827"/>
      <path d="M106 120 Q120 130 134 120" fill="none" stroke="#FFFFFF" stroke-width="3.6" stroke-linecap="round"/>
    </svg>
  `)}`,
  male_gold_2: `data:image/svg+xml;utf8,${encodeURIComponent(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240">
      <rect width="240" height="240" rx="120" fill="#FEF3C7"/>
      <path d="M36 240 C42 178, 82 162, 120 162 C158 162, 198 178, 204 240 Z" fill="#111827"/>
      <polygon points="98,162 120,218 142,162" fill="#FFFFFF"/>
      <polygon points="115,172 125,172 128,225 120,235 112,225" fill="#D97706"/>
      <rect x="102" y="135" width="36" height="34" rx="12" fill="#6F4228"/>
      <ellipse cx="120" cy="100" rx="42" ry="50" fill="#7C4A2D"/>
      <path d="M78 90 C78 55, 162 55, 162 90 C154 72, 86 72, 78 90 Z" fill="#111827"/>
      <path d="M86 120 C90 146, 150 146, 154 120 C148 135, 92 135, 86 120 Z" fill="#111827"/>
      <circle cx="103" cy="96" r="3.2" fill="#111827"/>
      <circle cx="137" cy="96" r="3.2" fill="#111827"/>
      <path d="M107 122 Q120 130 133 122" fill="none" stroke="#FFFFFF" stroke-width="3.2" stroke-linecap="round"/>
    </svg>
  `)}`,
};

/**
 * International Translation Dictionary for Document Labels & Sections
 */
export interface I18nDocLabels {
  contact: string;
  profile: string;
  experience: string;
  education: string;
  skills: string;
  languages: string;
  interests: string;
  softSkills: string;
  recipient: string;
  sender: string;
  subject: string;
  reference: string;
  salutation: string;
  closing: string;
  awardedTo: string;
  forCompleting: string;
  dateLabel: string;
  directorLabel: string;
  signatureLabel: string;
  invoiceTitle: string;
  quoteTitle: string;
  receiptTitle: string;
  billedTo: string;
  descriptionCol: string;
  qtyCol: string;
  unitPriceCol: string;
  totalCol: string;
  subtotalLabel: string;
  taxLabel: string;
  grandTotalLabel: string;
  paymentTermsLabel: string;
  employeeBadge: string;
  rectoLabel: string;
  versoLabel: string;
  scanQrText: string;
  legalWarningBanner: string;
  nonOfficialCardBanner: string;
  nonClinicalHealthBanner: string;
  pageLabel: string;
  executiveSummary: string;
  keyObjectives: string;
  article1Title: string;
  article2Title: string;
  article3Title: string;
}

export const DOC_TRANSLATIONS: Record<SupportedTemplateLang, I18nDocLabels> = {
  fr: {
    contact: "Contact",
    profile: "Profil Professionnel",
    experience: "Expérience Professionnelle",
    education: "Formation Académique",
    skills: "Compétences Clés",
    languages: "Langues",
    interests: "Centres d'intérêt",
    softSkills: "Atouts & Qualités",
    recipient: "À l'attention de",
    sender: "Expéditeur",
    subject: "Objet",
    reference: "Réf.",
    salutation: "Madame, Monsieur,",
    closing: "Veuillez agréer, Madame, Monsieur, l'expression de mes salutations distinguées.",
    awardedTo: "Ce certificat est fièrement décerné à",
    forCompleting: "Pour avoir complété avec succès et excellence le programme",
    dateLabel: "Date d'émission",
    directorLabel: "La Direction Générale",
    signatureLabel: "Signature & Cachet",
    invoiceTitle: "FACTURE PROFESSIONNELLE",
    quoteTitle: "DEVIS COMMERCIAL",
    receiptTitle: "REÇU DE PAIEMENT",
    billedTo: "Facturé à",
    descriptionCol: "Désignation des prestations",
    qtyCol: "Qté",
    unitPriceCol: "Prix Unitaire",
    totalCol: "Total HT",
    subtotalLabel: "Sous-total HT",
    taxLabel: "TVA / Taxes",
    grandTotalLabel: "TOTAL TTC À PAYER",
    paymentTermsLabel: "Conditions de règlement",
    employeeBadge: "CARTE PROFESSIONNELLE",
    rectoLabel: "RECTO",
    versoLabel: "VERSO",
    scanQrText: "Scanner pour vérifier ou enregistrer le contact",
    legalWarningBanner: "MODÈLE INDICATIF : Ce document juridique type doit être adapté et vérifié par un professionnel du droit compétent avant signature.",
    nonOfficialCardBanner: "BADGE INTERNE D'ORGANISATION : Document strictement réservé à l'identification interne d'entreprise, d'établissement ou d'événement.",
    nonClinicalHealthBanner: "DOCUMENT ADMINISTRATIF & INFORMATIF : Ne constitue ni un diagnostic médical ni une prescription clinique.",
    pageLabel: "Page",
    executiveSummary: "Synthèse Exécutive & Résultats Clés",
    keyObjectives: "Indicateurs de Performance & Feuille de Route",
    article1Title: "Article 1 — Objet et Périmètre de la Mission",
    article2Title: "Article 2 — Obligations et Engagements des Parties",
    article3Title: "Article 3 — Conditions Financières, Durée et Confidentialité",
  },
  en: {
    contact: "Contact Details",
    profile: "Professional Profile",
    experience: "Work Experience",
    education: "Education & Degrees",
    skills: "Core Competencies",
    languages: "Languages",
    interests: "Interests",
    softSkills: "Leadership & Soft Skills",
    recipient: "Attention To",
    sender: "Sender",
    subject: "Subject",
    reference: "Ref.",
    salutation: "Dear Hiring Manager,",
    closing: "Sincerely, and with best regards,",
    awardedTo: "This certificate is proudly presented to",
    forCompleting: "For successfully completing with distinction the program",
    dateLabel: "Issue Date",
    directorLabel: "Executive Director",
    signatureLabel: "Authorized Signature",
    invoiceTitle: "COMMERCIAL INVOICE",
    quoteTitle: "BUSINESS QUOTATION",
    receiptTitle: "PAYMENT RECEIPT",
    billedTo: "Billed To",
    descriptionCol: "Service / Item Description",
    qtyCol: "Qty",
    unitPriceCol: "Unit Price",
    totalCol: "Line Total",
    subtotalLabel: "Subtotal",
    taxLabel: "Tax / VAT",
    grandTotalLabel: "TOTAL DUE",
    paymentTermsLabel: "Payment Terms",
    employeeBadge: "STAFF IDENTIFICATION",
    rectoLabel: "FRONT",
    versoLabel: "BACK",
    scanQrText: "Scan QR to verify or save vCard contact",
    legalWarningBanner: "TEMPLATE NOTICE: This legal template is provided for general guidance and should be reviewed by qualified legal counsel before execution.",
    nonOfficialCardBanner: "ORGANIZATIONAL BADGE: Strictly for internal corporate, campus, or event identification. Not a government ID.",
    nonClinicalHealthBanner: "ADMINISTRATIVE RECORD: For administrative and informational use only — not a medical diagnosis or prescription.",
    pageLabel: "Page",
    executiveSummary: "Executive Summary & Key Highlights",
    keyObjectives: "Key Performance Metrics & Strategic Roadmap",
    article1Title: "Article 1 — Scope of Services and Deliverables",
    article2Title: "Article 2 — Mutual Obligations and Standards",
    article3Title: "Article 3 — Compensation, Term, and Confidentiality",
  },
  es: {
    contact: "Contacto",
    profile: "Perfil Profesional",
    experience: "Experiencia Laboral",
    education: "Formación Académica",
    skills: "Competencias Clave",
    languages: "Idiomas",
    interests: "Intereses",
    softSkills: "Habilidades Personales",
    recipient: "Dirigido a",
    sender: "Remitente",
    subject: "Asunto",
    reference: "Ref.",
    salutation: "Estimado/a responsable,",
    closing: "Atentamente, reciba un cordial saludo,",
    awardedTo: "Este certificado se otorga con orgullo a",
    forCompleting: "Por haber completado con éxito y excelencia el programa",
    dateLabel: "Fecha de emisión",
    directorLabel: "Dirección General",
    signatureLabel: "Firma Autorizada",
    invoiceTitle: "FACTURA PROFESIONAL",
    quoteTitle: "PRESUPUESTO COMERCIAL",
    receiptTitle: "RECIBO DE PAGO",
    billedTo: "Facturado a",
    descriptionCol: "Descripción del servicio",
    qtyCol: "Cant.",
    unitPriceCol: "Precio Unit.",
    totalCol: "Importe",
    subtotalLabel: "Subtotal",
    taxLabel: "IVA / Impuestos",
    grandTotalLabel: "TOTAL A PAGAR",
    paymentTermsLabel: "Condiciones de pago",
    employeeBadge: "CREDENCIAL CORPORATIVA",
    rectoLabel: "ANVERSO",
    versoLabel: "REVERSO",
    scanQrText: "Escanee para verificar o guardar contacto",
    legalWarningBanner: "AVISO LEGAL: Modelo orientativo que debe ser revisado por un profesional jurídico antes de su firma.",
    nonOfficialCardBanner: "CREDENCIAL INTERNA: Uso exclusivo para identificación corporativa, académica o de eventos.",
    nonClinicalHealthBanner: "DOCUMENTO ADMINISTRATIVO: No constituye diagnóstico médico ni prescripción facultativa.",
    pageLabel: "Página",
    executiveSummary: "Resumen Ejecutivo y Resultados",
    keyObjectives: "Indicadores Clave y Hoja de Ruta",
    article1Title: "Artículo 1 — Objeto y Alcance del Servicio",
    article2Title: "Artículo 2 — Obligaciones de las Partes",
    article3Title: "Artículo 3 — Condiciones Económicas y Confidencialidad",
  },
  pt: {
    contact: "Contacto",
    profile: "Perfil Profissional",
    experience: "Experiência Profissional",
    education: "Formação Académica",
    skills: "Competências Técnicas",
    languages: "Idiomas",
    interests: "Interesses",
    softSkills: "Competências Interpessoais",
    recipient: "À atenção de",
    sender: "Remetente",
    subject: "Assunto",
    reference: "Ref.",
    salutation: "Exmo(a). Senhor(a),",
    closing: "Com os melhores cumprimentos,",
    awardedTo: "Este certificado é orgulhosamente concedido a",
    forCompleting: "Por concluir com mérito e excelência o programa",
    dateLabel: "Data de emissão",
    directorLabel: "Direção Executiva",
    signatureLabel: "Assinatura Autorizada",
    invoiceTitle: "FATURA PROFISSIONAL",
    quoteTitle: "ORÇAMENTO COMERCIAL",
    receiptTitle: "RECIBO DE PAGAMENTO",
    billedTo: "Faturado a",
    descriptionCol: "Descrição dos Serviços",
    qtyCol: "Qtd",
    unitPriceCol: "Preço Unit.",
    totalCol: "Total",
    subtotalLabel: "Subtotal",
    taxLabel: "IVA / Impostos",
    grandTotalLabel: "TOTAL A PAGAR",
    paymentTermsLabel: "Condições de pagamento",
    employeeBadge: "CARTÃO DE IDENTIFICAÇÃO",
    rectoLabel: "FRENTE",
    versoLabel: "VERSO",
    scanQrText: "Digitalize o QR Code para validar o contacto",
    legalWarningBanner: "AVISO: Modelo contratual indicativo que deve ser validado por um consultor jurídico qualificado.",
    nonOfficialCardBanner: "CARTÃO INTERNO: Exclusivo para identificação corporativa, escolar ou de eventos.",
    nonClinicalHealthBanner: "DOCUMENTO ADMINISTRATIVO: Não constitui diagnóstico médico nem prescrição clínica.",
    pageLabel: "Página",
    executiveSummary: "Resumo Executivo e Destaques",
    keyObjectives: "Indicadores de Desempenho e Plano de Ação",
    article1Title: "Cláusula 1.ª — Objeto da Prestação de Serviços",
    article2Title: "Cláusula 2.ª — Obrigações e Responsabilidades",
    article3Title: "Cláusula 3.ª — Remuneração, Prazo e Confidencialidade",
  },
  de: {
    contact: "Kontakt",
    profile: "Berufsprofil",
    experience: "Berufserfahrung",
    education: "Ausbildung & Studium",
    skills: "Kernkompetenzen",
    languages: "Sprachen",
    interests: "Interessen",
    softSkills: "Persönliche Stärken",
    recipient: "Empfänger",
    sender: "Absender",
    subject: "Betreff",
    reference: "Az.",
    salutation: "Sehr geehrte Damen und Herren,",
    closing: "Mit freundlichen Grüßen,",
    awardedTo: "Dieses Zertifikat wird feierlich verliehen an",
    forCompleting: "Für den erfolgreichen Abschluss des Programms",
    dateLabel: "Ausstellungsdatum",
    directorLabel: "Geschäftsführung",
    signatureLabel: "Unterschrift & Stempel",
    invoiceTitle: "RECHNUNG",
    quoteTitle: "ANGEBOT",
    receiptTitle: "ZAHLUNGSBELEG",
    billedTo: "Rechnungsempfänger",
    descriptionCol: "Leistungsbeschreibung",
    qtyCol: "Menge",
    unitPriceCol: "Einzelpreis",
    totalCol: "Gesamt",
    subtotalLabel: "Zwischensumme",
    taxLabel: "MwSt.",
    grandTotalLabel: "GESAMTBETRAG",
    paymentTermsLabel: "Zahlungsbedingungen",
    employeeBadge: "MITARBEITERAUSWEIS",
    rectoLabel: "VORDERSEITE",
    versoLabel: "RÜCKSEITE",
    scanQrText: "QR-Code scannen, um Kontakt zu speichern",
    legalWarningBanner: "RECHTSHINWEIS: Diese Vertragsvorlage dient als Muster und sollte vor Unterzeichnung fachanwaltlich geprüft werden.",
    nonOfficialCardBanner: "ORGANISATIONSAUSWEIS: Nur zur internen Identifikation in Unternehmen, Bildungseinrichtungen oder Events.",
    nonClinicalHealthBanner: "VERWALTUNGSDOKUMENT: Kein medizinisches Diagnose- oder Verschreibungsdokument.",
    pageLabel: "Seite",
    executiveSummary: "Management-Zusammenfassung",
    keyObjectives: "Leistungskennzahlen & Strategieplan",
    article1Title: "§ 1 Vertragsgegenstand und Leistungsumfang",
    article2Title: "§ 2 Pflichten der Vertragsparteien",
    article3Title: "§ 3 Vergütung, Laufzeit und Vertraulichkeit",
  },
  it: {
    contact: "Contatti",
    profile: "Profilo Professionale",
    experience: "Esperienza Lavorativa",
    education: "Istruzione e Formazione",
    skills: "Competenze Chiave",
    languages: "Lingue",
    interests: "Interessi",
    softSkills: "Competenze Trasversali",
    recipient: "Alla cortese attenzione di",
    sender: "Mittente",
    subject: "Oggetto",
    reference: "Rif.",
    salutation: "Gentile Responsabile,",
    closing: "Cordiali saluti,",
    awardedTo: "Il presente certificato è conferito con merito a",
    forCompleting: "Per aver completato con successo il programma di formazione",
    dateLabel: "Data di rilascio",
    directorLabel: "La Direzione",
    signatureLabel: "Firma Autorizzata",
    invoiceTitle: "FATTURA PROFESSIONALE",
    quoteTitle: "PREVENTIVO COMMERCIALE",
    receiptTitle: "RICEVUTA DI PAGAMENTO",
    billedTo: "Fatturato a",
    descriptionCol: "Descrizione dei Servizi",
    qtyCol: "Q.tà",
    unitPriceCol: "Prezzo Unit.",
    totalCol: "Totale",
    subtotalLabel: "Imponibile",
    taxLabel: "IVA",
    grandTotalLabel: "TOTALE DA PAGARE",
    paymentTermsLabel: "Termini di pagamento",
    employeeBadge: "BADGE AZIENDALE",
    rectoLabel: "FRONTE",
    versoLabel: "RETRO",
    scanQrText: "Scansiona per verificare o salvare il contatto",
    legalWarningBanner: "AVVERTENZA LEGALE: Modello contrattuale indicativo da far verificare a un consulente legale prima della sottoscrizione.",
    nonOfficialCardBanner: "BADGE ORGANIZZATIVO: Riservato esclusivamente all'identificazione interna aziendale o di eventi.",
    nonClinicalHealthBanner: "DOCUMENTO AMMINISTRATIVO: Non costituisce diagnosi medica né prescrizione clinica.",
    pageLabel: "Pagina",
    executiveSummary: "Sintesi Esecutiva e Risultati",
    keyObjectives: "Indicatori di Performance e Roadmap",
    article1Title: "Articolo 1 — Oggetto e Finalità dell'Incarico",
    article2Title: "Articolo 2 — Obblighi delle Parti",
    article3Title: "Articolo 3 — Corrispettivo, Durata e Riservatezza",
  },
  ar: {
    contact: "معلومات الاتصال",
    profile: "الملف المهني",
    experience: "الخبرة المهنية",
    education: "المؤهلات العلمية والتعليم",
    skills: "المهارات الأساسية",
    languages: "اللغات",
    interests: "الاهتمامات",
    softSkills: "المهارات الشخصية والقيادية",
    recipient: "إلى عناية السيد / السيدة",
    sender: "المرسل",
    subject: "الموضوع",
    reference: "المرجع",
    salutation: "تحية طيبة وبعد،",
    closing: "وتفضلوا بقبول فائق الاحترام والتقدير،",
    awardedTo: "تُمنح هذه الشهادة بكل فخر واعتزاز إلى",
    forCompleting: "وذلك لإتمامه بنجاح وتميز برنامج التدريب والتأهيل في",
    dateLabel: "تاريخ الإصدار",
    directorLabel: "الإدارة العامة",
    signatureLabel: "التوقيع والختم الرسمي",
    invoiceTitle: "فاتورة ضريبية وتجارية",
    quoteTitle: "عرض سعر تجاري",
    receiptTitle: "إيصال استلام دفعة",
    billedTo: "مُصدرة إلى العميل",
    descriptionCol: "بيان الخدمات والأعمال",
    qtyCol: "الكمية",
    unitPriceCol: "سعر الوحدة",
    totalCol: "الإجمالي",
    subtotalLabel: "المجموع الفرعي",
    taxLabel: "الضريبة المضافة",
    grandTotalLabel: "الإجمالي النهائي المستحق",
    paymentTermsLabel: "شروط الدفع والسداد",
    employeeBadge: "بطاقة تعريف مهنية",
    rectoLabel: "الوجه الأمامي",
    versoLabel: "الوجه الخلفي",
    scanQrText: "امسح الرمز للتحقق أو حفظ جهة الاتصال",
    legalWarningBanner: "تنبيه قانوني: هذا النموذج استرشادي ويجب مراجعته من قبل مستشار قانوني مختص قبل الاعتماد والتوقيع.",
    nonOfficialCardBanner: "بطاقة تعريف داخلية للمؤسسة: مخصصة حصرياً للاستخدام الداخلي للشركات أو الفعاليات وليست وثيقة حكومية رسمية.",
    nonClinicalHealthBanner: "وثيقة إدارية وإرشادية: لا تُعد تشخيصاً طبياً ولا وصفة علاجية.",
    pageLabel: "صفحة",
    executiveSummary: "الملخص التنفيذي وأبرز النتائج",
    keyObjectives: "مؤشرات الأداء وخارطة الطريق",
    article1Title: "المادة الأولى — موضوع العقد ونطاق الخدمات",
    article2Title: "المادة الثانية — التزامات الطرفين ومعايير التنفيذ",
    article3Title: "المادة الثالثة — المستحقات المالية والمدة والسرية",
  },
  zh: {
    contact: "联系方式",
    profile: "个人简介",
    experience: "工作经历",
    education: "教育背景",
    skills: "核心技能",
    languages: "语言能力",
    interests: "个人兴趣",
    softSkills: "综合素养",
    recipient: "收件人",
    sender: "发件人",
    subject: "主题",
    reference: "编号",
    salutation: "尊敬的负责人：",
    closing: "此致 敬礼",
    awardedTo: "特颁此证予",
    forCompleting: "以表彰其优异完成以下专业培训项目：",
    dateLabel: "颁发日期",
    directorLabel: "总经理 / 机构负责人",
    signatureLabel: "授权签章",
    invoiceTitle: "商业发票 / 账单",
    quoteTitle: "商业报价单",
    receiptTitle: "收款凭证",
    billedTo: "客户信息",
    descriptionCol: "项目与服务说明",
    qtyCol: "数量",
    unitPriceCol: "单价",
    totalCol: "金额",
    subtotalLabel: "小计",
    taxLabel: "税费",
    grandTotalLabel: "应付总额",
    paymentTermsLabel: "付款条款",
    employeeBadge: "员工工作证",
    rectoLabel: "正面",
    versoLabel: "背面",
    scanQrText: "扫码验证身份或保存名片",
    legalWarningBanner: "法律提示：本合同模板仅供参考，正式签署前请咨询专业法律顾问。",
    nonOfficialCardBanner: "机构内部证件：仅用于企业、院校或活动内部识别，非政府法定身份证件。",
    nonClinicalHealthBanner: "行政与信息登记表：不作为医疗诊断或处方依据。",
    pageLabel: "页",
    executiveSummary: "执行摘要与核心成果",
    keyObjectives: "关键绩效指标与行动路线图",
    article1Title: "第一条 — 服务内容与项目范围",
    article2Title: "第二条 — 双方权利与义务",
    article3Title: "第三条 — 费用结算、期限与保密条款",
  },
};

export function createDefaultCustomData(seed?: Partial<CustomTemplateData>): CustomTemplateData {
  return {
    fullName: seed?.fullName || "Salifou Adnana",
    jobTitle: seed?.jobTitle || "Développeur Full Stack & Architecte Cloud",
    tagline: seed?.tagline || "Concevoir des solutions digitales performantes, élégantes et durables.",
    phone: seed?.phone || "+229 01 66 33 65 46",
    email: seed?.email || "salifou.adnana@simplify-pro.com",
    location: seed?.location || "Cotonou, Bénin",
    website: seed?.website || "linkedin.com/in/salifou-adnana",
    photoUrl: seed?.photoUrl || BUILTIN_PORTRAIT_AVATARS.male_exec_1,
    showPhoto: seed?.showPhoto !== undefined ? seed.showPhoto : true,
    organizationName: seed?.organizationName || "Simplify Solutions International",
    organizationSub: seed?.organizationSub || "Innovation Documentaire & Ingénierie Digitale",
    profileSummary:
      seed?.profileSummary ||
      "Spécialiste passionné par l'ingénierie logicielle et la transformation numérique avec plus de 6 ans d'expérience dans la conception d'applications critiques, le pilotage d'équipes agiles et l'optimisation des performances.",
    experiences: seed?.experiences || [
      {
        role: "Lead Développeur Full Stack",
        company: "Simplify Tech — Cotonou",
        period: "2022 – Présent",
        bullets: [
          "Architecture et déploiement de plateformes SaaS haute disponibilité (React, Node.js, TypeScript).",
          "Réduction de 45 % du temps de traitement documentaire et amélioration de l'expérience utilisateur.",
        ],
      },
      {
        role: "Ingénieur Logiciel Frontend & Mobile",
        company: "NovaCom Digital Solutions",
        period: "2019 – 2022",
        bullets: [
          "Conception d'interfaces modernes, accessibles et multilingues pour 120 000+ utilisateurs actifs.",
          "Intégration d'API sécurisées, paiements électroniques et tableaux de bord analytiques.",
        ],
      },
    ],
    educations: seed?.educations || [
      {
        degree: "Master en Génie Logiciel & Systèmes d'Information",
        school: "Université d'Abomey-Calavi (UAC)",
        period: "2017 – 2019",
      },
      {
        degree: "Licence Professionnelle en Informatique de Gestion",
        school: "Institut National d'Informatique",
        period: "2014 – 2017",
      },
    ],
    skills: seed?.skills || [
      { name: "React.js / TypeScript", level: 95 },
      { name: "Node.js & Architecture API", level: 90 },
      { name: "Python & Analyse de Données", level: 85 },
      { name: "PostgreSQL & Cloud DevOps", level: 90 },
      { name: "UI/UX Design & Pilotage Agile", level: 88 },
    ],
    languagesList: seed?.languagesList || ["Français — Bilingue (C2)", "Anglais — Courant Professionnel (C1)", "Fon — Langue maternelle"],
    interestsList: seed?.interestsList || ["Innovation & IA", "Conférences Tech", "Voyages & Photographie"],
    recipientName: seed?.recipientName || "Madame la Directrice des Ressources Humaines",
    recipientRole: seed?.recipientRole || "Direction du Recrutement & des Talents",
    recipientOrg: seed?.recipientOrg || "Groupe Horizon Afrique SA — Cotonou",
    documentDate: seed?.documentDate || new Date().toLocaleDateString("fr-FR", { day: "2-digit", month: "long", year: "numeric" }),
    documentCity: seed?.documentCity || "Cotonou",
    subjectLine: seed?.subjectLine || "Candidature au poste d'Architecte Solutions Full Stack",
    referenceNumber: seed?.referenceNumber || "SMP-2026-0842",
    bodyParagraphs: seed?.bodyParagraphs || [
      "Par la présente, j'ai l'honneur de vous soumettre mon dossier dans le cadre de vos projets de développement stratégique et d'excellence opérationnelle.",
      "Fort d'une expertise éprouvée en conception d'architectures numériques et en coordination d'équipes pluridisciplinaires, j'ai accompagné avec succès plusieurs organisations dans la modernisation de leurs outils métiers avec des résultats mesurables dès le premier trimestre.",
      "Je me tiens à votre entière disposition pour un entretien afin de vous exposer de vive voix les solutions concrètes que je peux apporter à votre organisation.",
    ],
    signatoryName: seed?.signatoryName || "Jean-Baptiste Hounkpatin",
    signatoryRole: seed?.signatoryRole || "Directeur Général — Simplify Solutions",
    certificateTitle: seed?.certificateTitle || "Certificat de Formation",
    certificateSubtitle: seed?.certificateSubtitle || "EXCELLENCE & COMPÉTENCE PROFESSIONNELLE",
    recipientAwardName: seed?.recipientAwardName || "Aïssatou Hossou",
    achievementProgram: seed?.achievementProgram || "Développement Web Avancé & Architecture Cloud",
    achievementDescription:
      seed?.achievementDescription ||
      "Programme intensif de 120 heures validé avec mention Très Bien, attestant la maîtrise des standards internationaux d'ingénierie et de gestion de projet.",
    badgeRoleLabel: seed?.badgeRoleLabel || "INGÉNIEUR PRINCIPAL",
    matriculeId: seed?.matriculeId || "ID-SMP-2026-019",
    qrPayload: seed?.qrPayload || "https://simplify-pro.com/verify/SMP-2026-019",
    currency: seed?.currency || "FCFA",
    taxRate: seed?.taxRate !== undefined ? seed.taxRate : 18,
    invoiceItems: seed?.invoiceItems || [
      { description: "Conception & Développement Plateforme Web Sur-Mesure", qty: 1, unitPrice: 850000 },
      { description: "Design UX/UI, Charte Graphique & Modèles Documentaires", qty: 1, unitPrice: 320000 },
      { description: "Déploiement Cloud, Sécurisation SSL & Formation Équipe", qty: 2, unitPrice: 140000 },
    ],
    paymentTerms: seed?.paymentTerms || "Règlement à 15 jours par virement bancaire ou Mobile Money. Acompte de 40 % à la commande.",
  };
}

/**
 * ============================================================================
 * CATALOGUE INTERNATIONAL COMPLET DES MODÈLES (CATÉGORIES A À Q)
 * ============================================================================
 */
export const PROFESSIONAL_TEMPLATES_CATALOG: ProfessionalTemplateItem[] = [
  // --------------------------------------------------------------------------
  // A. CV, CARRIÈRES ET RECHERCHE D'EMPLOI
  // --------------------------------------------------------------------------
  {
    id: "cv-salifou-wave-blue",
    name: "CV Moderne Wave & Barre Latérale",
    family: "A_CV",
    subcategory: "CV moderne",
    styleTag: "Moderne",
    archetype: "cv_wave_sidebar",
    defaultPaletteId: "royal-electric",
    defaultFormatId: "a4-portrait",
    pageCount: 1,
    isFeatured: true,
    isNew: true,
    description: "Design dynamique avec vague bleue électrique, portrait circulaire encadré, jauges de compétences et chronologie structurée.",
    seedData: {
      fullName: "Salifou Adnana",
      jobTitle: "Développeur Full Stack",
      tagline: "Passionné par les nouvelles technologies, je conçois des solutions innovantes et performantes.",
      photoUrl: BUILTIN_PORTRAIT_AVATARS.male_exec_1,
      showPhoto: true,
    },
  },
  {
    id: "cv-aissatou-royal-split",
    name: "CV Élégant Rubans Géométriques",
    family: "A_CV",
    subcategory: "CV élégant avec photographie",
    styleTag: "Élégant",
    archetype: "cv_royal_split",
    defaultPaletteId: "royal-electric",
    defaultFormatId: "a4-portrait",
    pageCount: 1,
    isFeatured: true,
    description: "Mise en page lumineuse avec portrait carré arrondi, carte de citation inspirante et rubans obliques.",
    seedData: {
      fullName: "Aïssatou Houngbédji",
      jobTitle: "Consultante en Marketing Digital & Communication",
      tagline: "Communiquer, c'est créer du lien et ouvrir des opportunités durables.",
      email: "aissatou.houngbedji@simplify-pro.com",
      photoUrl: BUILTIN_PORTRAIT_AVATARS.female_exec_1,
      showPhoto: true,
    },
  },
  {
    id: "cv-jeanbaptiste-exec-gold",
    name: "CV Cadre Dirigeant Obsidienne & Or",
    family: "A_CV",
    subcategory: "CV pour cadres et dirigeants",
    styleTag: "Luxe",
    archetype: "cv_executive_dark",
    defaultPaletteId: "obsidian-gold",
    defaultFormatId: "a4-portrait",
    pageCount: 1,
    isFeatured: true,
    isNew: true,
    description: "Identité prestige sombre et or pour directeurs, chefs de projets et cadres supérieurs.",
    seedData: {
      fullName: "Jean-Baptiste Hounkpatin",
      jobTitle: "Directeur des Systèmes d'Information & Chef de Projet IT",
      tagline: "Transformer les visions stratégiques en architectures durables.",
      email: "jb.hounkpatin@simplify-pro.com",
      photoUrl: BUILTIN_PORTRAIT_AVATARS.male_gold_2,
      showPhoto: true,
    },
  },
  {
    id: "cv-mireille-emerald-rh",
    name: "CV Ressources Humaines & Management",
    family: "A_CV",
    subcategory: "CV professionnel classique",
    styleTag: "Corporate",
    archetype: "cv_emerald_modern",
    defaultPaletteId: "emerald-corporate",
    defaultFormatId: "a4-portrait",
    pageCount: 1,
    isFeatured: true,
    description: "Harmonie vert émeraude avec mise en valeur des soft skills, du leadership et du parcours RH.",
    seedData: {
      fullName: "Mireille Agbodjan",
      jobTitle: "Spécialiste en Ressources Humaines & Gestion des Talents",
      tagline: "Accompagner, développer et valoriser le capital humain.",
      email: "mireille.agbodjan@simplify-pro.com",
      photoUrl: BUILTIN_PORTRAIT_AVATARS.female_green_2,
      showPhoto: true,
    },
  },
  {
    id: "cv-koffi-purple-tech",
    name: "CV Ingénieur & Développeur Web/Mobile",
    family: "A_CV",
    subcategory: "CV pour développeurs & ingénieurs",
    styleTag: "Technique",
    archetype: "cv_purple_tech",
    defaultPaletteId: "amethyst-creative",
    defaultFormatId: "a4-portrait",
    pageCount: 1,
    description: "Structure technique avec badges de technologies (React, Flutter, Node.js, Python) et grille de points.",
    seedData: {
      fullName: "Koffi Adébayor",
      jobTitle: "Ingénieur Logiciel Web & Mobile",
      tagline: "Créer des applications robustes, scalables et centrées sur l'utilisateur.",
      email: "koffi.adebayor@simplify-pro.com",
      photoUrl: BUILTIN_PORTRAIT_AVATARS.male_exec_1,
      showPhoto: true,
    },
  },
  {
    id: "cv-kpadonou-coral-ux",
    name: "CV Créatif Designer UX/UI & Portfolio",
    family: "A_CV",
    subcategory: "CV créatif & UX/UI",
    styleTag: "Créatif",
    archetype: "cv_coral_creative",
    defaultPaletteId: "coral-editorial",
    defaultFormatId: "a4-portrait",
    pageCount: 1,
    description: "Composition artistique aux formes organiques ambrées pour profils créatifs, designers et communicants.",
    seedData: {
      fullName: "Mireille Kpadonou",
      jobTitle: "Lead Product Designer UX/UI",
      tagline: "Allier esthétique éditoriale et ergonomie fonctionnelle.",
      email: "mireille.kpadonou@simplify-pro.com",
      photoUrl: BUILTIN_PORTRAIT_AVATARS.female_exec_1,
      showPhoto: true,
    },
  },
  {
    id: "cv-academic-harvard",
    name: "CV International Sans Photo (Standard ATS)",
    family: "A_CV",
    subcategory: "CV sans photographie",
    styleTag: "Académique",
    archetype: "cv_academic_clean",
    defaultPaletteId: "monochrome-minimal",
    defaultFormatId: "a4-portrait",
    pageCount: 1,
    description: "Format international épuré sans photographie, optimisé pour la recherche académique, la finance et les systèmes ATS.",
    seedData: {
      fullName: "Dr. Blaise Dossou",
      jobTitle: "Consultant Senior en Stratégie & Recherche Économique",
      showPhoto: false,
    },
  },
  {
    id: "cv-student-graduate",
    name: "CV Étudiant, Stage & Premier Emploi",
    family: "A_CV",
    subcategory: "CV étudiant & jeune diplômé",
    styleTag: "Moderne",
    archetype: "cv_royal_split",
    defaultPaletteId: "cyan-executive",
    defaultFormatId: "a4-portrait",
    pageCount: 1,
    description: "Valorise la formation académique, les projets universitaires, les compétences numériques et l'engagement associatif.",
    seedData: {
      fullName: "Sara Tchabi",
      jobTitle: "Jeune Diplômée Master Communication & Gestion de Projet",
      photoUrl: BUILTIN_PORTRAIT_AVATARS.female_exec_1,
      showPhoto: true,
    },
  },

  // --------------------------------------------------------------------------
  // B. LETTRES ET CORRESPONDANCES PROFESSIONNELLES
  // --------------------------------------------------------------------------
  {
    id: "letter-motivation-simplify",
    name: "Lettre de Motivation Moderne Wave",
    family: "B_LETTERS",
    subcategory: "Lettre de motivation",
    styleTag: "Moderne",
    archetype: "letter_wave_modern",
    defaultPaletteId: "royal-electric",
    defaultFormatId: "a4-portrait",
    pageCount: 1,
    isFeatured: true,
    isNew: true,
    description: "En-tête et pied de page fluides bleu électrique assortis aux CV modernes, avec signature manuscrite intégrée.",
    seedData: {
      subjectLine: "Candidature au poste de Développeur Full Stack",
    },
  },
  {
    id: "letter-recommendation-prestige",
    name: "Lettre de Recommandation Officielle & Sceau d'Or",
    family: "B_LETTERS",
    subcategory: "Lettre de recommandation",
    styleTag: "Institutionnel",
    archetype: "letter_gold_seal",
    defaultPaletteId: "navy-gold-seal",
    defaultFormatId: "a4-portrait",
    pageCount: 1,
    isFeatured: true,
    description: "Courrier officiel d'appréciation avec bandeau marine et or et médaillon doré d'authenticité en bas de page.",
    seedData: {
      subjectLine: "Lettre de recommandation professionnelle — M. Salifou Adnana",
      bodyParagraphs: [
        "Nous recommandons chaleureusement M. Salifou Adnana pour ses compétences exceptionnelles en développement informatique, son sens aigu des responsabilités et son professionnalisme exemplaire.",
        "Au cours de notre collaboration au sein de Simplify Solutions, il a fait preuve d'un engagement remarquable et d'une grande capacité à résoudre des problématiques techniques complexes dans des délais exigeants.",
        "Nous sommes convaincus qu'il constituera un atout majeur pour votre organisation et lui souhaitons plein succès dans ses futurs projets.",
      ],
    },
  },
  {
    id: "letter-internship-application",
    name: "Lettre de Demande de Stage Académique ou Professionnel",
    family: "B_LETTERS",
    subcategory: "Lettre de demande de stage",
    styleTag: "Élégant",
    archetype: "letter_wave_modern",
    defaultPaletteId: "emerald-corporate",
    defaultFormatId: "a4-portrait",
    pageCount: 1,
    description: "Modèle structuré pour étudiants et stagiaires souhaitant intégrer une entreprise ou une institution.",
    seedData: {
      subjectLine: "Demande de stage de fin d'études (Durée : 3 à 6 mois)",
    },
  },
  {
    id: "letter-commercial-partnership",
    name: "Lettre de Partenariat & Proposition de Services",
    family: "B_LETTERS",
    subcategory: "Lettre commerciale & partenariat",
    styleTag: "Corporate",
    archetype: "letter_gold_seal",
    defaultPaletteId: "obsidian-gold",
    defaultFormatId: "a4-portrait",
    pageCount: 1,
    description: "Présentation exécutive d'entreprise et proposition d'alliance stratégique B2B.",
    seedData: {
      subjectLine: "Proposition de partenariat stratégique & transformation digitale",
    },
  },
  {
    id: "letter-formal-notice",
    name: "Lettre de Réclamation / Mise en Demeure / Démission",
    family: "B_LETTERS",
    subcategory: "Lettre administrative & mise en demeure",
    styleTag: "Institutionnel",
    archetype: "admin_official_memo",
    defaultPaletteId: "bordeaux-institutional",
    defaultFormatId: "a4-portrait",
    pageCount: 1,
    description: "Courrier formel avec numéro de référence, accusé de réception et structure juridique rigoureuse.",
    seedData: {
      subjectLine: "Notification officielle avec accusé de réception",
    },
  },

  // --------------------------------------------------------------------------
  // C. CARTES PROFESSIONNELLES ET CARTES D'IDENTIFICATION (RECTO / VERSO)
  // --------------------------------------------------------------------------
  {
    id: "card-visit-luxury-gold-rv",
    name: "Carte de Visite Luxe Noir & Or (Recto / Verso + QR)",
    family: "C_CARDS",
    subcategory: "Carte de visite recto verso",
    styleTag: "Luxe",
    archetype: "card_visit_recto_verso",
    defaultPaletteId: "obsidian-gold",
    defaultFormatId: "business-card",
    pageCount: 2,
    isFeatured: true,
    isNew: true,
    description: "Design diagonal Noir & Or avec cadres géométriques dorés au recto et QR Code encadré au verso.",
    seedData: {
      fullName: "Mireille Kpadonou",
      jobTitle: "Directrice Artistique & Coordonnatrice",
      organizationName: "Simplify",
      organizationSub: "Creative & Digital Studio",
    },
  },
  {
    id: "card-visit-royal-blue-rv",
    name: "Carte de Visite Bandeau Latéral & Monogramme (Recto / Verso)",
    family: "C_CARDS",
    subcategory: "Carte de visite premium",
    styleTag: "Corporate",
    archetype: "card_modern_left_band",
    defaultPaletteId: "royal-electric",
    defaultFormatId: "business-card",
    pageCount: 2,
    isFeatured: true,
    description: "Mise en page bicolore avec bloc latéral vertical, médaillon monogramme et grille d'icônes de contact.",
    seedData: {
      fullName: "Salifou Adnana",
      jobTitle: "Architecte Logiciel Senior",
      organizationName: "Simplify Tech",
    },
  },
  {
    id: "card-visit-wave-avatar-rv",
    name: "Carte de Visite Vague Créative & Photo (Recto / Verso)",
    family: "C_CARDS",
    subcategory: "Carte de visite recto verso",
    styleTag: "Créatif",
    archetype: "card_curved_wave_avatar",
    defaultPaletteId: "amethyst-creative",
    defaultFormatId: "business-card",
    pageCount: 2,
    isNew: true,
    description: "Courbe organique S-Wave avec portrait circulaire, badge de fonction flottant et QR Code intégré.",
    seedData: {
      fullName: "Aïssatou Houngbédji",
      jobTitle: "Consultante Marketing & Brand Strategist",
      organizationName: "Agence NovaCom",
      photoUrl: BUILTIN_PORTRAIT_AVATARS.female_exec_1,
      showPhoto: true,
    },
  },
  {
    id: "card-visit-swiss-minimal-rv",
    name: "Carte de Visite Architecte Minimaliste Cadre Fin (Recto / Verso)",
    family: "C_CARDS",
    subcategory: "Carte de visite minimaliste",
    styleTag: "Minimaliste",
    archetype: "card_minimal_swiss_frame",
    defaultPaletteId: "emerald-corporate",
    defaultFormatId: "business-card",
    pageCount: 2,
    description: "Double filet architectural, typographie éditoriale centrée et coordonnées symétriques aux quatre coins.",
    seedData: {
      fullName: "Jean-Baptiste Hounkpatin",
      jobTitle: "Directeur Général & Associé",
      organizationName: "Cabinet Hounkpatin & Partners",
    },
  },
  {
    id: "card-visit-vertical-arch-rv",
    name: "Carte de Visite Verticale Pro Arche & QR (Recto / Verso)",
    family: "C_CARDS",
    subcategory: "Carte de visite verticale",
    styleTag: "Élégant",
    archetype: "card_vertical_pro_arch",
    defaultPaletteId: "navy-gold-seal",
    defaultFormatId: "id-badge-vertical",
    pageCount: 2,
    isFeatured: true,
    isNew: true,
    description: "Format Carte de Visite Verticale (600 × 1050 px) avec arche géométrique supérieure, portrait et carte QR.",
    seedData: {
      fullName: "Koffi Adébayor",
      jobTitle: "Ingénieur Solutions Cloud & IA",
      organizationName: "Simplify Cloud",
      photoUrl: BUILTIN_PORTRAIT_AVATARS.male_gold_2,
      showPhoto: true,
    },
  },
  {
    id: "badge-employee-qr-pro",
    name: "Badge d'Employé & Personnel avec QR Code (Recto / Verso)",
    family: "C_CARDS",
    subcategory: "Badge d'employé",
    styleTag: "Moderne",
    archetype: "badge_vertical_qr",
    defaultPaletteId: "royal-electric",
    defaultFormatId: "id-badge-vertical",
    pageCount: 2,
    isFeatured: true,
    isNew: true,
    nonOfficialIdDisclaimer: true,
    description: "Badge vertical d'organisation avec portrait circulaire, intitulé de poste, statut Employé, QR Code de vérification et verso d'urgence.",
    seedData: {
      fullName: "Blaise Dossou",
      jobTitle: "Développeur Full Stack",
      badgeRoleLabel: "Employé",
      matriculeId: "EMP-2026-048",
      photoUrl: BUILTIN_PORTRAIT_AVATARS.male_exec_1,
    },
  },
  {
    id: "badge-student-campus-card",
    name: "Carte d'Étudiant / Scolaire d'Établissement (Recto / Verso)",
    family: "C_CARDS",
    subcategory: "Carte d'étudiant & scolaire",
    styleTag: "Académique",
    archetype: "badge_vertical_qr",
    defaultPaletteId: "emerald-corporate",
    defaultFormatId: "id-badge-vertical",
    pageCount: 2,
    nonOfficialIdDisclaimer: true,
    description: "Carte d'identification interne pour universités, écoles supérieures et centres de formation.",
    seedData: {
      fullName: "Aïssatou Dossou",
      jobTitle: "Master 2 — Génie Logiciel & IA",
      badgeRoleLabel: "Étudiante 2025–2026",
      matriculeId: "ETU-UAC-88412",
      organizationName: "Institut Supérieur Simplify",
      photoUrl: BUILTIN_PORTRAIT_AVATARS.female_exec_1,
    },
  },
  {
    id: "badge-event-conference-vip",
    name: "Badge d'Événement, Conférence & Membre (Recto / Verso)",
    family: "C_CARDS",
    subcategory: "Badge d'événement & visiteur",
    styleTag: "Créatif",
    archetype: "badge_vertical_qr",
    defaultPaletteId: "amethyst-creative",
    defaultFormatId: "id-badge-vertical",
    pageCount: 2,
    nonOfficialIdDisclaimer: true,
    description: "Pass d'accès nominatif pour salons internationaux, séminaires, associations et invités VIP.",
    seedData: {
      fullName: "Koffi Adébayor",
      jobTitle: "Conférencier & Expert Tech",
      badgeRoleLabel: "SPEAKER VIP",
      matriculeId: "PASS-CONF-2026",
      organizationName: "Forum Innovation Afrique 2026",
    },
  },
  {
    id: "card-harper-russo-teal-gold",
    name: "Carte de Visite Harper Russo — Ruban Géométrique Or & Sarcelle (Recto / Verso)",
    family: "C_CARDS",
    subcategory: "Carte de visite premium",
    styleTag: "Moderne",
    archetype: "card_harper_russo",
    defaultPaletteId: "obsidian-gold",
    defaultFormatId: "business-card",
    pageCount: 2,
    isFeatured: true,
    isNew: true,
    description: "Inspiré de la capture Canva : ruban biseauté or sur fond blanc, logo hexagonal sur fond sarcelle foncé et puces rondes dorées.",
    seedData: {
      fullName: "Harper Russo",
      jobTitle: "Marketing Manager",
      organizationName: "RUSSO AGENCY",
      organizationSub: "STRATÉGIE DE MARQUE",
      phone: "+33 1 23 45 67 89",
      email: "hello@reallygreatsite.com",
      website: "www.reallygreatsite.com",
      location: "123 Avenue Montaigne, 75008 Paris",
    },
  },
  {
    id: "card-juliana-silva-luxury-gold",
    name: "Carte de Visite Larana Inc · Juliana Silva — Courbes Dorées & Portrait (Recto / Verso)",
    family: "C_CARDS",
    subcategory: "Carte de visite premium",
    styleTag: "Luxe",
    archetype: "card_juliana_luxury",
    defaultPaletteId: "obsidian-gold",
    defaultFormatId: "business-card",
    pageCount: 2,
    isFeatured: true,
    isNew: true,
    description: "Inspiré de la capture Canva : fond noir obsidienne, doubles vagues dorées métalliques, portrait circulaire avec anneau or et typographie prestige.",
    seedData: {
      fullName: "Juliana Silva",
      jobTitle: "Marketing Manager",
      organizationName: "LARANA, INC",
      organizationSub: "REAL ESTATE & LUXURY PROPERTIES",
      phone: "+123-456-7890",
      email: "hello@reallygreatsite.com",
      website: "reallygreatsite.com",
      location: "123 Anywhere St., Any City",
      photoUrl: BUILTIN_PORTRAIT_AVATARS.female_exec_1,
      showPhoto: true,
    },
  },
  {
    id: "card-dani-martinez-red-tech",
    name: "Carte de Visite Dani Martinez — Tech Corporate Anthracite & Rouge (Recto / Verso)",
    family: "C_CARDS",
    subcategory: "Carte de visite recto verso",
    styleTag: "Corporate",
    archetype: "card_dani_tech",
    defaultPaletteId: "bordeaux-institutional",
    defaultFormatId: "business-card",
    pageCount: 2,
    isFeatured: true,
    isNew: true,
    description: "Design corporate dynamique avec découpes angulaires rouge écarlate, portrait circulaire et grille de contact haute lisibilité.",
    seedData: {
      fullName: "Dani Martinez",
      jobTitle: "Chief Technology Officer",
      organizationName: "NEXUS SYSTEMS",
      organizationSub: "SOLUTIONS LOGICIELLES & CLOUD",
      phone: "+33 6 88 99 00 11",
      email: "dani.martinez@nexussystems.io",
      website: "www.nexussystems.io",
      location: "Tour Alto, La Défense, Paris",
      photoUrl: BUILTIN_PORTRAIT_AVATARS.male_exec_1,
      showPhoto: true,
    },
  },
  {
    id: "card-kimberly-rimberio-auto",
    name: "Carte de Visite Rimberio · Kimberly Nguyen — Prestige Automobile & Or (Recto / Verso)",
    family: "C_CARDS",
    subcategory: "Carte de visite premium",
    styleTag: "Luxe",
    archetype: "card_kimberly_auto",
    defaultPaletteId: "obsidian-gold",
    defaultFormatId: "business-card",
    pageCount: 2,
    isFeatured: true,
    isNew: true,
    description: "Noir carbone et courbe dorée étoilée avec monogramme automobile de prestige et coordonnées dorées.",
    seedData: {
      fullName: "Kimberly Nguyen",
      jobTitle: "Directrice des Ventes Privées",
      organizationName: "RIMBERIO MOTORS",
      organizationSub: "AUTOMOBILE DE PRESTIGE & VIP",
      phone: "+33 1 44 55 66 77",
      email: "k.nguyen@rimberio-motors.com",
      website: "www.rimberio-motors.com",
      location: "Monaco & Genève",
    },
  },
  {
    id: "card-murad-naser-eco-green",
    name: "Carte de Visite Warner & Spencer · Murad Naser — Vagues Écologiques (Recto / Verso)",
    family: "C_CARDS",
    subcategory: "Carte de visite recto verso",
    styleTag: "Créatif",
    archetype: "card_murad_eco",
    defaultPaletteId: "emerald-corporate",
    defaultFormatId: "business-card",
    pageCount: 2,
    isFeatured: true,
    isNew: true,
    description: "Double courbe organique verte et ivoire, emblème feuille naturelle et typographie sobre pour projets durables.",
    seedData: {
      fullName: "Murad Naser",
      jobTitle: "Directeur RSE & Développement Durable",
      organizationName: "WARNER & SPENCER",
      organizationSub: "SOLUTIONS ÉCOLOGIQUES ET RSE",
      phone: "+33 4 72 00 11 22",
      email: "m.naser@warner-spencer.org",
      website: "www.warner-spencer.org",
      location: "Lyon Confluence, France",
    },
  },
  {
    id: "card-vert-audrey-nomade",
    name: "Carte Verticale Nomade · Audrey Moreau — Arche Terracotta & Ligne Végétale",
    family: "C_CARDS",
    subcategory: "Carte de visite verticale",
    styleTag: "Éditorial",
    archetype: "card_vertical_botanical",
    defaultPaletteId: "coral-editorial",
    defaultFormatId: "id-badge-vertical",
    pageCount: 2,
    isFeatured: true,
    isNew: true,
    description: "Inspiré de Canva : arche terracotta élégante, illustration végétale au trait fin, typographie serif de luxe pour salons et instituts.",
    seedData: {
      fullName: "Audrey Moreau",
      jobTitle: "Praticienne & Fondatrice",
      organizationName: "NOMADE INSTITUT",
      organizationSub: "ESTHÉTIQUE & BIEN-ÊTRE NATUREL",
      phone: "+33 6 12 34 56 78",
      email: "contact@nomade-institut.fr",
      website: "www.nomade-institut.fr",
      location: "Bordeaux Centre, France",
    },
  },
  {
    id: "card-vert-daniel-gallego",
    name: "Carte Verticale Studio DG · Daniel Gallego — Monogramme & Ligne Épurée",
    family: "C_CARDS",
    subcategory: "Carte de visite verticale",
    styleTag: "Minimaliste",
    archetype: "card_vertical_monochrome",
    defaultPaletteId: "monochrome-minimal",
    defaultFormatId: "id-badge-vertical",
    pageCount: 2,
    isFeatured: true,
    isNew: true,
    description: "Design monochrome noir et blanc avec monogramme fort, filet vertical séparateur et coordonnées ultra-lisibles.",
    seedData: {
      fullName: "Daniel Gallego",
      jobTitle: "Photographe de Mode & Directeur Artistique",
      organizationName: "STUDIO DG",
      organizationSub: "PHOTOGRAPHIE & ÉDITORIAL",
      phone: "+33 7 89 01 23 45",
      email: "studio@danielgallego.com",
      website: "www.danielgallego.com",
      location: "Paris · Milan · New York",
    },
  },
  {
    id: "card-vert-rimberio-nodes",
    name: "Carte Verticale Rimberio Tech — Nœuds Connectés & Timeline Digitale",
    family: "C_CARDS",
    subcategory: "Carte de visite verticale",
    styleTag: "Tech",
    archetype: "card_vertical_nodes",
    defaultPaletteId: "royal-electric",
    defaultFormatId: "id-badge-vertical",
    pageCount: 2,
    isFeatured: true,
    isNew: true,
    description: "Axe vertical avec nœuds circulaires connectant téléphone, email, portfolio et localisation pour ingénieurs et développeurs.",
    seedData: {
      fullName: "Salifou Adnana",
      jobTitle: "Lead Architecte Logiciel",
      organizationName: "RIMBERIO TECH",
      organizationSub: "INGÉNIERIE CLOUD & SYSTÈMES",
      phone: "+229 01 66 33 65 46",
      email: "salifou.adnana@simplify-pro.com",
      website: "linkedin.com/in/salifou-adnana",
      location: "Cotonou, Bénin",
      photoUrl: BUILTIN_PORTRAIT_AVATARS.male_exec_1,
      showPhoto: true,
    },
  },
  {
    id: "card-vert-sacha-dubois",
    name: "Carte Verticale Sacha Dubois — Bicolore Émeraude & Polygones Modernes",
    family: "C_CARDS",
    subcategory: "Carte de visite verticale",
    styleTag: "Moderne",
    archetype: "card_vertical_split_modern",
    defaultPaletteId: "emerald-corporate",
    defaultFormatId: "id-badge-vertical",
    pageCount: 2,
    isFeatured: true,
    isNew: true,
    description: "En-tête émeraude biseauté avec photo carrée détourée, angles géométriques et typographie contemporaine.",
    seedData: {
      fullName: "Sacha Dubois",
      jobTitle: "Consultant Senior en Stratégie",
      organizationName: "DUBOIS CONSEIL",
      organizationSub: "AUDIT & DÉVELOPPEMENT D'ENTREPRISE",
      phone: "+33 1 70 80 90 00",
      email: "sacha@dubois-conseil.com",
      website: "www.dubois-conseil.com",
      location: "Strasbourg, France",
      photoUrl: BUILTIN_PORTRAIT_AVATARS.female_green_2,
      showPhoto: true,
    },
  },

  // --------------------------------------------------------------------------
  // D. CERTIFICATS, DIPLÔMES ET ATTESTATIONS
  // --------------------------------------------------------------------------
  {
    id: "cert-formation-wave-gold",
    name: "Certificat de Formation Prestige (Marine & Sceau d'Or)",
    family: "D_CERTS",
    subcategory: "Certificat de formation",
    styleTag: "Luxe",
    archetype: "certificate_landscape_gold",
    defaultPaletteId: "navy-gold-seal",
    defaultFormatId: "a4-landscape",
    pageCount: 1,
    isFeatured: true,
    isNew: true,
    description: "Certificat grand format A4 Paysage avec vagues bleues/dorées, cocarde d'or en relief et bloc signature officiel.",
    seedData: {
      certificateTitle: "Certificat de Formation",
      recipientAwardName: "Salifou Adnana",
      achievementProgram: "Développement Web Avancé & Cloud Architecture",
    },
  },
  {
    id: "cert-reussite-geometric",
    name: "Certificat de Réussite & d'Excellence (Cadre Géométrique)",
    family: "D_CERTS",
    subcategory: "Certificat de réussite",
    styleTag: "Institutionnel",
    archetype: "certificate_geometric_frame",
    defaultPaletteId: "navy-gold-seal",
    defaultFormatId: "a4-landscape",
    pageCount: 1,
    isFeatured: true,
    description: "Cadre diplomatique à doubles filets dorés et rubans d'angle marine, idéal pour académies et formations certifiantes.",
    seedData: {
      certificateTitle: "Certificat de Réussite",
      recipientAwardName: "Aïssatou Hossou",
      achievementProgram: "Ingénierie Digitale & Management de Projet",
    },
  },
  {
    id: "cert-attestation-stage-landscape",
    name: "Attestation de Stage & Fin de Formation",
    family: "D_CERTS",
    subcategory: "Attestation de stage",
    styleTag: "Institutionnel",
    archetype: "certificate_geometric_frame",
    defaultPaletteId: "royal-electric",
    defaultFormatId: "a4-landscape",
    pageCount: 1,
    isFeatured: true,
    description: "Attestation officielle en format paysage avec sceau doré, date et signature de la direction.",
    seedData: {
      certificateTitle: "Attestation de Stage",
      recipientAwardName: "Mireille Agbodjan",
      achievementProgram: "Stage Professionnel en Ressources Humaines & Audit",
    },
  },
  {
    id: "cert-work-attestation-portrait",
    name: "Attestation de Travail & de Service Officielle (A4)",
    family: "D_CERTS",
    subcategory: "Attestation de travail",
    styleTag: "Corporate",
    archetype: "letter_gold_seal",
    defaultPaletteId: "navy-gold-seal",
    defaultFormatId: "a4-portrait",
    pageCount: 1,
    description: "Attestation administrative verticale certifiant l'emploi, les fonctions exercées et l'ancienneté du collaborateur.",
    seedData: {
      subjectLine: "ATTESTATION OFFICIELLE DE TRAVAIL",
      bodyParagraphs: [
        "Nous soussignés, Direction Générale de Simplify Solutions International, attestons par la présente que M. Salifou Adnana est employé au sein de notre société en qualité d'Ingénieur Développeur Full Stack.",
        "Durant toute l'exécution de ses fonctions, l'intéressé a fait preuve d'une rigueur professionnelle irréprochable, d'une loyauté constante et d'une parfaite maîtrise technique.",
        "La présente attestation est délivrée à sa demande pour servir et valoir ce que de droit.",
      ],
    },
  },
  ...CERTIFICATE_TEMPLATES_30,

  // --------------------------------------------------------------------------
  // E. DOCUMENTS ADMINISTRATIFS ET PROFESSIONNELS
  // --------------------------------------------------------------------------
  {
    id: "admin-note-de-service",
    name: "Note de Service & Note d'Information Officielle",
    family: "E_ADMIN",
    subcategory: "Note de service",
    styleTag: "Institutionnel",
    archetype: "admin_official_memo",
    defaultPaletteId: "navy-gold-seal",
    defaultFormatId: "a4-portrait",
    pageCount: 1,
    description: "En-tête institutionnel avec cartouche de référence, destinataires, objet et visa de la direction.",
    seedData: {
      subjectLine: "NOTE DE SERVICE N° 2026-048 — Organisation des opérations trimestrielles",
    },
  },
  {
    id: "admin-pv-reunion",
    name: "Procès-Verbal de Réunion & Compte Rendu Exécutif",
    family: "E_ADMIN",
    subcategory: "Procès-verbal & Compte rendu",
    styleTag: "Corporate",
    archetype: "admin_official_memo",
    defaultPaletteId: "royal-electric",
    defaultFormatId: "a4-portrait",
    pageCount: 1,
    description: "Structure complète : participants présents, ordre du jour, résolutions adoptées et tableau de suivi des actions.",
    seedData: {
      subjectLine: "PROCÈS-VERBAL DU COMITÉ DE DIRECTION — SÉANCE DU JOUR",
    },
  },
  {
    id: "admin-ordre-mission",
    name: "Ordre de Mission & Bordereau de Transmission",
    family: "E_ADMIN",
    subcategory: "Ordre de mission",
    styleTag: "Institutionnel",
    archetype: "admin_official_memo",
    defaultPaletteId: "emerald-corporate",
    defaultFormatId: "a4-portrait",
    pageCount: 1,
    description: "Autorisation officielle de déplacement professionnel avec itinéraire, motif, moyen de transport et signatures.",
    seedData: {
      subjectLine: "ORDRE DE MISSION OFFICIEL N° OM-2026-112",
    },
  },

  // --------------------------------------------------------------------------
  // F. DOCUMENTS COMMERCIAUX ET FINANCIERS
  // --------------------------------------------------------------------------
  {
    id: "fin-invoice-navy-gold-pro",
    name: "Facture Professionnelle Marine & Or (Calcul Automatique)",
    family: "F_FINANCE",
    subcategory: "Facture",
    styleTag: "Commercial",
    archetype: "invoice_navy_gold",
    defaultPaletteId: "navy-gold-seal",
    defaultFormatId: "a4-portrait",
    pageCount: 1,
    isFeatured: true,
    isNew: true,
    description: "En-tête incurvé bleu marine et or, tableau détaillé des prestations avec calcul automatique HT/TVA/TTC et conditions de règlement.",
    seedData: {
      referenceNumber: "INV-2026-0842",
    },
  },
  {
    id: "fin-devis-commercial-modern",
    name: "Devis Commercial & Facture Pro Forma",
    family: "F_FINANCE",
    subcategory: "Devis commercial",
    styleTag: "Moderne",
    archetype: "invoice_navy_gold",
    defaultPaletteId: "royal-electric",
    defaultFormatId: "a4-portrait",
    pageCount: 1,
    isFeatured: true,
    description: "Proposition chiffrée claire avec durée de validité de l'offre, détail des livrables et encadré « Bon pour accord ».",
    seedData: {
      referenceNumber: "DEV-2026-0319",
    },
  },
  {
    id: "fin-recu-quittance",
    name: "Reçu de Paiement, Quittance & Bon de Commande",
    family: "F_FINANCE",
    subcategory: "Reçu de paiement & Quittance",
    styleTag: "Corporate",
    archetype: "invoice_navy_gold",
    defaultPaletteId: "emerald-corporate",
    defaultFormatId: "a4-portrait",
    pageCount: 1,
    description: "Justificatif officiel d'encaissement ou de commande avec récapitulatif financier et cachet d'acquittement.",
    seedData: {
      referenceNumber: "RECU-2026-0912",
    },
  },

  // --------------------------------------------------------------------------
  // G. DOCUMENTS RH ET GESTION DU PERSONNEL
  // --------------------------------------------------------------------------
  {
    id: "hr-contrat-travail-cdi",
    name: "Contrat de Travail (CDI / CDD / Stage — Multipage)",
    family: "G_HR",
    subcategory: "Contrat de travail",
    styleTag: "Institutionnel",
    archetype: "contract_multipage_legal",
    defaultPaletteId: "navy-gold-seal",
    defaultFormatId: "a4-portrait",
    pageCount: 2,
    legalDisclaimer: true,
    description: "Contrat complet sur 2 pages couvrant fonctions, période d'essai, rémunération, horaires, confidentialité et signatures.",
    seedData: {
      subjectLine: "CONTRAT DE TRAVAIL À DURÉE INDÉTERMINÉE (CDI)",
    },
  },
  {
    id: "hr-fiche-poste-eval",
    name: "Fiche de Poste, Fiche d'Évaluation & Demande de Congé",
    family: "G_HR",
    subcategory: "Fiche de poste",
    styleTag: "Corporate",
    archetype: "admin_official_memo",
    defaultPaletteId: "royal-electric",
    defaultFormatId: "a4-portrait",
    pageCount: 1,
    description: "Définition structurée des missions principales, indicateurs de performance, compétences requises et rattachement hiérarchique.",
    seedData: {
      subjectLine: "FICHE DE POSTE & RÉFÉRENTIEL DE COMPÉTENCES",
    },
  },

  // --------------------------------------------------------------------------
  // H. RAPPORTS, ÉTUDES ET DOCUMENTS TECHNIQUES
  // --------------------------------------------------------------------------
  {
    id: "rep-activity-2026-multipage",
    name: "Rapport d'Activité 2026 (Couverture Graphique + Synthèse)",
    family: "H_REPORTS",
    subcategory: "Rapport d'activité",
    styleTag: "Éditorial",
    archetype: "report_multipage_cover",
    defaultPaletteId: "royal-electric",
    defaultFormatId: "a4-portrait",
    pageCount: 2,
    isFeatured: true,
    isNew: true,
    description: "Modèle multipage comprenant une couverture géométrique contemporaine et une page de synthèse exécutive avec indicateurs clés.",
    seedData: {
      subjectLine: "Rapport d'Activité 2026",
      tagline: "Bilan Stratégique, Croissance Opérationnelle & Perspectives 2027",
    },
  },
  {
    id: "rep-audit-qhse-cahier",
    name: "Rapport d'Audit QHSE, Cahier des Charges & Étude SWOT",
    family: "H_REPORTS",
    subcategory: "Rapport d'audit & QHSE",
    styleTag: "Technique",
    archetype: "report_multipage_cover",
    defaultPaletteId: "emerald-corporate",
    defaultFormatId: "a4-portrait",
    pageCount: 2,
    description: "Dossier technique multipage pour audits qualité/sécurité, spécifications fonctionnelles et plans d'action.",
    seedData: {
      subjectLine: "Rapport d'Audit QHSE & Conformité",
      tagline: "Évaluation des Processus, Maîtrise des Risques & Plan d'Action Correctif",
    },
  },

  // --------------------------------------------------------------------------
  // I. DOCUMENTS JURIDIQUES ET CONTRACTUELS
  // --------------------------------------------------------------------------
  {
    id: "leg-service-contract-pro",
    name: "Contrat de Prestation de Services & Partenariat (2 Pages)",
    family: "I_LEGAL",
    subcategory: "Contrat de prestation de services",
    styleTag: "Institutionnel",
    archetype: "contract_multipage_legal",
    defaultPaletteId: "obsidian-gold",
    defaultFormatId: "a4-portrait",
    pageCount: 2,
    isFeatured: true,
    legalDisclaimer: true,
    description: "Convention contractuelle complète en 2 pages avec identification des parties, clauses détaillées, paraphes et bloc de signature.",
    seedData: {
      subjectLine: "CONTRAT DE PRESTATION DE SERVICES INTELLECTUELS",
    },
  },
  {
    id: "leg-nda-cgv",
    name: "Accord de Confidentialité (NDA) & Conditions Générales (CGV)",
    family: "I_LEGAL",
    subcategory: "Contrat de confidentialité (NDA)",
    styleTag: "Corporate",
    archetype: "contract_multipage_legal",
    defaultPaletteId: "bordeaux-institutional",
    defaultFormatId: "a4-portrait",
    pageCount: 2,
    legalDisclaimer: true,
    description: "Protection des informations sensibles, propriété intellectuelle, durée d'engagement et juridiction compétente.",
    seedData: {
      subjectLine: "ACCORD DE NON-DIVULGATION ET DE CONFIDENTIALITÉ (NDA)",
    },
  },

  // --------------------------------------------------------------------------
  // J. DOCUMENTS SCOLAIRES, UNIVERSITAIRES ET PÉDAGOGIQUES
  // --------------------------------------------------------------------------
  {
    id: "acad-memoire-cover-page",
    name: "Page de Garde de Mémoire Universitaire & Rapport de Stage",
    family: "J_ACADEMIC",
    subcategory: "Page de garde de mémoire",
    styleTag: "Académique",
    archetype: "report_multipage_cover",
    defaultPaletteId: "navy-gold-seal",
    defaultFormatId: "a4-portrait",
    pageCount: 2,
    description: "Page de garde académique normalisée avec université, faculté, thème de soutenance, maître de mémoire et jury.",
    seedData: {
      subjectLine: "MÉMOIRE DE FIN D'ÉTUDES — MASTER PROFESSIONNEL",
      tagline: "Impact de la Transformation Digitale sur la Performance des Entreprises",
    },
  },
  {
    id: "acad-bulletin-releve",
    name: "Relevé de Notes, Bulletin Scolaire & Plan de Cours",
    family: "J_ACADEMIC",
    subcategory: "Bulletin scolaire & Relevé de notes",
    styleTag: "Académique",
    archetype: "planner_grid_table",
    defaultPaletteId: "royal-electric",
    defaultFormatId: "a4-portrait",
    pageCount: 1,
    description: "Tableau structuré des unités d'enseignement, crédits validés, moyennes et appréciation du conseil pédagogique.",
    seedData: {
      subjectLine: "RELEVÉ DE NOTES & ÉVALUATION PÉDAGOGIQUE",
    },
  },

  // --------------------------------------------------------------------------
  // K. MARKETING, COMMUNICATION ET PUBLICITÉ
  // --------------------------------------------------------------------------
  {
    id: "mkt-communique-presse-pro",
    name: "Communiqué de Presse Officiel & Note d'Annonce Média",
    family: "K_MARKETING",
    subcategory: "Communiqué de presse",
    styleTag: "Corporate",
    archetype: "admin_official_memo",
    defaultPaletteId: "royal-electric",
    defaultFormatId: "a4-portrait",
    pageCount: 1,
    description: "Communiqué de presse structuré pour annonces officielles, lancements de produits et relations publiques.",
    seedData: {
      subjectLine: "COMMUNIQUÉ DE PRESSE — POUR DIFFUSION IMMÉDIATE",
      tagline: "Lancement officiel de notre nouvelle suite documentaire internationale",
    },
  },
  {
    id: "mkt-flyer-affiche-event-pro",
    name: "Affiche Flyer Événementiel & Conférence (800 × 1200 px)",
    family: "K_MARKETING",
    subcategory: "Affiche flyer",
    styleTag: "Moderne",
    archetype: "flyer_event_promo",
    defaultPaletteId: "royal-electric",
    defaultFormatId: "flyer-a5",
    pageCount: 1,
    isFeatured: true,
    isNew: true,
    description: "Affiche flyer moderne grand impact pour conférences, séminaires, concerts, formations et lancements.",
    seedData: {
      organizationName: "Simplify Events",
      subjectLine: "GRAND SOMMET DE L'INNOVATION DIGITALE 2026",
      tagline: "Rejoignez plus de 500 décideurs, experts et créateurs pour une journée d'exception",
      documentDate: "Samedi 24 Novembre 2026 · 09h00",
      documentCity: "Palais des Congrès, Cotonou",
    },
  },
  {
    id: "mkt-flyer-promo-commercial",
    name: "Affiche Flyer Promotionnelle & Offre Spéciale (800 × 1200 px)",
    family: "K_MARKETING",
    subcategory: "Affiche flyer",
    styleTag: "Commercial",
    archetype: "flyer_event_promo",
    defaultPaletteId: "coral-editorial",
    defaultFormatId: "flyer-a5",
    pageCount: 1,
    isFeatured: true,
    description: "Flyer commercial percutant pour offres promotionnelles, ouverture de boutique, masterclass et campagnes marketing.",
    seedData: {
      organizationName: "Agence NovaCom",
      subjectLine: "OFFRE EXCEPTIONNELLE — JUSQU'À -40% SUR NOS PACKS PRO",
      tagline: "Boostez votre visibilité digitale avec nos solutions clés en main pour entreprises",
      documentDate: "Offre valable du 10 au 30 Novembre 2026",
      documentCity: "Cotonou · Abidjan · Dakar · Paris",
    },
  },
  {
    id: "mkt-banner-web-hero",
    name: "Bannière Web Hero & En-tête de Site (1200 × 400 px)",
    family: "K_MARKETING",
    subcategory: "Bannière web",
    styleTag: "Moderne",
    archetype: "visual_wide_banner",
    defaultPaletteId: "royal-electric",
    defaultFormatId: "web-banner",
    pageCount: 1,
    isFeatured: true,
    isNew: true,
    description: "Bannière web panoramique 1200 × 400 px avec accroche, proposition de valeur, portrait et bouton d'action.",
    seedData: {
      organizationName: "Simplify Cloud",
      organizationSub: "SOLUTIONS DIGITALES & IA",
      subjectLine: "Digitalisez vos documents et accélérez votre croissance",
      tagline: "Une plateforme tout-en-un pour concevoir, signer et diffuser vos documents professionnels.",
      photoUrl: BUILTIN_PORTRAIT_AVATARS.female_exec_1,
      showPhoto: true,
    },
  },
  {
    id: "mkt-banner-youtube-channel",
    name: "Bannière YouTube Officielle Multi-Écrans (2560 × 1440 px)",
    family: "K_MARKETING",
    subcategory: "Bannière YouTube",
    styleTag: "Créatif",
    archetype: "visual_youtube_banner",
    defaultPaletteId: "amethyst-creative",
    defaultFormatId: "youtube-banner",
    pageCount: 1,
    isFeatured: true,
    isNew: true,
    description: "Habillage de chaîne YouTube 2560 × 1440 px avec zone de sécurité centrale TV/PC/Mobile, avatar et bouton S'abonner.",
    seedData: {
      fullName: "Salifou Adnana",
      jobTitle: "Tech, Ingénierie Logicielle & Innovation",
      organizationName: "CHAÎNE OFFICIELLE",
      subjectLine: "NOUVELLE VIDÉO CHAQUE SEMAINE",
      tagline: "Tutoriels avancés, architecture cloud, design système et entrepreneuriat tech.",
      photoUrl: BUILTIN_PORTRAIT_AVATARS.male_exec_1,
      showPhoto: true,
    },
  },
  {
    id: "mkt-post-carre-instagram-linkedin",
    name: "Post Carré Réseaux Sociaux — Annonce & Carrousel (1080 × 1080 px)",
    family: "K_MARKETING",
    subcategory: "Post carré",
    styleTag: "Moderne",
    archetype: "visual_social_square",
    defaultPaletteId: "royal-electric",
    defaultFormatId: "social-square",
    pageCount: 1,
    isFeatured: true,
    isNew: true,
    description: "Visuel carré 1080 × 1080 px pour Instagram, LinkedIn et Facebook avec carte centrale, portrait et appel à l'action.",
    seedData: {
      organizationName: "Simplify Studio",
      organizationSub: "COMMUNICATION & DESIGN",
      subjectLine: "5 Clés pour Réussir votre Transformation Digitale en 2026",
      tagline: "Découvrez notre nouveau guide stratégique pour optimiser vos processus et gagner en productivité.",
      photoUrl: BUILTIN_PORTRAIT_AVATARS.female_green_2,
      showPhoto: true,
    },
  },
  {
    id: "mkt-banner-linkedin-cover",
    name: "Bannière de Profil LinkedIn Corporate & Dirigeant (1584 × 396 px)",
    family: "K_MARKETING",
    subcategory: "Bannière LinkedIn",
    styleTag: "Corporate",
    archetype: "visual_wide_banner",
    defaultPaletteId: "navy-gold-seal",
    defaultFormatId: "linkedin-banner",
    pageCount: 1,
    isFeatured: true,
    isNew: true,
    description: "Couverture LinkedIn professionnelle 1584 × 396 px mettant en valeur votre expertise, votre entreprise et vos coordonnées.",
    seedData: {
      fullName: "Jean-Baptiste Hounkpatin",
      jobTitle: "Directeur des Systèmes d'Information & Conseil",
      organizationName: "Cabinet Hounkpatin",
      organizationSub: "STRATÉGIE · CLOUD · CYBERSÉCURITÉ",
      subjectLine: "Accompagner les entreprises vers l'excellence opérationnelle",
      tagline: "Conseil en architecture digitale, gouvernance IT et pilotage de grands projets.",
      photoUrl: BUILTIN_PORTRAIT_AVATARS.male_gold_2,
      showPhoto: true,
    },
  },
  {
    id: "mkt-banner-promo-ads",
    name: "Bannière Promo Publicitaire & Campagne Sponsorisée (1200 × 628 px)",
    family: "K_MARKETING",
    subcategory: "Bannière promo",
    styleTag: "Commercial",
    archetype: "visual_wide_banner",
    defaultPaletteId: "emerald-corporate",
    defaultFormatId: "promo-banner",
    pageCount: 1,
    isFeatured: true,
    isNew: true,
    description: "Format publicitaire universel 1200 × 628 px pour campagnes sponsorisées, lancements de produits et offres spéciales.",
    seedData: {
      organizationName: "Simplify Business",
      organizationSub: "OFFRE DE LANCEMENT",
      subjectLine: "Passez à la vitesse supérieure avec nos outils intelligents",
      tagline: "Essayez gratuitement notre suite professionnelle et automatisez votre gestion documentaire.",
      photoUrl: BUILTIN_PORTRAIT_AVATARS.female_blue_3,
      showPhoto: true,
    },
  },
  {
    id: "mkt-story-instagram-whatsapp",
    name: "Story Verticale Instagram, WhatsApp & Facebook (1080 × 1920 px)",
    family: "K_MARKETING",
    subcategory: "Story",
    styleTag: "Créatif",
    archetype: "visual_story_reel",
    defaultPaletteId: "amethyst-creative",
    defaultFormatId: "story",
    pageCount: 1,
    isFeatured: true,
    isNew: true,
    description: "Story plein écran 9:16 (1080 × 1920 px) avec anneau portrait lumineux, carte verre dépoli et sticker d'action.",
    seedData: {
      fullName: "Aïssatou Dossou",
      organizationName: "NovaCom Agency",
      subjectLine: "MASTERCLASS DIGITALE EXCLUSIVE",
      tagline: "Inscrivez-vous dès maintenant pour maîtriser le branding et la création de contenu pro.",
      photoUrl: BUILTIN_PORTRAIT_AVATARS.female_exec_1,
      showPhoto: true,
    },
  },
  {
    id: "mkt-short-youtube-vertical",
    name: "Visuel & Miniature YouTube Short / Reel (1080 × 1920 px)",
    family: "K_MARKETING",
    subcategory: "Short",
    styleTag: "Moderne",
    archetype: "visual_story_reel",
    defaultPaletteId: "royal-electric",
    defaultFormatId: "short",
    pageCount: 1,
    isFeatured: true,
    isNew: true,
    description: "Format vertical 9:16 (1080 × 1920 px) optimisé pour les couvertures YouTube Shorts et Reels à fort taux de clic.",
    seedData: {
      fullName: "David Mensah",
      organizationName: "Simplify Tech",
      subjectLine: "3 ASTUCES POUR CODER 2× PLUS VITE",
      tagline: "Découvrez les meilleures pratiques d'architecture moderne en 60 secondes.",
      photoUrl: BUILTIN_PORTRAIT_AVATARS.male_exec_1,
      showPhoto: true,
    },
  },
  {
    id: "mkt-tiktok-creator-cover",
    name: "Visuel & Couverture TikTok Créateur & Live (1080 × 1920 px)",
    family: "K_MARKETING",
    subcategory: "TikTok",
    styleTag: "Créatif",
    archetype: "visual_story_reel",
    defaultPaletteId: "coral-editorial",
    defaultFormatId: "tiktok",
    pageCount: 1,
    isFeatured: true,
    isNew: true,
    description: "Modèle vertical 1080 × 1920 px conçu pour les annonces TikTok Live, couvertures de vidéos virales et créateurs.",
    seedData: {
      fullName: "Koffi Adébayor",
      organizationName: "Koffi Tech Live",
      subjectLine: "LIVE CE SOIR À 20H00 — QUESTIONS & RÉPONSES",
      tagline: "On analyse vos projets en direct et on partage nos meilleures ressources !",
      photoUrl: BUILTIN_PORTRAIT_AVATARS.male_purple_3,
      showPhoto: true,
    },
  },
  {
    id: "mkt-poster-a3-grand-format",
    name: "Affiche Grand Format A3 — Salon & Exposition (1122 × 1587 px)",
    family: "K_MARKETING",
    subcategory: "Affiche flyer",
    styleTag: "Institutionnel",
    archetype: "flyer_event_promo",
    defaultPaletteId: "navy-gold-seal",
    defaultFormatId: "a3-poster",
    pageCount: 1,
    description: "Affiche officielle grand format A3 pour salons internationaux, forums universitaires et affichage institutionnel.",
    seedData: {
      organizationName: "Forum International Simplify",
      subjectLine: "SALON DE L'ENTREPRENEURIAT & DU NUMÉRIQUE 2026",
      tagline: "Expositions, tables rondes ministérielles, démonstrations IA et networking B2B",
    },
  },

  // --- NOUVEAUX MODÈLES DE BANNIÈRES WEB (TOTAL >= 5) ---
  {
    id: "mkt-banner-web-saas-platform",
    name: "Bannière Web SaaS Cloud & Plateforme IA (1200 × 400 px)",
    family: "K_MARKETING",
    subcategory: "Bannière web",
    styleTag: "Tech",
    archetype: "visual_wide_banner",
    defaultPaletteId: "cyan-executive",
    defaultFormatId: "web-banner",
    pageCount: 1,
    isFeatured: true,
    isNew: true,
    description: "Bannière hero pour produit SaaS moderne : badge produit, proposition de valeur claire, KPI chiffré et bouton d'essai gratuit.",
    seedData: {
      organizationName: "Simplify Cloud AI",
      organizationSub: "NOUVELLE GÉNÉRATION DE WORKFLOWS",
      subjectLine: "Automatisez 80% de vos tâches documentaires grâce à l'IA",
      tagline: "Sécurité renforcée, conformité RGPD et intégration en 1 clic avec vos outils favoris.",
      fullName: "Marc-Aurèle Kpodé",
      jobTitle: "VP of Product",
      photoUrl: BUILTIN_PORTRAIT_AVATARS.male_exec_1,
      showPhoto: true,
    },
  },
  {
    id: "mkt-banner-web-ecommerce-flash",
    name: "Bannière Web E-Commerce — Ventes Privées & Soldes Flash (1200 × 400 px)",
    family: "K_MARKETING",
    subcategory: "Bannière web",
    styleTag: "Commercial",
    archetype: "visual_wide_banner",
    defaultPaletteId: "coral-editorial",
    defaultFormatId: "web-banner",
    pageCount: 1,
    isFeatured: true,
    isNew: true,
    description: "Design e-commerce percutant avec réduction jusqu'à -50%, code promo en surbrillance et compte à rebours.",
    seedData: {
      organizationName: "Maison Luxura",
      organizationSub: "VENTES PRIVÉES EXCLUSIVES",
      subjectLine: "Jusqu'à -50% sur l'ensemble de la Collection Signature",
      tagline: "Offre valable jusqu'à dimanche minuit avec livraison offerte dès 50€ d'achat.",
      fullName: "Service Client Privilège",
      jobTitle: "Conseil & Commandes VIP",
      photoUrl: BUILTIN_PORTRAIT_AVATARS.female_exec_1,
      showPhoto: true,
    },
  },
  {
    id: "mkt-banner-web-agency-bento",
    name: "Bannière Web Agence Digitale — Stratégie 360° & Design (1200 × 400 px)",
    family: "K_MARKETING",
    subcategory: "Bannière web",
    styleTag: "Créatif",
    archetype: "visual_wide_banner",
    defaultPaletteId: "amethyst-creative",
    defaultFormatId: "web-banner",
    pageCount: 1,
    isNew: true,
    description: "Visuel studio créatif bento : typographie bold, étoiles d'avis client ★★★★★ et invitation à planifier un audit gratuit.",
    seedData: {
      organizationName: "Nova Digital Studio",
      organizationSub: "BRANCHE CRÉATIVE & UX/UI",
      subjectLine: "Des expériences digitales mémorables qui transforment vos visiteurs en clients",
      tagline: "+120 marques accompagnées en Europe et en Afrique depuis 2020.",
      fullName: "Sonia Gbaguidi",
      jobTitle: "Directrice de Création",
      photoUrl: BUILTIN_PORTRAIT_AVATARS.female_green_2,
      showPhoto: true,
    },
  },
  {
    id: "mkt-banner-web-webinar-summit",
    name: "Bannière Web Grand Webinaire & Sommet Innovation (1200 × 400 px)",
    family: "K_MARKETING",
    subcategory: "Bannière web",
    styleTag: "Institutionnel",
    archetype: "visual_wide_banner",
    defaultPaletteId: "royal-electric",
    defaultFormatId: "web-banner",
    pageCount: 1,
    isNew: true,
    description: "Annonce officielle de conférence live avec dates, intervenant vedette et lien d'inscription gratuit.",
    seedData: {
      organizationName: "Forum Tech Summit 2026",
      organizationSub: "CONFÉRENCE EN LIGNE GRATUITE",
      subjectLine: "L'Avenir de l'Ingénierie Logicielle & des Systèmes Distribués",
      tagline: "Jeudi 26 Mars 2026 à 18h00 GMT · 3 Keynotes & Table Ronde Ouverte.",
      fullName: "Dr. Paul Houindo",
      jobTitle: "Chercheur Associé & CTO",
      photoUrl: BUILTIN_PORTRAIT_AVATARS.male_gold_2,
      showPhoto: true,
    },
  },

  // --- NOUVEAUX MODÈLES DE BANNIÈRES YOUTUBE (TOTAL >= 5) ---
  {
    id: "mkt-banner-yt-gaming-stream",
    name: "Bannière YouTube Gaming, Esports & Streaming (2560 × 1440 px)",
    family: "K_MARKETING",
    subcategory: "Bannière YouTube",
    styleTag: "Créatif",
    archetype: "visual_youtube_banner",
    defaultPaletteId: "amethyst-creative",
    defaultFormatId: "youtube-banner",
    pageCount: 1,
    isFeatured: true,
    isNew: true,
    description: "Design gamer haute tension néon violet et cyan avec planning des streams Twitch/YouTube et bouton S'abonner.",
    seedData: {
      fullName: "Alex 'Vortex' Durand",
      jobTitle: "Pro Player & Streamer Twitch / YouTube",
      organizationName: "VORTEX GAMING",
      subjectLine: "STREAM LIVE DU MERCREDI AU DIMANCHE À 21H",
      tagline: "Gameplay compétitif, guides tactiques et cast des tournois majeurs.",
      photoUrl: BUILTIN_PORTRAIT_AVATARS.male_purple_3,
      showPhoto: true,
    },
  },
  {
    id: "mkt-banner-yt-finance-invest",
    name: "Bannière YouTube Business, Finance & Investissement (2560 × 1440 px)",
    family: "K_MARKETING",
    subcategory: "Bannière YouTube",
    styleTag: "Corporate",
    archetype: "visual_youtube_banner",
    defaultPaletteId: "obsidian-gold",
    defaultFormatId: "youtube-banner",
    pageCount: 1,
    isNew: true,
    description: "Habillage premium noir et or pour créateurs finance : analyse de marché, immobilier, gestion de patrimoine.",
    seedData: {
      fullName: "Édouard de Montmirail",
      jobTitle: "Gestionnaire de Patrimoine & Auteur",
      organizationName: "CLUB DES INVESTISSEURS",
      subjectLine: "COMPRENDRE L'ÉCONOMIE & CONSTRUIRE SA LIBERTÉ",
      tagline: "Vidéos chaque mardi et samedi : analyses graphiques, fiscalité et stratégies long terme.",
      photoUrl: BUILTIN_PORTRAIT_AVATARS.male_gold_2,
      showPhoto: true,
    },
  },
  {
    id: "mkt-banner-yt-dev-tech-hub",
    name: "Bannière YouTube Code, Architecture & DevOps (2560 × 1440 px)",
    family: "K_MARKETING",
    subcategory: "Bannière YouTube",
    styleTag: "Tech",
    archetype: "visual_youtube_banner",
    defaultPaletteId: "royal-electric",
    defaultFormatId: "youtube-banner",
    pageCount: 1,
    isNew: true,
    description: "Modèle tech avec terminal de commande, stack TypeScript / React / Rust et tutoriels avancés.",
    seedData: {
      fullName: "Salifou Adnana",
      jobTitle: "Full Stack Engineer & Cloud Architect",
      organizationName: "DEV ACADEMY",
      subjectLine: "CODE PROPRE, ARCHITECTURE & BONNES PRATIQUES",
      tagline: "Tutos complets sans blabla pour devenir un développeur d'élite.",
      photoUrl: BUILTIN_PORTRAIT_AVATARS.male_exec_1,
      showPhoto: true,
    },
  },
  {
    id: "mkt-banner-yt-podcast-talk",
    name: "Bannière YouTube Studio Podcast & Talk Show (2560 × 1440 px)",
    family: "K_MARKETING",
    subcategory: "Bannière YouTube",
    styleTag: "Éditorial",
    archetype: "visual_youtube_banner",
    defaultPaletteId: "coral-editorial",
    defaultFormatId: "youtube-banner",
    pageCount: 1,
    isNew: true,
    description: "Couverture de chaîne podcast avec badges Spotify / Apple Podcasts et portrait des animateurs.",
    seedData: {
      fullName: "Nathalie & Fabrice",
      jobTitle: "Fondateurs & Hôtes du Podcast",
      organizationName: "LE GRAND TALK BUSINESS",
      subjectLine: "DANS LES COULISSES DES MEILLEURS ENTREPRENEURS",
      tagline: "Un nouvel épisode passionnant tous les lundis matin à 7h.",
      photoUrl: BUILTIN_PORTRAIT_AVATARS.female_blue_3,
      showPhoto: true,
    },
  },

  // --- NOUVEAUX MODÈLES DE POSTS CARRÉS (TOTAL >= 5) ---
  {
    id: "mkt-post-quote-inspiration",
    name: "Post Carré Citation Inspirante & Leadership (1080 × 1080 px)",
    family: "K_MARKETING",
    subcategory: "Post carré",
    styleTag: "Élégant",
    archetype: "visual_social_square",
    defaultPaletteId: "obsidian-gold",
    defaultFormatId: "social-square",
    pageCount: 1,
    isFeatured: true,
    isNew: true,
    description: "Post avec guillemets or géants, typographie serif prestigieuse et portrait d'auteur pour maximiser les partages.",
    seedData: {
      organizationName: "Leadership & Excellence",
      organizationSub: "LA PENSÉE DU JOUR",
      subjectLine: "« La simplicité est la sophistication suprême de toute stratégie d'entreprise. »",
      tagline: "Partagez cette réflexion avec votre équipe si vous croyez en la puissance de l'essentiel.",
      fullName: "Claire Vessah",
      jobTitle: "Directrice Exécutive",
      photoUrl: BUILTIN_PORTRAIT_AVATARS.female_exec_1,
      showPhoto: true,
    },
  },
  {
    id: "mkt-post-product-launch-card",
    name: "Post Carré Lancement de Produit & Fonctionnalités (1080 × 1080 px)",
    family: "K_MARKETING",
    subcategory: "Post carré",
    styleTag: "Tech",
    archetype: "visual_social_square",
    defaultPaletteId: "cyan-executive",
    defaultFormatId: "social-square",
    pageCount: 1,
    isNew: true,
    description: "Carte d'annonce de nouveau produit avec 3 bénéfices clés à puces et badge de disponibilité immédiate.",
    seedData: {
      organizationName: "Simplify Hub v3.0",
      organizationSub: "NOUVEAUTÉ PRODUIT",
      subjectLine: "Découvrez notre nouveau moteur d'édition intelligente 2026",
      tagline: "• Vitesse 3× plus rapide\n• Export PDF vectoriel ultra-net\n• 50+ templates professionnels inclus",
      photoUrl: BUILTIN_PORTRAIT_AVATARS.male_exec_1,
      showPhoto: true,
    },
  },
  {
    id: "mkt-post-tips-infographic",
    name: "Post Carré Infographie — 5 Conseils Clés (1080 × 1080 px)",
    family: "K_MARKETING",
    subcategory: "Post carré",
    styleTag: "Moderne",
    archetype: "visual_social_square",
    defaultPaletteId: "emerald-corporate",
    defaultFormatId: "social-square",
    pageCount: 1,
    isNew: true,
    description: "Infographie carrousel LinkedIn et Instagram structurée pour un engagement fort avec signet 'Enregistrer ce post'.",
    seedData: {
      organizationName: "Simplify Conseils",
      organizationSub: "GUIDE PRATIQUE",
      subjectLine: "5 erreurs fréquentes à éviter absolument sur vos devis et factures",
      tagline: "Mentions légales obligatoires, délais de paiement et conformité pour sécuriser votre trésorerie.",
      photoUrl: BUILTIN_PORTRAIT_AVATARS.female_green_2,
      showPhoto: true,
    },
  },
  {
    id: "mkt-post-hiring-job-card",
    name: "Post Carré Nous Recrutons — Offre d'Emploi Clé (1080 × 1080 px)",
    family: "K_MARKETING",
    subcategory: "Post carré",
    styleTag: "Corporate",
    archetype: "visual_social_square",
    defaultPaletteId: "royal-electric",
    defaultFormatId: "social-square",
    pageCount: 1,
    isNew: true,
    description: "Annonce d'embauche professionnelle avec titre du poste, salaire indicatif, télétravail et adresse de candidature.",
    seedData: {
      organizationName: "Simplify Recrutement",
      organizationSub: "ON RECRUTE !",
      subjectLine: "Nous recherchons un(e) Senior Full Stack Engineer (CDI · Remote)",
      tagline: "Rejoignez une équipe agile et passionnée. Envoyez votre CV ou portfolio dès aujourd'hui !",
      photoUrl: BUILTIN_PORTRAIT_AVATARS.female_blue_3,
      showPhoto: true,
    },
  },

  // --- NOUVEAUX MODÈLES DE BANNIÈRES LINKEDIN (TOTAL >= 5) ---
  {
    id: "mkt-banner-li-cloud-architect",
    name: "Bannière LinkedIn Architecte Cloud & Consultant IT (1584 × 396 px)",
    family: "K_MARKETING",
    subcategory: "Bannière LinkedIn",
    styleTag: "Tech",
    archetype: "visual_wide_banner",
    defaultPaletteId: "cyan-executive",
    defaultFormatId: "linkedin-banner",
    pageCount: 1,
    isFeatured: true,
    isNew: true,
    description: "Couverture LinkedIn valorisant certifications AWS/GCP, compétences Kubernetes et vision d'ingénierie.",
    seedData: {
      fullName: "Koffi Adébayor",
      jobTitle: "Lead Cloud Architect & DevOps Consultant",
      organizationName: "CLOUD MASTERY",
      organizationSub: "INFRASTRUCTURE · KUBERNETES · FINOPS",
      subjectLine: "Construire des architectures cloud résilientes, sécurisées et scalables",
      tagline: "Audit d'infrastructure, optimisation des coûts et automatisation CI/CD pour scale-ups.",
      photoUrl: BUILTIN_PORTRAIT_AVATARS.male_purple_3,
      showPhoto: true,
    },
  },
  {
    id: "mkt-banner-li-executive-coach",
    name: "Bannière LinkedIn Coach Exécutif & Conférencier (1584 × 396 px)",
    family: "K_MARKETING",
    subcategory: "Bannière LinkedIn",
    styleTag: "Élégant",
    archetype: "visual_wide_banner",
    defaultPaletteId: "obsidian-gold",
    defaultFormatId: "linkedin-banner",
    pageCount: 1,
    isNew: true,
    description: "Bannière statutaire noir et or pour dirigeants, conférenciers TEDx et coachs de cadres supérieurs.",
    seedData: {
      fullName: "Béatrice d'Almeida",
      jobTitle: "Executive Coach & Conférencière Internationale",
      organizationName: "LEADERSHIP EXCELLENCE",
      organizationSub: "ACCOMPAGNEMENT DE DIRIGEANTS",
      subjectLine: "Révélez le plein potentiel de votre leadership et fédérez vos équipes",
      tagline: "Auteur du best-seller 'Décider avec clarté' · Interventions en comités de direction.",
      photoUrl: BUILTIN_PORTRAIT_AVATARS.female_exec_1,
      showPhoto: true,
    },
  },
  {
    id: "mkt-banner-li-realestate-lux",
    name: "Bannière LinkedIn Conseil Immobilier de Prestige (1584 × 396 px)",
    family: "K_MARKETING",
    subcategory: "Bannière LinkedIn",
    styleTag: "Luxe",
    archetype: "visual_wide_banner",
    defaultPaletteId: "obsidian-gold",
    defaultFormatId: "linkedin-banner",
    pageCount: 1,
    isNew: true,
    description: "Design prestigieux avec silhouette urbaine, propriétés exclusives et coordonnées d'agence privée.",
    seedData: {
      fullName: "Juliana Silva",
      jobTitle: "Directrice des Ventes Immobilières Prestige",
      organizationName: "LARANA PROPERTIES",
      organizationSub: "IMMOBILIER DE LUXE & INVESTISSEMENT",
      subjectLine: "Votre partenaire privilégié pour l'acquisition de biens d'exception",
      tagline: "Portefeuille privé off-market · Paris, Côte d'Azur, Genève et Lisbonne.",
      photoUrl: BUILTIN_PORTRAIT_AVATARS.female_exec_1,
      showPhoto: true,
    },
  },
  {
    id: "mkt-banner-li-lawyer-partner",
    name: "Bannière LinkedIn Avocat Associé & Droit des Affaires (1584 × 396 px)",
    family: "K_MARKETING",
    subcategory: "Bannière LinkedIn",
    styleTag: "Institutionnel",
    archetype: "visual_wide_banner",
    defaultPaletteId: "navy-gold-seal",
    defaultFormatId: "linkedin-banner",
    pageCount: 1,
    isNew: true,
    description: "Habillage sérieux et raffiné bleu marine et or pour cabinets d'avocats, experts-comptables et notaires.",
    seedData: {
      fullName: "Me Antoine de Saint-Germain",
      jobTitle: "Avocat Associé au Barreau de Paris",
      organizationName: "SAINT-GERMAIN AVOCATS",
      organizationSub: "DROIT CORPORATE & FUSIONS-ACQUISITIONS",
      subjectLine: "Sécuriser vos transactions stratégiques avec rigueur et indépendance",
      tagline: "Conseil aux conseils d'administration, restructurations et contentieux d'affaires.",
      photoUrl: BUILTIN_PORTRAIT_AVATARS.male_gold_2,
      showPhoto: true,
    },
  },

  // --- NOUVEAUX MODÈLES DE BANNIÈRES PROMO (TOTAL >= 5) ---
  {
    id: "mkt-promo-black-friday-deals",
    name: "Bannière Promo Black Friday & Offres Choc (1200 × 628 px)",
    family: "K_MARKETING",
    subcategory: "Bannière promo",
    styleTag: "Commercial",
    archetype: "visual_wide_banner",
    defaultPaletteId: "monochrome-minimal",
    defaultFormatId: "promo-banner",
    pageCount: 1,
    isFeatured: true,
    isNew: true,
    description: "Design jaune sécurité et noir profond avec bandeau -70% géant et bouton d'action immédiat.",
    seedData: {
      organizationName: "BLACK FRIDAY 2026",
      organizationSub: "OFFRES LIMITÉES DANS LE TEMPS",
      subjectLine: "Jusqu'à -70% sur tout le catalogue professionnel !",
      tagline: "Stocks ultra-limités · Utilisez le code 'BF2026' au moment du paiement.",
      photoUrl: BUILTIN_PORTRAIT_AVATARS.male_exec_1,
      showPhoto: true,
    },
  },
  {
    id: "mkt-promo-flash-sale-weekend",
    name: "Bannière Promo Vente Flash 48H Week-end (1200 × 628 px)",
    family: "K_MARKETING",
    subcategory: "Bannière promo",
    styleTag: "Commercial",
    archetype: "visual_wide_banner",
    defaultPaletteId: "coral-editorial",
    defaultFormatId: "promo-banner",
    pageCount: 1,
    isNew: true,
    description: "Visuel d'urgence commercial avec minuteur stylisé, livraison offerte et remises échelonnées.",
    seedData: {
      organizationName: "FLASH WEEK-END",
      organizationSub: "48 HEURES CHRONO",
      subjectLine: "Vente Flash Exclusive : 2 Produits Achetés = 1 Offert",
      tagline: "Faites le plein de fournitures professionnelles avant la fin du décompte dimanche soir !",
      photoUrl: BUILTIN_PORTRAIT_AVATARS.female_blue_3,
      showPhoto: true,
    },
  },
  {
    id: "mkt-promo-new-season-collection",
    name: "Bannière Promo Nouvelle Collection Saisonnière (1200 × 628 px)",
    family: "K_MARKETING",
    subcategory: "Bannière promo",
    styleTag: "Créatif",
    archetype: "visual_wide_banner",
    defaultPaletteId: "emerald-corporate",
    defaultFormatId: "promo-banner",
    pageCount: 1,
    isNew: true,
    description: "Ambiance soignée émeraude et ivoire pour lancement de nouvelles gammes et lookbooks.",
    seedData: {
      organizationName: "Collection Printemps 2026",
      organizationSub: "NOUVEAUTÉS EN BOUTIQUE",
      subjectLine: "Découvrez nos designs éco-conçus et notre nouvelle gamme durable",
      tagline: "Une alliance parfaite d'artisanat, d'élégance et de matériaux responsables.",
      photoUrl: BUILTIN_PORTRAIT_AVATARS.female_green_2,
      showPhoto: true,
    },
  },
  {
    id: "mkt-promo-annual-plan-discount",
    name: "Bannière Promo Abonnement Annuel — 3 Mois Gratuits (1200 × 628 px)",
    family: "K_MARKETING",
    subcategory: "Bannière promo",
    styleTag: "Tech",
    archetype: "visual_wide_banner",
    defaultPaletteId: "royal-electric",
    defaultFormatId: "promo-banner",
    pageCount: 1,
    isNew: true,
    description: "Bannière de conversion SaaS incitant au passage au forfait annuel avec badge de rentabilité.",
    seedData: {
      organizationName: "Simplify Pro",
      organizationSub: "OFFRE SPÉCIALE ABONNÉS",
      subjectLine: "Économisez 35% en passant au plan annuel d'entreprise",
      tagline: "Tous vos utilisateurs illimités, assistance dédiée 24/7 et sauvegardes automatisées.",
      photoUrl: BUILTIN_PORTRAIT_AVATARS.male_exec_1,
      showPhoto: true,
    },
  },

  // --- NOUVEAUX MODÈLES D'AFFICHES & FLYERS (TOTAL >= 5) ---
  {
    id: "mkt-flyer-food-gourmet-night",
    name: "Affiche Flyer Soirée Gastronomique & Dégustation (800 × 1200 px)",
    family: "K_MARKETING",
    subcategory: "Affiche flyer",
    styleTag: "Élégant",
    archetype: "flyer_event_promo",
    defaultPaletteId: "obsidian-gold",
    defaultFormatId: "flyer-a5",
    pageCount: 1,
    isFeatured: true,
    isNew: true,
    description: "Affiche de restaurant chic avec menu dégustation en 5 temps, accords mets-vins et réservation requise.",
    seedData: {
      organizationName: "Restaurant L'Épicurien",
      subjectLine: "SOIRÉE GASTRONOMIQUE ÉTOILÉE DU CHEF",
      tagline: "Un voyage sensoriel inédit à travers les terroirs d'exception et la haute gastronomie contemporaine.",
      documentDate: "Vendredi 17 Avril 2026 à 19h30",
      location: "32 Place de la Bourse, Paris",
      fullName: "Chef Pierre Gauthier",
      jobTitle: "Chef Étoilé & Meilleur Ouvrier de France",
    },
  },
  {
    id: "mkt-flyer-tech-summit-event",
    name: "Affiche Flyer Grand Forum Tech & IA Afrique 2026 (800 × 1200 px)",
    family: "K_MARKETING",
    subcategory: "Affiche flyer",
    styleTag: "Tech",
    archetype: "flyer_event_promo",
    defaultPaletteId: "cyan-executive",
    defaultFormatId: "flyer-a5",
    pageCount: 1,
    isNew: true,
    description: "Affiche d'événement technologique avec 25 conférenciers internationaux, ateliers de codage et stands startups.",
    seedData: {
      organizationName: "African Tech Innovation Summit",
      subjectLine: "LE PLUS GRAND RENDEZ-VOUS DU DIGITAL & DE L'IA",
      tagline: "3 jours de conférences inspirantes, de démonstrations robotiques et de rencontres B2B à fort impact.",
      documentDate: "12 au 14 Mai 2026",
      location: "Palais des Congrès de Cotonou",
      fullName: "Pr. Mamadou Traoré",
      jobTitle: "Président du Comité Scientifique",
    },
  },
  {
    id: "mkt-flyer-festival-design",
    name: "Affiche Flyer Festival des Arts & Créativité (800 × 1200 px)",
    family: "K_MARKETING",
    subcategory: "Affiche flyer",
    styleTag: "Créatif",
    archetype: "flyer_event_promo",
    defaultPaletteId: "coral-editorial",
    defaultFormatId: "flyer-a5",
    pageCount: 1,
    isNew: true,
    description: "Affiche festival vibrant avec palette corail et or, ateliers ouverts au public et billetterie en ligne.",
    seedData: {
      organizationName: "Festival Créatif 2026",
      subjectLine: "LE CARREFOUR DES CRÉATEURS & DESIGNERS",
      tagline: "Performances live, expositions éphémères, masterclasses et concerts en plein air.",
      documentDate: "Samedi 20 Juin 2026 dès 14h00",
      location: "Parc des Expositions, Nantes",
      fullName: "Comité d'Organisation",
      jobTitle: "Billetterie & Accès Presse",
    },
  },

  // --- NOUVEAUX MODÈLES DE STORIES (TOTAL >= 5) ---
  {
    id: "mkt-story-poll-quiz-card",
    name: "Story Sondage & Quiz Interactif (1080 × 1920 px)",
    family: "K_MARKETING",
    subcategory: "Story",
    styleTag: "Créatif",
    archetype: "visual_story_reel",
    defaultPaletteId: "amethyst-creative",
    defaultFormatId: "story",
    pageCount: 1,
    isFeatured: true,
    isNew: true,
    description: "Story verticale 9:16 avec boîte de sondage interactive A/B, avatar et appel à voter d'un simple clic.",
    seedData: {
      fullName: "Aïssatou Houngbédji",
      organizationName: "NovaCom Community",
      subjectLine: "QUESTION DU JOUR : QUEL EST VOTRE DÉFI MAJEUR ?",
      tagline: "Votez dans le sondage ci-dessous : Optimiser vos coûts ou Accélérer vos ventes ?",
      photoUrl: BUILTIN_PORTRAIT_AVATARS.female_exec_1,
      showPhoto: true,
    },
  },
  {
    id: "mkt-story-breaking-news-live",
    name: "Story Alerte Info & Breaking Announcement (1080 × 1920 px)",
    family: "K_MARKETING",
    subcategory: "Story",
    styleTag: "Moderne",
    archetype: "visual_story_reel",
    defaultPaletteId: "coral-editorial",
    defaultFormatId: "story",
    pageCount: 1,
    isNew: true,
    description: "Story à fort impact avec gyrophare visuel, grand titre d'annonce et bouton 'Swipe up' vers l'article.",
    seedData: {
      fullName: "L'Équipe Simplfy",
      organizationName: "FLASH INFO PRODUIT",
      subjectLine: "IMPORTANTE MISE À JOUR DISPONIBLE DÈS MAINTENANT !",
      tagline: "Découvrez plus de 50 nouveaux modèles et le moteur multi-couleurs en direct.",
      photoUrl: BUILTIN_PORTRAIT_AVATARS.female_blue_3,
      showPhoto: true,
    },
  },
  {
    id: "mkt-story-customer-review-star",
    name: "Story Avis Client 5 Étoiles & Preuve Sociale (1080 × 1920 px)",
    family: "K_MARKETING",
    subcategory: "Story",
    styleTag: "Élégant",
    archetype: "visual_story_reel",
    defaultPaletteId: "obsidian-gold",
    defaultFormatId: "story",
    pageCount: 1,
    isNew: true,
    description: "Story mettant en valeur les 5 étoiles ★★★★★, un extrait de témoignage client authentique et sa photo.",
    seedData: {
      fullName: "Marc-Antoine Delorme",
      organizationName: "Directeur Financier · Groupe Altima",
      subjectLine: "« Simplify nous a fait économiser 15 heures par semaine dès le premier mois. »",
      tagline: "Témoignage certifié 5 étoiles ★★★★★ sur Trustpilot.",
      photoUrl: BUILTIN_PORTRAIT_AVATARS.male_exec_1,
      showPhoto: true,
    },
  },
  {
    id: "mkt-story-countdown-event-live",
    name: "Story Compte à Rebours J-2 Avant Événement (1080 × 1920 px)",
    family: "K_MARKETING",
    subcategory: "Story",
    styleTag: "Tech",
    archetype: "visual_story_reel",
    defaultPaletteId: "royal-electric",
    defaultFormatId: "story",
    pageCount: 1,
    isNew: true,
    description: "Story avec sticker de compte à rebours dynamique J-2, heure précise et rappel à ajouter au calendrier.",
    seedData: {
      fullName: "David Mensah",
      organizationName: "Simplify Keynote 2026",
      subjectLine: "J-2 AVANT LA GRANDE CONFÉRENCE ANNUELLE !",
      tagline: "Les places en présentiel sont complètes. Rejoignez le stream direct depuis notre bio.",
      photoUrl: BUILTIN_PORTRAIT_AVATARS.male_exec_1,
      showPhoto: true,
    },
  },

  // --- NOUVEAUX MODÈLES DE SHORTS (TOTAL >= 5) ---
  {
    id: "mkt-short-top3-ranking-cards",
    name: "Miniature Short Top 3 Erreurs à Éviter (1080 × 1920 px)",
    family: "K_MARKETING",
    subcategory: "Short",
    styleTag: "Moderne",
    archetype: "visual_story_reel",
    defaultPaletteId: "coral-editorial",
    defaultFormatId: "short",
    pageCount: 1,
    isFeatured: true,
    isNew: true,
    description: "Format 9:16 avec chiffres 1, 2, 3 en gros caractère et texte court taillé pour susciter le clic immédiat.",
    seedData: {
      fullName: "Sacha Dubois",
      organizationName: "CONSEILS CARRIÈRE & TECH",
      subjectLine: "TOP 3 DES ERREURS QUI FONT RECALER VOTRE CV",
      tagline: "Numéro 1 : Pas de chiffres concrets. Regardez la suite en 60 secondes !",
      photoUrl: BUILTIN_PORTRAIT_AVATARS.female_green_2,
      showPhoto: true,
    },
  },
  {
    id: "mkt-short-before-after-split",
    name: "Miniature Short Avant / Après Transformation (1080 × 1920 px)",
    family: "K_MARKETING",
    subcategory: "Short",
    styleTag: "Tech",
    archetype: "visual_story_reel",
    defaultPaletteId: "cyan-executive",
    defaultFormatId: "short",
    pageCount: 1,
    isNew: true,
    description: "Écran divisé Avant (Rouge) / Après (Vert) avec démonstration de résultats chiffrés et gain de temps.",
    seedData: {
      fullName: "Koffi Adébayor",
      organizationName: "PRODUCTIVITÉ DIGITALE",
      subjectLine: "AVANT : 4 HEURES DE TRI · APRÈS : 30 SECONDES !",
      tagline: "Comment automatiser vos documents sans savoir coder. Démo pas à pas.",
      photoUrl: BUILTIN_PORTRAIT_AVATARS.male_purple_3,
      showPhoto: true,
    },
  },
  {
    id: "mkt-short-quick-hack-30s",
    name: "Miniature Short Astuce Productivité en 30s (1080 × 1920 px)",
    family: "K_MARKETING",
    subcategory: "Short",
    styleTag: "Créatif",
    archetype: "visual_story_reel",
    defaultPaletteId: "amethyst-creative",
    defaultFormatId: "short",
    pageCount: 1,
    isNew: true,
    description: "Minuteur circulaire 30s, titre choc et fond contrasté pour YouTube Shorts et Instagram Reels.",
    seedData: {
      fullName: "Aïssatou Dossou",
      organizationName: "HACKS & ASTUCES DE PRO",
      subjectLine: "LE RACCOURCI SECRET QUE 99% DES GENS IGNORENT",
      tagline: "Gagnez 30 minutes chaque jour avec cette manipulation toute simple.",
      photoUrl: BUILTIN_PORTRAIT_AVATARS.female_exec_1,
      showPhoto: true,
    },
  },
  {
    id: "mkt-short-weekly-news-recap",
    name: "Miniature Short Le Récap Tech de la Semaine (1080 × 1920 px)",
    family: "K_MARKETING",
    subcategory: "Short",
    styleTag: "Institutionnel",
    archetype: "visual_story_reel",
    defaultPaletteId: "royal-electric",
    defaultFormatId: "short",
    pageCount: 1,
    isNew: true,
    description: "Couverture de résumé d'actualités avec 3 puces fortes et bandeau d'édition hebdomadaire.",
    seedData: {
      fullName: "David Mensah",
      organizationName: "L'ACTU TECH EXPRESS",
      subjectLine: "LES 3 GRANDES ANNONCES IA DE CETTE SEMAINE",
      tagline: "Nouveaux modèles, régulation européenne et levées de fonds majeures.",
      photoUrl: BUILTIN_PORTRAIT_AVATARS.male_exec_1,
      showPhoto: true,
    },
  },

  // --- NOUVEAUX MODÈLES DE TIKTOK (TOTAL >= 5) ---
  {
    id: "mkt-tiktok-viral-trend-sound",
    name: "Couverture TikTok Trend & Challenge Viral (1080 × 1920 px)",
    family: "K_MARKETING",
    subcategory: "TikTok",
    styleTag: "Créatif",
    archetype: "visual_story_reel",
    defaultPaletteId: "coral-editorial",
    defaultFormatId: "tiktok",
    pageCount: 1,
    isFeatured: true,
    isNew: true,
    description: "Design vibrant avec icônes de son musical, onde audio stylisée et hashtag viral pour percer sur TikTok.",
    seedData: {
      fullName: "Koffi Tech Live",
      organizationName: "VIRAL LAB",
      subjectLine: "TESTEZ CE CHALLENGE AVANT QU'IL NE DEVIENNE TROP POPULAIRE !",
      tagline: "Utilisez ce son audio officiel pour doubler vos vues en moins de 24 heures.",
      photoUrl: BUILTIN_PORTRAIT_AVATARS.male_purple_3,
      showPhoto: true,
    },
  },
  {
    id: "mkt-tiktok-step-tutorial-card",
    name: "Couverture TikTok Tuto Facile en 3 Étapes (1080 × 1920 px)",
    family: "K_MARKETING",
    subcategory: "TikTok",
    styleTag: "Tech",
    archetype: "visual_story_reel",
    defaultPaletteId: "cyan-executive",
    defaultFormatId: "tiktok",
    pageCount: 1,
    isNew: true,
    description: "Miniature structurée Étape 1, 2, 3 avec visuel clair et promesse de résultat accessible aux débutants.",
    seedData: {
      fullName: "Salifou Adnana",
      organizationName: "TUTO RAPIDE TIKTOK",
      subjectLine: "CRÉER UN CV PROFESSIONNEL EN 3 ÉTAPES FACILES",
      tagline: "1. Choisir le template\n2. Remplir ses infos\n3. Exporter en PDF ultra-net",
      photoUrl: BUILTIN_PORTRAIT_AVATARS.male_exec_1,
      showPhoto: true,
    },
  },
  {
    id: "mkt-tiktok-qa-community-bubble",
    name: "Couverture TikTok Réponse en Vidéo aux Abonnés (1080 × 1920 px)",
    family: "K_MARKETING",
    subcategory: "TikTok",
    styleTag: "Moderne",
    archetype: "visual_story_reel",
    defaultPaletteId: "amethyst-creative",
    defaultFormatId: "tiktok",
    pageCount: 1,
    isNew: true,
    description: "Inspiré de l'autocollant commentaire TikTok : bulle de question de l'abonné et réponse complète en direct.",
    seedData: {
      fullName: "Aïssatou Houngbédji",
      organizationName: "RÉPONSE EN VIDÉO",
      subjectLine: "« Comment as-tu négocié ton premier contrat de consultante ? »",
      tagline: "Je vous partage mes 3 secrets de négociation et la formule exacte que j'ai utilisée.",
      photoUrl: BUILTIN_PORTRAIT_AVATARS.female_exec_1,
      showPhoto: true,
    },
  },
  {
    id: "mkt-tiktok-giveaway-live-event",
    name: "Couverture TikTok Grand Concours & Cadeaux Live (1080 × 1920 px)",
    family: "K_MARKETING",
    subcategory: "TikTok",
    styleTag: "Commercial",
    archetype: "visual_story_reel",
    defaultPaletteId: "obsidian-gold",
    defaultFormatId: "tiktok",
    pageCount: 1,
    isNew: true,
    description: "Visuel festif avec cadeaux stylisés, compte à rebours pour le live et conditions de participation simples.",
    seedData: {
      fullName: "La Communauté Simplify",
      organizationName: "GRAND CONCOURS LIVE TIKTOK",
      subjectLine: "10 ABONNEMENTS PRO & UN PACK DESIGN À GAGNER CE SOIR !",
      tagline: "Abonnez-vous, commentez 'SIMPLIFY' et soyez présent sur le live à 20h00 !",
      photoUrl: BUILTIN_PORTRAIT_AVATARS.female_blue_3,
      showPhoto: true,
    },
  },

  // --------------------------------------------------------------------------
  // L. DOCUMENTS D'ENTREPRISE ET DE GESTION
  // --------------------------------------------------------------------------
  {
    id: "corp-business-plan-exec",
    name: "Business Plan Exécutif, Dossier de Financement & Profil",
    family: "L_CORPORATE",
    subcategory: "Business plan",
    styleTag: "Corporate",
    archetype: "report_multipage_cover",
    defaultPaletteId: "obsidian-gold",
    defaultFormatId: "a4-portrait",
    pageCount: 2,
    description: "Présentation stratégique pour investisseurs et banques : proposition de valeur, modèle économique et projections.",
    seedData: {
      subjectLine: "BUSINESS PLAN & DOSSIER INVESTISSEURS 2026–2029",
      tagline: "Stratégie d'Expansion Régionale & Rentabilité Prévisionnelle",
    },
  },

  // --------------------------------------------------------------------------
  // M. ÉVÉNEMENTIEL ET INVITATIONS
  // --------------------------------------------------------------------------
  {
    id: "evt-invitation-gala-conf",
    name: "Invitation Officielle de Conférence, Cérémonie & Programme",
    family: "M_EVENTS",
    subcategory: "Invitation de conférence & séminaire",
    styleTag: "Élégant",
    archetype: "flyer_event_promo",
    defaultPaletteId: "obsidian-gold",
    defaultFormatId: "a5-portrait",
    pageCount: 1,
    description: "Carton d'invitation raffiné avec programme horaire, lieu, code vestimentaire et coupon RSVP.",
    seedData: {
      subjectLine: "SOIRÉE DE GALA & CONFÉRENCE ANNUELLE",
      tagline: "Vous êtes cordialement invité(e) à célébrer l'excellence et l'innovation",
    },
  },

  // --------------------------------------------------------------------------
  // N. COMMERCE, RESTAURATION ET HÔTELLERIE
  // --------------------------------------------------------------------------
  {
    id: "rest-menu-gastronomique",
    name: "Menu de Restaurant Gastronomique, Carte & Catalogue Produit",
    family: "N_HOSPITALITY",
    subcategory: "Menu de restaurant",
    styleTag: "Luxe",
    archetype: "menu_gastronomic",
    defaultPaletteId: "obsidian-gold",
    defaultFormatId: "a4-portrait",
    pageCount: 1,
    description: "Présentation élégante des entrées, plats signatures, desserts et boissons avec tarification alignée.",
    seedData: {
      organizationName: "Le Pavillon d'Or — Haute Gastronomie",
      subjectLine: "CARTE & MENU DÉGUSTATION",
    },
  },

  // --------------------------------------------------------------------------
  // O. IMMOBILIER ET CONSTRUCTION
  // --------------------------------------------------------------------------
  {
    id: "immo-devis-travaux-fiche",
    name: "Devis de Travaux BTP, Fiche de Bien Immobilier & Chantier",
    family: "O_REALESTATE",
    subcategory: "Devis & Facture de travaux",
    styleTag: "Technique",
    archetype: "invoice_navy_gold",
    defaultPaletteId: "coral-editorial",
    defaultFormatId: "a4-portrait",
    pageCount: 1,
    description: "Descriptif quantitatif et estimatif par lots de travaux (gros œuvre, finitions, électricité) avec garanties.",
    seedData: {
      organizationName: "BâtiPro Ingénierie & Immobilier",
      referenceNumber: "BTP-2026-0410",
      invoiceItems: [
        { description: "Lot 01 — Études architecturales, plans d'exécution & implantation", qty: 1, unitPrice: 1250000 },
        { description: "Lot 02 — Travaux de maçonnerie, béton armé & élévation", qty: 1, unitPrice: 3400000 },
        { description: "Lot 03 — Menuiserie aluminium, peinture & finitions haut standing", qty: 1, unitPrice: 1650000 },
      ],
    },
  },

  // --------------------------------------------------------------------------
  // P. SANTÉ, BIEN-ÊTRE ET SERVICES
  // --------------------------------------------------------------------------
  {
    id: "hlth-fiche-patient-rdv",
    name: "Fiche Administrative d'Accueil, Suivi & Rendez-vous",
    family: "P_HEALTH",
    subcategory: "Fiche de renseignements client",
    styleTag: "Institutionnel",
    archetype: "admin_official_memo",
    defaultPaletteId: "cyan-executive",
    defaultFormatId: "a4-portrait",
    pageCount: 1,
    nonClinicalDisclaimer: true,
    description: "Formulaire administratif non clinique d'accueil, coordonnées d'urgence et planification des rendez-vous.",
    seedData: {
      organizationName: "Centre Bien-Être & Services Plus",
      subjectLine: "FICHE ADMINISTRATIVE D'ACCUEIL & DE SUIVI DE RENDEZ-VOUS",
    },
  },

  // --------------------------------------------------------------------------
  // Q. MODÈLES PERSONNELS ET QUOTIDIENS
  // --------------------------------------------------------------------------
  {
    id: "pers-budget-planning-hebdo",
    name: "Budget Familial Mensuel, Planning Hebdomadaire & Objectifs",
    family: "Q_PERSONAL",
    subcategory: "Budget familial",
    styleTag: "Minimaliste",
    archetype: "planner_grid_table",
    defaultPaletteId: "emerald-corporate",
    defaultFormatId: "a4-portrait",
    pageCount: 1,
    description: "Planificateur structuré pour suivre vos revenus, dépenses fixes, épargne et priorités de la semaine.",
    seedData: {
      subjectLine: "PLANIFICATEUR BUDGÉTAIRE & OBJECTIFS DU MOIS",
    },
  },
];

/**
 * Generates an inline SVG QR Code matrix for badges, business cards, and verification blocks.
 */
function renderInlineQrCodeSvg(payload: string, color: string = "#0F172A", size: number = 76): string {
  const hash = Array.from(payload || "SIMPLIFY").reduce((acc, ch, i) => acc + ch.charCodeAt(0) * (i + 3), 17);
  const cells: string[] = [];
  const grid = 9;
  const cellSize = 6;
  const offset = 10;

  for (let r = 0; r < grid; r++) {
    for (let c = 0; c < grid; c++) {
      const isCorner = (r < 3 && c < 3) || (r < 3 && c >= grid - 3) || (r >= grid - 3 && c < 3);
      if (isCorner) continue;
      const bit = ((hash + r * 13 + c * 7 + r * c) % 3) !== 0;
      if (bit) {
        cells.push(`<rect x="${offset + c * cellSize}" y="${offset + r * cellSize}" width="${cellSize - 0.8}" height="${cellSize - 0.8}" rx="1" fill="${color}" />`);
      }
    }
  }

  return `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 74 74" width="${size}" height="${size}" style="display:block; background:#FFFFFF; border-radius:8px; padding:4px; box-shadow:0 2px 8px rgba(0,0,0,0.08);">
      <!-- Finder patterns -->
      <rect x="8" y="8" width="18" height="18" rx="3" fill="none" stroke="${color}" stroke-width="3"/>
      <rect x="13" y="13" width="8" height="8" rx="1.5" fill="${color}"/>
      <rect x="48" y="8" width="18" height="18" rx="3" fill="none" stroke="${color}" stroke-width="3"/>
      <rect x="53" y="13" width="8" height="8" rx="1.5" fill="${color}"/>
      <rect x="8" y="48" width="18" height="18" rx="3" fill="none" stroke="${color}" stroke-width="3"/>
      <rect x="13" y="53" width="8" height="8" rx="1.5" fill="${color}"/>
      ${cells.join("")}
    </svg>
  `.trim();
}

/**
 * Generates an embossed Gold Seal / Medal SVG with ribbons for Certificates & Official Letters.
 */
function renderGoldMedalSealSvg(size: number = 96): string {
  return `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 140" width="${size}" height="${Math.round(size * 1.16)}" style="display:inline-block;">
      <defs>
        <linearGradient id="goldMedalGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#FEF08A"/>
          <stop offset="40%" stop-color="#F59E0B"/>
          <stop offset="75%" stop-color="#B45309"/>
          <stop offset="100%" stop-color="#FDE047"/>
        </linearGradient>
        <linearGradient id="goldInnerGrad" x1="100%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="#FDE047"/>
          <stop offset="55%" stop-color="#D97706"/>
          <stop offset="100%" stop-color="#92400E"/>
        </linearGradient>
      </defs>
      <!-- Ribbons -->
      <polygon points="38,82 24,134 42,122 54,136 56,86" fill="#1E3A8A"/>
      <polygon points="82,82 96,134 78,122 66,136 64,86" fill="#1D4ED8"/>
      <!-- Outer serrated gold seal -->
      <circle cx="60" cy="54" r="42" fill="url(#goldMedalGrad)" stroke="#FEF08A" stroke-width="2"/>
      <circle cx="60" cy="54" r="34" fill="url(#goldInnerGrad)" stroke="#FEF9C3" stroke-width="1.5" stroke-dasharray="4 2"/>
      <circle cx="60" cy="54" r="27" fill="none" stroke="#FEF08A" stroke-width="1"/>
      <!-- Center Star -->
      <polygon points="60,31 66,45 81,46 70,56 73,71 60,63 47,71 50,56 39,46 54,45" fill="#FEF9C3"/>
    </svg>
  `.trim();
}

export interface RenderTemplateOptions {
  lang: SupportedTemplateLang;
  palette: TemplateColorPalette;
  format: TemplateFormatSpec;
  fontFamily?: string;
  showPrintCropMarks?: boolean;
}

/**
 * Helper to compute inline style & attributes for any interactive movable/adjustable section or text block.
 */
function layerAttr(
  layerId: string,
  layerLabel: string,
  data: CustomTemplateData,
  extraStyle: string = ""
): string {
  const adj = data.layerAdjustments?.[layerId];
  if (adj?.hidden) {
    return `data-tpl-layer="${layerId}" data-tpl-label="${layerLabel}" style="display:none; ${extraStyle}"`;
  }
  const dx = adj?.x || 0;
  const dy = adj?.y || 0;
  const sc = adj?.scale && adj.scale !== 1 ? ` scale(${adj.scale})` : "";
  const transformCss = dx !== 0 || dy !== 0 || sc ? `transform:translate(${dx}px, ${dy}px)${sc};` : "";
  const colorCss = adj?.textColor ? `color:${adj.textColor} !important;` : "";
  const bgCss = adj?.bgColor ? `background:${adj.bgColor} !important;` : "";
  const fsCss = adj?.fontSizePx ? `font-size:${adj.fontSizePx}px !important;` : "";
  return `data-tpl-layer="${layerId}" data-tpl-label="${layerLabel}" style="position:relative; transition:box-shadow 0.15s ease; ${extraStyle} ${transformCss} ${colorCss} ${bgCss} ${fsCss}"`;
}

function renderCustomFloatingLayersHtml(data: CustomTemplateData): string {
  if (!data.customLayers || data.customLayers.length === 0) return "";
  return data.customLayers
    .map((cl) => {
      const adj = data.layerAdjustments?.[cl.id];
      if (adj?.hidden) return "";
      const x = cl.x + (adj?.x || 0);
      const y = cl.y + (adj?.y || 0);
      const fs = adj?.fontSizePx || cl.fontSizePx || 16;
      const col = adj?.textColor || cl.color || "#0F172A";
      const bg = adj?.bgColor ?? cl.bgColor ?? "transparent";
      const textVal = adj?.customText ?? cl.text;
      const isBadge = cl.kind === "badge" || cl.kind === "box";
      return `<div data-tpl-layer="${cl.id}" data-tpl-label="Calque : ${textVal.slice(0, 22)}" style="position:absolute; left:${x}px; top:${y}px; z-index:35; font-size:${fs}px; font-weight:${cl.fontWeight || "700"}; color:${col}; background:${bg}; padding:${isBadge ? "6px 14px" : "2px 6px"}; border-radius:${cl.borderRadiusPx ?? (isBadge ? 999 : 6)}px; cursor:move; user-select:none; box-shadow:${isBadge ? "0 4px 12px rgba(0,0,0,0.12)" : "none"};">${textVal}</div>`;
    })
    .join("");
}

/**
 * Renders 100% editable HTML pages (single or multi-page / recto-verso) for any ProfessionalTemplateItem.
 */
export function renderProfessionalTemplatePages(
  template: ProfessionalTemplateItem,
  data: CustomTemplateData,
  options: RenderTemplateOptions
): string[] {
  const langMeta = TEMPLATE_LANGUAGES.find((l) => l.code === options.lang) || TEMPLATE_LANGUAGES[0];
  const tr = DOC_TRANSLATIONS[options.lang] || DOC_TRANSLATIONS.fr;
  const isRtl = langMeta.dir === "rtl";
  const dirAttr = `dir="${langMeta.dir}" data-simplify-template="true"`;
  const alignStart = isRtl ? "right" : "left";
  const alignEnd = isRtl ? "left" : "right";
  const font = options.fontFamily || langMeta.defaultFont;
  const pal = options.palette;
  const fmt = options.format;
  const floatingLayersHtml = renderCustomFloatingLayersHtml(data);

  const cropMarksOverlay = options.showPrintCropMarks
    ? `
      <div style="position:absolute; inset:0; pointer-events:none; z-index:40;">
        <div style="position:absolute; inset:10px; border:1px dashed rgba(220,38,38,0.45);"></div>
        <div style="position:absolute; top:4px; ${alignEnd}:14px; font-size:9px; font-family:monospace; color:#DC2626; background:rgba(255,255,255,0.85); padding:1px 5px; border-radius:3px;">
          Fonds perdus ${fmt.bleedMm || 3}mm · Zone sécurité ${fmt.safeMarginMm || 5}mm
        </div>
      </div>
    `
    : "";

  const disclaimerBanner = template.legalDisclaimer
    ? `<div style="background:#FFFBEB; border:1px solid #FDE68A; color:#92400E; padding:7px 14px; font-size:10px; font-weight:700; border-radius:6px; margin-bottom:12px; text-align:${alignStart};">${tr.legalWarningBanner}</div>`
    : template.nonOfficialIdDisclaimer
      ? `<div style="background:#EFF6FF; border:1px solid #BFDBFE; color:#1E40AF; padding:5px 10px; font-size:8.5px; font-weight:700; border-radius:5px; margin-top:6px; text-align:center;">${tr.nonOfficialCardBanner}</div>`
      : template.nonClinicalDisclaimer
        ? `<div style="background:#F0FDFA; border:1px solid #99F6E4; color:#0F766E; padding:7px 14px; font-size:10px; font-weight:700; border-radius:6px; margin-bottom:12px; text-align:${alignStart};">${tr.nonClinicalHealthBanner}</div>`
        : "";

  // ==========================================================================
  // 0. EXTENDED 30-TEMPLATE CERTIFICATE RENDERERS (8 VISUAL DESIGNS)
  // ==========================================================================
  if (EXTENDED_CERTIFICATE_ARCHETYPES.has(template.archetype)) {
    return [
      renderExtendedCertificatePage({
        archetype: template.archetype as ExtendedCertificateArchetype,
        data,
        palette: pal,
        format: fmt,
        font,
        dirAttr,
        cropMarksOverlay,
        floatingLayersHtml,
      }),
    ];
  }

  // ==========================================================================
  // 1. CV ARCHETYPES (A_CV) — 7 DISTINCT STRUCTURAL LAYOUTS
  // ==========================================================================
  if (
    template.archetype === "cv_wave_sidebar" ||
    template.archetype === "cv_royal_split" ||
    template.archetype === "cv_executive_dark" ||
    template.archetype === "cv_emerald_modern" ||
    template.archetype === "cv_purple_tech" ||
    template.archetype === "cv_coral_creative" ||
    template.archetype === "cv_academic_clean"
  ) {
    // 1A. CV ACADEMIC CLEAN (Full-width typographic single-column + bottom split grid, no photo)
    if (template.archetype === "cv_academic_clean") {
      const expAcademic = data.experiences
        .map(
          (ex) => `
          <div style="margin-bottom:16px;">
            <div style="display:flex; justify-content:space-between; align-items:baseline;">
              <strong style="font-size:14px; color:#0F172A;">${ex.role} — <span style="color:${pal.primary};">${ex.company}</span></strong>
              <span style="font-size:11.5px; font-weight:700; color:#64748B;">${ex.period}</span>
            </div>
            <ul style="margin:5px 0 0; padding-${alignStart}:18px; font-size:12px; color:#334155; line-height:1.55;">
              ${ex.bullets.map((b) => `<li style="margin-bottom:2px;">${b}</li>`).join("")}
            </ul>
          </div>
        `
        )
        .join("");

      return [
        `
        <div ${dirAttr} style="font-family:${font}; width:100%; height:100%; min-height:${fmt.heightPx}px; flex:1; background:#FFFFFF; color:#0F172A; padding:44px 48px; box-sizing:border-box; position:relative; text-align:${alignStart}; display:flex; flex-direction:column; justify-content:space-between;">
          ${cropMarksOverlay}
          ${floatingLayersHtml}
          <div>
            <div ${layerAttr("cv-header", "En-tête Académique", data, `border-bottom:3px double ${pal.primary}; padding-bottom:18px; margin-bottom:22px; text-align:center;`)}>
              <h1 style="font-size:32px; font-weight:900; margin:0; color:#0F172A; letter-spacing:0.02em; text-transform:uppercase;">${data.layerAdjustments?.["cv-header"]?.customText || data.fullName}</h1>
              <div style="font-size:15px; font-weight:700; color:${pal.primary}; margin-top:5px;">${data.jobTitle}</div>
              <div style="font-size:11.5px; color:#475569; margin-top:8px;">
                ${data.location} · ${data.phone} · ${data.email} · ${data.website}
              </div>
            </div>

            <div ${layerAttr("cv-profile", "Profil Académique", data, "margin-bottom:20px;")}>
              <h2 style="font-size:12.5px; font-weight:800; text-transform:uppercase; letter-spacing:0.1em; color:${pal.primary}; border-bottom:1px solid #CBD5E1; padding-bottom:4px; margin:0 0 8px;">${tr.profile}</h2>
              <p style="font-size:12.5px; line-height:1.65; color:#334155; margin:0;">${data.profileSummary}</p>
            </div>

            <div ${layerAttr("cv-experience", "Parcours Professionnel", data, "margin-bottom:20px;")}>
              <h2 style="font-size:12.5px; font-weight:800; text-transform:uppercase; letter-spacing:0.1em; color:${pal.primary}; border-bottom:1px solid #CBD5E1; padding-bottom:4px; margin:0 0 12px;">${tr.experience}</h2>
              ${expAcademic}
            </div>

            <div style="display:grid; grid-template-columns:1.2fr 1fr; gap:28px;">
              <div ${layerAttr("cv-education", "Formation", data)}>
                <h2 style="font-size:12.5px; font-weight:800; text-transform:uppercase; letter-spacing:0.1em; color:${pal.primary}; border-bottom:1px solid #CBD5E1; padding-bottom:4px; margin:0 0 10px;">${tr.education}</h2>
                ${data.educations.map((ed) => `<div style="margin-bottom:10px;"><div style="font-size:13px; font-weight:800;">${ed.degree}</div><div style="font-size:11.5px; color:#475569;">${ed.school} (${ed.period})</div></div>`).join("")}
              </div>
              <div ${layerAttr("cv-skills", "Compétences & Langues", data)}>
                <h2 style="font-size:12.5px; font-weight:800; text-transform:uppercase; letter-spacing:0.1em; color:${pal.primary}; border-bottom:1px solid #CBD5E1; padding-bottom:4px; margin:0 0 10px;">${tr.skills} & ${tr.languages}</h2>
                <div style="font-size:12px; color:#334155; line-height:1.65;">
                  ${data.skills.map((s) => `<span style="display:inline-block; background:#F1F5F9; padding:3px 9px; border-radius:4px; margin:0 5px 5px 0; font-weight:600;">${s.name} (${s.level}%)</span>`).join("")}
                  <div style="margin-top:8px; padding-top:8px; border-top:1px dashed #E2E8F0;">
                    ${data.languagesList.join(" · ")}
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div style="border-top:1px solid #E2E8F0; padding-top:10px; font-size:10.5px; color:#64748B; text-align:center;">
            Curriculum Vitae — ${data.fullName}
          </div>
        </div>
      `.trim(),
      ];
    }

    // 1B. CV WAVE SIDEBAR (Full-height Left Dark Navy Sidebar with Curved Wave Top + Pill Skill Tags — Inspired by David Mensah card)
    if (template.archetype === "cv_wave_sidebar") {
      return [
        `
        <div ${dirAttr} style="font-family:${font}; width:100%; height:100%; min-height:${fmt.heightPx}px; flex:1; background:#FFFFFF; color:${pal.textMain}; display:flex; flex-direction:${isRtl ? "row-reverse" : "row"}; box-sizing:border-box; position:relative; overflow:hidden; text-align:${alignStart};">
          ${cropMarksOverlay}
          ${floatingLayersHtml}

          <!-- Left Full-Height Dark Sidebar with Wave Top -->
          <div ${layerAttr("cv-sidebar", "Colonne Latérale Gauche", data, `width:35%; background:${pal.darkBg}; color:#FFFFFF; padding:34px 24px; box-sizing:border-box; display:flex; flex-direction:column; gap:22px; position:relative;`)}>
            <div ${layerAttr("decor-wave-top", "Design Vague Supérieure", data, `position:absolute; top:0; left:0; right:0; height:150px; background:linear-gradient(135deg, ${pal.primary} 0%, ${pal.accent} 100%); border-bottom-right-radius:90px; cursor:pointer; z-index:1;`)}></div>

            ${
              data.showPhoto
                ? `
              <div ${layerAttr("cv-photo", "Photo de Profil", data, "width:128px; height:128px; border-radius:999px; border:4px solid #FFFFFF; box-shadow:0 12px 26px rgba(0,0,0,0.35); overflow:hidden; margin:10px auto 4px; position:relative; z-index:2; background:#1E293B;")}>
                <img src="${data.photoUrl}" alt="${data.fullName}" style="width:100%; height:100%; object-fit:cover; display:block;" />
              </div>
            `
                : ""
            }

            <div ${layerAttr("cv-contact", "Bloc Contact", data, "position:relative; z-index:2;")}>
              <h3 style="font-size:12px; font-weight:800; text-transform:uppercase; letter-spacing:0.1em; color:${pal.accent}; margin:0 0 10px; padding-bottom:5px; border-bottom:1.5px solid rgba(255,255,255,0.16);">${tr.contact}</h3>
              <div style="font-size:11.5px; color:#E2E8F0; display:flex; flex-direction:column; gap:8px;">
                <div>📞 ${data.phone}</div>
                <div style="word-break:break-all;">✉️ ${data.email}</div>
                <div>📍 ${data.location}</div>
                <div style="word-break:break-all;">🌐 ${data.website}</div>
              </div>
            </div>

            <div ${layerAttr("cv-skills", "Badges de Compétences", data, "position:relative; z-index:2;")}>
              <h3 style="font-size:12px; font-weight:800; text-transform:uppercase; letter-spacing:0.1em; color:${pal.accent}; margin:0 0 10px; padding-bottom:5px; border-bottom:1.5px solid rgba(255,255,255,0.16);">${tr.skills}</h3>
              <div style="display:flex; flex-wrap:wrap; gap:6px;">
                ${data.skills.map((s) => `<span style="background:${pal.primary}; color:#FFFFFF; font-size:11px; font-weight:700; padding:5px 10px; border-radius:6px;">${s.name}</span>`).join("")}
              </div>
            </div>

            <div ${layerAttr("cv-languages", "Langues & Intérêts", data, "position:relative; z-index:2;")}>
              <h3 style="font-size:12px; font-weight:800; text-transform:uppercase; letter-spacing:0.1em; color:${pal.accent}; margin:0 0 8px; padding-bottom:5px; border-bottom:1.5px solid rgba(255,255,255,0.16);">${tr.languages}</h3>
              <div style="font-size:11.5px; color:#CBD5E1; display:flex; flex-direction:column; gap:5px;">
                ${data.languagesList.map((l) => `<div>• ${l}</div>`).join("")}
              </div>
              <h3 style="font-size:12px; font-weight:800; text-transform:uppercase; letter-spacing:0.1em; color:${pal.accent}; margin:18px 0 8px; padding-bottom:5px; border-bottom:1.5px solid rgba(255,255,255,0.16);">${tr.interests}</h3>
              <div style="font-size:11.5px; color:#CBD5E1; display:flex; flex-direction:column; gap:4px;">
                ${data.interestsList.map((i) => `<div>✦ ${i}</div>`).join("")}
              </div>
            </div>
          </div>

          <!-- Right Main Content with Clean White Header -->
          <div style="width:65%; padding:36px 34px; box-sizing:border-box; display:flex; flex-direction:column; gap:22px;">
            <div ${layerAttr("cv-header", "Titre & Résumé", data, `border-bottom:2px solid ${pal.lightBg}; padding-bottom:18px;`)}>
              <h1 style="font-size:32px; font-weight:900; color:${pal.secondary}; margin:0; letter-spacing:-0.02em;">${data.fullName}</h1>
              <div style="font-size:16px; font-weight:800; color:${pal.primary}; margin-top:4px;">${data.jobTitle}</div>
              <p style="font-size:12.5px; color:${pal.textMuted}; line-height:1.6; margin:10px 0 0;">${data.profileSummary}</p>
            </div>

            <div ${layerAttr("cv-experience", "Expérience Professionnelle", data)}>
              <h2 style="font-size:14px; font-weight:800; text-transform:uppercase; letter-spacing:0.06em; color:${pal.secondary}; margin:0 0 14px; display:flex; align-items:center; gap:8px;">
                <span style="display:inline-block; width:10px; height:10px; border-radius:2px; background:${pal.primary};"></span>
                ${tr.experience}
              </h2>
              ${data.experiences
                .map(
                  (ex) => `
                  <div style="position:relative; padding-${alignStart}:16px; margin-bottom:16px; border-${alignStart}:2.5px solid ${pal.primary};">
                    <div style="font-size:13.5px; font-weight:800; color:${pal.textMain};">${ex.role} — <span style="color:${pal.primary};">${ex.company}</span></div>
                    <div style="font-size:11.5px; font-weight:700; color:${pal.textMuted}; margin:2px 0 6px;">${ex.period}</div>
                    <ul style="margin:0; padding-${alignStart}:16px; font-size:12px; color:${pal.textMuted}; line-height:1.55;">
                      ${ex.bullets.map((b) => `<li style="margin-bottom:3px;">${b}</li>`).join("")}
                    </ul>
                  </div>
                `
                )
                .join("")}
            </div>

            <div ${layerAttr("cv-education", "Formation Académique", data)}>
              <h2 style="font-size:14px; font-weight:800; text-transform:uppercase; letter-spacing:0.06em; color:${pal.secondary}; margin:0 0 12px; display:flex; align-items:center; gap:8px;">
                <span style="display:inline-block; width:10px; height:10px; border-radius:2px; background:${pal.accent};"></span>
                ${tr.education}
              </h2>
              ${data.educations
                .map(
                  (ed) => `
                  <div style="margin-bottom:10px; padding-${alignStart}:14px; border-${alignStart}:2px solid ${pal.accent};">
                    <div style="font-size:13px; font-weight:800; color:${pal.textMain};">${ed.degree}</div>
                    <div style="font-size:11.5px; color:${pal.textMuted}; font-weight:600;">${ed.school} · <span style="color:${pal.primary};">${ed.period}</span></div>
                  </div>
                `
                )
                .join("")}
            </div>
          </div>
        </div>
      `.trim(),
      ];
    }

    // 1C. CV EXECUTIVE DARK (Obsidian Dark Canvas + Gold Diagonal Ribbon + Gold Ring Photo — Inspired by Jean-Baptiste Hounkpatin card)
    if (template.archetype === "cv_executive_dark") {
      return [
        `
        <div ${dirAttr} style="font-family:${font}; width:100%; height:100%; min-height:${fmt.heightPx}px; flex:1; background:#11161F; color:#F8FAFC; display:flex; flex-direction:column; box-sizing:border-box; position:relative; overflow:hidden; text-align:${alignStart};">
          ${cropMarksOverlay}
          ${floatingLayersHtml}
          <!-- Gold Diagonal Corner Ribbon -->
          <div ${layerAttr("decor-corner-ribbon", "Ruban Décoratif Coin Supérieur", data, `position:absolute; top:-55px; ${alignEnd}:-55px; width:170px; height:170px; background:linear-gradient(135deg, #F59E0B 0%, #B45309 100%); transform:rotate(45deg); z-index:6; cursor:pointer;`)}></div>

          <!-- Top Dark Executive Header -->
          <div ${layerAttr("cv-header", "En-tête Exécutif Or & Noir", data, "padding:36px 40px 26px; border-bottom:1px solid rgba(245,158,11,0.3); display:flex; align-items:center; gap:28px; position:relative; z-index:2; background:#161C28;")}>
            ${
              data.showPhoto
                ? `
              <div ${layerAttr("cv-photo", "Portrait Cercle Or", data, "width:122px; height:122px; border-radius:999px; border:4px solid #F59E0B; box-shadow:0 10px 28px rgba(0,0,0,0.5); overflow:hidden; flex-shrink:0;")}>
                <img src="${data.photoUrl}" alt="${data.fullName}" style="width:100%; height:100%; object-fit:cover; display:block;" />
              </div>
            `
                : ""
            }
            <div>
              <h1 style="font-size:31px; font-weight:900; color:#FDE047; margin:0; letter-spacing:-0.01em;">${data.fullName}</h1>
              <div style="font-size:15px; font-weight:700; color:#F8FAFC; margin-top:4px;">${data.jobTitle}</div>
              <div style="font-size:12px; font-style:italic; color:#CBD5E1; margin-top:8px;">« ${data.tagline} »</div>
            </div>
          </div>

          <div style="display:flex; flex:1; flex-direction:${isRtl ? "row-reverse" : "row"};">
            <!-- Left Dark Column -->
            <div ${layerAttr("cv-sidebar", "Colonne Contact & Compétences Clés", data, "width:36%; padding:28px 26px; background:#141A24; border-right:1px solid rgba(245,158,11,0.22); display:flex; flex-direction:column; gap:22px;")}>
              <div>
                <h3 style="font-size:12px; font-weight:800; text-transform:uppercase; color:#F59E0B; letter-spacing:0.1em; margin:0 0 12px;">${tr.contact}</h3>
                <div style="font-size:11.5px; color:#E2E8F0; display:flex; flex-direction:column; gap:9px;">
                  <div><span style="color:#F59E0B;">📞</span> ${data.phone}</div>
                  <div style="word-break:break-all;"><span style="color:#F59E0B;">✉️</span> ${data.email}</div>
                  <div><span style="color:#F59E0B;">📍</span> ${data.location}</div>
                  <div style="word-break:break-all;"><span style="color:#F59E0B;">🌐</span> ${data.website}</div>
                </div>
              </div>

              <div ${layerAttr("cv-skills", "Compétences Clés Encadrées", data)}>
                <h3 style="font-size:12px; font-weight:800; text-transform:uppercase; color:#F59E0B; letter-spacing:0.1em; margin:0 0 12px;">🔑 ${tr.skills}</h3>
                <div style="display:flex; flex-wrap:wrap; gap:8px;">
                  ${data.skills.map((s) => `<span style="border:1px solid rgba(245,158,11,0.55); background:rgba(245,158,11,0.1); color:#FDE68A; font-size:11px; font-weight:700; padding:5px 11px; border-radius:999px;">${s.name}</span>`).join("")}
                </div>
              </div>

              <div ${layerAttr("cv-languages", "Langues", data)}>
                <h3 style="font-size:12px; font-weight:800; text-transform:uppercase; color:#F59E0B; letter-spacing:0.1em; margin:0 0 10px;">${tr.languages}</h3>
                <div style="font-size:11.5px; color:#CBD5E1; display:flex; flex-direction:column; gap:6px;">
                  ${data.languagesList.map((l) => `<div>• ${l}</div>`).join("")}
                </div>
              </div>
            </div>

            <!-- Right Dark Column -->
            <div style="width:64%; padding:28px 32px; display:flex; flex-direction:column; gap:22px;">
              <div ${layerAttr("cv-profile", "Profil Exécutif", data)}>
                <h2 style="font-size:13.5px; font-weight:800; text-transform:uppercase; color:#F59E0B; letter-spacing:0.08em; margin:0 0 8px;">${tr.profile}</h2>
                <p style="font-size:12.5px; color:#CBD5E1; line-height:1.65; margin:0;">${data.profileSummary}</p>
              </div>

              <div ${layerAttr("cv-experience", "Expérience Professionnelle", data)}>
                <h2 style="font-size:13.5px; font-weight:800; text-transform:uppercase; color:#F59E0B; letter-spacing:0.08em; margin:0 0 14px;">💼 ${tr.experience}</h2>
                ${data.experiences
                  .map(
                    (ex) => `
                    <div style="margin-bottom:16px; padding-${alignStart}:14px; border-${alignStart}:2px solid #F59E0B;">
                      <div style="font-size:13.5px; font-weight:800; color:#FFFFFF;">${ex.role} — <span style="color:#FDE047;">${ex.company}</span></div>
                      <div style="font-size:11px; color:#94A3B8; margin:2px 0 6px;">${ex.period}</div>
                      <ul style="margin:0; padding-${alignStart}:16px; font-size:12px; color:#CBD5E1; line-height:1.55;">
                        ${ex.bullets.map((b) => `<li style="margin-bottom:3px;">${b}</li>`).join("")}
                      </ul>
                    </div>
                  `
                  )
                  .join("")}
              </div>

              <div ${layerAttr("cv-education", "Formation", data)}>
                <h2 style="font-size:13.5px; font-weight:800; text-transform:uppercase; color:#F59E0B; letter-spacing:0.08em; margin:0 0 12px;">🎓 ${tr.education}</h2>
                ${data.educations
                  .map(
                    (ed) => `
                    <div style="margin-bottom:10px;">
                      <div style="font-size:13px; font-weight:800; color:#F8FAFC;">• ${ed.degree} — ${ed.school}</div>
                      <div style="font-size:11.5px; color:#F59E0B; padding-${alignStart}:12px;">${ed.period}</div>
                    </div>
                  `
                  )
                  .join("")}
              </div>
            </div>
          </div>
        </div>
      `.trim(),
      ];
    }

    // 1D. CV ROYAL SPLIT / EMERALD MODERN / PURPLE TECH / CORAL CREATIVE (Light Card Split Layout with Rounded Square/Circle Portrait, Corner Waves & Skill Bars/Checkmarks — Inspired by Aïssatou, Mireille, Koffi & Sara cards)
    const isEmerald = template.archetype === "cv_emerald_modern";
    const isPurple = template.archetype === "cv_purple_tech";
    const isCoral = template.archetype === "cv_coral_creative";

    return [
      `
      <div ${dirAttr} style="font-family:${font}; width:100%; height:100%; min-height:${fmt.heightPx}px; flex:1; background:#FFFFFF; color:${pal.textMain}; display:flex; flex-direction:column; box-sizing:border-box; position:relative; overflow:hidden; text-align:${alignStart};">
        ${cropMarksOverlay}
        ${floatingLayersHtml}

        <!-- Top & Bottom Organic Wave Corner Shapes (Matching Reference Image 2 — Directly Clickable & Customizable) -->
        <svg ${layerAttr("decor-corner-top", "Design Coin Supérieur", data, `position:absolute; top:0; ${alignEnd}:0; width:240px; height:165px; pointer-events:none; z-index:6;`)} viewBox="0 0 260 180">
          <path d="M90,0 C140,65 200,40 260,120 L260,0 Z" fill="${pal.primary}" opacity="0.92" style="pointer-events:auto; cursor:pointer;"/>
          <path d="M150,0 C185,45 220,35 260,85 L260,0 Z" fill="${pal.accent}" opacity="0.75" style="pointer-events:auto; cursor:pointer;"/>
        </svg>
        <svg ${layerAttr("decor-corner-bottom", "Design Coin Inférieur", data, `position:absolute; bottom:0; ${alignEnd}:0; width:220px; height:150px; pointer-events:none; z-index:6;`)} viewBox="0 0 260 180">
          <path d="M120,180 C160,120 210,130 260,60 L260,180 Z" fill="${pal.primary}" opacity="0.88" style="pointer-events:auto; cursor:pointer;"/>
        </svg>

        <!-- Main Two-Column Split with Left Portrait & Contact + Right Header & Timeline -->
        <div style="display:flex; flex:1; flex-direction:${isRtl ? "row-reverse" : "row"}; position:relative; z-index:2; padding:34px 36px; gap:30px;">
          <!-- Left Column (Portrait + Contact + Skills/Languages) -->
          <div ${layerAttr("cv-sidebar", "Colonne Gauche Portrait & Infos", data, `width:34%; background:${isPurple ? "#F5F3FF" : "#F8FAFC"}; border-radius:20px; padding:24px 20px; display:flex; flex-direction:column; gap:20px; border:1px solid ${pal.primary}22;`)}>
            ${
              data.showPhoto
                ? `
              <div ${layerAttr("cv-photo", "Photo de Profil", data, `width:136px; height:136px; border-radius:${isPurple ? "999px" : "22px"}; border:4px solid ${pal.primary}; box-shadow:0 10px 24px rgba(15,23,42,0.14); overflow:hidden; margin:0 auto;`)}>
                <img src="${data.photoUrl}" alt="${data.fullName}" style="width:100%; height:100%; object-fit:cover; display:block;" />
              </div>
            `
                : ""
            }

            <div ${layerAttr("cv-contact", "Coordonnées", data)}>
              <div style="font-size:11.5px; color:${pal.textMain}; display:flex; flex-direction:column; gap:8px; line-height:1.45;">
                <div><span style="color:${pal.primary}; font-weight:800;">📞</span> ${data.phone}</div>
                <div style="word-break:break-all;"><span style="color:${pal.primary}; font-weight:800;">✉️</span> ${data.email}</div>
                <div><span style="color:${pal.primary}; font-weight:800;">📍</span> ${data.location}</div>
                <div style="word-break:break-all;"><span style="color:${pal.primary}; font-weight:800;">🔗</span> ${data.website}</div>
              </div>
            </div>

            <div ${layerAttr("cv-skills", "Compétences", data)}>
              <h3 style="font-size:12px; font-weight:800; text-transform:uppercase; letter-spacing:0.08em; color:${pal.primary}; margin:0 0 10px; padding-bottom:5px; border-bottom:2px solid ${pal.primary}33;">
                ${tr.skills}
              </h3>
              ${
                isEmerald
                  ? `<div style="display:flex; flex-direction:column; gap:6px; font-size:12px; color:${pal.textMain}; font-weight:600;">
                      ${data.skills.map((s) => `<div><span style="color:${pal.primary}; font-weight:900;">✓</span> ${s.name}</div>`).join("")}
                    </div>`
                  : isPurple
                    ? `<div style="display:flex; flex-wrap:wrap; gap:6px;">
                        ${data.skills.map((s) => `<span style="background:#FFFFFF; border:1px solid ${pal.primary}44; color:${pal.secondary}; font-size:11px; font-weight:700; padding:4px 9px; border-radius:6px;">${s.name}</span>`).join("")}
                      </div>`
                    : data.skills
                        .map(
                          (sk) => `
                          <div style="margin-bottom:8px;">
                            <div style="display:flex; justify-content:space-between; font-size:11px; font-weight:700; margin-bottom:3px;">
                              <span>${sk.name}</span>
                              <span style="color:${pal.primary};">${sk.level}%</span>
                            </div>
                            <div style="height:6px; background:rgba(15,23,42,0.08); border-radius:99px; overflow:hidden;">
                              <div style="width:${sk.level}%; height:100%; background:${pal.primary}; border-radius:99px;"></div>
                            </div>
                          </div>
                        `
                        )
                        .join("")
              }
            </div>

            <div ${layerAttr("cv-languages", "Langues & Centres d'intérêt", data)}>
              <h3 style="font-size:12px; font-weight:800; text-transform:uppercase; letter-spacing:0.08em; color:${pal.primary}; margin:0 0 8px; padding-bottom:5px; border-bottom:2px solid ${pal.primary}33;">
                ${tr.languages}
              </h3>
              <div style="font-size:11.5px; color:${pal.textMuted}; display:flex; flex-direction:column; gap:5px;">
                ${data.languagesList.map((l) => `<div>• ${l}</div>`).join("")}
              </div>
              ${
                isCoral
                  ? `<div style="margin-top:12px; font-size:11px; color:${pal.textMuted};"><strong>${tr.interests} :</strong> ${data.interestsList.join(" · ")}</div>`
                  : ""
              }
            </div>
          </div>

          <!-- Right Column (Big Name Header + Tagline + Experience + Education) -->
          <div style="width:66%; display:flex; flex-direction:column; gap:20px;">
            <div ${layerAttr("cv-header", "Nom, Titre & Accroche", data, `padding-bottom:16px; border-bottom:2px solid ${pal.lightBg};`)}>
              <h1 style="font-size:32px; font-weight:900; color:${pal.secondary}; margin:0; letter-spacing:-0.02em;">${data.fullName}</h1>
              <div style="font-size:16px; font-weight:800; color:${pal.primary}; margin-top:4px;">${data.jobTitle}</div>
              <p style="font-size:12.5px; color:${pal.textMuted}; line-height:1.6; margin:10px 0 0;">${data.profileSummary}</p>
            </div>

            <div ${layerAttr("cv-experience", "Expérience Professionnelle", data)}>
              <h2 style="font-size:14px; font-weight:800; text-transform:uppercase; letter-spacing:0.06em; color:${pal.primary}; margin:0 0 12px;">
                💼 ${tr.experience}
              </h2>
              ${data.experiences
                .map(
                  (ex) => `
                  <div style="margin-bottom:16px; padding-${alignStart}:14px; border-${alignStart}:2.5px solid ${pal.primary};">
                    <div style="font-size:13.5px; font-weight:800; color:${pal.textMain};">${ex.role} — <span style="color:${pal.primary};">${ex.company}</span></div>
                    <div style="font-size:11.5px; font-weight:700; color:${pal.textMuted}; margin:2px 0 5px;">${ex.period}</div>
                    <ul style="margin:0; padding-${alignStart}:16px; font-size:12px; color:${pal.textMuted}; line-height:1.55;">
                      ${ex.bullets.map((b) => `<li style="margin-bottom:3px;">${b}</li>`).join("")}
                    </ul>
                  </div>
                `
                )
                .join("")}
            </div>

            <div ${layerAttr("cv-education", "Formation", data)}>
              <h2 style="font-size:14px; font-weight:800; text-transform:uppercase; letter-spacing:0.06em; color:${pal.primary}; margin:0 0 12px;">
                🎓 ${tr.education}
              </h2>
              ${data.educations
                .map(
                  (ed) => `
                  <div style="margin-bottom:10px; padding-${alignStart}:14px; border-${alignStart}:2px solid ${pal.accent};">
                    <div style="font-size:13px; font-weight:800; color:${pal.textMain};">${ed.degree}</div>
                    <div style="font-size:11.5px; color:${pal.textMuted}; font-weight:600;">${ed.school} · <span style="color:${pal.primary};">${ed.period}</span></div>
                  </div>
                `
                )
                .join("")}
            </div>
          </div>
        </div>
      </div>
    `.trim(),
    ];
  }

  // ==========================================================================
  // 2. LETTERS & CORRESPONDENCE (B_LETTERS)
  // ==========================================================================
  if (template.archetype === "letter_wave_modern" || template.archetype === "letter_gold_seal") {
    const withGoldSeal = template.archetype === "letter_gold_seal";
    return [
      `
      <div ${dirAttr} style="font-family:${font}; width:100%; height:100%; min-height:${fmt.heightPx}px; flex:1; background:#FFFFFF; color:${pal.textMain}; display:flex; flex-direction:column; justify-content:space-between; box-sizing:border-box; position:relative; overflow:hidden; text-align:${alignStart};">
        ${cropMarksOverlay}
        ${floatingLayersHtml}

        <!-- Top Wave Header -->
        <div ${layerAttr("letter-header", "En-tête Expéditeur & Date", data, `position:relative; padding:32px 44px 24px; border-bottom:3px solid ${pal.primary}; background:linear-gradient(135deg, ${pal.lightBg} 0%, #FFFFFF 65%);`)}>
          <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:20px;">
            <div>
              <div style="font-size:20px; font-weight:800; color:${pal.primary}; letter-spacing:-0.02em;">${data.organizationName || data.fullName}</div>
              <div style="font-size:11.5px; color:${pal.textMuted}; margin-top:3px;">${data.jobTitle}</div>
              <div style="font-size:11px; color:${pal.textMuted}; margin-top:4px;">${data.phone} · ${data.email} · ${data.location}</div>
            </div>
            <div style="text-align:${alignEnd}; font-size:12px; color:${pal.textMuted};">
              <div style="font-weight:700; color:${pal.textMain};">${data.documentCity}, ${data.documentDate}</div>
              <div style="margin-top:4px; font-size:11px;">${tr.reference} : <strong>${data.referenceNumber}</strong></div>
            </div>
          </div>
        </div>

        <!-- Main Letter Body -->
        <div style="padding:28px 48px; flex:1; display:flex; flex-direction:column;">
          ${disclaimerBanner}

          <!-- Recipient Block -->
          <div ${layerAttr("letter-recipient", "Bloc Destinataire", data, `margin-bottom:24px; padding:14px 18px; background:${pal.lightBg}; border-${alignStart}:4px solid ${pal.primary}; border-radius:8px; max-width:360px; align-self:${isRtl ? "flex-start" : "flex-end"};`)}>
            <div style="font-size:10.5px; font-weight:800; text-transform:uppercase; color:${pal.primary}; letter-spacing:0.06em;">${tr.recipient}</div>
            <div style="font-size:13.5px; font-weight:800; color:${pal.textMain}; margin-top:3px;">${data.recipientName}</div>
            <div style="font-size:12px; color:${pal.textMuted};">${data.recipientRole}</div>
            <div style="font-size:12px; font-weight:600; color:${pal.textMain};">${data.recipientOrg}</div>
          </div>

          <!-- Subject Line -->
          <div ${layerAttr("letter-subject", "Objet de la Lettre", data, `font-size:14px; font-weight:800; color:${pal.secondary}; padding:10px 0; border-bottom:1.5px solid #E2E8F0; margin-bottom:22px;`)}>
            <span style="color:${pal.primary};">${tr.subject} :</span> ${data.subjectLine}
          </div>

          <!-- Salutation & Body Paragraphs -->
          <div ${layerAttr("letter-body", "Corps de la Lettre", data)}>
            <div style="font-size:13px; font-weight:700; margin-bottom:14px; color:${pal.textMain};">
              ${tr.salutation}
            </div>
            <div style="font-size:13px; line-height:1.75; color:#334155; display:flex; flex-direction:column; gap:14px; text-align:justify;">
              ${data.bodyParagraphs.map((p) => `<p style="margin:0;">${p}</p>`).join("")}
              <p style="margin:6px 0 0;">${tr.closing}</p>
            </div>
          </div>

          <!-- Signature & Optional Gold Medal Seal -->
          <div ${layerAttr("letter-signature", "Signature & Sceau", data, "margin-top:auto; padding-top:28px; display:flex; justify-content:space-between; align-items:flex-end;")}>
            <div>
              <div style="font-size:11px; color:${pal.textMuted}; text-transform:uppercase; font-weight:700;">${tr.signatureLabel}</div>
              <div style="font-size:14px; font-weight:800; color:${pal.textMain}; margin-top:4px;">${data.fullName}</div>
              <div style="font-size:11.5px; color:${pal.primary}; font-weight:600;">${data.jobTitle}</div>
              <svg viewBox="0 0 160 46" width="130" height="38" style="margin-top:6px;">
                <path d="M12 32 C34 10, 52 38, 76 20 C94 8, 110 30, 148 14" stroke="${pal.primary}" stroke-width="2.5" fill="none" stroke-linecap="round"/>
              </svg>
            </div>
            ${withGoldSeal ? `<div>${renderGoldMedalSealSvg(82)}</div>` : ""}
          </div>
        </div>

        <!-- Bottom Wave Footer -->
        <div ${layerAttr("letter-footer", "Pied de Page", data, `padding:14px 44px; background:linear-gradient(90deg, ${pal.secondary} 0%, ${pal.primary} 100%); color:#FFFFFF; font-size:11px; display:flex; justify-content:space-between; align-items:center;`)}>
          <span><strong>${data.organizationName}</strong> · ${data.location}</span>
          <span>${data.phone} · ${data.email}</span>
        </div>
      </div>
    `.trim(),
    ];
  }

  // ==========================================================================
  // 3. BUSINESS CARDS (RECTO / VERSO — 5 DISTINCT STRUCTURAL ARCHETYPES)
  // ==========================================================================
  if (
    template.archetype === "card_visit_recto_verso" ||
    template.archetype === "card_modern_left_band" ||
    template.archetype === "card_curved_wave_avatar" ||
    template.archetype === "card_minimal_swiss_frame" ||
    template.archetype === "card_vertical_pro_arch" ||
    template.archetype === "card_harper_russo" ||
    template.archetype === "card_juliana_luxury" ||
    template.archetype === "card_dani_tech" ||
    template.archetype === "card_kimberly_auto" ||
    template.archetype === "card_murad_eco" ||
    template.archetype === "card_vertical_botanical" ||
    template.archetype === "card_vertical_monochrome" ||
    template.archetype === "card_vertical_nodes" ||
    template.archetype === "card_vertical_split_modern"
  ) {
    // 3A. Split Vertical Left Band (Light & Dark Contrast)
    if (template.archetype === "card_modern_left_band") {
      const rectoBand = `
        <div ${dirAttr} style="font-family:${font}; width:100%; height:100%; min-height:${fmt.heightPx}px; flex:1; background:#FFFFFF; color:${pal.textMain}; box-sizing:border-box; position:relative; overflow:hidden; display:flex; flex-direction:${isRtl ? "row-reverse" : "row"};">
          ${cropMarksOverlay}
          ${floatingLayersHtml}
          <div ${layerAttr("card-left-band", "Bandeau Latéral Marque", data, `width:38%; background:linear-gradient(180deg, ${pal.secondary} 0%, ${pal.primary} 100%); color:#FFFFFF; padding:38px 32px; display:flex; flex-direction:column; justify-content:space-between;`)}>
            <div>
              <div style="width:46px; height:46px; border-radius:12px; background:rgba(255,255,255,0.18); display:flex; align-items:center; justify-content:center; font-size:22px; font-weight:900; margin-bottom:14px;">S</div>
              <div style="font-size:24px; font-weight:900; letter-spacing:-0.02em;">${data.organizationName}</div>
              <div style="font-size:11px; opacity:0.85; text-transform:uppercase; letter-spacing:0.14em; margin-top:4px;">${data.organizationSub}</div>
            </div>
            <div style="font-size:10px; font-weight:800; letter-spacing:0.15em; opacity:0.8;">${tr.rectoLabel}</div>
          </div>
          <div style="width:62%; padding:42px 44px; display:flex; flex-direction:column; justify-content:space-between; background:#FFFFFF;">
            <div ${layerAttr("card-identity", "Identité & Fonction", data, `border-bottom:2px solid ${pal.lightBg}; padding-bottom:16px;`)}>
              <div style="font-size:28px; font-weight:900; color:${pal.secondary};">${data.fullName}</div>
              <div style="font-size:14px; font-weight:700; color:${pal.primary}; margin-top:4px;">${data.jobTitle}</div>
            </div>
            <div ${layerAttr("card-contact", "Coordonnées", data, "display:grid; grid-template-columns:1fr; gap:8px; font-size:13px; color:#334155; font-weight:600;")}>
              <div><span style="color:${pal.primary};">📞</span> ${data.phone}</div>
              <div><span style="color:${pal.primary};">✉️</span> ${data.email}</div>
              <div><span style="color:${pal.primary};">🌐</span> ${data.website}</div>
              <div><span style="color:${pal.primary};">📍</span> ${data.location}</div>
            </div>
          </div>
        </div>
      `.trim();

      const versoBand = `
        <div ${dirAttr} style="font-family:${font}; width:100%; height:100%; min-height:${fmt.heightPx}px; flex:1; background:${pal.secondary}; color:#FFFFFF; padding:44px 52px; box-sizing:border-box; position:relative; overflow:hidden; display:flex; align-items:center; justify-content:space-between;">
          ${cropMarksOverlay}
          ${floatingLayersHtml}
          <div ${layerAttr("card-verso-brand", "Marque & Accroche Verso", data, "max-width:60%;")}>
            <div style="font-size:11px; font-weight:800; color:${pal.accent}; letter-spacing:0.16em; text-transform:uppercase;">${tr.versoLabel}</div>
            <div style="font-size:32px; font-weight:900; margin-top:8px;">${data.organizationName}</div>
            <p style="font-size:14px; color:#CBD5E1; margin:10px 0 0; line-height:1.5;">${data.tagline}</p>
          </div>
          <div ${layerAttr("card-qr", "QR Code Verso", data, "background:#FFFFFF; padding:16px; border-radius:18px; text-align:center; color:#0F172A;")}>
            ${renderInlineQrCodeSvg(data.qrPayload || data.website, pal.secondary, 108)}
            <div style="font-size:9.5px; font-weight:700; margin-top:6px; color:#475569;">${tr.scanQrText}</div>
          </div>
        </div>
      `.trim();

      return [rectoBand, versoBand];
    }

    // 3B. Curved Wave with Circular Avatar & Pill Contact Badges (Each element: Wave section, Org name, Subtitle, Avatar photo, Person Name, Job title, Tagline, and each Icon + Text is individually selectable!)
    if (template.archetype === "card_curved_wave_avatar") {
      const rectoWave = `
        <div ${dirAttr} style="font-family:${font}; width:100%; height:100%; min-height:${fmt.heightPx}px; flex:1; background:#FFFFFF; color:${pal.textMain}; box-sizing:border-box; position:relative; overflow:hidden; display:flex; flex-direction:column; justify-content:space-between;">
          ${cropMarksOverlay}
          ${floatingLayersHtml}
          <div ${layerAttr("card-wave-top", "Section Vague Supérieure", data, `background:linear-gradient(135deg, ${pal.primary} 0%, ${pal.secondary} 100%); color:#FFFFFF; padding:28px 44px 54px; border-bottom-left-radius:50% 28%; border-bottom-right-radius:50% 28%; display:flex; justify-content:space-between; align-items:flex-start;`)}>
            <div>
              <div ${layerAttr("card-wave-org", "Nom de l'Entreprise", data, "font-size:22px; font-weight:900; display:inline-block;")}>${data.organizationName}</div>
              <div ${layerAttr("card-wave-sub", "Sous-titre Entreprise", data, "font-size:11px; opacity:0.9; letter-spacing:0.12em; text-transform:uppercase; margin-top:2px;")}>${data.organizationSub}</div>
            </div>
            <span ${layerAttr("card-wave-recto", "Badge Recto", data, "font-size:10px; font-weight:800; background:rgba(255,255,255,0.2); padding:4px 12px; border-radius:99px; display:inline-block;")}>${tr.rectoLabel}</span>
          </div>

          <div style="padding:0 44px 32px; display:flex; align-items:center; justify-content:space-between; gap:28px; margin-top:-42px; position:relative; z-index:2; flex:1;">
            <div style="display:flex; align-items:center; gap:20px;">
              ${
                data.showPhoto
                  ? `<img ${layerAttr("card-avatar-photo", "Photo / Logo", data, "width:104px; height:104px; border-radius:999px; border:4px solid #FFFFFF; box-shadow:0 10px 24px rgba(15,23,42,0.18); object-fit:cover; display:block; flex-shrink:0;")} src="${data.photoUrl}" alt="${data.fullName}" />`
                  : ""
              }
              <div style="display:flex; flex-direction:column; align-items:flex-start;">
                <div ${layerAttr("card-person-name", "Nom Complet", data, `font-size:25px; font-weight:900; color:${pal.secondary};`)}>${data.fullName}</div>
                <div ${layerAttr("card-person-title", "Titre / Fonction", data, `font-size:14px; font-weight:700; color:${pal.primary}; margin-top:3px;`)}>${data.jobTitle}</div>
                <div ${layerAttr("card-person-tagline", "Slogan / Phrase", data, `font-size:11.5px; color:${pal.textMuted}; margin-top:6px;`)}>${data.tagline}</div>
              </div>
            </div>
            <div style="display:flex; flex-direction:column; gap:7px; font-size:12px; font-weight:700;">
              <div ${layerAttr("card-pill-phone", "Badge Téléphone", data, `background:${pal.lightBg}; color:${pal.secondary}; padding:6px 14px; border-radius:99px; display:flex; align-items:center; gap:6px;`)}>
                <span data-tpl-atom="icon" data-tpl-layer="card-icon-phone" data-tpl-label="Icône Téléphone" style="display:inline-block;">📞</span>
                <span data-tpl-atom="text" data-tpl-layer="card-txt-phone" data-tpl-label="Numéro Téléphone" style="display:inline-block;">${data.phone}</span>
              </div>
              <div ${layerAttr("card-pill-email", "Badge E-mail", data, `background:${pal.lightBg}; color:${pal.secondary}; padding:6px 14px; border-radius:99px; display:flex; align-items:center; gap:6px;`)}>
                <span data-tpl-atom="icon" data-tpl-layer="card-icon-email" data-tpl-label="Icône E-mail" style="display:inline-block;">✉️</span>
                <span data-tpl-atom="text" data-tpl-layer="card-txt-email" data-tpl-label="Adresse E-mail" style="display:inline-block;">${data.email}</span>
              </div>
              <div ${layerAttr("card-pill-loc", "Badge Adresse", data, `background:${pal.lightBg}; color:${pal.secondary}; padding:6px 14px; border-radius:99px; display:flex; align-items:center; gap:6px;`)}>
                <span data-tpl-atom="icon" data-tpl-layer="card-icon-loc" data-tpl-label="Icône Localisation" style="display:inline-block;">📍</span>
                <span data-tpl-atom="text" data-tpl-layer="card-txt-loc" data-tpl-label="Ville / Adresse" style="display:inline-block;">${data.location}</span>
              </div>
            </div>
          </div>
        </div>
      `.trim();

      const versoWave = `
        <div ${dirAttr} style="font-family:${font}; width:100%; height:100%; min-height:${fmt.heightPx}px; flex:1; background:linear-gradient(135deg, ${pal.lightBg} 0%, #FFFFFF 100%); color:${pal.textMain}; padding:42px 50px; box-sizing:border-box; position:relative; overflow:hidden; display:flex; align-items:center; justify-content:space-between;">
          ${cropMarksOverlay}
          ${floatingLayersHtml}
          <div style="display:flex; flex-direction:column; align-items:flex-start;">
            <div ${layerAttr("card-verso-org", "Entreprise Verso", data, `font-size:26px; font-weight:900; color:${pal.primary};`)}>${data.organizationName}</div>
            <div ${layerAttr("card-verso-web", "Site Web Verso", data, `font-size:13px; font-weight:700; color:${pal.textMuted}; margin:4px 0 16px;`)}>${data.website}</div>
            <div ${layerAttr("card-verso-tag", "Accroche Verso", data, "font-size:12.5px; color:#334155; max-width:420px; line-height:1.6;")}>${data.tagline}</div>
          </div>
          <div ${layerAttr("card-qr", "QR Code", data, "text-align:center;")}>
            ${renderInlineQrCodeSvg(data.qrPayload || data.website, pal.primary, 112)}
            <div ${layerAttr("card-qr-caption", "Légende QR Code", data, `font-size:10px; font-weight:700; color:${pal.textMuted}; margin-top:6px;`)}>${tr.scanQrText}</div>
          </div>
        </div>
      `.trim();

      return [rectoWave, versoWave];
    }

    // 3C. Minimalist Swiss Architectural Frame
    if (template.archetype === "card_minimal_swiss_frame") {
      const rectoSwiss = `
        <div ${dirAttr} style="font-family:${font}; width:100%; height:100%; min-height:${fmt.heightPx}px; flex:1; background:#FFFFFF; color:#0F172A; padding:28px; box-sizing:border-box; position:relative; overflow:hidden; display:flex;">
          ${cropMarksOverlay}
          ${floatingLayersHtml}
          <div style="border:2.5px solid #0F172A; flex:1; padding:32px 38px; display:flex; flex-direction:column; justify-content:space-between;">
            <div ${layerAttr("card-header", "En-tête Minimaliste", data, "display:flex; justify-content:space-between; align-items:flex-start; border-bottom:1.5px solid #E2E8F0; padding-bottom:16px;")}>
              <div>
                <div style="font-size:22px; font-weight:900; letter-spacing:0.08em; text-transform:uppercase;">${data.organizationName}</div>
                <div style="font-size:10.5px; font-weight:700; color:${pal.primary}; letter-spacing:0.18em; text-transform:uppercase; margin-top:4px;">${data.organizationSub}</div>
              </div>
              <div style="font-size:11px; font-family:monospace; font-weight:700; color:#64748B;">01 // ${tr.rectoLabel}</div>
            </div>

            <div style="display:flex; justify-content:space-between; align-items:flex-end; gap:24px; margin-top:auto;">
              <div ${layerAttr("card-identity", "Nom & Titre", data)}>
                <div style="font-size:28px; font-weight:900; letter-spacing:-0.03em;">${data.fullName}</div>
                <div style="font-size:13.5px; font-weight:700; color:${pal.primary}; text-transform:uppercase; letter-spacing:0.08em; margin-top:4px;">${data.jobTitle}</div>
              </div>
              <div ${layerAttr("card-contact", "Bloc Coordonnées", data, `text-align:${alignEnd}; font-size:12px; line-height:1.7; color:#334155; font-weight:600;`)}>
                <div>${data.phone}</div>
                <div>${data.email}</div>
                <div>${data.website}</div>
                <div>${data.location}</div>
              </div>
            </div>
          </div>
        </div>
      `.trim();

      const versoSwiss = `
        <div ${dirAttr} style="font-family:${font}; width:100%; height:100%; min-height:${fmt.heightPx}px; flex:1; background:#0F172A; color:#FFFFFF; padding:28px; box-sizing:border-box; position:relative; overflow:hidden; display:flex;">
          ${cropMarksOverlay}
          ${floatingLayersHtml}
          <div style="border:2px solid rgba(255,255,255,0.28); flex:1; padding:32px 38px; display:flex; align-items:center; justify-content:space-between;">
            <div ${layerAttr("card-verso-title", "Marque Centrale", data)}>
              <div style="font-size:34px; font-weight:900; letter-spacing:0.06em; text-transform:uppercase;">${data.organizationName}</div>
              <div style="font-size:12px; color:${pal.accent}; letter-spacing:0.2em; text-transform:uppercase; margin-top:6px;">${data.website}</div>
            </div>
            <div ${layerAttr("card-qr", "QR Code", data)}>
              ${renderInlineQrCodeSvg(data.qrPayload || data.website, "#0F172A", 104)}
            </div>
          </div>
        </div>
      `.trim();

      return [rectoSwiss, versoSwiss];
    }

    // 3D. Vertical Portrait Business Card (600 x 1050 px)
    if (template.archetype === "card_vertical_pro_arch") {
      const rectoVert = `
        <div ${dirAttr} style="font-family:${font}; width:100%; height:100%; min-height:${fmt.heightPx}px; flex:1; background:#FFFFFF; color:${pal.textMain}; box-sizing:border-box; position:relative; overflow:hidden; display:flex; flex-direction:column; justify-content:space-between;">
          ${cropMarksOverlay}
          ${floatingLayersHtml}
          <div ${layerAttr("card-top-arch", "Arche Supérieure", data, `background:linear-gradient(145deg, ${pal.darkBg} 0%, ${pal.primary} 100%); color:#FFFFFF; padding:44px 32px 68px; text-align:center; border-bottom-left-radius:180px; border-bottom-right-radius:180px;`)}>
            <div style="font-size:24px; font-weight:900;">${data.organizationName}</div>
            <div style="font-size:11px; color:#FDE047; letter-spacing:0.15em; text-transform:uppercase; margin-top:4px;">${data.organizationSub}</div>
          </div>

          <div style="margin-top:-54px; display:flex; flex-direction:column; align-items:center; padding:0 32px; z-index:2;">
            ${
              data.showPhoto
                ? `<div ${layerAttr("card-photo", "Photo Portrait", data, "width:118px; height:118px; border-radius:999px; border:5px solid #FFFFFF; box-shadow:0 12px 28px rgba(0,0,0,0.18); overflow:hidden; background:#E2E8F0;")}><img src="${data.photoUrl}" alt="${data.fullName}" style="width:100%; height:100%; object-fit:cover;" /></div>`
                : ""
            }
            <div ${layerAttr("card-identity", "Nom & Fonction", data, "text-align:center; margin-top:14px;")}>
              <div style="font-size:26px; font-weight:900; color:${pal.secondary};">${data.fullName}</div>
              <div style="font-size:14px; font-weight:700; color:${pal.primary}; margin-top:4px;">${data.jobTitle}</div>
              <div style="font-size:12px; color:${pal.textMuted}; margin-top:8px;">${data.tagline}</div>
            </div>
          </div>

          <div ${layerAttr("card-contact", "Coordonnées & QR", data, "padding:24px 36px 36px; display:flex; flex-direction:column; align-items:center; gap:16px;")}>
            <div style="width:100%; background:${pal.lightBg}; border-radius:16px; padding:16px 20px; font-size:13px; color:${pal.textMain}; display:flex; flex-direction:column; gap:8px; font-weight:600;">
              <div>📞 ${data.phone}</div>
              <div>✉️ ${data.email}</div>
              <div>🌐 ${data.website}</div>
              <div>📍 ${data.location}</div>
            </div>
            ${renderInlineQrCodeSvg(data.qrPayload || data.website, pal.secondary, 84)}
          </div>
        </div>
      `.trim();

      const versoVert = `
        <div ${dirAttr} style="font-family:${font}; width:100%; height:100%; min-height:${fmt.heightPx}px; flex:1; background:linear-gradient(160deg, ${pal.darkBg} 0%, ${pal.secondary} 100%); color:#FFFFFF; padding:48px 36px; box-sizing:border-box; position:relative; overflow:hidden; display:flex; flex-direction:column; align-items:center; justify-content:space-between; text-align:center;">
          ${cropMarksOverlay}
          ${floatingLayersHtml}
          <div style="font-size:11px; font-weight:800; letter-spacing:0.2em; color:${pal.accent}; text-transform:uppercase;">${tr.versoLabel}</div>
          <div ${layerAttr("card-verso-logo", "Marque Centrale Verso", data)}>
            <div style="width:76px; height:76px; border-radius:22px; background:${pal.primary}; display:flex; align-items:center; justify-content:center; font-size:36px; font-weight:900; margin:0 auto 18px; box-shadow:0 12px 30px rgba(0,0,0,0.35);">S</div>
            <div style="font-size:30px; font-weight:900;">${data.organizationName}</div>
            <div style="font-size:12px; color:#CBD5E1; margin-top:8px; line-height:1.6;">${data.tagline}</div>
          </div>
          <div ${layerAttr("card-verso-qr", "QR Code Verso", data, "display:flex; flex-direction:column; align-items:center; gap:8px;")}>
            ${renderInlineQrCodeSvg(data.qrPayload || data.website, "#0F172A", 112)}
            <span style="font-size:10.5px; color:#CBD5E1;">${data.website}</span>
          </div>
        </div>
      `.trim();

      return [rectoVert, versoVert];
    }

    // 3F. Harper Russo — Dark Teal Hexagon & Warm Amber Folded Ribbon (from Canva Screenshot 1)
    if (template.archetype === "card_harper_russo") {
      const rectoHarper = `
        <div ${dirAttr} style="font-family:${font}; width:100%; height:100%; min-height:${fmt.heightPx}px; flex:1; background:#FFFFFF; color:#0F172A; box-sizing:border-box; position:relative; overflow:hidden; display:flex;">
          ${cropMarksOverlay}
          ${floatingLayersHtml}
          <!-- Left Teal Polygonal Section with Hex Logo -->
          <div ${layerAttr("harper-left-panel", "Section Gauche Sarcelle & Logo", data, `width:42%; background:${pal.darkBg || "#0F3840"}; color:#FFFFFF; padding:44px 32px; display:flex; flex-direction:column; justify-content:center; align-items:center; position:relative; clip-path:polygon(0 0, 100% 0, 80% 100%, 0 100%);`)}>
            <!-- Hexagonal Monogram Logo with 2 distinct colors -->
            <svg ${layerAttr("decor-corner-top", "Logo Hexagonal Marque", data, "width:110px; height:110px; margin-bottom:14px; cursor:pointer;")} viewBox="0 0 100 100">
              <polygon points="50,5 90,25 90,75 50,95 10,75 10,25" fill="none" stroke="${pal.primary || "#F59E0B"}" stroke-width="8" />
              <path d="M36,32 L64,32 L64,48 L48,48 L48,68 L36,68 Z" fill="${pal.accent || "#FDE047"}" />
            </svg>
            <div ${layerAttr("harper-org-name", "Nom Entreprise", data, "font-size:16px; font-weight:900; letter-spacing:0.12em; text-align:center;")}>${data.organizationName}</div>
            <div ${layerAttr("harper-org-sub", "Sous-titre Entreprise", data, `font-size:9.5px; color:${pal.primary || "#F59E0B"}; letter-spacing:0.16em; text-transform:uppercase; margin-top:4px; text-align:center;`)}>${data.organizationSub}</div>
          </div>

          <!-- Right Information Section with Folded Ribbon Banner -->
          <div style="flex:1; padding:44px 40px 44px 30px; display:flex; flex-direction:column; justify-content:center; position:relative;">
            <!-- Folded Yellow/Gold Name Ribbon with 2 colors -->
            <div ${layerAttr("harper-ribbon", "Ruban Doré Harper Russo", data, `background:${pal.primary || "#F59E0B"}; color:#0F172A; padding:12px 28px; border-radius:6px; font-size:32px; font-weight:900; display:inline-block; box-shadow:0 6px 16px rgba(245,158,11,0.3); position:relative; margin-bottom:8px;`)}>
              <span ${layerAttr("harper-name-text", "Nom du Titulaire", data, "display:inline-block;")}>${data.fullName}</span>
            </div>
            <div ${layerAttr("harper-job-title", "Poste & Fonction", data, "font-size:14px; font-weight:800; color:#1E293B; letter-spacing:0.18em; text-transform:uppercase; margin-bottom:24px; padding-left:4px;")}>${data.jobTitle}</div>

            <!-- Contact rows with orange/gold round icon bullets -->
            <div ${layerAttr("harper-contacts", "Coordonnées de Contact", data, "display:flex; flex-direction:column; gap:10px; font-size:12.5px; font-weight:600; color:#334155;")}>
              <div style="display:flex; align-items:center; gap:12px;">
                <span style="width:24px; height:24px; border-radius:99px; background:${pal.primary || "#F59E0B"}; color:#0F172A; display:flex; align-items:center; justify-content:center; font-size:11px;">📞</span>
                <span>${data.phone}</span>
              </div>
              <div style="display:flex; align-items:center; gap:12px;">
                <span style="width:24px; height:24px; border-radius:99px; background:${pal.primary || "#F59E0B"}; color:#0F172A; display:flex; align-items:center; justify-content:center; font-size:11px;">✉️</span>
                <span>${data.email}</span>
              </div>
              <div style="display:flex; align-items:center; gap:12px;">
                <span style="width:24px; height:24px; border-radius:99px; background:${pal.primary || "#F59E0B"}; color:#0F172A; display:flex; align-items:center; justify-content:center; font-size:11px;">🌐</span>
                <span>${data.website}</span>
              </div>
              <div style="display:flex; align-items:center; gap:12px;">
                <span style="width:24px; height:24px; border-radius:99px; background:${pal.primary || "#F59E0B"}; color:#0F172A; display:flex; align-items:center; justify-content:center; font-size:11px;">📍</span>
                <span>${data.location}</span>
              </div>
            </div>
          </div>
        </div>
      `.trim();

      const versoHarper = `
        <div ${dirAttr} style="font-family:${font}; width:100%; height:100%; min-height:${fmt.heightPx}px; flex:1; background:${pal.darkBg || "#0F3840"}; color:#FFFFFF; padding:44px; box-sizing:border-box; position:relative; overflow:hidden; display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center;">
          ${cropMarksOverlay}
          ${floatingLayersHtml}
          <svg ${layerAttr("harper-verso-logo", "Logo Verso", data, "width:120px; height:120px; margin-bottom:18px; cursor:pointer;")} viewBox="0 0 100 100">
            <polygon points="50,5 90,25 90,75 50,95 10,75 10,25" fill="none" stroke="${pal.primary || "#F59E0B"}" stroke-width="8" />
            <path d="M36,32 L64,32 L64,48 L48,48 L48,68 L36,68 Z" fill="${pal.accent || "#FDE047"}" />
          </svg>
          <div style="font-size:28px; font-weight:900; letter-spacing:0.12em;">${data.organizationName}</div>
          <div style="font-size:13px; color:${pal.primary || "#F59E0B"}; letter-spacing:0.18em; text-transform:uppercase; margin-top:6px;">${data.organizationSub}</div>
          <div style="font-size:12px; color:#E2E8F0; margin-top:14px;">${data.website}</div>
        </div>
      `.trim();

      return [rectoHarper, versoHarper];
    }

    // 3G. Juliana Silva (Larana, Inc) — Obsidian Black & Metallic Gold Dual Curves (from Canva Screenshot 1)
    if (template.archetype === "card_juliana_luxury") {
      const rectoJuliana = `
        <div ${dirAttr} style="font-family:${font}; width:100%; height:100%; min-height:${fmt.heightPx}px; flex:1; background:#0B0E14; color:#FFFFFF; box-sizing:border-box; position:relative; overflow:hidden; display:flex; align-items:center; justify-content:space-between; padding:40px 52px;">
          ${cropMarksOverlay}
          ${floatingLayersHtml}

          <!-- Dual Metallic Gold & Amber Flowing Curves (Multi-color SVG Paths) -->
          <svg ${layerAttr("decor-corner-top", "Vagues Dorées Prestige", data, "position:absolute; inset:0; width:100%; height:100%; pointer-events:none; z-index:1;")} viewBox="0 0 1050 600" preserveAspectRatio="none">
            <path d="M0,0 C300,120 700,20 1050,180 L1050,0 Z" fill="${pal.primary || "#D4AF37"}" opacity="0.4" style="pointer-events:auto; cursor:pointer;" />
            <path d="M0,600 C400,450 750,580 1050,380 L1050,600 Z" fill="${pal.accent || "#F59E0B"}" opacity="0.5" style="pointer-events:auto; cursor:pointer;" />
          </svg>

          <!-- Left Typography & Info -->
          <div style="position:relative; z-index:2; flex:1; max-width:540px;">
            <div ${layerAttr("juliana-brand", "Marque Larana Inc", data, "margin-bottom:20px;")}>
              <div style="font-family:'Playfair Display', Georgia, serif; font-size:22px; font-weight:800; letter-spacing:0.24em; color:#FFFFFF;">${data.organizationName}</div>
              <div style="font-size:10px; font-weight:700; color:${pal.primary || "#D4AF37"}; letter-spacing:0.32em; text-transform:uppercase; margin-top:2px;">${data.organizationSub}</div>
            </div>

            <div ${layerAttr("juliana-identity", "Nom & Titre de Juliana", data, "margin-bottom:20px;")}>
              <h1 style="font-family:'Playfair Display', Georgia, serif; font-size:36px; font-weight:900; margin:0; line-height:1.1; letter-spacing:-0.01em; color:#FFFFFF;">
                ${data.fullName}
              </h1>
              <div style="font-size:15px; font-weight:600; color:${pal.primary || "#D4AF37"}; font-style:italic; margin-top:4px;">
                ${data.jobTitle}
              </div>
            </div>

            <!-- Filigree Gold Divider -->
            <div style="display:flex; align-items:center; gap:8px; margin-bottom:18px;">
              <span style="height:1px; width:60px; background:${pal.primary || "#D4AF37"};"></span>
              <span style="font-size:10px; color:${pal.primary || "#D4AF37"};">◆</span>
              <span style="height:1px; width:60px; background:${pal.primary || "#D4AF37"};"></span>
            </div>

            <!-- Contact rows with gold round bullet icons -->
            <div ${layerAttr("juliana-contacts", "Coordonnées de Contact", data, "display:flex; flex-direction:column; gap:8px; font-size:12.5px; color:#E2E8F0;")}>
              <div style="display:flex; align-items:center; gap:10px;">
                <span style="width:20px; height:20px; border-radius:99px; background:${pal.primary || "#D4AF37"}; color:#0F172A; display:flex; align-items:center; justify-content:center; font-size:10px;">📞</span>
                <span>${data.phone}</span>
              </div>
              <div style="display:flex; align-items:center; gap:10px;">
                <span style="width:20px; height:20px; border-radius:99px; background:${pal.primary || "#D4AF37"}; color:#0F172A; display:flex; align-items:center; justify-content:center; font-size:10px;">✉️</span>
                <span>${data.email}</span>
              </div>
              <div style="display:flex; align-items:center; gap:10px;">
                <span style="width:20px; height:20px; border-radius:99px; background:${pal.primary || "#D4AF37"}; color:#0F172A; display:flex; align-items:center; justify-content:center; font-size:10px;">🌐</span>
                <span>${data.website}</span>
              </div>
              <div style="display:flex; align-items:center; gap:10px;">
                <span style="width:20px; height:20px; border-radius:99px; background:${pal.primary || "#D4AF37"}; color:#0F172A; display:flex; align-items:center; justify-content:center; font-size:10px;">📍</span>
                <span>${data.location}</span>
              </div>
            </div>
          </div>

          <!-- Right Large Circular Photo Frame with Golden Halo -->
          <div style="position:relative; z-index:2; margin-left:auto;">
            <div ${layerAttr("juliana-photo-frame", "Cadre Photo Circulaire Or", data, `width:230px; height:230px; border-radius:999px; border:6px solid ${pal.primary || "#D4AF37"}; box-shadow:0 0 35px rgba(212,175,55,0.4); overflow:hidden; background:#1E293B;`)}>
              <img src="${data.photoUrl}" alt="${data.fullName}" style="width:100%; height:100%; object-fit:cover; display:block;" />
            </div>
          </div>
        </div>
      `.trim();

      const versoJuliana = `
        <div ${dirAttr} style="font-family:${font}; width:100%; height:100%; min-height:${fmt.heightPx}px; flex:1; background:#0B0E14; color:#FFFFFF; padding:44px; box-sizing:border-box; position:relative; overflow:hidden; display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center;">
          ${cropMarksOverlay}
          ${floatingLayersHtml}
          <!-- Central Luxury Crest -->
          <div style="width:72px; height:72px; border-radius:99px; border:2px solid ${pal.primary || "#D4AF37"}; display:flex; align-items:center; justify-content:center; font-family:'Playfair Display', Georgia, serif; font-size:32px; color:${pal.primary || "#D4AF37"}; margin-bottom:14px;">L</div>
          <div style="font-family:'Playfair Display', Georgia, serif; font-size:28px; font-weight:800; letter-spacing:0.25em;">${data.organizationName}</div>
          <div style="font-size:11px; color:${pal.primary || "#D4AF37"}; letter-spacing:0.35em; text-transform:uppercase; margin-top:4px;">${data.organizationSub}</div>
          <div style="margin-top:24px;">
            ${renderInlineQrCodeSvg(data.qrPayload || data.website, pal.primary || "#D4AF37", 100)}
          </div>
        </div>
      `.trim();

      return [rectoJuliana, versoJuliana];
    }

    // 3H. Dani Martinez — Charcoal Matte & Vibrant Red Sport Tech
    if (template.archetype === "card_dani_tech") {
      const rectoDani = `
        <div ${dirAttr} style="font-family:${font}; width:100%; height:100%; min-height:${fmt.heightPx}px; flex:1; background:#18181B; color:#FFFFFF; box-sizing:border-box; position:relative; overflow:hidden; display:flex; align-items:center; justify-content:space-between; padding:44px 52px;">
          ${cropMarksOverlay}
          ${floatingLayersHtml}
          <!-- Red & Gray Angular Corner Flags (Multi-color SVG) -->
          <svg ${layerAttr("decor-corner-top", "Angles Tech Rouge & Gris", data, "position:absolute; top:0; right:0; width:340px; height:240px; pointer-events:none; z-index:1;")} viewBox="0 0 340 240">
            <polygon points="120,0 340,0 340,160" fill="${pal.primary || "#DC2626"}" style="pointer-events:auto; cursor:pointer;" />
            <polygon points="200,0 340,0 340,80" fill="${pal.accent || "#991B1B"}" style="pointer-events:auto; cursor:pointer;" />
          </svg>

          <div style="position:relative; z-index:2; flex:1;">
            <div style="font-size:14px; font-weight:900; color:${pal.primary || "#DC2626"}; letter-spacing:0.18em; text-transform:uppercase; margin-bottom:4px;">${data.organizationName}</div>
            <h1 style="font-size:34px; font-weight:900; margin:0; line-height:1.1; letter-spacing:-0.02em;">${data.fullName}</h1>
            <div style="font-size:14px; font-weight:700; color:#E2E8F0; margin-top:6px;">${data.jobTitle}</div>
            <div style="display:flex; gap:8px; margin-top:12px;">
              <span style="font-size:10px; font-weight:800; background:rgba(220,38,38,0.25); color:${pal.primary || "#DC2626"}; border:1px solid ${pal.primary || "#DC2626"}; padding:3px 10px; border-radius:99px;">CLOUD</span>
              <span style="font-size:10px; font-weight:800; background:rgba(255,255,255,0.1); color:#FFFFFF; padding:3px 10px; border-radius:99px;">AI ARCHITECTURE</span>
            </div>
            <div style="margin-top:24px; display:flex; flex-direction:column; gap:6px; font-size:12.5px; color:#A1A1AA;">
              <div>📞 ${data.phone}</div>
              <div>✉️ ${data.email}</div>
              <div>🌐 ${data.website}</div>
            </div>
          </div>

          <div style="position:relative; z-index:2;">
            <div ${layerAttr("dani-photo", "Photo de Profil", data, `width:190px; height:190px; border-radius:999px; border:5px solid ${pal.primary || "#DC2626"}; overflow:hidden; background:#27272A; box-shadow:0 12px 30px rgba(0,0,0,0.5);`)}>
              <img src="${data.photoUrl}" alt="${data.fullName}" style="width:100%; height:100%; object-fit:cover;" />
            </div>
          </div>
        </div>
      `.trim();

      const versoDani = `
        <div ${dirAttr} style="font-family:${font}; width:100%; height:100%; min-height:${fmt.heightPx}px; flex:1; background:#18181B; color:#FFFFFF; padding:44px; box-sizing:border-box; position:relative; overflow:hidden; display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center;">
          ${cropMarksOverlay}
          ${floatingLayersHtml}
          <div style="font-size:28px; font-weight:900; color:${pal.primary || "#DC2626"};">${data.organizationName}</div>
          <div style="font-size:13px; color:#A1A1AA; margin-top:6px;">${data.tagline}</div>
          <div style="margin-top:20px;">
            ${renderInlineQrCodeSvg(data.qrPayload || data.website, pal.primary || "#DC2626", 110)}
          </div>
        </div>
      `.trim();

      return [rectoDani, versoDani];
    }

    // 3I. Kimberly Nguyen (Rimberio Motors) — Luxury Automotive & Stardust Wave
    if (template.archetype === "card_kimberly_auto") {
      const rectoKim = `
        <div ${dirAttr} style="font-family:${font}; width:100%; height:100%; min-height:${fmt.heightPx}px; flex:1; background:#09090B; color:#FFFFFF; box-sizing:border-box; position:relative; overflow:hidden; display:flex; flex-direction:column; justify-content:space-between; padding:44px 52px;">
          ${cropMarksOverlay}
          ${floatingLayersHtml}
          <!-- Gold & Champagne Stardust Wave (Multi-color SVG) -->
          <svg ${layerAttr("decor-corner-top", "Vague Poussière d'Or", data, "position:absolute; bottom:0; left:0; width:100%; height:260px; pointer-events:none; z-index:1;")} viewBox="0 0 1050 260" preserveAspectRatio="none">
            <path d="M0,260 C350,140 700,240 1050,120 L1050,260 Z" fill="${pal.primary || "#D4AF37"}" opacity="0.3" style="pointer-events:auto; cursor:pointer;" />
            <path d="M0,260 C250,180 650,130 1050,190 L1050,260 Z" fill="${pal.accent || "#FDE047"}" opacity="0.2" style="pointer-events:auto; cursor:pointer;" />
          </svg>

          <div style="position:relative; z-index:2; display:flex; justify-content:space-between; align-items:center;">
            <div>
              <div style="font-size:24px; font-weight:900; letter-spacing:0.22em; color:#FFFFFF;">${data.organizationName}</div>
              <div style="font-size:10px; color:${pal.primary || "#D4AF37"}; letter-spacing:0.3em; text-transform:uppercase;">${data.organizationSub}</div>
            </div>
            <!-- Sleek Automotive Emblem -->
            <div style="font-size:28px;">🏎️</div>
          </div>

          <div style="position:relative; z-index:2; margin-top:auto;">
            <div style="font-size:32px; font-weight:900; color:#FFFFFF;">${data.fullName}</div>
            <div style="font-size:14px; font-weight:700; color:${pal.primary || "#D4AF37"}; margin-top:4px;">${data.jobTitle}</div>
            <div style="margin-top:16px; display:flex; gap:24px; font-size:12px; color:#D4D4D8;">
              <div>📞 ${data.phone}</div>
              <div>✉️ ${data.email}</div>
              <div>🌐 ${data.website}</div>
            </div>
          </div>
        </div>
      `.trim();

      const versoKim = `
        <div ${dirAttr} style="font-family:${font}; width:100%; height:100%; min-height:${fmt.heightPx}px; flex:1; background:#09090B; color:#FFFFFF; padding:44px; box-sizing:border-box; position:relative; overflow:hidden; display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center;">
          ${cropMarksOverlay}
          ${floatingLayersHtml}
          <div style="font-size:34px; font-weight:900; letter-spacing:0.25em;">${data.organizationName}</div>
          <div style="font-size:12px; color:${pal.primary || "#D4AF37"}; letter-spacing:0.35em; text-transform:uppercase; margin-top:6px;">${data.organizationSub}</div>
          <div style="margin-top:24px;">
            ${renderInlineQrCodeSvg(data.qrPayload || data.website, pal.primary || "#D4AF37", 110)}
          </div>
        </div>
      `.trim();

      return [rectoKim, versoKim];
    }

    // 3J. Murad Naser (Warner & Spencer) — Eco Flowing Dual Curves
    if (template.archetype === "card_murad_eco") {
      const rectoMurad = `
        <div ${dirAttr} style="font-family:${font}; width:100%; height:100%; min-height:${fmt.heightPx}px; flex:1; background:#FAFAF9; color:#1C1917; box-sizing:border-box; position:relative; overflow:hidden; display:flex; align-items:center; justify-content:space-between; padding:44px 52px;">
          ${cropMarksOverlay}
          ${floatingLayersHtml}
          <!-- Eco Green & Mint Dual Waves (Multi-color SVG) -->
          <svg ${layerAttr("decor-corner-top", "Vagues Éco Organiques", data, "position:absolute; top:0; left:0; width:100%; height:160px; pointer-events:none; z-index:1;")} viewBox="0 0 1050 160" preserveAspectRatio="none">
            <path d="M0,0 C300,100 650,40 1050,110 L1050,0 Z" fill="${pal.primary || "#064E3B"}" opacity="0.9" style="pointer-events:auto; cursor:pointer;" />
            <path d="M0,0 C350,60 700,90 1050,50 L1050,0 Z" fill="${pal.accent || "#10B981"}" opacity="0.75" style="pointer-events:auto; cursor:pointer;" />
          </svg>

          <div style="position:relative; z-index:2; margin-top:40px;">
            <div style="font-size:18px; font-weight:900; color:${pal.primary || "#064E3B"}; letter-spacing:0.12em;">🌿 ${data.organizationName}</div>
            <h1 style="font-size:32px; font-weight:900; margin:12px 0 4px; color:#1C1917;">${data.fullName}</h1>
            <div style="font-size:14px; font-weight:700; color:${pal.accent || "#059669"};">${data.jobTitle}</div>
            <div style="margin-top:18px; display:flex; flex-direction:column; gap:6px; font-size:12.5px; color:#57534E;">
              <div>📞 ${data.phone}</div>
              <div>✉️ ${data.email}</div>
              <div>🌐 ${data.website}</div>
              <div>📍 ${data.location}</div>
            </div>
          </div>

          <div style="position:relative; z-index:2; margin-top:40px;">
            ${renderInlineQrCodeSvg(data.qrPayload || data.website, pal.primary || "#064E3B", 110)}
          </div>
        </div>
      `.trim();

      const versoMurad = `
        <div ${dirAttr} style="font-family:${font}; width:100%; height:100%; min-height:${fmt.heightPx}px; flex:1; background:${pal.primary || "#064E3B"}; color:#FFFFFF; padding:44px; box-sizing:border-box; position:relative; overflow:hidden; display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center;">
          ${cropMarksOverlay}
          ${floatingLayersHtml}
          <div style="font-size:42px; margin-bottom:12px;">🌿</div>
          <div style="font-size:30px; font-weight:900;">${data.organizationName}</div>
          <div style="font-size:13px; color:#A7F3D0; margin-top:6px;">${data.organizationSub}</div>
        </div>
      `.trim();

      return [rectoMurad, versoMurad];
    }

    // 3K. Audrey Moreau (Nomade) — Terracotta Arch & Botanical Line Art
    if (template.archetype === "card_vertical_botanical") {
      const rectoAudrey = `
        <div ${dirAttr} style="font-family:${font}; width:100%; height:100%; min-height:${fmt.heightPx}px; flex:1; background:#FFF7ED; color:#431407; box-sizing:border-box; position:relative; overflow:hidden; display:flex; flex-direction:column; justify-content:space-between; padding:48px 36px; text-align:center;">
          ${cropMarksOverlay}
          ${floatingLayersHtml}
          <!-- Elegant Terracotta Arch in Top Half -->
          <div ${layerAttr("decor-corner-top", "Arche Terracotta", data, "background:linear-gradient(180deg, #EA580C 0%, #C2410C 100%); color:#FFFFFF; border-radius:120px 120px 0 0; padding:44px 24px 36px; margin:0 auto; width:85%; display:flex; flex-direction:column; align-items:center;")}>
            <div style="font-size:32px; margin-bottom:12px;">🌸</div>
            <div style="font-family:'Playfair Display', Georgia, serif; font-size:24px; font-weight:800; letter-spacing:0.2em;">${data.organizationName}</div>
            <div style="font-size:10px; opacity:0.9; letter-spacing:0.25em; text-transform:uppercase; margin-top:4px;">${data.organizationSub}</div>
          </div>

          <div style="margin-top:24px;">
            <div style="font-family:'Playfair Display', Georgia, serif; font-size:30px; font-weight:900; color:#431407;">${data.fullName}</div>
            <div style="font-size:13px; font-weight:700; color:#EA580C; font-style:italic; margin-top:6px;">${data.jobTitle}</div>
          </div>

          <div style="display:flex; flex-direction:column; gap:8px; font-size:12.5px; color:#7C2D12; background:#FFFFFF; padding:18px; border-radius:18px; box-shadow:0 6px 18px rgba(234,88,12,0.1); margin-top:20px;">
            <div>📞 ${data.phone}</div>
            <div>✉️ ${data.email}</div>
            <div>🌐 ${data.website}</div>
            <div>📍 ${data.location}</div>
          </div>
        </div>
      `.trim();

      const versoAudrey = `
        <div ${dirAttr} style="font-family:${font}; width:100%; height:100%; min-height:${fmt.heightPx}px; flex:1; background:#C2410C; color:#FFFFFF; padding:48px 36px; box-sizing:border-box; position:relative; overflow:hidden; display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center;">
          ${cropMarksOverlay}
          ${floatingLayersHtml}
          <div style="font-size:44px; margin-bottom:14px;">🌸</div>
          <div style="font-family:'Playfair Display', Georgia, serif; font-size:28px; font-weight:800; letter-spacing:0.2em;">${data.organizationName}</div>
          <div style="font-size:12px; color:#FED7AA; letter-spacing:0.25em; margin-top:6px;">PRENEZ RENDEZ-VOUS EN LIGNE</div>
          <div style="margin-top:24px;">
            ${renderInlineQrCodeSvg(data.qrPayload || data.website, "#FFFFFF", 110)}
          </div>
        </div>
      `.trim();

      return [rectoAudrey, versoAudrey];
    }

    // 3L. Daniel Gallego (Studio DG) — Minimalist Vertical Monochrome
    if (template.archetype === "card_vertical_monochrome") {
      const rectoDG = `
        <div ${dirAttr} style="font-family:${font}; width:100%; height:100%; min-height:${fmt.heightPx}px; flex:1; background:#FFFFFF; color:#09090B; box-sizing:border-box; position:relative; overflow:hidden; display:flex; flex-direction:column; justify-content:space-between; padding:52px 38px;">
          ${cropMarksOverlay}
          ${floatingLayersHtml}
          <div style="display:flex; justify-content:space-between; align-items:flex-start;">
            <div style="font-size:42px; font-weight:900; letter-spacing:-0.05em; line-height:0.9;">DG</div>
            <div style="font-size:10px; font-weight:800; letter-spacing:0.2em; text-transform:uppercase;">${data.organizationSub}</div>
          </div>

          <div style="border-left:2px solid #09090B; padding-left:18px; margin:auto 0;">
            <div style="font-size:30px; font-weight:900; line-height:1.05;">${data.fullName}</div>
            <div style="font-size:13px; font-weight:600; color:#71717A; margin-top:6px;">${data.jobTitle}</div>
          </div>

          <div style="display:flex; flex-direction:column; gap:6px; font-size:12px; font-weight:500; color:#27272A;">
            <div>${data.phone}</div>
            <div>${data.email}</div>
            <div>${data.website}</div>
            <div>${data.location}</div>
          </div>
        </div>
      `.trim();

      const versoDG = `
        <div ${dirAttr} style="font-family:${font}; width:100%; height:100%; min-height:${fmt.heightPx}px; flex:1; background:#09090B; color:#FFFFFF; padding:52px 38px; box-sizing:border-box; position:relative; overflow:hidden; display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center;">
          ${cropMarksOverlay}
          ${floatingLayersHtml}
          <div style="font-size:54px; font-weight:900; letter-spacing:-0.05em;">DG</div>
          <div style="font-size:13px; font-weight:700; letter-spacing:0.25em; text-transform:uppercase; margin-top:8px;">${data.organizationName}</div>
          <div style="margin-top:24px;">
            ${renderInlineQrCodeSvg(data.qrPayload || data.website, "#FFFFFF", 110)}
          </div>
        </div>
      `.trim();

      return [rectoDG, versoDG];
    }

    // 3M. Rimberio Tech — Connected Nodes Vertical Timeline
    if (template.archetype === "card_vertical_nodes") {
      const rectoNodes = `
        <div ${dirAttr} style="font-family:${font}; width:100%; height:100%; min-height:${fmt.heightPx}px; flex:1; background:#0F172A; color:#FFFFFF; box-sizing:border-box; position:relative; overflow:hidden; display:flex; flex-direction:column; justify-content:space-between; padding:44px 34px;">
          ${cropMarksOverlay}
          ${floatingLayersHtml}
          <div style="text-align:center;">
            ${
              data.showPhoto
                ? `<div style="width:110px; height:110px; border-radius:999px; border:4px solid ${pal.primary || "#2563EB"}; margin:0 auto 14px; overflow:hidden;"><img src="${data.photoUrl}" alt="${data.fullName}" style="width:100%; height:100%; object-fit:cover;" /></div>`
                : ""
            }
            <div style="font-size:24px; font-weight:900;">${data.fullName}</div>
            <div style="font-size:12.5px; color:${pal.accent || "#00B4D8"}; font-weight:700; margin-top:4px;">${data.jobTitle}</div>
          </div>

          <!-- Vertical Timeline with Glowing Connected Nodes -->
          <div style="position:relative; padding-left:36px; margin:20px 0; display:flex; flex-direction:column; gap:14px; font-size:12px;">
            <div style="position:absolute; left:12px; top:6px; bottom:6px; width:2px; background:linear-gradient(180deg, #2563EB 0%, #00B4D8 100%);"></div>
            <div style="position:relative; display:flex; align-items:center;">
              <span style="position:absolute; left:-30px; width:14px; height:14px; border-radius:99px; background:#2563EB; border:2px solid #FFFFFF;"></span>
              <span>📞 ${data.phone}</span>
            </div>
            <div style="position:relative; display:flex; align-items:center;">
              <span style="position:absolute; left:-30px; width:14px; height:14px; border-radius:99px; background:#3B82F6; border:2px solid #FFFFFF;"></span>
              <span>✉️ ${data.email}</span>
            </div>
            <div style="position:relative; display:flex; align-items:center;">
              <span style="position:absolute; left:-30px; width:14px; height:14px; border-radius:99px; background:#06B6D4; border:2px solid #FFFFFF;"></span>
              <span>🌐 ${data.website}</span>
            </div>
            <div style="position:relative; display:flex; align-items:center;">
              <span style="position:absolute; left:-30px; width:14px; height:14px; border-radius:99px; background:#10B981; border:2px solid #FFFFFF;"></span>
              <span>📍 ${data.location}</span>
            </div>
          </div>

          <div style="text-align:center; background:rgba(255,255,255,0.06); padding:12px; border-radius:14px;">
            <div style="font-size:11px; font-weight:800; color:${pal.accent || "#00B4D8"};">${data.organizationName}</div>
            <div style="font-size:10px; color:#94A3B8;">${data.organizationSub}</div>
          </div>
        </div>
      `.trim();

      const versoNodes = `
        <div ${dirAttr} style="font-family:${font}; width:100%; height:100%; min-height:${fmt.heightPx}px; flex:1; background:#0F172A; color:#FFFFFF; padding:44px 34px; box-sizing:border-box; position:relative; overflow:hidden; display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center;">
          ${cropMarksOverlay}
          ${floatingLayersHtml}
          <div style="font-size:26px; font-weight:900;">${data.organizationName}</div>
          <div style="font-size:12px; color:#94A3B8; margin-top:6px;">${data.tagline}</div>
          <div style="margin-top:24px;">
            ${renderInlineQrCodeSvg(data.qrPayload || data.website, "#2563EB", 110)}
          </div>
        </div>
      `.trim();

      return [rectoNodes, versoNodes];
    }

    // 3N. Sacha Dubois — Emerald Split & Modern Polygons
    if (template.archetype === "card_vertical_split_modern") {
      const rectoSacha = `
        <div ${dirAttr} style="font-family:${font}; width:100%; height:100%; min-height:${fmt.heightPx}px; flex:1; background:#FFFFFF; color:#0F172A; box-sizing:border-box; position:relative; overflow:hidden; display:flex; flex-direction:column; justify-content:space-between;">
          ${cropMarksOverlay}
          ${floatingLayersHtml}
          <!-- Top Emerald Polygon Banner (Multi-color SVG) -->
          <svg ${layerAttr("decor-corner-top", "En-tête Polygone Émeraude", data, "width:100%; height:240px; pointer-events:none; z-index:1;")} viewBox="0 0 600 240" preserveAspectRatio="none">
            <polygon points="0,0 600,0 600,180 0,240" fill="${pal.primary || "#059669"}" style="pointer-events:auto; cursor:pointer;" />
            <polygon points="0,180 600,120 600,200 0,240" fill="${pal.accent || "#10B981"}" opacity="0.6" style="pointer-events:auto; cursor:pointer;" />
          </svg>

          <div style="position:relative; z-index:2; margin-top:-100px; padding:0 34px; text-align:center;">
            <div style="width:120px; height:120px; border-radius:18px; border:5px solid #FFFFFF; box-shadow:0 12px 24px rgba(0,0,0,0.15); margin:0 auto 16px; overflow:hidden;">
              <img src="${data.photoUrl}" alt="${data.fullName}" style="width:100%; height:100%; object-fit:cover;" />
            </div>
            <div style="font-size:26px; font-weight:900;">${data.fullName}</div>
            <div style="font-size:13px; font-weight:700; color:#059669; margin-top:4px;">${data.jobTitle}</div>
          </div>

          <div style="padding:24px 34px 44px; display:flex; flex-direction:column; gap:10px; font-size:12.5px; color:#334155;">
            <div>📞 ${data.phone}</div>
            <div>✉️ ${data.email}</div>
            <div>🌐 ${data.website}</div>
            <div>📍 ${data.location}</div>
          </div>
        </div>
      `.trim();

      const versoSacha = `
        <div ${dirAttr} style="font-family:${font}; width:100%; height:100%; min-height:${fmt.heightPx}px; flex:1; background:#059669; color:#FFFFFF; padding:44px 34px; box-sizing:border-box; position:relative; overflow:hidden; display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center;">
          ${cropMarksOverlay}
          ${floatingLayersHtml}
          <div style="font-size:28px; font-weight:900;">${data.organizationName}</div>
          <div style="font-size:13px; color:#A7F3D0; margin-top:6px;">${data.organizationSub}</div>
          <div style="margin-top:24px;">
            ${renderInlineQrCodeSvg(data.qrPayload || data.website, "#FFFFFF", 110)}
          </div>
        </div>
      `.trim();

      return [rectoSacha, versoSacha];
    }

    // 3E. Default Executive Diagonal Gold/Navy Business Card (card_visit_recto_verso)
    const rectoHtml = `
      <div ${dirAttr} style="font-family:${font}; width:100%; height:100%; min-height:${fmt.heightPx}px; flex:1; background:linear-gradient(135deg, ${pal.darkBg} 0%, ${pal.secondary} 100%); color:#FFFFFF; padding:44px 52px; box-sizing:border-box; position:relative; overflow:hidden; display:flex; flex-direction:column; justify-content:space-between;">
        ${cropMarksOverlay}
        ${floatingLayersHtml}
        <!-- Gold/Accent Geometric Corner Stripes -->
        <div ${layerAttr("decor-corner-top", "Design Coin Supérieur", data, `position:absolute; top:-40px; ${alignEnd}:-40px; width:190px; height:190px; border:14px solid ${pal.primary}; transform:rotate(45deg); opacity:0.85; z-index:6; cursor:pointer;`)}></div>
        <div ${layerAttr("decor-corner-bottom", "Design Coin Inférieur", data, `position:absolute; bottom:-55px; ${alignStart}:-55px; width:180px; height:180px; border:8px solid ${pal.accent}; transform:rotate(45deg); opacity:0.45; z-index:6; cursor:pointer;`)}></div>

        <div ${layerAttr("card-brand", "Logo & Entreprise", data, "position:relative; z-index:2; display:flex; justify-content:space-between; align-items:center;")}>
          <div>
            <div style="font-size:28px; font-weight:900; letter-spacing:-0.02em; color:#FFFFFF;">${data.organizationName}</div>
            <div style="font-size:12px; font-weight:600; color:${pal.primary}; text-transform:uppercase; letter-spacing:0.16em; margin-top:4px;">${data.organizationSub}</div>
          </div>
          <div style="font-size:10px; font-weight:800; padding:4px 10px; border:1px solid rgba(255,255,255,0.25); border-radius:99px; color:#E2E8F0;">${tr.rectoLabel}</div>
        </div>

        <div ${layerAttr("card-identity", "Nom, Titre & Slogan", data, `position:relative; z-index:2; margin-top:auto; border-${alignStart}:4px solid ${pal.primary}; padding-${alignStart}:18px;`)}>
          <div style="font-size:26px; font-weight:800; color:#FFFFFF;">${data.fullName}</div>
          <div style="font-size:14px; font-weight:600; color:${pal.primary}; margin-top:4px;">${data.jobTitle}</div>
          <div style="font-size:11.5px; color:#CBD5E1; margin-top:8px;">${data.tagline}</div>
        </div>
      </div>
    `.trim();

    const versoHtml = `
      <div ${dirAttr} style="font-family:${font}; width:100%; height:100%; min-height:${fmt.heightPx}px; flex:1; background:${pal.darkBg}; color:#FFFFFF; padding:42px 50px; box-sizing:border-box; position:relative; overflow:hidden; display:flex; align-items:center; justify-content:space-between; gap:32px;">
        ${cropMarksOverlay}
        ${floatingLayersHtml}
        <div ${layerAttr("decor-left-band", "Bande Latérale Décorative", data, `position:absolute; top:0; bottom:0; ${alignStart}:0; width:14px; background:linear-gradient(180deg, ${pal.primary} 0%, ${pal.accent} 100%); z-index:6; cursor:pointer;`)}></div>

        <div ${layerAttr("card-verso-contact", "Coordonnées Verso", data, `flex:1; padding-${alignStart}:16px;`)}>
          <div style="font-size:10px; font-weight:800; color:${pal.primary}; letter-spacing:0.15em; text-transform:uppercase; margin-bottom:6px;">${tr.versoLabel} · ${tr.contact}</div>
          <div style="font-size:22px; font-weight:800; color:#FFFFFF;">${data.fullName}</div>
          <div style="font-size:13px; color:${pal.primary}; font-weight:600; margin-bottom:18px;">${data.jobTitle}</div>

          <div style="display:flex; flex-direction:column; gap:8px; font-size:13px; color:#E2E8F0;">
            <div><strong>📞</strong> ${data.phone}</div>
            <div><strong>✉️</strong> ${data.email}</div>
            <div><strong>🌐</strong> ${data.website}</div>
            <div><strong>📍</strong> ${data.location}</div>
          </div>
        </div>

        <div ${layerAttr("card-qr", "Bloc QR Code", data, "display:flex; flex-direction:column; align-items:center; gap:8px; background:rgba(255,255,255,0.06); padding:18px; border-radius:16px; border:1px solid rgba(255,255,255,0.14);")}>
          ${renderInlineQrCodeSvg(data.qrPayload || data.website, "#0F172A", 104)}
          <span style="font-size:9.5px; color:#CBD5E1; text-align:center; max-width:130px;">${tr.scanQrText}</span>
        </div>
      </div>
    `.trim();

    return [rectoHtml, versoHtml];
  }

  // ==========================================================================
  // 4. VERTICAL ID BADGE WITH QR CODE (RECTO / VERSO — 2 PAGES)
  // ==========================================================================
  if (template.archetype === "badge_vertical_qr") {
    const rectoBadge = `
      <div ${dirAttr} style="font-family:${font}; width:100%; height:100%; min-height:${fmt.heightPx}px; flex:1; background:#FFFFFF; color:${pal.textMain}; box-sizing:border-box; position:relative; overflow:hidden; display:flex; flex-direction:column; align-items:center; justify-content:space-between; border:1px solid #E2E8F0;">
        ${cropMarksOverlay}
        ${floatingLayersHtml}
        <!-- Top Lanyard Slot & Wave Header -->
        <div ${layerAttr("badge-header", "En-tête du Badge", data, `width:100%; background:linear-gradient(135deg, ${pal.secondary} 0%, ${pal.primary} 100%); padding:22px 24px 54px; text-align:center; color:#FFFFFF; position:relative;`)}>
          <div style="width:54px; height:10px; background:rgba(255,255,255,0.35); border-radius:99px; margin:0 auto 14px;"></div>
          <div style="font-size:20px; font-weight:900; letter-spacing:-0.02em;">${data.organizationName}</div>
          <div style="font-size:10.5px; opacity:0.9; text-transform:uppercase; letter-spacing:0.12em; margin-top:3px;">${tr.employeeBadge}</div>
        </div>

        <!-- Circular Portrait Overlapping Wave -->
        <div ${layerAttr("badge-photo", "Photo d'Identité", data, "margin-top:-44px; width:124px; height:124px; border-radius:999px; border:5px solid #FFFFFF; box-shadow:0 10px 24px rgba(15,23,42,0.18); overflow:hidden; background:#F1F5F9; z-index:2;")}>
          <img src="${data.photoUrl}" alt="${data.fullName}" style="width:100%; height:100%; object-fit:cover; display:block;" />
        </div>

        <!-- Identity & Role -->
        <div ${layerAttr("badge-identity", "Nom, Rôle & Matricule", data, "text-align:center; padding:12px 24px;")}>
          <h2 style="font-size:22px; font-weight:800; color:${pal.textMain}; margin:0;">${data.fullName}</h2>
          <div style="font-size:13px; font-weight:600; color:${pal.textMuted}; margin-top:4px;">${data.jobTitle}</div>
          <div style="display:inline-block; margin-top:10px; padding:5px 20px; background:${pal.primary}; color:#FFFFFF; font-size:12px; font-weight:800; border-radius:999px; letter-spacing:0.06em;">
            ${data.badgeRoleLabel}
          </div>
          <div style="font-size:11px; font-family:monospace; color:${pal.textMuted}; margin-top:8px;">
            Matricule : <strong>${data.matriculeId}</strong>
          </div>
        </div>

        <!-- QR Code & Footer Wave -->
        <div ${layerAttr("badge-qr", "Code QR de Vérification", data, "display:flex; flex-direction:column; align-items:center; padding-bottom:14px;")}>
          ${renderInlineQrCodeSvg(data.qrPayload, pal.secondary, 84)}
          <div style="padding:0 18px;">${disclaimerBanner}</div>
        </div>

        <div style="width:100%; height:14px; background:linear-gradient(90deg, ${pal.primary} 0%, ${pal.accent} 100%);"></div>
      </div>
    `.trim();

    const versoBadge = `
      <div ${dirAttr} style="font-family:${font}; width:100%; height:100%; min-height:${fmt.heightPx}px; flex:1; background:#F8FAFC; color:${pal.textMain}; padding:36px 28px; box-sizing:border-box; position:relative; display:flex; flex-direction:column; justify-content:space-between; text-align:center; border:1px solid #E2E8F0;">
        ${cropMarksOverlay}
        ${floatingLayersHtml}
        <div>
          <div style="font-size:11px; font-weight:800; color:${pal.primary}; text-transform:uppercase; letter-spacing:0.12em;">${tr.versoLabel}</div>
          <h3 style="font-size:18px; font-weight:800; margin:8px 0 4px;">${data.organizationName}</h3>
          <p style="font-size:11.5px; color:${pal.textMuted}; margin:0;">${data.organizationSub}</p>
        </div>

        <div style="background:#FFFFFF; border:1px solid #E2E8F0; border-radius:14px; padding:18px; text-align:${alignStart}; font-size:12px; line-height:1.7;">
          <div><strong>Titulaire :</strong> ${data.fullName}</div>
          <div><strong>Identifiant :</strong> ${data.matriculeId}</div>
          <div><strong>Téléphone :</strong> ${data.phone}</div>
          <div><strong>E-mail :</strong> ${data.email}</div>
          <div><strong>Site / Siège :</strong> ${data.location}</div>
        </div>

        <div style="display:flex; flex-direction:column; align-items:center; gap:8px;">
          ${renderInlineQrCodeSvg(data.qrPayload, pal.primary, 90)}
          <div style="font-size:10.5px; color:${pal.textMuted}; max-width:260px;">
            En cas de perte, merci de restituer cette carte à ${data.organizationName} (${data.phone}).
          </div>
          ${disclaimerBanner}
        </div>
      </div>
    `.trim();

    return [rectoBadge, versoBadge];
  }

  // ==========================================================================
  // 5. CERTIFICATES & DIPLOMAS (LANDSCAPE A4 — 2 DISTINCT STRUCTURAL STYLES)
  // ==========================================================================
  if (template.archetype === "certificate_landscape_gold" || template.archetype === "certificate_geometric_frame") {
    if (template.archetype === "certificate_geometric_frame") {
      return [
        `
        <div ${dirAttr} style="font-family:${font}; width:100%; height:100%; min-height:${fmt.heightPx}px; flex:1; background:#FFFFFF; color:${pal.textMain}; box-sizing:border-box; position:relative; overflow:hidden; display:flex; flex-direction:${isRtl ? "row-reverse" : "row"};">
          ${cropMarksOverlay}
          ${floatingLayersHtml}
          <!-- Left Vertical Royal/Gold Pillar with Seal -->
          <div ${layerAttr("cert-pillar", "Colonne Latérale Sceau", data, `width:24%; background:linear-gradient(180deg, ${pal.secondary} 0%, ${pal.primary} 100%); color:#FFFFFF; padding:36px 24px; display:flex; flex-direction:column; align-items:center; justify-content:space-between; text-align:center;`)}>
            <div>
              <div style="font-size:18px; font-weight:900;">${data.organizationName}</div>
              <div style="font-size:10px; opacity:0.85; letter-spacing:0.15em; text-transform:uppercase; margin-top:4px;">${data.organizationSub}</div>
            </div>
            <div ${layerAttr("cert-medal", "Médaille Officielle", data)}>
              ${renderGoldMedalSealSvg(112)}
            </div>
            <div style="font-size:10.5px; font-family:monospace; opacity:0.85;">RÉF : ${data.referenceNumber}</div>
          </div>

          <!-- Right Asymmetric Certificate Content -->
          <div style="width:76%; padding:48px 56px; display:flex; flex-direction:column; justify-content:space-between; text-align:${alignStart}; position:relative;">
            <div ${layerAttr("cert-header", "Titre du Diplôme", data)}>
              <div style="font-size:12px; font-weight:800; color:${pal.primary}; letter-spacing:0.22em; text-transform:uppercase;">${data.certificateSubtitle}</div>
              <h1 style="font-size:42px; font-weight:900; color:${pal.secondary}; margin:6px 0 0; letter-spacing:-0.02em; text-transform:uppercase;">${data.certificateTitle}</h1>
            </div>

            <div ${layerAttr("cert-recipient", "Bénéficiaire & Programme", data, "margin:18px 0;")}>
              <div style="font-size:13.5px; color:${pal.textMuted}; font-style:italic;">${tr.awardedTo}</div>
              <div data-tpl-layer="recipient-name" data-tpl-label="Nom du Lauréat" style="font-size:36px; font-weight:900; color:${pal.primary}; border-bottom:3px solid ${pal.accent}; display:inline-block; padding-bottom:6px; margin:8px 0 16px;">
                ${data.recipientAwardName || data.fullName}
              </div>
              <div data-tpl-layer="achievement-program" data-tpl-label="Programme / Formation" style="font-size:13.5px; color:${pal.textMuted};">${tr.forCompleting} <strong style="color:${pal.secondary};">« ${data.achievementProgram} »</strong></div>
              <p style="font-size:12.5px; color:${pal.textMuted}; line-height:1.65; margin:10px 0 0; max-width:600px;">${data.achievementDescription}</p>
            </div>

            <div ${layerAttr("cert-footer", "Signatures & Date", data, "display:flex; justify-content:space-between; align-items:flex-end; border-top:1px solid #E2E8F0; padding-top:18px;")}>
              <div>
                <div style="font-size:11px; color:${pal.textMuted}; text-transform:uppercase; font-weight:700;">${tr.dateLabel}</div>
                <div style="font-size:13.5px; font-weight:800; color:${pal.textMain}; margin-top:3px;">${data.documentCity}, ${data.documentDate}</div>
              </div>
              <div style="text-align:${alignEnd};">
                <div style="font-size:14px; font-weight:800; color:${pal.secondary};">${data.signatoryName}</div>
                <div style="font-size:11.5px; color:${pal.primary}; font-weight:700;">${data.signatoryRole || tr.directorLabel}</div>
              </div>
            </div>
          </div>
        </div>
      `.trim(),
      ];
    }

    return [
      `
      <div ${dirAttr} style="font-family:${font}; width:100%; height:100%; min-height:${fmt.heightPx}px; flex:1; background:#FFFFFF; color:${pal.textMain}; padding:28px; box-sizing:border-box; position:relative; overflow:hidden; display:flex; flex-direction:column; justify-content:center;">
        ${cropMarksOverlay}
        ${floatingLayersHtml}
        <!-- Decorative Corner Ribbons -->
        <div ${layerAttr("decor-corner-top", "Ruban Coin Supérieur", data, `position:absolute; top:-60px; ${alignStart}:-60px; width:180px; height:180px; background:linear-gradient(135deg, ${pal.secondary} 0%, ${pal.primary} 100%); transform:rotate(45deg); z-index:6; cursor:pointer;`)}></div>
        <div ${layerAttr("decor-corner-bottom", "Ruban Coin Inférieur", data, `position:absolute; bottom:-60px; ${alignEnd}:-60px; width:180px; height:180px; background:linear-gradient(135deg, ${pal.primary} 0%, ${pal.accent} 100%); transform:rotate(45deg); z-index:6; cursor:pointer;`)}></div>

        <!-- Double Gold Diplomatic Frame -->
        <div style="border:4px solid ${pal.primary}; padding:8px; flex:1; display:flex; position:relative; z-index:2; background:rgba(255,255,255,0.96);">
          <div style="border:2px solid #D97706; flex:1; padding:36px 52px; display:flex; flex-direction:column; justify-content:space-between; text-align:center; position:relative;">
            <!-- Organization Header -->
            <div ${layerAttr("cert-org", "En-tête Institution", data, "display:flex; justify-content:space-between; align-items:center;")}>
              <div style="text-align:${alignStart};">
                <div style="font-size:20px; font-weight:900; color:${pal.primary};">${data.organizationName}</div>
                <div style="font-size:10.5px; font-weight:700; color:${pal.textMuted}; text-transform:uppercase; letter-spacing:0.12em;">${data.organizationSub}</div>
              </div>
              <div style="font-size:11px; font-family:monospace; color:${pal.textMuted};">
                N° ${data.referenceNumber}
              </div>
            </div>

            <!-- Main Certificate Title & Recipient -->
            <div ${layerAttr("cert-body", "Corps du Certificat & Lauréat", data, "margin:12px 0;")}>
              <h1 style="font-size:40px; font-weight:900; color:${pal.secondary}; margin:0; letter-spacing:-0.01em; text-transform:uppercase;">
                ${data.certificateTitle}
              </h1>
              <div style="font-size:12px; font-weight:700; color:#D97706; letter-spacing:0.22em; text-transform:uppercase; margin-top:6px;">
                ${data.certificateSubtitle}
              </div>

              <div style="font-size:14px; color:${pal.textMuted}; margin:22px 0 10px; font-style:italic;">
                ${tr.awardedTo}
              </div>

              <div data-tpl-layer="recipient-name" data-tpl-label="Nom du Lauréat" style="font-size:34px; font-weight:800; color:${pal.primary}; border-bottom:2px solid #D97706; display:inline-block; padding:0 36px 8px; margin-bottom:16px; font-family:'Playfair Display', ${font};">
                ${data.recipientAwardName || data.fullName}
              </div>

              <div style="font-size:14px; color:${pal.textMuted}; margin-bottom:6px;">
                ${tr.forCompleting}
              </div>
              <div data-tpl-layer="achievement-program" data-tpl-label="Programme / Formation" style="font-size:20px; font-weight:800; color:${pal.secondary}; margin-bottom:10px;">
                « ${data.achievementProgram} »
              </div>
              <p style="font-size:12.5px; color:${pal.textMuted}; max-width:640px; margin:0 auto; line-height:1.6;">
                ${data.achievementDescription}
              </p>
            </div>

            <!-- Footer: Date + Gold Seal Medal + Director Signature -->
            <div ${layerAttr("cert-footer", "Sceau d'Or & Signatures", data, "display:flex; justify-content:space-between; align-items:flex-end; margin-top:16px; padding-top:12px;")}>
              <div style="text-align:center; min-width:190px;">
                <div style="font-size:13px; font-weight:700; color:${pal.textMain}; border-bottom:1.5px solid #94A3B8; padding-bottom:6px; margin-bottom:6px;">
                  ${data.documentCity}, ${data.documentDate}
                </div>
                <div style="font-size:11px; font-weight:700; color:${pal.textMuted}; text-transform:uppercase;">${tr.dateLabel}</div>
              </div>

              <div style="margin-bottom:-10px;">
                ${renderGoldMedalSealSvg(96)}
              </div>

              <div style="text-align:center; min-width:210px;">
                <svg viewBox="0 0 160 40" width="130" height="32" style="margin:0 auto;">
                  <path d="M12 28 C34 8, 52 34, 76 16 C94 6, 110 26, 148 12" stroke="${pal.secondary}" stroke-width="2.4" fill="none" stroke-linecap="round"/>
                </svg>
                <div style="font-size:13px; font-weight:800; color:${pal.textMain}; border-top:1.5px solid #94A3B8; padding-top:6px;">
                  ${data.signatoryName}
                </div>
                <div style="font-size:11px; font-weight:700; color:${pal.textMuted};">${data.signatoryRole || tr.directorLabel}</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    `.trim(),
    ];
  }

  // ==========================================================================
  // 6. COMMERCIAL INVOICES, QUOTES & BTP ESTIMATES (F_FINANCE / O_REALESTATE)
  // ==========================================================================
  if (template.archetype === "invoice_navy_gold") {
    const subtotal = data.invoiceItems.reduce((acc, item) => acc + (Number(item.qty) || 0) * (Number(item.unitPrice) || 0), 0);
    const taxAmount = Math.round(subtotal * ((Number(data.taxRate) || 0) / 100));
    const grandTotal = subtotal + taxAmount;
    const fmtNum = (n: number) => n.toLocaleString("fr-FR");

    const rowsHtml = data.invoiceItems
      .map(
        (item, idx) => `
        <tr style="border-bottom:1px solid #E2E8F0; background:${idx % 2 === 1 ? "#F8FAFC" : "#FFFFFF"};">
          <td style="padding:12px 14px; font-weight:600; color:${pal.textMain};">${item.description}</td>
          <td style="padding:12px 14px; text-align:center; font-variant-numeric:tabular-nums;">${item.qty}</td>
          <td style="padding:12px 14px; text-align:${alignEnd}; font-variant-numeric:tabular-nums;">${fmtNum(item.unitPrice)} ${data.currency}</td>
          <td style="padding:12px 14px; text-align:${alignEnd}; font-weight:800; color:${pal.secondary}; font-variant-numeric:tabular-nums;">${fmtNum(item.qty * item.unitPrice)} ${data.currency}</td>
        </tr>
      `
      )
      .join("");

    return [
      `
      <div ${dirAttr} style="font-family:${font}; width:100%; height:100%; min-height:${fmt.heightPx}px; flex:1; background:#FFFFFF; color:${pal.textMain}; display:flex; flex-direction:column; justify-content:space-between; box-sizing:border-box; position:relative; text-align:${alignStart};">
        ${cropMarksOverlay}
        ${floatingLayersHtml}

        <!-- Curved Navy & Gold Top Header -->
        <div ${layerAttr("inv-header", "En-tête Facture / Devis", data, `background:linear-gradient(135deg, ${pal.darkBg} 0%, ${pal.primary} 100%); color:#FFFFFF; padding:32px 44px; border-bottom:5px solid #D97706; display:flex; justify-content:space-between; align-items:center;`)}>
          <div>
            <div style="font-size:26px; font-weight:900; letter-spacing:-0.02em;">${template.subcategory.toLowerCase().includes("devis") ? tr.quoteTitle : template.subcategory.toLowerCase().includes("reçu") ? tr.receiptTitle : tr.invoiceTitle}</div>
            <div style="font-size:12.5px; color:#FDE047; font-weight:700; margin-top:4px; font-family:monospace;">N° ${data.referenceNumber} · ${data.documentDate}</div>
          </div>
          <div style="text-align:${alignEnd};">
            <div style="font-size:18px; font-weight:800;">${data.organizationName}</div>
            <div style="font-size:11.5px; color:#E2E8F0; margin-top:2px;">${data.location} · ${data.phone}</div>
            <div style="font-size:11.5px; color:#CBD5E1;">${data.email}</div>
          </div>
        </div>

        <div style="padding:28px 44px; flex:1; display:flex; flex-direction:column;">
          <!-- Issuer & Client Cards -->
          <div ${layerAttr("inv-parties", "Émetteur & Client Facturé", data, "display:grid; grid-template-columns:1fr 1fr; gap:24px; margin-bottom:28px;")}>
            <div style="padding:16px; background:#F8FAFC; border:1px solid #E2E8F0; border-radius:10px;">
              <div style="font-size:10.5px; font-weight:800; text-transform:uppercase; color:${pal.primary}; letter-spacing:0.08em;">${tr.sender}</div>
              <div style="font-size:14px; font-weight:800; margin-top:4px;">${data.organizationName}</div>
              <div style="font-size:12px; color:${pal.textMuted}; margin-top:2px;">${data.organizationSub}</div>
              <div style="font-size:12px; color:${pal.textMuted}; margin-top:4px;">${data.phone} · ${data.email}</div>
            </div>

            <div style="padding:16px; background:${pal.lightBg}; border:1px solid ${pal.primary}33; border-radius:10px;">
              <div style="font-size:10.5px; font-weight:800; text-transform:uppercase; color:${pal.primary}; letter-spacing:0.08em;">${tr.billedTo}</div>
              <div style="font-size:14px; font-weight:800; margin-top:4px;">${data.recipientOrg}</div>
              <div style="font-size:12px; color:${pal.textMuted}; margin-top:2px;">${data.recipientName} (${data.recipientRole})</div>
              <div style="font-size:12px; color:${pal.textMuted}; margin-top:4px;">${data.documentCity}</div>
            </div>
          </div>

          <!-- Items Table -->
          <div ${layerAttr("inv-table", "Tableau des Prestations", data)}>
            <table style="width:100%; border-collapse:collapse; font-size:12.5px; margin-bottom:24px; border:1px solid #E2E8F0; border-radius:8px; overflow:hidden;">
              <thead>
                <tr style="background:${pal.secondary}; color:#FFFFFF; text-align:${alignStart};">
                  <th style="padding:12px 14px;">${tr.descriptionCol}</th>
                  <th style="padding:12px 14px; text-align:center; width:70px;">${tr.qtyCol}</th>
                  <th style="padding:12px 14px; text-align:${alignEnd}; width:140px;">${tr.unitPriceCol}</th>
                  <th style="padding:12px 14px; text-align:${alignEnd}; width:150px;">${tr.totalCol}</th>
                </tr>
              </thead>
              <tbody>
                ${rowsHtml}
              </tbody>
            </table>
          </div>

          <!-- Totals Summary -->
          <div ${layerAttr("inv-totals", "Totaux & Conditions de Règlement", data, "display:flex; justify-content:space-between; align-items:flex-start; gap:28px; margin-top:auto;")}>
            <div style="flex:1; font-size:11.5px; color:${pal.textMuted}; line-height:1.6;">
              <div style="font-weight:800; color:${pal.textMain}; text-transform:uppercase; margin-bottom:4px;">${tr.paymentTermsLabel}</div>
              <p style="margin:0;">${data.paymentTerms}</p>
              <div style="margin-top:18px; font-weight:700; color:${pal.textMain};">${tr.signatureLabel} :</div>
              <div style="font-size:12px; color:${pal.primary}; font-weight:700; margin-top:4px;">${data.signatoryName}</div>
            </div>

            <div style="width:290px; background:#F8FAFC; border:1px solid #E2E8F0; border-radius:10px; padding:16px;">
              <div style="display:flex; justify-content:space-between; font-size:12.5px; margin-bottom:8px;">
                <span style="color:${pal.textMuted};">${tr.subtotalLabel}</span>
                <strong style="font-variant-numeric:tabular-nums;">${fmtNum(subtotal)} ${data.currency}</strong>
              </div>
              <div style="display:flex; justify-content:space-between; font-size:12.5px; margin-bottom:10px; padding-bottom:10px; border-bottom:1px solid #E2E8F0;">
                <span style="color:${pal.textMuted};">${tr.taxLabel} (${data.taxRate}%)</span>
                <strong style="font-variant-numeric:tabular-nums;">${fmtNum(taxAmount)} ${data.currency}</strong>
              </div>
              <div style="display:flex; justify-content:space-between; font-size:15px; font-weight:900; color:#FFFFFF; background:${pal.primary}; padding:10px 12px; border-radius:8px;">
                <span>${tr.grandTotalLabel}</span>
                <span style="font-variant-numeric:tabular-nums;">${fmtNum(grandTotal)} ${data.currency}</span>
              </div>
            </div>
          </div>
        </div>

        <div style="background:${pal.darkBg}; color:#CBD5E1; padding:12px 44px; font-size:11px; display:flex; justify-content:space-between; border-top:3px solid #D97706;">
          <span>${data.organizationName} · ${data.website}</span>
          <span>${data.phone} · ${data.email}</span>
        </div>
      </div>
    `.trim(),
    ];
  }

  // ==========================================================================
  // 7. MULTIPAGE REPORTS & ACADEMIC COVERS (H_REPORTS / J_ACADEMIC / L_CORPORATE)
  // ==========================================================================
  if (template.archetype === "report_multipage_cover") {
    const page1Cover = `
      <div ${dirAttr} style="font-family:${font}; width:100%; height:100%; min-height:${fmt.heightPx}px; flex:1; background:#FFFFFF; color:${pal.textMain}; padding:48px; box-sizing:border-box; position:relative; overflow:hidden; display:flex; flex-direction:column; justify-content:space-between; text-align:${alignStart};">
        ${cropMarksOverlay}
        ${floatingLayersHtml}
        <!-- Artistic Geometric Shapes (Matching 'Rapport d'Activité 2026' in Screenshot 3) -->
        <svg ${layerAttr("decor-corner-top", "Design Cercles Coin Supérieur", data, `position:absolute; top:-30px; ${alignEnd}:-30px; width:310px; height:310px; pointer-events:none; z-index:6;`)} viewBox="0 0 360 360">
          <circle cx="240" cy="80" r="110" fill="${pal.primary}" style="pointer-events:auto; cursor:pointer;"/>
          <circle cx="140" cy="40" r="55" fill="#F59E0B" style="pointer-events:auto; cursor:pointer;"/>
          <circle cx="290" cy="200" r="65" fill="${pal.accent}" style="pointer-events:auto; cursor:pointer;"/>
        </svg>
        <svg ${layerAttr("decor-corner-bottom", "Design Cercles Coin Inférieur", data, `position:absolute; bottom:-20px; ${alignStart}:-20px; width:380px; height:200px; pointer-events:none; z-index:6;`)} viewBox="0 0 400 220">
          <circle cx="80" cy="180" r="110" fill="#EF4444" opacity="0.9" style="pointer-events:auto; cursor:pointer;"/>
          <circle cx="210" cy="190" r="95" fill="#F59E0B" style="pointer-events:auto; cursor:pointer;"/>
          <circle cx="320" cy="170" r="80" fill="${pal.primary}" style="pointer-events:auto; cursor:pointer;"/>
        </svg>

        <div ${layerAttr("rep-org", "Badge Organisation", data, "position:relative; z-index:2;")}>
          <div style="display:inline-block; padding:6px 14px; background:${pal.lightBg}; color:${pal.primary}; font-size:11px; font-weight:800; border-radius:99px; text-transform:uppercase; letter-spacing:0.12em;">
            ${data.organizationName}
          </div>
          <div style="font-size:12px; color:${pal.textMuted}; margin-top:6px; font-weight:600;">${data.organizationSub}</div>
        </div>

        <div ${layerAttr("rep-title", "Titre Principal de Couverture", data, "position:relative; z-index:2; my:auto; max-width:520px; padding:40px 0;")}>
          <div style="font-size:12px; font-weight:800; color:#D97706; text-transform:uppercase; letter-spacing:0.16em; margin-bottom:12px;">
            RÉF. ${data.referenceNumber} · ${data.documentDate}
          </div>
          <h1 style="font-size:48px; font-weight:900; color:${pal.secondary}; line-height:1.08; margin:0 0 18px; letter-spacing:-0.03em;">
            ${data.subjectLine}
          </h1>
          <p style="font-size:16px; color:${pal.textMuted}; line-height:1.6; font-weight:500; margin:0;">
            ${data.tagline}
          </p>
        </div>

        <div ${layerAttr("rep-author", "Auteur & Pied de Couverture", data, "position:relative; z-index:2; background:rgba(255,255,255,0.92); backdrop-filter:blur(6px); padding:18px 24px; border-radius:14px; border:1px solid #E2E8F0; display:flex; justify-content:space-between; align-items:center;")}>
          <div>
            <div style="font-size:10.5px; font-weight:800; text-transform:uppercase; color:${pal.textMuted};">Préparé et présenté par</div>
            <div style="font-size:14px; font-weight:800; color:${pal.textMain};">${data.fullName} — ${data.jobTitle}</div>
          </div>
          <div style="text-align:${alignEnd}; font-size:12px; font-weight:700; color:${pal.primary};">
            ${tr.pageLabel} 1 / 2
          </div>
        </div>
      </div>
    `.trim();

    const page2Body = `
      <div ${dirAttr} style="font-family:${font}; width:100%; height:100%; min-height:${fmt.heightPx}px; flex:1; background:#FFFFFF; color:${pal.textMain}; padding:44px 48px; box-sizing:border-box; position:relative; display:flex; flex-direction:column; justify-content:space-between; text-align:${alignStart};">
        ${cropMarksOverlay}
        <div>
          <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:2px solid ${pal.primary}; padding-bottom:14px; margin-bottom:26px;">
            <span style="font-size:13px; font-weight:800; color:${pal.primary};">${data.subjectLine}</span>
            <span style="font-size:11.5px; color:${pal.textMuted};">${data.organizationName} · ${tr.pageLabel} 2 / 2</span>
          </div>

          <div ${layerAttr("rep-summary", "Synthèse Exécutive", data)}>
            <h2 style="font-size:20px; font-weight:800; color:${pal.secondary}; margin:0 0 14px;">1. ${tr.executiveSummary}</h2>
            <div style="font-size:13px; line-height:1.75; color:#334155; display:flex; flex-direction:column; gap:12px; margin-bottom:26px;">
              ${data.bodyParagraphs.map((p) => `<p style="margin:0;">${p}</p>`).join("")}
            </div>
          </div>

          <div ${layerAttr("rep-kpis", "Indicateurs Clés de Performance", data)}>
            <h2 style="font-size:20px; font-weight:800; color:${pal.secondary}; margin:0 0 14px;">2. ${tr.keyObjectives}</h2>
            <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:16px; margin-bottom:28px;">
              <div style="padding:16px; background:${pal.lightBg}; border-radius:12px; border:1px solid ${pal.primary}22;">
                <div style="font-size:24px; font-weight:900; color:${pal.primary}; font-variant-numeric:tabular-nums;">+42 %</div>
                <div style="font-size:12px; font-weight:700; color:${pal.textMain}; margin-top:4px;">Croissance & Productivité</div>
              </div>
              <div style="padding:16px; background:${pal.lightBg}; border-radius:12px; border:1px solid ${pal.primary}22;">
                <div style="font-size:24px; font-weight:900; color:${pal.primary}; font-variant-numeric:tabular-nums;">98,4 %</div>
                <div style="font-size:12px; font-weight:700; color:${pal.textMain}; margin-top:4px;">Taux de Conformité Qualité</div>
              </div>
              <div style="padding:16px; background:${pal.lightBg}; border-radius:12px; border:1px solid ${pal.primary}22;">
                <div style="font-size:24px; font-weight:900; color:${pal.primary}; font-variant-numeric:tabular-nums;">100 %</div>
                <div style="font-size:12px; font-weight:700; color:${pal.textMain}; margin-top:4px;">Objectifs Stratégiques Atteints</div>
              </div>
            </div>
          </div>
        </div>

        <div style="border-top:1px solid #E2E8F0; padding-top:16px; display:flex; justify-content:space-between; font-size:11.5px; color:${pal.textMuted};">
          <span>Approuvé par : <strong>${data.signatoryName}</strong> (${data.signatoryRole})</span>
          <span>${data.documentCity}, ${data.documentDate}</span>
        </div>
      </div>
    `.trim();

    return [page1Cover, page2Body];
  }

  // ==========================================================================
  // 8. MULTIPAGE LEGAL & HR CONTRACTS (I_LEGAL / G_HR — 2 PAGES)
  // ==========================================================================
  if (template.archetype === "contract_multipage_legal") {
    const page1Contract = `
      <div ${dirAttr} style="font-family:${font}; width:100%; height:100%; min-height:${fmt.heightPx}px; flex:1; background:#FFFFFF; color:${pal.textMain}; padding:44px 48px; box-sizing:border-box; position:relative; display:flex; flex-direction:column; justify-content:space-between; text-align:${alignStart};">
        ${cropMarksOverlay}
        ${floatingLayersHtml}
        <div>
          ${disclaimerBanner}
          <div ${layerAttr("leg-header", "Titre du Contrat", data, `text-align:center; border-bottom:3px double ${pal.primary}; padding-bottom:18px; margin-bottom:24px;`)}>
            <div style="font-size:11px; font-weight:800; color:${pal.primary}; letter-spacing:0.15em; text-transform:uppercase;">${data.organizationName} · Réf. ${data.referenceNumber}</div>
            <h1 style="font-size:24px; font-weight:900; color:${pal.secondary}; margin:8px 0 0;">${data.subjectLine}</h1>
          </div>

          <div ${layerAttr("leg-parties", "Identification des Parties", data, "padding:16px 20px; background:#F8FAFC; border:1px solid #E2E8F0; border-radius:10px; margin-bottom:22px; font-size:12.5px; line-height:1.7;")}>
            <div><strong>ENTRE LES SOUSSIGNÉS :</strong></div>
            <div style="margin-top:6px;">1. <strong>${data.organizationName}</strong>, représentée par <strong>${data.signatoryName}</strong> (${data.signatoryRole}), sise à ${data.location}, ci-après dénommée <em>« La Première Partie »</em> ;</div>
            <div style="margin-top:6px;">2. <strong>${data.recipientOrg}</strong>, représentée par <strong>${data.recipientName}</strong> (${data.recipientRole}), ci-après dénommée <em>« La Seconde Partie »</em>.</div>
          </div>

          <div ${layerAttr("leg-articles-1", "Articles 1 & 2", data)}>
            <h2 style="font-size:15px; font-weight:800; color:${pal.primary}; margin:0 0 8px;">${tr.article1Title}</h2>
            <p style="font-size:12.5px; line-height:1.75; color:#334155; text-align:justify; margin:0 0 18px;">
              ${data.bodyParagraphs[0] || ""}
            </p>

            <h2 style="font-size:15px; font-weight:800; color:${pal.primary}; margin:0 0 8px;">${tr.article2Title}</h2>
            <p style="font-size:12.5px; line-height:1.75; color:#334155; text-align:justify; margin:0;">
              ${data.bodyParagraphs[1] || ""}
            </p>
          </div>
        </div>

        <div style="border-top:1px solid #E2E8F0; padding-top:12px; display:flex; justify-content:space-between; font-size:11px; color:${pal.textMuted};">
          <span>Paraphes des parties : ________ / ________</span>
          <span>${tr.pageLabel} 1 / 2</span>
        </div>
      </div>
    `.trim();

    const page2Contract = `
      <div ${dirAttr} style="font-family:${font}; width:100%; height:100%; min-height:${fmt.heightPx}px; flex:1; background:#FFFFFF; color:${pal.textMain}; padding:44px 48px; box-sizing:border-box; position:relative; display:flex; flex-direction:column; justify-content:space-between; text-align:${alignStart};">
        ${cropMarksOverlay}
        <div>
          <div style="display:flex; justify-content:space-between; border-bottom:1px solid #E2E8F0; padding-bottom:10px; margin-bottom:22px; font-size:11.5px; color:${pal.textMuted};">
            <span>${data.subjectLine}</span>
            <span>Réf. ${data.referenceNumber} · ${tr.pageLabel} 2 / 2</span>
          </div>

          <div ${layerAttr("leg-articles-2", "Article 3 & Règlement", data)}>
            <h2 style="font-size:15px; font-weight:800; color:${pal.primary}; margin:0 0 8px;">${tr.article3Title}</h2>
            <p style="font-size:12.5px; line-height:1.75; color:#334155; text-align:justify; margin:0 0 18px;">
              ${data.bodyParagraphs[2] || ""}
            </p>
            <p style="font-size:12.5px; line-height:1.75; color:#334155; text-align:justify; margin:0 0 28px;">
              Modalités financières et de règlement : ${data.paymentTerms}
            </p>
          </div>

          <div style="font-size:12.5px; font-weight:700; margin-bottom:24px;">
            Fait en deux (2) exemplaires originaux à ${data.documentCity}, le ${data.documentDate}.
          </div>

          <div ${layerAttr("leg-signatures", "Blocs Signatures des Parties", data, "display:grid; grid-template-columns:1fr 1fr; gap:28px; margin-top:20px;")}>
            <div style="border:1px solid #CBD5E1; border-radius:10px; padding:18px; min-height:140px;">
              <div style="font-size:11px; font-weight:800; color:${pal.primary}; text-transform:uppercase;">Pour ${data.organizationName}</div>
              <div style="font-size:13px; font-weight:800; margin-top:4px;">${data.signatoryName}</div>
              <div style="font-size:11px; color:${pal.textMuted};">Mention « Lu et approuvé » & Signature :</div>
            </div>
            <div style="border:1px solid #CBD5E1; border-radius:10px; padding:18px; min-height:140px;">
              <div style="font-size:11px; font-weight:800; color:${pal.primary}; text-transform:uppercase;">Pour ${data.recipientOrg}</div>
              <div style="font-size:13px; font-weight:800; margin-top:4px;">${data.recipientName}</div>
              <div style="font-size:11px; color:${pal.textMuted};">Mention « Lu et approuvé » & Signature :</div>
            </div>
          </div>
        </div>

        <div style="border-top:1px solid #E2E8F0; padding-top:12px; display:flex; justify-content:space-between; font-size:11px; color:${pal.textMuted};">
          <span>${data.organizationName}</span>
          <span>${tr.pageLabel} 2 / 2</span>
        </div>
      </div>
    `.trim();

    return [page1Contract, page2Contract];
  }

  // ==========================================================================
  // 9. YOUTUBE BANNER (2560 x 1440 px) — WITH SAFE ZONE & CHANNEL BRANDING
  // ==========================================================================
  if (template.archetype === "visual_youtube_banner") {
    return [
      `
      <div ${dirAttr} style="font-family:${font}; width:100%; height:100%; min-height:${fmt.heightPx}px; flex:1; background:radial-gradient(circle at 20% 20%, ${pal.primary} 0%, ${pal.secondary} 52%, ${pal.darkBg} 100%); color:#FFFFFF; padding:60px 80px; box-sizing:border-box; position:relative; overflow:hidden; display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center;">
        ${cropMarksOverlay}
        ${floatingLayersHtml}
        <!-- Futuristic glowing rings -->
        <div style="position:absolute; top:-160px; left:-120px; width:520px; height:520px; border-radius:999px; border:40px solid rgba(255,255,255,0.06); pointer-events:none;"></div>
        <div style="position:absolute; bottom:-180px; right:-100px; width:580px; height:580px; border-radius:999px; border:50px solid ${pal.accent}22; pointer-events:none;"></div>

        <!-- Central Safe Zone Card (Visible across TV, Desktop & Mobile) -->
        <div ${layerAttr("yt-safe-zone", "Zone Centrale Multi-Écrans YouTube", data, "width:88%; max-width:1540px; background:rgba(15,23,42,0.58); backdrop-filter:blur(12px); border:2px solid rgba(255,255,255,0.22); border-radius:36px; padding:54px 68px; display:flex; align-items:center; justify-content:space-between; gap:44px; box-shadow:0 28px 70px rgba(0,0,0,0.45); z-index:2;")}>
          <div ${layerAttr("yt-profile", "Avatar & Nom de Chaîne", data, "display:flex; align-items:center; gap:32px; text-align:left;")}>
            ${
              data.showPhoto
                ? `<img src="${data.photoUrl}" alt="${data.fullName}" style="width:168px; height:168px; border-radius:999px; border:6px solid ${pal.accent}; object-fit:cover; box-shadow:0 14px 36px rgba(0,0,0,0.4);" />`
                : ""
            }
            <div>
              <div style="display:inline-block; background:${pal.accent}; color:#0F172A; font-size:16px; font-weight:900; padding:6px 18px; border-radius:999px; text-transform:uppercase; letter-spacing:0.14em; margin-bottom:12px;">
                📺 ${data.organizationName}
              </div>
              <h1 style="font-size:64px; font-weight:900; margin:0; line-height:1.05; letter-spacing:-0.03em; color:#FFFFFF;">
                ${data.fullName}
              </h1>
              <div style="font-size:24px; font-weight:700; color:#FDE047; margin-top:8px;">
                ${data.jobTitle}
              </div>
            </div>
          </div>

          <div ${layerAttr("yt-cta", "Slogan & Bouton S'abonner", data, `text-align:${alignEnd}; max-width:640px;`)}>
            <div style="font-size:30px; font-weight:900; color:#FFFFFF; line-height:1.25; text-transform:uppercase;">
              ${data.subjectLine}
            </div>
            <p style="font-size:20px; color:#E2E8F0; margin:12px 0 24px; line-height:1.45;">
              ${data.tagline}
            </p>
            <div style="display:inline-flex; align-items:center; gap:12px; background:#EF4444; color:#FFFFFF; font-size:22px; font-weight:900; padding:16px 36px; border-radius:999px; box-shadow:0 12px 30px rgba(239,68,68,0.45); letter-spacing:0.06em;">
              ▶ S'ABONNER · ${data.website}
            </div>
          </div>
        </div>
      </div>
    `.trim(),
    ];
  }

  // ==========================================================================
  // 10. VERTICAL STORY / TIKTOK / SHORT / REEL (1080 x 1920 px — 9:16)
  // ==========================================================================
  if (template.archetype === "visual_story_reel") {
    const platformLabel =
      template.subcategory === "TikTok"
        ? "🎵 TIKTOK LIVE & CRÉATEUR"
        : template.subcategory === "Short"
          ? "⚡ YOUTUBE SHORT & REEL"
          : "✨ STORY OFFICIELLE";

    return [
      `
      <div ${dirAttr} style="font-family:${font}; width:100%; height:100%; min-height:${fmt.heightPx}px; flex:1; background:linear-gradient(165deg, ${pal.darkBg} 0%, ${pal.secondary} 48%, ${pal.primary} 100%); color:#FFFFFF; padding:72px 64px; box-sizing:border-box; position:relative; overflow:hidden; display:flex; flex-direction:column; justify-content:space-between; text-align:center;">
        ${cropMarksOverlay}
        ${floatingLayersHtml}
        <!-- Dynamic Neon Mesh Accents -->
        <div style="position:absolute; top:-120px; right:-120px; width:460px; height:460px; border-radius:999px; background:${pal.accent}; opacity:0.22; filter:blur(50px); pointer-events:none;"></div>
        <div style="position:absolute; bottom:-120px; left:-120px; width:460px; height:460px; border-radius:999px; background:${pal.primary}; opacity:0.28; filter:blur(60px); pointer-events:none;"></div>

        <!-- Top Story Bar & Brand Pill -->
        <div ${layerAttr("story-top", "En-tête Story / TikTok / Short", data, "position:relative; z-index:2; display:flex; flex-direction:column; align-items:center; gap:18px;")}>
          <div style="width:100%; display:flex; gap:8px;">
            <div style="flex:1; height:6px; border-radius:99px; background:#FFFFFF;"></div>
            <div style="flex:1; height:6px; border-radius:99px; background:rgba(255,255,255,0.35);"></div>
            <div style="flex:1; height:6px; border-radius:99px; background:rgba(255,255,255,0.35);"></div>
          </div>
          <div style="display:inline-flex; align-items:center; gap:10px; background:rgba(255,255,255,0.14); backdrop-filter:blur(8px); border:1px solid rgba(255,255,255,0.28); padding:10px 26px; border-radius:999px; font-size:18px; font-weight:800; letter-spacing:0.12em; text-transform:uppercase;">
            ${platformLabel} · ${data.organizationName}
          </div>
        </div>

        <!-- Center Visual Portrait & Impact Headline -->
        <div ${layerAttr("story-center", "Visuel Central & Titre", data, "position:relative; z-index:2; my:auto; display:flex; flex-direction:column; align-items:center; gap:28px;")}>
          ${
            data.showPhoto
              ? `
            <div style="width:270px; height:270px; border-radius:999px; padding:8px; background:linear-gradient(135deg, #FDE047 0%, ${pal.accent} 50%, #EC4899 100%); box-shadow:0 24px 60px rgba(0,0,0,0.45);">
              <img src="${data.photoUrl}" alt="${data.fullName}" style="width:100%; height:100%; border-radius:999px; object-fit:cover; border:5px solid ${pal.darkBg}; display:block;" />
            </div>
          `
              : ""
          }
          <div style="background:rgba(15,23,42,0.55); border:1px solid rgba(255,255,255,0.2); border-radius:32px; padding:38px 42px; backdrop-filter:blur(10px); max-width:920px;">
            <div style="font-size:20px; font-weight:800; color:#FDE047; letter-spacing:0.16em; text-transform:uppercase; margin-bottom:14px;">
              ${data.documentDate} · ${data.documentCity}
            </div>
            <h1 style="font-size:56px; font-weight:900; line-height:1.1; margin:0 0 20px; letter-spacing:-0.02em; color:#FFFFFF; text-transform:uppercase;">
              ${data.subjectLine}
            </h1>
            <p style="font-size:24px; color:#E2E8F0; line-height:1.5; margin:0; font-weight:600;">
              ${data.tagline}
            </p>
          </div>
        </div>

        <!-- Bottom CTA Swipe / Link Sticker -->
        <div ${layerAttr("story-cta", "Bouton d'Action & Contact", data, "position:relative; z-index:2; display:flex; flex-direction:column; align-items:center; gap:16px;")}>
          <div style="background:#FFFFFF; color:${pal.secondary}; font-size:24px; font-weight:900; padding:22px 48px; border-radius:999px; box-shadow:0 18px 40px rgba(0,0,0,0.35); text-transform:uppercase; letter-spacing:0.08em;">
            🔗 ${data.website} · ${data.phone}
          </div>
          <div style="font-size:18px; color:rgba(255,255,255,0.85); font-weight:700;">
            @${data.organizationName.toLowerCase().replace(/\s+/g, "")} · ${data.fullName}
          </div>
        </div>
      </div>
    `.trim(),
    ];
  }

  // ==========================================================================
  // 11. SOCIAL SQUARE POST — INSTAGRAM / FACEBOOK / LINKEDIN (1080 x 1080 px)
  // ==========================================================================
  if (template.archetype === "visual_social_square") {
    return [
      `
      <div ${dirAttr} style="font-family:${font}; width:100%; height:100%; min-height:${fmt.heightPx}px; flex:1; background:linear-gradient(145deg, ${pal.secondary} 0%, ${pal.primary} 100%); color:#FFFFFF; padding:56px; box-sizing:border-box; position:relative; overflow:hidden; display:flex; flex-direction:column; justify-content:space-between;">
        ${cropMarksOverlay}
        ${floatingLayersHtml}
        <div style="position:absolute; top:-80px; right:-80px; width:320px; height:320px; border-radius:999px; background:${pal.accent}; opacity:0.22; pointer-events:none;"></div>

        <div ${layerAttr("sq-header", "En-tête Marque", data, "display:flex; justify-content:space-between; align-items:center; position:relative; z-index:2;")}>
          <div style="display:flex; align-items:center; gap:14px;">
            <div style="width:48px; height:48px; border-radius:14px; background:#FFFFFF; color:${pal.primary}; display:flex; align-items:center; justify-content:center; font-size:24px; font-weight:900;">S</div>
            <div>
              <div style="font-size:22px; font-weight:900;">${data.organizationName}</div>
              <div style="font-size:12px; color:#E2E8F0; text-transform:uppercase; letter-spacing:0.12em;">${data.organizationSub}</div>
            </div>
          </div>
          <span style="background:rgba(255,255,255,0.18); padding:8px 18px; border-radius:999px; font-size:13px; font-weight:800;">${data.documentDate}</span>
        </div>

        <div ${layerAttr("sq-body", "Titre Principal & Visuel", data, "background:#FFFFFF; color:#0F172A; border-radius:32px; padding:44px; box-shadow:0 24px 60px rgba(0,0,0,0.28); position:relative; z-index:2; display:flex; align-items:center; gap:32px; my:auto;")}>
          <div style="flex:1;">
            <div style="display:inline-block; background:${pal.lightBg}; color:${pal.primary}; font-size:13px; font-weight:900; padding:6px 14px; border-radius:8px; text-transform:uppercase; letter-spacing:0.1em; margin-bottom:14px;">
              ★ ANNONCE OFFICIELLE
            </div>
            <h1 style="font-size:40px; font-weight:900; color:${pal.secondary}; line-height:1.12; margin:0 0 16px; letter-spacing:-0.02em;">
              ${data.subjectLine}
            </h1>
            <p style="font-size:18px; color:#475569; line-height:1.55; margin:0; font-weight:600;">
              ${data.tagline}
            </p>
          </div>
          ${
            data.showPhoto
              ? `<img src="${data.photoUrl}" alt="${data.fullName}" style="width:190px; height:190px; border-radius:26px; object-fit:cover; border:4px solid ${pal.primary}; flex-shrink:0;" />`
              : ""
          }
        </div>

        <div ${layerAttr("sq-footer", "Pied de Post & Appel à l'action", data, "display:flex; justify-content:space-between; align-items:center; position:relative; z-index:2; font-size:16px; font-weight:800;")}>
          <div>📞 ${data.phone} · 🌐 ${data.website}</div>
          <div style="background:#FDE047; color:#0F172A; padding:12px 26px; border-radius:999px; font-weight:900;">
            En savoir plus →
          </div>
        </div>
      </div>
    `.trim(),
    ];
  }

  // ==========================================================================
  // 12. WIDE BANNERS — LINKEDIN / WEB HERO / PROMO SOLDES
  // ==========================================================================
  if (template.archetype === "visual_wide_banner") {
    return [
      `
      <div ${dirAttr} style="font-family:${font}; width:100%; height:100%; min-height:${fmt.heightPx}px; flex:1; background:linear-gradient(125deg, ${pal.darkBg} 0%, ${pal.secondary} 55%, ${pal.primary} 100%); color:#FFFFFF; padding:38px 56px; box-sizing:border-box; position:relative; overflow:hidden; display:flex; align-items:center; justify-content:space-between; gap:36px;">
        ${cropMarksOverlay}
        ${floatingLayersHtml}
        <div style="position:absolute; right:-60px; top:-60px; width:280px; height:280px; border-radius:999px; border:28px solid rgba(255,255,255,0.08); pointer-events:none;"></div>

        <div ${layerAttr("banner-content", "Texte Principal Bannière", data, "flex:1; position:relative; z-index:2;")}>
          <div style="display:inline-block; background:${pal.accent}; color:#0F172A; font-size:12px; font-weight:900; padding:5px 14px; border-radius:999px; text-transform:uppercase; letter-spacing:0.14em; margin-bottom:12px;">
            ${data.organizationName} · ${data.organizationSub}
          </div>
          <h1 style="font-size:36px; font-weight:900; margin:0 0 10px; line-height:1.12; letter-spacing:-0.02em; color:#FFFFFF;">
            ${data.subjectLine}
          </h1>
          <p style="font-size:16px; color:#E2E8F0; margin:0; max-width:680px; line-height:1.5;">
            ${data.tagline}
          </p>
        </div>

        <div ${layerAttr("banner-cta", "Portrait & Contact Bannière", data, "display:flex; align-items:center; gap:22px; position:relative; z-index:2; background:rgba(255,255,255,0.1); backdrop-filter:blur(8px); padding:18px 26px; border-radius:22px; border:1px solid rgba(255,255,255,0.2);")}>
          ${
            data.showPhoto
              ? `<img src="${data.photoUrl}" alt="${data.fullName}" style="width:88px; height:88px; border-radius:999px; border:3px solid #FDE047; object-fit:cover;" />`
              : ""
          }
          <div>
            <div style="font-size:18px; font-weight:900; color:#FFFFFF;">${data.fullName}</div>
            <div style="font-size:13px; color:#FDE047; font-weight:700;">${data.jobTitle}</div>
            <div style="font-size:12px; color:#E2E8F0; margin-top:6px;">🌐 ${data.website} · 📞 ${data.phone}</div>
          </div>
        </div>
      </div>
    `.trim(),
    ];
  }

  // ==========================================================================
  // 13. EVENT FLYER & PROMO POSTER (flyer_event_promo)
  // ==========================================================================
  if (template.archetype === "flyer_event_promo") {
    return [
      `
      <div ${dirAttr} style="font-family:${font}; width:100%; height:100%; min-height:${fmt.heightPx}px; flex:1; background:#FFFFFF; color:${pal.textMain}; box-sizing:border-box; position:relative; overflow:hidden; display:flex; flex-direction:column; justify-content:space-between;">
        ${cropMarksOverlay}
        ${floatingLayersHtml}
        <div ${layerAttr("flyer-hero", "Bannière Héro Affiche", data, `background:linear-gradient(145deg, ${pal.darkBg} 0%, ${pal.secondary} 50%, ${pal.primary} 100%); color:#FFFFFF; padding:48px 44px 56px; border-bottom-left-radius:48px; border-bottom-right-radius:48px; position:relative; text-align:center;`)}>
          <div style="display:inline-block; background:#FDE047; color:#0F172A; font-size:12px; font-weight:900; padding:6px 18px; border-radius:999px; letter-spacing:0.15em; text-transform:uppercase; margin-bottom:16px;">
            ${data.organizationName} PRÉSENTE
          </div>
          <h1 style="font-size:40px; font-weight:900; margin:0 0 14px; line-height:1.1; letter-spacing:-0.02em; text-transform:uppercase;">
            ${data.subjectLine}
          </h1>
          <p style="font-size:16px; color:#E2E8F0; max-width:540px; margin:0 auto; line-height:1.55;">
            ${data.tagline}
          </p>
        </div>

        <div ${layerAttr("flyer-body", "Détails & Points Clés", data, "padding:36px 44px; flex:1; display:flex; flex-direction:column; justify-content:center; gap:20px;")}>
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:18px;">
            <div style="background:${pal.lightBg}; padding:18px 20px; border-radius:16px; border-left:4px solid ${pal.primary};">
              <div style="font-size:11px; font-weight:800; color:${pal.primary}; text-transform:uppercase;">📅 DATE & LIEU</div>
              <div style="font-size:15px; font-weight:900; color:${pal.secondary}; margin-top:4px;">${data.documentDate}</div>
              <div style="font-size:13px; color:${pal.textMuted};">${data.documentCity} · ${data.location}</div>
            </div>
            <div style="background:${pal.lightBg}; padding:18px 20px; border-radius:16px; border-left:4px solid ${pal.accent};">
              <div style="font-size:11px; font-weight:800; color:${pal.primary}; text-transform:uppercase;">🎙️ INTERVENANT / HÔTE</div>
              <div style="font-size:15px; font-weight:900; color:${pal.secondary}; margin-top:4px;">${data.fullName}</div>
              <div style="font-size:13px; color:${pal.textMuted};">${data.jobTitle}</div>
            </div>
          </div>

          <div style="font-size:13.5px; line-height:1.7; color:#334155; background:#F8FAFC; padding:20px 24px; border-radius:16px; border:1px solid #E2E8F0;">
            ${data.bodyParagraphs.map((p) => `<p style="margin:0 0 8px;">${p}</p>`).join("")}
          </div>
        </div>

        <div ${layerAttr("flyer-footer", "Pied d'Affiche & Réservation", data, `background:${pal.secondary}; color:#FFFFFF; padding:22px 44px; display:flex; justify-content:space-between; align-items:center;`)}>
          <div>
            <div style="font-size:11px; color:#FDE047; font-weight:800; text-transform:uppercase;">INFOS & RÉSERVATIONS</div>
            <div style="font-size:15px; font-weight:900;">📞 ${data.phone} · ✉️ ${data.email}</div>
          </div>
          <div style="background:${pal.primary}; color:#FFFFFF; padding:10px 22px; border-radius:999px; font-size:13px; font-weight:900;">
            ${data.website}
          </div>
        </div>
      </div>
    `.trim(),
    ];
  }

  // ==========================================================================
  // 14. DEFAULT ADMINISTRATIVE / MENU / PLANNER ARCHETYPES
  // ==========================================================================
  return [
    `
    <div ${dirAttr} style="font-family:${font}; width:100%; height:100%; min-height:${fmt.heightPx}px; flex:1; background:#FFFFFF; color:${pal.textMain}; padding:40px 44px; box-sizing:border-box; position:relative; display:flex; flex-direction:column; justify-content:space-between; text-align:${alignStart};">
      ${cropMarksOverlay}
      ${floatingLayersHtml}
      <div>
        ${disclaimerBanner}
        <div ${layerAttr("doc-header", "En-tête du Document", data, `background:linear-gradient(135deg, ${pal.secondary} 0%, ${pal.primary} 100%); color:#FFFFFF; padding:24px 28px; border-radius:14px; margin-bottom:24px; display:flex; justify-content:space-between; align-items:center;`)}>
          <div>
            <div style="font-size:11px; font-weight:800; text-transform:uppercase; letter-spacing:0.14em; opacity:0.85;">${data.organizationName}</div>
            <h1 style="font-size:24px; font-weight:900; margin:6px 0 0;">${data.subjectLine}</h1>
          </div>
          <div style="text-align:${alignEnd}; font-size:11.5px;">
            <div><strong>${tr.reference} :</strong> ${data.referenceNumber}</div>
            <div>${data.documentCity}, ${data.documentDate}</div>
          </div>
        </div>

        <div ${layerAttr("doc-parties", "Expéditeur & Destinataire", data, "display:grid; grid-template-columns:1fr 1fr; gap:16px; margin-bottom:22px; font-size:12px;")}>
          <div style="padding:12px 16px; background:${pal.lightBg}; border-radius:8px;">
            <strong>${tr.sender} :</strong> ${data.fullName} (${data.jobTitle})
          </div>
          <div style="padding:12px 16px; background:#F8FAFC; border:1px solid #E2E8F0; border-radius:8px;">
            <strong>${tr.recipient} :</strong> ${data.recipientName} — ${data.recipientOrg}
          </div>
        </div>

        <div ${layerAttr("doc-body", "Corps du Document", data, "font-size:13px; line-height:1.75; color:#334155; display:flex; flex-direction:column; gap:14px;")}>
          ${data.bodyParagraphs.map((p) => `<p style="margin:0;">${p}</p>`).join("")}
        </div>
      </div>

      <div ${layerAttr("doc-footer", "Pied de Page & Signature", data, `border-top:2px solid ${pal.primary}; padding-top:16px; display:flex; justify-content:space-between; align-items:center; font-size:12px;`)}>
        <div>
          <strong>${data.signatoryName}</strong> · <span style="color:${pal.textMuted};">${data.signatoryRole}</span>
        </div>
        <div style="color:${pal.textMuted};">${data.phone} · ${data.email}</div>
      </div>
    </div>
  `.trim(),
  ];
}

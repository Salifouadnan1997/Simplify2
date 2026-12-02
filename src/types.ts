export interface PageMediaItem {
  id: string;
  type: 'image' | 'video' | 'audio';
  pageIndex: number;
  src: string;
  name: string;
  x?: number;
  y?: number;
  align?: 'top' | 'center' | 'bottom' | 'left' | 'center-h' | 'right';
  width?: number;
  height?: number;
  keepAspectRatio?: boolean;
  borderWidth?: number;
  borderColor?: string;
  borderRadius?: number;
  shadow?: boolean;
  opacity?: number;
  autoplay?: boolean;
  loop?: boolean;
  muted?: boolean;
  controls?: boolean;
}

export interface DocumentStyleSettings {
  font: "Inter" | "Playfair Display" | "Space Grotesk" | "JetBrains Mono" | "Montserrat" | "Lora" | "Caveat" | "Dancing Script" | "Pacifico" | "Great Vibes" | "Sacramento" | "Satisfy" | "Alex Brush" | "Allura" | "Marck Script" | "Reenie Beanie" | "Kaushan Script" | "Yellowtail" | "Parisienne" | "Cinzel" | "Impact" | string;
  fontSize: string;
  lineSpacing: "tight" | "normal" | "relaxed";
  margins: "narrow" | "standard" | "wide";
  themeId: string;
  marginLeft?: number; // in px
  marginRight?: number; // in px
  marginTop?: number; // in px
  marginBottom?: number; // in px
  charsPerPage?: number;
  
  // Visual Editor Properties
  isVisualMode?: boolean;
  visualWidth?: number;
  visualHeight?: number;
  visualFormat?: string;
  visualBackgroundColor?: string;
  visualBackgroundImage?: string;

  // Canva extended text personalization properties
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  uppercase?: boolean;
  alignment?: "left" | "center" | "right" | "justify";
  textColor?: string;
  textOpacity?: number; // 0 to 100
  letterSpacing?: "tight" | "normal" | "wide";
  textStyle?: "normal" | "h1" | "h2" | "h3" | "quote";
  animation?: "none" | "fade" | "slide-up" | "typewriter" | "bounce";
  layerPosition?: "front" | "back";
  xOffset?: number; // in px
  yOffset?: number; // in px
}

export interface DocumentSignature {
  id: string;
  image: string; // Base64 transparency image
  name: string;
  x: number; // Percent position or px relative to canvas
  y: number;
  width: number;
  height: number;
  pageIndex: number;
  rotation?: number; // Rotation in degrees
  ownerName?: string;
  ownerNameFontSize?: number;
  ownerNameFontWeight?: string | number;
}

export interface DocumentLink {
  type?: "internal" | "external";
  linkType?: "internal" | "external";
  url?: string; // For external links (https://, mailto:, tel:)
  targetPageIndex?: number; // 0-based target page index
  targetPageId?: string; // Stable page ID that survives page reordering
  targetX?: number; // 0-100% horizontal target position on page
  targetY?: number; // 0-100% vertical target position on page
  targetZoom?: number | null; // Optional PDF zoom factor
  targetElementId?: string; // Optional target element/section ID on destination page
  label?: string; // Human-readable description (e.g., "Chapitre 2 — Page 4")
}

export interface DocumentBookmark {
  id: string;
  title: string;
  pageIndex: number; // 0-based page index
  pageId?: string; // Stable page ID
  targetPageId?: string; // Stable page ID
  targetY?: number; // 0-100% vertical position on page
  targetX?: number; // 0-100% horizontal position on page
  targetElementId?: string;
  level?: number;
  children?: DocumentBookmark[];
  isExpanded?: boolean;
}

export interface PdfTextRun {
  text: string;
  fontFamily?: string;
  originalFontName?: string;
  fontSize?: number;
  fontWeight?: "normal" | "bold" | string;
  fontStyle?: "normal" | "italic" | string;
  textDecoration?: "none" | "underline" | string;
  color?: string;
  letterSpacing?: number;
}

export interface DocumentElement {
  id: string;
  type: "text" | "shape" | "image" | "table";
  content: string; // for text or image url or svg path or stringified table JSON
  pageIndex: number;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation?: number;
  fontFamily?: string;
  fontSize?: number;
  fontWeight?: string;
  fontStyle?: string;
  textDecoration?: string;
  color?: string;
  textAlign?: string;
  zIndex?: number;
  aspectRatio?: number;
  lockAspectRatio?: boolean;
  crop?: { x: number; y: number; width: number; height: number };
  fit?: "fill" | "contain" | "cover" | "none";
  originalWidth?: number;
  originalHeight?: number;
  scaleX?: number;
  letterSpacing?: number;
  lineHeight?: number;
  isLocked?: boolean;
  pathPoints?: {x: number, y: number}[];
  pathSmooth?: boolean;
  isVisible?: boolean;
  // Specific table options can be embedded in content JSON or as optional properties
  tableTheme?: string; 
  backgroundColor?: string;
  borderColor?: string;
  borderWidth?: number;
  borderRadius?: number;
  borderRadiusTopLeft?: number;
  borderRadiusTopRight?: number;
  borderRadiusBottomRight?: number;
  borderRadiusBottomLeft?: number;
  borderRadiusLinked?: boolean;
  opacity?: number;
  link?: string;
  linkData?: DocumentLink;
  isLinkHotspot?: boolean;
  isTocEntry?: boolean;
  headingLevel?: 1 | 2 | 3;
  textEffect?: "none" | "shadow" | "lift" | "hollow" | "neon" | "echo";
  textContent?: string;
  originalText?: string;
  isImportedPdfElement?: boolean;
  groupId?: string;
  // Rich text segments preserving intra-line and intra-paragraph styles
  textRuns?: PdfTextRun[];
  // PDF Engine Prototype & Source Mapping properties
  sourceType?: "pdf_native" | "pdf_ocr" | "pdf_image" | "pdf_table" | "pdf_form" | "user_added";
  sourceObjectId?: string;
  originalBox?: { x: number; y: number; width: number; height: number };
  nativePatchDataUrl?: string;
  isModified?: boolean;
  erasedFromBackground?: boolean;
  originalFontName?: string;
  fontSubstituted?: boolean;
  columnId?: number;
  flipX?: boolean;
  flipY?: boolean;
  parentFrameBox?: { x: number; y: number; width: number; height: number };
  elementKind?: "text" | "image" | "frame" | "decorative_band" | "border";
}

export type PdfDocumentCategory =
  | "TYPE_A_NATIVE"
  | "TYPE_B_SCANNED"
  | "TYPE_C_HYBRID"
  | "TYPE_D_COMPLEX_LAYOUT"
  | "TYPE_E_FORMS_ANNOTATIONS";

export type PdfModificationStrategy =
  | "DIRECT_OBJECT_EDIT"
  | "LOCAL_RECONSTRUCTION"
  | "OCR_SEGMENTATION"
  | "HYBRID_ZONE_EDIT"
  | "PRESERVE_UNMODIFIED";

export interface PdfZoneProfile {
  id: string;
  pageIndex: number;
  type: "column" | "header" | "paragraph" | "image" | "table" | "vector_decor" | "scanned_region" | "annotation";
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  strategy: PdfModificationStrategy;
}

export interface PdfPageAnalysis {
  pageIndex: number;
  widthPt: number;
  heightPt: number;
  widthPx: number;
  heightPx: number;
  orientation: "portrait" | "landscape";
  rotation: number;
  categories: PdfDocumentCategory[];
  primaryCategory: PdfDocumentCategory;
  recommendedStrategy: PdfModificationStrategy;
  columnCount: number;
  vectorTextCount: number;
  reconstructedBlockCount: number;
  rasterImageCount: number;
  vectorPathCount: number;
  tableCount: number;
  internalLinksCount: number;
  externalLinksCount: number;
  formFieldCount: number;
  hasTransparencyGroup: boolean;
  hasSoftMask: boolean;
  embeddedFonts: string[];
  substitutedFonts: { original: string; mapped: string }[];
  operatorSeparationVerified: boolean;
  zones: PdfZoneProfile[];
}

export interface PdfAnalysisReport {
  documentTitle: string;
  fileName: string;
  numPages: number;
  analyzedAt: string;
  categories: PdfDocumentCategory[];
  primaryCategory: PdfDocumentCategory;
  primaryCategoryLabel: string;
  recommendedStrategy: PdfModificationStrategy;
  recommendedStrategyLabel: string;
  summaryText: string;
  totalTextBlocks: number;
  totalImages: number;
  totalTables: number;
  totalInternalLinks: number;
  totalExternalLinks: number;
  hasMultiColumnLayout: boolean;
  hasScannedPages: boolean;
  hasHybridPages: boolean;
  operatorTestSummary: {
    totalOperatorsInspected: number;
    textOperatorsFiltered: number;
    imageOperatorsExtracted: number;
    vectorPathsPreserved: number;
    transparencyGroupsHandled: number;
    status: "PASSED" | "FALLBACK_USED";
  };
  pages: PdfPageAnalysis[];
}

export interface PageDimension {
  width: number;
  height: number;
}

export interface PdfTextItem {
  id: string;
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  fontFamily?: string;
  fontWeight?: "normal" | "bold" | string;
  fontStyle?: "normal" | "italic" | string;
  textDecoration?: "none" | "underline" | string;
  color?: string;
  bgColor?: string;
  letterSpacing?: number;
  lineHeight?: number;
  textAlign?: "left" | "center" | "right" | "justify";
  originalFontName?: string;
  textRuns?: PdfTextRun[];
  pageIndex?: number;
  confidence?: "exact_native" | "sampled_color" | "estimated_ocr";
  groupId?: string;
  parentFrameBox?: { x: number; y: number; width: number; height: number };
}

export interface PdfImageItem {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  pageIndex?: number;
  kind?: "image" | "frame" | "decorative_band" | "border";
  borderThickness?: number;
  borderColor?: string;
  groupId?: string;
}

export interface SmartDocument {
  id: string;
  title: string;
  content: string;
  createdAt: string;
  updatedAt: string;
  type: string; // e.g. Contrat, Lettre, Rapport, Note
  styleSettings: DocumentStyleSettings;
  signatures: DocumentSignature[];
  elements?: DocumentElement[];
  pageBackgrounds?: string[];
  pageDimensions?: Array<{ width: number; height: number }>;
  pageTextLayers?: PdfTextItem[][];
  pageImageLayers?: PdfImageItem[][];
  bookmarks?: DocumentBookmark[];
  pageIds?: string[];
  pdfAnalysisReport?: PdfAnalysisReport;
  syncStatus?: 'synced' | 'draft';
  templateVersion?: number;
  coverImage?: string;
  versions?: { timestamp: number; content: string; elements?: DocumentElement[]; signatures?: DocumentSignature[]; coverImage?: string; title?: string }[];
  coverSubtitle?: string;
  coverCompanyName?: string;
  coverDate?: string;
  seoMetadata?: {
    title?: string;
    description?: string;
    keywords?: string;
    robots?: string;
    canonicalUrl?: string;
    score?: number;
    ogTitle?: string;
    ogDescription?: string;
    ogImage?: string;
  };
}

export interface DetectedField {
  name: string;
  value: string;
  confidence?: number;
}

export interface PlaceholderVariable {
  key: string;
  currentValue: string;
  category: "Identité" | "Entreprise" | "Date" | "Financier" | "Autre";
  newValue?: string;
}

export interface DocumentTheme {
  id: string;
  name: string;
  primary: string;
  secondary: string;
  accent: string;
  previewBg: string;
  previewText: string;
  previewBorder: string;
}

export type AdDisplayStyle = "slide" | "fade" | "marquee" | "compact" | "badge_cta" | "neon";

export interface AdvertisementItem {
  id: string;
  title: string;
  subtitle?: string;
  link: string;
  linkText?: string;
  imageUrl?: string; // Uploaded from gallery / Base64 / URL
  isActive: boolean;
  backgroundColor?: string;
  textColor?: string;
  accentColor?: string;
  badgeText?: string; // e.g. "PROMO -50%", "NOUVEAU", "VIP"
  createdAt?: string;
}

export interface AdConfiguration {
  isActive: boolean;
  displayStyle?: AdDisplayStyle;
  transitionSpeed?: number; // In seconds (e.g. 5)
  showArrows?: boolean;
  showDots?: boolean;
  pauseOnHover?: boolean;
  heightPreset?: "compact" | "standard" | "spacious";
  items?: AdvertisementItem[];
  // Legacy / fallback fields:
  text?: string;
  link?: string;
  imageUrl?: string;
  backgroundColor?: string;
  textColor?: string;
}

export interface ApiCreditsState {
  balance: number;
  totalEarned: number;
  totalUsed: number;
}

export interface ApiCreditTransaction {
  id: number;
  userId: number;
  type: 'credit' | 'debit' | 'bonus' | 'plan_allocation' | 'purchase' | 'refund' | 'admin_adjustment';
  amount: number;
  balanceBefore: number;
  balanceAfter: number;
  operation?: string;
  referenceId?: string;
  metadata?: any;
  createdAt: string;
}

export type SaisieTab = "ocr" | "handwriting" | "variables" | "formatting" | "signature" | "history" | "moneroo" | "profile" | "drive" | "assistant" | "table" | "documents" | "templates" | "mail_merge" | "summary" | "importer" | "optimizer" | "seo" | "admin" | "industrial" | "excel" | "smart_template" | "visuals" | "layers" | "forms" | "marketplace" | "quiz" | "simplify_evaluation" | "translator" | "simplify_live" | "flybook" | "studio_documentaire";



declare global {
  interface Window {
    google: any;
  }
}

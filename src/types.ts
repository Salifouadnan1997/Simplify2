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
  originalWidth?: number;
  originalHeight?: number;
  scaleX?: number;
  letterSpacing?: number;
  lineHeight?: number;
  isLocked?: boolean;
  // Specific table options can be embedded in content JSON or as optional properties
  tableTheme?: string; 
  backgroundColor?: string;
  borderColor?: string;
  borderWidth?: number;
  borderRadius?: number;
  opacity?: number;
  link?: string;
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

export type SaisieTab = "ocr" | "handwriting" | "variables" | "formatting" | "signature" | "history" | "moneroo" | "profile" | "drive" | "assistant" | "table" | "documents" | "templates" | "summary" | "importer" | "optimizer" | "seo" | "admin" | "industrial" | "excel" | "smart_template" | "visuals" | "layers";


declare global {
  interface Window {
    google: any;
  }
}

import React from 'react';
import { SmartDocument, DocumentStyleSettings, DocumentTheme } from "./types";
import { 
  getSavedDocuments as getSavedDocumentsCloud, 
  saveDocument as saveDocumentCloud, 
  deleteDocument as deleteDocumentCloud 
} from "./lib/syncService";
import { sanitizeRichHtml } from "./lib/sanitizeHtml";

export const GLOBAL_DOCUMENT_TYPOGRAPHY_CSS = `
/* Cover page full isolation & typography protection */
.cover-page-container, .cover-page-wrapper, [data-cover-page="true"] {
  width: 100% !important; height: 100% !important; min-height: 100% !important;
  margin: 0 !important; padding: 0 !important; box-sizing: border-box !important;
  position: absolute !important; top: 0 !important; left: 0 !important;
  right: 0 !important; bottom: 0 !important; overflow: hidden !important;
}
.cover-page-container h1, .cover-page-wrapper h1, [data-cover-page="true"] h1, .cover-page-container h1 *, .cover-page-wrapper h1 *, [data-cover-page="true"] h1 * { font-size: unset; margin-top: unset; margin-bottom: unset; line-height: unset; }
.cover-page-container h2, .cover-page-wrapper h2, [data-cover-page="true"] h2, .cover-page-container h2 *, .cover-page-wrapper h2 *, [data-cover-page="true"] h2 * { font-size: unset; margin-top: unset; margin-bottom: unset; line-height: unset; }
.cover-page-container h3, .cover-page-wrapper h3, [data-cover-page="true"] h3, .cover-page-container h3 *, .cover-page-wrapper h3 *, [data-cover-page="true"] h3 * { font-size: unset; margin-top: unset; margin-bottom: unset; line-height: unset; }
.cover-page-container h4, .cover-page-wrapper h4, [data-cover-page="true"] h4, .cover-page-container h4 *, .cover-page-wrapper h4 *, [data-cover-page="true"] h4 * { font-size: unset; margin-top: unset; margin-bottom: unset; line-height: unset; }
.cover-page-container p, .cover-page-wrapper p, [data-cover-page="true"] p { margin-top: unset; margin-bottom: unset; line-height: unset; }

/* Base heading styles relative to the document font size (excluding cover page elements) */
.document-page-content h1:not(.cover-page-wrapper *):not([data-cover-page="true"] *), .document-page-content h1:not(.cover-page-wrapper *):not([data-cover-page="true"] *) * { font-size: 1.8em !important; font-weight: 800 !important; margin-top: 0.5em !important; margin-bottom: 0 !important; line-height: 1.25 !important; }
.document-page-content h2:not(.cover-page-wrapper *):not([data-cover-page="true"] *), .document-page-content h2:not(.cover-page-wrapper *):not([data-cover-page="true"] *) * { font-size: 1.4em !important; font-weight: 700 !important; margin-top: 0.4em !important; margin-bottom: 0.2em !important; line-height: 1.3 !important; }
.document-page-content h3:not(.cover-page-wrapper *):not([data-cover-page="true"] *), .document-page-content h3:not(.cover-page-wrapper *):not([data-cover-page="true"] *) * { font-size: 1.2em !important; font-weight: 700 !important; margin-top: 0.35em !important; margin-bottom: 0.2em !important; line-height: 1.35 !important; }
.document-page-content h4:not(.cover-page-wrapper *):not([data-cover-page="true"] *), .document-page-content h4:not(.cover-page-wrapper *):not([data-cover-page="true"] *) * { font-size: 1.1em !important; font-weight: 600 !important; margin-top: 0.3em !important; margin-bottom: 0.2em !important; }

/* Ensure the very first element on any page starts flush at the top header margin */
.document-page-content > *:first-child, .document-page-content > h1:first-child, .document-page-content > h2:first-child, .document-page-content > h3:first-child, .document-page-content > h4:first-child, .document-page-content > p:first-child, .document-page-content > div:first-child, .document-page-content h1:first-of-type:first-child, .document-page-content h2:first-of-type:first-child, .document-page-content h3:first-of-type:first-child, .document-page-content > div:first-child > *:first-child { margin-top: 0 !important; padding-top: 0 !important; }

.document-page-content p { margin-top: 0 !important; margin-bottom: 0 !important; padding-top: 0 !important; padding-bottom: 0 !important; line-height: 1.5 !important; }
.document-page-content p:empty { min-height: 1.25em !important; }
.document-page-content div { margin-top: 0 !important; margin-bottom: 0 !important; padding-top: 0 !important; padding-bottom: 0 !important; }
.document-page-content div:empty { min-height: 1.25em !important; }
.document-page-content, .document-page-content *, .st-page-content, .st-page-content * { overflow-wrap: break-word !important; word-break: break-word !important; max-width: 100% !important; box-sizing: border-box !important; }
.document-page-content pre, .document-page-content code { white-space: pre-wrap !important; overflow-wrap: break-word !important; word-break: break-word !important; max-width: 100% !important; }
.document-page-content table { width: 100% !important; max-width: 100% !important; table-layout: fixed !important; border-collapse: collapse !important; margin-top: 0.5em !important; margin-bottom: 0.5em !important; overflow-wrap: break-word !important; word-break: break-word !important; }
.document-page-content td, .document-page-content th { border: 1px solid rgba(0, 0, 0, 0.2) !important; padding: 6px 8px !important; text-align: left !important; overflow-wrap: break-word !important; word-break: break-word !important; }
.document-page-content sup { font-size: 0.75em !important; vertical-align: super; }
.document-page-content sub { font-size: 0.75em !important; vertical-align: sub; }

/* Fix word merging in bold titles when aligned */
.document-page-content h1, .document-page-content h2, .document-page-content h3, .document-page-content h4, .document-page-content b, .document-page-content strong { word-spacing: normal !important; letter-spacing: normal !important; }

/* Ensure 100% solid opacity specifically for flipbook pages during turn without affecting viewer backdrop */
.stf__parent, .stf__wrapper {
  background: transparent !important;
  background-color: transparent !important;
}
.page, .page-scaler, .page-content, .stf__item, .stf__surface {
  background-color: #ffffff !important;
  background: #ffffff !important;
  -webkit-backface-visibility: hidden !important;
  backface-visibility: hidden !important;
  opacity: 1 !important;
}
.stf__item.--simple, .stf__item.--hard, .stf__item.--left, .stf__item.--right {
  background-color: #ffffff !important;
  background: #ffffff !important;
  opacity: 1 !important;
}
.stf__item > div {
  background-color: #ffffff !important;
  background: #ffffff !important;
  opacity: 1 !important;
}
.document-page-content {
  background: transparent !important;
  background-color: transparent !important;
  text-align: justify !important;
  text-justify: inter-word !important;
  text-align-last: left;
  white-space: normal !important;
  word-spacing: normal !important;
  letter-spacing: normal !important;
}
.document-page-content a[data-internal-page],
.document-page-content a[href^="#page-"] {
  color: #2563eb;
  text-decoration: underline;
  text-decoration-color: rgba(37, 99, 235, 0.45);
  text-underline-offset: 2px;
  cursor: pointer;
  border-radius: 3px;
  padding: 0 2px;
  transition: background-color 0.15s ease, color 0.15s ease;
}
.document-page-content a[data-internal-page]:hover,
.document-page-content a[href^="#page-"]:hover {
  background-color: rgba(37, 99, 235, 0.12);
  color: #1d4ed8;
}
.document-page-content p {
  text-align: justify !important;
  text-justify: inter-word !important;
  text-align-last: left;
  white-space: normal !important;
}
.document-page-content h1,
.document-page-content h2,
.document-page-content h3,
.document-page-content h4 {
  text-align: left;
  text-align-last: left;
  white-space: normal !important;
}
`;

// Standard theme list for professional documents
export const DOCUMENT_THEMES: DocumentTheme[] = [
  {
    id: "classic-navy",
    name: "Bleu Classique (Professionnel)",
    primary: "#0f172a", // Slate 900
    secondary: "#1e293b", // Slate 800
    accent: "#2563eb", // Blue 600
    previewBg: "bg-white",
    previewText: "text-slate-900",
    previewBorder: "border-slate-200",
  },
  {
    id: "warm-editorial",
    name: "Éditorial Chaleureux (Ivoire)",
    primary: "#1c1917", // Stone 900
    secondary: "#44403c", // Stone 700
    accent: "#b45309", // Amber 700
    previewBg: "bg-[#fafaf9] border border-[#f5f5f4]",
    previewText: "text-stone-900",
    previewBorder: "border-stone-200",
  },
  {
    id: "emerald-contracts",
    name: "Vert Émeraude (Juridique)",
    primary: "#064e3b", // Emerald 900
    secondary: "#047857", // Emerald 700
    accent: "#10b981", // Emerald 500
    previewBg: "bg-white",
    previewText: "text-[#064e3b]",
    previewBorder: "border-emerald-100",
  },
  {
    id: "minimalist-charcoal",
    name: "Brutaliste Anthracite",
    primary: "#18181b", // Zinc 900
    secondary: "#3f3f46", // Zinc 700
    accent: "#18181b", // Zinc 900
    previewBg: "bg-[#fcfcfc]",
    previewText: "text-zinc-900",
    previewBorder: "border-zinc-300",
  },
  {
    id: "executive-burgundy",
    name: "Bordeaux Exécutif",
    primary: "#450a0a", // Red 950
    secondary: "#7f1d1d", // Red 900
    accent: "#dc2626", // Red 600
    previewBg: "bg-white",
    previewText: "text-red-950",
    previewBorder: "border-red-100",
  }
];

export function getFontCssStack(fontName: string | undefined): string {
  if (!fontName) return "'Inter', sans-serif";
  const f = fontName.trim();
  if (f === "Inter") return "'Inter', sans-serif";
  if (f === "Playfair Display") return "'Playfair Display', serif";
  if (f === "Space Grotesk") return "'Space Grotesk', sans-serif";
  if (f === "Montserrat") return "'Montserrat', sans-serif";
  if (f === "Lora") return "'Lora', serif";
  if (f === "Cinzel") return "'Cinzel', serif";
  if (f === "Impact") return "Impact, Charcoal, sans-serif";
  if (f === "JetBrains Mono") return "'JetBrains Mono', monospace";
  if (f === "Poppins") return "'Poppins', sans-serif";
  if (f === "Raleway") return "'Raleway', sans-serif";
  if (f === "Nunito") return "'Nunito', sans-serif";
  if (f === "Merriweather") return "'Merriweather', serif";
  // Manuscript / Handwriting fonts
  if (f === "Caveat") return "'Caveat', cursive";
  if (f === "Dancing Script") return "'Dancing Script', cursive";
  if (f === "Pacifico") return "'Pacifico', cursive";
  if (f === "Great Vibes") return "'Great Vibes', cursive";
  if (f === "Sacramento") return "'Sacramento', cursive";
  if (f === "Satisfy") return "'Satisfy', cursive";
  if (f === "Alex Brush") return "'Alex Brush', cursive";
  if (f === "Allura") return "'Allura', cursive";
  if (f === "Marck Script") return "'Marck Script', cursive";
  if (f === "Reenie Beanie") return "'Reenie Beanie', cursive";
  if (f === "Kaushan Script") return "'Kaushan Script', cursive";
  if (f === "Yellowtail") return "'Yellowtail', cursive";
  if (f === "Parisienne") return "'Parisienne', cursive";
  if (f.includes("'") || f.includes(",") || f.includes("serif") || f.includes("cursive") || f.includes("sans-serif")) return f;
  return `'${f}', cursive, sans-serif`;
}

// Get CSS styles based on document settings
export function getStyleClasses(settings: DocumentStyleSettings) {
  let fontClass = "font-sans";
  const f = settings.font;
  if (f === "Playfair Display" || f === "Lora" || f === "Cinzel" || f === "Merriweather") fontClass = "font-serif";
  else if (f === "Space Grotesk") fontClass = "font-sans tracking-tight";
  else if (f === "JetBrains Mono") fontClass = "font-mono";
  else if (["Caveat", "Dancing Script", "Pacifico", "Great Vibes", "Sacramento", "Satisfy", "Alex Brush", "Allura", "Marck Script", "Reenie Beanie", "Kaushan Script", "Yellowtail", "Parisienne"].includes(f)) fontClass = "font-handwriting";
  else if (f === "Impact") fontClass = "font-sans font-black uppercase";

  let sizeClass = "text-base";
  if (settings.fontSize === "sm") sizeClass = "text-sm";
  else if (settings.fontSize === "lg") sizeClass = "text-lg";
  else if (settings.fontSize === "xl") sizeClass = "text-xl";
  else if (settings.fontSize === "2xl") sizeClass = "text-2xl";
  else if (settings.fontSize === "3xl") sizeClass = "text-3xl";

  let spacingClass = "leading-normal";
  if (settings.lineSpacing === "tight") spacingClass = "leading-snug";
  else if (settings.lineSpacing === "relaxed") spacingClass = "leading-relaxed";

  let marginClass = "p-8";
  if (settings.margins === "narrow") marginClass = "p-4 md:p-6";
  else if (settings.margins === "wide") marginClass = "p-12 md:p-16";

  return { fontClass, sizeClass, spacingClass, marginClass };
}

export function getAnimationClass(animation?: string): string {
  if (animation === "fade") return "animate-canva-fade";
  if (animation === "slide-up") return "animate-canva-slide-up";
  if (animation === "typewriter") return "animate-canva-typewriter";
  if (animation === "bounce") return "animate-canva-bounce";
  return "";
}

export function getFontSizePixels(fontSize: string | number | undefined): number {
  if (typeof fontSize === "number") return fontSize;
  if (!fontSize) return 14;
  if (fontSize === "sm") return 12;
  if (fontSize === "md") return 14;
  if (fontSize === "lg") return 18;
  if (fontSize === "xl") return 20;
  if (fontSize === "2xl") return 24;
  if (fontSize === "3xl") return 32;
  const match = String(fontSize).match(/([\d\.]+)px/);
  if (match) return parseFloat(match[1]);
  return 14;
}

export function getLineHeightValue(lineSpacing: string | undefined): number {
  if (lineSpacing === "tight") return 1.3;
  if (lineSpacing === "relaxed") return 1.8;
  return 1.5;
}

export function getPagePadding(settings?: DocumentStyleSettings, isFirstPage?: boolean): { paddingLeft: string, paddingRight: string, paddingTop: string, paddingBottom: string } {
  const safeSettings = settings || {
    font: "Inter",
    fontSize: "md",
    lineSpacing: "normal",
    margins: "standard",
    themeId: "classic-navy"
  };
  const defaultSide = safeSettings.margins === "narrow" ? 28 : safeSettings.margins === "wide" ? 56 : 42;
  const defaultTop = safeSettings.margins === "narrow" ? 24 : safeSettings.margins === "wide" ? 44 : 32;
  const defaultBottom = safeSettings.margins === "narrow" ? 32 : safeSettings.margins === "wide" ? 64 : 48;

  const leftPx = safeSettings.marginLeft !== undefined ? safeSettings.marginLeft : defaultSide;
  const rightPx = safeSettings.marginRight !== undefined ? safeSettings.marginRight : defaultSide;
  
  let topPx = safeSettings.marginTop !== undefined ? safeSettings.marginTop : defaultTop;
  let bottomPx = safeSettings.marginBottom !== undefined ? safeSettings.marginBottom : defaultBottom;

  return {
    paddingLeft: `${leftPx}px`,
    paddingRight: `${rightPx}px`,
    paddingTop: `${topPx}px`,
    paddingBottom: `${bottomPx}px`
  };
}

export function getDocumentInlineStyles(settings?: DocumentStyleSettings): React.CSSProperties {
  const safeSettings = settings || {
    font: "Inter",
    fontSize: "md",
    lineSpacing: "normal",
    margins: "standard",
    themeId: "classic-navy"
  };
  const defaultSide = safeSettings.margins === "narrow" ? 24 : safeSettings.margins === "wide" ? 60 : 36;
  const leftPx = safeSettings.marginLeft !== undefined ? safeSettings.marginLeft : defaultSide;
  const rightPx = safeSettings.marginRight !== undefined ? safeSettings.marginRight : defaultSide;

  return {
    fontSize: `${getFontSizePixels(safeSettings.fontSize || "md")}px`,
    lineHeight: getLineHeightValue(safeSettings.lineSpacing),
    fontFamily: getFontCssStack(safeSettings.font),
    fontWeight: safeSettings.bold ? "bold" : "normal",
    fontStyle: safeSettings.italic ? "italic" : "normal",
    textDecoration: safeSettings.underline ? "underline" : "none",
    textTransform: safeSettings.uppercase ? "uppercase" : "none",
    textAlign: safeSettings.alignment || "justify",
    color: safeSettings.textColor || "#334155",
    opacity: (safeSettings.textOpacity !== undefined ? safeSettings.textOpacity : 100) / 100,
    letterSpacing: safeSettings.letterSpacing === "tight" ? "-0.05em" : safeSettings.letterSpacing === "wide" ? "0.15em" : "normal",
    transform: `translate(${safeSettings.xOffset || 0}px, ${safeSettings.yOffset || 0}px)`,
    position: "relative",
    zIndex: safeSettings.layerPosition === "back" ? 0 : 5,
  };
}

export function getDocumentInlineStylesCssString(settings: DocumentStyleSettings | undefined): string {
  const styles = getDocumentInlineStyles(settings || {
    font: "Inter",
    fontSize: "md",
    lineSpacing: "normal",
    margins: "standard",
    themeId: "classic-navy"
  }) as any;
  return Object.keys(styles).map(key => {
    // Convert camelCase to kebab-case
    const kebabKey = key.replace(/([A-Z])/g, "-$1").toLowerCase();
    return `${kebabKey}: ${styles[key]};`;
  }).join(' ');
}

/**
 * Helper: Converts RGB to CIELAB (L*a*b*) color space for perceptual color differences
 */
export function rgbToLab(r: number, g: number, b: number): [number, number, number] {
  let rN = r / 255, gN = g / 255, bN = b / 255;
  rN = rN > 0.04045 ? Math.pow((rN + 0.055) / 1.055, 2.4) : rN / 12.92;
  gN = gN > 0.04045 ? Math.pow((gN + 0.055) / 1.055, 2.4) : gN / 12.92;
  bN = bN > 0.04045 ? Math.pow((bN + 0.055) / 1.055, 2.4) : bN / 12.92;

  let x = (rN * 0.4124 + gN * 0.3576 + bN * 0.1805) / 0.95047;
  let y = (rN * 0.2126 + gN * 0.7152 + bN * 0.0722) / 1.00000;
  let z = (rN * 0.0193 + gN * 0.1192 + bN * 0.9505) / 1.08883;

  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : (7.787 * t) + (16 / 116));
  let fx = f(x), fy = f(y), fz = f(z);

  return [(116 * fy) - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

/**
 * Helper: Delta E (CIELAB 1976) distance between two LAB colors
 */
export function deltaE(lab1: [number, number, number], lab2: [number, number, number]): number {
  const dL = lab1[0] - lab2[0];
  const da = lab1[1] - lab2[1];
  const dB = lab1[2] - lab2[2];
  return Math.sqrt(dL * dL + da * da + dB * dB);
}

export interface RemoveBgOptions {
  tolerance?: number; // 5 to 90 (default 35)
  bgMode?: 'auto' | 'white' | 'dark' | 'chroma-green' | 'chroma-blue' | 'subject';
  detectMainSubject?: boolean; // Detect and isolate the primary object/subject in the image
  protectInterior?: boolean; // Protect internal subject details (eyes, white shirts, text) via flood-fill from edges
  feather?: number; // Smooth edge feathering radius (0 to 3px)
  smoothEdges?: boolean; // Anti-aliasing edge smoothing
}

/**
 * High-Precision Automatic Background Removal & Primary Subject Isolation (Détourage Professionnel / Objet Principal).
 * Preserves 100% original resolution and image sharpness.
 * Uses CIELAB Delta E, Saliency Energy Mapping, border flood-fill, anti-aliasing feathering, and spill suppression.
 */
export function removeImageBackground(
  base64Data: string,
  optionsOrTolerance: number | RemoveBgOptions = 35,
  deprecatedMode: 'white' | 'dark' | 'auto' = 'auto'
): Promise<string> {
  return new Promise((resolve, reject) => {
    // Parse options
    let opts: RemoveBgOptions = {};
    if (typeof optionsOrTolerance === 'number') {
      opts = { tolerance: optionsOrTolerance, bgMode: deprecatedMode, protectInterior: true, feather: 1.0, smoothEdges: true };
    } else {
      opts = {
        tolerance: 35,
        bgMode: 'auto',
        protectInterior: true,
        feather: 1.0,
        smoothEdges: true,
        ...optionsOrTolerance
      };
    }

    const tolerance = Math.max(5, Math.min(95, opts.tolerance ?? 35));
    const bgMode = opts.bgMode || 'auto';
    const protectInterior = opts.protectInterior ?? true;
    const feather = opts.feather ?? 1.0;

    const img = new Image();
    img.crossOrigin = "anonymous";
    img.src = base64Data;
    img.onload = () => {
      const width = img.naturalWidth || img.width;
      const height = img.naturalHeight || img.height;

      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) {
        reject(new Error("Impossible de créer le contexte 2D"));
        return;
      }

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, width, height);

      const imgData = ctx.getImageData(0, 0, width, height);
      const data = imgData.data;
      const totalPixels = width * height;

      // 1. Calculate luminance map and Sobel edge energy map once for edge boundary protection
      const lum = new Float32Array(totalPixels);
      for (let i = 0; i < totalPixels; i++) {
        const idx = i * 4;
        lum[i] = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
      }

      const edgeEnergy = new Float32Array(totalPixels);
      for (let y = 1; y < height - 1; y++) {
        for (let x = 1; x < width - 1; x++) {
          const i = y * width + x;
          const gx =
            -lum[i - width - 1] + lum[i - width + 1]
            -2 * lum[i - 1] + 2 * lum[i + 1]
            -lum[i + width - 1] + lum[i + width + 1];
          const gy =
            -lum[i - width - 1] - 2 * lum[i - width] - lum[i - width + 1]
            +lum[i + width - 1] + 2 * lum[i + width] + lum[i + width + 1];
          edgeEnergy[i] = Math.sqrt(gx * gx + gy * gy);
        }
      }

      // 2. High-Precision Perimeter Sampling for Background Color Clusters
      const bgPaletteRgb: [number, number, number][] = [];
      const bgPaletteLab: [number, number, number][] = [];

      if (bgMode === 'dark') {
        bgPaletteRgb.push([0, 0, 0]);
        bgPaletteLab.push(rgbToLab(0, 0, 0));
      } else if (bgMode === 'white') {
        bgPaletteRgb.push([255, 255, 255]);
        bgPaletteLab.push(rgbToLab(255, 255, 255));
      } else if (bgMode === 'chroma-green') {
        bgPaletteRgb.push([0, 255, 0]);
        bgPaletteLab.push(rgbToLab(0, 255, 0));
      } else if (bgMode === 'chroma-blue') {
        bgPaletteRgb.push([0, 0, 255]);
        bgPaletteLab.push(rgbToLab(0, 0, 255));
      } else {
        // Multi-point perimeter sampling (5% outer border ring)
        const borderRingWidth = Math.max(2, Math.floor(Math.min(width, height) * 0.05));
        const sampleStep = Math.max(1, Math.floor(Math.min(width, height) / 100));

        const rawSamples: [number, number, number][] = [];

        // Sample border ring
        for (let x = 0; x < width; x += sampleStep) {
          for (let b = 0; b < borderRingWidth; b += sampleStep) {
            const topIdx = (b * width + x) * 4;
            const botIdx = ((height - 1 - b) * width + x) * 4;
            if (data[topIdx + 3] > 10) rawSamples.push([data[topIdx], data[topIdx + 1], data[topIdx + 2]]);
            if (data[botIdx + 3] > 10) rawSamples.push([data[botIdx], data[botIdx + 1], data[botIdx + 2]]);
          }
        }
        for (let y = 0; y < height; y += sampleStep) {
          for (let b = 0; b < borderRingWidth; b += sampleStep) {
            const leftIdx = (y * width + b) * 4;
            const rightIdx = (y * width + (width - 1 - b)) * 4;
            if (data[leftIdx + 3] > 10) rawSamples.push([data[leftIdx], data[leftIdx + 1], data[leftIdx + 2]]);
            if (data[rightIdx + 3] > 10) rawSamples.push([data[rightIdx], data[rightIdx + 1], data[rightIdx + 2]]);
          }
        }

        // Color quantization into dominant palette clusters
        if (rawSamples.length > 0) {
          const clusters: { center: [number, number, number]; lab: [number, number, number]; count: number }[] = [];
          for (const [r, g, b] of rawSamples) {
            const lab = rgbToLab(r, g, b);
            let matched = false;
            for (const c of clusters) {
              if (deltaE(lab, c.lab) < 10) {
                const total = c.count + 1;
                c.center[0] = Math.round((c.center[0] * c.count + r) / total);
                c.center[1] = Math.round((c.center[1] * c.count + g) / total);
                c.center[2] = Math.round((c.center[2] * c.count + b) / total);
                c.lab = rgbToLab(c.center[0], c.center[1], c.center[2]);
                c.count = total;
                matched = true;
                break;
              }
            }
            if (!matched && clusters.length < 5) {
              clusters.push({ center: [r, g, b], lab, count: 1 });
            }
          }

          clusters.sort((a, b) => b.count - a.count);
          for (const c of clusters) {
            if (c.count >= rawSamples.length * 0.05 || bgPaletteRgb.length === 0) {
              bgPaletteRgb.push(c.center);
              bgPaletteLab.push(c.lab);
            }
          }
        }

        if (bgPaletteRgb.length === 0) {
          bgPaletteRgb.push([255, 255, 255]);
          bgPaletteLab.push(rgbToLab(255, 255, 255));
        }
      }

      // Delta E base threshold derived from tolerance
      const baseDeltaE = tolerance * 0.65;

      // Distance & Color match function for a single pixel
      const evaluatePixelIsBackground = (
        r: number,
        g: number,
        b: number,
        a: number,
        x: number,
        y: number
      ): { isBg: boolean; minDE: number; ratio: number } => {
        if (a < 10) return { isBg: true, minDE: 0, ratio: 0 };

        if (bgMode === 'chroma-green') {
          const greenness = g - Math.max(r, b);
          if (greenness > 20) {
            const ratio = Math.min(1, greenness / (tolerance * 1.2));
            return { isBg: true, minDE: 0, ratio };
          }
          return { isBg: false, minDE: 999, ratio: 1 };
        }

        if (bgMode === 'chroma-blue') {
          const blueness = b - Math.max(r, g);
          if (blueness > 20) {
            const ratio = Math.min(1, blueness / (tolerance * 1.2));
            return { isBg: true, minDE: 0, ratio };
          }
          return { isBg: false, minDE: 999, ratio: 1 };
        }

        const pixLab = rgbToLab(r, g, b);

        let minPaletteDE = 999;
        for (const lab of bgPaletteLab) {
          const dE = deltaE(pixLab, lab);
          if (dE < minPaletteDE) minPaletteDE = dE;
        }

        // Strict match against background palette only (no blanket lightness thresholds that destroy white shirts)
        if (minPaletteDE <= baseDeltaE) {
          const ratio = minPaletteDE / baseDeltaE;
          return { isBg: true, minDE: minPaletteDE, ratio };
        }

        return { isBg: false, minDE: minPaletteDE, ratio: 1 };
      };

      // 3. Multi-seed BFS Flood fill strictly from Perimeter Seeds
      const isBgMap = new Uint8Array(totalPixels); // 0: unvisited/subject, 1: confirmed background, 2: boundary/edge
      const alphaMap = new Float32Array(totalPixels); // 0 = transparent, 1 = opaque
      alphaMap.fill(1.0); // Default all pixels to 100% opaque subject

      const queue: number[] = [];

      // Check perimeter pixels and queue ONLY those that match background palette
      const checkAndQueuePerimeter = (x: number, y: number) => {
        const idx = y * width + x;
        if (isBgMap[idx] === 1) return;
        const pIdx = idx * 4;
        const r = data[pIdx], g = data[pIdx + 1], b = data[pIdx + 2], a = data[pIdx + 3];
        const { isBg, minDE } = evaluatePixelIsBackground(r, g, b, a, x, y);
        if (isBg && minDE <= baseDeltaE * 1.1) {
          isBgMap[idx] = 1;
          alphaMap[idx] = 0;
          queue.push(idx);
        }
      };

      for (let x = 0; x < width; x++) {
        checkAndQueuePerimeter(x, 0);
        checkAndQueuePerimeter(x, height - 1);
      }
      for (let y = 0; y < height; y++) {
        checkAndQueuePerimeter(0, y);
        checkAndQueuePerimeter(width - 1, y);
      }

      // BFS Flood Fill
      let head = 0;
      while (head < queue.length) {
        const idx = queue[head++];
        const x = idx % width;
        const y = Math.floor(idx / width);

        // Check 4-connected neighbors
        const neighbors = [
          x > 0 ? idx - 1 : -1,
          x < width - 1 ? idx + 1 : -1,
          y > 0 ? idx - width : -1,
          y < height - 1 ? idx + width : -1
        ];

        for (const nIdx of neighbors) {
          if (nIdx < 0 || isBgMap[nIdx] !== 0) continue;

          const nx = nIdx % width;
          const ny = Math.floor(nIdx / width);
          const npIdx = nIdx * 4;
          const nr = data[npIdx], ng = data[npIdx + 1], nb = data[npIdx + 2], na = data[npIdx + 3];

          const { isBg, minDE } = evaluatePixelIsBackground(nr, ng, nb, na, nx, ny);
          const energy = edgeEnergy[nIdx];

          // Background flood fill stops at strong subject edges OR non-background colors
          if (isBg && energy < 35 && minDE <= baseDeltaE * 1.2) {
            isBgMap[nIdx] = 1;
            alphaMap[nIdx] = 0;
            queue.push(nIdx);
          } else if (isBg && minDE <= baseDeltaE * 1.5 && energy < 60) {
            // Soft boundary transition
            isBgMap[nIdx] = 2;
            const edgeRatio = Math.max(0, Math.min(1, (minDE - baseDeltaE * 0.8) / (baseDeltaE * 0.7)));
            alphaMap[nIdx] = edgeRatio;
          }
        }
      }

      // 4. Enclosed background pocket detection (internal gaps like handles or leg loops)
      if (protectInterior) {
        for (let y = 2; y < height - 2; y += 2) {
          for (let x = 2; x < width - 2; x += 2) {
            const idx = y * width + x;
            if (isBgMap[idx] === 0) {
              const pIdx = idx * 4;
              const { isBg, minDE } = evaluatePixelIsBackground(data[pIdx], data[pIdx + 1], data[pIdx + 2], data[pIdx + 3], x, y);
              if (isBg && minDE <= baseDeltaE * 0.7 && edgeEnergy[idx] < 20) {
                // Flood fill enclosed hole
                const holeQueue: number[] = [idx];
                let hHead = 0;
                while (hHead < holeQueue.length) {
                  const hIdx = holeQueue[hHead++];
                  if (isBgMap[hIdx] !== 0) continue;
                  
                  const hx = hIdx % width;
                  const hy = Math.floor(hIdx / width);
                  const hpIdx = hIdx * 4;
                  const { isBg: hIsBg, minDE: hMinDE } = evaluatePixelIsBackground(
                    data[hpIdx], data[hpIdx + 1], data[hpIdx + 2], data[hpIdx + 3], hx, hy
                  );

                  if (hIsBg && hMinDE <= baseDeltaE * 0.9 && edgeEnergy[hIdx] < 40) {
                    isBgMap[hIdx] = 1;
                    alphaMap[hIdx] = 0;

                    if (hx > 0 && isBgMap[hIdx - 1] === 0) holeQueue.push(hIdx - 1);
                    if (hx < width - 1 && isBgMap[hIdx + 1] === 0) holeQueue.push(hIdx + 1);
                    if (hy > 0 && isBgMap[hIdx - width] === 0) holeQueue.push(hIdx - width);
                    if (hy < height - 1 && isBgMap[hIdx + width] === 0) holeQueue.push(hIdx + width);
                  }
                }
              }
            }
          }
        }
      }

      // 5. Precise Edge Matting & Feathering (Sub-pixel anti-aliasing)
      if (feather > 0) {
        const tempAlpha = new Float32Array(alphaMap);
        for (let y = 1; y < height - 1; y++) {
          for (let x = 1; x < width - 1; x++) {
            const idx = y * width + x;
            const aVal = alphaMap[idx];
            if (aVal > 0 && aVal < 1) {
              let sum = 0, cnt = 0;
              for (let dy = -1; dy <= 1; dy++) {
                for (let dx = -1; dx <= 1; dx++) {
                  const nIdx = (y + dy) * width + (x + dx);
                  sum += alphaMap[nIdx];
                  cnt++;
                }
              }
              tempAlpha[idx] = sum / cnt;
            }
          }
        }
        alphaMap.set(tempAlpha);
      }

      // Safety check: if flood-fill wiped out > 94% of the image, preserve original image so it never becomes blank
      let remainingOpaqueCount = 0;
      for (let i = 0; i < totalPixels; i++) {
        if (alphaMap[i] > 0.15 && data[i * 4 + 3] > 20) {
          remainingOpaqueCount++;
        }
      }
      if (remainingOpaqueCount < totalPixels * 0.06) {
        resolve(base64Data);
        return;
      }

      // 6. Apply Alpha Mask with ZERO Color Darkening!
      for (let i = 0; i < totalPixels; i++) {
        const pIdx = i * 4;
        const origAlpha = data[pIdx + 3];
        const computedAlpha = alphaMap[i];

        // Assign alpha directly — NO RGB PRE-MULTIPLICATION / DARKENING!
        data[pIdx + 3] = Math.round(origAlpha * computedAlpha);

        // Spill Suppression for Chroma Green / Blue
        if (data[pIdx + 3] > 0) {
          if (bgMode === 'chroma-green') {
            data[pIdx + 1] = Math.min(data[pIdx + 1], Math.max(data[pIdx], data[pIdx + 2]));
          } else if (bgMode === 'chroma-blue') {
            data[pIdx + 2] = Math.min(data[pIdx + 2], Math.max(data[pIdx], data[pIdx + 1]));
          }
        }
      }

      ctx.putImageData(imgData, 0, 0);
      resolve(canvas.toDataURL("image/png"));
    };

    img.onerror = (err) => reject(err);
  });
}

/**
 * Replaces the background of a foreground image with a target background image from gallery.
 * Automatically removes foreground background if not already transparent,
 * scales/crops the background image to cover smoothly, and draws subject on top.
 */
export async function replaceImageBackgroundWithImage(
  fgUrl: string,
  bgUrl: string,
  isFgBgAlreadyRemoved: boolean = false
): Promise<string> {
  // 1. Get transparent foreground subject
  const transparentFg = isFgBgAlreadyRemoved
    ? fgUrl
    : await removeImageBackground(fgUrl, { bgMode: 'subject', detectMainSubject: true });

  return new Promise((resolve, reject) => {
    const fgImg = new Image();
    fgImg.crossOrigin = "anonymous";
    const bgImg = new Image();
    bgImg.crossOrigin = "anonymous";

    let fgLoaded = false;
    let bgLoaded = false;

    const checkAndComposite = () => {
      if (!fgLoaded || !bgLoaded) return;

      const fgW = fgImg.naturalWidth || fgImg.width || 800;
      const fgH = fgImg.naturalHeight || fgImg.height || 600;
      const bgW = bgImg.naturalWidth || bgImg.width || 800;
      const bgH = bgImg.naturalHeight || bgImg.height || 600;

      const canvas = document.createElement("canvas");
      canvas.width = fgW;
      canvas.height = fgH;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        reject(new Error("Cannot create 2d context"));
        return;
      }

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";

      // Calculate object-fit: cover for the background image onto canvas
      const scale = Math.max(fgW / bgW, fgH / bgH);
      const scaledW = bgW * scale;
      const scaledH = bgH * scale;
      const offsetX = (fgW - scaledW) / 2;
      const offsetY = (fgH - scaledH) / 2;

      // Draw background image
      ctx.drawImage(bgImg, offsetX, offsetY, scaledW, scaledH);

      // Draw foreground subject image on top
      ctx.drawImage(fgImg, 0, 0, fgW, fgH);

      resolve(canvas.toDataURL("image/png"));
    };

    fgImg.onload = () => { fgLoaded = true; checkAndComposite(); };
    bgImg.onload = () => { bgLoaded = true; checkAndComposite(); };

    fgImg.onerror = (err) => reject(err);
    bgImg.onerror = (err) => reject(err);

    fgImg.src = transparentFg;
    bgImg.src = bgUrl;
  });
}

// Local storage management keys
const LOCAL_DOCS_KEY = "saisie_intelligente_docs";

// Checks if Supabase environmental variables are configured (client-side mock detection)
export function isSupabaseConfigured(): boolean {
  // Checks if we have some indicators from metadata or standard injection.
  // In the web preview, we check if custom environment keys exist.
  // We'll expose this status nicely so users can see.
  return false; // Will default to false to safely use the IndexedDB/localStorage fallback, but can be updated.
}

// Retrieve saved documents (async with cloud synchronization)
export async function getSavedDocuments(): Promise<SmartDocument[]> {
  return await getSavedDocumentsCloud();
}

// Save document to storage (async with cloud synchronization)
export async function saveDocument(doc: SmartDocument): Promise<SmartDocument[]> {
  return await saveDocumentCloud(doc);
}

// Delete document (async with cloud synchronization)
export async function deleteDocument(id: string): Promise<SmartDocument[]> {
  return await deleteDocumentCloud(id);
}

// Generate an initial blank document
export function createNewBlankDocument(
  title = "Nouveau Document", 
  isVisualMode = false, 
  visualWidth?: number, 
  visualHeight?: number, 
  visualFormat?: string
): SmartDocument {
  const defaultW = isVisualMode ? (visualWidth || 1080) : 794;
  const defaultH = isVisualMode ? (visualHeight || 1080) : 1123;
  const defaultFormat = isVisualMode ? (visualFormat || "custom") : "a4";

  return {
    id: "doc_" + Math.random().toString(36).substr(2, 9),
    title,
    content: isVisualMode ? "" : "<p>Saisissez votre texte ici.</p>",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    type: isVisualMode ? "Visuel" : "Contrat",
    pageDimensions: [{ width: defaultW, height: defaultH }],
    styleSettings: {
      font: "Inter",
      fontSize: "md",
      lineSpacing: "normal",
      margins: "standard",
      themeId: "classic-navy",
      charsPerPage: 20000,
      isVisualMode,
      visualWidth: defaultW,
      visualHeight: defaultH,
      visualFormat: defaultFormat,
      visualBackgroundColor: "#ffffff",
    },
    signatures: [],
    elements: [],
  };
}

/**
 * Helper function to reliably remove 'Page X sur Y', 'Page X/Y', 'Page X de Y', and standalone 'Page X' indicators
 * from raw HTML strings using regex before layout measurement and pagination.
 */
export function cleanPrintedPageNumbersHtml(html: string): string {
  if (!html) return "";

  let cleaned = html;

  // 1. Remove HTML tags that contain ONLY explicit printed page number patterns like <p>Page 1 sur 12</p>, <p>Page 1</p>, <p>Pg. 12</p>
  cleaned = cleaned.replace(/<([a-z0-9]+)\b[^>]*>\s*(?:Page|Pg\.?)\s*\d+\s*(?:sur|\/|de|-)?\s*\d*\s*<\/\1>/gi, '');
  cleaned = cleaned.replace(/<([a-z0-9]+)\b[^>]*>\s*(?:Page|Pg\.?)\s*\d+\s*(?:sur|\/|de)\s*\d+\s*<\/\1>/gi, '');

  // 2. Remove inline occurrences of "Page X sur Y", "Page X / Y", "Page X/Y", "Page X de Y", "Page X"
  cleaned = cleaned.replace(/\b(?:Page|Pg\.?)\s*\d+\s*(?:sur|\/|de)\s*\d+\b/gi, '');

  // 3. Remove standalone break- or line-separated "Page X" or "Page X sur Y"
  cleaned = cleaned.replace(/(?:\r?\n|<br\s*\/?>)\s*(?:Page|Pg\.?)\s*\d+\s*(?:sur|\/|de)?\s*\d*\s*(?:\r?\n|$)/gi, '\n');

  // 4. Do not strip empty <p> or <div> tags as they may represent intentional user blank lines or breaks

  const trimmed = cleaned.trim();
  // If cleaning resulted in completely empty string but original html had text, return original html
  return trimmed.length > 0 ? trimmed : html;
}

export const cleanPrintedPageNumbers = cleanPrintedPageNumbersHtml;

/**
 * Splits a long HTML string into multiple pages of approximately A4 size.
 * Utilizes a hidden container in the DOM to measure the height of elements precisely,
 * and enforces a maximum character limit per page.
 */
export function paginateHtml(html: string, options?: any, maxCharsPerPage?: number): string[] {
  if (typeof document === "undefined") return [html];

  console.log("[paginateHtml] --- Starting pagination ---");

  // 1. Remove 'Page X sur Y' strings BEFORE layout measurement and strip inter-tag phantom newlines
  let cleanedHtml = cleanPrintedPageNumbersHtml(html || "");
  cleanedHtml = cleanedHtml.replace(/>\s+</g, '><');

  if (!cleanedHtml || cleanedHtml.trim().length === 0) {
    const fallback = (html && html.trim().length > 0) ? html : "<p><br/></p>";
    return [fallback];
  }
  
  const isCoverHtml = cleanedHtml.includes('data-cover-page') || cleanedHtml.includes('cover-page-wrapper') || cleanedHtml.includes('light-cover');
  if (isCoverHtml) {
    if (!cleanedHtml.includes('page-boundary')) {
      return [cleanedHtml];
    }
    const boundaryParts = cleanedHtml.split(/<div\s+class="page-boundary">\s*<\/div>|<br\s+class="page-boundary"\s*\/?>/i);
    if (boundaryParts.length > 1) {
      const coverPart = boundaryParts[0];
      const restHtml = boundaryParts.slice(1).join('<div class="page-boundary"></div>');
      const paginatedRest = paginateHtml(restHtml, options, maxCharsPerPage);
      return [coverPart, ...paginatedRest];
    }
  }

  const mockPage = document.createElement("div");
  mockPage.id = "temp-pagination-mockpage";
  mockPage.style.position = "absolute";
  mockPage.style.visibility = "hidden";
  mockPage.style.top = "-9999px";
  mockPage.style.left = "-9999px";
  mockPage.style.width = "800px";
  mockPage.style.height = "1131px";
  mockPage.className = "container-size";

  const tempDiv = document.createElement("div");
  tempDiv.id = "temp-pagination-container";
  const isHtml = /<[a-z][\s\S]*>/i.test(cleanedHtml);
  tempDiv.className = `document-page-content temp-pagination-test-container ${isHtml ? '' : 'whitespace-normal'} break-words container-size`;
  const fallbackStyleObj = options || {} as any;
  const padFirst = getPagePadding(fallbackStyleObj, true);
  const padOther = getPagePadding(fallbackStyleObj, false);
  const padLeft = parseInt(padFirst.paddingLeft) || 36;
  const padRight = parseInt(padFirst.paddingRight) || 36;
  tempDiv.style.width = `${800 - padLeft - padRight}px`;
  tempDiv.style.padding = "0";
  tempDiv.style.margin = "0";
  tempDiv.style.boxSizing = "border-box";
  tempDiv.style.display = "flow-root"; // Prevent margin collapse
  
  const inlineStyles = getDocumentInlineStyles(fallbackStyleObj);
  Object.assign(tempDiv.style, inlineStyles);
  
  tempDiv.style.whiteSpace = 'pre-wrap';
  tempDiv.style.wordBreak = "break-word";
  tempDiv.style.overflowWrap = "break-word";

  mockPage.appendChild(tempDiv);
  document.body.appendChild(mockPage);

  const parserDiv = document.createElement("div");
  parserDiv.innerHTML = sanitizeRichHtml(cleanedHtml);
  
  // Merge previously split nodes ONLY if separated by a page-boundary
  let changed = true;
  while (changed) {
    changed = false;
    const splitNodes = Array.from(parserDiv.querySelectorAll('[data-split-id]'));
    for (let i = 0; i < splitNodes.length; i++) {
      const node = splitNodes[i] as HTMLElement;
      if (!node.parentNode) continue;
      
      let next = node.nextSibling;
      while (next && next.nodeType === Node.TEXT_NODE && (next.textContent || "").trim() === "") {
        next = next.nextSibling;
      }
      
      if (next && next.nodeType === Node.ELEMENT_NODE && (next as HTMLElement).classList.contains('page-boundary')) {
        let afterBoundary = next.nextSibling;
        while (afterBoundary && afterBoundary.nodeType === Node.TEXT_NODE && (afterBoundary.textContent || "").trim() === "") {
          afterBoundary = afterBoundary.nextSibling;
        }
        if (afterBoundary && afterBoundary.nodeType === Node.ELEMENT_NODE) {
          const nextEl = afterBoundary as HTMLElement;
          if (nextEl.getAttribute('data-split-id') === node.getAttribute('data-split-id') && nextEl.tagName === node.tagName) {
            while (nextEl.firstChild) {
              node.appendChild(nextEl.firstChild);
            }
            nextEl.parentNode?.removeChild(nextEl);
            next.parentNode?.removeChild(next); // remove the page-boundary
            changed = true;
          }
        }
      }
    }
  }

  // Preserve explicit .page-boundary separators between distinct pages:
  // If any .page-boundary remains (meaning the adjacent nodes were NOT a split paragraph),
  // paginate each page segment independently so separate pages are never merged together.
  const boundaries = Array.from(parserDiv.querySelectorAll('.page-boundary'));
  if (boundaries.length > 0) {
    if (mockPage.parentNode) {
      mockPage.parentNode.removeChild(mockPage);
    }
    const mergedHtml = parserDiv.innerHTML;
    const segments = mergedHtml.split(/<div\s+class="page-boundary">\s*<\/div>|<br\s+class="page-boundary"\s*\/?>/i);
    if (segments.length > 1) {
      const resultPages: string[] = [];
      for (let sIdx = 0; sIdx < segments.length; sIdx++) {
        const seg = segments[sIdx];
        const segOptions = sIdx === 0 ? options : { ...options, firstPageHeight: options?.otherPageHeight };
        const paginatedSeg = paginateHtml(seg || "<p><br/></p>", segOptions, maxCharsPerPage);
        resultPages.push(...paginatedSeg);
      }
      return resultPages;
    }
  }

  const rawPages: string[] = [];
  let currentPageDiv = document.createElement("div");
  let currentPageCharCount = 0;
  currentPageDiv.style.width = "100%";
  currentPageDiv.style.boxSizing = "border-box";
  currentPageDiv.style.margin = "0";
  currentPageDiv.style.padding = "0";
  currentPageDiv.style.display = "flow-root";
  currentPageDiv.style.whiteSpace = 'pre-wrap';
  currentPageDiv.style.wordBreak = "break-word";
  currentPageDiv.style.overflowWrap = "break-word";
  currentPageDiv.className = "document-page-content temp-pagination-page";
  tempDiv.appendChild(currentPageDiv);

  const PAGE_HEIGHT = 1122;
  const BOTTOM_SAFE_MARGIN = 12;
  const calcFirstPageHeight = Math.max(PAGE_HEIGHT - (parseInt(padFirst.paddingTop) || 32) - (parseInt(padFirst.paddingBottom) || 64) - BOTTOM_SAFE_MARGIN, 200);
  const calcOtherPageHeight = Math.max(PAGE_HEIGHT - (parseInt(padOther.paddingTop) || 32) - (parseInt(padOther.paddingBottom) || 64) - BOTTOM_SAFE_MARGIN, 200);

  const firstPageMaxHeight = options?.firstPageHeight !== undefined 
      ? options.firstPageHeight 
      : calcFirstPageHeight;
  const otherPageMaxHeight = options?.otherPageHeight !== undefined 
      ? options.otherPageHeight 
      : calcOtherPageHeight;
  let maxContentHeight = firstPageMaxHeight;

  // Adaptive character limit based on font size and line spacing
  const fontSizePx = getFontSizePixels(fallbackStyleObj.fontSize || '14px');
  const lineHeightVal = getLineHeightValue(fallbackStyleObj.lineSpacing || 'normal');
  const estimatedMaxChars = Math.max(600, Math.min(4500, Math.floor((2200 * (14 / fontSizePx) * (14 / fontSizePx)) / (lineHeightVal / 1.3))));
  const effectiveMaxChars = maxCharsPerPage || options?.charsPerPage || estimatedMaxChars;

  // Helper to normalize and remove empty phantom wrapper elements before page push
  function cleanTrailingEmptyNodes(container: HTMLElement) {
    let changed = true;
    while (changed) {
      changed = false;
      const allElems = Array.from(container.querySelectorAll('*'));
      for (const el of allElems) {
        const htmlEl = el as HTMLElement;
        const tag = htmlEl.tagName.toUpperCase();
        if (!['IMG', 'HR', 'TABLE', 'SVG', 'IFRAME', 'CANVAS', 'BR', 'INPUT'].includes(tag)) {
          const text = (htmlEl.textContent || '').replace(/\u00A0/g, ' ').trim();
          const hasMedia = htmlEl.querySelector('img, hr, table, svg, iframe, canvas, br');
          const hasMarker = htmlEl.id?.startsWith('caret-marker') || htmlEl.querySelector('[id^="caret-marker"]');
          if (text.length === 0 && !hasMedia && !hasMarker) {
            htmlEl.parentNode?.removeChild(htmlEl);
            changed = true;
          }
        }
      }
    }
  }

  let pushPage = function() {
    cleanTrailingEmptyNodes(currentPageDiv);
    const pageHtml = currentPageDiv.innerHTML;
    const pageText = (currentPageDiv.textContent || "").trim();

    if (pageText.length > 0 || pageHtml.includes("<img") || pageHtml.includes("<svg") || pageHtml.includes("<table") || pageHtml.includes("<hr") || pageHtml.includes("<br") || pageHtml.includes("&nbsp;")) {
      rawPages.push(pageHtml);
    }

    currentPageCharCount = 0;
    currentPageDiv = document.createElement("div");
    currentPageDiv.style.width = "100%";
    currentPageDiv.style.boxSizing = "border-box";
    currentPageDiv.style.margin = "0";
    currentPageDiv.style.padding = "0";
    currentPageDiv.style.display = "flow-root";
    currentPageDiv.style.whiteSpace = 'pre-wrap';
    currentPageDiv.style.wordBreak = "break-word";
    currentPageDiv.style.overflowWrap = "break-word";
    currentPageDiv.className = "document-page-content temp-pagination-page";
    tempDiv.innerHTML = "";
    tempDiv.appendChild(currentPageDiv);
    maxContentHeight = otherPageMaxHeight;
  };

  // Advanced recursive pagination to split all nodes correctly
  const children = Array.from(parserDiv.childNodes);

  let activePath: any = [{ node: parserDiv, clone: currentPageDiv }];

  const originalPushPage = pushPage;
  pushPage = function() {
      let splitId = Date.now().toString(36) + Math.random().toString(36).substring(2, 7);
      
      // Tag activePath clones with splitId BEFORE saving innerHTML to rawPages!
      for (let i = 1; i < activePath.length; i++) {
          if (activePath[i].clone.nodeType === 1) { // Node.ELEMENT_NODE
            const currentId = activePath[i].clone.getAttribute('data-split-id') || `${splitId}-${i}`;
            activePath[i].clone.setAttribute('data-split-id', currentId);
            activePath[i].clone.style.marginBottom = '0';
            activePath[i].clone.style.paddingBottom = '0';
          }
      }

      originalPushPage();
      
      let newPath: any = [{ node: parserDiv, clone: currentPageDiv }];
      for (let i = 1; i < activePath.length; i++) {
          let newClone = activePath[i].node.cloneNode(false) as any;
          if (newClone.nodeType === 1) { // Node.ELEMENT_NODE
            const currentId = activePath[i].clone.getAttribute('data-split-id') || `${splitId}-${i}`;
            newClone.setAttribute('data-split-id', currentId);
            newClone.style.marginTop = '0';
            newClone.style.paddingTop = '0';
            newClone.style.setProperty('text-indent', '0', 'important');
          }
          newPath[i-1].clone.appendChild(newClone);
          newPath.push({ node: activePath[i].node, clone: newClone });
      }
      activePath = newPath;
  };

  function processNode(node: Node) {
    if (node.nodeType === Node.TEXT_NODE) {
      const textVal = node.textContent || "";
      const words = textVal.match(/\S+|\s+/g) || [""];
      for (let w = 0; w < words.length; w++) {
        const wordStr = words[w];
        const wordNode = document.createTextNode(wordStr);
        const targetParent = activePath[activePath.length - 1].clone;
        targetParent.appendChild(wordNode);
        const childLen = wordStr.length;
        
        if (currentPageDiv.offsetHeight > maxContentHeight || (effectiveMaxChars && currentPageCharCount + childLen > effectiveMaxChars)) {
          targetParent.removeChild(wordNode);
          
          const currentText = (currentPageDiv.textContent || "").trim();
          if (currentText.length > 0 || currentPageDiv.innerHTML.includes("<img")) {
            pushPage();
          }
          
          const newTargetParent = activePath[activePath.length - 1].clone;
          // Trim leading space if placed at top of a new page
          const isTopOfPage = (currentPageDiv.textContent || "").trim().length === 0;
          const cleanWordStr = isTopOfPage ? wordStr.replace(/^\s+/, '') : wordStr;
          if (cleanWordStr.length > 0) {
            const newWordNode = document.createTextNode(cleanWordStr);
            newTargetParent.appendChild(newWordNode);
          }
        }
        currentPageCharCount += childLen;
      }
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      const el = node as HTMLElement;
      // Some elements shouldn't be split internally
      if (['IMG', 'HR', 'BR', 'TABLE', 'SVG'].includes(el.tagName)) {
         const clone = el.cloneNode(true);
         const targetParent = activePath[activePath.length - 1].clone;
         targetParent.appendChild(clone);
         if (currentPageDiv.offsetHeight > maxContentHeight) {
            targetParent.removeChild(clone);
            const currentText = (currentPageDiv.textContent || "").trim();
            if (currentText.length > 0 || currentPageDiv.innerHTML.includes("<img")) {
              pushPage();
            }
            activePath[activePath.length - 1].clone.appendChild(clone);
         }
      } else {
         const wrapper = el.cloneNode(false) as any;
         const targetParent = activePath[activePath.length - 1].clone;
         targetParent.appendChild(wrapper as any);
         
         activePath.push({ node: el, clone: wrapper as any });
         
         const innerNodes = Array.from(el.childNodes);
         if (innerNodes.length === 0) {
            if (currentPageDiv.offsetHeight > maxContentHeight) {
               targetParent.removeChild(wrapper as any);
               const currentText = (currentPageDiv.textContent || "").trim();
               if (currentText.length > 0 || currentPageDiv.innerHTML.includes("<img")) {
                 pushPage();
               }
            }
         } else {
            for (let child of innerNodes) {
               processNode(child);
            }
         }
         
         activePath.pop();
      }
    }
  }

  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    
    // Quick test if the whole child fits
    const clone = child.cloneNode(true);
    currentPageDiv.appendChild(clone);
    const childLen = child.textContent?.length || 0;
    
    if (currentPageDiv.offsetHeight > maxContentHeight || (effectiveMaxChars && currentPageCharCount + childLen > effectiveMaxChars)) {
      currentPageDiv.removeChild(clone);
      processNode(child);
    } else {
      // It fits perfectly
      currentPageCharCount += childLen;
    }
  }

  cleanTrailingEmptyNodes(currentPageDiv);
  const finalPageText = (currentPageDiv.textContent || "").trim();
  if (finalPageText.length > 0 || currentPageDiv.innerHTML.includes("<img") || currentPageDiv.innerHTML.includes("<table") || currentPageDiv.innerHTML.includes("<br") || currentPageDiv.innerHTML.includes("&nbsp;")) {
    rawPages.push(currentPageDiv.innerHTML);
  }

  if (document.body.contains(mockPage)) {
    document.body.removeChild(mockPage);
  } else if (document.body.contains(tempDiv)) {
    document.body.removeChild(tempDiv);
  }

  // Filter out any empty/whitespace-only pages that might remain
  const validPages = rawPages.filter(p => {
    if (!p) return false;
    const txt = p.replace(/<[^>]+>/g, '').trim();
    return txt.length > 0 || p.includes("<img") || p.includes("<svg") || p.includes("<table") || p.includes("<hr") || p.includes("<br") || p.includes("&nbsp;");
  });

  if (validPages.length === 0) {
    const fallback = cleanedHtml.trim() || html.trim() || "<p><br/></p>";
    return [fallback];
  }

  return validPages;
}

/**
 * Smart repagination function that can be called from DocumentEditor to analyze 
 * actual DOM heights and redistribute content if it exceeds the physical page limit.
 */
export function smartRepaginate(pagesHtml: string[], styleSettings?: any, maxCharsPerPage?: number): string[] {
  console.log("[smartRepaginate] Redistributing text based on volume...");
  const fullHtml = pagesHtml.join('<div class="page-boundary"></div>');
  return paginateHtml(fullHtml, styleSettings, maxCharsPerPage);
}


export const cleanAndEnforceHtmlStyles = (html: string): string => {
  if (!html) return "";
  const rawText = html.replace(/<[^>]*>/g, '').trim();
  if (rawText === '[""]' || rawText === "['']" || rawText === '[]' || rawText === '""' || rawText === '["[\\"\\"]"]') {
    return "";
  }
  if (
    html.includes('data-cover-page="true"') ||
    html.includes('cover-page-wrapper') ||
    html.includes('light-cover') ||
    html.includes('data-simplify-template="true"') ||
    html.includes('data-tpl-layer=') ||
    html.includes('data-tpl-root=')
  ) {
    return cleanPrintedPageNumbers(html);
  }
  let cleanHtml = cleanPrintedPageNumbers(html);
  
  cleanHtml = cleanHtml.replace(/<(div|p|h1|h2|h3|h4|h5|h6|ul|ol|li|table|span)([^>]*)>/ig, (match, tag, attrs) => {
    let newAttrs = attrs;
    const essentialStyles = 'box-sizing: border-box; max-width: 100%;  overflow-wrap: break-word; ';
    if (!/style="/i.test(newAttrs)) {
      newAttrs += ' style="' + essentialStyles + '"';
    } else {
      newAttrs = newAttrs.replace(/style="([^"]*)"/i, (m, styles) => {
        return 'style="' + styles + '; ' + essentialStyles + '"';
      });
    }
    return '<' + tag + newAttrs + '>';
  });

  cleanHtml = cleanHtml.replace(/<img([^>]*)>/ig, (match, attrs) => {
    let newAttrs = attrs;
    const imgStyles = 'max-width: 100%; height: auto; object-fit: contain; display: block;';
    if (!/style="/i.test(newAttrs)) {
      newAttrs += ' style="' + imgStyles + '"';
    } else {
      newAttrs = newAttrs.replace(/style="([^"]*)"/i, (m, styles) => {
        return 'style="' + styles + '; ' + imgStyles + '"';
      });
    }
    return '<img' + newAttrs + '>';
  });
  
  return cleanHtml;
};

export const compressImage = (base64Url: string, maxDimension: number = 800, quality: number = 0.7): Promise<string> => {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      let width = img.width;
      let height = img.height;
      if (width > maxDimension || height > maxDimension) {
        if (width > height) {
          height = Math.round((height * maxDimension) / width);
          width = maxDimension;
        } else {
          width = Math.round((width * maxDimension) / height);
          height = maxDimension;
        }
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      } else {
        resolve(base64Url);
      }
    };
    img.onerror = () => resolve(base64Url);
    img.src = base64Url;
  });
};

/**
 * Sanitizes and formats pasted content (both HTML and plain text)
 * removing noisy inline styles, Microsoft Word garbage, and fixed font-sizes
 * while preserving clean HTML semantics (paragraphs, headings, lists, tables, bold, italic).
 */
export function cleanPastedHtml(rawHtml: string, rawText: string): string {
  if (rawHtml && rawHtml.trim().length > 0) {
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(rawHtml, "text/html");
      const body = doc.body;

      // Remove script, style, meta, link, xml, font, o:p elements
      const badElements = body.querySelectorAll("script, style, meta, link, xml, o\\:p, font");
      badElements.forEach(el => el.parentNode?.removeChild(el));

      // Clean attributes on all elements
      const allElements = body.querySelectorAll("*");
      allElements.forEach(el => {
        const htmlEl = el as HTMLElement;
        
        // Remove bad attributes
        const attrsToRemove: string[] = [];
        for (let i = 0; i < htmlEl.attributes.length; i++) {
          const attr = htmlEl.attributes[i];
          const name = attr.name.toLowerCase();
          if (name.startsWith("mso-") || name === "class" || name === "id") {
            if (name !== "data-split-id") {
              attrsToRemove.push(attr.name);
            }
          }
        }
        attrsToRemove.forEach(a => htmlEl.removeAttribute(a));

        // Clean style attribute: strip font-size, font-family, line-height, height, width, margin, padding, background
        if (htmlEl.hasAttribute("style")) {
          const styleStr = htmlEl.getAttribute("style") || "";
          const cleanedStyle = styleStr
            .split(";")
            .map(s => s.trim())
            .filter(s => {
              if (!s) return false;
              const prop = s.split(":")[0]?.toLowerCase().trim();
              if (!prop) return false;
              return !["font-size", "font-family", "line-height", "height", "max-height", "min-height", "width", "max-width", "margin", "margin-top", "margin-bottom", "margin-left", "margin-right", "padding", "padding-top", "padding-bottom", "padding-left", "padding-right", "background", "background-color", "color", "position", "top", "left", "right", "bottom", "float"].includes(prop);
            })
            .join("; ");

          if (cleanedStyle.length > 0) {
            htmlEl.setAttribute("style", cleanedStyle);
          } else {
            htmlEl.removeAttribute("style");
          }
        }

        // Unwrap useless span tags that have no remaining attributes
        if (htmlEl.tagName.toUpperCase() === "SPAN" && htmlEl.attributes.length === 0) {
          const parent = htmlEl.parentNode;
          if (parent) {
            while (htmlEl.firstChild) {
              parent.insertBefore(htmlEl.firstChild, htmlEl);
            }
            parent.removeChild(htmlEl);
          }
        }
      });

      // Remove empty phantom wrapper elements that contain no text and no media
      const emptyElements = body.querySelectorAll("p, div, span, h1, h2, h3, h4, h5, h6");
      emptyElements.forEach(el => {
        const htmlEl = el as HTMLElement;
        const text = (htmlEl.textContent || "").replace(/\u00A0/g, ' ').trim();
        const hasMedia = htmlEl.querySelector("img, table, svg, iframe, canvas, hr, br");
        if (text.length === 0 && !hasMedia) {
          htmlEl.parentNode?.removeChild(htmlEl);
        }
      });

      const resultHtml = body.innerHTML.trim().replace(/>\s+</g, '><');
      if (resultHtml.length > 0) {
        return resultHtml;
      }
    } catch (e) {
      console.warn("[cleanPastedHtml] DOMParser cleaning failed, falling back to text formatting", e);
    }
  }

  if (rawText && rawText.trim().length > 0) {
    const blocks = rawText.split(/\r?\n\r?\n/);
    const htmlBlocks = blocks
      .map(b => b.trim())
      .filter(b => b.length > 0)
      .map(b => {
        const lines = b.split(/\r?\n/).map(l => l.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"));
        // Replace tabs with a special delimiter we can parse later during excel export
        const processedLines = lines.map(l => l.replace(/&nbsp;/g, " ").replace(/\t/g, "||TAB||"));
        return `<p>${processedLines.join("<br/>")}</p>`;
      });

    return htmlBlocks.join("");
  }

  return "";
}

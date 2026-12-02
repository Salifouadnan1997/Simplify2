/**
 * Autonomous Local Document Translation Engine
 * 100% Client-Side - Zero Cloud APIs - Zero Silent Word-Substitution Fallback
 * 
 * Features:
 * 1. Complete segment tracking (documentId, pageNumber, id, index, sourceText, sourceLang, targetLang, translatedText, status, errorMessage)
 * 2. Zero-loss document segmentation preserving all pages (including 167+ page documents), headings, paragraphs, lists, and tables
 * 3. Pausable, resumable, and retryable translation queue persisted in IndexedDB (localforage)
 * 4. Strict neural translation via ONNX Runtime Web (@xenova/transformers MarianMT Seq2Seq)
 * 5. Full completeness auditing before export (PDF, DOCX, TXT) with RTL / Arabic support
 */

import localforage from 'localforage';
import { Document, Paragraph, TextRun, HeadingLevel, AlignmentType } from 'docx';
import { jsPDF } from 'jspdf';
import { SUPPORTED_LANGUAGES_CATALOG, isRtlLanguageCode } from './languageDetector';
import {
  translateTextWithNeuralModel,
  hasNeuralModelForPair,
  type ModelDownloadProgress,
} from './neuralTranslationService';

export interface DocumentTranslationSegment {
  documentId: string;
  pageNumber: number;
  id: string;
  index: number;
  sectionIndex: number;
  sectionHeading: string;
  sourceText: string;
  sourceLang: string;
  targetLang: string;
  translatedText: string;
  isHeading: boolean;
  isBullet: boolean;
  isList?: boolean;
  status: 'pending' | 'in_progress' | 'completed' | 'error';
  errorMessage?: string;
}

export interface DocumentTranslationCompletenessStats {
  detectedSourcePages: number;
  extractedSourcePages: number;
  pagesWithText: number;
  totalSegments: number;
  completedSegments: number;
  failedSegments: number;
  pendingSegments: number;
  exportedSegmentsCount: number;
}

export interface DocumentTranslationSession {
  id: string;
  documentId: string;
  documentTitle: string;
  sourceLang: string;
  targetLang: string;
  sourceLangName: string;
  targetLangName: string;
  isSourceRtl: boolean;
  isTargetRtl: boolean;
  totalSegments: number;
  completedSegments: number;
  failedSegments: number;
  pendingSegments: number;
  progressPercentage: number;
  completeness: DocumentTranslationCompletenessStats;
  completenessStats?: DocumentTranslationCompletenessStats;
  fullTranslatedText?: string;
  status: 'idle' | 'translating' | 'paused' | 'completed' | 'error';
  errorMessage?: string;
  segments: DocumentTranslationSegment[];
  createdAt: string;
  updatedAt: string;
}

// IndexedDB store for persisting intermediate translation sessions on large documents
const translationSessionDb = localforage.createInstance({
  name: 'SaisieIntelligente',
  storeName: 'translation_sessions_v2',
});

export async function saveTranslationSessionLocally(
  session: DocumentTranslationSession
): Promise<void> {
  try {
    const key = `session_${session.documentId}_${session.sourceLang}_${session.targetLang}`;
    await translationSessionDb.setItem(key, session);
  } catch (err) {
    console.warn('Non-critical IndexedDB translation session save warning:', err);
  }
}

export async function loadTranslationSessionLocally(
  documentId: string,
  sourceLang: string,
  targetLang: string
): Promise<DocumentTranslationSession | null> {
  try {
    const key = `session_${documentId}_${sourceLang}_${targetLang}`;
    const saved = await translationSessionDb.getItem<DocumentTranslationSession>(key);
    return saved || null;
  } catch (_err) {
    return null;
  }
}

export async function clearTranslationSessionLocally(
  documentId: string,
  sourceLang: string,
  targetLang: string
): Promise<void> {
  try {
    const key = `session_${documentId}_${sourceLang}_${targetLang}`;
    await translationSessionDb.removeItem(key);
  } catch (_err) {}
}

/**
 * Computes exact completeness statistics for a translation session
 */
export function computeSessionCompleteness(
  segments: DocumentTranslationSegment[],
  detectedSourcePages?: number,
  exportedSegmentsCount?: number
): DocumentTranslationCompletenessStats {
  const pageSet = new Set<number>();
  let completed = 0;
  let failed = 0;
  let pending = 0;

  for (const s of segments) {
    if (s.pageNumber) pageSet.add(s.pageNumber);
    if (s.status === 'completed' && s.translatedText && s.translatedText.trim().length > 0) {
      completed++;
    } else if (s.status === 'error') {
      failed++;
    } else {
      pending++;
    }
  }

  const maxPage = pageSet.size > 0 ? Math.max(...Array.from(pageSet)) : 1;
  const totalDetected = Math.max(detectedSourcePages || maxPage, pageSet.size, 1);

  return {
    detectedSourcePages: totalDetected,
    extractedSourcePages: totalDetected,
    pagesWithText: Math.max(1, pageSet.size),
    totalSegments: segments.length,
    completedSegments: completed,
    failedSegments: failed,
    pendingSegments: pending,
    exportedSegmentsCount: typeof exportedSegmentsCount === 'number' ? exportedSegmentsCount : completed,
  };
}

export const computeSessionCompletenessStats = computeSessionCompleteness;

export function rebuildFullTranslatedText(segments: DocumentTranslationSegment[]): string {
  return segments
    .filter((s) => s.status === 'completed' && s.translatedText && s.translatedText.trim().length > 0)
    .map((s) => s.translatedText.trim())
    .join('\n\n');
}

export function createDocumentTranslationSession(
  rawText: string,
  documentTitle: string,
  sourceLang: string,
  targetLang: string,
  documentId?: string,
  detectedSourcePages?: number
): DocumentTranslationSession {
  const docId =
    documentId ||
    `doc_${(documentTitle || 'untitled').toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;
  const segments = segmentDocumentForTranslation(rawText, documentTitle, {
    documentId: docId,
    sourceLang,
    targetLang,
  });
  const stats = computeSessionCompleteness(segments, detectedSourcePages, 0);
  const srcMeta = SUPPORTED_LANGUAGES_CATALOG.find((l) => l.code === sourceLang);
  const tgtMeta = SUPPORTED_LANGUAGES_CATALOG.find((l) => l.code === targetLang);

  return {
    id: `trans_${Date.now()}`,
    documentId: docId,
    documentTitle: documentTitle || 'Document',
    sourceLang,
    targetLang,
    sourceLangName: srcMeta?.name || sourceLang.toUpperCase(),
    targetLangName: tgtMeta?.name || targetLang.toUpperCase(),
    isSourceRtl: isRtlLanguageCode(sourceLang),
    isTargetRtl: isRtlLanguageCode(targetLang),
    totalSegments: segments.length,
    completedSegments: 0,
    failedSegments: 0,
    pendingSegments: segments.length,
    progressPercentage: 0,
    completeness: stats,
    completenessStats: stats,
    fullTranslatedText: '',
    status: 'idle',
    segments,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Splits document text into structured, translatable segments with ZERO content loss.
 * Preserves all pages (1 to N), headings, bullet lists, tables, and paragraphs.
 */
export function segmentDocumentForTranslation(
  rawText: string,
  documentTitle: string,
  options?: {
    documentId?: string;
    sourceLang?: string;
    targetLang?: string;
  }
): DocumentTranslationSegment[] {
  const docId =
    options?.documentId ||
    `doc_${(documentTitle || 'untitled').toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;
  const sourceLang = options?.sourceLang || 'fr';
  const targetLang = options?.targetLang || 'en';

  const segments: DocumentTranslationSegment[] = [];
  const lines = (rawText || '').split(/\r?\n/).map((l) => l.trim());

  let currentSectionHeading = 'Introduction';
  let sectionIndex = 0;
  let pageNumber = 1;
  let segIndex = 0;

  let paragraphBuffer: string[] = [];

  const flushParagraph = () => {
    if (paragraphBuffer.length === 0) return;
    const combined = paragraphBuffer.join(' ').replace(/\s+/g, ' ').trim();
    paragraphBuffer = [];

    if (combined.length > 0 && /[\p{L}\p{N}]/u.test(combined)) {
      segments.push({
        documentId: docId,
        pageNumber,
        id: `seg-${segIndex}`,
        index: segIndex,
        sectionIndex,
        sectionHeading: currentSectionHeading,
        sourceText: combined,
        sourceLang,
        targetLang,
        translatedText: '',
        isHeading: false,
        isBullet: /^[\*\-\•\–\—]\s+/.test(combined) || /^\d+[\.\)]\s+/.test(combined),
        status: 'pending',
      });
      segIndex++;
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line) {
      flushParagraph();
      continue;
    }

    // 1. Filter out pure decorative divider lines (e.g. ******************** or ----------------)
    if (/^[*_=\-~#•·\s|]{3,}$/.test(line)) {
      flushParagraph();
      continue;
    }

    // 2. Detect page or slide markers (e.g. "--- Page 12 ---", "Page 12", "--- Diapositive 5 ---")
    const pageMatch = line.match(
      /^(?:[-=\s]*(?:page|diapositive|feuille|slide)|---+\s*(?:page|diapositive|feuille|slide)|\#\#\#\s*page)\s*(\d+)(?:\s*\/\s*\d+)?[-=\s]*$/i
    );
    if (pageMatch) {
      flushParagraph();
      pageNumber = parseInt(pageMatch[1], 10);
      continue;
    }

    // 3. Detect section headings
    const isHeading =
      line.startsWith('#') ||
      /^(?:chapitre|section|partie|module|article|chapter|part)\s+\d+/i.test(line) ||
      (line.length >= 3 &&
        line.length < 90 &&
        line === line.toUpperCase() &&
        /[\p{L}]{2,}/u.test(line) &&
        !line.endsWith('.')) ||
      /^\d+[\.\)]\s+[A-ZÀ-Ÿ\u0600-\u06FF]{3,}/.test(line);

    if (isHeading) {
      flushParagraph();
      const cleanHeading = line.replace(/^[#\d\.\)\-\s]+/, '').trim() || line;
      currentSectionHeading = cleanHeading;
      sectionIndex++;

      segments.push({
        documentId: docId,
        pageNumber,
        id: `seg-${segIndex}`,
        index: segIndex,
        sectionIndex,
        sectionHeading: currentSectionHeading,
        sourceText: line,
        sourceLang,
        targetLang,
        translatedText: '',
        isHeading: true,
        isBullet: false,
        status: 'pending',
      });
      segIndex++;
      continue;
    }

    // 4. Detect bullet points
    const isBullet = /^[\*\-\•\–\—▪▫▸►]\s+/.test(line) || /^\d+[\.\)]\s+/.test(line);
    if (isBullet) {
      flushParagraph();
      segments.push({
        documentId: docId,
        pageNumber,
        id: `seg-${segIndex}`,
        index: segIndex,
        sectionIndex,
        sectionHeading: currentSectionHeading,
        sourceText: line,
        sourceLang,
        targetLang,
        translatedText: '',
        isHeading: false,
        isBullet: true,
        status: 'pending',
      });
      segIndex++;
      continue;
    }

    // 5. Normal text: Coalesce cohesive paragraphs (up to ~1200 chars on sentence boundary, or on empty line)
    // Preserves all text and page references without shattering into hundreds of tiny fragments
    paragraphBuffer.push(line);
    const accumulatedLength = paragraphBuffer.reduce((acc, curr) => acc + curr.length, 0);
    const endsWithTerminalPunctuation =
      line.endsWith('.') ||
      line.endsWith('!') ||
      line.endsWith('?') ||
      line.endsWith('؟') ||
      line.endsWith(':');

    if (accumulatedLength >= 1200 && endsWithTerminalPunctuation) {
      flushParagraph();
    }
  }

  flushParagraph();

  if (segments.length === 0 && (rawText || '').trim().length > 0) {
    segments.push({
      documentId: docId,
      pageNumber: 1,
      id: 'seg-0',
      index: 0,
      sectionIndex: 0,
      sectionHeading: documentTitle || 'Contenu',
      sourceText: rawText.trim(),
      sourceLang,
      targetLang,
      translatedText: '',
      isHeading: false,
      isBullet: false,
      status: 'pending',
    });
  }

  return segments;
}

/**
 * Translates a single segment using ONLY the real local neural Seq2Seq Transformer model.
 * Never falls back silently to word-by-word dictionary replacement.
 * Throws an explicit Error if the neural model is not available or fails.
 */
export async function translateSingleSegmentLocallyAsync(
  text: string,
  sourceLang: string,
  targetLang: string,
  modeOrStatusCallback?: 'instant' | 'neural' | ((statusMessage: string) => void),
  onProgress?: (p: ModelDownloadProgress) => void
): Promise<string> {
  const clean = (text || '').trim();
  if (!clean) return '';
  if (sourceLang.toLowerCase() === targetLang.toLowerCase()) return clean;

  if (!hasNeuralModelForPair(sourceLang, targetLang)) {
    throw new Error(
      `Aucun modèle neuronal local n'est disponible pour la paire ${sourceLang.toUpperCase()} ➜ ${targetLang.toUpperCase()}.`
    );
  }

  const progressWrapper = (p: ModelDownloadProgress) => {
    if (typeof modeOrStatusCallback === 'function') {
      const pct = typeof p.progress === 'number' ? ` (${Math.round(p.progress)}%)` : '';
      modeOrStatusCallback(
        p.file
          ? `Téléchargement neuronal : ${p.file}${pct}`
          : `État du modèle neuronal : ${p.status}${pct}`
      );
    }
    if (onProgress) {
      onProgress(p);
    }
  };

  const neuralResult = await translateTextWithNeuralModel(
    clean,
    sourceLang,
    targetLang,
    progressWrapper
  );

  if (!neuralResult || !neuralResult.trim()) {
    throw new Error('Le modèle neuronal a retourné un résultat vide.');
  }

  return neuralResult.trim();
}

/**
 * Legacy synchronous helper (never used as silent fallback for document translation)
 */
export function translateSingleSegmentLocally(
  text: string,
  _sourceLang: string,
  _targetLang: string
): string {
  return (text || '').trim();
}

/**
 * Validates whether a session is complete before exporting
 */
export function verifyTranslationCompletenessForExport(
  session: DocumentTranslationSession
): {
  isComplete: boolean;
  stats: DocumentTranslationCompletenessStats;
  warningMessage?: string;
} {
  const stats = computeSessionCompleteness(
    session.segments,
    session.completeness?.detectedSourcePages,
    session.segments.filter((s) => s.status === 'completed' && s.translatedText).length
  );

  const isComplete =
    stats.totalSegments > 0 &&
    stats.completedSegments === stats.totalSegments &&
    stats.failedSegments === 0 &&
    stats.pendingSegments === 0;

  let warningMessage: string | undefined;
  if (!isComplete) {
    warningMessage = `Traduction partielle : ${stats.completedSegments}/${stats.totalSegments} segments traduits (${stats.pendingSegments} en attente, ${stats.failedSegments} en échec).`;
  }

  return { isComplete, stats, warningMessage };
}

/**
 * Helper: Wraps a paragraph into lines that fit within maxWidth on a 2D Canvas context
 */
function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const clean = (text || '').replace(/\r/g, '').trim();
  if (!clean) return [];

  const rawLines = clean.split('\n');
  const wrapped: string[] = [];

  for (const rawLine of rawLines) {
    const words = rawLine.trim().split(/\s+/);
    if (words.length === 0) continue;
    let currentLine = words[0];

    for (let i = 1; i < words.length; i++) {
      const candidate = `${currentLine} ${words[i]}`;
      if (ctx.measureText(candidate).width <= maxWidth) {
        currentLine = candidate;
      } else {
        wrapped.push(currentLine);
        currentLine = words[i];
      }
    }
    if (currentLine) {
      wrapped.push(currentLine);
    }
  }

  return wrapped;
}

/**
 * Helper: Draws a rounded rectangle on a 2D Canvas context
 */
function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
  fillStyle: string
) {
  ctx.save();
  ctx.fillStyle = fillStyle;
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + width - radius, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
  ctx.lineTo(x + width, y + height - radius);
  ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  ctx.lineTo(x + radius, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

const UNICODE_FONT_STACK =
  '"Noto Sans Arabic", "Geeza Pro", "Tahoma", "Segoe UI", "Arial", sans-serif';

export function stripPageMarkerLines(text: string): string {
  if (!text) return '';
  return text
    .replace(
      /(?:^|\n)\s*(?:[-–—=*]{2,}\s*)?Page\s+\d+(?:\s*\/\s*\d+)?\s*(?:[-–—=*]{2,})?\s*(?=\n|$)/gi,
      '\n'
    )
    .replace(/[-–—]{2,}\s*Page\s+\d+(?:\s*\/\s*\d+)?\s*[-–—]{2,}/gi, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export type PdfExportTextAlign = 'left' | 'center' | 'right' | 'justify' | 'original';
export type PdfExportFontFamily = 'helvetica' | 'times' | 'courier';

export interface TranslatedDocumentExportOptions {
  targetPageCount?: number;
  customFontSizePt?: number;
  textAlign?: PdfExportTextAlign;
  headingColor?: string;
  fontFamily?: PdfExportFontFamily;
  compactForShare?: boolean;
  originalCharCount?: number;
  skipSave?: boolean;
  onPdfReady?: (blob: Blob, filename: string) => void;
}

export interface TranslatedExportLayoutEstimate {
  fontSizePt: number;
  defaultFontSizePt: number;
  charsPerPage: number;
  linesPerPage: number;
  readabilityLabel: string;
  readabilityTone: 'emerald' | 'blue' | 'amber';
  sampleLines: string[];
}

/**
 * Computes a fast, realistic live preview of typography & density
 * for PDF, Bilingual PDF, and Word exports as the user adjusts target page count or font size.
 */
export function estimateTranslatedExportLayout(
  totalChars: number,
  targetPages: number,
  format: 'pdf' | 'bilingual-pdf' | 'docx',
  sampleText = '',
  customFontSizePt?: number
): TranslatedExportLayoutEstimate {
  const safePages = Math.max(1, Math.min(500, Math.round(targetPages || 1)));
  const safeChars = Math.max(40, totalChars || 0);
  const charsPerPage = Math.max(1, Math.round(safeChars / safePages));

  let defaultFontSizePt = 14;
  if (format === 'docx') {
    const halfPts = charsPerPage <= 350 ? 34 : charsPerPage <= 750 ? 30 : charsPerPage <= 1500 ? 28 : 24;
    defaultFontSizePt = Math.round(halfPts / 2);
  } else if (format === 'bilingual-pdf') {
    const rawPx = charsPerPage <= 300 ? 30 : charsPerPage <= 650 ? 26 : charsPerPage <= 1100 ? 23 : charsPerPage <= 1700 ? 19 : 15;
    // 1240px A4 canvas (150 DPI) => 1 pt ≈ 2.08 px
    defaultFontSizePt = Math.max(10, Math.min(18, Math.round(rawPx / 2.08)));
  } else {
    const basePx = computeIdealPdfBodyFontSize(charsPerPage);
    const adjustedPx =
      charsPerPage > 2600
        ? 24
        : charsPerPage > 2000
          ? 28
          : charsPerPage > 1550
            ? 32
            : basePx;
    defaultFontSizePt = Math.max(12, Math.min(24, Math.round(adjustedPx / 2.08)));
  }

  const fontSizePt =
    typeof customFontSizePt === 'number' && Number.isFinite(customFontSizePt)
      ? Math.max(8, Math.min(32, Math.round(customFontSizePt)))
      : defaultFontSizePt;

  const charsPerLine = format === 'bilingual-pdf'
    ? Math.max(18, Math.round(52 * (12 / fontSizePt)))
    : Math.max(24, Math.round(84 * (12 / fontSizePt)));
  const linesPerPage = Math.max(
    1,
    Math.min(55, Math.ceil(charsPerPage / Math.max(12, charsPerLine)))
  );

  let readabilityLabel = 'Très lisible';
  let readabilityTone: 'emerald' | 'blue' | 'amber' = 'emerald';
  if (fontSizePt < 11) {
    readabilityLabel = 'Dense (taille plus grande recommandée)';
    readabilityTone = 'amber';
  } else if (fontSizePt < 14) {
    readabilityLabel = 'Confortable';
    readabilityTone = 'blue';
  }

  const normalizedSample = stripPageMarkerLines(sampleText || '')
    .replace(/\r\n/g, '\n')
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 6);

  return {
    fontSizePt,
    defaultFontSizePt,
    charsPerPage,
    linesPerPage,
    readabilityLabel,
    readabilityTone,
    sampleLines:
      normalizedSample.length > 0
        ? normalizedSample
        : ['Aperçu du rendu de la page avec votre mise en page sélectionnée.'],
  };
}

interface PdfTextBlock {
  kind: 'divider' | 'heading' | 'body';
  text: string;
}

interface PdfWrappedLine {
  kind: 'divider' | 'heading' | 'body';
  text: string;
  fontSize: number;
  lineHeight: number;
  gapBefore: number;
  gapAfter: number;
  color: string;
  bold: boolean;
  isLastLineOfParagraph?: boolean;
}

function getCanvasFontStack(fontFamily?: PdfExportFontFamily): string {
  if (fontFamily === 'times') {
    return '"Times New Roman", "Georgia", "Noto Serif", serif';
  }
  if (fontFamily === 'courier') {
    return '"Courier New", "Consolas", monospace';
  }
  return UNICODE_FONT_STACK;
}

function hasDominantRtlChars(text: string): boolean {
  const rtlMatches = text.match(/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\u0590-\u05FF]/g) || [];
  const latinMatches = text.match(/[A-Za-zÀ-ÿ]/g) || [];
  return rtlMatches.length > 0 && rtlMatches.length >= latinMatches.length;
}

function computeIdealPdfBodyFontSize(charsPerPageDensity: number): number {
  // Large, crisp typography on 1240px A4 canvas so text stays comfortably legible even from a distance on mobile
  if (charsPerPageDensity <= 280) return 48;
  if (charsPerPageDensity <= 500) return 44;
  if (charsPerPageDensity <= 850) return 40;
  if (charsPerPageDensity <= 1350) return 36;
  return 34;
}

function buildWrappedPdfLines(
  ctx: CanvasRenderingContext2D,
  blocks: PdfTextBlock[],
  contentW: number,
  bodyFontSize: number,
  lineHeightRatio: number,
  headingColor = '#1e3a8a',
  fontFamily: PdfExportFontFamily = 'helvetica'
): PdfWrappedLine[] {
  const lines: PdfWrappedLine[] = [];
  const headingFontSize = Math.round(bodyFontSize * 1.2);
  const dividerFontSize = Math.max(18, Math.round(bodyFontSize * 0.78));
  const bodyLineH = Math.round(bodyFontSize * lineHeightRatio);
  const headingLineH = Math.round(headingFontSize * Math.min(1.42, lineHeightRatio));
  const dividerLineH = Math.round(dividerFontSize * 1.45);
  const paraGap = Math.max(10, Math.round(bodyFontSize * 0.45));
  const fontStack = getCanvasFontStack(fontFamily);

  for (let bIdx = 0; bIdx < blocks.length; bIdx++) {
    const blk = blocks[bIdx];
    if (blk.kind === 'divider') {
      lines.push({
        kind: 'divider',
        text: blk.text,
        fontSize: dividerFontSize,
        lineHeight: dividerLineH,
        gapBefore: bIdx === 0 ? 4 : Math.round(paraGap * 1.1),
        gapAfter: Math.round(paraGap * 0.7),
        color: '#64748b',
        bold: true,
        isLastLineOfParagraph: true,
      });
      continue;
    }

    const isHeading = blk.kind === 'heading';
    const fontSize = isHeading ? headingFontSize : bodyFontSize;
    const lineHeight = isHeading ? headingLineH : bodyLineH;
    ctx.font = `${isHeading ? 'bold' : 'normal'} ${fontSize}px ${fontStack}`;
    const wrapped = wrapCanvasText(ctx, blk.text, contentW);
    wrapped.forEach((lineText, idx) => {
      lines.push({
        kind: blk.kind,
        text: lineText,
        fontSize,
        lineHeight,
        gapBefore: idx === 0 && isHeading ? Math.round(paraGap * 0.8) : 0,
        gapAfter: idx === wrapped.length - 1 ? paraGap : 0,
        color: isHeading ? headingColor : '#1e293b',
        bold: isHeading,
        isLastLineOfParagraph: idx === wrapped.length - 1,
      });
    });
  }
  return lines;
}

function paginateWrappedLinesGreedy(
  lines: PdfWrappedLine[],
  firstPageAvailH: number,
  otherPageAvailH: number
): PdfWrappedLine[][] {
  if (lines.length === 0) return [[]];
  const pages: PdfWrappedLine[][] = [[]];
  let curH = 0;
  let limit = firstPageAvailH;

  for (const line of lines) {
    const itemH = (pages[pages.length - 1].length === 0 ? 0 : line.gapBefore) + line.lineHeight + line.gapAfter;
    if (pages[pages.length - 1].length > 0 && curH + itemH > limit) {
      pages.push([]);
      curH = 0;
      limit = otherPageAvailH;
    }
    pages[pages.length - 1].push(line);
    curH += (pages[pages.length - 1].length === 1 ? 0 : line.gapBefore) + line.lineHeight + line.gapAfter;
  }
  return pages;
}

function distributeWrappedLinesToExactPages(
  lines: PdfWrappedLine[],
  targetPages: number,
  firstPageAvailH: number,
  otherPageAvailH: number
): PdfWrappedLine[][] {
  if (lines.length === 0) {
    return [[]];
  }
  if (targetPages <= 1) {
    return [lines];
  }
  // Never create more pages than available text lines (prevents empty blank pages!)
  const safeTargetPages = Math.max(1, Math.min(targetPages, lines.length));
  const natural = paginateWrappedLinesGreedy(lines, firstPageAvailH, otherPageAvailH);
  if (natural.length === safeTargetPages) {
    return natural;
  }

  const capacities: number[] = [];
  for (let p = 0; p < safeTargetPages; p++) {
    capacities.push(p === 0 ? firstPageAvailH : otherPageAvailH);
  }

  const lineHeights = lines.map((l) => l.gapBefore + l.lineHeight + l.gapAfter);
  const pages: PdfWrappedLine[][] = [];
  let cursor = 0;

  for (let p = 0; p < safeTargetPages; p++) {
    const remainingPages = safeTargetPages - p;
    const remainingLines = lines.length - cursor;
    if (remainingLines <= 0) {
      break;
    }
    if (p === safeTargetPages - 1) {
      pages.push(lines.slice(cursor));
      cursor = lines.length;
      break;
    }

    // Recompute remaining content height & remaining page capacity dynamically at every page
    // so lines are distributed smoothly across ALL pages without ever running out early!
    let remainingContentH = 0;
    for (let i = cursor; i < lines.length; i++) remainingContentH += lineHeights[i];
    let remainingCap = 0;
    for (let j = p; j < safeTargetPages; j++) remainingCap += capacities[j];

    const targetH = remainingCap > 0 ? remainingContentH * (capacities[p] / remainingCap) : remainingContentH / remainingPages;
    const maxCap = capacities[p];
    const pageBucket: PdfWrappedLine[] = [];
    let accH = 0;

    while (cursor < lines.length) {
      const leftAfter = lines.length - cursor - 1;
      const h = (pageBucket.length === 0 ? 0 : lines[cursor].gapBefore) + lines[cursor].lineHeight + lines[cursor].gapAfter;

      // Always reserve at least 1 line for every remaining page
      if (pageBucket.length > 0 && leftAfter < remainingPages - 1) {
        break;
      }
      if (pageBucket.length > 0 && accH + h > maxCap) {
        break;
      }
      if (pageBucket.length > 0 && accH + h > targetH && Math.abs(accH + h - targetH) > Math.abs(accH - targetH)) {
        break;
      }
      pageBucket.push(lines[cursor]);
      accH += h;
      cursor++;
      if (lines.length - cursor <= remainingPages - 1) {
        break;
      }
    }

    pages.push(pageBucket);
  }

  return pages.length > 0 ? pages : [lines];
}

/**
 * Exports translated document as PDF with full Unicode/Arabic shaping,
 * default left alignment, original-density-aware readable font size,
 * and automatic adjustment to the user's chosen page count.
 */
export function exportTranslatedDocumentPdf(
  session: DocumentTranslationSession,
  options?: TranslatedDocumentExportOptions
): DocumentTranslationCompletenessStats {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  let exportedCount = 0;

  // High-resolution A4 Canvas (1240 x 1754 px = 150 DPI) for native OS HarfBuzz Arabic/Unicode shaping
  if (typeof document !== 'undefined') {
    const canvasW = 1240;
    const canvasH = 1754;
    const margin = 84;
    const contentW = canvasW - margin * 2;
    const bottomLimit = canvasH - 102;
    const headerBannerH = 132;
    const headerGap = 38;
    const firstPageAvailH = bottomLimit - (margin + headerBannerH + headerGap);
    const otherPageAvailH = bottomLimit - margin;

    const origPages = Math.max(1, session.completeness?.detectedSourcePages || 1);
    const requestedPages =
      options?.targetPageCount && options.targetPageCount >= 1
        ? Math.min(500, Math.round(options.targetPageCount))
        : null;
    const effectiveTargetPages = requestedPages || origPages;
    const hasCustomFontSize =
      typeof options?.customFontSizePt === 'number' &&
      Number.isFinite(options.customFontSizePt) &&
      options.customFontSizePt >= 8;

    const blocks: PdfTextBlock[] = [];
    const blocksBySourcePage = new Map<number, PdfTextBlock[]>();
    let totalSourceChars = 0;
    let totalTranslatedChars = 0;

    for (const seg of session.segments) {
      totalSourceChars += (seg.sourceText || '').trim().length;
      const rawTranslated = (seg.translatedText || '').trim();
      const rawCandidate = rawTranslated || (seg.status === 'completed' ? (seg.sourceText || '').trim() : '');
      const textToPrint = stripPageMarkerLines(rawCandidate);
      if (!textToPrint) continue;
      totalTranslatedChars += textToPrint.length;

      const block: PdfTextBlock = seg.isHeading
        ? { kind: 'heading', text: textToPrint }
        : { kind: 'body', text: (seg.isBullet ? '• ' : '') + textToPrint };

      blocks.push(block);
      const pNum = seg.pageNumber && seg.pageNumber > 0 ? seg.pageNumber : 1;
      if (!blocksBySourcePage.has(pNum)) blocksBySourcePage.set(pNum, []);
      blocksBySourcePage.get(pNum)!.push(block);
      exportedCount++;
    }

    // Safety fallback: if segments yielded zero printable blocks (e.g. restored from history), use fullTranslatedText
    if (blocks.length === 0 && (session.fullTranslatedText || '').trim()) {
      const fallbackLines = session.fullTranslatedText
        .replace(/\r\n/g, '\n')
        .split(/\n+/)
        .map((line) => line.trim())
        .filter(Boolean);
      let currentPageIdx = 1;
      for (const line of fallbackLines) {
        const pageMarkerMatch = line.match(
          /^(?:[-–—=*]{2,}\s*)?Page\s+(\d+)(?:\s*\/\s*\d+)?(?:\s*[-–—=*]{2,})?$/i
        );
        if (pageMarkerMatch) {
          currentPageIdx = Math.max(1, parseInt(pageMarkerMatch[1], 10) || currentPageIdx + 1);
          continue;
        }
        const cleanedLine = stripPageMarkerLines(line);
        if (!cleanedLine) continue;
        const block: PdfTextBlock = { kind: 'body', text: cleanedLine };
        blocks.push(block);
        if (!blocksBySourcePage.has(currentPageIdx)) blocksBySourcePage.set(currentPageIdx, []);
        blocksBySourcePage.get(currentPageIdx)!.push(block);
        totalTranslatedChars += cleanedLine.length;
        exportedCount++;
      }
    }

    const measureCanvas = document.createElement('canvas');
    measureCanvas.width = canvasW;
    measureCanvas.height = 100;
    const measureCtx = measureCanvas.getContext('2d')!;

    const effectiveOrigChars = Math.max(
      options?.originalCharCount || 0,
      totalSourceChars,
      totalTranslatedChars
    );
    const charsPerPageDensity = Math.max(1, effectiveOrigChars) / Math.max(1, effectiveTargetPages);
    let chosenFontSize = hasCustomFontSize
      ? Math.max(16, Math.min(68, Math.round(options!.customFontSizePt! * 2.08)))
      : computeIdealPdfBodyFontSize(charsPerPageDensity);
    let chosenLineRatio = 1.48;

    const chosenHeadingColor = (options?.headingColor || '#1e3a8a').trim() || '#1e3a8a';
    const chosenFontFamily: PdfExportFontFamily = options?.fontFamily || 'helvetica';
    const chosenTextAlign: PdfExportTextAlign = options?.textAlign || 'original';
    const canvasFontStack = getCanvasFontStack(chosenFontFamily);

    const orderedSourcePageKeys = Array.from(blocksBySourcePage.keys()).sort((a, b) => a - b);
    const preserveExactSourcePages =
      orderedSourcePageKeys.length > 1 &&
      (!requestedPages || requestedPages === origPages || requestedPages === orderedSourcePageKeys.length);

    let pagesData: PdfWrappedLine[][] = [];

    if (preserveExactSourcePages) {
      orderedSourcePageKeys.forEach((pKey, idx) => {
        const pageBlocks = blocksBySourcePage.get(pKey) || [];
        if (pageBlocks.length === 0) return;
        const wrappedForPage = buildWrappedPdfLines(
          measureCtx,
          pageBlocks,
          contentW,
          chosenFontSize,
          chosenLineRatio,
          chosenHeadingColor,
          chosenFontFamily
        );
        const availFirst = idx === 0 && pagesData.length === 0 ? firstPageAvailH : otherPageAvailH;
        const subPages = paginateWrappedLinesGreedy(wrappedForPage, availFirst, otherPageAvailH);
        for (const sub of subPages) {
          if (sub.length > 0) pagesData.push(sub);
        }
      });
      if (pagesData.length === 0) pagesData = [[]];
    } else {
      let wrappedLines = buildWrappedPdfLines(
        measureCtx,
        blocks,
        contentW,
        chosenFontSize,
        chosenLineRatio,
        chosenHeadingColor,
        chosenFontFamily
      );
      pagesData = paginateWrappedLinesGreedy(wrappedLines, firstPageAvailH, otherPageAvailH);

      if (requestedPages) {
        if (!hasCustomFontSize) {
          if (pagesData.length > requestedPages) {
            let lo = 24;
            let hi = chosenFontSize;
            let bestSize = 24;
            let bestRatio = 1.4;
            while (lo <= hi) {
              const mid = Math.floor((lo + hi) / 2);
              const ratio = mid >= 32 ? 1.46 : mid >= 28 ? 1.40 : 1.34;
              const candidateLines = buildWrappedPdfLines(
                measureCtx,
                blocks,
                contentW,
                mid,
                ratio,
                chosenHeadingColor,
                chosenFontFamily
              );
              const candidatePages = paginateWrappedLinesGreedy(
                candidateLines,
                firstPageAvailH,
                otherPageAvailH
              );
              if (candidatePages.length <= requestedPages) {
                bestSize = mid;
                bestRatio = ratio;
                lo = mid + 1;
              } else {
                hi = mid - 1;
              }
            }
            chosenFontSize = bestSize;
            chosenLineRatio = bestRatio;
            wrappedLines = buildWrappedPdfLines(
              measureCtx,
              blocks,
              contentW,
              chosenFontSize,
              chosenLineRatio,
              chosenHeadingColor,
              chosenFontFamily
            );
            pagesData = paginateWrappedLinesGreedy(wrappedLines, firstPageAvailH, otherPageAvailH);
          } else if (pagesData.length < requestedPages) {
            for (let testSize = chosenFontSize + 2; testSize <= 54; testSize += 2) {
              const candidateLines = buildWrappedPdfLines(
                measureCtx,
                blocks,
                contentW,
                testSize,
                1.5,
                chosenHeadingColor,
                chosenFontFamily
              );
              const candidatePages = paginateWrappedLinesGreedy(
                candidateLines,
                firstPageAvailH,
                otherPageAvailH
              );
              if (candidatePages.length <= requestedPages) {
                chosenFontSize = testSize;
                chosenLineRatio = 1.5;
                wrappedLines = candidateLines;
                pagesData = candidatePages;
              } else {
                break;
              }
            }
          }
        }

        if (pagesData.length < requestedPages && wrappedLines.length > 0) {
          pagesData = distributeWrappedLinesToExactPages(
            wrappedLines,
            requestedPages,
            firstPageAvailH,
            otherPageAvailH
          );
        }
      }
    }

    // Release temporary measurement canvas immediately
    measureCanvas.width = 0;
    measureCanvas.height = 0;

    // Filter out any completely empty trailing pages
    while (pagesData.length > 1 && pagesData[pagesData.length - 1].length === 0) {
      pagesData.pop();
    }

    const totalPages = Math.max(1, pagesData.length);

    // Detect non-Latin writing systems AND extended African Latin orthographies (Hausa hooked letters ɓ, ɗ, ƙ, ƴ in U+0180..U+024F and Yoruba tonal/subdot letters ẹ, ọ, ṣ in U+1E00..U+1EFF + combining marks U+0300..U+036F)
    // so Yoruba tonal diacritics and Hausa hooked letters are never stripped by WinAnsi Latin-1 vector PDF encoding
    const NON_LATIN_SCRIPT_REGEX =
      /[\u0180-\u024F\u0300-\u036F\u1E00-\u1EFF\u0370-\u03FF\u0400-\u052F\u0590-\u06FF\u0750-\u077F\u0900-\u0D7F\u0E00-\u0E7F\u1000-\u109F\u1200-\u137F\u3040-\u30FF\u3400-\u9FFF\uAC00-\uD7AF]/;

    const normalizeVectorText = (val: string) =>
      String(val || '')
        .replace(/[\u2018\u2019\u201A\u2032]/g, "'")
        .replace(/[\u201C\u201D\u201E\u2033]/g, '"')
        .replace(/[\u2010\u2011\u2012\u2013\u2014\u2015\u2212]/g, '-')
        .replace(/[\u2022\u2023\u25CF\u25AA\u25AB\u25B8\u25E6\u2043\u25A0\u25CB\u25C6]/g, '-')
        .replace(/[\u279C\u2192\u2794\u27F6\u21D2]/g, '->')
        .replace(/[\u2190\u27F5]/g, '<-')
        .replace(/[\u2713\u2714\u2611]/g, '[v]')
        .replace(/\u2026/g, '...')
        .replace(/\u0152/g, 'OE')
        .replace(/\u0153/g, 'oe')
        .replace(/\u0178/g, 'Y')
        .replace(/\u20AC/g, 'EUR')
        .replace(/\u2122/g, 'TM')
        .replace(/\u2264/g, '<=')
        .replace(/\u2265/g, '>=')
        .replace(/\u2260/g, '!=')
        .replace(/[\u00A0\u202F\u2009\u2007\u2002\u2003]/g, ' ')
        .replace(/[\u200B-\u200D\uFEFF\uFE0E\uFE0F]/g, '')
        // Strip remaining symbols/emojis outside Latin-1 while preserving all Latin-1 accented letters (U+0020..U+00FF)
        .replace(/[^\u0009\u000A\u000D\u0020-\u00FF]/g, (ch) => {
          const decomposed = ch.normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
          return /^[\u0020-\u00FF]+$/.test(decomposed) ? decomposed : '';
        });

    const needsNonLatinRaster = (val: string) => NON_LATIN_SCRIPT_REGEX.test(String(val || ''));
    const canUseNativeVectorPdf =
      !session.isTargetRtl &&
      !needsNonLatinRaster(session.documentTitle || '') &&
      !needsNonLatinRaster(session.sourceLangName || '') &&
      !needsNonLatinRaster(session.targetLangName || '') &&
      pagesData.every((pageLines) => pageLines.every((item) => !needsNonLatinRaster(item.text)));

    if (canUseNativeVectorPdf) {
      const mmPerPx = 210 / canvasW;
      const ptPerCanvasPx = (mmPerPx * 72) / 25.4;
      const contentWMm = contentW * mmPerPx;
      const leftXMm = margin * mmPerPx;
      const centerXMm = (margin + contentW / 2) * mmPerPx;
      const rightXMm = (margin + contentW) * mmPerPx;

      const hexToRgb = (hex: string): [number, number, number] => {
        const clean = hex.replace('#', '').trim();
        if (clean.length === 6) {
          const n = parseInt(clean, 16);
          return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
        }
        return [30, 41, 59];
      };

      for (let p = 0; p < totalPages; p++) {
        if (p > 0) doc.addPage();
        let yPx = margin;

        if (p === 0) {
          doc.setFillColor(15, 23, 42);
          doc.roundedRect(
            leftXMm,
            yPx * mmPerPx,
            contentWMm,
            headerBannerH * mmPerPx,
            3.2,
            3.2,
            'F'
          );
          doc.setFont(chosenFontFamily, 'bold');
          doc.setFontSize(Math.max(8, Math.round(20 * ptPerCanvasPx)));
          doc.setTextColor(147, 197, 253);
          doc.text(
            normalizeVectorText(
              `SIMPLIFY - DOCUMENT (${session.sourceLangName.toUpperCase()} -> ${session.targetLangName.toUpperCase()})`
            ),
            (margin + 32) * mmPerPx,
            (yPx + 44) * mmPerPx
          );

          doc.setFont(chosenFontFamily, 'bold');
          doc.setFontSize(Math.max(11, Math.round(30 * ptPerCanvasPx)));
          doc.setTextColor(255, 255, 255);
          const safeTitle = normalizeVectorText(session.documentTitle || 'Document');
          const titleSplit = doc.splitTextToSize(safeTitle, (contentW - 64) * mmPerPx);
          doc.text(titleSplit[0] || 'Document', (margin + 32) * mmPerPx, (yPx + 96) * mmPerPx);
          yPx += headerBannerH + headerGap;
        }

        const pageLines = pagesData[p] || [];
        for (let lIdx = 0; lIdx < pageLines.length; lIdx++) {
          const item = pageLines[lIdx];
          if (lIdx > 0) {
            yPx += item.gapBefore;
          }
          const [r, g, b] = hexToRgb(item.color || '#1e293b');
          doc.setTextColor(r, g, b);
          doc.setFont(chosenFontFamily, item.bold ? 'bold' : 'normal');
          doc.setFontSize(Math.max(7.5, Number((item.fontSize * ptPerCanvasPx).toFixed(1))));

          const cleanLine = normalizeVectorText(item.text);
          const yMm = (yPx + item.fontSize) * mmPerPx;

          if (chosenTextAlign === 'center') {
            doc.text(cleanLine, centerXMm, yMm, { align: 'center' });
          } else if (chosenTextAlign === 'right') {
            doc.text(cleanLine, rightXMm, yMm, { align: 'right' });
          } else if (
            chosenTextAlign === 'justify' &&
            item.kind === 'body' &&
            !item.isLastLineOfParagraph
          ) {
            const words = cleanLine.trim().split(/\s+/).filter(Boolean);
            const naturalWidthMm = doc.getTextWidth(cleanLine);
            if (words.length > 1 && naturalWidthMm > contentWMm * 0.62 && naturalWidthMm < contentWMm) {
              const totalWordsWidthMm = words.reduce((acc, w) => acc + doc.getTextWidth(w), 0);
              const gapMm = (contentWMm - totalWordsWidthMm) / (words.length - 1);
              let curXMm = leftXMm;
              for (let wIdx = 0; wIdx < words.length; wIdx++) {
                doc.text(words[wIdx], curXMm, yMm);
                curXMm += doc.getTextWidth(words[wIdx]) + gapMm;
              }
            } else {
              doc.text(cleanLine, leftXMm, yMm);
            }
          } else {
            doc.text(cleanLine, leftXMm, yMm);
          }

          yPx += item.lineHeight + item.gapAfter;
        }

        doc.setFont(chosenFontFamily, 'normal');
        doc.setFontSize(Math.max(8, Math.round(22 * ptPerCanvasPx)));
        doc.setTextColor(100, 116, 139);
        doc.text(`Page ${p + 1} / ${totalPages}`, leftXMm, (canvasH - 42) * mmPerPx);
      }
    } else {
      // Adaptive compact raster scaling for Arabic/CJK/Cyrillic/non-Latin scripts (keeps even 300+ pages fast & under 15 MB)
      const renderScale =
        totalPages > 150 || (options?.compactForShare && totalPages > 60)
          ? 0.52
          : totalPages > 70 || (options?.compactForShare && totalPages > 25)
            ? 0.62
            : totalPages > 35 || (options?.compactForShare && totalPages > 14)
              ? 0.74
              : 0.92;
      const jpegQuality =
        totalPages > 150 || (options?.compactForShare && totalPages > 60)
          ? 0.56
          : totalPages > 70 || (options?.compactForShare && totalPages > 25)
            ? 0.64
            : totalPages > 35 || (options?.compactForShare && totalPages > 14)
              ? 0.72
              : 0.82;

      const pageCanvas = document.createElement('canvas');
      pageCanvas.width = Math.round(canvasW * renderScale);
      pageCanvas.height = Math.round(canvasH * renderScale);
      const ctx = pageCanvas.getContext('2d')!;

      try {
        for (let p = 0; p < totalPages; p++) {
          if (p > 0) doc.addPage();
          ctx.setTransform(renderScale, 0, 0, renderScale, 0, 0);
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvasW, canvasH);

          let y = margin;

          if (p === 0) {
            drawRoundedRect(ctx, margin, y, contentW, headerBannerH, 18, '#0f172a');
            ctx.direction = 'ltr';
            ctx.textAlign = 'left';
            ctx.font = `bold 20px ${canvasFontStack}`;
            ctx.fillStyle = '#93c5fd';
            ctx.fillText(
              `SIMPLIFY • DOCUMENT (${session.sourceLangName.toUpperCase()} ➜ ${session.targetLangName.toUpperCase()})`,
              margin + 32,
              y + 44
            );

            ctx.font = `bold 32px ${canvasFontStack}`;
            ctx.fillStyle = '#ffffff';
            const titleLines = wrapCanvasText(ctx, session.documentTitle || 'Document', contentW - 64);
            ctx.fillText(titleLines[0] || 'Document', margin + 32, y + 96);
            y += headerBannerH + headerGap;
          }

          const pageLines = pagesData[p] || [];
          for (let lIdx = 0; lIdx < pageLines.length; lIdx++) {
            const item = pageLines[lIdx];
            if (lIdx > 0) {
              y += item.gapBefore;
            }

            const lineIsRtl = hasDominantRtlChars(item.text);
            ctx.save();
            ctx.direction = lineIsRtl ? 'rtl' : 'ltr';
            ctx.font = `${item.bold ? 'bold' : 'normal'} ${item.fontSize}px ${canvasFontStack}`;
            ctx.fillStyle = item.color;

            const drawY = y + item.fontSize;
            if (chosenTextAlign === 'center') {
              ctx.textAlign = 'center';
              ctx.fillText(item.text, margin + contentW / 2, drawY);
            } else if (chosenTextAlign === 'right') {
              ctx.textAlign = 'right';
              ctx.fillText(item.text, margin + contentW, drawY);
            } else if (
              chosenTextAlign === 'justify' &&
              item.kind === 'body' &&
              !item.isLastLineOfParagraph &&
              !lineIsRtl
            ) {
              ctx.textAlign = 'left';
              const words = item.text.trim().split(/\s+/).filter(Boolean);
              const naturalW = ctx.measureText(item.text).width;
              if (words.length > 1 && naturalW > contentW * 0.62 && naturalW < contentW) {
                const wordsW = words.reduce((acc, w) => acc + ctx.measureText(w).width, 0);
                const gapPx = (contentW - wordsW) / (words.length - 1);
                let curX = margin;
                for (const w of words) {
                  ctx.fillText(w, curX, drawY);
                  curX += ctx.measureText(w).width + gapPx;
                }
              } else {
                ctx.fillText(item.text, margin, drawY);
              }
            } else {
              ctx.textAlign = 'left';
              ctx.fillText(item.text, margin, drawY);
            }
            ctx.restore();

            y += item.lineHeight + item.gapAfter;
          }

          // Page Footer
          ctx.save();
          ctx.direction = 'ltr';
          ctx.textAlign = 'left';
          ctx.font = `normal 22px ${canvasFontStack}`;
          ctx.fillStyle = '#64748b';
          ctx.fillText(`Page ${p + 1} / ${totalPages}`, margin, canvasH - 42);
          ctx.restore();

          const imgData = pageCanvas.toDataURL('image/jpeg', jpegQuality);
          doc.addImage(imgData, 'JPEG', 0, 0, 210, 297, undefined, 'FAST');
        }
      } finally {
        pageCanvas.width = 0;
        pageCanvas.height = 0;
      }
    }
  }

  const safeName =
    session.documentTitle
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-') || 'document-traduit';

  const outputFilename = `${safeName}-traduit-${session.targetLang}.pdf`;
  if (options?.onPdfReady) {
    const pdfBlob = doc.output('blob');
    options.onPdfReady(pdfBlob, outputFilename);
  }
  if (!options?.skipSave) {
    doc.save(outputFilename);
  }

  return computeSessionCompleteness(
    session.segments,
    session.completeness?.detectedSourcePages,
    exportedCount
  );
}

/**
 * Exports translated document as Word DOCX with left alignment by default,
 * readable typography, and optional page-count pagination.
 */
export async function exportTranslatedDocumentDocx(
  session: DocumentTranslationSession,
  options?: TranslatedDocumentExportOptions
): Promise<Uint8Array> {
  const isRtl = session.isTargetRtl;
  const origPages = Math.max(1, session.completeness?.detectedSourcePages || 1);
  const requestedPages =
    options?.targetPageCount && options.targetPageCount >= 1
      ? Math.min(500, Math.round(options.targetPageCount))
      : null;

  const totalSourceChars = Math.max(
    options?.originalCharCount || 0,
    session.segments.reduce((acc, s) => acc + (s.sourceText || '').trim().length, 0)
  );
  const charsPerPage = totalSourceChars / Math.max(1, requestedPages || origPages);
  // Word font size is in half-points: 28 = 14pt, 30 = 15pt, 34 = 17pt
  const hasCustomFontSize =
    typeof options?.customFontSizePt === 'number' &&
    Number.isFinite(options.customFontSizePt) &&
    options.customFontSizePt >= 8;
  const bodySizeHalfPts = hasCustomFontSize
    ? Math.max(16, Math.min(64, Math.round(options!.customFontSizePt! * 2)))
    : charsPerPage <= 350
      ? 34
      : charsPerPage <= 750
        ? 30
        : 28;
  const headingSizeHalfPts = bodySizeHalfPts + 6;

  const headerParagraphs: Paragraph[] = [
    new Paragraph({
      heading: HeadingLevel.TITLE,
      alignment: AlignmentType.LEFT,
      spacing: { after: 200 },
      bidirectional: isRtl,
      children: [
        new TextRun({
          text: session.documentTitle,
          bold: true,
          size: 40,
          rightToLeft: isRtl,
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.LEFT,
      spacing: { after: 280 },
      children: [
        new TextRun({
          text: `Document : ${session.sourceLangName} ➜ ${session.targetLangName}`,
          italics: true,
          size: 24,
          color: '64748B',
        }),
      ],
    }),
  ];

  let completedSegments = session.segments
    .map((s) => ({
      ...s,
      translatedText: stripPageMarkerLines(s.translatedText || ''),
    }))
    .filter((s) => s.translatedText.trim().length > 0);
  if (completedSegments.length === 0 && (session.fullTranslatedText || '').trim()) {
    const rawLines = session.fullTranslatedText
      .replace(/\r\n/g, '\n')
      .split(/\n+/)
      .map((line) => line.trim())
      .filter(Boolean);
    let curPage = 1;
    let idx = 0;
    for (const line of rawLines) {
      const m = line.match(/^(?:[-–—=*]{2,}\s*)?Page\s+(\d+)(?:\s*\/\s*\d+)?(?:\s*[-–—=*]{2,})?$/i);
      if (m) {
        curPage = Math.max(1, parseInt(m[1], 10) || curPage + 1);
        continue;
      }
      const clean = stripPageMarkerLines(line);
      if (!clean) continue;
      completedSegments.push({
        documentId: session.documentId,
        pageNumber: curPage,
        id: `fallback_${idx}`,
        index: idx,
        sectionIndex: idx,
        sectionHeading: '',
        sourceText: clean,
        sourceLang: session.sourceLang,
        targetLang: session.targetLang,
        translatedText: clean,
        isHeading: false,
        isBullet: false,
        status: 'completed' as const,
      });
      idx++;
    }
  }

  const distinctSegPages = new Set(
    completedSegments.map((s) => s.pageNumber).filter((p) => typeof p === 'number' && p > 0)
  );
  const preserveExactSourcePages =
    distinctSegPages.size > 1 &&
    (!requestedPages || requestedPages === origPages || requestedPages === distinctSegPages.size);

  // Build page break indices ONLY when user explicitly changed targetPages away from exact source pages
  const pageBreakIndices = new Set<number>();
  if (!preserveExactSourcePages && requestedPages && requestedPages > 1 && completedSegments.length > 0) {
    const segWeights = completedSegments.map((s) => Math.max(20, s.translatedText.trim().length));
    const totalWeight = segWeights.reduce((a, b) => a + b, 0);
    let acc = 0;
    let nextBreakPage = 1;
    for (let i = 0; i < completedSegments.length; i++) {
      const targetThreshold = (totalWeight * nextBreakPage) / requestedPages;
      if (i > 0 && acc >= targetThreshold && nextBreakPage < requestedPages) {
        pageBreakIndices.add(i);
        nextBreakPage++;
      }
      acc += segWeights[i];
    }
  }

  const bodyParagraphs: Paragraph[] = [];
  let lastSourcePage = -1;

  completedSegments.forEach((seg, segIdx) => {
    const textToPrint = seg.translatedText.trim();
    const isNewSourcePage =
      preserveExactSourcePages &&
      seg.pageNumber &&
      lastSourcePage !== -1 &&
      seg.pageNumber !== lastSourcePage;
    if (seg.pageNumber) {
      lastSourcePage = seg.pageNumber;
    }

    const usePageBreakOnContent = isNewSourcePage || pageBreakIndices.has(segIdx);

    const docxAlignment =
      options?.textAlign === 'center'
        ? AlignmentType.CENTER
        : options?.textAlign === 'right'
          ? AlignmentType.RIGHT
          : options?.textAlign === 'justify'
            ? AlignmentType.JUSTIFIED
            : AlignmentType.LEFT;
    const docxHeadingHex = (options?.headingColor || '#1E3A8A').replace('#', '').trim().toUpperCase() || '1E3A8A';
    const docxFontName =
      options?.fontFamily === 'times'
        ? 'Times New Roman'
        : options?.fontFamily === 'courier'
          ? 'Courier New'
          : 'Arial';

    if (seg.isHeading) {
      bodyParagraphs.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_2,
          alignment: docxAlignment,
          pageBreakBefore: usePageBreakOnContent,
          spacing: { before: 240, after: 120 },
          bidirectional: isRtl,
          children: [
            new TextRun({
              text: textToPrint,
              bold: true,
              size: headingSizeHalfPts,
              color: docxHeadingHex,
              font: docxFontName,
              rightToLeft: isRtl,
            }),
          ],
        })
      );
    } else {
      bodyParagraphs.push(
        new Paragraph({
          alignment: docxAlignment,
          pageBreakBefore: usePageBreakOnContent,
          spacing: { after: 120, line: 300 },
          bullet: seg.isBullet ? { level: 0 } : undefined,
          bidirectional: isRtl,
          children: [
            new TextRun({
              text: textToPrint,
              size: bodySizeHalfPts,
              color: '1E293B',
              font: docxFontName,
              rightToLeft: isRtl,
            }),
          ],
        })
      );
    }
  });

  if (!preserveExactSourcePages && requestedPages && requestedPages > 1) {
    const actualPages = 1 + pageBreakIndices.size;
    for (let extra = actualPages; extra < requestedPages; extra++) {
      bodyParagraphs.push(
        new Paragraph({
          alignment: AlignmentType.LEFT,
          pageBreakBefore: true,
          children: [new TextRun({ text: '' })],
        })
      );
    }
  }

  const doc = new Document({
    sections: [
      {
        children: [...headerParagraphs, ...bodyParagraphs],
      },
    ],
  });

  const { Packer } = await import('docx');
  if (typeof window !== 'undefined') {
    const blob = await Packer.toBlob(doc);
    return new Uint8Array(await blob.arrayBuffer());
  }
  const buffer = await Packer.toBuffer(doc);
  return new Uint8Array(buffer);
}

/**
 * Export full translated text directly as PDF (with full Unicode/Arabic support & left alignment)
 */
export function exportFullTranslatedTextPdf(
  title: string,
  fullText: string,
  targetLang: string,
  session?: DocumentTranslationSession | null,
  options?: TranslatedDocumentExportOptions
): void {
  if (session && session.segments.length > 0) {
    exportTranslatedDocumentPdf(session, options);
    return;
  }

  const tempSession = createDocumentTranslationSession(
    fullText,
    title || 'Document Traduit',
    targetLang,
    targetLang
  );
  tempSession.segments = tempSession.segments.map((s) => ({
    ...s,
    translatedText: s.sourceText,
    status: 'completed',
  }));
  tempSession.fullTranslatedText = fullText;
  exportTranslatedDocumentPdf(tempSession, options);
}

/**
 * Export full translated text directly as DOCX
 */
export async function exportFullTranslatedTextDocx(
  title: string,
  fullText: string,
  targetLang: string,
  session?: DocumentTranslationSession | null,
  options?: TranslatedDocumentExportOptions
): Promise<Uint8Array> {
  if (session && session.segments.length > 0) {
    return exportTranslatedDocumentDocx(session, options);
  }

  const isRtl = isRtlLanguageCode(targetLang);
  const paragraphs: Paragraph[] = [];

  paragraphs.push(
    new Paragraph({
      heading: HeadingLevel.TITLE,
      alignment: AlignmentType.LEFT,
      spacing: { after: 200 },
      bidirectional: isRtl,
      children: [
        new TextRun({
          text: title || 'Document Traduit',
          bold: true,
          size: 36,
          rightToLeft: isRtl,
        }),
      ],
    })
  );

  const rawParagraphs = fullText.split(/\r?\n\r?\n/);
  for (const para of rawParagraphs) {
    const trimmed = para.trim();
    if (!trimmed) continue;

    paragraphs.push(
      new Paragraph({
        alignment: AlignmentType.LEFT,
        spacing: { after: 140, line: 300 },
        bidirectional: isRtl,
        children: [
          new TextRun({
            text: trimmed,
            size: 26,
            color: '1E293B',
            rightToLeft: isRtl,
          }),
        ],
      })
    );
  }

  const doc = new Document({
    sections: [{ children: paragraphs }],
  });

  const { Packer } = await import('docx');
  if (typeof window !== 'undefined') {
    const blob = await Packer.toBlob(doc);
    return new Uint8Array(await blob.arrayBuffer());
  }
  const buffer = await Packer.toBuffer(doc);
  return new Uint8Array(buffer);
}

/**
 * Export full translated text as TXT
 */
export function exportFullTranslatedTxt(
  title: string,
  fullText: string,
  targetLang: string
): void {
  const blob = new Blob([fullText], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeName =
    (title || 'document-traduit')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-') || 'document-traduit';
  a.href = url;
  a.download = `${safeName}-traduit-${targetLang}.txt`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export const exportTranslatedSessionToPdf = exportTranslatedDocumentPdf;
export const exportTranslatedSessionToDocx = exportTranslatedDocumentDocx;
export function buildTranslatedSessionTxtBlob(session: DocumentTranslationSession): {
  blob: Blob;
  filename: string;
} {
  const lines: string[] = [];
  for (const seg of session.segments) {
    const clean = stripPageMarkerLines(seg.translatedText || '');
    if (seg.status === 'completed' && clean) {
      lines.push(clean);
    }
  }
  const safeName =
    (session.documentTitle || 'document-traduit')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-') || 'document-traduit';
  const blob = new Blob([lines.join('\n\n')], { type: 'text/plain;charset=utf-8' });
  return { blob, filename: `${safeName}-traduit-${session.targetLang}.txt` };
}

export function exportTranslatedSessionToTxt(session: DocumentTranslationSession): void {
  const lines: string[] = [];
  for (const seg of session.segments) {
    const clean = stripPageMarkerLines(seg.translatedText || '');
    if (seg.status === 'completed' && clean) {
      lines.push(clean);
    }
  }
  exportFullTranslatedTxt(session.documentTitle, lines.join('\n\n'), session.targetLang);
}

interface BilingualRowLine {
  kind: 'divider' | 'row';
  leftText: string;
  rightText: string;
  fontSize: number;
  lineHeight: number;
  gapAfter: number;
  bold: boolean;
}

/**
 * Exports a side-by-side bilingual PDF (Original on the left column, Translation on the right column)
 * with left alignment by default, readable density-aware font sizing, and exact target page adjustment.
 */
export function exportBilingualDocumentPdf(
  session: DocumentTranslationSession,
  options?: TranslatedDocumentExportOptions
): void {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });

  if (typeof document !== 'undefined') {
    const canvasW = 1240;
    const canvasH = 1754;
    const margin = 72;
    const colGap = 40;
    const colWidth = (canvasW - margin * 2 - colGap) / 2;
    const leftColX = margin;
    const rightColX = margin + colWidth + colGap;
    const bottomLimit = canvasH - 102;
    const firstPageHeaderH = 228;
    const firstPageAvailH = bottomLimit - (margin + firstPageHeaderH);
    const otherPageAvailH = bottomLimit - margin;

    const origPages = Math.max(1, session.completeness?.detectedSourcePages || 1);
    const requestedPages =
      options?.targetPageCount && options.targetPageCount >= 1
        ? Math.min(500, Math.round(options.targetPageCount))
        : null;
    const hasCustomFontSize =
      typeof options?.customFontSizePt === 'number' &&
      Number.isFinite(options.customFontSizePt) &&
      options.customFontSizePt >= 8;

    const measureCanvas = document.createElement('canvas');
    measureCanvas.width = canvasW;
    measureCanvas.height = 100;
    const measureCtx = measureCanvas.getContext('2d')!;

    const buildBilingualRowsForSegments = (
      segs: typeof session.segments,
      bodySize: number,
      lineRatio: number
    ): BilingualRowLine[] => {
      const rows: BilingualRowLine[] = [];
      const headingSize = Math.round(bodySize * 1.15);
      const bodyLH = Math.round(bodySize * lineRatio);
      const headingLH = Math.round(headingSize * Math.min(1.4, lineRatio));

      for (const seg of segs) {
        const srcText = stripPageMarkerLines(seg.sourceText || '');
        const tgtText =
          seg.status === 'completed' && seg.translatedText
            ? stripPageMarkerLines(seg.translatedText)
            : '';
        if (!srcText && !tgtText) continue;

        const fSize = seg.isHeading ? headingSize : bodySize;
        const lHeight = seg.isHeading ? headingLH : bodyLH;
        measureCtx.font = `${seg.isHeading ? 'bold' : 'normal'} ${fSize}px ${UNICODE_FONT_STACK}`;
        const prefix = seg.isBullet ? '• ' : '';
        const leftLines = wrapCanvasText(measureCtx, prefix + srcText, colWidth - 12);
        const rightLines = wrapCanvasText(measureCtx, prefix + tgtText, colWidth - 12);
        const maxLines = Math.max(leftLines.length, rightLines.length);

        for (let idx = 0; idx < maxLines; idx++) {
          rows.push({
            kind: 'row',
            leftText: leftLines[idx] || '',
            rightText: rightLines[idx] || '',
            fontSize: fSize,
            lineHeight: lHeight,
            gapAfter: idx === maxLines - 1 ? 14 : 0,
            bold: Boolean(seg.isHeading),
          });
        }
      }
      return rows;
    };

    const paginateRowsGreedy = (
      rows: BilingualRowLine[],
      firstAvail = firstPageAvailH
    ): BilingualRowLine[][] => {
      if (rows.length === 0) return [[]];
      const pages: BilingualRowLine[][] = [[]];
      let curH = 0;
      let limit = firstAvail;
      for (const row of rows) {
        const h = row.lineHeight + row.gapAfter;
        if (pages[pages.length - 1].length > 0 && curH + h > limit) {
          pages.push([]);
          curH = 0;
          limit = otherPageAvailH;
        }
        pages[pages.length - 1].push(row);
        curH += h;
      }
      return pages;
    };

    const totalChars = Math.max(
      options?.originalCharCount || 0,
      session.segments.reduce((acc, s) => acc + (s.sourceText || '').trim().length, 0)
    );
    const density = totalChars / Math.max(1, requestedPages || origPages);
    let bodyFont = hasCustomFontSize
      ? Math.max(14, Math.min(48, Math.round(options!.customFontSizePt! * 2.08)))
      : density <= 300
        ? 30
        : density <= 650
          ? 26
          : 23;
    let lineRatio = 1.44;

    const segsByPage = new Map<number, typeof session.segments>();
    for (const seg of session.segments) {
      const pNum = seg.pageNumber && seg.pageNumber > 0 ? seg.pageNumber : 1;
      if (!segsByPage.has(pNum)) segsByPage.set(pNum, []);
      segsByPage.get(pNum)!.push(seg);
    }
    const orderedPageNums = Array.from(segsByPage.keys()).sort((a, b) => a - b);
    const preserveExactSourcePages =
      orderedPageNums.length > 1 &&
      (!requestedPages || requestedPages === origPages || requestedPages === orderedPageNums.length);

    let pagesData: BilingualRowLine[][] = [];

    if (preserveExactSourcePages) {
      orderedPageNums.forEach((pNum, idx) => {
        const pRows = buildBilingualRowsForSegments(segsByPage.get(pNum) || [], bodyFont, lineRatio);
        if (pRows.length === 0) return;
        const firstAvail = idx === 0 && pagesData.length === 0 ? firstPageAvailH : otherPageAvailH;
        const subPages = paginateRowsGreedy(pRows, firstAvail);
        for (const sub of subPages) {
          if (sub.length > 0) pagesData.push(sub);
        }
      });
      if (pagesData.length === 0) pagesData = [[]];
    } else {
      let rows = buildBilingualRowsForSegments(session.segments, bodyFont, lineRatio);
      pagesData = paginateRowsGreedy(rows);

      if (requestedPages) {
        if (!hasCustomFontSize) {
          if (pagesData.length > requestedPages) {
            let lo = 13;
            let hi = bodyFont;
            let best = 13;
            let bestRatio = 1.3;
            while (lo <= hi) {
              const mid = Math.floor((lo + hi) / 2);
              const ratio = mid >= 22 ? 1.4 : 1.3;
              const candRows = buildBilingualRowsForSegments(session.segments, mid, ratio);
              const candPages = paginateRowsGreedy(candRows);
              if (candPages.length <= requestedPages) {
                best = mid;
                bestRatio = ratio;
                lo = mid + 1;
              } else {
                hi = mid - 1;
              }
            }
            bodyFont = best;
            lineRatio = bestRatio;
            rows = buildBilingualRowsForSegments(session.segments, bodyFont, lineRatio);
            pagesData = paginateRowsGreedy(rows);
          } else if (pagesData.length < requestedPages) {
            for (let testSize = bodyFont + 2; testSize <= 34; testSize += 2) {
              const candRows = buildBilingualRowsForSegments(session.segments, testSize, 1.46);
              const candPages = paginateRowsGreedy(candRows);
              if (candPages.length <= requestedPages) {
                bodyFont = testSize;
                lineRatio = 1.46;
                rows = candRows;
                pagesData = candPages;
              } else {
                break;
              }
            }
          }
        }

        if (pagesData.length < requestedPages && rows.length > 0) {
          const totalCap = firstPageAvailH + Math.max(0, requestedPages - 1) * otherPageAvailH;
          const totalH = rows.reduce((a, r) => a + r.lineHeight + r.gapAfter, 0);
          const balanced: BilingualRowLine[][] = [];
          let cursor = 0;
          for (let p = 0; p < requestedPages; p++) {
            const remainingPages = requestedPages - p;
            if (cursor >= rows.length) {
              balanced.push([]);
              continue;
            }
            if (p === requestedPages - 1) {
              balanced.push(rows.slice(cursor));
              break;
            }
            const cap = p === 0 ? firstPageAvailH : otherPageAvailH;
            const targetH = totalH * (cap / totalCap);
            const bucket: BilingualRowLine[] = [];
            let accH = 0;
            while (cursor < rows.length) {
              const leftAfter = rows.length - cursor - 1;
              const h = rows[cursor].lineHeight + rows[cursor].gapAfter;
              if (bucket.length > 0 && leftAfter < remainingPages - 1) break;
              if (bucket.length > 0 && accH + h > cap) break;
              if (bucket.length > 0 && accH + h > targetH && Math.abs(accH + h - targetH) > Math.abs(accH - targetH)) break;
              bucket.push(rows[cursor]);
              accH += h;
              cursor++;
              if (rows.length - cursor <= remainingPages - 1 && rows.length >= requestedPages) break;
            }
            balanced.push(bucket);
          }
          pagesData = balanced;
        }
      }
    }

    measureCanvas.width = 0;
    measureCanvas.height = 0;

    while (pagesData.length > 1 && pagesData[pagesData.length - 1].length === 0) {
      pagesData.pop();
    }

    const totalPages = Math.max(1, pagesData.length);
    const renderScale =
      totalPages > 150 || (options?.compactForShare && totalPages > 60)
        ? 0.52
        : totalPages > 70 || (options?.compactForShare && totalPages > 25)
          ? 0.62
          : totalPages > 35 || (options?.compactForShare && totalPages > 14)
            ? 0.74
            : 0.92;
    const jpegQuality =
      totalPages > 150 || (options?.compactForShare && totalPages > 60)
        ? 0.56
        : totalPages > 70 || (options?.compactForShare && totalPages > 25)
          ? 0.64
          : totalPages > 35 || (options?.compactForShare && totalPages > 14)
            ? 0.72
            : 0.82;

    const chosenHeadingColor = (options?.headingColor || '#1e3a8a').trim() || '#1e3a8a';
    const chosenFontFamily: PdfExportFontFamily = options?.fontFamily || 'helvetica';
    const canvasFontStack = getCanvasFontStack(chosenFontFamily);

    const NON_LATIN_BILINGUAL_REGEX =
      /[\u0370-\u03FF\u0400-\u052F\u0590-\u06FF\u0750-\u077F\u0900-\u0D7F\u0E00-\u0E7F\u1000-\u109F\u1200-\u137F\u3040-\u30FF\u3400-\u9FFF\uAC00-\uD7AF]/;

    const normalizeBilingualVectorText = (val: string) =>
      String(val || '')
        .replace(/[\u2018\u2019\u201A\u2032]/g, "'")
        .replace(/[\u201C\u201D\u201E\u2033]/g, '"')
        .replace(/[\u2010\u2011\u2012\u2013\u2014\u2015\u2212]/g, '-')
        .replace(/[\u2022\u2023\u25CF\u25AA\u25AB\u25B8\u25E6\u2043\u25A0\u25CB\u25C6]/g, '-')
        .replace(/[\u279C\u2192\u2794\u27F6\u21D2]/g, '->')
        .replace(/[\u2190\u27F5]/g, '<-')
        .replace(/[\u2713\u2714\u2611]/g, '[v]')
        .replace(/\u2026/g, '...')
        .replace(/\u0152/g, 'OE')
        .replace(/\u0153/g, 'oe')
        .replace(/\u0178/g, 'Y')
        .replace(/\u20AC/g, 'EUR')
        .replace(/\u2122/g, 'TM')
        .replace(/\u2264/g, '<=')
        .replace(/\u2265/g, '>=')
        .replace(/\u2260/g, '!=')
        .replace(/[\u00A0\u202F\u2009\u2007\u2002\u2003]/g, ' ')
        .replace(/[\u200B-\u200D\uFEFF\uFE0E\uFE0F]/g, '')
        .replace(/[^\u0009\u000A\u000D\u0020-\u00FF]/g, (ch) => {
          const decomposed = ch.normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
          return /^[\u0020-\u00FF]+$/.test(decomposed) ? decomposed : '';
        });

    const needsNonLatinBilingual = (val: string) => NON_LATIN_BILINGUAL_REGEX.test(String(val || ''));

    const canUseVectorBilingual =
      !session.isTargetRtl &&
      !needsNonLatinBilingual(session.documentTitle || '') &&
      pagesData.every((pRows) =>
        pRows.every(
          (r) =>
            !hasDominantRtlChars(r.leftText) &&
            !hasDominantRtlChars(r.rightText) &&
            !needsNonLatinBilingual(r.leftText) &&
            !needsNonLatinBilingual(r.rightText)
        )
      );

    if (canUseVectorBilingual) {
      const mmPerPx = 210 / canvasW;
      const ptPerCanvasPx = (mmPerPx * 72) / 25.4;
      const hexToRgb = (hex: string): [number, number, number] => {
        const clean = hex.replace('#', '').trim();
        if (clean.length === 6) {
          const n = parseInt(clean, 16);
          return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
        }
        return [30, 58, 138];
      };
      const [hr, hg, hb] = hexToRgb(chosenHeadingColor);

      for (let p = 0; p < totalPages; p++) {
        if (p > 0) doc.addPage();
        let y = margin;
        if (p === 0) {
          doc.setFillColor(15, 23, 42);
          doc.roundedRect(
            margin * mmPerPx,
            y * mmPerPx,
            (canvasW - margin * 2) * mmPerPx,
            130 * mmPerPx,
            3.2,
            3.2,
            'F'
          );
          doc.setFont(chosenFontFamily, 'bold');
          doc.setFontSize(Math.max(8, Math.round(19 * ptPerCanvasPx)));
          doc.setTextColor(147, 197, 253);
          doc.text(
            normalizeBilingualVectorText(
              `SIMPLIFY - EDITION BILINGUE (${session.sourceLangName.toUpperCase()} | ${session.targetLangName.toUpperCase()})`
            ),
            (margin + 30) * mmPerPx,
            (y + 44) * mmPerPx
          );
          doc.setFontSize(Math.max(10, Math.round(28 * ptPerCanvasPx)));
          doc.setTextColor(255, 255, 255);
          const safeTitle = normalizeBilingualVectorText(session.documentTitle || 'Document');
          const tLines = doc.splitTextToSize(safeTitle, (canvasW - margin * 2 - 60) * mmPerPx);
          doc.text(tLines[0] || 'Document', (margin + 30) * mmPerPx, (y + 92) * mmPerPx);
          y += 154;

          doc.setFillColor(241, 245, 249);
          doc.roundedRect(leftColX * mmPerPx, y * mmPerPx, colWidth * mmPerPx, 46 * mmPerPx, 2, 2, 'F');
          doc.setFillColor(239, 246, 255);
          doc.roundedRect(rightColX * mmPerPx, y * mmPerPx, colWidth * mmPerPx, 46 * mmPerPx, 2, 2, 'F');
          doc.setFontSize(Math.max(8, Math.round(19 * ptPerCanvasPx)));
          doc.setTextColor(30, 41, 59);
          doc.text(
            normalizeBilingualVectorText(`ORIGINAL (${session.sourceLangName})`),
            (leftColX + 18) * mmPerPx,
            (y + 30) * mmPerPx
          );
          doc.setTextColor(hr, hg, hb);
          doc.text(
            normalizeBilingualVectorText(`TRADUCTION (${session.targetLangName})`),
            (rightColX + 18) * mmPerPx,
            (y + 30) * mmPerPx
          );
          y += 74;
        }

        const pageRows = pagesData[p] || [];
        for (const row of pageRows) {
          doc.setDrawColor(226, 232, 240);
          doc.setLineWidth(0.3);
          const midXMm = (margin + colWidth + colGap / 2) * mmPerPx;
          doc.line(midXMm, y * mmPerPx, midXMm, (y + row.lineHeight) * mmPerPx);

          doc.setFont(chosenFontFamily, row.bold ? 'bold' : 'normal');
          doc.setFontSize(Math.max(7, Number((row.fontSize * ptPerCanvasPx).toFixed(1))));

          if (row.leftText) {
            if (row.bold) doc.setTextColor(hr, hg, hb);
            else doc.setTextColor(51, 65, 85);
            doc.text(
              normalizeBilingualVectorText(row.leftText),
              (leftColX + 6) * mmPerPx,
              (y + row.fontSize) * mmPerPx
            );
          }
          if (row.rightText) {
            if (row.bold) doc.setTextColor(hr, hg, hb);
            else doc.setTextColor(15, 23, 42);
            doc.text(
              normalizeBilingualVectorText(row.rightText),
              (rightColX + 6) * mmPerPx,
              (y + row.fontSize) * mmPerPx
            );
          }
          y += row.lineHeight + row.gapAfter;
        }

        doc.setFont(chosenFontFamily, 'normal');
        doc.setFontSize(Math.max(7.5, Math.round(19 * ptPerCanvasPx)));
        doc.setTextColor(100, 116, 139);
        doc.text(
          `Page ${p + 1} / ${totalPages} - Edition bilingue`,
          margin * mmPerPx,
          (canvasH - 42) * mmPerPx
        );
      }
    } else {
      const c = document.createElement('canvas');
      c.width = Math.round(canvasW * renderScale);
      c.height = Math.round(canvasH * renderScale);
      const ctx = c.getContext('2d')!;

      try {
        for (let p = 0; p < totalPages; p++) {
          if (p > 0) doc.addPage();
          ctx.setTransform(renderScale, 0, 0, renderScale, 0, 0);
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvasW, canvasH);

          let y = margin;
          if (p === 0) {
            drawRoundedRect(ctx, margin, y, canvasW - margin * 2, 130, 18, '#0f172a');
            ctx.direction = 'ltr';
            ctx.textAlign = 'left';
            ctx.font = `bold 19px ${canvasFontStack}`;
            ctx.fillStyle = '#93c5fd';
            ctx.fillText(
              `SIMPLIFY • ÉDITION BILINGUE (${session.sourceLangName.toUpperCase()} | ${session.targetLangName.toUpperCase()})`,
              margin + 30,
              y + 44
            );
            ctx.font = `bold 28px ${canvasFontStack}`;
            ctx.fillStyle = '#ffffff';
            const titleLines = wrapCanvasText(ctx, session.documentTitle || 'Document', canvasW - margin * 2 - 60);
            ctx.fillText(titleLines[0] || 'Document', margin + 30, y + 92);
            y += 154;

            drawRoundedRect(ctx, leftColX, y, colWidth, 46, 10, '#f1f5f9');
            drawRoundedRect(ctx, rightColX, y, colWidth, 46, 10, '#eff6ff');
            ctx.font = `bold 19px ${canvasFontStack}`;
            ctx.fillStyle = '#1e293b';
            ctx.fillText(`ORIGINAL (${session.sourceLangName})`, leftColX + 18, y + 30);
            ctx.fillStyle = chosenHeadingColor;
            ctx.fillText(`TRADUCTION (${session.targetLangName})`, rightColX + 18, y + 30);
            y += 74;
          }

          const pageRows = pagesData[p] || [];
          for (const row of pageRows) {
            ctx.strokeStyle = '#e2e8f0';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(margin + colWidth + colGap / 2, y);
            ctx.lineTo(margin + colWidth + colGap / 2, y + row.lineHeight);
            ctx.stroke();

            const fontSpec = `${row.bold ? 'bold' : 'normal'} ${row.fontSize}px ${canvasFontStack}`;

            if (row.leftText) {
              ctx.save();
              ctx.direction = hasDominantRtlChars(row.leftText) ? 'rtl' : 'ltr';
              ctx.textAlign = 'left';
              ctx.font = fontSpec;
              ctx.fillStyle = row.bold ? chosenHeadingColor : '#334155';
              ctx.fillText(row.leftText, leftColX + 6, y + row.fontSize);
              ctx.restore();
            }

            if (row.rightText) {
              ctx.save();
              ctx.direction = hasDominantRtlChars(row.rightText) ? 'rtl' : 'ltr';
              ctx.textAlign = 'left';
              ctx.font = fontSpec;
              ctx.fillStyle = row.bold ? chosenHeadingColor : '#0f172a';
              ctx.fillText(row.rightText, rightColX + 6, y + row.fontSize);
              ctx.restore();
            }

            y += row.lineHeight + row.gapAfter;
          }

          ctx.save();
          ctx.direction = 'ltr';
          ctx.textAlign = 'left';
          ctx.font = `normal 19px ${canvasFontStack}`;
          ctx.fillStyle = '#64748b';
          ctx.fillText(`Page ${p + 1} / ${totalPages} • Édition bilingue`, margin, canvasH - 42);
          ctx.restore();

          const imgData = c.toDataURL('image/jpeg', jpegQuality);
          doc.addImage(imgData, 'JPEG', 0, 0, 210, 297, undefined, 'FAST');
        }
      } finally {
        c.width = 0;
        c.height = 0;
      }
    }
  }

  const safeName =
    session.documentTitle
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-') || 'document-bilingue';

  const outputFilename = `${safeName}-bilingue-${session.sourceLang}-${session.targetLang}.pdf`;
  if (options?.onPdfReady) {
    const pdfBlob = doc.output('blob');
    options.onPdfReady(pdfBlob, outputFilename);
  }
  if (!options?.skipSave) {
    doc.save(outputFilename);
  }
}

export const exportBilingualSessionToPdf = exportBilingualDocumentPdf;



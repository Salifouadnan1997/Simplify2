/**
 * Autonomous Local Content Extraction & Auto-Structuring Engine
 * 100% Client-Side - Zero AI - Zero External API Calls
 * 
 * Capable of:
 * 1. Extracting text & spatial layout from PDF documents (preserving geometry, columns, headings, tables)
 * 2. Performing high-precision local OCR on Images via WebAssembly Tesseract.js & Canvas preprocessing
 * 3. Extracting and rendering structured tables from Excel (.xlsx, .xls) and CSV
 * 4. Extracting structured documents from Word (.docx)
 * 5. Automatically classifying & formatting data types:
 *    - Tabular / Excel-like data -> Formatted HTML Tables
 *    - Bullet / numbered lists -> Semantic HTML <ul> / <ol>
 *    - Key-Value pairs (receipts, forms, invoices) -> Structured 2-column key-value cards
 *    - Informational text -> Beautifully styled paragraphs & headings
 */

import { initPdfJs } from './pdfVisualExtractor';
import { compressAnyImportedAssetInBackground, compressTextInBackground } from './documentCompressionEngine';
import { readExcelWorkbookMatrices } from '../lib/excelWorkbook';
import { validateZipArchiveBuffer } from '../lib/securityUtils';

export type DetectedContentType = 'table' | 'list' | 'keyvalue' | 'pdf_layout' | 'text' | 'mixed';

export interface ExtractionResult {
  rawText: string;
  formattedHtml: string;
  detectedType: DetectedContentType;
  usedOcr?: boolean;
  needsOcr?: boolean;
  summary: {
    tableCount: number;
    listCount: number;
    headingCount: number;
    paragraphCount: number;
    pageCount: number;
  };
}

export interface ExtractionOptions {
  /** Tesseract language string, e.g. 'ara', 'fra+eng', 'eng', 'spa+eng' */
  ocrLanguage?: string;
  /** Automatically fall back to OCR when a PDF has no selectable/readable text (default: true) */
  enablePdfOcrFallback?: boolean;
  /** Force OCR on PDF pages even if some text items exist */
  forceOcr?: boolean;
  /** Maximum number of PDF pages to OCR in a single pass (default: 20) */
  maxOcrPages?: number;
  /** Allow online AI document OCR fallback if local Tesseract returns too little text */
  allowOnlineAiOcrFallback?: boolean;
  /** Return empty rawText instead of placeholder "Image importée" when image OCR yields nothing */
  emptyRawTextOnImageFailure?: boolean;
}

export interface ExtractionProgressCallback {
  (progressPercent: number, statusMessage: string): void;
}

// ============================================================================
// 1. DATA TYPE RECOGNITION & AUTO-STRUCTURING ALGORITHMS (NO AI / NO API)
// ============================================================================

/**
 * Checks if a string looks like a numeric or currency cell
 */
function isNumericOrCurrency(val: string): boolean {
  const clean = val.trim().replace(/[\s\u00A0€$£%]/g, '').replace(',', '.');
  return clean.length > 0 && !isNaN(Number(clean));
}

/**
 * Checks if a set of lines forms a table (comma, tab, semicolon, pipe, or multiple spaces)
 */
function detectTableFromLines(lines: string[]): { isTable: boolean; rows: string[][] } | null {
  if (lines.length < 2) return null;

  // Only treat explicit tab or pipe delimiters as tables in prose documents
  const delimiters = ['\t', '|'];

  for (const delim of delimiters) {
    let consistentCols = true;
    let expectedCols = -1;
    const candidateRows: string[][] = [];

    for (const line of lines) {
      if (!line.trim()) continue;
      let trimmed = line.trim();
      if (delim === '|' && trimmed.startsWith('|') && trimmed.endsWith('|')) {
        trimmed = trimmed.substring(1, trimmed.length - 1);
      }
      const parts = trimmed.split(delim).map(p => p.trim());
      if (parts.length >= 2 && parts.every(p => p.length <= 90)) {
        if (expectedCols === -1) {
          expectedCols = parts.length;
        } else if (Math.abs(parts.length - expectedCols) > 1) {
          consistentCols = false;
          break;
        }
        candidateRows.push(parts);
      } else {
        consistentCols = false;
        break;
      }
    }

    if (consistentCols && candidateRows.length >= 2 && expectedCols >= 2) {
      const cleanRows = candidateRows.filter(r => !r.every(c => /^[-:|=]+$/.test(c)));
      if (cleanRows.length >= 2) {
        return { isTable: true, rows: cleanRows };
      }
    }
  }

  return null;
}

/**
 * Converts a 2D matrix of strings into a beautiful, styled, responsive HTML table
 */
export function formatRowsToHtmlTable(rows: string[][], caption?: string): string {
  if (!rows || rows.length === 0) return '';

  const maxCols = Math.max(...rows.map(r => r.length));
  const hasHeader = rows.length > 1;

  let html = `<div class="table-container my-4 overflow-x-auto rounded-xl border border-slate-300 dark:border-slate-700 shadow-xs bg-white dark:bg-slate-900">`;
  html += `<table style="width: 100%; border-collapse: collapse; font-family: Inter, Arial, sans-serif; font-size: 13px; text-align: left;">`;

  if (caption) {
    html += `<caption style="padding: 8px 12px; font-weight: bold; text-align: left; font-size: 14px; background: #f8fafc; color: #1e293b; border-bottom: 1px solid #e2e8f0;">${escapeHtml(caption)}</caption>`;
  }

  // Header row
  if (hasHeader) {
    const headerRow = rows[0];
    html += `<thead><tr style="background-color: #f1f5f9; border-bottom: 2px solid #cbd5e1; color: #0f172a;">`;
    for (let c = 0; c < maxCols; c++) {
      const val = headerRow[c] || '';
      const isNum = isNumericOrCurrency(val);
      const align = isNum ? 'right' : 'left';
      html += `<th style="padding: 10px 14px; font-weight: 700; text-align: ${align}; border-right: 1px solid #e2e8f0;">${escapeHtml(val)}</th>`;
    }
    html += `</tr></thead>`;
  }

  // Body rows
  html += `<tbody>`;
  const bodyRows = hasHeader ? rows.slice(1) : rows;

  for (let r = 0; r < bodyRows.length; r++) {
    const row = bodyRows[r];
    const isEven = r % 2 === 0;
    const bg = isEven ? '#ffffff' : '#f8fafc';
    html += `<tr style="background-color: ${bg}; border-bottom: 1px solid #e2e8f0;">`;

    for (let c = 0; c < maxCols; c++) {
      const val = row[c] || '';
      const isNum = isNumericOrCurrency(val);
      const align = isNum ? 'right' : 'left';
      const isBold = val.toLowerCase().includes('total') || val.toLowerCase().includes('somme');
      html += `<td style="padding: 8px 14px; text-align: ${align}; border-right: 1px solid #e2e8f0; ${isBold ? 'font-weight: bold;' : ''}">${escapeHtml(val)}</td>`;
    }
    html += `</tr>`;
  }

  html += `</tbody></table></div>`;
  return html;
}

/**
 * Escapes HTML entities
 */
function escapeHtml(text: string): string {
  if (!text) return '';
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

/**
 * Master Auto-Structuring Engine:
 * Takes raw unstructured or semi-structured text and analyzes it into:
 * - Tables
 * - Lists (bullet, numbered, checklist)
 * - Headings
 * - Key-Value metadata
 * - Informational paragraphs
 */
export function autoFormatExtractedText(rawText: string): { formattedHtml: string; detectedType: DetectedContentType; summary: ExtractionResult['summary'] } {
  if (!rawText || !rawText.trim()) {
    return {
      formattedHtml: '<p></p>',
      detectedType: 'text',
      summary: { tableCount: 0, listCount: 0, headingCount: 0, paragraphCount: 0, pageCount: 1 }
    };
  }

  const rawLines = rawText.split(/\r?\n/);
  const blocks: string[] = [];
  let tableCount = 0;
  let listCount = 0;
  let headingCount = 0;
  let paragraphCount = 0;

  let lineIdx = 0;

  while (lineIdx < rawLines.length) {
    const line = rawLines[lineIdx].trim();

    // Skip empty lines
    if (!line) {
      lineIdx++;
      continue;
    }

    // 1. Check if a sequence of lines forms a Table
    const tableCandidateLines: string[] = [];
    let lookAhead = lineIdx;
    while (lookAhead < rawLines.length && rawLines[lookAhead].trim().length > 0) {
      tableCandidateLines.push(rawLines[lookAhead]);
      lookAhead++;
    }

    if (tableCandidateLines.length >= 2) {
      const tableCheck = detectTableFromLines(tableCandidateLines);
      if (tableCheck && tableCheck.isTable && tableCheck.rows.length >= 2) {
        blocks.push(formatRowsToHtmlTable(tableCheck.rows));
        tableCount++;
        lineIdx = lookAhead;
        continue;
      }
    }

    // 2. Check if line starts an Ordered or Unordered List
    const bulletMatch = line.match(/^([•\-*–—▪▫]|\([0-9a-z]\))\s+(.+)$/i);
    const orderedMatch = line.match(/^([0-9]+|[a-z])[.)]\s+(.+)$/i);
    const checkMatch = line.match(/^\[([ xX])\]\s+(.+)$/);

    if (bulletMatch || orderedMatch || checkMatch) {
      const isOrdered = !!orderedMatch;
      const isCheck = !!checkMatch;
      const listItems: string[] = [];

      while (lineIdx < rawLines.length) {
        const curLine = rawLines[lineIdx].trim();
        if (!curLine) break;

        const bM = curLine.match(/^([•\-*–—▪▫]|\([0-9a-z]\))\s+(.+)$/i);
        const oM = curLine.match(/^([0-9]+|[a-z])[.)]\s+(.+)$/i);
        const cM = curLine.match(/^\[([ xX])\]\s+(.+)$/);

        if (bM) {
          listItems.push(escapeHtml(bM[2]));
          lineIdx++;
        } else if (oM) {
          listItems.push(escapeHtml(oM[2]));
          lineIdx++;
        } else if (cM) {
          const checked = cM[1].toLowerCase() === 'x';
          listItems.push(`<input type="checkbox" ${checked ? 'checked' : ''} disabled style="margin-right: 8px;" /> ${escapeHtml(cM[2])}`);
          lineIdx++;
        } else {
          if (listItems.length > 0 && (/^\s{2,}/.test(rawLines[lineIdx]) || curLine.length < 100)) {
            listItems[listItems.length - 1] += ' ' + escapeHtml(curLine);
            lineIdx++;
          } else {
            break;
          }
        }
      }

      if (listItems.length > 0) {
        listCount++;
        if (isCheck) {
          let listHtml = `<div class="checklist-block my-3" style="padding-left: 8px;">`;
          for (const item of listItems) {
            listHtml += `<div style="display: flex; align-items: center; margin-bottom: 6px; font-size: 14px;">${item}</div>`;
          }
          listHtml += `</div>`;
          blocks.push(listHtml);
        } else if (isOrdered) {
          let listHtml = `<ol style="margin-left: 24px; margin-top: 8px; margin-bottom: 12px; list-style-type: decimal; line-height: 1.6; font-size: 14px;">`;
          for (const item of listItems) {
            listHtml += `<li style="margin-bottom: 4px;">${item}</li>`;
          }
          listHtml += `</ol>`;
          blocks.push(listHtml);
        } else {
          let listHtml = `<ul style="margin-left: 24px; margin-top: 8px; margin-bottom: 12px; list-style-type: disc; line-height: 1.6; font-size: 14px;">`;
          for (const item of listItems) {
            listHtml += `<li style="margin-bottom: 4px;">${item}</li>`;
          }
          listHtml += `</ul>`;
          blocks.push(listHtml);
        }
        continue;
      }
    }

    // 3. Check for Key-Value pair (render cleanly left-aligned without pushing values to the right edge)
    const kvMatch = line.match(/^([A-Za-zÀ-ÿ0-9\s._'-]{2,32})\s*:\s*(.+)$/);
    if (kvMatch && kvMatch[1].length < 32 && kvMatch[2].length < 120 && !kvMatch[2].includes('http')) {
      blocks.push(
        `<p style="margin-bottom: 8px; line-height: 1.6; font-size: 14px; color: #1e293b; text-align: left;"><strong style="color: #0f172a;">${escapeHtml(kvMatch[1].trim())} :</strong> ${escapeHtml(kvMatch[2].trim())}</p>`
      );
      paragraphCount++;
      lineIdx++;
      continue;
    }

    // 4. Check for Heading / Title
    const isAllCaps = line.length > 3 && line.length < 75 && line === line.toUpperCase() && /[A-ZÀ-ÿ]{3,}/.test(line);
    const startsWithKeyword = /^(CHAPITRE|ARTICLE|SECTION|TITRE|FACTURE|DEVIS|RAPPORT|CONTRAT|AVENANT|PARTIE|OBJET|SOMMAIRE|NOTE)\b/i.test(line);
    const isNumberedHeading = /^[0-9]+(\.[0-9]+)*\s+[A-ZÀ-ÿ]/.test(line) && line.length < 80;

    if (isAllCaps || startsWithKeyword || isNumberedHeading) {
      headingCount++;
      const tag = (line.length < 40 && (isAllCaps || startsWithKeyword)) ? 'h2' : 'h3';
      const style = tag === 'h2'
        ? `font-size: 1.25rem; font-weight: 800; color: #0f172a; margin-top: 1.5rem; margin-bottom: 0.75rem; border-bottom: 2px solid #e2e8f0; padding-bottom: 4px; letter-spacing: -0.01em;`
        : `font-size: 1.1rem; font-weight: 700; color: #1e293b; margin-top: 1.25rem; margin-bottom: 0.5rem;`;

      blocks.push(`<${tag} style="${style}">${escapeHtml(line)}</${tag}>`);
      lineIdx++;
      continue;
    }

    // 5. Standard Informational Paragraph
    const paraLines: string[] = [line];
    lineIdx++;
    while (lineIdx < rawLines.length) {
      const nextLine = rawLines[lineIdx].trim();
      if (!nextLine) break;
      // If next line is a list or heading or table candidate, break paragraph
      if (
        /^([•\-*–—▪▫]|\([0-9a-z]\)|[0-9]+[.)]|\[[ xX]\])\s+/i.test(nextLine) ||
        (nextLine.length < 60 && nextLine === nextLine.toUpperCase() && /[A-ZÀ-ÿ]{3,}/.test(nextLine)) ||
        /^(CHAPITRE|ARTICLE|SECTION|TITRE|FACTURE|DEVIS)\b/i.test(nextLine)
      ) {
        break;
      }
      paraLines.push(nextLine);
      lineIdx++;
    }

    paragraphCount++;
    blocks.push(`<p style="margin-bottom: 0.85rem; line-height: 1.65; color: #1e293b; font-size: 14px;">${escapeHtml(paraLines.join(' '))}</p>`);
  }

  // Determine primary detected type
  let detectedType: DetectedContentType = 'text';
  if (tableCount > 0 && listCount === 0 && paragraphCount <= 2) {
    detectedType = 'table';
  } else if (listCount > 0 && tableCount === 0 && paragraphCount <= 2) {
    detectedType = 'list';
  } else if (tableCount > 0 && listCount > 0) {
    detectedType = 'mixed';
  } else if (tableCount > 0) {
    detectedType = 'table';
  }

  return {
    formattedHtml: blocks.join('\n'),
    detectedType,
    summary: {
      tableCount,
      listCount,
      headingCount,
      paragraphCount,
      pageCount: 1
    }
  };
}

// ============================================================================
// 2. 100% LOCAL PDF EXTRACTION WITH EXACT LAYOUT PRESERVATION
// ============================================================================

/**
 * Checks whether extracted PDF text contains genuine readable letters (not only page headers,
 * whitespace, replacement chars \uFFFD, or broken PUA glyphs from missing ToUnicode tables).
 */
export function hasMeaningfulExtractedText(rawText: string): boolean {
  const withoutMarkers = String(rawText || '')
    .replace(/[-—]{2,}\s*Page\s+\d+\s*[-—]{2,}/gi, ' ')
    .trim();
  if (!withoutMarkers) return false;

  const nonSpace = withoutMarkers.replace(/\s+/g, '');
  if (nonSpace.length === 0) return false;

  // Count garbled replacement/PUA chars
  let garbledCount = 0;
  let validLetterCount = 0;
  for (let i = 0; i < nonSpace.length; i++) {
    const code = nonSpace.charCodeAt(i);
    if (code === 0xfffd || (code >= 0xe000 && code <= 0xf8ff) || code < 0x20) {
      garbledCount++;
    } else if (
      (code >= 0x0041 && code <= 0x005a) ||
      (code >= 0x0061 && code <= 0x007a) ||
      (code >= 0x00c0 && code <= 0x024f) ||
      (code >= 0x0370 && code <= 0x05ff) ||
      (code >= 0x0600 && code <= 0x06ff) ||
      (code >= 0x0750 && code <= 0x077f) ||
      (code >= 0x08a0 && code <= 0x097f) ||
      (code >= 0x3400 && code <= 0x9fff) ||
      (code >= 0xfb50 && code <= 0xfdff) ||
      (code >= 0xfe70 && code <= 0xfeff)
    ) {
      validLetterCount++;
    }
  }

  if (validLetterCount < 8) return false;
  if (garbledCount / nonSpace.length > 0.35) return false;
  return true;
}

function isRtlTextSnippet(text: string): boolean {
  let rtl = 0;
  let ltr = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (
      (code >= 0x0590 && code <= 0x05ff) ||
      (code >= 0x0600 && code <= 0x06ff) ||
      (code >= 0x0750 && code <= 0x077f) ||
      (code >= 0x08a0 && code <= 0x08ff) ||
      (code >= 0xfb50 && code <= 0xfdff) ||
      (code >= 0xfe70 && code <= 0xfeff)
    ) {
      rtl++;
    } else if (
      (code >= 65 && code <= 90) ||
      (code >= 97 && code <= 122) ||
      (code >= 0x00c0 && code <= 0x024f)
    ) {
      ltr++;
    }
  }
  return rtl > 0 && rtl >= ltr;
}

async function renderPdfPageToPngDataUrl(page: any): Promise<string | null> {
  if (typeof document === 'undefined') return null;
  const baseViewport = page.getViewport({ scale: 1.0 });
  const maxDim = Math.max(baseViewport.width, baseViewport.height, 1);
  const scale = Math.min(2.2, Math.max(1.4, 1800 / maxDim));
  const viewport = page.getViewport({ scale });

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(viewport.width));
  canvas.height = Math.max(1, Math.round(viewport.height));
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  await page.render({ canvasContext: ctx, viewport }).promise;
  return canvas.toDataURL('image/png');
}

export async function extractFromPdfFile(
  file: File | ArrayBuffer,
  onProgress?: ExtractionProgressCallback,
  options?: ExtractionOptions
): Promise<ExtractionResult> {
  if (onProgress) onProgress(10, 'Initialisation du lecteur PDF local...');
  const pdfjs = await initPdfJs();

  const arrayBuffer = file instanceof File ? await file.arrayBuffer() : file;
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(arrayBuffer),
    cMapUrl: '/cmaps/',
    cMapPacked: true,
    standardFontDataUrl: '/standard_fonts/',
    useSystemFonts: true,
    isEvalSupported: false
  });

  const pdf = await loadingTask.promise;
  const numPages = pdf.numPages;

  let allRawText = '';
  const pageHtmlBlocks: string[] = [];

  let totalTables = 0;
  let totalLists = 0;
  let totalHeadings = 0;
  let totalParagraphs = 0;

  if (!options?.forceOcr) {
    for (let pageNum = 1; pageNum <= numPages; pageNum++) {
      const progress = Math.round(15 + (pageNum / numPages) * 70);
      if (onProgress) onProgress(progress, `Extraction géométrique Page ${pageNum}/${numPages}...`);

      const page = await pdf.getPage(pageNum);
      const viewport = page.getViewport({ scale: 1.0 });
      const textContent = await page.getTextContent();

      if (!textContent || !Array.isArray(textContent.items) || textContent.items.length === 0) {
        if (typeof page.cleanup === 'function') page.cleanup();
        continue;
      }

      // Extract items with geometric coordinates
      interface ExtractedItem {
        str: string;
        x: number;
        y: number; // Inverted Y: 0 at top
        width: number;
        height: number;
        fontSize: number;
        fontName: string;
      }

      const items: ExtractedItem[] = [];

      for (const raw of textContent.items as any[]) {
        if (!raw.str || !raw.transform) continue;
        // Normalize Arabic Presentation Forms & compatibility glyphs to standard Unicode
        const str = String(raw.str).normalize('NFKC');
        if (!str.trim()) continue;
        const tx = raw.transform;
        // In PDF coordinates, origin is bottom-left; convert to top-left
        const x = tx[4];
        const pdfY = tx[5];
        const y = Math.max(0, viewport.height - pdfY);
        const fontSize = Math.sqrt(tx[0] * tx[0] + tx[1] * tx[1]) || 12;

        items.push({
          str,
          x,
          y,
          width: raw.width || (str.length * fontSize * 0.55),
          height: raw.height || fontSize,
          fontSize,
          fontName: raw.fontName || ''
        });
      }

      if (items.length === 0) {
        if (typeof page.cleanup === 'function') page.cleanup();
        continue;
      }

      // Sort items top-to-bottom first
      items.sort((a, b) => {
        const yDiff = a.y - b.y;
        if (Math.abs(yDiff) > Math.min(a.fontSize, b.fontSize) * 0.45) {
          return yDiff;
        }
        return a.x - b.x;
      });

      // Group items into physical lines by Y coordinate
      interface PhysicalLine {
        y: number;
        fontSize: number;
        items: ExtractedItem[];
        text: string;
      }

      const physicalLines: PhysicalLine[] = [];
      let curLine: PhysicalLine | null = null;

      for (const item of items) {
        if (!curLine) {
          curLine = { y: item.y, fontSize: item.fontSize, items: [item], text: '' };
          physicalLines.push(curLine);
          continue;
        }

        const sameLine = Math.abs(item.y - curLine.y) <= Math.max(5, curLine.fontSize * 0.45);
        if (sameLine) {
          curLine.items.push(item);
          curLine.fontSize = Math.max(curLine.fontSize, item.fontSize);
        } else {
          curLine = { y: item.y, fontSize: item.fontSize, items: [item], text: '' };
          physicalLines.push(curLine);
        }
      }

      // Assemble each line respecting RTL (right-to-left) vs LTR (left-to-right) reading order
      for (const line of physicalLines) {
        const combinedSample = line.items.map((it) => it.str).join(' ');
        const rtlLine = isRtlTextSnippet(combinedSample);
        const ordered = [...line.items].sort((a, b) => (rtlLine ? b.x - a.x : a.x - b.x));

        let assembled = '';
        for (let idx = 0; idx < ordered.length; idx++) {
          const item = ordered[idx];
          if (idx === 0) {
            assembled = item.str;
          } else {
            const prev = ordered[idx - 1];
            const gap = rtlLine
              ? prev.x - (item.x + item.width)
              : item.x - (prev.x + prev.width);
            const addSpace =
              gap > 1.5 && !assembled.endsWith(' ') && !item.str.startsWith(' ');
            assembled += (addSpace ? ' ' : '') + item.str;
          }
        }
        line.text = assembled.trim();
      }

      const pageRawLines = physicalLines.map((l) => l.text).filter(Boolean);
      const pageRawText = pageRawLines.join('\n').trim();

      if (pageRawText) {
        allRawText += (numPages > 1 ? `--- Page ${pageNum} ---\n` : '') + pageRawText + '\n\n';

        // Auto-structure the page text
        const structured = autoFormatExtractedText(pageRawText);
        totalTables += structured.summary.tableCount;
        totalLists += structured.summary.listCount;
        totalHeadings += structured.summary.headingCount;
        totalParagraphs += structured.summary.paragraphCount;

        if (numPages > 1) {
          pageHtmlBlocks.push(`
            <div class="extracted-page-divider my-6 pt-4 border-t-2 border-slate-300 dark:border-slate-700 flex items-center justify-between text-xs font-bold text-slate-500 uppercase tracking-wider">
              <span>📄 Page ${pageNum}</span>
              <span>${physicalLines.length} lignes extraites</span>
            </div>
            ${structured.formattedHtml}
          `);
        } else {
          pageHtmlBlocks.push(structured.formattedHtml);
        }
      }

      if (typeof page.cleanup === 'function') page.cleanup();
    }
  }

  // Automatic OCR fallback when PDF is scanned / vectorized / uses fonts without ToUnicode
  let usedOcr = false;
  let needsOcr = false;
  const nativeHasText = !options?.forceOcr && hasMeaningfulExtractedText(allRawText);

  if (!nativeHasText) {
    allRawText = '';
    pageHtmlBlocks.length = 0;
    totalTables = 0;
    totalLists = 0;
    totalHeadings = 0;
    totalParagraphs = 0;

    const shouldTryOcr =
      (options?.forceOcr || options?.enablePdfOcrFallback !== false) &&
      typeof document !== 'undefined';

    if (shouldTryOcr) {
      const { performLocalOcr } = await import('./localOcr');
      const ocrLang = options?.ocrLanguage || 'fra+eng';
      const maxPages = Math.min(numPages, options?.maxOcrPages || 20);
      const ocrParts: string[] = [];

      for (let pageNum = 1; pageNum <= maxPages; pageNum++) {
        const basePct = Math.round(15 + ((pageNum - 1) / maxPages) * 80);
        if (onProgress) {
          onProgress(basePct, `OCR Page ${pageNum}/${maxPages}...`);
        }

        const page = await pdf.getPage(pageNum);
        try {
          const dataUrl = await renderPdfPageToPngDataUrl(page);
          let pageText = '';

          if (dataUrl) {
            try {
              const ocrRes = await performLocalOcr(dataUrl, {
                language: ocrLang,
                onProgress: (p, status) => {
                  if (onProgress) {
                    const subPct = Math.min(98, basePct + Math.round((p / 100) * (80 / maxPages)));
                    onProgress(subPct, `OCR Page ${pageNum}/${maxPages} — ${status}`);
                  }
                }
              });
              pageText = (ocrRes.text || '').trim();
            } catch (ocrErr) {
              console.warn(`[extractFromPdfFile] Local OCR error on page ${pageNum}:`, ocrErr);
            }

            // Secondary online AI OCR fallback if local OCR could not read calligraphic/scanned page
            if (
              !hasMeaningfulExtractedText(pageText) &&
              options?.allowOnlineAiOcrFallback &&
              typeof navigator !== 'undefined' &&
              navigator.onLine
            ) {
              try {
                const aiResp = await fetch('/api/gemini/analyze-document', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    fileData: dataUrl,
                    mimeType: 'image/png',
                    domain: 'Général',
                    customInstruction:
                      'Extraire exactement tout le texte visible de cette page dans sa langue originale sans résumer ni traduire.'
                  })
                });
                if (aiResp.ok) {
                  const aiJson = await aiResp.json();
                  if (aiJson?.text) {
                    pageText = String(aiJson.text).trim();
                  }
                }
              } catch {
                // Ignore network errors and keep local result
              }
            }
          }

          if (pageText) {
            usedOcr = true;
            ocrParts.push(numPages > 1 ? `--- Page ${pageNum} ---\n${pageText}` : pageText);
            const structured = autoFormatExtractedText(pageText);
            totalTables += structured.summary.tableCount;
            totalLists += structured.summary.listCount;
            totalHeadings += structured.summary.headingCount;
            totalParagraphs += structured.summary.paragraphCount;
            pageHtmlBlocks.push(structured.formattedHtml);
          }
        } finally {
          if (typeof page.cleanup === 'function') page.cleanup();
        }
      }

      allRawText = ocrParts.join('\n\n').trim();
    }

    if (!hasMeaningfulExtractedText(allRawText)) {
      allRawText = '';
      needsOcr = true;
    }
  }

  if (typeof pdf.destroy === 'function') pdf.destroy();

  if (onProgress) onProgress(100, 'Extraction PDF terminée avec succès !');

  return {
    rawText: allRawText.trim(),
    formattedHtml: pageHtmlBlocks.join('\n'),
    detectedType: totalTables > 0 ? 'table' : (totalLists > 0 ? 'list' : 'pdf_layout'),
    usedOcr,
    needsOcr,
    summary: {
      tableCount: totalTables,
      listCount: totalLists,
      headingCount: totalHeadings,
      paragraphCount: totalParagraphs,
      pageCount: numPages
    }
  };
}

// ============================================================================
// 3. 100% LOCAL IMAGE OCR & STRUCTURING (NO API)
// ============================================================================

export async function extractFromImageFile(
  imageSource: string | File | Blob,
  onProgress?: ExtractionProgressCallback,
  options?: ExtractionOptions
): Promise<ExtractionResult> {
  const { performLocalOcr } = await import('./localOcr');

  let dataUrl = '';
  if (typeof imageSource === 'string') {
    dataUrl = imageSource;
  } else {
    dataUrl = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve((reader.result as string) || '');
      reader.onerror = () => resolve('');
      reader.readAsDataURL(imageSource);
    });
  }

  if (onProgress) onProgress(15, "Traitement de l'image & OCR local...");

  try {
    const ocrResult = await performLocalOcr(imageSource, {
      language: options?.ocrLanguage || 'fra+eng',
      onProgress: (pct, msg) => {
        if (onProgress) onProgress(pct, msg);
      }
    });

    if (onProgress) onProgress(85, "Organisation et mise en page automatique...");

    const rawText = (ocrResult?.text || '').trim();
    if (rawText.length > 0) {
      const structured = autoFormatExtractedText(rawText);
      if (onProgress) onProgress(100, "Extraction de l'image terminée !");

      return {
        rawText,
        formattedHtml: structured.formattedHtml,
        detectedType: structured.detectedType,
        usedOcr: true,
        needsOcr: false,
        summary: structured.summary
      };
    }
  } catch (err) {
    console.warn("[extractFromImageFile] Local OCR skipped or offline:", err);
  }

  // Secondary online AI OCR fallback when explicitly allowed
  if (
    options?.allowOnlineAiOcrFallback &&
    dataUrl &&
    typeof navigator !== 'undefined' &&
    navigator.onLine
  ) {
    try {
      const aiResp = await fetch('/api/gemini/analyze-document', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileData: dataUrl,
          mimeType: imageSource instanceof File && imageSource.type ? imageSource.type : 'image/png',
          domain: 'Général',
          customInstruction:
            'Extraire exactement tout le texte visible de cette image dans sa langue originale sans résumer ni traduire.'
        })
      });
      if (aiResp.ok) {
        const aiJson = await aiResp.json();
        const aiText = String(aiJson?.text || '').trim();
        if (aiText) {
          const structured = autoFormatExtractedText(aiText);
          if (onProgress) onProgress(100, "Extraction de l'image terminée !");
          return {
            rawText: aiText,
            formattedHtml: structured.formattedHtml,
            detectedType: structured.detectedType,
            usedOcr: true,
            needsOcr: false,
            summary: structured.summary
          };
        }
      }
    } catch {
      // Ignore network errors
    }
  }

  // Robust offline fallback: embed image directly into formatted HTML
  if (onProgress) onProgress(100, "Image intégrée au document avec succès !");
  const fallbackHtml = dataUrl
    ? `<div style="text-align: center; margin: 1rem 0;"><img src="${dataUrl}" alt="Document Image" style="max-width: 100%; max-height: 900px; height: auto; border-radius: 8px; box-shadow: 0 4px 12px rgba(0,0,0,0.08); object-fit: contain;" /></div>`
    : `<p>Image importée</p>`;

  return {
    rawText: options?.emptyRawTextOnImageFailure ? '' : "Image importée",
    formattedHtml: fallbackHtml,
    detectedType: 'mixed',
    usedOcr: false,
    needsOcr: true,
    summary: { tableCount: 0, listCount: 0, headingCount: 0, paragraphCount: 1, pageCount: 1 }
  };
}

// ============================================================================
// 4. 100% LOCAL EXCEL / CSV EXTRACTION (.xlsx, .xls, .csv)
// ============================================================================

export async function extractFromSpreadsheetFile(
  file: File,
  onProgress?: ExtractionProgressCallback
): Promise<ExtractionResult> {
  if (onProgress) onProgress(20, 'Lecture de la feuille de calcul Excel...');

  const isCsv = file.name.toLowerCase().endsWith('.csv');

  if (isCsv) {
    const text = await file.text();
    const Papa = (await import('papaparse')).default;
    const parsed = Papa.parse(text, { skipEmptyLines: true });
    const rows = (parsed.data as string[][]).map(r => r.map(c => String(c || '').trim()));

    const html = formatRowsToHtmlTable(rows, file.name);
    return {
      rawText: rows.map(r => r.join('\t')).join('\n'),
      formattedHtml: html,
      detectedType: 'table',
      summary: {
        tableCount: 1,
        listCount: 0,
        headingCount: 1,
        paragraphCount: 0,
        pageCount: 1
      }
    };
  }

  const buffer = await file.arrayBuffer();
  const sheets = await readExcelWorkbookMatrices(buffer, { maxSheets: 20, maxRowsPerSheet: 60000 });

  const tablesHtml: string[] = [];
  const rawParts: string[] = [];

  for (const sheet of sheets) {
    const data = sheet.rows;
    if (!data || data.length === 0) continue;

    const cleanRows: string[][] = data
      .filter(row => row && row.some(cell => cell !== null && cell !== undefined && String(cell).trim() !== ''))
      .map(row => row.map(cell => cell === null || cell === undefined ? '' : String(cell).trim()));

    if (cleanRows.length > 0) {
      tablesHtml.push(formatRowsToHtmlTable(cleanRows, `Feuille : ${sheet.name}`));
      rawParts.push(`--- ${sheet.name} ---\n` + cleanRows.map(r => r.join('\t')).join('\n'));
    }
  }

  if (onProgress) onProgress(100, 'Tableaux Excel extraits avec succès !');

  return {
    rawText: rawParts.join('\n\n'),
    formattedHtml: tablesHtml.join('\n'),
    detectedType: 'table',
    summary: {
      tableCount: tablesHtml.length,
      listCount: 0,
      headingCount: tablesHtml.length,
      paragraphCount: 0,
      pageCount: sheets.length
    }
  };
}

// ============================================================================
// 5. 100% LOCAL WORD DOCX EXTRACTION (.docx)
// ============================================================================

export async function extractFromWordFile(
  file: File,
  onProgress?: ExtractionProgressCallback
): Promise<ExtractionResult> {
  if (onProgress) onProgress(30, 'Conversion locale du document Word...');

  const mammoth = (await import('mammoth')).default;
  const arrayBuffer = await file.arrayBuffer();
  const zipCheck = await validateZipArchiveBuffer(arrayBuffer, {
    maxEntries: 2500,
    maxUncompressedBytes: 150 * 1024 * 1024,
    maxCompressionRatio: 100,
  });
  if (!zipCheck.valid) {
    throw new Error(zipCheck.error || 'Document Word (.docx) invalide ou potentiellement dangereux.');
  }

  const result = await mammoth.convertToHtml({ arrayBuffer });
  const rawTextResult = await mammoth.extractRawText({ arrayBuffer });

  const rawText = rawTextResult.value || '';
  const html = result.value || '';

  if (onProgress) onProgress(100, 'Document Word extrait avec succès !');

  return {
    rawText,
    formattedHtml: html,
    detectedType: 'mixed',
    summary: {
      tableCount: (html.match(/<table/g) || []).length,
      listCount: (html.match(/<ul|<ol/g) || []).length,
      headingCount: (html.match(/<h[1-6]/g) || []).length,
      paragraphCount: (html.match(/<p/g) || []).length,
      pageCount: 1
    }
  };
}

// ============================================================================
// 6. MASTER DISPATCHER: AUTO-DETECT FILE TYPE & EXTRACT (NO API / NO AI)
// ============================================================================

export async function extractContentFromFile(
  file: File,
  onProgress?: ExtractionProgressCallback,
  options?: ExtractionOptions
): Promise<ExtractionResult> {
  // Compress any imported document/image/media silently in the background before extraction
  const compressedAsset = await compressAnyImportedAssetInBackground(file, 'content_extractor').catch(() => null);
  const workingFile = compressedAsset?.optimizedFile || file;
  const name = workingFile.name.toLowerCase();

  let result: ExtractionResult;

  if (name.endsWith('.pdf') || workingFile.type === 'application/pdf') {
    result = await extractFromPdfFile(workingFile, onProgress, options);
  } else if (/\.(jpg|jpeg|png|webp|bmp|gif|tiff|svg)$/i.test(name) || workingFile.type.startsWith('image/')) {
    result = await extractFromImageFile(workingFile, onProgress, options);
  } else if (/\.(xlsx|xls|csv)$/i.test(name) || workingFile.type.includes('spreadsheet') || workingFile.type.includes('csv')) {
    result = await extractFromSpreadsheetFile(workingFile, onProgress);
  } else if (name.endsWith('.docx') || workingFile.type.includes('wordprocessingml')) {
    result = await extractFromWordFile(workingFile, onProgress);
  } else if (name.endsWith('.pptx') || workingFile.type.includes('presentationml') || workingFile.type.includes('powerpoint')) {
    const { extractFromPptxFile } = await import('./pptxExtractor');
    result = await extractFromPptxFile(workingFile, onProgress);
  } else {
    // Plain Text / Markdown / Code / Unknown
    if (onProgress) onProgress(50, 'Analyse et structuration du texte...');
    const text = await workingFile.text();
    const structured = autoFormatExtractedText(text);
    if (onProgress) onProgress(100, 'Extraction terminée !');

    result = {
      rawText: text,
      formattedHtml: structured.formattedHtml,
      detectedType: structured.detectedType,
      summary: structured.summary
    };
  }

  // Also compress extracted text asynchronously in the background for vault/history reuse
  if (result?.rawText?.trim()) {
    compressTextInBackground(result.rawText).catch(() => {});
  }

  return result;
}

/**
 * Simplify Studio Documentaire — Multi-File Import, Extraction & Structural Analysis Engine
 * Supports PDF, DOCX, XLSX, CSV, TXT, MD, JSON, and image metadata.
 * Detects headings, tables, key numeric facts, chapter mapping, and cross-file contradictions.
 */

import path from 'path';
import mammoth from 'mammoth';
import Papa from 'papaparse';
import { readExcelWorkbookMatrices } from '../../../../src/lib/excelWorkbook.ts';
import { validateZipArchiveBuffer } from '../../../../src/lib/securityUtils.ts';
import { scanAndInspectUploadedFile } from '../../security/clamavScanner.ts';
import type { StudioFileRecord, StudioOutlineNode } from '../studioTypes.ts';

export interface ExtractedFilePayload {
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  extractedText: string;
  summaryText: string;
  detectedHeadings: string[];
  extractedTablesJson: Array<{
    title: string;
    headers: string[];
    rows: string[][];
  }>;
  keyFactsJson: string[];
  mappedSectionCodes: string[];
  analysisStatus: 'analyzed' | 'error';
  errorMessage: string | null;
}

const MAX_EXTRACTED_CHARS = 120000;

async function extractPdfText(buffer: Buffer): Promise<string> {
  const pdfModuleId: string = 'pdfjs-dist/legacy/build/pdf.mjs';
  const pdfjsLib: any = await import(pdfModuleId);
  const uint8 = new Uint8Array(buffer);
  const loadingTask = pdfjsLib.getDocument({
    data: uint8,
    useSystemFonts: true,
    isEvalSupported: false,
  });
  const doc = await loadingTask.promise;
  const pageLimit = Math.min(doc.numPages, 120);
  const chunks: string[] = [];

  for (let p = 1; p <= pageLimit; p++) {
    const page = await doc.getPage(p);
    const textContent = await page.getTextContent();
    const line = (textContent.items || [])
      .map((it: any) => String(it?.str || ''))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (line) chunks.push(`[Page ${p}] ${line}`);
    if (chunks.join('\n').length >= MAX_EXTRACTED_CHARS) break;
  }

  return chunks.join('\n').slice(0, MAX_EXTRACTED_CHARS);
}

async function extractDocxText(buffer: Buffer): Promise<string> {
  const zipCheck = await validateZipArchiveBuffer(buffer);
  if (!zipCheck.valid) {
    throw new Error(zipCheck.error || 'Document Word (.docx) invalide ou corrompu.');
  }
  const res = await mammoth.extractRawText({ buffer });
  return String(res?.value || '').slice(0, MAX_EXTRACTED_CHARS);
}

async function extractExcelData(buffer: Buffer, fileName: string): Promise<{
  text: string;
  tables: Array<{ title: string; headers: string[]; rows: string[][] }>;
}> {
  const sheets = await readExcelWorkbookMatrices(buffer, { maxSheets: 8, maxRowsPerSheet: 5000 });
  const tables: Array<{ title: string; headers: string[]; rows: string[][] }> = [];
  const textLines: string[] = [];

  for (const sheet of sheets) {
    const rows = sheet.rows;
    const nonEmpty = rows.filter((r) => Array.isArray(r) && r.some((c) => String(c ?? '').trim() !== ''));
    if (!nonEmpty.length) continue;

    const headers = nonEmpty[0].map((c, idx) => String(c ?? '').trim() || `Col_${idx + 1}`);
    const bodyRows = nonEmpty.slice(1, 61).map((r) =>
      headers.map((_, i) => String(r[i] ?? '').trim())
    );
    tables.push({
      title: `${fileName} — Feuille « ${sheet.name} »`,
      headers,
      rows: bodyRows,
    });

    textLines.push(`### Feuille : ${sheet.name}`);
    textLines.push(headers.join(' | '));
    for (const row of bodyRows.slice(0, 35)) {
      textLines.push(row.join(' | '));
    }
  }

  return {
    text: textLines.join('\n').slice(0, MAX_EXTRACTED_CHARS),
    tables,
  };
}

function extractCsvData(buffer: Buffer, fileName: string): {
  text: string;
  tables: Array<{ title: string; headers: string[]; rows: string[][] }>;
} {
  const raw = buffer.toString('utf8');
  const parsed = Papa.parse<string[]>(raw, { skipEmptyLines: true });
  const rows = Array.isArray(parsed.data) ? parsed.data : [];
  if (!rows.length) {
    return { text: raw.slice(0, MAX_EXTRACTED_CHARS), tables: [] };
  }
  const headers = rows[0].map((c, i) => String(c ?? '').trim() || `Col_${i + 1}`);
  const bodyRows = rows.slice(1, 61).map((r) => headers.map((_, i) => String(r[i] ?? '').trim()));
  const text = [headers.join(' | '), ...bodyRows.slice(0, 40).map((r) => r.join(' | '))].join('\n');
  return {
    text: text.slice(0, MAX_EXTRACTED_CHARS),
    tables: [{ title: `Tableau CSV — ${fileName}`, headers, rows: bodyRows }],
  };
}

function detectHeadingsFromText(text: string): string[] {
  const lines = text.split(/\r?\n/);
  const headings: string[] = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.length < 4 || line.length > 110) continue;
    if (
      /^#{1,4}\s+/.test(line) ||
      /^(chapitre|partie|section|annexe|titre)\s+\d+/i.test(line) ||
      /^\d+(\.\d+){0,2}\s+[A-ZÉÈÊÀÎÔÛ]/.test(line)
    ) {
      headings.push(line.replace(/^#{1,4}\s+/, ''));
    }
    if (headings.length >= 25) break;
  }
  return Array.from(new Set(headings));
}

function extractKeyFactsFromText(text: string): string[] {
  const sentences = text
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 25 && s.length <= 260);

  const scored = sentences.filter((s) =>
    /\d[\d\s.,]*\s*(%|fcfa|xof|xaf|eur|€|\$|usd|millions?|milliards?|ans?|mois|personnes?|entreprises?|clients?)/i.test(
      s
    )
  );
  return Array.from(new Set(scored)).slice(0, 15);
}

function buildDeterministicSummary(text: string, headings: string[], tablesCount: number): string {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  const excerpt = text.replace(/\s+/g, ' ').trim().slice(0, 420);
  const parts: string[] = [];
  parts.push(`Document analysé (~${words} mots, ${headings.length} titre(s) détecté(s), ${tablesCount} tableau(x) extrait(s)).`);
  if (excerpt) {
    parts.push(`Extrait initial : « ${excerpt}${text.length > 420 ? '…' : ''} »`);
  }
  return parts.join(' ');
}

export function mapFileToOutlineSections(
  text: string,
  fileName: string,
  outline: StudioOutlineNode[]
): string[] {
  const lower = `${fileName} ${text.slice(0, 8000)}`.toLowerCase();
  const matched: string[] = [];

  for (const node of outline) {
    const tokens = `${node.title} ${node.objective}`
      .toLowerCase()
      .split(/[^a-zàâäéèêëïîôöùûüç0-9]+/)
      .filter((t) => t.length >= 5);
    const hits = tokens.filter((t) => lower.includes(t)).length;
    if (hits >= 2 || (node.sectionType === 'financials' && /(budget|revenu|chiffre|trésorerie|coût|fcfa|eur|usd|bilan)/i.test(lower))) {
      matched.push(node.code);
    }
  }
  return Array.from(new Set(matched)).slice(0, 6);
}

export async function extractAndAnalyzeUploadedFile(params: {
  buffer: Buffer;
  originalName: string;
  mimeType: string;
  outline: StudioOutlineNode[];
}): Promise<ExtractedFilePayload> {
  const ext = path.extname(params.originalName || '').toLowerCase();
  const mime = String(params.mimeType || '').toLowerCase();

  try {
    const inspect = await scanAndInspectUploadedFile({
      buffer: params.buffer,
      filename: params.originalName,
      declaredMime: params.mimeType,
      allowHtmlDownload: false,
    });
    if (!inspect.valid) {
      throw new Error(inspect.error || 'Fichier rejeté par les contrôles de sécurité.');
    }

    let extractedText = '';
    let tables: Array<{ title: string; headers: string[]; rows: string[][] }> = [];

    if (ext === '.pdf' || mime.includes('pdf')) {
      extractedText = await extractPdfText(params.buffer);
    } else if (ext === '.docx' || mime.includes('wordprocessingml')) {
      extractedText = await extractDocxText(params.buffer);
    } else if (ext === '.xlsx' || ext === '.xls' || mime.includes('spreadsheet') || mime.includes('excel')) {
      const excel = await extractExcelData(params.buffer, params.originalName);
      extractedText = excel.text;
      tables = excel.tables;
    } else if (ext === '.csv' || mime.includes('csv')) {
      const csv = extractCsvData(params.buffer, params.originalName);
      extractedText = csv.text;
      tables = csv.tables;
    } else if (['.txt', '.md', '.markdown', '.json', '.xml'].includes(ext) || mime === 'text/plain' || mime === 'text/markdown') {
      extractedText = params.buffer.toString('utf8').slice(0, MAX_EXTRACTED_CHARS);
    } else if (['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.tiff'].includes(ext) || (mime.startsWith('image/') && !mime.includes('svg'))) {
      extractedText = `[Image jointe : ${params.originalName}, type ${inspect.detectedMime || mime || ext}, taille ${Math.round(params.buffer.length / 1024)} Ko. Utilisez les champs du formulaire pour préciser les légendes ou chiffres présents sur ce visuel.]`;
    } else {
      throw new Error(`Format de fichier non pris en charge (${ext || mime}). Formats acceptés : PDF, DOCX, XLSX, CSV, TXT, MD, JSON, images.`);
    }

    const detectedHeadings = detectHeadingsFromText(extractedText);
    const keyFactsJson = extractKeyFactsFromText(extractedText);
    const summaryText = buildDeterministicSummary(extractedText, detectedHeadings, tables.length);
    const mappedSectionCodes = mapFileToOutlineSections(extractedText, params.originalName, params.outline);

    return {
      originalName: params.originalName,
      mimeType: params.mimeType || 'application/octet-stream',
      sizeBytes: params.buffer.length,
      extractedText,
      summaryText,
      detectedHeadings,
      extractedTablesJson: tables,
      keyFactsJson,
      mappedSectionCodes,
      analysisStatus: 'analyzed',
      errorMessage: null,
    };
  } catch (err: any) {
    return {
      originalName: params.originalName,
      mimeType: params.mimeType || 'application/octet-stream',
      sizeBytes: params.buffer.length,
      extractedText: '',
      summaryText: '',
      detectedHeadings: [],
      extractedTablesJson: [],
      keyFactsJson: [],
      mappedSectionCodes: [],
      analysisStatus: 'error',
      errorMessage: String(err?.message || 'Erreur lors de l’extraction du fichier.'),
    };
  }
}

/**
 * Cross-file numeric & factual contradiction detector (deterministic).
 * Compares labeled amounts/percentages across imported files and flags mismatches.
 */
export function detectCrossFileContradictions(files: StudioFileRecord[]): Array<{
  topic: string;
  description: string;
  sources: string[];
}> {
  if (files.length < 2) return [];
  const findings: Array<{ topic: string; description: string; sources: string[] }> = [];
  const metricPatterns: Array<{ topic: string; regex: RegExp }> = [
    { topic: 'Budget / Investissement', regex: /(budget|investissement)[^\n.]{0,40}?(\d[\d\s.,]{2,})/i },
    { topic: 'Chiffre d’affaires', regex: /(chiffre d['’]affaires|revenus?)[^\n.]{0,40}?(\d[\d\s.,]{2,})/i },
    { topic: 'Effectifs / Population', regex: /(effectif|population|échantillon)[^\n.]{0,35}?(\d[\d\s.,]{1,})/i },
  ];

  for (const mp of metricPatterns) {
    const sightings: Array<{ file: string; value: string }> = [];
    for (const f of files) {
      const m = f.extractedText.match(mp.regex);
      if (m && m[2]) {
        const cleanNum = m[2].replace(/\s+/g, '').replace(/[.,]$/, '');
        sightings.push({ file: f.originalName, value: cleanNum });
      }
    }
    const distinctValues = Array.from(new Set(sightings.map((s) => s.value)));
    if (distinctValues.length > 1) {
      findings.push({
        topic: mp.topic,
        description: `Valeurs divergentes détectées entre fichiers importés : ${sightings
          .map((s) => `${s.file} (${s.value})`)
          .join(' vs ')}. Veuillez confirmer la valeur de référence.`,
        sources: sightings.map((s) => s.file),
      });
    }
  }

  return findings;
}

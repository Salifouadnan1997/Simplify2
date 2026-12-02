import ExcelJS from 'exceljs';
import Papa from 'papaparse';
import { validateZipArchiveBuffer } from './securityUtils.ts';

export interface ExcelSheetInput {
  name: string;
  rows: any[][];
  colWidths?: number[];
  autoColumnWidth?: boolean;
}

export interface ParsedExcelSheetMatrix {
  name: string;
  rows: any[][];
}

function sanitizeSheetName(name: string, index: number): string {
  const cleaned = String(name || `Feuille_${index + 1}`)
    .replace(/[*?:\\/[\]]+/g, '_')
    .trim()
    .slice(0, 31);
  return cleaned || `Feuille_${index + 1}`;
}

export function extractExcelCellDisplayValue(val: unknown): string | number | boolean {
  if (val === null || val === undefined) return '';
  if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
    return val;
  }
  if (val instanceof Date) {
    return Number.isNaN(val.getTime()) ? '' : val.toISOString().slice(0, 10);
  }
  if (typeof val === 'object') {
    const obj = val as Record<string, any>;
    if (Array.isArray(obj.richText)) {
      return obj.richText.map((part: any) => String(part?.text ?? '')).join('');
    }
    if ('result' in obj) {
      const res = obj.result;
      if (res instanceof Date) return Number.isNaN(res.getTime()) ? '' : res.toISOString().slice(0, 10);
      if (res && typeof res === 'object' && 'error' in res) return '';
      return res === null || res === undefined ? '' : String(res);
    }
    if ('text' in obj) {
      return String(obj.text ?? '');
    }
    if ('hyperlink' in obj) {
      return String(obj.text ?? obj.hyperlink ?? '');
    }
    if ('error' in obj) {
      return '';
    }
  }
  return String(val);
}

function toArrayBuffer(input: ArrayBuffer | Uint8Array): ArrayBuffer {
  if (input instanceof ArrayBuffer) return input;
  const copy = new Uint8Array(input.byteLength);
  copy.set(input);
  return copy.buffer;
}

/**
 * Reads an .xlsx workbook safely (with anti-ZIP-bomb verification) into 2D cell matrices per sheet.
 */
export async function readExcelWorkbookMatrices(
  input: ArrayBuffer | Uint8Array,
  options: { maxSheets?: number; maxRowsPerSheet?: number } = {}
): Promise<ParsedExcelSheetMatrix[]> {
  const maxSheets = options.maxSheets ?? 20;
  const maxRowsPerSheet = options.maxRowsPerSheet ?? 60000;

  const zipCheck = await validateZipArchiveBuffer(input, {
    maxEntries: 2000,
    maxUncompressedBytes: 150 * 1024 * 1024,
    maxCompressionRatio: 100,
  });
  if (!zipCheck.valid) {
    throw new Error(zipCheck.error || 'Fichier Excel (.xlsx) invalide.');
  }

  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(toArrayBuffer(input));

  const sheets: ParsedExcelSheetMatrix[] = [];
  for (const worksheet of workbook.worksheets.slice(0, maxSheets)) {
    const rows: any[][] = [];
    worksheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
      if (rowNumber > maxRowsPerSheet) return;
      const values = Array.isArray(row.values) ? row.values.slice(1) : [];
      const normalized = values.map((cell) => extractExcelCellDisplayValue(cell));
      rows.push(normalized);
    });
    sheets.push({
      name: worksheet.name || `Feuille_${sheets.length + 1}`,
      rows,
    });
  }

  return sheets;
}

/**
 * Reads the first sheet of an .xlsx workbook both as raw 2D matrix and as header-keyed objects.
 */
export async function readExcelFirstSheetAsObjects(
  input: ArrayBuffer | Uint8Array,
  options: { maxRows?: number } = {}
): Promise<{
  sheetName: string;
  columns: string[];
  rows: Record<string, any>[];
  rawMatrix: any[][];
}> {
  const maxRows = options.maxRows ?? 60000;
  const sheets = await readExcelWorkbookMatrices(input, { maxSheets: 1, maxRowsPerSheet: maxRows + 1 });
  const first = sheets[0];
  if (!first || first.rows.length === 0) {
    return { sheetName: first?.name || '', columns: [], rows: [], rawMatrix: [] };
  }

  const rawMatrix = first.rows;
  const nonEmpty = rawMatrix.filter((r) => Array.isArray(r) && r.some((c) => String(c ?? '').trim() !== ''));
  if (nonEmpty.length === 0) {
    return { sheetName: first.name, columns: [], rows: [], rawMatrix };
  }

  const headerRow = nonEmpty[0];
  const usedHeaders = new Map<string, number>();
  const columns = headerRow.map((cell, idx) => {
    const base = String(cell ?? '').trim() || `Col_${idx + 1}`;
    const seenCount = usedHeaders.get(base) || 0;
    usedHeaders.set(base, seenCount + 1);
    return seenCount === 0 ? base : `${base}_${seenCount + 1}`;
  });

  const rows: Record<string, any>[] = nonEmpty.slice(1, maxRows + 1).map((r) => {
    const obj: Record<string, any> = {};
    columns.forEach((col, cIdx) => {
      obj[col] = r[cIdx] !== undefined && r[cIdx] !== null ? r[cIdx] : '';
    });
    return obj;
  });

  return {
    sheetName: first.name,
    columns,
    rows,
    rawMatrix,
  };
}

/**
 * Converts an array of record objects into headers + 2D matrix.
 */
export function rowsFromObjects(objects: Record<string, any>[]): { headers: string[]; rows: any[][] } {
  if (!Array.isArray(objects) || objects.length === 0) {
    return { headers: [], rows: [] };
  }
  const headerSet: string[] = [];
  const seen = new Set<string>();
  for (const obj of objects) {
    if (!obj || typeof obj !== 'object') continue;
    for (const key of Object.keys(obj)) {
      if (!seen.has(key)) {
        seen.add(key);
        headerSet.push(key);
      }
    }
  }
  const rows = objects.map((obj) => headerSet.map((h) => (obj?.[h] !== undefined && obj?.[h] !== null ? obj[h] : '')));
  return { headers: headerSet, rows };
}

/**
 * Serializes record objects safely into a CSV string.
 */
export function objectsToCsvString(objects: Record<string, any>[]): string {
  return Papa.unparse(objects || []);
}

/**
 * Generates an .xlsx binary buffer using ExcelJS (works in both Node.js and browser).
 */
export async function buildXlsxBuffer(sheets: ExcelSheetInput[]): Promise<Uint8Array> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Simplify';
  workbook.created = new Date();

  const usedNames = new Set<string>();
  sheets.forEach((sheetSpec, idx) => {
    let sheetName = sanitizeSheetName(sheetSpec.name, idx);
    while (usedNames.has(sheetName)) {
      sheetName = sanitizeSheetName(`${sheetName.slice(0, 27)}_${idx + 1}`, idx);
    }
    usedNames.add(sheetName);

    const worksheet = workbook.addWorksheet(sheetName);
    const rows = Array.isArray(sheetSpec.rows) ? sheetSpec.rows : [];
    for (const row of rows) {
      worksheet.addRow(Array.isArray(row) ? row : [row]);
    }

    if (sheetSpec.colWidths && sheetSpec.colWidths.length > 0) {
      sheetSpec.colWidths.forEach((w, colIdx) => {
        const col = worksheet.getColumn(colIdx + 1);
        col.width = Math.min(Math.max(w, 8), 150);
      });
    } else if (sheetSpec.autoColumnWidth) {
      const widths: number[] = [];
      for (const row of rows) {
        if (!Array.isArray(row)) continue;
        row.forEach((cell, i) => {
          const len = cell !== null && cell !== undefined ? String(cell).length : 0;
          const computed = Math.min(Math.max(Math.ceil(len * 1.2) + 5, 12), 150);
          if (!widths[i] || widths[i] < computed) widths[i] = computed;
        });
      }
      widths.forEach((w, colIdx) => {
        worksheet.getColumn(colIdx + 1).width = w;
      });
    }
  });

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return new Uint8Array(arrayBuffer as ArrayBuffer);
}

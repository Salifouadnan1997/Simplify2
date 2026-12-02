/**
 * Timestamped UTF-8 BOM CSV export utility (Excel & LibreOffice safe, RFC-4180 escaping).
 */

function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const raw = typeof value === 'object' ? JSON.stringify(value) : String(value);
  const needsQuotes = /[",\r\n;]/.test(raw);
  const escaped = raw.replace(/"/g, '""');
  return needsQuotes ? `"${escaped}"` : escaped;
}

export function buildCsvContent(headers: string[], rows: Array<Array<unknown>>): string {
  const headerLine = headers.map(escapeCsvCell).join(',');
  const dataLines = rows.map((row) => row.map(escapeCsvCell).join(','));
  // Prepend UTF-8 BOM so Excel preserves accented characters & Arabic RTL text cleanly
  return '\uFEFF' + [headerLine, ...dataLines].join('\r\n');
}

export function buildTimestampedFilename(prefix: string, extension = 'csv'): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(
    now.getHours()
  )}-${pad(now.getMinutes())}`;
  const safePrefix = prefix
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/gi, '-')
    .replace(/^-+|-+$/g, '');
  return `${safePrefix || 'export'}_${stamp}.${extension}`;
}

export function downloadCsvFile(
  filenamePrefix: string,
  headers: string[],
  rows: Array<Array<unknown>>
): string {
  const csv = buildCsvContent(headers, rows);
  const filename = buildTimestampedFilename(filenamePrefix, 'csv');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
}

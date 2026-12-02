/**
 * Security utilities for backend/client request validation, magic-byte inspection,
 * and anti-ZIP-bomb archive verification.
 */

import JSZip from 'jszip';

// Allowed MIME types for AI processing & document uploads (SVG intentionally excluded to prevent XSS)
export const ALLOWED_IMAGE_MIMES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/bmp',
  'image/tiff',
];

export const ALLOWED_DOC_MIMES = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/plain',
  'text/csv',
  'application/json',
];

export const ALLOWED_AUDIO_MIMES = [
  'audio/mp3',
  'audio/mpeg',
  'audio/wav',
  'audio/x-wav',
  'audio/webm',
  'audio/ogg',
  'audio/aac',
  'audio/mp4',
  'audio/m4a',
  'audio/x-m4a',
  'audio/flac',
  'audio/opus',
];

function decodeBase64Prefix(base64Content: string, maxBytes = 512): Uint8Array {
  const clean = base64Content.replace(/\s+/g, '');
  const charCount = Math.min(clean.length, Math.ceil((maxBytes * 4) / 3) + 4);
  const slice = clean.slice(0, charCount - (charCount % 4));
  if (!slice) return new Uint8Array(0);
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(slice, 'base64'));
  }
  const binary = atob(slice);
  const arr = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    arr[i] = binary.charCodeAt(i);
  }
  return arr;
}

function bytesToAscii(bytes: Uint8Array, limit = 512): string {
  const len = Math.min(bytes.length, limit);
  let out = '';
  for (let i = 0; i < len; i++) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
}

function startsWithBytes(bytes: Uint8Array, sig: number[], offset = 0): boolean {
  if (bytes.length < offset + sig.length) return false;
  for (let i = 0; i < sig.length; i++) {
    if (bytes[offset + i] !== sig[i]) return false;
  }
  return true;
}

export function detectMagicMime(bytes: Uint8Array): string | null {
  if (!bytes || bytes.length === 0) return null;

  // Executables / scripts (always blocked)
  if (
    startsWithBytes(bytes, [0x4d, 0x5a]) || // MZ (Windows PE/EXE/DLL)
    startsWithBytes(bytes, [0x7f, 0x45, 0x4c, 0x46]) || // \x7fELF
    startsWithBytes(bytes, [0xca, 0xfe, 0xba, 0xbe]) || // Mach-O fat binary
    startsWithBytes(bytes, [0xcf, 0xfa, 0xed, 0xfe]) || // Mach-O 64-bit
    startsWithBytes(bytes, [0x23, 0x21]) // Shebang #!
  ) {
    return 'application/x-executable';
  }

  // Legacy OLE2 compound binary (.doc / .xls / .ppt)
  if (startsWithBytes(bytes, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) {
    return 'application/x-ole-storage';
  }

  // PDF (%PDF- within first 32 bytes)
  const headAscii = bytesToAscii(bytes, 512);
  const pdfIdx = headAscii.slice(0, 32).indexOf('%PDF-');
  if (pdfIdx >= 0) {
    return 'application/pdf';
  }

  // Images
  if (startsWithBytes(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  if (startsWithBytes(bytes, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (startsWithBytes(bytes, [0x47, 0x49, 0x46, 0x38, 0x37, 0x61]) || startsWithBytes(bytes, [0x47, 0x49, 0x46, 0x38, 0x39, 0x61])) {
    return 'image/gif';
  }
  if (startsWithBytes(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWithBytes(bytes, [0x57, 0x45, 0x42, 0x50], 8)) {
    return 'image/webp';
  }
  if (startsWithBytes(bytes, [0x42, 0x4d])) return 'image/bmp';
  if (startsWithBytes(bytes, [0x49, 0x49, 0x2a, 0x00]) || startsWithBytes(bytes, [0x4d, 0x4d, 0x00, 0x2a])) {
    return 'image/tiff';
  }

  // ZIP / OOXML containers (.zip, .docx, .xlsx, .pptx)
  if (
    startsWithBytes(bytes, [0x50, 0x4b, 0x03, 0x04]) ||
    startsWithBytes(bytes, [0x50, 0x4b, 0x05, 0x06]) ||
    startsWithBytes(bytes, [0x50, 0x4b, 0x07, 0x08])
  ) {
    return 'application/zip';
  }

  // Audio formats
  if (startsWithBytes(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWithBytes(bytes, [0x57, 0x41, 0x56, 0x45], 8)) {
    return 'audio/wav';
  }
  if (startsWithBytes(bytes, [0x49, 0x44, 0x33])) return 'audio/mpeg'; // ID3 tag
  if (bytes.length >= 2 && bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0) return 'audio/mpeg'; // MP3 / ADTS AAC frame sync
  if (startsWithBytes(bytes, [0x4f, 0x67, 0x67, 0x53])) return 'audio/ogg'; // OggS
  if (startsWithBytes(bytes, [0x66, 0x4c, 0x61, 0x43])) return 'audio/flac'; // fLaC
  if (startsWithBytes(bytes, [0x1a, 0x45, 0xdf, 0xa3])) return 'audio/webm'; // Matroska/WebM EBML
  if (startsWithBytes(bytes, [0x66, 0x74, 0x79, 0x70], 4)) return 'audio/mp4'; // MP4/M4A ftyp box

  // HTML / SVG / XML polyglot markup detection
  const trimmedHead = headAscii.replace(/^\uFEFF/, '').trimStart().toLowerCase();
  if (
    trimmedHead.startsWith('<svg') ||
    (trimmedHead.startsWith('<?xml') && trimmedHead.includes('<svg'))
  ) {
    return 'image/svg+xml';
  }
  if (
    trimmedHead.startsWith('<!doctype html') ||
    trimmedHead.startsWith('<html') ||
    trimmedHead.startsWith('<script')
  ) {
    return 'text/html';
  }

  return null;
}

/**
 * Validates base64 data and checks file size limits + dangerous binary headers
 */
export function validateBase64Payload(
  base64Str: string,
  maxBytes: number = 25 * 1024 * 1024
): { valid: boolean; base64Content: string; declaredMime?: string; error?: string } {
  if (!base64Str || typeof base64Str !== 'string') {
    return { valid: false, base64Content: '', error: 'Payload vide ou invalide' };
  }

  let declaredMime: string | undefined;
  let base64Content = base64Str.trim();

  if (base64Content.startsWith('data:')) {
    const commaIdx = base64Content.indexOf(';base64,');
    if (commaIdx > 5) {
      declaredMime = base64Content.slice(5, commaIdx).trim().toLowerCase();
      base64Content = base64Content.slice(commaIdx + 8);
    }
  }

  const estimatedSize = Math.ceil((base64Content.length * 3) / 4);
  if (estimatedSize > maxBytes) {
    return {
      valid: false,
      base64Content: '',
      error: `Fichier trop volumineux (${Math.round(estimatedSize / 1024 / 1024)} Mo). La taille maximale autorisée est de ${Math.round(maxBytes / 1024 / 1024)} Mo.`,
    };
  }

  const headerBytes = decodeBase64Prefix(base64Content, 512);
  const magic = detectMagicMime(headerBytes);
  if (magic === 'application/x-executable') {
    return { valid: false, base64Content: '', error: 'Type de fichier non autorisé (exécutable détecté).' };
  }

  return { valid: true, base64Content, declaredMime };
}

/**
 * Validates that an image payload is a real raster image (blocks SVG/HTML/executables)
 */
export function validateImagePayload(
  payload: string
): { valid: boolean; base64Content: string; mimeType: string; error?: string } {
  const check = validateBase64Payload(payload, 20 * 1024 * 1024);
  if (!check.valid) {
    return { valid: false, base64Content: '', mimeType: '', error: check.error };
  }

  const headerBytes = decodeBase64Prefix(check.base64Content, 512);
  const magicMime = detectMagicMime(headerBytes);

  if (!magicMime || !ALLOWED_IMAGE_MIMES.includes(magicMime)) {
    return {
      valid: false,
      base64Content: '',
      mimeType: '',
      error: "Format d'image invalide ou non supporté (images raster PNG/JPEG/WEBP/GIF/BMP/TIFF uniquement).",
    };
  }

  return { valid: true, base64Content: check.base64Content, mimeType: magicMime };
}

/**
 * Validates that a PDF payload genuinely starts with %PDF- magic bytes
 */
export function validatePdfPayload(payload: string): { valid: boolean; base64Content: string; error?: string } {
  const check = validateBase64Payload(payload, 35 * 1024 * 1024);
  if (!check.valid) {
    return { valid: false, base64Content: '', error: check.error };
  }

  const headerBytes = decodeBase64Prefix(check.base64Content, 64);
  const magicMime = detectMagicMime(headerBytes);
  if (magicMime !== 'application/pdf') {
    return { valid: false, base64Content: '', error: "Le fichier transmis n'est pas un document PDF valide." };
  }

  return { valid: true, base64Content: check.base64Content };
}

/**
 * Validates that an audio payload is safe and has no disguised executable/HTML/PDF content
 */
export function validateAudioPayload(
  payload: string,
  declaredMime?: string
): { valid: boolean; base64Content: string; mimeType: string; error?: string } {
  const check = validateBase64Payload(payload, 25 * 1024 * 1024);
  if (!check.valid) {
    return { valid: false, base64Content: '', mimeType: '', error: check.error };
  }

  const mime = (declaredMime || check.declaredMime || 'audio/webm').split(';')[0].trim().toLowerCase();
  if (!ALLOWED_AUDIO_MIMES.includes(mime) && !mime.startsWith('audio/')) {
    return { valid: false, base64Content: '', mimeType: '', error: 'Format audio non supporté.' };
  }

  const headerBytes = decodeBase64Prefix(check.base64Content, 512);
  const magicMime = detectMagicMime(headerBytes);
  if (
    magicMime === 'application/x-executable' ||
    magicMime === 'text/html' ||
    magicMime === 'image/svg+xml' ||
    magicMime === 'application/pdf' ||
    magicMime === 'application/zip'
  ) {
    return { valid: false, base64Content: '', mimeType: '', error: 'Contenu audio invalide ou non autorisé.' };
  }

  return { valid: true, base64Content: check.base64Content, mimeType: mime };
}

export interface ZipValidationOptions {
  maxEntries?: number;
  maxUncompressedBytes?: number;
  maxCompressionRatio?: number;
}

/**
 * Validates a ZIP/OOXML (.zip, .docx, .xlsx, .pptx) buffer against ZIP bombs & Zip Slip path traversal.
 */
export async function validateZipArchiveBuffer(
  buffer: ArrayBuffer | Uint8Array | Buffer,
  options: ZipValidationOptions = {}
): Promise<{ valid: boolean; entryCount: number; totalUncompressedBytes: number; error?: string }> {
  const maxEntries = options.maxEntries ?? 1500;
  const maxUncompressedBytes = options.maxUncompressedBytes ?? 150 * 1024 * 1024;
  const maxCompressionRatio = options.maxCompressionRatio ?? 100;

  const uint8 =
    buffer instanceof Uint8Array
      ? buffer
      : new Uint8Array(buffer);

  const magic = detectMagicMime(uint8.subarray(0, 32));
  if (magic === 'application/x-ole-storage') {
    return {
      valid: false,
      entryCount: 0,
      totalUncompressedBytes: 0,
      error: 'Ancien format binaire Office (OLE2) non pris en charge par sécurité. Veuillez convertir en format moderne (.xlsx / .docx / .pptx).',
    };
  }
  if (magic !== 'application/zip') {
    return {
      valid: false,
      entryCount: 0,
      totalUncompressedBytes: 0,
      error: "L'archive ou le document Office transmis n'a pas une signature ZIP valide.",
    };
  }

  try {
    const zip = await JSZip.loadAsync(uint8);
    const entries = Object.values(zip.files);
    if (entries.length > maxEntries) {
      return {
        valid: false,
        entryCount: entries.length,
        totalUncompressedBytes: 0,
        error: `Archive rejetée : trop d'entrées internes (${entries.length} > ${maxEntries}).`,
      };
    }

    let totalUncompressed = 0;
    for (const entry of entries) {
      const name = String(entry.name || '');
      if (
        name.includes('..') ||
        name.startsWith('/') ||
        name.startsWith('\\') ||
        /^[a-zA-Z]:/.test(name) ||
        name.includes('\0')
      ) {
        return {
          valid: false,
          entryCount: entries.length,
          totalUncompressedBytes: totalUncompressed,
          error: 'Archive rejetée : chemin interne non autorisé détecté.',
        };
      }

      const internalData = (entry as any)._data;
      const uncompressedSize = Number(internalData?.uncompressedSize ?? 0);
      const compressedSize = Number(internalData?.compressedSize ?? 0);

      if (Number.isFinite(uncompressedSize) && uncompressedSize > 0) {
        totalUncompressed += uncompressedSize;
        if (totalUncompressed > maxUncompressedBytes) {
          return {
            valid: false,
            entryCount: entries.length,
            totalUncompressedBytes: totalUncompressed,
            error: `Archive rejetée : taille décompressée excessive (> ${Math.round(maxUncompressedBytes / 1024 / 1024)} Mo).`,
          };
        }
        if (uncompressedSize > 64 * 1024 && compressedSize >= 0) {
          const ratio = uncompressedSize / Math.max(compressedSize, 1);
          if (ratio > maxCompressionRatio) {
            return {
              valid: false,
              entryCount: entries.length,
              totalUncompressedBytes: totalUncompressed,
              error: 'Archive rejetée : taux de compression suspect (protection anti-ZIP bomb).',
            };
          }
        }
      }
    }

    return {
      valid: true,
      entryCount: entries.length,
      totalUncompressedBytes: totalUncompressed,
    };
  } catch {
    return {
      valid: false,
      entryCount: 0,
      totalUncompressedBytes: 0,
      error: 'Archive corrompue ou illisible.',
    };
  }
}

/**
 * Inspects an uploaded file buffer on server endpoints to block spoofed MIME types,
 * executables, SVG XSS payloads, and ZIP bombs.
 */
export async function inspectUploadedFileBuffer(params: {
  buffer: Buffer | Uint8Array;
  filename: string;
  declaredMime?: string;
  allowHtmlDownload?: boolean;
}): Promise<{ valid: boolean; detectedMime: string | null; error?: string }> {
  const bytes = params.buffer instanceof Uint8Array ? params.buffer : new Uint8Array(params.buffer);
  const name = String(params.filename || '').toLowerCase();
  const dotIdx = name.lastIndexOf('.');
  const ext = dotIdx >= 0 ? name.slice(dotIdx) : '';
  const declared = String(params.declaredMime || '').toLowerCase();

  const magic = detectMagicMime(bytes.subarray(0, 1024));
  if (magic === 'application/x-executable') {
    return { valid: false, detectedMime: magic, error: 'Fichier exécutable non autorisé.' };
  }

  if (ext === '.svg' || declared === 'image/svg+xml' || (magic === 'image/svg+xml' && !params.allowHtmlDownload)) {
    return {
      valid: false,
      detectedMime: magic,
      error: 'Les fichiers SVG bruts ne sont pas autorisés dans ce flux de téléversement.',
    };
  }

  if (['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.tiff'].includes(ext)) {
    if (!magic || !ALLOWED_IMAGE_MIMES.includes(magic)) {
      return { valid: false, detectedMime: magic, error: 'Image invalide ou signature binaire incohérente.' };
    }
    return { valid: true, detectedMime: magic };
  }

  if (ext === '.pdf') {
    if (magic !== 'application/pdf') {
      return { valid: false, detectedMime: magic, error: 'Le fichier PDF transmis est invalide.' };
    }
    return { valid: true, detectedMime: magic };
  }

  if (['.zip', '.docx', '.xlsx', '.pptx'].includes(ext)) {
    const zipCheck = await validateZipArchiveBuffer(bytes);
    if (!zipCheck.valid) {
      return { valid: false, detectedMime: magic, error: zipCheck.error || 'Archive invalide.' };
    }
    return { valid: true, detectedMime: 'application/zip' };
  }

  if (['.mp3', '.wav', '.ogg', '.webm', '.m4a', '.aac', '.flac', '.opus'].includes(ext)) {
    if (magic === 'text/html' || magic === 'application/pdf' || magic === 'application/zip') {
      return { valid: false, detectedMime: magic, error: 'Signature binaire audio invalide.' };
    }
    return { valid: true, detectedMime: magic };
  }

  if (ext === '.html') {
    if (!params.allowHtmlDownload) {
      return { valid: false, detectedMime: magic, error: 'Fichiers HTML non autorisés.' };
    }
    return { valid: true, detectedMime: 'text/html' };
  }

  if (['.txt', '.csv', '.md', '.json'].includes(ext)) {
    // Reject binary files pretending to be text/csv
    const sample = bytes.subarray(0, Math.min(bytes.length, 4096));
    for (let i = 0; i < sample.length; i++) {
      if (sample[i] === 0) {
        return { valid: false, detectedMime: magic, error: 'Contenu binaire détecté dans un fichier texte.' };
      }
    }
    return { valid: true, detectedMime: 'text/plain' };
  }

  return { valid: true, detectedMime: magic };
}

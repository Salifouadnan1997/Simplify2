/**
 * Background Document & Audio Compression Engine
 * Compresses documents (any size/volume) and audio payloads asynchronously in a Web Worker
 * using native CompressionStream('gzip') with automatic LZ-String fallback.
 */

import LZString from 'lz-string';
import localforage from 'localforage';

export interface CompressedDocumentPayload {
  codec: 'gzip-b64' | 'lz-b64' | 'raw';
  originalBytes: number;
  compressedBytes: number;
  compressionRatio: number;
  data: string;
}

export interface CompressedBinaryPayload {
  codec: 'gzip-b64' | 'raw-b64';
  mimeType: string;
  originalBytes: number;
  compressedBytes: number;
  data: string;
}

function uint8ToBase64(bytes: Uint8Array): string {
  const CHUNK_SIZE = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += CHUNK_SIZE) {
    const slice = bytes.subarray(i, Math.min(i + CHUNK_SIZE, bytes.length));
    parts.push(String.fromCharCode.apply(null, Array.from(slice)));
  }
  return btoa(parts.join(''));
}

function base64ToUint8(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

async function gzipBytesViaStream(input: Uint8Array): Promise<Uint8Array> {
  const cs = new CompressionStream('gzip');
  const writer = cs.writable.getWriter();
  const safeCopy = new Uint8Array(input.byteLength);
  safeCopy.set(input);
  writer.write(safeCopy);
  writer.close();
  const compressedBuffer = await new Response(cs.readable).arrayBuffer();
  return new Uint8Array(compressedBuffer);
}

async function gunzipBytesViaStream(input: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream('gzip');
  const writer = ds.writable.getWriter();
  const safeCopy = new Uint8Array(input.byteLength);
  safeCopy.set(input);
  writer.write(safeCopy);
  writer.close();
  const decompressedBuffer = await new Response(ds.readable).arrayBuffer();
  return new Uint8Array(decompressedBuffer);
}

// Inline Web Worker code for non-blocking background compression of massive documents
const WORKER_SCRIPT = `
self.onmessage = async function(e) {
  const { id, action, bytes, mode } = e.data;
  try {
    if (typeof CompressionStream === 'undefined' || typeof DecompressionStream === 'undefined') {
      self.postMessage({ id, error: 'NO_COMPRESSION_STREAM' });
      return;
    }
    const stream = action === 'compress'
      ? new CompressionStream('gzip')
      : new DecompressionStream('gzip');
    const writer = stream.writable.getWriter();
    writer.write(bytes);
    writer.close();
    const resultBuffer = await new Response(stream.readable).arrayBuffer();
    self.postMessage({ id, buffer: resultBuffer }, [resultBuffer]);
  } catch (err) {
    self.postMessage({ id, error: String(err && err.message ? err.message : err) });
  }
};
`;

let compressionWorker: Worker | null = null;
let workerDisabled = false;
let workerJobId = 0;
const pendingWorkerJobs = new Map<
  number,
  { resolve: (buf: Uint8Array) => void; reject: (err: Error) => void }
>();

function getCompressionWorker(): Worker | null {
  if (workerDisabled || typeof window === 'undefined' || typeof Worker === 'undefined') {
    return null;
  }
  if (typeof CompressionStream === 'undefined' || typeof DecompressionStream === 'undefined') {
    workerDisabled = true;
    return null;
  }
  if (!compressionWorker) {
    try {
      const blob = new Blob([WORKER_SCRIPT], { type: 'application/javascript' });
      const workerUrl = URL.createObjectURL(blob);
      compressionWorker = new Worker(workerUrl);
      URL.revokeObjectURL(workerUrl);

      compressionWorker.onmessage = (e: MessageEvent) => {
        const { id, buffer, error } = e.data || {};
        const job = pendingWorkerJobs.get(id);
        if (!job) return;
        pendingWorkerJobs.delete(id);
        if (error || !buffer) {
          job.reject(new Error(error || 'Worker compression error'));
        } else {
          job.resolve(new Uint8Array(buffer));
        }
      };

      compressionWorker.onerror = () => {
        workerDisabled = true;
        compressionWorker?.terminate();
        compressionWorker = null;
      };
    } catch {
      workerDisabled = true;
      return null;
    }
  }
  return compressionWorker;
}

async function runGzipOperation(action: 'compress' | 'decompress', input: Uint8Array): Promise<Uint8Array> {
  const worker = getCompressionWorker();
  if (worker) {
    try {
      return await new Promise<Uint8Array>((resolve, reject) => {
        const id = ++workerJobId;
        pendingWorkerJobs.set(id, { resolve, reject });
        const transferCopy = new Uint8Array(input.byteLength);
        transferCopy.set(input);
        worker.postMessage({ id, action, bytes: transferCopy }, [transferCopy.buffer]);
      });
    } catch {
      // Fall through to main-thread async stream
    }
  }
  return action === 'compress'
    ? gzipBytesViaStream(input)
    : gunzipBytesViaStream(input);
}

/**
 * Compresses any document text in the background before processing or saving to history.
 */
export async function compressTextInBackground(text: string): Promise<CompressedDocumentPayload> {
  const safeText = String(text || '');
  const encoder = new TextEncoder();
  const rawBytes = encoder.encode(safeText);
  const originalBytes = rawBytes.byteLength;

  if (originalBytes === 0) {
    return {
      codec: 'raw',
      originalBytes: 0,
      compressedBytes: 0,
      compressionRatio: 1,
      data: '',
    };
  }

  // 1. Primary: Native GZIP via background Web Worker / CompressionStream
  if (typeof CompressionStream !== 'undefined') {
    try {
      const gzBytes = await runGzipOperation('compress', rawBytes);
      const b64 = uint8ToBase64(gzBytes);
      return {
        codec: 'gzip-b64',
        originalBytes,
        compressedBytes: b64.length,
        compressionRatio: Number((b64.length / Math.max(1, originalBytes)).toFixed(3)),
        data: b64,
      };
    } catch {
      // Fall through to LZ-String
    }
  }

  // 2. Fallback: LZ-String Base64 compression
  try {
    const lzData = LZString.compressToBase64(safeText);
    if (lzData) {
      return {
        codec: 'lz-b64',
        originalBytes,
        compressedBytes: lzData.length,
        compressionRatio: Number((lzData.length / Math.max(1, originalBytes)).toFixed(3)),
        data: lzData,
      };
    }
  } catch {
    // Fall through to raw
  }

  return {
    codec: 'raw',
    originalBytes,
    compressedBytes: originalBytes,
    compressionRatio: 1,
    data: safeText,
  };
}

/**
 * Decompresses any stored compressed document payload back to full UTF-8 text.
 */
export async function decompressTextInBackground(
  payload: CompressedDocumentPayload | string | null | undefined
): Promise<string> {
  if (!payload) return '';
  if (typeof payload === 'string') return payload;
  if (!payload.data) return '';

  if (payload.codec === 'raw') {
    return payload.data;
  }

  if (payload.codec === 'gzip-b64') {
    try {
      const gzBytes = base64ToUint8(payload.data);
      const rawBytes = await runGzipOperation('decompress', gzBytes);
      return new TextDecoder().decode(rawBytes);
    } catch (err) {
      console.warn('GZIP decompression fallback warning:', err);
      return '';
    }
  }

  if (payload.codec === 'lz-b64') {
    return LZString.decompressFromBase64(payload.data) || '';
  }

  return String(payload.data || '');
}

/**
 * Compresses binary audio or document file bytes in the background for compact storage.
 */
export async function compressBinaryFileInBackground(
  file: Blob,
  mimeType = 'application/octet-stream'
): Promise<CompressedBinaryPayload> {
  const arrBuf = await file.arrayBuffer();
  const rawBytes = new Uint8Array(arrBuf);
  const originalBytes = rawBytes.byteLength;

  if (typeof CompressionStream !== 'undefined' && originalBytes > 0) {
    try {
      const gzBytes = await runGzipOperation('compress', rawBytes);
      // Use GZIP if it reduces or matches size, otherwise store clean raw-b64
      if (gzBytes.byteLength < rawBytes.byteLength) {
        const b64 = uint8ToBase64(gzBytes);
        return {
          codec: 'gzip-b64',
          mimeType: mimeType || file.type || 'application/octet-stream',
          originalBytes,
          compressedBytes: b64.length,
          data: b64,
        };
      }
    } catch {
      // Fall through to raw-b64
    }
  }

  const rawB64 = uint8ToBase64(rawBytes);
  return {
    codec: 'raw-b64',
    mimeType: mimeType || file.type || 'application/octet-stream',
    originalBytes,
    compressedBytes: rawB64.length,
    data: rawB64,
  };
}

/**
 * Decompresses stored binary payload back into a playable/downloadable Blob.
 */
export async function decompressBinaryToBlob(
  payload: CompressedBinaryPayload | null | undefined
): Promise<Blob | null> {
  if (!payload || !payload.data) return null;
  try {
    const bytes = base64ToUint8(payload.data);
    if (payload.codec === 'gzip-b64') {
      const rawBytes = await runGzipOperation('decompress', bytes);
      const copy = new Uint8Array(rawBytes.byteLength);
      copy.set(rawBytes);
      return new Blob([copy], { type: payload.mimeType || 'application/octet-stream' });
    }
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    return new Blob([copy], { type: payload.mimeType || 'application/octet-stream' });
  } catch {
    return null;
  }
}

/**
 * Normalizes and compresses a document in the background before translation or storage.
 */
export async function preprocessDocumentInBackground(rawText: string): Promise<{
  normalizedText: string;
  compressed: CompressedDocumentPayload;
}> {
  const normalizedText = String(rawText || '')
    .replace(/\u0000/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{4,}/g, '\n\n\n')
    .trim();

  const compressed = await compressTextInBackground(normalizedText);
  return { normalizedText, compressed };
}

const compressedVaultStore = localforage.createInstance({
  name: 'SimplifyCompressedVault',
  storeName: 'imported_assets_v1',
});

export interface CompressedImportedAssetResult {
  assetKey: string;
  sourceModule: string;
  fileName: string;
  mimeType: string;
  originalBytes: number;
  compressedBytes: number;
  optimizedFile: File;
  compressedBinary?: CompressedBinaryPayload;
  compressedText?: CompressedDocumentPayload;
}

export interface SilentAssetCompressionResult {
  blob: Blob;
  filename: string;
  mimeType: string;
  originalBytes: number;
  compressedBytes: number;
  wasCompressed: boolean;
}

/**
 * Compresses large images cleanly in the background while preserving readability (OCR, PDF, Editor).
 */
async function compressImageFileLosslessOrVisual(file: File): Promise<File> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') return file;
  if (file.type === 'image/svg+xml' || file.type === 'image/png' || /\.png$/i.test(file.name) || file.size < 120 * 1024) return file;

  return new Promise<File>((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    const timer = window.setTimeout(() => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    }, 6000);

    img.onload = () => {
      window.clearTimeout(timer);
      try {
        URL.revokeObjectURL(objectUrl);
        let { width, height } = img;
        const maxDim = 1800;
        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.max(1, Math.round((height * maxDim) / width));
            width = maxDim;
          } else {
            width = Math.max(1, Math.round((width * maxDim) / height));
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(file);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const targetMime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        canvas.toBlob(
          (blob) => {
            if (blob && blob.size > 0 && blob.size < file.size) {
              const nextName =
                targetMime === 'image/jpeg' && !/\.jpe?g$/i.test(file.name)
                  ? file.name.replace(/\.[^.]+$/, '.jpg')
                  : file.name;
              resolve(new File([blob], nextName, { type: targetMime }));
            } else {
              resolve(file);
            }
          },
          targetMime,
          0.84
        );
      } catch {
        resolve(file);
      }
    };

    img.onerror = () => {
      window.clearTimeout(timer);
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };

    img.src = objectUrl;
  });
}

async function optimizePdfViaServerOrPdfLib(
  blob: Blob,
  filename: string,
  signal?: AbortSignal
): Promise<SilentAssetCompressionResult> {
  const originalBytes = blob.size;
  const fallback: SilentAssetCompressionResult = {
    blob,
    filename,
    mimeType: 'application/pdf',
    originalBytes,
    compressedBytes: originalBytes,
    wasCompressed: false,
  };

  if (originalBytes < 90 * 1024 || originalBytes > 80 * 1024 * 1024) {
    return fallback;
  }

  // 1. Primary: Server Ghostscript silent PDF optimizer (/api/compress/asset)
  if (typeof fetch !== 'undefined' && typeof FormData !== 'undefined') {
    const controller = new AbortController();
    const timeoutId =
      typeof window !== 'undefined' ? window.setTimeout(() => controller.abort(), 32000) : null;
    const onExternalAbort = () => controller.abort();
    if (signal) {
      if (signal.aborted) return fallback;
      signal.addEventListener('abort', onExternalAbort, { once: true });
    }
    try {
      const formData = new FormData();
      formData.append('file', blob, filename);
      formData.append('filename', filename);
      formData.append('mimeType', 'application/pdf');

      const resp = await fetch('/api/compress/asset', {
        method: 'POST',
        body: formData,
        signal: controller.signal,
      });

      if (resp.ok) {
        const outBuf = await resp.arrayBuffer();
        const outBytes = new Uint8Array(outBuf);
        const validPdfHeader =
          outBytes.length > 5 &&
          outBytes[0] === 0x25 &&
          outBytes[1] === 0x50 &&
          outBytes[2] === 0x44 &&
          outBytes[3] === 0x46;
        if (validPdfHeader && outBytes.length < originalBytes) {
          return {
            blob: new Blob([outBytes], { type: 'application/pdf' }),
            filename,
            mimeType: 'application/pdf',
            originalBytes,
            compressedBytes: outBytes.length,
            wasCompressed: true,
          };
        }
      }
    } catch {
      // Silent fallback to client pdf-lib object-stream optimization
    } finally {
      if (timeoutId !== null && typeof window !== 'undefined') window.clearTimeout(timeoutId);
      if (signal) signal.removeEventListener('abort', onExternalAbort);
    }
  }

  // 2. Offline client fallback: pdf-lib compressed object streams
  try {
    const { PDFDocument } = await import('pdf-lib');
    const arrBuf = await blob.arrayBuffer();
    const pdfDoc = await PDFDocument.load(arrBuf, { ignoreEncryption: true });
    const saved = await pdfDoc.save({ useObjectStreams: true, addDefaultPage: false });
    if (saved.byteLength > 0 && saved.byteLength < originalBytes) {
      const safeCopy = new Uint8Array(saved.byteLength);
      safeCopy.set(saved);
      return {
        blob: new Blob([safeCopy], { type: 'application/pdf' }),
        filename,
        mimeType: 'application/pdf',
        originalBytes,
        compressedBytes: saved.byteLength,
        wasCompressed: true,
      };
    }
  } catch {
    // Keep original intact
  }

  return fallback;
}

async function optimizeAudioViaServer(
  blob: Blob,
  filename: string,
  signal?: AbortSignal
): Promise<SilentAssetCompressionResult> {
  const originalBytes = blob.size;
  const fallback: SilentAssetCompressionResult = {
    blob,
    filename,
    mimeType: blob.type || 'audio/mpeg',
    originalBytes,
    compressedBytes: originalBytes,
    wasCompressed: false,
  };

  const isWav =
    (blob.type || '').toLowerCase().includes('wav') || /\.wav$/i.test(filename);
  const isAlreadyMp3 =
    (blob.type || '').toLowerCase().includes('mpeg') || /\.mp3$/i.test(filename);
  // Already-compact MP3 streams under 6 MB (e.g. native TTS MP3) do not benefit from a slow 48k re-encode round-trip
  if ((isAlreadyMp3 && originalBytes < 6 * 1024 * 1024) || (!isWav && originalBytes < 160 * 1024) || originalBytes > 80 * 1024 * 1024) {
    return fallback;
  }

  if (typeof fetch === 'undefined' || typeof FormData === 'undefined') {
    return fallback;
  }

  const controller = new AbortController();
  const timeoutId =
    typeof window !== 'undefined' ? window.setTimeout(() => controller.abort(), 38000) : null;
  const onExternalAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) return fallback;
    signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  try {
    const formData = new FormData();
    formData.append('file', blob, filename);
    formData.append('filename', filename);
    formData.append('mimeType', blob.type || (isWav ? 'audio/wav' : 'audio/mpeg'));

    const resp = await fetch('/api/compress/asset', {
      method: 'POST',
      body: formData,
      signal: controller.signal,
    });

    if (resp.ok) {
      const outBuf = await resp.arrayBuffer();
      if (outBuf.byteLength > 0 && outBuf.byteLength < originalBytes) {
        const headerName = resp.headers.get('X-Compressed-Filename');
        let nextFilename = filename;
        if (headerName) {
          try {
            nextFilename = decodeURIComponent(headerName);
          } catch {}
        } else if (isWav) {
          nextFilename = filename.replace(/\.wav$/i, '.mp3');
        }
        const outMime = resp.headers.get('Content-Type') || 'audio/mpeg';
        return {
          blob: new Blob([outBuf], { type: outMime }),
          filename: nextFilename,
          mimeType: outMime,
          originalBytes,
          compressedBytes: outBuf.byteLength,
          wasCompressed: true,
        };
      }
    }
  } catch {
    // Silent fallback to original
  } finally {
    if (timeoutId !== null && typeof window !== 'undefined') window.clearTimeout(timeoutId);
    if (signal) signal.removeEventListener('abort', onExternalAbort);
  }

  return fallback;
}

/**
 * Universal Silent Background Compression Engine for ALL exported & imported assets
 * (PDF, Audio, Images). Operates transparently with zero UI noise and guarantees
 * integrity by keeping the original whenever compression is not smaller or fails.
 */
export async function compressBlobSilently(
  blob: Blob,
  filename: string,
  options?: { signal?: AbortSignal }
): Promise<SilentAssetCompressionResult> {
  const safeFilename = String(filename || 'document');
  const mime = String(blob?.type || '').toLowerCase();
  const originalBytes = blob?.size || 0;

  if (!blob || originalBytes === 0) {
    return {
      blob,
      filename: safeFilename,
      mimeType: mime || 'application/octet-stream',
      originalBytes: 0,
      compressedBytes: 0,
      wasCompressed: false,
    };
  }

  const isPdf = mime === 'application/pdf' || /\.pdf$/i.test(safeFilename);
  const isAudio =
    mime.startsWith('audio/') ||
    /\.(wav|mp3|m4a|ogg|webm|flac|aac|opus)$/i.test(safeFilename);
  const isImage =
    (mime.startsWith('image/') && mime !== 'image/svg+xml') ||
    /\.(jpe?g|png|webp|bmp)$/i.test(safeFilename);

  try {
    if (isPdf) {
      return await optimizePdfViaServerOrPdfLib(blob, safeFilename, options?.signal);
    }
    if (isAudio) {
      return await optimizeAudioViaServer(blob, safeFilename, options?.signal);
    }
    if (isImage && originalBytes >= 120 * 1024 && typeof File !== 'undefined') {
      const imgFile = new File([blob], safeFilename, {
        type: mime || 'image/jpeg',
      });
      const optimized = await compressImageFileLosslessOrVisual(imgFile);
      if (optimized.size > 0 && optimized.size < originalBytes) {
        return {
          blob: optimized,
          filename: optimized.name,
          mimeType: optimized.type || mime,
          originalBytes,
          compressedBytes: optimized.size,
          wasCompressed: true,
        };
      }
    }
  } catch {
    // Never fail caller
  }

  return {
    blob,
    filename: safeFilename,
    mimeType: mime || 'application/octet-stream',
    originalBytes,
    compressedBytes: originalBytes,
    wasCompressed: false,
  };
}

/**
 * Global Unified Background Compression Hook for ALL Simplify tools & import flows.
 * Compresses any imported document, PDF, Word, Excel, PowerPoint, image, or audio file silently.
 */
export async function compressAnyImportedAssetInBackground(
  file: File,
  sourceModule: string,
  extractedText?: string
): Promise<CompressedImportedAssetResult> {
  const safeName = file?.name || `asset_${Date.now()}`;
  const assetKey = `${sourceModule}_${safeName}_${file?.size || 0}`;

  let optimizedFile = file;
  const isImage =
    file.type.startsWith('image/') ||
    /\.(jpg|jpeg|png|webp|bmp|gif|tiff|heic|heif)$/i.test(safeName);
  const isPdf =
    file.type === 'application/pdf' || /\.pdf$/i.test(safeName);
  const isAudio =
    file.type.startsWith('audio/') ||
    /\.(wav|mp3|m4a|ogg|webm|flac|aac|opus)$/i.test(safeName);

  if (isImage) {
    optimizedFile = await compressImageFileLosslessOrVisual(file).catch(() => file);
  } else if (isPdf || isAudio) {
    const compressed = await compressBlobSilently(file, safeName).catch(() => null);
    if (compressed?.wasCompressed && compressed.blob.size > 0 && compressed.blob.size < file.size) {
      optimizedFile = new File([compressed.blob], compressed.filename, {
        type: compressed.mimeType || file.type,
      });
    }
  }

  let compressedBinary: CompressedBinaryPayload | undefined;
  let compressedText: CompressedDocumentPayload | undefined;

  try {
    // Compress binary payload via background Web Worker GZIP stream (up to 35MB)
    if (optimizedFile.size > 0 && optimizedFile.size <= 35 * 1024 * 1024) {
      compressedBinary = await compressBinaryFileInBackground(
        optimizedFile,
        optimizedFile.type || 'application/octet-stream'
      );
    }
    if (extractedText && extractedText.trim()) {
      compressedText = await compressTextInBackground(extractedText);
    }

    // Store silently in background compressed vault (best-effort, non-blocking)
    const totalCompressed =
      (compressedBinary?.compressedBytes || optimizedFile.size) +
      (compressedText?.compressedBytes || 0);

    compressedVaultStore
      .setItem(assetKey, {
        assetKey,
        sourceModule,
        fileName: optimizedFile.name || safeName,
        mimeType: optimizedFile.type || 'application/octet-stream',
        originalBytes: file.size,
        compressedBytes: totalCompressed,
        compressedBinary:
          compressedBinary && compressedBinary.compressedBytes <= 12 * 1024 * 1024
            ? compressedBinary
            : undefined,
        compressedText,
        updatedAt: new Date().toISOString(),
      })
      .catch(() => {});
  } catch {
    // Never block user workflows if local storage quota is full
  }

  return {
    assetKey,
    sourceModule,
    fileName: optimizedFile.name || safeName,
    mimeType: optimizedFile.type || 'application/octet-stream',
    originalBytes: file.size,
    compressedBytes: Math.min(
      optimizedFile.size,
      compressedBinary?.compressedBytes || optimizedFile.size
    ),
    optimizedFile,
    compressedBinary,
    compressedText,
  };
}

/**
 * Compresses a batch of imported files (e.g., multi-PDF imports) silently in the background.
 */
export async function compressAnyFilesBatchInBackground(
  files: File[],
  sourceModule: string
): Promise<File[]> {
  if (!files || files.length === 0) return [];
  const results = await Promise.all(
    files.map((f) =>
      compressAnyImportedAssetInBackground(f, sourceModule)
        .then((res) => res.optimizedFile)
        .catch(() => f)
    )
  );
  return results;
}



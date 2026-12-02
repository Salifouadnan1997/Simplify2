import { authService } from '../lib/authService';

export interface SharedDownloadLinkResult {
  success: boolean;
  id?: string;
  downloadUrl?: string;
  filename?: string;
  sizeBytes?: number;
  error?: string;
  aborted?: boolean;
}

export interface CreateShareableLinkOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
  onProgress?: (percent: number) => void;
  skipCompression?: boolean;
}

// 512 KB chunks with up to 3 parallel workers: smooth on mobile 3G/4G uplinks AND fast on Wi-Fi/fiber
const CHUNK_THRESHOLD_BYTES = 768 * 1024; // 768 KB
const CHUNK_SIZE_BYTES = 512 * 1024; // 512 KB per chunk
const MAX_SHAREABLE_UPLOAD_BYTES = 250 * 1024 * 1024; // Up to 250 MB via chunked transfer
const DIRECT_REQUEST_TIMEOUT_MS = 90_000;
const CHUNK_REQUEST_TIMEOUT_MS = 60_000;
const FINISH_REQUEST_TIMEOUT_MS = 90_000;

function getFallbackSessionToken(): string | null {
  if (typeof window === 'undefined') return null;
  return authService.getToken();
}

export function formatReadableFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 Ko';
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} Mo`;
}

function buildFullDownloadUrl(rawUrl: string): string {
  return rawUrl.startsWith('http://') || rawUrl.startsWith('https://')
    ? rawUrl
    : `${window.location.origin}${rawUrl.startsWith('/') ? rawUrl : `/${rawUrl}`}`;
}

async function fetchJsonWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  parentSignal?: AbortSignal
): Promise<{ status: number; data: any }> {
  const ctrl = new AbortController();
  const safeTimeout = Math.max(5000, timeoutMs);
  const timer = window.setTimeout(() => ctrl.abort(), safeTimeout);
  const onParentAbort = () => ctrl.abort();
  if (parentSignal) {
    if (parentSignal.aborted) {
      window.clearTimeout(timer);
      throw new DOMException('Aborted', 'AbortError');
    }
    parentSignal.addEventListener('abort', onParentAbort, { once: true });
  }
  try {
    const resp = await fetch(url, { ...init, signal: ctrl.signal });
    let data: any = null;
    try {
      data = await resp.json();
    } catch {
      data = null;
    }
    return { status: resp.status, data };
  } finally {
    window.clearTimeout(timer);
    if (parentSignal) parentSignal.removeEventListener('abort', onParentAbort);
  }
}

function postFormDataWithProgress(
  url: string,
  formData: FormData,
  authToken: string,
  timeoutMs: number,
  onLoadedBytes?: (loaded: number) => void,
  parentSignal?: AbortSignal
): Promise<{ status: number; data: any; aborted?: boolean; networkError?: string }> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    let settled = false;

    const finish = (res: { status: number; data: any; aborted?: boolean; networkError?: string }) => {
      if (settled) return;
      settled = true;
      if (parentSignal) {
        parentSignal.removeEventListener('abort', onAbort);
      }
      resolve(res);
    };

    const onAbort = () => {
      try {
        xhr.abort();
      } catch {}
      finish({ status: 0, data: null, aborted: true });
    };

    if (parentSignal) {
      if (parentSignal.aborted) {
        onAbort();
        return;
      }
      parentSignal.addEventListener('abort', onAbort, { once: true });
    }

    xhr.open('POST', url, true);
    xhr.timeout = Math.max(15000, timeoutMs);
    xhr.setRequestHeader('Authorization', `Bearer ${authToken}`);

    if (onLoadedBytes) {
      xhr.upload.onprogress = (evt) => {
        if (evt.lengthComputable && evt.loaded >= 0) {
          onLoadedBytes(evt.loaded);
        }
      };
    }

    xhr.onload = () => {
      let data: any = null;
      try {
        data = xhr.responseText ? JSON.parse(xhr.responseText) : null;
      } catch {
        data = null;
      }
      finish({ status: xhr.status, data });
    };

    xhr.ontimeout = () => {
      finish({ status: 0, data: null, networkError: 'Délai réseau dépassé sur un fragment.' });
    };

    xhr.onerror = () => {
      finish({ status: 0, data: null, networkError: 'Erreur réseau temporaire.' });
    };

    xhr.onabort = () => {
      finish({ status: 0, data: null, aborted: true });
    };

    xhr.send(formData);
  });
}

async function uploadDirectSingleRequest(
  blob: Blob,
  cleanName: string,
  authToken: string,
  options?: CreateShareableLinkOptions
): Promise<{ status: number; result: SharedDownloadLinkResult; shouldFallbackToChunked?: boolean }> {
  const formData = new FormData();
  formData.append('file', blob, cleanName);
  formData.append('filename', cleanName);
  formData.append('mimeType', blob.type || 'application/octet-stream');
  if (options?.skipCompression !== false) {
    formData.append('skipCompression', '1');
  }

  options?.onProgress?.(4);

  const resp = await postFormDataWithProgress(
    '/api/downloads/create',
    formData,
    authToken,
    options?.timeoutMs || DIRECT_REQUEST_TIMEOUT_MS,
    (loaded) => {
      if (blob.size > 0) {
        const pct = Math.max(5, Math.min(92, Math.round((loaded / blob.size) * 92)));
        options?.onProgress?.(pct);
      }
    },
    options?.signal
  );

  if (resp.aborted) {
    return {
      status: 0,
      result: { success: false, aborted: true, error: 'Création du lien annulée.' },
    };
  }

  if (resp.status >= 200 && resp.status < 300 && resp.data?.success && resp.data?.downloadUrl) {
    options?.onProgress?.(100);
    return {
      status: resp.status,
      result: {
        success: true,
        id: String(resp.data.id),
        downloadUrl: buildFullDownloadUrl(String(resp.data.downloadUrl)),
        filename: String(resp.data.filename || cleanName),
        sizeBytes: Number(resp.data.sizeBytes || blob.size || 0),
      },
    };
  }

  const shouldFallbackToChunked =
    resp.status === 0 || resp.status === 413 || resp.status === 502 || resp.status === 503 || resp.status === 504;

  return {
    status: resp.status,
    shouldFallbackToChunked,
    result: {
      success: false,
      error:
        resp.data?.error ||
        resp.networkError ||
        `Erreur serveur (${resp.status}) lors de la création du lien.`,
    },
  };
}

async function uploadResilientChunked(
  blob: Blob,
  cleanName: string,
  authToken: string,
  options?: CreateShareableLinkOptions,
  allowSessionRecovery = true
): Promise<{ status: number; result: SharedDownloadLinkResult }> {
  const totalChunks = Math.max(1, Math.ceil(blob.size / CHUNK_SIZE_BYTES));
  const mimeType = blob.type || 'application/octet-stream';

  if (options?.signal?.aborted) {
    return { status: 0, result: { success: false, aborted: true, error: 'Création du lien annulée.' } };
  }

  options?.onProgress?.(4);

  // 1. Initialize disk-backed chunked session (up to 3 attempts on transient network blip)
  let initResp: { status: number; data: any } = { status: 0, data: null };
  let initErr = 'Impossible d’initialiser le transfert du fichier.';
  for (let attempt = 0; attempt < 3; attempt++) {
    if (options?.signal?.aborted) {
      return { status: 0, result: { success: false, aborted: true, error: 'Création du lien annulée.' } };
    }
    try {
      initResp = await fetchJsonWithTimeout(
        '/api/downloads/chunked/init',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({ filename: cleanName, mimeType, totalChunks }),
        },
        30000,
        options?.signal
      );
      if (initResp.status >= 200 && initResp.status < 300 && initResp.data?.success && initResp.data?.uploadId) {
        break;
      }
      initErr = initResp.data?.error || `Erreur serveur (${initResp.status}) lors de l'initialisation du lien.`;
      if (initResp.status === 400 || initResp.status === 401 || initResp.status === 403) {
        break;
      }
    } catch (err: any) {
      if (options?.signal?.aborted) {
        return { status: 0, result: { success: false, aborted: true, error: 'Création du lien annulée.' } };
      }
      initErr = err?.message || initErr;
    }
    if (attempt < 2) {
      await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
    }
  }

  if (initResp.status < 200 || initResp.status >= 300 || !initResp.data?.success || !initResp.data?.uploadId) {
    return {
      status: initResp.status,
      result: { success: false, error: initErr },
    };
  }

  const uploadId = String(initResp.data.uploadId);
  options?.onProgress?.(6);

  // 2. Upload 512 KB chunks with up to 3 parallel workers, real-time byte-level progress, and 6x retries
  const chunkLoadedBytes = new Float64Array(totalChunks);
  const totalBytes = Math.max(1, blob.size);
  let nextIdx = 0;
  let failedChunk: { status: number; error: string; aborted?: boolean } | null = null;
  let maxReportedPct = 6;

  const emitSmoothProgress = () => {
    let loadedSum = 0;
    for (let i = 0; i < totalChunks; i++) {
      loadedSum += chunkLoadedBytes[i];
    }
    const ratio = Math.min(1, loadedSum / totalBytes);
    const pct = Math.max(6, Math.min(93, Math.round(6 + ratio * 87)));
    if (pct > maxReportedPct) {
      maxReportedPct = pct;
      options?.onProgress?.(pct);
    }
  };

  const uploadWorker = async () => {
    while (!failedChunk) {
      if (options?.signal?.aborted) {
        failedChunk = { status: 0, aborted: true, error: 'Création du lien annulée.' };
        return;
      }
      const idx = nextIdx++;
      if (idx >= totalChunks) return;

      const start = idx * CHUNK_SIZE_BYTES;
      const end = Math.min(blob.size, start + CHUNK_SIZE_BYTES);
      const slice = blob.slice(start, end, mimeType);
      const sliceSize = slice.size;

      let chunkUploaded = false;
      let lastChunkStatus = 0;
      let lastChunkErr = 'Erreur réseau pendant le transfert du fichier.';

      for (let attempt = 0; attempt < 6; attempt++) {
        if (failedChunk) return;
        if (options?.signal?.aborted) {
          failedChunk = { status: 0, aborted: true, error: 'Création du lien annulée.' };
          return;
        }

        const fd = new FormData();
        fd.append('uploadId', uploadId);
        fd.append('chunkIndex', String(idx));
        fd.append('chunk', slice, `part_${idx}`);

        const partResp = await postFormDataWithProgress(
          '/api/downloads/chunked/part',
          fd,
          authToken,
          CHUNK_REQUEST_TIMEOUT_MS,
          (loaded) => {
            chunkLoadedBytes[idx] = Math.min(sliceSize, loaded);
            emitSmoothProgress();
          },
          options?.signal
        );

        if (partResp.aborted) {
          failedChunk = { status: 0, aborted: true, error: 'Création du lien annulée.' };
          return;
        }

        lastChunkStatus = partResp.status;
        if (partResp.status >= 200 && partResp.status < 300 && partResp.data?.success) {
          chunkLoadedBytes[idx] = sliceSize;
          emitSmoothProgress();
          chunkUploaded = true;
          break;
        }

        chunkLoadedBytes[idx] = 0;
        lastChunkErr =
          partResp.data?.error ||
          partResp.networkError ||
          `Erreur transfert fragment ${idx + 1}/${totalChunks} (${partResp.status})`;

        if (partResp.status === 401 || partResp.status === 404) {
          break;
        }

        if (attempt < 5) {
          const backoffMs = Math.min(4000, 400 * Math.pow(1.6, attempt));
          await new Promise((r) => setTimeout(r, backoffMs));
        }
      }

      if (!chunkUploaded) {
        failedChunk = { status: lastChunkStatus, error: lastChunkErr };
        return;
      }
    }
  };

  const workerCount = Math.min(3, totalChunks);
  await Promise.all(Array.from({ length: workerCount }, () => uploadWorker()));

  if (failedChunk) {
    if (failedChunk.status === 404 && allowSessionRecovery && !options?.signal?.aborted) {
      return uploadResilientChunked(blob, cleanName, authToken, options, false);
    }
    return {
      status: failedChunk.status,
      result: { success: false, aborted: failedChunk.aborted, error: failedChunk.error },
    };
  }

  // 3. Finalize + instant link issuance (retry up to 3x on transient error)
  options?.onProgress?.(95);
  let lastFinishStatus = 0;
  let lastFinishErr = 'Erreur lors de la finalisation du lien de téléchargement.';

  for (let attempt = 0; attempt < 3; attempt++) {
    if (options?.signal?.aborted) {
      return { status: 0, result: { success: false, aborted: true, error: 'Création du lien annulée.' } };
    }

    try {
      const finishResp = await fetchJsonWithTimeout(
        '/api/downloads/chunked/finish',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({
            uploadId,
            skipCompression: options?.skipCompression !== false,
          }),
        },
        FINISH_REQUEST_TIMEOUT_MS,
        options?.signal
      );

      lastFinishStatus = finishResp.status;
      if (
        finishResp.status >= 200 &&
        finishResp.status < 300 &&
        finishResp.data?.success &&
        finishResp.data?.downloadUrl
      ) {
        options?.onProgress?.(100);
        return {
          status: finishResp.status,
          result: {
            success: true,
            id: String(finishResp.data.id),
            downloadUrl: buildFullDownloadUrl(String(finishResp.data.downloadUrl)),
            filename: String(finishResp.data.filename || cleanName),
            sizeBytes: Number(finishResp.data.sizeBytes || blob.size || 0),
          },
        };
      }

      lastFinishErr =
        finishResp.data?.error ||
        `Erreur serveur (${finishResp.status}) lors de la finalisation du lien.`;
      if (finishResp.status === 401 || finishResp.status === 404 || finishResp.status === 400) {
        break;
      }
    } catch (err: any) {
      if (options?.signal?.aborted) {
        return { status: 0, result: { success: false, aborted: true, error: 'Création du lien annulée.' } };
      }
      lastFinishErr = err?.message || lastFinishErr;
    }

    if (attempt < 2) {
      await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
    }
  }

  return {
    status: lastFinishStatus,
    result: { success: false, error: lastFinishErr },
  };
}

export async function createShareableDownloadLink(
  rawBlob: Blob,
  rawFilename: string,
  options?: CreateShareableLinkOptions
): Promise<SharedDownloadLinkResult> {
  if (options?.signal?.aborted) {
    return { success: false, aborted: true, error: 'Création du lien annulée.' };
  }

  if (!rawBlob || rawBlob.size === 0) {
    return { success: false, error: 'Fichier vide : impossible de générer le lien.' };
  }

  if (rawBlob.size > MAX_SHAREABLE_UPLOAD_BYTES) {
    return {
      success: false,
      error: `Le fichier (${formatReadableFileSize(rawBlob.size)}) dépasse la limite de 250 Mo pour un lien partageable.`,
    };
  }

  try {
    const cachedToken = authService.getToken() || getFallbackSessionToken();
    const freshToken = await Promise.race<string | null>([
      authService.getFreshToken().catch(() => null),
      new Promise<string | null>((resolve) => window.setTimeout(() => resolve(null), 1500)),
    ]);
    const fallbackToken = cachedToken;
    const initialToken = freshToken || fallbackToken;

    if (options?.signal?.aborted) {
      return { success: false, aborted: true, error: 'Création du lien annulée.' };
    }
    if (!initialToken) {
      return {
        success: false,
        error: 'Veuillez vous connecter pour générer un lien de téléchargement partageable.',
      };
    }

    const cleanName =
      String(rawFilename || 'document')
        .replace(/[<>:"/\\|?*\x00-\x1f]+/g, '_')
        .trim() || 'document';

    const useChunked = rawBlob.size > CHUNK_THRESHOLD_BYTES;

    const executeUpload = async (token: string): Promise<{ status: number; result: SharedDownloadLinkResult }> => {
      if (useChunked) {
        return uploadResilientChunked(rawBlob, cleanName, token, options);
      }
      const directRes = await uploadDirectSingleRequest(rawBlob, cleanName, token, options);
      if (!directRes.result.success && !directRes.result.aborted && directRes.shouldFallbackToChunked) {
        return uploadResilientChunked(rawBlob, cleanName, token, options);
      }
      return directRes;
    };

    const firstAttempt = await executeUpload(initialToken);
    if (
      firstAttempt.status === 401 &&
      fallbackToken &&
      fallbackToken !== initialToken &&
      !options?.signal?.aborted
    ) {
      const retryAttempt = await executeUpload(fallbackToken);
      return retryAttempt.result;
    }

    return firstAttempt.result;
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Erreur réseau lors de la génération du lien de téléchargement.',
    };
  }
}

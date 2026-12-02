/**
 * Simplify Live — Client Local ONNX Model Cache & Integrity Service
 *
 * Strictly enforces:
 * 1. Client-side commercial allowlist check before any download.
 * 2. Real ReadableStream download progress (loadedBytes / totalBytes) — never simulated.
 * 3. Real Web Crypto SHA-256 checksum verification before committing to CacheStorage.
 * 4. Explicit deletion & quota cleanup.
 */

import i18n from '../../../i18n';

export interface ClientModelArtifactSpec {
  modelId: string;
  version: string;
  licenseId: string;
  downloadUrl: string;
  expectedSha256: string; // 64-char hex lowercase
  approximateSizeBytes: number;
}

export interface ModelDownloadProgress {
  modelId: string;
  phase: 'downloading' | 'verifying' | 'committing' | 'ready';
  loadedBytes: number;
  totalBytes: number | null;
  percent: number | null;
}

export interface CachedModelManifestEntry {
  modelId: string;
  version: string;
  licenseId: string;
  downloadUrl: string;
  sha256: string;
  sizeBytes: number;
  cachedAt: string;
}

const MODEL_CACHE_NAME = 'simplify-live-onnx-models-v1';
const MANIFEST_STORAGE_KEY = 'simplify_live_cached_model_manifest_v1';

const FORBIDDEN_CLIENT_TOKENS = [
  'excluded',
  'nllb-200',
  'mms-1b',
  'mms-tts',
  'clartts',
  'ar_jo-kareem',
  'hi_in-pratham',
  'en_us-lessac',
  'it_it-paola',
  'zh_cn-huayan',
  'sw_cd-lanfrica',
  'moonshine-legacy',
  'ff_siwis',
  'en_us-libritts_r',
  'libritts_r',
  'kokoro-82m',
];

const APPROVED_CLIENT_ALLOWLIST = new Set<string>([
  'silero-vad-v5',
  'whisper-onnx-base',
  'm2m100-418m-ct2',
  'opus-mt-onnx',
]);

export function assertClientModelAllowed(modelId: string): void {
  const normalized = (modelId || '').trim().toLowerCase();
  for (const token of FORBIDDEN_CLIENT_TOKENS) {
    if (normalized.includes(token)) {
      throw new Error(i18n.t('simplifyLive.errors.cacheNonCommercialBlocked', { modelId }));
    }
  }
  if (!APPROVED_CLIENT_ALLOWLIST.has(normalized)) {
    throw new Error(i18n.t('simplifyLive.errors.cacheNotWhitelistedBlocked', { modelId }));
  }
}

export async function computeSha256Hex(buffer: ArrayBuffer): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error(i18n.t('simplifyLive.errors.subtleCryptoUnavailable'));
  }
  const digest = await subtle.digest('SHA-256', buffer);
  const bytes = new Uint8Array(digest);
  let hex = '';
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

function readManifest(): Record<string, CachedModelManifestEntry> {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(MANIFEST_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, CachedModelManifestEntry>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeManifest(manifest: Record<string, CachedModelManifestEntry>): void {
  if (typeof localStorage === 'undefined') return;
  localStorage.setItem(MANIFEST_STORAGE_KEY, JSON.stringify(manifest));
}

function getCacheStorageOrThrow(): CacheStorage {
  if (typeof caches === 'undefined') {
    throw new Error(i18n.t('simplifyLive.errors.cacheStorageUnavailable'));
  }
  return caches;
}

export function listCachedModels(): CachedModelManifestEntry[] {
  return Object.values(readManifest()).sort((a, b) =>
    a.modelId.localeCompare(b.modelId)
  );
}

export async function hasVerifiedCachedModel(modelId: string): Promise<boolean> {
  const manifest = readManifest();
  const entry = manifest[modelId];
  if (!entry) return false;
  if (typeof caches === 'undefined') return false;
  const cache = await caches.open(MODEL_CACHE_NAME);
  const match = await cache.match(entry.downloadUrl);
  return Boolean(match);
}

export async function getCachedModelBytes(
  modelId: string
): Promise<{ buffer: ArrayBuffer; entry: CachedModelManifestEntry } | null> {
  const manifest = readManifest();
  const entry = manifest[modelId];
  if (!entry || typeof caches === 'undefined') return null;

  const cache = await caches.open(MODEL_CACHE_NAME);
  const match = await cache.match(entry.downloadUrl);
  if (!match) return null;

  const buffer = await match.arrayBuffer();
  const actualSha = await computeSha256Hex(buffer);
  if (actualSha !== entry.sha256.toLowerCase()) {
    await removeCachedModel(modelId);
    throw new Error(i18n.t('simplifyLive.errors.cacheIntegrityCorrupted', { modelId }));
  }
  return { buffer, entry };
}

export async function downloadAndVerifyModel(
  spec: ClientModelArtifactSpec,
  onProgress?: (progress: ModelDownloadProgress) => void,
  signal?: AbortSignal
): Promise<CachedModelManifestEntry> {
  assertClientModelAllowed(spec.modelId);

  const normalizedExpected = spec.expectedSha256.trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(normalizedExpected)) {
    throw new Error(i18n.t('simplifyLive.errors.cacheInvalidSha', { modelId: spec.modelId }));
  }

  const cacheStorage = getCacheStorageOrThrow();
  const response = await fetch(spec.downloadUrl, { signal });
  if (!response.ok) {
    throw new Error(
      i18n.t('simplifyLive.errors.cacheDownloadHttpError', {
        modelId: spec.modelId,
        status: response.status,
      })
    );
  }

  const contentLengthHeader = response.headers.get('content-length');
  const parsedLength = contentLengthHeader ? Number(contentLengthHeader) : NaN;
  const totalBytes =
    Number.isFinite(parsedLength) && parsedLength > 0 ? parsedLength : null;

  let buffer: ArrayBuffer;
  if (response.body) {
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let loadedBytes = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        loadedBytes += value.byteLength;
        onProgress?.({
          modelId: spec.modelId,
          phase: 'downloading',
          loadedBytes,
          totalBytes,
          percent: totalBytes
            ? Math.min(100, Math.round((loadedBytes / totalBytes) * 100))
            : null,
        });
      }
    }

    const combined = new Uint8Array(loadedBytes);
    let offset = 0;
    for (const chunk of chunks) {
      combined.set(chunk, offset);
      offset += chunk.byteLength;
    }
    buffer = combined.buffer;
  } else {
    buffer = await response.arrayBuffer();
    onProgress?.({
      modelId: spec.modelId,
      phase: 'downloading',
      loadedBytes: buffer.byteLength,
      totalBytes: buffer.byteLength,
      percent: 100,
    });
  }

  onProgress?.({
    modelId: spec.modelId,
    phase: 'verifying',
    loadedBytes: buffer.byteLength,
    totalBytes: totalBytes ?? buffer.byteLength,
    percent: 100,
  });

  const actualSha = await computeSha256Hex(buffer);
  if (actualSha !== normalizedExpected) {
    throw new Error(
      i18n.t('simplifyLive.errors.cacheShaMismatch', {
        modelId: spec.modelId,
        expected: normalizedExpected,
        actual: actualSha,
      })
    );
  }

  onProgress?.({
    modelId: spec.modelId,
    phase: 'committing',
    loadedBytes: buffer.byteLength,
    totalBytes: buffer.byteLength,
    percent: 100,
  });

  const cache = await cacheStorage.open(MODEL_CACHE_NAME);
  await cache.put(
    spec.downloadUrl,
    new Response(buffer, {
      status: 200,
      headers: {
        'Content-Type': 'application/octet-stream',
        'X-Simplify-Model-Id': spec.modelId,
        'X-Simplify-Sha256': actualSha,
      },
    })
  );

  const entry: CachedModelManifestEntry = {
    modelId: spec.modelId,
    version: spec.version,
    licenseId: spec.licenseId,
    downloadUrl: spec.downloadUrl,
    sha256: actualSha,
    sizeBytes: buffer.byteLength,
    cachedAt: new Date().toISOString(),
  };

  const manifest = readManifest();
  manifest[spec.modelId] = entry;
  writeManifest(manifest);

  onProgress?.({
    modelId: spec.modelId,
    phase: 'ready',
    loadedBytes: buffer.byteLength,
    totalBytes: buffer.byteLength,
    percent: 100,
  });

  return entry;
}

export async function removeCachedModel(modelId: string): Promise<void> {
  const manifest = readManifest();
  const entry = manifest[modelId];
  if (entry && typeof caches !== 'undefined') {
    const cache = await caches.open(MODEL_CACHE_NAME);
    await cache.delete(entry.downloadUrl);
  }
  delete manifest[modelId];
  writeManifest(manifest);
}

export async function clearAllCachedModels(): Promise<void> {
  if (typeof caches !== 'undefined') {
    await caches.delete(MODEL_CACHE_NAME);
  }
  if (typeof localStorage !== 'undefined') {
    localStorage.removeItem(MANIFEST_STORAGE_KEY);
  }
}

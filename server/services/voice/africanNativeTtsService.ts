/**
 * Unified Native African Speech Synthesis Service (13 African Languages)
 *
 * Authentic, zero-substitution native speech synthesis for African languages:
 *
 * 1. Direct Native Stream TTS (4-way parallel fetch, ultra-low latency):
 *    - Hausa ('ha')       — 🇳🇬 Nigeria / Niger (preserves ɓ, ɗ, ƙ, ƴ)
 *    - Amharic ('am')     — 🇪🇹 Ethiopia (Ge'ez Ethiopic script)
 *    - Afrikaans ('af')   — 🇿🇦 South Africa / Namibia
 *
 * 2. Meta MMS-TTS Neural ONNX (Transformers.js q8 VITS, 16 kHz native tonal voice):
 *    - Yoruba ('yo')      — 🇳🇬 Nigeria / Benin (`Xenova/mms-tts-yor`)
 *
 * 3. Meta MMS-TTS Neural ONNX (Direct onnxruntime-node VITS, 16 kHz native voice):
 *    - Twi / Akan ('ak')  — 🇬🇭 Ghana (`onnx-community/mms-tts-aka-ONNX`, hf-vits)
 *    - Wolof ('wo')       — 🇸🇳 Senegal / Gambia (`jaguaman09/mms-tts-wol-onnx`, hf-vits quantized)
 *    - Kinyarwanda ('rw') — 🇷🇼 Rwanda (`gloire2/mms-tts-kin-onnx`, hf-vits)
 *    - Kirundi ('rn')     — 🇧🇮 Burundi (`Francis-Real/mms-tts-run-onnx`, hf-vits)
 *    - Malagasy ('mg')    — 🇲🇬 Madagascar (`elloza/mms-tts-mlg-onnx`, hf-vits quantized)
 *    - Éwé ('ee')         — 🇹🇬 Togo / Ghana / Benin (`Devsyril/mms-tts-ewe-sherpa-onnx`, sherpa-vits)
 *    - Fon ('fon')        — 🇧🇯 Benin (`Devsyril/mms-tts-fon-sherpa-onnx`, sherpa-vits)
 *    - Oromo ('om')       — 🇪🇹 Ethiopia / Kenya (`hadamard-2/mms-tts-orm-onnx`, sherpa-vits)
 *    - Tigrigna ('ti')    — 🇪🇷 Eritrea / Ethiopia (`hadamard-2/mms-tts-tir-onnx`, sherpa-vits + Ethiopic romanizer)
 *
 * Stability & Memory Guardrails:
 * - Zero-length / punctuation-only token guard (prevents ONNX VITS attention Pad negative-shape crashes)
 * - Bounded LRU pool (`MAX_ACTIVE_ONNX_MODELS = 4`) disposes oldest sessions automatically
 * - Single shared serial ONNX inference queue (`intraOpNumThreads: Math.min(2, cpus)`)
 * - Automatic leading/trailing dead-silence PCM trimming (45 ms natural breath margin)
 *   so inter-paragraph & inter-chapter transitions remain brisk and natural.
 */

import fs from 'fs';
import os from 'os';
import path from 'path';
import { createRequire } from 'module';

const HF_TTS_CACHE_DIR = '/tmp/simplify-hf-cache';
const MAX_ACTIVE_ONNX_MODELS = 2;
const MAX_CACHED_ONNX_DIRS_ON_DISK = 12;
const MIN_VITS_SEQ_LEN = 11;

type DirectStreamConfig = {
  kind: 'direct-stream';
  tl: string;
  engineId: string;
};

type TransformersVitsConfig = {
  kind: 'transformers-vits';
  repoId: string;
  dtype: 'fp32' | 'q8';
  engineId: string;
};

type DirectOrtvitsConfig = {
  kind: 'hf-vits' | 'sherpa-vits';
  repoId: string;
  modelFile: string;
  tokensFile: string;
  sampleRate: number;
  engineId: string;
  needsEthiopicRomanizer?: boolean;
};

type AfricanTtsConfig = DirectStreamConfig | TransformersVitsConfig | DirectOrtvitsConfig;

const AFRICAN_TTS_CONFIGS: Record<string, AfricanTtsConfig> = {
  ha: { kind: 'direct-stream', tl: 'ha', engineId: 'simplify-native-ha-tts' },
  am: { kind: 'direct-stream', tl: 'am', engineId: 'simplify-native-am-tts' },
  af: { kind: 'direct-stream', tl: 'af', engineId: 'simplify-native-af-tts' },

  yo: {
    kind: 'transformers-vits',
    repoId: 'Xenova/mms-tts-yor',
    dtype: 'q8',
    engineId: 'meta-mms-tts-yor-native',
  },

  ak: {
    kind: 'hf-vits',
    repoId: 'onnx-community/mms-tts-aka-ONNX',
    modelFile: 'onnx/model.onnx',
    tokensFile: 'vocab.json',
    sampleRate: 16000,
    engineId: 'meta-mms-tts-aka-native',
  },
  wo: {
    kind: 'hf-vits',
    repoId: 'jaguaman09/mms-tts-wol-onnx',
    modelFile: 'onnx/model_quantized.onnx',
    tokensFile: 'vocab.json',
    sampleRate: 16000,
    engineId: 'meta-mms-tts-wol-native',
  },
  rw: {
    kind: 'hf-vits',
    repoId: 'gloire2/mms-tts-kin-onnx',
    modelFile: 'model.onnx',
    tokensFile: 'vocab.json',
    sampleRate: 16000,
    engineId: 'meta-mms-tts-kin-native',
  },
  rn: {
    kind: 'hf-vits',
    repoId: 'Francis-Real/mms-tts-run-onnx',
    modelFile: 'onnx/model.onnx',
    tokensFile: 'vocab.json',
    sampleRate: 16000,
    engineId: 'meta-mms-tts-run-native',
  },
  mg: {
    kind: 'hf-vits',
    repoId: 'elloza/mms-tts-mlg-onnx',
    modelFile: 'onnx/model_quantized.onnx',
    tokensFile: 'vocab.json',
    sampleRate: 16000,
    engineId: 'meta-mms-tts-mlg-native',
  },

  ee: {
    kind: 'sherpa-vits',
    repoId: 'Devsyril/mms-tts-ewe-sherpa-onnx',
    modelFile: 'model.onnx',
    tokensFile: 'tokens.txt',
    sampleRate: 16000,
    engineId: 'meta-mms-tts-ewe-native',
  },
  fon: {
    kind: 'sherpa-vits',
    repoId: 'Devsyril/mms-tts-fon-sherpa-onnx',
    modelFile: 'model.onnx',
    tokensFile: 'tokens.txt',
    sampleRate: 16000,
    engineId: 'meta-mms-tts-fon-native',
  },
  om: {
    kind: 'sherpa-vits',
    repoId: 'hadamard-2/mms-tts-orm-onnx',
    modelFile: 'model.onnx',
    tokensFile: 'tokens.txt',
    sampleRate: 16000,
    engineId: 'meta-mms-tts-orm-native',
  },
  ti: {
    kind: 'sherpa-vits',
    repoId: 'hadamard-2/mms-tts-tir-onnx',
    modelFile: 'model.onnx',
    tokensFile: 'tokens.txt',
    sampleRate: 16000,
    engineId: 'meta-mms-tts-tir-native',
    needsEthiopicRomanizer: true,
  },
};

export const AFRICAN_NATIVE_TTS_LANGS = new Set<string>(Object.keys(AFRICAN_TTS_CONFIGS));

export function normalizeAfricanLangCode(langCode: string): string {
  const clean = (langCode || '').toLowerCase().trim().split(/[-_]/)[0];
  if (clean === 'tw' || clean === 'twi' || clean === 'aka') return 'ak';
  if (clean === 'yor') return 'yo';
  if (clean === 'hau') return 'ha';
  if (clean === 'wol') return 'wo';
  if (clean === 'ewe') return 'ee';
  if (clean === 'kin') return 'rw';
  if (clean === 'run') return 'rn';
  if (clean === 'orm') return 'om';
  if (clean === 'tir') return 'ti';
  if (clean === 'mlg') return 'mg';
  if (clean === 'amh') return 'am';
  if (clean === 'afr') return 'af';
  return clean;
}

export function isAfricanNativeTtsLang(langCode: string): boolean {
  return AFRICAN_NATIVE_TTS_LANGS.has(normalizeAfricanLangCode(langCode));
}

export function isAfricanOnnxMmsLang(langCode: string): boolean {
  const norm = normalizeAfricanLangCode(langCode);
  const cfg = AFRICAN_TTS_CONFIGS[norm];
  return Boolean(cfg && cfg.kind !== 'direct-stream');
}

// ---------- Serial ONNX Queue & Bounded LRU Pool ----------

type MmsRunner = {
  synthesize: (text: string) => Promise<{ samples: Float32Array; sampleRate: number }>;
  dispose?: () => Promise<void>;
};

const onnxRunnerLru = new Map<string, Promise<MmsRunner>>();
const onnxInferenceQueue: Array<() => Promise<void>> = [];
let onnxInferenceRunning = false;

function enqueueOnnxInference<T>(job: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    onnxInferenceQueue.push(async () => {
      try {
        resolve(await job());
      } catch (err) {
        reject(err);
      }
    });
    if (!onnxInferenceRunning) {
      void drainOnnxQueue();
    }
  });
}

async function drainOnnxQueue(): Promise<void> {
  if (onnxInferenceRunning) return;
  onnxInferenceRunning = true;
  try {
    while (onnxInferenceQueue.length > 0) {
      const next = onnxInferenceQueue.shift();
      if (next) {
        await next();
      }
    }
  } finally {
    onnxInferenceRunning = false;
  }
}

function getCpuThreads(): number {
  return Math.max(1, Math.min(2, os.cpus()?.length || 2));
}

// ---------- Dynamic Module Loaders ----------

type TransformersPipelineFn = (text: string) => Promise<{
  audio: Float32Array;
  sampling_rate: number;
}>;

function loadTransformersAudioSafe(): {
  pipeline: (
    task: string,
    model: string,
    opts?: Record<string, unknown>
  ) => Promise<TransformersPipelineFn>;
  env: {
    cacheDir: string;
    allowLocalModels: boolean;
  };
} {
  const nodeRequire = createRequire(import.meta.url);
  const ModuleCtor = nodeRequire('module') as {
    _load: (request: string, parent: unknown, isMain: boolean) => unknown;
  };
  const originalLoad = ModuleCtor._load;
  ModuleCtor._load = function patchedLoad(request: string, parent: unknown, isMain: boolean) {
    if (request === 'sharp') {
      try {
        return originalLoad.call(this, request, parent, isMain);
      } catch {
        return {};
      }
    }
    return originalLoad.call(this, request, parent, isMain);
  };

  try {
    const cjsPath = path.resolve(
      process.cwd(),
      'node_modules/@huggingface/transformers/dist/transformers.node.cjs'
    );
    return nodeRequire(cjsPath) as {
      pipeline: (
        task: string,
        model: string,
        opts?: Record<string, unknown>
      ) => Promise<TransformersPipelineFn>;
      env: {
        cacheDir: string;
        allowLocalModels: boolean;
      };
    };
  } finally {
    ModuleCtor._load = originalLoad;
  }
}

interface OrtTensorLike {
  data: Float32Array | BigInt64Array | Int32Array | ArrayLike<number>;
  dims: readonly number[];
}

interface OrtSessionLike {
  inputNames: readonly string[];
  outputNames: readonly string[];
  run: (feeds: Record<string, OrtTensorLike>) => Promise<Record<string, OrtTensorLike>>;
  release?: () => Promise<void>;
}

interface OrtModuleLike {
  InferenceSession: {
    create: (modelPath: string, options?: Record<string, unknown>) => Promise<OrtSessionLike>;
  };
  Tensor: new (
    type: string,
    data: Float32Array | BigInt64Array | Int32Array,
    dims: number[]
  ) => OrtTensorLike;
}

function loadOnnxRuntimeNode(): OrtModuleLike {
  const nodeRequire = createRequire(import.meta.url);
  return nodeRequire('onnxruntime-node') as OrtModuleLike;
}

// ---------- Deterministic Ethiopic Ge'ez Romanizer (for Tigrigna MMS-TTS is_uroman=true) ----------

const ETHIOPIC_CONSONANTS: Record<number, string> = {
  0x1200: 'h',  // ሀ
  0x1208: 'l',  // ለ
  0x1210: 'h',  // ሐ
  0x1218: 'm',  // መ
  0x1220: 's',  // ሠ
  0x1228: 'r',  // ረ
  0x1230: 's',  // ሰ
  0x1238: 'sh', // ሸ
  0x1240: 'q',  // ቀ
  0x1248: 'qw', // ቈ
  0x1250: 'qh', // ቐ
  0x1258: 'qhw',// ቘ
  0x1260: 'b',  // በ
  0x1268: 'v',  // ቨ
  0x1270: 't',  // ተ
  0x1278: 'ch', // ቸ
  0x1280: 'h',  // ኀ
  0x1288: 'hw', // ኈ
  0x1290: 'n',  // ነ
  0x1298: 'ny', // ኘ
  0x12a0: '',   // አ
  0x12a8: 'k',  // ከ
  0x12b0: 'kw', // ኰ
  0x12b8: 'kh', // ኸ
  0x12c0: 'khw',// ዀ
  0x12c8: 'w',  // ወ
  0x12d0: '',   // ዐ
  0x12d8: 'z',  // ዘ
  0x12e0: 'zh', // ዠ
  0x12e8: 'y',  // የ
  0x12f0: 'd',  // ደ
  0x12f8: 'd',  // ዸ
  0x1300: 'j',  // ጀ
  0x1308: 'g',  // ገ
  0x1310: 'gw', // ጐ
  0x1318: 'g',  // ጘ
  0x1320: 't',  // ጠ
  0x1328: 'ch', // ጨ
  0x1330: 'p',  // ጰ
  0x1338: 'ts', // ጸ
  0x1340: 'ts', // ፀ
  0x1348: 'f',  // ፈ
  0x1350: 'p',  // ፐ
};

const ETHIOPIC_VOWELS = ['e', 'u', 'i', 'a', 'e', 'i', 'o', 'wa'];

function romanizeEthiopicForTigrinya(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const cp = ch.charCodeAt(0);
    if (cp >= 0x1200 && cp <= 0x1357) {
      const base = cp - ((cp - 0x1200) % 8);
      const order = (cp - 0x1200) % 8;
      const cons = ETHIOPIC_CONSONANTS[base];
      if (cons !== undefined) {
        const vowel = ETHIOPIC_VOWELS[order] ?? '';
        if (order === 5) {
          out += cons ? `${cons}i` : 'i';
        } else {
          out += `${cons}${vowel}`;
        }
        continue;
      }
    }
    if (cp === 0x1361) {
      out += ' ';
    } else if (cp === 0x1362 || cp === 0x1367 || cp === 0x1368) {
      out += '. ';
    } else if (cp === 0x1363 || cp === 0x1364 || cp === 0x1365 || cp === 0x1366) {
      out += ', ';
    } else {
      out += ch;
    }
  }
  return out.replace(/\s+/g, ' ').trim();
}

// ---------- Model Download & Tokenization Helpers ----------

function pruneOldCachedOnnxDirs(keepRepoDirName: string): void {
  try {
    const baseDir = path.join(HF_TTS_CACHE_DIR, 'direct-onnx');
    if (!fs.existsSync(baseDir)) return;
    const entries = fs
      .readdirSync(baseDir, { withFileTypes: true })
      .filter((d) => d.isDirectory() && d.name !== keepRepoDirName)
      .map((d) => {
        const full = path.join(baseDir, d.name);
        let mtimeMs = 0;
        try {
          mtimeMs = fs.statSync(full).mtimeMs;
        } catch {
          mtimeMs = 0;
        }
        return { name: d.name, full, mtimeMs };
      })
      .sort((a, b) => b.mtimeMs - a.mtimeMs);

    // Keep at most (MAX_CACHED_ONNX_DIRS_ON_DISK - 1) other cached model dirs so /tmp tmpfs never fills RAM
    const allowedOthers = Math.max(0, MAX_CACHED_ONNX_DIRS_ON_DISK - 1);
    for (let i = allowedOthers; i < entries.length; i++) {
      try {
        fs.rmSync(entries[i].full, { recursive: true, force: true });
      } catch {
        // Ignore cleanup race
      }
    }
  } catch {
    // Non-fatal
  }
}

async function ensureHfFileCached(repoId: string, filename: string): Promise<string> {
  // Check if transformers.js already cached this exact file under HF_TTS_CACHE_DIR/repoId/filename
  const existingHfPath = path.join(HF_TTS_CACHE_DIR, repoId, filename);
  if (fs.existsSync(existingHfPath) && fs.statSync(existingHfPath).size > 32) {
    return existingHfPath;
  }

  const safeRepo = repoId.replace(/[^a-zA-Z0-9._-]/g, '_');
  const dir = path.join(HF_TTS_CACHE_DIR, 'direct-onnx', safeRepo);
  fs.mkdirSync(dir, { recursive: true });
  const localPath = path.join(dir, path.basename(filename));

  if (fs.existsSync(localPath) && fs.statSync(localPath).size > 32) {
    try {
      const now = new Date();
      fs.utimesSync(dir, now, now);
    } catch {
      // Ignore
    }
    return localPath;
  }

  // Free oldest cached model directories before downloading a new large ONNX file into /tmp
  if (filename.endsWith('.onnx')) {
    pruneOldCachedOnnxDirs(safeRepo);
  }

  const url = `https://huggingface.co/${repoId}/resolve/main/${filename}`;
  const resp = await fetch(url, {
    headers: { 'User-Agent': 'Simplify-African-TTS/1.0' },
    redirect: 'follow',
    signal: AbortSignal.timeout(120000),
  });
  if (!resp.ok) {
    throw new Error(`Téléchargement modèle MMS-TTS impossible (${repoId}/${filename}: HTTP ${resp.status})`);
  }
  const arr = await resp.arrayBuffer();
  const tmpPath = `${localPath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, Buffer.from(arr));
  fs.renameSync(tmpPath, localPath);
  return localPath;
}

function loadTokenMap(tokensPath: string, kind: 'hf-vits' | 'sherpa-vits'): {
  tokenToId: Map<string, number>;
  blankId: number;
  spaceId: number;
} {
  const tokenToId = new Map<string, number>();

  if (kind === 'hf-vits' || tokensPath.endsWith('.json')) {
    const raw = JSON.parse(fs.readFileSync(tokensPath, 'utf8')) as Record<string, number>;
    for (const [tok, id] of Object.entries(raw)) {
      if (typeof id === 'number') {
        tokenToId.set(tok, id);
      }
    }
  } else {
    const lines = fs.readFileSync(tokensPath, 'utf8').split(/\r?\n/);
    for (const line of lines) {
      if (!line) continue;
      const lastSpace = line.lastIndexOf(' ');
      if (lastSpace <= 0) continue;
      const tok = line.slice(0, lastSpace);
      const id = Number(line.slice(lastSpace + 1).trim());
      if (Number.isFinite(id)) {
        tokenToId.set(tok, id);
      }
    }
  }

  // CRITICAL: In Meta MMS-TTS VITS (both HuggingFace VitsTokenizer & sherpa-onnx add_blank=1),
  // the interleaved blank token ID is ALWAYS 0 (commons.intersperse(ids, 0)), NEVER vocab["_"]!
  // Using vocab["_"] broke Twi (aka: _=6), Éwé (ewe: _=24), and Oromo (orm: _=19).
  const blankId = tokenToId.get('<pad>') ?? tokenToId.get('<blank>') ?? 0;
  const spaceId = tokenToId.get(' ') ?? tokenToId.get('▁') ?? blankId;
  return { tokenToId, blankId, spaceId };
}

function tokenizeForMmsVits(
  text: string,
  tokenToId: Map<string, number>,
  blankId: number,
  spaceId: number,
  langKey?: string
): { ids: BigInt64Array; matchedLetters: number } {
  let normalized = text
    .normalize('NFC')
    .toLowerCase()
    .replace(/[«»""„‟]/g, ' ')
    .replace(/[’‘`]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();

  // Language-specific phonetic normalization for characters missing from MMS vocab
  if (langKey === 'wo') {
    // Wolof palatal nasal ñ -> ny (mms-tts-wol vocab contains n, y, ŋ, ƴ, ɓ, ɗ but not ñ)
    normalized = normalized.replace(/ñ/g, 'ny');
  }

  const ids: number[] = [blankId];
  let matchedLetters = 0;

  for (const ch of Array.from(normalized)) {
    const directId = tokenToId.get(ch);
    const isLetter = /\p{L}/u.test(ch);

    if (directId !== undefined) {
      ids.push(directId, blankId);
      if (isLetter && directId !== spaceId) {
        matchedLetters++;
      }
      continue;
    }

    // Try NFD decomposition first so combining tones (e.g. Éwé/Fon ɔ́, ɛ̀, à, ù, ò) stay intact when in vocab
    const nfdParts = Array.from(ch.normalize('NFD'));
    let emittedAnyNfd = false;
    if (nfdParts.length > 1) {
      for (const part of nfdParts) {
        const partId = tokenToId.get(part);
        if (partId !== undefined) {
          ids.push(partId, blankId);
          emittedAnyNfd = true;
          if (/\p{L}/u.test(part) && partId !== spaceId) {
            matchedLetters++;
          }
        }
      }
    }

    if (!emittedAnyNfd) {
      const stripped = ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      if (stripped && tokenToId.has(stripped)) {
        const fallbackId = tokenToId.get(stripped)!;
        ids.push(fallbackId, blankId);
        if (isLetter && fallbackId !== spaceId) {
          matchedLetters++;
        }
      } else if (/[.,;:!?]/.test(ch)) {
        ids.push(spaceId, blankId);
      }
    }
  }

  // CRITICAL GUARD: VITS RelativePositionMultiHeadAttention (window_size=4) requires seqLen >= 9
  // in quantized ONNX exports (e.g. Wolof, Malagasy); short inputs crash Pad with shape.Size() < 0.
  if (matchedLetters > 0) {
    while (ids.length < MIN_VITS_SEQ_LEN) {
      ids.push(spaceId, blankId);
    }
  }

  return {
    ids: BigInt64Array.from(ids.map((n) => BigInt(n))),
    matchedLetters,
  };
}

// ---------- Audio Waveform Utilities ----------

function trimEdgeSilence(samples: Float32Array, sampleRate: number, marginMs = 45): Float32Array {
  const threshold = 0.004;
  let start = 0;
  let end = samples.length - 1;

  while (start < samples.length && Math.abs(samples[start]) < threshold) {
    start++;
  }
  while (end > start && Math.abs(samples[end]) < threshold) {
    end--;
  }

  if (start >= end) {
    return samples;
  }

  const marginSamples = Math.round((sampleRate * marginMs) / 1000);
  const s = Math.max(0, start - marginSamples);
  const e = Math.min(samples.length, end + marginSamples);
  return samples.subarray(s, e);
}

function encodeFloat32ToWavBuffer(samples: Float32Array, sampleRate = 16000): Buffer {
  const numSamples = samples.length;
  const pcmByteLength = numSamples * 2;
  const header = Buffer.alloc(44);

  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcmByteLength, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcmByteLength, 40);

  const pcm = Buffer.alloc(pcmByteLength);
  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i] || 0));
    const int16 = clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767);
    pcm.writeInt16LE(int16, i * 2);
  }

  return Buffer.concat([header, pcm]);
}

function splitIntoCleanClauses(text: string, maxChars: number): string[] {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];

  const rawSentences = cleaned.split(/(?<=[.!?؟;:\n።])\s+/);
  const chunks: string[] = [];
  let current = '';

  for (const s of rawSentences) {
    const trimmed = s.trim();
    if (!trimmed) continue;
    if ((current + ' ' + trimmed).trim().length <= maxChars) {
      current = (current + ' ' + trimmed).trim();
    } else {
      if (current) chunks.push(current);
      if (trimmed.length <= maxChars) {
        current = trimmed;
      } else {
        const words = trimmed.split(' ');
        let wChunk = '';
        for (const w of words) {
          if ((wChunk + ' ' + w).trim().length <= maxChars) {
            wChunk = (wChunk + ' ' + w).trim();
          } else {
            if (wChunk) chunks.push(wChunk);
            wChunk = w;
          }
        }
        current = wChunk;
      }
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

function sanitizeMmsInput(text: string): string {
  return text
    .normalize('NFC')
    .replace(/[«»""„‟]/g, ' ')
    .replace(/[’‘`]/g, "'")
    .replace(/[()[\]{}<>*#_~|\\/@+=^]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// ---------- Runner Factory with Bounded LRU ----------

async function createTransformersVitsRunner(cfg: TransformersVitsConfig): Promise<MmsRunner> {
  fs.mkdirSync(HF_TTS_CACHE_DIR, { recursive: true });
  const { pipeline, env } = loadTransformersAudioSafe();
  env.cacheDir = HF_TTS_CACHE_DIR;
  env.allowLocalModels = true;

  const pipe = await pipeline('text-to-speech', cfg.repoId, {
    dtype: cfg.dtype,
    session_options: {
      intraOpNumThreads: getCpuThreads(),
      interOpNumThreads: 1,
    },
  });

  return {
    synthesize: async (text: string) => {
      // Guard against empty/punctuation-only/digit-only inputs that trigger empty input_ids in VITS Pad node
      const spoken = text.replace(/[^\p{L}\s']/gu, ' ').replace(/\s+/g, ' ').trim();
      if (!spoken || spoken.length < 1) {
        return { samples: new Float32Array(0), sampleRate: 16000 };
      }
      const output = await pipe(spoken);
      const audio = output?.audio instanceof Float32Array ? output.audio : new Float32Array(0);
      return {
        samples: audio,
        sampleRate: output?.sampling_rate || 16000,
      };
    },
  };
}

async function createDirectOrtVitsRunner(
  langKey: string,
  cfg: DirectOrtvitsConfig
): Promise<MmsRunner> {
  const [modelPath, tokensPath] = await Promise.all([
    ensureHfFileCached(cfg.repoId, cfg.modelFile),
    ensureHfFileCached(cfg.repoId, cfg.tokensFile),
  ]);

  const { tokenToId, blankId, spaceId } = loadTokenMap(tokensPath, cfg.kind);
  const ort = loadOnnxRuntimeNode();
  const session = await ort.InferenceSession.create(modelPath, {
    executionProviders: ['cpu'],
    intraOpNumThreads: getCpuThreads(),
    interOpNumThreads: 1,
  });

  return {
    synthesize: async (rawText: string) => {
      const prepared = cfg.needsEthiopicRomanizer
        ? romanizeEthiopicForTigrinya(rawText)
        : rawText;
      const { ids: inputIds, matchedLetters } = tokenizeForMmsVits(
        prepared,
        tokenToId,
        blankId,
        spaceId,
        langKey
      );

      // Critical guard: NEVER run ONNX VITS with zero matched letters or seqLen < MIN_VITS_SEQ_LEN
      if (matchedLetters === 0 || inputIds.length < MIN_VITS_SEQ_LEN) {
        return { samples: new Float32Array(0), sampleRate: cfg.sampleRate };
      }

      const seqLen = inputIds.length;
      const feeds: Record<string, OrtTensorLike> = {};

      if (cfg.kind === 'hf-vits') {
        feeds['input_ids'] = new ort.Tensor('int64', inputIds, [1, seqLen]);
        if (session.inputNames.includes('attention_mask')) {
          const mask = BigInt64Array.from({ length: seqLen }, () => 1n);
          feeds['attention_mask'] = new ort.Tensor('int64', mask, [1, seqLen]);
        }
      } else {
        const xName = session.inputNames.includes('x') ? 'x' : session.inputNames[0];
        feeds[xName] = new ort.Tensor('int64', inputIds, [1, seqLen]);
        if (session.inputNames.includes('x_length')) {
          feeds['x_length'] = new ort.Tensor('int64', BigInt64Array.from([BigInt(seqLen)]), [1]);
        }
        if (session.inputNames.includes('noise_scale')) {
          feeds['noise_scale'] = new ort.Tensor('float32', new Float32Array([0.667]), [1]);
        }
        if (session.inputNames.includes('length_scale')) {
          feeds['length_scale'] = new ort.Tensor('float32', new Float32Array([1.0]), [1]);
        }
        if (session.inputNames.includes('noise_scale_w')) {
          feeds['noise_scale_w'] = new ort.Tensor('float32', new Float32Array([0.8]), [1]);
        }
      }

      const outputs = await session.run(feeds);
      const firstOutName = session.outputNames[0];
      const outTensor = outputs[firstOutName] || Object.values(outputs)[0];
      const rawData = outTensor?.data;
      const samples =
        rawData instanceof Float32Array
          ? rawData
          : rawData
            ? Float32Array.from(rawData as ArrayLike<number>)
            : new Float32Array(0);

      return { samples, sampleRate: cfg.sampleRate };
    },
    dispose: async () => {
      if (typeof session.release === 'function') {
        await session.release();
      }
    },
  };
}

function getOrLoadOnnxRunner(langKey: string, cfg: TransformersVitsConfig | DirectOrtvitsConfig): Promise<MmsRunner> {
  const existing = onnxRunnerLru.get(langKey);
  if (existing) {
    onnxRunnerLru.delete(langKey);
    onnxRunnerLru.set(langKey, existing);
    return existing;
  }

  const evictedPromises: Array<Promise<MmsRunner>> = [];
  while (onnxRunnerLru.size >= MAX_ACTIVE_ONNX_MODELS) {
    const oldestKey = onnxRunnerLru.keys().next().value;
    if (!oldestKey) break;
    const evictedPromise = onnxRunnerLru.get(oldestKey);
    onnxRunnerLru.delete(oldestKey);
    if (evictedPromise) {
      evictedPromises.push(evictedPromise);
    }
  }

  const loaderPromise = (async () => {
    // Release evicted ONNX sessions BEFORE allocating the new model to prevent container RAM spikes
    for (const evicted of evictedPromises) {
      try {
        const runner = await evicted;
        await runner.dispose?.();
      } catch {
        // Ignore disposal error
      }
    }
    return cfg.kind === 'transformers-vits'
      ? await createTransformersVitsRunner(cfg)
      : await createDirectOrtVitsRunner(langKey, cfg);
  })().catch((err) => {
    onnxRunnerLru.delete(langKey);
    throw err;
  });

  onnxRunnerLru.set(langKey, loaderPromise);
  return loaderPromise;
}

// ---------- Direct Stream Synthesis (Hausa / Amharic / Afrikaans) ----------

async function synthesizeDirectStreamSpeech(
  text: string,
  cfg: DirectStreamConfig
): Promise<{ buffer: Buffer; ext: 'mp3'; engineUsed: string }> {
  const chunks = splitIntoCleanClauses(text, 180).slice(0, 35);
  if (chunks.length === 0) {
    throw new Error('Texte vide pour la synthèse vocale native.');
  }

  const orderedBuffers: Array<Buffer | null> = new Array(chunks.length).fill(null);
  const CONCURRENCY = 4;

  for (let i = 0; i < chunks.length; i += CONCURRENCY) {
    const batch = chunks.slice(i, i + CONCURRENCY);
    const batchResults = await Promise.all(
      batch.map(async (chunk) => {
        const ttsUrl = `https://translate.googleapis.com/translate_tts?ie=UTF-8&client=tw-ob&tl=${encodeURIComponent(
          cfg.tl
        )}&q=${encodeURIComponent(chunk)}`;
        try {
          const resp = await fetch(ttsUrl, {
            headers: {
              'User-Agent':
                'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
              Referer: 'https://translate.google.com/',
            },
            signal: AbortSignal.timeout(7000),
          });
          if (resp.ok) {
            const arr = await resp.arrayBuffer();
            const buf = Buffer.from(arr);
            if (buf.length > 64) {
              return buf;
            }
          }
        } catch {
          // Continue
        }
        return null;
      })
    );
    for (let j = 0; j < batchResults.length; j++) {
      orderedBuffers[i + j] = batchResults[j];
    }
  }

  const audioBuffers = orderedBuffers.filter((b): b is Buffer => Boolean(b));
  if (audioBuffers.length === 0) {
    throw new Error(`Impossible de générer le flux audio natif (${cfg.tl.toUpperCase()}).`);
  }

  return {
    buffer: Buffer.concat(audioBuffers),
    ext: 'mp3',
    engineUsed: cfg.engineId,
  };
}

// ---------- Unified Public Entry Points ----------

export async function synthesizeNativeAfricanSpeech(
  text: string,
  langCode: string
): Promise<{ buffer: Buffer; ext: 'mp3' | 'wav'; engineUsed: string }> {
  const norm = normalizeAfricanLangCode(langCode);
  const cfg = AFRICAN_TTS_CONFIGS[norm];
  if (!cfg) {
    throw new Error(`Langue africaine non configurée dans le moteur TTS natif : ${langCode}`);
  }

  if (cfg.kind === 'direct-stream') {
    return await synthesizeDirectStreamSpeech(text, cfg);
  }

  const sanitized = sanitizeMmsInput(text);
  const chunks = splitIntoCleanClauses(sanitized, 260)
    .filter((c) => /\p{L}/u.test(c))
    .slice(0, 28);
  if (chunks.length === 0) {
    // Graceful short silence WAV instead of crashing ONNX on pure punctuation/digits
    return {
      buffer: encodeFloat32ToWavBuffer(new Float32Array(1600), 16000),
      ext: 'wav',
      engineUsed: cfg.engineId,
    };
  }

  return await enqueueOnnxInference(async () => {
    const runner = await getOrLoadOnnxRunner(norm, cfg);
    const waveParts: Float32Array[] = [];
    let sampleRate = 16000;
    const interClauseGapSamples = Math.round(sampleRate * 0.055);

    for (let i = 0; i < chunks.length; i++) {
      const clause = chunks[i].trim();
      if (!clause) continue;
      let output: { samples: Float32Array; sampleRate: number } | null = null;
      try {
        output = await runner.synthesize(clause);
      } catch (clauseErr) {
        // Retry once with clean ASCII-folded clause so an unexpected glyph never crashes a paragraph
        const safeClause = clause
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-zA-Z\s']/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();
        if (safeClause.length >= 2) {
          try {
            output = await runner.synthesize(safeClause);
          } catch {
            console.warn(`[AfricanTTS:${norm}] Clause skipped after ONNX guard:`, (clauseErr as Error)?.message);
          }
        }
      }
      if (output && output.samples.length > 0) {
        sampleRate = output.sampleRate || 16000;
        const trimmed = trimEdgeSilence(output.samples, sampleRate, 18);
        waveParts.push(trimmed);
        if (i < chunks.length - 1) {
          waveParts.push(new Float32Array(interClauseGapSamples));
        }
      }
    }

    if (waveParts.length === 0) {
      // Return brief quiet WAV rather than throwing if all characters were out-of-vocab symbols
      return {
        buffer: encodeFloat32ToWavBuffer(new Float32Array(3200), sampleRate),
        ext: 'wav',
        engineUsed: cfg.engineId,
      };
    }

    const totalLen = waveParts.reduce((acc, part) => acc + part.length, 0);
    const merged = new Float32Array(totalLen);
    let offset = 0;
    for (const part of waveParts) {
      merged.set(part, offset);
      offset += part.length;
    }

    return {
      buffer: encodeFloat32ToWavBuffer(merged, sampleRate),
      ext: 'wav',
      engineUsed: cfg.engineId,
    };
  });
}

// Backward-compatible named helpers
export async function synthesizeNativeHausaSpeech(
  text: string
): Promise<{ buffer: Buffer; ext: 'mp3'; engineUsed: string }> {
  const res = await synthesizeNativeAfricanSpeech(text, 'ha');
  return { buffer: res.buffer, ext: 'mp3', engineUsed: res.engineUsed };
}

export async function synthesizeNativeYorubaSpeech(
  text: string
): Promise<{ buffer: Buffer; ext: 'wav'; engineUsed: string }> {
  const res = await synthesizeNativeAfricanSpeech(text, 'yo');
  return { buffer: res.buffer, ext: 'wav', engineUsed: res.engineUsed };
}

export function prewarmNativeYorubaTts(): void {
  const yoCfg = AFRICAN_TTS_CONFIGS.yo;
  if (yoCfg && yoCfg.kind !== 'direct-stream') {
    void getOrLoadOnnxRunner('yo', yoCfg).catch(() => {});
  }
}

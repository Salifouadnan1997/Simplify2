/**
 * Simplify Live — Real Audio Benchmark Runner (Staging Validation)
 *
 * Strictly executes against real loaded internal inference engines (`whisper-ct2-small`,
 * `m2m100-418m-ct2`, `piper-fr-mls-isolated`, `piper-en-libritts-isolated`).
 *
 * Refuses to run or fabricate numbers if any engine is unreachable or not ready.
 * Generates:
 *   - <out-dir>/benchmark-report.json
 *   - <out-dir>/benchmark-report.md
 */

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

interface LatencyStats {
  count: number;
  minMs: number;
  maxMs: number;
  meanMs: number;
  p50Ms: number;
  p95Ms: number;
}

interface TurnMeasurement {
  iteration: number;
  direction: 'fr->en' | 'en->fr';
  sourceAudioSha256: string;
  sourceAudioBytes: number;
  asrMs: number;
  asrText: string;
  mtMs: number;
  translatedText: string;
  ttsMs: number;
  ttsWavBytes: number;
  ttsWavSha256: string;
  totalTurnMs: number;
}

function computeStats(values: number[]): LatencyStats {
  if (values.length === 0) {
    throw new Error('Cannot compute latency stats on empty sample array.');
  }
  const sorted = [...values].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  const percentile = (p: number): number => {
    const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
    return Number(sorted[idx].toFixed(2));
  };
  return {
    count: sorted.length,
    minMs: Number(sorted[0].toFixed(2)),
    maxMs: Number(sorted[sorted.length - 1].toFixed(2)),
    meanMs: Number((sum / sorted.length).toFixed(2)),
    p50Ms: percentile(50),
    p95Ms: percentile(95),
  };
}

function parseCliArgs(argv: string[]) {
  let baseUrl = process.env.SIMPLIFY_LIVE_INFERENCE_URL || 'http://127.0.0.1:18100';
  let iterations = Number(process.env.BENCHMARK_ITERATIONS || '5');
  let outDir = './artifacts/staging-benchmark';
  let frWavPath = '';
  let enWavPath = '';
  let oidcToken = process.env.SIMPLIFY_LIVE_OIDC_TOKEN || '';

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--url' && argv[i + 1]) baseUrl = argv[++i];
    else if (arg === '--iterations' && argv[i + 1]) iterations = Math.max(1, Number(argv[++i]));
    else if (arg === '--out-dir' && argv[i + 1]) outDir = argv[++i];
    else if (arg === '--fr-wav' && argv[i + 1]) frWavPath = argv[++i];
    else if (arg === '--en-wav' && argv[i + 1]) enWavPath = argv[++i];
    else if (arg === '--oidc-token' && argv[i + 1]) oidcToken = argv[++i];
  }
  return {
    baseUrl: baseUrl.replace(/\/+$/, ''),
    iterations,
    outDir,
    frWavPath,
    enWavPath,
    oidcToken,
  };
}

async function main(): Promise<void> {
  const { baseUrl, iterations, outDir, frWavPath, enWavPath, oidcToken } = parseCliArgs(
    process.argv.slice(2)
  );
  const internalSecret = (process.env.SIMPLIFY_LIVE_INTERNAL_SECRET || '').trim();
  if (!internalSecret) {
    throw new Error(
      'SIMPLIFY_LIVE_INTERNAL_SECRET is required to authenticate against the staging inference service.'
    );
  }

  const authHeaders: Record<string, string> = {
    'X-Simplify-Internal-Secret': internalSecret,
  };
  if (oidcToken) {
    authHeaders['Authorization'] = `Bearer ${oidcToken}`;
  }

  // 1. Verify /ready on Core (must report ASR + MT + TTS genuinely ready)
  console.log(`[1/4] Vérification de l'état /ready sur ${baseUrl}...`);
  const readyRes = await fetch(`${baseUrl}/ready`, { headers: authHeaders });
  if (readyRes.status !== 200) {
    const body = await readyRes.text();
    throw new Error(
      `Le service d'inférence (${baseUrl}/ready) a retourné HTTP ${readyRes.status}. Aucun benchmark simulé n'est autorisé. Détail: ${body}`
    );
  }
  const readyJson = (await readyRes.json()) as {
    ready: boolean;
    engines?: Record<string, { ready: boolean; modelId: string; reason: string }>;
  };
  if (!readyJson.ready) {
    throw new Error(
      `Les moteurs internes ne sont pas tous prêts (${JSON.stringify(readyJson.engines)}). Arrêt immédiat.`
    );
  }

  // 2. Measure Cold Load, Warm Load, and SHA-256 verification via /v1/models/warmup
  console.log(`[2/4] Mesure du chargement à froid (GCS FUSE + SHA-256) et à chaud (/v1/models/warmup)...`);
  const warmupRes = await fetch(`${baseUrl}/v1/models/warmup`, {
    method: 'POST',
    headers: { ...authHeaders, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      force_cold: true,
      verify_sha256_rehash: true,
      include_tts: true,
    }),
  });
  if (warmupRes.status !== 200) {
    throw new Error(`Échec de /v1/models/warmup (HTTP ${warmupRes.status}): ${await warmupRes.text()}`);
  }
  const warmupMetrics = (await warmupRes.json()) as Record<string, any>;

  // 3. Load or synthesize real spoken French & English WAV fixtures using verified Piper TTS
  console.log(`[3/4] Préparation des échantillons audio parlés réels FR et EN (WAV PCM)...`);
  const frPrompt =
    'Bonjour à tous, nous testons la latence réelle de reconnaissance vocale, traduction et synthèse sur Cloud Run.';
  const enPrompt =
    'Hello everyone, we are testing the real speech recognition, translation, and voice synthesis latency on Cloud Run.';

  let frWavBuffer: Buffer;
  let enWavBuffer: Buffer;

  if (frWavPath && fs.existsSync(frWavPath)) {
    frWavBuffer = fs.readFileSync(frWavPath);
  } else {
    const ttsFr = await fetch(`${baseUrl}/v1/tts`, {
      method: 'POST',
      headers: { ...authHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: frPrompt, lang: 'fr' }),
    });
    if (ttsFr.status !== 200) {
      throw new Error(`Impossible de générer l'audio FR de référence via Piper MLS (HTTP ${ttsFr.status}).`);
    }
    frWavBuffer = Buffer.from(await ttsFr.arrayBuffer());
  }

  if (enWavPath && fs.existsSync(enWavPath)) {
    enWavBuffer = fs.readFileSync(enWavPath);
  } else {
    const ttsEn = await fetch(`${baseUrl}/v1/tts`, {
      method: 'POST',
      headers: { ...authHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: enPrompt, lang: 'en' }),
    });
    if (ttsEn.status !== 200) {
      throw new Error(`Impossible de générer l'audio EN de référence via Piper LibriTTS (HTTP ${ttsEn.status}).`);
    }
    enWavBuffer = Buffer.from(await ttsEn.arrayBuffer());
  }

  // 4. Execute N iterations of FR->EN and EN->FR (bypassing phrase cache with unique turn index)
  console.log(`[4/4] Exécution de ${iterations * 2} tours complets d'interprétation réelle (FR->EN et EN->FR)...`);
  const turns: TurnMeasurement[] = [];

  for (let i = 1; i <= iterations; i += 1) {
    for (const dir of ['fr->en', 'en->fr'] as const) {
      const srcLang = dir === 'fr->en' ? 'fr' : 'en';
      const tgtLang = dir === 'fr->en' ? 'en' : 'fr';
      const wavBuf = dir === 'fr->en' ? frWavBuffer : enWavBuffer;
      const srcAudioSha = crypto.createHash('sha256').update(wavBuf).digest('hex');

      const turnStart = performance.now();

      // Step A: ASR (/v1/asr)
      const asrStart = performance.now();
      const form = new FormData();
      form.append('audio', new Blob([new Uint8Array(wavBuf)], { type: 'audio/wav' }), `sample_${srcLang}.wav`);
      form.append('source_lang', srcLang);
      form.append('model_id', 'whisper-ct2-small');

      const asrRes = await fetch(`${baseUrl}/v1/asr`, {
        method: 'POST',
        headers: authHeaders,
        body: form,
      });
      if (asrRes.status !== 200) {
        throw new Error(`Échec ASR (${dir} #${i}) HTTP ${asrRes.status}: ${await asrRes.text()}`);
      }
      const asrJson = (await asrRes.json()) as { text: string; durationMs: number };
      const asrMs = Number((performance.now() - asrStart).toFixed(2));
      if (!asrJson.text || asrJson.text.trim().length === 0) {
        throw new Error(`ASR (${dir} #${i}) a retourné une transcription vide.`);
      }

      // Step B: MT (/v1/translate)
      const mtStart = performance.now();
      const mtInputText = `${asrJson.text.trim()} (${i})`;
      const mtRes = await fetch(`${baseUrl}/v1/translate`, {
        method: 'POST',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: mtInputText,
          source_lang: srcLang,
          target_lang: tgtLang,
          model_id: 'm2m100-418m-ct2',
        }),
      });
      if (mtRes.status !== 200) {
        throw new Error(`Échec MT (${dir} #${i}) HTTP ${mtRes.status}: ${await mtRes.text()}`);
      }
      const mtJson = (await mtRes.json()) as { translatedText: string; durationMs: number };
      const mtMs = Number((performance.now() - mtStart).toFixed(2));
      if (!mtJson.translatedText || mtJson.translatedText.trim().length === 0) {
        throw new Error(`MT (${dir} #${i}) a retourné une traduction vide.`);
      }

      // Step C: TTS (/v1/tts)
      const ttsStart = performance.now();
      const ttsRes = await fetch(`${baseUrl}/v1/tts`, {
        method: 'POST',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: mtJson.translatedText,
          lang: tgtLang,
        }),
      });
      if (ttsRes.status !== 200) {
        throw new Error(`Échec TTS (${dir} #${i}) HTTP ${ttsRes.status}: ${await ttsRes.text()}`);
      }
      const ttsWav = Buffer.from(await ttsRes.arrayBuffer());
      const ttsMs = Number((performance.now() - ttsStart).toFixed(2));
      if (ttsWav.byteLength <= 44 || ttsWav.subarray(0, 4).toString('ascii') !== 'RIFF') {
        throw new Error(`TTS (${dir} #${i}) n'a pas retourné un fichier WAV RIFF valide.`);
      }

      const totalTurnMs = Number((performance.now() - turnStart).toFixed(2));
      const ttsSha = crypto.createHash('sha256').update(ttsWav).digest('hex');

      turns.push({
        iteration: i,
        direction: dir,
        sourceAudioSha256: srcAudioSha,
        sourceAudioBytes: wavBuf.byteLength,
        asrMs,
        asrText: asrJson.text,
        mtMs,
        translatedText: mtJson.translatedText,
        ttsMs,
        ttsWavBytes: ttsWav.byteLength,
        ttsWavSha256: ttsSha,
        totalTurnMs,
      });

      console.log(
        `  [${dir} #${i}] ASR=${asrMs}ms | MT=${mtMs}ms | TTS=${ttsMs}ms | Total=${totalTurnMs}ms`
      );
    }
  }

  const summary = {
    generatedAt: new Date().toISOString(),
    targetUrl: baseUrl,
    models: {
      asr: 'whisper-ct2-small (Systran/faster-whisper-small, MIT)',
      mt: 'm2m100-418m-ct2 (facebook/m2m100_418M CT2 INT8, MIT)',
      tts: 'piper-fr-mls-isolated & piper-en-libritts-isolated (CC-BY-4.0, isolated container)',
    },
    warmupAndGcsFuse: warmupMetrics,
    aggregateStats: {
      asrMs: computeStats(turns.map((t) => t.asrMs)),
      mtMs: computeStats(turns.map((t) => t.mtMs)),
      ttsMs: computeStats(turns.map((t) => t.ttsMs)),
      totalTurnMs: computeStats(turns.map((t) => t.totalTurnMs)),
    },
    turns,
  };

  fs.mkdirSync(outDir, { recursive: true });
  const jsonPath = path.join(outDir, 'benchmark-report.json');
  const mdPath = path.join(outDir, 'benchmark-report.md');
  fs.writeFileSync(jsonPath, JSON.stringify(summary, null, 2), 'utf-8');

  const mdLines = [
    '# Simplify Live — Rapport de Benchmark Audio Réel (Staging)',
    '',
    `- **Date d'exécution** : \`${summary.generatedAt}\``,
    `- **Service testé** : \`${summary.targetUrl}\``,
    `- **Nombre de tours réels** : \`${turns.length}\` (${iterations} FR→EN + ${iterations} EN→FR)`,
    '',
    '## 1. Chargement à froid / à chaud sur Cloud Storage FUSE & Vérification SHA-256',
    '',
    '```json',
    JSON.stringify(warmupMetrics, null, 2),
    '```',
    '',
    '## 2. Latences d’inférence réelle (en millisecondes)',
    '',
    '| Étape | P50 (ms) | P95 (ms) | Moyenne (ms) | Min (ms) | Max (ms) |',
    '| :--- | :---: | :---: | :---: | :---: | :---: |',
    `| **ASR (faster-whisper-small INT8)** | ${summary.aggregateStats.asrMs.p50Ms} | ${summary.aggregateStats.asrMs.p95Ms} | ${summary.aggregateStats.asrMs.meanMs} | ${summary.aggregateStats.asrMs.minMs} | ${summary.aggregateStats.asrMs.maxMs} |`,
    `| **MT (M2M100-418M CT2 INT8)** | ${summary.aggregateStats.mtMs.p50Ms} | ${summary.aggregateStats.mtMs.p95Ms} | ${summary.aggregateStats.mtMs.meanMs} | ${summary.aggregateStats.mtMs.minMs} | ${summary.aggregateStats.mtMs.maxMs} |`,
    `| **TTS (Piper ONNX FR MLS + EN LibriTTS)** | ${summary.aggregateStats.ttsMs.p50Ms} | ${summary.aggregateStats.ttsMs.p95Ms} | ${summary.aggregateStats.ttsMs.meanMs} | ${summary.aggregateStats.ttsMs.minMs} | ${summary.aggregateStats.ttsMs.maxMs} |`,
    `| **Total Tour Complet (ASR+MT+TTS)** | **${summary.aggregateStats.totalTurnMs.p50Ms}** | **${summary.aggregateStats.totalTurnMs.p95Ms}** | **${summary.aggregateStats.totalTurnMs.meanMs}** | **${summary.aggregateStats.totalTurnMs.minMs}** | **${summary.aggregateStats.totalTurnMs.maxMs}** |`,
    '',
  ];
  fs.writeFileSync(mdPath, mdLines.join('\n'), 'utf-8');

  console.log(`\n[OK] Rapports générés :\n  - ${jsonPath}\n  - ${mdPath}`);
}

main().catch((err) => {
  console.error('[ÉCHEC BENCHMARK AUDIO RÉEL]', err instanceof Error ? err.message : err);
  process.exit(1);
});

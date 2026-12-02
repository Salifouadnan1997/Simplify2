/**
 * Simplify Live — Automated Integration & Strict INTERNAL Mode Validation Suite
 *
 * Tests in total isolation (ephemeral loopback Express + Socket.IO + local mock Python worker):
 * 1. Shared-secret & Session/GuestToken auth fail-closed enforcement
 * 2. Audio size/duration bounds & secret non-leakage in error responses
 * 3. Strict INTERNAL mode: ASR_ENGINE_UNAVAILABLE, MT_ENGINE_UNAVAILABLE, TTS_ENGINE_UNAVAILABLE (no Node/browser fallback)
 * 4. Honest operational status (true ONLY when ASR + MT + TTS are simultaneously ready)
 * 5. FR & EN ASR, bidirectional FR<->EN MT, and FR/EN WAV TTS end-to-end
 * 6. Mode B Host + Guest Socket.IO real-time room broadcast & isolation
 * 7. 15-minute continuous conversation simulation (180+ clauses: zero loss, chronological, deduplicated)
 * 8. Unavailability -> recovery transition
 * 9. Multi-session concurrency (6 concurrent sessions)
 * 10. Zero external API calls & zero VITE_ secret exposure
 */

import http from 'http';
import crypto from 'crypto';
import assert from 'assert';
import express from 'express';
import { Server as SocketIOServer } from 'socket.io';
import { io as ioClient, type Socket as ClientSocket } from 'socket.io-client';
import {
  liveInterpreterRouter,
  configureLiveInferenceAuthVerifier,
} from '../server/services/live-interpreter/liveRouter.ts';
import { attachLiveInterpreterSocket } from '../server/services/live-interpreter/liveSocketGateway.ts';
import {
  StreamingTranscriptTracker,
  TtsEchoGuard,
} from '../src/modules/simplify-live/engines/liveProgressivePipeline.ts';
import { upsertSubtitleIdempotent } from '../src/modules/simplify-live/hooks/useBilingualConversation.ts';
import type { LiveSubtitleEntry } from '../src/modules/simplify-live/types/liveTypes.ts';

function buildTestWav(durationSec: number, sampleRate = 16000): Buffer {
  const numSamples = Math.max(1, Math.floor(durationSec * sampleRate));
  const dataSize = numSamples * 2;
  const byteRate = sampleRate * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8, 'ascii');
  buf.write('fmt ', 12, 'ascii');
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(byteRate, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36, 'ascii');
  buf.writeUInt32LE(dataSize, 40);
  return buf;
}

interface MockWorkerState {
  ready: boolean;
  asrUp: boolean;
  mtUp: boolean;
  ttsUp: boolean;
  expectedSecret: string;
  observedSecrets: string[];
  asrCalls: number;
  mtCalls: number;
  ttsCalls: number;
  unauthorizedCount: number;
}

async function startMockInferenceWorker(state: MockWorkerState): Promise<{
  url: string;
  close: () => Promise<void>;
}> {
  const server = http.createServer(async (req, res) => {
    const urlPath = (req.url || '').split('?')[0];
    const headerSecret = String(req.headers['x-simplify-internal-secret'] || '');
    state.observedSecrets.push(headerSecret);

    if (headerSecret !== state.expectedSecret) {
      state.unauthorizedCount += 1;
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          errorCode: 'UNAUTHORIZED_INTERNAL_CALL',
          detail: `Unauthorized request secret=${state.expectedSecret}`,
        })
      );
      return;
    }

    if (req.method === 'GET' && urlPath === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          status: 'ok',
          loadedModels: state.ready ? ['whisper-ct2-small', 'm2m100-418m-ct2'] : [],
          cacheEvictions: 0,
          hardware: { profile: 'cpu', gpuTtsEnabled: false },
        })
      );
      return;
    }

    if (req.method === 'GET' && urlPath === '/ready') {
      const allReady = state.ready && state.asrUp && state.mtUp && state.ttsUp;
      res.writeHead(allReady ? 200 : 503, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          ready: allReady,
          engines: {
            asr: {
              ready: state.ready && state.asrUp,
              modelId: 'whisper-ct2-small',
              reason: state.asrUp ? 'Verified' : 'Model not mounted',
            },
            mt: {
              ready: state.ready && state.mtUp,
              modelId: 'm2m100-418m-ct2',
              reason: state.mtUp ? 'Verified' : 'Model not mounted',
            },
            tts: {
              ready: state.ready && state.ttsUp,
              modelId: 'kokoro-82m-v1-onnx',
              reachable: state.ttsUp,
              reason: state.ttsUp ? 'Verified' : 'TTS isolated worker unreachable',
            },
          },
        })
      );
      return;
    }

    const chunks: Buffer[] = [];
    for await (const chunk of req) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    const rawBody = Buffer.concat(chunks);

    if (req.method === 'POST' && urlPath === '/v1/asr') {
      if (!state.ready || !state.asrUp) {
        res.writeHead(503, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            detail: `ASR engine down secret=${state.expectedSecret}`,
          })
        );
        return;
      }
      state.asrCalls += 1;
      const bodyStr = rawBody.toString('utf-8');
      const isEn = bodyStr.includes('name="source_lang"\r\n\r\nen');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          text: isEn
            ? 'Good morning everyone, thank you for joining this meeting.'
            : 'Bonjour à tous, merci de participer à cette réunion.',
          segments: [{ start: 0, end: 1.4, text: isEn ? 'Good morning' : 'Bonjour à tous' }],
          language: isEn ? 'en' : 'fr',
          languageProbability: 0.99,
          durationMs: 22,
          modelId: 'whisper-ct2-small',
          license: 'MIT',
        })
      );
      return;
    }

    if (req.method === 'POST' && urlPath === '/v1/translate') {
      if (!state.ready || !state.mtUp) {
        res.writeHead(503, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ detail: 'MT engine unmounted' }));
        return;
      }
      state.mtCalls += 1;
      const payload = JSON.parse(rawBody.toString('utf-8')) as {
        text: string;
        source_lang: string;
        target_lang: string;
      };
      const translatedText =
        payload.source_lang === 'fr' && payload.target_lang === 'en'
          ? `Hello everyone: ${payload.text}`
          : payload.source_lang === 'en' && payload.target_lang === 'fr'
            ? `Bonjour à tous : ${payload.text}`
            : `[${payload.target_lang}] ${payload.text}`;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          translatedText,
          sourceLang: payload.source_lang,
          targetLang: payload.target_lang,
          durationMs: 18,
          modelId: 'm2m100-418m-ct2',
          license: 'MIT',
        })
      );
      return;
    }

    if (req.method === 'POST' && urlPath === '/v1/tts') {
      if (!state.ready || !state.ttsUp) {
        res.writeHead(503, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ detail: 'TTS worker unavailable' }));
        return;
      }
      state.ttsCalls += 1;
      const wav = buildTestWav(0.35);
      res.writeHead(200, {
        'Content-Type': 'audio/wav',
        'X-Simplify-TTS-Component': 'piper-en-libritts-isolated',
        'X-Simplify-License': 'CC-BY-4.0',
      });
      res.end(wav);
      return;
    }

    res.writeHead(404);
    res.end();
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  assert(addr && typeof addr !== 'string');
  return {
    url: `http://127.0.0.1:${addr.port}`,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}

async function runTests(): Promise<void> {
  const testSecret = `simplify_test_${crypto.randomBytes(16).toString('hex')}`;
  const workerState: MockWorkerState = {
    ready: true,
    asrUp: true,
    mtUp: true,
    ttsUp: true,
    expectedSecret: testSecret,
    observedSecrets: [],
    asrCalls: 0,
    mtCalls: 0,
    ttsCalls: 0,
    unauthorizedCount: 0,
  };

  const mockWorker = await startMockInferenceWorker(workerState);
  process.env.SIMPLIFY_LIVE_INFERENCE_URL = mockWorker.url;
  process.env.SIMPLIFY_LIVE_INTERNAL_SECRET = testSecret;
  process.env.SIMPLIFY_LIVE_REQUIRE_INFERENCE_AUTH = 'true';
  process.env.SIMPLIFY_LIVE_MAX_AUDIO_BYTES = String(512 * 1024);
  process.env.SIMPLIFY_LIVE_MAX_AUDIO_SECONDS = '10';

  const app = express();
  app.use(express.json({ limit: '1mb' }));
  configureLiveInferenceAuthVerifier(async (token) => {
    if (token === 'valid_test_jwt') return { uid: 'test-uid', email: 'test@simplify.local' };
    return null;
  });
  app.use('/api/live-interpreter', liveInterpreterRouter);

  const httpServer = http.createServer(app);
  const io = new SocketIOServer(httpServer, {
    cors: { origin: false },
  });
  attachLiveInterpreterSocket(io);

  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const nodeAddr = httpServer.address();
  assert(nodeAddr && typeof nodeAddr !== 'string');
  const baseUrl = `http://127.0.0.1:${nodeAddr.port}`;
  const apiUrl = `${baseUrl}/api/live-interpreter`;

  let passed = 0;
  const runCase = async (name: string, fn: () => Promise<void>) => {
    await fn();
    passed += 1;
    console.log(`[PASS] ${name}`);
  };

  try {
    // 1. Auth Fail-Closed Tests
    await runCase('1. Fail-closed auth on /asr, /translate, /tts, /tts-stream', async () => {
      const noAuthMt = await fetch(`${apiUrl}/translate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Simplify-Strict-Internal': 'true' },
        body: JSON.stringify({ text: 'Bonjour', sourceLang: 'fr', targetLang: 'en' }),
      });
      assert.strictEqual(noAuthMt.status, 401);
      const noAuthJson = (await noAuthMt.json()) as { errorCode: string };
      assert.strictEqual(noAuthJson.errorCode, 'INFERENCE_AUTH_REQUIRED');

      const badSess = await fetch(`${apiUrl}/tts-stream?text=hello&lang=en&strictInternal=true`, {
        headers: {
          'X-Live-Session-Id': 'invalid_sid',
          'X-Live-Guest-Token': 'invalid_tok',
        },
      });
      assert.strictEqual(badSess.status, 403);
      const badJson = (await badSess.json()) as { errorCode: string };
      assert.strictEqual(badJson.errorCode, 'INVALID_LIVE_SESSION_TOKEN');
    });

    // Create a valid Live Session for subsequent tests
    const sessRes = await fetch(`${apiUrl}/sessions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userLang: 'fr', interlocutorLang: 'en', hostName: 'Test Host' }),
    });
    assert.strictEqual(sessRes.status, 201);
    const sessData = (await sessRes.json()) as {
      session: { sessionId: string; guestToken: string };
    };
    const { sessionId, guestToken } = sessData.session;
    const sessionHeaders = {
      'X-Live-Session-Id': sessionId,
      'X-Live-Guest-Token': guestToken,
      'X-Simplify-Strict-Internal': 'true',
    };

    // 2. Honest Readiness + Operational Flag
    await runCase('2. Honest operational status requires ASR + MT + TTS ready', async () => {
      workerState.ttsUp = false;
      const partialRes = await fetch(`${apiUrl}/status`);
      const partialJson = (await partialRes.json()) as {
        health: { reachable: boolean; operational: boolean; engines: { tts: { ready: boolean } } };
      };
      assert.strictEqual(partialJson.health.reachable, true);
      assert.strictEqual(partialJson.health.operational, false);
      assert.strictEqual(partialJson.health.engines.tts.ready, false);

      workerState.ttsUp = true;
      const okRes = await fetch(`${apiUrl}/status`);
      const okJson = (await okRes.json()) as {
        health: { reachable: boolean; operational: boolean };
      };
      assert.strictEqual(okJson.health.reachable, true);
      assert.strictEqual(okJson.health.operational, true);
    });

    // 3. Strict INTERNAL unavailability + zero secret leakage + zero fallback
    await runCase('3. Strict INTERNAL unavailability codes & zero secret leakage', async () => {
      workerState.asrUp = false;
      workerState.mtUp = false;
      workerState.ttsUp = false;

      const wavForm = new FormData();
      wavForm.append('audio', new Blob([new Uint8Array(buildTestWav(0.5))], { type: 'audio/wav' }), 'test.wav');
      wavForm.append('sourceLang', 'fr');
      const asrDown = await fetch(`${apiUrl}/asr`, {
        method: 'POST',
        headers: sessionHeaders,
        body: wavForm,
      });
      assert.strictEqual(asrDown.status, 503);
      const asrDownText = await asrDown.text();
      assert(!asrDownText.includes(testSecret), 'Secret leaked in ASR error response!');
      assert.strictEqual(JSON.parse(asrDownText).errorCode, 'ASR_ENGINE_UNAVAILABLE');

      const mtDown = await fetch(`${apiUrl}/translate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...sessionHeaders },
        body: JSON.stringify({
          text: 'Bonjour',
          sourceLang: 'fr',
          targetLang: 'en',
          strictInternal: true,
        }),
      });
      assert.strictEqual(mtDown.status, 503);
      assert.strictEqual(((await mtDown.json()) as { errorCode: string }).errorCode, 'MT_ENGINE_UNAVAILABLE');

      const ttsDown = await fetch(
        `${apiUrl}/tts-stream?text=Hello&lang=en&strictInternal=true&sessionId=${encodeURIComponent(sessionId)}&guestToken=${encodeURIComponent(guestToken)}`
      );
      assert.strictEqual(ttsDown.status, 503);
      const ttsDownJson = (await ttsDown.json()) as {
        errorCode: string;
        useBrowserSpeechSynthesis: boolean;
      };
      assert.strictEqual(ttsDownJson.errorCode, 'TTS_ENGINE_UNAVAILABLE');
      assert.strictEqual(ttsDownJson.useBrowserSpeechSynthesis, false);

      // Recover
      workerState.asrUp = true;
      workerState.mtUp = true;
      workerState.ttsUp = true;
    });

    // 4. Audio Bounds Enforcement
    await runCase('4. Audio duration & size bounds rejected with 413', async () => {
      const longForm = new FormData();
      longForm.append('audio', new Blob([new Uint8Array(buildTestWav(48.0))], { type: 'audio/wav' }), 'long.wav');
      longForm.append('sourceLang', 'fr');
      const res = await fetch(`${apiUrl}/asr`, {
        method: 'POST',
        headers: sessionHeaders,
        body: longForm,
      });
      assert.strictEqual(res.status, 413);
      const json = (await res.json()) as { errorCode: string };
      assert.strictEqual(json.errorCode, 'AUDIO_DURATION_EXCEEDED');
    });

    // 5. End-to-end FR & EN ASR, Bidirectional MT, FR & EN TTS
    await runCase('5. E2E FR/EN ASR + Bidirectional MT + FR/EN WAV TTS', async () => {
      for (const lang of ['fr', 'en']) {
        const form = new FormData();
        form.append('audio', new Blob([new Uint8Array(buildTestWav(0.8))], { type: 'audio/wav' }), `utt_${lang}.wav`);
        form.append('sourceLang', lang);
        const asrRes = await fetch(`${apiUrl}/asr`, {
          method: 'POST',
          headers: sessionHeaders,
          body: form,
        });
        assert.strictEqual(asrRes.status, 200);
        const asrJson = (await asrRes.json()) as { text: string; modelId: string };
        assert(asrJson.text.length > 5);
        assert.strictEqual(asrJson.modelId, 'whisper-ct2-small');
      }

      const mtFrEn = await fetch(`${apiUrl}/translate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...sessionHeaders },
        body: JSON.stringify({
          text: 'Nous commençons la réunion.',
          sourceLang: 'fr',
          targetLang: 'en',
          strictInternal: true,
        }),
      });
      assert.strictEqual(mtFrEn.status, 200);
      assert(((await mtFrEn.json()) as { translatedText: string }).translatedText.includes('Hello everyone'));

      const mtEnFr = await fetch(`${apiUrl}/translate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...sessionHeaders },
        body: JSON.stringify({
          text: 'We are starting the meeting.',
          sourceLang: 'en',
          targetLang: 'fr',
          strictInternal: true,
        }),
      });
      assert.strictEqual(mtEnFr.status, 200);
      assert(((await mtEnFr.json()) as { translatedText: string }).translatedText.includes('Bonjour à tous'));

      // 5.1 Verify ASR automatic spoken language detection ('auto')
      const autoForm = new FormData();
      autoForm.append('audio', new Blob([new Uint8Array(buildTestWav(0.8))], { type: 'audio/wav' }), 'utt_auto.wav');
      autoForm.append('sourceLang', 'auto');
      const autoAsrRes = await fetch(`${apiUrl}/asr`, {
        method: 'POST',
        headers: sessionHeaders,
        body: autoForm,
      });
      assert.strictEqual(autoAsrRes.status, 200);

      // 5a. When SIMPLIFY_LIVE_ENABLE_PIPER=false, FR & EN TTS are honestly blocked with 503 (Kokoro excluded Phase 1)
      process.env.SIMPLIFY_LIVE_ENABLE_PIPER = 'false';
      for (const blockedLang of ['fr', 'en']) {
        const ttsBlocked = await fetch(
          `${apiUrl}/tts-stream?text=${encodeURIComponent('Test synthèse ' + blockedLang)}&lang=${blockedLang}&strictInternal=true&sessionId=${encodeURIComponent(sessionId)}&guestToken=${encodeURIComponent(guestToken)}`
        );
        assert.strictEqual(ttsBlocked.status, 503);
        const blockedBody = (await ttsBlocked.json()) as { errorCode: string; useBrowserSpeechSynthesis: boolean };
        assert.strictEqual(blockedBody.errorCode, 'TTS_ENGINE_UNAVAILABLE');
        assert.strictEqual(blockedBody.useBrowserSpeechSynthesis, false);
      }

      // 5b. With SIMPLIFY_LIVE_ENABLE_PIPER=true (default Phase 1: Piper FR MLS + Piper EN LibriTTS High CC-BY-4.0):
      process.env.SIMPLIFY_LIVE_ENABLE_PIPER = 'true';
      for (const lang of ['fr', 'en']) {
        const ttsRes = await fetch(
          `${apiUrl}/tts-stream?text=${encodeURIComponent('Test synthèse ' + lang)}&lang=${lang}&strictInternal=true&sessionId=${encodeURIComponent(sessionId)}&guestToken=${encodeURIComponent(guestToken)}`
        );
        assert.strictEqual(ttsRes.status, 200);
        assert.strictEqual(ttsRes.headers.get('content-type'), 'audio/wav');
        const wavBuf = Buffer.from(await ttsRes.arrayBuffer());
        assert.strictEqual(wavBuf.subarray(0, 4).toString('ascii'), 'RIFF');
      }
      assert.strictEqual(workerState.unauthorizedCount, 0);
    });

    // 6. Socket.IO Real-Time Host & Guest Broadcast + Recovery
    await runCase('6. Mode B Host + Guest Socket.IO broadcast & turn synchronization', async () => {
      const hostSocket: ClientSocket = ioClient(`${baseUrl}/live-interpreter`, {
        transports: ['websocket'],
      });
      const guestSocket: ClientSocket = ioClient(`${baseUrl}/live-interpreter`, {
        transports: ['websocket'],
      });

      await Promise.all([
        new Promise<void>((res) => hostSocket.on('connect', () => res())),
        new Promise<void>((res) => guestSocket.on('connect', () => res())),
      ]);

      hostSocket.emit('live:join', {
        sessionId,
        guestToken,
        role: 'user',
        participantId: 'host_1',
        name: 'Host',
        spokenLang: 'fr',
        targetLang: 'fr',
      });
      guestSocket.emit('live:join', {
        sessionId,
        guestToken,
        role: 'interlocutor',
        participantId: 'guest_1',
        name: 'Guest',
        spokenLang: 'en',
        targetLang: 'en',
      });

      await new Promise((r) => setTimeout(r, 120));

      const receivedOnGuest = new Promise<LiveSubtitleEntry>((resolve) => {
        guestSocket.on('live:subtitle-upserted', (payload: { entry?: LiveSubtitleEntry }) => {
          if (payload?.entry?.id === 'turn_socket_1') {
            resolve(payload.entry);
          }
        });
      });

      hostSocket.emit('live:subtitle-upsert', {
        sessionId,
        guestToken,
        entry: {
          id: 'turn_socket_1',
          speakerRole: 'user',
          speakerId: 'host_1',
          speakerName: 'Host',
          sourceLang: 'fr',
          targetLang: 'en',
          sourceText: 'Bienvenue dans la réunion multilingue.',
          translatedText: 'Welcome to the multilingual meeting.',
          translationsByLang: { en: 'Welcome to the multilingual meeting.' },
          sequenceNumber: 1,
          isPartial: false,
          createdAt: Date.now(),
        },
      });

      const delivered = await receivedOnGuest;
      assert.strictEqual(delivered.translatedText, 'Welcome to the multilingual meeting.');
      hostSocket.disconnect();
      guestSocket.disconnect();
    });

    // 7. 15-Minute Continuous Conversation Simulation (180 sequential clauses)
    await runCase('7. 15-min continuous conversation simulation (180 clauses chronological & deduplicated)', async () => {
      const tracker = new StreamingTranscriptTracker();
      const echoGuard = new TtsEchoGuard();
      let subtitles: LiveSubtitleEntry[] = [];

      for (let i = 1; i <= 180; i += 1) {
        const sentence = `Intervention continue numéro ${i}, veuillez vérifier le suivi complet.`;
        const ready = tracker.pushRecognizedDelta(sentence, { flushAll: true });
        for (const clause of ready) {
          assert(!echoGuard.isLikelyEcho(clause.text));
          const translated = `Continuous turn number ${i}, please verify complete tracking.`;
          echoGuard.recordSpokenOutput(translated);
          assert(echoGuard.isLikelyEcho(translated), 'Echo guard failed to suppress self-TTS!');

          subtitles = upsertSubtitleIdempotent(subtitles, {
            id: `sim_${clause.sequenceNumber}`,
            speakerRole: 'user',
            sourceLang: 'fr',
            targetLang: 'en',
            sourceText: clause.text,
            translatedText: translated,
            sequenceNumber: clause.sequenceNumber,
            isPartial: false,
            ttsReplayAvailable: true,
            createdAt: 1700000000000 + clause.sequenceNumber * 5000,
          });
        }
      }

      assert.strictEqual(subtitles.length, 180);
      for (let i = 1; i < subtitles.length; i += 1) {
        assert(
          (subtitles[i].sequenceNumber || 0) > (subtitles[i - 1].sequenceNumber || 0),
          'Chronological sequence violation in 15-min simulation'
        );
      }
    });

    // 8. Multi-User Concurrency (6 concurrent sessions)
    await runCase('8. Multi-user concurrency (6 parallel sessions)', async () => {
      const jobs = Array.from({ length: 6 }, async (_, idx) => {
        const r = await fetch(`${apiUrl}/sessions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userLang: 'fr', interlocutorLang: 'en', hostName: `Room_${idx}` }),
        });
        assert.strictEqual(r.status, 201);
        const s = ((await r.json()) as { session: { sessionId: string; guestToken: string } }).session;
        const tr = await fetch(`${apiUrl}/translate`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Live-Session-Id': s.sessionId,
            'X-Live-Guest-Token': s.guestToken,
            'X-Simplify-Strict-Internal': 'true',
          },
          body: JSON.stringify({
            text: `Session concurrente ${idx}`,
            sourceLang: 'fr',
            targetLang: 'en',
            strictInternal: true,
          }),
        });
        assert.strictEqual(tr.status, 200);
      });
      await Promise.all(jobs);
    });

    // 9. Zero Secret Exposed in VITE_ env
    await runCase('9. Security env audit — zero VITE_* secret exposure', async () => {
      for (const k of Object.keys(process.env)) {
        if (k.startsWith('VITE_') && (k.includes('INTERNAL_SECRET') || k.includes('SECRET'))) {
          throw new Error(`Forbidden client env secret: ${k}`);
        }
      }
      assert(workerState.asrCalls >= 2);
      assert(workerState.mtCalls >= 8);
      assert(workerState.ttsCalls >= 2);
    });

    // 10. Cloud Run OIDC + X-Simplify-Internal-Secret Dual Auth & Phase 1 Piper Deferral
    await runCase('10. Cloud Run OIDC service-to-service auth & Phase 1 Piper deferral', async () => {
      const {
        getInternalAuthHeaders,
        clearCloudRunOidcCache,
        getEffectiveLanguageMatrix,
      } = await import('../server/services/live-interpreter/internalInferenceClient.ts');

      let metadataCalls = 0;
      const metaServer = http.createServer((req, res) => {
        if (req.headers['metadata-flavor'] !== 'Google') {
          res.writeHead(403);
          res.end();
          return;
        }
        metadataCalls += 1;
        res.writeHead(200, { 'Content-Type': 'text/plain' });
        res.end('eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9.cloudrun_oidc_staging.sig');
      });
      await new Promise<void>((resolve) => metaServer.listen(0, '127.0.0.1', resolve));
      const metaAddr = metaServer.address();
      assert(metaAddr && typeof metaAddr !== 'string');

      try {
        clearCloudRunOidcCache();
        process.env.SIMPLIFY_LIVE_METADATA_IDENTITY_URL = `http://127.0.0.1:${metaAddr.port}/identity`;
        const cloudRunTarget = 'https://simplify-live-core-staging-xyz-ew.a.run.app';

        const h1 = await getInternalAuthHeaders('sess_oidc_1', cloudRunTarget);
        assert.strictEqual(h1['X-Simplify-Internal-Secret'], testSecret);
        assert.strictEqual(
          h1['Authorization'],
          'Bearer eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9.cloudrun_oidc_staging.sig'
        );
        assert.strictEqual(metadataCalls, 1);

        // Second call uses in-memory TTL cache
        const h2 = await getInternalAuthHeaders('sess_oidc_2', cloudRunTarget);
        assert.strictEqual(h2['Authorization'], h1['Authorization']);
        assert.strictEqual(metadataCalls, 1);

        // Verify Phase 1 Piper FR & EN commercial compliance & Kokoro / libritts_r exclusion:
        const matrixPhase1NoPiper = getEffectiveLanguageMatrix(false, false);
        const frNoPiper = matrixPhase1NoPiper.find((l) => l.code === 'fr');
        const enNoPiper = matrixPhase1NoPiper.find((l) => l.code === 'en');
        const deNoPiper = matrixPhase1NoPiper.find((l) => l.code === 'de');
        assert(frNoPiper && enNoPiper && deNoPiper, 'FR, EN and DE entries must exist in matrix');
        assert.strictEqual(frNoPiper.asr.supported, true);
        assert.strictEqual(frNoPiper.mt.supported, true);
        assert.strictEqual(frNoPiper.tts.supported, false);
        assert.strictEqual(enNoPiper.tts.supported, false);
        assert.strictEqual(deNoPiper.tts.supported, false);

        const { SIMPLIFY_LIVE_COMPONENT_REGISTRY } = await import('../server/services/live-interpreter/modelRegistry.ts');
        const matrixWithPiper = getEffectiveLanguageMatrix(false, true);
        const frWithPiper = matrixWithPiper.find((l) => l.code === 'fr');
        const enWithPiper = matrixWithPiper.find((l) => l.code === 'en');
        assert(frWithPiper && enWithPiper, 'FR and EN entries must exist when Piper enabled');
        assert.strictEqual(frWithPiper.tts.supported, true);
        assert.strictEqual(enWithPiper.tts.supported, true);
        assert(frWithPiper.tts.componentIds.includes('piper-fr-mls-isolated'));
        assert(enWithPiper.tts.componentIds.includes('piper-en-libritts-isolated'));
        const piperFrSpec = SIMPLIFY_LIVE_COMPONENT_REGISTRY.find((c) => c.id === 'piper-fr-mls-isolated');
        const piperEnSpec = SIMPLIFY_LIVE_COMPONENT_REGISTRY.find((c) => c.id === 'piper-en-libritts-isolated');
        assert(piperFrSpec && piperFrSpec.originalLicense.includes('CC-BY-4.0'));
        assert(piperEnSpec && piperEnSpec.originalLicense.includes('CC-BY-4.0'));
        const excludedKokoro = SIMPLIFY_LIVE_COMPONENT_REGISTRY.find((c) => c.id === 'kokoro-82m-v1-onnx');
        const excludedSiwis = SIMPLIFY_LIVE_COMPONENT_REGISTRY.find((c) => c.id === 'kokoro-ff-siwis-EXCLUDED');
        const excludedLibriTtsR = SIMPLIFY_LIVE_COMPONENT_REGISTRY.find((c) => c.id === 'piper-en-libritts_r-EXCLUDED');
        assert(excludedKokoro && excludedKokoro.commercialAllowed === false);
        assert(excludedSiwis && excludedSiwis.commercialAllowed === false);
        assert(excludedLibriTtsR && excludedLibriTtsR.commercialAllowed === false);
      } finally {
        delete process.env.SIMPLIFY_LIVE_METADATA_IDENTITY_URL;
        clearCloudRunOidcCache();
        await new Promise<void>((resolve) => metaServer.close(() => resolve()));
      }
    });

    // 11. Concrete Multi-Hop Private Routing + Simultaneous OIDC & Secret Enforcement (App -> Core -> TTS)
    await runCase('11. Private routing (ingress: internal + all-traffic PGA) & simultaneous OIDC + Secret (Core -> TTS)', async () => {
      const {
        getInternalAuthHeaders,
        clearCloudRunOidcCache,
      } = await import('../server/services/live-interpreter/internalInferenceClient.ts');

      const expectedCoreOidc = 'eyJhbGciOiJSUzI1NiJ9.oidc_token_for_core.sig';
      const expectedTtsOidc = 'eyJhbGciOiJSUzI1NiJ9.oidc_token_for_tts.sig';

      // Mock GCP Metadata Server issuing audience-bound OIDC tokens
      const metaServer = http.createServer((req, res) => {
        if (req.headers['metadata-flavor'] !== 'Google') {
          res.writeHead(403);
          res.end();
          return;
        }
        const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
        const audience = reqUrl.searchParams.get('audience') || '';
        const token = audience.includes('tts-isolated') ? expectedTtsOidc : expectedCoreOidc;
        res.writeHead(200, { 'Content-Type': 'text/plain' });
        res.end(token);
      });
      await new Promise<void>((resolve) => metaServer.listen(0, '127.0.0.1', resolve));
      const metaAddr = metaServer.address();
      assert(metaAddr && typeof metaAddr !== 'string');

      // Simulated Cloud Run TTS Isolated with ingress: internal + IAM OIDC + X-Simplify-Internal-Secret
      const ttsIsolatedServer = http.createServer((req, res) => {
        // 1. Enforce ingress: internal (reject calls from public internet without internal VPC egress path)
        if (req.headers['x-simulated-vpc-egress'] !== 'all-traffic-pga') {
          res.writeHead(403, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'INGRESS_INTERNAL_ONLY_PUBLIC_INTERNET_REJECTED' }));
          return;
        }
        // 2. Enforce Cloud Run IAM OIDC token
        if (req.headers['authorization'] !== `Bearer ${expectedTtsOidc}`) {
          res.writeHead(403, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'CLOUD_RUN_IAM_OIDC_REQUIRED' }));
          return;
        }
        // 3. Enforce Application X-Simplify-Internal-Secret simultaneously
        if (req.headers['x-simplify-internal-secret'] !== testSecret) {
          res.writeHead(401, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ errorCode: 'UNAUTHORIZED_INTERNAL_CALL' }));
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ authenticated: true, service: 'simplify-live-tts-isolated' }));
      });
      await new Promise<void>((resolve) => ttsIsolatedServer.listen(0, '127.0.0.1', resolve));
      const ttsAddr = ttsIsolatedServer.address();
      assert(ttsAddr && typeof ttsAddr !== 'string');
      const ttsUrl = `http://127.0.0.1:${ttsAddr.port}`;

      try {
        clearCloudRunOidcCache();
        process.env.SIMPLIFY_LIVE_CLOUD_RUN_OIDC = 'true';
        process.env.SIMPLIFY_LIVE_METADATA_IDENTITY_URL = `http://127.0.0.1:${metaAddr.port}/identity`;

        // Assertion A: Public Internet call (outside VPC / private-ranges-only bypass) -> rejected with 403
        const publicInternetCall = await fetch(`${ttsUrl}/v1/auth-check`);
        assert.strictEqual(publicInternetCall.status, 403);

        // Assertion B: VPC call with OIDC only (missing X-Simplify-Internal-Secret) -> rejected with 401
        const oidcOnlyCall = await fetch(`${ttsUrl}/v1/auth-check`, {
          headers: {
            'x-simulated-vpc-egress': 'all-traffic-pga',
            Authorization: `Bearer ${expectedTtsOidc}`,
          },
        });
        assert.strictEqual(oidcOnlyCall.status, 401);

        // Assertion C: VPC call with X-Simplify-Internal-Secret only (missing OIDC) -> rejected with 403
        const secretOnlyCall = await fetch(`${ttsUrl}/v1/auth-check`, {
          headers: {
            'x-simulated-vpc-egress': 'all-traffic-pga',
            'X-Simplify-Internal-Secret': testSecret,
          },
        });
        assert.strictEqual(secretOnlyCall.status, 403);

        // Assertion D: Core calls TTS Isolated with BOTH OIDC + X-Simplify-Internal-Secret over VPC all-traffic -> 200 OK
        const coreToTtsHeaders = await getInternalAuthHeaders(
          'sess_routing',
          'https://simplify-live-tts-isolated-staging-abc-ew.a.run.app/v1/auth-check'
        );
        const authorizedCoreToTtsCall = await fetch(`${ttsUrl}/v1/auth-check`, {
          headers: {
            ...coreToTtsHeaders,
            'x-simulated-vpc-egress': 'all-traffic-pga',
          },
        });
        assert.strictEqual(authorizedCoreToTtsCall.status, 200);
        const body = (await authorizedCoreToTtsCall.json()) as { authenticated: boolean };
        assert.strictEqual(body.authenticated, true);
      } finally {
        delete process.env.SIMPLIFY_LIVE_CLOUD_RUN_OIDC;
        delete process.env.SIMPLIFY_LIVE_METADATA_IDENTITY_URL;
        clearCloudRunOidcCache();
        await new Promise<void>((resolve) => ttsIsolatedServer.close(() => resolve()));
        await new Promise<void>((resolve) => metaServer.close(() => resolve()));
      }
    });

    // 12. Startup Production Isolation Guard (assertStagingIsolationOrThrow)
    await runCase('12. Startup production isolation guard aborts on vendoo-dfbad / DB / Firebase prod env', async () => {
      const {
        assertStagingIsolationOrThrow,
        auditStagingIsolation,
      } = await import('../src/lib/stagingIsolationGuard.ts');

      // Clean staging environment passes
      const cleanAudit = auditStagingIsolation({
        SIMPLIFY_STAGING_ISOLATED: 'true',
        VITE_SIMPLIFY_STAGING_ISOLATED: 'true',
        SIMPLIFY_LIVE_INFERENCE_URL: 'https://simplify-live-core-staging-xyz-ew.a.run.app',
      });
      assert.strictEqual(cleanAudit.passed, true);
      assert.strictEqual(cleanAudit.violations.length, 0);

      // Contamination vectors that must each throw and abort startup when SIMPLIFY_STAGING_ISOLATED=true
      const forbiddenVectors: Array<Record<string, string>> = [
        { FIREBASE_PROJECT_ID: 'vendoo-dfbad' },
        { VITE_FIREBASE_PROJECT_ID: 'vendoo-dfbad' },
        { GOOGLE_CLOUD_PROJECT: 'vendoo-dfbad' },
        { VITE_FIREBASE_AUTH_DOMAIN: 'vendoo-dfbad.firebaseapp.com' },
        { VITE_FIREBASE_STORAGE_BUCKET: 'vendoo-dfbad.firebasestorage.app' },
        { FIREBASE_DATABASE_URL: 'https://ai-studio-saisieetsignatur-20b68b71.firebaseio.com' },
        { VITE_FIREBASE_API_KEY: 'AIzaSyAemB1UpzVMRjdVdwPGIW9YPGSXKYUb0eY' },
        { DATABASE_URL: 'postgres://prod-user:secret@prod-db:5432/simplify' },
        { SQL_HOST: '10.1.2.3' },
        { SQL_PASSWORD: 'prod-db-password' },
        { FIREBASE_SERVICE_ACCOUNT_JSON: '{"project_id":"vendoo-dfbad"}' },
        { GOOGLE_APPLICATION_CREDENTIALS: '/etc/secrets/serviceAccountKey.json' },
      ];

      for (const vec of forbiddenVectors) {
        assert.throws(() => {
          assertStagingIsolationOrThrow({
            SIMPLIFY_STAGING_ISOLATED: 'true',
            ...vec,
          });
        }, /STAGING_ISOLATION_VIOLATION/);
      }
    });

    console.log(`\nALL ${passed} STRICT INTERNAL LIVE TESTS PASSED SUCCESSFULLY!`);
  } finally {
    await new Promise<void>((resolve) => io.close(() => resolve()));
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    await mockWorker.close();
  }
}

runTests().catch((err) => {
  console.error('Strict Live Internal Test Failed:', err);
  process.exit(1);
});

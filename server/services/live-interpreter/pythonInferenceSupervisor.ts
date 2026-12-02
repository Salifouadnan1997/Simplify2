/**
 * Simplify Live — Local Python Inference Worker Supervisor
 *
 * Ensures the commercial-permissive FastAPI microservice (`services/live-inference`)
 * on `SIMPLIFY_LIVE_INFERENCE_URL` (default `http://127.0.0.1:8100`) starts
 * automatically when its Python `.venv` runtime is present, without blocking
 * Node.js boot or touching any external paid APIs.
 */

import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { spawn, type ChildProcess } from 'child_process';
import { getInferenceBaseUrl, getInferenceHealth } from './internalInferenceClient.ts';

let workerProc: ChildProcess | null = null;
let stopHooksRegistered = false;

function resolvePythonExecutable(serviceDir: string): string | null {
  const venvPy = path.join(serviceDir, '.venv', 'bin', 'python');
  if (fs.existsSync(venvPy)) {
    return venvPy;
  }
  return null;
}

export async function startLivePythonWorker(): Promise<boolean> {
  if (process.env.SIMPLIFY_LIVE_AUTOSTART_PYTHON === 'false') {
    return false;
  }

  // Ensure Node and local Python worker share a constant-time internal secret in memory
  if (!process.env.SIMPLIFY_LIVE_INTERNAL_SECRET?.trim()) {
    process.env.SIMPLIFY_LIVE_INTERNAL_SECRET = crypto.randomBytes(32).toString('hex');
  }

  const baseUrl = getInferenceBaseUrl();
  try {
    const health = await getInferenceHealth();
    if (health.reachable) {
      console.log(`[Simplify Live Python] Service déjà actif sur ${baseUrl}`);
      return true;
    }
  } catch {
    // Proceed to local spawn
  }

  if (workerProc && workerProc.exitCode === null) {
    return true;
  }

  const serviceDir = path.resolve(process.cwd(), 'services', 'live-inference');
  const pythonBin = resolvePythonExecutable(serviceDir);
  if (!pythonBin || !fs.existsSync(path.join(serviceDir, 'app', 'main.py'))) {
    console.log(
      '[Simplify Live Python] Environnement .venv absent, démarrage automatique ignoré.'
    );
    return false;
  }

  const modelCacheDir = path.resolve(process.cwd(), 'data', 'live-models');
  fs.mkdirSync(modelCacheDir, { recursive: true });

  let parsedPort = '8100';
  let parsedHost = '127.0.0.1';
  try {
    const u = new URL(baseUrl);
    if (u.port) parsedPort = u.port;
    if (u.hostname) parsedHost = u.hostname;
  } catch {
    // fallback 127.0.0.1:8100
  }

  workerProc = spawn(
    pythonBin,
    ['-m', 'uvicorn', 'app.main:app', '--host', parsedHost, '--port', parsedPort, '--log-level', 'warning'],
    {
      cwd: serviceDir,
      env: {
        ...process.env,
        SIMPLIFY_LIVE_MODEL_CACHE: process.env.SIMPLIFY_LIVE_MODEL_CACHE || modelCacheDir,
        SIMPLIFY_LIVE_INTERNAL_SECRET: process.env.SIMPLIFY_LIVE_INTERNAL_SECRET,
        SIMPLIFY_LIVE_ALLOW_AUTO_DOWNLOAD:
          process.env.SIMPLIFY_LIVE_ALLOW_AUTO_DOWNLOAD || 'true',
        SIMPLIFY_LIVE_REQUIRE_INTERNAL_SECRET:
          process.env.SIMPLIFY_LIVE_REQUIRE_INTERNAL_SECRET || 'true',
        OMP_NUM_THREADS: process.env.OMP_NUM_THREADS || '4',
        PYTHONUNBUFFERED: '1',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  );

  workerProc.stdout?.on('data', (chunk) => {
    const line = String(chunk).trim();
    if (line) console.log(`[Simplify Live Python] ${line}`);
  });

  workerProc.stderr?.on('data', (chunk) => {
    const line = String(chunk).trim();
    if (line) console.warn(`[Simplify Live Python] ${line}`);
  });

  workerProc.on('exit', (code) => {
    console.log(`[Simplify Live Python] Processus arrêté (code ${code ?? 'null'}).`);
    workerProc = null;
  });

  if (!stopHooksRegistered) {
    stopHooksRegistered = true;
    const shutdown = () => {
      if (workerProc && workerProc.exitCode === null) {
        try {
          workerProc.kill('SIGTERM');
        } catch {
          // ignore
        }
      }
    };
    process.on('exit', shutdown);
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
  }

  // Wait briefly (up to 9s) for FastAPI readiness without blocking Node indefinitely
  for (let i = 0; i < 30; i += 1) {
    await new Promise((r) => setTimeout(r, 300));
    try {
      const h = await getInferenceHealth();
      if (h.reachable) {
        console.log(`[Simplify Live Python] Démarré et prêt sur ${baseUrl}`);
        return true;
      }
    } catch {
      // retry
    }
  }

  return false;
}

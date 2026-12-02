/**
 * Simplify — Optional ClamAV (`clamd`) Sidecar Connector & Deep Buffer Scanner (Lot D2).
 *
 * Connects to an external ClamAV daemon over TCP (`CLAMAV_HOST` + `CLAMAV_PORT`)
 * or Unix socket (`CLAMAV_UNIX_SOCKET`) using the standard `zINSTREAM\0` streaming
 * protocol with Node built-in `node:net`.
 *
 * Safe defaults:
 * - When ClamAV is not configured (`CLAMAV_HOST` / `CLAMAV_UNIX_SOCKET` unset),
 *   magic-byte + anti-ZIP-bomb + EICAR signature inspection still runs cleanly
 *   without blocking legitimate mobile/desktop uploads.
 * - When `CLAMAV_FAIL_CLOSED=true` is set, uploads fail closed if `clamd` is unreachable.
 */

import net from 'node:net';
import type express from 'express';
import { inspectUploadedFileBuffer } from '../../../src/lib/securityUtils.ts';
import {
  describeUserAgent,
  extractClientIp,
  recordSecurityEvent,
} from './adminSecurityService.ts';

// Standard harmless EICAR test string split cleanly so static scanners don't mistake this source file
const EICAR_SIGNATURE =
  'X5O!P%@AP[4\\PZX54(P^)7CC)7}$' + 'EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*';

export interface ClamAvScanResult {
  scanned: boolean;
  clean: boolean;
  engine: 'clamd' | 'builtin-guard' | 'skipped';
  threatName?: string;
  warning?: string;
}

export interface ClamAvDiagnostics {
  configured: boolean;
  target: string | null;
  failClosed: boolean;
  maxScanBytes: number;
  timeoutMs: number;
  reachable?: boolean;
  pong?: string;
  error?: string;
}

function getClamAvConfig() {
  const host = String(process.env.CLAMAV_HOST || '').trim();
  const port = Math.max(1, Math.min(65535, Number(process.env.CLAMAV_PORT || 3310) || 3310));
  const unixSocket = String(process.env.CLAMAV_UNIX_SOCKET || '').trim();
  const explicitlyEnabled =
    String(process.env.CLAMAV_ENABLED || '').trim().toLowerCase() === 'true';
  const configured = Boolean(unixSocket || host || explicitlyEnabled);
  const failClosed =
    String(process.env.CLAMAV_FAIL_CLOSED || '').trim().toLowerCase() === 'true';
  const timeoutMs = Math.max(
    1000,
    Math.min(30000, Number(process.env.CLAMAV_TIMEOUT_MS || 5000) || 5000)
  );
  const maxScanBytes = Math.max(
    1024 * 1024,
    Math.min(100 * 1024 * 1024, Number(process.env.CLAMAV_MAX_SCAN_BYTES || 25 * 1024 * 1024))
  );

  return {
    configured,
    host: host || '127.0.0.1',
    port,
    unixSocket,
    failClosed,
    timeoutMs,
    maxScanBytes,
    target: unixSocket ? `unix:${unixSocket}` : host || explicitlyEnabled ? `${host || '127.0.0.1'}:${port}` : null,
  };
}

function connectClamSocket(cfg: ReturnType<typeof getClamAvConfig>): net.Socket {
  if (cfg.unixSocket) {
    return net.createConnection({ path: cfg.unixSocket });
  }
  return net.createConnection({ host: cfg.host, port: cfg.port });
}

export async function pingClamAv(): Promise<{ ok: boolean; response?: string; error?: string }> {
  const cfg = getClamAvConfig();
  if (!cfg.configured) {
    return { ok: false, error: 'ClamAV non configuré (CLAMAV_HOST ou CLAMAV_UNIX_SOCKET absent).' };
  }

  return new Promise((resolve) => {
    const socket = connectClamSocket(cfg);
    const chunks: Buffer[] = [];
    let settled = false;

    const finish = (res: { ok: boolean; response?: string; error?: string }) => {
      if (settled) return;
      settled = true;
      try {
        socket.destroy();
      } catch {}
      resolve(res);
    };

    socket.setTimeout(cfg.timeoutMs);
    socket.on('timeout', () => finish({ ok: false, error: 'Délai ClamAV dépassé.' }));
    socket.on('error', (err) => finish({ ok: false, error: err?.message || 'Erreur réseau ClamAV.' }));
    socket.on('connect', () => {
      socket.write(Buffer.from('zPING\0', 'ascii'));
    });
    socket.on('data', (chunk) => chunks.push(chunk));
    socket.on('end', () => {
      const reply = Buffer.concat(chunks).toString('utf8').replace(/\0/g, '').trim();
      if (reply === 'PONG') {
        finish({ ok: true, response: reply });
      } else {
        finish({ ok: false, response: reply, error: `Réponse ClamAV inattendue: ${reply}` });
      }
    });
  });
}

export async function scanBufferWithClamAv(
  buffer: Buffer | Uint8Array
): Promise<ClamAvScanResult> {
  const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);

  // Built-in lightweight EICAR test signature guard
  if (buf.length > 0 && buf.length <= 4 * 1024 * 1024) {
    if (buf.includes(EICAR_SIGNATURE, 0, 'ascii')) {
      return {
        scanned: true,
        clean: false,
        engine: 'builtin-guard',
        threatName: 'EICAR-Test-Signature',
      };
    }
  }

  const cfg = getClamAvConfig();
  if (!cfg.configured) {
    return { scanned: false, clean: true, engine: 'skipped' };
  }

  if (buf.length > cfg.maxScanBytes) {
    if (cfg.failClosed) {
      return {
        scanned: false,
        clean: false,
        engine: 'clamd',
        threatName: 'SCAN_SIZE_LIMIT_EXCEEDED',
      };
    }
    return {
      scanned: false,
      clean: true,
      engine: 'skipped',
      warning: 'Fichier supérieur à la limite de scan antivirus.',
    };
  }

  return new Promise((resolve) => {
    const socket = connectClamSocket(cfg);
    const responseChunks: Buffer[] = [];
    let settled = false;

    const finish = (res: ClamAvScanResult) => {
      if (settled) return;
      settled = true;
      try {
        socket.destroy();
      } catch {}
      resolve(res);
    };

    const handleFailure = (reason: string) => {
      if (cfg.failClosed) {
        finish({
          scanned: false,
          clean: false,
          engine: 'clamd',
          threatName: 'CLAMAV_UNAVAILABLE',
          warning: reason,
        });
      } else {
        console.warn('[ClamAV] Scanner indisponible (mode tolérant):', reason);
        finish({
          scanned: false,
          clean: true,
          engine: 'skipped',
          warning: reason,
        });
      }
    };

    socket.setTimeout(cfg.timeoutMs);
    socket.on('timeout', () => handleFailure('Délai de réponse ClamAV dépassé.'));
    socket.on('error', (err) => handleFailure(err?.message || 'Connexion ClamAV impossible.'));

    socket.on('connect', () => {
      try {
        socket.write(Buffer.from('zINSTREAM\0', 'ascii'));
        const CHUNK_SIZE = 64 * 1024;
        for (let offset = 0; offset < buf.length; offset += CHUNK_SIZE) {
          const slice = buf.subarray(offset, Math.min(buf.length, offset + CHUNK_SIZE));
          const lenBuf = Buffer.alloc(4);
          lenBuf.writeUInt32BE(slice.length, 0);
          socket.write(lenBuf);
          socket.write(slice);
        }
        const zeroTerm = Buffer.alloc(4);
        zeroTerm.writeUInt32BE(0, 0);
        socket.write(zeroTerm);
      } catch (writeErr: any) {
        handleFailure(writeErr?.message || 'Erreur envoi flux ClamAV.');
      }
    });

    socket.on('data', (chunk) => responseChunks.push(chunk));
    socket.on('end', () => {
      const raw = Buffer.concat(responseChunks).toString('utf8').replace(/\0/g, '').trim();
      if (/^stream:\s*OK$/i.test(raw)) {
        finish({ scanned: true, clean: true, engine: 'clamd' });
        return;
      }
      const foundMatch = raw.match(/^stream:\s*(.+?)\s+FOUND$/i);
      if (foundMatch) {
        finish({
          scanned: true,
          clean: false,
          engine: 'clamd',
          threatName: foundMatch[1].trim(),
        });
        return;
      }
      handleFailure(`Réponse ClamAV inattendue: ${raw || 'vide'}`);
    });
  });
}

/**
 * Combined server-side upload check:
 * 1) Magic-byte, SVG/HTML polyglot & ZIP bomb validation (`inspectUploadedFileBuffer`)
 * 2) EICAR & optional ClamAV sidecar scan (`scanBufferWithClamAv`)
 * 3) Security event audit logging on blocked threats
 */
export async function scanAndInspectUploadedFile(params: {
  buffer: Buffer | Uint8Array;
  filename: string;
  declaredMime?: string;
  allowHtmlDownload?: boolean;
  actorUid?: string | null;
  actorEmail?: string | null;
  req?: express.Request | null;
}): Promise<{
  valid: boolean;
  detectedMime: string | null;
  scanResult: ClamAvScanResult;
  error?: string;
}> {
  const baseCheck = await inspectUploadedFileBuffer({
    buffer: params.buffer,
    filename: params.filename,
    declaredMime: params.declaredMime,
    allowHtmlDownload: params.allowHtmlDownload,
  });

  if (!baseCheck.valid) {
    return {
      valid: false,
      detectedMime: baseCheck.detectedMime,
      scanResult: { scanned: false, clean: false, engine: 'skipped' },
      error: baseCheck.error,
    };
  }

  const scanResult = await scanBufferWithClamAv(params.buffer);
  if (!scanResult.clean) {
    const threatLabel = scanResult.threatName || 'Menace détectée';
    void recordSecurityEvent({
      severity: 'critical',
      category: 'malware_upload_blocked',
      actorUid: params.actorUid || null,
      actorEmail: params.actorEmail || null,
      ipAddress: extractClientIp(params.req),
      deviceLabel: params.req
        ? describeUserAgent(String(params.req.headers['user-agent'] || ''))
        : null,
      summary: `Téléversement bloqué par l’analyse antivirus (${params.filename} • ${threatLabel}).`,
      details: {
        filename: params.filename,
        engine: scanResult.engine,
        threatName: threatLabel,
      },
    });

    return {
      valid: false,
      detectedMime: baseCheck.detectedMime,
      scanResult,
      error:
        threatLabel === 'CLAMAV_UNAVAILABLE'
          ? 'Analyse antivirus obligatoire temporairement indisponible. Réessayez dans un instant.'
          : `Fichier rejeté par l’analyse de sécurité (${threatLabel}).`,
    };
  }

  return {
    valid: true,
    detectedMime: baseCheck.detectedMime,
    scanResult,
  };
}

export async function getClamAvDiagnostics(probe = false): Promise<ClamAvDiagnostics> {
  const cfg = getClamAvConfig();
  const base: ClamAvDiagnostics = {
    configured: cfg.configured,
    target: cfg.target,
    failClosed: cfg.failClosed,
    maxScanBytes: cfg.maxScanBytes,
    timeoutMs: cfg.timeoutMs,
  };

  if (probe && cfg.configured) {
    const ping = await pingClamAv();
    base.reachable = ping.ok;
    base.pong = ping.response;
    base.error = ping.error;
  }

  return base;
}

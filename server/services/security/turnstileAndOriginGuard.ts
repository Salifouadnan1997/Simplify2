/**
 * Simplify — Cloudflare Origin Lock & Turnstile Adaptive Bot Verification
 *
 * Designed so:
 * - When CLOUDFLARE_ORIGIN_SECRET / CLOUDFLARE_TURNSTILE_SECRET_KEY are NOT set
 *   (local dev & AI Studio preview), legitimate users are never blocked.
 * - When configured in production behind Cloudflare, Origin Lock blocks direct bypasses
 *   to the origin server, and Turnstile strictly validates human tokens server-side
 *   against `https://challenges.cloudflare.com/turnstile/v0/siteverify`.
 */

import crypto from 'node:crypto';
import type express from 'express';

export interface TurnstilePublicConfig {
  enabled: boolean;
  enforceAll: boolean;
  siteKey: string;
}

export interface TurnstileVerifyResult {
  ok: boolean;
  mode: 'verified' | 'disabled' | 'rejected';
  errorCodes?: string[];
  message?: string;
}

function getConfiguredOriginSecret(): string {
  return String(process.env.CLOUDFLARE_ORIGIN_SECRET || '').trim();
}

function getTurnstileSecretKey(): string {
  return String(process.env.CLOUDFLARE_TURNSTILE_SECRET_KEY || '').trim();
}

export function getTurnstileSiteKey(): string {
  return String(
    process.env.VITE_TURNSTILE_SITE_KEY ||
      process.env.CLOUDFLARE_TURNSTILE_SITE_KEY ||
      ''
  ).trim();
}

export function getTurnstilePublicConfig(): TurnstilePublicConfig {
  const siteKey = getTurnstileSiteKey();
  const secretKey = getTurnstileSecretKey();
  const enabled = Boolean(siteKey && secretKey);
  const enforceAll =
    enabled &&
    String(process.env.TURNSTILE_ENFORCE_ALL || '').trim().toLowerCase() === 'true';
  return {
    enabled,
    enforceAll,
    siteKey: enabled ? siteKey : '',
  };
}

function timingSafeSecretEquals(expected: string, provided: string): boolean {
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(provided, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Verifies an optional shared secret header injected by Cloudflare Transform Rules.
 * Inactive unless `CLOUDFLARE_ORIGIN_SECRET` (>= 16 chars) is explicitly configured.
 */
export function createCloudflareOriginLockMiddleware(): express.RequestHandler {
  return (req, res, next) => {
    const expectedSecret = getConfiguredOriginSecret();
    if (expectedSecret.length < 16) {
      return next();
    }

    // Keep health checks and payment webhook signatures exempt
    if (
      req.path === '/api/health' ||
      req.path === '/health' ||
      req.path.startsWith('/api/payments/webhook')
    ) {
      return next();
    }

    const headerSecret = String(
      req.headers['x-cloudflare-origin-secret'] ||
        req.headers['x-origin-secret'] ||
        ''
    ).trim();

    if (!headerSecret || !timingSafeSecretEquals(expectedSecret, headerSecret)) {
      return res.status(403).json({
        success: false,
        ok: false,
        code: 'ORIGIN_LOCK_FORBIDDEN',
        error: 'Accès direct non autorisé.',
      });
    }

    return next();
  };
}

export async function verifyTurnstileToken(
  token: string | undefined | null,
  remoteIp?: string | null
): Promise<TurnstileVerifyResult> {
  const secretKey = getTurnstileSecretKey();
  if (!secretKey) {
    return { ok: true, mode: 'disabled' };
  }

  const cleanToken = String(token || '').trim();
  if (!cleanToken || cleanToken.length > 4096) {
    return {
      ok: false,
      mode: 'rejected',
      errorCodes: ['missing-input-response'],
      message: 'Vérification de sécurité requise. Veuillez valider le contrôle anti-robot.',
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6500);
  try {
    const body = new URLSearchParams();
    body.set('secret', secretKey);
    body.set('response', cleanToken);
    if (remoteIp && remoteIp !== 'unknown') {
      body.set('remoteip', remoteIp);
    }

    const resp = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!resp.ok) {
      return {
        ok: false,
        mode: 'rejected',
        errorCodes: [`http-${resp.status}`],
        message: 'Impossible de vérifier le contrôle de sécurité. Veuillez réessayer.',
      };
    }

    const data: any = await resp.json().catch(() => ({}));
    if (data?.success === true) {
      return { ok: true, mode: 'verified' };
    }

    const errorCodes = Array.isArray(data?.['error-codes']) ? data['error-codes'].map(String) : ['invalid-input-response'];
    return {
      ok: false,
      mode: 'rejected',
      errorCodes,
      message: 'Vérification anti-robot expirée ou invalide. Veuillez réessayer.',
    };
  } catch {
    clearTimeout(timer);
    return {
      ok: false,
      mode: 'rejected',
      errorCodes: ['verification-timeout'],
      message: 'Délai dépassé lors de la vérification anti-robot. Veuillez réessayer.',
    };
  }
}

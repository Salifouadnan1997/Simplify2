/**
 * Simplify — SSRF, DNS-Rebinding & Redirect Validation Guard
 *
 * Validates outbound HTTP(S) URLs before initiating network requests:
 * - Restricts schemes strictly to `http:` and `https:` (optionally HTTPS-only).
 * - Rejects embedded URL credentials (`user:pass@host`).
 * - Blocks loopback, private RFC1918, CGNAT (100.64.0.0/10), link-local / cloud metadata
 *   (169.254.0.0/16), multicast, reserved IPv4, IPv6 ULA/link-local, and IPv4-mapped IPv6.
 * - Resolves DNS A/AAAA records via `dns.lookup(..., { all: true, verbatim: true })`
 *   and ensures EVERY resolved IP address is public before connecting.
 * - Re-validates every redirect `Location` hop manually (`redirect: 'manual'`, max hops).
 */

import dns from 'node:dns/promises';
import net from 'node:net';

export interface OutboundUrlValidationOptions {
  requireHttps?: boolean;
  allowedHostSuffixes?: string[];
  dnsTimeoutMs?: number;
}

export interface SafeFetchOptions extends OutboundUrlValidationOptions {
  maxRedirects?: number;
  timeoutMs?: number;
}

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata',
  'metadata.google.internal',
  'metadata.aws.internal',
  'instance-data',
  '0.0.0.0',
  '::1',
  '::',
]);

function normalizeIpString(rawIp: string): string {
  const cleaned = String(rawIp || '').trim().toLowerCase();
  const zoneIdx = cleaned.indexOf('%');
  return zoneIdx >= 0 ? cleaned.slice(0, zoneIdx) : cleaned;
}

function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b, c] = parts;

  if (a === 0) return true; // 0.0.0.0/8 ("this host on this network")
  if (a === 10) return true; // 10.0.0.0/8 RFC1918
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT / Tailscale / carrier
  if (a === 127) return true; // 127.0.0.0/8 Loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 Link-local & Cloud Metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 RFC1918
  if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24 IETF protocol assignments
  if (a === 192 && b === 0 && c === 2) return true; // 192.0.2.0/24 TEST-NET-1
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 RFC1918
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 Benchmarking
  if (a === 198 && b === 51 && c === 100) return true; // 198.51.100.0/24 TEST-NET-2
  if (a === 203 && b === 0 && c === 113) return true; // 203.0.113.0/24 TEST-NET-3
  if (a >= 224) return true; // 224.0.0.0/4 Multicast & 240.0.0.0/4 Reserved/Broadcast
  return false;
}

function extractMappedIpv4FromIpv6(ip6: string): string | null {
  const lower = normalizeIpString(ip6);
  // Dotted form: ::ffff:127.0.0.1 or 0:0:0:0:0:ffff:127.0.0.1
  const dottedMatch = lower.match(/(?:^|:)ffff:(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/i);
  if (dottedMatch) {
    return dottedMatch[1];
  }
  // Hex form: ::ffff:7f00:0001
  const hexMatch = lower.match(/(?:^|:)ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i);
  if (hexMatch) {
    const hi = parseInt(hexMatch[1], 16);
    const lo = parseInt(hexMatch[2], 16);
    if (!Number.isNaN(hi) && !Number.isNaN(lo)) {
      return `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
    }
  }
  return null;
}

export function isPrivateOrReservedIp(rawIp: string): boolean {
  const ip = normalizeIpString(rawIp);
  if (!ip) return true;

  const ipType = net.isIP(ip);
  if (ipType === 4) {
    return isPrivateOrReservedIpv4(ip);
  }
  if (ipType === 6) {
    if (ip === '::' || ip === '::1' || ip === '0:0:0:0:0:0:0:1' || ip === '0:0:0:0:0:0:0:0') {
      return true;
    }
    const mappedV4 = extractMappedIpv4FromIpv6(ip);
    if (mappedV4) {
      return isPrivateOrReservedIpv4(mappedV4);
    }
    // Unique local (fc00::/7 -> fc.. or fd..), link-local (fe80::/10 -> fe8..feb), multicast (ff..)
    if (
      ip.startsWith('fc') ||
      ip.startsWith('fd') ||
      ip.startsWith('fe8') ||
      ip.startsWith('fe9') ||
      ip.startsWith('fea') ||
      ip.startsWith('feb') ||
      ip.startsWith('ff') ||
      ip.startsWith('64:ff9b:') ||
      ip.startsWith('2001:db8:') ||
      ip.startsWith('100::')
    ) {
      return true;
    }
    return false;
  }
  return true;
}

export function isBlockedHostnameSync(hostname: string): boolean {
  const raw = String(hostname || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!raw) return true;
  if (BLOCKED_HOSTNAMES.has(raw)) return true;
  if (
    raw.endsWith('.local') ||
    raw.endsWith('.internal') ||
    raw.endsWith('.localhost') ||
    raw.endsWith('.localdomain') ||
    raw.endsWith('.home.arpa')
  ) {
    return true;
  }
  const ipType = net.isIP(normalizeIpString(raw));
  if (ipType !== 0) {
    return isPrivateOrReservedIp(raw);
  }
  return false;
}

export async function assertSafeOutboundUrl(
  rawUrl: string,
  options: OutboundUrlValidationOptions = {}
): Promise<URL> {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed || trimmed.length > 4096) {
    throw new Error('OUTBOUND_URL_INVALID');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('OUTBOUND_URL_INVALID');
  }

  if (options.requireHttps) {
    if (parsed.protocol !== 'https:') {
      throw new Error('OUTBOUND_URL_HTTPS_REQUIRED');
    }
  } else if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('OUTBOUND_URL_PROTOCOL_BLOCKED');
  }

  if (parsed.username || parsed.password) {
    throw new Error('OUTBOUND_URL_CREDENTIALS_BLOCKED');
  }

  const hostname = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (isBlockedHostnameSync(hostname)) {
    throw new Error('OUTBOUND_URL_PRIVATE_HOST_BLOCKED');
  }

  if (Array.isArray(options.allowedHostSuffixes) && options.allowedHostSuffixes.length > 0) {
    const allowed = options.allowedHostSuffixes.some((suffix) => {
      const s = suffix.toLowerCase();
      return hostname === s || hostname.endsWith(`.${s}`);
    });
    if (!allowed) {
      throw new Error('OUTBOUND_URL_HOST_NOT_ALLOWED');
    }
  }

  // Literal IP already validated above via isBlockedHostnameSync
  if (net.isIP(normalizeIpString(hostname)) !== 0) {
    return parsed;
  }

  // DNS resolution check (protects against DNS rebinding to internal/metadata IPs)
  const dnsTimeoutMs = Math.max(1000, options.dnsTimeoutMs ?? 4000);
  let records: Array<{ address: string; family: number }>;
  try {
    records = await Promise.race([
      dns.lookup(hostname, { all: true, verbatim: true }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('OUTBOUND_DNS_TIMEOUT')), dnsTimeoutMs)
      ),
    ]);
  } catch (err: any) {
    if (err?.message === 'OUTBOUND_DNS_TIMEOUT') throw err;
    throw new Error('OUTBOUND_DNS_RESOLUTION_FAILED');
  }

  if (!Array.isArray(records) || records.length === 0) {
    throw new Error('OUTBOUND_DNS_NO_RECORDS');
  }

  for (const rec of records) {
    if (!rec?.address || isPrivateOrReservedIp(rec.address)) {
      throw new Error('OUTBOUND_URL_RESOLVED_PRIVATE_IP_BLOCKED');
    }
  }

  return parsed;
}

export async function safeFetchWithRedirectGuard(
  rawUrl: string,
  init: RequestInit = {},
  options: SafeFetchOptions = {}
): Promise<Response> {
  const maxRedirects = Math.max(0, Math.min(5, options.maxRedirects ?? 3));
  const timeoutMs = Math.max(1000, options.timeoutMs ?? 8000);

  let currentUrl = (await assertSafeOutboundUrl(rawUrl, options)).toString();
  let currentInit: RequestInit = { ...init, redirect: 'manual' };

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    let res: Response;
    try {
      res = await fetch(currentUrl, {
        ...currentInit,
        redirect: 'manual',
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location || hop === maxRedirects) {
        throw new Error('OUTBOUND_REDIRECT_LIMIT_EXCEEDED');
      }
      const nextUrl = new URL(location, currentUrl).toString();
      currentUrl = (await assertSafeOutboundUrl(nextUrl, options)).toString();

      // Convert POST -> GET on 301/302/303 per HTTP semantics; block cross-origin POST redirect bodies
      if (res.status === 301 || res.status === 302 || res.status === 303) {
        const nextHeaders = new Headers(currentInit.headers);
        nextHeaders.delete('authorization');
        nextHeaders.delete('cookie');
        currentInit = {
          ...currentInit,
          method: 'GET',
          body: undefined,
          headers: nextHeaders,
        };
      } else {
        throw new Error('OUTBOUND_METHOD_PRESERVING_REDIRECT_BLOCKED');
      }
      continue;
    }

    return res;
  }

  throw new Error('OUTBOUND_REDIRECT_LIMIT_EXCEEDED');
}

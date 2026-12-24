import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  getAllowedOrigins,
  isNativeCapacitorOrigin,
  isProduction,
  NATIVE_CAPACITOR_ORIGINS,
} from './env.js';
import { sha256, timingSafeEqualHex } from './crypto.js';

export function sendJson(res: VercelResponse, status: number, payload: unknown): void {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.status(status).json(payload);
}

export function getClientIp(req: VercelRequest): string {
  const vercelIp = req.headers['x-vercel-forwarded-for'];
  if (typeof vercelIp === 'string' && vercelIp.trim().length > 0) {
    return vercelIp.split(',')[0].trim().slice(0, 64);
  }
  const realIp = req.headers['x-real-ip'];
  if (typeof realIp === 'string' && realIp.trim().length > 0) {
    return realIp.split(',')[0].trim().slice(0, 64);
  }
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim().length > 0) {
    const parts = forwarded.split(',').map(p => p.trim()).filter(Boolean);
    if (parts.length > 0) {
      // Use the rightmost proxy-appended entry to avoid client-spoofed left entries
      return parts[parts.length - 1].slice(0, 64);
    }
  }
  if (Array.isArray(forwarded) && forwarded.length > 0) {
    const parts = forwarded[forwarded.length - 1].split(',').map(p => p.trim()).filter(Boolean);
    if (parts.length > 0) {
      return parts[parts.length - 1].slice(0, 64);
    }
  }
  return (req.socket?.remoteAddress || 'unknown').slice(0, 64);
}

export function getUserAgent(req: VercelRequest): string {
  const ua = req.headers['user-agent'];
  return typeof ua === 'string' ? ua.slice(0, 300) : 'unknown';
}

export function parseCookies(req: VercelRequest): Record<string, string> {
  const raw = req.headers.cookie;
  if (!raw) return {};
  const result: Record<string, string> = {};
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

export interface CookieOptions {
  httpOnly?: boolean;
  secure?: boolean;
  sameSite?: 'Lax' | 'Strict' | 'None';
  path?: string;
  maxAgeSeconds?: number;
}

export function serializeCookie(name: string, value: string, options: CookieOptions = {}): string {
  const parts = [`${name}=${encodeURIComponent(value)}`];
  parts.push(`Path=${options.path || '/'}`);
  if (options.maxAgeSeconds !== undefined) {
    const clamped = Math.max(0, Math.floor(options.maxAgeSeconds));
    parts.push(`Max-Age=${clamped}`);
    parts.push(
      `Expires=${
        clamped === 0
          ? 'Thu, 01 Jan 1970 00:00:00 GMT'
          : new Date(Date.now() + clamped * 1000).toUTCString()
      }`
    );
  }
  if (options.httpOnly !== false) {
    parts.push('HttpOnly');
  }
  if (options.secure ?? isProduction()) {
    parts.push('Secure');
  }
  parts.push(`SameSite=${options.sameSite || 'Lax'}`);
  return parts.join('; ');
}

export function appendSetCookie(res: VercelResponse, cookieString: string): void {
  const existing = res.getHeader('Set-Cookie');
  if (!existing) {
    res.setHeader('Set-Cookie', [cookieString]);
  } else if (Array.isArray(existing)) {
    res.setHeader('Set-Cookie', [...existing, cookieString]);
  } else {
    res.setHeader('Set-Cookie', [String(existing), cookieString]);
  }
}

/**
 * Strictly identifies a Capacitor native client sending both the custom header
 * and an allowlisted Capacitor WebView origin.
 */
export function isNativeAppClient(req: VercelRequest): boolean {
  const clientHeader = req.headers['x-muumoria-client'];
  const clientVal = Array.isArray(clientHeader) ? clientHeader[0] : clientHeader;
  const originHeader = req.headers.origin;
  const originVal = Array.isArray(originHeader) ? originHeader[0] : originHeader;
  if (clientVal !== 'capacitor-android' && clientVal !== 'capacitor-ios') {
    return false;
  }
  return isNativeCapacitorOrigin(originVal);
}

/**
 * Applies strict allowlist CORS headers for same-origin web and Capacitor native origins.
 * Returns true if the request was an OPTIONS preflight and has already been ended.
 */
export function applyCorsHeaders(req: VercelRequest, res: VercelResponse): boolean {
  const originHeader = req.headers.origin;
  const origin = Array.isArray(originHeader) ? originHeader[0] : originHeader;
  const allowed = new Set<string>([...getAllowedOrigins(), ...NATIVE_CAPACITOR_ORIGINS]);

  if (origin && allowed.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, X-CSRF-Token, X-Muumoria-Client'
    );
  }

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return true;
  }
  return false;
}

/**
 * Validates Origin/Referer against APP_BASE_URL and optionally validates double-submit CSRF token.
 * Native Capacitor clients using an allowlisted Capacitor origin + Bearer token are exempt from
 * cookie double-submit CSRF checks.
 */
export function verifyCsrfProtection(
  req: VercelRequest,
  expectedCsrfTokenHash?: string
): { ok: boolean; reason?: string } {
  if (isNativeAppClient(req)) {
    if (expectedCsrfTokenHash) {
      const authHeader = req.headers.authorization;
      const authVal = Array.isArray(authHeader) ? authHeader[0] : authHeader;
      if (typeof authVal === 'string' && authVal.startsWith('Bearer ')) {
        return { ok: true };
      }
      return { ok: false, reason: 'Missing native bearer token' };
    }
    return { ok: true };
  }

  const allowedOrigins = getAllowedOrigins();
  const origin = req.headers.origin;
  const referer = req.headers.referer;

  if (origin) {
    if (!allowedOrigins.includes(origin)) {
      return { ok: false, reason: 'Origin mismatch' };
    }
  } else if (referer) {
    try {
      if (!allowedOrigins.includes(new URL(referer).origin)) {
        return { ok: false, reason: 'Referer mismatch' };
      }
    } catch {
      return { ok: false, reason: 'Invalid referer' };
    }
  } else if (isProduction()) {
    return { ok: false, reason: 'Missing Origin/Referer' };
  }

  if (expectedCsrfTokenHash) {
    const headerToken = req.headers['x-csrf-token'];
    const tokenValue = Array.isArray(headerToken) ? headerToken[0] : headerToken;
    if (!tokenValue || !timingSafeEqualHex(sha256(tokenValue), expectedCsrfTokenHash)) {
      return { ok: false, reason: 'Invalid CSRF token' };
    }
  }

  return { ok: true };
}

/**
 * Prevents Open Redirect vulnerabilities: only permits relative internal paths starting with single `/`.
 */
export function sanitizeRedirectPath(raw: unknown): string {
  if (typeof raw !== 'string') return '/';
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.startsWith('/\\')) {
    return '/';
  }
  return trimmed;
}

export function parseJsonBody<T = Record<string, unknown>>(req: VercelRequest): T {
  if (!req.body) return {} as T;
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body) as T;
    } catch {
      return {} as T;
    }
  }
  return req.body as T;
}

import { describe, it, expect } from 'vitest';
import {
  hashPassword,
  verifyPassword,
  validatePasswordPolicy,
  generateSecureToken,
  sha256,
  hashIp,
  timingSafeEqualHex,
} from '../_lib/crypto.js';
import { sanitizeRedirectPath, serializeCookie, verifyCsrfProtection } from '../_lib/http.js';
import {
  COOKIE_MAX_AGE_SECONDS,
  IDLE_TIMEOUT_SECONDS,
  MAX_SESSION_AGE_SECONDS,
  refreshSessionCookiesIfNeeded,
  type AuthenticatedSession,
} from '../_lib/session.js';
import { checkInMemoryRateLimit } from '../_lib/rateLimit.js';

describe('Security Controls & Cryptographic Primitives (OWASP ASVS / NIST 800-63B)', () => {
  it('hashes passwords with Argon2id and never stores plaintext', async () => {
    const secret = 'mi finca segura ganado 2026';
    const hash = await hashPassword(secret);

    expect(hash).toMatch(/^\$argon2id\$/);
    expect(hash).not.toContain(secret);
    expect(await verifyPassword(hash, secret)).toBe(true);
    expect(await verifyPassword(hash, 'otra clave distinta 2026')).toBe(false);
  });

  it('enforces NIST SP 800-63B password policy (length >= 10, allows passphrases, rejects trivial)', () => {
    expect(validatePasswordPolicy('short123').valid).toBe(false);
    expect(validatePasswordPolicy('aaaaaaaaaaaa').valid).toBe(false);
    expect(validatePasswordPolicy('           ').valid).toBe(false);
    expect(validatePasswordPolicy('hacienda la pradera 2026').valid).toBe(true);
    expect(validatePasswordPolicy('correct horse battery staple').valid).toBe(true);
  });

  it('generates high-entropy tokens and stores irreversible SHA-256 hashes', () => {
    const tokenA = generateSecureToken(32);
    const tokenB = generateSecureToken(32);
    expect(tokenA).not.toBe(tokenB);
    expect(tokenA.length).toBeGreaterThanOrEqual(40);

    const hashA = sha256(tokenA);
    expect(hashA).toHaveLength(64);
    expect(hashA).not.toBe(tokenA);
    expect(timingSafeEqualHex(hashA, sha256(tokenA))).toBe(true);
    expect(timingSafeEqualHex(hashA, sha256(tokenB))).toBe(false);
  });

  it('hashes client IPs with server pepper for privacy minimization', () => {
    const h1 = hashIp('190.24.10.5', 'pepper-secret-1');
    const h2 = hashIp('190.24.10.5', 'pepper-secret-2');
    expect(h1).toHaveLength(64);
    expect(h1).not.toContain('190.24.10.5');
    expect(h1).not.toBe(h2);
  });

  it('prevents Open Redirect attacks via sanitizeRedirectPath', () => {
    expect(sanitizeRedirectPath('/dashboard')).toBe('/dashboard');
    expect(sanitizeRedirectPath('https://evil.example.com')).toBe('/');
    expect(sanitizeRedirectPath('//evil.example.com')).toBe('/');
    expect(sanitizeRedirectPath('/\\evil.example.com')).toBe('/');
    expect(sanitizeRedirectPath('javascript:alert(1)')).toBe('/');
  });

  it('enforces CSRF Origin and double-submit token validation', () => {
    process.env.APP_BASE_URL = 'https://app-ganadera.vercel.app';
    const csrfRaw = generateSecureToken(24);
    const csrfHash = sha256(csrfRaw);

    const validReq = {
      headers: {
        origin: 'https://app-ganadera.vercel.app',
        'x-csrf-token': csrfRaw,
      },
    } as any;
    expect(verifyCsrfProtection(validReq, csrfHash).ok).toBe(true);

    const crossOriginReq = {
      headers: {
        origin: 'https://attacker.com',
        'x-csrf-token': csrfRaw,
      },
    } as any;
    expect(verifyCsrfProtection(crossOriginReq, csrfHash).ok).toBe(false);

    const missingCsrfReq = {
      headers: {
        origin: 'https://app-ganadera.vercel.app',
      },
    } as any;
    expect(verifyCsrfProtection(missingCsrfReq, csrfHash).ok).toBe(false);
  });

  it('enforces sliding-window rate limiting and temporary lockout', () => {
    const key = 'login:test-ip:test-user';
    const baseTime = 1_700_000_000_000;

    for (let i = 0; i < 3; i++) {
      expect(checkInMemoryRateLimit(key, 3, 60, 300, baseTime + i * 1000).allowed).toBe(true);
    }

    const blocked = checkInMemoryRateLimit(key, 3, 60, 300, baseTime + 4000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBe(300);
  });

  it('uses maximum 400-day persistent cookie/session TTL with Max-Age and Expires', () => {
    const expected = 400 * 24 * 60 * 60;
    expect(COOKIE_MAX_AGE_SECONDS).toBe(expected);
    expect(IDLE_TIMEOUT_SECONDS).toBe(expected);
    expect(MAX_SESSION_AGE_SECONDS).toBe(expected);

    const persistentCookie = serializeCookie('ag_session', 'abc123', {
      httpOnly: true,
      secure: true,
      sameSite: 'Lax',
      maxAgeSeconds: expected,
    });
    expect(persistentCookie).toContain(`Max-Age=${expected}`);
    expect(persistentCookie).toContain('Expires=');
    expect(persistentCookie).toContain('HttpOnly');
    expect(persistentCookie).toContain('SameSite=Lax');

    const clearedCookie = serializeCookie('ag_session', '', { maxAgeSeconds: 0 });
    expect(clearedCookie).toContain('Max-Age=0');
    expect(clearedCookie).toContain('Expires=Thu, 01 Jan 1970 00:00:00 GMT');
  });

  it('re-stamps ag_session and ag_csrf cookies when stale or upgrading shorter sessions', () => {
    const rawSession = generateSecureToken(24);
    const rawCsrf = generateSecureToken(16);
    const nowMs = Date.UTC(2026, 11, 21, 18, 0, 0);

    const makeRes = () => {
      const headers = new Map<string, string | string[]>();
      return {
        getHeader: (k: string) => headers.get(k),
        setHeader: (k: string, v: string | string[]) => headers.set(k, v),
      } as any;
    };

    const makeReq = (cookieHeader: string) => ({ headers: { cookie: cookieHeader } }) as any;

    const baseSession: AuthenticatedSession = {
      sessionId: sha256(rawSession),
      userId: 'user-1',
      email: 'ganadero@muumoria.co',
      emailVerified: true,
      fullName: 'Don Pedro',
      avatarUrl: null,
      role: 'user',
      status: 'active',
      isDeviceAccount: false,
      deviceLabel: null,
      mfaEnabled: false,
      mfaVerified: false,
      csrfTokenHash: sha256(rawCsrf),
      createdAt: new Date(nowMs - 20 * 24 * 60 * 60 * 1000).toISOString(),
      lastSeenAt: new Date(nowMs - 10 * 60 * 1000).toISOString(),
      expiresAt: new Date(nowMs + 399 * 24 * 60 * 60 * 1000).toISOString(),
    };

    // Fresh session (<12h since lastSeen, >395d remaining) should not re-stamp
    const freshRes = makeRes();
    expect(
      refreshSessionCookiesIfNeeded(
        makeReq(`ag_session=${rawSession}; ag_csrf=${rawCsrf}`),
        freshRes,
        baseSession,
        nowMs
      )
    ).toBe(false);
    expect(freshRes.getHeader('Set-Cookie')).toBeUndefined();

    // Legacy 30-day session (<395d remaining) should upgrade both cookies to 400 days
    const upgradeRes = makeRes();
    expect(
      refreshSessionCookiesIfNeeded(
        makeReq(`ag_session=${rawSession}; ag_csrf=${rawCsrf}`),
        upgradeRes,
        { ...baseSession, expiresAt: new Date(nowMs + 20 * 24 * 60 * 60 * 1000).toISOString() },
        nowMs
      )
    ).toBe(true);
    const setCookies = upgradeRes.getHeader('Set-Cookie') as string[];
    expect(setCookies).toHaveLength(2);
    expect(setCookies[0]).toContain(`ag_session=${encodeURIComponent(rawSession)}`);
    expect(setCookies[0]).toContain(`Max-Age=${COOKIE_MAX_AGE_SECONDS}`);
    expect(setCookies[1]).toContain(`ag_csrf=${encodeURIComponent(rawCsrf)}`);
    expect(setCookies[1]).toContain(`Max-Age=${COOKIE_MAX_AGE_SECONDS}`);

    // Stale (>12h since lastSeen) with mismatched token must NOT re-stamp
    const mismatchRes = makeRes();
    expect(
      refreshSessionCookiesIfNeeded(
        makeReq(`ag_session=wrong_token; ag_csrf=${rawCsrf}`),
        mismatchRes,
        { ...baseSession, lastSeenAt: new Date(nowMs - 24 * 60 * 60 * 1000).toISOString() },
        nowMs
      )
    ).toBe(false);
    expect(mismatchRes.getHeader('Set-Cookie')).toBeUndefined();
  });
});

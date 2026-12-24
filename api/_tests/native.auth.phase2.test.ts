import { describe, expect, it } from 'vitest';
import { applyCorsHeaders, isNativeAppClient, verifyCsrfProtection } from '../_lib/http.js';
import { extractSessionToken } from '../_lib/session.js';
import { generateSecureToken, sha256 } from '../_lib/crypto.js';

function makeMockRes() {
  const headers = new Map<string, string | string[]>();
  let statusCode = 200;
  let ended = false;
  return {
    getHeader: (k: string) => headers.get(k),
    setHeader: (k: string, v: string | string[]) => {
      headers.set(k, v);
    },
    status: (code: number) => {
      statusCode = code;
      return {
        end: () => {
          ended = true;
        },
      };
    },
    get _status() {
      return statusCode;
    },
    get _ended() {
      return ended;
    },
  } as any;
}

describe('Android Capacitor Auth & CORS (Phase 2)', () => {
  it('only accepts Capacitor native client header from allowlisted Capacitor origins', () => {
    expect(
      isNativeAppClient({
        headers: {
          origin: 'https://localhost',
          'x-muumoria-client': 'capacitor-android',
        },
      } as any)
    ).toBe(true);

    expect(
      isNativeAppClient({
        headers: {
          origin: 'https://evil.example.com',
          'x-muumoria-client': 'capacitor-android',
        },
      } as any)
    ).toBe(false);

    expect(
      isNativeAppClient({
        headers: {
          origin: 'https://localhost',
        },
      } as any)
    ).toBe(false);
  });

  it('applies strict CORS headers and ends OPTIONS preflight cleanly', () => {
    process.env.APP_BASE_URL = 'https://muumoria.vercel.app';

    const okRes = makeMockRes();
    const handled = applyCorsHeaders(
      {
        method: 'OPTIONS',
        headers: { origin: 'https://localhost' },
      } as any,
      okRes
    );
    expect(handled).toBe(true);
    expect(okRes._status).toBe(204);
    expect(okRes._ended).toBe(true);
    expect(okRes.getHeader('Access-Control-Allow-Origin')).toBe('https://localhost');
    expect(okRes.getHeader('Access-Control-Allow-Credentials')).toBe('true');

    const evilRes = makeMockRes();
    const evilHandled = applyCorsHeaders(
      {
        method: 'GET',
        headers: { origin: 'https://attacker.example.com' },
      } as any,
      evilRes
    );
    expect(evilHandled).toBe(false);
    expect(evilRes.getHeader('Access-Control-Allow-Origin')).toBeUndefined();
  });

  it('allows native Capacitor Bearer requests without cookie CSRF while keeping web CSRF strict', () => {
    const csrfHash = sha256(generateSecureToken(16));
    const token = generateSecureToken(24);

    expect(
      verifyCsrfProtection(
        {
          headers: {
            origin: 'https://localhost',
            'x-muumoria-client': 'capacitor-android',
            authorization: `Bearer ${token}`,
          },
        } as any,
        csrfHash
      ).ok
    ).toBe(true);

    expect(
      verifyCsrfProtection(
        {
          headers: {
            origin: 'https://localhost',
            'x-muumoria-client': 'capacitor-android',
          },
        } as any,
        csrfHash
      ).ok
    ).toBe(false);
  });

  it('extracts Bearer token before cookie session token', () => {
    const bearer = generateSecureToken(24);
    const cookieToken = generateSecureToken(24);

    expect(
      extractSessionToken({
        headers: {
          authorization: `Bearer ${bearer}`,
          cookie: `ag_session=${cookieToken}`,
        },
      } as any)
    ).toEqual({ token: bearer, source: 'bearer' });

    expect(
      extractSessionToken({
        headers: {
          cookie: `ag_session=${cookieToken}`,
        },
      } as any)
    ).toEqual({ token: cookieToken, source: 'cookie' });
  });
});

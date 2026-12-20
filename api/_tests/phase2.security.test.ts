import { describe, expect, it } from 'vitest';
import { isVerifiedSuperAdmin, SUPER_ADMIN_EMAIL } from '../_lib/env.js';
import { generateSecureToken, sha256 } from '../_lib/crypto.js';
import { verifyCsrfProtection } from '../_lib/http.js';
import { mergeMasterPayload } from '../_lib/rbac.js';
import { checkInMemoryRateLimit } from '../_lib/rateLimit.js';

describe('Phase 2 Security Regressions (API / RBAC / Admin)', () => {
  it('blocks superadmin access when email is not verified (SEC-01 / SEC-08)', () => {
    expect(isVerifiedSuperAdmin(SUPER_ADMIN_EMAIL, false)).toBe(false);
    expect(isVerifiedSuperAdmin(SUPER_ADMIN_EMAIL, true)).toBe(true);
    expect(isVerifiedSuperAdmin('otro@usuario.com', true)).toBe(false);
    expect(isVerifiedSuperAdmin(null, true)).toBe(false);
  });

  it('requires matching X-CSRF-Token hash for state-changing admin and join-code requests (SEC-03 / SEC-08)', () => {
    process.env.APP_BASE_URL = 'https://muumoria.vercel.app';
    const token = generateSecureToken(24);
    const tokenHash = sha256(token);

    expect(
      verifyCsrfProtection(
        { headers: { origin: 'https://muumoria.vercel.app' } } as any,
        tokenHash
      ).ok
    ).toBe(false);

    expect(
      verifyCsrfProtection(
        { headers: { origin: 'https://muumoria.vercel.app', 'x-csrf-token': 'bad' } } as any,
        tokenHash
      ).ok
    ).toBe(false);

    expect(
      verifyCsrfProtection(
        { headers: { origin: 'https://muumoria.vercel.app', 'x-csrf-token': token } } as any,
        tokenHash
      ).ok
    ).toBe(true);
  });

  it('prevents non-manager roles from forcing resolution on critical animal fields (SEC-07)', () => {
    const res = mergeMasterPayload({
      entityType: 'animal',
      entityId: 'anm-99',
      existingPayload: { id: 'anm-99', status: 'active', earTagCode: 'V-10', updatedAt: 1000 },
      existingClocks: { status: '000000000001000:0001:devA' },
      existingVersion: 3,
      incomingPayload: { id: 'anm-99', status: 'sold', earTagCode: 'V-10', updatedAt: 2000 },
      incomingClocks: { status: '000000000002000:0001:devB' },
      baseVersion: 2,
      forceResolution: true,
      canResolveCritical: false,
    });
    expect(res.conflicts).toHaveLength(1);
    expect(res.mergedPayload.status).toBe('active');
  });

  it('enforces per-user rate limit windows cleanly (SEC-06 / SEC-08)', () => {
    const key = 'admin_action:test-sec-p2';
    const base = 1_750_000_000_000;
    expect(checkInMemoryRateLimit(key, 2, 60, 120, base).allowed).toBe(true);
    expect(checkInMemoryRateLimit(key, 2, 60, 120, base + 100).allowed).toBe(true);
    const blocked = checkInMemoryRateLimit(key, 2, 60, 120, base + 200);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBe(120);
  });
});

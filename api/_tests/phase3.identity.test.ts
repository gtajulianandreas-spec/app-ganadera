import { afterEach, describe, expect, it } from 'vitest';
import * as OTPAuth from 'otpauth';
import { getAdminEmails, isVerifiedSuperAdmin } from '../_lib/env.js';
import { getClientIp } from '../_lib/http.js';
import {
  decryptMfaSecret,
  encryptMfaSecret,
  generateMfaSetup,
  generateRecoveryCodes,
  normalizeRecoveryCode,
  verifyTotpCode,
} from '../_lib/mfa.js';

describe('Phase 3 Identity, Admin Env, IP & MFA (RFC 6238)', () => {
  const originalAdmins = process.env.ADMIN_EMAILS;
  const originalMfaKey = process.env.MFA_ENCRYPTION_KEY;

  afterEach(() => {
    if (originalAdmins === undefined) delete process.env.ADMIN_EMAILS;
    else process.env.ADMIN_EMAILS = originalAdmins;
    if (originalMfaKey === undefined) delete process.env.MFA_ENCRYPTION_KEY;
    else process.env.MFA_ENCRYPTION_KEY = originalMfaKey;
  });

  it('reads comma-separated ADMIN_EMAILS and requires emailVerified', () => {
    process.env.ADMIN_EMAILS = ' Ops@Muumoria.co , seguridad@muumoria.co ';
    expect(getAdminEmails()).toEqual(['ops@muumoria.co', 'seguridad@muumoria.co']);
    expect(isVerifiedSuperAdmin('ops@muumoria.co', false)).toBe(false);
    expect(isVerifiedSuperAdmin('ops@muumoria.co', true)).toBe(true);
    expect(isVerifiedSuperAdmin('otro@muumoria.co', true)).toBe(false);
  });

  it('uses x-vercel-forwarded-for, x-real-ip, and rightmost x-forwarded-for entry (SEC-19)', () => {
    expect(
      getClientIp({
        headers: {
          'x-vercel-forwarded-for': '203.0.113.10, 10.0.0.1',
          'x-forwarded-for': '1.2.3.4, 198.51.100.7',
        },
      } as any)
    ).toBe('203.0.113.10');

    expect(
      getClientIp({
        headers: { 'x-real-ip': '198.51.100.25' },
      } as any)
    ).toBe('198.51.100.25');

    expect(
      getClientIp({
        headers: { 'x-forwarded-for': 'spoofed.ip, 190.24.10.99' },
      } as any)
    ).toBe('190.24.10.99');
  });

  it('encrypts/decrypts TOTP secrets with AES-256-GCM and rejects tampering (SEC-16)', () => {
    process.env.MFA_ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
    const { secretBase32, otpauthUri } = generateMfaSetup('ganadero@muumoria.co');
    expect(otpauthUri).toContain('otpauth://totp/MUUMORIA');

    const ciphertext = encryptMfaSecret(secretBase32);
    expect(ciphertext).not.toContain(secretBase32);
    expect(decryptMfaSecret(ciphertext)).toBe(secretBase32);

    const tampered = `${ciphertext.slice(0, -2)}AA`;
    expect(() => decryptMfaSecret(tampered)).toThrow();
  });

  it('validates real RFC 6238 TOTP codes and rejects wrong codes', () => {
    const { secretBase32 } = generateMfaSetup('admin@muumoria.co');
    const totp = new OTPAuth.TOTP({
      issuer: 'MUUMORIA',
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
      secret: OTPAuth.Secret.fromBase32(secretBase32),
    });
    const currentCode = totp.generate();
    expect(verifyTotpCode(secretBase32, currentCode)).toBe(true);
    expect(verifyTotpCode(secretBase32, '000000' === currentCode ? '999999' : '000000')).toBe(false);
    expect(verifyTotpCode(secretBase32, 'abc')).toBe(false);
  });

  it('generates 8 unique formatted recovery codes and normalizes them', () => {
    const codes = generateRecoveryCodes(8);
    expect(codes).toHaveLength(8);
    expect(new Set(codes).size).toBe(8);
    for (const c of codes) {
      expect(c).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
      expect(normalizeRecoveryCode(c.toLowerCase())).toHaveLength(8);
    }
  });
});

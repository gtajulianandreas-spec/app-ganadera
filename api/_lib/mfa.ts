import crypto from 'node:crypto';
import * as OTPAuth from 'otpauth';
import { getMfaEncryptionKey } from './env.js';

const MFA_ISSUER = 'MUUMORIA';
const CIPHER_ALGO = 'aes-256-gcm';

export function encryptMfaSecret(secretBase32: string): string {
  const key = getMfaEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(CIPHER_ALGO, key, iv);
  const encrypted = Buffer.concat([cipher.update(secretBase32, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${authTag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

export function decryptMfaSecret(ciphertext: string): string {
  const parts = ciphertext.split('.');
  if (parts.length !== 3) {
    throw new Error('Formato de secreto MFA cifrado inválido.');
  }
  const [ivB64, tagB64, dataB64] = parts;
  const key = getMfaEncryptionKey();
  const decipher = crypto.createDecipheriv(CIPHER_ALGO, key, Buffer.from(ivB64, 'base64url'));
  decipher.setAuthTag(Buffer.from(tagB64, 'base64url'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataB64, 'base64url')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}

export function generateMfaSetup(accountLabel: string): {
  secretBase32: string;
  otpauthUri: string;
} {
  const secret = new OTPAuth.Secret({ size: 20 });
  const totp = new OTPAuth.TOTP({
    issuer: MFA_ISSUER,
    label: accountLabel || 'usuario',
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    secret,
  });
  return {
    secretBase32: secret.base32,
    otpauthUri: totp.toString(),
  };
}

export function verifyTotpCode(secretBase32: string, candidateCode: string): boolean {
  const normalized = (candidateCode || '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(normalized)) return false;
  try {
    const totp = new OTPAuth.TOTP({
      issuer: MFA_ISSUER,
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
      secret: OTPAuth.Secret.fromBase32(secretBase32),
    });
    const delta = totp.validate({ token: normalized, window: 1 });
    return delta !== null;
  } catch {
    return false;
  }
}

export function generateRecoveryCodes(count: number = 8): string[] {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const codes = new Set<string>();
  while (codes.size < count) {
    const bytes = crypto.randomBytes(8);
    let left = '';
    let right = '';
    for (let i = 0; i < 4; i++) {
      left += alphabet[bytes[i] % alphabet.length];
      right += alphabet[bytes[i + 4] % alphabet.length];
    }
    codes.add(`${left}-${right}`);
  }
  return Array.from(codes);
}

export function normalizeRecoveryCode(raw: string): string {
  return (raw || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
}

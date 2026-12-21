import { afterEach, describe, expect, it } from 'vitest';
import { getSmtpConfig } from '../_lib/env.js';
import {
  buildActionEmailHtml,
  getEmailProviderName,
  isEmailProviderConfigured,
} from '../_lib/email.js';

describe('Transactional Email Multi-Provider (Resend + SMTP) & Verification HTML', () => {
  const keys = [
    'RESEND_API_KEY',
    'SMTP_HOST',
    'SMTP_PORT',
    'SMTP_SECURE',
    'SMTP_USER',
    'SMTP_PASS',
    'EMAIL_FROM',
  ] as const;

  const saved: Record<string, string | undefined> = {};
  for (const k of keys) saved[k] = process.env[k];

  afterEach(() => {
    for (const k of keys) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  });

  function clearEmailEnv() {
    for (const k of keys) delete process.env[k];
  }

  it('resolves provider priority as resend > smtp > none', () => {
    clearEmailEnv();
    expect(getEmailProviderName()).toBe('none');
    expect(isEmailProviderConfigured()).toBe(false);

    process.env.SMTP_HOST = 'smtp.gmail.com';
    process.env.SMTP_USER = 'muumoria@gmail.com';
    process.env.SMTP_PASS = 'abcd efgh ijkl mnop';
    expect(getEmailProviderName()).toBe('smtp');
    expect(isEmailProviderConfigured()).toBe(true);

    process.env.RESEND_API_KEY = 're_test_priority';
    expect(getEmailProviderName()).toBe('resend');
    expect(isEmailProviderConfigured()).toBe(true);
  });

  it('computes SMTP defaults safely for ports 465 and 587', () => {
    clearEmailEnv();
    expect(getSmtpConfig()).toBeNull();

    process.env.SMTP_HOST = 'smtp.gmail.com';
    process.env.SMTP_USER = 'muumoria@gmail.com';
    process.env.SMTP_PASS = 'app-pass-placeholder';

    const defaultCfg = getSmtpConfig();
    expect(defaultCfg).toEqual({
      host: 'smtp.gmail.com',
      port: 465,
      secure: true,
      user: 'muumoria@gmail.com',
      pass: 'app-pass-placeholder',
      from: 'MUUMORIA <muumoria@gmail.com>',
    });

    process.env.SMTP_PORT = '587';
    process.env.EMAIL_FROM = 'Soporte <soporte@muumoria.co>';
    const tlsCfg = getSmtpConfig();
    expect(tlsCfg?.port).toBe(587);
    expect(tlsCfg?.secure).toBe(false);
    expect(tlsCfg?.from).toBe('Soporte <soporte@muumoria.co>');
  });

  it('escapes HTML/XSS payloads in branded action emails and preserves verification URL', () => {
    const html = buildActionEmailHtml({
      greeting: 'Hola <script>alert(1)</script>',
      intro: 'Confirma tu cuenta "ahora"',
      buttonLabel: 'Confirmar correo',
      buttonUrl: 'https://muumoria.vercel.app/#verify_token=abc123',
      footerNote: 'Expira en 24 horas.',
    });

    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('https://muumoria.vercel.app/#verify_token=abc123');
    expect(html).toContain('Confirmar correo');
  });
});

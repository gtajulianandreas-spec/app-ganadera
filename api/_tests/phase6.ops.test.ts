import { describe, expect, it } from 'vitest';
import { sanitizeLogValue } from '../_lib/logger.js';

describe('Phase 6 Structured Logger PII & Secret Redaction (SEC-21)', () => {
  it('redacts sensitive object keys recursively and scrubs inline emails', () => {
    const cleaned = sanitizeLogValue({
      userId: 'u-123',
      password: 'super-secret-password',
      apiKey: 'AIzaSyFakeKeyValue',
      authorization: 'Bearer secret-token',
      cookie: 'ag_session=abc',
      mfaSecret: 'JBSWY3DPEHPK3PXP',
      email: 'ganadero@finca.co',
      nested: {
        authToken: 'tok_xyz',
        note: 'Contactar a admin@muumoria.co para revisar',
      },
    }) as Record<string, any>;

    expect(cleaned.userId).toBe('u-123');
    expect(cleaned.password).toBe('[REDACTED]');
    expect(cleaned.apiKey).toBe('[REDACTED]');
    expect(cleaned.authorization).toBe('[REDACTED]');
    expect(cleaned.cookie).toBe('[REDACTED]');
    expect(cleaned.mfaSecret).toBe('[REDACTED]');
    expect(cleaned.email).toBe('[REDACTED]');
    expect(cleaned.nested.authToken).toBe('[REDACTED]');
    expect(cleaned.nested.note).toBe('Contactar a [email_redacted] para revisar');
  });

  it('serializes Error instances safely without leaking stack traces or emails', () => {
    const err = new Error('Failure for user owner@example.com');
    const cleaned = sanitizeLogValue(err) as Record<string, unknown>;
    expect(cleaned).toEqual({
      name: 'Error',
      message: 'Failure for user [email_redacted]',
    });
    expect(cleaned.stack).toBeUndefined();
  });
});

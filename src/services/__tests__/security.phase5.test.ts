import { describe, expect, it } from 'vitest';
import { buildPrintableReportHtml } from '../reportExportService';
import { stripPrototypePollution, validateBackupPayload } from '../../db/backup';
import {
  evaluateLicenseState,
  saveSignedEntitlementSnapshot,
  verifyLeaseTokenConsistency,
  type EffectiveEntitlementDTO,
} from '../billingService';

function fakeJwt(payload: Record<string, unknown>): string {
  const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).replace(/=+$/, '');
  const body = btoa(JSON.stringify(payload)).replace(/=+$/, '');
  return `${header}.${body}.sig`;
}

describe('Phase 5 Application Hardening Tests', () => {
  it('builds printable report HTML without inline scripts and escapes XSS (SEC-10)', () => {
    const html = buildPrintableReportHtml({
      title: 'Reporte <script>alert(1)</script>',
      farmName: 'Finca "La Vega"',
      columns: ['Chapeta'],
      rows: [['<img src=x onerror=alert(1)>']],
    });

    expect(html.toLowerCase()).not.toContain('<script');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).toContain('print-hint');
  });

  it('strips prototype-pollution keys and validates backup payloads with Zod (SEC-18)', () => {
    const raw = JSON.parse(
      '{"metadata":{"app":"MUUMORIA"},"tables":{"animals":[{"id":"a1","earTagCode":"V-1","__proto__":{"polluted":true},"constructor":{"bad":1}}]}}'
    );
    const cleaned = stripPrototypePollution(raw);
    expect(Object.prototype.hasOwnProperty.call(cleaned.tables.animals[0], '__proto__')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(cleaned.tables.animals[0], 'constructor')).toBe(false);

    expect(validateBackupPayload(raw).success).toBe(true);
    expect(validateBackupPayload({ metadata: { app: 'OTHER' }, tables: {} }).success).toBe(false);
    expect(
      validateBackupPayload({
        metadata: { app: 'MUUMORIA' },
        tables: { animals: [{ earTagCode: 'missing-id' }] },
      }).success
    ).toBe(false);
  });

  it('detects tampered or expired offline license lease snapshots (SEC-18)', () => {
    const nowMs = Date.now();
    const futureExp = Math.floor((nowMs + 86400_000) / 1000);
    const pastExp = Math.floor((nowMs - 86400_000) / 1000);

    const ent: EffectiveEntitlementDTO = {
      userId: 'u-1',
      farmId: 'f-1',
      planId: 'pro_monthly',
      provider: 'wompi',
      status: 'active',
      currency: 'COP',
      isLifetime: false,
      promoActive: false,
      promoEndsAt: null,
      enforceReadOnly: true,
      writeAllowed: true,
      isReadOnly: false,
      inheritedFromOwner: false,
      farmOwnerName: null,
      aiMonthlyLimit: 60,
      aiQueriesUsed: 0,
      aiRemaining: 60,
      aiQuotaResetAt: new Date(nowMs + 86400_000).toISOString(),
      currentPeriodEnd: null,
      offlineGraceDays: 7,
      graceEndsAt: new Date(nowMs + 7 * 86400_000).toISOString(),
      issuedAt: new Date(nowMs).toISOString(),
    };

    const validToken = fakeJwt({
      sub: 'u-1',
      iss: 'muumoria',
      exp: futureExp,
      writeAllowed: true,
      promoActive: false,
      enforceReadOnly: true,
    });
    expect(verifyLeaseTokenConsistency(validToken, 'u-1', ent, nowMs)).toBe(true);

    const tamperedToken = fakeJwt({
      sub: 'u-1',
      iss: 'muumoria',
      exp: futureExp,
      writeAllowed: false,
      promoActive: false,
      enforceReadOnly: true,
    });
    expect(verifyLeaseTokenConsistency(tamperedToken, 'u-1', ent, nowMs)).toBe(false);

    const expiredToken = fakeJwt({
      sub: 'u-1',
      iss: 'muumoria',
      exp: pastExp,
      writeAllowed: true,
      promoActive: false,
      enforceReadOnly: true,
    });
    expect(verifyLeaseTokenConsistency(expiredToken, 'u-1', ent, nowMs)).toBe(false);

    saveSignedEntitlementSnapshot('u-1', ent, tamperedToken);
    const evaluated = evaluateLicenseState('u-1', null, false);
    expect(evaluated.isReadOnly).toBe(true);
    expect(evaluated.clockTampered).toBe(true);
  });
});

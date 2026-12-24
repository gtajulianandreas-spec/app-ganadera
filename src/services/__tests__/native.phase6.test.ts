import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const readRepoFile = (relPath: string) =>
  readFileSync(resolve(process.cwd(), relPath), 'utf8');

describe('Android Phase 6 — Google Play submission pack & asset integrity', () => {
  it('keeps Google Play product SKUs consistent across backend and frontend', () => {
    const skus = ['muumoria_pro_monthly', 'muumoria_pro_annual', 'muumoria_pro_lifetime'];
    const files = [
      'api/_lib/billing.ts',
      'api/_lib/revenuecat.ts',
      'src/services/billingService.ts',
      'src/services/nativeBilling.ts',
    ];
    for (const file of files) {
      const content = readRepoFile(file);
      for (const sku of skus) {
        expect(content, `${sku} missing in ${file}`).toContain(sku);
      }
    }
  });

  it('includes required store assets and submission pack documentation', () => {
    expect(existsSync(resolve(process.cwd(), 'public/brand/icons/app-icon-forest-512.png'))).toBe(true);
    expect(existsSync(resolve(process.cwd(), 'docs/android/store-assets/feature-graphic.svg'))).toBe(true);

    const pack = readRepoFile('docs/android/GOOGLE_PLAY_SUBMISSION_PACK.md');
    expect(pack).toContain('Data Safety');
    expect(pack).toContain('App Access');
    expect(pack).toContain('https://muumoria.vercel.app/privacidad');
    expect(pack).toContain('https://muumoria.vercel.app/eliminar-cuenta');
    expect(pack).toContain('muumoria_pro_monthly');
    expect(pack).toContain('muumoria_pro_annual');
    expect(pack).toContain('muumoria_pro_lifetime');
  });

  it('keeps store title <= 30 characters and short description <= 80 characters', () => {
    const title = 'MUUMORIA: Control Ganadero';
    const shortDesc = 'Gestión de ganado, ordeño, sanidad y finanzas en potrero, 100% offline.';
    expect(title.length).toBeLessThanOrEqual(30);
    expect(shortDesc.length).toBeLessThanOrEqual(80);
  });
});

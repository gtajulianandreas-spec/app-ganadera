import { describe, expect, it } from 'vitest';
import { ReadOnlyLicenseError } from '../billingService';
import { formatSaveError } from '../../utils/saveError';

describe('formatSaveError helper', () => {
  it('returns clear read-only message for ReadOnlyLicenseError', () => {
    const msg = formatSaveError(new ReadOnlyLicenseError(), 'Error genérico.');
    expect(msg).toContain('modo solo lectura');
    expect(msg).toContain('licencia');
  });

  it('returns fallback message for generic errors', () => {
    expect(formatSaveError(new Error('DB error'), 'No se pudo guardar.')).toBe('No se pudo guardar.');
    expect(formatSaveError('unknown', 'Fallback msg')).toBe('Fallback msg');
  });
});

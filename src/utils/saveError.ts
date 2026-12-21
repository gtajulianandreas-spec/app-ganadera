import { ReadOnlyLicenseError } from '../services/billingService';

export function formatSaveError(err: unknown, fallback: string): string {
  if (
    err instanceof ReadOnlyLicenseError ||
    (err instanceof Error && err.name === 'ReadOnlyLicenseError')
  ) {
    return 'Tu cuenta está en modo solo lectura. Conéctate a internet para verificar tu licencia y volver a guardar cambios.';
  }
  return fallback;
}

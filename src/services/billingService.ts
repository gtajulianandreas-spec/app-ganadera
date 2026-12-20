export type CurrencyCode = 'COP' | 'USD';
export type BillingCycle = 'monthly' | 'annual' | 'lifetime';

export interface BillingPlanDTO {
  planId: string;
  billingCycle: BillingCycle;
  name: string;
  description: string;
  priceCop: number;
  priceUsdCents: number;
  aiMonthlyLimit: number;
  maxFarms: number;
  maxInvitedMembers: number;
  appleProductId: string | null;
  googleProductId: string | null;
  features: string[];
  active: boolean;
  sortOrder: number;
}

export interface BillingConfigDTO {
  promoActive: boolean;
  promoEndsAt: string | null;
  enforceReadOnly: boolean;
  offlineGraceDays: number;
}

export interface BillingCatalogResponse {
  ok: boolean;
  countryCode?: string | null;
  recommendedCurrency?: CurrencyCode | null;
  gateway?: {
    primaryWebProvider: string;
    supportedCurrencies: CurrencyCode[];
    supportedRailsCop: string[];
  };
  config: BillingConfigDTO;
  plans: BillingPlanDTO[];
}

export interface EffectiveEntitlementDTO {
  userId: string;
  farmId: string | null;
  planId: string | null;
  provider: 'promo' | 'wompi' | 'apple_iap' | 'google_play' | 'manual';
  status: 'trialing' | 'active' | 'past_due' | 'grace_period' | 'canceled' | 'expired' | 'revoked';
  currency: CurrencyCode;
  isLifetime: boolean;
  promoActive: boolean;
  promoEndsAt: string | null;
  enforceReadOnly: boolean;
  writeAllowed: boolean;
  isReadOnly: boolean;
  inheritedFromOwner: boolean;
  farmOwnerName: string | null;
  aiMonthlyLimit: number;
  aiQueriesUsed: number;
  aiRemaining: number;
  aiQuotaResetAt: string;
  currentPeriodEnd: string | null;
  offlineGraceDays: number;
  graceEndsAt: string;
  issuedAt: string;
}

export type OfflineLicenseState =
  | 'online_verified'
  | 'offline_grace'
  | 'grace_warning'
  | 'read_only_fallback';

export interface EvaluatedLicense {
  entitlement: EffectiveEntitlementDTO | null;
  offlineState: OfflineLicenseState;
  daysRemainingOffline: number;
  isReadOnly: boolean;
  clockTampered: boolean;
}

export const FALLBACK_CATALOG: BillingCatalogResponse = {
  ok: true,
  gateway: {
    primaryWebProvider: 'wompi',
    supportedCurrencies: ['COP', 'USD'],
    supportedRailsCop: ['PSE', 'Nequi', 'Bancolombia', 'Tarjeta'],
  },
  config: {
    promoActive: true,
    promoEndsAt: null,
    enforceReadOnly: false,
    offlineGraceDays: 7,
  },
  plans: [
    {
      planId: 'pro_monthly',
      billingCycle: 'monthly',
      name: 'Plan Mensual Ganadero',
      description: 'Control completo de tu hato en la nube y offline, ideal para iniciar sin compromisos largos.',
      priceCop: 15000,
      priceUsdCents: 350,
      aiMonthlyLimit: 60,
      maxFarms: 3,
      maxInvitedMembers: 5,
      appleProductId: 'com.muumoria.app.pro.monthly',
      googleProductId: 'muumoria_pro_monthly',
      features: [
        'Sincronización multi-dispositivo en la nube',
        'Gracia offline de 7 días en potrero',
        'Hasta 3 fincas y 5 colaboradores invitados',
        '60 consultas/mes al Asistente IA Ganadero',
        'Respaldos Excel y exportación ilimitada',
      ],
      active: true,
      sortOrder: 1,
    },
    {
      planId: 'pro_annual',
      billingCycle: 'annual',
      name: 'Plan Anual Hacienda',
      description: 'Ahorra ~29% frente al pago mensual con mayor capacidad para tu equipo técnico.',
      priceCop: 129000,
      priceUsdCents: 3000,
      aiMonthlyLimit: 90,
      maxFarms: 10,
      maxInvitedMembers: 15,
      appleProductId: 'com.muumoria.app.pro.annual',
      googleProductId: 'muumoria_pro_annual',
      features: [
        'Todo lo del Plan Mensual con 30% de ahorro',
        'Hasta 10 fincas y 15 colaboradores (veterinario/mayordomo)',
        '90 consultas/mes al Asistente IA Ganadero',
        'Soporte prioritario y conciliación avanzada',
        'Respaldos automáticos e historial completo',
      ],
      active: true,
      sortOrder: 2,
    },
    {
      planId: 'pro_lifetime',
      billingCycle: 'lifetime',
      name: 'Plan Fundador Lifetime',
      description: 'Pago único para asegurar acceso permanente a las funciones actuales de MUUMORIA.',
      priceCop: 389000,
      priceUsdCents: 9000,
      aiMonthlyLimit: 60,
      maxFarms: 10,
      maxInvitedMembers: 20,
      appleProductId: 'com.muumoria.app.pro.lifetime',
      googleProductId: 'muumoria_pro_lifetime',
      features: [
        'Pago único sin renovaciones recurrentes',
        'Acceso permanente a módulos ganaderos y sincronización',
        'Hasta 10 fincas y 20 colaboradores invitados',
        '60 consultas/mes al Asistente IA (límite justo gratuito)',
        'Exportación y propiedad vitalicia de respaldos',
      ],
      active: true,
      sortOrder: 3,
    },
  ],
};

const LEASE_STORAGE_PREFIX = 'ag_entitlement_lease_';
const CLOCK_HWM_KEY = 'ag_clock_hwm';

export function isNativeMobileShell(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  return Boolean(cap?.isNativePlatform?.());
}

export function detectLocalDefaultCurrency(): CurrencyCode {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    if (tz.toLowerCase() === 'america/bogota') return 'COP';
    const lang = typeof navigator !== 'undefined' ? navigator.language.toLowerCase() : '';
    if (lang.includes('-co')) return 'COP';
  } catch {
    // ignore Intl/navigator issues
  }
  return 'USD';
}

export function formatPlanPrice(plan: BillingPlanDTO, currency: CurrencyCode): string {
  if (currency === 'COP') {
    return `$${plan.priceCop.toLocaleString('es-CO')} COP`;
  }
  return `$${(plan.priceUsdCents / 100).toFixed(2)} USD`;
}

export function saveSignedEntitlementSnapshot(
  userId: string | null,
  entitlement: EffectiveEntitlementDTO | null,
  leaseToken?: string | null
): void {
  if (!userId || !entitlement) return;
  try {
    localStorage.setItem(
      `${LEASE_STORAGE_PREFIX}${userId}`,
      JSON.stringify({
        entitlement,
        leaseToken: leaseToken || null,
        savedAt: Date.now(),
      })
    );
    updateClockHighWaterMark(Date.now());
  } catch {
    // ignore storage errors
  }
}

export function readStoredEntitlementSnapshot(
  userId: string | null
): { entitlement: EffectiveEntitlementDTO; leaseToken: string | null; savedAt: number } | null {
  if (!userId) return null;
  try {
    const raw = localStorage.getItem(`${LEASE_STORAGE_PREFIX}${userId}`);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function updateClockHighWaterMark(nowMs: number): { tampered: boolean; hwm: number } {
  try {
    const prev = Number.parseInt(localStorage.getItem(CLOCK_HWM_KEY) || '0', 10) || 0;
    // Allow 5 min benign NTP adjustment jitter; larger backwards jumps indicate rollback tampering
    if (prev > 0 && nowMs < prev - 5 * 60_000) {
      return { tampered: true, hwm: prev };
    }
    const next = Math.max(prev, nowMs);
    localStorage.setItem(CLOCK_HWM_KEY, String(next));
    return { tampered: false, hwm: next };
  } catch {
    return { tampered: false, hwm: nowMs };
  }
}

function decodeJwtPayload(token: string): Record<string, unknown> | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    const json = atob(padded);
    return JSON.parse(json) as Record<string, unknown>;
  } catch {
    return null;
  }
}

/**
 * Verifies consistency between the cached entitlement JSON snapshot and its
 * server-issued JWT lease claims (prevents trivial localStorage JSON edits offline).
 */
export function verifyLeaseTokenConsistency(
  leaseToken: string | null | undefined,
  userId: string,
  entitlement: EffectiveEntitlementDTO,
  nowMs: number = Date.now()
): boolean {
  if (!leaseToken) return false;
  const payload = decodeJwtPayload(leaseToken);
  if (!payload) return false;
  if (payload.sub !== userId) return false;
  if (payload.iss !== 'muumoria') return false;
  if (typeof payload.exp !== 'number' || payload.exp * 1000 <= nowMs) return false;
  if (payload.writeAllowed !== entitlement.writeAllowed) return false;
  if (payload.promoActive !== entitlement.promoActive) return false;
  if (payload.enforceReadOnly !== entitlement.enforceReadOnly) return false;
  return true;
}

export function evaluateLicenseState(
  userId: string | null,
  liveEntitlement: EffectiveEntitlementDTO | null,
  isOnline: boolean
): EvaluatedLicense {
  const stored = readStoredEntitlementSnapshot(userId);
  const effective = liveEntitlement || stored?.entitlement || null;

  if (!effective) {
    return {
      entitlement: null,
      offlineState: isOnline ? 'online_verified' : 'offline_grace',
      daysRemainingOffline: 7,
      isReadOnly: false,
      clockTampered: false,
    };
  }

  // If promotional window is open & read-only enforcement is disabled, allow full access
  if (effective.promoActive && !effective.enforceReadOnly) {
    return {
      entitlement: effective,
      offlineState: isOnline ? 'online_verified' : 'offline_grace',
      daysRemainingOffline: effective.offlineGraceDays,
      isReadOnly: false,
      clockTampered: false,
    };
  }

  if (isOnline && liveEntitlement) {
    return {
      entitlement: liveEntitlement,
      offlineState: liveEntitlement.writeAllowed ? 'online_verified' : 'read_only_fallback',
      daysRemainingOffline: liveEntitlement.offlineGraceDays,
      isReadOnly: !liveEntitlement.writeAllowed,
      clockTampered: false,
    };
  }

  const nowMs = Date.now();
  const { tampered: clockRollback } = updateClockHighWaterMark(nowMs);
  const leaseInvalid =
    !isOnline &&
    Boolean(userId && stored?.leaseToken) &&
    !verifyLeaseTokenConsistency(stored?.leaseToken, userId!, effective, nowMs);
  const tampered = clockRollback || leaseInvalid;
  const graceEndMs = new Date(effective.graceEndsAt).getTime();
  const remainingMs = Math.max(0, graceEndMs - nowMs);
  const daysRemaining = Math.ceil(remainingMs / 86400_000);

  if (tampered || !effective.writeAllowed || remainingMs <= 0) {
    return {
      entitlement: effective,
      offlineState: 'read_only_fallback',
      daysRemainingOffline: 0,
      isReadOnly: true,
      clockTampered: tampered,
    };
  }

  return {
    entitlement: effective,
    offlineState: daysRemaining <= 2 ? 'grace_warning' : 'offline_grace',
    daysRemainingOffline: daysRemaining,
    isReadOnly: false,
    clockTampered: false,
  };
}

// Synchronous write-gate hook wired by EntitlementProvider and checked by db/mutations.ts
let isReadOnlyGate = false;
let onReadOnlyBlockedHandler: (() => void) | null = null;

export function setReadOnlyWriteGate(
  readOnly: boolean,
  onBlocked?: () => void
): void {
  isReadOnlyGate = readOnly;
  if (onBlocked) {
    onReadOnlyBlockedHandler = onBlocked;
  }
}

export function isWriteBlockedByLicense(): boolean {
  return isReadOnlyGate;
}

export function triggerReadOnlyReminder(): void {
  onReadOnlyBlockedHandler?.();
}

export class ReadOnlyLicenseError extends Error {
  constructor(message = 'Cuenta en modo solo lectura. Conéctate a internet para verificar tu licencia.') {
    super(message);
    this.name = 'ReadOnlyLicenseError';
  }
}

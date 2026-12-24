import { isNativePlatform } from './apiConfig';

export const REVENUECAT_ENTITLEMENT_ID = 'pro';
export const PLAY_STORE_SUBSCRIPTIONS_URL =
  'https://play.google.com/store/account/subscriptions?package=com.muumoria.app';

const REVENUECAT_ANDROID_KEY =
  ((import.meta.env?.VITE_REVENUECAT_ANDROID_KEY as string | undefined) || '').trim();

export interface NativeStorePackage {
  planId: string;
  packageId: string;
  productId: string;
  priceString: string;
  currencyCode: string;
  rawPackage: unknown;
}

let configuredAppUserId: string | null = null;
let isConfigured = false;

/**
 * Maps a Google Play or App Store SKU to MUUMORIA's internal planId.
 * Mirrors api/_lib/revenuecat.ts (`resolvePlanFromProductId`).
 */
export function mapStoreProductToPlanId(productId: string | null | undefined): string | null {
  if (!productId) return null;
  const baseId = productId.split(':')[0].trim().toLowerCase();
  if (baseId === 'muumoria_pro_monthly' || baseId === 'com.muumoria.app.pro.monthly') {
    return 'pro_monthly';
  }
  if (baseId === 'muumoria_pro_annual' || baseId === 'com.muumoria.app.pro.annual') {
    return 'pro_annual';
  }
  if (baseId === 'muumoria_pro_lifetime' || baseId === 'com.muumoria.app.pro.lifetime') {
    return 'pro_lifetime';
  }
  return null;
}

export function isRevenueCatConfigured(): boolean {
  return isNativePlatform() && REVENUECAT_ANDROID_KEY.length > 0;
}

export async function initNativeBilling(userId: string): Promise<boolean> {
  if (!isRevenueCatConfigured() || !userId) return false;
  try {
    const { Purchases } = await import('@revenuecat/purchases-capacitor');
    if (!isConfigured) {
      await Purchases.configure({
        apiKey: REVENUECAT_ANDROID_KEY,
        appUserID: userId,
      });
      isConfigured = true;
      configuredAppUserId = userId;
      return true;
    }
    if (configuredAppUserId !== userId) {
      await Purchases.logIn({ appUserID: userId });
      configuredAppUserId = userId;
    }
    return true;
  } catch (err) {
    console.warn('[NATIVE BILLING INIT]', err);
    return false;
  }
}

export async function logoutNativeBilling(): Promise<void> {
  if (!isNativePlatform() || !isConfigured) return;
  try {
    const { Purchases } = await import('@revenuecat/purchases-capacitor');
    await Purchases.logOut();
    configuredAppUserId = null;
  } catch {
    configuredAppUserId = null;
  }
}

export async function fetchNativeStoreOfferings(
  userId?: string | null
): Promise<Record<string, NativeStorePackage>> {
  if (!isRevenueCatConfigured()) return {};
  try {
    if (userId) {
      await initNativeBilling(userId);
    }
    const { Purchases } = await import('@revenuecat/purchases-capacitor');
    const offerings = await Purchases.getOfferings();
    const available = offerings.current?.availablePackages || [];
    const map: Record<string, NativeStorePackage> = {};
    for (const pkg of available) {
      const productId = pkg.product?.identifier || '';
      const planId = mapStoreProductToPlanId(productId);
      if (!planId) continue;
      map[planId] = {
        planId,
        packageId: pkg.identifier,
        productId,
        priceString: pkg.product?.priceString || '',
        currencyCode: pkg.product?.currencyCode || '',
        rawPackage: pkg,
      };
    }
    return map;
  } catch (err) {
    console.warn('[NATIVE BILLING OFFERINGS]', err);
    return {};
  }
}

export async function purchaseNativePlan(
  planId: string,
  userId: string
): Promise<{ ok: boolean; cancelled?: boolean; productId?: string; error?: string }> {
  if (!isNativePlatform()) {
    return { ok: false, error: 'Disponible únicamente en la app móvil Android.' };
  }
  if (!isRevenueCatConfigured()) {
    return {
      ok: false,
      error:
        'Las compras de Google Play aún se están configurando para esta compilación (falta VITE_REVENUECAT_ANDROID_KEY).',
    };
  }

  const ready = await initNativeBilling(userId);
  if (!ready) {
    return { ok: false, error: 'No se pudo inicializar Google Play Billing en este dispositivo.' };
  }

  const offerings = await fetchNativeStoreOfferings(userId);
  const target = offerings[planId];
  if (!target) {
    return {
      ok: false,
      error: 'Este plan aún no está publicado en Google Play. Intenta nuevamente más tarde.',
    };
  }

  try {
    const { Purchases } = await import('@revenuecat/purchases-capacitor');
    await Purchases.purchasePackage({
      aPackage: target.rawPackage as Parameters<typeof Purchases.purchasePackage>[0]['aPackage'],
    });
    return { ok: true, productId: target.productId };
  } catch (err: unknown) {
    const e = err as { userCancelled?: boolean; code?: string | number; message?: string };
    const codeStr = String(e?.code ?? '');
    if (e?.userCancelled === true || codeStr === '1' || /PURCHASE_CANCELLED/i.test(codeStr)) {
      return { ok: false, cancelled: true };
    }
    return {
      ok: false,
      error: e?.message || 'No se pudo completar la compra en Google Play.',
    };
  }
}

export async function restoreNativePurchases(
  userId: string
): Promise<{ ok: boolean; hasActiveEntitlement: boolean; error?: string }> {
  if (!isNativePlatform()) {
    return {
      ok: false,
      hasActiveEntitlement: false,
      error: 'Disponible únicamente en la app móvil Android.',
    };
  }
  if (!isRevenueCatConfigured()) {
    return {
      ok: false,
      hasActiveEntitlement: false,
      error:
        'La restauración de compras de Google Play se habilitará al configurar RevenueCat.',
    };
  }

  const ready = await initNativeBilling(userId);
  if (!ready) {
    return {
      ok: false,
      hasActiveEntitlement: false,
      error: 'No se pudo conectar con Google Play Billing.',
    };
  }

  try {
    const { Purchases } = await import('@revenuecat/purchases-capacitor');
    const result = await Purchases.restorePurchases();
    const active = result.customerInfo?.entitlements?.active || {};
    const hasActiveEntitlement =
      Boolean(active[REVENUECAT_ENTITLEMENT_ID]) || Object.keys(active).length > 0;
    return { ok: true, hasActiveEntitlement };
  } catch (err: unknown) {
    const e = err as { message?: string };
    return {
      ok: false,
      hasActiveEntitlement: false,
      error: e?.message || 'No se pudieron restaurar las compras en Google Play.',
    };
  }
}

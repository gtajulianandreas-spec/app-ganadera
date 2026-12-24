import { Preferences } from '@capacitor/preferences';
import { getNativePlatformName, isNativePlatform } from './apiConfig';

const NATIVE_SESSION_TOKEN_KEY = 'muumoria_native_session_token';

let cachedToken: string | null = null;
let hydrated = false;

export async function hydrateNativeSessionToken(): Promise<string | null> {
  if (!isNativePlatform()) {
    hydrated = true;
    cachedToken = null;
    return null;
  }
  try {
    const { value } = await Preferences.get({ key: NATIVE_SESSION_TOKEN_KEY });
    cachedToken = value && value.trim().length >= 32 ? value.trim() : null;
  } catch {
    cachedToken = null;
  }
  hydrated = true;
  return cachedToken;
}

export function getCachedNativeSessionToken(): string | null {
  return cachedToken;
}

export function isNativeSessionHydrated(): boolean {
  return hydrated;
}

export async function saveNativeSessionToken(token: string | null | undefined): Promise<void> {
  if (!isNativePlatform()) return;
  const clean = typeof token === 'string' ? token.trim() : '';
  if (clean.length < 32) {
    await clearNativeSessionToken();
    return;
  }
  cachedToken = clean;
  hydrated = true;
  try {
    await Preferences.set({ key: NATIVE_SESSION_TOKEN_KEY, value: clean });
  } catch {
    // keep in-memory token even if Preferences write fails
  }
}

export async function clearNativeSessionToken(): Promise<void> {
  cachedToken = null;
  hydrated = true;
  if (!isNativePlatform()) return;
  try {
    await Preferences.remove({ key: NATIVE_SESSION_TOKEN_KEY });
  } catch {
    // ignore storage errors
  }
}

export function getNativeAuthHeaders(): Record<string, string> {
  if (!isNativePlatform()) return {};
  const platform = getNativePlatformName();
  const headers: Record<string, string> = {
    'X-Muumoria-Client': platform === 'ios' ? 'capacitor-ios' : 'capacitor-android',
  };
  if (cachedToken) {
    headers['Authorization'] = `Bearer ${cachedToken}`;
  }
  return headers;
}

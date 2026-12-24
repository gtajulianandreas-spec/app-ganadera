export const DEFAULT_CLOUD_API_ORIGIN = 'https://muumoria.vercel.app';

type CapacitorWindow = Window & {
  Capacitor?: {
    isNativePlatform?: () => boolean;
    getPlatform?: () => string;
  };
};

export function isNativePlatform(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as CapacitorWindow).Capacitor;
  return Boolean(cap?.isNativePlatform?.());
}

export function getNativePlatformName(): 'android' | 'ios' | 'web' {
  if (typeof window === 'undefined') return 'web';
  const cap = (window as CapacitorWindow).Capacitor;
  const p = cap?.getPlatform?.();
  if (p === 'android' || p === 'ios') return p;
  return 'web';
}

function readConfiguredOrigin(): string {
  try {
    const envVal = import.meta.env?.VITE_API_BASE_URL;
    if (typeof envVal === 'string' && envVal.trim()) {
      return envVal.trim();
    }
  } catch {
    // ignore in non-Vite test runners
  }
  return '';
}

export function getApiBaseUrl(overrideOrigin?: string): string {
  const explicit = (overrideOrigin ?? readConfiguredOrigin()).trim().replace(/\/+$/, '');
  if (explicit) return explicit;
  if (isNativePlatform()) return DEFAULT_CLOUD_API_ORIGIN;
  return '';
}

export function resolveApiUrl(pathOrUrl: string, overrideOrigin?: string): string {
  if (/^https?:\/\//i.test(pathOrUrl)) {
    return pathOrUrl;
  }
  const normalizedPath = pathOrUrl.startsWith('/') ? pathOrUrl : `/${pathOrUrl}`;
  return `${getApiBaseUrl(overrideOrigin)}${normalizedPath}`;
}

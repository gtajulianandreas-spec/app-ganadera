import { afterEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_CLOUD_API_ORIGIN,
  getApiBaseUrl,
  getNativePlatformName,
  isNativePlatform,
  resolveApiUrl,
} from '../apiConfig';
import { isNativeMobileShell } from '../billingService';

describe('Capacitor Native Config & API Base URL (Android Phase 1)', () => {
  const originalCapacitor = (window as unknown as { Capacitor?: unknown }).Capacitor;

  afterEach(() => {
    if (originalCapacitor === undefined) {
      delete (window as unknown as { Capacitor?: unknown }).Capacitor;
    } else {
      (window as unknown as { Capacitor?: unknown }).Capacitor = originalCapacitor;
    }
  });

  it('keeps relative /api URLs on web', () => {
    delete (window as unknown as { Capacitor?: unknown }).Capacitor;
    expect(isNativePlatform()).toBe(false);
    expect(isNativeMobileShell()).toBe(false);
    expect(getNativePlatformName()).toBe('web');
    expect(getApiBaseUrl()).toBe('');
    expect(resolveApiUrl('/api/auth/session')).toBe('/api/auth/session');
    expect(resolveApiUrl('api/billing/catalog')).toBe('/api/billing/catalog');
  });

  it('targets MUUMORIA cloud API origin when running inside Capacitor Android', () => {
    (window as unknown as { Capacitor?: unknown }).Capacitor = {
      isNativePlatform: () => true,
      getPlatform: () => 'android',
    };
    expect(isNativePlatform()).toBe(true);
    expect(isNativeMobileShell()).toBe(true);
    expect(getNativePlatformName()).toBe('android');
    expect(getApiBaseUrl()).toBe(DEFAULT_CLOUD_API_ORIGIN);
    expect(resolveApiUrl('/api/sync/pull?since_seq=0')).toBe(
      `${DEFAULT_CLOUD_API_ORIGIN}/api/sync/pull?since_seq=0`
    );
  });

  it('respects explicit override origins and preserves already-absolute URLs', () => {
    expect(resolveApiUrl('/api/health', 'https://staging.muumoria.app/')).toBe(
      'https://staging.muumoria.app/api/health'
    );
    expect(resolveApiUrl('https://example.com/custom')).toBe('https://example.com/custom');
  });
});

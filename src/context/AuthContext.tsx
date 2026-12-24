import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { db, purgeUserLocalData, switchDatabaseTenant } from '../db';
import { saveSignedEntitlementSnapshot } from '../services/billingService';
import { syncEngine } from '../sync/engine';
import { resolveApiUrl, isNativePlatform } from '../services/apiConfig';
import {
  clearNativeSessionToken,
  getNativeAuthHeaders,
  hydrateNativeSessionToken,
  saveNativeSessionToken,
} from '../services/nativeSessionStorage';

export interface AuthUser {
  id: string;
  email: string | null;
  emailVerified: boolean;
  fullName: string;
  avatarUrl: string | null;
  role: string;
  isDeviceAccount?: boolean;
  deviceLabel?: string | null;
  mfaEnabled?: boolean;
  mfaVerified?: boolean;
  isAdmin?: boolean;
}

export interface AuthIdentityInfo {
  provider: 'password' | 'google';
  email: string;
  emailVerified: boolean;
  createdAt: string;
}

export interface PrivacyConsentSummary {
  policyVersion: string;
  acceptedMarketing: boolean;
  consentedAt: string;
}

export interface RegisterPayload {
  email: string;
  password: string;
  fullName: string;
  acceptedPrivacyPolicy: boolean;
  acceptedDataProcessing: boolean;
  acceptedMarketing: boolean;
}

interface AuthContextValue {
  user: AuthUser | null;
  identities: AuthIdentityInfo[];
  latestConsent: PrivacyConsentSummary | null;
  isAuthenticated: boolean;
  isLoadingAuth: boolean;
  isTenantReady: boolean;
  tenantVersion: number;
  isOffline: boolean;
  backendConfigured: boolean;
  urlVerifyToken: string | null;
  urlResetToken: string | null;
  urlAuthError: string | null;
  clearUrlAuthParams: () => void;
  refreshSession: () => Promise<void>;
  login: (
    email: string,
    password: string
  ) => Promise<{
    ok: boolean;
    error?: string;
    code?: string;
    mfaRequired?: boolean;
    mfaToken?: string;
    message?: string;
  }>;
  verifyMfaChallenge: (
    mfaToken: string,
    code: string
  ) => Promise<{ ok: boolean; error?: string }>;
  register: (payload: RegisterPayload) => Promise<{ ok: boolean; autoVerified?: boolean; message?: string; error?: string }>;
  logout: (options?: { purgeLocalData?: boolean }) => Promise<void>;
  verifyEmail: (token: string) => Promise<{ ok: boolean; message?: string; error?: string }>;
  resendVerification: (email: string) => Promise<{ ok: boolean; message?: string; error?: string }>;
  forgotPassword: (email: string) => Promise<{ ok: boolean; message?: string; error?: string }>;
  resetPassword: (token: string, newPassword: string) => Promise<{ ok: boolean; message?: string; error?: string }>;
  apiFetch: (url: string, init?: RequestInit) => Promise<Response>;
}

const AuthContext = createContext<AuthContextValue | null>(null);
const USER_PROFILE_SNAPSHOT_KEY = 'ag_user_profile_snapshot';

function readCsrfCookie(): string | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.match(/(?:^|;\s*)ag_csrf=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : null;
}

function readCachedUserSnapshot(): AuthUser | null {
  try {
    const raw = localStorage.getItem(USER_PROFILE_SNAPSHOT_KEY);
    return raw ? (JSON.parse(raw) as AuthUser) : null;
  } catch {
    return null;
  }
}

function writeCachedUserSnapshot(user: AuthUser | null): void {
  try {
    if (user) {
      localStorage.setItem(USER_PROFILE_SNAPSHOT_KEY, JSON.stringify(user));
    } else {
      localStorage.removeItem(USER_PROFILE_SNAPSHOT_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(() => readCachedUserSnapshot());
  const [identities, setIdentities] = useState<AuthIdentityInfo[]>([]);
  const [latestConsent, setLatestConsent] = useState<PrivacyConsentSummary | null>(null);
  const [isLoadingAuth, setIsLoadingAuth] = useState(true);
  const [isTenantReady, setIsTenantReady] = useState(false);
  const [tenantVersion, setTenantVersion] = useState(0);
  const [isOffline, setIsOffline] = useState(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );
  const [backendConfigured, setBackendConfigured] = useState(true);

  const [urlVerifyToken, setUrlVerifyToken] = useState<string | null>(null);
  const [urlResetToken, setUrlResetToken] = useState<string | null>(null);
  const [urlAuthError, setUrlAuthError] = useState<string | null>(null);
  const lastRefreshAtRef = useRef<number>(0);

  const apiFetch = useCallback(async (url: string, init: RequestInit = {}) => {
    const method = (init.method || 'GET').toUpperCase();
    const headers = new Headers(init.headers);
    if (!headers.has('Content-Type') && init.body) {
      headers.set('Content-Type', 'application/json');
    }
    const nativeHeaders = getNativeAuthHeaders();
    for (const [k, v] of Object.entries(nativeHeaders)) {
      if (!headers.has(k)) headers.set(k, v);
    }
    if (!isNativePlatform() && ['POST', 'PATCH', 'PUT', 'DELETE'].includes(method)) {
      const csrf = readCsrfCookie();
      if (csrf) {
        headers.set('X-CSRF-Token', csrf);
      }
    }
    return fetch(resolveApiUrl(url), {
      ...init,
      headers,
      credentials: 'include',
    });
  }, []);

  // Partition local IndexedDB per authenticated user and own cloud sync lifecycle
  useEffect(() => {
    let cancelled = false;
    const userId = user?.id ?? null;

    setIsTenantReady(false);
    syncEngine.stopPeriodicSync();

    switchDatabaseTenant(userId)
      .then(() => {
        if (cancelled) return;
        syncEngine.configureCloudSync({ userId, apiFetch });
        setTenantVersion((v) => v + 1);
        setIsTenantReady(true);
        if (userId) {
          syncEngine.startPeriodicSync();
          if (navigator.onLine) {
            void syncEngine.triggerSync();
          }
        }
      })
      .catch((err) => {
        console.error('[DB TENANT SWITCH ERROR]', err);
        if (!cancelled) {
          setIsTenantReady(true);
        }
      });

    return () => {
      cancelled = true;
      syncEngine.stopPeriodicSync();
    };
  }, [user?.id, apiFetch]);

  // Request persistent browser storage so mobile PWAs keep offline data & auth state longer
  useEffect(() => {
    if (!user?.id || typeof navigator === 'undefined') return;
    navigator.storage?.persist?.().catch(() => {});
  }, [user?.id]);

  const refreshSession = useCallback(async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setIsOffline(true);
      setIsLoadingAuth(false);
      return;
    }

    try {
      const res = await apiFetch('/api/auth/session');
      if (res.status === 503) {
        setIsOffline(true);
        return;
      }

      setIsOffline(false);

      if (res.status === 401) {
        await clearNativeSessionToken();
        setUser(null);
        writeCachedUserSnapshot(null);
        setIdentities([]);
        setLatestConsent(null);
        lastRefreshAtRef.current = Date.now();
        return;
      }

      if (!res.ok) {
        return;
      }

      const data = await res.json();
      setBackendConfigured(data.backendConfigured !== false);
      lastRefreshAtRef.current = Date.now();

      if (data.authenticated && data.user) {
        setUser(data.user);
        writeCachedUserSnapshot(data.user);
        setIdentities(data.identities || []);
        setLatestConsent(data.latestConsent || null);
        if (data.entitlement) {
          saveSignedEntitlementSnapshot(data.user.id, data.entitlement, data.leaseToken);
        }
      } else if (data.backendConfigured !== false) {
        setUser(null);
        writeCachedUserSnapshot(null);
        setIdentities([]);
        setLatestConsent(null);
      }
    } catch {
      // Network unreachable: preserve cached display profile when offline
      setIsOffline(typeof navigator !== 'undefined' ? !navigator.onLine : true);
    } finally {
      setIsLoadingAuth(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const rawHash = window.location.hash.startsWith('#')
        ? window.location.hash.slice(1)
        : window.location.hash;
      const hashParams = new URLSearchParams(rawHash);
      const vt = hashParams.get('verify_token') || params.get('verify_token');
      const rt = hashParams.get('reset_token') || params.get('reset_token');
      const ae = params.get('auth_error') || hashParams.get('auth_error');
      if (vt || rt || ae) {
        if (vt) setUrlVerifyToken(vt);
        if (rt) setUrlResetToken(rt);
        if (ae) setUrlAuthError(ae);
        // Strip sensitive single-use tokens from both URL fragment and query/history immediately
        const cleanUrl = new URL(window.location.href);
        cleanUrl.searchParams.delete('verify_token');
        cleanUrl.searchParams.delete('reset_token');
        cleanUrl.searchParams.delete('auth_error');
        hashParams.delete('verify_token');
        hashParams.delete('reset_token');
        hashParams.delete('auth_error');
        const nextHash = hashParams.toString();
        window.history.replaceState(
          {},
          '',
          cleanUrl.pathname + cleanUrl.search + (nextHash ? `#${nextHash}` : '')
        );
      }
    }

    const initAuth = async () => {
      if (isNativePlatform()) {
        await hydrateNativeSessionToken();
      }
      await refreshSession();
    };
    void initAuth();

    let removeAppUrlListener: (() => void) | null = null;
    if (isNativePlatform()) {
      void (async () => {
        try {
          const [{ App }, { Browser }] = await Promise.all([
            import('@capacitor/app'),
            import('@capacitor/browser'),
          ]);
          const handle = await App.addListener('appUrlOpen', async (event) => {
            if (!event.url || !event.url.startsWith('com.muumoria.app://auth-callback')) return;
            await Browser.close().catch(() => {});
            try {
              const parsed = new URL(event.url);
              const errCode = parsed.searchParams.get('auth_error');
              if (errCode) {
                setUrlAuthError(errCode);
                return;
              }
              const exchangeCode = parsed.searchParams.get('code');
              if (exchangeCode) {
                const exRes = await apiFetch('/api/auth/native-exchange', {
                  method: 'POST',
                  body: JSON.stringify({ code: exchangeCode }),
                });
                const exData = await exRes.json().catch(() => ({}));
                if (exRes.ok && exData.nativeSessionToken) {
                  await saveNativeSessionToken(exData.nativeSessionToken);
                  await refreshSession();
                } else {
                  setUrlAuthError('oauth_failed');
                }
              }
            } catch {
              setUrlAuthError('oauth_failed');
            }
          });
          removeAppUrlListener = () => {
            void handle.remove();
          };
        } catch {
          // ignore plugin loading issues in non-native environments
        }
      })();
    }

    const handleOnline = () => {
      setIsOffline(false);
      const initAuth = async () => {
      if (isNativePlatform()) {
        await hydrateNativeSessionToken();
      }
      await refreshSession();
    };
    void initAuth();

    let removeAppUrlListener: (() => void) | null = null;
    if (isNativePlatform()) {
      void (async () => {
        try {
          const [{ App }, { Browser }] = await Promise.all([
            import('@capacitor/app'),
            import('@capacitor/browser'),
          ]);
          const handle = await App.addListener('appUrlOpen', async (event) => {
            if (!event.url || !event.url.startsWith('com.muumoria.app://auth-callback')) return;
            await Browser.close().catch(() => {});
            try {
              const parsed = new URL(event.url);
              const errCode = parsed.searchParams.get('auth_error');
              if (errCode) {
                setUrlAuthError(errCode);
                return;
              }
              const exchangeCode = parsed.searchParams.get('code');
              if (exchangeCode) {
                const exRes = await apiFetch('/api/auth/native-exchange', {
                  method: 'POST',
                  body: JSON.stringify({ code: exchangeCode }),
                });
                const exData = await exRes.json().catch(() => ({}));
                if (exRes.ok && exData.nativeSessionToken) {
                  await saveNativeSessionToken(exData.nativeSessionToken);
                  await refreshSession();
                } else {
                  setUrlAuthError('oauth_failed');
                }
              }
            } catch {
              setUrlAuthError('oauth_failed');
            }
          });
          removeAppUrlListener = () => {
            void handle.remove();
          };
        } catch {
          // ignore plugin loading issues in non-native environments
        }
      })();
    }
    };
    const handleOffline = () => setIsOffline(true);
    const handleVisibilityChange = () => {
      if (
        typeof document !== 'undefined' &&
        document.visibilityState === 'visible' &&
        typeof navigator !== 'undefined' &&
        navigator.onLine &&
        Date.now() - lastRefreshAtRef.current >= 6 * 60 * 60 * 1000
      ) {
        void refreshSession();
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
      removeAppUrlListener?.();
    };
  }, [refreshSession, apiFetch]);

  const clearUrlAuthParams = useCallback(() => {
    setUrlVerifyToken(null);
    setUrlResetToken(null);
    setUrlAuthError(null);
  }, []);

  const login = async (email: string, password: string) => {
    try {
      const res = await apiFetch('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (data.code === 'MFA_REQUIRED' && data.mfaToken) {
        return {
          ok: false,
          code: 'MFA_REQUIRED',
          mfaRequired: true,
          mfaToken: String(data.mfaToken),
          message: data.message,
        };
      }
      if (!res.ok) {
        return { ok: false, error: data.error || 'No se pudo iniciar sesión.', code: data.code };
      }
      if (data.nativeSessionToken) {
        await saveNativeSessionToken(data.nativeSessionToken);
      }
      await refreshSession();
      return { ok: true };
    } catch {
      return { ok: false, error: 'Sin conexión a internet. Conéctate para iniciar sesión.' };
    }
  };

  const verifyMfaChallenge = async (mfaToken: string, code: string) => {
    try {
      const res = await apiFetch('/api/auth/mfa-challenge', {
        method: 'POST',
        body: JSON.stringify({ mfaToken, code }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { ok: false, error: data.error || 'Código de verificación inválido.' };
      }
      if (data.nativeSessionToken) {
        await saveNativeSessionToken(data.nativeSessionToken);
      }
      await refreshSession();
      return { ok: true };
    } catch {
      return { ok: false, error: 'Sin conexión a internet. Conéctate para verificar tu identidad.' };
    }
  };

  const register = async (payload: RegisterPayload) => {
    try {
      const res = await apiFetch('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { ok: false, error: data.error || 'No se pudo completar el registro.' };
      }
      return { ok: true, autoVerified: Boolean(data.autoVerified), message: data.message };
    } catch {
      return { ok: false, error: 'Sin conexión a internet. Conéctate para crear tu cuenta.' };
    }
  };

  const logout = async (options?: { purgeLocalData?: boolean }) => {
    const currentUserId = user?.id ?? null;
    let shouldPurge = Boolean(options?.purgeLocalData);
    if (currentUserId && !shouldPurge) {
      try {
        const pendingCount = await db.syncOutbox
          .where('status')
          .anyOf(['pending', 'in_flight'])
          .count();
        shouldPurge = pendingCount === 0;
      } catch {
        shouldPurge = false;
      }
    }

    await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    await clearNativeSessionToken();
    setUser(null);
    writeCachedUserSnapshot(null);
    setIdentities([]);
    setLatestConsent(null);

    if (currentUserId) {
      try {
        localStorage.removeItem(`ag_entitlement_lease_${currentUserId}`);
      } catch {
        // ignore storage errors
      }
      if (shouldPurge) {
        await purgeUserLocalData(currentUserId).catch(() => {});
      }
    }
  };

  const verifyEmail = useCallback(async (token: string) => {
    try {
      const res = await apiFetch('/api/auth/verify-email', {
        method: 'POST',
        body: JSON.stringify({ token }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { ok: false, error: data.error || 'Token de verificación inválido.' };
      await refreshSession();
      return { ok: true, autoVerified: Boolean(data.autoVerified), message: data.message };
    } catch {
      return { ok: false, error: 'Sin conexión a internet para verificar el correo.' };
    }
  }, [apiFetch, refreshSession]);

  const resendVerification = async (email: string) => {
    try {
      const res = await apiFetch('/api/auth/resend-verification', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { ok: false, error: data.error || 'No se pudo reenviar el enlace de confirmación.' };
      return { ok: true, message: data.message };
    } catch {
      return { ok: false, error: 'Sin conexión a internet para reenviar el correo.' };
    }
  };

  const forgotPassword = async (email: string) => {
    try {
      const res = await apiFetch('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { ok: false, error: data.error || 'Error al solicitar recuperación.' };
      return { ok: true, autoVerified: Boolean(data.autoVerified), message: data.message };
    } catch {
      return { ok: false, error: 'Sin conexión a internet para enviar la recuperación.' };
    }
  };

  const resetPassword = async (token: string, newPassword: string) => {
    try {
      const res = await apiFetch('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ token, newPassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { ok: false, error: data.error || 'No se pudo restablecer la contraseña.' };
      return { ok: true, autoVerified: Boolean(data.autoVerified), message: data.message };
    } catch {
      return { ok: false, error: 'Sin conexión a internet para restablecer la contraseña.' };
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        identities,
        latestConsent,
        isAuthenticated: !!user,
        isLoadingAuth,
        isTenantReady,
        tenantVersion,
        isOffline,
        backendConfigured,
        urlVerifyToken,
        urlResetToken,
        urlAuthError,
        clearUrlAuthParams,
        refreshSession,
        login,
        verifyMfaChallenge,
        register,
        logout,
        verifyEmail,
        resendVerification,
        forgotPassword,
        resetPassword,
        apiFetch,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useOptionalAuth(): AuthContextValue | null {
  return useContext(AuthContext);
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}

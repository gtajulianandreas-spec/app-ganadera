import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useOptionalAuth } from './AuthContext';
import {
  detectLocalDefaultCurrency,
  evaluateLicenseState,
  FALLBACK_CATALOG,
  saveSignedEntitlementSnapshot,
  setReadOnlyWriteGate,
  type BillingCatalogResponse,
  type CurrencyCode,
  type EffectiveEntitlementDTO,
  type OfflineLicenseState,
} from '../services/billingService';
import { syncEngine } from '../sync/engine';
import { resolveApiUrl, isNativePlatform } from '../services/apiConfig';
import { initNativeBilling, logoutNativeBilling } from '../services/nativeBilling';

interface EntitlementContextValue {
  catalog: BillingCatalogResponse;
  entitlement: EffectiveEntitlementDTO | null;
  offlineState: OfflineLicenseState;
  daysRemainingOffline: number;
  isReadOnly: boolean;
  clockTampered: boolean;
  preferredCurrency: CurrencyCode;
  setPreferredCurrency: (c: CurrencyCode) => void;
  isPricingOpen: boolean;
  openPricingModal: () => void;
  closePricingModal: () => void;
  isReminderOpen: boolean;
  openReminderModal: () => void;
  closeReminderModal: () => void;
  refreshCatalogAndEntitlement: (farmId?: string | null) => Promise<void>;
  applyServerEntitlement: (
    entitlement: EffectiveEntitlementDTO | null,
    leaseToken?: string | null
  ) => void;
}

const EntitlementContext = createContext<EntitlementContextValue | null>(null);
const CURRENCY_STORAGE_KEY = 'mm_preferred_currency_manual';

export const EntitlementProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const auth = useOptionalAuth();
  const userId = auth?.user?.id ?? null;
  const isOffline = auth?.isOffline ?? (typeof navigator !== 'undefined' ? !navigator.onLine : false);

  const [catalog, setCatalog] = useState<BillingCatalogResponse>(FALLBACK_CATALOG);
  const [liveEntitlement, setLiveEntitlement] = useState<EffectiveEntitlementDTO | null>(null);
  const [hasManualCurrency, setHasManualCurrency] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(CURRENCY_STORAGE_KEY);
      return saved === 'COP' || saved === 'USD';
    } catch {
      return false;
    }
  });
  const [preferredCurrency, setPreferredCurrencyState] = useState<CurrencyCode>(() => {
    try {
      const saved = localStorage.getItem(CURRENCY_STORAGE_KEY);
      if (saved === 'COP' || saved === 'USD') return saved;
    } catch {
      // ignore storage errors
    }
    return detectLocalDefaultCurrency();
  });

  const [isPricingOpen, setIsPricingOpen] = useState(false);
  const [isReminderOpen, setIsReminderOpen] = useState(false);

  const setPreferredCurrency = useCallback((c: CurrencyCode) => {
    setHasManualCurrency(true);
    setPreferredCurrencyState(c);
    try {
      localStorage.setItem(CURRENCY_STORAGE_KEY, c);
    } catch {
      // ignore storage errors
    }
  }, []);

  const applyServerEntitlement = useCallback(
    (ent: EffectiveEntitlementDTO | null, leaseToken?: string | null) => {
      if (!ent) return;
      setLiveEntitlement(ent);
      saveSignedEntitlementSnapshot(ent.userId, ent, leaseToken);
    },
    []
  );

  const refreshCatalogAndEntitlement = useCallback(
    async (farmId?: string | null) => {
      if (isOffline) return;
      try {
        const catRes = await fetch(resolveApiUrl('/api/billing/catalog'), { credentials: 'include' });
        if (catRes.ok) {
          const catData = (await catRes.json()) as BillingCatalogResponse;
          if (catData.ok && Array.isArray(catData.plans)) {
            setCatalog(catData);
            if (!hasManualCurrency && catData.recommendedCurrency) {
              setPreferredCurrencyState(catData.recommendedCurrency);
            }
          }
        }
      } catch {
        // Keep fallback catalog offline
      }

      if (userId && auth?.apiFetch) {
        try {
          const q = farmId ? `?farmId=${encodeURIComponent(farmId)}` : '';
          const entRes = await auth.apiFetch(`/api/billing/entitlements${q}`);
          if (entRes.ok) {
            const data = (await entRes.json()) as {
              ok: boolean;
              entitlement?: EffectiveEntitlementDTO;
              leaseToken?: string;
            };
            if (data.ok && data.entitlement) {
              applyServerEntitlement(data.entitlement, data.leaseToken);
            }
          }
        } catch {
          // Preserve offline lease snapshot
        }
      }
    },
    [isOffline, userId, auth, applyServerEntitlement, hasManualCurrency]
  );

  useEffect(() => {
    void refreshCatalogAndEntitlement();
  }, [refreshCatalogAndEntitlement]);

  useEffect(() => {
    if (!userId) {
      setLiveEntitlement(null);
      if (isNativePlatform()) {
        void logoutNativeBilling();
      }
      return;
    }
    if (isNativePlatform()) {
      void initNativeBilling(userId);
    }
  }, [userId]);

  // Listen to signed entitlement updates delivered via sync/pull or read-only push rejections
  useEffect(() => {
    const unsubEnt = syncEngine.subscribeEntitlement((ent, token) => {
      applyServerEntitlement(ent, token);
    });
    const unsubRo = syncEngine.subscribeBillingReadOnly(() => {
      setIsReminderOpen(true);
    });
    return () => {
      unsubEnt();
      unsubRo();
    };
  }, [applyServerEntitlement]);

  const evaluated = evaluateLicenseState(userId, liveEntitlement, !isOffline);

  useEffect(() => {
    setReadOnlyWriteGate(evaluated.isReadOnly, () => {
      setIsReminderOpen(true);
    });
  }, [evaluated.isReadOnly]);

  return (
    <EntitlementContext.Provider
      value={{
        catalog,
        entitlement: evaluated.entitlement,
        offlineState: evaluated.offlineState,
        daysRemainingOffline: evaluated.daysRemainingOffline,
        isReadOnly: evaluated.isReadOnly,
        clockTampered: evaluated.clockTampered,
        preferredCurrency,
        setPreferredCurrency,
        isPricingOpen,
        openPricingModal: () => setIsPricingOpen(true),
        closePricingModal: () => setIsPricingOpen(false),
        isReminderOpen,
        openReminderModal: () => setIsReminderOpen(true),
        closeReminderModal: () => setIsReminderOpen(false),
        refreshCatalogAndEntitlement,
        applyServerEntitlement,
      }}
    >
      {children}
    </EntitlementContext.Provider>
  );
};

export function useOptionalEntitlement(): EntitlementContextValue | null {
  return useContext(EntitlementContext);
}

export function useEntitlement(): EntitlementContextValue {
  const ctx = useContext(EntitlementContext);
  if (!ctx) {
    throw new Error('useEntitlement must be used within EntitlementProvider');
  }
  return ctx;
}

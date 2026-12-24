import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { isNativePlatform } from './services/apiConfig';
import {
  initNativeChrome,
  subscribeHardwareBackButton,
  subscribeNativeNetwork,
} from './services/nativeShellBridge';
import { syncHerdNotificationsIfEnabled } from './services/nativeNotifications';
import { Navbar } from './components/layout/Navbar';
import { Sidebar, type AppTab } from './components/layout/Sidebar';
import { MobileTabBar } from './components/layout/MobileTabBar';
import type { SimulatedDevice } from './components/testing/MobileTesterDrawer';
import { AnimalList } from './components/animals/AnimalList';
import { AnimalDetailModal } from './components/animals/AnimalDetailModal';
import { CreateAnimalModal } from './components/animals/CreateAnimalModal';
import { CreateFarmModal } from './components/farms/CreateFarmModal';
import { VisualSearchModal } from './components/animals/VisualSearchModal';
import { ReproductionDashboard } from './components/reproduction/ReproductionDashboard';
import { MilkRecordsView } from './components/production/MilkRecordsView';
import { WeightRecordsView } from './components/production/WeightRecordsView';
import { HealthRecordsView } from './components/health/HealthRecordsView';
import { FinancialDashboard } from './components/finance/FinancialDashboard';
import { InvestorPortfolioView } from './components/finance/InvestorPortfolioView';
import { BackupRestoreModal } from './components/backup/BackupRestoreModal';
import { RoleDashboardBanner } from './components/roles/RoleDashboardBanner';
import { StageTransitionModal } from './components/animals/StageTransitionModal';
import { SmartAlertsModal } from './components/alerts/SmartAlertsModal';
import { ShareAndFeedbackModal } from './components/share/ShareAndFeedbackModal';
import { WelcomePilotModal } from './components/onboarding/WelcomePilotModal';
import { UniversalChipScannerModal } from './components/scanner/UniversalChipScannerModal';
import { ZootechnicianDashboard } from './components/zootechnician/ZootechnicianDashboard';
import { AdminPanelView } from './components/admin/AdminPanelView';
import { DailyOperationsDashboard } from './components/dashboard/DailyOperationsDashboard';
import { PasturesDashboard } from './components/pastures/PasturesDashboard';
import { InventoryDashboard } from './components/inventory/InventoryDashboard';
import { NutritionAndStaffDashboard } from './components/operations/NutritionAndStaffDashboard';
import { CalculatorsHub } from './components/calculators/CalculatorsHub';
import { IcaTraceabilityView } from './components/compliance/IcaTraceabilityView';
import { EcosystemDashboard } from './components/ecosystem/EcosystemDashboard';

import { db } from './db';
import { runAutoBackupIfDue } from './db/backup';
import { saveEntityWithOutbox } from './db/mutations';
import { canRoleViewFinances } from './services/farmProfileService';
import { clearAllDatabaseForFreshStart, ensureCleanDefaultFarm, seedDemoDataIfEmpty } from './db/seed';
import { resolveAnimalPhoto } from './services/samplePhotos';
import { syncEngine } from './sync/engine';
import { StageTransitionEngine } from './services/stageTransitionEngine';
import { computeSmartAlerts } from './services/alertsEngine';

import type { Animal, Lot, Pasture, Farm } from './types/animal';
import type { ReproductionEvent } from './types/reproduction';
import type { MilkingRecord, WeightRecord, HealthRecord } from './types/production';
import type { FinancialRecord } from './types/finance';
import type { UserRole } from './types/userRole';
import type {
  FarmTask,
  HealthSchedule,
  InventoryItem,
  NutritionPlan,
} from './types/operations';
import { FarmProvider, type FarmContextValue } from './context/FarmContext';
import { useOptionalAuth } from './context/AuthContext';
import { useOptionalEntitlement } from './context/EntitlementContext';
import { DeviceSimulatorFrame } from './components/testing/DeviceSimulatorFrame';
import { AiAssistantBar } from './components/ui';
import { Cloud, LogIn, WifiOff, X } from 'lucide-react';

// Lazy loaded heavy modules for rapid initial FCP/LCP
const BulkManagerModal = React.lazy(() =>
  import('./components/bulk/BulkManagerModal').then(m => ({ default: m.BulkManagerModal }))
);
const MobileTesterDrawer = React.lazy(() =>
  import('./components/testing/MobileTesterDrawer').then(m => ({ default: m.MobileTesterDrawer }))
);
const CattleAiChatModal = React.lazy(() =>
  import('./components/ai/CattleAiChatModal').then(m => ({ default: m.CattleAiChatModal }))
);
const AuthModal = React.lazy(() =>
  import('./components/auth/AuthModal').then(m => ({ default: m.AuthModal }))
);
const AccountSecurityModal = React.lazy(() =>
  import('./components/account/AccountSecurityModal').then(m => ({ default: m.AccountSecurityModal }))
);
const LegalPageView = React.lazy(() =>
  import('./components/legal/LegalPageView').then(m => ({ default: m.LegalPageView }))
);
const PricingPlansModal = React.lazy(() =>
  import('./components/billing/PricingPlansModal').then(m => ({ default: m.PricingPlansModal }))
);
const OfflineLicenseReminderModal = React.lazy(() =>
  import('./components/billing/OfflineLicenseReminderModal').then(m => ({
    default: m.OfflineLicenseReminderModal,
  }))
);
const TeamAndSyncModal = React.lazy(() =>
  import('./components/farms/TeamAndSyncModal').then(m => ({
    default: m.TeamAndSyncModal,
  }))
);

function resolveLegalRoute(pathname: string): 'privacy' | 'terms' | 'delete' | null {
  const clean = pathname.toLowerCase().replace(/\/+$/, '');
  if (clean === '/privacidad' || clean === '/privacy') return 'privacy';
  if (clean === '/terminos' || clean === '/terms') return 'terms';
  if (clean === '/eliminar-cuenta' || clean === '/delete-account') return 'delete';
  return null;
}

export const App: React.FC = () => {
  const [legalRoute, setLegalRoute] = useState<'privacy' | 'terms' | 'delete' | null>(() =>
    resolveLegalRoute(window.location.pathname)
  );

  useEffect(() => {
    const onPopState = () => setLegalRoute(resolveLegalRoute(window.location.pathname));
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  if (legalRoute) {
    return (
      <React.Suspense fallback={<div className="min-h-screen bg-[#FAF6EF]" />}>
        <LegalPageView
          initialTab={legalRoute}
          onBackToApp={() => {
            window.history.pushState({}, '', '/');
            setLegalRoute(null);
          }}
        />
      </React.Suspense>
    );
  }

  return <MainApp />;
};

const MainApp: React.FC = () => {
  const [currentTab, setCurrentTab] = useState<AppTab>('home');
  const [isLoading, setIsLoading] = useState(true);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');
  const [aiInitialPrompt, setAiInitialPrompt] = useState<string | undefined>(undefined);
  const [farmToEdit, setFarmToEdit] = useState<Farm | null>(null);
  const [isOnboardingFarmStep, setIsOnboardingFarmStep] = useState(false);
  const [isAuthBannerDismissed, setIsAuthBannerDismissed] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem('mm_auth_banner_dismissed') === '1';
    } catch {
      return false;
    }
  });

  // User Profile / Role (Zootecnista, Inversionista, Admin, etc.)
  const [currentRole, setCurrentRole] = useState<UserRole>('admin');

  // Farms and active selection
  const [selectedFarmId, setSelectedFarmId] = useState<string>('farm-1');
  const isGlobal = selectedFarmId === 'all';
  const authState = useOptionalAuth();
  const entitlementState = useOptionalEntitlement();
  const tenantKey = authState?.user?.id ?? 'anon';
  const isTenantReady = authState ? authState.isTenantReady : true;
  const tenantVersion = authState ? authState.tenantVersion : 0;

  // Reactive Dexie live queries (indexed by farmId in Dexie v3, excluding soft-deleted tombstones)
  const farms = useLiveQuery(
    () => db.farms.toArray().then(rows => rows.filter(r => !r.deletedAt)),
    [tenantKey, tenantVersion],
    [] as Farm[]
  );
  const displayedAnimals = useLiveQuery(
    () =>
      (isGlobal ? db.animals.toArray() : db.animals.where('farmId').equals(selectedFarmId).toArray()).then(
        rows => rows.filter(r => !r.deletedAt)
      ),
    [isGlobal, selectedFarmId, tenantKey, tenantVersion],
    [] as Animal[]
  );
  const displayedLots = useLiveQuery(
    () =>
      (isGlobal ? db.lots.toArray() : db.lots.where('farmId').equals(selectedFarmId).toArray()).then(
        rows => rows.filter(r => !r.deletedAt)
      ),
    [isGlobal, selectedFarmId, tenantKey, tenantVersion],
    [] as Lot[]
  );
  const displayedPastures = useLiveQuery(
    () =>
      (isGlobal ? db.pastures.toArray() : db.pastures.where('farmId').equals(selectedFarmId).toArray()).then(
        rows => rows.filter(r => !r.deletedAt)
      ),
    [isGlobal, selectedFarmId, tenantKey, tenantVersion],
    [] as Pasture[]
  );
  const displayedReproEvents = useLiveQuery(
    () =>
      (isGlobal ? db.reproductionEvents.reverse().toArray() : db.reproductionEvents.where('farmId').equals(selectedFarmId).reverse().toArray()).then(
        rows => rows.filter((r: any) => !r.deletedAt)
      ),
    [isGlobal, selectedFarmId, tenantKey, tenantVersion],
    [] as ReproductionEvent[]
  );
  const displayedMilking = useLiveQuery(
    () =>
      (isGlobal ? db.milkingRecords.reverse().toArray() : db.milkingRecords.where('farmId').equals(selectedFarmId).reverse().toArray()).then(
        rows => rows.filter((r: any) => !r.deletedAt)
      ),
    [isGlobal, selectedFarmId, tenantKey, tenantVersion],
    [] as MilkingRecord[]
  );
  const displayedWeights = useLiveQuery(
    () =>
      (isGlobal ? db.weightRecords.reverse().toArray() : db.weightRecords.where('farmId').equals(selectedFarmId).reverse().toArray()).then(
        rows => rows.filter((r: any) => !r.deletedAt)
      ),
    [isGlobal, selectedFarmId, tenantKey, tenantVersion],
    [] as WeightRecord[]
  );
  const displayedHealth = useLiveQuery(
    () =>
      (isGlobal ? db.healthRecords.reverse().toArray() : db.healthRecords.where('farmId').equals(selectedFarmId).reverse().toArray()).then(
        rows => rows.filter((r: any) => !r.deletedAt)
      ),
    [isGlobal, selectedFarmId, tenantKey, tenantVersion],
    [] as HealthRecord[]
  );
  const displayedFinances = useLiveQuery(
    () =>
      (isGlobal ? db.financialRecords.reverse().toArray() : db.financialRecords.where('farmId').equals(selectedFarmId).reverse().toArray()).then(
        rows => rows.filter((r: any) => !r.deletedAt)
      ),
    [isGlobal, selectedFarmId, tenantKey, tenantVersion],
    [] as FinancialRecord[]
  );
  const displayedInventory = useLiveQuery(
    () =>
      (isGlobal
        ? db.inventoryItems.toArray()
        : db.inventoryItems.where('farmId').equals(selectedFarmId).toArray()
      ).then(rows => rows.filter(r => !r.deletedAt)),
    [isGlobal, selectedFarmId, tenantKey, tenantVersion],
    [] as InventoryItem[]
  );
  const displayedNutrition = useLiveQuery(
    () =>
      (isGlobal
        ? db.nutritionPlans.toArray()
        : db.nutritionPlans.where('farmId').equals(selectedFarmId).toArray()
      ).then(rows => rows.filter(r => !r.deletedAt)),
    [isGlobal, selectedFarmId, tenantKey, tenantVersion],
    [] as NutritionPlan[]
  );
  const displayedTasks = useLiveQuery(
    () =>
      (isGlobal
        ? db.staffTasks.toArray()
        : db.staffTasks.where('farmId').equals(selectedFarmId).toArray()
      ).then(rows => rows.filter(r => !r.deletedAt)),
    [isGlobal, selectedFarmId, tenantKey, tenantVersion],
    [] as FarmTask[]
  );
  const displayedHealthSchedules = useLiveQuery(
    () =>
      (isGlobal
        ? db.healthSchedules.toArray()
        : db.healthSchedules.where('farmId').equals(selectedFarmId).toArray()
      ).then(rows => rows.filter(r => !r.deletedAt)),
    [isGlobal, selectedFarmId, tenantKey, tenantVersion],
    [] as HealthSchedule[]
  );

  // Modals & Sheets
  const [selectedAnimalForDetail, setSelectedAnimalForDetail] = useState<Animal | null>(null);
  const [isCreateAnimalOpen, setIsCreateAnimalOpen] = useState(false);
  const [isCreateFarmOpen, setIsCreateFarmOpen] = useState(false);
  const [isVisualSearchOpen, setIsVisualSearchOpen] = useState(false);
  const [isBulkOpen, setIsBulkOpen] = useState(false);
  const [isAiOpen, setIsAiOpen] = useState(false);
  const [isBackupOpen, setIsBackupOpen] = useState(false);
  const isNativeApp = isNativePlatform();
  const [isMobileTesterOpen, setIsMobileTesterOpen] = useState(false);
  const [isStageConfigOpen, setIsStageConfigOpen] = useState(false);
  const [isAlertsOpen, setIsAlertsOpen] = useState(false);
  const [isShareOpen, setIsShareOpen] = useState(false);
  const [isWelcomeOpen, setIsWelcomeOpen] = useState(false);
  const [isChipScannerOpen, setIsChipScannerOpen] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isAccountModalOpen, setIsAccountModalOpen] = useState(false);
  const [isTeamSyncOpen, setIsTeamSyncOpen] = useState(false);
  const [teamSyncInitialTab, setTeamSyncInitialTab] = useState<'team' | 'join' | 'conflicts' | 'reviews' | 'audit'>('team');
  const [serverMemberships, setServerMemberships] = useState(() => syncEngine.getMemberships());

  const conflictAlertCount = useLiveQuery(
    async () => {
      const [c, r] = await Promise.all([
        db.syncConflicts.where('status').equals('open').count(),
        db.pendingReviews.where('status').equals('pending').count(),
      ]);
      return c + r;
    },
    [tenantKey, tenantVersion],
    0
  );

  useEffect(() => {
    return syncEngine.subscribeMemberships(setServerMemberships);
  }, []);

  useEffect(() => {
    if (!authState?.isAuthenticated) return;
    const match = serverMemberships.find(m => m.farmId === selectedFarmId);
    if (match && match.role !== currentRole) {
      setCurrentRole(match.role as UserRole);
    }
  }, [authState?.isAuthenticated, serverMemberships, selectedFarmId, currentRole]);
  const [chipScanCallback, setChipScanCallback] = useState<((code: string) => void) | null>(null);
  const [activeDevice, setActiveDevice] = useState<SimulatedDevice>('none');

  useEffect(() => {
    if (authState?.urlVerifyToken || authState?.urlResetToken || authState?.urlAuthError) {
      setIsAuthModalOpen(true);
    }
  }, [authState?.urlVerifyToken, authState?.urlResetToken, authState?.urlAuthError]);

  // Kept for backwards compatibility with child callbacks; useLiveQuery keeps state reactive automatically.
  const loadDatabaseState = useCallback(async () => {}, []);

  // Ensure selectedFarmId falls back to first available farm if removed
  useEffect(() => {
    if (selectedFarmId !== 'all' && farms.length > 0 && !farms.some(f => f.id === selectedFarmId)) {
      setSelectedFarmId(farms[0].id);
    }
  }, [farms, selectedFarmId]);

  // Initialize DB and Seed Data after tenant DB switch completes (never block UI on transient DB errors)
  useEffect(() => {
    if (!isTenantReady) return;
    let mounted = true;
    const safetyTimer = setTimeout(() => {
      if (mounted) setIsLoading(false);
    }, 4000);

    async function init() {
      try {
        await ensureCleanDefaultFarm();
        // Upgrade any legacy cartoon SVG or missing animal photos to real breed portraits via outbox
        if (!entitlementState?.isReadOnly) {
          const allAnimals = await db.animals.toArray();
          const upgrades = allAnimals.filter(
            (a) => !a.photoUrl || a.photoUrl.startsWith('data:image/svg+xml')
          );
          if (upgrades.length > 0) {
            const now = Date.now();
            await Promise.all(
              upgrades.map((a) =>
                saveEntityWithOutbox(db.animals, 'animal', 'update', {
                  ...a,
                  photoUrl: resolveAnimalPhoto(a.photoUrl, a.breedComposition),
                  updatedAt: now,
                })
              )
            );
          }
        }
      } catch (err) {
        console.warn('[INIT SEED WARNING]', err);
      } finally {
        if (mounted) {
          setIsLoading(false);
          const hasSeen = localStorage.getItem('has_seen_pilot_welcome');
          if (!hasSeen) {
            setIsWelcomeOpen(true);
          }
          // Non-blocking scheduled local auto-backup check
          void runAutoBackupIfDue().catch(() => {});
        }
      }
    }
    void init();

    return () => {
      mounted = false;
      clearTimeout(safetyTimer);
    };
  }, [isTenantReady, tenantKey, tenantVersion]);

  // Pre-warm lazy modules in background when browser is idle to ensure offline pasture readiness
  useEffect(() => {
    const prewarm = () => {
      import('./components/bulk/BulkManagerModal');
      import('./components/ai/CattleAiChatModal');
      if (!isNativeApp && (import.meta.env.DEV || window.location.search.includes('qa=1'))) {
        import('./components/testing/MobileTesterDrawer');
      }
    };
    if (typeof window !== 'undefined') {
      if ('requestIdleCallback' in window) {
        (window as unknown as { requestIdleCallback: (cb: () => void) => void }).requestIdleCallback(prewarm);
      } else {
        setTimeout(prewarm, 2000);
      }
    }
  }, []);

  const animalMap = useMemo(() => new Map(displayedAnimals.map(a => [a.id, a])), [displayedAnimals]);

  // Farm object for stage transitions
  const currentFarmObj = farms.find(f => f.id === selectedFarmId) || farms[0] || {
    id: 'default',
    name: 'Hacienda Principal',
    ownerName: 'Propietario',
    country: 'Colombia',
    currency: '$',
    areaHectares: 120,
    purpose: 'mixed',
    createdAt: Date.now(),
    updatedAt: Date.now()
  } as Farm;

  // Life Stage transition candidates
  const stageCandidates = useMemo(() => {
    return StageTransitionEngine.findTransitionCandidates(displayedAnimals, currentFarmObj?.stageConfig);
  }, [displayedAnimals, currentFarmObj]);

  // Unified Smart Alerts
  const smartAlerts = useMemo(
    () =>
      computeSmartAlerts({
        healthRecords: displayedHealth,
        reproEvents: displayedReproEvents,
        stageCandidates,
        animalMap,
        pastures: displayedPastures,
        inventoryItems: displayedInventory,
        healthSchedules: displayedHealthSchedules,
        milkings: displayedMilking,
        rainfallLogs: currentFarmObj?.rainfallLogs
      }),
    [
      displayedHealth,
      displayedReproEvents,
      stageCandidates,
      animalMap,
      displayedPastures,
      displayedInventory,
      displayedHealthSchedules,
      displayedMilking,
      currentFarmObj?.rainfallLogs
    ]
  );

  // Initialize native Android StatusBar/SplashScreen and sync local alerts silently if opted in
  useEffect(() => {
    if (!isNativeApp || isLoading) return;
    void initNativeChrome();
  }, [isNativeApp, isLoading]);

  useEffect(() => {
    if (!isNativeApp || isLoading) return;
    void syncHerdNotificationsIfEnabled(smartAlerts);
  }, [isNativeApp, isLoading, smartAlerts]);

  // Native Android network listener triggers offline-first sync immediately on reconnect
  useEffect(() => {
    if (!isNativeApp) return;
    let cleanup: (() => void) | undefined;
    let cancelled = false;
    void subscribeNativeNetwork(connected => {
      syncEngine.notifyNetworkStatus(connected);
    }).then(unsub => {
      if (cancelled) unsub();
      else cleanup = unsub;
    });
    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, [isNativeApp]);

  // Native Android hardware Back button closes modals/drawers first, returns to Home, then minimizes
  const nativeBackHandlerRef = useRef<() => boolean>(() => false);
  nativeBackHandlerRef.current = () => {
    if (isMobileMenuOpen) {
      setIsMobileMenuOpen(false);
      return true;
    }
    if (isAuthModalOpen) {
      setIsAuthModalOpen(false);
      return true;
    }
    if (isAccountModalOpen) {
      setIsAccountModalOpen(false);
      return true;
    }
    if (isTeamSyncOpen) {
      setIsTeamSyncOpen(false);
      return true;
    }
    if (isAlertsOpen) {
      setIsAlertsOpen(false);
      return true;
    }
    if (isAiOpen) {
      setIsAiOpen(false);
      return true;
    }
    if (isBulkOpen) {
      setIsBulkOpen(false);
      return true;
    }
    if (isBackupOpen) {
      setIsBackupOpen(false);
      return true;
    }
    if (isVisualSearchOpen) {
      setIsVisualSearchOpen(false);
      return true;
    }
    if (isChipScannerOpen) {
      setIsChipScannerOpen(false);
      return true;
    }
    if (isStageConfigOpen) {
      setIsStageConfigOpen(false);
      return true;
    }
    if (isShareOpen) {
      setIsShareOpen(false);
      return true;
    }
    if (isWelcomeOpen) {
      setIsWelcomeOpen(false);
      return true;
    }
    if (isCreateAnimalOpen) {
      setIsCreateAnimalOpen(false);
      return true;
    }
    if (isCreateFarmOpen) {
      setIsCreateFarmOpen(false);
      return true;
    }
    if (selectedAnimalForDetail) {
      setSelectedAnimalForDetail(null);
      return true;
    }
    if (entitlementState?.isPricingOpen) {
      entitlementState.closePricingModal();
      return true;
    }
    if (entitlementState?.isReminderOpen) {
      entitlementState.closeReminderModal();
      return true;
    }
    if (currentTab !== 'home') {
      setCurrentTab('home');
      return true;
    }
    return false;
  };

  useEffect(() => {
    if (!isNativeApp) return;
    let cleanup: (() => void) | undefined;
    let cancelled = false;
    void subscribeHardwareBackButton(() => nativeBackHandlerRef.current()).then(unsub => {
      if (cancelled) unsub();
      else cleanup = unsub;
    });
    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, [isNativeApp]);

  // Tab switching from sidebar or shortcuts
  const handleSelectTab = (tab: AppTab) => {
    if (tab === 'bulk') {
      setIsBulkOpen(true);
    } else if (tab === 'ai') {
      setIsAiOpen(true);
    } else if (tab === 'backup') {
      setIsBackupOpen(true);
    } else {
      setCurrentTab(tab);
    }
  };

  const handleStartClean = async () => {
    await clearAllDatabaseForFreshStart();
    await loadDatabaseState();
    setFarmToEdit(null);
    setIsOnboardingFarmStep(true);
    setIsCreateFarmOpen(true);
  };

  const handleStartDemo = async () => {
    await seedDemoDataIfEmpty(true);
    await loadDatabaseState();
  };

  // Badges
  const todayStr = new Date().toISOString().split('T')[0];
  const pregnantCount = displayedReproEvents.filter(r => r.eventType === 'pregnancy_check' && r.pregnancyResult === 'pregnant').length;
  const milkingCount = displayedAnimals.filter(a => a.purpose === 'milk' && a.gender === 'female' && a.currentStage === 'adult').length;
  const activeWithdrawalCount = displayedHealth.filter(h => (h.safeMilkDate && h.safeMilkDate >= todayStr) || (h.safeMeatDate && h.safeMeatDate >= todayStr)).length;

  // Centralized Farm & Role Context Value
  const farmContextValue: FarmContextValue = useMemo(() => ({
    selectedFarmId,
    setSelectedFarmId,
    farms,
    currentRole,
    setCurrentRole,
    isGlobalView: selectedFarmId === 'all',
    currentFarm: farms.find(f => f.id === selectedFarmId)
  }), [selectedFarmId, farms, currentRole]);

  if (isLoading) {
    return (
      <div
        className="min-h-screen flex flex-col items-center justify-center p-6 text-center"
        style={{ background: 'linear-gradient(180deg, #0F3D36 0%, #0B2F2A 100%)' }}
      >
        <div className="w-20 h-20 rounded-2xl bg-[#EBE2D1] border border-[#E8E0D0] p-3 flex items-center justify-center mb-4">
          <img
            src="/brand/logo/logo.svg"
            alt="MUUMORIA"
            className="w-full h-full object-contain"
          />
        </div>
        <h2 className="text-xl font-brand font-bold text-[#F8F2DC] tracking-wider">MUUMORIA</h2>
        <p className="text-sm text-[#F8F2DC]/80 mt-1 max-w-sm">
          Inicializando base de datos ganadera offline-first...
        </p>
      </div>
    );
  }

  // Core App UI Content
  const appContent = (
    <FarmProvider value={farmContextValue}>
      <div className="min-h-screen bg-[#FAF6EF] flex antialiased">
        {/* Left Sidebar (Desktop sticky + Mobile drawer) */}
        <Sidebar
          currentTab={currentTab}
          onSelectTab={handleSelectTab}
          onOpenCreateFarm={() => {
            setFarmToEdit(null);
            setIsCreateFarmOpen(true);
          }}
          onEditFarm={(farm) => {
            setFarmToEdit(farm);
            setIsCreateFarmOpen(true);
          }}
          onOpenBilling={() => entitlementState?.openPricingModal()}
          onOpenTeamSync={() => {
            setTeamSyncInitialTab(conflictAlertCount > 0 ? 'conflicts' : 'team');
            setIsTeamSyncOpen(true);
          }}
          conflictAlertCount={conflictAlertCount}
          isMobileOpen={isMobileMenuOpen}
          onCloseMobile={() => setIsMobileMenuOpen(false)}
          counts={{
            animals: displayedAnimals.length,
            pregnant: pregnantCount,
            milking: milkingCount,
            pastures: displayedPastures.length
          }}
        />

        {/* Right Column: Topbar + Main Content */}
        <div className="flex-1 flex flex-col min-w-0 pb-24 md:pb-8">
          <Navbar
            onOpenCreateFarm={() => setIsCreateFarmOpen(true)}
            currentTab={currentTab}
            onOpenAlerts={() => setIsAlertsOpen(true)}
            onOpenShare={() => setIsShareOpen(true)}
            onOpenScanner={() => setIsChipScannerOpen(true)}
            alertCount={smartAlerts.length}
            onOpenStageConfig={() => setIsStageConfigOpen(true)}
            onOpenAi={() => setIsAiOpen(true)}
            onOpenBackup={() => setIsBackupOpen(true)}
            onOpenBulk={() => setIsBulkOpen(true)}
            onOpenMobileTester={isNativeApp ? undefined : () => setIsMobileTesterOpen(true)}
            onOpenAuth={() => setIsAuthModalOpen(true)}
            onOpenAccount={() => setIsAccountModalOpen(true)}
            isSimulatedMobile={activeDevice !== 'none'}
            onOpenMobileMenu={() => setIsMobileMenuOpen(true)}
            globalSearch={globalSearch}
            onGlobalSearchChange={(val) => {
              setGlobalSearch(val);
              if (val.trim() && currentTab !== 'animals') {
                setCurrentTab('animals');
              }
            }}
            onGlobalSearchSubmit={() => {
              if (currentTab !== 'animals') setCurrentTab('animals');
            }}
          />

          <main className="flex-1 max-w-[1280px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6 space-y-5 min-w-0">

          {/* Offline Grace Warning or Read-Only Mode Notice (Non-Blocking) */}
          {(entitlementState?.isReadOnly || entitlementState?.offlineState === 'grace_warning') && (
            <div className="bg-[#FBE4DF] border border-[#F2C0B6] rounded-[16px] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center space-x-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[#FFFDF9] text-[#9B3321] flex items-center justify-center shrink-0">
                  <WifiOff className="w-4 h-4" />
                </div>
                <div className="min-w-0 text-xs text-[#9B3321]">
                  <p className="font-bold">
                    {entitlementState.isReadOnly
                      ? 'Modo solo lectura · Conecta a internet para verificar tu licencia'
                      : `Aviso offline · Te quedan ${entitlementState.daysRemainingOffline} días de gracia`}
                  </p>
                  <p className="text-[11px] opacity-90">
                    Puedes consultar todo tu hato y exportar respaldos o Excel en cualquier momento.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => entitlementState.openReminderModal()}
                className="h-8 px-3.5 rounded-[10px] bg-[#9B3321] text-[#FFFDF9] text-xs font-semibold shrink-0"
              >
                Verificar licencia
              </button>
            </div>
          )}

          {/* Friendly Cloud Backup Prompt for Unauthenticated Users */}
          {!authState?.isAuthenticated && !isAuthBannerDismissed && (
            <div className="bg-[#FFFDF9] border border-[#E8E0D0] rounded-[16px] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-[0_2px_8px_rgba(0,0,0,0.03)]">
              <div className="flex items-center space-x-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[#F9E6DD] text-[#C8602F] flex items-center justify-center shrink-0">
                  <Cloud className="w-4 h-4" strokeWidth={1.8} />
                </div>
                <div className="min-w-0 text-xs">
                  <p className="font-semibold text-[#173B33]">
                    Protege tu hato en la nube
                  </p>
                  <p className="text-[#6B7A74] truncate sm:whitespace-normal">
                    Tus cambios están guardados solo en este dispositivo. Inicia sesión gratis para respaldarlos y acceder desde cualquier lugar.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setTeamSyncInitialTab('join');
                    setIsTeamSyncOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-[10px] border border-[#D4CBB8] bg-[#FAF6EF] hover:bg-[#F1EADB] text-[#173B33] text-xs font-semibold transition-colors"
                >
                  <span>Tengo código</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsAuthModalOpen(true)}
                  className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-[10px] bg-[#C8602F] hover:bg-[#B15226] text-[#FFFDF9] text-xs font-semibold transition-colors"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Iniciar sesión</span>
                </button>
                <button
                  type="button"
                  aria-label="Cerrar aviso"
                  onClick={() => {
                    setIsAuthBannerDismissed(true);
                    try {
                      sessionStorage.setItem('mm_auth_banner_dismissed', '1');
                    } catch {
                      // ignore
                    }
                  }}
                  className="p-1.5 rounded-lg text-[#6B7A74] hover:text-[#173B33] hover:bg-[#FAF6EF]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
          
          {/* Role Tailored Interactive Banner (Zootecnista, Inversionista, Veterinario, Mayordomo) */}
          <RoleDashboardBanner
            currentRole={currentRole}
            onOpenStageConfig={() => setIsStageConfigOpen(true)}
            onSelectTab={handleSelectTab}
            onOpenCreateFarm={() => {
              setFarmToEdit(null);
              setIsCreateFarmOpen(true);
            }}
            onEditFarm={(farm) => {
              setFarmToEdit(farm);
              setIsCreateFarmOpen(true);
            }}
            withdrawalCount={activeWithdrawalCount}
            transitionCount={stageCandidates.length}
          />

          {/* Conditional Views based on Tab & Role */}
          {currentRole === 'investor' && currentTab === 'finance' ? (
            <InvestorPortfolioView
              farms={farms}
              animals={displayedAnimals}
              financials={displayedFinances}
              milkings={displayedMilking}
              weights={displayedWeights}
              selectedFarmId={selectedFarmId}
            />
          ) : (
            <>
              {currentTab === 'home' && (
                <DailyOperationsDashboard
                  farm={currentFarmObj}
                  isGlobal={isGlobal}
                  currentRole={currentRole}
                  animals={displayedAnimals}
                  lots={displayedLots}
                  pastures={displayedPastures}
                  milkingRecords={displayedMilking}
                  weightRecords={displayedWeights}
                  reproEvents={displayedReproEvents}
                  healthRecords={displayedHealth}
                  financialRecords={displayedFinances}
                  smartAlerts={smartAlerts}
                  onNavigateTab={handleSelectTab}
                  onOpenCreateAnimal={() => setIsCreateAnimalOpen(true)}
                  onOpenBulk={() => setIsBulkOpen(true)}
                  onOpenScanner={() => setIsChipScannerOpen(true)}
                  onOpenBackup={() => setIsBackupOpen(true)}
                  onOpenAlerts={() => setIsAlertsOpen(true)}
                />
              )}

              {currentTab === 'pastures' && (
                <PasturesDashboard
                  pastures={displayedPastures}
                  lots={displayedLots}
                  animals={displayedAnimals}
                  farm={currentFarmObj}
                  currentFarmId={selectedFarmId}
                  onRefresh={loadDatabaseState}
                  onExportExcel={async () => {
                    const { ExcelService } = await import('./services/excelService');
                    await ExcelService.exportPasturesToExcel(displayedPastures);
                  }}
                  onExportPdf={async () => {
                    const { exportTableToPdf } = await import('./services/reportExportService');
                    exportTableToPdf({
                      title: 'Potreros, Praderas y Rotaciones',
                      farmName: isGlobal ? 'Todas las Fincas' : currentFarmObj?.name || 'Hacienda',
                      columns: ['Potrero', 'Área (ha)', 'Cerca', 'Forraje', 'Capacidad (UGG)', 'Estado'],
                      rows: displayedPastures.map(p => [
                        p.name,
                        p.areaHectares,
                        p.fencingType || 'fixed',
                        p.grassType,
                        p.capacityAnimalUnits,
                        p.status,
                      ]),
                    });
                  }}
                />
              )}

              {currentTab === 'animals' && (
                <AnimalList
                  animals={displayedAnimals}
                  lots={displayedLots}
                  farms={farms}
                  currentFarmId={selectedFarmId}
                  externalSearch={globalSearch}
                  onSelectAnimal={animal => setSelectedAnimalForDetail(animal)}
                  onOpenCreate={() => setIsCreateAnimalOpen(true)}
                  onOpenBulk={() => setIsBulkOpen(true)}
                  onOpenScanner={() => setIsChipScannerOpen(true)}
                  onOpenVisualSearch={() => setIsVisualSearchOpen(true)}
                />
              )}

              {currentTab === 'reproduction' && (
                <ReproductionDashboard
                  animals={displayedAnimals}
                  reproEvents={displayedReproEvents}
                  inventoryItems={displayedInventory}
                  onRefresh={loadDatabaseState}
                />
              )}

              {currentTab === 'milking' && (
                <MilkRecordsView
                  milkings={displayedMilking}
                  animals={displayedAnimals}
                  currentFarmId={selectedFarmId}
                  farms={farms}
                  onRefresh={loadDatabaseState}
                />
              )}

              {currentTab === 'weights' && (
                <WeightRecordsView
                  weights={displayedWeights}
                  animals={displayedAnimals}
                  currentFarmId={selectedFarmId}
                  onRefresh={loadDatabaseState}
                />
              )}

              {currentTab === 'finance' && canRoleViewFinances(currentRole) && (
                <FinancialDashboard
                  financials={displayedFinances}
                  milkings={displayedMilking}
                  weights={displayedWeights}
                  animals={displayedAnimals}
                  reproEvents={displayedReproEvents}
                  onRefresh={loadDatabaseState}
                />
              )}

              {currentTab === 'health' && (
                <HealthRecordsView
                  healthRecords={displayedHealth}
                  animals={displayedAnimals}
                  inventoryItems={displayedInventory}
                  healthSchedules={displayedHealthSchedules}
                  currentFarmId={selectedFarmId}
                  onRefresh={loadDatabaseState}
                />
              )}

              {currentTab === 'inventory' && (
                <InventoryDashboard
                  items={displayedInventory}
                  farm={currentFarmObj}
                  currentFarmId={selectedFarmId}
                  onRefresh={loadDatabaseState}
                />
              )}

              {currentTab === 'nutrition' && (
                <NutritionAndStaffDashboard
                  farm={currentFarmObj}
                  currentFarmId={selectedFarmId}
                  lots={displayedLots}
                  nutritionPlans={displayedNutrition}
                  staffTasks={displayedTasks}
                  smartAlerts={smartAlerts}
                  onRefresh={loadDatabaseState}
                />
              )}

              {currentTab === 'calculators' && (
                <CalculatorsHub
                  animals={displayedAnimals}
                  pastures={displayedPastures}
                  farm={currentFarmObj}
                  onRefresh={loadDatabaseState}
                />
              )}

              {currentTab === 'compliance' && (
                <IcaTraceabilityView
                  farm={currentFarmObj}
                  animals={displayedAnimals}
                  onRefresh={loadDatabaseState}
                />
              )}

              {currentTab === 'ecosystem' && (
                <EcosystemDashboard
                  farm={currentFarmObj}
                  animals={displayedAnimals}
                  pastures={displayedPastures}
                  milkings={displayedMilking}
                  weights={displayedWeights}
                  smartAlerts={smartAlerts}
                  onRefresh={loadDatabaseState}
                />
              )}

              {currentTab === 'zootechnician' && (
                <ZootechnicianDashboard
                  animals={displayedAnimals}
                  weights={displayedWeights}
                  milkings={displayedMilking}
                  reproEvents={displayedReproEvents}
                  lots={displayedLots}
                  onOpenStageConfig={() => setIsStageConfigOpen(true)}
                  onSelectAnimal={animal => setSelectedAnimalForDetail(animal)}
                />
              )}

              {currentTab === 'admin' && Boolean(authState?.user?.isAdmin) && (
                <AdminPanelView />
              )}
            </>
          )}

          {/* Bottom AI Assistant Bar */}
          <AiAssistantBar
            onSubmitPrompt={(prompt) => {
              setAiInitialPrompt(prompt || undefined);
              setIsAiOpen(true);
            }}
          />

        </main>
        </div>

      {/* Mobile Bottom Tab Bar (Visible on mobile screens) */}
      <MobileTabBar
        currentTab={currentTab}
        onSelectTab={handleSelectTab}
        onOpenCreateAnimal={() => setIsCreateAnimalOpen(true)}
        onOpenVisualSearch={() => setIsVisualSearchOpen(true)}
        onOpenAi={() => setIsAiOpen(true)}
        onOpenBackup={() => setIsBackupOpen(true)}
        onOpenBulk={() => setIsBulkOpen(true)}
        onOpenMobileTester={isNativeApp ? undefined : () => setIsMobileTesterOpen(true)}
        onOpenAlerts={() => setIsAlertsOpen(true)}
        onOpenShare={() => setIsShareOpen(true)}
        onOpenScanner={() => setIsChipScannerOpen(true)}
        alertCount={smartAlerts.length}
        counts={{
          animals: displayedAnimals.length,
          pregnant: pregnantCount,
          milking: milkingCount
        }}
      />

      {/* Global Modals */}
      {selectedAnimalForDetail && (
        <AnimalDetailModal
          animal={selectedAnimalForDetail}
          animals={displayedAnimals}
          lot={displayedLots.find(l => l.id === selectedAnimalForDetail.lotId)}
          lots={displayedLots}
          farms={farms}
          financials={displayedFinances}
          onClose={() => setSelectedAnimalForDetail(null)}
          onRefresh={loadDatabaseState}
        />
      )}

      {isCreateAnimalOpen && (
        <CreateAnimalModal
          lots={displayedLots}
          farms={farms}
          animals={displayedAnimals}
          currentFarmId={selectedFarmId}
          onClose={() => setIsCreateAnimalOpen(false)}
          onCreated={() => {
            setIsCreateAnimalOpen(false);
            loadDatabaseState();
          }}
          onOpenScanner={cb => {
            setChipScanCallback(() => cb);
            setIsChipScannerOpen(true);
          }}
        />
      )}

      {isCreateFarmOpen && (
        <CreateFarmModal
          farmToEdit={farmToEdit}
          isOnboardingStep={isOnboardingFarmStep}
          onClose={async () => {
            setIsCreateFarmOpen(false);
            setFarmToEdit(null);
            if (isOnboardingFarmStep) {
              setIsOnboardingFarmStep(false);
              await ensureCleanDefaultFarm();
              await loadDatabaseState();
            }
          }}
          onCreated={savedFarm => {
            setIsCreateFarmOpen(false);
            setFarmToEdit(null);
            setIsOnboardingFarmStep(false);
            setSelectedFarmId(savedFarm.id);
            setCurrentTab('animals');
            loadDatabaseState();
          }}
        />
      )}

      {isVisualSearchOpen && (
        <VisualSearchModal
          animals={displayedAnimals}
          onClose={() => setIsVisualSearchOpen(false)}
          onSelectAnimal={animal => {
            setIsVisualSearchOpen(false);
            setSelectedAnimalForDetail(animal);
          }}
        />
      )}

      {isBulkOpen && (
        <React.Suspense fallback={null}>
          <BulkManagerModal
            lots={displayedLots}
            animals={displayedAnimals}
            pastures={displayedPastures}
            currentFarmId={selectedFarmId}
            onClose={() => setIsBulkOpen(false)}
            onImportCompleted={() => {
              setIsBulkOpen(false);
              loadDatabaseState();
            }}
            onBatchCompleted={loadDatabaseState}
          />
        </React.Suspense>
      )}

      {isAiOpen && (
        <React.Suspense fallback={null}>
          <CattleAiChatModal
            farmId={selectedFarmId}
            initialPrompt={aiInitialPrompt}
            onClose={() => {
              setIsAiOpen(false);
              setAiInitialPrompt(undefined);
            }}
            onNavigateToTab={(tab: string) => {
              setIsAiOpen(false);
              setAiInitialPrompt(undefined);
              if (['home', 'pastures', 'animals', 'reproduction', 'milking', 'weights', 'finance', 'health', 'inventory', 'nutrition', 'calculators', 'compliance', 'ecosystem'].includes(tab)) {
                setCurrentTab(tab as AppTab);
              }
            }}
          />
        </React.Suspense>
      )}

      {isBackupOpen && (
        <BackupRestoreModal
          onClose={() => setIsBackupOpen(false)}
          onRestored={() => {
            loadDatabaseState();
          }}
        />
      )}

      {/* Stage Transition Configuration Modal */}
      {isStageConfigOpen && (
        <StageTransitionModal
          farm={currentFarmObj}
          animals={displayedAnimals}
          onClose={() => setIsStageConfigOpen(false)}
          onUpdated={() => {
            loadDatabaseState();
          }}
        />
      )}

      {/* Smart Alerts Center Modal */}
      {isAlertsOpen && (
        <SmartAlertsModal
          alerts={smartAlerts}
          onClose={() => setIsAlertsOpen(false)}
          onNavigateTab={tab => {
            setIsAlertsOpen(false);
            if (['home', 'pastures', 'animals', 'reproduction', 'milking', 'weights', 'finance', 'health', 'inventory', 'nutrition', 'calculators', 'compliance', 'ecosystem'].includes(tab)) {
              setCurrentTab(tab as AppTab);
            }
          }}
        />
      )}

      {/* Share and Feedback Modal (Roadmap Fase 3) */}
      {isShareOpen && (
        <ShareAndFeedbackModal
          farms={farms}
          animals={displayedAnimals}
          currentFarmId={selectedFarmId}
          onClose={() => setIsShareOpen(false)}
        />
      )}

      {/* Universal Chip Scanner Modal */}
      <UniversalChipScannerModal
        isOpen={isChipScannerOpen}
        onClose={() => {
          setIsChipScannerOpen(false);
          setChipScanCallback(null);
        }}
        animals={displayedAnimals}
        onSelectAnimal={animal => {
          setSelectedAnimalForDetail(animal);
          setIsChipScannerOpen(false);
          setChipScanCallback(null);
        }}
        onScannedCode={code => {
          if (chipScanCallback) {
            chipScanCallback(code);
            setIsChipScannerOpen(false);
            setChipScanCallback(null);
          }
        }}
      />

      {/* Pilot Welcome Onboarding (Roadmap Fase 2) */}
      {isWelcomeOpen && (
        <WelcomePilotModal
          isAuthenticated={authState?.isAuthenticated}
          onClose={() => setIsWelcomeOpen(false)}
          onStartDemo={handleStartDemo}
          onStartClean={handleStartClean}
          onOpenAuth={() => setIsAuthModalOpen(true)}
        />
      )}

      {/* Auth & Account Security Modals */}
      {isAuthModalOpen && (
        <React.Suspense fallback={null}>
          <AuthModal onClose={() => setIsAuthModalOpen(false)} />
        </React.Suspense>
      )}

      {isAccountModalOpen && (
        <React.Suspense fallback={null}>
          <AccountSecurityModal onClose={() => setIsAccountModalOpen(false)} />
        </React.Suspense>
      )}

      {isTeamSyncOpen && (
        <React.Suspense fallback={null}>
          <TeamAndSyncModal
            isOpen={isTeamSyncOpen}
            initialTab={teamSyncInitialTab}
            onClose={() => setIsTeamSyncOpen(false)}
          />
        </React.Suspense>
      )}

      {/* Billing Plans & Offline License Modals */}
      {entitlementState?.isPricingOpen && (
        <React.Suspense fallback={null}>
          <PricingPlansModal
            onClose={() => entitlementState.closePricingModal()}
            onOpenAuth={() => setIsAuthModalOpen(true)}
          />
        </React.Suspense>
      )}

      {entitlementState?.isReminderOpen && (
        <React.Suspense fallback={null}>
          <OfflineLicenseReminderModal
            onClose={() => entitlementState.closeReminderModal()}
            onOpenPricing={() => entitlementState.openPricingModal()}
            onOpenBackup={() => setIsBackupOpen(true)}
          />
        </React.Suspense>
      )}

      {/* Mobile Tester Drawer */}
      {!isNativeApp && isMobileTesterOpen && (
        <React.Suspense fallback={null}>
          <MobileTesterDrawer
            isOpen={isMobileTesterOpen}
            onClose={() => setIsMobileTesterOpen(false)}
            activeDevice={activeDevice}
            onSelectDevice={dev => setActiveDevice(dev)}
            farms={farms}
            onRefreshData={loadDatabaseState}
          />
        </React.Suspense>
      )}
      </div>
    </FarmProvider>
  );

  return (
    <DeviceSimulatorFrame
      activeDevice={activeDevice}
      onExit={() => setActiveDevice('none')}
      onOpenQaDrawer={() => setIsMobileTesterOpen(true)}
    >
      {appContent}
    </DeviceSimulatorFrame>
  );
};

export default App;

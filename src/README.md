# Application Source Root (`src/`) Blueprint

## System Overview
Root source directory for **MUUMORIA**, an offline-first cattle and livestock management PWA. Primary data flows from UI views (`components`) through domain engines (`services`) and React state providers (`context`) into client-side IndexedDB (`db`, with atomic `syncOutbox` writes), which synchronizes asynchronously (`sync`) with `/api/*` endpoints.

## Local Interface & Invariants
- `App` (`App.tsx:App`): Top-level router intercepting public legal routes (`/privacidad`, `/privacy`, `/terminos`, `/terms`) via `resolveLegalRoute` before mounting `MainApp`.
- `MainApp` (`App.tsx:MainApp`): Core application orchestrator managing active farm selection, tab routing (`AppTab`), UI role switching (`UserRole`), modal visibility, onboarding flow (`WelcomePilotModal` -> `CreateFarmModal`), and `DeviceSimulatorFrame` wrapping.
- `pwaManager` (`pwa.ts:pwaManager`): Singleton `PwaManager` capturing install-prompt events, registering `/sw.js` in production builds, and notifying install-prompt subscribers.
- `main.tsx` (`main.tsx`): Mounts `<AuthProvider><App /></AuthProvider>` into `#root` inside `React.StrictMode` after invoking `pwaManager.registerServiceWorker()`.
- **Local Invariants**:
  - Public legal routes render `LegalPageView` without requiring login or mounting `MainApp` onboarding modals, though `AuthProvider` still initializes in the background from `main.tsx` (`App.tsx:App`, `main.tsx`).
  - `MainApp` awaits `AuthProvider` tenant readiness (`isTenantReady`, `tenantVersion`) before running `init()` and rebinds Dexie `useLiveQuery` subscriptions after tenant switches, with a 4000 ms initialization safety timeout (`App.tsx:MainApp`).
  - UI reactivity is driven solely by Dexie `useLiveQuery` subscriptions partitioned by active tenant and farm; legacy `loadDatabaseState` / `onRefresh` callbacks are no-ops (`App.tsx:MainApp`).
  - `MainApp` gates `AdminPanelView` in the UI via the server-issued `AuthUser.isAdmin` claim (`App.tsx:MainApp`), while actual data access is enforced server-side by `/api/admin/*`.
- **Local Side Effects**:
  - Registers `popstate` listeners and mutates `window.history.pushState` on legal route exit (`App.tsx:App`).
  - Upgrades missing or legacy SVG `photoUrl` records in `db.animals` via `saveEntityWithOutbox` + `resolveAnimalPhoto` and pre-warms lazy modal chunks via `requestIdleCallback` / `setTimeout` (`App.tsx:MainApp`).

## Subdirectories & System Boundaries
- [components](./components/README.md) - Modular presentation components, modals, dashboards, legal views, and UI design-system primitives.
- [context](./context/README.md) - React context providers for authenticated user sessions, CSRF-aware API fetching, multi-tenant IndexedDB switching, and active farm/role selection.
- [db](./db/README.md) - Client-side Dexie.js IndexedDB storage engine with multi-tenant database isolation, atomic outbox mutations, JSON backup/restore, and clean/demo seeding.
- [services](./services/README.md) - Domain calculation services, AI herd/external assistant, smart alerts, Excel import/export, financial unit economics, GPS geofencing, reproduction, stage transitions, breed photos, and client-side visual search.
- [sync](./sync/README.md) - Offline-first outbox synchronization engine coordinating batched push/pull sync with cloud endpoints and Last-Write-Wins conflict resolution.
- [types](./types/README.md) - Canonical domain models, database entity schemas, and TypeScript interfaces.
- [utils](./utils/README.md) - Shared browser utilities for ISO date arithmetic, prefixed ID generation, and Web Audio API acoustic feedback.

## Global Invariants
- **Transactional Outbox & Reconciliation**: Domain mutations (including `photoUrl` upgrades) persist atomically to IndexedDB and enqueue a `syncOutbox` record via `saveEntityWithOutbox` (or `syncEngine.bulkQueueActions` for batch imports/transitions). Destructive resets (`clearAllDatabaseForFreshStart`) and backup restores (`restoreFromBackup`) atomically clear `db.syncOutbox` and reset the cloud sync cursor via `syncEngine.resetSyncCursor()`.
- **Logical Tenant Isolation & Readiness**: IndexedDB databases are partitioned by authenticated `userId` via `switchDatabaseTenant` while active (unencrypted at rest on the device). `AuthProvider` owns `syncEngine` periodic sync lifecycle and exposes `isTenantReady` / `tenantVersion` so `MainApp` initializes only after tenant switching completes.
- **Cross-Tab Concurrency**: `switchDatabaseTenant` and `SyncEngine.triggerSync` serialize across browser tabs using `navigator.locks` (with graceful in-memory fallback) and coordinate status via `BroadcastChannel`.
- **Authorization & Token Hygiene**: `UserRole` in `FarmContext` is strictly a UI presentation filter and confers no authorization (`AdminPanelView` is gated by the server-issued `AuthUser.isAdmin` claim and enforced server-side by `/api/admin/*`); session tokens never touch `localStorage`/`sessionStorage`, API mutations attach `X-CSRF-Token`, and `/sw.js` keeps `/api/*` endpoints `network-only`.

## Global Side Effects
- **Browser Storage & Service Worker**: Persists domain data in per-tenant IndexedDB databases, session/sync/UI state in browser storage (details in [context/README.md](./context/README.md) and [db/README.md](./db/README.md)), and registers `/sw.js` in production.
- **Network & Hardware APIs**: Issues requests to `/api/auth/*`, `/api/account/*`, `/api/admin/*`, `/api/sync/*`, and `/api/ai/chat`; optionally accesses geolocation, camera, Web NFC, `BarcodeDetector`, and `AudioContext`.

## System Verification
- Run: `npm run check`

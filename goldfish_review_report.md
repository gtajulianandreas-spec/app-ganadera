# Goldfish Review Report — `src/README.md` (Round 1)

**Target:** `src/README.md` (`full file`, lines 1–40)  
**Reviewers (`completed`):** `egm-design` (Design Critic), `egm-codebase-details` (Codebase Details), `egm-zoom-out` (Zoom Out), `egm-structural` (Structural)  
**Round 1 Status:** **Not Clean** (2 `🔴 Blocker`, 8 `🟡 Major`, 4 `🟢 Nit`)

---

## Consolidated Findings

### 🔴 Blockers
- **`design-1-1` (`egm-design` · L13, L30 / `App.tsx`):** Race condition & missing readiness barrier between `switchDatabaseTenant` in `AuthProvider` and `MainApp` `init()` (`ensureCleanDefaultFarm`, photo upgrade, `syncEngine.startPeriodicSync`). `syncEngine` lifecycle is split between `AuthProvider` and `MainApp`.
  - **Resolution (`PROPOSE FIX` in doc + Code Follow-up):** Qualify `src/README.md` to state the current lifecycle split accurately and record the tenant-readiness barrier as an active architectural hardening item (or refactor `AuthProvider` to expose `isTenantReady` and own `syncEngine` lifecycle).
- **`design-1-2` (`egm-design` · L29 / `App.tsx`):** `App.tsx` mutates `db.animals.update(...)` directly for legacy SVG photo upgrades without enqueuing `syncOutbox`, and `restoreFromBackup` / `clearAllDatabaseForFreshStart` lack a documented sync-cursor (`ag_sync_seq_<userId>`) and outbox reconciliation contract.
  - **Resolution (`PROPOSE FIX` in doc + Code Follow-up):** Document local-only migration exceptions and the required outbox/cursor reset contract for destructive/restore operations.

### 🟡 Majors
- **`design-1-3` (`egm-design` · L8, L28–32 / `App.tsx`):** `UserRole` in `FarmContext` is a client-side UI persona filter (defaults to `'admin'`), while `AdminPanelView` is gated on a hardcoded email in `App.tsx`. `src/README.md` should explicitly distinguish UI role switching from server-enforced RBAC.
- **`design-1-4` (`egm-design` · L24, L30, L35):** `SyncEngine.isSyncing` and `switchDatabaseTenant` `switchLock` are per-tab in-memory locks; concurrent tabs can race on `syncOutbox`, `ag_sync_seq_<userId>`, and IndexedDB upgrades without `navigator.locks` / `BroadcastChannel`.
- **`design-1-5` (`egm-design` · L30, L35):** Overstated shared-device isolation claim ("prevents cross-account data leakage"): IndexedDB databases remain unencrypted on disk after logout, `ag_user_profile_snapshot` and UI flags sit in `localStorage`, and `/sw.js` `network-only` policy for `/api/*` is omitted.
- **`design-1-6` (`egm-design` · L12 / `main.tsx`):** Public legal routes (`/privacidad`, `/terminos`) skip `MainApp`, but `main.tsx` still wraps `<App />` in `<AuthProvider>`, triggering background `/api/auth/session` and tenant setup on mount.
- **`zoom_out-1-1` (`egm-zoom-out` · L3–4, L19–26):** `System Overview` lacks MUUMORIA's domain purpose (offline-first livestock management PWA) and primary high-level data flow (`components -> context/services -> db -> sync -> /api/*`).
- **`zoom_out-1-2` (`egm-zoom-out` · L9, L13, L17, L35):** Altitude drop: root blueprint lists low-level storage key names (`mm_auth_banner_dismissed`, `has_seen_pilot_welcome`, etc.) and inline expressions (`'anon'`, `import.meta.env.PROD`) that belong in module docs.
- **`zoom_out-1-3` (`egm-zoom-out` · L32):** Ley 1581/2012 checkbox invariant is a UI-component concern (`components/auth/README.md`), not a root `src/` architectural invariant.
- **`codebase-1-1` (`egm-codebase-details` · L11–17):** `Local Invariants` / `Local Side Effects` omit `MainApp`'s 4000ms init safety timeout, `syncEngine` periodic sync start/stop, legacy SVG photo upgrade on `db.animals`, and idle pre-warming of lazy modal chunks.

### 🟢 Nits
- **`design-1-7` (`egm-design` · L8, L13):** Note that UI reactivity is driven solely by Dexie `useLiveQuery` (`loadDatabaseState` is a legacy no-op).
- **`zoom_out-1-4` (`egm-zoom-out` · L15–17 vs L34–37):** Remove duplicate listing of browser storage and `/sw.js` registration between Local and Global Side Effects.
- **`codebase-1-2` (`egm-codebase-details` · L17):** `MainApp` only reads `has_seen_pilot_welcome`; `WelcomePilotModal` writes it.
- **`structural-1-1` (`egm-structural` · L7–17):** Replace ambiguous bracketed citations `([App.tsx:App])` with backticked citations `` (`App.tsx:App`) `` or valid Markdown links.

---

# Goldfish Review Report — `src/README.md` (Round 2)

**Reviewers (`completed`):** `egm-design` (No findings), `egm-zoom-out` (No findings), `egm-codebase-details` (1 `🟢 Nit`), `egm-structural` (1 `🟡 Major`, 1 `🟢 Nit`)  
**Round 2 Status:** **Not Clean** (0 `🔴 Blocker`, 1 `🟡 Major`, 2 `🟢 Nit`)

- **`structural-2-1` (`🟡 Major` · L38–42):** `## Known Architectural Risks & Hardening Targets` is a non-template H2 section in `Repository Root Blueprint`. Fold those boundary constraints into `## Global Invariants` and remove the extra H2.
- **`structural-2-2` (`🟢 Nit` · L35):** Convert `context/README.md` and `db/README.md` into relative Markdown links (`[context/README.md](./context/README.md)` and `[db/README.md](./db/README.md)`).
- **`codebase-2-1` (`🟢 Nit` · L18):** Clarify that `MainApp` upgrades **missing or** legacy SVG `photoUrl` records in `db.animals` via `resolveAnimalPhoto`.

---

# Goldfish Review Report — `src/README.md` (Round 3)

**Reviewers (`completed`):** `egm-design` (No findings), `egm-codebase-details` (No findings), `egm-zoom-out` (No findings), `egm-structural` (No findings)  
**Round 3 Status:** **Clean Round** (`0` 🔴 Blocker, `0` 🟡 Major, `0` 🟢 Nit)

---

# Goldfish Review Report — `src/README.md` (Round 4 — Confirmation)

**Reviewers (`completed`):** `egm-design` (No findings), `egm-codebase-details` (No findings), `egm-zoom-out` (No findings), `egm-structural` (No findings)  
**Round 4 Status:** **Clean Round** (`0` 🔴 Blocker, `0` 🟡 Major, `0` 🟢 Nit)  
**Loop Outcome:** **Converged** (2 consecutive clean rounds: Round 3 & Round 4)

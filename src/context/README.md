# Context Providers & Session State

## Overview
Provides React context providers for managing authenticated user sessions, offline status, and multi-tenant database switching (`AuthProvider`), as well as active farm and user role selection (`FarmProvider`).

## Interface
- `AuthProvider`, `useAuth`, `useOptionalAuth`: Session provider and hooks for authentication, registration, password reset, email verification, and CSRF-aware `apiFetch` (`[AuthContext.tsx:AuthProvider]`, `[AuthContext.tsx:useAuth]`, `[AuthContext.tsx:useOptionalAuth]`).
- `AuthUser`, `AuthIdentityInfo`, `PrivacyConsentSummary`, `RegisterPayload`: Session and registration payload types (`[AuthContext.tsx:AuthUser]`, `[AuthContext.tsx:AuthIdentityInfo]`, `[AuthContext.tsx:PrivacyConsentSummary]`, `[AuthContext.tsx:RegisterPayload]`).
- `FarmProvider`, `useFarmContext`: Provider and hook exposing active farm selection, herd list, and role state (`[FarmContext.tsx:FarmProvider]`, `[FarmContext.tsx:useFarmContext]`).
- `FarmContextValue`, `FarmProviderProps`: Context value and provider prop contracts (`[FarmContext.tsx:FarmContextValue]`, `[FarmContext.tsx:FarmProviderProps]`).

## Invariants
- `[AuthContext.tsx:useAuth]` throws an error if invoked outside `[AuthContext.tsx:AuthProvider]`.
- `[FarmContext.tsx:useFarmContext]` throws an error if invoked outside `[FarmContext.tsx:FarmProvider]`.
- `[AuthContext.tsx:AuthProvider]` attaches `X-CSRF-Token` from the `ag_csrf` cookie on `POST`, `PATCH`, `PUT`, and `DELETE` requests via `apiFetch`, and strips `verify_token`, `reset_token`, and `auth_error` query parameters from the URL on mount.
- `[AuthContext.tsx:AuthProvider]` partitions IndexedDB per authenticated user via `switchDatabaseTenant(user?.id ?? null)` and configures `syncEngine.configureCloudSync`.

## Side Effects
- `[AuthContext.tsx:AuthProvider]` reads and writes `ag_user_profile_snapshot` in `localStorage`, mutates browser history via `window.history.replaceState`, registers `online`/`offline` `window` listeners, issues `/api/auth/*` `fetch` requests, switches IndexedDB tenants, and triggers `syncEngine.triggerSync()`.
- `[FarmContext.tsx:FarmProvider]` has no side effects.

## Verification
- Run: `npm run check`

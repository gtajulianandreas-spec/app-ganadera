# Phased Billing, Licensing & Multi-Platform Paywall Architecture

* **Author:** gtajulianandreas-spec
* **Date:** 2026-12-01

## Overview

Architecture for **MUUMORIA**'s phased payment interface, subscription catalog, and offline-first licensing across Web (desktop and mobile browsers) and native mobile app stores (Google Play / Apple App Store via Capacitor). Supports **Monthly**, **Annual**, and **Lifetime** tiers priced fairly in **COP** (Colombia) and **USD** (global) through a configurable backend catalog, starting with a time-bounded promotional free access phase. Entitlements belong to the farm owner account and are inherited by invited farm members, backed by a **7-day offline grace period** that transitions safely to **read-only mode** (preserving reads and exports) with a non-destructive connectivity reminder.

## Analysis

### 1. Platform Compliance & Runtime Realities (Capacitor + Vercel)
Auditing `package.json`, `capacitor.config.json`, `api/README.md`, and `api/_lib/http.ts` surfaced four concrete constraints:
* **App Store & Google Play Anti-Steering Trap (Guideline 3.1.1):** Because `dist/` is bundled inside native shells (`capacitor.config.json`), shipping Web checkout links, upgrade CTAs pointing to external URLs, or "Manage on Web" steering inside Phase 1/2 native binaries triggers store rejection. Native builds must gate billing UI by platform (`Capacitor.isNativePlatform()`): native apps show only neutral plan/promo status until Phase 3 native IAP (`StoreKit 2` / `Google Play Billing`) + a mandatory **Restore Purchases** button are integrated.
* **Legacy `capacitor.config.json` & Native WebView Auth:** `capacitor.config.json` currently uses legacy `com.appganadera.pro` / `APP GANADERA` branding and `#15803d` splash colors, and `package.json` contains zero `@capacitor/*` or IAP dependencies. Moreover, `AuthContext.tsx` and `sync/engine.ts` hardcode relative `/api/...` paths with cookies and strict `Origin` CSRF checks (`api/_lib/http.ts`), which fail under `capacitor://localhost` / `https://localhost` unless an absolute API base URL and mobile origin/token strategy are configured.
* **Vercel Hobby Function Cap & Commercial ToS:** `api/` already uses **8 of 12** Vercel Hobby functions. All Phase 1–3 endpoints (catalog, checkout, entitlements, native receipt validation, and dual webhooks) must fit inside at most 2 multiplexed entrypoints (e.g., `api/billing/[action].ts` and `api/webhooks/[provider].ts`), with periodic cleanup piggybacked onto `api/internal/cleanup.ts`. Crucially, **Vercel Hobby forbids commercial monetization**, so upgrading to **Vercel Pro** is a hard prerequisite before Phase 2 live charges begin.
* **Webhook Security Bypass Conflict:** Standard API routes enforce session cookies + CSRF headers (`verifyCsrfProtection`), whereas Stripe/Wompi/MercadoPago/Apple/Google webhooks carry no cookies or CSRF tokens. Webhook routes must verify provider cryptographic signatures against the **exact raw HTTP request body** + timestamp window (`<= 5 min`), store idempotent keys in `billing_webhook_events (provider, provider_event_id)`, ignore out-of-order stale events, and execute inside non-user `withTransaction`.

### 2. Contradictions & Cryptographic Offline Enforcement
* **Tamper-Resistant 7-Day Offline Grace vs. Untrusted Client Clocks:** Plain `localStorage` flags or `Date.now()` checks allow trivial clock rollback in rural areas. **Resolution:** Reuse `jose` (already installed in `package.json`) so `/api/auth/session` and `/api/sync/pull` piggyback a server-signed **farm-scoped capability lease** (`Ed25519`/`ES256` JWS with `sub`, `farmId`, `effectiveTier`, `graceEndsAt`, `iat`, `catalogSnapshot`) stored per tenant in Dexie (`v4`). Client logic tracks a monotonic high-water-mark timestamp (`maxObservedClock`) to flag clock rollback without blocking mid-form entry.
* **Subscription Ownership & Server Write Enforcement:** Currently `sync/push.ts` only checks `farm_memberships.role` without checking subscription state or canonical farm billing ownership, and several client write paths (`ExcelService.commitImport`, `restoreFromBackup`, `ensureCleanDefaultFarm`) bypass `saveEntityWithOutbox`. Effective rights must be resolved server-side via `resolveEffectiveEntitlement(userId, farmId)` anchored to a canonical `owner_user_id` on each farm, and `sync/push.ts` + `api/ai/chat.ts` must return a typed `BILLING_READ_ONLY` rejection (never marking legitimate queued offline edits as permanently failed).
* **Configurable COP/USD Catalog vs. Fixed Store SKUs & Lifetime COGS:** StoreKit and Google Play require fixed pre-approved SKUs and prohibit selling "Lifetime" as an auto-renewing subscription (it must be a **Non-Consumable** IAP). **Resolution:** Separate internal logical plans (`tierId`, `entitlementSnapshot`) from provider product IDs via a server-driven catalog adapter. Snapshot granted entitlements onto the purchase row so future price changes never break existing buyers, and attach explicit AI (`gemini-2.5-flash`) + storage quotas to Lifetime tiers to cap unbounded recurring infrastructure COGS.

### 3. Field Ergonomics & Contrarian (YAGNI) Tension
* **Rural UX & Role-Scoped Lockout:** Never interrupt an in-progress milking/weighing form at Hour 168—warn progressively from Day 4 onward via a non-modal banner, allow completing/queuing the active form, guarantee permanent **view, search, and Excel/backup export** in read-only mode (preventing "data hostage" 1-star reviews), and differentiate messages by role so invited workers/vets see *"Farm X read-only — notify owner"* with **no** duplicate checkout button.
* **Cross-Currency & Double-Billing Safety:** Enforce one active subscription per user across Web, Apple, and Google; handle cross-currency moves (`COP` -> `USD`) via period-end cancel + new checkout, and display billing origin (`Managed via Apple / Google / Web`) so users aren't shown broken cancel controls.
* **YAGNI Counter-Argument:** Maintaining two separate automated Web gateways (e.g., Wompi for COP + Stripe for USD) plus custom offline grace machinery during a promotional free period adds heavy surface area before willingness to pay is validated. Using a single Merchant-of-Record (e.g., Paddle/Lemon Squeezy) or validating COP demand with a manual payment link before automating Phase 2 reduces day-one complexity significantly.

## Goals vs. Non-Goals

* **In-Scope Goals:**
  * **Phase 1 (Foundation & GUI):** Responsive desktop/mobile pricing & plan-management GUI, server-driven configurable COP/USD catalog with promotional free window (`promoActive`), PostgreSQL billing/entitlement schema + transactional `billing_audit_logs`, `jose`-signed offline 7-day lease piggybacked on `session` + `sync/pull`, farm-inherited owner resolution, single write-gate in `db/mutations.ts` + `sync/push.ts`, and read-only fallback with export preserved and role-specific connectivity reminder.
  * **Phase 2 (Web Payments):** Verified Web checkout adapter(s) for COP & USD, raw-body cryptographic webhooks with `billing_webhook_events` idempotency, double-billing prevention, and Vercel Pro upgrade.
  * **Phase 3 (App Stores):** Native Capacitor StoreKit 2 (Apple) + Google Play Billing (or RevenueCat) integration, **Restore Purchases**, fixed store SKU mapping, and rebranding `capacitor.config.json` (`muumoria`).
* **Out-of-Scope Non-Goals:**
  * Colombian DIAN electronic invoicing (*facturación electrónica*).
  * Promo/discount coupon engines.
  * Automated self-service financial refunds.
  * Live FX currency conversion inside native app stores.

## Alternatives Weighed

* **Single Merchant-of-Record (Paddle / Lemon Squeezy) vs. Dual Gateways (Wompi COP + Stripe USD):** A single MoR avoids dual webhook adapters and handles global tax + USD/COP card conversion in one integration, though Colombian ranchers often prefer local PSE/Nequi rails (Wompi). **Trade-off to decide before Phase 2:** Start with one MoR or Wompi payment link, adding a second automated gateway only if conversion metrics prove PSE/Nequi vs. international card demand cannot be met by one provider.
* **Zero Paywall Code During Promo vs. Full Phase 1 Skeleton:** Skipping all entitlement tables/UI avoids premature complexity while free, whereas building Phase 1 now lets users see transparent promo countdowns and prepares clean write-gates before launch. **Staged solution:** Ship Phase 1 behind a configurable `ENFORCE_BILLING` flag (`promoActive = true` by default) so existing users experience zero disruption while architecture and UI are tested early.
* **Custom Raw IAP Validation vs. RevenueCat:** Implementing Apple App Store Server Notifications v2 + Google RTDN + JWS receipt decoding manually saves RevenueCat's cut above free tier, whereas RevenueCat accelerates Phase 3 native compliance across iOS/Android. Decision deferred cleanly behind `api/_handlers/billing/adapters/*`.

## Key Decisions & Staging for Next Steps

1. **Web Payment Gateway (Confirmed — Wompi):** Phase 2 Web checkout targets **Wompi** (Colombia COP: PSE, Nequi, Bancolombia, tarjetas; plus international card support) behind a provider-agnostic `BillingProviderAdapter` so an auxiliary global USD gateway can be added later without changing UI or entitlement schemas.
2. **Lifetime & Plan AI Fair-Use Cap (Confirmed):** All plans—including **Lifetime**—enforce a server-side monthly AI query ceiling (`60` queries/month by default, configurable in the catalog) in `api/ai/chat.ts` to remain safely within Gemini API free-tier/cost limits.
3. **Phase 1 Implementation Confirmed:** Ship the full responsive desktop/mobile Pricing & Billing GUI, configurable COP/USD catalog (`promoActive = true`, `enforceReadOnly = false` initially), PostgreSQL entitlement/audit tables, `jose`-signed 7-day offline leases piggybacked on `session` and `sync/pull`, farm-inherited owner resolution, read-only mode (with reads & Excel/backup exports always allowed) + connectivity reminder modal, Capacitor platform anti-steering guard (`com.muumoria.app`), and real-time Admin price/promo controls.
4. **Next Phases:** Phase 2 wires Wompi checkout sessions + raw-body HMAC webhooks on Vercel Pro; Phase 3 integrates Capacitor StoreKit 2 + Google Play Billing + Restore Purchases.

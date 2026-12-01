# Multi-User Offline-First Farm Sync & Conflict Resolution

* **Author:** gtajulianandreas-spec
* **Date:** 2026-12-01

## Overview

Design a farm-scoped offline-first synchronization system for **MUUMORIA** that serves two prioritized workflows: (1) a single farm owner operating across multiple devices in areas without internet, and (2) a farm owner/admin inviting team members (veterinarians, field workers, admins) using a farm invite code or link without requiring an email address. Operational events (`milking`, `weight`, `health`, `reproduction`, `finance`) are treated as append-only records that are voided and replaced rather than overwritten, while master records (`farm`, `animal`, `lot`, `pasture`) use field-level merge with manual conflict resolution restricted to critical animal fields (`status`, `birthDate`, `earTagCode`/`electronicId`), backed by soft deletes and server-enforced RBAC.

## Analysis

### 1. Critical Security & Correctness Gaps Uncovered in Current Sync Code
Auditing the existing `src/sync/engine.ts`, `src/db/index.ts`, `api/_handlers/sync/push.ts`, `api/_handlers/sync/pull.ts`, and `db/migrations/001_domain_sync_and_rls.sql` surfaced five immediate defects that must be resolved before multi-user sync is safe:
* **Tenant Takeover & `farm-1` Collision (`push.ts` + `db/index.ts`):** `push.ts` currently grants `'admin'` membership in `farm_memberships` to any user who pushes `{ entityType: 'farm', actionType: 'create', entityId }`, and local Dexie defaults seed farms to `'farm-1'`. Two users pushing `'farm-1'` can collide or hijack each other's farm. New farms must use globally unique UUIDs and reject `create` if the `farm_id` already exists.
* **Global `since_seq` Misses Newly Joined Farms (`engine.ts` + `pull.ts`):** Storing a single `ag_sync_seq_<userId>` cursor in `localStorage` against a global `farm_entities_seq_global` sequence means a user who joins an older farm later will skip all historical entities whose `server_seq <= since_seq`. Sync cursors must be tracked per `(userId, farmId)` inside Dexie.
* **`in_flight` Outbox Stuck Items (`engine.ts`):** Marking outbox rows `'in_flight'` before `fetch` without resetting stale `'in_flight'` rows back to `'pending'` on startup/lock acquisition leaves unsent field data stranded if the app closes mid-sync.
* **Blind Whole-Row Overwrites & Delete Resurrection (`push.ts` + `engine.ts`):** `push.ts` overwrites the entire JSONB `payload` (`payload = EXCLUDED.payload`) and clears `deleted_at` on any non-delete action, while `applyPulledChanges` hard-deletes from Dexie and never invokes `resolveAnimalConflict`.
* **N+1 Queries & 30s Polling Cost (`push.ts` + `engine.ts`):** Running 3–4 sequential queries per outbox item risks Vercel 10s timeouts, and polling `/api/sync/pull` every 30s per tab prevents Neon scale-to-zero and multiplies Vercel invocations. Sync should trigger on mutation, online recovery, and tab focus with idle backoff and batched SQL upserts.

### 2. Core Contradictions & Inventive Resolutions
* **Untrusted Client Clocks vs. Offline Ordering:** Using server arrival time to break ties lets a device that stays offline for days overwrite a newer edit from a device that synced earlier. **Resolution:** Use a **Hybrid Logical Clock (HLC)** clamped against server time on each sync, paired with `baseVersion` comparison on critical fields so concurrent edits are detected causally rather than by arrival order.
* **Email-less Farm Code Onboarding vs. Accountable RBAC & Device Revocation:** Sharing a single farm code/token prevents per-member auditing and single-device revocation, while `farm_memberships.user_id` currently requires a UUID in `users`. **Resolution:** Separate the **short-lived, high-entropy Invite Code** (single-use or limited-use bootstrap token) from a **per-device scoped credential / anonymous `users` UUID** minted at redemption and bound to a human-readable device label (e.g., *"Juan - Samsung A14"*). Owners can revoke one device without locking out other workers.
* **Field-Level Merge vs. Coupled Business Invariants:** Merging independent keys inside a raw JSONB blob can tear logically coupled fields apart (e.g., `status: 'sold'` with an outdated `lotId` or `statusDate`). **Resolution:** Separate sync metadata (`fieldClocks`, `deletedAt`, `schemaVersion`) into an explicit sync envelope outside the domain payload, group coupled fields into atomic merge units, and route true collisions on critical fields (`status`, `birthDate`, `earTagCode`/`electronicId`) into a dedicated persistent conflict queue rather than `syncOutbox` (which prunes after 7 days).

### 3. Field Ergonomics & Contrarian (YAGNI) Tension
* **UX Friction:** Rural users should see a familiar **"Correct / Edit"** button on events that emits `void + recreate` under the hood, clear separation between **"Mistake / Duplicate" (soft delete)** and **Animal `status` (`sold`/`dead`)**, a plain-language **"Pending Review"** inbox if a worker's role was downgraded while offline, and a distinct **"Link my other device (Admin)"** flow separate from **"Invite Team Member"**.
* **YAGNI Counter-Argument:** For the prioritized **single-owner, multi-device** phase, full per-field HLC vectors, a custom anonymous device-auth system, and a 4-role per-field RBAC matrix add high implementation and maintenance cost. A staged rollout—Phase 1 hardening single-owner multi-device sync (`UUID` farms, per-farm `since_seq`, `in_flight` recovery, batched `push`, append-only events, `baseVersion` conflict detection) and Phase 2 adding invite-code membership, field-level merge, and server RBAC—captures immediate reliability without blocking on multi-user complexity.

## Goals vs. Non-Goals

* **In-Scope Goals:**
  * Safe multi-device sync for a single owner offline in the pasture (per-farm UUIDs, per-farm `since_seq`, batched push/pull, `in_flight` recovery, visibility/mutation-driven sync).
  * Append-only operational events (`milking`, `weight`, `health`, `reproduction`, `finance`) using client UUIDs and `void + recreate` corrections.
  * Field-level merge on master records (`animal`, `lot`, `pasture`, `farm`) using HLC + `baseVersion`, with manual admin resolution queued only for critical fields (`status`, `birthDate`, `earTagCode`/`electronicId`).
  * Recoverable soft deletes (`deletedAt` tombstones) propagated to Dexie and separated from animal lifecycle `status`.
  * Farm invite code/link onboarding without mandatory email (minting device-scoped `users` UUIDs with individual revocation) and server-enforced RBAC matrix (`owner`, `admin`, `worker`, `veterinarian`, plus existing `zootechnician`/`investor`).
* **Out-of-Scope Non-Goals:**
  * Real-time collaborative editing (WebSockets, live cursors, presence).
  * Server-less P2P or Bluetooth device-to-device sync.
  * Unbounded client-side history retention (mobile devices use compacted snapshots + rolling tombstone windows).

## Alternatives Weighed

* **Whole-Record LWW Only (Rejected for Multi-User):** Keeps `farm_entities` overwrites simple, but silently drops non-overlapping field edits (e.g., weight/lot vs. notes) when two users edit the same cow offline. Retained only as a fallback consideration if telemetry shows zero concurrent edits during single-owner phase.
* **Shared Farm Password / Shared Guest Token (Rejected):** Eliminates per-user accounts, but breaks PostgreSQL RLS attribution, `sync_applied_events` accountability, and single-device revocation when a phone is lost.
* **Full Event-Sourced CQRS Rebuild (Deferred / Rejected for Now):** Recomputing every master table from an immutable event stream on every mobile boot adds high migration and CPU cost in IndexedDB; instead, events stay append-only while master records maintain a materialized row + field-clock envelope.

## Key Decisions & Staging for Next Steps

1. **Phased Delivery Confirmed (2 Phases):**
   * **Phase 1 (Applied Immediately — Single-Owner Multi-Device Hardening):** Block farm-ID hijacking in `push.ts`, prevent soft-delete resurrection on stale updates, recover crashed `in_flight` outbox items, merge pulled `animal` records via `resolveAnimalConflict` while protecting pending local edits, reduce idle polling to 2-minute visibility-aware intervals, and use unique generated farm IDs in `ensureCleanDefaultFarm`.
   * **Phase 2 (Next `/egm:egm-draft` Scope — Multi-User Invite & Field-Level Merge):** Per-farm `since_seq` cursors in Dexie, short-lived high-entropy farm invite codes minting device-scoped `users` UUIDs (no mandatory email) with remote device revocation, HLC + `baseVersion` field-level merge with critical-field manual conflict UI (`status`, `birthDate`, `earTagCode`/`electronicId`), append-only enforcement (`void + recreate`), and server-enforced RBAC matrix (`owner`, `admin`, `worker`, `veterinarian`, `zootechnician`, `investor`).
2. **RBAC Role Alignment:** Align the codebase's existing `UserRole` (`admin`, `zootechnician`, `investor`, `veterinarian`, `worker`) with the proposed `owner` role (non-revocable farm creator/transfer target) and define the exact `(role, entityType, actionType)` matrix.
3. **Sync Envelope & Migration:** Replace `'farm-1'` defaults with UUIDs, move sync cursors from `localStorage` into Dexie per `(userId, farmId)`, and separate sync metadata (`fieldClocks`, `deletedAt`) from domain JSONB payloads via Dexie v4 + SQL migration `002`.
4. **Offline Rejection & Lost-Device Recovery:** Route server RBAC rejections into a visible client **"Pending Review"** queue and require human-readable device labels on code-joined sessions for one-tap remote revocation.

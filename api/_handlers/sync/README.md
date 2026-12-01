# Sync Handlers (`api/_handlers/sync`)

## Overview
Offline-first synchronization endpoints for pulling incremental farm entity changes by monotonic `server_seq` and pushing idempotent, membership-authorized entity mutations.

## Interface
- [pull.ts:handler](file:///c:/Users/JulianPC/Desktop/Antigravity/APP%20GANADERA/api/_handlers/sync/pull.ts#L7-L80) — `GET`: authenticates session, rate-limits (`sync_pull:${userId}`, 120 req/min), parses `since_seq` and `limit` (clamped `1..200`), queries `farm_entities` joined with `farm_memberships` inside `withUserTransaction`, and returns `{ ok: true, changes, latestSeq, hasMore }`.
- [push.ts:handler](file:///c:/Users/JulianPC/Desktop/Antigravity/APP%20GANADERA/api/_handlers/sync/push.ts#L31-L164) — `POST`: authenticates session, verifies double-submit CSRF token, rate-limits (`sync_push:${userId}`, 60 req/min), validates `actions` batch (`1..100` items), enforces idempotency via `sync_applied_events`, checks/provisions `farm_memberships`, upserts `farm_entities` with `farm_entities_seq_global`, and returns `{ ok: true, appliedIds, rejected, latestSeq }`.

## Invariants
- Both handlers require [session.ts:getAuthenticatedSession](file:///c:/Users/JulianPC/Desktop/Antigravity/APP%20GANADERA/api/_lib/session.ts#L95-L155) and execute database work inside [db.ts:withUserTransaction](file:///c:/Users/JulianPC/Desktop/Antigravity/APP%20GANADERA/api/_lib/db.ts#L51-L59) so PostgreSQL RLS policies apply.
- [push.ts:handler](file:///c:/Users/JulianPC/Desktop/Antigravity/APP%20GANADERA/api/_handlers/sync/push.ts#L44-L48) enforces [http.ts:verifyCsrfProtection](file:///c:/Users/JulianPC/Desktop/Antigravity/APP%20GANADERA/api/_lib/http.ts#L91-L124) with `session.csrfTokenHash`.
- [push.ts:handler](file:///c:/Users/JulianPC/Desktop/Antigravity/APP%20GANADERA/api/_handlers/sync/push.ts#L70-L81) guarantees per-action idempotency via `sync_applied_events` (`ON CONFLICT (event_id) DO NOTHING`) and deletes the idempotency record if the action is subsequently rejected ([push.ts:handler](file:///c:/Users/JulianPC/Desktop/Antigravity/APP%20GANADERA/api/_handlers/sync/push.ts#L91-L95), [push.ts:handler](file:///c:/Users/JulianPC/Desktop/Antigravity/APP%20GANADERA/api/_handlers/sync/push.ts#L112-L116)).
- Only users with `farm_memberships.role` in `['admin', 'zootechnician', 'veterinarian', 'worker']` may mutate entities for a `farmId`; `farm` + `create` auto-creates an `admin` membership if absent ([push.ts:handler](file:///c:/Users/JulianPC/Desktop/Antigravity/APP%20GANADERA/api/_handlers/sync/push.ts#L97-L116)).

## Side Effects
- Reads `farm_entities` and `farm_memberships` in [pull.ts:handler](file:///c:/Users/JulianPC/Desktop/Antigravity/APP%20GANADERA/api/_handlers/sync/pull.ts#L33-L73).
- Inserts/deletes `sync_applied_events`, inserts `farm_memberships`, and upserts `farm_entities` (advancing `farm_entities_seq_global`) in [push.ts:handler](file:///c:/Users/JulianPC/Desktop/Antigravity/APP%20GANADERA/api/_handlers/sync/push.ts#L64-L157).

## Verification
Run: `npm run check`

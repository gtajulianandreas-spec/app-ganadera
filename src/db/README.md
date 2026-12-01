# Local-First Database & Storage Engine

## Overview
Manages the client-side persistent storage layer using IndexedDB via Dexie.js (`AppGanaderaDatabase`). Enables complete offline-first operation in rural environments with automatic indexing, multi-tenant user isolation, transactional schema updates, atomic outbox mutations, backup serialization, and demo/clean bootstrapping.

## Interface
- `db`: Proxy over the active `AppGanaderaDatabase` instance providing reactive collection queries and ACID transactions (`[index.ts:db]`, `[index.ts:AppGanaderaDatabase]`).
- `db.farms`, `db.animals`, `db.lots`, `db.pastures`: Indexed tables for livestock inventory and farm properties (`[index.ts:AppGanaderaDatabase]`).
- `db.milkingRecords`, `db.weightRecords`, `db.healthRecords`: Production, weight, and veterinary treatment stores (`[index.ts:AppGanaderaDatabase]`).
- `db.reproductionEvents`, `db.financialRecords`: Reproductive event logs and financial transaction ledgers (`[index.ts:AppGanaderaDatabase]`).
- `db.syncOutbox`, `db.backups`, `db.settings`: Offline sync outbox queue, backup metadata, and `FarmSettings` store (`[index.ts:AppGanaderaDatabase]`, `[index.ts:FarmSettings]`).
- `switchDatabaseTenant`: Switches the active IndexedDB database to a user-scoped namespace (`AppGanaderaDB_<userId>`) for multi-tenant isolation (`[index.ts:switchDatabaseTenant]`).
- `saveEntityWithOutbox`: Atomically persists an entity and queues its outbox mutation in a single Dexie `rw` transaction (`[mutations.ts:saveEntityWithOutbox]`).
- `createFullBackup`, `downloadBackupFile`, `restoreFromBackup`: JSON database serialization, snapshot download, and atomic restoration functions (`[backup.ts:createFullBackup]`, `[backup.ts:downloadBackupFile]`, `[backup.ts:restoreFromBackup]`).
- `seedDemoDataIfEmpty`, `ensureCleanDefaultFarm`, `clearAllDatabaseForFreshStart`: Initial sample dataset bootstrapper with schema migration guards and clean-start farm initialization (`[seed.ts:seedDemoDataIfEmpty]`, `[seed.ts:ensureCleanDefaultFarm]`, `[seed.ts:clearAllDatabaseForFreshStart]`).

## Invariants
- Database versioning in `[index.ts:AppGanaderaDatabase]` must remain backwards-compatible with existing client databases (v1–v3, with v3 backfilling `farmId` on relational tables).
- `[index.ts:switchDatabaseTenant]` serializes tenant transitions through `switchLock` so concurrent switches cannot interleave close/open calls.
- `[mutations.ts:saveEntityWithOutbox]` guarantees entity persistence and `db.syncOutbox` enqueueing commit or roll back atomically in one transaction.
- `[backup.ts:restoreFromBackup]` validates `metadata.app` (`MUUMORIA`, `HATERRA`, or `APP GANADERA`) before clearing and restoring tables inside an atomic transaction.
- `[seed.ts:seedDemoDataIfEmpty]` only writes demo data when `db.farms.count() === 0` (or clears/re-seeds only when `forceReset` is true or `app_seed_version` mismatches with no existing user data).

## Side Effects
- Mutates client browser IndexedDB (`AppGanaderaDB` or `AppGanaderaDB_<userId>`) via `[index.ts:AppGanaderaDatabase]`, `[index.ts:switchDatabaseTenant]`, `[mutations.ts:saveEntityWithOutbox]`, `[backup.ts:restoreFromBackup]`, and `[seed.ts:seedDemoDataIfEmpty]`.
- `[seed.ts:seedDemoDataIfEmpty]` writes `app_seed_version` to browser `localStorage`.
- `[backup.ts:createFullBackup]` records metadata in `db.backups`; `[backup.ts:downloadBackupFile]` allocates an object URL and triggers a browser file download (`.ganado.backup`).
- `[mutations.ts:saveEntityWithOutbox]` calls `syncEngine.notifyStatus()`.

## Verification
- Run: `npm run check`

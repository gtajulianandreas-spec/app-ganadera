# Multi-Device Synchronization Engine

## Overview
Coordinates offline change tracking and bi-directional synchronization between local IndexedDB (`db.syncOutbox`) and backend cloud services (`/api/sync/push`, `/api/sync/pull`). Implements an outbox queue architecture with monotonic server sequence pulling and Last-Write-Wins (LWW) conflict resolution.

## Interface
- `syncEngine`: Singleton instance of `SyncEngine` (`[engine.ts:syncEngine]`, `[engine.ts:SyncEngine]`).
- `configureCloudSync`: Binds the authenticated `userId` and `apiFetch` client for cloud synchronization (`[engine.ts:SyncEngine.configureCloudSync]`).
- `startPeriodicSync`, `stopPeriodicSync`: Initiates and halts recurring 30-second background synchronization timers (`[engine.ts:SyncEngine.startPeriodicSync]`, `[engine.ts:SyncEngine.stopPeriodicSync]`).
- `triggerSync`: Pushes pending `db.syncOutbox` batches to `/api/sync/push`, prunes old synced entries, and pulls incremental changes from `/api/sync/pull` (`[engine.ts:SyncEngine.triggerSync]`).
- `queueAction`, `enqueueChange`, `bulkQueueActions`: Enqueues single or batched entity mutation payloads into `db.syncOutbox` (`[engine.ts:SyncEngine.queueAction]`, `[engine.ts:SyncEngine.enqueueChange]`, `[engine.ts:SyncEngine.bulkQueueActions]`).
- `subscribeStatus`, `notifyStatus`: Registers observers for connectivity/sync state transitions (`idle`, `syncing`, `offline`, `error`, `success`) and pending counts (`[engine.ts:SyncEngine.subscribeStatus]`, `[engine.ts:SyncEngine.notifyStatus]`).
- `resolveAnimalConflict`: Static field-level Last-Write-Wins conflict resolver for `Animal` records (`[engine.ts:SyncEngine.resolveAnimalConflict]`).
- `pruneSyncedActions`: Removes `synced` outbox entries older than `maxAgeMs` (default 7 days) (`[engine.ts:SyncEngine.pruneSyncedActions]`).

## Invariants
- Enqueued actions in `[engine.ts:SyncEngine.queueAction]` and `[engine.ts:SyncEngine.bulkQueueActions]` retain monotonic ordering by UTC epoch `timestamp`.
- `[engine.ts:SyncEngine.resolveAnimalConflict]` favors the strictly newer `updatedAt` epoch timestamp (Last-Write-Wins), preserves local `notes` if incoming notes are blank, and increments `version`.
- `[engine.ts:SyncEngine.triggerSync]` guards against concurrent runs via `isSyncing`, retains items in `db.syncOutbox` as `pending` when offline, unauthenticated, or on transient 503/network failures, and applies pulled changes inside a single Dexie `rw` transaction.

## Side Effects
- `[engine.ts:SyncEngine]` registers `online` and `offline` `window` event listeners and manages a `setInterval` polling timer when periodic sync is active.
- Reads and mutates `db.syncOutbox` and entity tables in IndexedDB, and reads/writes `ag_sync_seq_<userId>` in `localStorage`.
- Issues `POST /api/sync/push` and `GET /api/sync/pull` HTTP requests via `cloudApiFetch` and dispatches status updates to subscribed UI listeners.

## Verification
- Run: `npm run check`

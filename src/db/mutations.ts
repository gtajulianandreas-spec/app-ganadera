import type { EntityTable } from 'dexie';
import { db } from './index';
import {
  isWriteBlockedByLicense,
  ReadOnlyLicenseError,
  triggerReadOnlyReminder,
} from '../services/billingService';
import { syncEngine } from '../sync/engine';
import type { SyncOutboxAction } from '../types/sync';
import { generateId } from '../utils/id';

const MAX_CLOUD_INLINE_IMAGE_LEN = 35_000;
const MASTER_TYPES = new Set<SyncOutboxAction['entityType']>([
  'farm',
  'animal',
  'lot',
  'pasture',
  'inventory',
  'nutrition_plan',
  'farm_task',
  'health_schedule',
]);

function getDeviceNodeId(): string {
  try {
    const key = 'mm_device_node_id';
    let id = localStorage.getItem(key);
    if (!id) {
      id = Math.random().toString(36).slice(2, 10);
      localStorage.setItem(key, id);
    }
    return id;
  } catch {
    return 'dev01';
  }
}

export function buildClientHlc(ts: number = Date.now()): string {
  return `${String(Math.max(0, Math.floor(ts))).padStart(15, '0')}:0001:${getDeviceNodeId()}`;
}

export function stripHeavyMediaForOutbox(payload: Record<string, unknown>): Record<string, unknown> {
  const clone = { ...payload };
  if (
    typeof clone.photoUrl === 'string' &&
    clone.photoUrl.startsWith('data:image/') &&
    clone.photoUrl.length > MAX_CLOUD_INLINE_IMAGE_LEN
  ) {
    delete clone.photoUrl;
    clone.photoLocalOnly = true;
  }
  return clone;
}

/**
 * Atomically persists an entity in IndexedDB (preserving heavy media in `localMedia`)
 * and records a lightweight mutation in `syncOutbox` within a single Dexie read-write transaction.
 */
export async function saveEntityWithOutbox<T extends { id: string }>(
  table: EntityTable<T, 'id'>,
  entityType: SyncOutboxAction['entityType'],
  actionType: SyncOutboxAction['actionType'],
  record: T,
  options?: { baseVersion?: number; forceResolution?: boolean }
): Promise<void> {
  if (isWriteBlockedByLicense()) {
    triggerReadOnlyReminder();
    throw new ReadOnlyLicenseError();
  }

  const now = Date.now();
  const clientHlc = buildClientHlc(now);
  const recAny = record as unknown as Record<string, unknown>;
  const existingLocal =
    actionType === 'update' && MASTER_TYPES.has(entityType)
      ? ((await (table as unknown as { get(id: string): Promise<unknown> }).get(record.id)) as Record<string, unknown> | undefined)
      : undefined;

  const fieldClocks: Record<string, string> = {
    ...((existingLocal?.fieldClocks as Record<string, string> | undefined) || {}),
  };

  if (MASTER_TYPES.has(entityType)) {
    for (const [k, v] of Object.entries(recAny)) {
      if (['id', 'farmId', 'createdAt', 'updatedAt', 'version', 'fieldClocks', 'clientHlc'].includes(k)) {
        continue;
      }
      if (!existingLocal || JSON.stringify(existingLocal[k]) !== JSON.stringify(v)) {
        fieldClocks[k] = clientHlc;
      }
    }
  }

  const recordToPersist = MASTER_TYPES.has(entityType)
    ? ({
        ...recAny,
        clientHlc,
        fieldClocks,
      } as unknown as T)
    : record;

  const outboxPayload = stripHeavyMediaForOutbox(recordToPersist as unknown as Record<string, unknown>);
  const rawPhotoUrl = typeof recAny.photoUrl === 'string' ? recAny.photoUrl : null;
  const farmId = typeof recAny.farmId === 'string' ? recAny.farmId : record.id;

  const action: SyncOutboxAction = {
    id: generateId('evt'),
    entityType,
    actionType,
    entityId: record.id,
    payload: outboxPayload,
    timestamp: now,
    status: 'pending',
    retryCount: 0,
    baseVersion:
      options?.baseVersion ??
      (typeof existingLocal?.version === 'number'
        ? existingLocal.version
        : typeof recAny.version === 'number'
        ? Math.max(1, (recAny.version as number) - 1)
        : undefined),
    clientHlc,
    fieldClocks: Object.keys(fieldClocks).length > 0 ? fieldClocks : undefined,
    forceResolution: options?.forceResolution,
  };

  await db.transaction('rw', [table, db.syncOutbox, db.localMedia], async () => {
    await table.put(recordToPersist);
    await db.syncOutbox.put(action);
    if (rawPhotoUrl && rawPhotoUrl.startsWith('data:image/')) {
      await db.localMedia.put({
        id: `${entityType}:${record.id}`,
        farmId,
        entityType,
        entityId: record.id,
        dataUrl: rawPhotoUrl,
        byteLength: rawPhotoUrl.length,
        updatedAt: now,
      });
    }
  });

  await syncEngine.notifyStatus();
}

/**
 * Performs a logical delete (tombstone `deletedAt`) inside the same atomic outbox
 * transaction so operational records can be voided cleanly offline and synced.
 */
export async function softDeleteEntityWithOutbox<T extends { id: string; deletedAt?: number }>(
  table: EntityTable<T, 'id'>,
  entityType: SyncOutboxAction['entityType'],
  record: T
): Promise<void> {
  await saveEntityWithOutbox(table, entityType, 'delete', {
    ...record,
    deletedAt: Date.now(),
  });
}

import { db } from '../db';
import type { EffectiveEntitlementDTO } from '../services/billingService';
import type {
  PendingReviewRecord,
  SyncConflictRecord,
  SyncOutboxAction,
  SyncStatus,
} from '../types/sync';
import type { Animal } from '../types/animal';
import { generateId } from '../utils/id';

export interface FarmMembershipSummary {
  farmId: string;
  role: string;
  deviceLabel?: string | null;
}

export class SyncEngine {
  private static instance: SyncEngine;
  private statusListeners: ((status: SyncStatus, pendingCount: number) => void)[] = [];
  private entitlementListeners: ((ent: EffectiveEntitlementDTO, leaseToken?: string | null) => void)[] = [];
  private billingReadOnlyListeners: (() => void)[] = [];
  private membershipListeners: ((memberships: FarmMembershipSummary[]) => void)[] = [];
  private currentMemberships: FarmMembershipSummary[] = [];
  private currentStatus: SyncStatus = 'idle';
  private isSyncing: boolean = false;
  private cloudUserId: string | null = null;
  private cloudApiFetch: ((url: string, init?: RequestInit) => Promise<Response>) | null = null;
  private broadcastChannel: BroadcastChannel | null = null;

  public configureCloudSync(options: {
    userId: string | null;
    apiFetch: (url: string, init?: RequestInit) => Promise<Response>;
  }) {
    this.cloudUserId = options.userId;
    this.cloudApiFetch = options.apiFetch;
  }

  public getMemberships(): FarmMembershipSummary[] {
    return this.currentMemberships;
  }

  public subscribeMemberships(listener: (memberships: FarmMembershipSummary[]) => void) {
    this.membershipListeners.push(listener);
    listener(this.currentMemberships);
    return () => {
      this.membershipListeners = this.membershipListeners.filter((l) => l !== listener);
    };
  }

  public async resetSyncCursor(): Promise<void> {
    if (this.cloudUserId) {
      try {
        localStorage.removeItem(`ag_sync_seq_${this.cloudUserId}`);
        await db.syncCursors.where('userId').equals(this.cloudUserId).delete();
      } catch {
        // ignore storage errors
      }
    }
    this.broadcastChannel?.postMessage({ type: 'cursor_reset', userId: this.cloudUserId });
    void this.notifyStatus();
  }

  private constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => this.handleNetworkChange(true));
      window.addEventListener('offline', () => this.handleNetworkChange(false));
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && navigator.onLine && this.cloudUserId) {
          void this.triggerSync();
        }
      });
    }
    if (typeof BroadcastChannel !== 'undefined') {
      this.broadcastChannel = new BroadcastChannel('muumoria_sync_channel');
      this.broadcastChannel.onmessage = () => {
        void this.notifyStatus();
      };
    }
  }

  public static getInstance(): SyncEngine {
    if (!SyncEngine.instance) {
      SyncEngine.instance = new SyncEngine();
    }
    return SyncEngine.instance;
  }

  public subscribeStatus(listener: (status: SyncStatus, pendingCount: number) => void) {
    this.statusListeners.push(listener);
    this.notifyStatus();
    return () => {
      this.statusListeners = this.statusListeners.filter(l => l !== listener);
    };
  }

  public subscribeEntitlement(
    listener: (ent: EffectiveEntitlementDTO, leaseToken?: string | null) => void
  ) {
    this.entitlementListeners.push(listener);
    return () => {
      this.entitlementListeners = this.entitlementListeners.filter(l => l !== listener);
    };
  }

  public subscribeBillingReadOnly(listener: () => void) {
    this.billingReadOnlyListeners.push(listener);
    return () => {
      this.billingReadOnlyListeners = this.billingReadOnlyListeners.filter(l => l !== listener);
    };
  }

  public async notifyStatus() {
    const pendingCount = await db.syncOutbox.where('status').equals('pending').count();
    const status: SyncStatus = !navigator.onLine ? 'offline' : this.currentStatus;
    this.statusListeners.forEach(listener => listener(status, pendingCount));
  }

  public notifyNetworkStatus(online: boolean) {
    this.handleNetworkChange(online);
  }

  private handleNetworkChange(online: boolean) {
    if (online) {
      this.currentStatus = 'idle';
      this.triggerSync();
    } else {
      this.currentStatus = 'offline';
    }
    this.notifyStatus();
  }

  private syncIntervalTimer: any = null;

  public startPeriodicSync(intervalMs: number = 120000) {
    if (this.syncIntervalTimer) return;
    this.syncIntervalTimer = setInterval(() => {
      if (navigator.onLine && (typeof document === 'undefined' || document.visibilityState === 'visible')) {
        this.triggerSync();
      }
    }, intervalMs);
  }

  public stopPeriodicSync() {
    if (this.syncIntervalTimer) {
      clearInterval(this.syncIntervalTimer);
      this.syncIntervalTimer = null;
    }
  }

  // Alias for queueAction
  public async enqueueChange(
    entityType: SyncOutboxAction['entityType'],
    entityId: string,
    actionType: SyncOutboxAction['actionType'],
    payload: any
  ) {
    return this.queueAction(entityType, actionType, entityId, payload);
  }

  // Enqueue a local mutation into outbox
  public async queueAction(
    entityType: SyncOutboxAction['entityType'],
    actionType: SyncOutboxAction['actionType'],
    entityId: string,
    payload: any
  ) {
    const action: SyncOutboxAction = {
      id: generateId('evt'),
      entityType,
      actionType,
      entityId,
      payload,
      timestamp: Date.now(),
      status: 'pending',
      retryCount: 0
    };

    await db.syncOutbox.put(action);
    this.notifyStatus();

    // If online, attempt background sync immediately
    if (navigator.onLine) {
      this.triggerSync();
    }
  }

  // Enqueue multiple local mutations in a single IndexedDB transaction
  public async bulkQueueActions(
    items: Array<{
      entityType: SyncOutboxAction['entityType'];
      actionType: SyncOutboxAction['actionType'];
      entityId: string;
      payload: any;
    }>
  ) {
    if (items.length === 0) return;

    const now = Date.now();
    const actions: SyncOutboxAction[] = items.map(item => ({
      id: generateId('evt'),
      entityType: item.entityType,
      actionType: item.actionType,
      entityId: item.entityId,
      payload: item.payload,
      timestamp: now,
      status: 'pending',
      retryCount: 0
    }));

    await db.syncOutbox.bulkPut(actions);
    this.notifyStatus();

    if (navigator.onLine) {
      this.triggerSync();
    }
  }

  // Field-level LWW conflict resolver for Animals (preserves local heavy photo if cloud stripped it)
  public static resolveAnimalConflict(local: Animal, incoming: Animal): Animal {
    const preservedPhoto =
      incoming.photoUrl || local.photoUrl;

    if (incoming.updatedAt > local.updatedAt) {
      return {
        ...incoming,
        photoUrl: preservedPhoto,
        photoFeatures: incoming.photoFeatures || local.photoFeatures,
        notes: incoming.notes || local.notes,
        version: Math.max(local.version, incoming.version) + 1
      };
    }
    return {
      ...local,
      photoUrl: local.photoUrl || incoming.photoUrl,
    };
  }

  /**
   * Removes synced outbox entries older than maxAgeMs (default 7 days)
   * to prevent unbounded IndexedDB growth.
   */
  public async pruneSyncedActions(maxAgeMs: number = 7 * 24 * 60 * 60 * 1000): Promise<number> {
    const cutoff = Date.now() - maxAgeMs;
    const staleIds = await db.syncOutbox
      .where('status')
      .equals('synced')
      .filter(entry => entry.timestamp < cutoff)
      .primaryKeys();

    if (staleIds.length > 0) {
      await db.syncOutbox.bulkDelete(staleIds);
    }
    return staleIds.length;
  }

  // Trigger sync process (serialized across tabs via navigator.locks when supported)
  public async triggerSync(): Promise<{ success: boolean; syncedCount: number; message: string }> {
    if (typeof navigator !== 'undefined' && navigator.locks?.request) {
      return navigator.locks.request('muumoria_sync_lock', () => this.executeSync());
    }
    return this.executeSync();
  }

  private async executeSync(): Promise<{ success: boolean; syncedCount: number; message: string }> {
    if (this.isSyncing) {
      return { success: true, syncedCount: 0, message: 'Sincronización en curso' };
    }

    if (!navigator.onLine) {
      this.currentStatus = 'offline';
      this.notifyStatus();
      return { success: false, syncedCount: 0, message: 'Dispositivo sin conexión a Internet o red' };
    }

    this.isSyncing = true;
    this.currentStatus = 'syncing';
    this.notifyStatus();

    try {
      // Recover any stale in-flight actions left behind by an abrupt tab close or crash
      await db.syncOutbox
        .where('status')
        .equals('in_flight')
        .modify({ status: 'pending' });

      const pendingActions = await db.syncOutbox
        .where('status')
        .equals('pending')
        .toArray();

      // If not authenticated, keep outbox items honestly as 'pending' locally
      if (!this.cloudUserId || !this.cloudApiFetch) {
        if (pendingActions.length === 0) {
          this.currentStatus = 'success';
          this.notifyStatus();
          return { success: true, syncedCount: 0, message: 'Todos los datos están al día localmente' };
        }

        this.currentStatus = 'idle';
        this.notifyStatus();
        return {
          success: true,
          syncedCount: 0,
          message: `${pendingActions.length} cambios guardados localmente (inicia sesión para respaldar en la nube).`
        };
      }

      // 1. Push pending outbox batches to PostgreSQL
      let pushedCount = 0;
      const BATCH_SIZE = 50;
      for (let i = 0; i < pendingActions.length; i += BATCH_SIZE) {
        const batch = pendingActions.slice(i, i + BATCH_SIZE);

        await db.syncOutbox.bulkPut(batch.map(a => ({ ...a, status: 'in_flight' as const })));

        const pushRes = await this.cloudApiFetch('/api/sync/push', {
          method: 'POST',
          body: JSON.stringify({ actions: batch }),
        });

        if (!pushRes.ok) {
          await db.syncOutbox.bulkPut(
            batch.map(a => ({ ...a, status: 'pending' as const, retryCount: a.retryCount + 1 }))
          );
          if (pushRes.status === 503) {
            this.currentStatus = 'idle';
            this.notifyStatus();
            return {
              success: true,
              syncedCount: 0,
              message: `${pendingActions.length} cambios guardados localmente (backend de nube no configurado).`
            };
          }
          throw new Error(`Error al sincronizar lote (${pushRes.status})`);
        }

        const pushJson = (await pushRes.json()) as {
          ok: boolean;
          appliedIds?: string[];
          rejected?: Array<{ id: string; reason: string }>;
          conflicts?: Array<{
            entityType:
              | 'animal'
              | 'farm'
              | 'lot'
              | 'pasture'
              | 'inventory'
              | 'nutrition_plan'
              | 'farm_task'
              | 'health_schedule';
            entityId: string;
            field: string;
            localValue: unknown;
            serverValue: unknown;
          }>;
        };

        const appliedSet = new Set(pushJson.appliedIds || []);
        const rejectedMap = new Map((pushJson.rejected || []).map(r => [r.id, r.reason]));
        let hitBillingReadOnly = false;
        const pendingReviewItems: PendingReviewRecord[] = [];
        const batchActionByEntity = new Map(batch.map(a => [`${a.entityType}:${a.entityId}`, a]));

        await db.syncOutbox.bulkPut(
          batch.map(a => {
            if (appliedSet.has(a.id)) {
              pushedCount++;
              return { ...a, status: 'synced' as const };
            }
            const rejectReason = rejectedMap.get(a.id);
            if (rejectReason === 'BILLING_READ_ONLY') {
              hitBillingReadOnly = true;
              return { ...a, status: 'pending' as const, conflictDetails: 'Modo solo lectura hasta renovar licencia' };
            }
            if (rejectReason) {
              const farmId =
                a.entityType === 'farm'
                  ? a.entityId
                  : typeof a.payload?.farmId === 'string'
                  ? a.payload.farmId
                  : 'unknown';
              pendingReviewItems.push({
                id: generateId('rev'),
                farmId,
                entityType: a.entityType,
                actionType: a.actionType,
                entityId: a.entityId,
                reason: rejectReason,
                payload: a.payload || {},
                status: 'pending',
                createdAt: Date.now(),
              });
              return { ...a, status: 'failed' as const, conflictDetails: rejectReason };
            }
            return { ...a, status: 'pending' as const, retryCount: a.retryCount + 1 };
          })
        );

        if (pendingReviewItems.length > 0) {
          await db.pendingReviews.bulkPut(pendingReviewItems);
        }

        if (pushJson.conflicts && pushJson.conflicts.length > 0) {
          const conflictRows: SyncConflictRecord[] = pushJson.conflicts.map(c => {
            const matchedAction = batchActionByEntity.get(`${c.entityType}:${c.entityId}`);
            const farmId =
              c.entityType === 'farm'
                ? c.entityId
                : typeof matchedAction?.payload?.farmId === 'string'
                ? matchedAction.payload.farmId
                : 'unknown';
            return {
              id: `${c.entityType}:${c.entityId}:${c.field}`,
              farmId,
              entityType: c.entityType,
              entityId: c.entityId,
              field: c.field,
              localValue: c.localValue,
              serverValue: c.serverValue,
              localRecordSnapshot: (matchedAction?.payload || {}) as Record<string, unknown>,
              serverRecordSnapshot: {},
              status: 'open',
              detectedAt: Date.now(),
            };
          });
          await db.syncConflicts.bulkPut(conflictRows);
        }

        if (hitBillingReadOnly) {
          this.billingReadOnlyListeners.forEach(l => l());
        }
      }

      await this.pruneSyncedActions();

      // 2. Pull incremental server changes using per-farm & global monotonic server_seq in Dexie
      const userId = this.cloudUserId;
      const legacySeqKey = `ag_sync_seq_${userId}`;
      const existingCursors = await db.syncCursors.where('userId').equals(userId).toArray();
      const cursorMap = new Map(existingCursors.map(c => [c.farmId, c.lastSeq]));
      let sinceSeq =
        cursorMap.get('__global__') ??
        (Number.parseInt(localStorage.getItem(legacySeqKey) || '0', 10) || 0);

      let pulledCount = 0;
      let hasMore = true;
      let discoveredMemberships: FarmMembershipSummary[] = [];

      while (hasMore) {
        const pullRes = await this.cloudApiFetch(`/api/sync/pull?since_seq=${sinceSeq}&limit=100`);
        if (!pullRes.ok) {
          hasMore = false;
          break;
        }
        const pullJson = (await pullRes.json()) as {
          ok: boolean;
          changes?: Array<{
            farmId?: string;
            entityType: SyncOutboxAction['entityType'];
            entityId: string;
            payload: Record<string, unknown>;
            deleted: boolean;
          }>;
          latestSeq?: number;
          hasMore?: boolean;
          memberships?: FarmMembershipSummary[];
          entitlement?: EffectiveEntitlementDTO | null;
          leaseToken?: string | null;
        };

        if (pullJson.entitlement) {
          this.entitlementListeners.forEach(l => l(pullJson.entitlement!, pullJson.leaseToken));
        }
        if (pullJson.memberships) {
          discoveredMemberships = pullJson.memberships;
        }

        const changes = pullJson.changes || [];
        if (changes.length > 0) {
          await this.applyPulledChanges(changes);
          pulledCount += changes.length;
        }

        if (typeof pullJson.latestSeq === 'number' && pullJson.latestSeq > sinceSeq) {
          sinceSeq = pullJson.latestSeq;
          localStorage.setItem(legacySeqKey, String(sinceSeq));
          await db.syncCursors.put({
            id: `${userId}::__global__`,
            userId,
            farmId: '__global__',
            lastSeq: sinceSeq,
            updatedAt: Date.now(),
          });
        }

        hasMore = Boolean(pullJson.hasMore);
      }

      // Bootstrap newly joined farms whose server_seq <= global cursor from seq 0
      for (const m of discoveredMemberships) {
        if (!cursorMap.has(m.farmId)) {
          let farmCursor = 0;
          let farmMore = true;
          while (farmMore) {
            const farmPull = await this.cloudApiFetch(
              `/api/sync/pull?farm_id=${encodeURIComponent(m.farmId)}&since_seq=${farmCursor}&limit=200`
            );
            if (!farmPull.ok) break;
            const farmJson = (await farmPull.json()) as {
              changes?: Array<{
                entityType: SyncOutboxAction['entityType'];
                entityId: string;
                payload: Record<string, unknown>;
                deleted: boolean;
              }>;
              latestSeq?: number;
              hasMore?: boolean;
            };
            const farmChanges = farmJson.changes || [];
            if (farmChanges.length > 0) {
              await this.applyPulledChanges(farmChanges);
              pulledCount += farmChanges.length;
            }
            if (typeof farmJson.latestSeq === 'number' && farmJson.latestSeq > farmCursor) {
              farmCursor = farmJson.latestSeq;
            }
            farmMore = Boolean(farmJson.hasMore);
          }
          await db.syncCursors.put({
            id: `${userId}::${m.farmId}`,
            userId,
            farmId: m.farmId,
            lastSeq: Math.max(farmCursor, sinceSeq),
            updatedAt: Date.now(),
          });
        } else if (sinceSeq > (cursorMap.get(m.farmId) || 0)) {
          await db.syncCursors.put({
            id: `${userId}::${m.farmId}`,
            userId,
            farmId: m.farmId,
            lastSeq: sinceSeq,
            updatedAt: Date.now(),
          });
        }
      }

      if (discoveredMemberships.length > 0) {
        this.currentMemberships = discoveredMemberships;
        this.membershipListeners.forEach(l => l(discoveredMemberships));
      }

      this.currentStatus = 'success';
      this.notifyStatus();
      this.broadcastChannel?.postMessage({ type: 'sync_completed', userId: this.cloudUserId });

      return {
        success: true,
        syncedCount: pushedCount + pulledCount,
        message:
          pushedCount + pulledCount > 0
            ? `Sincronizados ${pushedCount} enviados y ${pulledCount} recibidos.`
            : 'Todos los datos están sincronizados con la nube'
      };
    } catch (err: any) {
      this.currentStatus = 'error';
      this.notifyStatus();
      return { success: false, syncedCount: 0, message: err.message || 'Error durante la sincronización' };
    } finally {
      this.isSyncing = false;
    }
  }

  private async applyPulledChanges(
    changes: Array<{
      entityType: SyncOutboxAction['entityType'];
      entityId: string;
      payload: Record<string, unknown>;
      deleted: boolean;
    }>
  ): Promise<void> {
    const tableMap = {
      farm: db.farms,
      animal: db.animals,
      lot: db.lots,
      pasture: db.pastures,
      reproduction: db.reproductionEvents,
      milking: db.milkingRecords,
      weight: db.weightRecords,
      health: db.healthRecords,
      finance: db.financialRecords,
      inventory: db.inventoryItems,
      nutrition_plan: db.nutritionPlans,
      farm_task: db.staffTasks,
      health_schedule: db.healthSchedules,
    } as const;

    const tables = [...Object.values(tableMap), db.syncOutbox, db.localMedia];
    await db.transaction('rw', tables, async () => {
      const pendingEntityIds = new Set(
        (await db.syncOutbox.where('status').anyOf(['pending', 'in_flight']).toArray()).map(
          (item) => `${item.entityType}:${item.entityId}`
        )
      );

      for (const change of changes) {
        if (pendingEntityIds.has(`${change.entityType}:${change.entityId}`)) {
          // Preserve unsent local mutations until the outbox pushes and resolves them
          continue;
        }
        const table = tableMap[change.entityType];
        if (!table) continue;
        if (change.deleted) {
          const existingLocal = await (table as any).get(change.entityId);
          if (existingLocal) {
            await (table as any).put({
              ...existingLocal,
              deletedAt: Date.now(),
            });
          }
        } else if (change.entityType === 'animal') {
          const localAnimal = await db.animals.get(change.entityId);
          const localMedia = await db.localMedia.get(`animal:${change.entityId}`);
          const incomingRaw = change.payload as unknown as Animal;
          const incomingAnimal: Animal = {
            ...incomingRaw,
            photoUrl: incomingRaw.photoUrl || localAnimal?.photoUrl || localMedia?.dataUrl,
          };
          const merged = localAnimal
            ? SyncEngine.resolveAnimalConflict(localAnimal, incomingAnimal)
            : incomingAnimal;
          await db.animals.put(merged);
        } else {
          const existingLocal = await (table as any).get(change.entityId);
          const localMedia = await db.localMedia.get(`${change.entityType}:${change.entityId}`);
          const nextRecord = {
            ...change.payload,
            ...(localMedia?.dataUrl && !change.payload.photoUrl ? { photoUrl: localMedia.dataUrl } : {}),
            ...(existingLocal?.photoUrl && !change.payload.photoUrl ? { photoUrl: existingLocal.photoUrl } : {}),
            deletedAt: undefined,
          };
          await (table as any).put(nextRecord);
        }
      }
    });
  }
}

export const syncEngine = SyncEngine.getInstance();

export type SyncStatus = 'idle' | 'syncing' | 'offline' | 'error' | 'success';

export interface SyncOutboxAction {
  id: string; // UUIDv7
  entityType:
    | 'animal'
    | 'milking'
    | 'weight'
    | 'reproduction'
    | 'health'
    | 'finance'
    | 'lot'
    | 'pasture'
    | 'farm'
    | 'inventory'
    | 'nutrition_plan'
    | 'farm_task'
    | 'health_schedule';
  actionType: 'create' | 'update' | 'delete';
  entityId: string;
  payload: any;
  timestamp: number;
  status: 'pending' | 'in_flight' | 'synced' | 'failed';
  retryCount: number;
  conflictDetails?: string;
  baseVersion?: number;
  clientHlc?: string;
  fieldClocks?: Record<string, string>;
  forceResolution?: boolean;
}

export interface SyncPeer {
  id: string;
  name: string;
  ipAddress?: string;
  lastSeen: number;
  syncRole: 'leader' | 'peer';
}

export interface BackupMetadata {
  id: string;
  timestamp: number;
  animalCount: number;
  recordsCount: number;
  fileSizeBytes: number;
  appVersion: string;
  description: string;
}

export interface SyncCursorRecord {
  id: string; // `${userId}::${farmId}`
  userId: string;
  farmId: string;
  lastSeq: number;
  updatedAt: number;
}

export interface SyncConflictRecord {
  id: string;
  farmId: string;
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
  localRecordSnapshot: Record<string, unknown>;
  serverRecordSnapshot: Record<string, unknown>;
  status: 'open' | 'resolved';
  detectedAt: number;
  resolvedAt?: number;
  resolution?: 'keep_local' | 'keep_server';
}

export interface PendingReviewRecord {
  id: string;
  farmId: string;
  entityType: SyncOutboxAction['entityType'];
  actionType: SyncOutboxAction['actionType'];
  entityId: string;
  reason: string;
  payload: Record<string, unknown>;
  status: 'pending' | 'dismissed';
  createdAt: number;
}

export interface LocalMediaRecord {
  id: string; // e.g. `animal:${animalId}`
  farmId: string;
  entityType: string;
  entityId: string;
  dataUrl: string;
  byteLength: number;
  updatedAt: number;
}

export type FarmRole =
  | 'owner'
  | 'admin'
  | 'zootechnician'
  | 'investor'
  | 'veterinarian'
  | 'worker';

export type SyncEntityType =
  | 'farm'
  | 'animal'
  | 'lot'
  | 'pasture'
  | 'reproduction'
  | 'milking'
  | 'weight'
  | 'health'
  | 'finance'
  | 'inventory'
  | 'nutrition_plan'
  | 'farm_task'
  | 'health_schedule';

export type MasterEntityType =
  | 'farm'
  | 'animal'
  | 'lot'
  | 'pasture'
  | 'inventory'
  | 'nutrition_plan'
  | 'farm_task'
  | 'health_schedule';

export type SyncActionType = 'create' | 'update' | 'delete';

export const MASTER_ENTITY_TYPES: ReadonlySet<SyncEntityType> = new Set([
  'farm',
  'animal',
  'lot',
  'pasture',
  'inventory',
  'nutrition_plan',
  'farm_task',
  'health_schedule',
]);

export const APPEND_ONLY_EVENT_TYPES: ReadonlySet<SyncEntityType> = new Set([
  'reproduction',
  'milking',
  'weight',
  'health',
  'finance',
]);

export const CRITICAL_ANIMAL_FIELDS = [
  'status',
  'birthDate',
  'earTagCode',
  'electronicId',
] as const;

export type CriticalAnimalField = (typeof CRITICAL_ANIMAL_FIELDS)[number];

export interface CriticalFieldConflict {
  entityType: MasterEntityType;
  entityId: string;
  field: string;
  localValue: unknown;
  serverValue: unknown;
}

export interface MasterMergeResult {
  mergedPayload: Record<string, unknown>;
  mergedClocks: Record<string, string>;
  conflicts: CriticalFieldConflict[];
  changedFields: string[];
}

export function canReadEntityType(role: string, entityType: SyncEntityType | string): boolean {
  if (!role) return false;
  if (role === 'owner' || role === 'admin' || role === 'investor') {
    return true;
  }
  if (role === 'worker' || role === 'veterinarian' || role === 'zootechnician') {
    return entityType !== 'finance';
  }
  return false;
}

export function canMutateEntity(
  role: string,
  entityType: SyncEntityType,
  actionType: SyncActionType
): boolean {
  if (role === 'owner') return true;

  if (role === 'admin') {
    if (entityType === 'farm' && actionType === 'delete') return false;
    return true;
  }

  if (role === 'investor') {
    return false;
  }

  if (role === 'worker') {
    if (entityType === 'finance' || entityType === 'farm') return false;
    if (actionType === 'delete') return false;
    if (
      entityType === 'animal' ||
      entityType === 'lot' ||
      entityType === 'pasture' ||
      entityType === 'inventory' ||
      entityType === 'farm_task' ||
      entityType === 'health_schedule'
    ) {
      return actionType === 'create' || actionType === 'update';
    }
    return actionType === 'create';
  }

  if (role === 'veterinarian') {
    if (entityType === 'finance' || entityType === 'farm') return false;
    if (
      actionType === 'delete' &&
      (entityType === 'animal' ||
        entityType === 'lot' ||
        entityType === 'pasture' ||
        entityType === 'inventory' ||
        entityType === 'nutrition_plan' ||
        entityType === 'farm_task' ||
        entityType === 'health_schedule')
    ) {
      return false;
    }
    if (entityType === 'health' || entityType === 'reproduction') {
      return actionType === 'create' || actionType === 'delete';
    }
    if (entityType === 'inventory' || entityType === 'farm_task' || entityType === 'health_schedule') {
      return actionType === 'create' || actionType === 'update';
    }
    if (entityType === 'animal') {
      return actionType === 'update';
    }
    return actionType === 'create';
  }

  if (role === 'zootechnician') {
    if (entityType === 'finance' || entityType === 'farm') return false;
    if (actionType === 'delete') return false;
    return actionType === 'create' || actionType === 'update';
  }

  return false;
}

const SKIP_MERGE_KEYS = new Set([
  'id',
  'farmId',
  'createdAt',
  'updatedAt',
  'version',
  'fieldClocks',
  'clientHlc',
  'deletedAt',
  'deletedByUserId',
]);

function normalizeClock(clock: unknown, fallbackTs: number): string {
  if (typeof clock === 'string' && clock.trim().length > 0) {
    return clock;
  }
  return `${String(Math.max(0, Math.floor(fallbackTs))).padStart(15, '0')}:0000:legacy`;
}

function stableEquals(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a == null && b == null) return true;
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * Performs field-level merge for master records (`farm`, `animal`, `lot`, `pasture`).
 * Non-critical fields resolve by HLC / timestamp per field so concurrent non-overlapping
 * edits are both preserved. Concurrent edits to critical animal fields (`status`,
 * `birthDate`, `earTagCode`, `electronicId`) raise explicit conflicts unless `forceResolution`
 * is authorized (`owner`/`admin`).
 */
export function mergeMasterPayload(options: {
  entityType: MasterEntityType;
  entityId: string;
  existingPayload: Record<string, unknown>;
  existingClocks: Record<string, string>;
  existingVersion: number;
  incomingPayload: Record<string, unknown>;
  incomingClocks?: Record<string, string>;
  incomingClientHlc?: string;
  baseVersion?: number;
  forceResolution?: boolean;
  canResolveCritical?: boolean;
}): MasterMergeResult {
  const {
    entityType,
    entityId,
    existingPayload,
    existingClocks,
    existingVersion,
    incomingPayload,
    incomingClocks = {},
    incomingClientHlc,
    baseVersion,
    forceResolution = false,
    canResolveCritical = false,
  } = options;

  const mergedPayload: Record<string, unknown> = { ...existingPayload };
  const mergedClocks: Record<string, string> = { ...existingClocks };
  const conflicts: CriticalFieldConflict[] = [];
  const changedFields: string[] = [];

  const existingUpdatedAt = Number(existingPayload.updatedAt) || 0;
  const incomingUpdatedAt = Number(incomingPayload.updatedAt) || Date.now();
  const defaultIncomingClock = normalizeClock(incomingClientHlc, incomingUpdatedAt);
  const hasConcurrentBase =
    typeof baseVersion === 'number' && Number.isFinite(baseVersion) && baseVersion < existingVersion;

  const allKeys = new Set([
    ...Object.keys(existingPayload),
    ...Object.keys(incomingPayload),
  ]);

  const criticalSet = new Set<string>(
    entityType === 'animal' ? CRITICAL_ANIMAL_FIELDS : []
  );

  for (const key of allKeys) {
    if (SKIP_MERGE_KEYS.has(key)) continue;

    const existingVal = existingPayload[key];
    const incomingVal = incomingPayload[key];

    if (incomingVal === undefined) {
      continue;
    }
    if (stableEquals(existingVal, incomingVal)) {
      continue;
    }

    // Preserve non-empty notes if incoming cleared them accidentally without higher explicit clock
    if (key === 'notes' && !incomingVal && existingVal && !incomingClocks[key]) {
      continue;
    }

    const existingFieldClock = normalizeClock(existingClocks[key], existingUpdatedAt);
    const incomingFieldClock = normalizeClock(incomingClocks[key], incomingUpdatedAt) || defaultIncomingClock;

    if (
      criticalSet.has(key) &&
      hasConcurrentBase &&
      existingVal !== undefined &&
      !(forceResolution && canResolveCritical)
    ) {
      conflicts.push({
        entityType,
        entityId,
        field: key,
        localValue: incomingVal,
        serverValue: existingVal,
      });
      continue;
    }

    if ((forceResolution && canResolveCritical) || incomingFieldClock >= existingFieldClock) {
      mergedPayload[key] = incomingVal;
      mergedClocks[key] = incomingFieldClock;
      changedFields.push(key);
    }
  }

  mergedPayload.updatedAt = Math.max(existingUpdatedAt, incomingUpdatedAt, Date.now());
  return {
    mergedPayload,
    mergedClocks,
    conflicts,
    changedFields,
  };
}

export function diffChangedFields(
  beforePayload: Record<string, unknown> | null,
  afterPayload: Record<string, unknown>
): string[] {
  if (!beforePayload) {
    return Object.keys(afterPayload).filter((k) => !SKIP_MERGE_KEYS.has(k));
  }
  const keys = new Set([...Object.keys(beforePayload), ...Object.keys(afterPayload)]);
  const changed: string[] = [];
  for (const key of keys) {
    if (SKIP_MERGE_KEYS.has(key)) continue;
    if (!stableEquals(beforePayload[key], afterPayload[key])) {
      changed.push(key);
    }
  }
  return changed;
}

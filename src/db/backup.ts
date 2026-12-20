import { z } from 'zod';
import { db, type FarmSettings } from './index';
import { syncEngine } from '../sync/engine';
import type { BackupMetadata } from '../types/sync';
import {
  decryptBackupJson,
  encryptBackupJson,
  isEncryptedBackupEnvelope,
} from '../utils/backupCrypto';

export const MAX_BACKUP_BYTES = 25 * 1024 * 1024; // 25 MB
const MAX_ROWS_PER_TABLE = 25_000;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function stripPrototypePollution<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map(item => stripPrototypePollution(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (FORBIDDEN_KEYS.has(k)) continue;
      clean[k] = stripPrototypePollution(v);
    }
    return clean as T;
  }
  return value;
}

const BackupRowSchema = z
  .record(z.string(), z.unknown())
  .refine(r => typeof r.id === 'string' && r.id.length > 0 && r.id.length <= 256, {
    message: 'Registro de respaldo sin identificador id válido.',
  });

const BackupTableSchema = z.array(BackupRowSchema).max(MAX_ROWS_PER_TABLE).optional();

export const BackupPayloadSchema = z.object({
  metadata: z.object({
    app: z.enum(['MUUMORIA', 'HATERRA', 'APP GANADERA']),
    version: z.string().optional(),
  }),
  tables: z.object({
    farms: BackupTableSchema,
    animals: BackupTableSchema,
    lots: BackupTableSchema,
    pastures: BackupTableSchema,
    reproductionEvents: BackupTableSchema,
    milkingRecords: BackupTableSchema,
    weightRecords: BackupTableSchema,
    healthRecords: BackupTableSchema,
    financialRecords: BackupTableSchema,
    settings: BackupTableSchema,
    inventoryItems: BackupTableSchema,
    nutritionPlans: BackupTableSchema,
    staffTasks: BackupTableSchema,
    healthSchedules: BackupTableSchema,
  }),
});

export function validateBackupPayload(raw: unknown) {
  const sanitized = stripPrototypePollution(raw);
  return BackupPayloadSchema.safeParse(sanitized);
}

export const AUTO_BACKUP_RETENTION_LIMIT = 5;
const SETTINGS_ID = 'farm_settings';

export async function createFullBackup(
  description: string = 'Respaldo manual',
  passphrase?: string
): Promise<Blob> {
  const [
    farms,
    animals,
    lots,
    pastures,
    reproductionEvents,
    milkingRecords,
    weightRecords,
    healthRecords,
    financialRecords,
    settings,
    inventoryItems,
    nutritionPlans,
    staffTasks,
    healthSchedules
  ] = await Promise.all([
    db.farms.toArray(),
    db.animals.toArray(),
    db.lots.toArray(),
    db.pastures.toArray(),
    db.reproductionEvents.toArray(),
    db.milkingRecords.toArray(),
    db.weightRecords.toArray(),
    db.healthRecords.toArray(),
    db.financialRecords.toArray(),
    db.settings.toArray(),
    db.inventoryItems.toArray(),
    db.nutritionPlans.toArray(),
    db.staffTasks.toArray(),
    db.healthSchedules.toArray()
  ]);

  const backupData = {
    metadata: {
      version: '1.2.0',
      exportedAt: new Date().toISOString(),
      timestamp: Date.now(),
      description,
      app: 'MUUMORIA'
    },
    tables: {
      farms,
      animals,
      lots,
      pastures,
      reproductionEvents,
      milkingRecords,
      weightRecords,
      healthRecords,
      financialRecords,
      settings,
      inventoryItems,
      nutritionPlans,
      staffTasks,
      healthSchedules
    }
  };

  const rawJson = JSON.stringify(backupData, null, 2);
  const finalPayload =
    passphrase && passphrase.trim().length > 0
      ? JSON.stringify(await encryptBackupJson(rawJson, passphrase.trim()), null, 2)
      : rawJson;
  const blob = new Blob([finalPayload], { type: 'application/json' });

  // Record backup entry in db
  const backupMeta: BackupMetadata = {
    id: 'bak_' + Date.now(),
    timestamp: Date.now(),
    animalCount: animals.length,
    recordsCount:
      animals.length +
      reproductionEvents.length +
      milkingRecords.length +
      weightRecords.length +
      financialRecords.length,
    fileSizeBytes: blob.size,
    appVersion: '1.0.0',
    description
  };
  await db.backups.put(backupMeta);

  return blob;
}

export function downloadBackupFile(blob: Blob, farmName: string = 'Hacienda') {
  const dateStr = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const fileName = `Respaldo_${farmName.replace(/\s+/g, '_')}_${dateStr}.ganado.backup`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function restoreFromBackup(
  file: File,
  passphrase?: string
): Promise<{ success: boolean; message: string; needsPassphrase?: boolean }> {
  try {
    if (file.size > MAX_BACKUP_BYTES) {
      return {
        success: false,
        message: 'El archivo de respaldo supera el tamaño máximo permitido (25 MB).',
      };
    }
    const text = await file.text();
    let parsedRaw: unknown = JSON.parse(text);

    if (isEncryptedBackupEnvelope(parsedRaw)) {
      if (!passphrase || passphrase.trim().length === 0) {
        return {
          success: false,
          needsPassphrase: true,
          message: 'Este respaldo está cifrado. Ingresa la contraseña para restaurarlo.',
        };
      }
      try {
        const decryptedText = await decryptBackupJson(parsedRaw, passphrase.trim());
        parsedRaw = JSON.parse(decryptedText);
      } catch {
        return {
          success: false,
          needsPassphrase: true,
          message: 'Contraseña incorrecta o archivo cifrado alterado.',
        };
      }
    }

    const validated = validateBackupPayload(parsedRaw);
    if (!validated.success) {
      throw new Error('El archivo seleccionado no es un respaldo válido o tiene registros corruptos.');
    }
    const data = validated.data as { metadata: { app: string }; tables: Record<string, any[] | undefined> };

    // Atomic transaction for restoring all tables and resetting stale outbox state
    await db.transaction('rw', [
      db.farms,
      db.animals,
      db.lots,
      db.pastures,
      db.reproductionEvents,
      db.milkingRecords,
      db.weightRecords,
      db.healthRecords,
      db.financialRecords,
      db.settings,
      db.syncOutbox,
      db.syncCursors,
      db.syncConflicts,
      db.pendingReviews,
      db.inventoryItems,
      db.nutritionPlans,
      db.staffTasks,
      db.healthSchedules
    ], async () => {
      // Clear existing
      await Promise.all([
        db.farms.clear(),
        db.animals.clear(),
        db.lots.clear(),
        db.pastures.clear(),
        db.reproductionEvents.clear(),
        db.milkingRecords.clear(),
        db.weightRecords.clear(),
        db.healthRecords.clear(),
        db.financialRecords.clear(),
        db.syncOutbox.clear(),
        db.syncCursors.clear(),
        db.syncConflicts.clear(),
        db.pendingReviews.clear(),
        db.inventoryItems.clear(),
        db.nutritionPlans.clear(),
        db.staffTasks.clear(),
        db.healthSchedules.clear()
      ]);

      // Bulk restore
      if (data.tables.farms?.length) await db.farms.bulkPut(data.tables.farms);
      if (data.tables.animals?.length) await db.animals.bulkPut(data.tables.animals);
      if (data.tables.lots?.length) await db.lots.bulkPut(data.tables.lots);
      if (data.tables.pastures?.length) await db.pastures.bulkPut(data.tables.pastures);
      if (data.tables.reproductionEvents?.length) await db.reproductionEvents.bulkPut(data.tables.reproductionEvents);
      if (data.tables.milkingRecords?.length) await db.milkingRecords.bulkPut(data.tables.milkingRecords);
      if (data.tables.weightRecords?.length) await db.weightRecords.bulkPut(data.tables.weightRecords);
      if (data.tables.healthRecords?.length) await db.healthRecords.bulkPut(data.tables.healthRecords);
      if (data.tables.financialRecords?.length) await db.financialRecords.bulkPut(data.tables.financialRecords);
      if (data.tables.settings?.length) await db.settings.bulkPut(data.tables.settings);
      if (data.tables.inventoryItems?.length) await db.inventoryItems.bulkPut(data.tables.inventoryItems);
      if (data.tables.nutritionPlans?.length) await db.nutritionPlans.bulkPut(data.tables.nutritionPlans);
      if (data.tables.staffTasks?.length) await db.staffTasks.bulkPut(data.tables.staffTasks);
      if (data.tables.healthSchedules?.length) await db.healthSchedules.bulkPut(data.tables.healthSchedules);
    });

    await syncEngine.resetSyncCursor();

    return {
      success: true,
      message: `Respaldo restaurado con éxito. Se recuperaron ${data.tables.animals?.length || 0} animales.`
    };
  } catch (err: any) {
    return {
      success: false,
      message: err.message || 'Error al procesar el archivo de respaldo'
    };
  }
}

export async function getAutoBackupConfig(): Promise<{
  intervalHours: number;
  lastBackupTimestamp?: number;
}> {
  const settings = await db.settings.get(SETTINGS_ID);
  return {
    intervalHours: settings?.autoBackupIntervalHours ?? 0,
    lastBackupTimestamp: settings?.lastBackupTimestamp,
  };
}

export async function saveAutoBackupConfig(intervalHours: number): Promise<void> {
  const existing = await db.settings.get(SETTINGS_ID);
  const next: FarmSettings = existing
    ? { ...existing, autoBackupIntervalHours: Math.max(0, intervalHours) }
    : {
        id: SETTINGS_ID,
        farmName: 'Mi Hacienda',
        ownerName: 'Propietario',
        country: 'Colombia',
        currency: 'COP',
        areaHectares: 0,
        cattleBreedDefault: 'Holstein',
        autoBackupIntervalHours: Math.max(0, intervalHours),
        lanSyncEnabled: true,
      };
  await db.settings.put(next);
}

/**
 * Automatically creates an offline JSON snapshot in `db.localMedia` when due,
 * enforcing retention of at most `AUTO_BACKUP_RETENTION_LIMIT` local copies.
 */
export async function runAutoBackupIfDue(farmName: string = 'Hacienda'): Promise<boolean> {
  const settings = await db.settings.get(SETTINGS_ID);
  if (!settings || !settings.autoBackupIntervalHours || settings.autoBackupIntervalHours <= 0) {
    return false;
  }

  const now = Date.now();
  const intervalMs = settings.autoBackupIntervalHours * 3_600_000;
  if (settings.lastBackupTimestamp && now - settings.lastBackupTimestamp < intervalMs) {
    return false;
  }

  const blob = await createFullBackup(`Copia automática (${farmName})`);
  const jsonText = await blob.text();

  const recentBackups = await db.backups.orderBy('timestamp').reverse().toArray();
  const latestMeta = recentBackups[0];
  if (latestMeta) {
    await db.localMedia.put({
      id: `auto_backup:${latestMeta.id}`,
      farmId: 'global',
      entityType: 'auto_backup',
      entityId: latestMeta.id,
      dataUrl: jsonText,
      byteLength: blob.size,
      updatedAt: now,
    });
  }

  await db.settings.put({ ...settings, lastBackupTimestamp: now });

  // Prune stored automatic backup payloads beyond retention limit
  const storedSnapshots = (await db.localMedia.where('entityType').equals('auto_backup').toArray())
    .sort((a, b) => b.updatedAt - a.updatedAt);

  if (storedSnapshots.length > AUTO_BACKUP_RETENTION_LIMIT) {
    const excess = storedSnapshots.slice(AUTO_BACKUP_RETENTION_LIMIT);
    await db.localMedia.bulkDelete(excess.map(s => s.id));
  }

  return true;
}

export async function listStoredAutoBackupIds(): Promise<Set<string>> {
  const rows = await db.localMedia.where('entityType').equals('auto_backup').toArray();
  return new Set(rows.map(r => r.entityId));
}

export async function downloadStoredBackup(backupId: string, farmName: string = 'Hacienda'): Promise<boolean> {
  const row = await db.localMedia.get(`auto_backup:${backupId}`);
  if (!row) return false;
  const blob = new Blob([row.dataUrl], { type: 'application/json' });
  downloadBackupFile(blob, farmName);
  return true;
}

export async function restoreStoredBackup(backupId: string): Promise<{ success: boolean; message: string }> {
  const row = await db.localMedia.get(`auto_backup:${backupId}`);
  if (!row) {
    return { success: false, message: 'No se encontró el archivo local de esta copia.' };
  }
  const blob = new Blob([row.dataUrl], { type: 'application/json' });
  const file = new File([blob], `${backupId}.ganado.backup`, { type: 'application/json' });
  return restoreFromBackup(file);
}

import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../db';
import { saveEntityWithOutbox, softDeleteEntityWithOutbox } from '../../db/mutations';
import { AiAssistantService } from '../aiAssistant';
import { readLastPref, saveLastPref } from '../../utils/formPrefs';
import type { MilkingRecord } from '../../types/production';

describe('Paquete 2 QoL Controls (soft-delete, prefs, farm currency in AI)', () => {
  beforeEach(async () => {
    localStorage.clear();
    await db.farms.clear();
    await db.milkingRecords.clear();
    await db.syncOutbox.clear();
  });

  it('persists and reads form preferences safely', () => {
    expect(readLastPref('milker_name')).toBe('');
    saveLastPref('milker_name', '  María Gómez  ');
    expect(readLastPref('milker_name')).toBe('María Gómez');
  });

  it('soft-deletes operational records with deletedAt and queues delete action in outbox', async () => {
    const rec: MilkingRecord = {
      id: 'milk-void-1',
      farmId: 'f-test',
      animalId: '__HERD_TANK__',
      recordScope: 'herd_tank',
      date: '2026-12-21',
      shift: 'AM',
      liters: 500,
      createdAt: 1000,
    };

    await saveEntityWithOutbox(db.milkingRecords, 'milking', 'create', rec);
    await softDeleteEntityWithOutbox(db.milkingRecords, 'milking', rec);

    const saved = await db.milkingRecords.get(rec.id);
    expect(typeof saved?.deletedAt).toBe('number');
    expect((saved?.deletedAt || 0) > 0).toBe(true);

    const outbox = await db.syncOutbox.where('entityId').equals(rec.id).toArray();
    expect(outbox.some(e => e.actionType === 'delete')).toBe(true);
  });

  it('formats local AI finance and milk responses using farm currency (COP) instead of hardcoded USD', async () => {
    await db.farms.put({
      id: 'f-cop',
      name: 'Finca El Roble',
      ownerName: 'Juan',
      country: 'Colombia',
      currency: 'COP',
      areaHectares: 40,
      purpose: 'milk',
      createdAt: 1,
      updatedAt: 1,
    });

    const reply = await AiAssistantService.queryAssistant('¿Cómo van mis finanzas?', 'farm_local', 'f-cop');
    expect(reply.text).toContain('COP');
    expect(reply.text).not.toContain('USD');
  });
});

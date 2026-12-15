import { describe, it, expect, beforeEach } from 'vitest';
import 'fake-indexeddb/auto';
import { AppGanaderaDatabase, db, switchDatabaseTenant } from '../index';
import type { MilkingRecord } from '../../types/production';

describe('Dexie v5 Database Schema (src/db/index.ts)', () => {
  let testDb: AppGanaderaDatabase;

  beforeEach(async () => {
    testDb = new AppGanaderaDatabase();
    await testDb.open();
  });

  it('initializes database with version 5', () => {
    expect(testDb.verno).toBe(5);
  });

  it('has all core, Phase 0 sync/media, and Phase 3 operational tables registered', () => {
    const tableNames = testDb.tables.map(t => t.name);
    expect(tableNames).toContain('farms');
    expect(tableNames).toContain('animals');
    expect(tableNames).toContain('reproductionEvents');
    expect(tableNames).toContain('milkingRecords');
    expect(tableNames).toContain('weightRecords');
    expect(tableNames).toContain('healthRecords');
    expect(tableNames).toContain('syncCursors');
    expect(tableNames).toContain('syncConflicts');
    expect(tableNames).toContain('pendingReviews');
    expect(tableNames).toContain('localMedia');
    expect(tableNames).toContain('inventoryItems');
    expect(tableNames).toContain('nutritionPlans');
    expect(tableNames).toContain('staffTasks');
    expect(tableNames).toContain('healthSchedules');
  });

  it('supports direct querying by indexed farmId', async () => {
    const sampleRecord: MilkingRecord = {
      id: 'milk-test-1',
      farmId: 'farm-123',
      animalId: 'cow-1',
      date: '2026-11-23',
      shift: 'AM',
      liters: 15.2,
      createdAt: Date.now()
    };

    await testDb.milkingRecords.put(sampleRecord);

    const found = await testDb.milkingRecords.where('farmId').equals('farm-123').toArray();
    expect(found.length).toBe(1);
    expect(found[0].id).toBe('milk-test-1');
    expect(found[0].liters).toBe(15.2);
  });

  it('isolates data across user-scoped tenants via switchDatabaseTenant', async () => {
    await switchDatabaseTenant('user-a');
    await db.farms.put({
      id: 'farm-a',
      name: 'Finca A',
      ownerName: 'Ana',
      country: 'Colombia',
      currency: 'COP',
      areaHectares: 50,
      purpose: 'milk',
      createdAt: 1,
      updatedAt: 1,
    });
    expect(await db.farms.count()).toBe(1);

    await switchDatabaseTenant('user-b');
    expect(await db.farms.count()).toBe(0);

    await switchDatabaseTenant(null);
  });
});

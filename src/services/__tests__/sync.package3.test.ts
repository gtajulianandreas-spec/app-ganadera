import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { filterAnimalsForPicker } from '../../components/common/AnimalSelect';
import { db } from '../../db';
import { saveEntityWithOutbox } from '../../db/mutations';
import type { Animal } from '../../types/animal';
import type { FarmTask, HealthSchedule, InventoryItem, NutritionPlan } from '../../types/operations';

function makeAnimal(overrides: Partial<Animal> & { id: string; earTagCode: string }): Animal {
  return {
    farmId: 'farm-test',
    species: 'bovine',
    gender: 'female',
    birthDate: '2022-05-01',
    currentStage: 'adult',
    purpose: 'milk',
    breedComposition: [{ breedId: 'hol', breedName: 'Holstein', percentage: 100 }],
    status: 'active',
    createdAt: 1000,
    updatedAt: 1000,
    version: 1,
    ...overrides,
  };
}

describe('filterAnimalsForPicker (Paquete 3)', () => {
  const herd: Animal[] = [
    makeAnimal({ id: 'a1', earTagCode: '101', name: 'Lucero', electronicId: 'RFID-9988' }),
    makeAnimal({ id: 'a2', earTagCode: '2101', name: 'Estrella', tattooCode: 'TAT-77' }),
    makeAnimal({ id: 'a3', earTagCode: '305', name: 'Canéla', brandMark: 'H-SOL' }),
    makeAnimal({ id: 'a4', earTagCode: '10', name: 'Mora' }),
  ];

  it('returns full herd when query is empty', () => {
    expect(filterAnimalsForPicker(herd, '')).toHaveLength(4);
    expect(filterAnimalsForPicker(herd, '   ')).toHaveLength(4);
  });

  it('prioritizes exact and prefix earTagCode matches', () => {
    const res = filterAnimalsForPicker(herd, '101');
    expect(res.map(a => a.earTagCode)).toEqual(['101', '2101']);
  });

  it('matches names case- and accent-insensitively', () => {
    const res = filterAnimalsForPicker(herd, 'canela');
    expect(res.map(a => a.id)).toEqual(['a3']);
  });

  it('matches electronicId, tattooCode, and brandMark', () => {
    expect(filterAnimalsForPicker(herd, '9988').map(a => a.id)).toEqual(['a1']);
    expect(filterAnimalsForPicker(herd, 'tat-77').map(a => a.id)).toEqual(['a2']);
    expect(filterAnimalsForPicker(herd, 'h-sol').map(a => a.id)).toEqual(['a3']);
  });
});

describe('saveEntityWithOutbox for operational sync tables (Paquete 3)', () => {
  beforeEach(async () => {
    await db.syncOutbox.clear();
    await db.inventoryItems.clear();
    await db.nutritionPlans.clear();
    await db.staffTasks.clear();
    await db.healthSchedules.clear();
  });

  it('queues inventory, nutrition_plan, farm_task, and health_schedule with fieldClocks', async () => {
    const inv: InventoryItem = {
      id: 'inv-1',
      farmId: 'farm-test',
      name: 'Ivermectina 1%',
      category: 'medicine',
      unit: 'frasco',
      stock: 5,
      minStock: 2,
      movements: [],
      updatedAt: Date.now(),
      version: 1,
    };
    const nut: NutritionPlan = {
      id: 'nut-1',
      farmId: 'farm-test',
      name: 'Ración Hato Alto',
      targetGroup: 'Vacas en Ordeño',
      status: 'active',
      ingredients: [],
      updatedAt: Date.now(),
      version: 1,
    };
    const tsk: FarmTask = {
      id: 'tsk-1',
      farmId: 'farm-test',
      title: 'Revisar cerca eléctrica potrero norte',
      category: 'praderas',
      priority: 'high',
      status: 'pending',
      dueDate: '2026-12-22',
      updatedAt: Date.now(),
      version: 1,
    };
    const sch: HealthSchedule = {
      id: 'sch-1',
      farmId: 'farm-test',
      name: 'Ciclo Aftosa ICA',
      type: 'vaccine',
      targetCategory: 'Todo el hato',
      intervalDays: 180,
      nextDueDate: '2027-01-15',
      active: true,
      updatedAt: Date.now(),
      version: 1,
    };

    await saveEntityWithOutbox(db.inventoryItems, 'inventory', 'create', inv);
    await saveEntityWithOutbox(db.nutritionPlans, 'nutrition_plan', 'create', nut);
    await saveEntityWithOutbox(db.staffTasks, 'farm_task', 'create', tsk);
    await saveEntityWithOutbox(db.healthSchedules, 'health_schedule', 'create', sch);

    const outbox = await db.syncOutbox.toArray();
    expect(outbox).toHaveLength(4);
    expect(new Set(outbox.map(a => a.entityType))).toEqual(
      new Set(['inventory', 'nutrition_plan', 'farm_task', 'health_schedule'])
    );
    for (const action of outbox) {
      expect(action.status).toBe('pending');
      expect(action.clientHlc).toBeTruthy();
      expect(action.fieldClocks).toBeTruthy();
    }
  });
});

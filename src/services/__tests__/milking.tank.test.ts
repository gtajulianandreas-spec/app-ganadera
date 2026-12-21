import { describe, expect, it } from 'vitest';
import {
  HERD_TANK_ANIMAL_ID,
  isBulkTankMilking,
  type MilkingRecord,
} from '../../types/production';
import type { Animal } from '../../types/animal';
import {
  buildLactationSummaries,
  computeDailyHerdMilkTotals,
} from '../productionAnalytics';

describe('Bulk Tank vs Individual Milking Analytics', () => {
  it('identifies bulk tank records reliably', () => {
    expect(isBulkTankMilking({ recordScope: 'herd_tank', animalId: HERD_TANK_ANIMAL_ID })).toBe(true);
    expect(isBulkTankMilking({ animalId: '' })).toBe(true);
    expect(isBulkTankMilking({ recordScope: 'individual', animalId: 'cow-1' })).toBe(false);
  });

  it('prefers herd_tank totals over individual weighings on the same day (no double-counting)', () => {
    const records: MilkingRecord[] = [
      // Day 1: both tank (AM 300 + PM 200 = 500) and biweekly individual control (18 + 20 = 38)
      {
        id: 'm1',
        farmId: 'f1',
        animalId: HERD_TANK_ANIMAL_ID,
        recordScope: 'herd_tank',
        date: '2026-12-20',
        shift: 'AM',
        liters: 300,
        discardedLiters: 20,
        createdAt: 1,
      },
      {
        id: 'm2',
        farmId: 'f1',
        animalId: HERD_TANK_ANIMAL_ID,
        recordScope: 'herd_tank',
        date: '2026-12-20',
        shift: 'PM',
        liters: 200,
        createdAt: 2,
      },
      {
        id: 'm3',
        farmId: 'f1',
        animalId: 'cow-1',
        recordScope: 'individual',
        date: '2026-12-20',
        shift: 'AM',
        liters: 18,
        createdAt: 3,
      },
      {
        id: 'm4',
        farmId: 'f1',
        animalId: 'cow-2',
        recordScope: 'individual',
        date: '2026-12-20',
        shift: 'AM',
        liters: 20,
        createdAt: 4,
      },
      // Day 2: only individual weighings
      {
        id: 'm5',
        farmId: 'f1',
        animalId: 'cow-1',
        recordScope: 'individual',
        date: '2026-12-21',
        shift: 'AM',
        liters: 15,
        discardedLiters: 5,
        createdAt: 5,
      },
      {
        id: 'm6',
        farmId: 'f1',
        animalId: 'cow-2',
        recordScope: 'individual',
        date: '2026-12-21',
        shift: 'AM',
        liters: 17,
        createdAt: 6,
      },
    ];

    const totals = computeDailyHerdMilkTotals(records);
    expect(totals).toEqual([
      {
        date: '2026-12-20',
        totalLiters: 500,
        discardedLiters: 20,
        marketableLiters: 480,
        source: 'herd_tank',
      },
      {
        date: '2026-12-21',
        totalLiters: 32,
        discardedLiters: 5,
        marketableLiters: 27,
        source: 'individual',
      },
    ]);
  });

  it('excludes bulk tank records from per-cow lactation summaries', () => {
    const animals = [
      { id: 'cow-1', earTagCode: 'V-01', name: 'Lucero', gender: 'female', purpose: 'milk' },
    ] as Animal[];

    const milkings: MilkingRecord[] = [
      {
        id: 't1',
        farmId: 'f1',
        animalId: HERD_TANK_ANIMAL_ID,
        recordScope: 'herd_tank',
        date: '2026-12-20',
        shift: 'AM',
        liters: 500,
        createdAt: 1,
      },
    ];

    expect(buildLactationSummaries(animals, milkings, [], '2026-12-21')).toEqual([]);
  });
});

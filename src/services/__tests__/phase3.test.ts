import { describe, it, expect } from 'vitest';
import { applyInventoryMovement, computeInventoryAlerts } from '../inventoryService';
import { evaluateDietBalance } from '../nutritionEngine';
import {
  calculateDryMatterRequirement,
  calculateInbreedingEstimate,
  calculateMultiDayWithdrawalDate,
  calculateTapeWeightKg,
  calculateThi,
} from '../calculatorsEngine';
import { computeSmartAlerts } from '../alertsEngine';
import type { Animal } from '../../types/animal';
import type { HealthSchedule, InventoryItem, NutritionPlan } from '../../types/operations';
import type { HealthRecord } from '../../types/production';
import type { ReproductionEvent } from '../../types/reproduction';

describe('Phase 3 — Inventory, Alerts, Nutrition & Calculators', () => {
  it('applies inventory movements idempotently and prevents negative stock', () => {
    const baseItem: InventoryItem = {
      id: 'inv-1',
      farmId: 'f1',
      name: 'Pajilla Holstein',
      category: 'semen_straw',
      unit: 'pajilla',
      stock: 5,
      minStock: 2,
      expirationDate: '2026-12-28',
      movements: [],
      updatedAt: 1,
    };

    const m1 = applyInventoryMovement(baseItem, {
      id: 'm1',
      date: '2026-12-15',
      type: 'out',
      quantity: 2,
      referenceId: 'rep-100',
    });
    expect(m1.applied).toBe(true);
    expect(m1.item.stock).toBe(3);

    // Duplicate referenceId should be ignored idempotently
    const mDup = applyInventoryMovement(m1.item, {
      id: 'm2',
      date: '2026-12-15',
      type: 'out',
      quantity: 2,
      referenceId: 'rep-100',
    });
    expect(mDup.applied).toBe(false);
    expect(mDup.item.stock).toBe(3);

    // Over-deduction floors cleanly at 0
    const mFloor = applyInventoryMovement(m1.item, {
      id: 'm3',
      date: '2026-12-15',
      type: 'out',
      quantity: 10,
      referenceId: 'rep-101',
    });
    expect(mFloor.applied).toBe(true);
    expect(mFloor.item.stock).toBe(0);

    const invAlerts = computeInventoryAlerts([mFloor.item], '2026-12-15');
    expect(invAlerts.some(a => a.category === 'inventory' && a.severity === 'critical')).toBe(true);
    expect(invAlerts.some(a => a.title.includes('Próximo a vencer'))).toBe(true);
  });

  it('evaluates nutrition ration balance, dairy efficiency and silage autonomy', () => {
    const plan: NutritionPlan = {
      id: 'nut-1',
      farmId: 'f1',
      name: 'Hato Alto Ubaté',
      targetGroup: 'Vacas en ordeño',
      status: 'active',
      expectedMilkLiters: 24,
      ingredients: [
        {
          name: 'Kikuyo',
          group: 'forraje',
          kgFreshPerAnimalDay: 40,
          dryMatterPct: 20, // 8 kg DM
          crudeProteinPct: 16,
          costPerKg: 100,
        },
        {
          name: 'Concentrado 18%',
          group: 'concentrado',
          kgFreshPerAnimalDay: 6,
          dryMatterPct: 90, // 5.4 kg DM
          crudeProteinPct: 18,
          costPerKg: 2000,
        },
      ],
      reserveTotalKg: 7000,
      reserveDailyUseKg: 350,
      updatedAt: 1,
    };

    const res = evaluateDietBalance(plan);
    expect(res.totalFreshKg).toBe(46);
    expect(res.totalDryMatterKg).toBeCloseTo(13.4, 2);
    expect(res.weightedProteinPct).toBeCloseTo(16.8, 1);
    expect(res.dailyCostPerAnimal).toBe(16000);
    expect(res.milkPerKgConcentrate).toBe(4);
    expect(res.reserveAutonomyDays).toBe(20);
  });

  it('computes tape weight, THI, dry matter, inbreeding and multi-day withdrawals', () => {
    const tape = calculateTapeWeightKg(180, 150);
    expect(tape.crevatKg).toBeCloseTo(467, 0);
    expect(tape.schaefferKg).toBeGreaterThan(400);

    const thiCool = calculateThi(17, 70);
    const thiHot = calculateThi(36, 85);
    expect(thiCool.level).toBe('confort');
    expect(thiHot.level).toBe('severo');

    const req = calculateDryMatterRequirement(500, 20, 'lactante');
    expect(req.dmKgDay).toBeCloseTo(18.4, 1);
    expect(req.waterLitersDay).toBeGreaterThan(100);

    // 5-day treatment starting 2026-12-01 (last dose 2026-12-05) + 4 days withdrawal = 2026-12-09
    expect(calculateMultiDayWithdrawalDate('2026-12-01', 5, 4)).toBe('2026-12-09');

    const animals: Animal[] = [
      {
        id: 'gp',
        earTagCode: 'ABUELO-1',
        species: 'bovine',
        gender: 'male',
        birthDate: '2018-01-01',
        currentStage: 'adult',
        purpose: 'breeding',
        breedComposition: [{ breedId: 'hol', breedName: 'Holstein', percentage: 100 }],
        farmId: 'f1',
        status: 'active',
        createdAt: 1,
        updatedAt: 1,
        version: 1,
      },
      {
        id: 'sire',
        earTagCode: 'TORO-1',
        fatherId: 'gp',
        species: 'bovine',
        gender: 'male',
        birthDate: '2021-01-01',
        currentStage: 'adult',
        purpose: 'breeding',
        breedComposition: [{ breedId: 'hol', breedName: 'Holstein', percentage: 100 }],
        farmId: 'f1',
        status: 'active',
        createdAt: 1,
        updatedAt: 1,
        version: 1,
      },
      {
        id: 'dam',
        earTagCode: 'VACA-1',
        fatherId: 'gp',
        species: 'bovine',
        gender: 'female',
        birthDate: '2021-02-01',
        currentStage: 'adult',
        purpose: 'milk',
        breedComposition: [{ breedId: 'hol', breedName: 'Holstein', percentage: 100 }],
        farmId: 'f1',
        status: 'active',
        createdAt: 1,
        updatedAt: 1,
        version: 1,
      },
    ];

    const inb = calculateInbreedingEstimate('sire', 'dam', animals);
    expect(inb.coefficientPct).toBeCloseTo(12.5, 2);
    expect(inb.riskLevel).toBe('alto');
    expect(inb.sharedAncestors.some(a => a.id === 'gp')).toBe(true);
  });

  it('emits Phase 3 alerts for unknown withdrawal, post-service palpation and health schedules', () => {
    const healthRecords: HealthRecord[] = [
      {
        id: 'h-unk',
        animalId: 'c1',
        date: '2026-12-10',
        type: 'treatment',
        treatmentName: 'Antibiótico externo',
        withdrawalDaysMilk: 0,
        withdrawalDaysMeat: 0,
        withdrawalUnknown: true,
        episodeStatus: 'open',
        createdAt: 1,
      },
    ];
    const reproEvents: ReproductionEvent[] = [
      {
        id: 'r-svc',
        animalId: 'c1',
        eventType: 'insemination',
        date: '2026-11-05', // 40 days before 2026-12-15
        createdAt: 1,
        updatedAt: 1,
      },
    ];
    const healthSchedules: HealthSchedule[] = [
      {
        id: 'sch-1',
        farmId: 'f1',
        name: 'Aftosa Ciclo II',
        type: 'vaccine',
        targetCategory: 'Todo el hato',
        intervalDays: 180,
        nextDueDate: '2026-12-20',
        active: true,
        updatedAt: 1,
      },
    ];

    const alerts = computeSmartAlerts({
      healthRecords,
      reproEvents,
      stageCandidates: [],
      animalMap: new Map(),
      healthSchedules,
      todayStr: '2026-12-15',
    });

    expect(alerts.some(a => a.title.includes('Retiro Farmacológico Desconocido'))).toBe(true);
    expect(alerts.some(a => a.title.includes('Palpación / Ecografía Pendiente'))).toBe(true);
    expect(alerts.some(a => a.category === 'schedule' && a.targetTab === 'health')).toBe(true);
  });
});

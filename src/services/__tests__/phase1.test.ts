import { describe, it, expect } from 'vitest';
import {
  buildPedigreeTree,
  validateBreedComposition,
  wouldCreateGenealogyCycle,
} from '../genealogyService';
import { ReproductionEngine } from '../reproductionEngine';
import { buildLactationSummaries, computeWeightMetrics } from '../productionAnalytics';
import { FinancialEngine } from '../financialEngine';
import type { Animal } from '../../types/animal';
import type { MilkingRecord, WeightRecord } from '../../types/production';
import type { ReproductionEvent } from '../../types/reproduction';
import type { FinancialRecord } from '../../types/finance';

function makeAnimal(overrides: Partial<Animal> & { id: string; earTagCode: string }): Animal {
  return {
    species: 'bovine',
    gender: 'female',
    birthDate: '2022-01-15',
    currentStage: 'adult',
    purpose: 'milk',
    breedComposition: [{ breedId: 'hol', breedName: 'Holstein', percentage: 100 }],
    farmId: 'farm-ubate',
    status: 'active',
    createdAt: 1,
    updatedAt: 1,
    version: 1,
    ...overrides,
  };
}

describe('Phase 1 — Breed Composition & Genealogy', () => {
  it('validates multi-breed composition summing exactly 100%', () => {
    expect(
      validateBreedComposition([
        { breedId: 'hol', breedName: 'Holstein', percentage: 62.5 },
        { breedId: 'jer', breedName: 'Jersey', percentage: 37.5 },
      ]).valid
    ).toBe(true);

    expect(
      validateBreedComposition([
        { breedId: 'hol', breedName: 'Holstein', percentage: 60 },
        { breedId: 'jer', breedName: 'Jersey', percentage: 60 },
      ]).valid
    ).toBe(false);

    expect(
      validateBreedComposition([{ breedId: 'hol', breedName: 'Holstein', percentage: 0 }]).valid
    ).toBe(false);
  });

  it('builds 3-generation pedigree tree and rejects circular ancestry', () => {
    const gGrandMom = makeAnimal({ id: 'a-ggm', earTagCode: 'UB-001', name: 'Bisabuela' });
    const grandMom = makeAnimal({ id: 'a-gm', earTagCode: 'UB-010', name: 'Abuela', motherId: 'a-ggm' });
    const mom = makeAnimal({ id: 'a-m', earTagCode: 'UB-050', name: 'Madre', motherId: 'a-gm' });
    const dad = makeAnimal({ id: 'a-f', earTagCode: 'UB-099', gender: 'male', name: 'Toro Sabana' });
    const calf = makeAnimal({
      id: 'a-c',
      earTagCode: 'UB-100',
      name: 'Ternera',
      motherId: 'a-m',
      fatherId: 'a-f',
    });

    const herd = [gGrandMom, grandMom, mom, dad, calf];
    const tree = buildPedigreeTree('a-c', herd, 3);
    expect(tree.mother?.earTagCode).toBe('UB-050');
    expect(tree.mother?.parents?.mother?.earTagCode).toBe('UB-010');
    expect(tree.mother?.parents?.mother?.parents?.mother?.earTagCode).toBe('UB-001');
    expect(tree.father?.earTagCode).toBe('UB-099');

    expect(wouldCreateGenealogyCycle('a-ggm', 'a-c', herd)).toBe(true);
    expect(wouldCreateGenealogyCycle('a-c', 'a-c', herd)).toBe(true);
    expect(wouldCreateGenealogyCycle('a-c', 'a-m', herd)).toBe(false);
  });
});

describe('Phase 1 — Reproduction KPIs, Straws & Intervals', () => {
  it('calculates IEP, days open, calving-to-1st-service, and distinguishes services vs straws', () => {
    const cow = makeAnimal({
      id: 'cow-1',
      earTagCode: 'UB-201',
      birthDate: '2021-01-01',
      reproductiveStatus: 'prenada_confirmada',
    });

    const events: ReproductionEvent[] = [
      { id: 'r1', animalId: 'cow-1', eventType: 'calving', date: '2024-06-01', createdAt: 1, updatedAt: 1 },
      { id: 'r2', animalId: 'cow-1', eventType: 'insemination', date: '2024-08-20', strawsUsed: 2, createdAt: 2, updatedAt: 2 },
      { id: 'r3', animalId: 'cow-1', eventType: 'insemination', date: '2024-09-12', strawsUsed: 1, createdAt: 3, updatedAt: 3 },
      { id: 'r4', animalId: 'cow-1', eventType: 'pregnancy_check', date: '2024-11-01', pregnancyResult: 'pregnant', createdAt: 4, updatedAt: 4 },
      { id: 'r5', animalId: 'cow-1', eventType: 'calving', date: '2025-06-24', createdAt: 5, updatedAt: 5 },
    ];

    const kpis = ReproductionEngine.computeReproductionKpis([cow], events);
    expect(kpis.servicesCount).toBe(2);
    expect(kpis.strawsUsedTotal).toBe(3);
    expect(kpis.servicesPerConception).toBe(2);
    expect(kpis.strawsPerConception).toBe(3);
    expect(kpis.avgCalvingToFirstServiceDays).toBe(80);
    expect(kpis.avgDaysOpen).toBe(103);
    expect(kpis.avgCalvingIntervalDays).toBe(388);
  });

  it('avoids division by zero when herd or events are empty', () => {
    const kpis = ReproductionEngine.computeReproductionKpis([], []);
    expect(kpis.pregnancyRatePercent).toBeNull();
    expect(kpis.conceptionRatePercent).toBeNull();
    expect(kpis.servicesPerConception).toBeNull();
    expect(kpis.avgCalvingIntervalDays).toBeNull();
  });
});

describe('Phase 1 — Milk Curves, 305d Projection & Weight GDP', () => {
  it('separates discarded milk, computes 305d projection when DEL >= 15 and marks insufficient data otherwise', () => {
    const cow = makeAnimal({ id: 'c1', earTagCode: 'UB-301' });
    const repro: ReproductionEvent[] = [
      { id: 'calv1', animalId: 'c1', eventType: 'calving', date: '2026-01-01', createdAt: 1, updatedAt: 1 },
    ];
    const milkings: MilkingRecord[] = [
      { id: 'm1', animalId: 'c1', date: '2026-01-10', shift: 'AM', liters: 20, discardedLiters: 5, createdAt: 1 },
      { id: 'm2', animalId: 'c1', date: '2026-02-15', shift: 'AM', liters: 24, discardedLiters: 0, createdAt: 2 },
    ];

    const summaries = buildLactationSummaries([cow], milkings, repro, '2026-02-15');
    expect(summaries).toHaveLength(1);
    expect(summaries[0].observedTotalLiters).toBe(44);
    expect(summaries[0].discardedLiters).toBe(5);
    expect(summaries[0].marketableLiters).toBe(39);
    expect(summaries[0].daysInMilk).toBe(46);
    expect(summaries[0].projected305Liters).toBeGreaterThan(1000);

    // Early cow with only 1 milking day -> insufficient for 305d projection
    const early = buildLactationSummaries(
      [cow],
      [{ id: 'm3', animalId: 'c1', date: '2026-01-05', shift: 'AM', liters: 18, createdAt: 1 }],
      repro,
      '2026-01-05'
    );
    expect(early[0].projected305Liters).toBeNull();
  });

  it('computes positive & negative GDP, rejects zero-day intervals, and projects target sale weight', () => {
    const weights: WeightRecord[] = [
      { id: 'w1', animalId: 'n1', date: '2026-01-01', weightKg: 300, source: 'manual', createdAt: 1 },
      { id: 'w2', animalId: 'n1', date: '2026-01-01', weightKg: 305, source: 'manual', createdAt: 2 }, // same day
      { id: 'w3', animalId: 'n1', date: '2026-04-11', weightKg: 390, source: 'manual', createdAt: 3 }, // 100d later -> +0.9 kg/d
    ];
    const res = computeWeightMetrics(weights, 480);
    expect(res.points[1].adgKg).toBeUndefined();
    expect(res.overallAdgKg).toBe(0.9);
    expect(res.projectedSaleDate).toBe('2026-07-20'); // +90 kg / 0.9 = +100 days
  });
});

describe('Phase 1 — Cundiboyacense Accounting & Cash Flow', () => {
  it('separates cash vs accrued, supports new expense categories, and excludes discarded milk', () => {
    const financials: FinancialRecord[] = [
      { id: 'f1', farmId: 'f1', date: '2026-05-01', type: 'income', category: 'milk_sale', description: 'Colanta quincena', amount: 2_000_000, paymentMethod: 'transfer', accountingStatus: 'paid', createdAt: 1 },
      { id: 'f2', farmId: 'f1', date: '2026-05-02', type: 'income', category: 'animal_sale', description: 'Venta crédito', amount: 3_000_000, paymentMethod: 'credit', accountingStatus: 'accrued', createdAt: 2 },
      { id: 'f3', farmId: 'f1', date: '2026-05-03', type: 'expense', category: 'mineral_salt', description: 'Sal mineralizada', amount: 250_000, paymentMethod: 'cash', accountingStatus: 'paid', createdAt: 3 },
      { id: 'f4', farmId: 'f1', date: '2026-05-04', type: 'expense', category: 'payroll_parafiscales', description: 'Parafiscales ordeñador', amount: 450_000, paymentMethod: 'transfer', accountingStatus: 'paid', createdAt: 4 },
      { id: 'f5', farmId: 'f1', date: '2026-05-05', type: 'expense', category: 'extra_labor', description: 'Jornales cercado', amount: 150_000, paymentMethod: 'cash', accountingStatus: 'paid', createdAt: 5 },
      { id: 'f6', farmId: 'f1', date: '2026-05-06', type: 'expense', category: 'electricity', description: 'Energía cantina', amount: 150_000, paymentMethod: 'transfer', accountingStatus: 'paid', createdAt: 6 },
    ];
    const milkings: MilkingRecord[] = [
      { id: 'm1', animalId: 'c1', date: '2026-05-01', shift: 'AM', liters: 1100, discardedLiters: 100, createdAt: 1 },
    ];

    const summary = FinancialEngine.calculateUnitEconomics(financials, milkings, []);
    expect(summary.totalMilkProducedLiters).toBe(1100);
    expect(summary.totalDiscardedMilkLiters).toBe(100);
    expect(summary.marketableMilkLiters).toBe(1000);
    expect(summary.cashFlowIn).toBe(2_000_000);
    expect(summary.cashFlowOut).toBe(1_000_000);
    expect(summary.netCashFlow).toBe(1_000_000);
    expect(summary.totalBeefProducedKg).toBe(0);
    expect(summary.costPerKgGain).toBe(0);
  });
});

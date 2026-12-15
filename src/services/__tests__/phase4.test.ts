import { describe, it, expect } from 'vitest';
import { FinancialEngine } from '../financialEngine';
import {
  detectDataInconsistencies,
  detectMilkDropAnomalies,
  detectTargetWeightAlerts,
  evaluateClimateAlert,
  parseVoiceCommandToDraft,
} from '../herdIntelligenceService';
import type { Animal } from '../../types/animal';
import type { FinancialRecord } from '../../types/finance';
import type { MilkingRecord, WeightRecord } from '../../types/production';
import type { ReproductionEvent } from '../../types/reproduction';

function makeCow(overrides: Partial<Animal> & { id: string; earTagCode: string }): Animal {
  return {
    species: 'bovine',
    gender: 'female',
    birthDate: '2021-03-01',
    currentStage: 'adult',
    purpose: 'milk',
    breedComposition: [{ breedId: 'hol', breedName: 'Holstein', percentage: 100 }],
    farmId: 'f1',
    status: 'active',
    createdAt: 1,
    updatedAt: 1,
    version: 1,
    ...overrides,
  };
}

describe('Phase 4 — Finanzas Pro & Advanced Unit Economics', () => {
  it('applies custom cost allocation rules and computes milk settlement, carcass yield, loan and depreciation', () => {
    const financials: FinancialRecord[] = [
      {
        id: 'fin1',
        farmId: 'f1',
        date: '2026-12-01',
        type: 'expense',
        category: 'feed_supplement',
        description: 'Concentrado',
        amount: 1_000_000,
        paymentMethod: 'transfer',
        createdAt: 1,
      },
      {
        id: 'fin2',
        farmId: 'f1',
        date: '2026-12-02',
        type: 'expense',
        category: 'reproduction_supplies',
        description: 'Pajillas IATF',
        amount: 300_000,
        paymentMethod: 'cash',
        createdAt: 1,
      },
      {
        id: 'fin3',
        farmId: 'f1',
        date: '2026-12-05',
        type: 'income',
        category: 'milk_sale',
        description: 'Venta quincena',
        amount: 2_000_000,
        paymentMethod: 'transfer',
        createdAt: 1,
      },
    ];
    const milkings: MilkingRecord[] = [
      { id: 'm1', farmId: 'f1', animalId: 'c1', date: '2026-12-01', shift: 'AM', liters: 500, createdAt: 1 },
      { id: 'm2', farmId: 'f1', animalId: 'c2', date: '2026-12-02', shift: 'AM', liters: 500, createdAt: 1 },
    ];
    const weights: WeightRecord[] = [
      { id: 'w1', farmId: 'f1', animalId: 'c3', date: '2026-12-01', weightKg: 420, averageDailyGainKg: 0.8, source: 'manual', createdAt: 1 },
    ];
    const reproEvents: ReproductionEvent[] = [
      { id: 'r1', farmId: 'f1', animalId: 'c1', eventType: 'pregnancy_check', pregnancyResult: 'pregnant', date: '2026-12-03', createdAt: 1, updatedAt: 1 },
      { id: 'r2', farmId: 'f1', animalId: 'c2', eventType: 'pregnancy_check', pregnancyResult: 'pregnant', date: '2026-12-04', createdAt: 1, updatedAt: 1 },
    ];

    const customRules = {
      feedMilkPct: 90,
      laborMilkPct: 80,
      vetMilkPct: 50,
      pastureMilkPct: 50,
      otherMilkPct: 50,
    };

    const econ = FinancialEngine.calculateUnitEconomics(financials, milkings, weights, customRules);
    expect(econ.totalCostMilkProduction).toBe(1_050_000); // 90% of 1M + 50% of 300k
    expect(econ.totalCostBeefProduction).toBe(250_000);

    const adv = FinancialEngine.calculateAdvancedUnitKpis({
      animals: [makeCow({ id: 'c1', earTagCode: 'UB-1' }), makeCow({ id: 'c2', earTagCode: 'UB-2' })],
      milkings,
      weights,
      reproEvents,
      financials,
      farmAreaHa: 10,
      rules: customRules,
    });
    expect(adv.costPerPregnancy).toBe(150_000);
    expect(adv.beefKgPerHaYear).toBeCloseTo(28.8, 1);
    expect(adv.topCowProfitability.length).toBe(2);

    const settlement = FinancialEngine.calculateMilkSettlement({
      liters: 1000,
      basePricePerLiter: 1900,
      fatBonusPerLiter: 100,
      proteinBonusPerLiter: 50,
      hygieneBonusPerLiter: 50,
      rcsPenaltyPerLiter: 100,
    });
    expect(settlement.netPricePerLiter).toBe(2000);
    expect(settlement.totalNetAmount).toBe(2_000_000);

    expect(FinancialEngine.calculateCarcassYield(500, 275)).toBe(55);
    expect(FinancialEngine.calculateCarcassYield(0, 275)).toBe(0);

    const loan = FinancialEngine.calculateLoanAmortization(12_000_000, 12, 12);
    expect(loan.monthlyPayment).toBeGreaterThan(1_050_000);
    expect(loan.totalInterest).toBeGreaterThan(700_000);

    const dep = FinancialEngine.calculateAssetDepreciation(
      {
        id: 'ast1',
        name: 'Tanque frío 1500L',
        category: 'milking_equipment',
        acquisitionDate: '2024-01-10',
        acquisitionCost: 22_000_000,
        usefulLifeYears: 10,
        salvageValue: 2_000_000,
      },
      2026
    );
    expect(dep.annualDepreciation).toBe(2_000_000);
    expect(dep.accumulatedDepreciation).toBe(4_000_000);
    expect(dep.bookValue).toBe(18_000_000);
  });
});

describe('Phase 4 — Herd Intelligence, Climate & Voice Drafts', () => {
  it('detects milk drop anomalies, target weights, data inconsistencies, climate alerts and voice drafts', () => {
    const cows = [
      makeCow({ id: 'c1', earTagCode: 'HLP-101', name: 'Mariposa', currentWeightKg: 490, targetSaleWeightKg: 500 }),
      makeCow({ id: 'c2', earTagCode: 'HLP-102', birthDate: '2029-01-01' }),
    ];

    const milkings: MilkingRecord[] = [
      { id: 'm1', animalId: 'c1', date: '2026-12-10', shift: 'AM', liters: 20, createdAt: 1 },
      { id: 'm2', animalId: 'c1', date: '2026-12-11', shift: 'AM', liters: 20, createdAt: 2 },
      { id: 'm3', animalId: 'c1', date: '2026-12-12', shift: 'AM', liters: 13, createdAt: 3 }, // -35% drop
    ];
    const drops = detectMilkDropAnomalies(cows, milkings, 20);
    expect(drops.length).toBe(1);
    expect(drops[0].dropPct).toBe(35);

    const tw = detectTargetWeightAlerts(cows);
    expect(tw.length).toBe(1);
    expect(tw[0].earTagCode).toBe('HLP-101');

    const weights: WeightRecord[] = [
      { id: 'w1', animalId: 'c1', date: '2026-12-01', weightKg: 500, source: 'manual', createdAt: 1 },
      { id: 'w2', animalId: 'c1', date: '2026-12-10', weightKg: 400, source: 'manual', createdAt: 2 },
    ];
    const inc = detectDataInconsistencies(cows, weights, [], '2026-12-15');
    expect(inc.some(i => i.title.includes('futura'))).toBe(true);
    expect(inc.some(i => i.title.includes('Caída brusca de peso'))).toBe(true);

    const climate = evaluateClimateAlert(
      [
        { id: 'r1', date: '2026-12-13', millimeters: 90 },
        { id: 'r2', date: '2026-12-14', millimeters: 80 },
      ],
      '2026-12-15'
    );
    expect(climate?.hasAlert).toBe(true);
    expect(climate?.rain7dMm).toBe(170);

    const voiceMilk = parseVoiceCommandToDraft('ordeño HLP-101 18.5 litros tarde', cows);
    expect(voiceMilk.kind).toBe('milking');
    expect(voiceMilk.animalId).toBe('c1');
    expect(voiceMilk.numericValue).toBe(18.5);
    expect(voiceMilk.shift).toBe('PM');
    expect(voiceMilk.confidence).toBe('high');

    const voiceWeight = parseVoiceCommandToDraft('pesaje HLP-102 440 kilos', cows);
    expect(voiceWeight.kind).toBe('weight');
    expect(voiceWeight.animalId).toBe('c2');
    expect(voiceWeight.numericValue).toBe(440);
  });
});

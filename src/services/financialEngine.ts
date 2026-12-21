import type { FinancialRecord, UnitEconomicsSummary } from '../types/finance';
import type { MilkingRecord, WeightRecord } from '../types/production';
import type { Animal } from '../types/animal';
import type { ReproductionEvent } from '../types/reproduction';
import {
  DEFAULT_COST_ALLOCATION_RULES,
  type CostAllocationRules,
  type FarmAsset,
} from '../types/financePro';
import { computeDailyHerdMilkTotals } from './productionAnalytics';

export interface AdvancedUnitKpisSummary {
  costPerPregnancy: number | null;
  beefKgPerHaYear: number | null;
  topCowProfitability: Array<{
    animalId: string;
    earTagCode: string;
    name?: string;
    marketableLiters: number;
    estRevenue: number;
    estCost: number;
    estMargin: number;
  }>;
}

export class FinancialEngine {
  public static calculateUnitEconomics(
    financials: FinancialRecord[],
    milkings: MilkingRecord[],
    weights: WeightRecord[],
    rules?: CostAllocationRules
  ): UnitEconomicsSummary {
    let totalIncome = 0;
    let totalExpense = 0;
    let cashFlowIn = 0;
    let cashFlowOut = 0;
    let totalMilkRevenue = 0;
    let totalBeefRevenue = 0;

    let feedCost = 0;
    let vetCost = 0;
    let laborCost = 0;
    let pastureCost = 0;
    let otherCost = 0;

    for (const rec of financials) {
      const isCash = rec.accountingStatus !== 'accrued' && rec.paymentMethod !== 'credit';
      if (rec.type === 'income') {
        totalIncome += rec.amount;
        if (isCash) cashFlowIn += rec.amount;
        if (rec.category === 'milk_sale') totalMilkRevenue += rec.amount;
        if (rec.category === 'animal_sale') totalBeefRevenue += rec.amount;
      } else {
        totalExpense += rec.amount;
        if (isCash) cashFlowOut += rec.amount;

        if (
          rec.category === 'feed_supplement' ||
          rec.category === 'mineral_salt' ||
          rec.category === 'supplements'
        ) {
          feedCost += rec.amount;
        } else if (
          rec.category === 'veterinary_medicine' ||
          rec.category === 'veterinary_fees' ||
          rec.category === 'reproduction_supplies'
        ) {
          vetCost += rec.amount;
        } else if (
          rec.category === 'labor_payroll' ||
          rec.category === 'payroll_parafiscales' ||
          rec.category === 'extra_labor'
        ) {
          laborCost += rec.amount;
        } else if (
          rec.category === 'pasture_fertilizer' ||
          rec.category === 'pest_weed_control'
        ) {
          pastureCost += rec.amount;
        } else {
          otherCost += rec.amount;
        }
      }
    }

    // Total vs Discarded vs Marketable milk production (anti double-counting: tank > individual per date)
    let totalMilkProducedLiters = 0;
    let totalDiscardedMilkLiters = 0;
    for (const day of computeDailyHerdMilkTotals(milkings)) {
      totalMilkProducedLiters += day.totalLiters;
      totalDiscardedMilkLiters += day.discardedLiters;
    }
    const marketableMilkLiters = Math.max(0, totalMilkProducedLiters - totalDiscardedMilkLiters);

    const r = rules || DEFAULT_COST_ALLOCATION_RULES;
    const feedPct = Math.min(100, Math.max(0, r.feedMilkPct));
    const laborPct = Math.min(100, Math.max(0, r.laborMilkPct));
    const vetPct = Math.min(100, Math.max(0, r.vetMilkPct));
    const pasturePct = Math.min(100, Math.max(0, r.pastureMilkPct));
    const otherPct = Math.min(100, Math.max(0, r.otherMilkPct));

    const totalCostMilkProduction = Number(
      (
        (feedCost * feedPct +
          laborCost * laborPct +
          vetCost * vetPct +
          pastureCost * pasturePct +
          otherCost * otherPct) /
        100
      ).toFixed(2)
    );
    const totalCostBeefProduction = Number(
      (
        (feedCost * (100 - feedPct) +
          laborCost * (100 - laborPct) +
          vetCost * (100 - vetPct) +
          pastureCost * (100 - pasturePct) +
          otherCost * (100 - otherPct)) /
        100
      ).toFixed(2)
    );

    // Cost per marketable liter of milk
    const costPerLiterMilk =
      marketableMilkLiters > 0 ? totalCostMilkProduction / marketableMilkLiters : 0;

    const avgMilkPrice =
      marketableMilkLiters > 0 && totalMilkRevenue > 0
        ? totalMilkRevenue / marketableMilkLiters
        : 0;

    const grossMarginPerLiterMilk = avgMilkPrice > 0 ? avgMilkPrice - costPerLiterMilk : 0;

    // Weight gain calculations from valid positive ADG weight records (no fabricated fallback)
    const validGains = weights.filter((w) => (w.averageDailyGainKg || 0) > 0);
    const totalBeefProducedKg = validGains.reduce(
      (sum, w) => sum + (w.averageDailyGainKg || 0) * 30,
      0
    );

    const costPerKgGain =
      totalBeefProducedKg > 0 ? totalCostBeefProduction / totalBeefProducedKg : 0;

    const avgBeefPrice =
      totalBeefRevenue > 0 && totalBeefProducedKg > 0
        ? totalBeefRevenue / totalBeefProducedKg
        : 0;

    const grossMarginPerKgBeef = avgBeefPrice > 0 ? avgBeefPrice - costPerKgGain : 0;

    const netProfit = totalIncome - totalExpense;
    const netCashFlow = cashFlowIn - cashFlowOut;
    const profitMarginPercent = totalIncome > 0 ? (netProfit / totalIncome) * 100 : 0;

    const breakEvenMilkLitersMonthly =
      grossMarginPerLiterMilk > 0
        ? (laborCost + pastureCost + otherCost) / grossMarginPerLiterMilk
        : 0;

    return {
      totalMilkProducedLiters: Math.round(totalMilkProducedLiters),
      totalDiscardedMilkLiters: Math.round(totalDiscardedMilkLiters),
      marketableMilkLiters: Math.round(marketableMilkLiters),
      totalMilkRevenue,
      totalCostMilkProduction,
      costPerLiterMilk: Number(costPerLiterMilk.toFixed(3)),
      grossMarginPerLiterMilk: Number(grossMarginPerLiterMilk.toFixed(3)),

      totalBeefProducedKg: Math.round(totalBeefProducedKg),
      totalBeefRevenue,
      totalCostBeefProduction,
      costPerKgGain: Number(costPerKgGain.toFixed(2)),
      grossMarginPerKgBeef: Number(grossMarginPerKgBeef.toFixed(2)),

      totalIncome,
      totalExpense,
      cashFlowIn,
      cashFlowOut,
      netCashFlow,
      netProfit,
      profitMarginPercent: Number(profitMarginPercent.toFixed(1)),
      breakEvenMilkLitersMonthly: Math.round(breakEvenMilkLitersMonthly),
    };
  }

  public static calculateMilkSettlement(params: {
    liters: number;
    basePricePerLiter: number;
    fatBonusPerLiter?: number;
    proteinBonusPerLiter?: number;
    hygieneBonusPerLiter?: number;
    rcsPenaltyPerLiter?: number;
  }): { netPricePerLiter: number; totalNetAmount: number } {
    const netPricePerLiter = Math.max(
      0,
      (params.basePricePerLiter || 0) +
        (params.fatBonusPerLiter || 0) +
        (params.proteinBonusPerLiter || 0) +
        (params.hygieneBonusPerLiter || 0) -
        (params.rcsPenaltyPerLiter || 0)
    );
    const totalNetAmount = Math.round(Math.max(0, params.liters || 0) * netPricePerLiter);
    return {
      netPricePerLiter: Number(netPricePerLiter.toFixed(2)),
      totalNetAmount,
    };
  }

  public static calculateCarcassYield(liveWeightKg: number, carcassWeightKg: number): number {
    if (!Number.isFinite(liveWeightKg) || liveWeightKg <= 0 || !Number.isFinite(carcassWeightKg) || carcassWeightKg <= 0) {
      return 0;
    }
    return Number(((carcassWeightKg / liveWeightKg) * 100).toFixed(2));
  }

  public static calculateLoanAmortization(
    principal: number,
    annualRatePct: number,
    termMonths: number
  ): { monthlyPayment: number; totalInterest: number; totalRepayment: number } {
    const p = Math.max(0, principal || 0);
    const n = Math.max(1, Math.round(termMonths || 1));
    const r = Math.max(0, annualRatePct || 0) / 100 / 12;

    if (p <= 0) return { monthlyPayment: 0, totalInterest: 0, totalRepayment: 0 };
    if (r === 0) {
      const payment = p / n;
      return {
        monthlyPayment: Math.round(payment),
        totalInterest: 0,
        totalRepayment: Math.round(p),
      };
    }

    const factor = Math.pow(1 + r, n);
    const monthly = (p * (r * factor)) / (factor - 1);
    const totalRepayment = monthly * n;
    return {
      monthlyPayment: Math.round(monthly),
      totalInterest: Math.round(totalRepayment - p),
      totalRepayment: Math.round(totalRepayment),
    };
  }

  public static calculateAssetDepreciation(
    asset: FarmAsset,
    referenceYear: number = new Date().getFullYear()
  ): { annualDepreciation: number; accumulatedDepreciation: number; bookValue: number } {
    const cost = Math.max(0, asset.acquisitionCost || 0);
    const salvage = Math.min(cost, Math.max(0, asset.salvageValue || 0));
    const life = Math.max(1, asset.usefulLifeYears || 1);
    const annual = (cost - salvage) / life;

    const acqYear = Number.parseInt((asset.acquisitionDate || '').slice(0, 4), 10);
    const elapsedYears = Number.isFinite(acqYear)
      ? Math.min(life, Math.max(0, referenceYear - acqYear))
      : 0;

    const accumulated = Math.min(cost - salvage, annual * elapsedYears);
    const bookValue = Math.max(salvage, cost - accumulated);
    return {
      annualDepreciation: Math.round(annual),
      accumulatedDepreciation: Math.round(accumulated),
      bookValue: Math.round(bookValue),
    };
  }

  public static calculateAdvancedUnitKpis(params: {
    animals: Animal[];
    milkings: MilkingRecord[];
    weights: WeightRecord[];
    reproEvents: ReproductionEvent[];
    financials: FinancialRecord[];
    farmAreaHa?: number;
    rules?: CostAllocationRules;
  }): AdvancedUnitKpisSummary {
    const unit = this.calculateUnitEconomics(
      params.financials,
      params.milkings,
      params.weights,
      params.rules
    );

    const reproExpenses = params.financials
      .filter(f => f.type === 'expense' && f.category === 'reproduction_supplies')
      .reduce((s, f) => s + f.amount, 0);
    const confirmedPregnancies = params.reproEvents.filter(
      r => r.eventType === 'pregnancy_check' && r.pregnancyResult === 'pregnant'
    ).length;

    const costPerPregnancy =
      confirmedPregnancies > 0 && reproExpenses > 0
        ? Math.round(reproExpenses / confirmedPregnancies)
        : null;

    const area = params.farmAreaHa || 0;
    const beefKgPerHaYear =
      area > 0 && unit.totalBeefProducedKg > 0
        ? Number(((unit.totalBeefProducedKg * 12) / area).toFixed(1))
        : null;

    const avgMilkPrice =
      unit.marketableMilkLiters > 0 && unit.totalMilkRevenue > 0
        ? unit.totalMilkRevenue / unit.marketableMilkLiters
        : 0;

    const milkByAnimal = new Map<string, number>();
    for (const m of params.milkings) {
      const mkt = Math.max(0, m.liters - (m.discardedLiters || 0));
      milkByAnimal.set(m.animalId, (milkByAnimal.get(m.animalId) || 0) + mkt);
    }

    const animalMap = new Map(params.animals.map(a => [a.id, a]));
    const topCowProfitability = Array.from(milkByAnimal.entries())
      .map(([animalId, marketableLiters]) => {
        const a = animalMap.get(animalId);
        const estRevenue = Math.round(marketableLiters * avgMilkPrice);
        const estCost = Math.round(marketableLiters * unit.costPerLiterMilk);
        return {
          animalId,
          earTagCode: a?.earTagCode || animalId,
          name: a?.name,
          marketableLiters: Number(marketableLiters.toFixed(1)),
          estRevenue,
          estCost,
          estMargin: estRevenue - estCost,
        };
      })
      .sort((a, b) => b.estMargin - a.estMargin)
      .slice(0, 6);

    return {
      costPerPregnancy,
      beefKgPerHaYear,
      topCowProfitability,
    };
  }
}

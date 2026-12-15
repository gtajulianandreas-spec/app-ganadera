import type { NutritionPlan } from '../types/operations';

export interface DietBalanceSummary {
  totalFreshKg: number;
  totalDryMatterKg: number;
  weightedProteinPct: number;
  foragePct: number;
  concentratePct: number;
  dailyCostPerAnimal: number;
  milkPerKgConcentrate: number | null;
  dmPerKgGain: number | null;
  reserveAutonomyDays: number | null;
}

export function evaluateDietBalance(plan: NutritionPlan): DietBalanceSummary {
  let totalFreshKg = 0;
  let totalDryMatterKg = 0;
  let proteinMassKg = 0;
  let forageDmKg = 0;
  let concentrateDmKg = 0;
  let concentrateFreshKg = 0;
  let dailyCostPerAnimal = 0;

  for (const ing of plan.ingredients || []) {
    const fresh = Math.max(0, ing.kgFreshPerAnimalDay || 0);
    const dmPct = Math.min(100, Math.max(0, ing.dryMatterPct || 0)) / 100;
    const cpPct = Math.min(100, Math.max(0, ing.crudeProteinPct || 0)) / 100;
    const cost = Math.max(0, ing.costPerKg || 0);

    const dmKg = fresh * dmPct;
    totalFreshKg += fresh;
    totalDryMatterKg += dmKg;
    proteinMassKg += dmKg * cpPct;
    dailyCostPerAnimal += fresh * cost;

    if (ing.group === 'forraje' || ing.group === 'conservado') {
      forageDmKg += dmKg;
    } else if (ing.group === 'concentrado') {
      concentrateDmKg += dmKg;
      concentrateFreshKg += fresh;
    }
  }

  const weightedProteinPct =
    totalDryMatterKg > 0 ? Number(((proteinMassKg / totalDryMatterKg) * 100).toFixed(1)) : 0;
  const foragePct =
    totalDryMatterKg > 0 ? Number(((forageDmKg / totalDryMatterKg) * 100).toFixed(1)) : 0;
  const concentratePct =
    totalDryMatterKg > 0 ? Number(((concentrateDmKg / totalDryMatterKg) * 100).toFixed(1)) : 0;

  const milkPerKgConcentrate =
    plan.expectedMilkLiters && plan.expectedMilkLiters > 0 && concentrateFreshKg > 0
      ? Number((plan.expectedMilkLiters / concentrateFreshKg).toFixed(2))
      : null;

  const dmPerKgGain =
    plan.expectedAdgKg && plan.expectedAdgKg > 0 && totalDryMatterKg > 0
      ? Number((totalDryMatterKg / plan.expectedAdgKg).toFixed(2))
      : null;

  const reserveAutonomyDays =
    plan.reserveTotalKg &&
    plan.reserveTotalKg > 0 &&
    plan.reserveDailyUseKg &&
    plan.reserveDailyUseKg > 0
      ? Math.floor(plan.reserveTotalKg / plan.reserveDailyUseKg)
      : null;

  return {
    totalFreshKg: Number(totalFreshKg.toFixed(2)),
    totalDryMatterKg: Number(totalDryMatterKg.toFixed(2)),
    weightedProteinPct,
    foragePct,
    concentratePct,
    dailyCostPerAnimal: Math.round(dailyCostPerAnimal),
    milkPerKgConcentrate,
    dmPerKgGain,
    reserveAutonomyDays,
  };
}

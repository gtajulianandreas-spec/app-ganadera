import type { Animal, Farm, Pasture } from '../types/animal';
import type { MilkingRecord, WeightRecord } from '../types/production';
import type { RainfallRecord } from '../types/financePro';
import type {
  ManureManagementSystem,
  NdviPastureRecord,
  WhatsAppNotificationConfig,
} from '../types/ecosystem';

export interface EnvironmentalFootprintSummary {
  grossCo2EqTonsYr: number;
  manureReductionTonsYr: number;
  silvopastoralCaptureTonsYr: number;
  netCo2EqTonsYr: number;
  kgCo2PerLiterMilk: number | null;
  kgCo2PerKgBeef: number | null;
  waterM3PerYear: number;
  grade: 'A' | 'B' | 'C' | 'D';
}

const MANURE_REDUCTION_FACTOR: Record<ManureManagementSystem, number> = {
  pastoreo_directo: 0,
  laguna: 0.05,
  compostaje: 0.12,
  biodigestor: 0.25,
};

export function calculateEnvironmentalFootprint(params: {
  animals: Animal[];
  milkings: MilkingRecord[];
  weights: WeightRecord[];
  farm?: Farm;
}): EnvironmentalFootprintSummary {
  const active = params.animals.filter(a => a.status === 'active');
  const profile = params.farm?.sustainabilityProfile;

  // IPCC Tier 1 approximate bovine annual emissions (enteric + manure t CO2eq/head/year)
  let entericTons = 0;
  let manureTons = 0;
  for (const a of active) {
    if (a.currentStage === 'calf') {
      entericTons += 0.38;
      manureTons += 0.07;
    } else if (a.currentStage === 'weaned' || a.currentStage === 'juvenile') {
      entericTons += 0.9;
      manureTons += 0.15;
    } else if (a.purpose === 'milk' || a.lactationStatus === 'lactante_hato') {
      entericTons += 2.0;
      manureTons += 0.35;
    } else {
      entericTons += 1.4;
      manureTons += 0.25;
    }
  }

  const manureFactor = MANURE_REDUCTION_FACTOR[profile?.manureSystem || 'pastoreo_directo'] ?? 0;
  const manureReductionTonsYr = Number((manureTons * manureFactor).toFixed(2));
  const grossCo2EqTonsYr = Number((entericTons + manureTons - manureReductionTonsYr).toFixed(2));

  const silvoHa = Math.max(0, profile?.silvopastoralHa || 0);
  const treeBonusFactor = 1 + Math.min(50, Math.max(0, profile?.treeCoverPct || 0)) / 100;
  // Silvopastoral systems capture ~6.5 t CO2/ha/year
  const silvopastoralCaptureTonsYr = Number((silvoHa * 6.5 * treeBonusFactor).toFixed(2));

  const netCo2EqTonsYr = Number((grossCo2EqTonsYr - silvopastoralCaptureTonsYr).toFixed(2));

  const totalMilkLiters = params.milkings.reduce((s, m) => s + Math.max(0, m.liters), 0);
  const kgCo2PerLiterMilk =
    totalMilkLiters > 0 ? Number(((Math.max(0, netCo2EqTonsYr) * 1000) / (totalMilkLiters * 12)).toFixed(2)) : null;

  const totalBeefGainKg = params.weights
    .filter(w => (w.averageDailyGainKg || 0) > 0)
    .reduce((s, w) => s + (w.averageDailyGainKg || 0) * 30, 0);
  const kgCo2PerKgBeef =
    totalBeefGainKg > 0 ? Number(((Math.max(0, netCo2EqTonsYr) * 1000) / (totalBeefGainKg * 12)).toFixed(2)) : null;

  // Animal drinking water (~55 L/UGG/day) + parlor wash water
  const drinkingLitersDay = active.length * 55;
  const washLitersDay = Math.max(0, profile?.dailyWashWaterLiters || 0);
  const waterM3PerYear = Math.round(((drinkingLitersDay + washLitersDay) * 365) / 1000);

  let grade: EnvironmentalFootprintSummary['grade'] = 'C';
  if (active.length === 0) grade = 'B';
  else {
    const netPerHead = netCo2EqTonsYr / active.length;
    if (netPerHead <= 0.6) grade = 'A';
    else if (netPerHead <= 1.2) grade = 'B';
    else if (netPerHead <= 1.9) grade = 'C';
    else grade = 'D';
  }

  return {
    grossCo2EqTonsYr,
    manureReductionTonsYr,
    silvopastoralCaptureTonsYr,
    netCo2EqTonsYr,
    kgCo2PerLiterMilk,
    kgCo2PerKgBeef,
    waterM3PerYear,
    grade,
  };
}

export interface NdviPastureForecast {
  pastureName: string;
  latestNdvi: number;
  latestDate: string;
  vigorLabel: 'Óptimo' | 'Moderado' | 'Estrés hídrico/bajo vigor';
  rain30dMm: number;
  recommendedDaysToGraze: number;
}

export function evaluateNdviAndPastureForecast(params: {
  ndviRecords: NdviPastureRecord[];
  rainfallLogs?: RainfallRecord[];
  pastures: Pasture[];
  todayStr?: string;
}): NdviPastureForecast[] {
  const todayStr = params.todayStr ?? new Date().toISOString().split('T')[0];
  const d30 = new Date(`${todayStr}T00:00:00Z`);
  d30.setUTCDate(d30.getUTCDate() - 30);
  const start30Str = d30.toISOString().split('T')[0];

  const rain30dMm = Number(
    (params.rainfallLogs || [])
      .filter(r => r.date >= start30Str && r.date <= todayStr)
      .reduce((s, r) => s + Math.max(0, r.millimeters || 0), 0)
      .toFixed(1)
  );

  const latestByPasture = new Map<string, NdviPastureRecord>();
  for (const rec of params.ndviRecords) {
    const key = rec.pastureName.trim() || 'Predio';
    const prev = latestByPasture.get(key);
    if (!prev || rec.date >= prev.date) {
      latestByPasture.set(key, rec);
    }
  }

  const rainFactor = rain30dMm >= 60 ? 0.85 : rain30dMm <= 15 ? 1.2 : 1.0;

  return Array.from(latestByPasture.values()).map(rec => {
    const vigorLabel: NdviPastureForecast['vigorLabel'] =
      rec.ndviValue >= 0.65
        ? 'Óptimo'
        : rec.ndviValue >= 0.45
        ? 'Moderado'
        : 'Estrés hídrico/bajo vigor';

    const matchedPasture = params.pastures.find(
      p => p.name.toLowerCase() === rec.pastureName.toLowerCase()
    );
    const baseWait =
      rec.ndviValue >= 0.65 ? 0 : rec.ndviValue >= 0.45 ? 12 : 24;
    const restGap = matchedPasture
      ? Math.max(0, (matchedPasture.targetRestDays ?? 35) - (matchedPasture.restingDays || 0))
      : baseWait;
    const recommendedDaysToGraze = Math.round(
      Math.max(baseWait, restGap) * rainFactor
    );

    return {
      pastureName: rec.pastureName,
      latestNdvi: rec.ndviValue,
      latestDate: rec.date,
      vigorLabel,
      rain30dMm,
      recommendedDaysToGraze,
    };
  });
}

export function buildWhatsAppDailyBrief(params: {
  farmName: string;
  activeAnimals: number;
  alertsCount: number;
  criticalAlerts: string[];
  milkTodayLiters: number;
  config?: WhatsAppNotificationConfig;
}): { text: string; waMeUrl: string | null } {
  const lines = [
    `*MUUMORIA — Resumen Diario (${params.farmName})*`,
    `• Cabezas activas: ${params.activeAnimals}`,
    `• Leche registrada hoy: ${params.milkTodayLiters} L`,
    `• Alertas activas: ${params.alertsCount}`,
  ];
  if (params.criticalAlerts.length > 0) {
    lines.push('• Prioritarias:');
    params.criticalAlerts.slice(0, 3).forEach(a => lines.push(`  - ${a}`));
  }
  const text = lines.join('\n');

  if (!params.config?.optIn) {
    return { text, waMeUrl: null };
  }
  const digits = (params.config.phoneE164 || '').replace(/[^\d]/g, '');
  if (digits.length < 8) {
    return { text, waMeUrl: null };
  }
  return {
    text,
    waMeUrl: `https://wa.me/${digits}?text=${encodeURIComponent(text)}`,
  };
}

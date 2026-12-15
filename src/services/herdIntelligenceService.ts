import type { Animal } from '../types/animal';
import type { MilkingRecord, WeightRecord } from '../types/production';
import type { ReproductionEvent } from '../types/reproduction';
import type { RainfallRecord } from '../types/financePro';

export interface MilkDropAnomaly {
  animalId: string;
  earTagCode: string;
  name?: string;
  latestDate: string;
  latestLiters: number;
  baselineLiters: number;
  dropPct: number;
}

export interface TargetWeightAlert {
  animalId: string;
  earTagCode: string;
  name?: string;
  currentWeightKg: number;
  targetSaleWeightKg: number;
  reached: boolean;
}

export interface HerdInconsistencyItem {
  id: string;
  severity: 'warning' | 'info';
  title: string;
  detail: string;
  animalTag?: string;
}

export interface ClimateAlertSummary {
  hasAlert: boolean;
  severity: 'warning' | 'info';
  title: string;
  detail: string;
  rain7dMm: number;
}

export interface VoiceActionDraft {
  kind: 'milking' | 'weight' | 'heat' | 'unknown';
  transcript: string;
  animalId?: string;
  earTagCode?: string;
  animalLabel?: string;
  numericValue?: number;
  shift?: 'AM' | 'NOON' | 'PM';
  summary: string;
  confidence: 'high' | 'low';
}

export function detectMilkDropAnomalies(
  animals: Animal[],
  milkings: MilkingRecord[],
  dropThresholdPct: number = 20
): MilkDropAnomaly[] {
  const animalMap = new Map(animals.map(a => [a.id, a]));
  const byAnimalDate = new Map<string, Map<string, number>>();

  for (const m of milkings) {
    if (!byAnimalDate.has(m.animalId)) byAnimalDate.set(m.animalId, new Map());
    const dMap = byAnimalDate.get(m.animalId)!;
    dMap.set(m.date, (dMap.get(m.date) || 0) + Math.max(0, m.liters));
  }

  const anomalies: MilkDropAnomaly[] = [];
  for (const [animalId, dMap] of byAnimalDate.entries()) {
    const days = Array.from(dMap.entries()).sort(([d1], [d2]) => d1.localeCompare(d2));
    if (days.length < 3) continue;

    const [latestDate, latestLiters] = days[days.length - 1];
    const prior = days.slice(Math.max(0, days.length - 8), days.length - 1);
    const baselineLiters =
      prior.reduce((sum, [, lit]) => sum + lit, 0) / prior.length;

    if (baselineLiters <= 0) continue;
    const dropPct = ((baselineLiters - latestLiters) / baselineLiters) * 100;
    if (dropPct >= dropThresholdPct) {
      const a = animalMap.get(animalId);
      anomalies.push({
        animalId,
        earTagCode: a?.earTagCode || animalId,
        name: a?.name,
        latestDate,
        latestLiters: Number(latestLiters.toFixed(1)),
        baselineLiters: Number(baselineLiters.toFixed(1)),
        dropPct: Math.round(dropPct),
      });
    }
  }

  return anomalies.sort((a, b) => b.dropPct - a.dropPct);
}

export function detectTargetWeightAlerts(animals: Animal[]): TargetWeightAlert[] {
  const alerts: TargetWeightAlert[] = [];
  for (const a of animals) {
    if (a.status !== 'active' || !a.targetSaleWeightKg || a.targetSaleWeightKg <= 0 || !a.currentWeightKg) {
      continue;
    }
    const ratio = a.currentWeightKg / a.targetSaleWeightKg;
    if (ratio >= 0.95) {
      alerts.push({
        animalId: a.id,
        earTagCode: a.earTagCode,
        name: a.name,
        currentWeightKg: a.currentWeightKg,
        targetSaleWeightKg: a.targetSaleWeightKg,
        reached: a.currentWeightKg >= a.targetSaleWeightKg,
      });
    }
  }
  return alerts;
}

export function detectDataInconsistencies(
  animals: Animal[],
  weights: WeightRecord[],
  reproEvents: ReproductionEvent[],
  todayStr: string = new Date().toISOString().split('T')[0]
): HerdInconsistencyItem[] {
  const issues: HerdInconsistencyItem[] = [];
  const animalMap = new Map(animals.map(a => [a.id, a]));

  for (const a of animals) {
    if (a.birthDate && a.birthDate > todayStr) {
      issues.push({
        id: `inc_birth_${a.id}`,
        severity: 'warning',
        title: 'Fecha de nacimiento futura',
        detail: `${a.earTagCode} registra nacimiento el ${a.birthDate}.`,
        animalTag: a.earTagCode,
      });
    }
  }

  const weightsByAnimal = new Map<string, WeightRecord[]>();
  for (const w of weights) {
    const arr = weightsByAnimal.get(w.animalId) || [];
    arr.push(w);
    weightsByAnimal.set(w.animalId, arr);
  }
  for (const [animalId, list] of weightsByAnimal.entries()) {
    const sorted = [...list].sort((x, y) => x.date.localeCompare(y.date));
    for (let i = 1; i < sorted.length; i++) {
      const prev = sorted[i - 1];
      const curr = sorted[i];
      if (prev.weightKg > 0 && (prev.weightKg - curr.weightKg) / prev.weightKg > 0.15) {
        const a = animalMap.get(animalId);
        issues.push({
          id: `inc_w_${curr.id}`,
          severity: 'warning',
          title: 'Caída brusca de peso (>15%)',
          detail: `${a?.earTagCode || animalId}: pasó de ${prev.weightKg} kg (${prev.date}) a ${curr.weightKg} kg (${curr.date}). Verifica digitación o sanidad.`,
          animalTag: a?.earTagCode || animalId,
        });
      }
    }
  }

  for (const a of animals) {
    if (a.gender !== 'female' || a.status !== 'active') continue;
    const svcs = reproEvents.filter(
      r => r.animalId === a.id && (r.eventType === 'insemination' || r.eventType === 'bull_service')
    );
    const hasPreg = reproEvents.some(
      r => r.animalId === a.id && r.eventType === 'pregnancy_check' && r.pregnancyResult === 'pregnant'
    );
    if (svcs.length >= 3 && !hasPreg) {
      issues.push({
        id: `inc_rep_${a.id}`,
        severity: 'info',
        title: 'Hembra repetidora (>= 3 servicios)',
        detail: `${a.earTagCode} acumula ${svcs.length} servicios sin preñez confirmada. Evaluar fertilidad.`,
        animalTag: a.earTagCode,
      });
    }
  }

  return issues;
}

export function evaluateClimateAlert(
  rainfallLogs: RainfallRecord[] = [],
  todayStr: string = new Date().toISOString().split('T')[0]
): ClimateAlertSummary | null {
  if (!rainfallLogs || rainfallLogs.length === 0) return null;

  const d7 = new Date(`${todayStr}T00:00:00Z`);
  d7.setUTCDate(d7.getUTCDate() - 6);
  const start7Str = d7.toISOString().split('T')[0];

  const recent = rainfallLogs.filter(r => r.date >= start7Str && r.date <= todayStr);
  const rain7dMm = Number(
    recent.reduce((s, r) => s + Math.max(0, r.millimeters || 0), 0).toFixed(1)
  );

  if (rain7dMm >= 150) {
    return {
      hasAlert: true,
      severity: 'warning',
      title: 'Exceso de lluvias en los últimos 7 días',
      detail: `Acumulado de ${rain7dMm} mm. Vigila encharcamiento en potreros bajos, cojeras y mastitis ambiental.`,
      rain7dMm,
    };
  }

  if (recent.length >= 3 && rain7dMm === 0) {
    return {
      hasAlert: true,
      severity: 'info',
      title: 'Déficit hídrico reciente (0 mm en 7 días)',
      detail: 'Sin precipitación en los registros de la última semana. Verifica riego, bebederos y reservas de forraje.',
      rain7dMm,
    };
  }

  return null;
}

/**
 * Parses a Spanish spoken/dictated field phrase into a structured draft requiring explicit human confirmation.
 */
export function parseVoiceCommandToDraft(
  transcript: string,
  animals: Animal[]
): VoiceActionDraft {
  const clean = transcript.trim();
  const lower = clean.toLowerCase();

  // Try matching ear tag or animal name
  const normalized = lower.replace(/[^a-z0-9\s-]/g, ' ');
  const matchedAnimal = animals.find(a => {
    const tagLower = a.earTagCode.toLowerCase();
    const tagCompact = tagLower.replace(/[-\s]/g, '');
    const nameLower = (a.name || '').toLowerCase();
    return (
      normalized.includes(tagLower) ||
      normalized.replace(/\s+/g, '').includes(tagCompact) ||
      (nameLower.length >= 3 && normalized.includes(nameLower))
    );
  });

  // Extract numeric value (liters or kg) avoiding numbers glued inside ear tags
  const withoutTag = matchedAnimal
    ? lower.replace(matchedAnimal.earTagCode.toLowerCase(), ' ')
    : lower;
  const numMatch = withoutTag.match(/(\d+(?:[.,]\d+)?)/);
  const numericValue = numMatch ? Number(numMatch[1].replace(',', '.')) : undefined;

  let shift: 'AM' | 'NOON' | 'PM' = 'AM';
  if (lower.includes('tarde') || lower.includes('pm')) shift = 'PM';
  else if (lower.includes('mediod') || lower.includes('medio d')) shift = 'NOON';

  const label = matchedAnimal
    ? `${matchedAnimal.earTagCode}${matchedAnimal.name ? ` (${matchedAnimal.name})` : ''}`
    : undefined;

  if (
    lower.includes('ordeñ') ||
    lower.includes('ordeno') ||
    lower.includes('leche') ||
    lower.includes('litro')
  ) {
    const liters = numericValue && numericValue > 0 ? numericValue : undefined;
    return {
      kind: 'milking',
      transcript: clean,
      animalId: matchedAnimal?.id,
      earTagCode: matchedAnimal?.earTagCode,
      animalLabel: label,
      numericValue: liters,
      shift,
      summary: `Borrador de Ordeño (${shift}): ${label || 'Animal sin identificar'} · ${liters ? `${liters} L` : 'Litros pendientes'}`,
      confidence: matchedAnimal && liters ? 'high' : 'low',
    };
  }

  if (lower.includes('pesaj') || lower.includes('peso') || lower.includes('kilo') || lower.includes('kg')) {
    const kg = numericValue && numericValue > 0 ? numericValue : undefined;
    return {
      kind: 'weight',
      transcript: clean,
      animalId: matchedAnimal?.id,
      earTagCode: matchedAnimal?.earTagCode,
      animalLabel: label,
      numericValue: kg,
      summary: `Borrador de Pesaje: ${label || 'Animal sin identificar'} · ${kg ? `${kg} kg` : 'Peso pendiente'}`,
      confidence: matchedAnimal && kg ? 'high' : 'low',
    };
  }

  if (lower.includes('celo') || lower.includes('calor')) {
    return {
      kind: 'heat',
      transcript: clean,
      animalId: matchedAnimal?.id,
      earTagCode: matchedAnimal?.earTagCode,
      animalLabel: label,
      summary: `Borrador de Detección de Celo: ${label || 'Animal sin identificar'}`,
      confidence: matchedAnimal ? 'high' : 'low',
    };
  }

  return {
    kind: 'unknown',
    transcript: clean,
    animalId: matchedAnimal?.id,
    earTagCode: matchedAnimal?.earTagCode,
    animalLabel: label,
    numericValue,
    summary: `No se reconoció comando de ordeño, pesaje o celo en: "${clean}".`,
    confidence: 'low',
  };
}

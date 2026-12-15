import type { Animal, Pasture, PastureRotationRecord } from '../types/animal';
import type { SmartAlertItem } from '../components/alerts/SmartAlertsModal';

export const FANEGADA_TO_HECTARES = 0.64; // 1 fanegada cundiboyacense = 6.400 m² = 0.64 ha
const EARTH_RADIUS_M = 6_371_000;

export function convertAreaToHectares(value: number, unit: 'ha' | 'fanegadas' = 'ha'): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return unit === 'fanegadas' ? Number((value * FANEGADA_TO_HECTARES).toFixed(4)) : Number(value.toFixed(4));
}

export function hectaresToFanegadas(hectares: number): number {
  if (!Number.isFinite(hectares) || hectares <= 0) return 0;
  return Number((hectares / FANEGADA_TO_HECTARES).toFixed(2));
}

/**
 * Calculates geodesic area in hectares from >= 3 GPS polygon vertices
 * using a local equirectangular tangent-plane projection and Shoelace formula.
 */
export function calculateGeodesicAreaHectares(
  points: Array<{ latitude: number; longitude: number }>
): number {
  if (!points || points.length < 3) return 0;

  const valid = points.filter(
    p => Number.isFinite(p.latitude) && Number.isFinite(p.longitude)
  );
  if (valid.length < 3) return 0;

  const meanLatRad =
    (valid.reduce((acc, p) => acc + p.latitude, 0) / valid.length) * (Math.PI / 180);
  const cosLat = Math.cos(meanLatRad);

  const xy = valid.map(p => ({
    x: p.longitude * (Math.PI / 180) * EARTH_RADIUS_M * cosLat,
    y: p.latitude * (Math.PI / 180) * EARTH_RADIUS_M,
  }));

  let area2 = 0;
  for (let i = 0; i < xy.length; i++) {
    const j = (i + 1) % xy.length;
    area2 += xy[i].x * xy[j].y - xy[j].x * xy[i].y;
  }

  const areaM2 = Math.abs(area2) / 2;
  return Number((areaM2 / 10_000).toFixed(3));
}

export interface AforoMetricsInput {
  samplesKgPerM2: number[];
  dryMatterPct: number;
  areaHectares: number;
  utilizationPct: number;
  dailyIntakeKgPerUgg?: number;
  occupationDays?: number;
}

export interface AforoMetricsOutput {
  avgGreenForageKgPerM2: number;
  greenForageKgPerHa: number;
  totalGreenForageKg: number;
  dryMatterKgPerHa: number;
  usableDryMatterKg: number;
  estimatedCapacityUgg: number;
}

/**
 * Computes pasture forage yield and carrying capacity (UGG) from quadrat samples.
 * Default daily intake = 12 kg DM / UGG / day (450 kg UGG standard).
 */
export function calculateAforoMetrics(params: AforoMetricsInput): AforoMetricsOutput {
  const validSamples = params.samplesKgPerM2.filter(v => Number.isFinite(v) && v > 0);
  const avgGreenForageKgPerM2 =
    validSamples.length > 0
      ? validSamples.reduce((sum, v) => sum + v, 0) / validSamples.length
      : 0;

  const areaHa = Math.max(0, params.areaHectares || 0);
  const dmRatio = Math.min(100, Math.max(1, params.dryMatterPct || 20)) / 100;
  const utilRatio = Math.min(100, Math.max(5, params.utilizationPct || 65)) / 100;
  const dailyIntake = Math.max(1, params.dailyIntakeKgPerUgg ?? 12);
  const occupationDays = Math.max(1, params.occupationDays ?? 1);

  const greenForageKgPerHa = avgGreenForageKgPerM2 * 10_000;
  const totalGreenForageKg = greenForageKgPerHa * areaHa;
  const dryMatterKgPerHa = greenForageKgPerHa * dmRatio;
  const usableDryMatterKg = dryMatterKgPerHa * areaHa * utilRatio;
  const estimatedCapacityUgg =
    usableDryMatterKg > 0 ? usableDryMatterKg / (dailyIntake * occupationDays) : 0;

  return {
    avgGreenForageKgPerM2: Number(avgGreenForageKgPerM2.toFixed(3)),
    greenForageKgPerHa: Math.round(greenForageKgPerHa),
    totalGreenForageKg: Math.round(totalGreenForageKg),
    dryMatterKgPerHa: Math.round(dryMatterKgPerHa),
    usableDryMatterKg: Math.round(usableDryMatterKg),
    estimatedCapacityUgg: Number(estimatedCapacityUgg.toFixed(1)),
  };
}

/**
 * Converts a herd group into Unidad Gran Ganado (UGG, standard 450 kg live weight).
 */
export function calculateHerdUgg(animals: Animal[], uggWeightKg: number = 450): number {
  const refWeight = uggWeightKg > 0 ? uggWeightKg : 450;
  const stageFallback: Record<Animal['currentStage'], number> = {
    calf: 0.25,
    weaned: 0.5,
    juvenile: 0.75,
    adult: 1.0,
  };

  const total = animals.reduce((sum, a) => {
    if (a.currentWeightKg && a.currentWeightKg > 0) {
      return sum + a.currentWeightKg / refWeight;
    }
    return sum + (stageFallback[a.currentStage] ?? 1.0);
  }, 0);

  return Number(total.toFixed(2));
}

function daysBetweenIso(fromIso: string, toIso: string): number {
  const fromMs = Date.parse(`${fromIso}T00:00:00Z`);
  const toMs = Date.parse(`${toIso}T00:00:00Z`);
  if (!Number.isFinite(fromMs) || !Number.isFinite(toMs)) return 0;
  return Math.floor((toMs - fromMs) / 86_400_000);
}

export interface PastureRotationEvaluation {
  state: 'occupied_ok' | 'occupied_overdue' | 'resting' | 'ready_to_graze' | 'recovery';
  daysInState: number;
  daysRemaining?: number;
  activeRotation?: PastureRotationRecord;
}

export function evaluatePastureRotationStatus(
  pasture: Pasture,
  todayStr: string = new Date().toISOString().split('T')[0]
): PastureRotationEvaluation {
  const rotations = pasture.rotations || [];
  const activeRotation = rotations.find(r => !r.actualExitDate);
  const targetRest = pasture.targetRestDays ?? 35;

  if (pasture.status === 'occupied' || activeRotation) {
    if (activeRotation) {
      const daysInState = Math.max(0, daysBetweenIso(activeRotation.entryDate, todayStr));
      const daysRemaining = daysBetweenIso(todayStr, activeRotation.plannedExitDate);
      return {
        state: daysRemaining < 0 ? 'occupied_overdue' : 'occupied_ok',
        daysInState,
        daysRemaining,
        activeRotation,
      };
    }
    const daysSinceLast = pasture.lastRotatedDate
      ? Math.max(0, daysBetweenIso(pasture.lastRotatedDate, todayStr))
      : 0;
    return {
      state: 'occupied_ok',
      daysInState: daysSinceLast,
    };
  }

  if (pasture.status === 'recovery') {
    const restDays = pasture.lastRotatedDate
      ? Math.max(0, daysBetweenIso(pasture.lastRotatedDate, todayStr))
      : pasture.restingDays;
    return {
      state: 'recovery',
      daysInState: restDays,
      daysRemaining: Math.max(0, targetRest - restDays),
    };
  }

  const effectiveRestDays = pasture.lastRotatedDate
    ? Math.max(pasture.restingDays || 0, daysBetweenIso(pasture.lastRotatedDate, todayStr))
    : pasture.restingDays || 0;

  if (effectiveRestDays >= targetRest) {
    return {
      state: 'ready_to_graze',
      daysInState: effectiveRestDays,
      daysRemaining: 0,
    };
  }

  return {
    state: 'resting',
    daysInState: effectiveRestDays,
    daysRemaining: Math.max(0, targetRest - effectiveRestDays),
  };
}

/**
 * Checks whether a candidate rotation interval overlaps any open or historical rotation on the same pasture.
 */
export function detectRotationOverlaps(
  rotations: PastureRotationRecord[],
  candidate: { entryDate: string; plannedExitDate: string; id?: string }
): PastureRotationRecord[] {
  const start = candidate.entryDate;
  const end = candidate.plannedExitDate >= candidate.entryDate ? candidate.plannedExitDate : candidate.entryDate;

  return rotations.filter(existing => {
    if (candidate.id && existing.id === candidate.id) return false;
    const exStart = existing.entryDate;
    const exEnd = existing.actualExitDate || existing.plannedExitDate || existing.entryDate;
    return start <= exEnd && end >= exStart;
  });
}

export function computePastureAlerts(
  pastures: Pasture[],
  todayStr: string = new Date().toISOString().split('T')[0]
): SmartAlertItem[] {
  const alerts: SmartAlertItem[] = [];

  for (const pasture of pastures) {
    const evaluation = evaluatePastureRotationStatus(pasture, todayStr);
    if (evaluation.state === 'occupied_overdue' && evaluation.activeRotation) {
      const overdueDays = Math.abs(evaluation.daysRemaining ?? 0);
      alerts.push({
        id: `alt_pasture_over_${pasture.id}`,
        category: 'pasture',
        severity: 'warning',
        title: `Rotación vencida en ${pasture.name}`,
        subtitle: `${evaluation.activeRotation.lotName || 'Lote en pastoreo'} debía salir el ${evaluation.activeRotation.plannedExitDate}. Evita sobrepastoreo de la franja.`,
        animalTag: `${overdueDays}d atraso`,
        dateOrDays: `Entrada: ${evaluation.activeRotation.entryDate}`,
        targetTab: 'pastures',
      });
    } else if (evaluation.state === 'ready_to_graze') {
      alerts.push({
        id: `alt_pasture_ready_${pasture.id}`,
        category: 'pasture',
        severity: 'info',
        title: `Potrero listo para pastoreo: ${pasture.name}`,
        subtitle: `Cumplió ${evaluation.daysInState} días de descanso (meta ${pasture.targetRestDays ?? 35}d) en ${pasture.grassType || 'pradera'}.`,
        animalTag: `${pasture.capacityAnimalUnits || 0} UGG`,
        dateOrDays: `${evaluation.daysInState} días de descanso`,
        targetTab: 'pastures',
      });
    }
  }

  return alerts;
}

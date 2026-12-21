import type { Animal } from '../types/animal';
import { isBulkTankMilking, type MilkingRecord, type WeightRecord } from '../types/production';

export interface DailyHerdMilkTotal {
  date: string;
  totalLiters: number;
  discardedLiters: number;
  marketableLiters: number;
  source: 'herd_tank' | 'individual';
}

/**
 * Aggregates daily herd milk totals WITHOUT double-counting:
 * when a date has at least one `herd_tank` (bulk tank) weighing, only bulk tank
 * records are summed for that date so biweekly/monthly individual cow weighings
 * on the same day do not inflate the daily total.
 */
export function computeDailyHerdMilkTotals(milkings: MilkingRecord[]): DailyHerdMilkTotal[] {
  const byDate = new Map<string, MilkingRecord[]>();
  for (const m of milkings) {
    const list = byDate.get(m.date) || [];
    list.push(m);
    byDate.set(m.date, list);
  }

  return Array.from(byDate.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, list]) => {
      const tankRecords = list.filter(isBulkTankMilking);
      const hasTank = tankRecords.length > 0;
      const chosen = hasTank ? tankRecords : list;

      let totalLiters = 0;
      let discardedLiters = 0;
      for (const m of chosen) {
        const disc = Math.max(0, Math.min(m.liters, m.discardedLiters || 0));
        totalLiters += m.liters;
        discardedLiters += disc;
      }

      return {
        date,
        totalLiters,
        discardedLiters,
        marketableLiters: Math.max(0, totalLiters - discardedLiters),
        source: hasTank ? 'herd_tank' : 'individual',
      };
    });
}
import type { ReproductionEvent } from '../types/reproduction';

export interface LactationCurvePoint {
  date: string;
  daysInMilk: number;
  totalLiters: number;
  marketableLiters: number;
  discardedLiters: number;
}

export interface LactationSummary {
  id: string;
  animalId: string;
  animalTag: string;
  animalName?: string;
  lactationNumber: number;
  startDate: string;
  endDate?: string;
  status: 'active' | 'closed';
  daysInMilk: number;
  observedTotalLiters: number;
  marketableLiters: number;
  discardedLiters: number;
  peakDailyLiters: number;
  latestDailyAvgLiters: number;
  persistencePercent: number | null;
  projected305Liters: number | null;
  projectionNote: string;
  curve: LactationCurvePoint[];
}

export interface WeightCurveResult {
  points: Array<{
    date: string;
    weightKg: number;
    milestone?: WeightRecord['milestone'];
    adgKg?: number;
  }>;
  latestWeightKg: number | null;
  overallAdgKg: number | null;
  projectedSaleDate: string | null;
  projectionNote: string;
}

function diffDaysIso(fromIso: string, toIso: string): number {
  const a = new Date(`${fromIso}T00:00:00Z`).getTime();
  const b = new Date(`${toIso}T00:00:00Z`).getTime();
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round((b - a) / 86_400_000);
}

/**
 * Builds per-cow lactation histories opened at calving (`calving`) and closed at dry-off (`dry_off`),
 * separating observed production, discarded milk, and explicit 305-day projection.
 */
export function buildLactationSummaries(
  animals: Animal[],
  milkings: MilkingRecord[],
  reproEvents: ReproductionEvent[],
  referenceDateStr: string = new Date().toISOString().split('T')[0]
): LactationSummary[] {
  const milkByAnimal = new Map<string, MilkingRecord[]>();
  for (const m of milkings) {
    if (isBulkTankMilking(m)) continue;
    const arr = milkByAnimal.get(m.animalId) || [];
    arr.push(m);
    milkByAnimal.set(m.animalId, arr);
  }

  const reproByAnimal = new Map<string, ReproductionEvent[]>();
  for (const r of reproEvents) {
    const arr = reproByAnimal.get(r.animalId) || [];
    arr.push(r);
    reproByAnimal.set(r.animalId, arr);
  }

  const summaries: LactationSummary[] = [];

  for (const animal of animals) {
    const animalMilk = [...(milkByAnimal.get(animal.id) || [])].sort((a, b) =>
      a.date.localeCompare(b.date)
    );
    const animalRepro = [...(reproByAnimal.get(animal.id) || [])].sort((a, b) =>
      a.date.localeCompare(b.date)
    );

    const calvings = animalRepro.filter((r) => r.eventType === 'calving');
    const dryOffs = animalRepro.filter((r) => r.eventType === 'dry_off');

    if (animalMilk.length === 0 && calvings.length === 0) continue;

    interface PeriodWindow {
      num: number;
      startDate: string;
      endDate?: string;
    }

    const windows: PeriodWindow[] = [];
    if (calvings.length > 0) {
      for (let i = 0; i < calvings.length; i++) {
        const start = calvings[i].date;
        const nextStart = calvings[i + 1]?.date;
        const closingDry = dryOffs.find(
          (d) => d.date >= start && (!nextStart || d.date < nextStart)
        );
        windows.push({
          num: i + 1,
          startDate: start,
          endDate: closingDry?.date || nextStart,
        });
      }
      // Capture orphan milkings recorded before first calving
      const preCalvingMilk = animalMilk.filter((m) => m.date < calvings[0].date);
      if (preCalvingMilk.length > 0) {
        windows.unshift({
          num: 0,
          startDate: preCalvingMilk[0].date,
          endDate: calvings[0].date,
        });
      }
    } else {
      windows.push({
        num: 1,
        startDate: animalMilk[0].date,
        endDate: dryOffs[dryOffs.length - 1]?.date,
      });
    }

    for (const w of windows) {
      const periodMilk = animalMilk.filter(
        (m) => m.date >= w.startDate && (!w.endDate || m.date <= w.endDate)
      );
      if (periodMilk.length === 0 && calvings.length === 0) continue;

      const dailyMap = new Map<
        string,
        { total: number; discarded: number; marketable: number }
      >();
      let observedTotal = 0;
      let discardedTotal = 0;

      for (const m of periodMilk) {
        const disc = Math.max(0, Math.min(m.liters, m.discardedLiters || 0));
        const mkt = Math.max(0, m.liters - disc);
        observedTotal += m.liters;
        discardedTotal += disc;
        const cur = dailyMap.get(m.date) || { total: 0, discarded: 0, marketable: 0 };
        cur.total += m.liters;
        cur.discarded += disc;
        cur.marketable += mkt;
        dailyMap.set(m.date, cur);
      }

      const curve: LactationCurvePoint[] = Array.from(dailyMap.entries())
        .sort(([d1], [d2]) => d1.localeCompare(d2))
        .map(([date, vals]) => ({
          date,
          daysInMilk: Math.max(1, diffDaysIso(w.startDate, date) + 1),
          totalLiters: Number(vals.total.toFixed(1)),
          marketableLiters: Number(vals.marketable.toFixed(1)),
          discardedLiters: Number(vals.discarded.toFixed(1)),
        }));

      const lastMeasuredDate = curve.length > 0 ? curve[curve.length - 1].date : w.startDate;
      const effectiveEnd = w.endDate || (lastMeasuredDate > referenceDateStr ? lastMeasuredDate : referenceDateStr);
      const del = Math.max(1, diffDaysIso(w.startDate, effectiveEnd) + 1);
      const peakDaily =
        curve.length > 0 ? Math.max(...curve.map((p) => p.totalLiters)) : 0;
      const latestDaily = curve.length > 0 ? curve[curve.length - 1].totalLiters : 0;
      const persistence =
        peakDaily > 0 && curve.length >= 2
          ? Number(((latestDaily / peakDaily) * 100).toFixed(1))
          : null;

      // 305-day projection using Wood-like average decline factor (92% persistence rate across remaining days)
      // Requires >= 2 distinct milking days and >= 15 DEL to prevent noisy extrapolation
      let projected305: number | null = null;
      let projectionNote = 'Faltan pesajes en al menos 2 días distintos y 15 DEL para proyectar.';

      if (curve.length >= 2 && del >= 15) {
        const observedAvgDaily =
          curve.reduce((s, p) => s + p.totalLiters, 0) / curve.length;
        if (del >= 305) {
          projected305 = Number((observedAvgDaily * 305).toFixed(0));
          projectionNote = 'Lactancia >= 305 días (normalizada con promedio observado).';
        } else {
          const remainingDays = 305 - del;
          const observedNormalized = observedAvgDaily * del;
          const tailAvg = ((latestDaily || observedAvgDaily) + observedAvgDaily * 0.72) / 2;
          projected305 = Number((observedNormalized + remainingDays * tailAvg).toFixed(0));
          projectionNote =
            'Proyección estimada a 305d (DEL observado + declive estándar). Distinto del total medido.';
        }
      }

      summaries.push({
        id: `${animal.id}_lac_${w.num}`,
        animalId: animal.id,
        animalTag: animal.earTagCode,
        animalName: animal.name,
        lactationNumber: Math.max(1, w.num),
        startDate: w.startDate,
        endDate: w.endDate,
        status: w.endDate ? 'closed' : 'active',
        daysInMilk: del,
        observedTotalLiters: Number(observedTotal.toFixed(1)),
        marketableLiters: Number((observedTotal - discardedTotal).toFixed(1)),
        discardedLiters: Number(discardedTotal.toFixed(1)),
        peakDailyLiters: Number(peakDaily.toFixed(1)),
        latestDailyAvgLiters: Number(latestDaily.toFixed(1)),
        persistencePercent: persistence,
        projected305Liters: projected305,
        projectionNote,
        curve,
      });
    }
  }

  return summaries.sort((a, b) => b.startDate.localeCompare(a.startDate));
}

/**
 * Computes longitudinal weight gain (GDP/ADG) rejecting zero-day intervals
 * and projects target sale weight date when growth trend is positive.
 */
export function computeWeightMetrics(
  weights: WeightRecord[],
  targetWeightKg?: number
): WeightCurveResult {
  const valid = weights
    .filter((w) => Number.isFinite(w.weightKg) && w.weightKg > 0 && w.date)
    .sort((a, b) => a.date.localeCompare(b.date));

  if (valid.length === 0) {
    return {
      points: [],
      latestWeightKg: null,
      overallAdgKg: null,
      projectedSaleDate: null,
      projectionNote: 'Sin pesajes válidos registrados.',
    };
  }

  const points: WeightCurveResult['points'] = [];
  for (let i = 0; i < valid.length; i++) {
    const curr = valid[i];
    let adgKg: number | undefined;
    if (i > 0) {
      const prev = valid[i - 1];
      const days = diffDaysIso(prev.date, curr.date);
      if (days > 0) {
        adgKg = Number(((curr.weightKg - prev.weightKg) / days).toFixed(3));
      }
    }
    points.push({
      date: curr.date,
      weightKg: curr.weightKg,
      milestone: curr.milestone,
      adgKg,
    });
  }

  const first = valid[0];
  const last = valid[valid.length - 1];
  const totalDays = diffDaysIso(first.date, last.date);
  const overallAdgKg =
    valid.length >= 2 && totalDays > 0
      ? Number(((last.weightKg - first.weightKg) / totalDays).toFixed(3))
      : null;

  let projectedSaleDate: string | null = null;
  let projectionNote = 'Registra al menos 2 pesajes en fechas distintas para proyectar venta.';

  if (targetWeightKg && targetWeightKg > 0) {
    if (last.weightKg >= targetWeightKg) {
      projectedSaleDate = last.date;
      projectionNote = `Meta alcanzada (${last.weightKg} kg >= ${targetWeightKg} kg).`;
    } else if (overallAdgKg !== null && overallAdgKg > 0) {
      const daysNeeded = Math.ceil((targetWeightKg - last.weightKg) / overallAdgKg);
      const proj = new Date(`${last.date}T00:00:00Z`);
      proj.setUTCDate(proj.getUTCDate() + daysNeeded);
      projectedSaleDate = proj.toISOString().split('T')[0];
      projectionNote = `Faltan ${(targetWeightKg - last.weightKg).toFixed(1)} kg (~${daysNeeded} días a ${Math.round(
        overallAdgKg * 1000
      )} g/día).`;
    } else if (overallAdgKg !== null && overallAdgKg <= 0) {
      projectionNote = 'Tendencia no positiva (GDP <= 0 g/día); no se puede proyectar fecha de venta.';
    }
  }

  return {
    points,
    latestWeightKg: last.weightKg,
    overallAdgKg,
    projectedSaleDate,
    projectionNote,
  };
}

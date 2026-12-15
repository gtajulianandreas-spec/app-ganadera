import { describe, expect, it } from 'vitest';
import {
  buildAnimalQrSvg,
  parseIotTelemetryCsv,
  parseScaleWeightFrame,
} from '../hardwareAdapterService';
import {
  buildWhatsAppDailyBrief,
  calculateEnvironmentalFootprint,
  evaluateNdviAndPastureForecast,
} from '../sustainabilityEngine';
import type { Animal, Farm, Pasture } from '../../types/animal';
import type { MilkingRecord, WeightRecord } from '../../types/production';
import type { RainfallRecord } from '../../types/financePro';
import type { NdviPastureRecord } from '../../types/ecosystem';

describe('Phase 5: hardwareAdapterService', () => {
  it('parses kg and lb weight frames and rejects out-of-range values', () => {
    expect(parseScaleWeightFrame('ST,GS,+ 452.5 kg')).toBeCloseTo(452.5, 2);
    expect(parseScaleWeightFrame('W 480.2')).toBeCloseTo(480.2, 2);
    expect(parseScaleWeightFrame('900 lb')).toBeCloseTo(408.2, 1);
    expect(parseScaleWeightFrame('-15 kg')).toBeNull();
    expect(parseScaleWeightFrame('0 kg')).toBeNull();
    expect(parseScaleWeightFrame('3200 kg')).toBeNull();
    expect(parseScaleWeightFrame('SIN LECTURA')).toBeNull();
  });

  it('builds a deterministic QR SVG tag', () => {
    const svgA = buildAnimalQrSvg('VAC-042');
    const svgB = buildAnimalQrSvg('VAC-042');
    const svgC = buildAnimalQrSvg('VAC-099');

    expect(svgA).toContain('<svg');
    expect(svgA).toContain('</svg>');
    expect(svgA).toBe(svgB);
    expect(svgA).not.toBe(svgC);
  });

  it('parses collar CSV rows, flags estrus/low rumination, and skips duplicates', () => {
    const csv = [
      'deviceId,earTagCode,timestamp,activityIndex,ruminationMinutesDay',
      'COL-01,VAC-101,2026-12-10T06:00:00Z,155,420',
      'COL-02,VAC-102,2026-12-10T06:00:00Z,90,240',
      'COL-03,VAC-103,2026-12-10T06:00:00Z,95,460',
    ].join('\n');

    const first = parseIotTelemetryCsv(csv, 'collar');
    expect(first.skippedDuplicates).toBe(0);
    expect(first.rows).toHaveLength(3);
    expect(first.rows[0].alertFlag).toBe('posible_celo');
    expect(first.rows[1].alertFlag).toBe('baja_rumia');
    expect(first.rows[2].alertFlag).toBe('normal');

    const existing = new Set(first.rows.map(r => r.dedupKey));
    const second = parseIotTelemetryCsv(csv, 'collar', existing);
    expect(second.rows).toHaveLength(0);
    expect(second.skippedDuplicates).toBe(3);
  });

  it('parses milking meter and weather CSVs with THI and deduplication', () => {
    const meterCsv = [
      'deviceId,earTagCode,date,shift,liters',
      'MM-01,VAC-101,2026-12-10,AM,14.5',
      'MM-01,VAC-101,2026-12-10,AM,14.5',
    ].join('\n');

    const meterRes = parseIotTelemetryCsv(meterCsv, 'milking_meter');
    expect(meterRes.rows).toHaveLength(1);
    expect(meterRes.rows[0].shift).toBe('AM');
    expect(meterRes.skippedDuplicates).toBe(1);

    const weatherCsv = [
      'deviceId,date,rainMm,tempC,humidityPct',
      'WX-01,2026-12-10,4.2,28,75',
    ].join('\n');

    const weatherRes = parseIotTelemetryCsv(weatherCsv, 'weather');
    expect(weatherRes.rows).toHaveLength(1);
    expect(weatherRes.rows[0].rainMm).toBe(4.2);
    expect(weatherRes.rows[0].thi).toBeGreaterThan(72);

    const dupWeather = parseIotTelemetryCsv(
      weatherCsv,
      'weather',
      new Set(weatherRes.rows.map(r => r.dedupKey))
    );
    expect(dupWeather.rows).toHaveLength(0);
    expect(dupWeather.skippedDuplicates).toBe(1);
  });
});

describe('Phase 5: sustainabilityEngine', () => {
  const baseFarm = {
    id: 'farm-1',
    name: 'Hacienda El Roble',
    areaHectares: 45,
    sustainabilityProfile: {
      manureSystem: 'biodigestor',
      silvopastoralHa: 15,
      treeCoverPct: 30,
      dailyWashWaterLiters: 250,
    },
  } as unknown as Farm;

  const animals = [
    { id: 'a1', earTagCode: 'V-01', currentStage: 'cow', purpose: 'milk', lactationStatus: 'lactante_hato', status: 'active' },
    { id: 'a2', earTagCode: 'V-02', currentStage: 'steer', purpose: 'meat', status: 'active' },
    { id: 'a3', earTagCode: 'V-03', currentStage: 'calf', purpose: 'dual', status: 'active' },
  ] as unknown as Animal[];

  const milkings = [
    { id: 'm1', animalId: 'a1', date: '2026-12-01', liters: 22 },
  ] as unknown as MilkingRecord[];

  const weights = [
    { id: 'w1', animalId: 'a2', date: '2026-12-01', weightKg: 420, averageDailyGainKg: 0.85 },
  ] as unknown as WeightRecord[];

  it('calculates carbon footprint, biodigestor reduction, and silvopastoral capture', () => {
    const result = calculateEnvironmentalFootprint({
      animals,
      milkings,
      weights,
      farm: baseFarm,
    });

    expect(result.grossCo2EqTonsYr).toBeGreaterThan(0);
    expect(result.manureReductionTonsYr).toBeGreaterThan(0);
    // 15 * 6.5 * (1 + 30/100) = 126.75
    expect(result.silvopastoralCaptureTonsYr).toBeCloseTo(126.75, 2);
    expect(result.netCo2EqTonsYr).toBeLessThan(result.grossCo2EqTonsYr);
    expect(result.kgCo2PerLiterMilk).toBe(0);
    expect(result.kgCo2PerKgBeef).toBe(0);
    expect(result.waterM3PerYear).toBeGreaterThan(0);
    expect(result.grade).toBe('A');
  });

  it('evaluates NDVI vigor and rainfall-adjusted grazing forecast', () => {
    const pastures = [
      { id: 'p1', name: 'Potrero Norte', areaHectares: 8, targetRestDays: 35, restingDays: 35 },
      { id: 'p2', name: 'Potrero Sur', areaHectares: 6, targetRestDays: 35, restingDays: 20 },
      { id: 'p3', name: 'Potrero Alto', areaHectares: 5, targetRestDays: 35, restingDays: 5 },
    ] as unknown as Pasture[];

    const ndviRecords: NdviPastureRecord[] = [
      { id: 'n1', pastureId: 'p1', pastureName: 'Potrero Norte', ndviValue: 0.74, date: '2026-12-10', source: 'sentinel2' },
      { id: 'n2', pastureId: 'p2', pastureName: 'Potrero Sur', ndviValue: 0.52, date: '2026-12-10', source: 'sentinel2' },
      { id: 'n3', pastureId: 'p3', pastureName: 'Potrero Alto', ndviValue: 0.31, date: '2026-12-10', source: 'dron' },
    ];

    const rainfallLogs = [
      { id: 'r1', date: '2026-12-08', millimeters: 95 },
    ] as unknown as RainfallRecord[];

    const forecast = evaluateNdviAndPastureForecast({
      ndviRecords,
      rainfallLogs,
      pastures,
      todayStr: '2026-12-12',
    });

    const p1 = forecast.find(f => f.pastureName === 'Potrero Norte');
    const p2 = forecast.find(f => f.pastureName === 'Potrero Sur');
    const p3 = forecast.find(f => f.pastureName === 'Potrero Alto');

    expect(p1?.vigorLabel).toBe('Óptimo');
    expect(p2?.vigorLabel).toBe('Moderado');
    expect(p3?.vigorLabel).toBe('Estrés hídrico/bajo vigor');
    expect(p1?.rain30dMm).toBe(95);
    expect(p3!.recommendedDaysToGraze).toBeGreaterThan(p1!.recommendedDaysToGraze);
  });

  it('guards WhatsApp brief URL behind explicit opt-in and valid phone', () => {
    const disabled = buildWhatsAppDailyBrief({
      farmName: 'Hacienda El Roble',
      activeAnimals: 45,
      alertsCount: 3,
      criticalAlerts: ['Parto próximo V-01'],
      milkTodayLiters: 310,
      config: {
        optIn: false,
        phoneE164: '+573101234567',
        notifyCriticalAlerts: true,
        notifyDailySummary: true,
        updatedAt: 1,
      },
    });
    expect(disabled.text).toContain('Hacienda El Roble');
    expect(disabled.waMeUrl).toBeNull();

    const shortPhone = buildWhatsAppDailyBrief({
      farmName: 'Hacienda El Roble',
      activeAnimals: 45,
      alertsCount: 0,
      criticalAlerts: [],
      milkTodayLiters: 310,
      config: {
        optIn: true,
        phoneE164: '12345',
        notifyCriticalAlerts: true,
        notifyDailySummary: true,
        updatedAt: 1,
      },
    });
    expect(shortPhone.waMeUrl).toBeNull();

    const enabled = buildWhatsAppDailyBrief({
      farmName: 'Hacienda El Roble',
      activeAnimals: 45,
      alertsCount: 2,
      criticalAlerts: ['Mastitis V-08'],
      milkTodayLiters: 310,
      config: {
        optIn: true,
        phoneE164: '+57 310 123 4567',
        notifyCriticalAlerts: true,
        notifyDailySummary: true,
        updatedAt: 1,
      },
    });
    expect(enabled.waMeUrl).toMatch(/^https:\/\/wa\.me\/573101234567\?text=/);
  });
});

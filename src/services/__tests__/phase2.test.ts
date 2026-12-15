import { describe, it, expect, beforeEach } from 'vitest';
import 'fake-indexeddb/auto';
import {
  calculateAforoMetrics,
  calculateGeodesicAreaHectares,
  calculateHerdUgg,
  convertAreaToHectares,
  detectRotationOverlaps,
  evaluatePastureRotationStatus,
  hectaresToFanegadas,
} from '../pastureEngine';
import { computeSmartAlerts } from '../alertsEngine';
import {
  AUTO_BACKUP_RETENTION_LIMIT,
  runAutoBackupIfDue,
  saveAutoBackupConfig,
} from '../../db/backup';
import { db } from '../../db';
import type { Animal, Pasture } from '../../types/animal';

describe('Phase 2 — Pastures, Aforos, Rotations & Geodesic Area', () => {
  it('converts Cundiboyacense fanegadas (0.64 ha) and computes geodesic ~1 ha polygon', () => {
    expect(convertAreaToHectares(10, 'fanegadas')).toBeCloseTo(6.4, 3);
    expect(hectaresToFanegadas(6.4)).toBeCloseTo(10, 2);
    expect(calculateGeodesicAreaHectares([])).toBe(0);
    expect(
      calculateGeodesicAreaHectares([
        { latitude: 5.31, longitude: -73.81 },
        { latitude: 5.311, longitude: -73.81 },
      ])
    ).toBe(0);

    // ~100m x 100m square near Ubaté (lat ~5.31°) -> ~1.0 ha
    const dLat = 100 / 111_195;
    const dLon = 100 / (111_195 * Math.cos((5.31 * Math.PI) / 180));
    const areaHa = calculateGeodesicAreaHectares([
      { latitude: 5.31, longitude: -73.81 },
      { latitude: 5.31 + dLat, longitude: -73.81 },
      { latitude: 5.31 + dLat, longitude: -73.81 + dLon },
      { latitude: 5.31, longitude: -73.81 + dLon },
    ]);
    expect(areaHa).toBeGreaterThan(0.95);
    expect(areaHa).toBeLessThan(1.05);
  });

  it('computes aforo green forage, usable dry matter and UGG carrying capacity', () => {
    const out = calculateAforoMetrics({
      samplesKgPerM2: [2.0, 2.4, 1.6], // avg 2.0 kg/m2 -> 20,000 kg FV/ha
      dryMatterPct: 20, // 4,000 kg DM/ha
      areaHectares: 3, // 12,000 kg DM total
      utilizationPct: 60, // 7,200 kg usable DM
      dailyIntakeKgPerUgg: 12,
      occupationDays: 3, // 36 kg/UGG over 3 days -> 200 UGG
    });

    expect(out.avgGreenForageKgPerM2).toBe(2);
    expect(out.greenForageKgPerHa).toBe(20000);
    expect(out.usableDryMatterKg).toBe(7200);
    expect(out.estimatedCapacityUgg).toBe(200);

    const herd: Animal[] = [
      {
        id: 'a1',
        earTagCode: 'UB-1',
        species: 'bovine',
        gender: 'female',
        birthDate: '2021-01-01',
        currentWeightKg: 540, // 1.2 UGG
        currentStage: 'adult',
        purpose: 'milk',
        breedComposition: [{ breedId: 'hol', breedName: 'Holstein', percentage: 100 }],
        farmId: 'f1',
        status: 'active',
        createdAt: 1,
        updatedAt: 1,
        version: 1,
      },
      {
        id: 'a2',
        earTagCode: 'UB-2',
        species: 'bovine',
        gender: 'female',
        birthDate: '2026-06-01',
        currentStage: 'calf', // fallback 0.25 UGG
        purpose: 'milk',
        breedComposition: [{ breedId: 'hol', breedName: 'Holstein', percentage: 100 }],
        farmId: 'f1',
        status: 'active',
        createdAt: 1,
        updatedAt: 1,
        version: 1,
      },
    ];
    expect(calculateHerdUgg(herd, 450)).toBeCloseTo(1.45, 2);
  });

  it('evaluates pasture rotation status, detects overlaps and emits SmartAlerts', () => {
    const pastures: Pasture[] = [
      {
        id: 'p1',
        farmId: 'f1',
        name: 'Potrero Kikuyo 1',
        areaHectares: 4,
        grassType: 'Kikuyo',
        fencingType: 'electric',
        capacityAnimalUnits: 20,
        restingDays: 0,
        targetRestDays: 38,
        status: 'occupied',
        rotations: [
          {
            id: 'r1',
            lotName: 'Hato Alto',
            animalCount: 18,
            herdUgg: 19.5,
            grazingMode: 'cerca_electrica',
            entryDate: '2026-12-01',
            plannedExitDate: '2026-12-10',
          },
        ],
        updatedAt: 1,
      },
      {
        id: 'p2',
        farmId: 'f1',
        name: 'Potrero Raigrás 2',
        areaHectares: 5,
        grassType: 'Raigrás + Trébol',
        capacityAnimalUnits: 25,
        restingDays: 42,
        targetRestDays: 35,
        status: 'resting',
        updatedAt: 1,
      },
    ];

    expect(evaluatePastureRotationStatus(pastures[0], '2026-12-15').state).toBe('occupied_overdue');
    expect(evaluatePastureRotationStatus(pastures[1], '2026-12-15').state).toBe('ready_to_graze');

    const overlaps = detectRotationOverlaps(pastures[0].rotations!, {
      entryDate: '2026-12-08',
      plannedExitDate: '2026-12-12',
    });
    expect(overlaps.length).toBe(1);

    const alerts = computeSmartAlerts({
      healthRecords: [],
      reproEvents: [],
      stageCandidates: [],
      animalMap: new Map(),
      pastures,
      todayStr: '2026-12-15',
    });

    const pastureAlerts = alerts.filter(a => a.category === 'pasture');
    expect(pastureAlerts.length).toBe(2);
    expect(pastureAlerts.some(a => a.severity === 'warning' && a.targetTab === 'pastures')).toBe(true);
    expect(pastureAlerts.some(a => a.severity === 'info' && a.targetTab === 'pastures')).toBe(true);
  });
});

describe('Phase 2 — Automatic Local Backups & Retention', () => {
  beforeEach(async () => {
    await db.open();
    await db.settings.clear();
    await db.backups.clear();
    await db.localMedia.clear();
  });

  it('creates scheduled local backups and prunes snapshots beyond retention limit', async () => {
    await saveAutoBackupConfig(24);

    for (let i = 0; i < 7; i++) {
      // Force due by clearing lastBackupTimestamp between iterations
      const s = await db.settings.get('farm_settings');
      if (s) {
        await db.settings.put({ ...s, lastBackupTimestamp: Date.now() - 30 * 3_600_000 });
      }
      const created = await runAutoBackupIfDue('Hacienda Ubaté');
      expect(created).toBe(true);
    }

    const stored = await db.localMedia.where('entityType').equals('auto_backup').toArray();
    expect(stored.length).toBe(AUTO_BACKUP_RETENTION_LIMIT);

    // Calling again immediately before 24h elapses should skip cleanly
    const skipped = await runAutoBackupIfDue('Hacienda Ubaté');
    expect(skipped).toBe(false);
  });
});

import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { sanitizeExportFilename, saveOrShareBlob } from '../nativeFileShare';
import {
  buildHerdNotificationPayloads,
  computeNextMorningTrigger,
  hashAlertIdToInt,
  HERD_ALERTS_CHANNEL_ID,
} from '../nativeNotifications';
import { GpsService } from '../gpsService';
import { mapStoreProductToPlanId } from '../nativeBilling';
import type { SmartAlertItem } from '../../components/alerts/SmartAlertsModal';

describe('Android Phase 3 — Native helpers & Web fallbacks', () => {
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;

  beforeEach(() => {
    URL.createObjectURL = vi.fn(() => 'blob:mock-muumoria-url');
    URL.revokeObjectURL = vi.fn();
  });

  afterEach(() => {
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
    vi.restoreAllMocks();
  });

  it('sanitizes unsafe export filenames and handles empty values', () => {
    expect(sanitizeExportFilename('../secret/respaldo:2026?.json')).toBe('__secret_respaldo_2026_.json');
    expect(sanitizeExportFilename('   ')).toBe('archivo_muumoria');
    expect(sanitizeExportFilename('Inventario_Ganado_2026-12-24.xlsx')).toBe(
      'Inventario_Ganado_2026-12-24.xlsx'
    );
  });

  it('saveOrShareBlob uses standard browser download on Web', async () => {
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const blob = new Blob(['hola'], { type: 'text/plain' });

    await saveOrShareBlob(blob, 'Reporte/Campo:1.txt', { title: 'Reporte' });

    expect(URL.createObjectURL).toHaveBeenCalledWith(blob);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:mock-muumoria-url');
  });

  it('hashAlertIdToInt returns deterministic positive integers within safe Android bounds', () => {
    const idA = hashAlertIdToInt('alt_milk_health-123');
    const idB = hashAlertIdToInt('alt_milk_health-123');
    const idC = hashAlertIdToInt('alt_dry_repro-456');

    expect(idA).toBe(idB);
    expect(idA).not.toBe(idC);
    expect(Number.isInteger(idA)).toBe(true);
    expect(idA).toBeGreaterThanOrEqual(1000);
    expect(idA).toBeLessThanOrEqual(999_999_999);
  });

  it('computeNextMorningTrigger schedules next 07:00 AM local time with stagger', () => {
    const earlyMorning = new Date(2026, 5, 10, 5, 30, 0);
    const t1 = computeNextMorningTrigger(earlyMorning, 0);
    expect(t1.getDate()).toBe(10);
    expect(t1.getHours()).toBe(7);
    expect(t1.getMinutes()).toBe(0);

    const lateMorning = new Date(2026, 5, 10, 8, 15, 0);
    const t2 = computeNextMorningTrigger(lateMorning, 3);
    expect(t2.getDate()).toBe(11);
    expect(t2.getHours()).toBe(7);
    expect(t2.getMinutes()).toBe(3);
  });

  it('buildHerdNotificationPayloads filters priority alerts, sorts critical first, deduplicates, and caps at 8', () => {
    const alerts: SmartAlertItem[] = [
      {
        id: 'info_pasture_1',
        category: 'pasture',
        severity: 'info',
        title: 'Rotación sugerida',
        subtitle: 'Mover lote norte',
      },
      {
        id: 'warn_schedule_1',
        category: 'schedule',
        severity: 'warning',
        title: 'Vacunación futura',
        subtitle: 'En 10 días',
      },
      {
        id: 'calv_1',
        category: 'calving',
        severity: 'warning',
        title: 'Parto inminente',
        subtitle: 'Trasladar a maternidad',
        animalTag: 'CO-010',
      },
      ...Array.from({ length: 10 }, (_, i) => ({
        id: `with_${i}`,
        category: 'withdrawal' as const,
        severity: 'critical' as const,
        title: `Retiro ${i}`,
        subtitle: 'No enviar al tanque',
        animalTag: `CO-10${i}`,
      })),
      // duplicate id should be ignored
      {
        id: 'with_0',
        category: 'withdrawal',
        severity: 'critical',
        title: 'Retiro duplicado',
        subtitle: 'Duplicado',
      },
    ];

    const now = new Date(2026, 5, 10, 12, 0, 0);
    const payloads = buildHerdNotificationPayloads(alerts, now);

    expect(payloads).toHaveLength(8);
    expect(payloads[0].channelId).toBe(HERD_ALERTS_CHANNEL_ID);
    expect(payloads[0].extra.alertId).toBe('with_0');
    expect(payloads[0].title).toContain('[CO-100]');
    expect(payloads.every(p => p.extra.alertId !== 'info_pasture_1')).toBe(true);
    expect(payloads.every(p => p.extra.alertId !== 'warn_schedule_1')).toBe(true);
    expect(payloads[1].schedule.at.getTime()).toBeGreaterThan(payloads[0].schedule.at.getTime());
  });

  it('GpsService haversine distance and geofence validation continue working', () => {
    const dist = GpsService.calculateDistanceMeters(5.3102, -73.8141, 5.3102, -73.8141);
    expect(dist).toBe(0);

    const inside = GpsService.validateAgainstFarm(
      { latitude: 5.311, longitude: -73.814, accuracy: 8 },
      { latitude: 5.3102, longitude: -73.8141, radiusMeters: 3000 }
    );
    expect(inside.isValid).toBe(true);
    expect(inside.isWithinPerimeter).toBe(true);
  });

  it('mapStoreProductToPlanId maps Google Play, v5 base-plan suffixes, and App Store SKUs', () => {
    expect(mapStoreProductToPlanId('muumoria_pro_monthly')).toBe('pro_monthly');
    expect(mapStoreProductToPlanId('muumoria_pro_annual:base-plan')).toBe('pro_annual');
    expect(mapStoreProductToPlanId('muumoria_pro_lifetime')).toBe('pro_lifetime');
    expect(mapStoreProductToPlanId('com.muumoria.app.pro.monthly')).toBe('pro_monthly');
    expect(mapStoreProductToPlanId('other')).toBeNull();
  });
});

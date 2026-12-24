import { isNativePlatform } from './apiConfig';
import type { SmartAlertItem } from '../components/alerts/SmartAlertsModal';

export const HERD_ALERTS_CHANNEL_ID = 'muumoria_herd_alerts';
const OPT_IN_STORAGE_KEY = 'mm_native_notifications_enabled';
const MAX_SCHEDULED_ALERTS = 8;

export interface HerdNotificationPayload {
  id: number;
  title: string;
  body: string;
  schedule: { at: Date };
  channelId: string;
  extra: { alertId: string; targetTab: string };
}

/**
 * Converts a string alert ID into a deterministic positive 32-bit integer
 * suitable for Android NotificationManager IDs (range 1000..999999999).
 */
export function hashAlertIdToInt(alertId: string): number {
  let hash = 2166136261;
  for (let i = 0; i < alertId.length; i++) {
    hash ^= alertId.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return 1000 + (Math.abs(hash >>> 0) % 999_998_999);
}

/**
 * Computes the next 07:00 AM local trigger time (+ optional stagger in minutes).
 */
export function computeNextMorningTrigger(now: Date = new Date(), offsetMinutes: number = 0): Date {
  const trigger = new Date(now.getTime());
  trigger.setHours(7, 0, 0, 0);
  if (trigger.getTime() <= now.getTime() + 60_000) {
    trigger.setDate(trigger.getDate() + 1);
  }
  if (offsetMinutes > 0) {
    trigger.setMinutes(trigger.getMinutes() + offsetMinutes);
  }
  return trigger;
}

/**
 * Filters and builds deterministic offline local notification payloads for
 * high-priority cattle alerts (withdrawals, dry-off, calvings, critical schedules).
 */
export function buildHerdNotificationPayloads(
  alerts: SmartAlertItem[],
  now: Date = new Date()
): HerdNotificationPayload[] {
  const seen = new Set<string>();
  const eligible = alerts.filter(alert => {
    if (seen.has(alert.id)) return false;
    const isPriorityCategory =
      alert.category === 'withdrawal' ||
      alert.category === 'dry_off' ||
      alert.category === 'calving' ||
      (alert.category === 'schedule' && alert.severity === 'critical');
    if (!isPriorityCategory) return false;
    seen.add(alert.id);
    return true;
  });

  eligible.sort((a, b) => {
    const rank = (s: SmartAlertItem['severity']) => (s === 'critical' ? 0 : s === 'warning' ? 1 : 2);
    return rank(a.severity) - rank(b.severity);
  });

  return eligible.slice(0, MAX_SCHEDULED_ALERTS).map((alert, idx) => {
    const tagPrefix = alert.animalTag ? `[${alert.animalTag}] ` : '';
    const dateSuffix = alert.dateOrDays ? ` · ${alert.dateOrDays}` : '';
    return {
      id: hashAlertIdToInt(alert.id),
      title: `${tagPrefix}${alert.title}`,
      body: `${alert.subtitle}${dateSuffix}`,
      schedule: { at: computeNextMorningTrigger(now, idx) },
      channelId: HERD_ALERTS_CHANNEL_ID,
      extra: {
        alertId: alert.id,
        targetTab: alert.targetTab || 'home',
      },
    };
  });
}

export function isNativeNotificationsOptedIn(): boolean {
  try {
    return localStorage.getItem(OPT_IN_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

async function replaceScheduledNotifications(alerts: SmartAlertItem[]): Promise<number> {
  const { LocalNotifications } = await import('@capacitor/local-notifications');

  try {
    await LocalNotifications.createChannel({
      id: HERD_ALERTS_CHANNEL_ID,
      name: 'Alertas del hato',
      description: 'Recordatorios offline de retiros sanitarios, secado y partos.',
      importance: 4,
      visibility: 1,
    });
  } catch {
    // Channel may already exist or not be required on this platform version
  }

  const pending = await LocalNotifications.getPending();
  if (pending.notifications.length > 0) {
    await LocalNotifications.cancel({
      notifications: pending.notifications.map(n => ({ id: n.id })),
    });
  }

  const payloads = buildHerdNotificationPayloads(alerts);
  if (payloads.length > 0) {
    await LocalNotifications.schedule({
      notifications: payloads,
    });
  }
  return payloads.length;
}

export async function enableAndSyncHerdNotifications(
  alerts: SmartAlertItem[]
): Promise<{ enabled: boolean; scheduledCount: number; message: string }> {
  if (!isNativePlatform()) {
    return {
      enabled: false,
      scheduledCount: 0,
      message: 'Disponible en la app móvil Android.',
    };
  }

  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    let perms = await LocalNotifications.checkPermissions();
    if (perms.display !== 'granted') {
      perms = await LocalNotifications.requestPermissions();
    }
    if (perms.display !== 'granted') {
      try {
        localStorage.setItem(OPT_IN_STORAGE_KEY, '0');
      } catch {
        // ignore storage errors
      }
      return {
        enabled: false,
        scheduledCount: 0,
        message: 'Permiso denegado. Puedes activarlo en Configuración > Apps > MUUMORIA.',
      };
    }

    try {
      localStorage.setItem(OPT_IN_STORAGE_KEY, '1');
    } catch {
      // ignore storage errors
    }
    const scheduledCount = await replaceScheduledNotifications(alerts);
    return {
      enabled: true,
      scheduledCount,
      message:
        scheduledCount > 0
          ? `${scheduledCount} avisos programados para las 7:00 a. m. (sin internet).`
          : 'Avisos activos. Se programarán cuando haya retiros, secados o partos próximos.',
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'No se pudieron activar las notificaciones.';
    return { enabled: false, scheduledCount: 0, message };
  }
}

export async function disableNativeHerdNotifications(): Promise<void> {
  try {
    localStorage.setItem(OPT_IN_STORAGE_KEY, '0');
  } catch {
    // ignore storage errors
  }

  if (!isNativePlatform()) return;
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    const pending = await LocalNotifications.getPending();
    if (pending.notifications.length > 0) {
      await LocalNotifications.cancel({
        notifications: pending.notifications.map(n => ({ id: n.id })),
      });
    }
  } catch {
    // ignore cancellation errors
  }
}

/**
 * Silently updates pending local notifications if the user already opted in
 * and granted OS permission. Never prompts unsolicited on app launch.
 */
export async function syncHerdNotificationsIfEnabled(alerts: SmartAlertItem[]): Promise<number> {
  if (!isNativePlatform() || !isNativeNotificationsOptedIn()) return 0;
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    const perms = await LocalNotifications.checkPermissions();
    if (perms.display !== 'granted') return 0;
    return await replaceScheduledNotifications(alerts);
  } catch {
    return 0;
  }
}

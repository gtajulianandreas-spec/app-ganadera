export type ManureManagementSystem =
  | 'pastoreo_directo'
  | 'compostaje'
  | 'biodigestor'
  | 'laguna';

export interface SustainabilityProfile {
  silvopastoralHa: number;
  treeCoverPct: number;
  manureSystem: ManureManagementSystem;
  dailyWashWaterLiters: number;
  notes?: string;
}

export interface NdviPastureRecord {
  id: string;
  date: string;
  pastureId?: string;
  pastureName: string;
  ndviValue: number; // 0.00 - 1.00
  source: 'sentinel2' | 'landsat' | 'dron' | 'manual';
  notes?: string;
}

export interface CollarTelemetryRecord {
  id: string;
  deviceId: string;
  animalTag: string;
  timestamp: string;
  activityIndex: number;
  ruminationMinutesDay: number;
  alertFlag: 'posible_celo' | 'baja_rumia' | 'normal';
}

export interface WhatsAppNotificationConfig {
  optIn: boolean;
  phoneE164: string;
  notifyCriticalAlerts: boolean;
  notifyDailySummary: boolean;
  updatedAt: number;
}

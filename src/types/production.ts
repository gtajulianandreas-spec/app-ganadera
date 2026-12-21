export type MilkDiscardReason = 'retiro_medicamento' | 'mastitis' | 'calostro' | 'otro';

export type MilkingRecordScope = 'herd_tank' | 'individual';

export const HERD_TANK_ANIMAL_ID = '__HERD_TANK__';

export function isBulkTankMilking(
  record: Pick<MilkingRecord, 'recordScope' | 'animalId'>
): boolean {
  return (
    record.recordScope === 'herd_tank' ||
    record.animalId === HERD_TANK_ANIMAL_ID ||
    !record.animalId
  );
}

export interface MilkingRecord {
  id: string;
  farmId?: string;
  animalId: string;
  recordScope?: MilkingRecordScope;
  milkedCowsCount?: number;
  date: string; // YYYY-MM-DD
  shift: 'AM' | 'PM' | 'NOON';
  liters: number;
  discardedLiters?: number;
  discardReason?: MilkDiscardReason;
  lactationNumber?: number;
  daysInMilk?: number;
  fatPercentage?: number;
  proteinPercentage?: number;
  somaticCellCount?: number;
  sampleOrigin?: 'animal' | 'tanque';
  microbiologyNotes?: string;
  calfConsumptionLiters?: number;
  milkerName?: string;
  notes?: string;
  deletedAt?: number;
  createdAt: number;
}

export type WeightMilestone = 'nacimiento' | 'inicial' | 'destete' | 'ano' | 'periodico' | 'venta';

export interface WeightRecord {
  id: string;
  farmId?: string;
  animalId: string;
  date: string; // YYYY-MM-DD
  weightKg: number;
  milestone?: WeightMilestone;
  averageDailyGainKg?: number; // ADG / GDP
  bodyConditionScore?: number; // 1-5 or 1-9
  bodyConditionScale?: '1-5' | '1-9';
  evaluatorName?: string;
  source: 'manual' | 'bluetooth_scale' | 'tape_estimate';
  notes?: string;
  deletedAt?: number;
  createdAt: number;
}

export type DoseUnit = 'ml' | 'cc' | 'mg' | 'g' | 'dosis' | 'tableta' | 'frasco' | 'spray';

export interface HealthRecord {
  id: string;
  farmId?: string;
  animalId: string;
  date: string;
  type:
    | 'vaccine'
    | 'treatment'
    | 'antiparasitic'
    | 'mastitis'
    | 'castration'
    | 'checkup'
    | 'lactotropin'
    | 'surgery'
    | 'lab_exam'
    | 'hoof_care'
    | 'metabolic'
    | 'quarantine'
    | 'welfare';
  mastitisType?: 'clinica' | 'subclinica';
  diagnosis?: string;
  clinicalSigns?: string;
  episodeStatus?: 'open' | 'closed';
  closedDate?: string;
  treatmentName: string;
  batchNumber?: string;
  expirationDate?: string;
  doseAmount?: number;
  doseUnit?: DoseUnit;
  doseMl?: number; // compatibilidad previa
  frequencyHours?: number;
  durationDays?: number;
  administrationRoute?: 'subcutaneous' | 'intramuscular' | 'intravenous' | 'topical' | 'intramammary' | 'oral' | 'pour-on';
  veterinarianName?: string;
  affectedQuarters?: {
    leftFront: boolean;
    rightFront: boolean;
    leftRear: boolean;
    rightRear: boolean;
  };
  withdrawalDaysMilk: number;
  withdrawalDaysMeat: number;
  withdrawalUnknown?: boolean;
  safeMilkDate?: string;
  safeMeatDate?: string;
  inventoryItemId?: string;
  inventoryDeductedQty?: number;
  labSampleType?: string;
  labResultSummary?: string;
  welfareScore?: number;
  cost?: number;
  gpsCoordinates?: {
    latitude: number;
    longitude: number;
  };
  notes?: string;
  deletedAt?: number;
  createdAt: number;
}

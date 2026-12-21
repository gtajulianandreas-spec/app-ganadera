export type ReproductionEventType =
  | 'heat'
  | 'insemination'
  | 'bull_service'
  | 'pregnancy_check'
  | 'calving'
  | 'abortion'
  | 'dry_off'
  | 'weaning';

export type PregnancyResult = 'pregnant' | 'open' | 'doubtful';
export type ServiceProtocol = 'ia_convencional' | 'iatf' | 'monta_natural' | 'te_fiv';
export type MaternalOutcome = 'sana' | 'retenida' | 'complicada' | 'fallecida';

export interface ReproductionEvent {
  id: string; // UUIDv7
  farmId?: string;
  animalId: string;
  eventType: ReproductionEventType;
  date: string; // YYYY-MM-DD
  heatTime?: string;
  heatSigns?: string;
  sireId?: string; // bull or straw code
  sireBreed?: string;
  semenStrawBatch?: string;
  strawsUsed?: number;
  serviceProtocol?: ServiceProtocol;
  donorId?: string;
  embryoOrigin?: string;
  technicianName?: string;
  method?: 'artificial_insemination' | 'natural_service' | 'embryo_transfer';
  pregnancyResult?: PregnancyResult;
  daysPregnant?: number;
  gestationDaysUsed?: number;
  projectedCalvingDate?: string; // YYYY-MM-DD
  mandatoryDryOffDate?: string; // YYYY-MM-DD
  dryOffTherapyProduct?: string; // e.g. "Cefalonio intramamario + Sellador de pezones"
  dryOffStatus?: 'planned' | 'active_drying' | 'completed';
  calvingEase?: 'easy' | 'assisted' | 'cesarean' | 'dystocic';
  maternalOutcome?: MaternalOutcome;
  calvesCount?: number;
  createdCalfIds?: string[];
  abortionCause?: string;
  weaningWeightKg?: number;
  serviceCost?: number;
  calfId?: string;
  calfGender?: 'female' | 'male';
  calfWeightKg?: number;
  notes?: string;
  deletedAt?: number;
  createdAt: number;
  updatedAt: number;
}

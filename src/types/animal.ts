import type { ImageFeatureVector } from '../services/visualSearchService';
import type { StaffMember } from './operations';
import type {
  AccountReceivablePayable,
  BudgetItem,
  CarcassRecord,
  CostAllocationRules,
  FarmAsset,
  FarmLoan,
  IcaMobilizationGuide,
  MilkSettlementRecord,
  RainfallRecord,
  SoilAnalysisRecord,
} from './financePro';
import type {
  CollarTelemetryRecord,
  NdviPastureRecord,
  SustainabilityProfile,
  WhatsAppNotificationConfig,
} from './ecosystem';

export interface StageTransitionConfig {
  calfMaxMonths: number;      // e.g. 7 meses: de 0 a 7 meses es ternero
  weanedMaxMonths: number;    // e.g. 14 meses: de 7 a 14 meses es destete / levante
  juvenileMaxMonths: number;  // e.g. 24 meses: de 14 a 24 meses es novillo / ceba
  // Mayor a juvenileMaxMonths se considera adulto
}

export interface GpsLocation {
  latitude: number;
  longitude: number;
  accuracyMeters?: number;
  altitudeMeters?: number;
  recordedAt: number;
}

export type FarmPurpose = 'milk' | 'beef' | 'dual_purpose' | 'genetic_breeding' | 'mixed';
export type FarmProductionStage = 'cria' | 'levante' | 'ceba' | 'ciclo_completo';
export type FarmModality = 'convencional' | 'intensiva' | 'extensiva' | 'silvopastoril';

export interface SyncFieldMetadata {
  deletedAt?: number;
  deletedByUserId?: string;
  fieldClocks?: Record<string, string>;
  clientHlc?: string;
}

export interface Farm extends SyncFieldMetadata {
  id: string;
  name: string;
  ownerName: string;
  location?: string;
  country: string;
  currency: string;
  areaHectares: number;
  areaUnit?: 'ha' | 'fanegadas'; // 1 fanegada cundiboyacense = 0.64 ha
  cattleBreedDefault?: string;
  purpose: FarmPurpose;
  productionStages?: FarmProductionStage[];
  exploitationModality?: FarmModality;
  gestationDaysDefault?: number; // Default 285 días, configurable por finca
  photoUrl?: string;
  stageConfig?: StageTransitionConfig;
  gpsCoordinates?: {
    latitude: number;
    longitude: number;
  };
  polygonPoints?: Array<{ latitude: number; longitude: number }>;
  staffMembers?: StaffMember[];
  siniganFarmCode?: string;
  costAllocationRules?: CostAllocationRules;
  receivablesPayables?: AccountReceivablePayable[];
  budgets?: BudgetItem[];
  loans?: FarmLoan[];
  assets?: FarmAsset[];
  milkSettlements?: MilkSettlementRecord[];
  carcassRecords?: CarcassRecord[];
  icaGuides?: IcaMobilizationGuide[];
  soilAnalyses?: SoilAnalysisRecord[];
  rainfallLogs?: RainfallRecord[];
  sustainabilityProfile?: SustainabilityProfile;
  ndviRecords?: NdviPastureRecord[];
  iotCollarReadings?: CollarTelemetryRecord[];
  whatsappConfig?: WhatsAppNotificationConfig;
  createdAt: number;
  updatedAt: number;
}

export type Species = 'bovine' | 'buffalo' | 'equine' | 'porcine' | 'ovine' | 'caprine';
export type Gender = 'female' | 'male' | 'castrated';
export type LifeStage = 'calf' | 'weaned' | 'juvenile' | 'adult';
export type AnimalPurpose = 'milk' | 'beef' | 'dual_purpose' | 'breeding' | 'work';
export type AnimalStatus = 'active' | 'sold' | 'deceased' | 'transferred' | 'quarantined';
export type ConceptionMethod = 'artificial_insemination' | 'embryo_transfer' | 'natural_service';
export type ReproductiveStatus =
  | 'preservicio'
  | 'servida_por_confirmar'
  | 'prenada_confirmada'
  | 'vacia_abierta'
  | 'no_aplica';
export type LactationStatus = 'lactante_hato' | 'seca_horra' | 'preparto' | 'no_aplica';
export type AnimalOriginType = 'farm_born' | 'purchased';
export type ExitReasonCategory =
  | 'sanitaria'
  | 'reproductiva'
  | 'productiva'
  | 'venta_comercial'
  | 'desconocida'
  | 'otra';

export interface AnimalAttachmentRef {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  addedAt: number;
  localMediaId: string;
}

export interface AnimalStageHistoryItem {
  stage: LifeStage;
  date: string;
  notes?: string;
}

export interface AnimalLocationHistoryItem {
  farmId: string;
  lotId?: string;
  pastureId?: string;
  entryDate: string;
  exitDate?: string;
  reason?: string;
}

export interface BreedComposition {
  breedId: string;
  breedName: string;
  percentage: number; // e.g. 50, 100
}

export interface Animal extends SyncFieldMetadata {
  id: string; // UUIDv7
  earTagCode: string; // e.g. "CG-104", "04-9218"
  electronicId?: string; // RFID / Chip / NFC ISO code
  tattooCode?: string;
  brandMark?: string;
  otherIdentifiers?: string;
  name?: string;
  species: Species;
  gender: Gender;
  birthDate: string; // ISO format: YYYY-MM-DD
  birthDateEstimated?: boolean;
  birthWeightKg?: number;
  currentWeightKg?: number;
  targetSaleWeightKg?: number;
  currentStage: LifeStage;
  purpose: AnimalPurpose;
  breedComposition: BreedComposition[];
  farmId: string;
  lotId?: string;
  pastureId?: string;
  status: AnimalStatus;
  reproductiveStatus?: ReproductiveStatus;
  lactationStatus?: LactationStatus;
  originType?: AnimalOriginType;
  originSource?: string;
  acquisitionDate?: string;
  acquisitionCost?: number;
  conceptionMethod?: ConceptionMethod;
  motherId?: string;
  fatherId?: string;
  motherExternalName?: string;
  fatherExternalName?: string;
  stageHistory?: AnimalStageHistoryItem[];
  locationHistory?: AnimalLocationHistoryItem[];
  exitDate?: string;
  exitReasonCategory?: ExitReasonCategory;
  exitReasonDetail?: string;
  exitDestination?: string;
  attachments?: AnimalAttachmentRef[];
  photoUrl?: string;
  photoFeatures?: ImageFeatureVector;
  qrCode?: string;
  gpsCoordinates?: GpsLocation;
  notes?: string;
  createdAt: number; // epoch ms
  updatedAt: number; // epoch ms
  version: number;
}

export interface Lot extends SyncFieldMetadata {
  id: string;
  farmId: string;
  name: string;
  purpose: AnimalPurpose;
  color?: string;
  pastureId?: string;
  notes?: string;
  updatedAt: number;
}

export interface PastureForageSpecies {
  name: string;
  group: 'graminea' | 'leguminosa' | 'otra';
  percentage: number;
}

export interface PastureAforoRecord {
  id: string;
  date: string;
  method: 'marco_1m2' | 'marco_025m2' | 'visual';
  samplesKgPerM2: number[];
  avgGreenForageKgPerM2: number;
  greenForageKgPerHa: number;
  dryMatterPct: number;
  utilizationPct: number;
  usableDryMatterKg: number;
  estimatedCapacityUgg: number;
  notes?: string;
}

export interface PastureRotationRecord {
  id: string;
  lotId?: string;
  lotName?: string;
  animalCount: number;
  herdUgg: number;
  grazingMode: 'cerca_electrica' | 'rotacional_fijo' | 'alterno';
  entryDate: string;
  plannedExitDate: string;
  actualExitDate?: string;
  notes?: string;
}

export type PastureAgronomicEventType =
  | 'fertilization'
  | 'pest_control'
  | 'weed_control'
  | 'irrigation'
  | 'cultural_labor';

export type PastureCulturalLaborSubType =
  | 'renovador'
  | 'rotovador'
  | 'rastrillo'
  | 'subsolador'
  | 'intersiembra'
  | 'encalado'
  | 'otro';

export interface PastureAgronomicEvent {
  id: string;
  date: string;
  type: PastureAgronomicEventType;
  subType?: PastureCulturalLaborSubType;
  productOrSpecies?: string;
  dosePerHa?: string;
  waterSource?: string;
  irrigationHours?: number;
  cost?: number;
  notes?: string;
}

export interface Pasture extends SyncFieldMetadata {
  id: string;
  farmId: string;
  name: string;
  areaHectares: number;
  areaUnit?: 'ha' | 'fanegadas';
  grassType: string;
  fencingType?: 'fixed' | 'electric' | 'mixed';
  capacityAnimalUnits: number;
  restingDays: number;
  targetRestDays?: number;
  lastRotatedDate?: string;
  status: 'occupied' | 'resting' | 'recovery';
  forageSpecies?: PastureForageSpecies[];
  gpsCoordinates?: {
    latitude: number;
    longitude: number;
  };
  polygonPoints?: Array<{ latitude: number; longitude: number }>;
  waterSources?: string[];
  aforos?: PastureAforoRecord[];
  rotations?: PastureRotationRecord[];
  agronomicEvents?: PastureAgronomicEvent[];
  updatedAt: number;
}

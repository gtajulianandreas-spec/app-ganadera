import type { Farm, FarmModality, FarmProductionStage, FarmPurpose } from '../types/animal';
import type { UserRole } from '../types/userRole';

export interface FarmProfileCapabilities {
  purpose: FarmPurpose;
  stages: FarmProductionStage[];
  modality: FarmModality;
  gestationDaysDefault: number;
  showMilk: boolean;
  showBeef: boolean;
  showBreeding: boolean;
  purposeLabel: string;
  modalityLabel: string;
  stagesLabel: string;
}

const PURPOSE_LABELS: Record<FarmPurpose, string> = {
  milk: 'Lechería',
  beef: 'Carne / Ceba',
  dual_purpose: 'Doble propósito',
  genetic_breeding: 'Producción genética',
  mixed: 'Mixto integral',
};

const MODALITY_LABELS: Record<FarmModality, string> = {
  convencional: 'Convencional',
  intensiva: 'Intensiva',
  extensiva: 'Extensiva',
  silvopastoril: 'Silvopastoril',
};

const STAGE_LABELS: Record<FarmProductionStage, string> = {
  cria: 'Cría',
  levante: 'Levante',
  ceba: 'Ceba',
  ciclo_completo: 'Ciclo completo',
};

export function resolveFarmProfileCapabilities(farm?: Farm | null): FarmProfileCapabilities {
  const purpose: FarmPurpose = farm?.purpose || 'dual_purpose';
  const stages: FarmProductionStage[] =
    farm?.productionStages && farm.productionStages.length > 0
      ? farm.productionStages
      : purpose === 'milk'
      ? ['cria', 'levante']
      : purpose === 'beef'
      ? ['cria', 'levante', 'ceba']
      : ['ciclo_completo'];
  const modality: FarmModality = farm?.exploitationModality || 'convencional';
  const gestationDaysDefault =
    typeof farm?.gestationDaysDefault === 'number' &&
    Number.isFinite(farm.gestationDaysDefault) &&
    farm.gestationDaysDefault >= 100
      ? Math.round(farm.gestationDaysDefault)
      : 285;

  const hasFullCycle = stages.includes('ciclo_completo');
  const showMilk =
    purpose === 'milk' || purpose === 'dual_purpose' || purpose === 'mixed' || purpose === 'genetic_breeding';
  const showBeef =
    purpose === 'beef' ||
    purpose === 'dual_purpose' ||
    purpose === 'mixed' ||
    hasFullCycle ||
    stages.includes('levante') ||
    stages.includes('ceba');
  const showBreeding =
    purpose !== 'beef' || hasFullCycle || stages.includes('cria');

  return {
    purpose,
    stages,
    modality,
    gestationDaysDefault,
    showMilk,
    showBeef,
    showBreeding,
    purposeLabel: PURPOSE_LABELS[purpose] || purpose,
    modalityLabel: MODALITY_LABELS[modality] || modality,
    stagesLabel: stages.map((s) => STAGE_LABELS[s] || s).join(' · '),
  };
}

export function canRoleViewFinances(role: UserRole | string): boolean {
  return role === 'owner' || role === 'admin' || role === 'investor';
}

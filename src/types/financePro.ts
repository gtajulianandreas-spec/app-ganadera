import type { TransactionCategory } from './finance';

export interface CostAllocationRules {
  feedMilkPct: number;
  laborMilkPct: number;
  vetMilkPct: number;
  pastureMilkPct: number;
  otherMilkPct: number;
}

export const DEFAULT_COST_ALLOCATION_RULES: CostAllocationRules = {
  feedMilkPct: 70,
  laborMilkPct: 60,
  vetMilkPct: 50,
  pastureMilkPct: 50,
  otherMilkPct: 40,
};

export interface AccountPayment {
  id: string;
  date: string;
  amount: number;
  notes?: string;
}

export interface AccountReceivablePayable {
  id: string;
  kind: 'receivable' | 'payable';
  counterparty: string;
  concept: string;
  dueDate: string;
  totalAmount: number;
  payments: AccountPayment[];
  status: 'pending' | 'partial' | 'paid';
}

export interface BudgetItem {
  id: string;
  month: string; // YYYY-MM
  category: TransactionCategory;
  budgetedAmount: number;
}

export interface FarmLoan {
  id: string;
  lender: string;
  purpose: string;
  principal: number;
  annualRatePct: number;
  termMonths: number;
  startDate: string;
  paidInstallments: number;
}

export interface FarmAsset {
  id: string;
  name: string;
  category: 'machinery' | 'milking_equipment' | 'infrastructure' | 'vehicle' | 'other';
  acquisitionDate: string;
  acquisitionCost: number;
  usefulLifeYears: number;
  salvageValue: number;
}

export interface MilkSettlementRecord {
  id: string;
  date: string;
  buyerName: string;
  liters: number;
  basePricePerLiter: number;
  fatBonusPerLiter: number;
  proteinBonusPerLiter: number;
  hygieneBonusPerLiter: number;
  rcsPenaltyPerLiter: number;
  netPricePerLiter: number;
  totalNetAmount: number;
}

export interface CarcassRecord {
  id: string;
  date: string;
  animalId?: string;
  earTagCode: string;
  liveWeightKg: number;
  carcassWeightKg: number;
  yieldPct: number;
  buyerName?: string;
}

export interface IcaMobilizationGuide {
  id: string;
  gsmiNumber: string;
  siniganCode?: string;
  date: string;
  originFarmName: string;
  destinationFarmName: string;
  destinationMunicipality?: string;
  transporterName?: string;
  vehiclePlate?: string;
  animalTags: string[];
  purpose: 'venta' | 'feria' | 'sacrificio' | 'traslado_predio';
  notes?: string;
}

export interface SoilAnalysisRecord {
  id: string;
  date: string;
  pastureId?: string;
  pastureName: string;
  labName?: string;
  ph: number;
  organicMatterPct?: number;
  phosphorusPpm?: number;
  potassiumMeq?: number;
  limeRecommendationKgHa?: number;
  notes?: string;
}

export interface RainfallRecord {
  id: string;
  date: string;
  millimeters: number;
  notes?: string;
}

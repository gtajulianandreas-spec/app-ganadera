export type TransactionCategory =
  | 'milk_sale'
  | 'animal_sale'
  | 'breeding_service'
  | 'genetics_sale'
  | 'manure_sale'
  | 'feed_supplement'
  | 'mineral_salt'
  | 'supplements'
  | 'veterinary_medicine'
  | 'veterinary_fees'
  | 'reproduction_supplies'
  | 'pasture_fertilizer'
  | 'pest_weed_control'
  | 'labor_payroll'
  | 'payroll_parafiscales'
  | 'extra_labor'
  | 'equipment_maintenance'
  | 'electricity'
  | 'equipment_fuel'
  | 'transport'
  | 'rent_lease'
  | 'taxes'
  | 'infrastructure_maintenance'
  | 'other';

export interface FinancialRecord {
  id: string;
  farmId: string;
  date: string; // YYYY-MM-DD
  type: 'income' | 'expense';
  category: TransactionCategory;
  description: string;
  amount: number;
  quantity?: number;
  unitPrice?: number;
  counterpartyName?: string;
  accountingStatus?: 'paid' | 'accrued';
  linkedAnimalId?: string;
  linkedLotId?: string;
  invoiceNumber?: string;
  paymentMethod: 'cash' | 'transfer' | 'credit';
  deletedAt?: number;
  createdAt: number;
}

export interface UnitEconomicsSummary {
  totalMilkProducedLiters: number;
  totalDiscardedMilkLiters: number;
  marketableMilkLiters: number;
  totalMilkRevenue: number;
  totalCostMilkProduction: number;
  costPerLiterMilk: number;
  grossMarginPerLiterMilk: number;

  totalBeefProducedKg: number;
  totalBeefRevenue: number;
  totalCostBeefProduction: number;
  costPerKgGain: number;
  grossMarginPerKgBeef: number;

  totalIncome: number;
  totalExpense: number;
  cashFlowIn: number;
  cashFlowOut: number;
  netCashFlow: number;
  netProfit: number;
  profitMarginPercent: number;
  breakEvenMilkLitersMonthly: number;
}

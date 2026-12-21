export type InventoryCategory =
  | 'medicine'
  | 'vaccine'
  | 'concentrate'
  | 'mineral_salt'
  | 'supplement'
  | 'fertilizer'
  | 'fuel'
  | 'semen_straw'
  | 'embryo'
  | 'other';

export interface InventoryMovement {
  id: string;
  date: string;
  type: 'in' | 'out' | 'adjustment';
  quantity: number;
  referenceId?: string;
  notes?: string;
  unitCost?: number;
}

export interface InventoryItem {
  id: string;
  farmId: string;
  name: string;
  category: InventoryCategory;
  unit: string;
  stock: number;
  minStock: number;
  unitCost?: number;
  batchNumber?: string;
  expirationDate?: string;
  supplier?: string;
  sireName?: string;
  breed?: string;
  tankCanister?: string;
  movements: InventoryMovement[];
  updatedAt: number;
  version?: number;
  deletedAt?: number;
  fieldClocks?: Record<string, string>;
  clientHlc?: string;
}

export interface DietIngredient {
  name: string;
  group: 'forraje' | 'concentrado' | 'suplemento' | 'sal_mineral' | 'conservado';
  kgFreshPerAnimalDay: number;
  dryMatterPct: number;
  crudeProteinPct: number;
  costPerKg: number;
}

export interface NutritionPlan {
  id: string;
  farmId: string;
  name: string;
  targetGroup: string;
  targetLotId?: string;
  status: 'active' | 'archived';
  expectedMilkLiters?: number;
  expectedAdgKg?: number;
  avgAnimalWeightKg?: number;
  ingredients: DietIngredient[];
  reserveName?: string;
  reserveTotalKg?: number;
  reserveDailyUseKg?: number;
  notes?: string;
  updatedAt: number;
  version?: number;
  deletedAt?: number;
  fieldClocks?: Record<string, string>;
  clientHlc?: string;
}

export interface StaffMember {
  id: string;
  name: string;
  roleTitle: string;
  phone?: string;
  shift?: string;
  dailyWageCop?: number;
  active: boolean;
}

export type FarmTaskCategory =
  | 'sanidad'
  | 'reproduccion'
  | 'praderas'
  | 'nutricion'
  | 'mantenimiento'
  | 'general';

export interface FarmTask {
  id: string;
  farmId: string;
  title: string;
  description?: string;
  category: FarmTaskCategory;
  priority: 'high' | 'medium' | 'low';
  status: 'pending' | 'in_progress' | 'done';
  dueDate: string;
  assignedTo?: string;
  linkedAnimalId?: string;
  completedAt?: number;
  updatedAt: number;
  version?: number;
  deletedAt?: number;
  fieldClocks?: Record<string, string>;
  clientHlc?: string;
}

export interface HealthSchedule {
  id: string;
  farmId: string;
  name: string;
  type: 'vaccine' | 'antiparasitic' | 'checkup';
  targetCategory: string;
  intervalDays: number;
  lastAppliedDate?: string;
  nextDueDate: string;
  productSuggestion?: string;
  active: boolean;
  notes?: string;
  updatedAt: number;
  version?: number;
  deletedAt?: number;
  fieldClocks?: Record<string, string>;
  clientHlc?: string;
}

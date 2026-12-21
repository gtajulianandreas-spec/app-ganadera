import React, { useState, useMemo } from 'react';
import { 
  DollarSign, 
  TrendingUp, 
  TrendingDown, 
  Milk, 
  Scale, 
  PieChart as PieIcon, 
  Plus, 
  Calendar,
  AlertCircle,
  FileSpreadsheet,
  FileText,
  Sliders,
  Receipt,
  Landmark,
  Wrench,
  Check,
  Trash2,
} from 'lucide-react';
import { 
  ResponsiveContainer, 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  Tooltip, 
  CartesianGrid, 
  Legend 
} from 'recharts';
import type { FinancialRecord, TransactionCategory } from '../../types/finance';
import type { MilkingRecord, WeightRecord } from '../../types/production';
import type { Animal, Farm } from '../../types/animal';
import type { ReproductionEvent } from '../../types/reproduction';
import {
  DEFAULT_COST_ALLOCATION_RULES,
  type AccountReceivablePayable,
  type BudgetItem,
  type CarcassRecord,
  type CostAllocationRules,
  type FarmAsset,
  type FarmLoan,
  type MilkSettlementRecord,
} from '../../types/financePro';
import { FinancialEngine } from '../../services/financialEngine';
import { db } from '../../db';
import { saveEntityWithOutbox, softDeleteEntityWithOutbox } from '../../db/mutations';
import { generateId } from '../../utils/id';
import { formatSaveError } from '../../utils/saveError';
import { useFarmContext } from '../../context/FarmContext';
import { useToast } from '../../context/ToastContext';

interface FinancialDashboardProps {
  financials: FinancialRecord[];
  milkings: MilkingRecord[];
  weights: WeightRecord[];
  animals?: Animal[];
  reproEvents?: ReproductionEvent[];
  onRefresh: () => void;
}

const CATEGORY_LABELS: Record<TransactionCategory, string> = {
  milk_sale: 'Venta de leche',
  animal_sale: 'Venta de ganado en pie',
  breeding_service: 'Servicios reproductivos',
  genetics_sale: 'Venta genética / semen / embriones',
  manure_sale: 'Venta de abono / estiércol',
  feed_supplement: 'Concentrado',
  mineral_salt: 'Sal mineralizada',
  supplements: 'Suplementos nutricionales',
  veterinary_medicine: 'Medicamentos y biológicos',
  veterinary_fees: 'Honorarios veterinarios',
  reproduction_supplies: 'Pajillas / IATF / reproducción',
  pasture_fertilizer: 'Fertilizantes y semillas',
  pest_weed_control: 'Control de plagas y malezas',
  labor_payroll: 'Nómina fija',
  payroll_parafiscales: 'Parafiscales y seguridad social',
  extra_labor: 'Obreros extras / jornales',
  equipment_maintenance: 'Mantenimiento equipos y maquinaria',
  electricity: 'Energía eléctrica',
  equipment_fuel: 'Combustibles',
  transport: 'Transporte y fletes',
  rent_lease: 'Arrendamientos de potreros',
  taxes: 'Impuestos y predial',
  infrastructure_maintenance: 'Mantenimiento cercas e infraestructura',
  other: 'Otros',
};

export const FinancialDashboard: React.FC<FinancialDashboardProps> = ({
  financials,
  milkings,
  weights,
  animals = [],
  reproEvents = [],
  onRefresh
}) => {
  const { showToast } = useToast();
  const { selectedFarmId, currentFarm, farms } = useFarmContext();
  const activeFarm: Farm | undefined = currentFarm || farms[0];
  const activeCurrency = activeFarm?.currency || 'COP';
  const [finTab, setFinTab] = useState<'overview' | 'ar_ap' | 'credits_assets'>('overview');
  const [showCostRules, setShowCostRules] = useState(false);
  const [proFeedback, setProFeedback] = useState<string | null>(null);
  const [proError, setProError] = useState<string | null>(null);
  const [txError, setTxError] = useState<string | null>(null);
  const [isSavingTx, setIsSavingTx] = useState(false);
  const [confirmVoidId, setConfirmVoidId] = useState<string | null>(null);
  const [voidingId, setVoidingId] = useState<string | null>(null);
  const [costRules, setCostRules] = useState<CostAllocationRules>(
    activeFarm?.costAllocationRules || DEFAULT_COST_ALLOCATION_RULES
  );

  // CxC / CxP & Budget states
  const [arKind, setArKind] = useState<'receivable' | 'payable'>('receivable');
  const [arParty, setArParty] = useState('');
  const [arConcept, setArConcept] = useState('');
  const [arAmount, setArAmount] = useState('');
  const [arDueDate, setArDueDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [paymentDraftById, setPaymentDraftById] = useState<Record<string, string>>({});
  const [budgetCategory, setBudgetCategory] = useState<TransactionCategory>('feed_supplement');
  const [budgetAmount, setBudgetAmount] = useState('');
  const [budgetMonth, setBudgetMonth] = useState(() => new Date().toISOString().slice(0, 7));

  // Loans, Assets, Milk Settlements, Carcass states
  const [loanLender, setLoanLender] = useState('');
  const [loanPurpose, setLoanPurpose] = useState('Compra de vientres / infraestructura');
  const [loanPrincipal, setLoanPrincipal] = useState('25000000');
  const [loanRate, setLoanRate] = useState('14');
  const [loanTerm, setLoanTerm] = useState('36');
  const [assetName, setAssetName] = useState('');
  const [assetCategory, setAssetCategory] = useState<FarmAsset['category']>('milking_equipment');
  const [assetCost, setAssetCost] = useState('18000000');
  const [assetLife, setAssetLife] = useState('10');
  const [assetSalvage, setAssetSalvage] = useState('1800000');
  const [settleBuyer, setSettleBuyer] = useState('');
  const [settleLiters, setSettleLiters] = useState('1500');
  const [settleBasePrice, setSettleBasePrice] = useState('1950');
  const [settleFatBonus, setSettleFatBonus] = useState('120');
  const [settleProtBonus, setSettleProtBonus] = useState('100');
  const [settleHygieneBonus, setSettleHygieneBonus] = useState('80');
  const [settleRcsPenalty, setSettleRcsPenalty] = useState('0');
  const [carcassTag, setCarcassTag] = useState('');
  const [carcassLive, setCarcassLive] = useState('480');
  const [carcassWeight, setCarcassWeight] = useState('264');

  const [showAddModal, setShowAddModal] = useState(false);
  const [txType, setTxType] = useState<'income' | 'expense'>('expense');
  const [txCategory, setTxCategory] = useState<TransactionCategory>('feed_supplement');
  const [description, setDescription] = useState('');
  const [quantity, setQuantity] = useState('');
  const [unitPrice, setUnitPrice] = useState('');
  const [amount, setAmount] = useState<string>('');
  const [counterpartyName, setCounterpartyName] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'transfer' | 'credit'>('transfer');
  const [accountingStatus, setAccountingStatus] = useState<'paid' | 'accrued'>('paid');
  const [counterpartyFilter, setCounterpartyFilter] = useState<string>('all');
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);

  const economics = useMemo(() => {
    return FinancialEngine.calculateUnitEconomics(
      financials,
      milkings,
      weights,
      activeFarm?.costAllocationRules || costRules
    );
  }, [financials, milkings, weights, activeFarm?.costAllocationRules, costRules]);

  const advancedKpis = useMemo(
    () =>
      FinancialEngine.calculateAdvancedUnitKpis({
        animals,
        milkings,
        weights,
        reproEvents,
        financials,
        farmAreaHa: activeFarm?.areaHectares,
        rules: activeFarm?.costAllocationRules || costRules,
      }),
    [animals, milkings, weights, reproEvents, financials, activeFarm?.areaHectares, activeFarm?.costAllocationRules, costRules]
  );

  const persistFarmUpdate = async (patch: Partial<Farm>, msg: string) => {
    if (!activeFarm) {
      setProError('No hay una finca activa seleccionada.');
      return;
    }
    setProError(null);
    try {
      await saveEntityWithOutbox(db.farms, 'farm', 'update', {
        ...activeFarm,
        ...patch,
        updatedAt: Date.now(),
      });
      setProFeedback(msg);
      onRefresh();
    } catch (err) {
      console.error('[FINANCE FARM UPDATE ERROR]', err);
      setProError(formatSaveError(err, 'No se pudieron guardar los cambios en el predio.'));
    }
  };

  const handleSaveCostRules = async (e: React.FormEvent) => {
    e.preventDefault();
    await persistFarmUpdate(
      { costAllocationRules: costRules },
      'Reglas de asignación de costos guardadas en el predio.'
    );
    setShowCostRules(false);
  };

  const handleAddArAp = async (e: React.FormEvent) => {
    e.preventDefault();
    setProError(null);
    const total = Number(arAmount);
    if (!arParty.trim() || !Number.isFinite(total) || total <= 0) {
      setProError('Ingresa el tercero y un monto mayor a 0.');
      return;
    }
    const rec: AccountReceivablePayable = {
      id: generateId('arap'),
      kind: arKind,
      counterparty: arParty.trim(),
      concept: arConcept.trim() || (arKind === 'receivable' ? 'Venta a crédito' : 'Compra insumos'),
      dueDate: arDueDate,
      totalAmount: total,
      payments: [],
      status: 'pending',
    };
    await persistFarmUpdate(
      { receivablesPayables: [...(activeFarm?.receivablesPayables || []), rec] },
      `${arKind === 'receivable' ? 'Cuenta por cobrar' : 'Cuenta por pagar'} registrada.`
    );
    setArParty('');
    setArConcept('');
    setArAmount('');
  };

  const handleRegisterPayment = async (accountId: string) => {
    const payAmt = Number(paymentDraftById[accountId] || 0);
    if (!Number.isFinite(payAmt) || payAmt <= 0) return;
    const todayStr = new Date().toISOString().split('T')[0];
    const nextList = (activeFarm?.receivablesPayables || []).map(acc => {
      if (acc.id !== accountId) return acc;
      const payments = [
        ...acc.payments,
        { id: generateId('pay'), date: todayStr, amount: payAmt },
      ];
      const paidTotal = payments.reduce((s, p) => s + p.amount, 0);
      const status: AccountReceivablePayable['status'] =
        paidTotal >= acc.totalAmount ? 'paid' : paidTotal > 0 ? 'partial' : 'pending';
      return { ...acc, payments, status };
    });
    setPaymentDraftById(prev => ({ ...prev, [accountId]: '' }));
    await persistFarmUpdate({ receivablesPayables: nextList }, 'Abono aplicado a la cuenta.');
  };

  const handleAddBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(budgetAmount);
    if (!Number.isFinite(amt) || amt <= 0) return;
    const next: BudgetItem = {
      id: generateId('bdg'),
      month: budgetMonth,
      category: budgetCategory,
      budgetedAmount: amt,
    };
    await persistFarmUpdate(
      { budgets: [...(activeFarm?.budgets || []), next] },
      'Presupuesto mensual guardado.'
    );
    setBudgetAmount('');
  };

  const handleAddLoan = async (e: React.FormEvent) => {
    e.preventDefault();
    const principal = Number(loanPrincipal);
    if (!loanLender.trim() || !Number.isFinite(principal) || principal <= 0) return;
    const next: FarmLoan = {
      id: generateId('lon'),
      lender: loanLender.trim(),
      purpose: loanPurpose.trim() || 'Crédito agropecuario',
      principal,
      annualRatePct: Number(loanRate) || 0,
      termMonths: Math.max(1, Number(loanTerm) || 12),
      startDate: new Date().toISOString().split('T')[0],
      paidInstallments: 0,
    };
    await persistFarmUpdate({ loans: [...(activeFarm?.loans || []), next] }, 'Crédito registrado.');
    setLoanLender('');
  };

  const handleAddAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    const costVal = Number(assetCost);
    if (!assetName.trim() || !Number.isFinite(costVal) || costVal <= 0) return;
    const next: FarmAsset = {
      id: generateId('ast'),
      name: assetName.trim(),
      category: assetCategory,
      acquisitionDate: new Date().toISOString().split('T')[0],
      acquisitionCost: costVal,
      usefulLifeYears: Math.max(1, Number(assetLife) || 5),
      salvageValue: Math.max(0, Number(assetSalvage) || 0),
    };
    await persistFarmUpdate(
      { assets: [...(activeFarm?.assets || []), next] },
      'Activo registrado para control de depreciación.'
    );
    setAssetName('');
  };

  const handleAddMilkSettlement = async (e: React.FormEvent) => {
    e.preventDefault();
    const liters = Number(settleLiters);
    if (!settleBuyer.trim() || !Number.isFinite(liters) || liters <= 0) return;
    const calc = FinancialEngine.calculateMilkSettlement({
      liters,
      basePricePerLiter: Number(settleBasePrice) || 0,
      fatBonusPerLiter: Number(settleFatBonus) || 0,
      proteinBonusPerLiter: Number(settleProtBonus) || 0,
      hygieneBonusPerLiter: Number(settleHygieneBonus) || 0,
      rcsPenaltyPerLiter: Number(settleRcsPenalty) || 0,
    });
    const rec: MilkSettlementRecord = {
      id: generateId('stl'),
      date: new Date().toISOString().split('T')[0],
      buyerName: settleBuyer.trim(),
      liters,
      basePricePerLiter: Number(settleBasePrice) || 0,
      fatBonusPerLiter: Number(settleFatBonus) || 0,
      proteinBonusPerLiter: Number(settleProtBonus) || 0,
      hygieneBonusPerLiter: Number(settleHygieneBonus) || 0,
      rcsPenaltyPerLiter: Number(settleRcsPenalty) || 0,
      netPricePerLiter: calc.netPricePerLiter,
      totalNetAmount: calc.totalNetAmount,
    };
    await persistFarmUpdate(
      { milkSettlements: [...(activeFarm?.milkSettlements || []), rec] },
      `Liquidación guardada: ${fmtMoney(rec.totalNetAmount)}.`
    );
  };

  const handleAddCarcass = async (e: React.FormEvent) => {
    e.preventDefault();
    setProError(null);
    const live = Number(carcassLive);
    const cw = Number(carcassWeight);
    if (!carcassTag.trim() || !Number.isFinite(live) || live <= 0 || !Number.isFinite(cw) || cw <= 0) {
      setProError('Ingresa chapeta, peso vivo y peso en canal mayores a 0.');
      return;
    }
    const rec: CarcassRecord = {
      id: generateId('car'),
      date: new Date().toISOString().split('T')[0],
      earTagCode: carcassTag.trim(),
      liveWeightKg: live,
      carcassWeightKg: cw,
      yieldPct: FinancialEngine.calculateCarcassYield(live, cw),
    };
    await persistFarmUpdate(
      { carcassRecords: [...(activeFarm?.carcassRecords || []), rec] },
      `Rendimiento en canal registrado: ${rec.yieldPct}%.`
    );
    setCarcassTag('');
  };

  const counterparties = useMemo(() => {
    const names = new Set<string>();
    for (const f of financials) {
      if (f.counterpartyName?.trim()) names.add(f.counterpartyName.trim());
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [financials]);

  const filteredLedger = useMemo(() => {
    if (counterpartyFilter === 'all') return financials;
    return financials.filter(
      (f) => (f.counterpartyName?.trim() || '') === counterpartyFilter
    );
  }, [financials, counterpartyFilter]);

  const chartData = useMemo(() => [
    { name: 'Lechería', Ingresos: economics.totalMilkRevenue, Costos: economics.totalCostMilkProduction },
    { name: 'Carne / Ceba', Ingresos: economics.totalBeefRevenue, Costos: economics.totalCostBeefProduction },
    { name: 'Total Operativo', Ingresos: economics.totalIncome, Costos: economics.totalExpense }
  ], [economics]);

  const handleQtyOrPriceChange = (nextQty: string, nextUnitPrice: string) => {
    setQuantity(nextQty);
    setUnitPrice(nextUnitPrice);
    const q = Number(nextQty);
    const p = Number(nextUnitPrice);
    if (Number.isFinite(q) && q > 0 && Number.isFinite(p) && p > 0) {
      setAmount(String(Math.round(q * p)));
    }
  };

  const handleSaveTransaction = async (e: React.FormEvent) => {
    e.preventDefault();
    setTxError(null);
    const parsedAmount = Number(amount);
    if (!description.trim()) {
      setTxError('Ingresa una descripción o concepto para el movimiento.');
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setTxError('Ingresa un monto válido mayor a 0.');
      return;
    }

    const targetFarmId =
      selectedFarmId && selectedFarmId !== 'all' ? selectedFarmId : farms[0]?.id || 'farm-1';

    const newRecord: FinancialRecord = {
      id: generateId('fin'),
      farmId: targetFarmId,
      date,
      type: txType,
      category: txCategory,
      description: description.trim(),
      amount: parsedAmount,
      quantity: quantity ? Number(quantity) : undefined,
      unitPrice: unitPrice ? Number(unitPrice) : undefined,
      counterpartyName: counterpartyName.trim() || undefined,
      accountingStatus: paymentMethod === 'credit' ? 'accrued' : accountingStatus,
      paymentMethod,
      createdAt: Date.now()
    };

    setIsSavingTx(true);
    try {
      await saveEntityWithOutbox(db.financialRecords, 'finance', 'create', newRecord);
      setShowAddModal(false);
      setDescription('');
      setAmount('');
      setQuantity('');
      setUnitPrice('');
      setCounterpartyName('');
      setTxError(null);
      showToast(
        txType === 'income'
          ? `Ingreso guardado (${fmtMoney(parsedAmount)}).`
          : `Egreso guardado (${fmtMoney(parsedAmount)}).`
      );
      onRefresh();
    } catch (err) {
      console.error('[FINANCE TX SAVE ERROR]', err);
      setTxError(formatSaveError(err, 'No se pudo guardar el movimiento financiero. Intenta de nuevo.'));
    } finally {
      setIsSavingTx(false);
    }
  };

  const fmtMoney = (v: number) => `${activeCurrency} ${Math.round(v).toLocaleString('es-CO')}`;

  return (
    <div className="space-y-5">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-[30px] font-bold text-[#173B33] tracking-tight leading-tight">
            Finanzas y rentabilidad
          </h1>
          <p className="text-[13px] sm:text-sm text-[#6B7A74] mt-1 font-medium">
            Economía unitaria · Costo real por litro de leche, costo por kilo de carne y punto de equilibrio
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={async () => {
              const { ExcelService } = await import('../../services/excelService');
              await ExcelService.exportFinancialRecordsToExcel(financials, activeCurrency);
            }}
            className="inline-flex items-center gap-1.5 h-10 px-3 text-xs font-semibold rounded-[12px] bg-[#FFFDF9] hover:bg-[#FAF6EF] border border-[#E8E0D0] text-[#173B33]"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-[#2F5D3A]" />
            <span>Excel</span>
          </button>
          <button
            type="button"
            onClick={async () => {
              const { exportTableToPdf } = await import('../../services/reportExportService');
              exportTableToPdf({
                title: 'Libro Diario y Economía Unitaria',
                farmName: currentFarm?.name || 'Consolidado de Fincas',
                kpis: [
                  { label: 'Flujo Efectivo', value: fmtMoney(economics.netCashFlow) },
                  { label: 'Costo / L Comerc.', value: `${fmtMoney(economics.costPerLiterMilk)}/L` },
                  { label: 'Costo / Kg Carne', value: `${fmtMoney(economics.costPerKgGain)}/kg` },
                ],
                columns: ['Fecha', 'Tipo', 'Categoría', 'Descripción', `Monto (${activeCurrency})`],
                rows: financials.map(f => [
                  f.date,
                  f.type === 'income' ? 'Ingreso' : 'Egreso',
                  f.category,
                  f.description,
                  f.amount,
                ]),
              });
            }}
            className="inline-flex items-center gap-1.5 h-10 px-3 text-xs font-semibold rounded-[12px] bg-[#FFFDF9] hover:bg-[#FAF6EF] border border-[#E8E0D0] text-[#173B33]"
          >
            <FileText className="w-3.5 h-3.5 text-[#C8602F]" />
            <span>PDF</span>
          </button>
          <button
            onClick={() => {
              setTxError(null);
              setDate(new Date().toISOString().split('T')[0]);
              setShowAddModal(true);
            }}
            className="inline-flex items-center justify-center h-10 px-4 text-[13px] font-semibold rounded-[12px] bg-[#C8602F] hover:bg-[#B15226] text-[#FFFDF9] transition-colors shadow-2xs whitespace-nowrap"
          >
            <Plus className="w-4 h-4 mr-1.5" strokeWidth={2} />
            Registrar movimiento
          </button>
        </div>
      </div>

      {/* Sub-Tabs Navigation */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'overview' as const, label: 'Resumen y Libro Diario', icon: PieIcon },
          { id: 'ar_ap' as const, label: `CxC / CxP (${(activeFarm?.receivablesPayables || []).filter(a => a.status !== 'paid').length}) y Presupuestos`, icon: Receipt },
          { id: 'credits_assets' as const, label: 'Créditos, Activos y Liquidaciones', icon: Landmark },
        ].map(t => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setFinTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[11px] text-xs font-bold border transition-colors ${
                finTab === t.id
                  ? 'bg-[#0F3D36] text-[#FFFDF9] border-[#0F3D36]'
                  : 'bg-[#FFFDF9] text-[#173B33] border-[#E8E0D0] hover:bg-[#FAF6EF]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {proError && (
        <div className="p-3 rounded-[12px] bg-[#FBE4DF] border border-[#F2C0B6] text-xs font-semibold text-[#9B3321] flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{proError}</span>
        </div>
      )}

      {proFeedback && (
        <div className="p-3 rounded-[12px] bg-[#EEF4E3] border border-[#C5D9A3] text-xs font-semibold text-[#2F5D3A] flex items-center gap-2">
          <Check className="w-4 h-4" />
          <span>{proFeedback}</span>
        </div>
      )}

      {finTab === 'overview' && (
      <>
      {/* KPI Unit Economics Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        
        {/* Cost per Liter */}
        <div className="bg-[#FFFDF9] rounded-[18px] border border-[#E8E0D0] p-4 shadow-[0_2px_8px_rgba(0,0,0,0.05)]">
          <div className="flex items-center justify-between text-[#6B7A74] mb-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-[0.07em]">Costo por litro comerc.</span>
            <Milk className="w-4 h-4 text-[#486859]" strokeWidth={1.6} />
          </div>
          <div className="text-2xl font-bold text-[#173B33] tracking-tight tabular-nums">
            {fmtMoney(economics.costPerLiterMilk)} <span className="text-xs font-semibold text-[#6B7A74]">/L</span>
          </div>
          <div className="mt-2.5 text-xs flex items-center justify-between text-gray-600 pt-2.5 border-t border-gray-100 tabular-nums">
            <span>{economics.marketableMilkLiters.toLocaleString('es-CO')} L comerc.</span>
            <span className={`font-bold ${economics.grossMarginPerLiterMilk >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
              {economics.grossMarginPerLiterMilk >= 0
                ? `+${fmtMoney(economics.grossMarginPerLiterMilk)}/L`
                : `-${fmtMoney(Math.abs(economics.grossMarginPerLiterMilk))}/L`}
            </span>
          </div>
        </div>

        {/* Cost per Kg Beef Gain */}
        <div className="bg-white rounded-2xl border border-gray-200 p-4 shadow-xs">
          <div className="flex items-center justify-between text-gray-500 mb-1.5">
            <span className="text-xs font-semibold uppercase tracking-wider">Costo por Kg Carne</span>
            <Scale className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl font-extrabold text-gray-900 tracking-tight tabular-nums">
            {fmtMoney(economics.costPerKgGain)} <span className="text-xs font-semibold text-gray-500">/kg</span>
          </div>
          <div className="mt-2.5 text-xs flex items-center justify-between text-gray-600 pt-2.5 border-t border-gray-100 tabular-nums">
            <span>{economics.totalBeefProducedKg} kg ganados</span>
            <span className={`font-bold ${economics.grossMarginPerKgBeef >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
              {economics.grossMarginPerKgBeef >= 0
                ? `+${fmtMoney(economics.grossMarginPerKgBeef)}/kg`
                : `-${fmtMoney(Math.abs(economics.grossMarginPerKgBeef))}/kg`}
            </span>
          </div>
        </div>

        {/* Net Cash Flow vs Devengado */}
        <div className="bg-white rounded-2xl border border-gray-200 p-4 shadow-xs">
          <div className="flex items-center justify-between text-gray-500 mb-1.5">
            <span className="text-xs font-semibold uppercase tracking-wider">Flujo de Caja Efectivo</span>
            <TrendingUp className={`w-4 h-4 ${economics.netCashFlow >= 0 ? 'text-emerald-600' : 'text-rose-600'}`} />
          </div>
          <div className={`text-2xl font-extrabold tracking-tight tabular-nums ${economics.netCashFlow >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
            {economics.netCashFlow >= 0 ? fmtMoney(economics.netCashFlow) : `-${fmtMoney(Math.abs(economics.netCashFlow))}`}
          </div>
          <div className="mt-2.5 text-xs flex items-center justify-between text-gray-600 pt-2.5 border-t border-gray-100 tabular-nums">
            <span>Devengado: {fmtMoney(economics.netProfit)}</span>
            <span className={`font-bold ${economics.profitMarginPercent >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
              {economics.profitMarginPercent}%
            </span>
          </div>
        </div>

        {/* Break-even Point */}
        <div className="bg-white rounded-2xl border border-gray-200 p-4 shadow-xs">
          <div className="flex items-center justify-between text-gray-500 mb-1.5">
            <span className="text-xs font-semibold uppercase tracking-wider">Punto de Equilibrio</span>
            <PieIcon className="w-4 h-4 text-ranch-600" />
          </div>
          <div className="text-2xl font-extrabold text-gray-900 tracking-tight tabular-nums">
            {economics.breakEvenMilkLitersMonthly.toLocaleString('es-CO')} <span className="text-xs font-semibold text-gray-500">L/mes</span>
          </div>
          <div className="mt-2.5 text-xs text-gray-500 pt-2.5 border-t border-gray-100">
            Ingresos efectivo: {fmtMoney(economics.cashFlowIn)}
          </div>
        </div>

      </div>

      {/* Advanced Unit Economics & Cost Allocation Rules (TASK-033, TASK-042, TASK-052, TASK-100) */}
      <div className="bg-[#FFFDF9] p-4 sm:p-5 rounded-2xl border border-[#E8E0D0] space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[#173B33]">Economía Avanzada & Reglas de Costo</h2>
            <p className="text-[11px] text-[#6B7A74]">
              Reparto actual leche: Alimento {costRules.feedMilkPct}% · Nómina {costRules.laborMilkPct}% · Sanidad {costRules.vetMilkPct}% · Praderas {costRules.pastureMilkPct}%
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowCostRules(v => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[9px] bg-[#FAF6EF] border border-[#E8E0D0] font-bold text-[#173B33]"
          >
            <Sliders className="w-3.5 h-3.5 text-[#C8602F]" />
            <span>{showCostRules ? 'Ocultar reglas' : 'Reglas de Asignación'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="p-3 rounded-[12px] bg-[#FAF6EF] border border-[#E8E0D0]">
            <span className="text-[10px] font-bold uppercase text-[#6B7A74] block">Costo por preñez</span>
            <span className="font-bold text-base text-[#173B33] tabular-nums">
              {advancedKpis.costPerPregnancy !== null ? fmtMoney(advancedKpis.costPerPregnancy) : 'N/D'}
            </span>
          </div>
          <div className="p-3 rounded-[12px] bg-[#FAF6EF] border border-[#E8E0D0]">
            <span className="text-[10px] font-bold uppercase text-[#6B7A74] block">Productividad carne/ha/año</span>
            <span className="font-bold text-base text-[#173B33] tabular-nums">
              {advancedKpis.beefKgPerHaYear !== null ? `${advancedKpis.beefKgPerHaYear} kg/ha` : 'N/D'}
            </span>
          </div>
          <div className="p-3 rounded-[12px] bg-[#FAF6EF] border border-[#E8E0D0]">
            <span className="text-[10px] font-bold uppercase text-[#6B7A74] block">Top rentabilidad por vaca</span>
            <span className="font-bold text-sm text-[#2F5D3A] tabular-nums">
              {advancedKpis.topCowProfitability[0]
                ? `${advancedKpis.topCowProfitability[0].earTagCode}: ${fmtMoney(advancedKpis.topCowProfitability[0].estMargin)}`
                : 'Sin ordeños/ventas'}
            </span>
          </div>
        </div>

        {showCostRules && (
          <form onSubmit={handleSaveCostRules} className="p-3 rounded-[12px] bg-[#FAF6EF] border border-[#E8E0D0] space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {[
                { key: 'feedMilkPct' as const, label: '% Alimento a Leche' },
                { key: 'laborMilkPct' as const, label: '% Nómina a Leche' },
                { key: 'vetMilkPct' as const, label: '% Sanidad a Leche' },
                { key: 'pastureMilkPct' as const, label: '% Praderas a Leche' },
                { key: 'otherMilkPct' as const, label: '% Otros a Leche' },
              ].map(field => (
                <div key={field.key}>
                  <label className="block text-[10px] font-semibold mb-1">{field.label}</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={costRules[field.key]}
                    onChange={e =>
                      setCostRules(prev => ({
                        ...prev,
                        [field.key]: Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                      }))
                    }
                    className="w-full px-2 py-1.5 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[8px] tabular-nums font-bold"
                  />
                </div>
              ))}
            </div>
            <div className="flex justify-end">
              <button type="submit" className="px-3.5 py-1.5 rounded-[9px] bg-[#0F3D36] text-[#FFFDF9] font-bold">
                Guardar reglas de reparto
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Chart Section */}
      <div className="bg-white p-5 rounded-2xl border border-gray-200 shadow-xs">
        <h2 className="text-sm font-bold text-gray-900 mb-4 flex items-center justify-between">
          <span>Comparativa de Ingresos vs Costos Operacionales</span>
          <span className="text-xs text-gray-400 font-normal">Valores en {activeCurrency}</span>
        </h2>
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 10, right: 30, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
              <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} />
              <YAxis tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} />
              <Tooltip 
                contentStyle={{ backgroundColor: '#ffffff', borderRadius: '12px', border: '1px solid #e2e8f0', fontSize: '12px' }}
                formatter={(value: any) => [fmtMoney(Number(value)), '']}
              />
              <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '10px' }} />
              <Bar dataKey="Ingresos" fill="#10b981" radius={[6, 6, 0, 0]} />
              <Bar dataKey="Costos" fill="#ef4444" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Transactions Ledger Table */}
      <div className="bg-white rounded-2xl border border-gray-200 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-gray-100 bg-gray-50 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-gray-900">Libro Diario de Ingresos, Egresos y Caja</h2>
            <span className="text-xs text-gray-500 font-medium">{filteredLedger.length} movimientos</span>
          </div>
          {counterparties.length > 0 && (
            <select
              value={counterpartyFilter}
              onChange={(e) => setCounterpartyFilter(e.target.value)}
              className="px-3 py-1.5 bg-white border border-gray-200 rounded-xl text-xs font-medium"
            >
              <option value="all">Todos los proveedores / clientes</option>
              {counterparties.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-gray-50/80 border-b border-gray-200 font-semibold text-gray-500 uppercase">
              <tr>
                <th className="py-3 px-4">Fecha</th>
                <th className="py-3 px-4">Tipo / Caja</th>
                <th className="py-3 px-4">Categoría</th>
                <th className="py-3 px-4">Descripción / Contraparte</th>
                <th className="py-3 px-4 text-right">Monto ({activeCurrency})</th>
                <th className="py-3 px-4 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filteredLedger.map(rec => {
                const isAccrued = rec.accountingStatus === 'accrued' || rec.paymentMethod === 'credit';
                return (
                <tr key={rec.id} className="hover:bg-gray-50">
                  <td className="py-2.5 px-4 font-medium text-gray-700 whitespace-nowrap tabular-nums">{rec.date}</td>
                  <td className="py-2.5 px-4 whitespace-nowrap">
                    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      rec.type === 'income' ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                    }`}>
                      {rec.type === 'income' ? 'INGRESO' : 'EGRESO'}
                    </span>
                    <span className="block text-[10px] text-gray-500 mt-0.5">
                      {isAccrued ? 'Devengado / Crédito' : 'Efectivo caja'}
                    </span>
                  </td>
                  <td className="py-2.5 px-4 text-gray-600 whitespace-nowrap">
                    {CATEGORY_LABELS[rec.category] || rec.category.replace(/_/g, ' ')}
                  </td>
                  <td className="py-2.5 px-4 text-gray-800 font-medium max-w-sm">
                    <div className="truncate">{rec.description}</div>
                    {rec.counterpartyName && (
                      <div className="text-[10px] text-gray-500">{rec.counterpartyName}</div>
                    )}
                  </td>
                  <td className={`py-2.5 px-4 text-right font-extrabold whitespace-nowrap tabular-nums ${
                    rec.type === 'income' ? 'text-emerald-600' : 'text-rose-600'
                  }`}>
                    {rec.type === 'income' ? '+' : '-'}{fmtMoney(rec.amount)}
                  </td>
                  <td className="py-2.5 px-4 text-right whitespace-nowrap">
                    {confirmVoidId === rec.id ? (
                      <span className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          disabled={voidingId === rec.id}
                          onClick={async () => {
                            setVoidingId(rec.id);
                            try {
                              await softDeleteEntityWithOutbox(db.financialRecords, 'finance', rec);
                              setConfirmVoidId(null);
                              showToast('Movimiento anulado correctamente.');
                              onRefresh();
                            } catch (err) {
                              showToast(formatSaveError(err, 'No se pudo anular el movimiento.'), 'error');
                            } finally {
                              setVoidingId(null);
                            }
                          }}
                          className="px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold"
                        >
                          Sí
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmVoidId(null)}
                          className="px-2 py-0.5 rounded bg-gray-100 text-gray-700 text-[10px] font-semibold"
                        >
                          No
                        </button>
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmVoidId(rec.id)}
                        aria-label="Anular movimiento"
                        title="Anular registro"
                        className="p-1.5 rounded-lg text-gray-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      </>
      )}

      {/* Sub-tab 2: CxC / CxP & Budgets */}
      {finTab === 'ar_ap' && (
        <div className="space-y-4 text-xs">
          <div className="bg-[#FFFDF9] border border-[#E8E0D0] rounded-[18px] p-4 space-y-3">
            <h3 className="font-display text-sm font-bold text-[#173B33]">
              Cuentas por Cobrar y por Pagar ({activeCurrency})
            </h3>
            <form onSubmit={handleAddArAp} className="grid grid-cols-1 sm:grid-cols-6 gap-2.5">
              <select
                value={arKind}
                onChange={e => setArKind(e.target.value as typeof arKind)}
                className="px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px]"
              >
                <option value="receivable">Por Cobrar (Cliente)</option>
                <option value="payable">Por Pagar (Proveedor)</option>
              </select>
              <input
                type="text"
                value={arParty}
                onChange={e => setArParty(e.target.value)}
                placeholder="Cliente / Proveedor *"
                className="px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px]"
                required
              />
              <input
                type="text"
                value={arConcept}
                onChange={e => setArConcept(e.target.value)}
                placeholder="Concepto / Factura"
                className="px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px]"
              />
              <input
                type="number"
                value={arAmount}
                onChange={e => setArAmount(e.target.value)}
                placeholder={`Valor (${activeCurrency}) *`}
                className="px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px] tabular-nums"
                required
              />
              <input
                type="date"
                value={arDueDate}
                onChange={e => setArDueDate(e.target.value)}
                className="px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px]"
              />
              <button
                type="submit"
                className="px-3 py-2 rounded-[10px] bg-[#C8602F] text-[#FFFDF9] font-bold"
              >
                Registrar cuenta
              </button>
            </form>

            <div className="space-y-2 pt-2">
              {(activeFarm?.receivablesPayables || []).length === 0 ? (
                <p className="text-[#6B7A74] italic">No hay cuentas por cobrar o pagar abiertas.</p>
              ) : (
                (activeFarm?.receivablesPayables || []).map(acc => {
                  const paid = acc.payments.reduce((s, p) => s + p.amount, 0);
                  const balance = Math.max(0, acc.totalAmount - paid);
                  return (
                    <div
                      key={acc.id}
                      className="p-3 rounded-[12px] bg-[#FAF6EF] border border-[#E8E0D0] flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className={`px-2 py-0.5 rounded font-bold text-[10px] ${acc.kind === 'receivable' ? 'bg-[#EEF4E3] text-[#2F5D3A]' : 'bg-[#FBE4DF] text-[#9B3321]'}`}>
                            {acc.kind === 'receivable' ? 'CxC' : 'CxP'}
                          </span>
                          <span className="font-bold text-[#173B33]">{acc.counterparty}</span>
                          <span className="text-[#6B7A74]">· {acc.concept}</span>
                        </div>
                        <span className="text-[11px] text-[#6B7A74] tabular-nums">
                          Total: {fmtMoney(acc.totalAmount)} · Abonado: {fmtMoney(paid)} · Saldo: <strong>{fmtMoney(balance)}</strong> · Vence: {acc.dueDate}
                        </span>
                      </div>

                      {acc.status !== 'paid' ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            value={paymentDraftById[acc.id] || ''}
                            onChange={e =>
                              setPaymentDraftById(prev => ({ ...prev, [acc.id]: e.target.value }))
                            }
                            placeholder="Valor abono"
                            className="w-28 px-2 py-1.5 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[8px] tabular-nums"
                          />
                          <button
                            type="button"
                            onClick={() => handleRegisterPayment(acc.id)}
                            className="px-2.5 py-1.5 rounded-[8px] bg-[#0F3D36] text-[#FFFDF9] font-bold"
                          >
                            Abonar
                          </button>
                        </div>
                      ) : (
                        <span className="px-2.5 py-1 rounded-full bg-[#EEF4E3] text-[#2F5D3A] font-bold">
                          Pagada
                        </span>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Monthly Budgets */}
          <div className="bg-[#FFFDF9] border border-[#E8E0D0] rounded-[18px] p-4 space-y-3">
            <h3 className="font-display text-sm font-bold text-[#173B33]">
              Presupuestos Mensuales vs Ejecución Real
            </h3>
            <form onSubmit={handleAddBudget} className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
              <input
                type="month"
                value={budgetMonth}
                onChange={e => setBudgetMonth(e.target.value)}
                className="px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px]"
              />
              <select
                value={budgetCategory}
                onChange={e => setBudgetCategory(e.target.value as TransactionCategory)}
                className="px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px]"
              >
                {Object.entries(CATEGORY_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
              <input
                type="number"
                value={budgetAmount}
                onChange={e => setBudgetAmount(e.target.value)}
                placeholder={`Tope (${activeCurrency})`}
                className="px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px] tabular-nums"
                required
              />
              <button type="submit" className="px-3 py-2 rounded-[10px] bg-[#0F3D36] text-[#FFFDF9] font-bold">
                Fijar presupuesto
              </button>
            </form>
            {(activeFarm?.budgets || []).length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-2">
                {(activeFarm?.budgets || []).map(b => {
                  const spent = financials
                    .filter(f => f.type === 'expense' && f.category === b.category && f.date.startsWith(b.month))
                    .reduce((s, f) => s + f.amount, 0);
                  const pct = b.budgetedAmount > 0 ? Math.round((spent / b.budgetedAmount) * 100) : 0;
                  return (
                    <div key={b.id} className="p-3 rounded-[12px] bg-[#FAF6EF] border border-[#E8E0D0] space-y-1">
                      <div className="flex justify-between font-bold text-[#173B33]">
                        <span>{CATEGORY_LABELS[b.category]} ({b.month})</span>
                        <span className={pct > 100 ? 'text-[#9B3321]' : 'text-[#2F5D3A]'}>{pct}%</span>
                      </div>
                      <div className="text-[11px] text-[#6B7A74] tabular-nums">
                        Ejecutado: {fmtMoney(spent)} / Presupuestado: {fmtMoney(b.budgetedAmount)}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Sub-tab 3: Loans, Assets, Milk Settlements & Carcass Yield */}
      {finTab === 'credits_assets' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
          {/* Milk Settlements */}
          <div className="bg-[#FFFDF9] border border-[#E8E0D0] rounded-[18px] p-4 space-y-3">
            <h3 className="font-display text-sm font-bold text-[#173B33] flex items-center gap-1.5">
              <Milk className="w-4 h-4 text-[#2F5D3A]" />
              <span>Liquidaciones de Leche (Bonos / Penalización RCS)</span>
            </h3>
            <form onSubmit={handleAddMilkSettlement} className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              <input type="text" value={settleBuyer} onChange={e => setSettleBuyer(e.target.value)} placeholder="Comprador" className="px-2 py-1.5 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[8px]" />
              <input type="number" value={settleLiters} onChange={e => setSettleLiters(e.target.value)} placeholder="Litros" className="px-2 py-1.5 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[8px] tabular-nums" />
              <input type="number" value={settleBasePrice} onChange={e => setSettleBasePrice(e.target.value)} placeholder="Base/L" className="px-2 py-1.5 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[8px] tabular-nums" />
              <input type="number" value={settleFatBonus} onChange={e => setSettleFatBonus(e.target.value)} placeholder="Bono grasa" className="px-2 py-1.5 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[8px] tabular-nums" />
              <input type="number" value={settleProtBonus} onChange={e => setSettleProtBonus(e.target.value)} placeholder="Bono prot." className="px-2 py-1.5 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[8px] tabular-nums" />
              <div className="flex gap-1">
                <input type="number" value={settleHygieneBonus} onChange={e => setSettleHygieneBonus(e.target.value)} placeholder="Hig." className="w-1/2 px-1.5 py-1.5 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[8px] tabular-nums" />
                <input type="number" value={settleRcsPenalty} onChange={e => setSettleRcsPenalty(e.target.value)} placeholder="-RCS" className="w-1/2 px-1.5 py-1.5 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[8px] tabular-nums" />
              </div>
              <button type="submit" className="col-span-2 sm:col-span-3 py-2 rounded-[9px] bg-[#0F3D36] text-[#FFFDF9] font-bold">
                Liquidar y guardar
              </button>
            </form>
            {(activeFarm?.milkSettlements || []).map(s => (
              <div key={s.id} className="p-2.5 rounded-[10px] bg-[#FAF6EF] border border-[#E8E0D0] flex justify-between">
                <span><strong>{s.buyerName}</strong> · {s.liters} L ({s.date})</span>
                <span className="font-bold text-[#2F5D3A] tabular-nums">{fmtMoney(s.totalNetAmount)} ({fmtMoney(s.netPricePerLiter)}/L)</span>
              </div>
            ))}
          </div>

          {/* Loans */}
          <div className="bg-[#FFFDF9] border border-[#E8E0D0] rounded-[18px] p-4 space-y-3">
            <h3 className="font-display text-sm font-bold text-[#173B33] flex items-center gap-1.5">
              <Landmark className="w-4 h-4 text-[#C8602F]" />
              <span>Créditos y Amortización</span>
            </h3>
            <form onSubmit={handleAddLoan} className="grid grid-cols-2 gap-2">
              <input type="text" value={loanLender} onChange={e => setLoanLender(e.target.value)} placeholder="Entidad (Banco Agrario...)" className="px-2 py-1.5 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[8px]" required />
              <input type="text" value={loanPurpose} onChange={e => setLoanPurpose(e.target.value)} placeholder="Destino" className="px-2 py-1.5 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[8px]" />
              <input type="number" value={loanPrincipal} onChange={e => setLoanPrincipal(e.target.value)} placeholder="Capital" className="px-2 py-1.5 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[8px] tabular-nums" />
              <div className="flex gap-1">
                <input type="number" step="0.5" value={loanRate} onChange={e => setLoanRate(e.target.value)} placeholder="% EA" className="w-1/2 px-2 py-1.5 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[8px] tabular-nums" />
                <input type="number" value={loanTerm} onChange={e => setLoanTerm(e.target.value)} placeholder="Meses" className="w-1/2 px-2 py-1.5 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[8px] tabular-nums" />
              </div>
              <button type="submit" className="col-span-2 py-2 rounded-[9px] bg-[#C8602F] text-[#FFFDF9] font-bold">
                Agregar crédito
              </button>
            </form>
            {(activeFarm?.loans || []).map(l => {
              const am = FinancialEngine.calculateLoanAmortization(l.principal, l.annualRatePct, l.termMonths);
              return (
                <div key={l.id} className="p-2.5 rounded-[10px] bg-[#FAF6EF] border border-[#E8E0D0] flex justify-between">
                  <span><strong>{l.lender}</strong> · {l.termMonths}m ({l.annualRatePct}%)</span>
                  <span className="font-bold text-[#173B33] tabular-nums">Cuota: {fmtMoney(am.monthlyPayment)}/mes</span>
                </div>
              );
            })}
          </div>

          {/* Assets & Depreciation */}
          <div className="bg-[#FFFDF9] border border-[#E8E0D0] rounded-[18px] p-4 space-y-3">
            <h3 className="font-display text-sm font-bold text-[#173B33] flex items-center gap-1.5">
              <Wrench className="w-4 h-4 text-[#0F3D36]" />
              <span>Activos, Maquinaria y Depreciación</span>
            </h3>
            <form onSubmit={handleAddAsset} className="grid grid-cols-2 gap-2">
              <input type="text" value={assetName} onChange={e => setAssetName(e.target.value)} placeholder="Equipo / Tractor / Tanque frío" className="px-2 py-1.5 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[8px]" required />
              <select value={assetCategory} onChange={e => setAssetCategory(e.target.value as FarmAsset['category'])} className="px-2 py-1.5 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[8px]">
                <option value="milking_equipment">Equipo ordeño / tanque</option>
                <option value="machinery">Maquinaria agrícola</option>
                <option value="infrastructure">Infraestructura / establo</option>
                <option value="vehicle">Vehículo</option>
              </select>
              <input type="number" value={assetCost} onChange={e => setAssetCost(e.target.value)} placeholder="Costo adquisición" className="px-2 py-1.5 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[8px] tabular-nums" />
              <div className="flex gap-1">
                <input type="number" value={assetLife} onChange={e => setAssetLife(e.target.value)} placeholder="Vida (años)" className="w-1/2 px-2 py-1.5 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[8px] tabular-nums" />
                <input type="number" value={assetSalvage} onChange={e => setAssetSalvage(e.target.value)} placeholder="Salvamento" className="w-1/2 px-2 py-1.5 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[8px] tabular-nums" />
              </div>
              <button type="submit" className="col-span-2 py-2 rounded-[9px] bg-[#0F3D36] text-[#FFFDF9] font-bold">
                Registrar activo
              </button>
            </form>
            {(activeFarm?.assets || []).map(ast => {
              const dep = FinancialEngine.calculateAssetDepreciation(ast);
              return (
                <div key={ast.id} className="p-2.5 rounded-[10px] bg-[#FAF6EF] border border-[#E8E0D0] flex justify-between">
                  <span><strong>{ast.name}</strong> ({ast.usefulLifeYears} años)</span>
                  <span className="font-bold text-[#173B33] tabular-nums">Dep: {fmtMoney(dep.annualDepreciation)}/año</span>
                </div>
              );
            })}
          </div>

          {/* Carcass Yield */}
          <div className="bg-[#FFFDF9] border border-[#E8E0D0] rounded-[18px] p-4 space-y-3">
            <h3 className="font-display text-sm font-bold text-[#173B33] flex items-center gap-1.5">
              <Scale className="w-4 h-4 text-[#C8602F]" />
              <span>Faena y Rendimiento en Canal</span>
            </h3>
            <form onSubmit={handleAddCarcass} className="grid grid-cols-3 gap-2">
              <input type="text" value={carcassTag} onChange={e => setCarcassTag(e.target.value)} placeholder="Chapeta *" className="px-2 py-1.5 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[8px]" required />
              <input type="number" value={carcassLive} onChange={e => setCarcassLive(e.target.value)} placeholder="Peso vivo kg" className="px-2 py-1.5 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[8px] tabular-nums" />
              <input type="number" value={carcassWeight} onChange={e => setCarcassWeight(e.target.value)} placeholder="Canal caliente kg" className="px-2 py-1.5 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[8px] tabular-nums" />
              <button type="submit" className="col-span-3 py-2 rounded-[9px] bg-[#C8602F] text-[#FFFDF9] font-bold">
                Registrar beneficio y % canal
              </button>
            </form>
            {(activeFarm?.carcassRecords || []).map(cr => (
              <div key={cr.id} className="p-2.5 rounded-[10px] bg-[#FAF6EF] border border-[#E8E0D0] flex justify-between">
                <span><strong>{cr.earTagCode}</strong> ({cr.liveWeightKg} kg → {cr.carcassWeightKg} kg)</span>
                <span className="font-bold text-[#2F5D3A] tabular-nums">{cr.yieldPct}% canal</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Modal Add Transaction */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full shadow-xl border border-gray-100 p-6 space-y-4">
            <h2 className="text-base font-bold text-gray-900 flex items-center space-x-2">
              <DollarSign className="w-5 h-5 text-ranch-600" />
              <span>Registrar Movimiento Contable ({activeCurrency})</span>
            </h2>

            <form onSubmit={handleSaveTransaction} className="space-y-3 text-xs">
              {txError && (
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-semibold">
                  {txError}
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Tipo</label>
                  <select
                    value={txType}
                    onChange={e => {
                      const next = e.target.value as 'income' | 'expense';
                      setTxType(next);
                      setTxCategory(next === 'income' ? 'milk_sale' : 'feed_supplement');
                    }}
                    className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl font-medium focus:ring-2 focus:ring-ranch-500"
                  >
                    <option value="income">Ingreso (+)</option>
                    <option value="expense">Egreso (-)</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-gray-700 mb-1">Categoría</label>
                  <select
                    value={txCategory}
                    onChange={e => setTxCategory(e.target.value as TransactionCategory)}
                    className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl font-medium focus:ring-2 focus:ring-ranch-500"
                  >
                    {txType === 'income' ? (
                      <>
                        <option value="milk_sale">Venta de leche</option>
                        <option value="animal_sale">Venta de ganado en pie</option>
                        <option value="breeding_service">Servicio reproductivo</option>
                        <option value="genetics_sale">Venta genética / semen / embriones</option>
                        <option value="manure_sale">Venta de abono / estiércol</option>
                        <option value="other">Otros ingresos</option>
                      </>
                    ) : (
                      <>
                        <option value="labor_payroll">Nómina fija</option>
                        <option value="payroll_parafiscales">Parafiscales y seguridad social</option>
                        <option value="extra_labor">Obreros extras / jornales</option>
                        <option value="feed_supplement">Concentrado</option>
                        <option value="mineral_salt">Sal mineralizada</option>
                        <option value="supplements">Suplementos</option>
                        <option value="veterinary_medicine">Medicamentos</option>
                        <option value="veterinary_fees">Honorarios veterinarios</option>
                        <option value="reproduction_supplies">Pajillas / reproducción</option>
                        <option value="pasture_fertilizer">Fertilizantes y abonos</option>
                        <option value="pest_weed_control">Control de plagas y malezas</option>
                        <option value="equipment_maintenance">Mantenimiento equipos y maquinaria</option>
                        <option value="electricity">Energía eléctrica</option>
                        <option value="equipment_fuel">Combustibles</option>
                        <option value="transport">Transporte</option>
                        <option value="rent_lease">Arrendamientos</option>
                        <option value="taxes">Impuestos</option>
                        <option value="other">Otros gastos</option>
                      </>
                    )}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Descripción *</label>
                  <input
                    type="text"
                    required
                    value={description}
                    onChange={e => setDescription(e.target.value)}
                    placeholder="ej. Bultos concentrado lechería / quincena ordeñador"
                    className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl focus:ring-2 focus:ring-ranch-500"
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Proveedor / Cliente</label>
                  <input
                    type="text"
                    value={counterpartyName}
                    onChange={e => setCounterpartyName(e.target.value)}
                    placeholder="ej. Alquería / Colanta / Agroveterinaria Ubaté"
                    className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Cantidad</label>
                  <input
                    type="number"
                    step="0.1"
                    value={quantity}
                    onChange={e => handleQtyOrPriceChange(e.target.value, unitPrice)}
                    placeholder="Opcional"
                    className="w-full px-2.5 py-2 bg-gray-50 border border-gray-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Valor unitario</label>
                  <input
                    type="number"
                    step="1"
                    value={unitPrice}
                    onChange={e => handleQtyOrPriceChange(quantity, e.target.value)}
                    placeholder="Opcional"
                    className="w-full px-2.5 py-2 bg-gray-50 border border-gray-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Total ({activeCurrency}) *</label>
                  <input
                    type="number"
                    step="1"
                    min="1"
                    required
                    value={amount}
                    onChange={e => setAmount(e.target.value)}
                    className="w-full px-2.5 py-2 bg-gray-50 border border-gray-200 rounded-xl font-bold text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Fecha</label>
                  <input
                    type="date"
                    value={date}
                    onChange={e => setDate(e.target.value)}
                    className="w-full px-2.5 py-2 bg-gray-50 border border-gray-200 rounded-xl font-medium"
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Medio de pago</label>
                  <select
                    value={paymentMethod}
                    onChange={e => setPaymentMethod(e.target.value as any)}
                    className="w-full px-2.5 py-2 bg-gray-50 border border-gray-200 rounded-xl"
                  >
                    <option value="transfer">Transferencia / Nequi</option>
                    <option value="cash">Efectivo</option>
                    <option value="credit">A crédito</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Estado caja</label>
                  <select
                    value={paymentMethod === 'credit' ? 'accrued' : accountingStatus}
                    onChange={e => setAccountingStatus(e.target.value as 'paid' | 'accrued')}
                    className="w-full px-2.5 py-2 bg-gray-50 border border-gray-200 rounded-xl"
                  >
                    <option value="paid">Efectivo pagado</option>
                    <option value="accrued">Devengado / pendiente</option>
                  </select>
                </div>
              </div>

              <div className="pt-3 border-t border-gray-100 flex items-center justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 font-semibold text-gray-600 hover:bg-gray-100 rounded-xl transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSavingTx}
                  className="px-5 py-2 font-bold bg-ranch-600 hover:bg-ranch-700 text-white rounded-xl shadow-xs transition-colors disabled:opacity-60"
                >
                  {isSavingTx ? 'Guardando...' : 'Guardar Movimiento'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

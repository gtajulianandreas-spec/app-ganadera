import React, { useMemo } from 'react';
import { 
  Briefcase, 
  TrendingUp, 
  DollarSign, 
  PieChart, 
  ShieldCheck, 
  Building2, 
  Award,
  ArrowUpRight,
  Landmark,
  Scale
} from 'lucide-react';
import type { Animal, Farm } from '../../types/animal';
import type { FinancialRecord } from '../../types/finance';
import type { MilkingRecord, WeightRecord } from '../../types/production';

interface InvestorPortfolioViewProps {
  farms: Farm[];
  animals: Animal[];
  financials: FinancialRecord[];
  milkings: MilkingRecord[];
  weights: WeightRecord[];
  selectedFarmId: string;
}

export const InvestorPortfolioView: React.FC<InvestorPortfolioViewProps> = ({
  farms,
  animals,
  financials,
  milkings,
  weights,
  selectedFarmId
}) => {
  const isGlobal = selectedFarmId === 'all';
  const activeFarm = farms.find(f => f.id === selectedFarmId);

  // Filter entities
  const filteredAnimals = useMemo(() => {
    if (isGlobal) return animals;
    return animals.filter(a => a.farmId === selectedFarmId);
  }, [isGlobal, animals, selectedFarmId]);

  const filteredFinancials = useMemo(() => {
    if (isGlobal) return financials;
    return financials.filter(f => f.farmId === selectedFarmId);
  }, [isGlobal, financials, selectedFarmId]);

  // Asset Valuation Model
  // In cattle markets:
  // - Adult Dairy Cow in production: ~$1,200 - $1,500 USD
  // - Adult Bull: ~$2,200 USD
  // - Juvenile/Beef steer: currentWeightKg * $2.20/kg (or $800 default)
  // - Weaned Calf: ~$450 USD
  // - Baby Calf: ~$300 USD
  const assetValuation = useMemo(() => {
    let totalValue = 0;
    let adultCowsValue = 0;
    let bullsValue = 0;
    let juvenilesValue = 0;
    let weanedValue = 0;
    let calvesValue = 0;

    let countCows = 0;
    let countBulls = 0;
    let countJuveniles = 0;
    let countWeaned = 0;
    let countCalves = 0;

    for (const a of filteredAnimals) {
      if (a.status !== 'active') continue;

      let animalVal = 0;
      if (a.currentStage === 'adult') {
        if (a.gender === 'female') {
          animalVal = 1350;
          adultCowsValue += animalVal;
          countCows++;
        } else {
          animalVal = 2400;
          bullsValue += animalVal;
          countBulls++;
        }
      } else if (a.currentStage === 'juvenile') {
        const weight = a.currentWeightKg || 380;
        animalVal = weight * 2.15; // USD/kg en pie
        juvenilesValue += animalVal;
        countJuveniles++;
      } else if (a.currentStage === 'weaned') {
        const weight = a.currentWeightKg || 220;
        animalVal = weight * 2.30;
        weanedValue += animalVal;
        countWeaned++;
      } else {
        animalVal = 320;
        calvesValue += animalVal;
        countCalves++;
      }

      totalValue += animalVal;
    }

    return {
      totalValue,
      adultCowsValue,
      bullsValue,
      juvenilesValue,
      weanedValue,
      calvesValue,
      countCows,
      countBulls,
      countJuveniles,
      countWeaned,
      countCalves,
      totalHead: filteredAnimals.filter(a => a.status === 'active').length
    };
  }, [filteredAnimals]);

  // Financial KPIs
  const financialMetrics = useMemo(() => {
    let income = 0;
    let expense = 0;

    for (const f of filteredFinancials) {
      if (f.type === 'income') income += f.amount;
      else if (f.type === 'expense') expense += f.amount;
    }

    const netProfit = income - expense;
    const profitMargin = income > 0 ? (netProfit / income) * 100 : 0;

    // Total area
    const totalHectares = isGlobal 
      ? farms.reduce((acc, f) => acc + (f.areaHectares || 0), 0)
      : activeFarm?.areaHectares || 1;

    const profitPerHectare = totalHectares > 0 ? netProfit / totalHectares : 0;
    const assetValuePerHectare = totalHectares > 0 ? assetValuation.totalValue / totalHectares : 0;

    return {
      income,
      expense,
      netProfit,
      profitMargin,
      totalHectares,
      profitPerHectare,
      assetValuePerHectare
    };
  }, [filteredFinancials, isGlobal, farms, activeFarm, assetValuation]);

  const currencySymbol = isGlobal ? '$' : activeFarm?.currency || '$';

  return (
    <div className="space-y-6">
      
      {/* Top Investor Title & Scope */}
      <div className="bg-[#0F3D36] text-[#FFFDF9] rounded-2xl p-6 sm:p-8 border border-[#0B2F2A]">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2 max-w-xl">
            <div className="inline-flex items-center space-x-2 text-[#B5CEC3] text-xs font-medium">
              <Briefcase className="w-4 h-4" strokeWidth={1.5} />
              <span>Tablero ejecutivo de inversión y capital agropecuario</span>
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-medium tracking-tight text-[#FFFDF9]">
              {isGlobal ? 'Consolidado patrimonial de todas las fincas' : activeFarm?.name || 'Hacienda ganadera'}
            </h2>
            <p className="text-sm text-[#D4E3DC] leading-relaxed">
              Valoración en tiempo real del inventario semoviente, rentabilidad por hectárea,
              estructura de costos y capital biológico activo.
            </p>
          </div>

          <div className="bg-white/10 rounded-2xl p-5 border border-white/15 text-right min-w-[220px]">
            <div className="text-xs font-medium text-[#D4E3DC]">Valoración total del hato</div>
            <div className="font-display text-3xl sm:text-4xl font-medium text-[#FFFDF9] mt-1 tabular-nums">
              {currencySymbol}{assetValuation.totalValue.toLocaleString('en-US', { maximumFractionDigits: 0 })}
            </div>
            <div className="text-xs text-[#C5D9A3] font-medium mt-1 flex items-center justify-end tabular-nums">
              <TrendingUp className="w-3.5 h-3.5 mr-1" strokeWidth={1.5} />
              {assetValuation.totalHead} cabezas activas en inventario
            </div>
          </div>
        </div>
      </div>

      {/* KPI Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#FFFDF9] rounded-2xl p-5 border border-[#E8E0D0]">
          <div className="flex items-center justify-between text-[#6B7A74] text-xs font-medium mb-2">
            <span>Margen operativo</span>
            <TrendingUp className="w-4 h-4 text-[#6B7A74]" strokeWidth={1.5} />
          </div>
          <div className="font-display text-2xl font-medium text-[#173B33] tabular-nums">
            {financialMetrics.profitMargin.toFixed(1)}%
          </div>
          <p className="text-xs text-[#6B7A74] mt-1 tabular-nums">
            Utilidad neta: {currencySymbol}{financialMetrics.netProfit.toLocaleString('en-US', { maximumFractionDigits: 0 })}
          </p>
        </div>

        <div className="bg-[#FFFDF9] rounded-2xl p-5 border border-[#E8E0D0]">
          <div className="flex items-center justify-between text-[#6B7A74] text-xs font-medium mb-2">
            <span>Rentabilidad / ha</span>
            <Award className="w-4 h-4 text-[#6B7A74]" strokeWidth={1.5} />
          </div>
          <div className="font-display text-2xl font-medium text-[#173B33] tabular-nums">
            {currencySymbol}{financialMetrics.profitPerHectare.toFixed(1)} <span className="text-sm font-normal text-[#6B7A74]">/ ha</span>
          </div>
          <p className="text-xs text-[#6B7A74] mt-1 tabular-nums">
            Superficie productiva: {financialMetrics.totalHectares} hectáreas
          </p>
        </div>

        <div className="bg-[#FFFDF9] rounded-2xl p-5 border border-[#E8E0D0]">
          <div className="flex items-center justify-between text-[#6B7A74] text-xs font-medium mb-2">
            <span>Densidad de capital</span>
            <Landmark className="w-4 h-4 text-[#6B7A74]" strokeWidth={1.5} />
          </div>
          <div className="font-display text-2xl font-medium text-[#173B33] tabular-nums">
            {currencySymbol}{financialMetrics.assetValuePerHectare.toFixed(0)} <span className="text-sm font-normal text-[#6B7A74]">/ ha</span>
          </div>
          <p className="text-xs text-[#6B7A74] mt-1">
            Valor de ganado por hectárea
          </p>
        </div>

        <div className="bg-[#FFFDF9] rounded-2xl p-5 border border-[#E8E0D0]">
          <div className="flex items-center justify-between text-[#6B7A74] text-xs font-medium mb-2">
            <span>Ingresos totales</span>
            <DollarSign className="w-4 h-4 text-[#6B7A74]" strokeWidth={1.5} />
          </div>
          <div className="font-display text-2xl font-medium text-[#173B33] tabular-nums">
            {currencySymbol}{financialMetrics.income.toLocaleString('en-US', { maximumFractionDigits: 0 })}
          </div>
          <p className="text-xs text-[#6B7A74] mt-1 tabular-nums">
            Costos operativos: {currencySymbol}{financialMetrics.expense.toLocaleString('en-US', { maximumFractionDigits: 0 })}
          </p>
        </div>
      </div>

      {/* Capital Breakdown by Livestock Category */}
      <div className="bg-[#FFFDF9] rounded-2xl p-6 border border-[#E8E0D0]">
        <h3 className="text-base font-medium text-[#173B33] mb-4 flex items-center gap-2">
          <PieChart className="w-4 h-4 text-[#6B7A74]" strokeWidth={1.5} />
          <span>Composición del portafolio y distribución de capital biológico</span>
        </h3>

        <div className="space-y-4">
          {[
            { label: `Vacas adultas en producción (${assetValuation.countCows} cabezas)`, value: assetValuation.adultCowsValue, color: 'bg-[#0F3D36]' },
            { label: `Novillos de ceba y novillas (${assetValuation.countJuveniles} cabezas)`, value: assetValuation.juvenilesValue, color: 'bg-[#486859]' },
            { label: `Ganado en levante / desteto (${assetValuation.countWeaned} cabezas)`, value: assetValuation.weanedValue, color: 'bg-[#7A9486]' },
            { label: `Toros reproductores (${assetValuation.countBulls} cabezas)`, value: assetValuation.bullsValue, color: 'bg-[#A7B9AE]' },
            { label: `Terneros lactantes (${assetValuation.countCalves} cabezas)`, value: assetValuation.calvesValue, color: 'bg-[#CDD7D0]' },
          ].map(row => {
            const pct = assetValuation.totalValue > 0 ? (row.value / assetValuation.totalValue) * 100 : 0;
            return (
              <div key={row.label}>
                <div className="flex justify-between text-xs font-medium text-[#173B33] mb-1.5">
                  <span>{row.label}</span>
                  <span className="font-mono tabular-nums text-[#6B7A74]">
                    {currencySymbol}{row.value.toLocaleString('en-US', { maximumFractionDigits: 0 })} ({pct.toFixed(1)}%)
                  </span>
                </div>
                <div className="w-full bg-[#F1EADB] rounded-full h-2 overflow-hidden">
                  <div
                    className={`${row.color} h-2 rounded-full transition-[width] duration-300`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

    </div>
  );
};

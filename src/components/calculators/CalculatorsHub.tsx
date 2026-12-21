import React, { useMemo, useState, useEffect } from 'react';
import {
  Calculator,
  Calendar,
  Ruler,
  Sprout,
  GitBranch,
  ThermometerSun,
  DollarSign,
  Check,
} from 'lucide-react';
import type { Animal, Farm, Pasture } from '../../types/animal';
import type { WeightRecord } from '../../types/production';
import { db } from '../../db';
import { saveEntityWithOutbox } from '../../db/mutations';
import { ReproductionEngine } from '../../services/reproductionEngine';
import { calculateAforoMetrics, calculateHerdUgg } from '../../services/pastureEngine';
import {
  calculateDryMatterRequirement,
  calculateInbreedingEstimate,
  calculateTapeWeightKg,
  calculateThi,
} from '../../services/calculatorsEngine';
import { generateId } from '../../utils/id';
import { formatSaveError } from '../../utils/saveError';

interface CalculatorsHubProps {
  animals: Animal[];
  pastures: Pasture[];
  farm?: Farm;
  onRefresh: () => void;
}

export const CalculatorsHub: React.FC<CalculatorsHubProps> = ({
  animals,
  pastures,
  farm,
  onRefresh,
}) => {
  const todayStr = new Date().toISOString().split('T')[0];
  const currency = farm?.currency || 'COP';
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [isSavingTape, setIsSavingTape] = useState(false);

  // 1. Calving / Dry-off
  const [serviceDate, setServiceDate] = useState(todayStr);
  const [gestDays, setGestDays] = useState(String(farm?.gestationDaysDefault || 285));
  const calvingDates = useMemo(
    () =>
      ReproductionEngine.calculateDates(
        serviceDate,
        'bovine',
        undefined,
        Number(gestDays) || 285
      ),
    [serviceDate, gestDays]
  );

  // 2. Bovinometric Tape Weight
  const [tapeAnimalId, setTapeAnimalId] = useState(animals[0]?.id || '');
  const [heartGirthCm, setHeartGirthCm] = useState('180');
  const [bodyLengthCm, setBodyLengthCm] = useState('152');
  const tapeResult = useMemo(
    () =>
      calculateTapeWeightKg(
        Number(heartGirthCm) || 0,
        bodyLengthCm ? Number(bodyLengthCm) : undefined
      ),
    [heartGirthCm, bodyLengthCm]
  );

  const handleSaveTapeWeightToAnimal = async () => {
    const animal = animals.find(a => a.id === tapeAnimalId);
    if (!animal || tapeResult.recommendedKg <= 0) return;
    setIsSavingTape(true);
    try {
      const now = Date.now();
      const rec: WeightRecord = {
        id: generateId('wgt'),
        farmId: animal.farmId || farm?.id || 'farm-1',
        animalId: animal.id,
        date: todayStr,
        weightKg: tapeResult.recommendedKg,
        milestone: 'periodico',
        source: 'tape_estimate',
        notes: `Estimado por cinta bovinométrica (PT ${heartGirthCm} cm)`,
        createdAt: now,
      };
      await saveEntityWithOutbox(db.weightRecords, 'weight', 'create', rec);
      await saveEntityWithOutbox(db.animals, 'animal', 'update', {
        ...animal,
        currentWeightKg: tapeResult.recommendedKg,
        updatedAt: now,
        version: (animal.version || 1) + 1,
      });
      setSavedMsg(`Peso estimado (${tapeResult.recommendedKg} kg) guardado en ${animal.earTagCode}.`);
      onRefresh();
    } catch (err) {
      console.error('[TAPE WEIGHT SAVE ERROR]', err);
      setSavedMsg(formatSaveError(err, 'No se pudo guardar el peso estimado en la ficha.'));
    } finally {
      setIsSavingTape(false);
    }
  };

  // 3. Aforo & UGG
  const [selectedPastureId, setSelectedPastureId] = useState(pastures[0]?.id || '');
  const [calcAreaHa, setCalcAreaHa] = useState(String(pastures[0]?.areaHectares || 4));
  const [calcSamples, setCalcSamples] = useState('2.1, 2.4, 1.9');
  const [calcDmPct, setCalcDmPct] = useState('20');
  const [calcUtilPct, setCalcUtilPct] = useState('65');
  const [calcOccDays, setCalcOccDays] = useState('3');
  const aforoOut = useMemo(() => {
    const nums = calcSamples
      .split(/[\s,;]+/)
      .map(s => Number(s.trim()))
      .filter(n => Number.isFinite(n) && n > 0);
    return calculateAforoMetrics({
      samplesKgPerM2: nums,
      areaHectares: Number(calcAreaHa) || 1,
      dryMatterPct: Number(calcDmPct) || 20,
      utilizationPct: Number(calcUtilPct) || 65,
      occupationDays: Number(calcOccDays) || 1,
    });
  }, [calcSamples, calcAreaHa, calcDmPct, calcUtilPct, calcOccDays]);

  const herdTotalUgg = useMemo(
    () => calculateHerdUgg(animals.filter(a => a.status === 'active')),
    [animals]
  );

  // 4. Inbreeding
  const [sireCheckId, setSireCheckId] = useState('');
  const [damCheckId, setDamCheckId] = useState(
    animals.find(a => a.gender === 'female')?.id || ''
  );

  useEffect(() => {
    if (!tapeAnimalId || !animals.some(a => a.id === tapeAnimalId)) {
      setTapeAnimalId(animals[0]?.id || '');
    }
    const females = animals.filter(a => a.gender === 'female');
    if (!damCheckId || !females.some(a => a.id === damCheckId)) {
      setDamCheckId(females[0]?.id || '');
    }
  }, [animals, tapeAnimalId, damCheckId]);

  useEffect(() => {
    if (!selectedPastureId || !pastures.some(p => p.id === selectedPastureId)) {
      const first = pastures[0];
      setSelectedPastureId(first?.id || '');
      if (first?.areaHectares) {
        setCalcAreaHa(String(first.areaHectares));
      }
    }
  }, [pastures, selectedPastureId]);
  const inbreedingOut = useMemo(
    () => calculateInbreedingEstimate(sireCheckId || undefined, damCheckId || undefined, animals),
    [sireCheckId, damCheckId, animals]
  );

  // 5. THI & Dry Matter
  const [tempC, setTempC] = useState('18');
  const [rhPct, setRhPct] = useState('72');
  const [dmWeight, setDmWeight] = useState('520');
  const [dmMilk, setDmMilk] = useState('22');
  const [dmStage, setDmStage] = useState<'lactante' | 'seca_preparto' | 'levante_ceba'>('lactante');
  const thiOut = useMemo(() => calculateThi(Number(tempC) || 0, Number(rhPct) || 50), [tempC, rhPct]);
  const dmOut = useMemo(
    () => calculateDryMatterRequirement(Number(dmWeight) || 0, Number(dmMilk) || 0, dmStage),
    [dmWeight, dmMilk, dmStage]
  );

  // 6. Margin Simulator
  const [simPriceUnit, setSimPriceUnit] = useState('2150');
  const [simCostUnit, setSimCostUnit] = useState('1550');
  const [simVolume, setSimVolume] = useState('450');
  const simProfit = useMemo(() => {
    const margin = (Number(simPriceUnit) || 0) - (Number(simCostUnit) || 0);
    const vol = Number(simVolume) || 0;
    return {
      unitMargin: margin,
      monthlyNet: margin * vol * 30,
    };
  }, [simPriceUnit, simCostUnit, simVolume]);

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-display text-lg sm:text-xl font-bold text-[#173B33] flex items-center gap-2">
          <Calculator className="w-5 h-5 text-[#2F5D3A]" />
          <span>Hub de Calculadoras Ganaderas</span>
        </h2>
        <p className="text-xs text-[#6B7A74]">
          Herramientas rápidas conectadas a tu inventario, potreros y genealogía (con guardado directo en ficha)
        </p>
      </div>

      {savedMsg && (
        <div className="p-3 rounded-[12px] bg-[#EEF4E3] border border-[#C5D9A3] text-xs font-semibold text-[#2F5D3A] flex items-center gap-2">
          <Check className="w-4 h-4" />
          <span>{savedMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
        {/* 1. Cinta Bovinométrica */}
        <div className="bg-[#FFFDF9] border border-[#E8E0D0] rounded-[18px] p-4 space-y-3">
          <h3 className="font-display text-sm font-bold text-[#173B33] flex items-center gap-2">
            <Ruler className="w-4 h-4 text-[#C8602F]" />
            <span>Peso por Cinta Bovinométrica</span>
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div>
              <label className="block text-[11px] font-semibold text-[#173B33] mb-1">Animal</label>
              <select
                value={tapeAnimalId}
                onChange={e => setTapeAnimalId(e.target.value)}
                className="w-full px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[9px]"
              >
                {animals.map(a => (
                  <option key={a.id} value={a.id}>
                    {a.earTagCode} {a.name ? `· ${a.name}` : ''}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#173B33] mb-1">Perímetro torácico (cm)</label>
              <input
                type="number"
                value={heartGirthCm}
                onChange={e => setHeartGirthCm(e.target.value)}
                placeholder="180"
                className="w-full px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[9px] tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#173B33] mb-1">Largo corporal (cm)</label>
              <input
                type="number"
                value={bodyLengthCm}
                onChange={e => setBodyLengthCm(e.target.value)}
                placeholder="152"
                className="w-full px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[9px] tabular-nums"
              />
            </div>
          </div>
          <div className="p-3 rounded-[12px] bg-[#FAF6EF] border border-[#E8E0D0] flex items-center justify-between flex-wrap gap-2">
            <div>
              <span className="font-bold text-base text-[#173B33] tabular-nums">
                {tapeResult.recommendedKg} kg estimados
              </span>
              <span className="block text-[11px] text-[#6B7A74] tabular-nums">
                Crevat: {tapeResult.crevatKg} kg · Schaeffer: {tapeResult.schaefferKg} kg
              </span>
            </div>
            <button
              type="button"
              onClick={handleSaveTapeWeightToAnimal}
              disabled={isSavingTape || !tapeAnimalId || tapeResult.recommendedKg <= 0}
              className="px-3 py-1.5 rounded-[9px] bg-[#0F3D36] text-[#FFFDF9] font-bold disabled:opacity-40"
            >
              Guardar en ficha
            </button>
          </div>
        </div>

        {/* 2. Parto & Secado */}
        <div className="bg-[#FFFDF9] border border-[#E8E0D0] rounded-[18px] p-4 space-y-3">
          <h3 className="font-display text-sm font-bold text-[#173B33] flex items-center gap-2">
            <Calendar className="w-4 h-4 text-[#2F5D3A]" />
            <span>Fecha Probable de Parto y Secado (285d)</span>
          </h3>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block font-semibold mb-1">Fecha de servicio / IA</label>
              <input
                type="date"
                value={serviceDate}
                onChange={e => setServiceDate(e.target.value)}
                className="w-full px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[9px]"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Días gestación</label>
              <input
                type="number"
                value={gestDays}
                onChange={e => setGestDays(e.target.value)}
                className="w-full px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[9px] tabular-nums"
              />
            </div>
          </div>
          <div className="p-3 rounded-[12px] bg-[#EEF4E3] text-[#173B33] grid grid-cols-2 gap-2 tabular-nums">
            <div>
              <span className="text-[10px] uppercase font-bold text-[#2F5D3A] block">Parto proyectado</span>
              <span className="font-bold text-sm">{calvingDates.projectedCalvingDate}</span>
            </div>
            <div>
              <span className="text-[10px] uppercase font-bold text-[#C8602F] block">Secado (60d antes)</span>
              <span className="font-bold text-sm">{calvingDates.mandatoryDryOffDate}</span>
            </div>
          </div>
        </div>

        {/* 3. Aforo & UGG */}
        <div className="bg-[#FFFDF9] border border-[#E8E0D0] rounded-[18px] p-4 space-y-3">
          <h3 className="font-display text-sm font-bold text-[#173B33] flex items-center gap-2">
            <Sprout className="w-4 h-4 text-[#2F5D3A]" />
            <span>Aforo, Capacidad UGG y Rotación</span>
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            <select
              value={selectedPastureId}
              onChange={e => {
                setSelectedPastureId(e.target.value);
                const p = pastures.find(x => x.id === e.target.value);
                if (p) setCalcAreaHa(String(p.areaHectares));
              }}
              className="px-2 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[9px]"
            >
              <option value="">Potrero manual</option>
              {pastures.map(p => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.areaHectares} ha)
                </option>
              ))}
            </select>
            <input
              type="number"
              step="0.1"
              value={calcAreaHa}
              onChange={e => setCalcAreaHa(e.target.value)}
              placeholder="Área (ha)"
              className="px-2 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[9px] tabular-nums"
            />
            <input
              type="text"
              value={calcSamples}
              onChange={e => setCalcSamples(e.target.value)}
              placeholder="kg/m² (ej: 2.1, 2.4)"
              className="px-2 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[9px] tabular-nums"
            />
            <input
              type="number"
              value={calcDmPct}
              onChange={e => setCalcDmPct(e.target.value)}
              placeholder="% MS"
              className="px-2 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[9px] tabular-nums"
            />
            <input
              type="number"
              value={calcUtilPct}
              onChange={e => setCalcUtilPct(e.target.value)}
              placeholder="% Aprov."
              className="px-2 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[9px] tabular-nums"
            />
            <input
              type="number"
              value={calcOccDays}
              onChange={e => setCalcOccDays(e.target.value)}
              placeholder="Días ocup."
              className="px-2 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[9px] tabular-nums"
            />
          </div>
          <div className="p-3 rounded-[12px] bg-[#FAF6EF] border border-[#E8E0D0] flex justify-between items-center tabular-nums">
            <span>
              <strong>{aforoOut.greenForageKgPerHa.toLocaleString('es-CO')}</strong> kg FV/ha ·{' '}
              <strong>{aforoOut.usableDryMatterKg.toLocaleString('es-CO')}</strong> kg MS útil
            </span>
            <span className="font-bold text-[#2F5D3A]">
              Cap: {aforoOut.estimatedCapacityUgg} UGG (Hato: {herdTotalUgg} UGG)
            </span>
          </div>
        </div>

        {/* 4. Consanguinidad */}
        <div className="bg-[#FFFDF9] border border-[#E8E0D0] rounded-[18px] p-4 space-y-3">
          <h3 className="font-display text-sm font-bold text-[#173B33] flex items-center gap-2">
            <GitBranch className="w-4 h-4 text-[#0F3D36]" />
            <span>Consanguinidad de Cruce (hasta 3 generaciones)</span>
          </h3>
          <div className="grid grid-cols-2 gap-2.5">
            <select
              value={damCheckId}
              onChange={e => setDamCheckId(e.target.value)}
              className="px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[9px]"
            >
              <option value="">Seleccionar hembra</option>
              {animals.filter(a => a.gender === 'female').map(a => (
                <option key={a.id} value={a.id}>
                  {a.earTagCode} {a.name ? `· ${a.name}` : ''}
                </option>
              ))}
            </select>
            <select
              value={sireCheckId}
              onChange={e => setSireCheckId(e.target.value)}
              className="px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[9px]"
            >
              <option value="">Seleccionar macho / padre</option>
              {animals.filter(a => a.gender === 'male').map(a => (
                <option key={a.id} value={a.id}>
                  {a.earTagCode} {a.name ? `· ${a.name}` : ''}
                </option>
              ))}
            </select>
          </div>
          <div
            className={`p-3 rounded-[12px] border ${
              inbreedingOut.riskLevel === 'alto'
                ? 'bg-[#FBE4DF] border-[#F2C0B6] text-[#9B3321]'
                : inbreedingOut.riskLevel === 'bajo'
                ? 'bg-[#FDF3DC] border-[#F0D79E] text-[#7D5708]'
                : 'bg-[#EEF4E3] border-[#C5D9A3] text-[#2F5D3A]'
            }`}
          >
            <span className="font-bold tabular-nums">
              Coeficiente estimado F: {inbreedingOut.coefficientPct}% (Riesgo {inbreedingOut.riskLevel})
            </span>
            {inbreedingOut.sharedAncestors.length > 0 && (
              <span className="block text-[11px] mt-0.5">
                Ancestros en común: {inbreedingOut.sharedAncestors.map(s => s.label).join(', ')}
              </span>
            )}
          </div>
        </div>

        {/* 5. THI + Requerimiento MS / Agua */}
        <div className="bg-[#FFFDF9] border border-[#E8E0D0] rounded-[18px] p-4 space-y-3">
          <h3 className="font-display text-sm font-bold text-[#173B33] flex items-center gap-2">
            <ThermometerSun className="w-4 h-4 text-[#C8602F]" />
            <span>Índice THI (Estrés Calórico) y Consumo MS / Agua</span>
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            <div>
              <label className="block text-[10px] font-semibold text-[#173B33] mb-0.5">Temp (°C)</label>
              <input
                type="number"
                value={tempC}
                onChange={e => setTempC(e.target.value)}
                className="w-full px-2 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[9px] tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-[#173B33] mb-0.5">Hum (%)</label>
              <input
                type="number"
                value={rhPct}
                onChange={e => setRhPct(e.target.value)}
                className="w-full px-2 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[9px] tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-[#173B33] mb-0.5">Peso (kg)</label>
              <input
                type="number"
                value={dmWeight}
                onChange={e => setDmWeight(e.target.value)}
                className="w-full px-2 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[9px] tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-[#173B33] mb-0.5">Leche (L)</label>
              <input
                type="number"
                value={dmMilk}
                onChange={e => setDmMilk(e.target.value)}
                className="w-full px-2 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[9px] tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-[#173B33] mb-0.5">Etapa</label>
              <select
                value={dmStage}
                onChange={e => setDmStage(e.target.value as typeof dmStage)}
                className="w-full px-2 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[9px]"
              >
                <option value="lactante">Lactante</option>
                <option value="seca_preparto">Seca / Preparto</option>
                <option value="levante_ceba">Levante / Ceba</option>
              </select>
            </div>
          </div>
          <div className="p-3 rounded-[12px] bg-[#FAF6EF] border border-[#E8E0D0] space-y-1">
            <div className="flex justify-between font-bold text-[#173B33] tabular-nums">
              <span>THI: {thiOut.thi} ({thiOut.level.toUpperCase()})</span>
              <span className="text-[#2F5D3A]">
                Consumo est: {dmOut.dmKgDay} kg MS/día · {dmOut.waterLitersDay} L agua/día
              </span>
            </div>
            <p className="text-[11px] text-[#6B7A74]">{thiOut.advice}</p>
          </div>
        </div>

        {/* 6. Simulador de Margen */}
        <div className="bg-[#FFFDF9] border border-[#E8E0D0] rounded-[18px] p-4 space-y-3">
          <h3 className="font-display text-sm font-bold text-[#173B33] flex items-center gap-2">
            <DollarSign className="w-4 h-4 text-[#2F5D3A]" />
            <span>Simulador de Margen (Leche o Carne · {currency})</span>
          </h3>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block font-semibold mb-1">Precio venta / und</label>
              <input
                type="number"
                value={simPriceUnit}
                onChange={e => setSimPriceUnit(e.target.value)}
                className="w-full px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[9px] tabular-nums"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Costo prod. / und</label>
              <input
                type="number"
                value={simCostUnit}
                onChange={e => setSimCostUnit(e.target.value)}
                className="w-full px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[9px] tabular-nums"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Volumen diario</label>
              <input
                type="number"
                value={simVolume}
                onChange={e => setSimVolume(e.target.value)}
                className="w-full px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[9px] tabular-nums"
              />
            </div>
          </div>
          <div className="p-3 rounded-[12px] bg-[#EEF4E3] flex justify-between items-center tabular-nums">
            <span className="font-bold text-[#173B33]">
              Margen unitario: {currency} {Math.round(simProfit.unitMargin).toLocaleString('es-CO')}
            </span>
            <span className="font-bold text-[#2F5D3A]">
              Proyección 30d: {currency} {Math.round(simProfit.monthlyNet).toLocaleString('es-CO')}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};

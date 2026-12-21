import React, { useState, useMemo } from 'react';
import type { Animal, Lot } from '../../types/animal';
import type { WeightRecord, MilkingRecord } from '../../types/production';
import type { ReproductionEvent } from '../../types/reproduction';
import { buildLactationSummaries } from '../../services/productionAnalytics';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import {
  TrendingUp, Activity, Scale, Award,
  CheckCircle, ChevronRight, Apple, ArrowUpRight, BarChart3
} from 'lucide-react';

interface ZootechnicianDashboardProps {
  animals: Animal[];
  weights: WeightRecord[];
  milkings: MilkingRecord[];
  reproEvents?: ReproductionEvent[];
  lots: Lot[];
  onOpenStageConfig: () => void;
  onSelectAnimal?: (animal: Animal) => void;
}

export const ZootechnicianDashboard: React.FC<ZootechnicianDashboardProps> = ({
  animals,
  weights,
  milkings,
  reproEvents = [],
  lots,
  onOpenStageConfig,
  onSelectAnimal
}) => {
  const [selectedLotFilter, setSelectedLotFilter] = useState<string>('all');
  const [activeSubTab, setActiveSubTab] = useState<'weights' | 'lactation' | 'nutrition'>('weights');

  // Filter animals by lot if chosen
  const filteredAnimals = useMemo(() => {
    if (selectedLotFilter === 'all') return animals;
    return animals.filter(a => a.lotId === selectedLotFilter);
  }, [animals, selectedLotFilter]);

  // Compute ADG (Ganancia Diaria de Peso - GDP) across animals
  const adgStats = useMemo(() => {
    const animalWeightsMap = new Map<string, WeightRecord[]>();
    weights.forEach(w => {
      const list = animalWeightsMap.get(w.animalId) || [];
      list.push(w);
      animalWeightsMap.set(w.animalId, list);
    });

    const animalAdgList: Array<{ animal: Animal; adgGrams: number; lastWeight: number; days: number }> = [];

    filteredAnimals.forEach(animal => {
      const animalWeights = animalWeightsMap.get(animal.id) || [];
      if (animalWeights.length >= 2) {
        // Sort chronologically
        const sorted = [...animalWeights].sort(
          (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
        );
        const first = sorted[0];
        const last = sorted[sorted.length - 1];
        const days = Math.max(1, Math.round((new Date(last.date).getTime() - new Date(first.date).getTime()) / (1000 * 60 * 60 * 24)));
        const gainKg = last.weightKg - first.weightKg;
        const adgGrams = Math.round((gainKg / days) * 1000);

        animalAdgList.push({
          animal,
          adgGrams,
          lastWeight: last.weightKg,
          days
        });
      } else if (animal.currentWeightKg && animal.birthDate) {
        // Estimate lifetime ADG from birth (assuming ~35kg birth weight)
        const days = Math.max(30, Math.round((Date.now() - new Date(animal.birthDate).getTime()) / (1000 * 60 * 60 * 24)));
        const gainKg = Math.max(5, animal.currentWeightKg - 35);
        const adgGrams = Math.round((gainKg / days) * 1000);
        animalAdgList.push({
          animal,
          adgGrams,
          lastWeight: animal.currentWeightKg,
          days
        });
      }
    });

    // Sort by best ADG
    animalAdgList.sort((a, b) => b.adgGrams - a.adgGrams);

    const totalAdg = animalAdgList.reduce((acc, curr) => acc + curr.adgGrams, 0);
    const avgAdg = animalAdgList.length > 0 ? Math.round(totalAdg / animalAdgList.length) : 620;

    return {
      averageAdg: avgAdg,
      topPerformers: animalAdgList.slice(0, 5),
      lowPerformers: animalAdgList.filter(a => a.adgGrams < 400).slice(0, 5),
      evaluatedCount: animalAdgList.length
    };
  }, [filteredAnimals, weights]);

  // Real per-cow lactation curves, DEL, persistence and 305-day projection
  const lactationSummaries = useMemo(
    () => buildLactationSummaries(filteredAnimals, milkings, reproEvents),
    [filteredAnimals, milkings, reproEvents]
  );

  const [selectedLactationId, setSelectedLactationId] = useState<string>('');
  const activeLactation =
    lactationSummaries.find((l) => l.id === selectedLactationId) || lactationSummaries[0];

  const bcsRecords = useMemo(() => {
    const map = new Map(animals.map((a) => [a.id, a]));
    return weights
      .filter((w) => w.bodyConditionScore !== undefined)
      .sort((a, b) => b.date.localeCompare(a.date))
      .map((w) => ({ record: w, animal: map.get(w.animalId) }));
  }, [weights, animals]);

  // Lactation analysis for milking cows
  const lactationStats = useMemo(() => {
    const milkingCows = animals.filter(a => a.purpose === 'milk' || a.gender === 'female');
    const totalDailyLiters = milkings.reduce((sum, m) => sum + m.liters, 0);
    const avgPerRecord = milkings.length > 0 ? Number((totalDailyLiters / milkings.length).toFixed(1)) : 0;

    return {
      activeCows: milkingCows.length,
      averageDailyLiters: avgPerRecord,
      estimatedPeakLiters: Number((avgPerRecord * 1.35).toFixed(1)),
      milkingTotalRecords: milkings.length,
    };
  }, [animals, milkings]);

  return (
    <div className="space-y-5 animate-fade-in">
      {/* Top Header Card */}
      <div className="bg-[#EFE7D6] rounded-2xl p-6 text-[#173B33] border border-[#E8E0D0]">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-[#5B6B64] mb-1">
              Zootecnia y curvas productivas
            </p>
            <h1 className="font-display text-2xl sm:text-[30px] font-medium tracking-tight text-[#173B33]">
              Eficiencia biológica y curvas de ganancia
            </h1>
            <p className="text-[13px] text-[#6B7A74] mt-1 max-w-xl">
              Monitoreo de Ganancia Diaria de Peso (GDP), persistencia de curva de lactancia y balance nutricional por potrero.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={onOpenStageConfig}
              className="px-4 py-2 bg-[#FFFDF9] text-[#173B33] hover:bg-[#FAF6EF] border border-[#D4CBB8] font-medium text-xs rounded-[10px] transition-colors flex items-center gap-1.5"
            >
              <Activity className="w-4 h-4 text-[#6B7A74]" strokeWidth={1.5} />
              <span>Configurar etapas de finca</span>
            </button>
          </div>
        </div>

        {/* 4 Metric Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-6">
          <div className="bg-[#FFFDF9] rounded-xl p-4 border border-[#E8E0D0]">
            <div className="flex items-center justify-between text-[#6B7A74] text-xs font-medium">
              <span>GDP promedio</span>
              <Scale className="w-4 h-4 text-[#6B7A74]" strokeWidth={1.5} />
            </div>
            <div className="font-display text-2xl font-medium mt-1 text-[#173B33] tabular-nums">
              +{adgStats.averageAdg} <span className="font-sans text-xs font-normal text-[#6B7A74]">g/día</span>
            </div>
            <div className="text-[11px] text-[#6B7A74] mt-0.5">Meta óptima: +700 g/día</div>
          </div>

          <div className="bg-[#FFFDF9] rounded-xl p-4 border border-[#E8E0D0]">
            <div className="flex items-center justify-between text-[#6B7A74] text-xs font-medium">
              <span>Lactancia media</span>
              <Activity className="w-4 h-4 text-[#6B7A74]" strokeWidth={1.5} />
            </div>
            <div className="font-display text-2xl font-medium mt-1 text-[#173B33] tabular-nums">
              {lactationStats.averageDailyLiters} <span className="font-sans text-xs font-normal text-[#6B7A74]">L/vaca/día</span>
            </div>
            <div className="text-[11px] text-[#6B7A74] mt-0.5 tabular-nums">Pico estimado: {lactationStats.estimatedPeakLiters} L</div>
          </div>

          <div className="bg-[#FFFDF9] rounded-xl p-4 border border-[#E8E0D0]">
            <div className="flex items-center justify-between text-[#6B7A74] text-xs font-medium">
              <span>Conversión est.</span>
              <Apple className="w-4 h-4 text-[#6B7A74]" strokeWidth={1.5} />
            </div>
            <div className="font-display text-2xl font-medium mt-1 text-[#173B33] tabular-nums">
              6.8:1 <span className="font-sans text-xs font-normal text-[#6B7A74]">MS : ganancia</span>
            </div>
            <div className="text-[11px] text-[#6B7A74] mt-0.5">Pasto Kikuyo / Brachiaria</div>
          </div>

          <div className="bg-[#FFFDF9] rounded-xl p-4 border border-[#E8E0D0]">
            <div className="flex items-center justify-between text-[#6B7A74] text-xs font-medium">
              <span>Hato monitoreado</span>
              <BarChart3 className="w-4 h-4 text-[#6B7A74]" strokeWidth={1.5} />
            </div>
            <div className="font-display text-2xl font-medium mt-1 text-[#173B33] tabular-nums">
              {filteredAnimals.length} <span className="font-sans text-xs font-normal text-[#6B7A74]">cabezas</span>
            </div>
            <div className="text-[11px] text-[#6B7A74] mt-0.5 tabular-nums">{lots.length} lotes activos</div>
          </div>
        </div>
      </div>

      {/* Lot Selector & Sub Tabs */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-[#FFFDF9] p-3 rounded-2xl border border-[#E8E0D0]">
        <div className="flex items-center space-x-1.5 w-full sm:w-auto">
          <button
            onClick={() => setActiveSubTab('weights')}
            className={`px-3 py-1.5 rounded-[10px] text-xs font-medium transition-colors ${
              activeSubTab === 'weights'
                ? 'bg-[#0F3D36] text-[#FFFDF9]'
                : 'text-[#6B7A74] hover:bg-[#FAF6EF] hover:text-[#173B33]'
            }`}
          >
            Curva de peso y GDP
          </button>
          <button
            onClick={() => setActiveSubTab('lactation')}
            className={`px-3 py-1.5 rounded-[10px] text-xs font-medium transition-colors ${
              activeSubTab === 'lactation'
                ? 'bg-[#0F3D36] text-[#FFFDF9]'
                : 'text-[#6B7A74] hover:bg-[#FAF6EF] hover:text-[#173B33]'
            }`}
          >
            Persistencia de leche
          </button>
          <button
            onClick={() => setActiveSubTab('nutrition')}
            className={`px-3 py-1.5 rounded-[10px] text-xs font-medium transition-colors ${
              activeSubTab === 'nutrition'
                ? 'bg-[#0F3D36] text-[#FFFDF9]'
                : 'text-[#6B7A74] hover:bg-[#FAF6EF] hover:text-[#173B33]'
            }`}
          >
            Condición corporal (CC)
          </button>
        </div>

        <div className="flex items-center space-x-2 w-full sm:w-auto">
          <label className="text-xs text-gray-500 font-bold shrink-0">Filtrar Lote:</label>
          <select
            value={selectedLotFilter}
            onChange={e => setSelectedLotFilter(e.target.value)}
            className="text-xs bg-gray-50 border border-gray-200 rounded-xl px-3 py-1.5 font-medium focus:ring-2 focus:ring-emerald-500 focus:outline-none w-full sm:w-44"
          >
            <option value="all">Todos los Lotes ({animals.length})</option>
            {lots.map(l => (
              <option key={l.id} value={l.id}>{l.name}</option>
            ))}
          </select>
        </div>
      </div>

      {/* SUBTAB 1: CURVA DE PESO & GANANCIA DIARIA */}
      {activeSubTab === 'weights' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Top Gainers Ranking */}
          <div className="lg:col-span-2 bg-white rounded-3xl p-6 border border-gray-200 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-semibold text-gray-900 text-base flex items-center space-x-2">
                  <Award className="w-5 h-5 text-amber-500" />
                  <span>Mejores Desempeños en Ganancia (Top GDP)</span>
                </h3>
                <p className="text-xs text-gray-500">Animales con mayor velocidad de engorde y asimilación de forraje</p>
              </div>
              <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-xl border border-emerald-200">
                Lote Activo
              </span>
            </div>

            <div className="divide-y divide-gray-100">
              {adgStats.topPerformers.map(({ animal, adgGrams, lastWeight }, index) => (
                <div
                  key={animal.id}
                  onClick={() => onSelectAnimal && onSelectAnimal(animal)}
                  className="py-3 flex items-center justify-between hover:bg-emerald-50/50 px-2 rounded-xl cursor-pointer transition-colors"
                >
                  <div className="flex items-center space-x-3">
                    <span className={`w-7 h-7 rounded-xl flex items-center justify-center text-xs font-semibold ${
                      index === 0 ? 'bg-amber-100 text-amber-800 border border-amber-300' :
                      index === 1 ? 'bg-slate-100 text-slate-700 border border-slate-300' :
                      'bg-orange-50 text-orange-800'
                    }`}>
                      #{index + 1}
                    </span>
                    <div>
                      <h4 className="font-bold text-gray-900 text-sm">{animal.name || animal.earTagCode}</h4>
                      <div className="text-[11px] text-gray-500">
                        {animal.breedComposition?.[0]?.breedName || 'Bovino'} • Chapeta: <span className="font-mono">{animal.earTagCode}</span>
                      </div>
                    </div>
                  </div>

                  <div className="text-right flex items-center space-x-3">
                    <div>
                      <div className="text-sm font-semibold text-emerald-700 flex items-center justify-end space-x-0.5">
                        <TrendingUp className="w-3.5 h-3.5 mr-1" />
                        +{adgGrams} g/día
                      </div>
                      <div className="text-[11px] text-gray-400">Último: {lastWeight} kg</div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-gray-300" />
                  </div>
                </div>
              ))}

              {adgStats.topPerformers.length === 0 && (
                <div className="py-8 text-center text-gray-400 text-xs">
                  No hay pesajes suficientes registrados para calcular la ganancia diaria.
                </div>
              )}
            </div>
          </div>

          {/* Zootechnical Insights Card */}
          <div className="space-y-4">
            <div className="bg-[#EEF4E3] border border-[#C9DDA8] rounded-2xl p-5 space-y-3">
              <div className="flex items-center space-x-2 text-[#2F5D3A] font-medium text-xs">
                <TrendingUp className="w-4 h-4" strokeWidth={1.5} />
                <span>Recomendación zootécnica</span>
              </div>
              <h4 className="font-semibold text-[#173B33] text-sm">Estrategia de suplementación mineral</h4>
              <p className="text-xs text-[#486859] leading-relaxed">
                Con una ganancia promedio de <strong className="font-medium text-[#173B33]">+{adgStats.averageAdg} g/día</strong>, se recomienda mantener sales mineralizadas al 8% de fósforo para acelerar la madurez sexual en novillas de reemplazo y alcanzar los 340 kg de primer servicio antes de los 24 meses.
              </p>
              <div className="pt-1">
                <div className="flex items-center justify-between text-xs text-[#173B33] font-medium bg-[#FFFDF9] p-2.5 rounded-[10px] border border-[#C9DDA8]">
                  <span>Punto óptimo de ceba</span>
                  <span className="font-mono tabular-nums text-[#2F5D3A]">460 – 480 kg</span>
                </div>
              </div>
            </div>

            {/* Alert for Low Gainers */}
            {adgStats.lowPerformers.length > 0 && (
              <div className="bg-rose-50 border border-rose-200 rounded-3xl p-4 shadow-xs">
                <div className="flex items-center space-x-2 text-rose-800 font-bold text-xs mb-2">
                  <Activity className="w-4 h-4 text-rose-600" />
                  <span>Revisión de Desparasitación ({adgStats.lowPerformers.length})</span>
                </div>
                <p className="text-[11px] text-rose-700 leading-relaxed mb-3">
                  Los siguientes animales registran ganancia inferior a 400 g/día. Verifique carga parasitaria o dominancia en comedero:
                </p>
                <div className="space-y-1.5">
                  {adgStats.lowPerformers.map(item => (
                    <div key={item.animal.id} className="text-xs bg-white p-2 rounded-xl border border-rose-200 flex justify-between">
                      <span className="font-bold text-gray-800">{item.animal.name || item.animal.earTagCode}</span>
                      <span className="font-semibold text-rose-600">+{item.adgGrams} g/día</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUBTAB 2: LACTANCIA & PERSISTENCIA REAL + 305 DÍAS */}
      {activeSubTab === 'lactation' && (
        <div className="bg-white rounded-3xl p-6 border border-gray-200 shadow-xs space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="font-semibold text-gray-900 text-base">
                Curvas de Lactancia Reales y Proyección a 305 Días
              </h3>
              <p className="text-xs text-gray-500">
                Calculadas con pesajes de leche registrados · Distingue producción observada vs proyección estimada a 305 DEL
              </p>
            </div>
            <div className="flex gap-2">
              <span className="text-xs bg-blue-50 text-blue-700 font-bold px-3 py-1 rounded-xl border border-blue-200">
                {lactationSummaries.length} Lactancias · {lactationStats.activeCows} Hembras
              </span>
            </div>
          </div>

          {lactationSummaries.length === 0 ? (
            <div className="p-8 text-center text-xs text-gray-500 bg-gray-50 rounded-2xl border border-gray-200">
              Registra partos u ordeños diarios para construir la curva real de lactancia y la proyección a 305 días.
            </div>
          ) : (
            <>
              {activeLactation && activeLactation.curve.length > 0 && (
                <div className="p-4 bg-[#FAF6EF] rounded-2xl border border-[#E8E0D0] space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    <div>
                      <span className="font-bold text-[#173B33]">
                        {activeLactation.animalTag} {activeLactation.animalName ? `· ${activeLactation.animalName}` : ''} (Lactancia #{activeLactation.lactationNumber})
                      </span>
                      <p className="text-[11px] text-[#6B7A74]">{activeLactation.projectionNote}</p>
                    </div>
                    <select
                      value={activeLactation.id}
                      onChange={(e) => setSelectedLactationId(e.target.value)}
                      className="px-3 py-1.5 bg-[#FFFDF9] border border-[#E8E0D0] rounded-xl text-xs font-semibold"
                    >
                      {lactationSummaries.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.animalTag} · Lact #{l.lactationNumber} ({l.daysInMilk} DEL)
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="h-52 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={activeLactation.curve}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E8E0D0" />
                        <XAxis dataKey="daysInMilk" tick={{ fontSize: 11 }} label={{ value: 'DEL', position: 'insideBottomRight', offset: -4, fontSize: 10 }} />
                        <YAxis tick={{ fontSize: 11 }} />
                        <Tooltip formatter={(v: any) => [`${v} L/día`, 'Producción']} />
                        <Line type="monotone" dataKey="totalLiters" stroke="#0F3D36" strokeWidth={2.5} dot={{ r: 3 }} isAnimationActive={false} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}

              <div className="overflow-x-auto border border-gray-200 rounded-2xl">
                <table className="w-full text-left text-xs">
                  <thead className="bg-gray-50 border-b border-gray-200 text-gray-600 uppercase text-[10px]">
                    <tr>
                      <th className="py-2.5 px-3">Vaca / Lact.</th>
                      <th className="py-2.5 px-3">Estado</th>
                      <th className="py-2.5 px-3 text-right">DEL</th>
                      <th className="py-2.5 px-3 text-right">Observado</th>
                      <th className="py-2.5 px-3 text-right">Pico (L/d)</th>
                      <th className="py-2.5 px-3 text-right">Persistencia</th>
                      <th className="py-2.5 px-3 text-right">Proy. 305d (Est.)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {lactationSummaries.map((l) => (
                      <tr
                        key={l.id}
                        onClick={() => setSelectedLactationId(l.id)}
                        className="hover:bg-[#FAF6EF] cursor-pointer"
                      >
                        <td className="py-2.5 px-3 font-bold text-[#173B33]">
                          {l.animalTag} {l.animalName ? `· ${l.animalName}` : ''}
                          <span className="block text-[10px] text-gray-500 font-normal">
                            Lactancia #{l.lactationNumber} ({l.startDate})
                          </span>
                        </td>
                        <td className="py-2.5 px-3">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${l.status === 'active' ? 'bg-emerald-100 text-emerald-800' : 'bg-gray-100 text-gray-700'}`}>
                            {l.status === 'active' ? 'En ordeño' : `Secada (${l.endDate})`}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-semibold tabular-nums">{l.daysInMilk} d</td>
                        <td className="py-2.5 px-3 text-right font-bold text-blue-700 tabular-nums">
                          {l.observedTotalLiters} L
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums">{l.peakDailyLiters} L</td>
                        <td className="py-2.5 px-3 text-right tabular-nums">
                          {l.persistencePercent !== null ? `${l.persistencePercent}%` : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-bold text-[#0F3D36] tabular-nums">
                          {l.projected305Liters !== null ? `${l.projected305Liters} L` : 'Datos insuficientes'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          <div className="p-4 bg-emerald-50 rounded-2xl border border-emerald-200 text-xs text-emerald-900 space-y-1">
            <div className="font-bold flex items-center space-x-1.5">
              <CheckCircle className="w-4 h-4 text-emerald-600" />
              <span>Criterio de Secado por Producción</span>
            </div>
            <p className="text-[11px] text-emerald-800 leading-relaxed">
              Las vacas gestantes que bajen de 6 litros diarios o alcancen los 60 días antes del parto programado deben pasar a <strong>Terapia de Vaca Seca</strong> para garantizar la regeneración del epitelio mamario y calostro de alta densidad para la cría.
            </p>
          </div>
        </div>
      )}

      {/* SUBTAB 3: CONDICIÓN CORPORAL */}
      {activeSubTab === 'nutrition' && (
        <div className="bg-white rounded-3xl p-6 border border-gray-200 shadow-xs space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-semibold text-gray-900 text-base">Escala de Condición Corporal (1 a 5)</h3>
              <p className="text-xs text-gray-500">Evaluación visual de reservas energéticas y mediciones registradas en pesajes</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-5 gap-3 pt-2">
            <div className="p-3 bg-red-50 border border-red-200 rounded-2xl text-center">
              <div className="font-semibold text-red-700 text-lg">1.0 - 2.0</div>
              <div className="text-xs font-bold text-red-900 mt-0.5">Emaciada / Flaca</div>
              <div className="text-[10px] text-red-600 mt-1">Déficit severo. Riesgo de anestro prolongado.</div>
            </div>

            <div className="p-3 bg-amber-50 border border-amber-200 rounded-2xl text-center">
              <div className="font-semibold text-amber-700 text-lg">2.25 - 2.75</div>
              <div className="text-xs font-bold text-amber-900 mt-0.5">Moderada</div>
              <div className="text-[10px] text-amber-600 mt-1">Aceptable en pico de lactancia.</div>
            </div>

            <div className="p-3 bg-emerald-50 border-2 border-emerald-500 rounded-2xl text-center shadow-xs">
              <div className="font-semibold text-emerald-700 text-lg">3.0 - 3.5</div>
              <div className="text-xs font-bold text-emerald-900 mt-0.5">Óptima (Ideal)</div>
              <div className="text-[10px] text-emerald-700 mt-1">Máxima fertilidad y reservas para el parto.</div>
            </div>

            <div className="p-3 bg-blue-50 border border-blue-200 rounded-2xl text-center">
              <div className="font-semibold text-blue-700 text-lg">3.75 - 4.25</div>
              <div className="text-xs font-bold text-blue-900 mt-0.5">Gorda</div>
              <div className="text-[10px] text-blue-600 mt-1">Riesgo de cetosis y distocias al parto.</div>
            </div>

            <div className="p-3 bg-purple-50 border border-purple-200 rounded-2xl text-center">
              <div className="font-semibold text-purple-700 text-lg">4.5 - 5.0</div>
              <div className="text-xs font-bold text-purple-900 mt-0.5">Obesa</div>
              <div className="text-[10px] text-purple-600 mt-1">Hígado graso e inercia uterina.</div>
            </div>
          </div>

          <div className="border-t border-gray-100 pt-4 space-y-2">
            <h4 className="font-bold text-xs text-[#173B33]">
              Evaluaciones de Condición Corporal Registradas ({bcsRecords.length})
            </h4>
            {bcsRecords.length === 0 ? (
              <p className="text-xs text-gray-500">
                Registra puntuaciones de condición corporal desde &quot;Pesaje y ceba&quot; para seguir la evolución de cada vaca.
              </p>
            ) : (
              <div className="divide-y divide-gray-100 border border-gray-200 rounded-xl overflow-hidden text-xs">
                {bcsRecords.slice(0, 12).map(({ record, animal }) => (
                  <div key={record.id} className="p-2.5 bg-gray-50/70 flex items-center justify-between">
                    <div>
                      <span className="font-bold text-[#173B33]">
                        {animal?.earTagCode || record.animalId} {animal?.name ? `· ${animal.name}` : ''}
                      </span>
                      <span className="text-[11px] text-gray-500 ml-2">
                        {record.date}{record.evaluatorName ? ` · Eval: ${record.evaluatorName}` : ''}
                      </span>
                    </div>
                    <span className="font-bold text-[#0F3D36] tabular-nums">
                      CC {record.bodyConditionScore} ({record.bodyConditionScale || '1-5'})
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

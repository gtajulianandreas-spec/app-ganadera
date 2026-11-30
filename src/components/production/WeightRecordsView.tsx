import React, { useState, useMemo } from 'react';
import { Scale, Plus, Bluetooth, Check, TrendingUp } from 'lucide-react';
import type { WeightRecord } from '../../types/production';
import type { Animal } from '../../types/animal';
import { db } from '../../db';
import { saveEntityWithOutbox } from '../../db/mutations';
import { generateId } from '../../utils/id';

interface WeightRecordsViewProps {
  weights: WeightRecord[];
  animals: Animal[];
  onRefresh: () => void;
}

export const WeightRecordsView: React.FC<WeightRecordsViewProps> = ({
  weights,
  animals,
  onRefresh
}) => {
  const [showAddModal, setShowAddModal] = useState(false);
  const [selectedAnimalId, setSelectedAnimalId] = useState<string>(animals[0]?.id || '');
  const [weightKg, setWeightKg] = useState<string>('420');
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [weightSource, setWeightSource] = useState<'manual' | 'bluetooth_scale'>('manual');
  const [isBluetoothReading, setIsBluetoothReading] = useState(false);

  const animalMap = useMemo(() => new Map(animals.map(a => [a.id, a])), [animals]);

  const handleSimulateBluetoothScale = () => {
    setIsBluetoothReading(true);
    setTimeout(() => {
      // Simulate stable weight read from Tru-Test / Allflex scale
      const randomWeight = Math.round(410 + Math.random() * 40);
      setWeightKg(String(randomWeight));
      setWeightSource('bluetooth_scale');
      setIsBluetoothReading(false);
    }, 1200);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!weightKg) return;

    // Calculate ADG compared to previous weight
    const previousWeights = await db.weightRecords
      .where('animalId')
      .equals(selectedAnimalId)
      .reverse()
      .sortBy('date');

    let averageDailyGainKg: number | undefined;
    if (previousWeights.length > 0) {
      const prev = previousWeights[0];
      const prevDate = new Date(prev.date);
      const currDate = new Date(date);
      const days = Math.max(1, Math.floor((currDate.getTime() - prevDate.getTime()) / (1000 * 60 * 60 * 24)));
      const gain = Number(weightKg) - prev.weightKg;
      averageDailyGainKg = Number((gain / days).toFixed(2));
    }

    const selectedAnimal = animalMap.get(selectedAnimalId);

    const newWeight: WeightRecord = {
      id: generateId('wt'),
      farmId: selectedAnimal?.farmId,
      animalId: selectedAnimalId,
      date,
      weightKg: Number(weightKg),
      averageDailyGainKg,
      source: weightSource,
      createdAt: Date.now()
    };

    await saveEntityWithOutbox(db.weightRecords, 'weight', 'create', newWeight);
    // Update animal's current weight
    await db.animals.update(selectedAnimalId, { currentWeightKg: Number(weightKg) });

    setWeightSource('manual');
    setShowAddModal(false);
    onRefresh();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-[30px] font-bold text-[#173B33] tracking-tight leading-tight">
            Pesaje y ceba
          </h1>
          <p className="text-[13px] sm:text-sm text-[#6B7A74] mt-1 font-medium">
            {weights.length} pesajes registrados · Conexión con básculas y cálculo de ganancia diaria (GDP)
          </p>
        </div>

        <button
          onClick={() => setShowAddModal(true)}
          className="inline-flex items-center justify-center h-10 px-4 text-[13px] font-semibold rounded-[12px] bg-[#C8602F] hover:bg-[#B15226] text-[#FFFDF9] transition-colors shadow-2xs shrink-0"
        >
          <Plus className="w-4 h-4 mr-1.5" strokeWidth={2} />
          Registrar pesaje
        </button>
      </div>

      {/* Table */}
      <div className="bg-[#FFFDF9] rounded-[18px] border border-[#E8E0D0] shadow-[0_2px_8px_rgba(0,0,0,0.05)] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#E8E0D0] flex items-center justify-between">
          <h2 className="text-sm font-bold text-[#173B33]">Historial de pesajes y ganancia diaria (GDP)</h2>
          <span className="text-xs text-[#6B7A74] font-medium">{weights.length} registros</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px]">
            <thead className="bg-[#F1EADB] border-b border-[#E8E0D0] text-[11px] font-semibold text-[#6B7A74] uppercase tracking-[0.07em]">
              <tr>
                <th className="py-3 px-5">Fecha</th>
                <th className="py-3 px-4">Animal / Chapeta</th>
                <th className="py-3 px-4 text-right">Peso registrado</th>
                <th className="py-3 px-4 text-right">Ganancia diaria (GDP)</th>
                <th className="py-3 px-5">Fuente / Báscula</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E0D0]/70">
              {[...weights]
                .sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0))
                .map(w => {
                const a = animalMap.get(w.animalId);
                const isBluetooth = w.source === 'bluetooth_scale';
                return (
                  <tr key={w.id} className="hover:bg-[#F7F2E7] transition-colors">
                    <td className="py-3 px-5 font-medium text-[#173B33] tabular-nums">{w.date}</td>
                    <td className="py-3 px-4 font-bold text-[#173B33]">
                      {a?.earTagCode} <span className="font-normal text-[#6B7A74] text-xs">({a?.name || 'Animal'})</span>
                    </td>
                    <td className="py-3 px-4 text-right font-bold text-[#173B33] text-sm tabular-nums">
                      {w.weightKg} kg
                    </td>
                    <td className="py-3 px-4 text-right">
                      {w.averageDailyGainKg !== undefined ? (
                        <span className={`inline-flex items-center font-semibold px-2.5 py-0.5 rounded-[8px] text-xs tabular-nums ${
                          w.averageDailyGainKg >= 1.0 ? 'bg-[#DDEBC8] text-[#2F5D3A]' : 'bg-[#FDF1D6] text-[#7A5210]'
                        }`}>
                          <TrendingUp className="w-3 h-3 mr-1" />
                          +{w.averageDailyGainKg} kg/día
                        </span>
                      ) : (
                        <span className="text-[#6B7A74] text-xs">Primer pesaje</span>
                      )}
                    </td>
                    <td className="py-3 px-5">
                      {isBluetooth ? (
                        <span className="inline-flex items-center text-xs font-medium text-[#173B33] bg-[#FAF6EF] border border-[#E8E0D0] px-2.5 py-1 rounded-[8px]">
                          <Bluetooth className="w-3.5 h-3.5 mr-1.5 text-blue-600" />
                          Báscula Bluetooth
                        </span>
                      ) : (
                        <span className="inline-flex items-center text-xs font-medium text-[#2F5D3A] bg-[#EEF4E3] border border-[#C9DDA8] px-2.5 py-1 rounded-[8px]">
                          <Scale className="w-3.5 h-3.5 mr-1.5 text-[#2F5D3A]" />
                          Registro manual
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Add Weight */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-xl border border-gray-100 p-6 space-y-4">
            <h2 className="text-base font-bold text-gray-900 flex items-center space-x-2">
              <Scale className="w-5 h-5 text-amber-600" />
              <span>Registrar Pesaje de Corral</span>
            </h2>

            <form onSubmit={handleSave} className="space-y-4 text-xs">
              <div>
                <label className="block font-bold text-gray-700 mb-1">Seleccionar Animal</label>
                <select
                  value={selectedAnimalId}
                  onChange={e => setSelectedAnimalId(e.target.value)}
                  className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl font-medium focus:ring-2 focus:ring-ranch-500"
                >
                  {animals.map(a => (
                    <option key={a.id} value={a.id}>
                      {a.earTagCode} - {a.name || 'Sin nombre'} (Actual: {a.currentWeightKg || '—'} kg)
                    </option>
                  ))}
                </select>
              </div>

              {/* Mode Selector: Manual (default) vs Bluetooth */}
              <div className="flex items-center justify-between gap-2 p-2.5 bg-[#FAF6EF] border border-[#E8E0D0] rounded-xl">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setWeightSource('manual')}
                    className={`px-2.5 py-1 rounded-lg font-semibold text-[11px] transition-colors ${
                      weightSource === 'manual'
                        ? 'bg-[#C5D9A3] text-[#173B33]'
                        : 'text-[#6B7A74] hover:text-[#173B33]'
                    }`}
                  >
                    Registro manual
                  </button>
                  <button
                    type="button"
                    onClick={() => setWeightSource('bluetooth_scale')}
                    className={`px-2.5 py-1 rounded-lg font-semibold text-[11px] inline-flex items-center gap-1 transition-colors ${
                      weightSource === 'bluetooth_scale'
                        ? 'bg-[#C5D9A3] text-[#173B33]'
                        : 'text-[#6B7A74] hover:text-[#173B33]'
                    }`}
                  >
                    <Bluetooth className="w-3 h-3" />
                    Báscula Bluetooth
                  </button>
                </div>

                {weightSource === 'bluetooth_scale' && (
                  <button
                    type="button"
                    onClick={handleSimulateBluetoothScale}
                    disabled={isBluetoothReading}
                    className="px-2.5 py-1 rounded-lg font-semibold text-[11px] bg-[#0F3D36] hover:bg-[#164C43] text-[#FFFDF9]"
                  >
                    {isBluetoothReading ? 'Leyendo...' : 'Capturar'}
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#173B33] mb-1">Peso (Kg)</label>
                  <input
                    type="number"
                    step="0.5"
                    required
                    value={weightKg}
                    onChange={e => {
                      setWeightKg(e.target.value);
                      setWeightSource('manual');
                    }}
                    className="w-full px-3 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-xl font-bold text-lg text-[#173B33]"
                  />
                </div>

                <div>
                  <label className="block font-bold text-gray-700 mb-1">Fecha de Pesaje</label>
                  <input
                    type="date"
                    value={date}
                    onChange={e => setDate(e.target.value)}
                    className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl font-medium focus:ring-2 focus:ring-ranch-500"
                  />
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
                  className="px-5 py-2 font-bold bg-ranch-600 hover:bg-ranch-700 text-white rounded-xl shadow-xs transition-colors"
                >
                  Guardar Pesaje
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

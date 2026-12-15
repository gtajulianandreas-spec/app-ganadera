import React, { useMemo, useState } from 'react';
import {
  FileCheck2,
  Plus,
  FileText,
  ShieldCheck,
  Check,
  Truck,
} from 'lucide-react';
import type { Animal, Farm } from '../../types/animal';
import type { IcaMobilizationGuide } from '../../types/financePro';
import { db } from '../../db';
import { saveEntityWithOutbox } from '../../db/mutations';
import { exportTableToPdf } from '../../services/reportExportService';
import { generateId } from '../../utils/id';

interface IcaTraceabilityViewProps {
  farm?: Farm;
  animals: Animal[];
  onRefresh: () => void;
}

const PURPOSE_LABELS: Record<IcaMobilizationGuide['purpose'], string> = {
  venta: 'Venta comercial',
  feria: 'Feria / Subasta ganadera',
  sacrificio: 'Planta de beneficio / Frigorífico',
  traslado_predio: 'Traslado entre predios',
};

export const IcaTraceabilityView: React.FC<IcaTraceabilityViewProps> = ({
  farm,
  animals,
  onRefresh,
}) => {
  const [siniganCode, setSiniganCode] = useState(farm?.siniganFarmCode || '');
  const [gsmiNumber, setGsmiNumber] = useState('');
  const [date, setDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [destinationFarm, setDestinationFarm] = useState('');
  const [destinationMuni, setDestinationMuni] = useState('');
  const [transporter, setTransporter] = useState('');
  const [plate, setPlate] = useState('');
  const [purpose, setPurpose] = useState<IcaMobilizationGuide['purpose']>('venta');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [notes, setNotes] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const activeAnimals = useMemo(
    () => animals.filter(a => a.status === 'active'),
    [animals]
  );
  const guides = useMemo(() => farm?.icaGuides || [], [farm?.icaGuides]);

  const handleSaveSiniganCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!farm) return;
    await saveEntityWithOutbox(db.farms, 'farm', 'update', {
      ...farm,
      siniganFarmCode: siniganCode.trim() || undefined,
      updatedAt: Date.now(),
    });
    setFeedback('Código RSPP / SINIGAN del predio guardado.');
    onRefresh();
  };

  const toggleTag = (tag: string) => {
    setSelectedTags(prev =>
      prev.includes(tag) ? prev.filter(t => t !== tag) : [...prev, tag]
    );
  };

  const handleCreateGuide = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!farm || !gsmiNumber.trim() || !destinationFarm.trim()) return;
    const guide: IcaMobilizationGuide = {
      id: generateId('gsmi'),
      gsmiNumber: gsmiNumber.trim(),
      siniganCode: siniganCode.trim() || farm.siniganFarmCode,
      date,
      originFarmName: farm.name,
      destinationFarmName: destinationFarm.trim(),
      destinationMunicipality: destinationMuni.trim() || undefined,
      transporterName: transporter.trim() || undefined,
      vehiclePlate: plate.trim().toUpperCase() || undefined,
      animalTags: selectedTags,
      purpose,
      notes: notes.trim() || undefined,
    };
    await saveEntityWithOutbox(db.farms, 'farm', 'update', {
      ...farm,
      icaGuides: [...guides, guide],
      updatedAt: Date.now(),
    });
    setGsmiNumber('');
    setDestinationFarm('');
    setSelectedTags([]);
    setNotes('');
    setFeedback(`Guía GSMI ${guide.gsmiNumber} registrada correctamente.`);
    onRefresh();
  };

  const handleExportPdf = () => {
    exportTableToPdf({
      title: 'Trazabilidad y Guías GSMI (ICA / SINIGAN)',
      subtitle: `Código RSPP/SINIGAN: ${farm?.siniganFarmCode || 'Sin configurar'}`,
      farmName: farm?.name || 'Hacienda',
      columns: ['N° GSMI', 'Fecha', 'Propósito', 'Destino', 'Transportador / Placa', 'Chapetas'],
      rows: guides.map(g => [
        g.gsmiNumber,
        g.date,
        PURPOSE_LABELS[g.purpose],
        `${g.destinationFarmName}${g.destinationMunicipality ? ` (${g.destinationMunicipality})` : ''}`,
        `${g.transporterName || '—'} ${g.vehiclePlate || ''}`.trim(),
        g.animalTags.join(', ') || 'Sin detalle',
      ]),
    });
  };

  return (
    <div className="space-y-5 text-xs">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg sm:text-xl font-bold text-[#173B33] flex items-center gap-2">
            <FileCheck2 className="w-5 h-5 text-[#2F5D3A]" />
            <span>Trazabilidad Colombia — ICA / SINIGAN y Guías GSMI</span>
          </h2>
          <p className="text-xs text-[#6B7A74]">
            Registro Sanitario de Predio Pecuario (RSPP) y archivo documental de Guías Sanitarias de Movilización Interna
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportPdf}
          disabled={guides.length === 0}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[10px] bg-[#FFFDF9] border border-[#E8E0D0] text-[#173B33] font-semibold disabled:opacity-40 self-start"
        >
          <FileText className="w-3.5 h-3.5 text-[#C8602F]" />
          <span>Exportar PDF</span>
        </button>
      </div>

      {feedback && (
        <div className="p-3 rounded-[12px] bg-[#EEF4E3] border border-[#C5D9A3] text-[#2F5D3A] font-semibold flex items-center gap-2">
          <Check className="w-4 h-4" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Predio RSPP / SINIGAN Code */}
      <form
        onSubmit={handleSaveSiniganCode}
        className="bg-[#FFFDF9] border border-[#E8E0D0] rounded-[18px] p-4 flex flex-col sm:flex-row sm:items-end gap-3"
      >
        <div className="flex-1">
          <label className="block font-bold text-[#173B33] mb-1 flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-[#0F3D36]" />
            <span>Código RSPP / SINIGAN del Predio ({farm?.name || 'Predio'})</span>
          </label>
          <input
            type="text"
            value={siniganCode}
            onChange={e => setSiniganCode(e.target.value)}
            placeholder="Ej: 15842-00142-ICA"
            className="w-full px-3 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px] font-mono"
          />
        </div>
        <button
          type="submit"
          className="px-4 py-2 rounded-[10px] bg-[#0F3D36] text-[#FFFDF9] font-bold shrink-0"
        >
          Guardar código predio
        </button>
      </form>

      {/* New GSMI Form */}
      <form
        onSubmit={handleCreateGuide}
        className="bg-[#FFFDF9] border border-[#E8E0D0] rounded-[20px] p-4 sm:p-5 space-y-3"
      >
        <h3 className="font-display text-sm font-bold text-[#173B33] flex items-center gap-1.5">
          <Truck className="w-4 h-4 text-[#C8602F]" />
          <span>Registrar Guía Sanitaria de Movilización Interna (GSMI)</span>
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <input
            type="text"
            value={gsmiNumber}
            onChange={e => setGsmiNumber(e.target.value)}
            placeholder="N° Guía GSMI * (ej. GSMI-2026-9941)"
            className="px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px]"
            required
          />
          <input
            type="date"
            value={date}
            onChange={e => setDate(e.target.value)}
            className="px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px]"
          />
          <select
            value={purpose}
            onChange={e => setPurpose(e.target.value as IcaMobilizationGuide['purpose'])}
            className="px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px]"
          >
            {Object.entries(PURPOSE_LABELS).map(([k, lbl]) => (
              <option key={k} value={k}>
                {lbl}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
          <input
            type="text"
            value={destinationFarm}
            onChange={e => setDestinationFarm(e.target.value)}
            placeholder="Predio / Frigorífico destino *"
            className="px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px]"
            required
          />
          <input
            type="text"
            value={destinationMuni}
            onChange={e => setDestinationMuni(e.target.value)}
            placeholder="Municipio (ej. Chiquinquirá)"
            className="px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px]"
          />
          <input
            type="text"
            value={transporter}
            onChange={e => setTransporter(e.target.value)}
            placeholder="Conductor / Transportador"
            className="px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px]"
          />
          <input
            type="text"
            value={plate}
            onChange={e => setPlate(e.target.value)}
            placeholder="Placa vehículo (ej. WXY-123)"
            className="px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px] uppercase"
          />
        </div>

        {activeAnimals.length > 0 && (
          <div className="space-y-1.5">
            <span className="font-semibold text-[#173B33] block">
              Animales incluidos ({selectedTags.length} seleccionados):
            </span>
            <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
              {activeAnimals.map(a => {
                const picked = selectedTags.includes(a.earTagCode);
                return (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => toggleTag(a.earTagCode)}
                    className={`px-2 py-1 rounded-[8px] border text-[11px] font-semibold ${
                      picked
                        ? 'bg-[#0F3D36] text-[#FFFDF9] border-[#0F3D36]'
                        : 'bg-[#FAF6EF] border-[#E8E0D0] text-[#173B33]'
                    }`}
                  >
                    {a.earTagCode}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={notes}
            onChange={e => setNotes(e.target.value)}
            placeholder="Observaciones de movilización..."
            className="flex-1 px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px]"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-[10px] bg-[#C8602F] hover:bg-[#B15226] text-[#FFFDF9] font-bold shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Registrar guía GSMI</span>
          </button>
        </div>
      </form>

      {/* Guides History */}
      <div className="bg-[#FFFDF9] border border-[#E8E0D0] rounded-[18px] p-4 space-y-2">
        <h3 className="font-bold text-[#173B33]">Historial de Guías GSMI ({guides.length})</h3>
        {guides.length === 0 ? (
          <p className="text-[#6B7A74] italic py-4 text-center">
            No hay guías sanitarias de movilización registradas en este predio.
          </p>
        ) : (
          [...guides].reverse().map(g => (
            <div
              key={g.id}
              className="p-3 rounded-[12px] bg-[#FAF6EF] border border-[#E8E0D0] flex flex-col sm:flex-row sm:items-center justify-between gap-2"
            >
              <div>
                <span className="font-mono font-bold text-[#173B33]">{g.gsmiNumber}</span>{' '}
                <span className="px-2 py-0.5 rounded bg-[#EEF4E3] text-[#2F5D3A] font-semibold text-[10px]">
                  {PURPOSE_LABELS[g.purpose]}
                </span>
                <span className="text-[11px] text-[#6B7A74] block mt-0.5">
                  {g.date} · Destino: <strong>{g.destinationFarmName}</strong>
                  {g.destinationMunicipality ? ` (${g.destinationMunicipality})` : ''}
                  {g.vehiclePlate ? ` · Placa ${g.vehiclePlate}` : ''}
                </span>
              </div>
              <span className="font-semibold text-[#173B33]">
                {g.animalTags.length} animales ({g.animalTags.slice(0, 4).join(', ')}
                {g.animalTags.length > 4 ? '…' : ''})
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
};

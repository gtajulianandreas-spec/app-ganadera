import React, { useMemo, useState } from 'react';
import {
  Package,
  Plus,
  Snowflake,
  AlertTriangle,
  ArrowUpCircle,
  ArrowDownCircle,
  X,
  Calendar,
} from 'lucide-react';
import type { Farm } from '../../types/animal';
import type { InventoryCategory, InventoryItem } from '../../types/operations';
import { db } from '../../db';
import { saveEntityWithOutbox } from '../../db/mutations';
import { useToast } from '../../context/ToastContext';
import { applyInventoryMovement } from '../../services/inventoryService';
import { generateId } from '../../utils/id';
import { formatSaveError } from '../../utils/saveError';

interface InventoryDashboardProps {
  items: InventoryItem[];
  farm?: Farm;
  currentFarmId: string;
  onRefresh: () => void;
}

const CATEGORY_LABELS: Record<InventoryCategory, string> = {
  medicine: 'Medicamento',
  vaccine: 'Vacuna / Biológico',
  concentrate: 'Concentrado',
  mineral_salt: 'Sal mineralizada',
  supplement: 'Suplemento',
  fertilizer: 'Fertilizante / Enmienda',
  fuel: 'Combustible',
  semen_straw: 'Pajilla de semen',
  embryo: 'Embrión FIV / TE',
  other: 'Otro insumo',
};

export const InventoryDashboard: React.FC<InventoryDashboardProps> = ({
  items,
  farm,
  currentFarmId,
  onRefresh,
}) => {
  const { showToast } = useToast();
  const [subTab, setSubTab] = useState<'supplies' | 'genetics'>('supplies');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Create form state
  const [name, setName] = useState('');
  const [category, setCategory] = useState<InventoryCategory>('medicine');
  const [unit, setUnit] = useState('dosis');
  const [stock, setStock] = useState('10');
  const [minStock, setMinStock] = useState('3');
  const [unitCost, setUnitCost] = useState('18000');
  const [batchNumber, setBatchNumber] = useState('');
  const [expirationDate, setExpirationDate] = useState('');
  const [supplier, setSupplier] = useState('');
  const [sireName, setSireName] = useState('');
  const [breed, setBreed] = useState('');
  const [tankCanister, setTankCanister] = useState('');

  // Quick movement state
  const [movQtyByItem, setMovQtyByItem] = useState<Record<string, string>>({});

  const currency = farm?.currency || 'COP';
  const todayStr = new Date().toISOString().split('T')[0];
  const next30Str = useMemo(() => {
    const d = new Date(`${todayStr}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + 30);
    return d.toISOString().split('T')[0];
  }, [todayStr]);

  const suppliesItems = useMemo(
    () => items.filter(i => i.category !== 'semen_straw' && i.category !== 'embryo'),
    [items]
  );
  const geneticItems = useMemo(
    () => items.filter(i => i.category === 'semen_straw' || i.category === 'embryo'),
    [items]
  );
  const visibleItems = subTab === 'supplies' ? suppliesItems : geneticItems;

  const stats = useMemo(() => {
    const totalValue = items.reduce(
      (sum, i) => sum + (i.stock || 0) * (i.unitCost || 0),
      0
    );
    const lowStock = items.filter(i => i.stock <= i.minStock).length;
    const expiring = items.filter(
      i => i.expirationDate && i.expirationDate <= next30Str
    ).length;
    return { totalValue, lowStock, expiring };
  }, [items, next30Str]);

  const handleCreateItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const targetFarmId = currentFarmId !== 'all' ? currentFarmId : farm?.id || 'farm-1';
    const initialStock = Math.max(0, Number(stock) || 0);
    const parsedCost = unitCost ? Number(unitCost) : undefined;
    const id = generateId('inv');

    const newItem: InventoryItem = {
      id,
      farmId: targetFarmId,
      name: name.trim(),
      category,
      unit: unit.trim() || 'und',
      stock: initialStock,
      minStock: Math.max(0, Number(minStock) || 0),
      unitCost: parsedCost,
      batchNumber: batchNumber.trim() || undefined,
      expirationDate: expirationDate || undefined,
      supplier: supplier.trim() || undefined,
      sireName:
        category === 'semen_straw' || category === 'embryo'
          ? sireName.trim() || undefined
          : undefined,
      breed:
        category === 'semen_straw' || category === 'embryo'
          ? breed.trim() || undefined
          : undefined,
      tankCanister:
        category === 'semen_straw' || category === 'embryo'
          ? tankCanister.trim() || undefined
          : undefined,
      movements:
        initialStock > 0
          ? [
              {
                id: generateId('mov'),
                date: todayStr,
                type: 'in',
                quantity: initialStock,
                unitCost: parsedCost,
                notes: 'Inventario inicial',
              },
            ]
          : [],
      updatedAt: Date.now(),
    };

    try {
      const itemToSave: InventoryItem = {
        ...newItem,
        version: 1,
      };
      await saveEntityWithOutbox(db.inventoryItems, 'inventory', 'create', itemToSave);
      setName('');
      setBatchNumber('');
      setExpirationDate('');
      setSireName('');
      setBreed('');
      setIsModalOpen(false);
      const msg = `"${newItem.name}" agregado al inventario (${newItem.stock} ${newItem.unit}).`;
      setFeedback(msg);
      showToast(msg);
      onRefresh();
    } catch (err) {
      const msg = formatSaveError(err, 'No se pudo guardar el insumo.');
      setFeedback(msg);
      showToast(msg, 'error');
    }
  };

  const handleQuickMovement = async (item: InventoryItem, type: 'in' | 'out') => {
    const raw = Number(movQtyByItem[item.id] || '1');
    if (!Number.isFinite(raw) || raw <= 0) return;

    const res = applyInventoryMovement(item, {
      id: generateId('mov'),
      date: todayStr,
      type,
      quantity: raw,
      notes: type === 'in' ? 'Entrada / compra manual' : 'Salida / consumo manual',
    });

    if (res.applied) {
      try {
        await saveEntityWithOutbox(db.inventoryItems, 'inventory', 'update', {
          ...res.item,
          version: (item.version || 1) + 1,
        });
        setMovQtyByItem(prev => ({ ...prev, [item.id]: '1' }));
        const msg = `${type === 'in' ? 'Ingreso' : 'Salida'} de ${raw} ${item.unit} en "${item.name}". Stock: ${res.item.stock}.`;
        setFeedback(msg);
        showToast(msg);
        onRefresh();
      } catch (err) {
        const msg = formatSaveError(err, 'No se pudo registrar el movimiento de inventario.');
        setFeedback(msg);
        showToast(msg, 'error');
      }
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg sm:text-xl font-bold text-[#173B33]">
            Almacén de Insumos y Termo Genético
          </h2>
          <p className="text-xs text-[#6B7A74]">
            Control de medicamentos, vacunas, concentrados, sales mineralizadas, fertilizantes y pajillas/embriones
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setCategory(subTab === 'genetics' ? 'semen_straw' : 'medicine');
            setUnit(subTab === 'genetics' ? 'pajilla' : 'dosis');
            setIsModalOpen(true);
          }}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[10px] bg-[#C8602F] hover:bg-[#B15226] text-[#FFFDF9] text-xs font-bold shadow-2xs self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>{subTab === 'genetics' ? 'Ingresar pajilla / embrión' : 'Registrar insumo'}</span>
        </button>
      </div>

      {feedback && (
        <div className="p-3 rounded-[12px] bg-[#EEF4E3] border border-[#C5D9A3] text-xs font-semibold text-[#2F5D3A] flex items-center justify-between">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback(null)}>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-[#FFFDF9] border border-[#E8E0D0] rounded-[16px] p-4">
          <span className="text-[11px] font-semibold text-[#6B7A74]">Ítems en catálogo</span>
          <p className="font-display text-xl font-bold text-[#173B33] mt-1 tabular-nums">
            {items.length} ({geneticItems.length} genética)
          </p>
        </div>
        <div className="bg-[#FFFDF9] border border-[#E8E0D0] rounded-[16px] p-4">
          <span className="text-[11px] font-semibold text-[#6B7A74]">Valorizado bodega</span>
          <p className="font-display text-xl font-bold text-[#173B33] mt-1 tabular-nums">
            {currency} {Math.round(stats.totalValue).toLocaleString('es-CO')}
          </p>
        </div>
        <div className="bg-[#FFFDF9] border border-[#E8E0D0] rounded-[16px] p-4">
          <span className="text-[11px] font-semibold text-[#6B7A74]">Alertas stock mínimo</span>
          <p className={`font-display text-xl font-bold mt-1 tabular-nums ${stats.lowStock > 0 ? 'text-[#C8602F]' : 'text-[#2F5D3A]'}`}>
            {stats.lowStock} ítems
          </p>
        </div>
        <div className="bg-[#FFFDF9] border border-[#E8E0D0] rounded-[16px] p-4">
          <span className="text-[11px] font-semibold text-[#6B7A74]">Próximos a vencer (≤30d)</span>
          <p className={`font-display text-xl font-bold mt-1 tabular-nums ${stats.expiring > 0 ? 'text-[#9B3321]' : 'text-[#2F5D3A]'}`}>
            {stats.expiring} lotes
          </p>
        </div>
      </div>

      {/* Sub-tabs */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setSubTab('supplies')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[11px] text-xs font-bold border ${
            subTab === 'supplies'
              ? 'bg-[#0F3D36] text-[#FFFDF9] border-[#0F3D36]'
              : 'bg-[#FFFDF9] text-[#173B33] border-[#E8E0D0]'
          }`}
        >
          <Package className="w-3.5 h-3.5" />
          <span>Bodega e Insumos ({suppliesItems.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('genetics')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[11px] text-xs font-bold border ${
            subTab === 'genetics'
              ? 'bg-[#0F3D36] text-[#FFFDF9] border-[#0F3D36]'
              : 'bg-[#FFFDF9] text-[#173B33] border-[#E8E0D0]'
          }`}
        >
          <Snowflake className="w-3.5 h-3.5" />
          <span>Termo Genético — Pajillas y Embriones ({geneticItems.length})</span>
        </button>
      </div>

      {/* Items List */}
      {visibleItems.length === 0 ? (
        <div className="bg-[#FFFDF9] border border-[#E8E0D0] rounded-[20px] p-8 text-center space-y-2">
          <Package className="w-10 h-10 text-[#2F5D3A] mx-auto" />
          <p className="font-bold text-sm text-[#173B33]">
            {subTab === 'genetics'
              ? 'No hay pajillas ni embriones registrados en el termo'
              : 'Tu almacén de insumos está vacío'}
          </p>
          <p className="text-xs text-[#6B7A74]">
            Registra existencias para descontarlas automáticamente desde Sanidad y Reproducción.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {visibleItems.map(item => {
            const isLow = item.stock <= item.minStock;
            const isExpiring = item.expirationDate && item.expirationDate <= next30Str;
            return (
              <div
                key={item.id}
                className="bg-[#FFFDF9] border border-[#E8E0D0] rounded-[16px] p-4 space-y-3 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#2F5D3A]">
                      {CATEGORY_LABELS[item.category]}
                    </span>
                    <h3 className="font-bold text-sm text-[#173B33]">{item.name}</h3>
                    {item.sireName && (
                      <p className="text-[11px] text-[#6B7A74]">
                        Toro/Donante: <strong>{item.sireName}</strong>
                        {item.breed ? ` · ${item.breed}` : ''}
                        {item.tankCanister ? ` · Canastilla ${item.tankCanister}` : ''}
                      </p>
                    )}
                    <div className="flex flex-wrap gap-2 text-[11px] text-[#6B7A74] mt-1">
                      {item.batchNumber && <span>Lote: {item.batchNumber}</span>}
                      {item.expirationDate && (
                        <span className={isExpiring ? 'text-[#9B3321] font-bold' : ''}>
                          <Calendar className="w-3 h-3 inline mr-0.5" />
                          Vence: {item.expirationDate}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="text-right">
                    <span
                      className={`inline-block px-2.5 py-1 rounded-full font-bold tabular-nums ${
                        isLow
                          ? 'bg-[#FBE4DF] text-[#9B3321]'
                          : 'bg-[#EEF4E3] text-[#2F5D3A]'
                      }`}
                    >
                      {item.stock} {item.unit}
                    </span>
                    <span className="block text-[10px] text-[#6B7A74] mt-1">
                      Mín: {item.minStock} {item.unit}
                    </span>
                  </div>
                </div>

                {isLow && (
                  <div className="p-2 rounded-[9px] bg-[#FDF3DC] text-[#7D5708] text-[11px] font-semibold flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>Stock igual o inferior al mínimo configurado.</span>
                  </div>
                )}

                <div className="flex items-center gap-2 pt-2 border-t border-[#E8E0D0]">
                  <input
                    type="number"
                    min="0.5"
                    step="0.5"
                    value={movQtyByItem[item.id] ?? '1'}
                    onChange={e =>
                      setMovQtyByItem(prev => ({ ...prev, [item.id]: e.target.value }))
                    }
                    aria-label={`Cantidad movimiento ${item.name}`}
                    className="w-20 px-2 py-1.5 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[8px] font-bold tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={() => handleQuickMovement(item, 'in')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[8px] bg-[#EEF4E3] text-[#2F5D3A] font-bold hover:bg-[#DDEBC8]"
                  >
                    <ArrowUpCircle className="w-3.5 h-3.5" /> Entrada
                  </button>
                  <button
                    type="button"
                    onClick={() => handleQuickMovement(item, 'out')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[8px] bg-[#FBE4DF] text-[#9B3321] font-bold"
                  >
                    <ArrowDownCircle className="w-3.5 h-3.5" /> Salida
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Item Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#FFFDF9] rounded-[20px] border border-[#E8E0D0] shadow-xl max-w-lg w-full max-h-[92vh] overflow-y-auto p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[#E8E0D0] pb-3">
              <h3 className="font-display text-base font-bold text-[#173B33]">
                {subTab === 'genetics' ? 'Ingresar al Termo Genético' : 'Registrar Insumo en Bodega'}
              </h3>
              <button type="button" onClick={() => setIsModalOpen(false)} className="text-[#6B7A74]">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateItem} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[#173B33] mb-1">Nombre *</label>
                  <input
                    type="text"
                    value={name}
                    onChange={e => setName(e.target.value)}
                    placeholder={subTab === 'genetics' ? 'Ej: Pajilla Holstein Kingpin' : 'Ej: Ivermectina 1% / Aftogan'}
                    className="w-full px-3 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px]"
                    required
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#173B33] mb-1">Categoría</label>
                  <select
                    value={category}
                    onChange={e => setCategory(e.target.value as InventoryCategory)}
                    className="w-full px-3 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px]"
                  >
                    {Object.entries(CATEGORY_LABELS).map(([k, lbl]) => (
                      <option key={k} value={k}>
                        {lbl}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {(category === 'semen_straw' || category === 'embryo') && (
                <div className="grid grid-cols-3 gap-2 p-2.5 rounded-[12px] bg-[#EEF4E3]/60 border border-[#C5D9A3]">
                  <input
                    type="text"
                    value={sireName}
                    onChange={e => setSireName(e.target.value)}
                    placeholder="Toro / Donante"
                    className="px-2 py-1.5 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[8px]"
                  />
                  <input
                    type="text"
                    value={breed}
                    onChange={e => setBreed(e.target.value)}
                    placeholder="Raza (Holstein...)"
                    className="px-2 py-1.5 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[8px]"
                  />
                  <input
                    type="text"
                    value={tankCanister}
                    onChange={e => setTankCanister(e.target.value)}
                    placeholder="Termo / Canastilla"
                    className="px-2 py-1.5 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[8px]"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div>
                  <label className="block font-semibold mb-1">Stock inicial</label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={stock}
                    onChange={e => setStock(e.target.value)}
                    className="w-full px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px] tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Stock mínimo</label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={minStock}
                    onChange={e => setMinStock(e.target.value)}
                    className="w-full px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px] tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Unidad</label>
                  <input
                    type="text"
                    value={unit}
                    onChange={e => setUnit(e.target.value)}
                    placeholder="dosis / bulto / kg"
                    className="w-full px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px]"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Costo unit. ({currency})</label>
                  <input
                    type="number"
                    min="0"
                    value={unitCost}
                    onChange={e => setUnitCost(e.target.value)}
                    className="w-full px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px] tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  type="text"
                  value={batchNumber}
                  onChange={e => setBatchNumber(e.target.value)}
                  placeholder="Lote fabricante"
                  className="px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px]"
                />
                <input
                  type="date"
                  value={expirationDate}
                  onChange={e => setExpirationDate(e.target.value)}
                  className="px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px]"
                />
                <input
                  type="text"
                  value={supplier}
                  onChange={e => setSupplier(e.target.value)}
                  placeholder="Proveedor"
                  className="px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-[#E8E0D0]">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-[10px] border border-[#E8E0D0] text-[#6B7A74] font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-[10px] bg-[#C8602F] hover:bg-[#B15226] text-[#FFFDF9] font-bold"
                >
                  Guardar en inventario
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

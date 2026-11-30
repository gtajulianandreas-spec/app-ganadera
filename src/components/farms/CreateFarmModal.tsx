import React, { useState, useEffect } from 'react';
import { X, Building2, MapPin, User, Ruler, DollarSign, Check } from 'lucide-react';
import type { Farm } from '../../types/animal';
import { db } from '../../db';
import { saveEntityWithOutbox } from '../../db/mutations';
import { generateId } from '../../utils/id';

interface CreateFarmModalProps {
  farmToEdit?: Farm | null;
  isOnboardingStep?: boolean;
  onClose: () => void;
  onCreated: (savedFarm: Farm) => void;
}

export const CreateFarmModal: React.FC<CreateFarmModalProps> = ({
  farmToEdit = null,
  isOnboardingStep = false,
  onClose,
  onCreated
}) => {
  const isEditing = Boolean(farmToEdit);

  const [name, setName] = useState(farmToEdit?.name || '');
  const [ownerName, setOwnerName] = useState(farmToEdit?.ownerName || '');
  const [location, setLocation] = useState(farmToEdit?.location || '');
  const [country, setCountry] = useState(farmToEdit?.country || 'Colombia');
  const [areaHectares, setAreaHectares] = useState(
    farmToEdit?.areaHectares !== undefined ? String(farmToEdit.areaHectares) : '150'
  );
  const [currency, setCurrency] = useState(farmToEdit?.currency || 'USD');
  const [purpose, setPurpose] = useState<Farm['purpose']>(farmToEdit?.purpose || 'dual_purpose');
  const [cattleBreedDefault, setCattleBreedDefault] = useState(
    farmToEdit?.cattleBreedDefault || 'Girolando / Brahman'
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (farmToEdit) {
      setName(farmToEdit.name || '');
      setOwnerName(farmToEdit.ownerName || '');
      setLocation(farmToEdit.location || '');
      setCountry(farmToEdit.country || 'Colombia');
      setAreaHectares(String(farmToEdit.areaHectares ?? 150));
      setCurrency(farmToEdit.currency || 'USD');
      setPurpose(farmToEdit.purpose || 'dual_purpose');
      setCattleBreedDefault(farmToEdit.cattleBreedDefault || 'Girolando / Brahman');
    }
  }, [farmToEdit]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('El nombre de la hacienda o finca es obligatorio.');
      return;
    }

    const now = Date.now();
    const farm: Farm = {
      ...(farmToEdit || {}),
      id: farmToEdit?.id || generateId('farm'),
      name: name.trim(),
      ownerName: ownerName.trim() || 'Propietario',
      location: location.trim() || undefined,
      country,
      currency,
      areaHectares: parseFloat(areaHectares) || 0,
      purpose,
      cattleBreedDefault: cattleBreedDefault.trim() || undefined,
      createdAt: farmToEdit?.createdAt || now,
      updatedAt: now
    };

    await saveEntityWithOutbox(db.farms, 'farm', isEditing ? 'update' : 'create', farm);
    onCreated(farm);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={isEditing ? 'Editar perfil de hacienda' : 'Registrar nueva hacienda'}
        className="bg-[#FFFDF9] rounded-[20px] border border-[#E8E0D0] shadow-xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 space-y-4"
      >
        <div className="flex items-center justify-between border-b border-[#E8E0D0] pb-3">
          <div>
            {isOnboardingStep && !isEditing && (
              <span className="inline-block mb-1 px-2.5 py-0.5 rounded-full bg-[#DDEBC8] text-[#2F5D3A] text-[10px] font-bold uppercase tracking-wider">
                Paso 1 de 2 · Configura tu finca o hato
              </span>
            )}
            <h3 className="font-display text-lg font-bold text-[#173B33] flex items-center space-x-2">
              <Building2 className="w-5 h-5 text-[#2F5D3A]" strokeWidth={1.7} />
              <span>
                {isEditing
                  ? 'Editar perfil de hacienda'
                  : isOnboardingStep
                  ? 'Crea tu primera finca o hacienda'
                  : 'Registrar nueva hacienda / finca'}
              </span>
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="text-[#6B7A74] hover:text-[#173B33] p-1 rounded-lg hover:bg-[#FAF6EF]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div className="p-3 bg-[#FBE4DF] border border-[#F2C0B6] rounded-[12px] text-xs font-semibold text-[#9B3321]">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          <div>
            <label className="block font-semibold text-[#173B33] mb-1">
              Nombre de la finca / hacienda *
            </label>
            <input
              type="text"
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder="Ej: Hacienda La Pradera..."
              className="w-full px-3 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px] text-xs text-[#173B33] focus:bg-[#FFFDF9] focus:border-[#0F3D36]"
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-[#173B33] mb-1">Propietario / Titular</label>
              <div className="relative">
                <User className="w-3.5 h-3.5 text-[#6B7A74] absolute left-2.5 top-2.5" />
                <input
                  type="text"
                  value={ownerName}
                  onChange={e => setOwnerName(e.target.value)}
                  placeholder="Nombre y apellido"
                  className="w-full pl-8 pr-3 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px] text-xs text-[#173B33]"
                />
              </div>
            </div>
            <div>
              <label className="block font-semibold text-[#173B33] mb-1">Ubicación / Municipio</label>
              <div className="relative">
                <MapPin className="w-3.5 h-3.5 text-[#6B7A74] absolute left-2.5 top-2.5" />
                <input
                  type="text"
                  value={location}
                  onChange={e => setLocation(e.target.value)}
                  placeholder="Ej: Valle de Ubaté, Cundinamarca"
                  className="w-full pl-8 pr-3 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px] text-xs text-[#173B33]"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-[#173B33] mb-1">Área (hectáreas)</label>
              <div className="relative">
                <Ruler className="w-3.5 h-3.5 text-[#6B7A74] absolute left-2.5 top-2.5" />
                <input
                  type="number"
                  step="0.5"
                  value={areaHectares}
                  onChange={e => setAreaHectares(e.target.value)}
                  className="w-full pl-8 pr-3 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px] text-xs text-[#173B33]"
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold text-[#173B33] mb-1">Propósito ganadero</label>
              <select
                value={purpose}
                onChange={e => setPurpose(e.target.value as any)}
                className="w-full px-3 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px] text-xs text-[#173B33]"
              >
                <option value="milk">Lechería especializada</option>
                <option value="beef">Ceba / Cría de carne</option>
                <option value="dual_purpose">Doble propósito</option>
                <option value="mixed">Mixto / Genética</option>
              </select>
            </div>

            <div>
              <label className="block font-semibold text-[#173B33] mb-1">Moneda</label>
              <div className="relative">
                <DollarSign className="w-3.5 h-3.5 text-[#6B7A74] absolute left-2.5 top-2.5" />
                <select
                  value={currency}
                  onChange={e => setCurrency(e.target.value)}
                  className="w-full pl-8 pr-3 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px] text-xs text-[#173B33]"
                >
                  <option value="USD">USD ($)</option>
                  <option value="COP">COP ($)</option>
                  <option value="MXN">MXN ($)</option>
                  <option value="BRL">BRL (R$)</option>
                  <option value="ARS">ARS ($)</option>
                </select>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-[#173B33] mb-1">País</label>
              <input
                type="text"
                value={country}
                onChange={e => setCountry(e.target.value)}
                className="w-full px-3 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px] text-xs text-[#173B33]"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#173B33] mb-1">Raza predominante</label>
              <input
                type="text"
                value={cattleBreedDefault}
                onChange={e => setCattleBreedDefault(e.target.value)}
                placeholder="Ej: Girolando, Brahman..."
                className="w-full px-3 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px] text-xs text-[#173B33]"
              />
            </div>
          </div>

          <div className="flex justify-end space-x-2 pt-3 border-t border-[#E8E0D0]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-[#E8E0D0] rounded-[10px] text-[#6B7A74] hover:bg-[#FAF6EF] font-semibold"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="inline-flex items-center px-4 py-2 bg-[#C8602F] hover:bg-[#B15226] text-[#FFFDF9] rounded-[10px] font-semibold shadow-2xs"
            >
              <Check className="w-4 h-4 mr-1.5" />
              {isEditing
                ? 'Guardar cambios'
                : isOnboardingStep
                ? 'Crear finca y continuar →'
                : 'Guardar hacienda'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

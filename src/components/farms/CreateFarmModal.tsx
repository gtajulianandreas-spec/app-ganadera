import React, { useState, useEffect } from 'react';
import { X, Building2, MapPin, User, Ruler, DollarSign, Check, Navigation, Loader2 } from 'lucide-react';
import type { Farm, FarmModality, FarmProductionStage, FarmPurpose } from '../../types/animal';
import { db } from '../../db';
import { saveEntityWithOutbox } from '../../db/mutations';
import { GpsService } from '../../services/gpsService';
import { convertAreaToHectares, hectaresToFanegadas } from '../../services/pastureEngine';
import { generateId } from '../../utils/id';

const STAGE_OPTIONS: Array<{ id: FarmProductionStage; label: string }> = [
  { id: 'cria', label: 'Cría' },
  { id: 'levante', label: 'Levante' },
  { id: 'ceba', label: 'Ceba' },
  { id: 'ciclo_completo', label: 'Ciclo completo' },
];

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
  const [areaUnit, setAreaUnit] = useState<'ha' | 'fanegadas'>(
    farmToEdit?.areaUnit || 'ha'
  );
  const [areaValue, setAreaValue] = useState(() => {
    const ha = farmToEdit?.areaHectares ?? 150;
    return farmToEdit?.areaUnit === 'fanegadas' ? String(hectaresToFanegadas(ha)) : String(ha);
  });
  const [currency, setCurrency] = useState(farmToEdit?.currency || 'USD');
  const [purpose, setPurpose] = useState<FarmPurpose>(farmToEdit?.purpose || 'dual_purpose');
  const [productionStages, setProductionStages] = useState<FarmProductionStage[]>(
    farmToEdit?.productionStages && farmToEdit.productionStages.length > 0
      ? farmToEdit.productionStages
      : ['ciclo_completo']
  );
  const [exploitationModality, setExploitationModality] = useState<FarmModality>(
    farmToEdit?.exploitationModality || 'convencional'
  );
  const [gestationDaysDefault, setGestationDaysDefault] = useState<string>(
    String(farmToEdit?.gestationDaysDefault ?? 285)
  );
  const [gpsLat, setGpsLat] = useState<string>(
    farmToEdit?.gpsCoordinates?.latitude !== undefined ? String(farmToEdit.gpsCoordinates.latitude) : ''
  );
  const [gpsLng, setGpsLng] = useState<string>(
    farmToEdit?.gpsCoordinates?.longitude !== undefined ? String(farmToEdit.gpsCoordinates.longitude) : ''
  );
  const [gpsLoading, setGpsLoading] = useState(false);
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
      const nextUnit = farmToEdit.areaUnit || 'ha';
      const ha = farmToEdit.areaHectares ?? 150;
      setAreaUnit(nextUnit);
      setAreaValue(nextUnit === 'fanegadas' ? String(hectaresToFanegadas(ha)) : String(ha));
      setCurrency(farmToEdit.currency || 'USD');
      setPurpose(farmToEdit.purpose || 'dual_purpose');
      setProductionStages(
        farmToEdit.productionStages && farmToEdit.productionStages.length > 0
          ? farmToEdit.productionStages
          : ['ciclo_completo']
      );
      setExploitationModality(farmToEdit.exploitationModality || 'convencional');
      setGestationDaysDefault(String(farmToEdit.gestationDaysDefault ?? 285));
      setGpsLat(
        farmToEdit.gpsCoordinates?.latitude !== undefined ? String(farmToEdit.gpsCoordinates.latitude) : ''
      );
      setGpsLng(
        farmToEdit.gpsCoordinates?.longitude !== undefined ? String(farmToEdit.gpsCoordinates.longitude) : ''
      );
      setCattleBreedDefault(farmToEdit.cattleBreedDefault || 'Girolando / Brahman');
    }
  }, [farmToEdit]);

  const toggleStage = (stageId: FarmProductionStage) => {
    setProductionStages((prev) => {
      const exists = prev.includes(stageId);
      const next = exists ? prev.filter((s) => s !== stageId) : [...prev, stageId];
      return next.length > 0 ? next : [stageId];
    });
  };

  const handleCaptureGps = async () => {
    setGpsLoading(true);
    setError(null);
    try {
      const coords = await GpsService.getCurrentLocation();
      setGpsLat(String(coords.latitude));
      setGpsLng(String(coords.longitude));
    } catch (err: any) {
      setError(err?.message || 'No se pudieron obtener coordenadas GPS.');
    } finally {
      setGpsLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('El nombre de la hacienda o finca es obligatorio.');
      return;
    }

    const parsedGestation = Number.parseInt(gestationDaysDefault, 10);
    if (!Number.isFinite(parsedGestation) || parsedGestation < 100 || parsedGestation > 400) {
      setError('Los días de gestación deben estar entre 100 y 400 días (estándar bovino: 285).');
      return;
    }

    const parsedLat = gpsLat.trim() ? Number(gpsLat) : undefined;
    const parsedLng = gpsLng.trim() ? Number(gpsLng) : undefined;
    const gpsCoordinates =
      parsedLat !== undefined &&
      parsedLng !== undefined &&
      Number.isFinite(parsedLat) &&
      Number.isFinite(parsedLng)
        ? { latitude: parsedLat, longitude: parsedLng }
        : undefined;

    const now = Date.now();
    const numericArea = parseFloat(areaValue) || 0;
    const areaHectares = convertAreaToHectares(numericArea, areaUnit);

    const farm: Farm = {
      ...(farmToEdit || {}),
      id: farmToEdit?.id || generateId('farm'),
      name: name.trim(),
      ownerName: ownerName.trim() || 'Propietario',
      location: location.trim() || undefined,
      country,
      currency,
      areaHectares,
      areaUnit,
      purpose,
      productionStages,
      exploitationModality,
      gestationDaysDefault: parsedGestation,
      gpsCoordinates,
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
              <span className="inline-block mb-1 px-2.5 py-0.5 rounded-md bg-[#EEF4E3] text-[#2F5D3A] text-xs font-medium">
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="min-w-0">
              <label className="block font-medium text-[#173B33] mb-1">Área del predio</label>
              <div className="flex items-stretch gap-2">
                <div className="relative min-w-0 flex-1">
                  <Ruler className="w-3.5 h-3.5 text-[#6B7A74] absolute left-2.5 top-2.5 pointer-events-none" strokeWidth={1.5} />
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    value={areaValue}
                    onChange={e => setAreaValue(e.target.value)}
                    className="w-full pl-8 pr-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px] text-xs text-[#173B33] tabular-nums"
                  />
                </div>
                <select
                  aria-label="Unidad de área"
                  value={areaUnit}
                  onChange={e => {
                    const nextUnit = e.target.value as 'ha' | 'fanegadas';
                    const currentHa = convertAreaToHectares(parseFloat(areaValue) || 0, areaUnit);
                    setAreaUnit(nextUnit);
                    setAreaValue(
                      nextUnit === 'fanegadas'
                        ? String(hectaresToFanegadas(currentHa))
                        : String(Number(currentHa.toFixed(2)))
                    );
                  }}
                  className="shrink-0 px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px] text-xs font-medium text-[#173B33]"
                >
                  <option value="ha">Hectáreas</option>
                  <option value="fanegadas">Fanegadas</option>
                </select>
              </div>
              <span className="block text-[11px] text-[#6B7A74] mt-1 tabular-nums">
                {areaUnit === 'fanegadas'
                  ? `≈ ${convertAreaToHectares(parseFloat(areaValue) || 0, 'fanegadas').toFixed(2)} ha`
                  : `≈ ${hectaresToFanegadas(parseFloat(areaValue) || 0).toFixed(2)} fanegadas`}
              </span>
            </div>

            <div className="min-w-0">
              <label className="block font-medium text-[#173B33] mb-1">Propósito ganadero</label>
              <select
                value={purpose}
                onChange={e => setPurpose(e.target.value as FarmPurpose)}
                className="w-full px-3 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px] text-xs text-[#173B33]"
              >
                <option value="milk">Lechería especializada</option>
                <option value="beef">Carne / Ceba</option>
                <option value="dual_purpose">Doble propósito</option>
                <option value="genetic_breeding">Producción genética</option>
                <option value="mixed">Mixto integral</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="min-w-0">
              <label className="block font-medium text-[#173B33] mb-1">Moneda</label>
              <div className="relative">
                <DollarSign className="w-3.5 h-3.5 text-[#6B7A74] absolute left-2.5 top-2.5 pointer-events-none" strokeWidth={1.5} />
                <select
                  value={currency}
                  onChange={e => setCurrency(e.target.value)}
                  className="w-full pl-8 pr-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px] text-xs text-[#173B33]"
                >
                  <option value="USD">USD ($)</option>
                  <option value="COP">COP ($)</option>
                  <option value="MXN">MXN ($)</option>
                  <option value="BRL">BRL (R$)</option>
                  <option value="ARS">ARS ($)</option>
                </select>
              </div>
            </div>
            <div className="min-w-0">
              <label className="block font-medium text-[#173B33] mb-1">País</label>
              <input
                type="text"
                value={country}
                onChange={e => setCountry(e.target.value)}
                className="w-full px-3 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px] text-xs text-[#173B33]"
              />
            </div>
            <div className="min-w-0">
              <label className="block font-medium text-[#173B33] mb-1">Raza predominante</label>
              <input
                type="text"
                value={cattleBreedDefault}
                onChange={e => setCattleBreedDefault(e.target.value)}
                placeholder="Ej: Girolando, Brahman"
                className="w-full px-3 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px] text-xs text-[#173B33]"
              />
            </div>
          </div>

          <div className="p-3 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[14px] space-y-3">
            <div>
              <span className="block font-semibold text-[#173B33] mb-1.5">
                Etapas productivas activas (combinables)
              </span>
              <div className="flex flex-wrap gap-1.5">
                {STAGE_OPTIONS.map((stage) => {
                  const selected = productionStages.includes(stage.id);
                  return (
                    <button
                      key={stage.id}
                      type="button"
                      onClick={() => toggleStage(stage.id)}
                      className={`px-2.5 py-1 rounded-[8px] font-semibold border transition-colors ${
                        selected
                          ? 'bg-[#C5D9A3] text-[#173B33] border-[#9BB677]'
                          : 'bg-[#FFFDF9] text-[#6B7A74] border-[#E8E0D0] hover:text-[#173B33]'
                      }`}
                    >
                      {stage.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-[#173B33] mb-1">Modalidad de explotación</label>
                <select
                  value={exploitationModality}
                  onChange={e => setExploitationModality(e.target.value as FarmModality)}
                  className="w-full px-3 py-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px] text-xs text-[#173B33]"
                >
                  <option value="convencional">Convencional</option>
                  <option value="intensiva">Intensiva</option>
                  <option value="extensiva">Extensiva</option>
                  <option value="silvopastoril">Silvopastoril</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-[#173B33] mb-1">
                  Días de gestación base (editable)
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min={100}
                    max={400}
                    value={gestationDaysDefault}
                    onChange={e => setGestationDaysDefault(e.target.value)}
                    className="w-20 px-2.5 py-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px] text-xs font-bold text-[#173B33] tabular-nums"
                  />
                  {[
                    { label: '285d', val: '285', title: 'Estándar ganadero' },
                    { label: '283d', val: '283', title: 'Bos taurus' },
                    { label: '292d', val: '292', title: 'Bos indicus' },
                  ].map((preset) => (
                    <button
                      key={preset.val}
                      type="button"
                      title={preset.title}
                      onClick={() => setGestationDaysDefault(preset.val)}
                      className={`px-2 py-1.5 rounded-[8px] text-[11px] font-semibold border ${
                        gestationDaysDefault === preset.val
                          ? 'bg-[#0F3D36] text-[#FFFDF9] border-[#0F3D36]'
                          : 'bg-[#FFFDF9] text-[#6B7A74] border-[#E8E0D0]'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="font-semibold text-[#173B33]">Georreferenciación del casco / predio</span>
                <button
                  type="button"
                  onClick={handleCaptureGps}
                  disabled={gpsLoading}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-[8px] bg-[#FFFDF9] border border-[#E8E0D0] text-[#0F3D36] font-semibold hover:bg-[#EEF4E3] disabled:opacity-60"
                >
                  {gpsLoading ? <Loader2 className="w-3 h-3 animate-spin" /> : <Navigation className="w-3 h-3" />}
                  <span>Capturar GPS</span>
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  step="0.000001"
                  value={gpsLat}
                  onChange={e => setGpsLat(e.target.value)}
                  placeholder="Latitud (ej. 5.3102)"
                  className="w-full px-2.5 py-1.5 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px] text-xs text-[#173B33] tabular-nums"
                />
                <input
                  type="number"
                  step="0.000001"
                  value={gpsLng}
                  onChange={e => setGpsLng(e.target.value)}
                  placeholder="Longitud (ej. -73.8141)"
                  className="w-full px-2.5 py-1.5 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px] text-xs text-[#173B33] tabular-nums"
                />
              </div>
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

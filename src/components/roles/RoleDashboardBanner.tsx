import React, { useState, useRef, useEffect } from 'react';
import {
  Briefcase,
  Dna,
  Stethoscope,
  UserCheck,
  Settings2,
  TrendingUp,
  AlertTriangle,
  Milk,
  Scale,
  ArrowLeftRight,
  Globe,
  Building2,
  Check,
  Plus,
  Pencil
} from 'lucide-react';
import type { UserRole } from '../../types/userRole';
import type { Farm } from '../../types/animal';
import { useFarmContext } from '../../context/FarmContext';
import { resolveFarmProfileCapabilities } from '../../services/farmProfileService';

interface RoleDashboardBannerProps {
  currentRole: UserRole;
  onOpenStageConfig?: () => void;
  onOpenInvestorView?: () => void;
  onSelectTab?: (tab: any) => void;
  onOpenCreateFarm?: () => void;
  onEditFarm?: (farm: Farm) => void;
  withdrawalCount?: number;
  transitionCount?: number;
}

export const RoleDashboardBanner: React.FC<RoleDashboardBannerProps> = ({
  currentRole,
  onOpenStageConfig,
  onSelectTab,
  onOpenCreateFarm,
  onEditFarm,
  withdrawalCount = 0,
  transitionCount = 0,
}) => {
  const [isFarmPickerOpen, setIsFarmPickerOpen] = useState(false);
  const pickerRef = useRef<HTMLDivElement>(null);

  let farmContext: ReturnType<typeof useFarmContext> | null = null;
  try {
    farmContext = useFarmContext();
  } catch {
    // optional fallback
  }

  const farms = farmContext?.farms || [];
  const selectedFarmId = farmContext?.selectedFarmId || 'all';
  const onSelectFarm = farmContext?.setSelectedFarmId || (() => {});
  const isGlobalView = selectedFarmId === 'all';
  const currentFarm = farms.find((f) => f.id === selectedFarmId) || farms[0];

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        setIsFarmPickerOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  if (currentRole === 'owner' || currentRole === 'admin') {
    const farmProfile = !isGlobalView && currentFarm ? resolveFarmProfileCapabilities(currentFarm) : null;
    const farmTitle = isGlobalView
      ? 'TODAS LAS HACIENDAS'
      : (currentFarm?.name || 'HACIENDA LA PRADERA').toUpperCase();
    const farmSubtitle = isGlobalView
      ? `${farms.length} fincas consolidadas · Operación integral`
      : `${currentFarm?.areaHectares || 85} ha · ${currentFarm?.location || currentFarm?.country || 'Valle de Ubaté, Cundinamarca'}${
          farmProfile ? ` · ${farmProfile.purposeLabel} (${farmProfile.modalityLabel})` : ''
        }`;

    return (
      <section
        aria-label="Resumen de hacienda"
        className="relative rounded-[20px] bg-[#EFE7D6] border border-[#E8E0D0] overflow-visible shadow-[0_2px_8px_rgba(0,0,0,0.04)]"
      >
        <div className="relative flex flex-col md:flex-row items-stretch justify-between min-h-[172px] rounded-[20px] overflow-hidden">
          {/* Left Copy */}
          <div className="relative z-10 flex flex-col justify-center px-6 sm:px-8 py-6 md:w-[58%]">
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#5B6B64]">
              {farmTitle}
            </p>
            <h2 className="font-display text-2xl sm:text-[32px] font-bold text-[#173B33] tracking-tight leading-[1.15] mt-1.5">
              Tu hato, bajo control.
            </h2>
            <p className="text-[13px] sm:text-[14px] text-[#5B6B64] font-medium mt-1.5">
              {farmSubtitle}
            </p>

            <div className="mt-4 flex flex-wrap items-center gap-2 relative w-fit" ref={pickerRef}>
              <button
                type="button"
                onClick={() => setIsFarmPickerOpen((prev) => !prev)}
                className="inline-flex items-center gap-2 h-9 px-3.5 rounded-[11px] bg-[#FAF6EF]/80 hover:bg-[#FFFDF9] border border-[#D4CBB8] text-[13px] font-semibold text-[#173B33] transition-colors cursor-pointer"
              >
                <ArrowLeftRight className="w-3.5 h-3.5 text-[#486859]" strokeWidth={1.7} />
                <span>Cambiar hacienda</span>
              </button>

              {!isGlobalView && currentFarm && onEditFarm && (
                <button
                  type="button"
                  onClick={() => onEditFarm(currentFarm)}
                  className="inline-flex items-center gap-1.5 h-9 px-3 rounded-[11px] bg-[#FAF6EF]/60 hover:bg-[#FFFDF9] border border-[#D4CBB8] text-[12px] font-semibold text-[#173B33] transition-colors cursor-pointer"
                  title="Editar perfil de esta hacienda"
                >
                  <Pencil className="w-3.5 h-3.5 text-[#486859]" strokeWidth={1.7} />
                  <span>Editar finca</span>
                </button>
              )}

              {isFarmPickerOpen && (
                <div className="absolute left-0 mt-2 w-72 bg-[#FFFDF9] rounded-2xl shadow-xl border border-[#E8E0D0] py-2 z-40">
                  <div className="px-3.5 py-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#6B7A74]">
                    Haciendas disponibles
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectFarm('all');
                      setIsFarmPickerOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-3.5 py-2 text-xs text-left hover:bg-[#FAF6EF] ${
                      isGlobalView ? 'bg-[#EEF4E3] font-semibold text-[#173B33]' : 'text-[#173B33]'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <Globe className="w-3.5 h-3.5 text-[#2F5D3A]" strokeWidth={1.6} />
                      Todas las Fincas (Global)
                    </span>
                    {isGlobalView && <Check className="w-3.5 h-3.5 text-[#2F5D3A]" />}
                  </button>
                  <div className="my-1 border-t border-[#E8E0D0]" />
                  {farms.map((farm) => {
                    const active = selectedFarmId === farm.id;
                    return (
                      <button
                        key={farm.id}
                        type="button"
                        onClick={() => {
                          onSelectFarm(farm.id);
                          setIsFarmPickerOpen(false);
                        }}
                        className={`w-full flex items-center justify-between px-3.5 py-2 text-xs text-left hover:bg-[#FAF6EF] ${
                          active ? 'bg-[#EEF4E3] font-semibold text-[#173B33]' : 'text-[#173B33]'
                        }`}
                      >
                        <span className="flex items-center gap-2 truncate">
                          <Building2 className="w-3.5 h-3.5 text-[#6B7A74] shrink-0" strokeWidth={1.6} />
                          <span className="truncate">{farm.name}</span>
                        </span>
                        {active && <Check className="w-3.5 h-3.5 text-[#2F5D3A] shrink-0" />}
                      </button>
                    );
                  })}
                  {onOpenCreateFarm && (
                    <>
                      <div className="my-1 border-t border-[#E8E0D0]" />
                      <button
                        type="button"
                        onClick={() => {
                          setIsFarmPickerOpen(false);
                          onOpenCreateFarm();
                        }}
                        className="w-full flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-[#C8602F] hover:bg-[#FAF6EF]"
                      >
                        <Plus className="w-3.5 h-3.5" strokeWidth={1.8} />
                        <span>Registrar nueva hacienda</span>
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Right Landscape Image with Smooth Left Cream Fade */}
          <div className="hidden md:block absolute inset-y-0 right-0 w-[52%] pointer-events-none select-none">
            <img
              src="/images/hacienda-banner.jpg"
              alt="Paisaje ganadero de la hacienda"
              className="w-full h-full object-cover object-center"
            />
            <div
              className="absolute inset-0"
              style={{
                background:
                  'linear-gradient(90deg, #EFE7D6 0%, rgba(239, 231, 214, 0.92) 14%, rgba(239, 231, 214, 0.35) 36%, rgba(239, 231, 214, 0) 62%)',
              }}
            />
          </div>
        </div>
      </section>
    );
  }

  return (
    <div className="rounded-[20px] border border-[#E8E0D0] bg-[#EFE7D6] text-[#173B33] p-5 shadow-[0_2px_8px_rgba(0,0,0,0.04)]">
      {currentRole === 'zootechnician' && (
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center space-x-3.5">
            <div className="w-11 h-11 rounded-xl bg-[#C9DDA8] text-[#173B33] flex items-center justify-center shrink-0">
              <Dna className="w-5 h-5" strokeWidth={1.6} />
            </div>
            <div>
              <div className="flex items-center flex-wrap gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#2F5D3A]">
                  Perfil Zootécnico
                </span>
                <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-[#FFFDF9] border border-[#E8E0D0] text-[#173B33] font-semibold">
                  Nutrición, GDP y Genética
                </span>
              </div>
              <p className="text-[13px] text-[#6B7A74] mt-1 font-medium">
                {transitionCount > 0
                  ? `${transitionCount} animales listos para transición de etapa según su edad.`
                  : 'Todas las etapas de crecimiento están al día conforme a la edad del hato.'}
              </p>
            </div>
          </div>

          <div className="flex items-center flex-wrap gap-2 w-full sm:w-auto">
            {onOpenStageConfig && (
              <button
                onClick={onOpenStageConfig}
                className="flex-1 sm:flex-none inline-flex items-center justify-center px-3.5 py-2 text-xs font-semibold rounded-[11px] bg-[#C8602F] hover:bg-[#B15226] text-[#FFFDF9] transition-colors"
              >
                <Settings2 className="w-4 h-4 mr-1.5" strokeWidth={1.6} />
                Etapas ({transitionCount})
              </button>
            )}
            {onSelectTab && (
              <button
                onClick={() => onSelectTab('weights')}
                className="flex-1 sm:flex-none inline-flex items-center justify-center px-3.5 py-2 text-xs font-semibold rounded-[11px] bg-[#FFFDF9] hover:bg-[#FAF6EF] text-[#173B33] border border-[#D4CBB8] transition-colors"
              >
                <TrendingUp className="w-4 h-4 mr-1.5 text-[#2F5D3A]" strokeWidth={1.6} />
                Curvas GDP
              </button>
            )}
          </div>
        </div>
      )}

      {currentRole === 'investor' && (
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center space-x-3.5">
            <div className="w-11 h-11 rounded-xl bg-[#C9DDA8] text-[#173B33] flex items-center justify-center shrink-0">
              <Briefcase className="w-5 h-5" strokeWidth={1.6} />
            </div>
            <div>
              <div className="flex items-center flex-wrap gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#2F5D3A]">
                  Perfil Inversionista
                </span>
                <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-[#FFFDF9] border border-[#E8E0D0] text-[#173B33] font-semibold">
                  Patrimonio y Rentabilidad
                </span>
              </div>
              <p className="text-[13px] text-[#6B7A74] mt-1 font-medium">
                Visualización financiera ejecutiva sin formularios operativos de campo.
              </p>
            </div>
          </div>

          {onSelectTab && (
            <button
              onClick={() => onSelectTab('finance')}
              className="w-full sm:w-auto inline-flex items-center justify-center px-4 py-2 text-xs font-semibold rounded-[11px] bg-[#C8602F] hover:bg-[#B15226] text-[#FFFDF9] transition-colors"
            >
              <TrendingUp className="w-4 h-4 mr-1.5" strokeWidth={1.6} />
              Ver Portafolio y Rentabilidad
            </button>
          )}
        </div>
      )}

      {currentRole === 'veterinarian' && (
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center space-x-3.5">
            <div className="w-11 h-11 rounded-xl bg-[#F9E6DD] text-[#C8602F] flex items-center justify-center shrink-0">
              <Stethoscope className="w-5 h-5" strokeWidth={1.6} />
            </div>
            <div>
              <div className="flex items-center flex-wrap gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#9E431B]">
                  Perfil Médico Veterinario
                </span>
                {withdrawalCount > 0 && (
                  <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-[#C8602F] text-[#FFFDF9] font-semibold flex items-center">
                    <AlertTriangle className="w-3 h-3 mr-1" />
                    {withdrawalCount} En Retiro
                  </span>
                )}
              </div>
              <p className="text-[13px] text-[#6B7A74] mt-1 font-medium">
                Prioridad sanitaria: control de mastitis, cuarentenas y tiempos de retiro en leche y carne.
              </p>
            </div>
          </div>

          {onSelectTab && (
            <button
              onClick={() => onSelectTab('health')}
              className="w-full sm:w-auto inline-flex items-center justify-center px-4 py-2 text-xs font-semibold rounded-[11px] bg-[#C8602F] hover:bg-[#B15226] text-[#FFFDF9] transition-colors"
            >
              Ir a Sanidad y Mastitis
            </button>
          )}
        </div>
      )}

      {currentRole === 'worker' && (
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center space-x-3.5">
            <div className="w-11 h-11 rounded-xl bg-[#C9DDA8] text-[#173B33] flex items-center justify-center shrink-0">
              <UserCheck className="w-5 h-5" strokeWidth={1.6} />
            </div>
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#2F5D3A]">
                Perfil Mayordomo / Operario
              </span>
              <p className="text-[13px] text-[#6B7A74] mt-1 font-medium">
                Registro rápido en potrero y sala de ordeño. Interfaz simplificada sin métricas contables.
              </p>
            </div>
          </div>

          {onSelectTab && (
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <button
                onClick={() => onSelectTab('milking')}
                className="flex-1 sm:flex-none inline-flex items-center justify-center px-3.5 py-2 text-xs font-semibold rounded-[11px] bg-[#C8602F] hover:bg-[#B15226] text-[#FFFDF9] transition-colors"
              >
                <Milk className="w-4 h-4 mr-1.5" strokeWidth={1.6} />
                Ordeño
              </button>
              <button
                onClick={() => onSelectTab('weights')}
                className="flex-1 sm:flex-none inline-flex items-center justify-center px-3.5 py-2 text-xs font-semibold rounded-[11px] bg-[#FFFDF9] hover:bg-[#FAF6EF] text-[#173B33] border border-[#D4CBB8] transition-colors"
              >
                <Scale className="w-4 h-4 mr-1.5 text-[#2F5D3A]" strokeWidth={1.6} />
                Pesaje
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

import React from 'react';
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
} from 'lucide-react';
import type { UserRole } from '../../types/userRole';

interface RoleDashboardBannerProps {
  currentRole: UserRole;
  onOpenStageConfig?: () => void;
  onOpenInvestorView?: () => void;
  onSelectTab?: (tab: any) => void;
  withdrawalCount?: number;
  transitionCount?: number;
}

export const RoleDashboardBanner: React.FC<RoleDashboardBannerProps> = ({
  currentRole,
  onOpenStageConfig,
  onSelectTab,
  withdrawalCount = 0,
  transitionCount = 0,
}) => {
  if (currentRole === 'admin') {
    return null;
  }

  return (
    <div className="mb-4 sm:mb-5 rounded-2xl border border-[#214C3A] bg-[#18392B] text-[#FFFDF6] p-4 sm:p-5 shadow-xs">
      {currentRole === 'zootechnician' && (
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-[#F8F2DC]/15 text-[#F8F2DC] flex items-center justify-center shrink-0 border border-[#F8F2DC]/25">
              <Dna className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center flex-wrap gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-[#F8F2DC]">
                  Perfil Zootécnico
                </span>
                <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-[#F8F2DC]/15 text-[#F8F2DC] font-semibold">
                  Nutrición, GDP y Genética
                </span>
              </div>
              <p className="text-xs text-[#F8F2DC]/80 mt-1">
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
                className="flex-1 sm:flex-none inline-flex items-center justify-center px-3.5 py-2 text-xs font-bold rounded-xl bg-[#F8F2DC] hover:bg-[#FFFDF6] text-[#18392B] transition-colors"
              >
                <Settings2 className="w-4 h-4 mr-1.5" />
                Etapas ({transitionCount})
              </button>
            )}
            {onSelectTab && (
              <button
                onClick={() => onSelectTab('weights')}
                className="flex-1 sm:flex-none inline-flex items-center justify-center px-3.5 py-2 text-xs font-semibold rounded-xl bg-[#214C3A] hover:bg-[#2c624b] text-[#FFFDF6] border border-[#F8F2DC]/20 transition-colors"
              >
                <TrendingUp className="w-4 h-4 mr-1.5 text-[#F8F2DC]" />
                Curvas GDP
              </button>
            )}
          </div>
        </div>
      )}

      {currentRole === 'investor' && (
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-[#F8F2DC]/15 text-[#F8F2DC] flex items-center justify-center shrink-0 border border-[#F8F2DC]/25">
              <Briefcase className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center flex-wrap gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-[#F8F2DC]">
                  Perfil Inversionista
                </span>
                <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-[#F8F2DC]/15 text-[#F8F2DC] font-semibold">
                  Patrimonio y Rentabilidad
                </span>
              </div>
              <p className="text-xs text-[#F8F2DC]/80 mt-1">
                Visualización financiera ejecutiva sin formularios operativos de campo.
              </p>
            </div>
          </div>

          {onSelectTab && (
            <button
              onClick={() => onSelectTab('finance')}
              className="w-full sm:w-auto inline-flex items-center justify-center px-4 py-2 text-xs font-bold rounded-xl bg-[#F8F2DC] hover:bg-[#FFFDF6] text-[#18392B] transition-colors"
            >
              <TrendingUp className="w-4 h-4 mr-1.5" />
              Ver Portafolio y Rentabilidad
            </button>
          )}
        </div>
      )}

      {currentRole === 'veterinarian' && (
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-[#F8F2DC]/15 text-[#F8F2DC] flex items-center justify-center shrink-0 border border-[#F8F2DC]/25">
              <Stethoscope className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center flex-wrap gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-[#F8F2DC]">
                  Perfil Veterinario
                </span>
                {withdrawalCount > 0 && (
                  <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-amber-300/20 text-amber-200 border border-amber-300/30 font-bold inline-flex items-center">
                    <AlertTriangle className="w-3 h-3 mr-1" />
                    {withdrawalCount} en retiro activo
                  </span>
                )}
              </div>
              <p className="text-xs text-[#F8F2DC]/80 mt-1">
                Control de dosis, vías de aplicación, sanidad y chequeos reproductivos.
              </p>
            </div>
          </div>

          <div className="flex items-center flex-wrap gap-2 w-full sm:w-auto">
            {onSelectTab && (
              <button
                onClick={() => onSelectTab('health')}
                className="flex-1 sm:flex-none inline-flex items-center justify-center px-3.5 py-2 text-xs font-bold rounded-xl bg-[#F8F2DC] hover:bg-[#FFFDF6] text-[#18392B] transition-colors"
              >
                Sanidad ({withdrawalCount})
              </button>
            )}
            {onSelectTab && (
              <button
                onClick={() => onSelectTab('reproduction')}
                className="flex-1 sm:flex-none inline-flex items-center justify-center px-3.5 py-2 text-xs font-semibold rounded-xl bg-[#214C3A] hover:bg-[#2c624b] text-[#FFFDF6] border border-[#F8F2DC]/20 transition-colors"
              >
                Secados y Partos
              </button>
            )}
          </div>
        </div>
      )}

      {currentRole === 'worker' && (
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-[#F8F2DC]/15 text-[#F8F2DC] flex items-center justify-center shrink-0 border border-[#F8F2DC]/25">
              <UserCheck className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center flex-wrap gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-[#F8F2DC]">
                  Operación de Campo
                </span>
                <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-[#F8F2DC]/15 text-[#F8F2DC] font-semibold">
                  Acceso Rápido
                </span>
              </div>
              <p className="text-xs text-[#F8F2DC]/80 mt-1">
                Registro directo de pesaje en báscula, ordeño diario y lectura RFID.
              </p>
            </div>
          </div>

          <div className="flex items-center flex-wrap gap-2 w-full sm:w-auto">
            {onSelectTab && (
              <button
                onClick={() => onSelectTab('milking')}
                className="flex-1 sm:flex-none inline-flex items-center justify-center px-3.5 py-2.5 text-xs font-bold rounded-xl bg-[#F8F2DC] hover:bg-[#FFFDF6] text-[#18392B] transition-colors"
              >
                <Milk className="w-4 h-4 mr-1.5" />
                Registrar Ordeño
              </button>
            )}
            {onSelectTab && (
              <button
                onClick={() => onSelectTab('weights')}
                className="flex-1 sm:flex-none inline-flex items-center justify-center px-3.5 py-2.5 text-xs font-semibold rounded-xl bg-[#214C3A] hover:bg-[#2c624b] text-[#FFFDF6] border border-[#F8F2DC]/20 transition-colors"
              >
                <Scale className="w-4 h-4 mr-1.5 text-[#F8F2DC]" />
                Registrar Pesaje
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

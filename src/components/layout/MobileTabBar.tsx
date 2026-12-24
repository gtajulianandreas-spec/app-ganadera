import React, { useState } from 'react';
import { isNativePlatform } from '../../services/apiConfig';
import { 
  Users, 
  GitBranch, 
  Milk, 
  Plus, 
  DollarSign, 
  Menu, 
  X, 
  Camera, 
  Scale, 
  HeartPulse, 
  MessageSquareText, 
  Database, 
  Layers, 
  Smartphone,
  ShieldCheck,
  Bell,
  Settings2,
  Share2,
  Radio,
  Dna,
  Home,
  Sprout,
  Package,
  Wheat,
  Calculator,
  FileCheck2,
  Leaf
} from 'lucide-react';
import type { AppTab } from './Sidebar';
import type { UserRole } from '../../types/userRole';
import { USER_ROLES } from '../../types/userRole';
import { useFarmContext } from '../../context/FarmContext';
import { resolveFarmProfileCapabilities } from '../../services/farmProfileService';

interface MobileTabBarProps {
  currentTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  onOpenCreateAnimal: () => void;
  onOpenVisualSearch: () => void;
  onOpenAi: () => void;
  onOpenBackup: () => void;
  onOpenBulk: () => void;
  onOpenMobileTester?: () => void;
  onOpenAlerts?: () => void;
  onOpenShare?: () => void;
  onOpenScanner?: () => void;
  currentRole?: UserRole;
  onChangeRole?: (role: UserRole) => void;
  alertCount?: number;
  counts?: {
    animals: number;
    pregnant: number;
    milking: number;
  };
}

export const MobileTabBar: React.FC<MobileTabBarProps> = ({
  currentTab,
  onSelectTab,
  onOpenCreateAnimal,
  onOpenVisualSearch,
  onOpenAi,
  onOpenBackup,
  onOpenBulk,
  onOpenMobileTester,
  onOpenAlerts,
  onOpenShare,
  onOpenScanner,
  currentRole,
  onChangeRole,
  alertCount = 0,
  counts
}) => {
  const [isActionSheetOpen, setIsActionSheetOpen] = useState(false);
  const isNative = isNativePlatform();
  const [isMoreMenuOpen, setIsMoreMenuOpen] = useState(false);

  let farmContext: ReturnType<typeof useFarmContext> | null = null;
  try {
    farmContext = useFarmContext();
  } catch {
    // optional fallback
  }

  const effectiveRole = currentRole || farmContext?.currentRole || 'admin';
  const effectiveOnChangeRole = onChangeRole || farmContext?.setCurrentRole;
  const farmProfile =
    farmContext && !farmContext.isGlobalView
      ? resolveFarmProfileCapabilities(farmContext.currentFarm)
      : null;
  const showMilkTab = !farmProfile || farmProfile.showMilk;

  return (
    <>
      {/* Bottom Bar: Visible only on mobile screens (hidden on md+) */}
      <nav aria-label="Navegación móvil" className="fixed bottom-0 left-0 right-0 z-30 bg-[#FFFDF9]/95 backdrop-blur-md border-t border-[#E8E0D0] px-2 pt-1.5 pb-1.5 flex items-end justify-around md:hidden shadow-lg safe-bottom">
        {/* Tab 1: Inicio */}
        <button
          onClick={() => {
            onSelectTab('home');
            setIsActionSheetOpen(false);
            setIsMoreMenuOpen(false);
          }}
          className={`flex flex-col items-center justify-end flex-1 py-1 min-h-[44px] transition-colors relative ${
            currentTab === 'home' ? 'text-[#0F3D36] font-semibold' : 'text-[#6B7A74]'
          }`}
        >
          <div className="relative inline-flex items-center justify-center w-6 h-6">
            <Home className="w-5 h-5" strokeWidth={1.6} />
          </div>
          <span className="text-[10px] mt-1 leading-none">Inicio</span>
        </button>

        {/* Tab 2: Ganado */}
        <button
          onClick={() => {
            onSelectTab('animals');
            setIsActionSheetOpen(false);
            setIsMoreMenuOpen(false);
          }}
          className={`flex flex-col items-center justify-end flex-1 py-1 min-h-[44px] transition-colors relative ${
            currentTab === 'animals' ? 'text-[#0F3D36] font-semibold' : 'text-[#6B7A74]'
          }`}
        >
          <div className="relative inline-flex items-center justify-center w-6 h-6">
            <Users className="w-5 h-5" strokeWidth={1.6} />
            {counts?.animals ? (
              <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 flex items-center justify-center text-[9px] font-bold bg-[#C9DDA8] text-[#173B33] rounded-full ring-2 ring-[#FFFDF9] tabular-nums">
                {counts.animals}
              </span>
            ) : null}
          </div>
          <span className="text-[10px] mt-1 leading-none">Ganado</span>
        </button>

        {/* Center Quick Action Button */}
        <div className="flex flex-col items-center justify-end flex-1 py-1">
          <button
            onClick={() => {
              setIsActionSheetOpen(true);
              setIsMoreMenuOpen(false);
            }}
            className="w-10 h-10 -mt-3 rounded-full bg-[#C8602F] hover:bg-[#B15226] text-[#FFFDF9] flex items-center justify-center shadow-md active:scale-95 transition-transform ring-4 ring-[#FFFDF9]"
            title="Acción rápida de potrero"
            aria-label="Acción rápida de potrero"
          >
            <Plus className="w-5 h-5" strokeWidth={2} />
          </button>
          <span className="text-[10px] text-[#6B7A74] font-semibold mt-1 leading-none">Acción</span>
        </div>

        {/* Tab 3: Ordeño o Pesaje según sistema productivo */}
        <button
          onClick={() => {
            onSelectTab(showMilkTab ? 'milking' : 'weights');
            setIsActionSheetOpen(false);
            setIsMoreMenuOpen(false);
          }}
          className={`flex flex-col items-center justify-end flex-1 py-1 min-h-[44px] transition-colors relative ${
            (showMilkTab ? currentTab === 'milking' : currentTab === 'weights')
              ? 'text-[#0F3D36] font-semibold'
              : 'text-[#6B7A74]'
          }`}
        >
          <div className="relative inline-flex items-center justify-center w-6 h-6">
            {showMilkTab ? (
              <>
                <Milk className="w-5 h-5" strokeWidth={1.6} />
                {counts?.milking ? (
                  <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 flex items-center justify-center text-[9px] font-bold bg-[#C9DDA8] text-[#173B33] rounded-full ring-2 ring-[#FFFDF9] tabular-nums">
                    {counts.milking}
                  </span>
                ) : null}
              </>
            ) : (
              <Scale className="w-5 h-5" strokeWidth={1.6} />
            )}
          </div>
          <span className="text-[10px] mt-1 leading-none">{showMilkTab ? 'Ordeño' : 'Pesaje'}</span>
        </button>

        {/* Tab 4: Menú Más */}
        <button
          onClick={() => {
            setIsMoreMenuOpen(true);
            setIsActionSheetOpen(false);
          }}
          className={`flex flex-col items-center justify-end flex-1 py-1 transition-colors relative ${
            isMoreMenuOpen ? 'text-[#0F3D36] font-semibold' : 'text-[#6B7A74]'
          }`}
        >
          <div className="relative inline-flex items-center justify-center w-6 h-6">
            <Menu className="w-5 h-5" strokeWidth={1.6} />
            {alertCount > 0 && (
              <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 flex items-center justify-center text-[9px] font-bold bg-[#C8602F] text-white rounded-full ring-2 ring-[#FFFDF9] tabular-nums">
                {alertCount}
              </span>
            )}
          </div>
          <span className="text-[10px] mt-1">Más</span>
        </button>
      </nav>

      {/* Floating Action Sheet Modal */}
      {isActionSheetOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex flex-col justify-end md:hidden animate-in fade-in duration-150">
          <div className="bg-white rounded-t-3xl p-5 shadow-2xl space-y-4 max-h-[80vh] overflow-y-auto safe-bottom">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="font-bold text-gray-900 text-sm">Acciones Rápidas en Potrero</h3>
              <button
                onClick={() => setIsActionSheetOpen(false)}
                className="p-1 rounded-full text-gray-400 hover:bg-gray-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                onClick={() => {
                  setIsActionSheetOpen(false);
                  onOpenVisualSearch();
                }}
                className="flex items-center space-x-3 p-3.5 rounded-2xl bg-emerald-600 text-white font-bold text-xs shadow-sm active:scale-98 transition-transform"
              >
                <Camera className="w-5 h-5 shrink-0" />
                <div className="text-left">
                  <div>Buscar por Foto</div>
                  <div className="text-[10px] font-normal text-emerald-100">Cámara o galería</div>
                </div>
              </button>

              <button
                onClick={() => {
                  setIsActionSheetOpen(false);
                  onOpenCreateAnimal();
                }}
                className="flex items-center space-x-3 p-3.5 rounded-2xl bg-ranch-600 text-white font-bold text-xs shadow-sm active:scale-98 transition-transform"
              >
                <Plus className="w-5 h-5 shrink-0" />
                <div className="text-left">
                  <div>Nuevo Animal</div>
                  <div className="text-[10px] font-normal text-ranch-100">Con foto y chapeta</div>
                </div>
              </button>

              <button
                onClick={() => {
                  setIsActionSheetOpen(false);
                  onSelectTab('milking');
                }}
                className="flex items-center space-x-3 p-3.5 rounded-2xl bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-900 font-bold text-xs transition-colors"
              >
                <Milk className="w-5 h-5 text-blue-600 shrink-0" />
                <div className="text-left">
                  <div>Registrar Ordeño</div>
                  <div className="text-[10px] font-normal text-blue-600">AM / PM por vaca</div>
                </div>
              </button>

              <button
                onClick={() => {
                  setIsActionSheetOpen(false);
                  onSelectTab('weights');
                }}
                className="flex items-center space-x-3 p-3.5 rounded-2xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 font-bold text-xs transition-colors"
              >
                <Scale className="w-5 h-5 text-amber-600 shrink-0" />
                <div className="text-left">
                  <div>Pesaje en Báscula</div>
                  <div className="text-[10px] font-normal text-amber-600">Captura Tru-Test / GDP</div>
                </div>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* "Más" Drawer Sheet (Finances, Health, Alerts, QA, Backup, AI) */}
      {isMoreMenuOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex flex-col justify-end md:hidden animate-in fade-in duration-150">
          <div className="bg-white rounded-t-3xl p-5 shadow-2xl space-y-4 max-h-[85vh] overflow-y-auto safe-bottom">
            <div className="flex items-center justify-between border-b pb-3">
              <div className="flex items-center space-x-2">
                <div className="w-7 h-7 rounded-lg bg-ranch-600 text-white font-bold flex items-center justify-center text-xs">
                  AG
                </div>
                <h3 className="font-bold text-gray-900 text-sm">Menú Principal y Módulos</h3>
              </div>
              <button
                onClick={() => setIsMoreMenuOpen(false)}
                className="p-1 rounded-full text-gray-400 hover:bg-gray-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* User Role Selector on Mobile */}
            {effectiveOnChangeRole && effectiveRole && (
              <div className="bg-gray-50 border border-gray-200 p-2.5 rounded-2xl">
                <div className="text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-2 flex items-center justify-between">
                  <span>Perfil de Usuario</span>
                  <span className="text-ranch-700 font-semibold bg-ranch-100 px-2 py-0.5 rounded-md text-[10px]">
                    {USER_ROLES[effectiveRole].shortLabel}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(Object.keys(USER_ROLES) as UserRole[]).map(roleKey => {
                    const isSelected = effectiveRole === roleKey;
                    return (
                      <button
                        key={roleKey}
                        onClick={() => effectiveOnChangeRole(roleKey)}
                        className={`py-1.5 px-1.5 rounded-[10px] text-[11px] font-medium transition-colors text-center truncate ${
                          isSelected
                            ? 'bg-ranch-600 text-white shadow-xs'
                            : 'bg-white text-gray-700 border border-gray-200 hover:bg-gray-100'
                        }`}
                      >
                        {USER_ROLES[roleKey].shortLabel}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Share & Feedback Button for Remote Testers */}
            {onOpenShare && (
              <button
                onClick={() => {
                  setIsMoreMenuOpen(false);
                  onOpenShare();
                }}
                className="w-full flex items-center justify-between p-3 rounded-xl bg-[#FAF6EF] hover:bg-[#F1EADB] border border-[#E8E0D0] text-[#173B33] text-xs transition-colors"
              >
                <div className="flex items-center space-x-3 text-left">
                  <div className="w-8 h-8 rounded-lg bg-[#FFFDF9] border border-[#E8E0D0] flex items-center justify-center text-[#6B7A74]">
                    <Share2 className="w-4 h-4" strokeWidth={1.5} />
                  </div>
                  <div>
                    <div className="font-medium text-xs">Compartir app y feedback</div>
                    <div className="text-[11px] text-[#6B7A74]">Invitar a otros ganaderos o reportar sugerencias</div>
                  </div>
                </div>
                <span className="text-[11px] font-medium text-[#6B7A74]">
                  Piloto
                </span>
              </button>
            )}

            {/* Smart Alerts Center Row */}
            {onOpenAlerts && (
              <button
                onClick={() => {
                  setIsMoreMenuOpen(false);
                  onOpenAlerts();
                }}
                className="w-full flex items-center justify-between p-3 rounded-xl bg-[#FBE4DF]/70 text-[#9B3321] border border-[#F2C0B6] font-medium text-xs"
              >
                <div className="flex items-center space-x-3">
                  <div className="w-8 h-8 rounded-lg bg-[#FFFDF9] border border-[#F2C0B6] text-[#9B3321] flex items-center justify-center">
                    <Bell className="w-4 h-4" strokeWidth={1.5} />
                  </div>
                  <div className="text-left">
                    <div>Centro de alertas</div>
                    <div className="text-[11px] font-normal text-[#9B3321]/80">Retiros, secados, partos y celos</div>
                  </div>
                </div>
                {alertCount > 0 && (
                  <span className="font-mono text-xs tabular-nums bg-[#9B3321] text-[#FFFDF9] px-2 py-0.5 rounded-md font-medium">
                    {alertCount}
                  </span>
                )}
              </button>
            )}

            {/* Universal Chip Scanner Button */}
            {onOpenScanner && (
              <button
                onClick={() => {
                  setIsMoreMenuOpen(false);
                  onOpenScanner();
                }}
                className="w-full flex items-center justify-between p-3 rounded-xl bg-[#FAF6EF] hover:bg-[#F1EADB] border border-[#E8E0D0] text-[#173B33] text-xs transition-colors"
              >
                <div className="flex items-center space-x-3 text-left">
                  <div className="w-8 h-8 rounded-lg bg-[#FFFDF9] border border-[#E8E0D0] flex items-center justify-center text-[#6B7A74]">
                    <Radio className="w-4 h-4" strokeWidth={1.5} />
                  </div>
                  <div>
                    <div className="font-medium text-xs">Lector de chip RFID y NFC</div>
                    <div className="text-[11px] text-[#6B7A74]">Escanear chapetas electrónicas o códigos QR</div>
                  </div>
                </div>
                <span className="font-mono text-[11px] text-[#6B7A74]">
                  NFC
                </span>
              </button>
            )}

            {/* QA Testing Banner Highlight */}
            {onOpenMobileTester && !isNative && (
              <button
                onClick={() => {
                  setIsMoreMenuOpen(false);
                  onOpenMobileTester();
                }}
                className="w-full flex items-center justify-between p-3 rounded-xl bg-[#FAF6EF] hover:bg-[#F1EADB] border border-[#E8E0D0] text-[#173B33] text-xs transition-colors"
              >
                <div className="flex items-center space-x-3 text-left">
                  <div className="w-8 h-8 rounded-lg bg-[#FFFDF9] border border-[#E8E0D0] flex items-center justify-center text-[#6B7A74]">
                    <Smartphone className="w-4 h-4" strokeWidth={1.5} />
                  </div>
                  <div>
                    <div className="font-medium text-xs">Pruebas móviles y QA</div>
                    <div className="text-[11px] text-[#6B7A74]">Simulador de señal rural, RFID y báscula</div>
                  </div>
                </div>
                <span className="font-mono text-[11px] text-[#6B7A74]">
                  QA
                </span>
              </button>
            )}

            {/* AI Assistant */}
            <button
              onClick={() => {
                setIsMoreMenuOpen(false);
                onOpenAi();
              }}
              className="w-full flex items-center space-x-3 p-3 rounded-xl bg-[#EEF4E3] text-[#173B33] border border-[#C9DDA8] font-medium text-xs text-left"
            >
              <MessageSquareText className="w-4 h-4 text-[#2F5D3A] shrink-0" strokeWidth={1.5} />
              <div>
                <div>Asistente IA ganadero</div>
                <div className="text-[11px] font-normal text-[#486859]">Consultas del hato y zootecnia</div>
              </div>
            </button>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <button
                onClick={() => {
                  setIsMoreMenuOpen(false);
                  onSelectTab('pastures');
                }}
                className="flex items-center space-x-2.5 p-3 rounded-xl bg-gray-50 hover:bg-gray-100 border border-gray-200 text-gray-800 font-semibold text-left"
              >
                <Sprout className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>Potreros y Praderas</span>
              </button>

              <button
                onClick={() => {
                  setIsMoreMenuOpen(false);
                  onSelectTab('reproduction');
                }}
                className="flex items-center space-x-2.5 p-3 rounded-xl bg-gray-50 hover:bg-gray-100 border border-gray-200 text-gray-800 font-semibold text-left"
              >
                <GitBranch className="w-4 h-4 text-teal-700 shrink-0" />
                <span>Reproducción</span>
              </button>

              <button
                onClick={() => {
                  setIsMoreMenuOpen(false);
                  onSelectTab('finance');
                }}
                className="flex items-center space-x-2.5 p-3 rounded-xl bg-gray-50 hover:bg-gray-100 border border-gray-200 text-gray-800 font-semibold text-left"
              >
                <DollarSign className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Finanzas y Margen</span>
              </button>

              <button
                onClick={() => {
                  setIsMoreMenuOpen(false);
                  onSelectTab('health');
                }}
                className="flex items-center space-x-2.5 p-3 rounded-xl bg-gray-50 hover:bg-gray-100 border border-gray-200 text-gray-800 font-semibold text-left"
              >
                <HeartPulse className="w-4 h-4 text-rose-600 shrink-0" />
                <span>Sanidad y Retiro</span>
              </button>

              <button
                onClick={() => {
                  setIsMoreMenuOpen(false);
                  onSelectTab('weights');
                }}
                className="flex items-center space-x-2.5 p-3 rounded-xl bg-gray-50 hover:bg-gray-100 border border-gray-200 text-gray-800 font-semibold text-left"
              >
                <Scale className="w-4 h-4 text-amber-600 shrink-0" />
                <span>Pesaje y Ceba</span>
              </button>

              <button
                onClick={() => {
                  setIsMoreMenuOpen(false);
                  onSelectTab('inventory');
                }}
                className="flex items-center space-x-2.5 p-3 rounded-xl bg-gray-50 hover:bg-gray-100 border border-gray-200 text-gray-800 font-semibold text-left"
              >
                <Package className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>Almacén y Genética</span>
              </button>

              <button
                onClick={() => {
                  setIsMoreMenuOpen(false);
                  onSelectTab('nutrition');
                }}
                className="flex items-center space-x-2.5 p-3 rounded-xl bg-gray-50 hover:bg-gray-100 border border-gray-200 text-gray-800 font-semibold text-left"
              >
                <Wheat className="w-4 h-4 text-amber-700 shrink-0" />
                <span>Nutrición y Tareas</span>
              </button>

              <button
                onClick={() => {
                  setIsMoreMenuOpen(false);
                  onSelectTab('calculators');
                }}
                className="flex items-center space-x-2.5 p-3 rounded-xl bg-gray-50 hover:bg-gray-100 border border-gray-200 text-gray-800 font-semibold text-left"
              >
                <Calculator className="w-4 h-4 text-teal-700 shrink-0" />
                <span>Calculadoras</span>
              </button>

              <button
                onClick={() => {
                  setIsMoreMenuOpen(false);
                  onSelectTab('compliance');
                }}
                className="flex items-center space-x-2.5 p-3 rounded-xl bg-gray-50 hover:bg-gray-100 border border-gray-200 text-gray-800 font-semibold text-left"
              >
                <FileCheck2 className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>ICA y Movilización</span>
              </button>

              <button
                onClick={() => {
                  setIsMoreMenuOpen(false);
                  onSelectTab('ecosystem');
                }}
                className="flex items-center space-x-2.5 p-3 rounded-xl bg-gray-50 hover:bg-gray-100 border border-gray-200 text-gray-800 font-semibold text-left"
              >
                <Leaf className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>IoT y Sostenibilidad</span>
              </button>

              <button
                onClick={() => {
                  setIsMoreMenuOpen(false);
                  onOpenBulk();
                }}
                className="flex items-center space-x-2.5 p-3 rounded-xl bg-gray-50 hover:bg-gray-100 border border-gray-200 text-gray-800 font-semibold text-left"
              >
                <Layers className="w-4 h-4 text-blue-600 shrink-0" />
                <span>Carga Masiva Excel</span>
              </button>

              <button
                onClick={() => {
                  setIsMoreMenuOpen(false);
                  onOpenBackup();
                }}
                className="flex items-center space-x-2.5 p-3 rounded-xl bg-gray-50 hover:bg-gray-100 border border-gray-200 text-gray-800 font-semibold text-left col-span-2"
              >
                <Database className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Copias de Seguridad y Respaldos Locales</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

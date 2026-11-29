import React from 'react';
import { 
  Users, 
  GitBranch, 
  Milk, 
  Scale, 
  DollarSign, 
  Layers, 
  Sparkles, 
  Database,
  HeartPulse,
  Home,
  Dna
} from 'lucide-react';

export type AppTab = 
  | 'animals'
  | 'reproduction'
  | 'milking'
  | 'weights'
  | 'zootechnician'
  | 'finance'
  | 'health'
  | 'bulk'
  | 'ai'
  | 'backup';

interface SidebarProps {
  currentTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  counts?: {
    animals: number;
    pregnant: number;
    milking: number;
  };
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentTab,
  onSelectTab,
  counts
}) => {
  const menuSections: Array<{
    title: string;
    items: Array<{
      id: AppTab;
      label: string;
      icon: React.ComponentType<{ className?: string }>;
      badge?: number;
      badgeColor?: string;
      description: string;
      special?: boolean;
    }>;
  }> = [
    {
      title: 'Operación del Hato',
      items: [
        {
          id: 'animals',
          label: 'Inventario de Ganado',
          icon: Users,
          badge: counts?.animals,
          description: 'Fichas, aretes, razas y lotes',
        },
        {
          id: 'milking',
          label: 'Producción de Leche',
          icon: Milk,
          badge: counts?.milking,
          badgeColor: 'bg-[#F8F2DC] text-[#18392B]',
          description: 'Ordeños AM/PM y curvas',
        },
        {
          id: 'weights',
          label: 'Pesaje y Ceba',
          icon: Scale,
          description: 'Básculas y ganancia diaria (GDP)',
        },
      ],
    },
    {
      title: 'Salud y Genética',
      items: [
        {
          id: 'reproduction',
          label: 'Control Reproductivo',
          icon: GitBranch,
          badge: counts?.pregnant,
          badgeColor: 'bg-amber-100 text-amber-900',
          description: 'Gestación, partos y secado',
        },
        {
          id: 'health',
          label: 'Sanidad y Mastitis',
          icon: HeartPulse,
          description: 'Vacunas y períodos de retiro',
        },
        {
          id: 'zootechnician',
          label: 'Zootecnia y Curvas',
          icon: Dna,
          description: 'GDP, lactancia y condición corporal',
        },
      ],
    },
    {
      title: 'Gestión y Herramientas',
      items: [
        {
          id: 'finance',
          label: 'Finanzas y Rentabilidad',
          icon: DollarSign,
          description: 'Costo por litro, costo/kg y margen',
        },
        {
          id: 'bulk',
          label: 'Gestión Masiva Excel',
          icon: Layers,
          description: 'Importar y exportar lotes',
        },
        {
          id: 'ai',
          label: 'Asistente IA Ganadero',
          icon: Sparkles,
          special: true,
          description: 'Diagnósticos y recomendaciones',
        },
        {
          id: 'backup',
          label: 'Respaldos y Autosave',
          icon: Database,
          description: 'Copias de seguridad locales',
        },
      ],
    },
  ];

  return (
    <aside className="w-full md:w-[264px] bg-[#FFFDF6] rounded-2xl border border-[#E2DFD5] flex flex-col shrink-0 shadow-2xs overflow-hidden self-start sticky top-20">
      <nav aria-label="Módulos de la finca" className="p-3 flex-1 space-y-4">
        {menuSections.map((section) => (
          <div key={section.title} className="space-y-1">
            <p className="px-3 pt-1 pb-1 text-[11px] font-bold uppercase tracking-wider text-[#5C6B63]">
              {section.title}
            </p>
            {section.items.map((item) => {
              const Icon = item.icon;
              const isActive = currentTab === item.id;

              return (
                <button
                  key={item.id}
                  onClick={() => onSelectTab(item.id)}
                  title={item.description}
                  aria-current={isActive ? 'page' : undefined}
                  className={`w-full text-left px-3 py-2 rounded-xl text-[13px] font-semibold transition-colors flex items-center justify-between group ${
                    isActive
                      ? 'bg-[#18392B] text-[#FFFDF6] shadow-xs'
                      : 'text-[#18392B]/85 hover:bg-[#F4F3EF] hover:text-[#18392B]'
                  }`}
                >
                  <div className="flex items-center space-x-2.5 min-w-0">
                    <Icon
                      className={`w-4 h-4 shrink-0 transition-colors ${
                        isActive
                          ? 'text-[#F8F2DC]'
                          : item.special
                          ? 'text-[#214C3A]'
                          : 'text-[#5C6B63] group-hover:text-[#18392B]'
                      }`}
                    />
                    <span className="truncate">{item.label}</span>
                  </div>

                  {item.badge !== undefined && (
                    <span
                      className={`ml-2 text-[11px] font-bold px-2 py-0.5 rounded-full tabular-nums shrink-0 ${
                        isActive
                          ? 'bg-[#F8F2DC]/20 text-[#F8F2DC]'
                          : item.badgeColor || 'bg-[#F4F3EF] text-[#18392B]'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Footer Info */}
      <div className="px-4 py-3 border-t border-[#E2DFD5] bg-[#F4F3EF]/80 text-[11px] text-[#5C6B63] flex items-center justify-between">
        <span className="font-semibold text-[#18392B] flex items-center space-x-1.5">
          <img src="/brand/muumoria-icon-128.png" alt="" aria-hidden="true" className="h-4 w-4 object-contain" />
          <span>MUUMORIA v1.0</span>
        </span>
        <span className="flex items-center text-emerald-700 font-semibold">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 mr-1.5"></span>
          Offline Ready
        </span>
      </div>
    </aside>
  );
};

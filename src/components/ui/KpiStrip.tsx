import React from 'react';

export interface KpiItem {
  label: string;
  value: React.ReactNode;
  icon: React.ReactNode;
  accent?: 'green' | 'terracotta';
  subtext?: string;
}

export interface KpiStripProps {
  items: KpiItem[];
}

export const KpiStrip: React.FC<KpiStripProps> = ({ items }) => {
  return (
    <div className="bg-[#FFFDF9] border border-[#E8E0D0] rounded-[18px] shadow-[0_2px_8px_rgba(0,0,0,0.05)] overflow-hidden">
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#E8E0D0]">
        {items.map((item, idx) => (
          <div
            key={item.label}
            className={`px-3.5 sm:px-5 py-3.5 sm:py-4 flex items-center space-x-3 ${
              idx % 2 === 1 ? 'border-l lg:border-l-0 border-[#E8E0D0]' : ''
            }`}
          >
            <div
              className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center shrink-0 ${
                item.accent === 'terracotta'
                  ? 'text-[#C8602F] bg-[#F9E6DD]/60'
                  : 'text-[#486859] bg-[#EEF4E3]/70'
              }`}
            >
              {item.icon}
            </div>
            <div className="min-w-0">
              <p className="text-[11px] sm:text-[12px] font-medium text-[#6B7A74] leading-snug">
                {item.label}
              </p>
              <p className="text-xl sm:text-[24px] font-bold text-[#173B33] tracking-tight tabular-nums leading-tight mt-0.5">
                {item.value}
              </p>
              {item.subtext && (
                <p className="text-[11px] text-[#6B7A74] truncate mt-0.5">{item.subtext}</p>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

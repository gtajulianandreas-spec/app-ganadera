import React from 'react';

export type BadgeVariant = 'success' | 'neutral' | 'warning' | 'danger' | 'terracotta' | 'cream';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
}

const BADGE_CLASSES: Record<BadgeVariant, string> = {
  success: 'bg-[#DDEBC8] text-[#2F5D3A] border border-[#C9DDA8]',
  neutral: 'bg-[#F1EADB] text-[#173B33] border border-[#E8E0D0]',
  warning: 'bg-[#FDF1D6] text-[#7A5210] border border-[#F3D99D]',
  danger: 'bg-[#FBE4DF] text-[#9B3321] border border-[#F2C0B6]',
  terracotta: 'bg-[#F9E6DD] text-[#9E431B] border border-[#EDC6B4]',
  cream: 'bg-[#FAF6EF] text-[#6B7A74] border border-[#E8E0D0]',
};

export const Badge: React.FC<BadgeProps> = ({
  variant = 'neutral',
  className = '',
  children,
  ...props
}) => {
  return (
    <span
      className={`inline-flex items-center px-2.5 py-1 rounded-[10px] text-xs font-semibold leading-none ${BADGE_CLASSES[variant]} ${className}`}
      {...props}
    >
      {children}
    </span>
  );
};

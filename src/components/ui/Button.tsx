import React from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'forest';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-[#C8602F] hover:bg-[#B15226] text-[#FFFDF9] border border-[#C8602F] shadow-2xs',
  forest:
    'bg-[#0F3D36] hover:bg-[#164C43] text-[#FFFDF9] border border-[#0F3D36] shadow-2xs',
  secondary:
    'bg-[#FFFDF9] hover:bg-[#F1EADB] text-[#173B33] border border-[#E8E0D0]',
  outline:
    'bg-transparent hover:bg-[#F1EADB]/80 text-[#173B33] border border-[#D9CEB8]',
  ghost:
    'bg-transparent hover:bg-[#F1EADB] text-[#173B33] border border-transparent',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'h-8 px-3 text-xs rounded-[10px]',
  md: 'h-10 px-4 text-[13px] rounded-[12px]',
  lg: 'h-11 px-5 text-sm rounded-[12px]',
};

export const Button: React.FC<ButtonProps> = ({
  variant = 'secondary',
  size = 'md',
  leftIcon,
  rightIcon,
  className = '',
  children,
  ...props
}) => {
  return (
    <button
      className={`inline-flex items-center justify-center gap-2 font-semibold transition-colors disabled:opacity-50 disabled:pointer-events-none cursor-pointer ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
      {...props}
    >
      {leftIcon && <span className="shrink-0 inline-flex items-center">{leftIcon}</span>}
      {children}
      {rightIcon && <span className="shrink-0 inline-flex items-center">{rightIcon}</span>}
    </button>
  );
};

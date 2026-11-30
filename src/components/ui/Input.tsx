import React from 'react';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  leftIcon?: React.ReactNode;
}

export const Input: React.FC<InputProps> = ({
  leftIcon,
  className = '',
  ...props
}) => {
  return (
    <div className="relative flex items-center w-full">
      {leftIcon && (
        <span className="absolute left-3.5 text-[#6B7A74] pointer-events-none inline-flex items-center">
          {leftIcon}
        </span>
      )}
      <input
        className={`w-full h-10 ${
          leftIcon ? 'pl-10' : 'pl-3.5'
        } pr-3.5 rounded-[12px] bg-[#FAF6EF] border border-[#E8E0D0] text-[13px] text-[#173B33] placeholder-[#6B7A74] focus:bg-[#FFFDF9] focus:border-[#0F3D36] transition-colors ${className}`}
        {...props}
      />
    </div>
  );
};

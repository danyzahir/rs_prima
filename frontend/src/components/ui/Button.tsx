import React from 'react';

export type ButtonVariant = 'primary' | 'outline' | 'dark' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  isLoading?: boolean;
  loadingText?: string;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-[linear-gradient(135deg,#065f46_0%,#0d9488_58%,#10b981_100%)] text-white shadow-[0_3px_10px_rgba(13,148,136,0.24)] border-transparent',
  dark: 'bg-slate-900 text-white border-transparent',
  danger: 'bg-[linear-gradient(135deg,#b91c1c_0%,#ef4444_100%)] text-white border-transparent',
  outline: 'bg-white text-slate-900 border-slate-300',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'h-9 px-3.5 text-[12.5px]',
  md: 'h-[42px] px-[18px] text-[13.5px]',
  lg: 'h-12 px-[22px] text-sm',
};

export const Button: React.FC<ButtonProps> = ({
  variant = 'primary',
  size = 'lg',
  fullWidth = false,
  isLoading = false,
  loadingText = 'Memproses...',
  disabled,
  className = '',
  children,
  type = 'button',
  ...rest
}) => {
  return (
    <button
      type={type}
      disabled={disabled || isLoading}
      className={[
        'inline-flex cursor-pointer items-center justify-center gap-2 rounded-[10px] border font-[inherit] font-bold transition-all duration-150 hover:enabled:-translate-y-px hover:enabled:brightness-105 disabled:cursor-not-allowed disabled:opacity-70',
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        fullWidth ? 'w-full' : '',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      {...rest}
    >
      {isLoading ? loadingText : children}
    </button>
  );
};

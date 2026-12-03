import React from 'react';

export interface BrandMarkProps {
  tone?: 'light' | 'dark';
  size?: 'sm' | 'md' | 'lg';
  showAccentDot?: boolean;
  subtitle?: string;
}

const SIZE_CLASSES: Record<'sm' | 'md' | 'lg', string> = {
  sm: 'text-[18px]',
  md: 'text-[clamp(19px,1.6vw,22px)]',
  lg: 'text-[26px]',
};

export const BrandMark: React.FC<BrandMarkProps> = ({
  tone = 'light',
  size = 'md',
  showAccentDot = true,
  subtitle,
}) => {
  return (
    <div className="inline-flex flex-col">
      <div className="relative inline-flex items-center gap-2.5">
        {showAccentDot && (
          <span
            className="pointer-events-none absolute -top-2 left-16 h-11 w-11 rounded-full bg-[#5eead4] opacity-25"
            aria-hidden="true"
          />
        )}
        <img
          src="/images/logo-prima.png"
          alt="Logo RS Prima"
          className="relative h-9 w-9 shrink-0 rounded-lg bg-white object-contain p-0.5 shadow-xs"
        />
        <span
          className={`relative font-bold tracking-[-0.02em] ${
            tone === 'light' ? 'text-white' : 'text-slate-900'
          } ${SIZE_CLASSES[size]}`}
        >
          RS Prima.
        </span>
      </div>
      {subtitle && <span className="mt-0.5 text-xs text-slate-500">{subtitle}</span>}
    </div>
  );
};

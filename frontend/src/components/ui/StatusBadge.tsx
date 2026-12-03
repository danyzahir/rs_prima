import React from 'react';

export type BadgeTone = 'teal' | 'outline' | 'amber' | 'red' | 'blue' | 'slate';

export interface StatusBadgeProps {
  tone?: BadgeTone;
  size?: 'sm' | 'md';
  children: React.ReactNode;
  className?: string;
}

const TONE_CLASSES: Record<BadgeTone, string> = {
  teal: 'bg-[linear-gradient(135deg,#065f46_0%,#0d9488_58%,#10b981_100%)] text-white',
  outline: 'border-[1.4px] border-slate-300 bg-white text-[#0d5c63]',
  amber: 'bg-[linear-gradient(135deg,#b45309_0%,#f59e0b_100%)] text-white',
  red: 'bg-[linear-gradient(135deg,#b91c1c_0%,#ef4444_100%)] text-white',
  blue: 'bg-blue-700 text-white',
  slate: 'bg-slate-700 text-white',
};

const SIZE_CLASSES: Record<'sm' | 'md', string> = {
  sm: 'h-[22px] px-[9px] text-[11px]',
  md: 'h-[26px] px-[11px] text-xs',
};

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  tone = 'teal',
  size = 'md',
  children,
  className = '',
}) => {
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center whitespace-nowrap rounded-md font-bold leading-none ${TONE_CLASSES[tone]} ${SIZE_CLASSES[size]} ${className}`.trim()}
    >
      {children}
    </span>
  );
};

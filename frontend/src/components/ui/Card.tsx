import React from 'react';

export interface CardProps {
  children: React.ReactNode;
  className?: string;
  highlighted?: boolean;
}

export const Card: React.FC<CardProps> = ({
  children,
  className = '',
  highlighted = false,
}) => {
  return (
    <div
      className={`rounded-[14px] bg-white p-5 ${
        highlighted
          ? 'border-[1.6px] border-teal-600 shadow-[0_4px_16px_rgba(13,148,136,0.08)]'
          : 'border border-slate-200'
      } ${className}`.trim()}
    >
      {children}
    </div>
  );
};

export interface StatCardProps {
  label: string;
  value: string | number;
  className?: string;
}

export const StatCard: React.FC<StatCardProps> = ({ label, value, className = '' }) => {
  return (
    <div
      className={`flex flex-col gap-2 rounded-xl border border-slate-300 bg-white px-[22px] py-[18px] ${className}`.trim()}
    >
      <span className="text-[13px] font-medium text-slate-500">{label}</span>
      <strong className="text-[clamp(22px,2vw,28px)] font-bold tabular-nums text-slate-900">
        {value}
      </strong>
    </div>
  );
};

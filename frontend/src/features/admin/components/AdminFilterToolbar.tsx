'use client';

import React from 'react';
import { Button, Card } from '@/components/ui';

export interface SelectOption {
  value: string;
  label: string;
}

interface AdminKpiItem {
  label: string;
  value: string;
  hint?: string;
  tone?: 'default' | 'teal' | 'amber' | 'blue';
}

interface AdminKpiStripProps {
  kpis: AdminKpiItem[];
}

const KPI_TONE_CLASSES: Record<'default' | 'teal' | 'amber' | 'blue', string> = {
  default: 'text-slate-900',
  teal: 'text-[#0d5c63]',
  amber: 'text-amber-600',
  blue: 'text-blue-700',
};

export const AdminKpiStrip: React.FC<AdminKpiStripProps> = ({ kpis }) => {
  return (
    <div className="grid grid-cols-1 gap-3.5 min-[861px]:grid-cols-3">
      {kpis.map((item) => (
        <div
          key={item.label}
          className="flex flex-col gap-2.5 rounded-xl border border-slate-300 bg-white px-5 py-4"
        >
          <span className="text-[12.5px] font-medium text-slate-500">{item.label}</span>
          <div className="flex items-baseline justify-between gap-2.5">
            <strong
              className={`text-[clamp(22px,2vw,28px)] font-bold ${
                KPI_TONE_CLASSES[item.tone || 'default']
              }`}
            >
              {item.value}
            </strong>
            {item.hint && <span className="text-[11.5px] text-slate-500">{item.hint}</span>}
          </div>
        </div>
      ))}
    </div>
  );
};

interface AdminFilterBarProps {
  search: string;
  onSearchChange: (value: string) => void;
  searchPlaceholder: string;
  filter1Value: string;
  onFilter1Change: (value: string) => void;
  filter1Options: SelectOption[];
  filter1Label: string;
  filter2Value: string;
  onFilter2Change: (value: string) => void;
  filter2Options: SelectOption[];
  filter2Label: string;
  onExportCsv: () => void;
  addLabel: string;
  onAdd: () => void;
}

export const AdminFilterBar: React.FC<AdminFilterBarProps> = ({
  search,
  onSearchChange,
  searchPlaceholder,
  filter1Value,
  onFilter1Change,
  filter1Options,
  filter1Label,
  filter2Value,
  onFilter2Change,
  filter2Options,
  filter2Label,
  onExportCsv,
  addLabel,
  onAdd,
}) => {
  return (
    <Card className="flex flex-wrap items-center gap-2.5 px-4 py-3.5">
      <input
        type="text"
        value={search}
        onChange={(e) => onSearchChange(e.target.value)}
        placeholder={searchPlaceholder}
        className="h-[42px] min-w-0 flex-[1_1_240px] rounded-[10px] border border-slate-300 bg-white px-3.5 font-[inherit] text-[13.5px] text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none focus:shadow-[0_0_0_3px_rgba(13,148,136,0.12)]"
      />
      <select
        value={filter1Value}
        onChange={(e) => onFilter1Change(e.target.value)}
        className="h-[42px] flex-[0_1_170px] rounded-[10px] border border-slate-300 bg-white px-3.5 font-[inherit] text-[13px] text-slate-900 focus:border-teal-600 focus:outline-none focus:shadow-[0_0_0_3px_rgba(13,148,136,0.12)]"
        aria-label={filter1Label}
      >
        {filter1Options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <select
        value={filter2Value}
        onChange={(e) => onFilter2Change(e.target.value)}
        className="h-[42px] flex-[0_1_170px] rounded-[10px] border border-slate-300 bg-white px-3.5 font-[inherit] text-[13px] text-slate-900 focus:border-teal-600 focus:outline-none focus:shadow-[0_0_0_3px_rgba(13,148,136,0.12)]"
        aria-label={filter2Label}
      >
        {filter2Options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <div className="ml-auto inline-flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" size="md" onClick={onExportCsv}>
          Export Data CSV
        </Button>
        <Button type="button" variant="primary" size="md" onClick={onAdd}>
          {addLabel}
        </Button>
      </div>
    </Card>
  );
};

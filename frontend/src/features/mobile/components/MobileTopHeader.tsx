import React from 'react';
import { BellIcon, ChevronLeftIcon } from './MobileIcons';

interface MobileTopHeaderProps {
  title: string;
  subtitle?: string;
  onBack: () => void;
  onOpenNotif: () => void;
  unreadNotifCount: number;
}

export const MobileTopHeader: React.FC<MobileTopHeaderProps> = ({
  title,
  subtitle,
  onBack,
  onOpenNotif,
  unreadNotifCount,
}) => (
  <header className="sticky top-0 z-10 bg-white/90 backdrop-blur-md border-b border-slate-100 px-4 py-3.5 flex items-center justify-between gap-2">
    <div className="flex items-center gap-2.5 min-w-0">
      <button
        type="button"
        onClick={onBack}
        aria-label="Kembali"
        data-guide-exit
        className="w-9 h-9 rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-700 shrink-0 active:scale-95 transition"
      >
        <ChevronLeftIcon className="w-5 h-5" />
      </button>
      <div className="min-w-0">
        <h1 className="text-[16px] font-extrabold text-slate-900 truncate leading-tight">{title}</h1>
        {subtitle && <p className="text-[11.5px] text-slate-500 truncate">{subtitle}</p>}
      </div>
    </div>
    <button
      type="button"
      onClick={onOpenNotif}
      aria-label="Notifikasi"
      className="relative w-9 h-9 rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-700 shrink-0"
    >
      <BellIcon className="w-5 h-5" />
      {unreadNotifCount > 0 && (
        <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-rose-500 ring-2 ring-white" />
      )}
    </button>
  </header>
);

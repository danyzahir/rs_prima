import React from 'react';
import type { MobileTab } from '../types';

interface MobileBottomNavProps {
  activeTab: MobileTab;
  onSelectTab: (tab: MobileTab) => void;
}

const NAV_ITEMS: Array<{ id: MobileTab; label: string }> = [
  { id: 'beranda', label: 'Beranda' },
  { id: 'booking', label: 'Booking' },
  { id: 'akun', label: 'Akun' },
];

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({ activeTab, onSelectTab }) => (
  <nav
    aria-label="Navigasi Pasien Mobile"
    className="relative z-20 h-[calc(78px+env(safe-area-inset-bottom,0px))] shrink-0 bg-white border-t border-slate-200/80 rounded-t-[24px] shadow-[0_-6px_24px_rgba(15,23,42,0.08)] px-3 pb-[env(safe-area-inset-bottom,0px)] flex items-center justify-around"
  >
    {NAV_ITEMS.map((item) => {
      const active = activeTab === item.id;
      return (
        <button
          key={item.id}
          type="button"
          aria-label={item.label}
          data-guide-target={item.id}
          data-guide-exit
          aria-current={active ? 'page' : undefined}
          onClick={() => onSelectTab(item.id)}
          className={`h-[42px] rounded-full flex items-center justify-center gap-1.5 transition-all ${
            active
              ? 'px-4 bg-gradient-to-r from-[#065f46] via-[#0d9488] to-[#10b981] text-white shadow-md'
              : 'w-12 text-slate-400 hover:text-slate-600'
          }`}
        >
          {item.id === 'beranda' && (
            <svg className="w-[17px] h-[17px] shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M3 10.5L12 3l9 7.5V20a1 1 0 01-1 1h-5v-6H9v6H4a1 1 0 01-1-1v-9.5z" />
            </svg>
          )}
          {item.id === 'booking' && (
            <svg className="w-[17px] h-[17px] shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
            </svg>
          )}
          {item.id === 'akun' && (
            <svg className="w-[17px] h-[17px] shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
            </svg>
          )}
          {active && <span className="text-[12.5px] font-bold">{item.label}</span>}
        </button>
      );
    })}
  </nav>
);

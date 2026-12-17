import React from 'react';
import type { BookingQueueRecord } from '@/features/queue/types/queue.types';
import { type MobileTab, type SubView } from '../types';
import { BellIcon, ChevronRightIcon } from './MobileIcons';
import { MobileInfoLayanan } from './MobileInfoLayanan';
import { MobileLayananGrid } from './MobileLayananGrid';

interface MobileBerandaTabProps {
  displayName: string;
  unreadNotifCount: number;
  onOpenNotif: () => void;
  activeBookings: BookingQueueRecord[];
  onSelectTicket: (id: string) => void;
  onOpenTab: (tab: MobileTab, sub?: SubView) => void;
}

export const MobileBerandaTab: React.FC<MobileBerandaTabProps> = ({
  displayName,
  unreadNotifCount,
  onOpenNotif,
  activeBookings,
  onSelectTicket,
  onOpenTab,
}) => (
  <div className="bg-gradient-to-b from-[#ecfdf5]/85 via-[#f8fafc] to-[#f4f7f6]">
    {/* Airy Top Nav */}
    <header className="px-4 pt-4 pb-1 flex items-center justify-between">
      <button
        type="button"
        onClick={() => onOpenTab('akun')}
        aria-label="Menu Akun"
        className="w-9 h-9 rounded-full hover:bg-white/80 flex items-center justify-center text-slate-700 active:scale-95 transition"
      >
        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h12M4 18h16" />
        </svg>
      </button>
      <button
        type="button"
        onClick={onOpenNotif}
        aria-label="Notifikasi Antrean"
        data-guide-target="notifikasi"
        className="relative w-9 h-9 rounded-full hover:bg-white/80 flex items-center justify-center text-slate-700 active:scale-95 transition"
      >
        <BellIcon className="w-5 h-5" />
        {unreadNotifCount > 0 && (
          <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-rose-500 ring-2 ring-white" />
        )}
      </button>
    </header>

    {/* Hero Greeting + Doctor Portrait */}
    <div className="px-4 pt-1 flex items-center justify-between gap-2">
      <div className="min-w-0 flex-1 py-2">
        <p className="text-[13px] font-medium text-slate-500 truncate">Halo, {displayName}</p>
        <h1 className="text-[23px] font-extrabold text-slate-900 leading-[1.18] tracking-tight mt-1">
          Jaga <span className="text-[#0d9488]">kesehatan</span>
          <br />
          Anda hari ini.
        </h1>
      </div>
      <div className="relative w-[124px] h-[116px] shrink-0 flex items-end justify-center">
        <div className="absolute inset-x-2 bottom-1 top-3 rounded-full bg-gradient-to-br from-teal-100 to-emerald-50" />
        <img
          src="/images/doctor-login.png"
          alt="Dokter RS Prima"
          className="relative w-[114px] h-[114px] object-contain object-bottom drop-shadow-sm"
        />
      </div>
    </div>

    <div className="px-4 pt-1">
      <button
        type="button"
        onClick={() => onOpenTab('beranda', 'jadwal')}
        className="flex min-h-11 w-full items-center gap-2.5 rounded-2xl border border-slate-200 bg-white px-3.5 text-left text-[13px] font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
      >
        <svg aria-hidden="true" className="h-4 w-4 shrink-0 text-slate-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35M10.5 18a7.5 7.5 0 100-15 7.5 7.5 0 000 15z" />
        </svg>
        <span className="flex-1">Cari dokter atau poli</span>
        <ChevronRightIcon className="h-4 w-4 text-slate-500" />
      </button>
    </div>

    <div className="px-4 pt-4 space-y-4">
      {/* Hero Banner Card */}
      <div className="relative overflow-hidden rounded-[22px] bg-gradient-to-br from-[#064e3b] via-[#0d7a6f] to-[#14b8a6] p-4 text-white shadow-md flex items-center justify-between gap-3">
        <div className="pointer-events-none absolute -right-6 -bottom-6 w-32 h-32 rounded-full bg-white/10" />
        <div className="min-w-0 flex-1 relative z-10">
          <h2 className="text-[16px] font-extrabold leading-snug">
            {activeBookings[0] ? `Antrean Aktif: ${activeBookings[0].queueCode}` : 'Daftar Antrean Poli'}
          </h2>
          <p className="text-[11.5px] text-teal-50/90 mt-1 leading-relaxed">
            {activeBookings[0]
              ? `${activeBookings[0].polyclinicName} • Sesi ${activeBookings[0].sessionName}`
              : 'Konsultasi dengan dokter spesialis RS Prima tanpa antre lama.'}
          </p>
          <button
            type="button"
            onClick={() => {
              if (activeBookings[0]) {
                onSelectTicket(activeBookings[0].id);
                onOpenTab('beranda', 'antrean');
              } else {
                onOpenTab('booking');
              }
            }}
            className="mt-3 px-3.5 py-1.5 rounded-full bg-white text-[#065f46] text-[12px] font-extrabold inline-flex items-center gap-1 shadow-sm active:scale-95 transition"
          >
            <span>{activeBookings[0] ? 'Lihat Tiket QR' : 'Booking Sekarang'}</span>
            <ChevronRightIcon className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Calendar Illustration */}
        <div className="relative z-10 w-[72px] h-[72px] flex items-center justify-center shrink-0">
          <svg className="w-16 h-16 text-white/90 drop-shadow-sm" viewBox="0 0 24 24" fill="currentColor">
            <path d="M7 2a1 1 0 011 1v1h8V3a1 1 0 112 0v1h1a2 2 0 012 2v2H3V6a2 2 0 012-2h1V3a1 1 0 011-1zm14 8H3v9a2 2 0 002 2h14a2 2 0 002-2v-9z" />
          </svg>
          <span className="absolute bottom-0.5 right-0.5 w-6 h-6 rounded-full bg-emerald-400 text-[#064e3b] flex items-center justify-center shadow-md">
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
            </svg>
          </span>
        </div>
      </div>

      <section aria-labelledby="layanan-kami-title">
        <div className="mb-2.5 flex items-center justify-between gap-3">
          <h2 id="layanan-kami-title" className="text-[14.5px] font-extrabold text-slate-900">Layanan Kami</h2>
          <button
            type="button"
            onClick={() => onOpenTab('beranda', 'layanan')}
            className="inline-flex min-h-9 items-center gap-0.5 text-[11.5px] font-bold text-[#0d9488]"
          >
            Lihat semua
            <ChevronRightIcon className="h-3 w-3" />
          </button>
        </div>
        <MobileLayananGrid onOpenTab={onOpenTab} />
      </section>

      <MobileInfoLayanan />
    </div>
  </div>
);

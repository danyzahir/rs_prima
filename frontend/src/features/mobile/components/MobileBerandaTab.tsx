import React from 'react';
import type { MasterScheduleRecord } from '@/features/admin/types/admin.types';
import type { BookingQueueRecord, PolyclinicItem, SessionName } from '@/features/queue/types/queue.types';
import { getStatusBadge, type MobileTab, type SubView } from '../types';
import { BellIcon, ChevronRightIcon } from './MobileIcons';

interface MobileBerandaTabProps {
  displayName: string;
  homeSearch: string;
  onChangeSearch: (v: string) => void;
  unreadNotifCount: number;
  onOpenNotif: () => void;
  activeBookings: BookingQueueRecord[];
  homeClinics: { clinic: PolyclinicItem; schedule: MasterScheduleRecord }[];
  scheduleNotice: string | null;
  onSelectTicket: (id: string) => void;
  onOpenTab: (tab: MobileTab, sub?: SubView) => void;
  onSelectPoliForBooking: (poliId: number, doctorInitials: string, sessionName: SessionName) => void;
}

export const MobileBerandaTab: React.FC<MobileBerandaTabProps> = ({
  displayName,
  homeSearch,
  onChangeSearch,
  unreadNotifCount,
  onOpenNotif,
  activeBookings,
  homeClinics,
  scheduleNotice,
  onSelectTicket,
  onOpenTab,
  onSelectPoliForBooking,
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

    {/* Search Bar + Quick Schedule Filter */}
    <div className="px-4 pt-1 flex items-center gap-2.5">
      <div className="flex-1 h-11 bg-white rounded-2xl px-3.5 flex items-center gap-2.5 border border-slate-200/80 shadow-sm">
        <svg className="w-4 h-4 text-slate-400 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35M10.5 18a7.5 7.5 0 100-15 7.5 7.5 0 000 15z" />
        </svg>
        <input
          type="text"
          value={homeSearch}
          onChange={(e) => onChangeSearch(e.target.value)}
          placeholder="Cari poli, dokter, atau layanan..."
          className="w-full text-[12.5px] text-slate-800 placeholder:text-slate-400 bg-transparent outline-none"
        />
      </div>
      <button
        type="button"
        onClick={() => onOpenTab('beranda', 'jadwal')}
        aria-label="Filter Jadwal Dokter"
        className="w-11 h-11 rounded-2xl bg-white border border-slate-200/80 shadow-sm flex items-center justify-center text-slate-700 active:scale-95 transition shrink-0"
      >
        <svg className="w-[18px] h-[18px]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.9}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M3 6h18M7 12h10M10 18h4" />
        </svg>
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

      {/* Layanan Kami */}
      <div>
        <div className="flex items-center justify-between mb-2.5">
          <h2 className="text-[14.5px] font-extrabold text-slate-900">Layanan Kami</h2>
          <button
            type="button"
            onClick={() => onOpenTab('beranda', 'jadwal')}
            className="text-[11.5px] font-bold text-[#0d9488] inline-flex items-center gap-0.5"
          >
            <span>Lihat semua</span>
            <ChevronRightIcon className="w-3 h-3" />
          </button>
        </div>

        <div className="grid grid-cols-4 gap-2">
          <button
            type="button"
            onClick={() => onOpenTab('booking')}
            className="bg-white rounded-2xl border border-slate-100 p-2.5 flex flex-col items-center text-center shadow-sm active:scale-95 transition"
          >
            <div className="w-10 h-10 flex items-center justify-center mb-1 text-[#0d9488]">
              <svg className="w-6 h-6" viewBox="0 0 24 24" fill="currentColor">
                <path d="M9 2a2 2 0 00-2 2H5a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2V6a2 2 0 00-2-2h-2a2 2 0 00-2-2H9zm0 2h6v2H9V4zm3 5a1 1 0 011 1v2h2a1 1 0 110 2h-2v2a1 1 0 11-2 0v-2H9a1 1 0 110-2h2v-2a1 1 0 011-1z" />
              </svg>
            </div>
            <span className="text-[11px] font-bold text-slate-800 leading-tight">Booking</span>
            <span className="text-[9.5px] text-slate-400 mt-0.5 leading-tight">Daftar poli</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenTab('beranda', 'riwayat')}
            className="bg-white rounded-2xl border border-slate-100 p-2.5 flex flex-col items-center text-center shadow-sm active:scale-95 transition"
          >
            <div className="w-10 h-10 flex items-center justify-center mb-1 text-emerald-600">
              <svg className="w-6 h-6" viewBox="0 0 24 24" fill="currentColor">
                <path d="M6 2a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8.414a2 2 0 00-.586-1.414l-4.414-4.414A2 2 0 0013.586 2H6zm7 1.5L18.5 9H14a1 1 0 01-1-1V3.5zm2.207 9.207l-3.75 3.75a1 1 0 01-1.414 0l-1.75-1.75a1 1 0 111.414-1.414l1.043 1.043 3.043-3.043a1 1 0 111.414 1.414z" />
              </svg>
            </div>
            <span className="text-[11px] font-bold text-slate-800 leading-tight">Riwayat</span>
            <span className="text-[9.5px] text-slate-400 mt-0.5 leading-tight">Cek tiket</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenTab('beranda', 'jadwal')}
            className="bg-white rounded-2xl border border-slate-100 p-2.5 flex flex-col items-center text-center shadow-sm active:scale-95 transition"
          >
            <div className="w-10 h-10 flex items-center justify-center mb-1 text-sky-600">
              <svg className="w-6 h-6" viewBox="0 0 24 24" fill="currentColor">
                <path d="M7 2a1 1 0 011 1v1h8V3a1 1 0 112 0v1h1a2 2 0 012 2v2H3V6a2 2 0 012-2h1V3a1 1 0 011-1zm14 8H3v9a2 2 0 002 2h14a2 2 0 002-2v-9zm-9 3a1 1 0 011 1v1.586l1.293 1.293a1 1 0 01-1.414 1.414l-1.586-1.586A1 1 0 0111 16v-2a1 1 0 011-1z" />
              </svg>
            </div>
            <span className="text-[11px] font-bold text-slate-800 leading-tight">Jadwal</span>
            <span className="text-[9.5px] text-slate-400 mt-0.5 leading-tight">Dokter</span>
          </button>

          <a
            href="tel:0215550199"
            className="bg-white rounded-2xl border border-slate-100 p-2.5 flex flex-col items-center text-center shadow-sm active:scale-95 transition"
          >
            <div className="w-10 h-10 flex items-center justify-center mb-1 text-rose-600">
              <svg className="w-6 h-6" viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 2L4 5v6.09c0 5.05 3.41 9.76 8 10.91 4.59-1.15 8-5.86 8-10.91V5l-8-3zm-1 6h2v3h3v2h-3v3h-2v-3H8v-2h3V8z" />
              </svg>
            </div>
            <span className="text-[11px] font-bold text-slate-800 leading-tight">IGD 24J</span>
            <span className="text-[9.5px] text-slate-400 mt-0.5 leading-tight">555-0199</span>
          </a>
        </div>
      </div>

      {/* Antrean Mendatang */}
      <div>
        <h2 className="text-[14.5px] font-extrabold text-slate-900 mb-2">Antrean Mendatang</h2>
        {activeBookings[0] ? (
          <button
            type="button"
            onClick={() => {
              onSelectTicket(activeBookings[0].id);
              onOpenTab('beranda', 'antrean');
            }}
            className="w-full text-left bg-white rounded-2xl border border-slate-100 p-3.5 shadow-sm flex items-center justify-between gap-3 transition"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 rounded-full bg-gradient-to-br from-[#064e3b] to-[#14b8a6] text-white font-black text-[13px] flex items-center justify-center shrink-0">
                {activeBookings[0].queueCode}
              </div>
              <div className="min-w-0">
                <p className="text-[13.5px] font-bold text-slate-900 truncate">
                  {activeBookings[0].doctorName}
                </p>
                <p className="text-[11.5px] text-slate-500 truncate">
                  {activeBookings[0].polyclinicName}
                </p>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  {activeBookings[0].visitDate} • Sesi {activeBookings[0].sessionName}
                </p>
              </div>
            </div>
            <span className="text-[#0d9488] text-[11px] font-bold shrink-0">
              {getStatusBadge(activeBookings[0]).label}
            </span>
          </button>
        ) : (
          <div className="bg-white rounded-2xl border border-slate-100 p-4 shadow-sm flex items-center justify-between gap-3">
            <div>
              <p className="text-[13px] font-bold text-slate-800">Belum ada jadwal aktif</p>
              <p className="text-[11.5px] text-slate-500">Pilih poli & dokter untuk booking antrean.</p>
            </div>
            <button
              type="button"
              onClick={() => onOpenTab('booking')}
              className="px-3 py-1.5 rounded-xl bg-teal-50 text-[#0d9488] text-[11.5px] font-bold shrink-0"
            >
              Booking
            </button>
          </div>
        )}
      </div>

      {/* Poliklinik Buka Hari Ini */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-[14.5px] font-extrabold text-slate-900">Poliklinik Buka Hari Ini</h2>
          <button
            type="button"
            onClick={() => onOpenTab('beranda', 'jadwal')}
            className="text-[11.5px] font-bold text-[#0d9488] inline-flex items-center gap-0.5"
          >
            <span>Lihat semua</span>
            <ChevronRightIcon className="w-3 h-3" />
          </button>
        </div>

        <div className="bg-white rounded-2xl border border-slate-100 px-4 divide-y divide-slate-100 shadow-sm">
          {homeClinics.slice(0, 4).map(({ clinic, schedule }) => (
              <button
                key={clinic.id}
                type="button"
                onClick={() => onSelectPoliForBooking(clinic.id, schedule.doctorInitials, schedule.sessionName)}
                className="w-full py-3.5 text-left flex items-center justify-between gap-2 hover:bg-slate-50/70"
              >
                <div className="min-w-0">
                  <p className="text-[13.5px] font-bold text-slate-800 truncate">{clinic.name}</p>
                  <p className="text-[12px] text-slate-500 truncate mt-0.5">
                    {schedule.doctorName} • {schedule.timeRange}
                  </p>
                </div>
                <ChevronRightIcon className="w-4 h-4 text-slate-400 shrink-0" />
              </button>
          ))}
          {homeClinics.length === 0 && (
            <p className="py-4 text-center text-[12.5px] text-slate-400">
              {scheduleNotice ?? (homeSearch.trim()
                ? `Tidak ada poliklinik dengan jadwal hari ini yang cocok dengan “${homeSearch.trim()}”.`
                : 'Belum ada jadwal poliklinik hari ini.')}
            </p>
          )}
        </div>
      </div>
    </div>
  </div>
);

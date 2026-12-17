import React from 'react';
import { BellIcon, ChevronLeftIcon, ChevronRightIcon } from './MobileIcons';

interface MobileAkunTabProps {
  displayName: string;
  email?: string | null;
  initials: string;
  medicalRecordNo: string;
  totalVisits: number;
  activeCount: number;
  doneCount: number;
  unreadNotifCount: number;
  onBack: () => void;
  onOpenNotif: () => void;
  onOpenProfileModal: () => void;
  onOpenRiwayat: () => void;
  onOpenGuide: () => void;
  onLogout: () => void;
}

export const MobileAkunTab: React.FC<MobileAkunTabProps> = ({
  displayName,
  email,
  initials,
  medicalRecordNo,
  totalVisits,
  activeCount,
  doneCount,
  unreadNotifCount,
  onBack,
  onOpenNotif,
  onOpenProfileModal,
  onOpenRiwayat,
  onOpenGuide,
  onLogout,
}) => (
  <div>
    <header className="relative overflow-hidden bg-gradient-to-br from-[#064e3b] via-[#0d7a6f] to-[#14b8a6] text-white px-4 pt-5 pb-12 rounded-b-[28px] shadow-md">
      <div className="pointer-events-none absolute -right-10 -bottom-10 w-44 h-44 rounded-full bg-teal-300/15" />
      <div className="relative flex items-center justify-between">
        <button
          type="button"
          onClick={onBack}
          aria-label="Kembali"
          data-guide-exit
          className="w-9 h-9 rounded-full hover:bg-white/15 flex items-center justify-center text-white active:scale-95 transition"
        >
          <ChevronLeftIcon className="w-5 h-5" />
        </button>
        <h1 className="text-[17px] font-extrabold">Akun Saya</h1>
        <button
          type="button"
          onClick={onOpenNotif}
          aria-label="Notifikasi"
          className="relative w-9 h-9 rounded-full hover:bg-white/15 flex items-center justify-center text-white"
        >
          <BellIcon className="w-5 h-5" />
          {unreadNotifCount > 0 && (
            <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-rose-500 ring-2 ring-white/80" />
          )}
        </button>
      </div>

      <div className="relative mt-4 flex items-center gap-3.5">
        <div className="w-14 h-14 rounded-full bg-teal-50 text-[#065f46] font-black text-[18px] flex items-center justify-center shrink-0 shadow-sm">
          {initials}
        </div>
        <div className="min-w-0">
          <p className="text-[16px] font-extrabold text-white truncate">{displayName}</p>
          <p className="text-[12px] text-teal-100 truncate">
            {email || 'Pasien RS Prima'} • {medicalRecordNo}
          </p>
        </div>
      </div>
    </header>

    <div className="px-4 -mt-7 relative z-10">
      <div className="bg-white rounded-2xl border border-slate-200 py-3.5 px-2 grid grid-cols-3 divide-x divide-slate-200 shadow-sm text-center">
        <div>
          <p className="text-[20px] font-black text-[#065f46] leading-none">{totalVisits}</p>
          <p className="text-[11px] text-slate-500 mt-1">Kunjungan</p>
        </div>
        <div>
          <p className="text-[20px] font-black text-[#0d9488] leading-none">{activeCount}</p>
          <p className="text-[11px] text-slate-500 mt-1">Antrean Aktif</p>
        </div>
        <div>
          <p className="text-[20px] font-black text-slate-800 leading-none">{doneCount}</p>
          <p className="text-[11px] text-slate-500 mt-1">Selesai</p>
        </div>
      </div>
    </div>

    <div className="px-4 pt-3.5 space-y-3.5">
      <div className="bg-white rounded-2xl border border-slate-200 px-4 divide-y divide-slate-100 shadow-sm">
        <button
          type="button"
          data-guide-target="account-profile"
          data-guide-exit
          onClick={onOpenProfileModal}
          className="w-full py-3.5 flex items-center justify-between gap-2 text-left"
        >
          <div>
            <p className="text-[13.5px] font-bold text-slate-800">Data Diri & Keluarga</p>
            <p className="text-[11.5px] text-slate-500">NIK, email, & kontak WhatsApp</p>
          </div>
          <ChevronRightIcon className="w-4 h-4 text-slate-400 shrink-0" />
        </button>

        <button
          type="button"
          data-guide-exit
          onClick={onOpenRiwayat}
          className="w-full py-3.5 flex items-center justify-between gap-2 text-left"
        >
          <div>
            <p className="text-[13.5px] font-bold text-slate-800">Riwayat Kunjungan Poliklinik</p>
            <p className="text-[11.5px] text-slate-500">Lihat tiket aktif & riwayat antrean</p>
          </div>
          <ChevronRightIcon className="w-4 h-4 text-slate-400 shrink-0" />
        </button>

        <button
          type="button"
          onClick={onOpenProfileModal}
          className="w-full py-3.5 flex items-center justify-between gap-2 text-left"
        >
          <div>
            <p className="text-[13.5px] font-bold text-slate-800">Keamanan & Kata Sandi</p>
            <p className="text-[11.5px] text-slate-500">Perbarui kata sandi & informasi login akun</p>
          </div>
          <ChevronRightIcon className="w-4 h-4 text-slate-400 shrink-0" />
        </button>

        <button
          type="button"
          onClick={onOpenGuide}
          className="w-full py-3.5 flex items-center justify-between gap-2 text-left"
        >
          <div>
            <p className="text-[13.5px] font-bold text-slate-800">Panduan Pasien</p>
            <p className="text-[11.5px] text-slate-500">Cara booking, check-in, dan pantau antrean</p>
          </div>
          <ChevronRightIcon className="w-4 h-4 text-slate-400 shrink-0" />
        </button>

        <a
          href="tel:0215550199"
          className="w-full py-3.5 flex items-center justify-between gap-2 text-left"
        >
          <div>
            <p className="text-[13.5px] font-bold text-slate-800">Pusat Bantuan & IGD 24 Jam</p>
            <p className="text-[11.5px] text-slate-500">Hubungi (021) 555-0199</p>
          </div>
          <ChevronRightIcon className="w-4 h-4 text-slate-400 shrink-0" />
        </a>
      </div>

      <button
        type="button"
        data-guide-explain-only
        onClick={onLogout}
        className="w-full h-[46px] rounded-xl bg-gradient-to-r from-rose-600 to-red-500 text-white text-[13.5px] font-bold shadow-sm active:scale-[0.99]"
      >
        Logout dari Akun
      </button>
    </div>
  </div>
);

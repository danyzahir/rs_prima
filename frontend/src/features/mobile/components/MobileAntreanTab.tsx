import React from 'react';
import type { BookingQueueRecord } from '@/features/queue/types/queue.types';
import { getStatusBadge } from '../types';
import { QrCodeSvg } from './MobileIcons';
import { MobileTopHeader } from './MobileTopHeader';

interface MobileAntreanTabProps {
  unreadNotifCount: number;
  onOpenNotif: () => void;
  onBack: () => void;
  activeTicket: BookingQueueRecord | null;
  currentCalledCode?: string;
  onOpenBooking: () => void;
  onOpenRiwayat: () => void;
  onZoomQr?: () => void;
}

export const MobileAntreanTab: React.FC<MobileAntreanTabProps> = ({
  unreadNotifCount,
  onOpenNotif,
  onBack,
  activeTicket,
  currentCalledCode,
  onOpenBooking,
  onOpenRiwayat,
  onZoomQr,
}) => (
  <div>
    <MobileTopHeader
      title="Nomor Antrean Saya"
      subtitle="Tiket Antrean Rawat Jalan"
      onBack={onBack}
      onOpenNotif={onOpenNotif}
      unreadNotifCount={unreadNotifCount}
    />

    <div className="px-4 pt-4 space-y-3.5">
      {!activeTicket ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center shadow-sm">
          <p className="text-[14px] font-bold text-slate-800">Belum Ada Tiket Antrean</p>
          <p className="text-[12px] text-slate-500 mt-1">
            Buat booking poliklinik terlebih dahulu untuk mendapatkan nomor antrean QR.
          </p>
          <button
            type="button"
            onClick={onOpenBooking}
            className="mt-4 w-full h-11 rounded-xl bg-gradient-to-r from-[#065f46] via-[#0d9488] to-[#10b981] text-white text-[13px] font-bold"
          >
            + Buat Booking Baru
          </button>
        </div>
      ) : (
        <>
          <div className="rounded-2xl bg-gradient-to-br from-[#064e3b] via-[#0d7a6f] to-[#2dd4bf] p-4 text-white shadow-md">
            <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
              <span className="text-teal-100 tracking-wide">NOMOR ANTREAN ANDA</span>
              <span className="text-emerald-50 font-mono">{activeTicket.bookingCode}</span>
            </div>

            <div className="mt-2.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[44px] font-black leading-none tracking-tight">
                  {activeTicket.queueCode}
                </div>
                <p className="text-[15px] font-bold text-white mt-2 truncate">
                  {activeTicket.patientName}
                </p>
                <p className="text-[12px] text-teal-50 truncate">
                  Pasien {activeTicket.patientType}{activeTicket.medicalRecordNo && ` • ${activeTicket.medicalRecordNo}`}
                </p>
              </div>

              {onZoomQr && <button
                type="button"
                onClick={onZoomQr}
                className="w-[96px] rounded-xl bg-white p-2 shrink-0 shadow-md flex flex-col items-center gap-1 active:scale-95 transition"
              >
                <div className="w-[78px] h-[78px]">
                  <QrCodeSvg value={activeTicket.bookingCode} />
                </div>
                <span className="text-[9px] font-extrabold text-[#065f46] tracking-wide uppercase">
                  Perbesar QR
                </span>
              </button>}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
            {activeTicket.identityPending && activeTicket.bookingStatus === 'BOOKED' && (
              <p className="text-[12.5px] font-medium text-slate-600">Bawa identitas saat menunjukkan QR di loket.</p>
            )}
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[14px] font-extrabold text-[#065f46]">
                Detail Pendaftaran Antrean
              </h2>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                  getStatusBadge(activeTicket).cls
                }`}
              >
                {getStatusBadge(activeTicket).label}
              </span>
            </div>

            <div className="divide-y divide-slate-200 text-[12.5px]">
              {activeTicket.counterNumber && activeTicket.bookingStatus === 'BOOKED' && (
                <div className="py-2.5 flex justify-between gap-2">
                  <span className="text-slate-500">Loket Check-In</span>
                  <span className="font-bold text-slate-800 text-right">{activeTicket.counterNumber}</span>
                </div>
              )}
              <div className="py-2.5 flex justify-between gap-2">
                <span className="text-slate-500">Poliklinik</span>
                <span className="font-bold text-slate-800 text-right">
                  {activeTicket.polyclinicName}
                </span>
              </div>
              <div className="py-2.5 flex justify-between gap-2">
                <span className="text-slate-500">Ruangan</span>
                <span className="font-bold text-slate-800 text-right">
                  {activeTicket.roomNumber}
                </span>
              </div>
              <div className="py-2.5 flex justify-between gap-2">
                <span className="text-slate-500">Dokter</span>
                <span className="font-bold text-slate-800 text-right">
                  {activeTicket.doctorName}
                </span>
              </div>
              <div className="py-2.5 flex justify-between gap-2">
                <span className="text-slate-500">Jadwal</span>
                <span className="font-bold text-slate-800 text-right">
                  {activeTicket.visitDate} • Sesi {activeTicket.sessionName}
                </span>
              </div>
              <div className="py-2.5 flex justify-between gap-2">
                <span className="text-slate-500">Dipanggil Kini</span>
                <span className="font-bold text-[#0d9488] text-right">
                  {currentCalledCode
                    ? `${currentCalledCode} (Sedang dilayani)`
                    : 'Menunggu panggilan loket/poli'}
                </span>
              </div>
            </div>

            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={onOpenRiwayat}
                className="w-full h-10 rounded-xl bg-gradient-to-r from-[#065f46] via-[#0d9488] to-[#10b981] text-white text-[13px] font-bold shadow-sm"
              >
                Lihat Semua Riwayat Antrean
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  </div>
);

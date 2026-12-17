import React from 'react';
import type { BookingQueueRecord } from '@/features/queue/types/queue.types';
import { ChevronRightIcon } from './MobileIcons';
import { MobileBookingStatusBadge } from './MobileBookingStatusBadge';
import { MobileTopHeader } from './MobileTopHeader';

interface MobileRiwayatViewProps {
  displayName: string;
  unreadNotifCount: number;
  onBack: () => void;
  onOpenNotif: () => void;
  riwayatFilter: 'ALL' | 'AKTIF' | 'SELESAI';
  onChangeFilter: (f: 'ALL' | 'AKTIF' | 'SELESAI') => void;
  totalCount: number;
  activeCount: number;
  filteredRiwayat: BookingQueueRecord[];
  onCancelTarget: (b: BookingQueueRecord) => void;
  onViewTicket: (b: BookingQueueRecord) => void;
  onRebook: (b: BookingQueueRecord) => void;
}

export const MobileRiwayatView: React.FC<MobileRiwayatViewProps> = ({
  displayName,
  unreadNotifCount,
  onBack,
  onOpenNotif,
  riwayatFilter,
  onChangeFilter,
  totalCount,
  activeCount,
  filteredRiwayat,
  onCancelTarget,
  onViewTicket,
  onRebook,
}) => (
  <div>
    <MobileTopHeader
      title="Riwayat Antrean Saya"
      subtitle={`Booking Milik ${displayName}`}
      onBack={onBack}
      onOpenNotif={onOpenNotif}
      unreadNotifCount={unreadNotifCount}
    />

    <div className="px-4 pt-4 space-y-3.5">
      <div data-guide-target="history-filters" className="bg-white rounded-xl p-1 border border-slate-200 grid grid-cols-3 gap-1">
        {([
          { key: 'ALL', label: `Semua (${totalCount})` },
          { key: 'AKTIF', label: `Aktif (${activeCount})` },
          { key: 'SELESAI', label: `Selesai (${totalCount - activeCount})` },
        ] as const).map((item) => {
          const active = riwayatFilter === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => onChangeFilter(item.key)}
              className={`h-8 rounded-lg text-[11.5px] font-bold transition ${
                active
                  ? 'bg-gradient-to-r from-[#065f46] via-[#0d9488] to-[#10b981] text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      <div className="space-y-3">
        {filteredRiwayat.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center text-[13px] text-slate-500">
            Belum ada riwayat pendaftaran antrean.
          </div>
        ) : (
          filteredRiwayat.map((b) => {
            const isActive = b.bookingStatus !== 'CANCELLED' && b.queueStatus !== 'DONE';
            return (
              <div key={b.id} className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-sm">
                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <span className="min-w-0 truncate text-[11.5px] font-semibold text-slate-500 font-mono" title={b.bookingCode}>
                    {b.bookingCode}
                  </span>
                  <MobileBookingStatusBadge booking={b} />
                </div>

                <div className="flex items-start gap-3">
                  <div
                    className={`w-[68px] h-[52px] rounded-xl flex flex-col items-center justify-center shrink-0 ${
                      isActive
                        ? 'bg-gradient-to-br from-[#064e3b] via-[#0d7a6f] to-[#14b8a6] text-white'
                        : 'bg-slate-100 text-slate-800'
                    }`}
                  >
                    <span className="text-[16px] font-black leading-none">{b.queueCode}</span>
                    <span
                      className={`text-[9.5px] font-bold mt-1 ${
                        isActive ? 'text-teal-100' : 'text-slate-500'
                      }`}
                    >
                      {b.patientType}
                    </span>
                  </div>

                  <div className="min-w-0 flex-1">
                    <p className="text-[13.5px] font-bold text-slate-900 truncate">
                      {b.polyclinicName} ({b.roomNumber})
                    </p>
                    <p className="text-[12px] text-slate-600 truncate mt-0.5">{b.doctorName}</p>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      {b.visitDate} • Sesi {b.sessionName}
                      {b.practiceStart && ` (${b.practiceStart} WIB)`}
                    </p>
                  </div>
                </div>

                <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-slate-500 truncate">
                    {isActive ? 'Tiket siap discan di loket' : b.complaint || 'Konsultasi Rawat Jalan'}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {b.bookingStatus === 'BOOKED' && (
                      <button
                        type="button"
                        onClick={() => onCancelTarget(b)}
                        className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-slate-600 text-[11px] font-semibold"
                      >
                        Batalkan
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => (isActive ? onViewTicket(b) : onRebook(b))}
                      className="px-3 py-1 rounded-lg bg-gradient-to-r from-[#065f46] via-[#0d9488] to-[#10b981] text-white text-[11px] font-bold inline-flex items-center gap-1"
                    >
                      <span>{isActive ? 'Lihat Tiket QR' : 'Booking Lagi'}</span>
                      {isActive && <ChevronRightIcon className="w-3 h-3" />}
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  </div>
);

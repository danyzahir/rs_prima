import React from 'react';
import { Button } from '@/components/ui';
import type { BookingQueueRecord, QueueStatus } from '@/features/queue/types/queue.types';
import { formatJakartaClock, formatJakartaTime, isCheckInExpired } from '@/features/queue/utils/patientValidation';
import { QrCodeSvg } from './MobileIcons';
import { MobileBookingStatusBadge } from './MobileBookingStatusBadge';
import { MobileTopHeader } from './MobileTopHeader';
import { MobileReschedulePanel } from './MobileReschedulePanel';

interface MobileAntreanTabProps {
  unreadNotifCount: number;
  onOpenNotif: () => void;
  onBack: () => void;
  activeTicket: BookingQueueRecord | null;
  currentCalledCode?: string;
  onOpenBooking: () => void;
  onOpenRiwayat: () => void;
  onCancelTarget: (ticket: BookingQueueRecord) => void;
  onZoomQr?: () => void;
}

const QUEUE_STEPS: { status: QueueStatus; label: string }[] = [
  { status: 'WAITING', label: 'Booking' },
  { status: 'CHECKED_IN', label: 'Check-in' },
  { status: 'CALLED', label: 'Dipanggil' },
  { status: 'DONE', label: 'Selesai' },
];

function QueueCallStatus({ ticket, currentCalledCode }: { ticket: BookingQueueRecord; currentCalledCode?: string }) {
  const completed = ticket.queueStatus === 'DONE';
  const cancelled = ticket.bookingStatus === 'CANCELLED';

  let value = 'Menunggu panggilan loket/poli';
  if (cancelled) value = 'Dibatalkan';
  else if (completed) value = 'Pemanggilan selesai';
  else if (currentCalledCode) value = `${currentCalledCode} (Sedang dilayani)`;

  return (
    <div className="py-2.5 flex justify-between gap-2">
      <span className="text-slate-500">{completed || cancelled ? 'Status Panggilan' : 'Dipanggil Kini'}</span>
      <span className="font-bold text-[#0d9488] text-right">{value}</span>
    </div>
  );
}

function QueueProgress({ status }: { status: QueueStatus }) {
  const current = QUEUE_STEPS.findIndex((step) => step.status === status);
  if (current < 0) return null;

  return (
    <ol aria-label="Alur antrean" className="grid grid-cols-4 border-b border-slate-200 pb-3">
      {QUEUE_STEPS.map((step, index) => {
        const isCurrent = index === current;
        const isComplete = index < current || status === 'DONE';
        return (
          <li key={step.status} aria-current={isCurrent ? 'step' : undefined}
            className="relative flex min-w-0 flex-col items-center gap-1.5 text-center">
            {index < QUEUE_STEPS.length - 1 && (
              <span aria-hidden="true"
                className={`absolute left-1/2 -right-1/2 top-[11px] h-0.5 ${index < current ? 'bg-teal-600' : 'bg-slate-200'}`}
              />
            )}
            <span aria-hidden="true"
              className={`relative z-10 grid h-6 w-6 shrink-0 place-items-center rounded-full text-[11px] font-bold ${
                isCurrent ? 'bg-[#065f46] text-white' : isComplete ? 'bg-emerald-100 text-[#065f46]' : 'bg-slate-100 text-slate-500'
              }`}
            >
              {isComplete ? '✓' : index + 1}
            </span>
            <span className={`text-xs leading-tight ${isCurrent ? 'font-bold text-[#065f46]' : 'font-medium text-slate-600'}`}>
              {step.label}
              {index < current && <span className="sr-only">, sudah dilalui</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export const MobileAntreanTab: React.FC<MobileAntreanTabProps> = ({
  unreadNotifCount,
  onOpenNotif,
  onBack,
  activeTicket,
  currentCalledCode,
  onOpenBooking,
  onOpenRiwayat,
  onCancelTarget,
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
          <p data-guide-target="ticket-summary" className="text-[14px] font-bold text-slate-800">Belum Ada Tiket Antrean</p>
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
            <div data-guide-target="ticket-summary" className="flex items-center justify-between gap-2 text-[11px] font-semibold">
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

          {activeTicket.bookingStatus === 'BOOKED' && activeTicket.queueStatus === 'WAITING' && isCheckInExpired(activeTicket) && (
            <MobileReschedulePanel key={activeTicket.id} bookingId={activeTicket.id} />
          )}

          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
            {activeTicket.rescheduledAt && activeTicket.bookingStatus === 'BOOKED' && !isCheckInExpired(activeTicket) && (
              <p className="text-[12.5px] font-semibold text-amber-800">
                Jadwal dipindahkan karena batas check-in sebelumnya sudah lewat. Gunakan jadwal dan nomor antrean pada tiket ini.
              </p>
            )}
            {activeTicket.identityPending && activeTicket.bookingStatus === 'BOOKED' && (
              <p className="text-[12.5px] font-medium text-slate-600">Bawa identitas saat menunjukkan QR di loket.</p>
            )}
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[14px] font-extrabold text-[#065f46]">
                Detail Pendaftaran Antrean
              </h2>
              <MobileBookingStatusBadge booking={activeTicket} />
            </div>

            {activeTicket.bookingStatus !== 'CANCELLED' && <QueueProgress status={activeTicket.queueStatus} />}

            <div className="divide-y divide-slate-200 text-[12.5px]">
              {activeTicket.counterNumber && activeTicket.bookingStatus === 'BOOKED' && (
                <div className="py-2.5 flex justify-between gap-2">
                  <span className="text-slate-500">Loket Check-In</span>
                  <span className="font-bold text-slate-800 text-right">{activeTicket.counterNumber}</span>
                </div>
              )}
              {activeTicket.bookingStatus === 'BOOKED' && activeTicket.checkInClosesAt !== undefined && (
                <div className="py-2.5 flex justify-between gap-2">
                  <span className="text-slate-500">{activeTicket.checkInOpensAt === undefined ? 'Check-in sebelum' : 'Jam datang & check-in'}</span>
                  <span className="font-bold text-slate-800 text-right">
                    {activeTicket.checkInOpensAt !== undefined && `${formatJakartaClock(activeTicket.checkInOpensAt)} – `}
                    {formatJakartaTime(activeTicket.checkInClosesAt)}
                  </span>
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
                  {activeTicket.practiceStart && ` (${activeTicket.practiceStart} WIB)`}
                </span>
              </div>
              <QueueCallStatus ticket={activeTicket} currentCalledCode={currentCalledCode} />
            </div>

            <div className="space-y-2 pt-1">
              {activeTicket.bookingStatus === 'BOOKED' && (
                <Button variant="danger" size="md" fullWidth onClick={() => onCancelTarget(activeTicket)}>
                  Batalkan Booking
                </Button>
              )}
              <button
                type="button"
                data-guide-target="ticket-history"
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

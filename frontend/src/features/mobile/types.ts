import type { BookingQueueRecord } from '@/features/queue/types/queue.types';
import { isCheckInExpired } from '@/features/queue/utils/patientValidation';

export type MobileTab = 'beranda' | 'booking' | 'akun';
export type SubView = 'main' | 'layanan' | 'jadwal' | 'riwayat' | 'antrean';

export function isSessionEndCancellation(booking: BookingQueueRecord): boolean {
  return booking.bookingStatus === 'CANCELLED' && booking.cancellationReason === 'Sesi praktik sudah berakhir.';
}

export function getBookingNotificationId(booking: BookingQueueRecord): string {
  if (isSessionEndCancellation(booking)) return `${booking.id}:session-ended`;
  if (booking.bookingStatus === 'CANCELLED') return `${booking.id}:cancelled`;
  if (booking.queueStatus === 'CALLED') return `${booking.id}:called:${booking.callCount}`;
  if (booking.bookingStatus === 'CONFIRMED') return `${booking.id}:check-in`;
  return booking.rescheduledAt ? `${booking.id}:${booking.rescheduledAt}` : booking.id;
}

export const CANCEL_REASONS = [
  'Berhalangan hadir / jadwal mendadak',
  'Salah pilih poliklinik atau dokter',
  'Pindah jadwal kunjungan ke hari lain',
  'Lainnya',
];

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'US';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export function generateRm(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rand = String(Math.floor(1000 + Math.random() * 9000));
  return `RM-${y}${m}${d}-${rand}`;
}

export function getTodayDisplay(): string {
  const now = new Date();
  const d = String(now.getDate()).padStart(2, '0');
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const y = now.getFullYear();
  return `${d}/${m}/${y}`;
}

export function getStatusBadge(b: BookingQueueRecord): { label: string; cls: string } {
  if (b.bookingStatus === 'CANCELLED') {
    return { label: 'Dibatalkan', cls: 'bg-rose-600 text-white' };
  }
  if (b.queueStatus === 'DONE') {
    return {
      label: 'Selesai Diperiksa',
      cls: 'bg-gradient-to-r from-[#065f46] via-[#0d9488] to-[#10b981] text-white',
    };
  }
  if (b.queueStatus === 'CHECKED_IN' || b.queueStatus === 'CALLED') {
    return {
      label: b.queueStatus === 'CALLED' ? 'Dipanggil' : 'Checked-In',
      cls: 'bg-blue-700 text-white',
    };
  }
  if (b.bookingStatus === 'BOOKED' && isCheckInExpired(b)) {
    return { label: 'Check-In Ditutup', cls: 'bg-amber-100 text-amber-900' };
  }
  return {
    label: 'Dalam Antrean',
    cls: 'bg-gradient-to-r from-[#065f46] via-[#0d9488] to-[#10b981] text-white',
  };
}

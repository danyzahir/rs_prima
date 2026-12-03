'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useToast } from '@/components/ui';
import { apiRequest } from '@/lib/apiClient';
import type {
  BookingQueueRecord,
  CallLogEntry,
  CreateBookingInput,
  DoctorItem,
  PatientCategoryType,
  PolyclinicItem,
} from '../types/queue.types';

interface ScheduleQuotaItem {
  scheduleUid: string;
  doctorInitials: string;
  polyclinicId: number;
  practiceDate: string;
  patientType: PatientCategoryType;
  totalQuota: number;
  bookedCount: number;
  remainingQuota: number;
}

interface QueueContextValue {
  polyclinics: PolyclinicItem[];
  doctors: DoctorItem[];
  bookings: BookingQueueRecord[];
  quotas: ScheduleQuotaItem[];
  callLogs: CallLogEntry[];
  activeCalledId: string;
  activeCalledByPoli: Record<number, string>;
  pendingCheckInBadgeCount: number;
  readyTtsBadgeCount: number;
  getQuotaStats: (patientType: PatientCategoryType, doctorInitials?: string) => { total: number; booked: number; remaining: number };
  getNextQueueCode: (doctorInitials: string, patientType?: PatientCategoryType) => string;
  createBooking: (input: CreateBookingInput) => BookingQueueRecord;
  checkInBooking: (bookingId: string) => void;
  cancelBooking: (bookingId: string, reason: string) => BookingQueueRecord | null;
  callQueueItem: (bookingId: string) => BookingQueueRecord | null;
  markQueueDone: (bookingId: string) => void;
  reCallFromLog: (logId: string) => CallLogEntry | null;
}

interface QueueStateResponse {
  polyclinics: PolyclinicItem[];
  doctors: DoctorItem[];
  bookings: BookingQueueRecord[];
  quotas?: ScheduleQuotaItem[];
}

const QueueContext = createContext<QueueContextValue | null>(null);

function nowTimeHm(): string {
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
    .format(new Date())
    .replace('.', ':');
}

export const QueueProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { showToast } = useToast();
  const [polyclinics, setPolyclinics] = useState<PolyclinicItem[]>([]);
  const [doctors, setDoctors] = useState<DoctorItem[]>([]);
  const [bookings, setBookings] = useState<BookingQueueRecord[]>([]);
  const [quotas, setQuotas] = useState<ScheduleQuotaItem[]>([]);
  const [callLogs, setCallLogs] = useState<CallLogEntry[]>([]);
  const [activeCalledId, setActiveCalledId] = useState<string>('');
  const [activeCalledByPoli, setActiveCalledByPoli] = useState<Record<number, string>>({});

  const loadState = useCallback(async () => {
    try {
      const data = await apiRequest<QueueStateResponse>('/queue/state');
      if (Array.isArray(data.polyclinics)) setPolyclinics(data.polyclinics);
      if (Array.isArray(data.doctors)) setDoctors(data.doctors);
      if (Array.isArray(data.quotas)) setQuotas(data.quotas);
      if (Array.isArray(data.bookings)) {
        setBookings(data.bookings);
        const calledList = data.bookings.filter((b) => b.queueStatus === 'CALLED');
        if (calledList.length > 0) {
          setActiveCalledId(calledList[0].id);
          const byPoli: Record<number, string> = {};
          for (const item of calledList) {
            if (!byPoli[item.polyclinicId]) byPoli[item.polyclinicId] = item.id;
          }
          setActiveCalledByPoli(byPoli);
        }
      }
    } catch {
      // Backend unreachable or empty; keep empty state
    }
  }, []);

  useEffect(() => {
    void loadState();
  }, [loadState]);

  function getQuotaStats(patientType: PatientCategoryType, doctorInitials?: string) {
    const matched = quotas.find(
      (q) =>
        q.patientType === patientType &&
        (!doctorInitials || q.doctorInitials.toUpperCase() === doctorInitials.toUpperCase()),
    );
    if (matched) {
      return {
        total: matched.totalQuota,
        booked: matched.bookedCount,
        remaining: matched.remainingQuota,
      };
    }
    const total = patientType === 'UMUM' ? 25 : 10;
    const booked = bookings.filter(
      (b) =>
        b.patientType === patientType &&
        b.bookingStatus !== 'CANCELLED' &&
        (!doctorInitials || b.doctorInitials.toUpperCase() === doctorInitials.toUpperCase()),
    ).length;
    return {
      total,
      booked: Math.min(total, booked),
      remaining: Math.max(0, total - booked),
    };
  }

  function getNextQueueCode(doctorInitials: string, patientType: PatientCategoryType = 'UMUM'): string {
    const used = new Set(
      bookings
        .filter((b) => b.doctorInitials === doctorInitials && b.bookingStatus !== 'CANCELLED')
        .map((b) => b.queueNumber),
    );
    const vipQuota = quotas.find(
      (q) => q.patientType === 'VIP' && q.doctorInitials.toUpperCase() === doctorInitials.toUpperCase(),
    );
    const vipTotal = vipQuota ? vipQuota.totalQuota : 10;
    let nextNum = patientType === 'VIP' ? 1 : vipTotal + 1;
    while (used.has(nextNum)) {
      nextNum++;
    }
    return `${doctorInitials}-${String(nextNum).padStart(2, '0')}`;
  }

  function createBooking(input: CreateBookingInput): BookingQueueRecord {
    const poli = polyclinics.find((p) => p.id === input.polyclinicId) || {
      id: input.polyclinicId,
      code: 'POLI',
      name: 'Poliklinik',
      roomNumber: '-',
    };
    const doc = doctors.find((d) => d.initials === input.doctorInitials) || {
      id: 0,
      initials: input.doctorInitials,
      fullName: input.doctorInitials,
      specialization: '',
      polyclinicId: input.polyclinicId,
    };
    const queueCode = getNextQueueCode(doc.initials, input.patientType);
    const queueNumber = Number(queueCode.split('-')[1] || 1);
    const tempId = `bk-temp-${Date.now()}`;
    const hm = nowTimeHm();

    const optimistic: BookingQueueRecord = {
      id: tempId,
      bookingCode: `BK-${Date.now().toString().slice(-6)}`,
      queueCode,
      queueNumber,
      patientName: input.patientName.trim(),
      nik: input.nik.trim(),
      medicalRecordNo: input.medicalRecordNo.trim(),
      birthDate: input.birthDate.trim(),
      gender: input.gender,
      phone: input.phone.trim(),
      address: input.address.trim(),
      patientType: input.patientType,
      polyclinicId: poli.id,
      polyclinicName: poli.name,
      roomNumber: poli.roomNumber,
      doctorInitials: doc.initials,
      doctorName: doc.fullName,
      visitDate: input.visitDate,
      sessionName: input.sessionName,
      complaint: input.complaint.trim() || 'Konsultasi poliklinik rawat jalan.',
      bookingStatus: 'BOOKED',
      queueStatus: 'WAITING',
      bookedTimeLabel: `Hari ini • ${hm} WIB`,
      callCount: 0,
    };

    setBookings((prev) => [optimistic, ...prev]);

    void apiRequest<BookingQueueRecord>('/queue/bookings', {
      method: 'POST',
      body: JSON.stringify(input),
    })
      .then((saved) => {
        setBookings((prev) => prev.map((b) => (b.id === tempId ? saved : b)));
        showToast(`Booking ${saved.queueCode} (${saved.patientName}) tersimpan di database.`);
      })
      .catch((err) => {
        setBookings((prev) => prev.filter((b) => b.id !== tempId));
        showToast(err instanceof Error ? err.message : 'Gagal membuat booking.', { tone: 'warning' });
      });

    return optimistic;
  }

  function checkInBooking(bookingId: string): void {
    const target = bookings.find((b) => b.id === bookingId);
    const hm = nowTimeHm();
    setBookings((prev) =>
      prev.map((b) =>
        b.id === bookingId
          ? {
              ...b,
              bookingStatus: 'CONFIRMED',
              queueStatus: 'CHECKED_IN',
              checkedInLabel: `Loket 1 • ${hm} WIB`,
            }
          : b,
      ),
    );
    void apiRequest(`/queue/bookings/${bookingId}/checkin`, { method: 'POST' })
      .then(() => {
        if (target) showToast(`Check-In ${target.queueCode} (${target.patientName}) berhasil.`);
      })
      .catch((err) => {
        showToast(err instanceof Error ? err.message : 'Gagal check-in.', { tone: 'warning' });
      });
  }

  function cancelBooking(bookingId: string, reason: string): BookingQueueRecord | null {
    const found = bookings.find((b) => b.id === bookingId);
    if (!found || found.bookingStatus === 'CANCELLED') return null;

    const cancelledRecord: BookingQueueRecord = {
      ...found,
      bookingStatus: 'CANCELLED',
      cancellationReason: reason,
      queueStatus: 'SKIPPED',
    };

    setBookings((prev) => prev.map((b) => (b.id === bookingId ? cancelledRecord : b)));
    void apiRequest(`/queue/bookings/${bookingId}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    })
      .then(() => {
        showToast(`Booking ${found.queueCode} (${found.patientName}) dibatalkan.`, {
          tone: 'warning',
          title: 'Dibatalkan',
        });
      })
      .catch((err) => {
        showToast(err instanceof Error ? err.message : 'Gagal membatalkan booking.', { tone: 'warning' });
      });

    return cancelledRecord;
  }

  function callQueueItem(bookingId: string): BookingQueueRecord | null {
    const hm = nowTimeHm();
    const found = bookings.find((b) => b.id === bookingId);
    if (!found) return null;

    const nextCount = found.callCount + 1;
    const updated: BookingQueueRecord = {
      ...found,
      queueStatus: 'CALLED',
      callCount: nextCount,
      lastCalledTime: hm,
      calledByOfficer: 'Petugas Poli',
    };

    setBookings((prev) => prev.map((b) => (b.id === bookingId ? updated : b)));
    setActiveCalledId(bookingId);
    setActiveCalledByPoli((prev) => ({ ...prev, [found.polyclinicId]: bookingId }));
    setCallLogs((prev) => [
      {
        id: `log-${Date.now()}`,
        queueCode: found.queueCode,
        patientName: found.patientName,
        polyclinicName: found.polyclinicName.replace('Poliklinik ', 'Poli '),
        roomNumber: found.roomNumber.replace('Ruang ', 'R.'),
        callNumber: nextCount,
        statusLabel: 'Dipanggil',
        officerName: 'Petugas Poli',
        timeLabel: hm,
      },
      ...prev,
    ]);

    void apiRequest(`/queue/bookings/${bookingId}/call`, { method: 'POST' })
      .then(() => {
        showToast(`Memanggil antrean ${found.queueCode} (${found.patientName}).`, {
          tone: 'info',
          title: 'Panggilan Antrean',
        });
      })
      .catch((err) => {
        showToast(err instanceof Error ? err.message : 'Gagal memanggil antrean.', { tone: 'warning' });
      });

    return updated;
  }

  function markQueueDone(bookingId: string): void {
    const target = bookings.find((b) => b.id === bookingId);
    setBookings((prev) => prev.map((b) => (b.id === bookingId ? { ...b, queueStatus: 'DONE' } : b)));
    void apiRequest(`/queue/bookings/${bookingId}/done`, { method: 'POST' })
      .then(() => {
        if (target) showToast(`Antrean ${target.queueCode} (${target.patientName}) masuk poliklinik.`);
      })
      .catch((err) => {
        showToast(err instanceof Error ? err.message : 'Gagal menyelesaikan antrean.', { tone: 'warning' });
      });
  }

  function reCallFromLog(logId: string): CallLogEntry | null {
    const hm = nowTimeHm();
    const target = callLogs.find((l) => l.id === logId);
    if (!target) return null;
    const nextEntry: CallLogEntry = {
      ...target,
      id: `log-${Date.now()}`,
      callNumber: target.callNumber + 1,
      statusLabel: 'Dipanggil',
      timeLabel: hm,
    };
    setCallLogs((prev) => [nextEntry, ...prev]);
    showToast(`Memanggil ulang ${target.queueCode} (${target.patientName}).`, {
      tone: 'info',
      title: 'Panggil Ulang',
    });
    return nextEntry;
  }

  const value = useMemo<QueueContextValue>(() => {
    const pendingCheckInBadgeCount = bookings.filter((b) => b.bookingStatus === 'BOOKED').length;
    const readyTtsBadgeCount = bookings.filter(
      (b) => b.bookingStatus !== 'CANCELLED' && (b.queueStatus === 'CHECKED_IN' || b.queueStatus === 'CALLED'),
    ).length;

    return {
      polyclinics,
      doctors,
      bookings,
      quotas,
      callLogs,
      activeCalledId,
      activeCalledByPoli,
      pendingCheckInBadgeCount,
      readyTtsBadgeCount,
      getQuotaStats,
      getNextQueueCode,
      createBooking,
      checkInBooking,
      cancelBooking,
      callQueueItem,
      markQueueDone,
      reCallFromLog,
    };
  }, [polyclinics, doctors, bookings, callLogs, activeCalledId, activeCalledByPoli]);

  return <QueueContext.Provider value={value}>{children}</QueueContext.Provider>;
};

export function useQueueStore(): QueueContextValue {
  const ctx = useContext(QueueContext);
  if (!ctx) {
    throw new Error('useQueueStore must be used inside QueueProvider');
  }
  return ctx;
}

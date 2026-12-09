'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useToast } from '@/components/ui';
import type { CounterNumber } from '@/features/auth/types/auth.types';
import { apiRequest } from '@/lib/apiClient';
import { useVisiblePolling } from '@/lib/useVisiblePolling';
import { isBookingClosed, toDisplayDate, toInputDate } from '../utils/patientValidation';
import type {
  BookingQueueRecord,
  BookingReschedule,
  BookingRescheduleOffer,
  CheckInPatientInput,
  CreateBookingInput,
  DoctorItem,
  PatientCategoryType,
  PolyclinicItem,
  QueueCallResult,
  SessionName,
} from '../types/queue.types';

interface ScheduleQuotaItem {
  scheduleUid: string;
  doctorInitials: string;
  polyclinicId: number;
  practiceDate: string;
  practiceStart?: string;
  sessionName: SessionName;
  patientType: PatientCategoryType;
  totalQuota: number;
  bookedCount: number;
  remainingQuota: number;
  bookingClosesAt?: number;
}

interface QueueContextValue {
  polyclinics: PolyclinicItem[];
  doctors: DoctorItem[];
  bookings: BookingQueueRecord[];
  openCounters: CounterNumber[];
  operatorCounter?: CounterNumber;
  quotas: ScheduleQuotaItem[];
  activeCalledByPoli: Record<number, string>;
  queueStatus: 'loading' | 'ready' | 'error';
  refreshBookings: () => Promise<BookingQueueRecord[] | null>;
  setReducedPolling: (enabled: boolean) => void;
  setQuotaView: (enabled: boolean) => void;
  pendingCheckInBadgeCount: number;
  readyTtsBadgeCount: number;
  getQuotaStats: (patientType: PatientCategoryType, doctorInitials: string, visitDate: string, sessionName: SessionName) => { total: number; booked: number; remaining: number; bookingClosesAt?: number };
  getNextQueueCode: (doctorInitials: string, patientType: PatientCategoryType, visitDate: string, sessionName: SessionName) => string;
  createBooking: (input: CreateBookingInput) => Promise<BookingQueueRecord>;
  checkInBooking: (bookingId: string, counterNumber?: CounterNumber, options?: CheckInOptions) => Promise<'checked-in' | 'rescheduled' | null>;
  previewReschedule: (bookingId: string) => Promise<BookingRescheduleOffer>;
  confirmReschedule: (bookingId: string, offer: BookingRescheduleOffer) => Promise<void>;
  transferBookingCounter: (bookingId: string, counterNumber: CounterNumber) => Promise<void>;
  cancelBooking: (bookingId: string, reason: string) => Promise<boolean>;
  callQueueItem: (bookingId: string) => Promise<QueueCallResult | null>;
  callNextInPoli: (polyclinicId: number) => Promise<QueueCallResult | null>;
  markQueueDone: (bookingId: string) => Promise<void>;
}

interface CheckInOptions {
  patient?: CheckInPatientInput;
  scannedCode?: string;
}

interface QueueStateResponse {
  polyclinics: PolyclinicItem[];
  doctors: DoctorItem[];
  bookings: BookingQueueRecord[];
  quotas?: ScheduleQuotaItem[];
  openCounters?: CounterNumber[];
  operatorCounter?: CounterNumber;
}

interface QueueRefresh {
  pending: boolean;
  includesQuotas: boolean;
  result: Promise<BookingQueueRecord[] | null>;
}

const QUEUE_REFRESH_MS = 5000;
const REDUCED_QUEUE_REFRESH_MS = 30000;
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

export const QueueProvider: React.FC<{ children: React.ReactNode; assignedCounter?: CounterNumber; includeQuotas?: boolean }> = ({ children, assignedCounter, includeQuotas = true }) => {
  const { showToast } = useToast();
  const [polyclinics, setPolyclinics] = useState<PolyclinicItem[]>([]);
  const [doctors, setDoctors] = useState<DoctorItem[]>([]);
  const [bookings, setBookings] = useState<BookingQueueRecord[]>([]);
  const [queueStatus, setQueueStatus] = useState<QueueContextValue['queueStatus']>('loading');
  const [quotas, setQuotas] = useState<ScheduleQuotaItem[]>([]);
  const [openCounters, setOpenCounters] = useState<CounterNumber[]>([]);
  const [operatorCounter, setOperatorCounter] = useState(assignedCounter);
  const [reducedPolling, setReducedPolling] = useState(false);
  const [quotaView, setQuotaView] = useState(false);
  const loadQuotas = includeQuotas || quotaView;
  const queueRequest = useRef<QueueRefresh | null>(null);
  const pendingQueueActions = useRef(new Set<string>());

  const loadState = useCallback((force = false) => {
    if (!force && queueRequest.current?.pending && queueRequest.current.includesQuotas === loadQuotas) {
      return queueRequest.current.result;
    }

    // A refresh started after a write supersedes any older read still in flight.
    const refresh: QueueRefresh = {
      pending: true,
      includesQuotas: loadQuotas,
      result: apiRequest<QueueStateResponse>(loadQuotas ? '/queue/state' : '/queue/state?quotas=0', { signal: AbortSignal.timeout(12000) })
        .then((data) => {
          if (queueRequest.current !== refresh) return queueRequest.current?.result ?? null;
          setPolyclinics(data.polyclinics);
          setDoctors(data.doctors);
          if (loadQuotas) setQuotas(data.quotas ?? []);
          setOpenCounters(data.openCounters ?? []);
          setOperatorCounter(data.operatorCounter ?? assignedCounter);
          setBookings(data.bookings);
          setQueueStatus('ready');
          return data.bookings;
        })
        .catch(() => {
          if (queueRequest.current !== refresh) return queueRequest.current?.result ?? null;
          setQueueStatus('error');
          return null;
        })
        .finally(() => { refresh.pending = false; }),
    };
    queueRequest.current = refresh;
    return refresh.result;
  }, [assignedCounter, loadQuotas]);

  const refreshBookings = useCallback(() => loadState(true), [loadState]);

  const pollState = useCallback(async () => (await loadState()) !== null, [loadState]);
  useVisiblePolling(pollState, reducedPolling ? REDUCED_QUEUE_REFRESH_MS : QUEUE_REFRESH_MS);

  const activeCalledByPoli = useMemo(() => {
    const called = bookings
      .filter(({ queueStatus }) => queueStatus === 'CALLED')
      .sort((a, b) => (b.lastCalledAt ?? 0) - (a.lastCalledAt ?? 0));
    const byPoli: Record<number, string> = {};
    for (const item of called) {
      if (!byPoli[item.polyclinicId]) byPoli[item.polyclinicId] = item.id;
    }
    return byPoli;
  }, [bookings]);

  function matchQuota(patientType: PatientCategoryType, doctorInitials: string, visitDate: string, sessionName: SessionName) {
    const matches = quotas.filter((entry) =>
      entry.patientType === patientType &&
      entry.doctorInitials === doctorInitials &&
      entry.practiceDate === toInputDate(visitDate) &&
      entry.sessionName === sessionName,
    );
    const open = matches.filter((entry) => !isBookingClosed(entry.bookingClosesAt));
    return open.find((entry) => entry.remainingQuota > 0) ?? open[0] ?? matches[0];
  }

  function getQuotaStats(patientType: PatientCategoryType, doctorInitials: string, visitDate: string, sessionName: SessionName) {
    const match = matchQuota(patientType, doctorInitials, visitDate, sessionName);
    return {
      total: match?.totalQuota ?? 0,
      booked: match?.bookedCount ?? 0,
      remaining: match?.remainingQuota ?? 0,
      bookingClosesAt: match?.bookingClosesAt,
    };
  }

  function getNextQueueCode(doctorInitials: string, patientType: PatientCategoryType, visitDate: string, sessionName: SessionName): string {
    const selectedQuota = matchQuota(patientType, doctorInitials, visitDate, sessionName);
    const used = new Set(
      bookings
        .filter((b) => b.doctorInitials === doctorInitials && b.bookingStatus !== 'CANCELLED' &&
          b.visitDate === toInputDate(visitDate) && b.sessionName === sessionName &&
          (!selectedQuota?.practiceStart || b.practiceStart === selectedQuota.practiceStart))
        .map((b) => b.queueNumber),
    );
    const vipQuota = quotas.find((entry) => entry.scheduleUid === selectedQuota?.scheduleUid && entry.patientType === 'VIP');
    let nextNum = patientType === 'VIP' ? 1 : (vipQuota?.totalQuota ?? 0) + 1;
    while (used.has(nextNum)) nextNum++;
    return `${doctorInitials}-${String(nextNum).padStart(2, '0')}`;
  }

  async function createBooking(input: CreateBookingInput): Promise<BookingQueueRecord> {
    try {
      const saved = await apiRequest<BookingQueueRecord>('/queue/bookings', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      setBookings((prev) => [saved, ...prev.filter((b) => b.id !== saved.id)]);
      showToast(`Booking ${saved.queueCode} (${saved.patientName}) tersimpan.`);
      return saved;
    } finally {
      void refreshBookings();
    }
  }

  async function checkInBooking(bookingId: string, counterNumber: CounterNumber = 'Loket 1', options: CheckInOptions = {}): Promise<'checked-in' | 'rescheduled' | null> {
    const booking = bookings.find((b) => b.id === bookingId);
    try {
      const result = await apiRequest<{ rescheduled?: BookingReschedule }>(`/queue/bookings/${bookingId}/checkin`, {
        method: 'POST',
        body: JSON.stringify({ counterNumber, ...options }),
      });
      if (result?.rescheduled) {
        const moved = result.rescheduled;
        setBookings((prev) => prev.map((b) => b.id === bookingId ? { ...b, ...moved } : b));
        showToast(`Booking dipindah ke ${toDisplayDate(moved.visitDate)} pukul ${moved.practiceStart} WIB. Nomor baru ${moved.queueCode}.`, { tone: 'warning' });
        return 'rescheduled';
      }
      setBookings((prev) => prev.map((b) => b.id === bookingId ? {
        ...b,
        identityPending: options.patient ? false : b.identityPending,
        counterNumber: b.counterNumber ?? counterNumber,
        bookingStatus: 'CONFIRMED',
        queueStatus: b.bookingStatus === 'CONFIRMED' ? b.queueStatus : 'CHECKED_IN',
        checkedInLabel: b.checkedInLabel ?? `${counterNumber} • ${nowTimeHm()} WIB`,
      } : b));
      const queueLabel = booking?.queueCode ? ` antrean ${booking.queueCode}` : '';
      showToast(booking?.bookingStatus === 'CONFIRMED' ? 'Identitas pasien berhasil disimpan.'
        : `Check-in${queueLabel} di ${counterNumber} berhasil.`, { module: 'Check-In' });
      return 'checked-in';
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal check-in.', { tone: 'warning' });
      return null;
    } finally {
      void refreshBookings();
    }
  }

  function previewReschedule(bookingId: string): Promise<BookingRescheduleOffer> {
    return apiRequest<BookingRescheduleOffer>(`/queue/bookings/${bookingId}/reschedule`);
  }

  async function confirmReschedule(bookingId: string, offer: BookingRescheduleOffer): Promise<void> {
    try {
      const moved = await apiRequest<BookingReschedule>(`/queue/bookings/${bookingId}/reschedule`, {
        method: 'POST',
        body: JSON.stringify(offer),
      });
      setBookings((prev) => prev.map((booking) => booking.id === bookingId ? { ...booking, ...moved } : booking));
    } finally {
      void refreshBookings();
    }
  }

  async function transferBookingCounter(bookingId: string, counterNumber: CounterNumber): Promise<void> {
    const actionKey = `transfer-${bookingId}`;
    if (pendingQueueActions.current.has(actionKey)) return;
    pendingQueueActions.current.add(actionKey);
    try {
      await apiRequest(`/queue/bookings/${bookingId}/transfer-counter`, {
        method: 'POST',
        body: JSON.stringify({ counterNumber }),
      });
      setBookings((prev) => prev.map((b) => b.id === bookingId ? { ...b, counterNumber } : b));
      showToast(`Tiket dipindahkan ke ${counterNumber}.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memindahkan tiket.', { tone: 'warning' });
    } finally {
      pendingQueueActions.current.delete(actionKey);
      void refreshBookings();
    }
  }

  async function cancelBooking(bookingId: string, reason: string): Promise<boolean> {
    try {
      await apiRequest(`/queue/bookings/${bookingId}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      });
      setBookings((prev) => prev.map((b) => b.id === bookingId ? {
        ...b,
        bookingStatus: 'CANCELLED',
        cancellationReason: reason,
        queueStatus: 'SKIPPED',
      } : b));
      showToast('Booking dibatalkan.', { tone: 'warning' });
      return true;
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal membatalkan booking.', { tone: 'warning' });
      return false;
    } finally {
      void refreshBookings();
    }
  }

  async function callQueue(path: string, actionKey: string): Promise<QueueCallResult | null> {
    if (pendingQueueActions.current.has(actionKey)) return null;
    pendingQueueActions.current.add(actionKey);
    try {
      const result = await apiRequest<QueueCallResult>(path, { method: 'POST' });
      setBookings((prev) => prev.map((b) => b.id === result.bookingId ? {
        ...b,
        queueStatus: 'CALLED',
        callCount: result.callCount,
        lastCalledTime: result.lastCalledTime,
        lastCalledAt: result.lastCalledAt,
        calledByOfficer: result.calledByOfficer,
      } : b));
      showToast(`Memanggil antrean ${result.queueCode}.`, {
        tone: 'info',
        title: 'Panggilan Antrean',
      });
      return result;
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memanggil antrean.', { tone: 'warning' });
      return null;
    } finally {
      pendingQueueActions.current.delete(actionKey);
      void refreshBookings();
    }
  }

  function callQueueItem(bookingId: string) {
    return callQueue(`/queue/bookings/${bookingId}/call`, bookingId);
  }

  function callNextInPoli(polyclinicId: number) {
    return callQueue(`/queue/polyclinics/${polyclinicId}/call-next`, `next-${polyclinicId}`);
  }

  async function markQueueDone(bookingId: string): Promise<void> {
    if (pendingQueueActions.current.has(bookingId)) return;
    pendingQueueActions.current.add(bookingId);
    try {
      await apiRequest(`/queue/bookings/${bookingId}/done`, { method: 'POST' });
      setBookings((prev) => prev.map((b) => b.id === bookingId ? { ...b, queueStatus: 'DONE' } : b));
      showToast('Status antrean masuk poliklinik tersimpan.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyelesaikan antrean.', { tone: 'warning' });
    } finally {
      pendingQueueActions.current.delete(bookingId);
      void refreshBookings();
    }
  }

  const value = useMemo<QueueContextValue>(() => {
    const pendingCheckInBadgeCount = bookings.filter((b) => b.bookingStatus === 'BOOKED' &&
      (!operatorCounter || !b.counterNumber || b.counterNumber === operatorCounter)).length;
    const readyTtsBadgeCount = bookings.filter(
      (b) => b.bookingStatus !== 'CANCELLED' && (b.queueStatus === 'CHECKED_IN' || b.queueStatus === 'CALLED'),
    ).length;

    return {
      polyclinics,
      doctors,
      bookings,
      openCounters,
      operatorCounter,
      quotas,
      activeCalledByPoli,
      queueStatus,
      refreshBookings,
      setReducedPolling,
      setQuotaView,
      pendingCheckInBadgeCount,
      readyTtsBadgeCount,
      getQuotaStats,
      getNextQueueCode,
      createBooking,
      checkInBooking,
      previewReschedule,
      confirmReschedule,
      transferBookingCounter,
      cancelBooking,
      callQueueItem,
      callNextInPoli,
      markQueueDone,
    };
  }, [polyclinics, doctors, bookings, quotas, openCounters, operatorCounter, activeCalledByPoli, queueStatus, refreshBookings, showToast]);

  return <QueueContext.Provider value={value}>{children}</QueueContext.Provider>;
};

export function useQueueStore(): QueueContextValue {
  const ctx = useContext(QueueContext);
  if (!ctx) {
    throw new Error('useQueueStore must be used inside QueueProvider');
  }
  return ctx;
}

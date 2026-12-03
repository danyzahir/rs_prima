'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ToastProvider } from '@/components/ui';
import { AdminProvider, useAdminStore } from '@/features/admin/store/AdminContext';
import type { AuthenticatedUser } from '@/features/auth/types/auth.types';
import {
  clearOperationalSession,
  getOperationalSession,
  saveOperationalSession,
  SESSION_CHANGE_EVENT,
} from '@/features/auth/utils/sessionStorage';
import { QueueProvider, useQueueStore } from '@/features/queue/store/QueueContext';
import type { BookingQueueRecord, PatientCategoryType, SessionName } from '@/features/queue/types/queue.types';
import {
  sanitizeDigits,
  toDisplayDate,
  toInputDate,
  validateNik,
  validatePhone,
} from '@/features/queue/utils/patientValidation';
import { apiRequest } from '@/lib/apiClient';
import { clientEnv } from '@/lib/env';

type MobileTab = 'beranda' | 'booking' | 'antrean' | 'akun';
type SubView = 'main' | 'jadwal' | 'riwayat';

function QrCodeSvg({ value, className = 'w-full h-full' }: { value: string; className?: string }) {
  const size = 21;
  const isFinder = (r: number, c: number) =>
    (r < 7 && c < 7) || (r < 7 && c >= size - 7) || (r >= size - 7 && c < 7);

  const isFinderOn = (r: number, c: number) => {
    const lr = r >= size - 7 ? r - (size - 7) : r;
    const lc = c >= size - 7 ? c - (size - 7) : c;
    return (
      lr === 0 ||
      lr === 6 ||
      lc === 0 ||
      lc === 6 ||
      (lr >= 2 && lr <= 4 && lc >= 2 && lc <= 4)
    );
  };

  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  const cells: React.ReactElement[] = [];
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      let on = false;
      if (isFinder(r, c)) {
        on = isFinderOn(r, c);
      } else if (r === 6 || c === 6) {
        on = (r + c) % 2 === 0;
      } else {
        const seed = Math.imul(hash ^ (r * 31 + c * 17), 2654435761) >>> 0;
        on = (seed & 1) === 1;
      }
      if (on) {
        cells.push(<rect key={`${r}-${c}`} x={c + 1} y={r + 1} width={1} height={1} fill="#0f172a" />);
      }
    }
  }

  return (
    <svg viewBox="0 0 23 23" className={className} aria-label={`QR Code ${value}`}>
      <rect width="23" height="23" fill="#ffffff" />
      {cells}
    </svg>
  );
}

const CANCEL_REASONS = [
  'Berhalangan hadir / jadwal mendadak',
  'Salah pilih poliklinik atau dokter',
  'Pindah jadwal kunjungan ke hari lain',
  'Lainnya',
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'US';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

function generateRm(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rand = String(Math.floor(1000 + Math.random() * 9000));
  return `RM-${y}${m}${d}-${rand}`;
}

function getTodayDisplay(): string {
  const now = new Date();
  const d = String(now.getDate()).padStart(2, '0');
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const y = now.getFullYear();
  return `${d}/${m}/${y}`;
}

function ChevronLeftIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5L8.25 12l7.5-7.5" />
    </svg>
  );
}

function ChevronRightIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.4}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
    </svg>
  );
}

function getStatusBadge(b: BookingQueueRecord): { label: string; cls: string } {
  if (b.bookingStatus === 'CANCELLED') {
    return { label: 'Dibatalkan', cls: 'bg-rose-600 text-white' };
  }
  if (b.queueStatus === 'DONE') {
    return { label: 'Selesai Diperiksa', cls: 'bg-gradient-to-r from-[#065f46] via-[#0d9488] to-[#10b981] text-white' };
  }
  if (b.queueStatus === 'CHECKED_IN' || b.queueStatus === 'CALLED') {
    return {
      label: b.queueStatus === 'CALLED' ? 'Dipanggil' : 'Checked-In',
      cls: 'bg-blue-700 text-white',
    };
  }
  return { label: 'Dalam Antrean', cls: 'bg-gradient-to-r from-[#065f46] via-[#0d9488] to-[#10b981] text-white' };
}

function MobileUserPortalContent() {
  const router = useRouter();
  const { schedules } = useAdminStore();
  const {
    polyclinics,
    doctors,
    bookings,
    getQuotaStats,
    getNextQueueCode,
    createBooking,
    cancelBooking,
  } = useQueueStore();

  const [tab, setTab] = useState<MobileTab>('beranda');
  const [subView, setSubView] = useState<SubView>('main');
  const [session, setSession] = useState<AuthenticatedUser>(() => getOperationalSession());
  const [mounted, setMounted] = useState(false);

  // Beranda search & schedule/history filters
  const [homeSearch, setHomeSearch] = useState('');
  const [jadwalFilter, setJadwalFilter] = useState<'ALL' | SessionName>('ALL');
  const [riwayatFilter, setRiwayatFilter] = useState<'ALL' | 'AKTIF' | 'SELESAI'>('ALL');
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);

  // Booking form state
  const [patientType, setPatientType] = useState<PatientCategoryType>('UMUM');
  const [polyclinicId, setPolyclinicId] = useState<number>(0);
  const [doctorInitials, setDoctorInitials] = useState<string>('');
  const [visitDate, setVisitDate] = useState<string>(getTodayDisplay());
  const [sessionName, setSessionName] = useState<SessionName>('PAGI');
  const [nik, setNik] = useState('3273011504920001');
  const [medicalRecordNo, setMedicalRecordNo] = useState('RM-2026-00124');
  const [patientName, setPatientName] = useState('');
  const [birthDate] = useState('15/04/1995');
  const [gender] = useState<'Laki-laki' | 'Perempuan'>('Laki-laki');
  const [phone, setPhone] = useState('081234567890');
  const [address, setAddress] = useState('');
  const [complaint, setComplaint] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  // Notification & QR zoom modal state
  const [notifOpen, setNotifOpen] = useState(false);
  const [readNotifIds, setReadNotifIds] = useState<string[]>([]);
  const [qrZoomOpen, setQrZoomOpen] = useState(false);

  // Cancel modal state
  const [cancelTarget, setCancelTarget] = useState<BookingQueueRecord | null>(null);
  const [cancelReason, setCancelReason] = useState(CANCEL_REASONS[0]);

  // Edit profile modal state
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [profName, setProfName] = useState('');
  const [profEmail, setProfEmail] = useState('');
  const [profPass, setProfPass] = useState('');
  const [profNotice, setProfNotice] = useState<string | null>(null);

  useEffect(() => {
    setMounted(true);
    setMedicalRecordNo(generateRm());
    const sync = () => {
      const s = getOperationalSession();
      setSession(s);
      setPatientName((prev) => prev || s.fullName);
      setProfName(s.fullName);
      setProfEmail(s.email || '');
    };
    sync();
    window.addEventListener(SESSION_CHANGE_EVENT, sync);
    return () => window.removeEventListener(SESSION_CHANGE_EVENT, sync);
  }, []);

  const selectedPoli = polyclinics.find((p) => p.id === polyclinicId) || polyclinics[0] || null;
  useEffect(() => {
    if (polyclinics.length > 0 && !polyclinics.some((p) => p.id === polyclinicId)) {
      setPolyclinicId(polyclinics[0].id);
    }
  }, [polyclinics, polyclinicId]);

  const doctorsForPoli = useMemo(
    () => (selectedPoli ? doctors.filter((d) => d.polyclinicId === selectedPoli.id) : []),
    [doctors, selectedPoli],
  );
  const selectedDoctor =
    doctorsForPoli.find((d) => d.initials === doctorInitials) || doctorsForPoli[0] || null;

  const activeSchedules = useMemo(() => schedules.filter((s) => s.isActive), [schedules]);

  const filteredHomePolis = useMemo(() => {
    const q = homeSearch.trim().toLowerCase();
    if (!q) return polyclinics;
    return polyclinics.filter((p) => {
      const poliDocs = doctors.filter((d) => d.polyclinicId === p.id);
      const docMatch = poliDocs.some((d) => d.fullName.toLowerCase().includes(q));
      return (
        p.name.toLowerCase().includes(q) ||
        p.roomNumber.toLowerCase().includes(q) ||
        docMatch
      );
    });
  }, [homeSearch, polyclinics, doctors]);

  const filteredSchedules = useMemo(() => {
    if (jadwalFilter === 'ALL') return activeSchedules;
    return activeSchedules.filter((s) => s.sessionName === jadwalFilter);
  }, [activeSchedules, jadwalFilter]);

  const activeBookings = useMemo(
    () => bookings.filter((b) => b.bookingStatus !== 'CANCELLED' && b.queueStatus !== 'DONE'),
    [bookings],
  );

  const unreadNotifCount = useMemo(
    () => bookings.filter((b) => !readNotifIds.includes(b.id)).length,
    [bookings, readNotifIds],
  );

  function openBookingFromNotif(b: BookingQueueRecord) {
    setReadNotifIds((prev) => (prev.includes(b.id) ? prev : [...prev, b.id]));
    setSelectedTicketId(b.id);
    setNotifOpen(false);
    setTab('antrean');
    setSubView('main');
  }

  const activeTicket = useMemo(() => {
    if (selectedTicketId) {
      const found = bookings.find((b) => b.id === selectedTicketId);
      if (found) return found;
    }
    return activeBookings[0] || bookings[0] || null;
  }, [bookings, activeBookings, selectedTicketId]);

  const filteredRiwayat = useMemo(() => {
    if (riwayatFilter === 'AKTIF') {
      return bookings.filter((b) => b.bookingStatus !== 'CANCELLED' && b.queueStatus !== 'DONE');
    }
    if (riwayatFilter === 'SELESAI') {
      return bookings.filter((b) => b.bookingStatus === 'CANCELLED' || b.queueStatus === 'DONE');
    }
    return bookings;
  }, [bookings, riwayatFilter]);

  const quota = getQuotaStats(patientType, selectedDoctor?.initials);
  const estCode = selectedDoctor ? getNextQueueCode(selectedDoctor.initials, patientType) : '-';

  function openTab(next: MobileTab, sub: SubView = 'main') {
    setTab(next);
    setSubView(sub);
    if (next === 'booking') {
      setFormError(null);
    }
  }

  function handleConfirmBooking(e?: React.FormEvent) {
    if (e) e.preventDefault();
    setFormError(null);
    if (!selectedPoli || !selectedDoctor) {
      setFormError('Poliklinik atau dokter belum tersedia.');
      return;
    }
    if (!complaint.trim()) {
      setFormError('Mohon isi keluhan medis awal Anda.');
      return;
    }
    if (quota.remaining <= 0) {
      setFormError(`Kuota ${patientType} sudah penuh.`);
      return;
    }
    const nikErr = validateNik(nik);
    if (nikErr) {
      setFormError(nikErr);
      return;
    }
    const phoneErr = validatePhone(phone);
    if (phoneErr) {
      setFormError(phoneErr);
      return;
    }

    const created = createBooking({
      patientType,
      nik,
      medicalRecordNo: medicalRecordNo || generateRm(),
      patientName: patientName.trim() || session.fullName || 'Pasien RS Prima',
      birthDate,
      gender,
      phone,
      address: address || '-',
      polyclinicId: selectedPoli.id,
      doctorInitials: selectedDoctor.initials,
      visitDate,
      sessionName,
      complaint: complaint || 'Konsultasi Rawat Jalan',
    });

    if (created) {
      setSelectedTicketId(created.id);
      setComplaint('');
      setTab('antrean');
      setSubView('main');
    }
  }

  function confirmCancelBooking() {
    if (!cancelTarget) return;
    cancelBooking(cancelTarget.id, cancelReason);
    setCancelTarget(null);
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setProfNotice(null);
    const cleanName = profName.trim();
    if (cleanName.length < 3) {
      setProfNotice('Nama lengkap minimal 3 karakter.');
      return;
    }
    if (profPass && profPass.length < 8) {
      setProfNotice('Kata sandi baru minimal 8 karakter.');
      return;
    }
    try {
      if (clientEnv.apiBaseUrl) {
        const res = await apiRequest<{ data?: AuthenticatedUser; user?: AuthenticatedUser }>(
          '/auth/profile',
          {
            method: 'PUT',
            body: JSON.stringify({
              fullName: cleanName,
              email: profEmail.trim(),
              ...(profPass ? { password: profPass } : {}),
            }),
          },
        );
        const updated = res.data || res.user;
        if (updated) {
          saveOperationalSession(updated);
        }
      } else {
        saveOperationalSession({ ...session, fullName: cleanName, email: profEmail.trim() });
      }
      setPatientName(cleanName);
      setProfPass('');
      setProfileModalOpen(false);
    } catch {
      saveOperationalSession({ ...session, fullName: cleanName, email: profEmail.trim() });
      setPatientName(cleanName);
      setProfPass('');
      setProfileModalOpen(false);
    }
  }

  async function handleLogout() {
    if (clientEnv.apiBaseUrl) {
      try {
        await apiRequest('/auth/logout', { method: 'POST' });
      } catch {
        // Ignore network error on logout
      }
    }
    clearOperationalSession();
    router.push('/login');
  }

  const displayName = mounted ? session.fullName : 'Pasien RS Prima';
  const initials = getInitials(displayName);
  const currentCalledForTicket = useMemo(() => {
    if (!activeTicket) return null;
    return (
      bookings.find(
        (b) =>
          b.polyclinicId === activeTicket.polyclinicId &&
          b.queueStatus === 'CALLED',
      ) || null
    );
  }, [activeTicket, bookings]);

  return (
    <div className="min-h-screen bg-slate-200/80 flex justify-center sm:py-6">
      {/* Mobile Shell Frame (390px - 430px) */}
      <div className="relative w-full max-w-[420px] min-h-screen sm:min-h-[844px] sm:max-h-[860px] bg-[#f4f7f6] sm:rounded-[38px] sm:border-[8px] sm:border-slate-900 sm:shadow-2xl flex flex-col overflow-hidden">
        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto pb-28">
          {/* ==================== SUBVIEW: 07B JADWAL DOKTER HARI INI ==================== */}
          {subView === 'jadwal' && (
            <div>
              <header className="bg-gradient-to-br from-[#064e3b] via-[#0d7a6f] to-[#14b8a6] text-white px-4 pt-5 pb-5 rounded-b-[26px] shadow-md">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setSubView('main')}
                    aria-label="Kembali"
                    className="w-9 h-9 rounded-xl bg-white/15 border border-white/25 backdrop-blur-sm flex items-center justify-center text-white active:scale-95 transition"
                  >
                    <ChevronLeftIcon className="w-[18px] h-[18px]" />
                  </button>
                  <div>
                    <h1 className="text-[17px] font-extrabold leading-tight">Jadwal Dokter Hari Ini</h1>
                    <p className="text-[12px] text-teal-100 mt-0.5">
                      Timeline Praktik • {visitDate}
                    </p>
                  </div>
                </div>
              </header>

              <div className="px-4 pt-4 space-y-3.5">
                {/* Filter Strip */}
                <div className="bg-white rounded-xl p-1 border border-slate-200 grid grid-cols-4 gap-1">
                  {(['ALL', 'PAGI', 'SIANG', 'SORE'] as const).map((f) => {
                    const active = jadwalFilter === f;
                    return (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setJadwalFilter(f)}
                        className={`h-8 rounded-lg text-[11.5px] font-bold transition ${
                          active
                            ? 'bg-gradient-to-r from-[#065f46] via-[#0d9488] to-[#10b981] text-white shadow-sm'
                            : 'text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {f === 'ALL' ? `Semua (${activeSchedules.length})` : f.charAt(0) + f.slice(1).toLowerCase()}
                      </button>
                    );
                  })}
                </div>

                {/* Timeline List */}
                <div className="relative pl-5 space-y-3">
                  <div className="absolute left-[7px] top-3 bottom-3 w-[3px] bg-slate-300 rounded-full" />
                  {filteredSchedules.length === 0 ? (
                    <div className="bg-white rounded-2xl border border-slate-200 p-5 text-center text-[13px] text-slate-500">
                      Tidak ada jadwal praktik pada sesi ini.
                    </div>
                  ) : (
                    filteredSchedules.map((sch) => {
                      const doc = doctors.find((d) => d.initials === sch.doctorInitials);
                      const poli = polyclinics.find((p) => p.name === sch.polyclinicName);
                      const qStat = getQuotaStats('UMUM', sch.doctorInitials);
                      return (
                        <div key={sch.id} className="relative">
                          <span className="absolute -left-5 top-4 w-4 h-4 rounded-full bg-emerald-50 border-2 border-white flex items-center justify-center shadow-sm">
                            <span className="w-2 h-2 rounded-full bg-emerald-600" />
                          </span>
                          <div className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-sm">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[12px] font-extrabold text-[#065f46]">
                                {sch.timeRange} WIB
                              </span>
                              <span className="px-2.5 py-0.5 rounded-full text-[10.5px] font-bold bg-gradient-to-r from-[#065f46] via-[#0d9488] to-[#10b981] text-white">
                                Sedang Praktik
                              </span>
                            </div>
                            <p className="text-[14px] font-bold text-slate-900 mt-1.5">
                              {doc?.fullName || sch.doctorName}
                            </p>
                            <p className="text-[12px] text-slate-500 mt-0.5">
                              {poli?.name || sch.polyclinicName} • {poli?.roomNumber || sch.roomShort}
                            </p>
                            <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between">
                              <span className="text-[11.5px] font-semibold text-slate-600">
                                Kuota {qStat.booked}/{qStat.total} • Sesi {sch.sessionName}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  if (poli) setPolyclinicId(poli.id);
                                  if (doc) setDoctorInitials(doc.initials);
                                  setSessionName(sch.sessionName);
                                  openTab('booking');
                                }}
                                className="px-3 py-1 rounded-lg bg-gradient-to-r from-[#065f46] via-[#0d9488] to-[#10b981] text-white text-[11.5px] font-bold inline-flex items-center gap-1 active:scale-95"
                              >
                                <span>Booking</span>
                                <ChevronRightIcon className="w-3.5 h-3.5" />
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
          )}

          {/* ==================== SUBVIEW: 09C RIWAYAT ANTREAN SAYA ==================== */}
          {subView === 'riwayat' && (
            <div>
              <header className="bg-gradient-to-br from-[#064e3b] via-[#0d7a6f] to-[#14b8a6] text-white px-4 pt-5 pb-5 rounded-b-[26px] shadow-md">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setSubView('main')}
                    aria-label="Kembali"
                    className="w-9 h-9 rounded-xl bg-white/15 border border-white/25 backdrop-blur-sm flex items-center justify-center text-white active:scale-95 transition"
                  >
                    <ChevronLeftIcon className="w-[18px] h-[18px]" />
                  </button>
                  <div>
                    <h1 className="text-[17px] font-extrabold leading-tight">Riwayat Antrean Saya</h1>
                    <p className="text-[12px] text-teal-100 mt-0.5">Booking Milik {displayName}</p>
                  </div>
                </div>
              </header>

              <div className="px-4 pt-4 space-y-3.5">
                {/* Filter Strip */}
                <div className="bg-white rounded-xl p-1 border border-slate-200 grid grid-cols-3 gap-1">
                  {([
                    { key: 'ALL', label: `Semua (${bookings.length})` },
                    { key: 'AKTIF', label: `Aktif (${activeBookings.length})` },
                    { key: 'SELESAI', label: `Selesai (${bookings.length - activeBookings.length})` },
                  ] as const).map((item) => {
                    const active = riwayatFilter === item.key;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => setRiwayatFilter(item.key)}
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

                {/* Cards */}
                <div className="space-y-3">
                  {filteredRiwayat.length === 0 ? (
                    <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center text-[13px] text-slate-500">
                      Belum ada riwayat pendaftaran antrean.
                    </div>
                  ) : (
                    filteredRiwayat.map((b) => {
                      const badge = getStatusBadge(b);
                      const isActive = b.bookingStatus !== 'CANCELLED' && b.queueStatus !== 'DONE';
                      return (
                        <div
                          key={b.id}
                          className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-sm"
                        >
                          <div className="flex items-center justify-between gap-2 mb-2.5">
                            <span className="text-[11.5px] font-semibold text-slate-500 font-mono">
                              {b.bookingCode}
                            </span>
                            <span className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-bold ${badge.cls}`}>
                              {badge.label}
                            </span>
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
                              <p className="text-[12px] text-slate-600 truncate mt-0.5">
                                {b.doctorName}
                              </p>
                              <p className="text-[11px] text-slate-400 mt-0.5">
                                {b.visitDate} • Sesi {b.sessionName}
                              </p>
                            </div>
                          </div>

                          <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
                            <span className="text-[11px] font-medium text-slate-500 truncate">
                              {isActive ? 'Tiket siap discan di loket' : b.complaint || 'Konsultasi Rawat Jalan'}
                            </span>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {isActive && (
                                <button
                                  type="button"
                                  onClick={() => setCancelTarget(b)}
                                  className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-slate-600 text-[11px] font-semibold"
                                >
                                  Batalkan
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  if (isActive) {
                                    setSelectedTicketId(b.id);
                                    setTab('antrean');
                                    setSubView('main');
                                  } else {
                                    setPolyclinicId(b.polyclinicId);
                                    setDoctorInitials(b.doctorInitials);
                                    openTab('booking');
                                  }
                                }}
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
          )}

          {/* ==================== TAB 1: 05B MOBILE BERANDA ==================== */}
          {subView === 'main' && tab === 'beranda' && (
            <div>
              {/* Curved Teal Header */}
              <header className="relative overflow-hidden bg-gradient-to-br from-[#064e3b] via-[#0d7a6f] to-[#14b8a6] text-white px-4 pt-5 pb-6 rounded-b-[28px] shadow-md">
                <div className="pointer-events-none absolute -right-12 -top-12 w-48 h-48 rounded-full bg-white/10 blur-xl" />
                <div className="relative flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[12px] text-teal-100 font-medium">Halo,</p>
                    <h1 className="text-[17px] font-extrabold text-white truncate leading-tight">
                      {displayName}
                    </h1>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setNotifOpen(true)}
                      aria-label="Notifikasi Antrean"
                      className="relative w-10 h-10 rounded-xl bg-white/15 border border-white/25 backdrop-blur-sm flex items-center justify-center text-white active:scale-95 transition"
                    >
                      <svg className="w-[18px] h-[18px]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
                      </svg>
                      {unreadNotifCount > 0 && (
                        <span className="absolute top-2 right-2 w-2.5 h-2.5 rounded-full bg-rose-500 ring-2 ring-white" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => openTab('akun')}
                      className="w-10 h-10 rounded-xl bg-white text-[#065f46] font-extrabold text-[13px] flex items-center justify-center shadow-sm"
                    >
                      {initials}
                    </button>
                  </div>
                </div>

                {/* Search + Hero CTA Booking */}
                <div className="relative mt-4 flex items-center gap-2">
                  <div className="flex-1 h-10 bg-white rounded-xl px-3 flex items-center gap-2 shadow-sm">
                    <svg className="w-4 h-4 text-slate-400 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35M10.5 18a7.5 7.5 0 100-15 7.5 7.5 0 000 15z" />
                    </svg>
                    <input
                      type="text"
                      value={homeSearch}
                      onChange={(e) => setHomeSearch(e.target.value)}
                      placeholder="Cari poli, dokter, atau layanan..."
                      className="w-full text-[12.5px] text-slate-800 placeholder:text-slate-400 bg-transparent outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => openTab('booking')}
                    aria-label="Booking Cepat"
                    className="w-11 h-10 rounded-xl bg-gradient-to-br from-[#065f46] via-[#0d9488] to-[#10b981] text-white text-[22px] font-bold flex items-center justify-center shadow-md border border-white/20 active:scale-95"
                  >
                    +
                  </button>
                </div>
              </header>

              <div className="px-4 pt-4 space-y-4">
                {/* Active Queue Banner */}
                {activeBookings[0] ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedTicketId(activeBookings[0].id);
                      openTab('antrean');
                    }}
                    className="w-full text-left rounded-2xl bg-gradient-to-br from-[#064e3b] via-[#0d7a6f] to-[#2dd4bf] p-3.5 text-white shadow-md flex items-center gap-3.5 active:scale-[0.99]"
                  >
                    <div className="w-[78px] h-[54px] rounded-xl bg-white flex items-center justify-center shrink-0 shadow-sm">
                      <span className="text-[19px] font-black text-[#065f46] tracking-tight">
                        {activeBookings[0].queueCode}
                      </span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-semibold text-teal-100">Antrean Aktif Hari Ini</p>
                      <p className="text-[14px] font-extrabold text-white truncate mt-0.5">
                        {activeBookings[0].polyclinicName} ({activeBookings[0].roomNumber})
                      </p>
                      <p className="text-[11.5px] text-emerald-50 truncate mt-0.5">
                        {activeBookings[0].doctorName} • {activeBookings[0].sessionName}
                      </p>
                    </div>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => openTab('booking')}
                    className="w-full text-left rounded-2xl bg-gradient-to-br from-[#064e3b] via-[#0d7a6f] to-[#2dd4bf] p-3.5 text-white shadow-md flex items-center justify-between gap-3"
                  >
                    <div>
                      <p className="text-[11px] font-semibold text-teal-100">Belum Ada Antrean Aktif</p>
                      <p className="text-[14px] font-extrabold text-white mt-0.5">
                        Daftar Rawat Jalan Sekarang
                      </p>
                    </div>
                    <span className="px-3 py-1.5 rounded-xl bg-white text-[#065f46] text-[12px] font-bold shrink-0 inline-flex items-center gap-1">
                      <span>Booking</span>
                      <ChevronRightIcon className="w-3.5 h-3.5" />
                    </span>
                  </button>
                )}

                {/* Layanan Cepat (3 Tiles) */}
                <div>
                  <h2 className="text-[14px] font-extrabold text-slate-800 mb-2.5">Layanan Cepat</h2>
                  <div className="grid grid-cols-3 gap-2.5">
                    <button
                      type="button"
                      onClick={() => openTab('booking')}
                      className="bg-white rounded-2xl border border-slate-200 py-3.5 px-2 flex flex-col items-center gap-2 shadow-sm hover:border-teal-500 active:scale-95"
                    >
                      <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-[#065f46] via-[#0d9488] to-[#10b981] text-white flex items-center justify-center text-[20px] font-bold shadow-sm">
                        +
                      </div>
                      <span className="text-[11.5px] font-bold text-slate-900">Booking Poli</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setSubView('riwayat')}
                      className="bg-white rounded-2xl border border-slate-200 py-3.5 px-2 flex flex-col items-center gap-2 shadow-sm hover:border-teal-500 active:scale-95"
                    >
                      <div className="w-11 h-11 rounded-xl bg-teal-50 text-[#065f46] border border-teal-100 flex items-center justify-center">
                        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M15 5v2m0 4v2m0 4v2M5 5a2 2 0 00-2 2v3a2 2 0 110 4v3a2 2 0 002 2h14a2 2 0 002-2v-3a2 2 0 110-4V7a2 2 0 00-2-2H5z" />
                        </svg>
                      </div>
                      <span className="text-[11.5px] font-semibold text-slate-600">Riwayat</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setSubView('jadwal')}
                      className="bg-white rounded-2xl border border-slate-200 py-3.5 px-2 flex flex-col items-center gap-2 shadow-sm hover:border-teal-500 active:scale-95"
                    >
                      <div className="w-11 h-11 rounded-xl bg-teal-50 text-[#065f46] border border-teal-100 flex items-center justify-center">
                        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                        </svg>
                      </div>
                      <span className="text-[11.5px] font-semibold text-slate-600">Jadwal Dokter</span>
                    </button>
                  </div>
                </div>

                {/* Poliklinik Buka Hari Ini */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <h2 className="text-[14px] font-extrabold text-slate-800">Poliklinik Buka Hari Ini</h2>
                    <button
                      type="button"
                      onClick={() => setSubView('jadwal')}
                      className="text-[12px] font-bold text-teal-600"
                    >
                      Lihat Semua
                    </button>
                  </div>

                  <div className="bg-white rounded-2xl border border-slate-200 px-4 divide-y divide-slate-100 shadow-sm">
                    {filteredHomePolis.slice(0, 4).map((p) => {
                      const poliDoc = doctors.find((d) => d.polyclinicId === p.id);
                      const poliSch = activeSchedules.find((s) => s.polyclinicName === p.name);
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            setPolyclinicId(p.id);
                            if (poliDoc) setDoctorInitials(poliDoc.initials);
                            openTab('booking');
                          }}
                          className="w-full py-3.5 text-left flex items-center justify-between gap-2 hover:bg-slate-50/70"
                        >
                          <div className="min-w-0">
                            <p className="text-[13.5px] font-bold text-slate-800 truncate">{p.name}</p>
                            <p className="text-[12px] text-slate-500 truncate mt-0.5">
                              {poliDoc ? poliDoc.fullName : p.roomNumber} •{' '}
                              {poliSch ? poliSch.timeRange : '08:00–16:00'}
                            </p>
                          </div>
                          <ChevronRightIcon className="w-4 h-4 text-slate-400 shrink-0" />
                        </button>
                      );
                    })}
                    {filteredHomePolis.length === 0 && (
                      <p className="py-4 text-center text-[12.5px] text-slate-400">
                        Tidak ada poliklinik yang cocok dengan &ldquo;{homeSearch}&rdquo;.
                      </p>
                    )}
                  </div>
                </div>

                {/* Emergency Strip */}
                <div className="rounded-2xl bg-gradient-to-r from-[#064e3b] via-[#0d7a6f] to-[#14b8a6] px-4 py-3 text-white flex items-center justify-between gap-3 shadow-sm">
                  <div className="min-w-0">
                    <p className="text-[13px] font-extrabold">IGD RS Prima • 24 Jam</p>
                    <p className="text-[11.5px] text-teal-100">Layanan gawat darurat & ambulans</p>
                  </div>
                  <a
                    href="tel:0215550199"
                    className="px-3.5 py-1.5 rounded-full bg-white text-[#065f46] text-[12px] font-extrabold shrink-0 shadow-sm"
                  >
                    555-0199
                  </a>
                </div>
              </div>
            </div>
          )}

          {/* ==================== TAB 2: 06 MOBILE BOOKING (1 STEP) ==================== */}
          {subView === 'main' && tab === 'booking' && (
            <div>
              {/* Teal Top Header */}
              <header className="bg-gradient-to-br from-[#064e3b] via-[#0d7a6f] to-[#14b8a6] text-white px-4 pt-5 pb-5 rounded-b-[26px] shadow-md flex items-center justify-between gap-2">
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => openTab('beranda')}
                    aria-label="Kembali"
                    className="w-9 h-9 rounded-xl bg-white/15 border border-white/25 backdrop-blur-sm flex items-center justify-center text-white shrink-0 active:scale-95 transition"
                  >
                    <ChevronLeftIcon className="w-[18px] h-[18px]" />
                  </button>
                  <div className="min-w-0">
                    <h1 className="text-[16.5px] font-extrabold truncate">Booking Rawat Jalan</h1>
                    <p className="text-[11.5px] text-teal-100 truncate">
                      Kategori, Poli, Dokter & Keluhan
                    </p>
                  </div>
                </div>
              </header>

              <div className="px-4 pt-4">
                {formError && (
                  <div className="mb-3 rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-[12.5px] font-semibold text-rose-700">
                    {formError}
                  </div>
                )}

                <form
                  onSubmit={handleConfirmBooking}
                  className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-4"
                >
                  <div>
                    <h2 className="text-[14px] font-extrabold text-[#065f46] mb-2.5">
                      Kategori Pelayanan Pasien
                    </h2>
                    <div className="grid grid-cols-2 gap-2.5">
                      {(['UMUM', 'VIP'] as PatientCategoryType[]).map((cat) => {
                        const active = patientType === cat;
                        return (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => setPatientType(cat)}
                            className={`p-3 rounded-xl border-[1.5px] text-left transition ${
                              active
                                ? 'border-[#0d9488] bg-[#f0fdfa]'
                                : 'border-slate-200 bg-white'
                            }`}
                          >
                            <span
                              className={`inline-block px-2.5 py-0.5 rounded-md text-[10.5px] font-extrabold ${
                                active
                                  ? 'bg-gradient-to-r from-[#065f46] via-[#0d9488] to-[#10b981] text-white'
                                  : 'bg-slate-100 text-[#065f46]'
                              }`}
                            >
                              {cat}
                            </span>
                            <p className="text-[13px] font-bold text-[#065f46] mt-2">
                              {cat === 'UMUM' ? 'Pasien Reguler' : 'Eksekutif VIP'}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {cat === 'UMUM' ? 'Poli standar' : 'Prioritas loket'}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="h-px bg-slate-200" />

                  <div className="space-y-3">
                    <h2 className="text-[14px] font-extrabold text-[#065f46]">
                      Poliklinik, Dokter & Jadwal
                    </h2>

                    <div>
                      <label className="block text-[12px] font-bold text-slate-800 mb-1">
                        Poliklinik Tujuan *
                      </label>
                      <select
                        value={selectedPoli?.id || ''}
                        onChange={(e) => {
                          const id = Number(e.target.value);
                          setPolyclinicId(id);
                          const firstDoc = doctors.find((d) => d.polyclinicId === id);
                          setDoctorInitials(firstDoc?.initials || '');
                        }}
                        className="w-full h-10 rounded-xl border border-slate-300 bg-white px-3 text-[13px] font-medium text-slate-800 outline-none focus:border-[#0d9488]"
                      >
                        {polyclinics.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({p.roomNumber})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[12px] font-bold text-slate-800 mb-1">
                          Tanggal Kunjungan *
                        </label>
                        <input
                          type="date"
                          value={toInputDate(visitDate)}
                          onChange={(e) => setVisitDate(toDisplayDate(e.target.value))}
                          className="w-full h-10 rounded-xl border border-slate-300 bg-white px-2.5 text-[12.5px] font-medium text-slate-800 outline-none focus:border-[#0d9488]"
                        />
                      </div>
                      <div>
                        <label className="block text-[12px] font-bold text-slate-800 mb-1">
                          Sesi Praktik *
                        </label>
                        <select
                          value={sessionName}
                          onChange={(e) => setSessionName(e.target.value as SessionName)}
                          className="w-full h-10 rounded-xl border border-slate-300 bg-white px-2.5 text-[12.5px] font-medium text-slate-800 outline-none focus:border-[#0d9488]"
                        >
                          <option value="PAGI">PAGI (08:00)</option>
                          <option value="SIANG">SIANG (13:00)</option>
                          <option value="SORE">SORE (16:30)</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="text-[12px] font-bold text-slate-800">
                          Pilih Dokter Praktik *
                        </label>
                        <span className="text-[11px] font-bold text-[#065f46]">
                          Est. {estCode} • Sisa {quota.remaining} kuota
                        </span>
                      </div>
                      <div className="space-y-2">
                        {doctorsForPoli.map((doc) => {
                          const active = selectedDoctor?.initials === doc.initials;
                          return (
                            <button
                              key={doc.initials}
                              type="button"
                              onClick={() => setDoctorInitials(doc.initials)}
                              className={`w-full p-2.5 rounded-xl border-[1.5px] flex items-center justify-between gap-2.5 text-left transition ${
                                active
                                  ? 'border-[#0d9488] bg-[#f0fdfa]'
                                  : 'border-slate-200 bg-white'
                              }`}
                            >
                              <div className="min-w-0">
                                <p className="text-[13px] font-bold text-[#065f46] truncate">
                                  {doc.fullName}
                                </p>
                                <p className="text-[11px] text-slate-500 truncate">
                                  {doc.specialization}
                                </p>
                              </div>
                              <span
                                className={`w-10 h-6 rounded-lg text-[11px] font-extrabold flex items-center justify-center shrink-0 ${
                                  active
                                    ? 'bg-gradient-to-r from-[#065f46] via-[#0d9488] to-[#10b981] text-white'
                                    : 'bg-slate-100 text-[#065f46]'
                                }`}
                              >
                                {doc.initials}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <label className="block text-[12px] font-bold text-slate-800 mb-1">
                        Keluhan Medis Awal *
                      </label>
                      <textarea
                        rows={2}
                        value={complaint}
                        onChange={(e) => setComplaint(e.target.value)}
                        placeholder="Contoh: Kontrol tekanan darah rutin dan keluhan nyeri lambung..."
                        className="w-full rounded-xl border border-slate-300 bg-white p-2.5 text-[12.5px] text-slate-800 outline-none focus:border-[#0d9488]"
                      />
                    </div>

                    <div className="grid grid-cols-[1fr_1.6fr] gap-2.5 pt-1">
                      <button
                        type="button"
                        onClick={() => openTab('beranda')}
                        className="h-11 rounded-xl border border-slate-300 bg-white text-[13px] font-bold text-slate-800 inline-flex items-center justify-center gap-1.5 active:scale-[0.98]"
                      >
                        <ChevronLeftIcon className="w-4 h-4 text-slate-600" />
                        <span>Kembali</span>
                      </button>
                      <button
                        type="submit"
                        className="h-11 rounded-xl bg-gradient-to-r from-[#065f46] via-[#0d9488] to-[#10b981] text-white text-[13px] font-bold shadow-sm inline-flex items-center justify-center gap-1.5 active:scale-[0.98]"
                      >
                        <span>Simpan Antrean</span>
                        <ChevronRightIcon className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* ==================== TAB 3: 09 MOBILE NOMOR ANTREAN SAYA ==================== */}
          {subView === 'main' && tab === 'antrean' && (
            <div>
              <header className="bg-gradient-to-br from-[#064e3b] via-[#0d7a6f] to-[#14b8a6] text-white px-4 pt-5 pb-5 rounded-b-[26px] shadow-md flex items-center justify-between gap-2">
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => openTab('beranda')}
                    aria-label="Kembali"
                    className="w-9 h-9 rounded-xl bg-white/15 border border-white/25 backdrop-blur-sm flex items-center justify-center text-white shrink-0 active:scale-95 transition"
                  >
                    <ChevronLeftIcon className="w-[18px] h-[18px]" />
                  </button>
                  <div className="min-w-0">
                    <h1 className="text-[16.5px] font-extrabold truncate">Nomor Antrean Saya</h1>
                    <p className="text-[11.5px] text-teal-100 truncate">Tiket Antrean Rawat Jalan</p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setNotifOpen(true)}
                    aria-label="Notifikasi"
                    className="relative w-9 h-9 rounded-xl bg-white/15 border border-white/25 backdrop-blur-sm flex items-center justify-center text-white"
                  >
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
                    </svg>
                    {unreadNotifCount > 0 && (
                      <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-rose-500 ring-2 ring-white/80" />
                    )}
                  </button>
                </div>
              </header>

              <div className="px-4 pt-4 space-y-3.5">
                {!activeTicket ? (
                  <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center shadow-sm">
                    <p className="text-[14px] font-bold text-slate-800">Belum Ada Tiket Antrean</p>
                    <p className="text-[12px] text-slate-500 mt-1">
                      Buat booking poliklinik terlebih dahulu untuk mendapatkan nomor antrean QR.
                    </p>
                    <button
                      type="button"
                      onClick={() => openTab('booking')}
                      className="mt-4 w-full h-11 rounded-xl bg-gradient-to-r from-[#065f46] via-[#0d9488] to-[#10b981] text-white text-[13px] font-bold"
                    >
                      + Buat Booking Baru
                    </button>
                  </div>
                ) : (
                  <>
                    {/* Gradient Ticket Card */}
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
                            Pasien {activeTicket.patientType} • {activeTicket.medicalRecordNo}
                          </p>
                        </div>

                        {/* QR Code Container (Tap to Zoom) */}
                        <button
                          type="button"
                          onClick={() => setQrZoomOpen(true)}
                          className="w-[96px] rounded-xl bg-white p-2 shrink-0 shadow-md flex flex-col items-center gap-1 active:scale-95 transition"
                        >
                          <div className="w-[78px] h-[78px]">
                            <QrCodeSvg value={activeTicket.bookingCode} />
                          </div>
                          <span className="text-[9px] font-extrabold text-[#065f46] tracking-wide uppercase">
                            Perbesar QR
                          </span>
                        </button>
                      </div>
                    </div>

                    {/* Detail Pendaftaran Antrean */}
                    <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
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
                            {currentCalledForTicket
                              ? `${currentCalledForTicket.queueCode} (Sedang dilayani)`
                              : 'Menunggu panggilan loket/poli'}
                          </span>
                        </div>
                      </div>

                      <div className="space-y-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setSubView('riwayat')}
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
          )}

          {/* ==================== TAB 4: 09B MOBILE AKUN SAYA ==================== */}
          {subView === 'main' && tab === 'akun' && (
            <div>
              {/* Curved Akun Header */}
              <header className="relative overflow-hidden bg-gradient-to-br from-[#064e3b] via-[#0d7a6f] to-[#14b8a6] text-white px-4 pt-5 pb-12 rounded-b-[28px] shadow-md">
                <div className="pointer-events-none absolute -right-10 -bottom-10 w-44 h-44 rounded-full bg-teal-300/15" />
                <div className="relative flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => openTab('beranda')}
                    aria-label="Kembali"
                    className="w-9 h-9 rounded-xl bg-white/15 border border-white/25 backdrop-blur-sm flex items-center justify-center text-white active:scale-95 transition"
                  >
                    <ChevronLeftIcon className="w-[18px] h-[18px]" />
                  </button>
                  <h1 className="text-[17px] font-extrabold">Akun Saya</h1>
                  <button
                    type="button"
                    onClick={() => setNotifOpen(true)}
                    aria-label="Notifikasi"
                    className="relative w-9 h-9 rounded-xl bg-white/15 border border-white/25 backdrop-blur-sm flex items-center justify-center text-white"
                  >
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
                    </svg>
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
                      {session.email || 'Pasien RS Prima'} • {medicalRecordNo}
                    </p>
                    <p className="text-[11px] text-teal-200 truncate">NIK: {nik}</p>
                  </div>
                </div>
              </header>

              {/* Floating Stats Card */}
              <div className="px-4 -mt-7 relative z-10">
                <div className="bg-white rounded-2xl border border-slate-200 py-3.5 px-2 grid grid-cols-3 divide-x divide-slate-200 shadow-sm text-center">
                  <div>
                    <p className="text-[20px] font-black text-[#065f46] leading-none">
                      {bookings.length}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-1">Kunjungan</p>
                  </div>
                  <div>
                    <p className="text-[20px] font-black text-[#0d9488] leading-none">
                      {activeBookings.length}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-1">Antrean Aktif</p>
                  </div>
                  <div>
                    <p className="text-[20px] font-black text-slate-800 leading-none">
                      {bookings.filter((b) => b.queueStatus === 'DONE').length}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-1">Selesai</p>
                  </div>
                </div>
              </div>

              {/* Menu Card */}
              <div className="px-4 pt-3.5 space-y-3.5">
                <div className="bg-white rounded-2xl border border-slate-200 px-4 divide-y divide-slate-100 shadow-sm">
                  <button
                    type="button"
                    onClick={() => setProfileModalOpen(true)}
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
                    onClick={() => setSubView('riwayat')}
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
                    onClick={() => setProfileModalOpen(true)}
                    className="w-full py-3.5 flex items-center justify-between gap-2 text-left"
                  >
                    <div>
                      <p className="text-[13.5px] font-bold text-slate-800">Keamanan & Kata Sandi</p>
                      <p className="text-[11.5px] text-slate-500">
                        Perbarui kata sandi & informasi login akun
                      </p>
                    </div>
                    <ChevronRightIcon className="w-4 h-4 text-slate-400 shrink-0" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setNotifOpen(true)}
                    className="w-full py-3.5 flex items-center justify-between gap-2 text-left"
                  >
                    <div>
                      <p className="text-[13.5px] font-bold text-slate-800">Notifikasi Panggilan Antrean</p>
                      <p className="text-[11.5px] text-slate-500">
                        Pengingat otomatis sebelum giliran Anda
                      </p>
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
                  onClick={handleLogout}
                  className="w-full h-[46px] rounded-xl bg-gradient-to-r from-rose-600 to-red-500 text-white text-[13.5px] font-bold shadow-sm active:scale-[0.99]"
                >
                  Logout dari Akun
                </button>
              </div>
            </div>
          )}
        </div>

        {/* ==================== MOBILE BOTTOM NAV (FigCraft Floating White Dock + Teal Active Pill) ==================== */}
        <nav
          aria-label="Navigasi Pasien Mobile"
          className="absolute left-0 right-0 bottom-0 h-[78px] bg-white border-t border-slate-200/80 rounded-t-[24px] shadow-[0_-6px_24px_rgba(15,23,42,0.08)] px-3 flex items-center justify-around z-20"
        >
          {(
            [
              { id: 'beranda', label: 'Beranda' },
              { id: 'booking', label: 'Booking' },
              { id: 'antrean', label: 'Antrean' },
              { id: 'akun', label: 'Akun' },
            ] as const
          ).map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => openTab(item.id)}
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
                {item.id === 'antrean' && (
                  <svg className="w-[17px] h-[17px] shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15 5v2m0 4v2m0 4v2M5 5a2 2 0 00-2 2v3a2 2 0 110 4v3a2 2 0 002 2h14a2 2 0 002-2v-3a2 2 0 110-4V7a2 2 0 00-2-2H5z" />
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

        {/* ==================== MODAL: ZOOM QR CODE TIKET ==================== */}
        {qrZoomOpen && activeTicket && (
          <div
            onClick={() => setQrZoomOpen(false)}
            className="absolute inset-0 z-30 bg-slate-900/70 backdrop-blur-[2px] flex items-center justify-center p-5"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[320px] bg-white rounded-3xl p-5 shadow-2xl text-center space-y-3"
            >
              <div>
                <p className="text-[11px] font-bold text-[#0d9488] uppercase tracking-wider">
                  QR Code Check-In Loket
                </p>
                <h3 className="text-[24px] font-black text-[#065f46] mt-0.5">
                  {activeTicket.queueCode}
                </h3>
                <p className="text-[12px] font-mono text-slate-500">{activeTicket.bookingCode}</p>
              </div>
              <div className="mx-auto w-[210px] h-[210px] rounded-2xl border-2 border-slate-200 p-3 bg-white">
                <QrCodeSvg value={activeTicket.bookingCode} />
              </div>
              <p className="text-[11.5px] text-slate-500">
                Tunjukkan QR ini ke petugas loket atau scanner check-in.
              </p>
              <button
                type="button"
                onClick={() => setQrZoomOpen(false)}
                className="w-full h-10 rounded-xl bg-gradient-to-r from-[#065f46] via-[#0d9488] to-[#10b981] text-white text-[13px] font-bold"
              >
                Tutup
              </button>
            </div>
          </div>
        )}

        {/* ==================== POPUP NOTIFIKASI USER (KLIK SESUAI BOOKING) ==================== */}
        {notifOpen && (
          <div
            onClick={() => setNotifOpen(false)}
            className="absolute inset-0 z-30 bg-slate-900/55 backdrop-blur-[2px] flex items-start justify-center p-4 pt-16"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[366px] bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden"
            >
              <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between bg-gradient-to-r from-[#064e3b] via-[#0d7a6f] to-[#14b8a6] text-white">
                <div>
                  <h3 className="text-[14.5px] font-extrabold">Notifikasi Antrean</h3>
                  <p className="text-[11px] text-teal-100">
                    Klik notifikasi untuk membuka tiket booking Anda
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setReadNotifIds(bookings.map((b) => b.id))}
                  className="text-[11px] font-bold text-teal-50 hover:underline shrink-0"
                >
                  Tandai dibaca
                </button>
              </div>

              <div className="max-h-[380px] overflow-y-auto divide-y divide-slate-100">
                {bookings.length === 0 ? (
                  <div className="p-6 text-center text-[12.5px] text-slate-500">
                    Belum ada notifikasi booking saat ini.
                  </div>
                ) : (
                  bookings.map((b) => {
                    const isUnread = !readNotifIds.includes(b.id);
                    const badge = getStatusBadge(b);
                    return (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => openBookingFromNotif(b)}
                        className={`w-full text-left px-4 py-3 flex items-start gap-3 transition hover:bg-teal-50/60 ${
                          isUnread ? 'bg-[#f0fdfa]/70' : 'bg-white'
                        }`}
                      >
                        <div className="w-12 h-11 rounded-xl bg-gradient-to-br from-[#064e3b] via-[#0d7a6f] to-[#14b8a6] text-white flex flex-col items-center justify-center shrink-0">
                          <span className="text-[12px] font-black leading-none">{b.queueCode}</span>
                          <span className="text-[8.5px] text-teal-100 font-bold mt-0.5">{b.patientType}</span>
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className={`px-2 py-0.5 rounded-full text-[9.5px] font-bold ${badge.cls}`}>
                              {badge.label}
                            </span>
                            {isUnread && <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />}
                          </div>
                          <p className="text-[12.5px] font-bold text-slate-900 truncate mt-1">
                            {b.polyclinicName} ({b.roomNumber})
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">
                            {b.doctorName} • {b.visitDate} ({b.sessionName})
                          </p>
                        </div>
                        <ChevronRightIcon className="w-4 h-4 text-slate-400 self-center shrink-0" />
                      </button>
                    );
                  })
                )}
              </div>

              <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-100 flex justify-end">
                <button
                  type="button"
                  onClick={() => setNotifOpen(false)}
                  className="px-4 py-1.5 rounded-xl bg-slate-200 text-slate-700 text-[12px] font-bold"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ==================== MODAL: BATALKAN BOOKING (MOBILE) ==================== */}
        {cancelTarget && (
          <div className="absolute inset-0 z-30 bg-slate-900/60 backdrop-blur-[2px] flex items-center justify-center p-4">
            <div className="w-full max-w-[342px] bg-white rounded-2xl p-4 shadow-xl space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-[15px] font-extrabold text-slate-900">Batalkan Booking?</h3>
                <button
                  type="button"
                  onClick={() => setCancelTarget(null)}
                  className="text-slate-400 font-bold text-lg leading-none"
                >
                  ×
                </button>
              </div>
              <p className="text-[12px] text-slate-500">
                Antrean <span className="font-bold text-slate-800">{cancelTarget.queueCode}</span> (
                {cancelTarget.polyclinicName}) akan dibatalkan. Pilih alasan:
              </p>
              <div className="space-y-1.5">
                {CANCEL_REASONS.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setCancelReason(r)}
                    className={`w-full text-left px-3 py-2 rounded-xl border text-[12px] font-medium ${
                      cancelReason === r
                        ? 'border-[#0b878a] bg-[#f0fdfa] text-[#0d5c63] font-bold'
                        : 'border-slate-200 text-slate-700'
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setCancelTarget(null)}
                  className="h-10 rounded-xl border border-slate-300 text-[12.5px] font-bold text-slate-700"
                >
                  Kembali
                </button>
                <button
                  type="button"
                  onClick={confirmCancelBooking}
                  className="h-10 rounded-xl bg-rose-600 text-white text-[12.5px] font-bold"
                >
                  Ya, Batalkan
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ==================== MODAL: DATA DIRI & KELUARGA ==================== */}
        {profileModalOpen && (
          <div className="absolute inset-0 z-30 bg-slate-900/60 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-4">
            <form
              onSubmit={handleSaveProfile}
              className="w-full max-w-[360px] bg-white rounded-2xl p-4 shadow-xl space-y-3"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-[15px] font-extrabold text-slate-900">Data Diri & Profil</h3>
                <button
                  type="button"
                  onClick={() => setProfileModalOpen(false)}
                  className="text-slate-400 font-bold text-lg leading-none"
                >
                  ×
                </button>
              </div>
              {profNotice && (
                <p className="text-[12px] font-semibold text-rose-600 bg-rose-50 px-3 py-2 rounded-lg">
                  {profNotice}
                </p>
              )}
              <div>
                <label className="block text-[11.5px] font-bold text-slate-600 mb-1">Nama Lengkap</label>
                <input
                  type="text"
                  value={profName}
                  onChange={(e) => setProfName(e.target.value)}
                  className="w-full h-10 rounded-xl border border-slate-300 px-3 text-[13px]"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11.5px] font-bold text-slate-600 mb-1">NIK (16 Digit)</label>
                  <input
                    type="text"
                    value={nik}
                    onChange={(e) => setNik(sanitizeDigits(e.target.value, 16))}
                    className="w-full h-10 rounded-xl border border-slate-300 px-3 text-[12.5px] font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11.5px] font-bold text-slate-600 mb-1">No. WhatsApp</label>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(sanitizeDigits(e.target.value, 15))}
                    className="w-full h-10 rounded-xl border border-slate-300 px-3 text-[12.5px]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11.5px] font-bold text-slate-600 mb-1">Email</label>
                <input
                  type="email"
                  value={profEmail}
                  onChange={(e) => setProfEmail(e.target.value)}
                  className="w-full h-10 rounded-xl border border-slate-300 px-3 text-[13px]"
                />
              </div>
              <div>
                <label className="block text-[11.5px] font-bold text-slate-600 mb-1">Alamat</label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Alamat domisili"
                  className="w-full h-10 rounded-xl border border-slate-300 px-3 text-[13px]"
                />
              </div>
              <div>
                <label className="block text-[11.5px] font-bold text-slate-600 mb-1">
                  Kata Sandi Baru (Opsional)
                </label>
                <input
                  type="password"
                  value={profPass}
                  onChange={(e) => setProfPass(e.target.value)}
                  placeholder="Minimal 8 karakter"
                  className="w-full h-10 rounded-xl border border-slate-300 px-3 text-[13px]"
                />
              </div>
              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setProfileModalOpen(false)}
                  className="h-10 rounded-xl border border-slate-300 text-[12.5px] font-bold text-slate-700"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="h-10 rounded-xl bg-gradient-to-r from-[#0d5c63] to-[#149195] text-white text-[12.5px] font-bold"
                >
                  Simpan
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}

export default function MobileUserPage() {
  return (
    <ToastProvider disableToasts>
      <AdminProvider>
        <QueueProvider>
          <MobileUserPortalContent />
        </QueueProvider>
      </AdminProvider>
    </ToastProvider>
  );
}

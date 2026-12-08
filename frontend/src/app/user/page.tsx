'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ToastProvider, useToast } from '@/components/ui';
import type { MasterScheduleRecord } from '@/features/admin/types/admin.types';
import { SessionGate } from '@/features/auth/components/SessionGate';
import type { AuthenticatedUser, PatientIdentity } from '@/features/auth/types/auth.types';
import {
  clearOperationalSession,
  saveOperationalSession,
} from '@/features/auth/utils/sessionStorage';
import { MobileAkunTab } from '@/features/mobile/components/MobileAkunTab';
import { MobileAntreanTab } from '@/features/mobile/components/MobileAntreanTab';
import { MobileBerandaTab } from '@/features/mobile/components/MobileBerandaTab';
import { MobileBookingTab } from '@/features/mobile/components/MobileBookingTab';
import { MobileBottomNav } from '@/features/mobile/components/MobileBottomNav';
import { MobileJadwalView } from '@/features/mobile/components/MobileJadwalView';
import { MobileLayananGrid } from '@/features/mobile/components/MobileLayananGrid';
import {
  MobileCancelBookingModal,
  MobileNotificationModal,
  MobileProfileModal,
  MobileQrZoomModal,
} from '@/features/mobile/components/MobileModals';
import { MobileRiwayatView } from '@/features/mobile/components/MobileRiwayatView';
import { MobileTopHeader } from '@/features/mobile/components/MobileTopHeader';
import {
  CANCEL_REASONS,
  getInitials,
  type MobileTab,
  type SubView,
} from '@/features/mobile/types';
import { QueueProvider, useQueueStore } from '@/features/queue/store/QueueContext';
import type {
  BookingQueueRecord,
  PatientCategoryType,
  SessionName,
} from '@/features/queue/types/queue.types';
import { addDaysToInputDate, todayInJakarta, toDisplayDate, toInputDate, validateNik, validatePhone } from '@/features/queue/utils/patientValidation';
import { apiRequest } from '@/lib/apiClient';

const emptyIdentity: PatientIdentity = { nik: '', birthDate: '', gender: '', phone: '', address: '' };

function MobileUserPortalContent({ initialUser }: { initialUser: AuthenticatedUser }) {
  const router = useRouter();
  const { showToast } = useToast();
  const [schedules, setSchedules] = useState<MasterScheduleRecord[]>([]);
  const [scheduleStatus, setScheduleStatus] = useState<'loading' | 'ready' | 'error'>('loading');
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
  const [session, setSession] = useState(initialUser);
  const [savingBooking, setSavingBooking] = useState(false);

  const [riwayatFilter, setRiwayatFilter] = useState<'ALL' | 'AKTIF' | 'SELESAI'>('ALL');
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);

  const [patientType, setPatientType] = useState<PatientCategoryType>('UMUM');
  const [polyclinicId, setPolyclinicId] = useState<number>(0);
  const [doctorInitials, setDoctorInitials] = useState<string>('');
  const [visitDate, setVisitDate] = useState(() => toDisplayDate(todayInJakarta()));
  const [sessionName, setSessionName] = useState<SessionName>('PAGI');
  const [complaint, setComplaint] = useState('');
  const [formError, setFormError] = useState<{ field: 'complaint' | 'form'; message: string } | null>(null);

  const [notifOpen, setNotifOpen] = useState(false);
  const [readNotifIds, setReadNotifIds] = useState<string[]>([]);
  const [qrZoomTicketId, setQrZoomTicketId] = useState<string | null>(null);
  const [cancelTarget, setCancelTarget] = useState<BookingQueueRecord | null>(null);
  const [cancelReason, setCancelReason] = useState(CANCEL_REASONS[0]);

  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [profName, setProfName] = useState(initialUser.fullName);
  const [profEmail, setProfEmail] = useState(initialUser.email || '');
  const [profPass, setProfPass] = useState('');
  const [profNotice, setProfNotice] = useState<string | null>(null);
  const [profileIdentity, setProfileIdentity] = useState(initialUser.patientIdentity ?? emptyIdentity);
  const [editingIdentity, setEditingIdentity] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const identity = session.patientIdentity;

  useEffect(() => {
    const controller = new AbortController();
    setScheduleStatus('loading');
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]);
    void apiRequest<MasterScheduleRecord[]>('/queue/schedules', { signal }).then((data) => {
      if (controller.signal.aborted) return;
      setSchedules(data);
      setScheduleStatus('ready');
    }).catch(() => {
      if (controller.signal.aborted) return;
      setSchedules([]);
      setScheduleStatus('error');
    });
    return () => controller.abort();
  }, [tab, subView]);

  const selectedPoli = polyclinics.find((p) => p.id === polyclinicId) || polyclinics[0] || null;
  useEffect(() => {
    if (polyclinics.length > 0 && !polyclinics.some((p) => p.id === polyclinicId)) {
      setPolyclinicId(polyclinics[0].id);
    }
  }, [polyclinics, polyclinicId]);

  const visitInputDate = toInputDate(visitDate);
  const today = todayInJakarta();
  const weekEnd = addDaysToInputDate(today, 6);
  const scheduledDoctors = new Set(schedules.filter((s) => s.isActive &&
    s.polyclinicName === selectedPoli?.name && toInputDate(s.practiceDate) === visitInputDate &&
    s.sessionName === sessionName).map((s) => s.doctorInitials));
  const doctorsForPoli = doctors.filter((d) => d.polyclinicId === selectedPoli?.id && scheduledDoctors.has(d.initials));
  const selectedDoctor =
    doctorsForPoli.find((d) => d.initials === doctorInitials) || doctorsForPoli[0] || null;

  const weekSchedules = schedules.filter((schedule) => {
    const date = toInputDate(schedule.practiceDate);
    return schedule.isActive && date >= today && date <= weekEnd;
  }).sort((a, b) => toInputDate(a.practiceDate).localeCompare(toInputDate(b.practiceDate)) || a.timeRange.localeCompare(b.timeRange));

  const activeBookings = useMemo(
    () => bookings.filter((b) => b.bookingStatus !== 'CANCELLED' && b.queueStatus !== 'DONE'),
    [bookings],
  );

  const unreadNotifCount = useMemo(
    () => bookings.filter((b) => !readNotifIds.includes(b.id)).length,
    [bookings, readNotifIds],
  );

  const activeTicket = useMemo(() => {
    if (selectedTicketId) {
      const found = bookings.find((b) => b.id === selectedTicketId);
      if (found) return found;
    }
    return activeBookings[0] || bookings[0] || null;
  }, [bookings, activeBookings, selectedTicketId]);
  const qrTicket = activeTicket?.bookingStatus === 'CANCELLED' ? null : activeTicket;

  const filteredRiwayat = useMemo(() => {
    if (riwayatFilter === 'AKTIF') {
      return bookings.filter((b) => b.bookingStatus !== 'CANCELLED' && b.queueStatus !== 'DONE');
    }
    if (riwayatFilter === 'SELESAI') {
      return bookings.filter((b) => b.bookingStatus === 'CANCELLED' || b.queueStatus === 'DONE');
    }
    return bookings;
  }, [bookings, riwayatFilter]);

  const quota = getQuotaStats(patientType, selectedDoctor?.initials ?? '', visitDate, sessionName);
  const estCode = selectedDoctor && quota.remaining > 0
    ? getNextQueueCode(selectedDoctor.initials, patientType, visitDate, sessionName)
    : null;
  const scheduleNotice = scheduleStatus === 'loading' ? 'Memuat jadwal praktik…'
    : scheduleStatus === 'error' ? 'Jadwal gagal dimuat. Buka kembali halaman untuk mencoba lagi.' : null;
  const bookingUnavailable = scheduleNotice ?? (!selectedDoctor
    ? 'Belum ada jadwal dokter untuk poliklinik, tanggal, dan sesi yang dipilih.'
    : quota.remaining <= 0 ? `Kuota ${patientType} tidak tersedia untuk jadwal ini.` : null);

  function openTab(next: MobileTab, sub: SubView = 'main') {
    setTab(next);
    setSubView(sub);
    if (next === 'booking') setFormError(null);
  }

  function bookSchedule(poliId: number, initials: string, session: SessionName, date: string) {
    setPolyclinicId(poliId);
    setDoctorInitials(initials);
    setVisitDate(toDisplayDate(toInputDate(date)));
    setSessionName(session);
    openTab('booking');
  }

  function openBookingFromNotif(b: BookingQueueRecord) {
    setReadNotifIds((prev) => (prev.includes(b.id) ? prev : [...prev, b.id]));
    setSelectedTicketId(b.id);
    setNotifOpen(false);
    setTab('beranda');
    setSubView('antrean');
  }

  function openProfile() {
    setProfName(session.fullName);
    setProfEmail(session.email ?? '');
    setProfPass('');
    setProfNotice(null);
    setProfileIdentity(session.patientIdentity ?? emptyIdentity);
    setEditingIdentity(false);
    setProfileModalOpen(true);
  }

  async function handleConfirmBooking(e: React.FormEvent) {
    e.preventDefault();
    if (savingBooking) return;
    setFormError(null);
    if (bookingUnavailable || !selectedPoli || !selectedDoctor) {
      return;
    }
    if (!complaint.trim()) {
      setFormError({ field: 'complaint', message: 'Mohon isi keluhan medis awal Anda.' });
      return;
    }
    setSavingBooking(true);
    try {
      const created = await createBooking({
        patientType,
        useAccount: true,
        polyclinicId: selectedPoli.id,
        doctorInitials: selectedDoctor.initials,
        visitDate,
        sessionName,
        complaint: complaint.trim(),
      });
      setSelectedTicketId(created.id);
      setComplaint('');
      setTab('beranda');
      setSubView('antrean');
    } catch (err) {
      setFormError({ field: 'form', message: err instanceof Error ? err.message : 'Gagal membuat booking.' });
    } finally {
      setSavingBooking(false);
    }
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (savingProfile) return;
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
    if (editingIdentity) {
      const identityError = validateNik(profileIdentity.nik) || validatePhone(profileIdentity.phone);
      if (identityError) {
        setProfNotice(identityError);
        return;
      }
      if (!profileIdentity.birthDate || profileIdentity.birthDate > todayInJakarta() || !profileIdentity.gender) {
        setProfNotice('Isi tanggal lahir yang valid dan pilih jenis kelamin.');
        return;
      }
    }
    setSavingProfile(true);
    try {
      const updated = await apiRequest<AuthenticatedUser>('/auth/profile', {
        method: 'PUT',
        body: JSON.stringify({
          fullName: cleanName,
          email: profEmail.trim(),
          ...(editingIdentity ? { patientIdentity: profileIdentity } : {}),
          ...(profPass ? { password: profPass } : {}),
        }),
      });
      saveOperationalSession(updated);
      setSession(updated);
      setFormError(null);
      setProfPass('');
      setProfileModalOpen(false);
    } catch (err) {
      setProfNotice(err instanceof Error ? err.message : 'Profil gagal disimpan.');
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleLogout() {
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
      clearOperationalSession();
      router.replace('/login');
    } catch {
      showToast('Gagal keluar. Coba lagi saat koneksi tersedia.', { tone: 'warning' });
    }
  }

  const displayName = session.fullName;
  const initials = getInitials(displayName);

  return (
    <div className="min-h-screen bg-slate-200/80 flex justify-center sm:py-6">
      <div className="relative w-full max-w-[420px] min-h-screen sm:min-h-[844px] sm:max-h-[860px] bg-[#f4f7f6] sm:rounded-[38px] sm:border-[8px] sm:border-slate-900 sm:shadow-2xl flex flex-col overflow-hidden">
        <div className="flex-1 overflow-y-auto pb-28">
          {subView === 'layanan' && (
            <>
              <MobileTopHeader
                title="Semua Layanan"
                unreadNotifCount={unreadNotifCount}
                onBack={() => openTab('beranda')}
                onOpenNotif={() => setNotifOpen(true)}
              />
              <div className="p-4">
                <MobileLayananGrid onOpenTab={openTab} expanded />
              </div>
            </>
          )}

          {subView === 'jadwal' && (
            <MobileJadwalView
              dateRange={`${toDisplayDate(today)} – ${toDisplayDate(weekEnd)}`}
              unreadNotifCount={unreadNotifCount}
              onBack={() => setSubView('main')}
              onOpenNotif={() => setNotifOpen(true)}
              schedules={weekSchedules}
              scheduleNotice={scheduleNotice}
              polyclinics={polyclinics}
              getQuotaStats={getQuotaStats}
              onBookSchedule={bookSchedule}
            />
          )}

          {subView === 'riwayat' && (
            <MobileRiwayatView
              displayName={displayName}
              unreadNotifCount={unreadNotifCount}
              onBack={() => setSubView('main')}
              onOpenNotif={() => setNotifOpen(true)}
              riwayatFilter={riwayatFilter}
              onChangeFilter={setRiwayatFilter}
              totalCount={bookings.length}
              activeCount={activeBookings.length}
              filteredRiwayat={filteredRiwayat}
              onCancelTarget={setCancelTarget}
              onViewTicket={(b) => {
                setSelectedTicketId(b.id);
                setTab('beranda');
                setSubView('antrean');
              }}
              onRebook={(b) => {
                setPolyclinicId(b.polyclinicId);
                setDoctorInitials(b.doctorInitials);
                openTab('booking');
              }}
            />
          )}

          {subView === 'main' && tab === 'beranda' && (
            <MobileBerandaTab
              displayName={displayName}
              unreadNotifCount={unreadNotifCount}
              onOpenNotif={() => setNotifOpen(true)}
              activeBookings={activeBookings}
              onSelectTicket={setSelectedTicketId}
              onOpenTab={openTab}
            />
          )}

          {subView === 'main' && tab === 'booking' && (
            <MobileBookingTab
              unreadNotifCount={unreadNotifCount}
              onOpenNotif={() => setNotifOpen(true)}
              onBack={() => openTab('beranda')}
              formError={formError?.field === 'form' ? formError.message : null}
              complaintError={formError?.field === 'complaint' ? formError.message : null}
              saving={savingBooking}
              patientType={patientType}
              onChangePatientType={setPatientType}
              polyclinics={polyclinics}
              selectedPoli={selectedPoli}
              doctorsForPoli={doctorsForPoli}
              selectedDoctor={selectedDoctor}
              onChangePoli={(id) => {
                setPolyclinicId(id);
                setDoctorInitials('');
              }}
              onChangeDoctor={setDoctorInitials}
              visitDate={visitDate}
              onChangeVisitDate={setVisitDate}
              sessionName={sessionName}
              onChangeSessionName={setSessionName}
              complaint={complaint}
              onChangeComplaint={(value) => {
                setComplaint(value);
                if (value.trim() && formError?.field === 'complaint') setFormError(null);
              }}
              estCode={estCode}
              remainingQuota={quota.remaining}
              bookingUnavailable={bookingUnavailable}
              onSubmit={handleConfirmBooking}
            />
          )}

          {subView === 'antrean' && (
            <MobileAntreanTab
              unreadNotifCount={unreadNotifCount}
              onOpenNotif={() => setNotifOpen(true)}
              onBack={() => setSubView('main')}
              activeTicket={activeTicket}
              currentCalledCode={activeTicket?.currentQueueCode}
              onOpenBooking={() => openTab('booking')}
              onOpenRiwayat={() => setSubView('riwayat')}
              onZoomQr={qrTicket ? () => setQrZoomTicketId(qrTicket.id) : undefined}
            />
          )}

          {subView === 'main' && tab === 'akun' && (
            <MobileAkunTab
              displayName={displayName}
              email={session.email}
              initials={initials}
              medicalRecordNo={activeTicket?.medicalRecordNo || '—'}
              nik={identity?.nik ?? ''}
              totalVisits={bookings.length}
              activeCount={activeBookings.length}
              doneCount={bookings.filter((b) => b.queueStatus === 'DONE').length}
              unreadNotifCount={unreadNotifCount}
              onBack={() => openTab('beranda')}
              onOpenNotif={() => setNotifOpen(true)}
              onOpenProfileModal={openProfile}
              onOpenRiwayat={() => setSubView('riwayat')}
              onLogout={handleLogout}
            />
          )}
        </div>

        <MobileBottomNav activeTab={tab} onSelectTab={(next) => openTab(next)} />

        {qrTicket && qrZoomTicketId === qrTicket.id && (
          <MobileQrZoomModal ticket={qrTicket} onClose={() => setQrZoomTicketId(null)} />
        )}

        {notifOpen && (
          <MobileNotificationModal
            bookings={bookings}
            readNotifIds={readNotifIds}
            onMarkAllRead={() => setReadNotifIds(bookings.map((b) => b.id))}
            onSelectBooking={openBookingFromNotif}
            onClose={() => setNotifOpen(false)}
          />
        )}

        {cancelTarget && (
          <MobileCancelBookingModal
            target={cancelTarget}
            cancelReason={cancelReason}
            onChangeReason={setCancelReason}
            onConfirm={async () => {
              if (await cancelBooking(cancelTarget.id, cancelReason)) setCancelTarget(null);
            }}
            onClose={() => setCancelTarget(null)}
          />
        )}

        {profileModalOpen && (
          <MobileProfileModal
            profNotice={profNotice}
            profName={profName}
            onChangeProfName={setProfName}
            identity={profileIdentity}
            onChangeIdentity={(updated) => {
              setEditingIdentity(true);
              setProfileIdentity(updated);
            }}
            profEmail={profEmail}
            onChangeProfEmail={setProfEmail}
            saving={savingProfile}
            profPass={profPass}
            onChangeProfPass={setProfPass}
            onSubmit={handleSaveProfile}
            onClose={() => setProfileModalOpen(false)}
          />
        )}
      </div>
    </div>
  );
}

export default function MobileUserPage() {
  return (
    <SessionGate>
      {(user) => (
        <ToastProvider>
          <QueueProvider>
            <MobileUserPortalContent initialUser={user} />
          </QueueProvider>
        </ToastProvider>
      )}
    </SessionGate>
  );
}

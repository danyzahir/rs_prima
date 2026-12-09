'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertBanner, Button, Card, Pagination, StatusBadge } from '@/components/ui';
import { usePageSearchListener } from '@/lib/usePageSearch';
import { apiRequest } from '@/lib/apiClient';
import { useQueueStore } from '@/features/queue/store/QueueContext';
import type { BookingQueueRecord, SessionName } from '@/features/queue/types/queue.types';
import { CheckInPatientModal } from '@/features/queue/components/CheckInPatientModal';
import { isCheckInExpired } from '@/features/queue/utils/patientValidation';

const CANCEL_REASONS = ['Berhalangan Hadir', 'Ganti Jadwal', 'Salah Pilih Poli'];
const PAGE_SIZE = 10;

export default function LoketCheckInPage() {
  const { polyclinics, bookings, operatorCounter, openCounters, queueStatus, checkInBooking, transferBookingCounter, cancelBooking } = useQueueStore();

  const [search, setSearch] = useState('');
  const [archive, setArchive] = useState<{ search: string; bookings: BookingQueueRecord[] } | null>(null);
  const [poliFilter, setPoliFilter] = useState<string>('ALL');
  const [catFilter, setCatFilter] = useState<'ALL' | 'UMUM' | 'VIP'>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'BOOKED' | 'CONFIRMED'>('ALL');
  const [sessionFilter, setSessionFilter] = useState<'ALL' | SessionName>('ALL');
  const [currentPage, setCurrentPage] = useState(1);

  usePageSearchListener(
    useCallback((q) => {
      setSearch(q);
      setCurrentPage(1);
    }, []),
  );

  const [detailTarget, setDetailTarget] = useState<BookingQueueRecord | null>(null);
  const [identityTarget, setIdentityTarget] = useState<BookingQueueRecord | null>(null);
  const [cancelTarget, setCancelTarget] = useState<BookingQueueRecord | null>(null);
  const [cancelReason, setCancelReason] = useState('Berhalangan Hadir');

  useEffect(() => {
    const query = search.trim();
    if (query.length < 2 || query.length > 150) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const rows = await apiRequest<BookingQueueRecord[]>(`/queue/bookings/history?search=${encodeURIComponent(query)}`, { signal: controller.signal });
        if (!controller.signal.aborted) setArchive({ search: query, bookings: rows });
      } catch {
        if (!controller.signal.aborted) setArchive(null);
      }
    }, 300);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [search]);

  const counterBookings = useMemo(() => {
    const live = bookings.filter((b) => !operatorCounter || !b.counterNumber || b.counterNumber === operatorCounter);
    return archive?.search === search.trim() ? [...live, ...archive.bookings] : live;
  }, [archive, bookings, operatorCounter, search]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return counterBookings.filter((b) => {
      if (poliFilter !== 'ALL' && String(b.polyclinicId) !== poliFilter) return false;
      if (catFilter !== 'ALL' && b.patientType !== catFilter) return false;
      if (statusFilter !== 'ALL' && b.bookingStatus !== statusFilter) return false;
      if (sessionFilter !== 'ALL' && b.sessionName !== sessionFilter) return false;
      if (q) {
        const hay = `${b.patientName} ${b.nik} ${b.medicalRecordNo} ${b.bookingCode} ${b.queueCode}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [counterBookings, search, poliFilter, catFilter, statusFilter, sessionFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const startIdx = (safePage - 1) * PAGE_SIZE;
  const paginated = filtered.slice(startIdx, startIdx + PAGE_SIZE);

  function clearFilters() {
    setSearch('');
    setPoliFilter('ALL');
    setCatFilter('ALL');
    setStatusFilter('ALL');
    setSessionFilter('ALL');
    setCurrentPage(1);
  }

  function handleCheckIn(item: BookingQueueRecord) {
    if (item.identityPending && !isCheckInExpired(item)) setIdentityTarget(item);
    else void checkInBooking(item.id, operatorCounter ?? item.counterNumber);
  }

  async function handleConfirmCancel() {
    if (!cancelTarget) return;
    if (await cancelBooking(cancelTarget.id, cancelReason)) setCancelTarget(null);
  }

  return (
    <div className="checkin-page">
      {queueStatus === 'error' && <AlertBanner tone="error">Data antrean gagal dimuat. Sistem akan mencoba lagi secara otomatis.</AlertBanner>}
      {/* Top Search & Poli Select */}
      <div className="top-search-row">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari Nama Pasien, NIK, No. RM, atau Kode Booking..."
          className="search-box-input"
        />
        <select
          value={poliFilter}
          onChange={(e) => setPoliFilter(e.target.value)}
          className="poli-filter-select"
          aria-label="Filter Poliklinik"
        >
          <option value="ALL">Semua Poliklinik</option>
          {polyclinics.map((p) => (
            <option key={p.id} value={String(p.id)}>
              {p.name}
            </option>
          ))}
        </select>
      </div>

      {/* Filter Header */}
      <div className="filter-meta-row">
        <span className="filter-heading">Filter</span>
        <button type="button" onClick={clearFilters} className="link-reset-btn">
          Hapus Filter
        </button>
        <span className="filter-count">
          {queueStatus !== 'ready' && counterBookings.length === 0
            ? (queueStatus === 'loading' ? 'Memuat riwayat booking…' : 'Data antrean belum tersedia')
            : `Menampilkan ${filtered.length} dari ${counterBookings.length} riwayat booking`}
        </span>
        <div className="ml-auto"><StatusBadge tone="teal" size="md">{operatorCounter ?? 'Semua loket'}</StatusBadge></div>
      </div>

      <div className="checkin-layout">
        {/* Left Radio Filter Panel */}
        <Card className="filter-sidebar-card">
          <div className="filter-group">
            <h4>Kategori Pasien</h4>
            <label className="radio-opt">
              <input type="radio" name="cat" checked={catFilter === 'ALL'} onChange={() => setCatFilter('ALL')} />
              <span>Semua</span>
            </label>
            <label className="radio-opt">
              <input type="radio" name="cat" checked={catFilter === 'UMUM'} onChange={() => setCatFilter('UMUM')} />
              <span>Reguler (UMUM)</span>
            </label>
            <label className="radio-opt">
              <input type="radio" name="cat" checked={catFilter === 'VIP'} onChange={() => setCatFilter('VIP')} />
              <span>Eksekutif (VIP)</span>
            </label>
          </div>

          <div className="filter-divider" />

          <div className="filter-group">
            <h4>Status Kedatangan</h4>
            <label className="radio-opt">
              <input type="radio" name="st" checked={statusFilter === 'ALL'} onChange={() => setStatusFilter('ALL')} />
              <span>Semua</span>
            </label>
            <label className="radio-opt">
              <input type="radio" name="st" checked={statusFilter === 'BOOKED'} onChange={() => setStatusFilter('BOOKED')} />
              <span>Booked</span>
            </label>
            <label className="radio-opt">
              <input type="radio" name="st" checked={statusFilter === 'CONFIRMED'} onChange={() => setStatusFilter('CONFIRMED')} />
              <span>Checked-In</span>
            </label>
          </div>

          <div className="filter-divider" />

          <div className="filter-group">
            <h4>Sesi Praktik</h4>
            <label className="radio-opt">
              <input type="radio" name="ses" checked={sessionFilter === 'ALL'} onChange={() => setSessionFilter('ALL')} />
              <span>Semua</span>
            </label>
            <label className="radio-opt">
              <input type="radio" name="ses" checked={sessionFilter === 'PAGI'} onChange={() => setSessionFilter('PAGI')} />
              <span>Sesi Pagi</span>
            </label>
            <label className="radio-opt">
              <input type="radio" name="ses" checked={sessionFilter === 'SIANG'} onChange={() => setSessionFilter('SIANG')} />
              <span>Sesi Siang</span>
            </label>
            <label className="radio-opt">
              <input type="radio" name="ses" checked={sessionFilter === 'SORE'} onChange={() => setSessionFilter('SORE')} />
              <span>Sesi Sore</span>
            </label>
          </div>

          <Button type="button" variant="primary" size="md" fullWidth onClick={() => setCurrentPage(1)}>
            Terapkan Filter
          </Button>
        </Card>

        {/* Right Booking Cards Grid */}
        <div className="booking-cards-wrap">
          <div className="booking-cards-grid">
            {paginated.map((item) => {
              const isConfirmed = item.bookingStatus === 'CONFIRMED';
              const isCancelled = item.bookingStatus === 'CANCELLED';
              const transferTo = (item.counterNumber ?? operatorCounter) === 'Loket 1' ? 'Loket 2' : 'Loket 1';
              const transferAvailable = openCounters.includes(transferTo);
              return (
                <Card key={item.id} highlighted={item.patientType === 'VIP' && !isCancelled} className="checkin-card">
                  <div className="checkin-card-top">
                    <div className="checkin-title-left">
                      <StatusBadge tone="teal" size="md">
                        {item.queueCode}
                      </StatusBadge>
                      <strong className="checkin-patient">{item.patientName}</strong>
                    </div>
                    <StatusBadge
                      tone={isCancelled ? 'red' : 'outline'}
                      size="sm"
                    >
                      {isCancelled ? 'DIBATALKAN' : item.patientType}
                    </StatusBadge>
                  </div>

                  <div className="checkin-poli">
                    {item.polyclinicName} • {item.roomNumber}
                  </div>
                  <div className="checkin-submeta">
                    {!item.identityPending && item.medicalRecordNo && `${item.medicalRecordNo} • `}
                    {item.doctorName} • Sesi {item.sessionName}
                  </div>

                  <div className="complaint-box">
                    <span className="complaint-label">KELUHAN UTAMA</span>
                    <p>{item.complaint}</p>
                  </div>

                  <div className="checkin-code-row">
                    <span>{item.bookingCode}</span>
                    <span>{item.checkedInLabel || [item.counterNumber, item.bookedTimeLabel].filter(Boolean).join(' • ')}</span>
                  </div>

                  <div className="checkin-actions">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setDetailTarget(item)}
                    >
                      {isConfirmed || isCancelled ? 'Lihat Detail' : 'Detail'}
                    </Button>

                    {!isConfirmed && !isCancelled && (
                      <Button
                        type="button"
                        variant="danger"
                        size="sm"
                        onClick={() => {
                          setCancelTarget(item);
                          setCancelReason('Berhalangan Hadir');
                        }}
                      >
                        Batalkan
                      </Button>
                    )}

                    {item.bookingStatus === 'BOOKED' && item.queueStatus === 'WAITING' && (
                      <Button type="button" variant="outline" size="sm" disabled={!transferAvailable}
                        title={transferAvailable ? undefined : `${transferTo} belum memiliki petugas aktif`}
                        onClick={() => void transferBookingCounter(item.id, transferTo)}>
                        Pindah ke {transferTo}
                      </Button>
                    )}

                    {isConfirmed ? (
                      <Button type="button" variant="primary" size="sm" disabled={!item.identityPending} onClick={() => setIdentityTarget(item)}>
                        {item.identityPending ? 'Lengkapi Data' : 'Sudah Check-In'}
                      </Button>
                    ) : isCancelled ? (
                      <Button type="button" variant="outline" size="sm" disabled>
                        Sudah Dibatalkan
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        onClick={() => handleCheckIn(item)}
                      >
                        {isCheckInExpired(item) ? 'Pindah Jadwal' : item.identityPending ? 'Lengkapi Data & Check-In' : 'Check-In Loket'}
                      </Button>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>

          {(queueStatus === 'ready' || counterBookings.length > 0) && <Pagination
            summaryText={
              filtered.length === 0
                ? 'Menampilkan 0 dari 0 data • Hal. 1/1'
                : `Menampilkan ${startIdx + 1}–${Math.min(startIdx + PAGE_SIZE, filtered.length)} dari ${filtered.length} data • Hal. ${safePage}/${totalPages}`
            }
            currentPage={safePage}
            totalPages={totalPages}
            onPageChange={setCurrentPage}
          />}
        </div>
      </div>

      {identityTarget && (
        <CheckInPatientModal
          key={identityTarget.id}
          booking={identityTarget}
          onConfirm={async (patient) => Boolean(await checkInBooking(identityTarget.id, operatorCounter ?? identityTarget.counterNumber, { patient }))}
          onClose={() => setIdentityTarget(null)}
        />
      )}

      {/* Modal Detail Booking */}
      {detailTarget && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Detail Booking">
          <Card className="modal-card">
            <div className="modal-head">
              <h3>Detail Booking {detailTarget.bookingCode}</h3>
              <StatusBadge tone={detailTarget.bookingStatus === 'CANCELLED' ? 'red' : 'teal'}>
                {detailTarget.queueCode}
              </StatusBadge>
            </div>
            <div className="modal-detail-rows">
              <div><span>Pasien</span><strong>{detailTarget.patientName} ({detailTarget.patientType})</strong></div>
              <div><span>NIK / No. RM</span><strong>{detailTarget.nik} • {detailTarget.medicalRecordNo}</strong></div>
              <div><span>Poliklinik</span><strong>{detailTarget.polyclinicName} ({detailTarget.roomNumber})</strong></div>
              <div><span>Dokter</span><strong>{detailTarget.doctorName}</strong></div>
              <div><span>Jadwal</span><strong>{detailTarget.visitDate} • Sesi {detailTarget.sessionName}</strong></div>
              <div><span>Keluhan</span><strong>{detailTarget.complaint}</strong></div>
              {detailTarget.cancellationReason && (
                <div><span>Alasan Batal</span><strong>{detailTarget.cancellationReason}</strong></div>
              )}
            </div>
            <div className="modal-actions">
              <Button type="button" variant="primary" size="md" onClick={() => setDetailTarget(null)}>
                Tutup
              </Button>
            </div>
          </Card>
        </div>
      )}

      {/* Modal Batalkan Booking (matching 3647) */}
      {cancelTarget && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Konfirmasi Pembatalan Booking">
          <Card className="modal-card">
            <div className="modal-warn-head">
              <span className="modal-warn-icon">!</span>
              <div>
                <h3>Konfirmasi Pembatalan Booking</h3>
                <p>Tindakan ini membatalkan antrean &amp; mengembalikan kuota sesi.</p>
              </div>
            </div>

            <div className="modal-target-box">
              <div className="modal-target-top">
                <StatusBadge tone="teal" size="sm">{cancelTarget.queueCode}</StatusBadge>
                <strong>{cancelTarget.patientName} • {cancelTarget.patientType}</strong>
                <span className="modal-code-tag">{cancelTarget.bookingCode}</span>
              </div>
              <div className="modal-target-sub">
                {cancelTarget.polyclinicName} ({cancelTarget.roomNumber.replace('Ruang ', 'R.')}) • {cancelTarget.doctorName} • Sesi {cancelTarget.sessionName}
              </div>
            </div>

            <div className="modal-reason-block">
              <label>Pilih Alasan Pembatalan:</label>
              <div className="reason-pills">
                {CANCEL_REASONS.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setCancelReason(r)}
                    className={`reason-pill ${cancelReason === r ? 'is-selected' : ''}`}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>

            <div className="modal-actions">
              <Button type="button" variant="outline" size="md" onClick={() => setCancelTarget(null)}>
                Kembali
              </Button>
              <Button type="button" variant="danger" size="md" onClick={handleConfirmCancel}>
                Ya, Batalkan Booking
              </Button>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}

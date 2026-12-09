'use client';

import { DatePicker } from '@/components/ui/DatePicker';
import React, { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertBanner, Button, Card, StatusBadge } from '@/components/ui';
import { SESSION_TIME_LABELS } from '@/features/queue/data/seedData';
import { useQueueStore } from '@/features/queue/store/QueueContext';
import type {
  BookingQueueRecord,
  PatientCategoryType,
  SessionName,
} from '@/features/queue/types/queue.types';
import {
  BOOKING_CLOSED_MESSAGE,
  isBookingClosed,
  sanitizeDigits,
  todayInJakarta,
  toDisplayDate,
  toInputDate,
  validateNik,
  validatePhone,
} from '@/features/queue/utils/patientValidation';

function generateMedicalRecordNo(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rand = String(Math.floor(1000 + Math.random() * 9000));
  return `RM-${y}${m}${d}-${rand}`;
}

export default function LoketBookingPage() {
  const router = useRouter();
  const {
    polyclinics,
    doctors,
    getQuotaStats,
    getNextQueueCode,
    createBooking,
  } = useQueueStore();

  const [patientType, setPatientType] = useState<PatientCategoryType>('UMUM');
  const [nik, setNik] = useState('');
  const [medicalRecordNo, setMedicalRecordNo] = useState('');
  const [patientName, setPatientName] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [gender, setGender] = useState<'Laki-laki' | 'Perempuan'>('Laki-laki');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');

  const [polyclinicId, setPolyclinicId] = useState<number>(1);
  const [visitDate, setVisitDate] = useState(() => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jakarta' }).format(new Date()));
  const [sessionName, setSessionName] = useState<SessionName>('PAGI');
  const [doctorInitials, setDoctorInitials] = useState('BS');
  const [complaint, setComplaint] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [successBooking, setSuccessBooking] = useState<BookingQueueRecord | null>(null);

  useEffect(() => {
    setMedicalRecordNo(generateMedicalRecordNo());
  }, []);

  const selectedPoli = polyclinics.find((p) => p.id === polyclinicId) || polyclinics[0] || {
    id: 0,
    code: '-',
    name: 'Belum ada Poliklinik',
    roomNumber: '-',
  };

  useEffect(() => {
    if (polyclinics.length > 0 && !polyclinics.some((p) => p.id === polyclinicId)) {
      setPolyclinicId(polyclinics[0].id);
    }
  }, [polyclinics, polyclinicId]);

  const doctorsForPoli = useMemo(
    () => doctors.filter((d) => d.polyclinicId === selectedPoli.id),
    [doctors, selectedPoli.id],
  );
  const selectedDoctor =
    doctorsForPoli.find((d) => d.initials === doctorInitials) || doctorsForPoli[0] || {
      id: 0,
      initials: '-',
      fullName: 'Belum ada Dokter',
      specialization: '-',
      polyclinicId: 0,
    };

  const quota = getQuotaStats(patientType, selectedDoctor.initials, visitDate, sessionName);
  const pastVisitDate = toInputDate(visitDate) < todayInJakarta();
  const bookingClosed = pastVisitDate || isBookingClosed(quota.bookingClosesAt);
  const progressPct = quota.total > 0 ? Math.round((quota.booked / quota.total) * 100) : 0;
  const estQueueCode =
    doctorsForPoli.length > 0 && !bookingClosed ? getNextQueueCode(selectedDoctor.initials, patientType, visitDate, sessionName) : '-';

  function handlePoliChange(nextId: number) {
    setPolyclinicId(nextId);
    const matched = doctors.filter((d) => d.polyclinicId === nextId);
    if (matched.length) {
      setDoctorInitials(matched[0].initials);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (pastVisitDate || isBookingClosed(quota.bookingClosesAt)) {
      setSavedNotice(BOOKING_CLOSED_MESSAGE);
      return;
    }
    if (doctorsForPoli.length === 0) {
      setSavedNotice('Poliklinik yang dipilih belum memiliki dokter praktik.');
      return;
    }
    if (quota.remaining <= 0) {
      setSavedNotice(`Kuota ${patientType} penuh atau jadwal sesi ini belum tersedia.`);
      return;
    }
    const nikErr = validateNik(nik);
    if (nikErr) {
      setSavedNotice(nikErr);
      return;
    }
    if (!patientName.trim()) {
      setSavedNotice('Nama Lengkap pasien wajib diisi.');
      return;
    }
    const phoneErr = validatePhone(phone);
    if (phoneErr) {
      setSavedNotice(phoneErr);
      return;
    }
    setSavedNotice(null);
    setConfirmOpen(true);
  }

  async function handleConfirmSave() {
    if (saving) return;
    if (pastVisitDate || isBookingClosed(quota.bookingClosesAt)) {
      setConfirmOpen(false);
      setSavedNotice(BOOKING_CLOSED_MESSAGE);
      return;
    }
    setSaving(true);
    try {
      const created = await createBooking({
        patientType,
        nik,
        medicalRecordNo: medicalRecordNo.trim() || generateMedicalRecordNo(),
        patientName,
        birthDate,
        gender,
        phone,
        address,
        polyclinicId: selectedPoli.id,
        visitDate,
        sessionName,
        doctorInitials: selectedDoctor.initials,
        complaint,
      });
      setConfirmOpen(false);
      setSuccessBooking(created);
      setMedicalRecordNo(generateMedicalRecordNo());
    } catch (err) {
      setConfirmOpen(false);
      setSavedNotice(err instanceof Error ? err.message : 'Gagal membuat booking.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="booking-grid">
      {/* Left Main Form Card */}
      <Card className="booking-form-card">
        {savedNotice && <AlertBanner tone="error">{savedNotice}</AlertBanner>}

        <section className="bk-section">
          <h2 className="bk-section-title">Kategori Pelayanan Pasien</h2>
          <div className="cat-grid">
            <button
              type="button"
              onClick={() => setPatientType('UMUM')}
              className={`cat-card ${patientType === 'UMUM' ? 'is-selected' : ''}`}
            >
              <div className="cat-card-top">
                <span className="cat-sub">Jalur Reguler</span>
                <StatusBadge tone={patientType === 'UMUM' ? 'teal' : 'outline'} size="sm">
                  UMUM
                </StatusBadge>
              </div>
              <strong className="cat-title">Pasien Rawat Jalan Reguler</strong>
              <span className="cat-desc">Pendaftaran poliklinik standar sesuai jadwal.</span>
            </button>

            <button
              type="button"
              onClick={() => setPatientType('VIP')}
              className={`cat-card ${patientType === 'VIP' ? 'is-selected' : ''}`}
            >
              <div className="cat-card-top">
                <span className="cat-sub">Jalur Prioritas</span>
                <StatusBadge tone={patientType === 'VIP' ? 'teal' : 'outline'} size="sm">
                  VIP
                </StatusBadge>
              </div>
              <strong className="cat-title">Layanan Eksekutif VIP</strong>
              <span className="cat-desc">Akses prioritas loket dan ruang tunggu VIP.</span>
            </button>
          </div>
        </section>

        <section className="bk-section">
          <h2 className="bk-section-title">Identitas &amp; Biodata Pasien</h2>
          <div className="bk-fields-2">
            <div className="dash-field">
              <label htmlFor="bk-nik">NIK (16 Digit KTP) *</label>
              <input
                id="bk-nik"
                type="text"
                placeholder="Masukkan 16 digit NIK sesuai KTP"
                inputMode="numeric"
                maxLength={16}
                value={nik}
                onChange={(e) => {
                  setNik(sanitizeDigits(e.target.value, 16));
                  if (savedNotice) setSavedNotice(null);
                }}
                className="dash-input is-highlight"
              />
            </div>
            <div className="dash-field">
              <label htmlFor="bk-rm">Nomor Rekam Medis (Otomatis)</label>
              <input
                id="bk-rm"
                type="text"
                value={medicalRecordNo}
                onChange={(e) => setMedicalRecordNo(e.target.value)}
                className="dash-input"
              />
            </div>

            <div className="dash-field">
              <label htmlFor="bk-name">Nama Lengkap Sesuai KTP *</label>
              <input
                id="bk-name"
                type="text"
                placeholder="Masukkan nama lengkap sesuai KTP"
                value={patientName}
                onChange={(e) => setPatientName(e.target.value)}
                className="dash-input"
              />
            </div>
            <div className="bk-fields-2-sub">
              <div className="dash-field">
                <label htmlFor="bk-dob">Tanggal Lahir *</label>
                <DatePicker
                  id="bk-dob"
                  value={toInputDate(birthDate)}
                  onChange={(value) => setBirthDate(toDisplayDate(value))}
                  className="dash-input"
                />
              </div>
              <div className="dash-field">
                <label htmlFor="bk-gender">Jenis Kelamin *</label>
                <select
                  id="bk-gender"
                  value={gender}
                  onChange={(e) => setGender(e.target.value as 'Laki-laki' | 'Perempuan')}
                  className="dash-input"
                >
                  <option value="Laki-laki">Laki-laki</option>
                  <option value="Perempuan">Perempuan</option>
                </select>
              </div>
            </div>

            <div className="dash-field">
              <label htmlFor="bk-phone">Nomor Telepon / WhatsApp *</label>
              <input
                id="bk-phone"
                type="tel"
                placeholder="Contoh: 081234567890"
                inputMode="numeric"
                maxLength={13}
                value={phone}
                onChange={(e) => {
                  setPhone(sanitizeDigits(e.target.value, 13));
                  if (savedNotice) setSavedNotice(null);
                }}
                className="dash-input"
              />
            </div>
            <div className="dash-field">
              <label htmlFor="bk-address">Alamat Domisili *</label>
              <input
                id="bk-address"
                type="text"
                placeholder="Masukkan jalan, nomor rumah, dan kelurahan"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="dash-input"
              />
            </div>
          </div>
        </section>

        <section className="bk-section">
          <h2 className="bk-section-title">Poliklinik, Dokter &amp; Jadwal Praktik</h2>
          <div className="bk-poli-row">
            <div className="dash-field">
              <label htmlFor="bk-poli">Poliklinik Tujuan *</label>
              <select
                id="bk-poli"
                value={polyclinicId}
                onChange={(e) => handlePoliChange(Number(e.target.value))}
                className="dash-input is-strong"
              >
                {polyclinics.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.roomNumber})
                  </option>
                ))}
              </select>
            </div>
            <div className="dash-field">
              <label htmlFor="bk-date">Tanggal Kunjungan *</label>
              <DatePicker
                id="bk-date"
                value={toInputDate(visitDate)}
                onChange={(value) => setVisitDate(toDisplayDate(value))}
                className="dash-input"
              />
            </div>
            <div className="dash-field">
              <label htmlFor="bk-session">Sesi Praktik *</label>
              <select
                id="bk-session"
                value={sessionName}
                onChange={(e) => setSessionName(e.target.value as SessionName)}
                className="dash-input"
              >
                <option value="PAGI">{SESSION_TIME_LABELS.PAGI}</option>
                <option value="SIANG">{SESSION_TIME_LABELS.SIANG}</option>
                <option value="SORE">{SESSION_TIME_LABELS.SORE}</option>
              </select>
            </div>
          </div>

          <div className="dash-field bk-doctor-block">
            <label>Pilih Dokter Praktik *</label>
            {doctorsForPoli.length === 0 ? (
              <p role="status" className="text-[13px] font-medium text-amber-800">
                Belum ada dokter praktik yang tersedia di poliklinik ini.
              </p>
            ) : (
              <div className="doc-grid">
                {doctorsForPoli.map((doc) => {
                  const active = doc.initials === selectedDoctor.initials;
                  return (
                    <button
                      key={doc.id}
                      type="button"
                      onClick={() => setDoctorInitials(doc.initials)}
                      className={`doc-card ${active ? 'is-selected' : ''}`}
                    >
                      <div>
                        <strong className="doc-name">{doc.fullName}</strong>
                        <span className="doc-spec">{doc.specialization}</span>
                      </div>
                      <StatusBadge tone={active ? 'teal' : 'outline'} size="sm">
                        {doc.initials}
                      </StatusBadge>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        <section className="bk-section bk-section-last">
          <h2 className="bk-section-title">Keluhan Medis Awal</h2>
          <textarea
            rows={3}
            value={complaint}
            onChange={(e) => setComplaint(e.target.value)}
            placeholder="Tuliskan keluhan awal pasien..."
            className="dash-textarea"
          />
        </section>
      </Card>

      {/* Right Summary Panel */}
      <aside className="booking-summary-col">
        <Card className="booking-summary-card">
          <div className="quota-head">
            <h3>Kuota Sesi Praktik</h3>
            <span className="quota-status">{bookingClosed ? 'Sesi berakhir' : quota.remaining > 0 ? 'Tersedia' : 'Penuh'}</span>
          </div>

          <div className="quota-numbers">
            <strong>
              {quota.booked} / {quota.total}
            </strong>
            <span>Terisi (Sisa {quota.remaining} kuota)</span>
          </div>

          <div className="quota-track">
            <div className="quota-fill" style={{ width: `${progressPct}%` }} />
          </div>

          <div className="est-box">
            <span>Estimasi Nomor Antrean</span>
            <strong>{estQueueCode}</strong>
          </div>

          <div className="summary-rows">
            <div className="summary-row">
              <span>Kategori</span>
              <strong>{patientType}</strong>
            </div>
            <div className="summary-row">
              <span>Pasien</span>
              <strong>{patientName || '—'}</strong>
            </div>
            <div className="summary-row">
              <span>NIK / RM</span>
              <strong>
                {nik ? `${nik.slice(0, 4)}...${nik.slice(-4)}` : '—'} / {medicalRecordNo || '—'}
              </strong>
            </div>
            <div className="summary-row">
              <span>Poliklinik</span>
              <strong>
                {selectedPoli.name.replace('Poliklinik ', '')} ({selectedPoli.roomNumber.replace('Ruang ', 'R.')})
              </strong>
            </div>
            <div className="summary-row">
              <span>Dokter</span>
              <strong>{selectedDoctor.fullName}</strong>
            </div>
            <div className="summary-row">
              <span>Jadwal</span>
              <strong>
                {visitDate} • Sesi {sessionName}
              </strong>
            </div>
          </div>

          <div className="summary-actions">
            <Button
              type="submit"
              variant="primary"
              size="md"
              fullWidth
              disabled={bookingClosed || quota.remaining <= 0 || doctorsForPoli.length === 0}
            >
              {doctorsForPoli.length === 0
                ? 'Dokter Poliklinik Belum Tersedia'
                : bookingClosed ? 'Sesi Praktik Sudah Berakhir'
                : quota.remaining > 0
                  ? 'Simpan & Cetak Nomor Antrean'
                  : `Kuota ${patientType} Penuh`}
            </Button>
          </div>
        </Card>
      </aside>

      {/* Modal Konfirmasi Sebelum Simpan */}
      {confirmOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Konfirmasi Simpan Booking"
        >
          <Card className="modal-card">
            <div className="modal-warn-head">
              <div>
                <h3>Konfirmasi Simpan &amp; Cetak Antrean</h3>
                <p>Pastikan data pasien dan jadwal sudah benar sebelum disimpan ke database.</p>
              </div>
            </div>

            <div className="modal-detail-rows">
              <div>
                <span>Nama / RM</span>
                <strong>
                  {patientName} • {medicalRecordNo}
                </strong>
              </div>
              <div>
                <span>Poliklinik &amp; Dokter</span>
                <strong>
                  {selectedPoli.name} • {selectedDoctor.fullName}
                </strong>
              </div>
              <div>
                <span>Jadwal &amp; Estimasi</span>
                <strong>
                  {visitDate} • Sesi {sessionName} ({estQueueCode})
                </strong>
              </div>
            </div>

            <div className="modal-actions">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setConfirmOpen(false)}
              >
                Batal
              </Button>
              <Button type="button" variant="primary" size="sm" disabled={saving} onClick={handleConfirmSave}>
                Ya, Simpan &amp; Cetak
              </Button>
            </div>
          </Card>
        </div>
      )}

      {/* Popup Selesai Booking */}
      {successBooking && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Booking Antrean Selesai"
        >
          <Card className="modal-card">
            <div className="modal-warn-head">
              <span className="modal-ok-icon" aria-hidden="true">
                ✓
              </span>
              <div>
                <h3>Booking Antrean Berhasil</h3>
                <p>Nomor antrean pasien telah diterbitkan dan siap diverifikasi di Check-In.</p>
              </div>
            </div>

            <div className="modal-target-box">
              <div className="modal-target-top">
                <strong>{successBooking.patientName}</strong>
                <StatusBadge tone="outline" size="sm">
                  {successBooking.patientType}
                </StatusBadge>
                <span className="modal-code-tag">{successBooking.queueCode}</span>
              </div>
              <div className="modal-target-sub">
                {successBooking.bookingCode} • {successBooking.polyclinicName} (
                {successBooking.roomNumber})
              </div>
            </div>

            <div className="modal-detail-rows">
              <div>
                <span>Dokter Praktik</span>
                <strong>{successBooking.doctorName}</strong>
              </div>
              <div>
                <span>Jadwal Kunjungan</span>
                <strong>
                  {successBooking.visitDate} • Sesi {successBooking.sessionName}
                </strong>
              </div>
              <div>
                <span>Status</span>
                <strong>BOOKED (Menunggu Check-In)</strong>
              </div>
            </div>

            <div className="modal-actions">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setSuccessBooking(null)}
              >
                Tutup
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={() => {
                  setSuccessBooking(null);
                  router.push('/loket/checkin');
                }}
              >
                Lihat Riwayat &amp; Check-In
              </Button>
            </div>
          </Card>
        </div>
      )}
    </form>
  );
}

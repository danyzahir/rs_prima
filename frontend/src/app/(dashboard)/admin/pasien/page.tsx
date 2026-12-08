'use client';

import { DatePicker } from '@/components/ui/DatePicker';
import React, { useCallback, useMemo, useState } from 'react';
import { AlertBanner, Button, Card, Pagination, StatusBadge } from '@/components/ui';
import { usePageSearchListener } from '@/lib/usePageSearch';
import { AdminFilterBar, AdminKpiStrip } from '@/features/admin/components/AdminFilterToolbar';
import { downloadCsv, useAdminStore } from '@/features/admin/store/AdminContext';
import type { MasterPatientRecord } from '@/features/admin/types/admin.types';
import type { PatientCategoryType } from '@/features/queue/types/queue.types';
import { sanitizeDigits, validateNik, validatePhone } from '@/features/queue/utils/patientValidation';

const PAGE_SIZE = 10;

function toInputDate(ddmmyyyy: string): string {
  const parts = ddmmyyyy.split('/');
  if (parts.length === 3) {
    return `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
  }
  return ddmmyyyy;
}

function toDisplayDate(yyyymmdd: string): string {
  const parts = yyyymmdd.split('-');
  if (parts.length === 3) {
    return `${parts[2].padStart(2, '0')}/${parts[1].padStart(2, '0')}/${parts[0]}`;
  }
  return yyyymmdd;
}

export default function AdminPasienPage() {
  const { patients, savePatient } = useAdminStore();

  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<'ALL' | 'UMUM' | 'VIP'>('ALL');
  const [genderFilter, setGenderFilter] = useState<'ALL' | 'L' | 'P'>('ALL');
  const [currentPage, setCurrentPage] = useState(1);

  usePageSearchListener(
    useCallback((q) => {
      setSearch(q);
      setCurrentPage(1);
    }, []),
  );

  const [detailTarget, setDetailTarget] = useState<MasterPatientRecord | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [editing, setEditing] = useState<MasterPatientRecord | null>(null);
  const [form, setForm] = useState({
    medicalRecordNo: '',
    fullName: '',
    nik: '',
    category: 'UMUM' as PatientCategoryType,
    gender: 'L' as 'L' | 'P',
    birthDate: '',
    phone: '',
    address: '',
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return patients.filter((p) => {
      if (catFilter !== 'ALL' && p.category !== catFilter) return false;
      if (genderFilter !== 'ALL' && p.gender !== genderFilter) return false;
      if (q) {
        const hay = `${p.medicalRecordNo} ${p.nik} ${p.fullName} ${p.phone}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [patients, search, catFilter, genderFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const startIdx = (safePage - 1) * PAGE_SIZE;
  const paginated = filtered.slice(startIdx, startIdx + PAGE_SIZE);

  const umumCount = patients.filter((p) => p.category === 'UMUM').length;
  const vipCount = patients.filter((p) => p.category === 'VIP').length;
  const umumPct = patients.length ? Math.round((umumCount / patients.length) * 100) : 0;
  const vipPct = patients.length ? 100 - umumPct : 0;

  function openAdd() {
    setEditing(null);
    setFormError(null);
    setForm({
      medicalRecordNo: `RM-2024-00${124 + patients.length}`,
      fullName: '',
      nik: '',
      category: 'UMUM',
      gender: 'L',
      birthDate: '1995-01-01',
      phone: '',
      address: '',
    });
    setModalOpen(true);
  }

  function openEdit(pat: MasterPatientRecord) {
    setEditing(pat);
    setFormError(null);
    setForm({
      medicalRecordNo: pat.medicalRecordNo,
      fullName: pat.fullName,
      nik: pat.nik,
      category: pat.category,
      gender: pat.gender,
      birthDate: toInputDate(pat.birthDate),
      phone: pat.phone,
      address: pat.address,
    });
    setModalOpen(true);
  }

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    const nikErr = validateNik(form.nik);
    if (nikErr) {
      setFormError(nikErr);
      return;
    }
    if (!form.fullName.trim()) {
      setFormError('Nama lengkap pasien wajib diisi.');
      return;
    }
    const phoneErr = validatePhone(form.phone);
    if (phoneErr) {
      setFormError(phoneErr);
      return;
    }
    if (!form.address.trim()) {
      setFormError('Alamat domisili pasien wajib diisi.');
      return;
    }
    savePatient({
      id: editing?.id,
      medicalRecordNo: form.medicalRecordNo.trim(),
      fullName: form.fullName.trim(),
      nik: form.nik.trim(),
      category: form.category,
      gender: form.gender,
      birthDate: toDisplayDate(form.birthDate.trim()),
      phone: form.phone.trim(),
      address: form.address.trim(),
    });
    setModalOpen(false);
  }

  return (
    <div className="admin-page">
      <AdminKpiStrip
        kpis={[
          { label: 'Total Pasien Terdaftar', value: `${patients.length}`, hint: 'Wajib soft-delete', tone: 'default' },
          { label: 'Kategori Reguler (UMUM)', value: `${umumCount}`, hint: `${umumPct}% pasien`, tone: 'teal' },
          { label: 'Kategori Eksekutif (VIP)', value: `${vipCount}`, hint: `${vipPct}% prioritas`, tone: 'amber' },
        ]}
      />

      <AdminFilterBar
        search={search}
        onSearchChange={(v) => {
          setSearch(v);
          setCurrentPage(1);
        }}
        searchPlaceholder="Cari No. RM, 16 digit NIK KTP, nama lengkap, atau No. HP..."
        filter1Value={catFilter}
        onFilter1Change={(v) => {
          setCatFilter(v as 'ALL' | 'UMUM' | 'VIP');
          setCurrentPage(1);
        }}
        filter1Options={[
          { value: 'ALL', label: 'Kategori: Semua' },
          { value: 'UMUM', label: 'Kategori: UMUM' },
          { value: 'VIP', label: 'Kategori: VIP' },
        ]}
        filter1Label="Filter Kategori"
        filter2Value={genderFilter}
        onFilter2Change={(v) => {
          setGenderFilter(v as 'ALL' | 'L' | 'P');
          setCurrentPage(1);
        }}
        filter2Options={[
          { value: 'ALL', label: 'Gender: Semua' },
          { value: 'L', label: 'Laki-laki (L)' },
          { value: 'P', label: 'Perempuan (P)' },
        ]}
        filter2Label="Filter Gender"
        addLabel="+ Tambah Pasien"
        onAdd={openAdd}
        onExportCsv={() =>
          downloadCsv(
            'master_pasien_rs_Prima.csv',
            ['No. RM', 'Nama Pasien', 'NIK', 'Kategori', 'Gender', 'Tgl Lahir', 'WhatsApp'],
            filtered.map((p) => [
              p.medicalRecordNo,
              p.fullName,
              p.nik,
              p.category,
              p.gender,
              p.birthDate,
              p.phone,
            ]),
          )
        }
      />

      <Card className="log-table-card">
        <div className="log-table-scroll">
          <table className="log-table">
            <thead>
              <tr>
                <th>NO. RM</th>
                <th>NAMA PASIEN &amp; NIK</th>
                <th>KATEGORI</th>
                <th>JK / TGL LAHIR</th>
                <th>NO. WHATSAPP</th>
                <th>AKSI</th>
              </tr>
            </thead>
            <tbody>
              {paginated.map((pat) => (
                <tr key={pat.id}>
                  <td>
                    <StatusBadge tone="slate" size="md">
                      {pat.medicalRecordNo}
                    </StatusBadge>
                  </td>
                  <td>
                    <div className="admin-cell-main">{pat.fullName}</div>
                    <div className="admin-cell-sub">NIK: {pat.nik}</div>
                  </td>
                  <td>
                    <StatusBadge tone={pat.category === 'VIP' ? 'amber' : 'teal'} size="sm">
                      {pat.category}
                    </StatusBadge>
                  </td>
                  <td>
                    {pat.gender} • {pat.birthDate}
                  </td>
                  <td className="td-strong">{pat.phone}</td>
                  <td>
                    <div className="admin-row-actions">
                      <Button type="button" variant="outline" size="sm" onClick={() => openEdit(pat)}>
                        Edit
                      </Button>
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        onClick={() => setDetailTarget(pat)}
                      >
                        Detail RM
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Pagination
        summaryText={
          filtered.length === 0
            ? 'Menampilkan 0 dari 0 pasien'
            : `Menampilkan ${startIdx + 1}–${Math.min(startIdx + PAGE_SIZE, filtered.length)} dari ${filtered.length} pasien • Kebijakan permanen (is_deleted=false)`
        }
        currentPage={safePage}
        totalPages={totalPages}
        onPageChange={setCurrentPage}
      />

      {detailTarget && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Detail Rekam Medis">
          <Card className="modal-card">
            <div className="modal-head">
              <h3>Detail RM {detailTarget.medicalRecordNo}</h3>
              <StatusBadge tone={detailTarget.category === 'VIP' ? 'amber' : 'teal'}>
                {detailTarget.category}
              </StatusBadge>
            </div>
            <div className="modal-detail-rows">
              <div>
                <span>Nama Lengkap</span>
                <strong>{detailTarget.fullName}</strong>
              </div>
              <div>
                <span>NIK (16 Digit)</span>
                <strong>{detailTarget.nik}</strong>
              </div>
              <div>
                <span>Jenis Kelamin / Tgl Lahir</span>
                <strong>
                  {detailTarget.gender === 'L' ? 'Laki-laki' : 'Perempuan'} • {detailTarget.birthDate}
                </strong>
              </div>
              <div>
                <span>WhatsApp</span>
                <strong>{detailTarget.phone}</strong>
              </div>
              <div>
                <span>Alamat Domisili</span>
                <strong>{detailTarget.address}</strong>
              </div>
            </div>
            <div className="modal-actions">
              <Button type="button" variant="primary" size="sm" onClick={() => setDetailTarget(null)}>
                Tutup
              </Button>
            </div>
          </Card>
        </div>
      )}

      {modalOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Form Master Pasien">
          <Card className="modal-card">
            <div className="modal-head">
              <h3>{editing ? 'Edit Data Pasien' : 'Tambah Pasien Baru'}</h3>
            </div>
            <form onSubmit={handleSave} className="admin-modal-form" noValidate>
              {formError && <AlertBanner tone="error">{formError}</AlertBanner>}
              <div className="bk-fields-2">
                <div className="dash-field">
                  <label htmlFor="pat-rm">No. Rekam Medis</label>
                  <input
                    id="pat-rm"
                    type="text"
                    value={form.medicalRecordNo}
                    onChange={(e) => setForm({ ...form, medicalRecordNo: e.target.value })}
                    className="dash-input"
                  />
                </div>
                <div className="dash-field">
                  <label htmlFor="pat-nik">NIK (16 Digit) *</label>
                  <input
                    id="pat-nik"
                    type="text"
                    inputMode="numeric"
                    maxLength={16}
                    value={form.nik}
                    onChange={(e) => {
                      setForm({ ...form, nik: sanitizeDigits(e.target.value, 16) });
                      if (formError) setFormError(null);
                    }}
                    placeholder="16 digit angka KTP"
                    className="dash-input"
                    required
                  />
                </div>
              </div>
              <div className="dash-field">
                <label htmlFor="pat-name">Nama Lengkap *</label>
                <input
                  id="pat-name"
                  type="text"
                  value={form.fullName}
                  onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                  className="dash-input"
                  required
                />
              </div>
              <div className="bk-fields-2">
                <div className="dash-field">
                  <label htmlFor="pat-cat">Kategori *</label>
                  <select
                    id="pat-cat"
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value as PatientCategoryType })}
                    className="dash-input"
                  >
                    <option value="UMUM">UMUM (Reguler)</option>
                    <option value="VIP">VIP (Eksekutif)</option>
                  </select>
                </div>
                <div className="dash-field">
                  <label htmlFor="pat-gender">Jenis Kelamin *</label>
                  <select
                    id="pat-gender"
                    value={form.gender}
                    onChange={(e) => setForm({ ...form, gender: e.target.value as 'L' | 'P' })}
                    className="dash-input"
                  >
                    <option value="L">Laki-laki (L)</option>
                    <option value="P">Perempuan (P)</option>
                  </select>
                </div>
              </div>
              <div className="bk-fields-2">
                <div className="dash-field">
                  <label htmlFor="pat-dob">Tanggal Lahir *</label>
                  <DatePicker
                    id="pat-dob"
                    value={form.birthDate}
                    onChange={(value) => setForm({ ...form, birthDate: value })}
                    className="dash-input"
                    required
                  />
                </div>
                <div className="dash-field">
                  <label htmlFor="pat-wa">No. WhatsApp (10–13 Digit) *</label>
                  <input
                    id="pat-wa"
                    type="tel"
                    inputMode="numeric"
                    maxLength={13}
                    value={form.phone}
                    onChange={(e) => {
                      setForm({ ...form, phone: sanitizeDigits(e.target.value, 13) });
                      if (formError) setFormError(null);
                    }}
                    placeholder="0812xxxxxxxx"
                    className="dash-input"
                    required
                  />
                </div>
              </div>
              <div className="dash-field">
                <label htmlFor="pat-addr">Alamat Domisili *</label>
                <textarea
                  id="pat-addr"
                  rows={2}
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  placeholder="Alamat domisili lengkap sesuai KTP"
                  className="dash-textarea"
                  required
                />
              </div>
              <div className="modal-actions">
                <Button type="button" variant="outline" size="sm" onClick={() => setModalOpen(false)}>
                  Batal
                </Button>
                <Button type="submit" variant="primary" size="sm">
                  Simpan Pasien
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
}

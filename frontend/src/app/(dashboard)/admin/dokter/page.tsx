'use client';

import React, { useCallback, useMemo, useState } from 'react';
import { Button, Card, Pagination, StatusBadge } from '@/components/ui';
import { usePageSearchListener } from '@/lib/usePageSearch';
import { AdminFilterBar, AdminKpiStrip } from '@/features/admin/components/AdminFilterToolbar';
import { downloadCsv, useAdminStore } from '@/features/admin/store/AdminContext';
import type { MasterDoctorRecord } from '@/features/admin/types/admin.types';

const PAGE_SIZE = 10;

export default function AdminDokterPage() {
  const { doctors, polyclinics, saveDoctor, toggleDoctorStatus } = useAdminStore();

  const [search, setSearch] = useState('');
  const [specFilter, setSpecFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [currentPage, setCurrentPage] = useState(1);

  usePageSearchListener(
    useCallback((q) => {
      setSearch(q);
      setCurrentPage(1);
    }, []),
  );

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<MasterDoctorRecord | null>(null);
  const [form, setForm] = useState({
    initials: '',
    fullName: '',
    polyclinicName: polyclinics[0]?.name || 'Poliklinik Penyakit Dalam',
    roomNumber: 'R.101',
    specialization: '',
    username: '',
    isActive: true,
  });

  const specs = useMemo(
    () => Array.from(new Set(doctors.map((d) => d.specialization))).sort(),
    [doctors],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return doctors.filter((d) => {
      if (specFilter !== 'ALL' && d.specialization !== specFilter) return false;
      if (statusFilter === 'ACTIVE' && !d.isActive) return false;
      if (statusFilter === 'INACTIVE' && d.isActive) return false;
      if (q) {
        const hay = `${d.initials} ${d.fullName} ${d.specialization} ${d.polyclinicName} ${d.username}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [doctors, search, specFilter, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const startIdx = (safePage - 1) * PAGE_SIZE;
  const paginated = filtered.slice(startIdx, startIdx + PAGE_SIZE);

  const activeCount = doctors.filter((d) => d.isActive).length;
  const inactiveCount = doctors.length - activeCount;

  const activePolyclinics = useMemo(() => polyclinics.filter((p) => p.isActive), [polyclinics]);

  function openAdd() {
    setEditing(null);
    setForm({
      initials: '',
      fullName: '',
      polyclinicName: activePolyclinics[0]?.name || '',
      roomNumber: activePolyclinics[0]?.roomNumber || 'R.101',
      specialization: '',
      username: '@dr.',
      isActive: true,
    });
    setModalOpen(true);
  }

  function openEdit(doc: MasterDoctorRecord) {
    setEditing(doc);
    setForm({
      initials: doc.initials,
      fullName: doc.fullName,
      polyclinicName: doc.polyclinicName,
      roomNumber: doc.roomNumber,
      specialization: doc.specialization,
      username: doc.username,
      isActive: doc.isActive,
    });
    setModalOpen(true);
  }

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!form.initials.trim() || !form.fullName.trim()) return;
    saveDoctor({
      id: editing?.id,
      initials: form.initials.trim().toUpperCase(),
      fullName: form.fullName.trim(),
      polyclinicName: form.polyclinicName,
      roomNumber: form.roomNumber.trim() || 'R.101',
      specialization: form.specialization.trim() || 'Dokter Spesialis',
      username: form.username.trim() || `@${form.initials.toLowerCase()}`,
      isActive: form.isActive,
    });
    setModalOpen(false);
  }

  return (
    <div className="admin-page">
      <AdminKpiStrip
        kpis={[
          { label: 'Total Dokter Spesialis', value: `${doctors.length} Dokter`, hint: 'Semua poli', tone: 'default' },
          { label: 'Status Praktik Aktif', value: `${activeCount} Aktif`, hint: 'Siap melayani', tone: 'teal' },
          { label: 'Nonaktif / Arsip Soft-Delete', value: `${inactiveCount} Dokter`, hint: 'is_active=false', tone: 'amber' },
        ]}
      />

      <AdminFilterBar
        search={search}
        onSearchChange={(v) => {
          setSearch(v);
          setCurrentPage(1);
        }}
        searchPlaceholder="Cari nama dokter, inisial (BS, SA, AD), atau spesialisasi..."
        filter1Value={specFilter}
        onFilter1Change={(v) => {
          setSpecFilter(v);
          setCurrentPage(1);
        }}
        filter1Options={[
          { value: 'ALL', label: 'Semua Spesialis' },
          ...specs.map((s) => ({ value: s, label: s })),
        ]}
        filter1Label="Filter Spesialis"
        filter2Value={statusFilter}
        onFilter2Change={(v) => {
          setStatusFilter(v as 'ALL' | 'ACTIVE' | 'INACTIVE');
          setCurrentPage(1);
        }}
        filter2Options={[
          { value: 'ALL', label: 'Status: Semua' },
          { value: 'ACTIVE', label: 'Status: Aktif' },
          { value: 'INACTIVE', label: 'Status: Nonaktif' },
        ]}
        filter2Label="Filter Status"
        addLabel="+ Tambah Dokter"
        onAdd={openAdd}
        onExportCsv={() =>
          downloadCsv(
            'master_dokter_rs_Prima.csv',
            ['Inisial', 'Nama Dokter', 'Poliklinik', 'Ruangan', 'Spesialisasi', 'Username', 'Status'],
            filtered.map((d) => [
              d.initials,
              d.fullName,
              d.polyclinicName,
              d.roomNumber,
              d.specialization,
              d.username,
              d.isActive ? 'Aktif' : 'Nonaktif',
            ]),
          )
        }
      />

      <Card className="log-table-card">
        <div className="log-table-scroll">
          <table className="log-table">
            <thead>
              <tr>
                <th>INISIAL</th>
                <th>NAMA &amp; GELAR DOKTER</th>
                <th>SPESIALISASI</th>
                <th>AKUN USER</th>
                <th>STATUS</th>
                <th>AKSI</th>
              </tr>
            </thead>
            <tbody>
              {paginated.map((doc) => (
                <tr key={doc.id}>
                  <td>
                    <StatusBadge tone={doc.isActive ? 'teal' : 'slate'} size="md">
                      {doc.initials}
                    </StatusBadge>
                  </td>
                  <td>
                    <div className="admin-cell-main">{doc.fullName}</div>
                    <div className="admin-cell-sub">
                      {doc.polyclinicName} • {doc.roomNumber}
                    </div>
                  </td>
                  <td>{doc.specialization}</td>
                  <td>
                    <span className="admin-username-link">{doc.username}</span>
                  </td>
                  <td>
                    <StatusBadge tone={doc.isActive ? 'teal' : 'amber'} size="sm">
                      {doc.isActive ? 'Aktif' : 'Nonaktif'}
                    </StatusBadge>
                  </td>
                  <td>
                    <div className="admin-row-actions">
                      <Button type="button" variant="outline" size="sm" onClick={() => openEdit(doc)}>
                        Edit
                      </Button>
                      <Button
                        type="button"
                        variant={doc.isActive ? 'danger' : 'primary'}
                        size="sm"
                        onClick={() => toggleDoctorStatus(doc.id)}
                      >
                        {doc.isActive ? 'Nonaktifkan' : 'Aktifkan'}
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
            ? 'Menampilkan 0 dari 0 dokter • Soft delete aktif (is_deleted=false)'
            : `Menampilkan ${startIdx + 1}–${Math.min(startIdx + PAGE_SIZE, filtered.length)} dari ${filtered.length} dokter • Soft delete aktif (is_deleted=false)`
        }
        currentPage={safePage}
        totalPages={totalPages}
        onPageChange={setCurrentPage}
      />

      {modalOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Form Master Dokter">
          <Card className="modal-card">
            <div className="modal-head">
              <h3>{editing ? 'Edit Data Dokter' : 'Tambah Dokter Baru'}</h3>
            </div>
            <form onSubmit={handleSave} className="admin-modal-form">
              <div className="bk-fields-2">
                <div className="dash-field">
                  <label htmlFor="doc-init">Inisial Dokter *</label>
                  <input
                    id="doc-init"
                    type="text"
                    maxLength={6}
                    value={form.initials}
                    onChange={(e) => setForm({ ...form, initials: e.target.value })}
                    placeholder="BS / AD / SA"
                    className="dash-input"
                    required
                  />
                </div>
                <div className="dash-field">
                  <label htmlFor="doc-user">Akun Username</label>
                  <input
                    id="doc-user"
                    type="text"
                    value={form.username}
                    onChange={(e) => setForm({ ...form, username: e.target.value })}
                    placeholder="@dr.budi"
                    className="dash-input"
                  />
                </div>
              </div>
              <div className="dash-field">
                <label htmlFor="doc-name">Nama &amp; Gelar Lengkap *</label>
                <input
                  id="doc-name"
                  type="text"
                  value={form.fullName}
                  onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                  placeholder="dr. Budi Santoso, Sp.PD"
                  className="dash-input"
                  required
                />
              </div>
              <div className="bk-fields-2">
                <div className="dash-field">
                  <label htmlFor="doc-poli">Poliklinik</label>
                  <select
                    id="doc-poli"
                    value={form.polyclinicName}
                    onChange={(e) => setForm({ ...form, polyclinicName: e.target.value })}
                    className="dash-input"
                  >
                    {activePolyclinics.length === 0 ? (
                      <option value="">Tidak ada poliklinik aktif</option>
                    ) : (
                      activePolyclinics.map((p) => (
                        <option key={p.id} value={p.name}>
                          {p.name}
                        </option>
                      ))
                    )}
                  </select>
                </div>
                <div className="dash-field">
                  <label htmlFor="doc-spec">Spesialisasi</label>
                  <input
                    id="doc-spec"
                    type="text"
                    value={form.specialization}
                    onChange={(e) => setForm({ ...form, specialization: e.target.value })}
                    placeholder="Penyakit Dalam"
                    className="dash-input"
                  />
                </div>
              </div>
              <div className="modal-actions">
                <Button type="button" variant="outline" size="sm" onClick={() => setModalOpen(false)}>
                  Batal
                </Button>
                <Button type="submit" variant="primary" size="sm">
                  Simpan Data
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
}

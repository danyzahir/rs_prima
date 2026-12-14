'use client';

import React, { useCallback, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button, Card, Pagination, StatusBadge } from '@/components/ui';
import { usePageSearchListener } from '@/lib/usePageSearch';
import { AdminFilterBar, AdminKpiStrip } from '@/features/admin/components/AdminFilterToolbar';
import { downloadCsv, useAdminStore } from '@/features/admin/store/AdminContext';
import type { MasterPolyclinicRecord } from '@/features/admin/types/admin.types';

const PAGE_SIZE = 10;

export default function AdminPoliklinikPage() {
  const router = useRouter();
  const { polyclinics, savePolyclinic, togglePolyclinicStatus } = useAdminStore();

  const [search, setSearch] = useState('');
  const [floorFilter, setFloorFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [currentPage, setCurrentPage] = useState(1);

  usePageSearchListener(
    useCallback((q) => {
      setSearch(q);
      setCurrentPage(1);
    }, []),
  );

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<MasterPolyclinicRecord | null>(null);
  const [form, setForm] = useState({
    code: '',
    name: '',
    description: '',
    roomNumber: '',
    floor: 'Lantai 1',
    doctorCount: 1,
    isActive: true,
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return polyclinics.filter((p) => {
      if (floorFilter !== 'ALL' && p.floor !== floorFilter) return false;
      if (statusFilter === 'ACTIVE' && !p.isActive) return false;
      if (statusFilter === 'INACTIVE' && p.isActive) return false;
      if (q) {
        const hay = `${p.code} ${p.name} ${p.roomNumber} ${p.description}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [polyclinics, search, floorFilter, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const startIdx = (safePage - 1) * PAGE_SIZE;
  const paginated = filtered.slice(startIdx, startIdx + PAGE_SIZE);

  const activeRooms = polyclinics.filter((p) => p.isActive).length;
  const totalDoctors = polyclinics.reduce((acc, p) => acc + p.doctorCount, 0);
  const floorOptions = [...new Set(['Lantai 1', 'Lantai 2', ...polyclinics.map((p) => p.floor).filter(Boolean)])]
    .sort((a, b) => a.localeCompare(b, 'id', { numeric: true }));

  function openAdd() {
    setEditing(null);
    setForm({
      code: 'POLI-',
      name: '',
      description: '',
      roomNumber: 'Ruang 106 (Lt.1)',
      floor: 'Lantai 1',
      doctorCount: 1,
      isActive: true,
    });
    setModalOpen(true);
  }

  function openEdit(poli: MasterPolyclinicRecord) {
    setEditing(poli);
    setForm({
      code: poli.code,
      name: poli.name,
      description: poli.description,
      roomNumber: poli.roomNumber,
      floor: poli.floor,
      doctorCount: poli.doctorCount,
      isActive: poli.isActive,
    });
    setModalOpen(true);
  }

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!form.code.trim() || !form.name.trim()) return;
    savePolyclinic({
      id: editing?.id,
      code: form.code.trim().toUpperCase(),
      name: form.name.trim(),
      description: form.description.trim() || 'Layanan poliklinik rawat jalan',
      roomNumber: form.roomNumber.trim() || 'Ruang 101 (Lt.1)',
      floor: form.floor,
      doctorCount: Number(form.doctorCount) || 1,
      isActive: form.isActive,
    });
    setModalOpen(false);
  }

  return (
    <div className="admin-page">
      <AdminKpiStrip
        kpis={[
          { label: 'Total Unit Poliklinik', value: `${polyclinics.length} Poli`, hint: 'Rawat jalan', tone: 'default' },
          { label: 'Ruang Periksa Aktif', value: `${activeRooms} Ruang`, hint: 'Lantai 1 & 2', tone: 'teal' },
          { label: 'Dokter Terhubung', value: `${totalDoctors} Dokter`, hint: 'Jadwal aktif', tone: 'teal' },
        ]}
      />

      <AdminFilterBar
        search={search}
        onSearchChange={(v) => {
          setSearch(v);
          setCurrentPage(1);
        }}
        searchPlaceholder="Cari kode poli (POLI-INT), nama poliklinik, atau nomor ruang..."
        filter1Value={floorFilter}
        onFilter1Change={(v) => {
          setFloorFilter(v);
          setCurrentPage(1);
        }}
        filter1Options={[
          { value: 'ALL', label: 'Semua Lantai' },
          ...floorOptions.map((floor) => ({ value: floor, label: floor })),
        ]}
        filter1Label="Filter Lantai"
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
        addLabel="+ Tambah Poliklinik"
        onAdd={openAdd}
        onExportCsv={() =>
          downloadCsv(
            'master_poliklinik_rs_Prima.csv',
            ['Kode Poli', 'Nama Poliklinik', 'Deskripsi', 'Ruangan', 'Dokter', 'Status'],
            filtered.map((p) => [
              p.code,
              p.name,
              p.description,
              p.roomNumber,
              p.doctorCount,
              p.isActive ? 'Aktif' : 'Nonaktif',
            ]),
          )
        }
      />

      <Card className="log-table-card">
        <div className="log-table-scroll">
          <table className="log-table">
            <thead>
              <tr>
                <th>KODE POLI</th>
                <th>NAMA POLIKLINIK</th>
                <th>RUANGAN</th>
                <th>DOKTER</th>
                <th>STATUS</th>
                <th>AKSI</th>
              </tr>
            </thead>
            <tbody>
              {paginated.map((poli) => (
                <tr key={poli.id}>
                  <td>
                    <StatusBadge tone={poli.isActive ? 'teal' : 'slate'} size="md">
                      {poli.code}
                    </StatusBadge>
                  </td>
                  <td>
                    <div className="admin-cell-main">{poli.name}</div>
                    <div className="admin-cell-sub">{poli.description}</div>
                  </td>
                  <td className="td-strong">{poli.roomNumber}</td>
                  <td>{poli.doctorCount} Dokter</td>
                  <td>
                    <StatusBadge tone={poli.isActive ? 'teal' : 'amber'} size="sm">
                      {poli.isActive ? 'Aktif' : 'Nonaktif'}
                    </StatusBadge>
                  </td>
                  <td>
                    <div className="admin-row-actions">
                      <Button type="button" variant="outline" size="sm" onClick={() => openEdit(poli)}>
                        Edit
                      </Button>
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        onClick={() => router.push('/admin/jadwal')}
                      >
                        Lihat Jadwal
                      </Button>
                      <Button
                        type="button"
                        variant={poli.isActive ? 'danger' : 'outline'}
                        size="sm"
                        onClick={() => togglePolyclinicStatus(poli.id)}
                      >
                        {poli.isActive ? 'Nonaktifkan' : 'Aktifkan'}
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
            ? 'Menampilkan 0 dari 0 poliklinik'
            : `Menampilkan ${startIdx + 1}–${Math.min(startIdx + PAGE_SIZE, filtered.length)} dari ${filtered.length} poliklinik • Referensi relasi schedules.polyclinic_id`
        }
        currentPage={safePage}
        totalPages={totalPages}
        onPageChange={setCurrentPage}
      />

      {modalOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Form Master Poliklinik">
          <Card className="modal-card">
            <div className="modal-head">
              <h3>{editing ? 'Edit Poliklinik' : 'Tambah Poliklinik Baru'}</h3>
            </div>
            <form onSubmit={handleSave} className="admin-modal-form">
              <div className="bk-fields-2">
                <div className="dash-field">
                  <label htmlFor="poli-code">Kode Poli *</label>
                  <input
                    id="poli-code"
                    type="text"
                    value={form.code}
                    onChange={(e) => setForm({ ...form, code: e.target.value })}
                    placeholder="POLI-INT"
                    className="dash-input"
                    required
                  />
                </div>
                <div className="dash-field">
                  <label htmlFor="poli-room">Nomor Ruangan *</label>
                  <input
                    id="poli-room"
                    type="text"
                    value={form.roomNumber}
                    onChange={(e) => setForm({ ...form, roomNumber: e.target.value })}
                    placeholder="Ruang 101 (Lt.1)"
                    className="dash-input"
                    required
                  />
                </div>
              </div>
              <div className="dash-field">
                <label htmlFor="poli-floor">Lantai *</label>
                <input
                  id="poli-floor"
                  type="text"
                  list="poli-floor-options"
                  value={form.floor}
                  onChange={(e) => setForm({ ...form, floor: e.target.value })}
                  placeholder="Lantai 1"
                  maxLength={50}
                  className="dash-input"
                  required
                />
                <datalist id="poli-floor-options">
                  {floorOptions.map((floor) => <option key={floor} value={floor} />)}
                </datalist>
              </div>
              <div className="dash-field">
                <label htmlFor="poli-name">Nama Poliklinik *</label>
                <input
                  id="poli-name"
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Poliklinik Penyakit Dalam"
                  className="dash-input"
                  required
                />
              </div>
              <div className="dash-field">
                <label htmlFor="poli-desc">Deskripsi Layanan</label>
                <input
                  id="poli-desc"
                  type="text"
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Spesialis penyakit dalam & metabolik"
                  className="dash-input"
                />
              </div>
              <div className="modal-actions">
                <Button type="button" variant="outline" size="sm" onClick={() => setModalOpen(false)}>
                  Batal
                </Button>
                <Button type="submit" variant="primary" size="sm">
                  Simpan Poliklinik
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
}

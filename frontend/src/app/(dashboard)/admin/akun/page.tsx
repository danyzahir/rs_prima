'use client';

import React, { useCallback, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertBanner, Button, Card, Pagination, PasswordField, StatusBadge } from '@/components/ui';
import { usePageSearchListener } from '@/lib/usePageSearch';
import { AdminFilterBar, AdminKpiStrip } from '@/features/admin/components/AdminFilterToolbar';
import { downloadCsv, useAdminStore } from '@/features/admin/store/AdminContext';
import type { MasterUserAccountRecord } from '@/features/admin/types/admin.types';
import type { CounterNumber, UserRole } from '@/features/auth/types/auth.types';

const PAGE_SIZE = 10;
const COUNTERS = ['Loket 1', 'Loket 2'] as const;

export default function AdminAkunPage() {
  const router = useRouter();
  const { users, polyclinics, saveUser, toggleUserStatus } = useAdminStore();

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'ALL' | UserRole>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [currentPage, setCurrentPage] = useState(1);

  usePageSearchListener(
    useCallback((q) => {
      setSearch(q);
      setCurrentPage(1);
    }, []),
  );

  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [editing, setEditing] = useState<MasterUserAccountRecord | null>(null);
  const [form, setForm] = useState({
    username: '',
    email: '',
    password: '',
    fullName: '',
    subtitle: '',
    role: 'PERAWAT' as UserRole,
    polyclinicId: polyclinics[0]?.id || 1,
    counterNumber: '' as CounterNumber | '',
    isActive: true,
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== 'ALL' && u.role !== roleFilter) return false;
      if (statusFilter === 'ACTIVE' && !u.isActive) return false;
      if (statusFilter === 'INACTIVE' && u.isActive) return false;
      if (q) {
        const hay = `${u.username} ${u.fullName} ${u.role} ${u.subtitle} ${u.polyclinicName || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [users, search, roleFilter, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const startIdx = (safePage - 1) * PAGE_SIZE;
  const paginated = filtered.slice(startIdx, startIdx + PAGE_SIZE);

  const staffCount = users.filter((u) => u.role !== 'USER').length;
  const nurseCount = users.filter((u) => u.role === 'PERAWAT').length;
  const assignedStaff = users.filter((u) => u.isActive && u.role === 'PETUGAS_LOKET' && u.counterNumber);
  const occupiedCounters = new Set(assignedStaff.filter((u) => u.id !== editing?.id).map((u) => u.counterNumber));
  const freeCounter = COUNTERS.find((counter) => !assignedStaff.some((u) => u.counterNumber === counter)) ?? '';
  const selectedCounter = form.isActive && form.counterNumber && occupiedCounters.has(form.counterNumber) ? '' : form.counterNumber;

  function openAdd() {
    setEditing(null);
    setFormError(null);
    setForm({
      username: '@perawat.',
      email: '',
      password: '',
      fullName: '',
      subtitle: '',
      role: 'PERAWAT',
      polyclinicId: polyclinics[0]?.id || 1,
      counterNumber: freeCounter,
      isActive: true,
    });
    setModalOpen(true);
  }

  function openEdit(u: MasterUserAccountRecord) {
    setEditing(u);
    setFormError(null);
    setForm({
      username: u.username,
      email: u.email,
      password: '',
      fullName: u.fullName,
      subtitle: u.subtitle,
      role: u.role,
      polyclinicId: u.polyclinicId || polyclinics[0]?.id || 1,
      counterNumber: u.counterNumber ?? freeCounter,
      isActive: u.isActive,
    });
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    setFormError(null);
    if (!form.username.trim() || !form.fullName.trim()) {
      setFormError('Username dan Nama Lengkap wajib diisi.');
      return;
    }
    if (!editing && form.password.length < 8) {
      setFormError('Kata sandi wajib diisi minimal 8 karakter untuk akun baru.');
      return;
    }
    if (editing && form.password.length > 0 && form.password.length < 8) {
      setFormError('Kata sandi baru minimal 8 karakter.');
      return;
    }
    if (form.role === 'PETUGAS_LOKET' && !selectedCounter) {
      setFormError('Pilih loket yang masih tersedia.');
      return;
    }
    const assignedPoli = polyclinics.find((p) => p.id === form.polyclinicId);
    const computedSubtitle =
      form.role === 'PERAWAT' && assignedPoli
        ? `Akses Poli: ${assignedPoli.name} (${assignedPoli.roomNumber.split(' ')[0]} ${assignedPoli.roomNumber.split(' ')[1] || ''})`.trim()
        : form.subtitle.trim() ||
          (form.role === 'ADMIN'
            ? '1:1 admins • MASTER_DATA_ONLY'
            : form.role === 'PETUGAS_LOKET'
              ? form.counterNumber
              : form.role === 'DOKTER'
                ? 'Terhubung 1:1 doctors'
                : 'Akun Pasien Mobile');

    setSaving(true);
    const saved = await saveUser({
      id: editing?.id,
      username: form.username.trim().startsWith('@')
        ? form.username.trim()
        : `@${form.username.trim()}`,
      email: form.email.trim() || `${form.username.replace('@', '')}@rsprima.id`,
      ...(form.password ? { password: form.password } : {}),
      fullName: form.fullName.trim(),
      subtitle: computedSubtitle,
      role: form.role,
      polyclinicId: form.role === 'PERAWAT' ? assignedPoli?.id : undefined,
      polyclinicName: form.role === 'PERAWAT' ? assignedPoli?.name : undefined,
      counterNumber: form.role === 'PETUGAS_LOKET' && selectedCounter ? selectedCounter : undefined,
      isActive: form.isActive,
      lastLoginLabel: editing?.lastLoginLabel || 'Baru dibuat',
    });
    setSaving(false);
    if (saved) setModalOpen(false);
  }

  function getRoleBadgeTone(role: UserRole): 'teal' | 'blue' | 'slate' | 'amber' {
    switch (role) {
      case 'PETUGAS_LOKET':
        return 'blue';
      case 'PERAWAT':
        return 'amber';
      case 'DOKTER':
        return 'teal';
      default:
        return 'slate';
    }
  }

  return (
    <div className="admin-page">
      <AdminKpiStrip
        kpis={[
          { label: 'Total Akun Sistem', value: `${users.length} Akun`, hint: 'Multi-peran', tone: 'default' },
          { label: 'Staf, Perawat & Dokter RS', value: `${staffCount} Akun`, hint: 'Staf internal RS', tone: 'teal' },
          { label: 'Akun Perawat (Per Poli)', value: `${nurseCount} Akun`, hint: 'Akses khusus polyclinic_id', tone: 'blue' },
        ]}
      />

      <AdminFilterBar
        search={search}
        onSearchChange={(v) => {
          setSearch(v);
          setCurrentPage(1);
        }}
        searchPlaceholder="Cari username, nama lengkap, poliklinik, atau peran (PERAWAT, PETUGAS_LOKET, DOKTER)..."
        filter1Value={roleFilter}
        onFilter1Change={(v) => {
          setRoleFilter(v as 'ALL' | UserRole);
          setCurrentPage(1);
        }}
        filter1Options={[
          { value: 'ALL', label: 'Semua Role' },
          { value: 'PETUGAS_LOKET', label: 'PETUGAS_LOKET' },
          { value: 'PERAWAT', label: 'PERAWAT (Per Poli)' },
          { value: 'DOKTER', label: 'DOKTER' },
          { value: 'ADMIN', label: 'ADMIN' },
          { value: 'USER', label: 'USER' },
        ]}
        filter1Label="Filter Role"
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
        addLabel="+ Tambah Akun"
        onAdd={openAdd}
        onExportCsv={() =>
          downloadCsv(
            'master_akun_pengguna_rs_Prima.csv',
            ['Username', 'Nama Lengkap', 'Role', 'Penugasan', 'Status', 'Login Terakhir'],
            filtered.map((u) => [
              u.username,
              u.fullName,
              u.role,
              u.counterNumber || u.polyclinicName || '-',
              u.isActive ? 'Aktif' : 'Nonaktif',
              u.lastLoginLabel,
            ]),
          )
        }
      />

      <Card className="log-table-card">
        <div className="log-table-scroll">
          <table className="log-table">
            <thead>
              <tr>
                <th>USERNAME</th>
                <th>NAMA LENGKAP &amp; CAKUPAN</th>
                <th>ROLE / PERAN</th>
                <th>STATUS</th>
                <th>LOGIN TERAKHIR</th>
                <th>AKSI</th>
              </tr>
            </thead>
            <tbody>
              {paginated.map((u) => (
                <tr key={u.id}>
                  <td>
                    <span className="admin-username-link">{u.username}</span>
                  </td>
                  <td>
                    <div className="admin-cell-main">{u.fullName}</div>
                    <div className="admin-cell-sub">{u.subtitle}</div>
                  </td>
                  <td>
                    <StatusBadge tone={getRoleBadgeTone(u.role)} size="sm">
                      {u.role}
                    </StatusBadge>
                  </td>
                  <td>
                    <StatusBadge tone={u.isActive ? 'teal' : 'amber'} size="sm">
                      {u.isActive ? 'Aktif' : 'Nonaktif'}
                    </StatusBadge>
                  </td>
                  <td>{u.lastLoginLabel}</td>
                  <td>
                    <div className="admin-row-actions">
                      <Button type="button" variant="outline" size="sm" onClick={() => openEdit(u)}>
                        Edit
                      </Button>
                      {u.role === 'DOKTER' ? (
                        <Button
                          type="button"
                          variant="primary"
                          size="sm"
                          onClick={() => router.push('/admin/dokter')}
                        >
                          Lihat Dokter
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          variant={u.isActive ? 'danger' : 'primary'}
                          size="sm"
                          onClick={() => toggleUserStatus(u.id)}
                        >
                          {u.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                        </Button>
                      )}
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
            ? 'Menampilkan 0 dari 0 akun pengguna'
            : `Menampilkan ${startIdx + 1}–${Math.min(startIdx + PAGE_SIZE, filtered.length)} dari ${filtered.length} akun pengguna • Role PERAWAT terkunci per polyclinic_id`
        }
        currentPage={safePage}
        totalPages={totalPages}
        onPageChange={setCurrentPage}
      />

      {modalOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Form Master Akun">
          <Card className="modal-card">
            <div className="modal-head">
              <h3>{editing ? 'Edit Akun Pengguna' : 'Tambah Akun Pengguna Baru'}</h3>
            </div>
            <form onSubmit={handleSave} className="admin-modal-form" noValidate>
              {formError && <AlertBanner tone="error">{formError}</AlertBanner>}
              <div className="bk-fields-2">
                <div className="dash-field">
                  <label htmlFor="usr-uname">Username *</label>
                  <input
                    id="usr-uname"
                    type="text"
                    value={form.username}
                    onChange={(e) => setForm({ ...form, username: e.target.value })}
                    placeholder="@perawat.dalam"
                    className="dash-input"
                    required
                  />
                </div>
                <div className="dash-field">
                  <label htmlFor="usr-role">Role / Peran *</label>
                  <select
                    id="usr-role"
                    value={form.role}
                    onChange={(e) => setForm({ ...form, role: e.target.value as UserRole })}
                    className="dash-input"
                  >
                    <option value="PETUGAS_LOKET">PETUGAS_LOKET (Booking &amp; Check-In)</option>
                    <option value="PERAWAT">PERAWAT (Antrean &amp; Speaker per Poli)</option>
                    <option value="DOKTER">DOKTER</option>
                    <option value="ADMIN">ADMIN (Master Data Only)</option>
                    <option value="USER">USER (Pasien Mobile)</option>
                  </select>
                </div>
              </div>

              {form.role === 'PERAWAT' && (
                <div className="dash-field">
                  <label htmlFor="usr-poli">Poliklinik Penugasan Perawat (nurses.polyclinic_id) *</label>
                  <select
                    id="usr-poli"
                    value={form.polyclinicId}
                    onChange={(e) => setForm({ ...form, polyclinicId: Number(e.target.value) })}
                    className="dash-input is-highlight"
                  >
                    {polyclinics.filter((p) => p.isActive).length === 0 ? (
                      <option value={0}>Tidak ada poliklinik aktif</option>
                    ) : (
                      polyclinics
                        .filter((p) => p.isActive)
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({p.roomNumber})
                          </option>
                        ))
                    )}
                  </select>
                </div>
              )}

              {form.role === 'PETUGAS_LOKET' && (
                <div className="dash-field">
                  <label htmlFor="usr-counter">Loket Penugasan</label>
                  <select id="usr-counter" value={selectedCounter} required
                    onChange={(e) => setForm({ ...form, counterNumber: e.target.value as CounterNumber | '' })}
                    className="dash-input is-highlight">
                    <option value="" disabled>{form.isActive && occupiedCounters.size === COUNTERS.length ? 'Kedua loket sudah terisi' : 'Pilih loket'}</option>
                    {COUNTERS.map((counter) => {
                      const occupied = form.isActive && occupiedCounters.has(counter);
                      return <option key={counter} value={counter} disabled={occupied}>{counter}{occupied && ' (sudah dipakai)'}</option>;
                    })}
                  </select>
                </div>
              )}

              <div className="dash-field">
                <label htmlFor="usr-name">Nama Lengkap *</label>
                <input
                  id="usr-name"
                  type="text"
                  value={form.fullName}
                  onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                  placeholder="Ns. Rina Kartika, S.Kep"
                  className="dash-input"
                  required
                />
              </div>

              <div className="dash-field">
                <label htmlFor="usr-email">Email</label>
                <input
                  id="usr-email"
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder="perawat.dalam@rsprima.id"
                  className="dash-input"
                />
              </div>

              <PasswordField
                id="usr-password"
                name="password"
                label={editing ? 'Kata Sandi Baru (Opsional)' : 'Kata Sandi *'}
                autoComplete="new-password"
                value={form.password}
                onChange={(e) => {
                  setForm({ ...form, password: e.target.value });
                  if (formError) setFormError(null);
                }}
                placeholder={editing ? 'Kosongkan jika tidak mengubah sandi' : 'Minimal 8 karakter'}
                hint={
                  editing
                    ? 'Isi min. 8 karakter hanya jika ingin mengganti kata sandi pengguna ini.'
                    : 'Gunakan minimal 8 karakter.'
                }
              />

              <div className="modal-actions">
                <Button type="button" variant="outline" size="sm" disabled={saving} onClick={() => setModalOpen(false)}>
                  Batal
                </Button>
                <Button type="submit" variant="primary" size="sm" disabled={saving || (form.role === 'PETUGAS_LOKET' && !selectedCounter)}>
                  {saving ? 'Menyimpan…' : 'Simpan Akun'}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
}

'use client';

import React, { useCallback, useMemo, useState } from 'react';
import { Button, Card, Pagination, StatusBadge } from '@/components/ui';
import { usePageSearchListener } from '@/lib/usePageSearch';
import { AdminFilterBar, AdminKpiStrip } from '@/features/admin/components/AdminFilterToolbar';
import { downloadCsv, useAdminStore } from '@/features/admin/store/AdminContext';
import type { MasterScheduleRecord } from '@/features/admin/types/admin.types';
import type { SessionName } from '@/features/queue/types/queue.types';
import { addDaysToInputDate, toDisplayDate, toInputDate, todayInJakarta } from '@/features/queue/utils/patientValidation';

const PAGE_SIZE = 10;
const PRACTICE_HOURS: Record<SessionName, string> = {
  PAGI: '08:00 - 12:00',
  SIANG: '13:00 - 16:00',
  SORE: '16:30 - 20:00',
};

export default function AdminJadwalPage() {
  const { schedules, polyclinics, doctors, saveSchedule, toggleScheduleStatus, releaseVipQuota } =
    useAdminStore();

  const [search, setSearch] = useState('');
  const [poliFilter, setPoliFilter] = useState('ALL');
  const [sessionFilter, setSessionFilter] = useState('ALL');
  const [currentPage, setCurrentPage] = useState(1);

  usePageSearchListener(
    useCallback((q) => {
      setSearch(q);
      setCurrentPage(1);
    }, []),
  );

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<MasterScheduleRecord | null>(null);
  const [endDate, setEndDate] = useState('');
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    doctorInitials: 'BS',
    doctorName: 'dr. Budi Santoso',
    specialization: 'Penyakit Dalam',
    polyclinicName: 'Penyakit Dalam',
    roomShort: 'R.101',
    practiceDate: todayInJakarta(),
    sessionName: 'PAGI' as SessionName,
    timeRange: PRACTICE_HOURS.PAGI,
    umumTotal: '25',
    vipTotal: '10',
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return schedules.filter((s) => {
      if (poliFilter !== 'ALL' && s.polyclinicName !== poliFilter) return false;
      if (sessionFilter !== 'ALL' && s.sessionName !== sessionFilter) return false;
      if (q) {
        const hay = `${s.doctorInitials} ${s.doctorName} ${s.polyclinicName} ${s.sessionName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [schedules, search, poliFilter, sessionFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const startIdx = (safePage - 1) * PAGE_SIZE;
  const paginated = filtered.slice(startIdx, startIdx + PAGE_SIZE);

  const totalUmum = schedules.reduce((acc, s) => acc + s.umumTotal, 0);
  const remUmum = schedules.reduce((acc, s) => acc + Math.max(0, s.umumTotal - s.umumBooked), 0);
  const totalVip = schedules.reduce((acc, s) => acc + s.vipTotal, 0);
  const remVip = schedules.reduce((acc, s) => acc + Math.max(0, s.vipTotal - s.vipBooked), 0);
  const today = todayInJakarta();
  const todayCount = schedules.filter((s) => s.isActive && toInputDate(s.practiceDate) === today).length;

  const poliOptions = useMemo(
    () => Array.from(new Set(schedules.map((s) => s.polyclinicName))),
    [schedules],
  );

  const activeDoctors = useMemo(() => {
    const activePolis = new Set(polyclinics.filter((p) => p.isActive).map((p) => p.name));
    return doctors.filter((d) => d.isActive && (!d.polyclinicName || activePolis.has(d.polyclinicName)));
  }, [doctors, polyclinics]);

  function openAdd() {
    setEditing(null);
    setEndDate('');
    const firstDoc = activeDoctors[0];
    setForm({
      doctorInitials: firstDoc?.initials || '',
      doctorName: firstDoc?.fullName || '',
      specialization: firstDoc?.specialization || '',
      polyclinicName: firstDoc?.polyclinicName || polyclinics.find((p) => p.isActive)?.name || '',
      roomShort: firstDoc?.roomNumber || '',
      practiceDate: todayInJakarta(),
      sessionName: 'PAGI',
      timeRange: PRACTICE_HOURS.PAGI,
      umumTotal: '25',
      vipTotal: '10',
    });
    setModalOpen(true);
  }

  function openEdit(sch: MasterScheduleRecord) {
    setEditing(sch);
    setForm({
      doctorInitials: sch.doctorInitials,
      doctorName: sch.doctorName,
      specialization: sch.specialization,
      polyclinicName: sch.polyclinicName,
      roomShort: sch.roomShort,
      practiceDate: toInputDate(sch.practiceDate),
      sessionName: sch.sessionName,
      timeRange: sch.timeRange,
      umumTotal: String(sch.umumTotal),
      vipTotal: String(sch.vipTotal),
    });
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (saving || !form.doctorInitials || !form.practiceDate || form.umumTotal === '' || form.vipTotal === '') return;
    setSaving(true);
    const saved = await saveSchedule({
      id: editing?.id,
      doctorInitials: form.doctorInitials,
      doctorName: form.doctorName,
      specialization: form.specialization,
      polyclinicName: form.polyclinicName,
      roomShort: form.roomShort,
      practiceDate: form.practiceDate,
      sessionName: form.sessionName,
      timeRange: form.timeRange,
      umumBooked: editing?.umumBooked || 0,
      umumTotal: Number(form.umumTotal),
      vipBooked: editing?.vipBooked || 0,
      vipTotal: Number(form.vipTotal),
      isActive: editing ? editing.isActive : true,
    }, editing ? undefined : endDate);
    setSaving(false);
    if (saved) setModalOpen(false);
  }

  return (
    <div className="admin-page">
      <AdminKpiStrip
        kpis={[
          { label: 'Sesi Praktik Hari Ini', value: `${todayCount} Sesi`, hint: toDisplayDate(today), tone: 'default' },
          { label: 'Total Kuota UMUM', value: `${totalUmum} Slot`, hint: `Sisa ${remUmum} slot`, tone: 'teal' },
          { label: 'Total Kuota VIP', value: `${totalVip} Slot`, hint: `Sisa ${remVip} slot`, tone: 'amber' },
        ]}
      />

      <AdminFilterBar
        search={search}
        onSearchChange={(v) => {
          setSearch(v);
          setCurrentPage(1);
        }}
        searchPlaceholder="Cari nama dokter, poliklinik, atau sesi praktik..."
        filter1Value={poliFilter}
        onFilter1Change={(v) => {
          setPoliFilter(v);
          setCurrentPage(1);
        }}
        filter1Options={[
          { value: 'ALL', label: 'Semua Poliklinik' },
          ...poliOptions.map((p) => ({ value: p, label: p })),
        ]}
        filter1Label="Filter Poliklinik"
        filter2Value={sessionFilter}
        onFilter2Change={(v) => {
          setSessionFilter(v);
          setCurrentPage(1);
        }}
        filter2Options={[
          { value: 'ALL', label: 'Semua Sesi' },
          { value: 'PAGI', label: 'PAGI' },
          { value: 'SIANG', label: 'SIANG' },
          { value: 'SORE', label: 'SORE' },
        ]}
        filter2Label="Filter Sesi"
        addLabel="+ Tambah Jadwal"
        onAdd={openAdd}
        onExportCsv={() =>
          downloadCsv(
            'master_jadwal_kuota_rs_Prima.csv',
            ['Dokter', 'Poliklinik', 'Sesi', 'Jam', 'Kuota UMUM', 'Kuota VIP', 'Status'],
            filtered.map((s) => [
              `${s.doctorInitials} • ${s.doctorName}`,
              `${s.polyclinicName} (${s.roomShort})`,
              s.sessionName,
              s.timeRange,
              `${s.umumBooked}/${s.umumTotal}`,
              `${s.vipBooked}/${s.vipTotal}`,
              s.isActive ? 'Aktif' : 'Nonaktif',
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
                <th>DOKTER &amp; SPESIALISASI</th>
                <th>POLIKLINIK &amp; RUANG</th>
                <th>TANGGAL &amp; SESI</th>
                <th>KUOTA UMUM / VIP</th>
                <th>STATUS</th>
                <th>AKSI</th>
              </tr>
            </thead>
            <tbody>
              {paginated.map((sch) => {
                const umumRem = Math.max(0, sch.umumTotal - sch.umumBooked);
                const vipRem = Math.max(0, sch.vipTotal - sch.vipBooked);
                return (
                  <tr key={sch.id}>
                    <td>
                      <StatusBadge tone={sch.isActive ? 'teal' : 'slate'} size="md">
                        {sch.doctorInitials}
                      </StatusBadge>
                    </td>
                    <td>
                      <div className="admin-cell-main">{sch.doctorName}</div>
                      <div className="admin-cell-sub">{sch.specialization}</div>
                    </td>
                    <td>
                      <div className="admin-cell-main">{sch.polyclinicName}</div>
                      <div className="admin-cell-sub">{sch.roomShort}</div>
                    </td>
                    <td>
                      <div className="admin-cell-main">
                        Sesi {sch.sessionName} ({sch.timeRange})
                      </div>
                      <div className="admin-cell-sub">{sch.practiceDate}</div>
                    </td>
                    <td>
                      <div className="flex flex-wrap gap-1.5">
                        <StatusBadge tone={umumRem === 0 ? 'red' : 'teal'} size="sm">
                          UMUM: {sch.umumBooked}/{sch.umumTotal}
                        </StatusBadge>
                        <StatusBadge tone={vipRem === 0 ? 'red' : 'amber'} size="sm">
                          VIP: {sch.vipBooked}/{sch.vipTotal}
                        </StatusBadge>
                      </div>
                    </td>
                    <td>
                      <StatusBadge tone={sch.isActive ? 'teal' : 'amber'} size="sm">
                        {sch.isActive ? 'Aktif' : 'Nonaktif'}
                      </StatusBadge>
                    </td>
                    <td>
                      <div className="admin-row-actions">
                        <Button type="button" variant="outline" size="sm" onClick={() => openEdit(sch)}>
                          Edit
                        </Button>
                        {vipRem > 0 && sch.isActive && (
                          <Button
                            type="button"
                            variant="primary"
                            size="sm"
                            onClick={() => releaseVipQuota(sch.id)}
                          >
                            Rilis VIP → UMUM
                          </Button>
                        )}
                        <Button
                          type="button"
                          variant={sch.isActive ? 'danger' : 'outline'}
                          size="sm"
                          onClick={() => toggleScheduleStatus(sch.id)}
                        >
                          {sch.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {paginated.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-7 text-center text-slate-400">
                    Tidak ada jadwal dokter yang sesuai dengan filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <Pagination
        summaryText={
          filtered.length === 0
            ? 'Menampilkan 0 dari 0 sesi jadwal'
            : `Menampilkan ${startIdx + 1}–${Math.min(startIdx + PAGE_SIZE, filtered.length)} dari ${filtered.length} sesi jadwal • Kuota UMUM & VIP terpisah`
        }
        currentPage={safePage}
        totalPages={totalPages}
        onPageChange={setCurrentPage}
      />

      {modalOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Form Jadwal & Kuota">
          <Card className="modal-card">
            <div className="modal-head">
              <h3>{editing ? 'Edit Jadwal & Kuota' : 'Tambah Jadwal Praktik'}</h3>
            </div>
            <form onSubmit={handleSave} className="admin-modal-form">
              <div className="dash-field">
                <label htmlFor="sch-doc">Dokter Praktik</label>
                <select
                  id="sch-doc"
                  value={form.doctorInitials}
                  onChange={(e) => {
                    const doc = doctors.find((d) => d.initials === e.target.value);
                    if (doc) {
                      setForm({
                        ...form,
                        doctorInitials: doc.initials,
                        doctorName: doc.fullName,
                        specialization: doc.specialization,
                        polyclinicName: doc.polyclinicName,
                        roomShort: doc.roomNumber,
                      });
                    }
                  }}
                  className="dash-input"
                >
                  {activeDoctors.length === 0 ? (
                    <option value="">Tidak ada dokter &amp; poliklinik aktif</option>
                  ) : (
                    activeDoctors.map((d) => (
                      <option key={d.id} value={d.initials}>
                        {d.initials} • {d.fullName}
                      </option>
                    ))
                  )}
                </select>
              </div>
              <div className="bk-fields-2">
                <div className="dash-field">
                  <label htmlFor="sch-ses">Sesi Praktik</label>
                  <select
                    id="sch-ses"
                    value={form.sessionName}
                    onChange={(e) => {
                      const sessionName = e.target.value as SessionName;
                      setForm({ ...form, sessionName, timeRange: PRACTICE_HOURS[sessionName] });
                    }}
                    className="dash-input"
                  >
                    <option value="PAGI">PAGI (08:00–12:00)</option>
                    <option value="SIANG">SIANG (13:00–16:00)</option>
                    <option value="SORE">SORE (16:30–20:00)</option>
                  </select>
                </div>
                <div className="dash-field">
                  <label htmlFor="sch-date">{editing ? 'Tanggal Praktik' : 'Tanggal Mulai'}</label>
                  <input
                    id="sch-date"
                    type="date"
                    value={form.practiceDate}
                    onChange={(e) => {
                      const practiceDate = e.target.value;
                      setForm({ ...form, practiceDate });
                      if (!practiceDate || endDate < practiceDate || endDate > addDaysToInputDate(practiceDate, 6)) setEndDate('');
                    }}
                    required
                    className="dash-input"
                  />
                </div>
              </div>
              {!editing && (
                <div className="dash-field">
                  <label htmlFor="sch-end">Tanggal Akhir (opsional)</label>
                  <input
                    id="sch-end"
                    type="date"
                    min={form.practiceDate}
                    max={form.practiceDate ? addDaysToInputDate(form.practiceDate, 6) : undefined}
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    aria-describedby="sch-end-hint"
                    disabled={!form.practiceDate}
                    className="dash-input"
                  />
                  <small id="sch-end-hint">Isi untuk membuat jadwal dengan sesi dan kuota yang sama setiap hari selama maksimal 7 hari.</small>
                </div>
              )}
              <div className="bk-fields-2">
                <div className="dash-field">
                  <label htmlFor="sch-umum">Total Kuota UMUM</label>
                  <input
                    id="sch-umum"
                    type="number"
                    min={0}
                    max={100}
                    value={form.umumTotal}
                    onChange={(e) => setForm({ ...form, umumTotal: e.target.value })}
                    required
                    className="dash-input"
                  />
                </div>
                <div className="dash-field">
                  <label htmlFor="sch-vip">Total Kuota VIP</label>
                  <input
                    id="sch-vip"
                    type="number"
                    min={0}
                    max={50}
                    value={form.vipTotal}
                    onChange={(e) => setForm({ ...form, vipTotal: e.target.value })}
                    required
                    className="dash-input"
                  />
                </div>
              </div>
              <div className="modal-actions">
                <Button type="button" variant="outline" size="sm" disabled={saving} onClick={() => setModalOpen(false)}>
                  Batal
                </Button>
                <Button type="submit" variant="primary" size="sm" disabled={saving || !form.doctorInitials}>
                  {saving ? 'Menyimpan…' : 'Simpan Jadwal'}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
}

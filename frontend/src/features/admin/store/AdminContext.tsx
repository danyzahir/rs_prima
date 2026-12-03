'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useToast } from '@/components/ui';
import { apiRequest } from '@/lib/apiClient';
import type {
  MasterDoctorRecord,
  MasterPatientRecord,
  MasterPolyclinicRecord,
  MasterScheduleRecord,
  MasterUserAccountRecord,
} from '../types/admin.types';

interface AdminContextValue {
  doctors: MasterDoctorRecord[];
  polyclinics: MasterPolyclinicRecord[];
  schedules: MasterScheduleRecord[];
  patients: MasterPatientRecord[];
  users: MasterUserAccountRecord[];
  saveDoctor: (record: Omit<MasterDoctorRecord, 'id'> & { id?: string }) => void;
  toggleDoctorStatus: (id: string) => void;
  savePolyclinic: (record: Omit<MasterPolyclinicRecord, 'id'> & { id?: number }) => void;
  togglePolyclinicStatus: (id: number) => void;
  saveSchedule: (record: Omit<MasterScheduleRecord, 'id'> & { id?: string }) => void;
  toggleScheduleStatus: (id: string) => void;
  releaseVipQuota: (id: string) => void;
  savePatient: (record: Omit<MasterPatientRecord, 'id'> & { id?: string }) => void;
  saveUser: (record: Omit<MasterUserAccountRecord, 'id'> & { id?: string; password?: string }) => void;
  toggleUserStatus: (id: string) => void;
}

const AdminContext = createContext<AdminContextValue | null>(null);

export function downloadCsv(filename: string, headers: string[], rows: (string | number)[][]) {
  const escape = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join(
    '\n',
  );
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const AdminProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [doctors, setDoctors] = useState<MasterDoctorRecord[]>([]);
  const [polyclinics, setPolyclinics] = useState<MasterPolyclinicRecord[]>([]);
  const [schedules, setSchedules] = useState<MasterScheduleRecord[]>([]);
  const [patients, setPatients] = useState<MasterPatientRecord[]>([]);
  const [users, setUsers] = useState<MasterUserAccountRecord[]>([]);
  const { showToast } = useToast();

  const loadAll = useCallback(async () => {
    const [d, p, s, pt, u] = await Promise.allSettled([
      apiRequest<MasterDoctorRecord[]>('/admin/doctors'),
      apiRequest<MasterPolyclinicRecord[]>('/admin/polyclinics'),
      apiRequest<MasterScheduleRecord[]>('/admin/schedules'),
      apiRequest<MasterPatientRecord[]>('/admin/patients'),
      apiRequest<MasterUserAccountRecord[]>('/admin/users'),
    ]);
    if (d.status === 'fulfilled' && Array.isArray(d.value)) setDoctors(d.value);
    if (p.status === 'fulfilled' && Array.isArray(p.value)) setPolyclinics(p.value);
    if (s.status === 'fulfilled' && Array.isArray(s.value)) setSchedules(s.value);
    if (pt.status === 'fulfilled' && Array.isArray(pt.value)) setPatients(pt.value);
    if (u.status === 'fulfilled' && Array.isArray(u.value)) setUsers(u.value);
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  function saveDoctor(record: Omit<MasterDoctorRecord, 'id'> & { id?: string }) {
    const isEdit = Boolean(record.id);
    const req = isEdit
      ? apiRequest<MasterDoctorRecord>(`/admin/doctors/${record.id}`, {
          method: 'PUT',
          body: JSON.stringify(record),
        })
      : apiRequest<MasterDoctorRecord>('/admin/doctors', {
          method: 'POST',
          body: JSON.stringify(record),
        });

    void req
      .then((saved) => {
        setDoctors((prev) =>
          isEdit ? prev.map((d) => (d.id === saved.id ? saved : d)) : [saved, ...prev],
        );
        showToast(
          isEdit
            ? `Data dokter "${saved.fullName}" berhasil diperbarui.`
            : `Dokter "${saved.fullName}" berhasil ditambahkan ke database.`,
        );
      })
      .catch((err) => {
        showToast(err instanceof Error ? err.message : 'Gagal menyimpan dokter.', { tone: 'warning' });
      });
  }

  function toggleDoctorStatus(id: string) {
    const target = doctors.find((d) => d.id === id);
    void apiRequest<{ isActive: boolean }>(`/admin/doctors/${id}/toggle`, { method: 'PATCH' })
      .then((res) => {
        setDoctors((prev) => prev.map((d) => (d.id === id ? { ...d, isActive: res.isActive } : d)));
        if (target) {
          showToast(`Dokter "${target.fullName}" sekarang ${res.isActive ? 'Aktif' : 'Nonaktif'}.`);
        }
      })
      .catch((err) => {
        showToast(err instanceof Error ? err.message : 'Gagal mengubah status dokter.', { tone: 'warning' });
      });
  }

  function savePolyclinic(record: Omit<MasterPolyclinicRecord, 'id'> & { id?: number }) {
    const isEdit = Boolean(record.id);
    const req = isEdit
      ? apiRequest<MasterPolyclinicRecord>(`/admin/polyclinics/${record.id}`, {
          method: 'PUT',
          body: JSON.stringify(record),
        })
      : apiRequest<MasterPolyclinicRecord>('/admin/polyclinics', {
          method: 'POST',
          body: JSON.stringify(record),
        });

    void req
      .then((saved) => {
        setPolyclinics((prev) =>
          isEdit ? prev.map((p) => (p.id === saved.id ? saved : p)) : [saved, ...prev],
        );
        showToast(
          isEdit
            ? `Data poliklinik "${saved.name}" berhasil diperbarui.`
            : `Poliklinik "${saved.name}" berhasil ditambahkan ke database.`,
        );
      })
      .catch((err) => {
        showToast(err instanceof Error ? err.message : 'Gagal menyimpan poliklinik.', { tone: 'warning' });
      });
  }

  function togglePolyclinicStatus(id: number) {
    const target = polyclinics.find((p) => p.id === id);
    void apiRequest<{ isActive: boolean }>(`/admin/polyclinics/${id}/toggle`, { method: 'PATCH' })
      .then((res) => {
        setPolyclinics((prev) => prev.map((p) => (p.id === id ? { ...p, isActive: res.isActive } : p)));
        if (target) {
          showToast(`Poliklinik "${target.name}" sekarang ${res.isActive ? 'Aktif' : 'Nonaktif'}.`);
        }
      })
      .catch((err) => {
        showToast(err instanceof Error ? err.message : 'Gagal mengubah status poliklinik.', { tone: 'warning' });
      });
  }

  function saveSchedule(record: Omit<MasterScheduleRecord, 'id'> & { id?: string }) {
    const isEdit = Boolean(record.id);
    const req = isEdit
      ? apiRequest<MasterScheduleRecord>(`/admin/schedules/${record.id}`, {
          method: 'PUT',
          body: JSON.stringify(record),
        })
      : apiRequest<MasterScheduleRecord>('/admin/schedules', {
          method: 'POST',
          body: JSON.stringify(record),
        });

    void req
      .then((saved) => {
        setSchedules((prev) =>
          isEdit ? prev.map((s) => (s.id === saved.id ? saved : s)) : [saved, ...prev],
        );
        showToast(
          isEdit
            ? `Jadwal & kuota ${saved.doctorName} berhasil diperbarui.`
            : `Jadwal baru ${saved.doctorName} berhasil ditambahkan ke database.`,
        );
      })
      .catch((err) => {
        showToast(err instanceof Error ? err.message : 'Gagal menyimpan jadwal.', { tone: 'warning' });
      });
  }

  function toggleScheduleStatus(id: string) {
    const target = schedules.find((s) => s.id === id);
    void apiRequest<{ isActive: boolean }>(`/admin/schedules/${id}/toggle`, { method: 'PATCH' })
      .then((res) => {
        setSchedules((prev) => prev.map((s) => (s.id === id ? { ...s, isActive: res.isActive } : s)));
        if (target) {
          showToast(`Jadwal ${target.doctorName} sekarang ${res.isActive ? 'Aktif' : 'Nonaktif'}.`);
        }
      })
      .catch((err) => {
        showToast(err instanceof Error ? err.message : 'Gagal mengubah status jadwal.', { tone: 'warning' });
      });
  }

  function releaseVipQuota(id: string) {
    void apiRequest<{ released: number }>(`/admin/schedules/${id}/release-vip`, { method: 'POST' })
      .then((res) => {
        setSchedules((prev) =>
          prev.map((s) =>
            s.id === id
              ? {
                  ...s,
                  vipTotal: s.vipBooked,
                  umumTotal: s.umumTotal + res.released,
                }
              : s,
          ),
        );
        showToast(`${res.released} sisa slot VIP berhasil dialihkan ke kuota UMUM.`);
      })
      .catch((err) => {
        showToast(err instanceof Error ? err.message : 'Gagal mengalihkan sisa kuota VIP.', { tone: 'warning' });
      });
  }

  function savePatient(record: Omit<MasterPatientRecord, 'id'> & { id?: string }) {
    const isEdit = Boolean(record.id);
    const req = isEdit
      ? apiRequest<MasterPatientRecord>(`/admin/patients/${record.id}`, {
          method: 'PUT',
          body: JSON.stringify(record),
        })
      : apiRequest<MasterPatientRecord>('/admin/patients', {
          method: 'POST',
          body: JSON.stringify(record),
        });

    void req
      .then((saved) => {
        setPatients((prev) =>
          isEdit ? prev.map((p) => (p.id === saved.id ? saved : p)) : [saved, ...prev],
        );
        showToast(
          isEdit
            ? `Data pasien "${saved.fullName}" berhasil diperbarui.`
            : `Pasien "${saved.fullName}" berhasil disimpan ke database.`,
        );
      })
      .catch((err) => {
        showToast(err instanceof Error ? err.message : 'Gagal menyimpan pasien.', { tone: 'warning' });
      });
  }

  function saveUser(record: Omit<MasterUserAccountRecord, 'id'> & { id?: string; password?: string }) {
    const isEdit = Boolean(record.id);
    const req = isEdit
      ? apiRequest<MasterUserAccountRecord>(`/admin/users/${record.id}`, {
          method: 'PUT',
          body: JSON.stringify(record),
        })
      : apiRequest<MasterUserAccountRecord>('/admin/users', {
          method: 'POST',
          body: JSON.stringify(record),
        });

    void req
      .then((saved) => {
        setUsers((prev) =>
          isEdit ? prev.map((u) => (u.id === saved.id ? saved : u)) : [saved, ...prev],
        );
        showToast(
          isEdit
            ? `Akun "${saved.fullName}" berhasil diperbarui.`
            : `Akun "${saved.fullName}" berhasil disimpan ke database.`,
        );
      })
      .catch((err) => {
        showToast(err instanceof Error ? err.message : 'Gagal menyimpan akun pengguna.', { tone: 'warning' });
      });
  }

  function toggleUserStatus(id: string) {
    const target = users.find((u) => u.id === id);
    void apiRequest<{ isActive: boolean }>(`/admin/users/${id}/toggle`, { method: 'PATCH' })
      .then((res) => {
        setUsers((prev) => prev.map((u) => (u.id === id ? { ...u, isActive: res.isActive } : u)));
        if (target) {
          showToast(`Akun "${target.fullName}" sekarang ${res.isActive ? 'Aktif' : 'Nonaktif'}.`);
        }
      })
      .catch((err) => {
        showToast(err instanceof Error ? err.message : 'Gagal mengubah status akun.', { tone: 'warning' });
      });
  }

  const value = useMemo<AdminContextValue>(
    () => ({
      doctors,
      polyclinics,
      schedules,
      patients,
      users,
      saveDoctor,
      toggleDoctorStatus,
      savePolyclinic,
      togglePolyclinicStatus,
      saveSchedule,
      toggleScheduleStatus,
      releaseVipQuota,
      savePatient,
      saveUser,
      toggleUserStatus,
    }),
    [doctors, polyclinics, schedules, patients, users],
  );

  return <AdminContext.Provider value={value}>{children}</AdminContext.Provider>;
};

export function useAdminStore(): AdminContextValue {
  const ctx = useContext(AdminContext);
  if (!ctx) {
    throw new Error('useAdminStore must be used inside AdminProvider');
  }
  return ctx;
}

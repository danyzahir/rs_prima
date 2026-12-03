'use client';

import React, { useEffect, useState } from 'react';
import { AlertBanner, Button, Card, StatusBadge, useToast } from '@/components/ui';
import {
  getOperationalSession,
  saveOperationalSession,
  SESSION_CHANGE_EVENT,
} from '@/features/auth/utils/sessionStorage';
import type { AuthenticatedUser } from '@/features/auth/types/auth.types';
import { apiRequest } from '@/lib/apiClient';

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'RS';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export default function ProfilePage() {
  const { showToast } = useToast();
  const [session, setSession] = useState<AuthenticatedUser>(() => getOperationalSession());
  const [fullName, setFullName] = useState(session.fullName);
  const [email, setEmail] = useState(session.email || '');
  const [password, setPassword] = useState('');
  const [notice, setNotice] = useState<{ type: 'error' | 'success'; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const sync = () => {
      const current = getOperationalSession();
      setSession(current);
      setFullName(current.fullName);
      setEmail(current.email || '');
    };
    sync();
    window.addEventListener(SESSION_CHANGE_EVENT, sync);
    return () => window.removeEventListener(SESSION_CHANGE_EVENT, sync);
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);

    if (fullName.trim().length < 2) {
      setNotice({ type: 'error', text: 'Nama lengkap minimal 2 karakter.' });
      return;
    }
    if (password.length > 0 && password.length < 8) {
      setNotice({ type: 'error', text: 'Kata sandi baru minimal 8 karakter.' });
      return;
    }

    setSaving(true);
    try {
      await apiRequest(`/admin/users/${session.uid}`, {
        method: 'PUT',
        body: JSON.stringify({
          username: session.username,
          email: email.trim(),
          fullName: fullName.trim(),
          role: session.role,
          polyclinicId: session.polyclinicId,
          polyclinicName: session.polyclinicName,
          isActive: session.isActive,
          ...(password ? { password } : {}),
        }),
      });

      const updated: AuthenticatedUser = {
        ...session,
        fullName: fullName.trim(),
        email: email.trim() || null,
      };
      saveOperationalSession(updated);
      setSession(updated);
      setPassword('');
      setNotice({ type: 'success', text: 'Profil akun Anda berhasil diperbarui.' });
      showToast('Profil pengguna berhasil diperbarui.');
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal memperbarui profil.',
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[320px_1fr]">
      <Card className="flex flex-col items-center gap-4 p-6 text-center">
        <span
          aria-hidden="true"
          className="inline-flex h-20 w-20 items-center justify-center rounded-full bg-teal-600 text-2xl font-extrabold tracking-wide text-white ring-4 ring-teal-100"
        >
          {getInitials(session.fullName)}
        </span>

        <div>
          <h2 className="m-0 text-lg font-bold text-slate-900">{session.fullName}</h2>
          <p className="mt-1 text-sm text-slate-500">
            @{session.username} &bull; {session.email || `${session.username}@rsprima.id`}
          </p>
        </div>

        <div className="flex flex-wrap justify-center gap-2">
          <StatusBadge tone="teal" size="md">
            {session.role}
          </StatusBadge>
          <StatusBadge tone={session.isActive ? 'teal' : 'amber'} size="md">
            {session.isActive ? 'Akun Aktif' : 'Nonaktif'}
          </StatusBadge>
        </div>

        {session.polyclinicName && (
          <div className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
            Poliklinik Penugasan: <strong className="text-slate-900">{session.polyclinicName}</strong>
          </div>
        )}
      </Card>

      <Card className="p-6">
        <h3 className="m-0 text-base font-bold text-slate-900">Pengaturan Profil &amp; Keamanan</h3>
        <p className="mt-1 text-xs text-slate-500">
          Perubahan nama lengkap, email, atau kata sandi akan langsung disimpan ke database PostgreSQL.
        </p>

        {notice && (
          <div className="mt-4">
            <AlertBanner tone={notice.type === 'error' ? 'error' : 'success'}>
              {notice.text}
            </AlertBanner>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 flex flex-col gap-4">
          <div className="bk-fields-2">
            <div className="dash-field">
              <label htmlFor="prof-username">Username</label>
              <input
                id="prof-username"
                type="text"
                value={session.username}
                disabled
                className="dash-input bg-slate-50 text-slate-500"
              />
            </div>
            <div className="dash-field">
              <label htmlFor="prof-role">Peran / Role</label>
              <input
                id="prof-role"
                type="text"
                value={session.role}
                disabled
                className="dash-input bg-slate-50 text-slate-500"
              />
            </div>
          </div>

          <div className="dash-field">
            <label htmlFor="prof-name">Nama Lengkap *</label>
            <input
              id="prof-name"
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="dash-input"
              required
            />
          </div>

          <div className="dash-field">
            <label htmlFor="prof-email">Email</label>
            <input
              id="prof-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="nama@rsprima.id"
              className="dash-input"
            />
          </div>

          <div className="dash-field">
            <label htmlFor="prof-pass">Kata Sandi Baru (Opsional)</label>
            <input
              id="prof-pass"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Kosongkan jika tidak ingin mengganti sandi"
              className="dash-input"
            />
          </div>

          <div className="flex justify-end pt-2">
            <Button type="submit" variant="primary" size="md" disabled={saving}>
              {saving ? 'Menyimpan...' : 'Simpan Perubahan Profil'}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}

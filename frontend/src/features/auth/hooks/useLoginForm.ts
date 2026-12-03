'use client';

import { useState, type FormEvent } from 'react';
import type { MasterUserAccountRecord } from '@/features/admin/types/admin.types';
import { SEED_POLYCLINICS } from '@/features/queue/data/seedData';
import { loginRequest, ApiError } from '../api/authApi';
import type { LoginResponse } from '../types/auth.types';
import { saveOperationalSession } from '../utils/sessionStorage';

export interface LoginFieldErrors {
  identifier?: string;
  password?: string;
}

const ADMIN_IDENTIFIER_PATTERN = /^(adm-?\d+|@?admin\.utama|admin@rsprima\.id|admin)$/i;
const ADMIN_STORAGE_KEY = 'rs_prima_admin_master_v1';

export function isAdminIdentifier(raw: string): boolean {
  return ADMIN_IDENTIFIER_PATTERN.test(raw.trim());
}

function resolvePoliByIdentifier(raw: string) {
  const lower = raw.toLowerCase();
  if (lower.includes('anak')) return SEED_POLYCLINICS[1];
  if (lower.includes('bedah')) return SEED_POLYCLINICS[2];
  if (lower.includes('gigi')) return SEED_POLYCLINICS[3];
  if (lower.includes('jantung')) return SEED_POLYCLINICS[4];
  return SEED_POLYCLINICS[0];
}

function findSavedAccount(identifier: string): MasterUserAccountRecord | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(ADMIN_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { users?: MasterUserAccountRecord[] };
    const clean = identifier.trim().toLowerCase().replace(/^@/, '');
    return (
      parsed.users?.find(
        (u) =>
          u.email.toLowerCase() === clean ||
          u.username.toLowerCase().replace(/^@/, '') === clean,
      ) || null
    );
  } catch {
    return null;
  }
}

export function useLoginForm() {
  const [identifier, setIdentifier] = useState('admin.loket@rsprima.id');
  const [password, setPassword] = useState('••••••••••••');
  const [fieldErrors, setFieldErrors] = useState<LoginFieldErrors>({});
  const [formNotice, setFormNotice] = useState<{ type: 'error' | 'info'; message: string } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  function clearFieldError(field: keyof LoginFieldErrors) {
    if (fieldErrors[field]) {
      setFieldErrors((prev) => ({ ...prev, [field]: undefined }));
    }
  }

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>,
    onAuthenticated?: (data: LoginResponse) => void,
  ) {
    event.preventDefault();
    setFormNotice(null);

    const cleanIdentifier = identifier.trim();
    if (cleanIdentifier.length < 3) {
      setFieldErrors({ identifier: 'Masukkan email atau username minimal 3 karakter.' });
      return;
    }

    setFieldErrors({});
    setIsSubmitting(true);

    try {
      const response = await loginRequest({ identifier: cleanIdentifier, password });
      saveOperationalSession(response.user);
      if (onAuthenticated) {
        onAuthenticated(response);
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 0) {
        const savedUser = findSavedAccount(cleanIdentifier);
        const isAdmin = savedUser ? savedUser.role === 'ADMIN' : isAdminIdentifier(cleanIdentifier);
        const isNurse = savedUser
          ? savedUser.role === 'PERAWAT'
          : /^(perawat|ns\.)/i.test(cleanIdentifier.replace(/^@/, ''));
        const isPatient = savedUser ? savedUser.role === 'USER' : false;

        let fallbackResponse: LoginResponse;
        if (isPatient) {
          fallbackResponse = {
            user: {
              uid: savedUser?.id || 'demo-user-01',
              username: savedUser?.username.replace(/^@/, '') || cleanIdentifier.split('@')[0] || 'pasien.demo',
              email: savedUser?.email || (cleanIdentifier.includes('@') ? cleanIdentifier : `${cleanIdentifier}@rsprima.id`),
              fullName: savedUser?.fullName || 'Pasien RS Prima',
              role: 'USER',
              isActive: true,
            },
            redirectPath: '/user',
          };
        } else if (isAdmin) {
          fallbackResponse = {
            user: {
              uid: savedUser?.id || 'demo-admin-01',
              username: savedUser?.username.replace(/^@/, '') || cleanIdentifier.split('@')[0] || 'admin.utama',
              email: savedUser?.email || (cleanIdentifier.includes('@') ? cleanIdentifier : 'admin.utama@rsprima.id'),
              fullName: savedUser?.fullName || 'Admin Utama RS',
              role: 'ADMIN',
              isActive: true,
            },
            redirectPath: '/admin/dokter',
          };
        } else if (isNurse) {
          const assignedPoli =
            (savedUser?.polyclinicId
              ? SEED_POLYCLINICS.find((p) => p.id === savedUser.polyclinicId)
              : null) || resolvePoliByIdentifier(cleanIdentifier);

          fallbackResponse = {
            user: {
              uid: savedUser?.id || `demo-perawat-${assignedPoli.id}`,
              username: savedUser?.username.replace(/^@/, '') || cleanIdentifier.split('@')[0] || 'perawat.poli',
              email: savedUser?.email || (cleanIdentifier.includes('@') ? cleanIdentifier : `${cleanIdentifier}@rsprima.id`),
              fullName: savedUser?.fullName || 'Ns. Rina Kartika, S.Kep',
              role: 'PERAWAT',
              isActive: true,
              polyclinicId: assignedPoli.id,
              polyclinicName: assignedPoli.name,
            },
            redirectPath: '/antrean/tts',
          };
        } else {
          fallbackResponse = {
            user: {
              uid: savedUser?.id || 'demo-loket-01',
              username: savedUser?.username.replace(/^@/, '') || cleanIdentifier.split('@')[0] || 'admin.loket',
              email: savedUser?.email || (cleanIdentifier.includes('@') ? cleanIdentifier : `${cleanIdentifier}@rsprima.id`),
              fullName: savedUser?.fullName || 'Siti Nurhaliza',
              role: 'PETUGAS_LOKET',
              isActive: true,
            },
            redirectPath: '/loket/booking',
          };
        }

        saveOperationalSession(fallbackResponse.user);
        if (onAuthenticated) {
          onAuthenticated(fallbackResponse);
        }
        return;
      }

      setFormNotice({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal memproses permintaan login.',
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  return {
    identifier,
    setIdentifier,
    password,
    setPassword,
    fieldErrors,
    clearFieldError,
    formNotice,
    isSubmitting,
    handleSubmit,
  };
}

'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { apiRequest } from '@/lib/apiClient';
import type { AuthenticatedUser, LoginResponse } from '../types/auth.types';
import { clearOperationalSession, saveOperationalSession } from '../utils/sessionStorage';

export function SessionGate({ children }: { children: (user: AuthenticatedUser) => ReactNode }) {
  const router = useRouter();
  const path = usePathname();
  const [session, setSession] = useState<LoginResponse | null>(null);

  useEffect(() => {
    let active = true;
    void apiRequest<LoginResponse>('/auth/me').then((data) => {
      if (!active) return;
      saveOperationalSession(data.user);
      setSession(data);
    }).catch(() => {
      if (!active) return;
      clearOperationalSession();
      router.replace('/login');
    });
    return () => { active = false; };
  }, [router]);

  const role = session?.user.role;
  const allowed = role === 'USER' ? path === '/user' :
    path === '/profile' ||
    (role === 'ADMIN' && (path.startsWith('/admin/') || path === '/loket/checkin')) ||
    (role === 'PETUGAS_LOKET' && path.startsWith('/loket/')) ||
    (role === 'PERAWAT' && path.startsWith('/antrean/')) ||
    (role === 'DOKTER' && path === '/antrean/tv');

  useEffect(() => {
    if (session && !allowed) router.replace(session.redirectPath);
  }, [session, allowed, router]);

  return session && allowed ? children(session.user) : null;
}

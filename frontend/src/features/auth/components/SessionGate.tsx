'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { ApiError, apiRequest } from '@/lib/apiClient';
import type { AuthenticatedUser, LoginResponse } from '../types/auth.types';
import { clearOperationalSession, saveOperationalSession } from '../utils/sessionStorage';

export function SessionGate({ children }: { children: (user: AuthenticatedUser, refreshSession: () => void) => ReactNode }) {
  const router = useRouter();
  const path = usePathname();
  const [session, setSession] = useState<LoginResponse | null>(null);
  const [sessionRevision, setSessionRevision] = useState(0);
  const refreshSession = useCallback(() => setSessionRevision((current) => current + 1), []);
  const hasSession = useRef(false);

  useEffect(() => {
    let active = true;
    let checking = false;

    async function syncSession() {
      if (checking) return;
      checking = true;
      try {
        const data = await apiRequest<LoginResponse>('/auth/me');
        if (!active) return;
        hasSession.current = true;
        saveOperationalSession(data.user);
        setSession(data);
      } catch (error) {
        if (!active) return;
        const sessionInvalid = error instanceof ApiError && (error.status === 401 || error.status === 403);
        if (hasSession.current && !sessionInvalid) return;
        hasSession.current = false;
        setSession(null);
        clearOperationalSession();
        router.replace('/login');
      } finally {
        checking = false;
      }
    }

    function syncVisibleSession() {
      if (document.visibilityState === 'visible') void syncSession();
    }

    void syncSession();
    window.addEventListener('focus', syncVisibleSession);
    document.addEventListener('visibilitychange', syncVisibleSession);
    return () => {
      active = false;
      window.removeEventListener('focus', syncVisibleSession);
      document.removeEventListener('visibilitychange', syncVisibleSession);
    };
  }, [router, sessionRevision]);

  const role = session?.user.role;
  const allowed = role === 'USER' ? path === '/user' :
    path === '/profile' ||
    (role === 'ADMIN' && (path.startsWith('/admin/') || path === '/loket/checkin')) ||
    (role === 'PETUGAS_LOKET' && path.startsWith('/loket/')) ||
    (role === 'PERAWAT' && path.startsWith('/antrean/')) ||
    (role === 'DOKTER' && (path === '/antrean/tv' || path === '/antrean/tv/display'));

  useEffect(() => {
    if (session && !allowed) {
      router.replace(path === '/user' ? '/login?patientRequired=1' : session.redirectPath);
    }
  }, [session, allowed, path, router]);

  return session && allowed ? children(session.user, refreshSession) : null;
}

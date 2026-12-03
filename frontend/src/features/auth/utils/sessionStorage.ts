import type { AuthenticatedUser } from '../types/auth.types';

const SESSION_KEY = 'rs_prima_operational_session';
export const SESSION_CHANGE_EVENT = 'rs-prima-session-change';

const DEFAULT_LOKET_SESSION: AuthenticatedUser = {
  uid: 'demo-loket-01',
  username: 'admin.loket',
  email: 'admin.loket@rsprima.id',
  fullName: 'Siti Nurhaliza',
  role: 'PETUGAS_LOKET',
  isActive: true,
};

export function saveOperationalSession(user: AuthenticatedUser): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(user));
    window.dispatchEvent(new Event(SESSION_CHANGE_EVENT));
  } catch {
    // Ignore storage quota errors
  }
}

export function getOperationalSession(): AuthenticatedUser {
  if (typeof window === 'undefined') return DEFAULT_LOKET_SESSION;
  try {
    const raw = window.sessionStorage.getItem(SESSION_KEY);
    if (!raw) return DEFAULT_LOKET_SESSION;
    const parsed = JSON.parse(raw) as AuthenticatedUser;
    if (!parsed || !parsed.role) return DEFAULT_LOKET_SESSION;
    return parsed;
  } catch {
    return DEFAULT_LOKET_SESSION;
  }
}

export function clearOperationalSession(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(SESSION_KEY);
    window.dispatchEvent(new Event(SESSION_CHANGE_EVENT));
  } catch {
    // Ignore
  }
}

import type { AuthenticatedUser } from '../types/auth.types';

const SESSION_KEY = 'rs_prima_operational_session';
export const SESSION_CHANGE_EVENT = 'rs-prima-session-change';

export function saveOperationalSession(user: AuthenticatedUser): void {
  if (typeof window === 'undefined') return;
  try {
    const session = { ...user };
    delete session.patientIdentity;
    window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
    window.dispatchEvent(new Event(SESSION_CHANGE_EVENT));
  } catch {
    // Ignore storage quota errors
  }
}

export function getOperationalSession(): AuthenticatedUser | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuthenticatedUser;
    if (!parsed || !parsed.role) return null;
    return parsed;
  } catch {
    return null;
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

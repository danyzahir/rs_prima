import { clientEnv } from './env';

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const res = await fetch(`${clientEnv.apiBaseUrl}${path}`, {
    ...options,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...(options.headers || {}),
    },
  });

  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const msg =
      (json && typeof json.message === 'string' && json.message) ||
      (json && typeof json.error === 'string' && json.error) ||
      `Request gagal (${res.status})`;
    throw new Error(msg);
  }

  return (json?.data ?? json) as T;
}

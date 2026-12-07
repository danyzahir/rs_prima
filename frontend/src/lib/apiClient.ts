import { clientEnv } from './env';

let refreshInFlight: Promise<boolean> | undefined;

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const send = () => fetch(`${clientEnv.apiBaseUrl}${path}`, {
    ...options,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...(options.headers || {}),
    },
  });

  let res = await send();
  if (res.status === 401 && (path === '/auth/me' || !path.startsWith('/auth/'))) {
    refreshInFlight ??= fetch(`${clientEnv.apiBaseUrl}/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
    }).then((response) => response.ok).finally(() => {
      refreshInFlight = undefined;
    });
    if (await refreshInFlight) res = await send();
  }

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

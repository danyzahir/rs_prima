import { clientEnv } from './env';

let refreshInFlight: Promise<boolean> | undefined;

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has('Accept')) headers.set('Accept', 'application/json');
  if (options.body != null && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');

  const send = () => fetch(`${clientEnv.apiBaseUrl}${path}`, {
    ...options,
    credentials: 'include',
    headers,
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
    throw new ApiError(msg, res.status);
  }

  return (json?.data ?? json) as T;
}

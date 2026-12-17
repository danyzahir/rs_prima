import { clientEnv } from '@/lib/env';
import type { LoginInput, LoginResponse } from '../types/auth.types';

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

/**
 * Sends credentials to the Golang backend login endpoint.
 * Expects HttpOnly SameSite cookies for session tokens (no localStorage JWT).
 */
export async function loginRequest(payload: LoginInput): Promise<LoginResponse> {
  const endpoint = `${clientEnv.apiBaseUrl}/auth/login`;

  let res: Response;
  try {
    res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      credentials: 'include',
      body: JSON.stringify({
        identifier: payload.identifier.trim(),
        password: payload.password,
      }),
    });
  } catch {
    throw new ApiError(
      `Belum dapat terhubung ke backend Golang (${clientEnv.apiBaseUrl}). Jalankan server backend Go untuk proses login penuh.`,
      0,
    );
  }

  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const serverMessage =
      (json && typeof json.message === 'string' && json.message) ||
      (json && typeof json.error === 'string' && json.error) ||
      'Email/username atau kata sandi tidak sesuai.';
    throw new ApiError(serverMessage, res.status);
  }

  return (json?.data ?? json) as LoginResponse;
}

export interface RegisterInput {
  username: string;
  email: string;
  password: string;
  fullName: string;
  nik: string;
  birthDate: string;
  gender: 'L' | 'P';
  captchaToken: string;
}

export async function registerRequest(payload: RegisterInput): Promise<LoginResponse> {
  const endpoint = `${clientEnv.apiBaseUrl}/auth/register`;

  let res: Response;
  try {
    res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      credentials: 'include',
      body: JSON.stringify({
        username: payload.username.trim(),
        email: payload.email.trim(),
        password: payload.password,
        fullName: payload.fullName.trim(),
        nik: payload.nik.trim(),
        birthDate: payload.birthDate,
        gender: payload.gender,
        captchaToken: payload.captchaToken,
      }),
    });
  } catch {
    throw new ApiError(
      `Belum dapat terhubung ke backend Golang (${clientEnv.apiBaseUrl}). Jalankan server backend Go untuk mendaftar akun.`,
      0,
    );
  }

  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const serverMessage =
      (json && typeof json.message === 'string' && json.message) ||
      (json && typeof json.error === 'string' && json.error) ||
      'Gagal mendaftarkan akun.';
    throw new ApiError(serverMessage, res.status);
  }

  return (json?.data ?? json) as LoginResponse;
}

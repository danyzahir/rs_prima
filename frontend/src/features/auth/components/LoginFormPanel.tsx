'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertBanner, Button, InputField, PasswordField } from '@/components/ui';
import { useLoginForm } from '../hooks/useLoginForm';
import type { LoginResponse } from '../types/auth.types';

const ALLOWED_REDIRECT_PATHS = new Set([
  '/user',
  '/loket/booking',
  '/loket/checkin',
  '/loket/scan',
  '/antrean/tts',
  '/antrean/tv',
  '/antrean/log',
  '/admin/dashboard',
  '/admin/dokter',
  '/admin/poliklinik',
  '/admin/jadwal',
  '/admin/pasien',
  '/admin/akun',
]);

export const LoginFormPanel: React.FC = () => {
  const router = useRouter();
  const [passwordChanged, setPasswordChanged] = useState(false);
  const [patientRequired, setPatientRequired] = useState(false);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setPasswordChanged(params.get('passwordChanged') === '1');
    setPatientRequired(params.get('patientRequired') === '1');
  }, []);
  const {
    identifier,
    setIdentifier,
    password,
    setPassword,
    fieldErrors,
    clearFieldError,
    formNotice,
    isSubmitting,
    handleSubmit,
  } = useLoginForm();

  function onSuccess(res: LoginResponse) {
    if (res.redirectPath && ALLOWED_REDIRECT_PATHS.has(res.redirectPath)) {
      router.push(res.redirectPath);
      return;
    }
    if (res.user.role === 'USER') {
      router.push('/user');
      return;
    }
    if (res.user.role === 'ADMIN') {
      router.push('/admin/dashboard');
      return;
    }
    router.push(res.user.role === 'PERAWAT' ? '/antrean/tts' : '/loket/booking');
  }

  return (
    <main className="flex flex-1 items-start justify-center bg-white px-5 py-7 min-[640px]:px-9 min-[640px]:py-10 min-[960px]:items-center min-[960px]:overflow-y-auto min-[960px]:px-12 min-[960px]:py-6">
      <div className="w-full max-w-[440px]">
        <div className="mb-[22px] min-[960px]:[margin-bottom:clamp(18px,2.8vh,28px)]">
          <h1 className="m-0 text-[22px] font-bold leading-[1.2] tracking-[-0.025em] text-slate-900 min-[640px]:text-[25px] min-[960px]:[font-size:clamp(24px,2.2vw,30px)]">
            Masuk ke Akun Anda
          </h1>
          <p className="mt-2.5 text-[13px] leading-[1.6] text-slate-500 min-[640px]:text-[13.5px]">
            Akses layanan pendaftaran rawat jalan, antrean poliklinik,
            <br className="hidden min-[640px]:inline" /> dan rekam medis RS Prima secara realtime.
          </p>
        </div>

        <form onSubmit={(e) => handleSubmit(e, onSuccess)} className="flex flex-col" noValidate>
          {formNotice && <AlertBanner tone={formNotice.type}>{formNotice.message}</AlertBanner>}
          {passwordChanged && !formNotice && <AlertBanner tone="success">Kata sandi berhasil diubah. Masuk kembali dengan kata sandi baru.</AlertBanner>}
          {patientRequired && !formNotice && <AlertBanner tone="error">Masuk dengan akun pasien untuk melanjutkan booking.</AlertBanner>}

          <div className="flex flex-col gap-[18px]">
            <InputField
              id="login-identifier"
              name="identifier"
              type="text"
              label="Email atau Username"
              autoComplete="username"
              value={identifier}
              onChange={(e) => {
                setIdentifier(e.target.value);
                clearFieldError('identifier');
              }}
              placeholder="Masukkan email atau username"
              error={fieldErrors.identifier}
            />

            <PasswordField
              id="login-password"
              name="password"
              label="Kata Sandi"
              autoComplete="current-password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                clearFieldError('password');
              }}
              placeholder="Masukkan kata sandi"
              error={fieldErrors.password}
              hint="Gunakan min. 8 karakter dengan huruf besar, angka, dan simbol."
            />
            <Link href="/forgot-password" className="self-end text-sm font-semibold text-[#0d9488] hover:underline">
              Lupa kata sandi?
            </Link>
          </div>

          <Button
            type="submit"
            variant="primary"
            size="lg"
            fullWidth
            isLoading={isSubmitting}
            className="mt-5"
          >
            Masuk
          </Button>

          <p className="mt-4 text-center text-[13px] text-slate-500">
            Belum punya akun?{' '}
            <Link
              href="/register"
              className="font-bold text-[#0d9488] hover:text-[#065f46] hover:underline"
            >
              Daftar sekarang
            </Link>
          </p>
        </form>
      </div>
    </main>
  );
};

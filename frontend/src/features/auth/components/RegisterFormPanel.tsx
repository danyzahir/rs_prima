'use client';

import { DatePicker } from '@/components/ui/DatePicker';
import React, { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertBanner, Button, InputField, PasswordField } from '@/components/ui';
import {
  sanitizeDigits,
  validateNik,
} from '@/features/queue/utils/patientValidation';
import { registerRequest } from '../api/authApi';
import { RegisterCaptcha } from './RegisterCaptcha';
import { saveOperationalSession } from '../utils/sessionStorage';

interface RegisterErrors {
  fullName?: string;
  email?: string;
  nik?: string;
  birthDate?: string;
  gender?: string;
  password?: string;
  confirmPassword?: string;
  captcha?: string;
}

export const RegisterFormPanel: React.FC = () => {
  const router = useRouter();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [nik, setNik] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [gender, setGender] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [captchaToken, setCaptchaToken] = useState('');
  const [captchaVersion, setCaptchaVersion] = useState(0);
  const [errors, setErrors] = useState<RegisterErrors>({});
  const [formNotice, setFormNotice] = useState<{ type: 'error' | 'info'; message: string } | null>(
    null,
  );
  const [isSubmitting, setIsSubmitting] = useState(false);

  const hasMinLength = password.length >= 8;
  const hasUpper = /[A-Z]/.test(password);
  const hasNumber = /\d/.test(password);
  const hasSymbol = /[^A-Za-z0-9]/.test(password);
  const strengthScore = [hasMinLength, hasUpper, hasNumber, hasSymbol].filter(Boolean).length;

  function clearError(field: keyof RegisterErrors) {
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: undefined }));
    }
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormNotice(null);

    const cleanName = fullName.trim();
    const cleanEmail = email.trim().toLowerCase();
    const nextErrors: RegisterErrors = {};

    if (cleanName.length < 2) {
      nextErrors.fullName = 'Masukkan nama lengkap pasien minimal 2 karakter.';
    }

    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      nextErrors.email = 'Masukkan alamat email yang valid.';
    }

    const nikErr = validateNik(nik);
    if (nikErr) {
      nextErrors.nik = nikErr;
    }

    if (!birthDate) {
      nextErrors.birthDate = 'Pilih tanggal lahir Anda.';
    }

    if (gender !== 'L' && gender !== 'P') {
      nextErrors.gender = 'Pilih jenis kelamin.';
    }

    if (!hasMinLength || !hasUpper || !hasNumber || !hasSymbol) {
      nextErrors.password =
        'Kata sandi harus min. 8 karakter serta mengandung huruf besar, angka, dan simbol.';
    }

    if (confirmPassword !== password) {
      nextErrors.confirmPassword = 'Konfirmasi kata sandi tidak cocok.';
    }

    if (!captchaToken) {
      nextErrors.captcha = 'Selesaikan verifikasi sebelum mendaftar.';
    }

    if (Object.keys(nextErrors).length > 0 || (gender !== 'L' && gender !== 'P')) {
      setErrors(nextErrors);
      return;
    }

    setErrors({});
    setIsSubmitting(true);

    const emailPrefix = cleanEmail
      .split('@')[0]
      .replace(/[^a-z0-9._-]/g, '');
    const username =
      emailPrefix.length >= 3 ? emailPrefix : `pasien_${nik.slice(-6)}`;

    try {
      const response = await registerRequest({
        username,
        email: cleanEmail,
        password,
        fullName: cleanName,
        nik,
        birthDate,
        gender,
        captchaToken,
      });

      saveOperationalSession(response.user);
      router.push('/user');
    } catch (err) {
      setCaptchaToken('');
      setCaptchaVersion((version) => version + 1);
      setFormNotice({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal mendaftarkan akun pasien.',
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="flex flex-1 justify-center bg-white px-5 py-6 min-[640px]:px-9 min-[960px]:overflow-y-auto min-[960px]:px-12 min-[960px]:py-5">
      <div className="my-auto w-full max-w-[440px]">
        <div className="mb-4">
          <h1 className="m-0 text-[22px] font-bold leading-[1.2] tracking-[-0.025em] text-slate-900 min-[640px]:text-[24px]">
            Daftar Akun Pasien
          </h1>
          <p className="mt-1.5 text-[12.5px] leading-[1.5] text-slate-500">
            Buat akun pasien RS Prima untuk booking poliklinik dan memantau antrean QR secara
            online.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col" noValidate>
          {formNotice && <AlertBanner tone={formNotice.type}>{formNotice.message}</AlertBanner>}

          <div className="flex flex-col gap-3">
            <InputField
              id="register-fullname"
              name="fullName"
              type="text"
              label="Nama Lengkap Pasien"
              autoComplete="name"
              value={fullName}
              onChange={(e) => {
                setFullName(e.target.value);
                clearError('fullName');
              }}
              placeholder="Masukkan nama lengkap"
              error={errors.fullName}
            />

            <InputField
              id="register-email"
              name="email"
              type="email"
              label="Email"
              autoComplete="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                clearError('email');
              }}
              placeholder="Masukkan alamat email"
              error={errors.email}
            />

            <InputField
              id="register-nik"
              name="nik"
              type="text"
              inputMode="numeric"
              label="NIK (16 Digit)"
              value={nik}
              onChange={(e) => {
                setNik(sanitizeDigits(e.target.value, 16));
                clearError('nik');
              }}
              placeholder="Masukkan 16 digit NIK"
              error={errors.nik}
            />

            <div className="grid grid-cols-2 gap-3">
              <div className="min-w-0">
                <label htmlFor="register-birthdate" className="mb-[7px] block text-[12.5px] font-medium text-slate-700">Tanggal Lahir</label>
                <DatePicker
                  id="register-birthdate"
                  name="birthDate"
                  value={birthDate}
                  onChange={(value) => {
                    setBirthDate(value);
                    clearError('birthDate');
                  }}
                  aria-invalid={Boolean(errors.birthDate)}
                  aria-describedby={errors.birthDate ? 'register-birthdate-error' : undefined}
                  className="h-[46px] w-full rounded-[10px] border border-slate-300 bg-white px-3 text-[13.5px]"
                />
                {errors.birthDate && <span id="register-birthdate-error" className="mt-[5px] block text-[11.5px] text-red-600">{errors.birthDate}</span>}
              </div>
              <div className="min-w-0">
                <label htmlFor="register-gender" className="mb-[7px] block text-[12.5px] font-medium text-slate-700">Jenis Kelamin</label>
                <select
                  id="register-gender"
                  name="gender"
                  required
                  value={gender}
                  onChange={(event) => {
                    setGender(event.target.value);
                    clearError('gender');
                  }}
                  aria-invalid={Boolean(errors.gender)}
                  aria-describedby={errors.gender ? 'register-gender-error' : undefined}
                  className="h-[46px] w-full rounded-[10px] border border-slate-300 bg-white px-3 text-[13.5px] text-slate-900 focus:border-teal-700 focus:outline-none"
                >
                  <option value="">Pilih</option>
                  <option value="L">Laki-laki</option>
                  <option value="P">Perempuan</option>
                </select>
                {errors.gender && <p id="register-gender-error" className="mt-[5px] text-[11.5px] text-red-600">{errors.gender}</p>}
              </div>
            </div>

            <div>
              <PasswordField
                id="register-password"
                name="password"
                label="Kata Sandi"
                autoComplete="new-password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  clearError('password');
                }}
                placeholder="Min. 8 karakter, huruf besar, angka & simbol"
                error={errors.password}
              />

              {/* Password Strength Meter & Rules */}
              <div className="mt-2 space-y-1.5">
                {password.length > 0 && (
                  <div className="flex items-center gap-2">
                    <div className="grid flex-1 grid-cols-4 gap-1">
                      {[1, 2, 3, 4].map((step) => {
                        const active = strengthScore >= step;
                        const barColor =
                          strengthScore <= 1
                            ? 'bg-rose-500'
                            : strengthScore === 2
                              ? 'bg-amber-500'
                              : strengthScore === 3
                                ? 'bg-teal-500'
                                : 'bg-emerald-600';
                        return (
                          <span
                            key={step}
                            className={`h-1.5 rounded-full transition-colors ${
                              active ? barColor : 'bg-slate-200'
                            }`}
                          />
                        );
                      })}
                    </div>
                    <span
                      className={`text-[11px] font-bold ${
                        strengthScore <= 1
                          ? 'text-rose-600'
                          : strengthScore === 2
                            ? 'text-amber-600'
                            : strengthScore === 3
                              ? 'text-teal-600'
                              : 'text-emerald-700'
                      }`}
                    >
                      {strengthScore <= 1
                        ? 'Lemah'
                        : strengthScore === 2
                          ? 'Sedang'
                          : strengthScore === 3
                            ? 'Bagus'
                            : 'Kuat'}
                    </span>
                  </div>
                )}

                <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[10.5px]">
                  {[
                    { ok: hasMinLength, label: 'Min. 8 karakter' },
                    { ok: hasUpper, label: 'Huruf besar' },
                    { ok: hasNumber, label: 'Angka' },
                    { ok: hasSymbol, label: 'Simbol' },
                  ].map((rule) => (
                    <span
                      key={rule.label}
                      className={`inline-flex items-center gap-1 font-medium ${
                        rule.ok ? 'text-[#0d9488]' : 'text-slate-400'
                      }`}
                    >
                      <span>{rule.ok ? '✓' : '•'}</span>
                      <span>{rule.label}</span>
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <PasswordField
              id="register-confirm-password"
              name="confirmPassword"
              label="Konfirmasi Kata Sandi"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => {
                setConfirmPassword(e.target.value);
                clearError('confirmPassword');
              }}
              placeholder="Ulangi kata sandi"
              error={errors.confirmPassword}
            />

          </div>

          <RegisterCaptcha key={captchaVersion} onToken={setCaptchaToken} />
          {errors.captcha && !captchaToken && (
            <p role="status" className="mt-1 text-sm text-rose-700">{errors.captcha}</p>
          )}

          <Button
            type="submit"
            variant="primary"
            size="lg"
            fullWidth
            isLoading={isSubmitting}
            className="mt-4"
          >
            Daftar Akun
          </Button>

          <p className="mt-3 text-center text-[13px] text-slate-500">
            Sudah punya akun?{' '}
            <Link
              href="/login"
              className="font-bold text-[#0d9488] hover:text-[#065f46] hover:underline"
            >
              Masuk di sini
            </Link>
          </p>
        </form>
      </div>
    </main>
  );
};

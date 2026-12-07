'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { AlertBanner, Button, InputField, PasswordField } from '@/components/ui';
import { apiRequest } from '@/lib/apiClient';
import { clearOperationalSession } from '../utils/sessionStorage';

const sentNotice = 'Jika alamat ini terdaftar, tautan reset akan dikirim ke email Anda.';

export function PasswordRecovery({ mode }: { mode: 'request' | 'reset' }) {
  const [email, setEmail] = useState('');
  const [review, setReview] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [token, setToken] = useState('');
  const [ready, setReady] = useState(false);
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);
  const request = mode === 'request';

  useEffect(() => {
    if (mode === 'request') return;
    const linkToken = new URLSearchParams(window.location.hash.slice(1)).get('token');
    if (linkToken) {
      setToken(linkToken);
      window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
    }
    setReady(true);
  }, [mode]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setMessage('');

    if (request && !review) {
      setEmail(email.trim());
      setReview(true);
      return;
    }
    if (!request) {
      const byteLength = new TextEncoder().encode(password).length;
      if (password.trim() === '' || byteLength < 8 || byteLength > 72) {
        setMessage('Kata sandi baru harus 8 sampai 72 byte.');
        return;
      }
      if (password !== confirmPassword) {
        setMessage('Konfirmasi kata sandi tidak cocok.');
        return;
      }
    }

    setPending(true);
    try {
      if (request) {
        await apiRequest('/auth/forgot-password', {
          method: 'POST',
          body: JSON.stringify({ email }),
        });
      } else {
        await apiRequest('/auth/reset-password', {
          method: 'POST',
          body: JSON.stringify({ token, password }),
        });
        clearOperationalSession();
        setToken('');
        setPassword('');
        setConfirmPassword('');
      }
      setDone(true);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Permintaan gagal. Coba lagi.');
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="grid min-h-dvh place-items-center bg-[#f0f7f6] px-5 py-10">
      <section className="w-full max-w-md rounded-2xl border border-teal-100 bg-white p-6 shadow-sm sm:p-8">
        <h1 className="mb-5 text-2xl font-bold text-slate-900">
          {request ? 'Lupa Kata Sandi' : 'Buat Kata Sandi Baru'}
        </h1>

        {done ? (
          <AlertBanner tone="success">
            {request ? sentNotice : 'Kata sandi sudah diperbarui. Silakan masuk kembali.'}
          </AlertBanner>
        ) : !request && ready && !token ? (
          <p className="text-sm text-slate-700">
            Tautan reset tidak lengkap. <Link href="/forgot-password" className="font-semibold text-[#0d9488] underline">Minta tautan baru</Link>.
          </p>
        ) : request || ready ? (
          <form onSubmit={submit} className="flex flex-col gap-4">
            {message && <AlertBanner tone="error">{message}</AlertBanner>}
            {request ? (
              review ? (
                <>
                  <p className="text-sm text-slate-700">Kirim tautan pemulihan ke alamat ini?</p>
                  <p className="break-all rounded-lg bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-900">{email}</p>
                  <div className="flex gap-3">
                    <Button type="button" variant="outline" disabled={pending} onClick={() => { setReview(false); setMessage(''); }}>Ubah Email</Button>
                    <Button type="submit" isLoading={pending}>Kirim Tautan</Button>
                  </div>
                </>
              ) : (
                <>
                  <p className="text-sm text-slate-700">Masukkan email yang Anda gunakan untuk mendaftar.</p>
                  <InputField
                    id="recovery-email"
                    name="email"
                    label="Alamat Email"
                    type="email"
                    autoComplete="email"
                    required
                    maxLength={150}
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                  />
                  <Button type="submit">Lanjutkan</Button>
                </>
              )
            ) : (
              <>
                <PasswordField id="reset-password" name="password" label="Kata Sandi Baru"
                  autoComplete="new-password" required value={password} onChange={(event) => setPassword(event.target.value)} />
                <PasswordField id="reset-confirm" name="confirmPassword" label="Konfirmasi Kata Sandi"
                  autoComplete="new-password" required value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} />
                <Button type="submit" isLoading={pending}>Simpan Kata Sandi</Button>
                <Link href="/forgot-password" className="text-sm font-semibold text-[#0d9488] hover:underline">Minta tautan baru</Link>
              </>
            )}
          </form>
        ) : <p role="status" className="text-sm text-slate-700">Menyiapkan formulir…</p>}

        <Link href="/login" className="mt-5 inline-block text-sm font-semibold text-[#0d9488] hover:underline">
          Kembali ke halaman masuk
        </Link>
      </section>
    </main>
  );
}

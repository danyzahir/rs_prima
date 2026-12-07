'use client';

import { useState, type FormEvent } from 'react';
import { loginRequest } from '../api/authApi';
import type { LoginResponse } from '../types/auth.types';
import { saveOperationalSession } from '../utils/sessionStorage';

export interface LoginFieldErrors {
  identifier?: string;
  password?: string;
}

export function useLoginForm() {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<LoginFieldErrors>({});
  const [formNotice, setFormNotice] = useState<{ type: 'error' | 'info'; message: string } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  function clearFieldError(field: keyof LoginFieldErrors) {
    if (fieldErrors[field]) {
      setFieldErrors((prev) => ({ ...prev, [field]: undefined }));
    }
  }

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>,
    onAuthenticated?: (data: LoginResponse) => void,
  ) {
    event.preventDefault();
    setFormNotice(null);

    const cleanIdentifier = identifier.trim();
    if (cleanIdentifier.length < 3) {
      setFieldErrors({ identifier: 'Masukkan email atau username minimal 3 karakter.' });
      return;
    }

    setFieldErrors({});
    setIsSubmitting(true);

    try {
      const response = await loginRequest({ identifier: cleanIdentifier, password });
      saveOperationalSession(response.user);
      if (onAuthenticated) {
        onAuthenticated(response);
      }
    } catch (err) {
      setFormNotice({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal memproses permintaan login.',
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  return {
    identifier,
    setIdentifier,
    password,
    setPassword,
    fieldErrors,
    clearFieldError,
    formNotice,
    isSubmitting,
    handleSubmit,
  };
}

'use client';

import React, { useState } from 'react';
import { InputField, type InputFieldProps } from './InputField';

export type PasswordFieldProps = Omit<InputFieldProps, 'type' | 'rightAdornment'>;

export const PasswordField: React.FC<PasswordFieldProps> = (props) => {
  const [visible, setVisible] = useState(false);

  return (
    <InputField
      {...props}
      type={visible ? 'text' : 'password'}
      rightAdornment={
        <button
          type="button"
          onClick={() => setVisible((prev) => !prev)}
          className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md border-none bg-transparent text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          aria-label={visible ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
        >
          {visible ? (
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M17.94 17.94A10.94 10.94 0 0 1 12 20C5 20 1 12 1 12a21.77 21.77 0 0 1 5.06-6.94" />
              <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a21.8 21.8 0 0 1-2.16 3.19" />
              <line x1="1" y1="1" x2="23" y2="23" />
            </svg>
          ) : (
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
              <circle cx="12" cy="12" r="3" />
            </svg>
          )}
        </button>
      }
    />
  );
};

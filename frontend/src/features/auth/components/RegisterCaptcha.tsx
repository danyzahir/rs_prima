'use client';

import { useEffect, useRef, useState } from 'react';
import Script from 'next/script';

interface Turnstile {
  render: (container: HTMLElement, options: {
    sitekey: string;
    action: string;
    language: string;
    size: 'flexible';
    appearance: 'interaction-only';
    callback: (token: string) => void;
    'error-callback': () => void;
    'expired-callback': () => void;
    'timeout-callback': () => void;
  }) => string;
  remove: (id: string) => void;
}

const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() ||
  (process.env.NODE_ENV === 'development' ? '1x00000000000000000000BB' : '');

export function RegisterCaptcha({ onToken }: { onToken: (token: string) => void }) {
  const container = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!ready || !container.current) return;
    const turnstile = (window as Window & { turnstile?: Turnstile }).turnstile;
    if (!turnstile) {
      setFailed(true);
      return;
    }
    function clearToken() {
      onToken('');
    }
    const widget = turnstile.render(container.current, {
      sitekey: siteKey,
      action: 'register',
      language: 'id',
      size: 'flexible',
      appearance: 'interaction-only',
      callback: (token) => {
        onToken(token);
        setFailed(false);
      },
      'expired-callback': clearToken,
      'timeout-callback': clearToken,
      'error-callback': () => {
        clearToken();
        setFailed(true);
      },
    });
    return () => turnstile.remove(widget);
  }, [ready, onToken]);

  if (!siteKey) return <p role="status" className="text-sm text-slate-700">Verifikasi registrasi belum tersedia.</p>;

  return (
    <div aria-label="Verifikasi pendaftaran">
      <Script
        src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
        strategy="afterInteractive"
        onReady={() => setReady(true)}
        onError={() => { onToken(''); setFailed(true); }}
      />
      <div ref={container} />
      {failed && <p role="status" className="text-sm text-rose-700">Verifikasi belum bisa dimuat. Muat ulang halaman untuk mencoba lagi.</p>}
    </div>
  );
}

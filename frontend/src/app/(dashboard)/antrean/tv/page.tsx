'use client';

import { useEffect, useState } from 'react';
import { apiRequest } from '@/lib/apiClient';

interface TVRoom {
  id: number;
  polyclinicName: string;
  roomNumber: string;
  queueCode: string;
}

export default function DisplayTvMonitorPage() {
  const [rooms, setRooms] = useState<TVRoom[] | null>(null);
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    let active = true;
    let pending = false;

    async function refresh() {
      if (pending || document.visibilityState !== 'visible') return;
      pending = true;
      try {
        const data = await apiRequest<TVRoom[]>('/queue/tv', { signal: AbortSignal.timeout(12000) });
        if (active) {
          setRooms(data);
          setOffline(false);
        }
      } catch {
        if (active) setOffline(true);
      } finally {
        pending = false;
      }
    }

    void refresh();
    const timer = window.setInterval(refresh, 5000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);

  return (
    <main className="flex min-h-dvh flex-col gap-6 bg-[#f0f7f6] p-6 md:p-10">
      <h1 className="text-3xl font-bold text-[#0d5c63] md:text-4xl">Antrean RS Prima</h1>
      {offline ? (
        <p role="status" className="text-2xl text-slate-700">Koneksi terputus. Menunggu data antrean.</p>
      ) : !rooms?.length ? (
        <p role="status" className="text-2xl text-slate-700">
          {rooms ? 'Belum ada ruangan yang tersedia.' : 'Memuat antrean…'}
        </p>
      ) : (
        <div className={`grid flex-1 auto-rows-fr gap-5 ${rooms.length > 1 ? 'md:grid-cols-2 xl:grid-cols-3' : ''}`}>
          {rooms.map((room) => (
            <section key={room.id} className="tv-stage" aria-label={`${room.polyclinicName ?? ''} ${room.roomNumber}`.trim()}>
              <div className="tv-stage-content min-w-0">
                <div className="tv-big-code">{room.queueCode || '—'}</div>
                <h2 className="mt-2 text-2xl font-bold break-words md:text-4xl">{room.polyclinicName || room.roomNumber}</h2>
                {room.polyclinicName && <p className="mt-1 text-xl font-semibold text-teal-50 md:text-3xl">{room.roomNumber}</p>}
                {!room.queueCode && <p className="mt-2 text-lg text-teal-50">Belum ada antrean dipanggil</p>}
              </div>
            </section>
          ))}
        </div>
      )}
    </main>
  );
}

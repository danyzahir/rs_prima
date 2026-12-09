'use client';

import Image from 'next/image';
import { useCallback, useState } from 'react';
import { apiRequest } from '@/lib/apiClient';
import { useVisiblePolling } from '@/lib/useVisiblePolling';

interface TVRoom {
  id: number;
  polyclinicName: string;
  roomNumber: string;
  queueCode: string;
  practiceStart?: string;
  upcomingQueueCodes?: string[];
  upcomingPracticeStarts?: string[];
}

export function QueueTvBoard({ presentation = false }: { presentation?: boolean }) {
  const [rooms, setRooms] = useState<TVRoom[] | null>(null);
  const [offline, setOffline] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const data = await apiRequest<TVRoom[]>('/queue/tv', { signal: AbortSignal.timeout(12000) });
      setRooms(data);
      setOffline(false);
      return true;
    } catch {
      setOffline(true);
      return false;
    }
  }, []);
  useVisiblePolling(refresh, 5000);

  if (offline || !rooms?.length) {
    const message = offline ? 'Koneksi terputus. Menunggu data antrean.'
      : rooms ? 'Belum ada ruangan yang tersedia.' : 'Memuat antrean…';
    return <p role="status" className={presentation ? 'text-2xl text-slate-700' : 'text-sm text-slate-700'}>{message}</p>;
  }

  const singleRoom = rooms.length === 1;
  return (
    <div className={`grid gap-5 ${singleRoom ? '' : 'md:grid-cols-2'} ${presentation ? 'flex-1' : ''}`}>
      {rooms.map((room) => (
        <section
          key={room.id}
          className={presentation ? 'tv-room tv-room--presentation' : 'tv-room'}
          aria-label={`${room.polyclinicName ?? ''} ${room.roomNumber}`.trim()}
        >
          <div className="tv-room-layout">
            <div className={`tv-stage ${singleRoom ? 'tv-stage--portrait' : ''}`}>
              <div className="tv-stage-content">
                {room.queueCode ? (
                  <div>
                    <p className="tv-stage-label">Sedang Dipanggil</p>
                    <p className="tv-big-code">{room.queueCode}</p>
                    {room.practiceStart && <p className="tv-stage-session">Jadwal {room.practiceStart} WIB</p>}
                  </div>
                ) : (
                  <p className="tv-stage-waiting">Menunggu panggilan</p>
                )}
                <h2 className="tv-stage-clinic">{room.polyclinicName || room.roomNumber}</h2>
                {room.polyclinicName && <p className="tv-stage-room">{room.roomNumber}</p>}
              </div>
              {singleRoom && (
                <Image className="tv-nurse-portrait" src="/images/tv-nurse-hijab.png" alt="" width={1024} height={1536} sizes="(min-width: 1200px) 23vw, 240px" />
              )}
            </div>
            <div className="tv-next-panel">
              <h3>Antrean Selanjutnya</h3>
              {room.upcomingQueueCodes?.length ? (
                <ol className="tv-next-list" role="list" aria-label="Urutan panggilan berikutnya">
                  {room.upcomingQueueCodes.map((code, index) => (
                    <li key={`${index}-${code}`}>
                      <span aria-hidden="true">{index + 1}</span>
                      <div>
                        <strong>{code}</strong>
                        {room.upcomingPracticeStarts?.[index] && (
                          <small className="tv-next-session">Jadwal {room.upcomingPracticeStarts[index]} WIB</small>
                        )}
                      </div>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="tv-next-empty">Belum ada antrean yang siap dipanggil.</p>
              )}
            </div>
          </div>
        </section>
      ))}
    </div>
  );
}

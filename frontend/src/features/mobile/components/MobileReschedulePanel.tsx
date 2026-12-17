import { useState } from 'react';
import { Button } from '@/components/ui';
import { useQueueStore } from '@/features/queue/store/QueueContext';
import type { BookingRescheduleOffer } from '@/features/queue/types/queue.types';
import { formatJakartaTime, toDisplayDate } from '@/features/queue/utils/patientValidation';

export function MobileReschedulePanel({ bookingId }: { bookingId: string }) {
  const { previewReschedule, confirmReschedule } = useQueueStore();
  const [offer, setOffer] = useState<BookingRescheduleOffer | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function loadOffer() {
    setBusy(true);
    setError('');
    try {
      setOffer(await previewReschedule(bookingId));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Jadwal berikutnya gagal dimuat.');
    } finally {
      setBusy(false);
    }
  }

  async function submitOffer() {
    if (!offer) return;
    setBusy(true);
    setError('');
    try {
      await confirmReschedule(bookingId, offer);
      setOffer(null);
    } catch (err) {
      setOffer(null);
      setError(err instanceof Error ? err.message : 'Jadwal gagal dipindahkan.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="reschedule-title" className="space-y-3 rounded-2xl border border-amber-200 bg-amber-50 p-4">
      <h2 id="reschedule-title" className="text-sm font-bold text-amber-950">Batas check-in sudah lewat</h2>
      {offer ? (
        <>
          <div>
            <p className="text-xs font-semibold text-slate-700">Jadwal berikutnya</p>
            <p className="mt-1 text-sm font-bold text-slate-900">
              <time dateTime={offer.checkInOpensAt === undefined ? `${offer.visitDate}T${offer.practiceStart}+07:00` : new Date(offer.checkInOpensAt).toISOString()}>
                {toDisplayDate(offer.visitDate)} · Check-in mulai pukul {offer.checkInOpensAt === undefined ? `${offer.practiceStart} WIB` : formatJakartaTime(offer.checkInOpensAt)}
              </time>
            </p>
            <p className="mt-1 text-xs text-slate-700">Nomor antrean akan diperbarui. QR tiket tetap sama.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => setOffer(null)}>Batal</Button>
            <Button type="button" size="sm" isLoading={busy} onClick={submitOffer}>Konfirmasi Jadwal Baru</Button>
          </div>
        </>
      ) : (
        <>
          <p className="text-xs text-slate-700">Cek jadwal berikutnya untuk dokter dan poli yang sama.</p>
          {error && <p role="alert" className="text-xs font-semibold text-rose-700">{error}</p>}
          <Button type="button" size="sm" isLoading={busy} onClick={loadOffer}>Ubah Jadwal</Button>
        </>
      )}
    </section>
  );
}

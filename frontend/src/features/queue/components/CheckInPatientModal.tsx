import { DatePicker } from '@/components/ui/DatePicker';
import { useEffect, useState, type FormEvent } from 'react';
import { Button, Card } from '@/components/ui';
import { apiRequest } from '@/lib/apiClient';
import type { BookingQueueRecord, CheckInPatientInput } from '../types/queue.types';
import { todayInJakarta } from '../utils/patientValidation';

interface CheckInPatientModalProps {
  booking: BookingQueueRecord;
  onConfirm: (patient: CheckInPatientInput) => Promise<boolean>;
  onClose: () => void;
}

export function CheckInPatientModal({ booking, onConfirm, onClose }: CheckInPatientModalProps) {
  const [saving, setSaving] = useState(false);
  const [masterResult, setMasterResult] = useState<{ patient: CheckInPatientInput | null; error?: string } | null>(null);
  const shouldLoadMaster = Boolean(booking.identityPending && booking.nik);
  const loadingMaster = shouldLoadMaster && !masterResult;
  const selectedMaster = masterResult?.patient;
  const alreadyCheckedIn = booking.bookingStatus === 'CONFIRMED';
  const genderValue = booking.gender === 'Laki-laki' ? 'L' : booking.gender === 'Perempuan' ? 'P' : '';

  useEffect(() => {
    if (!shouldLoadMaster) return;

    const request = new AbortController();
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(12000)]);
    void apiRequest<{ patient: CheckInPatientInput | null }>(
      `/queue/bookings/${encodeURIComponent(booking.id)}/checkin/master-patient`, { signal },
    ).then((result) => {
      if (!request.signal.aborted) setMasterResult(result);
    }).catch((err: unknown) => {
      if (request.signal.aborted) return;
      const error = err instanceof Error && err.constructor === Error
        ? err.message
        : 'Data Master Pasien gagal dimuat. Buka ulang formulir untuk mencoba lagi.';
      setMasterResult({ patient: null, error });
    });
    return () => request.abort();
  }, [booking.id, shouldLoadMaster]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || loadingMaster) return;
    const form = new FormData(event.currentTarget);
    const gender = form.get('gender');
    if (gender !== 'L' && gender !== 'P') return;
    setSaving(true);
    try {
      const saved = await onConfirm({
        fullName: String(form.get('fullName')).trim(),
        nik: String(form.get('nik')).trim(),
        birthDate: String(form.get('birthDate')),
        gender,
        phone: String(form.get('phone')).trim(),
        address: String(form.get('address')).trim(),
      });
      if (saved) onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="checkin-patient-title">
      <Card className="modal-card">
        <div className="modal-head">
          <h3 id="checkin-patient-title">{alreadyCheckedIn ? 'Lengkapi Identitas Pasien' : 'Identitas Pasien untuk Check-In'}</h3>
        </div>
        <form key={selectedMaster ? 'master' : 'profile'} onSubmit={submit} className="admin-modal-form">
          <p className="text-sm text-slate-600">Cocokkan identitas pasien dengan kartu identitas untuk tiket {booking.queueCode}.</p>
          {loadingMaster && <p role="status" className="text-sm text-slate-600">Memuat data Master Pasien…</p>}
          {masterResult?.error && <p role="alert" className="text-sm text-rose-700">{masterResult.error}</p>}
          {selectedMaster && <p role="status" className="text-sm font-semibold text-teal-800">Isian diambil dari Master Pasien.</p>}
          <fieldset className="contents" disabled={loadingMaster || saving}>
            <label className="dash-field">Nama Lengkap
              <input name="fullName" className="dash-input" defaultValue={selectedMaster?.fullName ?? booking.patientName} required minLength={2} maxLength={150} />
            </label>
            <div className="bk-fields-2">
              <label className="dash-field">NIK
                <input name="nik" className="dash-input" defaultValue={selectedMaster?.nik ?? booking.nik} inputMode="numeric" pattern="[0-9]{16}" required maxLength={16} />
              </label>
              <label className="dash-field">Tanggal Lahir
                <DatePicker name="birthDate" className="dash-input" defaultValue={selectedMaster?.birthDate ?? booking.birthDate} required max={todayInJakarta()} />
              </label>
            </div>
            <div className="bk-fields-2">
              <label className="dash-field">Jenis Kelamin
                <select name="gender" className="dash-input" required defaultValue={selectedMaster?.gender ?? genderValue}>
                  <option value="">Pilih</option>
                  <option value="L">Laki-laki</option>
                  <option value="P">Perempuan</option>
                </select>
              </label>
              <label className="dash-field">Nomor Telepon / WhatsApp (opsional)
                <input name="phone" className="dash-input" type="tel" defaultValue={selectedMaster?.phone ?? booking.phone} minLength={10} maxLength={20} />
              </label>
            </div>
            <label className="dash-field">Alamat (opsional)
              <input name="address" className="dash-input" defaultValue={selectedMaster?.address ?? booking.address} maxLength={500} />
            </label>
          </fieldset>
          <div className="modal-actions">
            <Button type="button" size="sm" variant="outline" disabled={saving} onClick={onClose}>Batal</Button>
            <Button type="submit" size="sm" variant="primary" disabled={saving || loadingMaster}>
              {saving ? 'Memproses…' : alreadyCheckedIn ? 'Simpan Identitas' : 'Konfirmasi Check-In'}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}

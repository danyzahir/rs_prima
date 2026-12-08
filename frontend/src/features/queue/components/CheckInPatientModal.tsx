import { DatePicker } from '@/components/ui/DatePicker';
import { useState, type FormEvent } from 'react';
import { Button, Card } from '@/components/ui';
import type { BookingQueueRecord, CheckInPatientInput } from '../types/queue.types';
import { todayInJakarta } from '../utils/patientValidation';

interface CheckInPatientModalProps {
  booking: BookingQueueRecord;
  onConfirm: (patient: CheckInPatientInput) => Promise<boolean>;
  onClose: () => void;
}

export function CheckInPatientModal({ booking, onConfirm, onClose }: CheckInPatientModalProps) {
  const [saving, setSaving] = useState(false);
  const alreadyCheckedIn = booking.bookingStatus === 'CONFIRMED';

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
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
        <form onSubmit={submit} className="admin-modal-form">
          <p className="text-sm text-slate-600">Cocokkan identitas pasien dengan kartu identitas untuk tiket {booking.queueCode}.</p>
          <label className="dash-field">Nama Lengkap
            <input name="fullName" className="dash-input" defaultValue={booking.patientName} required minLength={2} maxLength={150} />
          </label>
          <div className="bk-fields-2">
            <label className="dash-field">NIK
              <input name="nik" className="dash-input" inputMode="numeric" pattern="[0-9]{16}" required maxLength={16} />
            </label>
            <label className="dash-field">Tanggal Lahir
              <DatePicker name="birthDate" className="dash-input" required max={todayInJakarta()} />
            </label>
          </div>
          <div className="bk-fields-2">
            <label className="dash-field">Jenis Kelamin
              <select name="gender" className="dash-input" required defaultValue="">
                <option value="">Pilih</option>
                <option value="L">Laki-laki</option>
                <option value="P">Perempuan</option>
              </select>
            </label>
            <label className="dash-field">Nomor Telepon
              <input name="phone" className="dash-input" type="tel" required minLength={10} maxLength={20} />
            </label>
          </div>
          <label className="dash-field">Alamat (opsional)
            <input name="address" className="dash-input" maxLength={500} />
          </label>
          <div className="modal-actions">
            <Button type="button" size="sm" variant="outline" disabled={saving} onClick={onClose}>Batal</Button>
            <Button type="submit" size="sm" variant="primary" disabled={saving}>
              {saving ? 'Memproses…' : alreadyCheckedIn ? 'Simpan Identitas' : 'Konfirmasi Check-In'}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}

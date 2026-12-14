import { DatePicker } from '@/components/ui/DatePicker';
import React from 'react';
import type { PatientIdentity } from '@/features/auth/types/auth.types';
import type { BookingQueueRecord } from '@/features/queue/types/queue.types';
import { sanitizeDigits, todayInJakarta } from '@/features/queue/utils/patientValidation';
import { CANCEL_REASONS, getBookingNotificationId, getStatusBadge } from '../types';
import { ChevronRightIcon, QrCodeSvg } from './MobileIcons';

export const MobileQrZoomModal: React.FC<{
  ticket: BookingQueueRecord;
  onClose: () => void;
}> = ({ ticket, onClose }) => (
  <div
    onClick={onClose}
    className="absolute inset-0 z-30 bg-slate-900/70 backdrop-blur-[2px] flex items-center justify-center p-5"
  >
    <div
      onClick={(e) => e.stopPropagation()}
      className="w-full max-w-[320px] bg-white rounded-3xl p-5 shadow-2xl text-center space-y-3"
    >
      <div>
        <p className="text-[11px] font-bold text-[#0d9488] uppercase tracking-wider">
          QR Tiket Antrean
        </p>
        <h3 className="text-[24px] font-black text-[#065f46] mt-0.5">{ticket.queueCode}</h3>
        <p className="text-[12px] font-mono break-all text-slate-700">{ticket.bookingCode}</p>
      </div>
      <div className="mx-auto w-[210px] h-[210px] rounded-2xl border-2 border-slate-200 p-3 bg-white">
        <QrCodeSvg value={ticket.bookingCode} />
      </div>
      <p className="text-[11.5px] text-slate-500">
        {ticket.bookingStatus === 'CONFIRMED'
          ? 'Check-in sudah tercatat.'
          : `Tunjukkan QR ini ke petugas ${ticket.counterNumber ?? 'loket'}. Kode di atas bisa diketik jika QR tidak terbaca.`}
      </p>
      <button
        type="button"
        onClick={onClose}
        className="w-full h-10 rounded-xl bg-gradient-to-r from-[#065f46] via-[#0d9488] to-[#10b981] text-white text-[13px] font-bold"
      >
        Tutup
      </button>
    </div>
  </div>
);

export const MobileNotificationModal: React.FC<{
  bookings: BookingQueueRecord[];
  readNotifIds: string[];
  onMarkAllRead: () => void;
  onSelectBooking: (b: BookingQueueRecord) => void;
  onClose: () => void;
}> = ({ bookings, readNotifIds, onMarkAllRead, onSelectBooking, onClose }) => (
  <div
    onClick={onClose}
    className="absolute inset-0 z-30 bg-slate-900/45 backdrop-blur-[2px] flex items-start justify-center p-4 pt-14"
  >
    <div
      onClick={(e) => e.stopPropagation()}
      className="w-full max-w-[366px] bg-white rounded-3xl border border-slate-100 shadow-2xl overflow-hidden"
    >
      <div className="px-4 pt-4 pb-3 border-b border-slate-100 flex items-center justify-between gap-2 bg-white">
        <div>
          <h3 className="text-[15.5px] font-extrabold text-slate-900">Notifikasi Antrean</h3>
          <p className="text-[11.5px] text-slate-500 mt-0.5">Ketuk item untuk membuka tiket Anda</p>
        </div>
        <button
          type="button"
          onClick={onMarkAllRead}
          className="inline-flex h-9 min-w-[108px] shrink-0 items-center justify-center whitespace-nowrap rounded-full bg-gradient-to-r from-[#065f46] via-[#0f766e] to-[#047857] px-3 text-[11px] font-extrabold text-white shadow-sm transition hover:brightness-110 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
        >
          Tandai dibaca
        </button>
      </div>

      <div className="max-h-[380px] overflow-y-auto divide-y divide-slate-100">
        {bookings.length === 0 ? (
          <div className="p-8 text-center text-[12.5px] text-slate-500">
            Belum ada notifikasi booking saat ini.
          </div>
        ) : (
          bookings.map((b) => {
            const isUnread = !readNotifIds.includes(getBookingNotificationId(b));
            const isCancelled = b.bookingStatus === 'CANCELLED';
            const isDone = b.queueStatus === 'DONE';
            const statusTextCls = isCancelled
              ? 'text-rose-600'
              : isDone
                ? 'text-slate-500'
                : 'text-[#0d9488]';
            const badgeLabel = b.queueStatus === 'CHECKED_IN' ? 'Check-in berhasil'
              : b.rescheduledAt && b.bookingStatus === 'BOOKED' ? 'Jadwal dipindahkan' : getStatusBadge(b).label;
            return (
              <button
                key={b.id}
                type="button"
                onClick={() => onSelectBooking(b)}
                className={`w-full text-left px-4 py-3.5 flex items-center gap-3 transition hover:bg-slate-50 ${
                  isUnread ? 'bg-slate-50/70' : 'bg-white'
                }`}
              >
                <div
                  className={`w-12 py-1 border-r border-slate-200 pr-2 flex flex-col items-center justify-center shrink-0 ${statusTextCls}`}
                >
                  <span className="text-[13px] font-black leading-none">{b.queueCode}</span>
                  <span className="text-[9px] font-bold mt-1 text-slate-400">{b.patientType}</span>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className={`text-[10.5px] font-bold ${statusTextCls}`}>{badgeLabel}</span>
                    {isUnread && <span className="w-1.5 h-1.5 rounded-full bg-[#0d9488] shrink-0" />}
                  </div>
                  <p className="text-[13px] font-bold text-slate-900 truncate mt-1">
                    {b.polyclinicName} ({b.roomNumber})
                  </p>
                  <p className="text-[11px] text-slate-500 truncate mt-0.5">
                    {b.doctorName} • {b.visitDate} ({b.sessionName})
                  </p>
                </div>
                <ChevronRightIcon className="w-4 h-4 text-slate-400 shrink-0" />
              </button>
            );
          })
        )}
      </div>

      <div className="p-3 bg-white border-t border-slate-100">
        <button
          type="button"
          onClick={onClose}
          className="w-full h-10 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-[12.5px] font-bold transition"
        >
          Tutup
        </button>
      </div>
    </div>
  </div>
);

export const MobileCancelBookingModal: React.FC<{
  target: BookingQueueRecord;
  cancelReason: string;
  onChangeReason: (r: string) => void;
  onConfirm: () => void;
  onClose: () => void;
}> = ({ target, cancelReason, onChangeReason, onConfirm, onClose }) => (
  <div className="absolute inset-0 z-30 bg-slate-900/60 backdrop-blur-[2px] flex items-center justify-center p-4">
    <div className="w-full max-w-[342px] bg-white rounded-2xl p-4 shadow-xl space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-[15px] font-extrabold text-slate-900">Batalkan Booking?</h3>
        <button type="button" onClick={onClose} className="text-slate-400 font-bold text-lg leading-none">
          ×
        </button>
      </div>
      <p className="text-[12px] text-slate-500">
        Antrean <span className="font-bold text-slate-800">{target.queueCode}</span> (
        {target.polyclinicName}) akan dibatalkan. Pilih alasan:
      </p>
      <div className="space-y-1.5">
        {CANCEL_REASONS.map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => onChangeReason(r)}
            className={`w-full text-left px-3 py-2 rounded-xl border text-[12px] font-medium ${
              cancelReason === r
                ? 'border-[#0b878a] bg-[#f0fdfa] text-[#0d5c63] font-bold'
                : 'border-slate-200 text-slate-700'
            }`}
          >
            {r}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2 pt-1">
        <button
          type="button"
          onClick={onClose}
          className="h-10 rounded-xl border border-slate-300 text-[12.5px] font-bold text-slate-700"
        >
          Kembali
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className="h-10 rounded-xl bg-rose-600 text-white text-[12.5px] font-bold"
        >
          Ya, Batalkan
        </button>
      </div>
    </div>
  </div>
);

export const MobileProfileModal: React.FC<{
  profNotice: string | null;
  profName: string;
  onChangeProfName: (v: string) => void;
  identity: PatientIdentity;
  onChangeIdentity: (identity: PatientIdentity) => void;
  profEmail: string;
  onChangeProfEmail: (v: string) => void;
  saving: boolean;
  profPass: string;
  onChangeProfPass: (v: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
}> = ({
  profNotice,
  profName,
  onChangeProfName,
  identity,
  onChangeIdentity,
  profEmail,
  onChangeProfEmail,
  saving,
  profPass,
  onChangeProfPass,
  onSubmit,
  onClose,
}) => (
  <div className="absolute inset-0 z-30 bg-slate-900/60 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-4">
    <form
      onSubmit={onSubmit}
      className="w-full max-w-[360px] max-h-full overflow-y-auto bg-white rounded-2xl p-4 shadow-xl space-y-3"
    >
      <div className="flex items-center justify-between">
        <h3 className="text-[15px] font-extrabold text-slate-900">Data Diri & Profil</h3>
        <button type="button" onClick={onClose} className="text-slate-400 font-bold text-lg leading-none">
          ×
        </button>
      </div>
      {profNotice && (
        <p role="status" className="text-[12px] font-semibold text-rose-600">
          {profNotice}
        </p>
      )}
      <div>
        <label className="block text-[11.5px] font-bold text-slate-600 mb-1">Nama Lengkap</label>
        <input
          type="text"
          value={profName}
          onChange={(e) => onChangeProfName(e.target.value)}
          className="w-full h-10 rounded-xl border border-slate-300 px-3 text-[13px]"
        />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label htmlFor="profile-nik" className="block text-[11.5px] font-bold text-slate-600 mb-1">NIK (16 Digit)</label>
          <input
            id="profile-nik"
            inputMode="numeric"
            value={identity.nik}
            onChange={(e) => onChangeIdentity({ ...identity, nik: sanitizeDigits(e.target.value, 16) })}
            className="w-full h-10 rounded-xl border border-slate-300 px-3 text-[12.5px] font-mono"
          />
        </div>
        <div>
          <label htmlFor="profile-phone" className="block text-[11.5px] font-bold text-slate-600 mb-1">Nomor Telepon</label>
          <input
            id="profile-phone"
            type="tel"
            autoComplete="tel-national"
            value={identity.phone}
            onChange={(e) => onChangeIdentity({ ...identity, phone: sanitizeDigits(e.target.value, 13) })}
            className="w-full h-10 rounded-xl border border-slate-300 px-3 text-[12.5px]"
          />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="flex min-w-0 flex-col gap-1 text-[11.5px] font-bold text-slate-600">
          Tanggal Lahir
          <DatePicker value={identity.birthDate} max={todayInJakarta()}
            onChange={(value) => onChangeIdentity({ ...identity, birthDate: value })}
            className="w-full h-10 rounded-xl border border-slate-300 px-2 text-[12.5px]"
          />
        </label>
        <label className="block text-[11.5px] font-bold text-slate-600">
          Jenis Kelamin
          <select value={identity.gender}
            onChange={(e) => {
              const gender = e.target.value;
              if (gender === '' || gender === 'L' || gender === 'P') onChangeIdentity({ ...identity, gender });
            }}
            className="mt-1 w-full h-10 rounded-xl border border-slate-300 px-2 text-[12.5px]"
          >
            <option value="">Pilih</option>
            <option value="L">Laki-laki</option>
            <option value="P">Perempuan</option>
          </select>
        </label>
      </div>
      <div>
        <label className="block text-[11.5px] font-bold text-slate-600 mb-1">Email</label>
        <input
          type="email"
          value={profEmail}
          onChange={(e) => onChangeProfEmail(e.target.value)}
          className="w-full h-10 rounded-xl border border-slate-300 px-3 text-[13px]"
        />
      </div>
      <div>
        <label className="block text-[11.5px] font-bold text-slate-600 mb-1">Alamat</label>
        <input
          type="text"
          value={identity.address}
          maxLength={500}
          onChange={(e) => onChangeIdentity({ ...identity, address: e.target.value })}
          placeholder="Alamat domisili"
          className="w-full h-10 rounded-xl border border-slate-300 px-3 text-[13px]"
        />
      </div>
      <div>
        <label className="block text-[11.5px] font-bold text-slate-600 mb-1">
          Kata Sandi Baru (Opsional)
        </label>
        <input
          type="password"
          value={profPass}
          onChange={(e) => onChangeProfPass(e.target.value)}
          placeholder="Minimal 8 karakter"
          className="w-full h-10 rounded-xl border border-slate-300 px-3 text-[13px]"
        />
      </div>
      <div className="grid grid-cols-2 gap-2 pt-1">
        <button
          type="button"
          onClick={onClose}
          className="h-10 rounded-xl border border-slate-300 text-[12.5px] font-bold text-slate-700"
        >
          Batal
        </button>
        <button
          type="submit"
          disabled={saving}
          className="h-10 rounded-xl bg-gradient-to-r from-[#065f46] via-[#0d9488] to-[#10b981] text-white text-[12.5px] font-bold"
        >
          {saving ? 'Menyimpan…' : 'Simpan'}
        </button>
      </div>
    </form>
  </div>
);

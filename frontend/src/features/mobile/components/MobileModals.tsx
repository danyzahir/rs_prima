import { DatePicker } from '@/components/ui/DatePicker';
import React from 'react';
import type { PatientIdentity } from '@/features/auth/types/auth.types';
import type { BookingQueueRecord } from '@/features/queue/types/queue.types';
import { sanitizeDigits, todayInJakarta } from '@/features/queue/utils/patientValidation';
import { CANCEL_REASONS, getBookingNotificationId, getStatusBadge, isSessionEndCancellation } from '../types';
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
}> = ({ bookings, readNotifIds, onMarkAllRead, onSelectBooking, onClose }) => {
  const closeButton = React.useRef<HTMLButtonElement>(null);
  const readIds = new Set(readNotifIds);
  const unreadCount = bookings.filter((booking) => !readIds.has(getBookingNotificationId(booking))).length;

  React.useEffect(() => {
    const trigger = document.activeElement;
    closeButton.current?.focus({ preventScroll: true });
    return () => {
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true });
    };
  }, []);

  return (
    <div onClick={onClose} className="absolute inset-0 z-30 flex items-start justify-end p-3 pt-14">
      <section
        role="dialog"
        aria-labelledby="patient-notifications-heading"
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.stopPropagation();
            onClose();
          }
        }}
        className="flex max-h-full w-full max-w-[390px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_12px_30px_rgba(15,23,42,0.12)]"
      >
        <header className="flex shrink-0 items-center justify-between gap-2 px-4 pb-1 pt-2.5">
          <h3 id="patient-notifications-heading" className="text-base font-bold text-slate-900">Notifikasi Antrean</h3>
          <button
            ref={closeButton}
            type="button"
            aria-label="Tutup"
            data-guide-target="notif-close"
            onClick={onClose}
            className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-teal-700"
          >
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="m6 6 12 12M18 6 6 18" />
            </svg>
          </button>
        </header>
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 px-4">
          <div className="-mb-px inline-flex items-center gap-1.5 border-b-2 border-slate-900 pb-2.5 pt-2 text-[13px] font-semibold text-slate-900">
            Masuk
            <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-slate-900 px-1.5 text-[11px] font-bold text-white">
              {unreadCount || bookings.length}
            </span>
          </div>
          <button
            type="button"
            onClick={onMarkAllRead}
            disabled={unreadCount === 0}
            className="min-h-11 text-right text-[12px] font-medium text-slate-600 enabled:hover:text-slate-900 enabled:hover:underline disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-teal-700"
          >
            Tandai semua dibaca
          </button>
        </div>

        <div className="min-h-0 max-h-[360px] overflow-y-auto overscroll-contain">
          {bookings.length === 0 ? (
            <p className="px-4 py-7 text-center text-[13px] text-slate-500">Belum ada notifikasi booking saat ini.</p>
          ) : bookings.map((b) => {
            const isUnread = !readIds.has(getBookingNotificationId(b));
            const sessionEnded = isSessionEndCancellation(b);
            const badgeLabel = sessionEnded ? 'Dibatalkan otomatis'
              : b.queueStatus === 'CHECKED_IN' ? 'Check-in berhasil'
              : b.rescheduledAt && b.bookingStatus === 'BOOKED' ? 'Jadwal dipindahkan' : getStatusBadge(b).label;
            return (
              <button
                key={b.id}
                type="button"
                onClick={() => onSelectBooking(b)}
                className={`flex w-full items-start gap-3 border-b border-slate-100 px-4 py-3.5 text-left transition-colors last:border-b-0 hover:bg-slate-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-teal-700 ${
                  isUnread ? 'bg-[#fcfdff]' : 'bg-white'
                }`}
              >
                <span aria-hidden="true" className="relative flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-full border border-teal-200 bg-teal-600 text-xs font-bold tracking-wide text-white">
                  RS
                  {isUnread && <span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-white bg-emerald-500" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] leading-[1.4] text-slate-700">
                    <strong className="font-semibold text-slate-900">{b.queueCode}</strong> · {badgeLabel}
                  </span>
                  <span className="mt-1 block text-[11.5px] leading-relaxed text-slate-600">
                    {b.polyclinicName} · {b.roomNumber} · {b.doctorName} · {b.visitDate} ({b.sessionName})
                  </span>
                  {sessionEnded && (
                    <span className="mt-1 block text-[12px] leading-relaxed text-slate-700">
                      Sesi praktik sudah selesai. Pilih jadwal baru untuk melanjutkan.
                      <span className="mt-1 block font-bold text-teal-700">Booking Lagi</span>
                    </span>
                  )}
                </span>
                <span className="flex shrink-0 flex-col items-center gap-1.5 pt-1">
                  {isUnread && <span className="h-[7px] w-[7px] rounded-full bg-indigo-500" aria-label="Belum dibaca" />}
                  <ChevronRightIcon className="h-3.5 w-3.5 text-slate-400" />
                </span>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
};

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
          <label htmlFor="profile-phone" className="block text-[11.5px] font-bold text-slate-600 mb-1">WhatsApp (opsional)</label>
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
          data-guide-explain-only
          disabled={saving}
          className="h-10 rounded-xl bg-gradient-to-r from-[#065f46] via-[#0d9488] to-[#10b981] text-white text-[12.5px] font-bold"
        >
          {saving ? 'Menyimpan…' : 'Simpan'}
        </button>
      </div>
    </form>
  </div>
);

import { DatePicker } from '@/components/ui/DatePicker';
import React from 'react';
import type {
  DoctorItem,
  PatientCategoryType,
  PolyclinicItem,
  SessionName,
} from '@/features/queue/types/queue.types';
import { formatJakartaTime, toDisplayDate, toInputDate } from '@/features/queue/utils/patientValidation';
import { ChevronLeftIcon, ChevronRightIcon } from './MobileIcons';
import { MobileTopHeader } from './MobileTopHeader';

interface MobileBookingTabProps {
  unreadNotifCount: number;
  onOpenNotif: () => void;
  onBack: () => void;
  formError: string | null;
  complaintError: string | null;
  saving: boolean;
  patientType: PatientCategoryType;
  onChangePatientType: (t: PatientCategoryType) => void;
  polyclinics: PolyclinicItem[];
  selectedPoli: PolyclinicItem | null;
  doctorsForPoli: DoctorItem[];
  selectedDoctor: DoctorItem | null;
  onChangePoli: (poliId: number) => void;
  onChangeDoctor: (initials: string) => void;
  visitDate: string;
  onChangeVisitDate: (v: string) => void;
  minVisitDate: string;
  sessionName: SessionName;
  onChangeSessionName: (s: SessionName) => void;
  selectedTimeRange?: string;
  bookingClosesAt?: number;
  complaint: string;
  onChangeComplaint: (c: string) => void;
  remainingQuota: number;
  bookingUnavailable: string | null;
  nextSchedule?: { label: string; onSelect: () => void };
  onSubmit: (e: React.FormEvent) => void;
}

export const MobileBookingTab: React.FC<MobileBookingTabProps> = ({
  unreadNotifCount,
  onOpenNotif,
  onBack,
  formError,
  complaintError,
  saving,
  patientType,
  onChangePatientType,
  polyclinics,
  selectedPoli,
  doctorsForPoli,
  selectedDoctor,
  onChangePoli,
  onChangeDoctor,
  visitDate,
  onChangeVisitDate,
  minVisitDate,
  sessionName,
  onChangeSessionName,
  selectedTimeRange,
  bookingClosesAt,
  complaint,
  onChangeComplaint,
  remainingQuota,
  bookingUnavailable,
  nextSchedule,
  onSubmit,
}) => (
  <div>
    <MobileTopHeader
      title="Booking Rawat Jalan"
      subtitle="Kategori, Poli, Dokter & Keluhan"
      onBack={onBack}
      onOpenNotif={onOpenNotif}
      unreadNotifCount={unreadNotifCount}
    />

    <div className="px-4 pt-4">
      {formError && (
        <p role="status" className="mb-3 text-[12.5px] font-semibold text-rose-700">
          {formError}
        </p>
      )}

      <form
        onSubmit={onSubmit}
        className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-4"
      >
        <div>
          <h2 className="text-[14px] font-extrabold text-[#065f46] mb-2.5">
            Kategori Pelayanan Pasien
          </h2>
          <div className="grid grid-cols-2 gap-2.5">
            {(['UMUM', 'VIP'] as PatientCategoryType[]).map((cat) => {
              const active = patientType === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => onChangePatientType(cat)}
                  className={`p-3 rounded-xl border-[1.5px] text-left transition ${
                    active ? 'border-[#0d9488] bg-[#f0fdfa]' : 'border-slate-200 bg-white'
                  }`}
                >
                  <span
                    className={`inline-block px-2.5 py-0.5 rounded-md text-[10.5px] font-extrabold ${
                      active
                        ? 'bg-gradient-to-r from-[#065f46] via-[#0d9488] to-[#10b981] text-white'
                        : 'bg-slate-100 text-[#065f46]'
                    }`}
                  >
                    {cat}
                  </span>
                  <p className="text-[13px] font-bold text-[#065f46] mt-2">
                    {cat === 'UMUM' ? 'Pasien Reguler' : 'Eksekutif VIP'}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {cat === 'UMUM' ? 'Poli standar' : 'Prioritas loket'}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        <div className="h-px bg-slate-200" />

        <div className="space-y-3">
          <h2 className="text-[14px] font-extrabold text-[#065f46]">Poliklinik, Dokter & Jadwal</h2>

          <div>
            <label className="block text-[12px] font-bold text-slate-800 mb-1">
              Poliklinik Tujuan *
            </label>
            <select
              value={selectedPoli?.id || ''}
              onChange={(e) => onChangePoli(Number(e.target.value))}
              className="w-full h-10 rounded-xl border border-slate-300 bg-white px-3 text-[13px] font-medium text-slate-800 outline-none focus:border-[#0d9488]"
            >
              {polyclinics.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.roomNumber})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label htmlFor="booking-date" className="block text-[12px] font-bold text-slate-800 mb-1">
                Tanggal Kunjungan *
              </label>
              <DatePicker
                id="booking-date"
                value={toInputDate(visitDate)}
                onChange={(value) => onChangeVisitDate(toDisplayDate(value))}
                min={minVisitDate}
                className="w-full h-10 rounded-xl border border-slate-300 bg-white px-2.5 text-[12.5px] font-medium text-slate-800 outline-none focus:border-[#0d9488]"
              />
            </div>
            <div>
              <label htmlFor="booking-session" className="block text-[12px] font-bold text-slate-800 mb-1">
                Sesi Praktik *
              </label>
              <select
                id="booking-session"
                value={sessionName}
                onChange={(e) => onChangeSessionName(e.target.value as SessionName)}
                className="w-full h-10 rounded-xl border border-slate-300 bg-white px-2.5 text-[12.5px] font-medium text-slate-800 outline-none focus:border-[#0d9488]"
              >
                <option value="PAGI">PAGI</option>
                <option value="SIANG">SIANG</option>
                <option value="SORE">SORE</option>
              </select>
            </div>
          </div>

          {selectedTimeRange && <p className="text-xs font-semibold text-[#065f46]">Jam praktik {selectedTimeRange}</p>}
          {bookingClosesAt !== undefined && (
            <p className="text-xs text-slate-600">Booking sebelum {formatJakartaTime(bookingClosesAt)}</p>
          )}

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-[12px] font-bold text-slate-800">Pilih Dokter Praktik *</label>
              {selectedDoctor && !bookingUnavailable && (
                <span className="text-[11px] font-bold text-[#065f46]">
                  Sisa {remainingQuota} kuota
                </span>
              )}
            </div>
            {bookingUnavailable && (
              <p role="status" className="text-[12px] text-slate-600">
                {bookingUnavailable}
              </p>
            )}
            {nextSchedule && (
              <button
                type="button"
                onClick={nextSchedule.onSelect}
                className="my-2 min-h-9 rounded-full bg-[#065f46] px-3 text-xs font-bold text-white hover:bg-[#0f766e] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
              >
                {nextSchedule.label}
              </button>
            )}
            <div className="space-y-2">
              {doctorsForPoli.map((doc) => {
                const active = selectedDoctor?.initials === doc.initials;
                return (
                  <button
                    key={doc.initials}
                    type="button"
                    onClick={() => onChangeDoctor(doc.initials)}
                    className={`w-full p-2.5 rounded-xl border-[1.5px] flex items-center justify-between gap-2.5 text-left transition ${
                      active ? 'border-[#0d9488] bg-[#f0fdfa]' : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-[13px] font-bold text-[#065f46] truncate">{doc.fullName}</p>
                      <p className="text-[11px] text-slate-500 truncate">{doc.specialization}</p>
                    </div>
                    <span
                      className={`w-10 h-6 rounded-lg text-[11px] font-extrabold flex items-center justify-center shrink-0 ${
                        active
                          ? 'bg-gradient-to-r from-[#065f46] via-[#0d9488] to-[#10b981] text-white'
                          : 'bg-slate-100 text-[#065f46]'
                      }`}
                    >
                      {doc.initials}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label htmlFor="booking-complaint" className="block text-[12px] font-bold text-slate-800 mb-1">
              Keluhan Medis Awal *
            </label>
            <textarea
              id="booking-complaint"
              rows={2}
              value={complaint}
              onChange={(e) => onChangeComplaint(e.target.value)}
              aria-required="true"
              aria-invalid={Boolean(complaintError)}
              aria-describedby={complaintError ? 'booking-complaint-error' : undefined}
              placeholder="Contoh: Kontrol tekanan darah rutin dan keluhan nyeri lambung..."
              className="w-full rounded-xl border border-slate-300 bg-white p-2.5 text-[12.5px] text-slate-800 outline-none focus:border-[#0d9488]"
            />
            {complaintError && (
              <p id="booking-complaint-error" role="alert" className="mt-1 text-[12.5px] font-semibold text-rose-700">
                {complaintError}
              </p>
            )}
          </div>

          <div className="grid grid-cols-[1fr_1.6fr] gap-2.5 pt-1">
            <button
              type="button"
              onClick={onBack}
              className="h-11 rounded-xl border border-slate-300 bg-white text-[13px] font-bold text-slate-800 inline-flex items-center justify-center gap-1.5 active:scale-[0.98]"
            >
              <ChevronLeftIcon className="w-4 h-4 text-slate-600" />
              <span>Kembali</span>
            </button>
            <button
              type="submit"
              disabled={saving || !!bookingUnavailable}
              className="h-11 rounded-xl bg-gradient-to-r from-[#065f46] via-[#0d9488] to-[#10b981] text-white text-[13px] font-bold shadow-sm inline-flex items-center justify-center gap-1.5 active:scale-[0.98] disabled:opacity-50"
            >
              <span>{saving ? 'Menyimpan…' : 'Konfirmasi Booking'}</span>
              <ChevronRightIcon className="w-4 h-4" />
            </button>
          </div>
        </div>
      </form>
    </div>
  </div>
);

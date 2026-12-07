import { useState } from 'react';
import type { MasterScheduleRecord } from '@/features/admin/types/admin.types';
import type {
  PatientCategoryType,
  PolyclinicItem,
  SessionName,
} from '@/features/queue/types/queue.types';
import { toDisplayDate } from '@/features/queue/utils/patientValidation';
import { ChevronRightIcon } from './MobileIcons';
import { MobileTopHeader } from './MobileTopHeader';

interface MobileJadwalViewProps {
  dateRange: string;
  unreadNotifCount: number;
  onBack: () => void;
  onOpenNotif: () => void;
  schedules: MasterScheduleRecord[];
  scheduleNotice: string | null;
  polyclinics: PolyclinicItem[];
  getQuotaStats: (
    cat: PatientCategoryType,
    doctorInitials: string,
    visitDate: string,
    sessionName: SessionName,
  ) => { total: number; booked: number; remaining: number };
  onBookSchedule: (poliId: number, docInitials: string, session: SessionName, date: string) => void;
}

export function MobileJadwalView({
  dateRange,
  unreadNotifCount,
  onBack,
  onOpenNotif,
  schedules,
  scheduleNotice,
  polyclinics,
  getQuotaStats,
  onBookSchedule,
}: MobileJadwalViewProps) {
  const [selectedInitials, setSelectedInitials] = useState<string | null>(null);
  const [sessionFilter, setSessionFilter] = useState<'ALL' | SessionName>('ALL');
  const schedulesByDoctor = new Map<string, MasterScheduleRecord[]>();
  for (const schedule of schedules) {
    const doctorSchedules = schedulesByDoctor.get(schedule.doctorInitials);
    if (doctorSchedules) doctorSchedules.push(schedule);
    else schedulesByDoctor.set(schedule.doctorInitials, [schedule]);
  }
  const doctors = [...schedulesByDoctor.values()].map(([firstSchedule]) => firstSchedule)
    .sort((a, b) => a.doctorName.localeCompare(b.doctorName, 'id'));
  const selectedSchedules = selectedInitials ? schedulesByDoctor.get(selectedInitials) : undefined;
  const filteredSchedules = selectedSchedules?.filter((schedule) => sessionFilter === 'ALL' || schedule.sessionName === sessionFilter) ?? [];

  function handleBack() {
    if (selectedSchedules) setSelectedInitials(null);
    else onBack();
  }

  return (
    <div>
      <MobileTopHeader
        title={selectedSchedules?.[0].doctorName ?? 'Jadwal Dokter'}
        subtitle={dateRange}
        onBack={handleBack}
        onOpenNotif={onOpenNotif}
        unreadNotifCount={unreadNotifCount}
      />

      <div className="px-4 pt-4 space-y-3.5">
        {scheduleNotice || schedules.length === 0 ? (
          <p role="status" className="bg-white rounded-2xl border border-slate-200 p-5 text-center text-[13px] text-slate-500">
            {scheduleNotice ?? 'Belum ada jadwal praktik dalam tujuh hari ke depan.'}
          </p>
        ) : !selectedSchedules ? (
          <ul className="space-y-2.5">
            {doctors.map((doctor) => (
              <li key={doctor.doctorInitials}>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedInitials(doctor.doctorInitials);
                    setSessionFilter('ALL');
                  }}
                  className="flex w-full items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 text-left shadow-sm hover:border-teal-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
                >
                  <span className="min-w-0">
                    <span className="block text-[14px] font-extrabold text-slate-900">{doctor.doctorName}</span>
                    <span className="mt-1 block text-[12px] text-slate-600">
                      {doctor.specialization && doctor.specialization !== doctor.polyclinicName && `${doctor.specialization} • `}
                      {doctor.polyclinicName}
                    </span>
                  </span>
                  <ChevronRightIcon className="h-4 w-4 shrink-0 text-teal-700" />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <>
            <div className="bg-white rounded-xl p-1 border border-slate-200 grid grid-cols-4 gap-1">
              {(['ALL', 'PAGI', 'SIANG', 'SORE'] as const).map((f) => {
                const active = sessionFilter === f;
                return (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setSessionFilter(f)}
                    aria-pressed={active}
                    className={`h-8 rounded-lg text-[11.5px] font-bold transition ${
                      active
                        ? 'bg-gradient-to-r from-[#065f46] via-[#0d9488] to-[#10b981] text-white shadow-sm'
                        : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {f === 'ALL' ? `Semua (${selectedSchedules.length})` : f.charAt(0) + f.slice(1).toLowerCase()}
                  </button>
                );
              })}
            </div>

            <div className="relative pl-5 space-y-3">
              <div className="absolute left-[7px] top-3 bottom-3 w-[3px] bg-slate-300 rounded-full" />
              {filteredSchedules.length === 0 ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-5 text-center text-[13px] text-slate-500">
                  Belum ada jadwal praktik untuk sesi ini dalam tujuh hari ke depan.
                </div>
              ) : (
                filteredSchedules.map((sch) => {
                  const poli = polyclinics.find((p) => p.name === sch.polyclinicName);
                  const qStat = getQuotaStats('UMUM', sch.doctorInitials, sch.practiceDate, sch.sessionName);
                  return (
                    <div key={sch.id} className="relative">
                      <span className="absolute -left-5 top-4 w-4 h-4 rounded-full bg-emerald-50 border-2 border-white flex items-center justify-center shadow-sm">
                        <span className="w-2 h-2 rounded-full bg-emerald-600" />
                      </span>
                      <div className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-sm">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[12px] font-extrabold text-[#065f46]">
                            {toDisplayDate(sch.practiceDate)} • {sch.timeRange}
                          </span>
                          <span className="px-2.5 py-0.5 rounded-full text-[10.5px] font-bold bg-gradient-to-r from-[#065f46] via-[#0d9488] to-[#10b981] text-white">
                            {sch.sessionName}
                          </span>
                        </div>
                        <p className="text-[12px] text-slate-500 mt-0.5">
                          {poli?.name || sch.polyclinicName} • {poli?.roomNumber || sch.roomShort}
                        </p>
                        <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between">
                          <span className="text-[11.5px] font-semibold text-slate-600">
                            Kuota {qStat.booked}/{qStat.total}
                          </span>
                          <button
                            type="button"
                            disabled={!poli}
                            onClick={() => poli && onBookSchedule(poli.id, sch.doctorInitials, sch.sessionName, sch.practiceDate)}
                            className="px-3 py-1 rounded-lg bg-gradient-to-r from-[#065f46] via-[#0d9488] to-[#10b981] text-white text-[11.5px] font-bold inline-flex items-center gap-1 active:scale-95 disabled:opacity-50"
                          >
                            <span>Booking</span>
                            <ChevronRightIcon className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

import { useState } from 'react';
import type { MasterScheduleRecord } from '@/features/admin/types/admin.types';
import type {
  PatientCategoryType,
  PolyclinicItem,
  SessionName,
} from '@/features/queue/types/queue.types';
import { isBookingClosed, toInputDate } from '@/features/queue/utils/patientValidation';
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
    scheduleUid?: string,
  ) => { total: number; booked: number; remaining: number };
  onBookSchedule: (poliId: number, schedule: MasterScheduleRecord) => void;
}

const PRACTICE_DAY_FORMAT = new Intl.DateTimeFormat('id-ID', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  timeZone: 'Asia/Jakarta',
});

function formatPracticeDay(date: string) {
  return PRACTICE_DAY_FORMAT.format(new Date(toInputDate(date)));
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
  const [search, setSearch] = useState('');
  const schedulesByDoctor = new Map<string, MasterScheduleRecord[]>();
  for (const schedule of schedules) {
    const doctorSchedules = schedulesByDoctor.get(schedule.doctorInitials);
    if (doctorSchedules) doctorSchedules.push(schedule);
    else schedulesByDoctor.set(schedule.doctorInitials, [schedule]);
  }
  const query = search.trim().toLowerCase();
  const doctorGroups = [...schedulesByDoctor.values()]
    .filter((group) => !query || group.some((slot) =>
      [slot.doctorName, slot.polyclinicName, slot.specialization].some((field) => field.toLowerCase().includes(query)),
    ))
    .sort(([a], [b]) => a.doctorName.localeCompare(b.doctorName, 'id'));
  const visibleSlots = doctorGroups.reduce((total, group) => total + group.length, 0);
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
        {!selectedSchedules && (
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            aria-label="Cari dokter atau poli"
            data-guide-target="schedule-search"
            placeholder="Cari dokter atau poli"
            className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-500 focus:border-teal-700 focus:outline-none"
          />
        )}
        {scheduleNotice || schedules.length === 0 ? (
          <p role="status" className="text-[13px] text-slate-500">
            {scheduleNotice ?? 'Belum ada jadwal praktik dalam tujuh hari ke depan.'}
          </p>
        ) : !selectedSchedules && doctorGroups.length === 0 ? (
          <p role="status" className="text-[13px] text-slate-600">Tidak ada dokter atau poli yang cocok.</p>
        ) : !selectedSchedules ? (
          <>
            <p className="flex items-baseline gap-2 px-1 text-xs text-slate-600">
              <strong className="font-bold text-slate-900">{doctorGroups.length} dokter</strong>
              <span aria-hidden="true">·</span>
              <span>{visibleSlots} sesi praktik</span>
            </p>
            <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
              {doctorGroups.map(([first, ...otherSessions]) => (
                <li key={first.doctorInitials} className="first:[&>button]:rounded-t-2xl last:[&>button]:rounded-b-2xl">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedInitials(first.doctorInitials);
                      setSessionFilter('ALL');
                    }}
                    className="flex w-full items-center gap-2.5 px-3.5 py-3 text-left hover:bg-slate-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-teal-700"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block break-words text-sm font-bold leading-snug text-slate-900">
                        {first.doctorName}
                      </span>
                      <span className="mt-0.5 block text-xs text-slate-600">{first.polyclinicName}</span>
                      <span className="mt-1.5 block text-xs font-semibold tabular-nums text-[#065f46]">
                        <time dateTime={toInputDate(first.practiceDate)}>{formatPracticeDay(first.practiceDate)}</time>
                        {' · '}{first.timeRange}
                      </span>
                    </span>
                    <span className="shrink-0 text-xs font-medium tabular-nums text-slate-600">{otherSessions.length + 1} sesi</span>
                    <ChevronRightIcon className="h-4 w-4 shrink-0 text-slate-500" />
                  </button>
                </li>
              ))}
            </ul>
          </>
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

            {filteredSchedules.length === 0 ? (
                <p role="status" className="text-[13px] text-slate-500">
                  Belum ada jadwal praktik untuk sesi ini dalam tujuh hari ke depan.
                </p>
            ) : (
              <ol className="space-y-2.5">
                {filteredSchedules.map((sch) => {
                  const poli = polyclinics.find((p) => p.name === sch.polyclinicName);
                  const qStat = getQuotaStats('UMUM', sch.doctorInitials, sch.practiceDate, sch.sessionName, sch.id);
                  const bookingClosed = isBookingClosed(sch.bookingClosesAt);
                  return (
                    <li key={sch.id} className="rounded-2xl border border-slate-200 bg-white p-3.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <time dateTime={toInputDate(sch.practiceDate)} className="text-sm font-bold text-slate-900">
                          {formatPracticeDay(sch.practiceDate)}
                        </time>
                        <span className="shrink-0 text-xs font-semibold capitalize text-[#065f46]">
                          {sch.sessionName.toLowerCase()}
                        </span>
                      </div>
                      <p className="mt-1 text-xs font-medium tabular-nums text-slate-700">{sch.timeRange}</p>
                      <p className="mt-1 break-words text-xs text-slate-600">
                        {poli?.name || sch.polyclinicName} · {poli?.roomNumber || sch.roomShort}
                      </p>
                      <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
                        <span className="text-xs text-slate-600">Kuota umum {qStat.booked}/{qStat.total} terisi</span>
                        <button
                          type="button"
                          disabled={!poli || bookingClosed}
                          onClick={() => poli && onBookSchedule(poli.id, sch)}
                          className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-lg bg-[#065f46] px-3 text-xs font-bold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 disabled:opacity-50"
                        >
                          {bookingClosed ? 'Booking ditutup' : 'Booking'}
                          {!bookingClosed && <ChevronRightIcon className="h-3.5 w-3.5" />}
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </>
        )}
      </div>
    </div>
  );
}

'use client';

import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useAdminStore } from '@/features/admin/store/AdminContext';
import type { MasterDoctorRecord, MasterScheduleRecord } from '@/features/admin/types/admin.types';
import type { SessionName } from '@/features/queue/types/queue.types';
import {
  addDaysToInputDate,
  formatJakartaClock,
  formatJakartaTime,
  toInputDate,
  todayInJakarta,
} from '@/features/queue/utils/patientValidation';
import { usePageSearchListener } from '@/lib/usePageSearch';

const PRACTICE_HOURS: Record<SessionName, string> = {
  PAGI: '08:00 - 12:00',
  SIANG: '13:00 - 16:00',
  SORE: '16:30 - 20:00',
};

const DEFAULT_CUTOFFS = {
  PAGI: { bookingCutoffTime: '11:30', checkInCutoffTime: '11:45' },
  SIANG: { bookingCutoffTime: '15:30', checkInCutoffTime: '15:45' },
  SORE: { bookingCutoffTime: '19:30', checkInCutoffTime: '19:45' },
} satisfies Record<SessionName, { bookingCutoffTime: string; checkInCutoffTime: string }>;

const SESSION_META: Record<SessionName, { hour: string; title: string; range: string }> = {
  PAGI: { hour: '08:00', title: 'Pagi', range: '08:00 – 12:00 WIB' },
  SIANG: { hour: '13:00', title: 'Siang', range: '13:00 – 16:00 WIB' },
  SORE: { hour: '16:30', title: 'Sore', range: '16:30 – 20:00 WIB' },
};

const WEEKDAYS = [
  { iso: 1, short: 'Sen', upper: 'SEN', full: 'Senin' },
  { iso: 2, short: 'Sel', upper: 'SEL', full: 'Selasa' },
  { iso: 3, short: 'Rab', upper: 'RAB', full: 'Rabu' },
  { iso: 4, short: 'Kam', upper: 'KAM', full: 'Kamis' },
  { iso: 5, short: 'Jum', upper: 'JUM', full: 'Jumat' },
  { iso: 6, short: 'Sab', upper: 'SAB', full: 'Sabtu' },
] as const;

const MINI_WEEKDAYS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

const MONTHS_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const SHORT_RANGE_FMT = new Intl.DateTimeFormat('id-ID', {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});

const FULL_DATE_FMT = new Intl.DateTimeFormat('id-ID', {
  weekday: 'long',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

function utcDate(isoDate: string): Date {
  return new Date(`${isoDate}T00:00:00Z`);
}

function isoWeekday(isoDate: string): number {
  const day = utcDate(isoDate).getUTCDay();
  return day === 0 ? 7 : day;
}

function mondayOfWeek(isoDate: string): string {
  const wd = isoWeekday(isoDate);
  // Clicking Sunday previews that week's Mon-Sat or upcoming Monday seamlessly
  return addDaysToInputDate(isoDate, -(wd - 1));
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

const CUTOFF_HOURS = Array.from({ length: 24 }, (_, hour) => pad2(hour));
const CUTOFF_MINUTES = Array.from({ length: 60 }, (_, minute) => pad2(minute));

function CutoffTimeSelect({ label, value, onChange }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const [hour, minute] = value.split(':');
  const pickerId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const pickerRef = useRef<HTMLDivElement>(null);

  const positionPicker = useCallback(() => {
    const picker = pickerRef.current;
    const trigger = triggerRef.current;
    if (!picker || !trigger) return;

    const bounds = trigger.getBoundingClientRect();
    const width = Math.min(Math.max(bounds.width, 168), window.innerWidth - 16);
    const left = Math.min(Math.max(bounds.left, 8), window.innerWidth - width - 8);
    const roomBelow = window.innerHeight - bounds.bottom;
    const above = roomBelow < 200 && bounds.top > roomBelow;
    picker.style.width = `${width}px`;
    picker.style.left = `${left}px`;
    picker.style.top = above ? 'auto' : `${bounds.bottom + 6}px`;
    picker.style.bottom = above ? `${window.innerHeight - bounds.top + 6}px` : 'auto';
  }, []);

  useEffect(() => {
    function repositionOpenPicker() {
      if (pickerRef.current?.matches(':popover-open')) positionPicker();
    }
    window.addEventListener('resize', repositionOpenPicker);
    window.addEventListener('scroll', repositionOpenPicker, true);
    return () => {
      window.removeEventListener('resize', repositionOpenPicker);
      window.removeEventListener('scroll', repositionOpenPicker, true);
    };
  }, [positionPicker]);

  return (
    <div role="group" aria-label={label} className="yc-quota-box">
      <span className="text-[11px] font-extrabold text-slate-600">{label}</span>
      <button
        ref={triggerRef}
        type="button"
        className="yc-editor-input yc-cutoff-trigger"
        aria-label={`${label}, ${value} WIB`}
        popoverTarget={pickerId}
        onClick={positionPicker}
      >
        <span>{value}</span>
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        </svg>
      </button>
      <div
        ref={pickerRef}
        id={pickerId}
        popover="auto"
        className="yc-cutoff-popover"
        onToggle={(event) => {
          if (!event.currentTarget.matches(':popover-open')) return;
          for (const list of event.currentTarget.querySelectorAll('select')) {
            const selected = list.selectedOptions[0];
            if (selected) list.scrollTop = selected.offsetTop - (list.clientHeight - selected.offsetHeight) / 2;
          }
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            event.currentTarget.hidePopover();
            triggerRef.current?.focus();
          }
        }}
      >
        <select aria-label={`${label} · Jam`} size={5} value={hour}
          onChange={(event) => onChange(`${event.target.value}:${minute}`)}>
          {CUTOFF_HOURS.map((option) => <option key={option} value={option}>{option}</option>)}
        </select>
        <select aria-label={`${label} · Menit`} size={5} value={minute}
          onChange={(event) => onChange(`${hour}:${event.target.value}`)}>
          {CUTOFF_MINUTES.map((option) => <option key={option} value={option}>{option}</option>)}
        </select>
      </div>
    </div>
  );
}

function buildMiniCalendarWeeks(year: number, monthIndex: number): { date: string; day: number; outside: boolean; sunday: boolean }[][] {
  const firstOfMonth = `${year}-${pad2(monthIndex + 1)}-01`;
  const startMonday = mondayOfWeek(firstOfMonth);
  const weeks: { date: string; day: number; outside: boolean; sunday: boolean }[][] = [];
  for (let w = 0; w < 6; w++) {
    const row: { date: string; day: number; outside: boolean; sunday: boolean }[] = [];
    for (let d = 0; d < 7; d++) {
      const date = addDaysToInputDate(startMonday, w * 7 + d);
      const parsed = utcDate(date);
      row.push({
        date,
        day: parsed.getUTCDate(),
        outside: parsed.getUTCMonth() !== monthIndex,
        sunday: d === 6,
      });
    }
    // Skip trailing 6th row if completely outside current month
    if (w === 5 && row.every((cell) => cell.outside)) break;
    weeks.push(row);
  }
  return weeks;
}

function relativeWeekBadge(weekStart: string, baseWeekStart: string): string {
  const diffWeeks = Math.round((utcDate(weekStart).getTime() - utcDate(baseWeekStart).getTime()) / (7 * 86_400_000));
  if (diffWeeks === 0) return 'Minggu Ini';
  if (diffWeeks === 1) return 'Minggu Depan';
  if (diffWeeks > 1) return `+${diffWeeks} Minggu`;
  if (diffWeeks === -1) return 'Minggu Lalu';
  return `${diffWeeks} Minggu`;
}

export default function AdminJadwalPage() {
  const {
    schedules,
    polyclinics,
    doctors,
    saveSchedule,
    saveWeeklyPattern,
    ensureWeekSchedules,
    toggleScheduleStatus,
    releaseVipQuota,
  } = useAdminStore();

  const today = todayInJakarta();
  const initialAnchor = isoWeekday(today) === 7 ? addDaysToInputDate(today, 1) : today;
  const baseWeekStart = mondayOfWeek(initialAnchor);

  const [weekStart, setWeekStart] = useState<string>(baseWeekStart);
  const [focusDate, setFocusDate] = useState<string>(initialAnchor);
  const [miniMonth, setMiniMonth] = useState<{ year: number; month: number }>(() => {
    const d = utcDate(initialAnchor);
    return { year: d.getUTCFullYear(), month: d.getUTCMonth() };
  });

  const [search, setSearch] = useState('');
  const [poliFilter, setPoliFilter] = useState('ALL');
  const [sessionFilter, setSessionFilter] = useState<'ALL' | SessionName>('ALL');
  const [patternFilter, setPatternFilter] = useState<'ALL' | 'WEEKLY'>('ALL');
  const [selectedDoctor, setSelectedDoctor] = useState<string>('ALL');
  const [showAllDoctorsList, setShowAllDoctorsList] = useState(false);

  usePageSearchListener(useCallback((q) => setSearch(q), []));

  // Sync mini calendar month whenever weekStart moves into another month
  useEffect(() => {
    const d = utcDate(weekStart);
    setMiniMonth({ year: d.getUTCFullYear(), month: d.getUTCMonth() });
  }, [weekStart]);

  // Automatically materialize recurring weekly schedules when navigating to future weeks
  useEffect(() => {
    void ensureWeekSchedules(addDaysToInputDate(weekStart, 13));
  }, [weekStart, ensureWeekSchedules]);

  const weekEnd = addDaysToInputDate(weekStart, 5);
  const weekColumns = useMemo(
    () =>
      WEEKDAYS.map((wd) => {
        const date = addDaysToInputDate(weekStart, wd.iso - 1);
        return {
          ...wd,
          date,
          dayNum: utcDate(date).getUTCDate(),
          shortDate: SHORT_RANGE_FMT.format(utcDate(date)),
          isToday: date === today,
        };
      }),
    [weekStart, today],
  );

  const activeDoctors = useMemo(() => {
    const activePolis = new Set(polyclinics.filter((p) => p.isActive).map((p) => p.name));
    return doctors.filter((d) => d.isActive && (!d.polyclinicName || activePolis.has(d.polyclinicName)));
  }, [doctors, polyclinics]);

  const poliOptions = useMemo(() => {
    const set = new Set<string>();
    for (const p of polyclinics) {
      if (p.isActive && p.name) set.add(p.name);
    }
    for (const s of schedules) {
      if (s.polyclinicName) set.add(s.polyclinicName);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id'));
  }, [polyclinics, schedules]);

  // Dates with active schedules for mini-calendar indicators
  const activeDatesSet = useMemo(() => {
    const set = new Set<string>();
    for (const s of schedules) {
      if (!s.isActive) continue;
      if (selectedDoctor !== 'ALL' && s.doctorInitials !== selectedDoctor) continue;
      if (poliFilter !== 'ALL' && s.polyclinicName !== poliFilter) continue;
      set.add(toInputDate(s.practiceDate));
    }
    return set;
  }, [schedules, selectedDoctor, poliFilter]);

  // Filtered schedules within the viewed week
  const weekSchedules = useMemo(() => {
    const q = search.trim().toLowerCase();
    return schedules
      .filter((s) => {
        const d = toInputDate(s.practiceDate);
        if (d < weekStart || d > weekEnd) return false;
        if (selectedDoctor !== 'ALL' && s.doctorInitials !== selectedDoctor) return false;
        if (poliFilter !== 'ALL' && s.polyclinicName !== poliFilter) return false;
        if (sessionFilter !== 'ALL' && s.sessionName !== sessionFilter) return false;
        if (patternFilter === 'WEEKLY' && !s.repeatWeekly) return false;
        if (q) {
          const hay = `${s.doctorInitials} ${s.doctorName} ${s.polyclinicName} ${s.specialization} ${s.roomShort}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => a.doctorName.localeCompare(b.doctorName, 'id'));
  }, [schedules, weekStart, weekEnd, selectedDoctor, poliFilter, sessionFilter, patternFilter, search]);

  // Sidebar doctor summary list for the active week
  const sidebarDoctors = useMemo(() => {
    const map = new Map<
      string,
      {
        initials: string;
        fullName: string;
        polyclinicName: string;
        specialization: string;
        roomNumber: string;
        slotCount: number;
        timeHint: string;
      }
    >();

    for (const doc of activeDoctors) {
      if (poliFilter !== 'ALL' && doc.polyclinicName !== poliFilter) continue;
      map.set(doc.initials, {
        initials: doc.initials,
        fullName: doc.fullName,
        polyclinicName: doc.polyclinicName || doc.specialization,
        specialization: doc.specialization,
        roomNumber: doc.roomNumber,
        slotCount: 0,
        timeHint: 'Belum diatur',
      });
    }

    for (const s of schedules) {
      const d = toInputDate(s.practiceDate);
      if (d < weekStart || d > weekEnd || !s.isActive) continue;
      if (poliFilter !== 'ALL' && s.polyclinicName !== poliFilter) continue;
      const existing = map.get(s.doctorInitials);
      const cleanTime = s.timeRange.replace(' WIB', '');
      if (existing) {
        existing.slotCount += 1;
        if (existing.slotCount === 1) existing.timeHint = cleanTime;
      } else {
        map.set(s.doctorInitials, {
          initials: s.doctorInitials,
          fullName: s.doctorName,
          polyclinicName: s.polyclinicName,
          specialization: s.specialization,
          roomNumber: s.roomShort,
          slotCount: 1,
          timeHint: cleanTime,
        });
      }
    }

    const q = search.trim().toLowerCase();
    return [...map.values()]
      .filter((d) => {
        if (!q) return true;
        return `${d.initials} ${d.fullName} ${d.polyclinicName} ${d.specialization}`.toLowerCase().includes(q);
      })
      .sort((a, b) => b.slotCount - a.slotCount || a.fullName.localeCompare(b.fullName, 'id'));
  }, [activeDoctors, schedules, weekStart, weekEnd, poliFilter, search]);

  const visibleSidebarDoctors = showAllDoctorsList ? sidebarDoctors : sidebarDoctors.slice(0, 4);

  // Cell lookup map: `${date}_${sessionName}` -> MasterScheduleRecord[]
  const cellMap = useMemo(() => {
    const m = new Map<string, MasterScheduleRecord[]>();
    for (const s of weekSchedules) {
      const key = `${toInputDate(s.practiceDate)}_${s.sessionName}`;
      const arr = m.get(key);
      if (arr) arr.push(s);
      else m.set(key, [s]);
    }
    return m;
  }, [weekSchedules]);

  // ── Floating Schedule Editor State ──
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingSlot, setEditingSlot] = useState<MasterScheduleRecord | null>(null);
  const [applyScope, setApplyScope] = useState<'WEEKLY_PATTERN' | 'SINGLE_DATE'>('WEEKLY_PATTERN');
  const [editorWeekdays, setEditorWeekdays] = useState<number[]>([]);
  const [repeatWeekly, setRepeatWeekly] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [form, setForm] = useState({
    doctorInitials: '',
    doctorName: '',
    specialization: '',
    polyclinicName: '',
    roomShort: '',
    practiceDate: initialAnchor,
    sessionName: 'PAGI' as SessionName,
    timeRange: PRACTICE_HOURS.PAGI,
    ...DEFAULT_CUTOFFS.PAGI,
    umumTotal: '25',
    vipTotal: '5',
  });

  const weekly = applyScope === 'WEEKLY_PATTERN';
  const occupiedDates = useMemo(() => {
    const dates = new Set<string>();
    if (!editorOpen || !form.doctorInitials) return dates;
    const [start, end] = form.timeRange.match(/\d{2}:\d{2}/g) ?? [];
    if (!start || !end) return dates;
    // Use the full admin list, including inactive slots hidden by calendar filters.
    for (const slot of schedules) {
      if (slot.doctorInitials !== form.doctorInitials) continue;
      const date = toInputDate(slot.practiceDate);
      if (date < weekStart || date > weekEnd) continue;
      const [from, to] = slot.timeRange.match(/\d{2}:\d{2}/g) ?? [];
      if (!from || !to) continue;
      // Weekly edits replace the slot with the same start time. Single edits replace only their own ID.
      if (editingSlot && (weekly ? from === start : slot.id === editingSlot.id)) continue;
      if (from < end && to > start) dates.add(date);
    }
    return dates;
  }, [editorOpen, editingSlot, weekly, weekStart, weekEnd, schedules, form.doctorInitials, form.timeRange]);

  const availableDays = weekColumns.filter((col) => !occupiedDates.has(col.date)).map((col) => col.iso);
  const selectedDays = availableDays.filter((day) => editorWeekdays.includes(day));
  const missingDay = !editingSlot && selectedDays.length === 0;
  const fullWeek = weekly && availableDays.length === 0;
  const scheduleWarning = fullWeek
    ? 'Semua hari sudah terisi untuk sesi ini. Pilih sesi atau minggu lain.'
    : !weekly && occupiedDates.has(form.practiceDate)
      ? `Dokter sudah terjadwal pada ${FULL_DATE_FMT.format(utcDate(form.practiceDate))} (${SESSION_META[form.sessionName].range}). Pilih sesi lain.`
      : null;
  const practiceEnd = form.timeRange.match(/\d{2}:\d{2}/g)?.[1] ?? '';
  const cutoffWarning = form.bookingCutoffTime === '00:00' || form.checkInCutoffTime === '00:00'
    ? 'Pilih jam tutup setelah 00:00 WIB.'
    : form.bookingCutoffTime > form.checkInCutoffTime || form.checkInCutoffTime > practiceEnd
      ? 'Booking harus ditutup paling lambat saat check-in ditutup. Check-in tidak boleh lewat jam selesai praktik.'
      : null;
  const warning = scheduleWarning || saveError;
  const saveDisabled = saving || !form.doctorInitials || missingDay || Boolean(scheduleWarning) ||
    !form.bookingCutoffTime || !form.checkInCutoffTime || Boolean(cutoffWarning);

  // Do not restore a previously selected day after switching to a session where it is occupied.
  useEffect(() => {
    if (!editorOpen || !weekly) return;
    setEditorWeekdays((prev) => {
      const free = prev.filter((day) => !occupiedDates.has(weekColumns[day - 1].date));
      return free.length === prev.length ? prev : free;
    });
  }, [editorOpen, weekly, occupiedDates, weekColumns]);

  useEffect(() => {
    setSaveError(null);
  }, [editorOpen, form, editorWeekdays, repeatWeekly, weekly]);

  useEffect(() => {
    if (saveError) document.getElementById('yc-schedule-warning')?.scrollIntoView({ block: 'nearest' });
  }, [saveError]);

  const loadDoctorSessionPattern = useCallback(
    (
      doc: Pick<MasterDoctorRecord, 'initials' | 'fullName' | 'specialization' | 'polyclinicName' | 'roomNumber'>,
      targetSession: SessionName,
    ) => {
      const matching = schedules.filter((s) => {
        const d = toInputDate(s.practiceDate);
        return (
          s.doctorInitials === doc.initials &&
          s.sessionName === targetSession &&
          s.isActive &&
          d >= weekStart &&
          d <= weekEnd
        );
      });
      const sample = matching[0];
      setForm((prev) => ({
        ...prev,
        doctorInitials: doc.initials,
        doctorName: doc.fullName,
        specialization: doc.specialization,
        polyclinicName: doc.polyclinicName || polyclinics.find((p) => p.isActive)?.name || '',
        roomShort: doc.roomNumber || '',
        sessionName: targetSession,
        timeRange: PRACTICE_HOURS[targetSession],
        ...DEFAULT_CUTOFFS[targetSession],
        umumTotal: sample ? String(sample.umumTotal) : '25',
        vipTotal: sample ? String(sample.vipTotal) : '5',
      }));
      setRepeatWeekly(true);
    },
    [schedules, weekStart, weekEnd, polyclinics],
  );

  function openNewSchedule(prefillDate?: string, prefillSession?: SessionName) {
    setEditingSlot(null);
    setApplyScope('WEEKLY_PATTERN');
    const targetSession = prefillSession || (sessionFilter !== 'ALL' ? sessionFilter : 'PAGI');
    const targetDate = prefillDate || (focusDate >= weekStart && focusDate <= weekEnd ? focusDate : weekStart);
    const targetIso = Math.min(6, isoWeekday(targetDate));

    const preferredDoc =
      (selectedDoctor !== 'ALL' && activeDoctors.find((d) => d.initials === selectedDoctor)) ||
      activeDoctors[0];

    setForm((prev) => ({ ...prev, practiceDate: targetDate }));
    setEditorWeekdays(prefillDate ? [targetIso] : []);
    if (preferredDoc) {
      loadDoctorSessionPattern(preferredDoc, targetSession);
    }
    setEditorOpen(true);
  }

  function openSlotEditor(slot: MasterScheduleRecord) {
    const slotDate = toInputDate(slot.practiceDate);
    setEditingSlot(slot);
    setFocusDate(slotDate);
    setApplyScope('SINGLE_DATE');

    // Also compute all active weekdays this doctor currently has in this week+session
    const siblingDays = Array.from(
      new Set(
        schedules
          .filter((s) => {
            const d = toInputDate(s.practiceDate);
            return (
              s.doctorInitials === slot.doctorInitials &&
              s.sessionName === slot.sessionName &&
              s.isActive &&
              d >= weekStart &&
              d <= weekEnd
            );
          })
          .map((s) => isoWeekday(toInputDate(s.practiceDate)))
          .filter((wd) => wd >= 1 && wd <= 6),
      ),
    ).sort((a, b) => a - b);

    setEditorWeekdays(siblingDays.length > 0 ? siblingDays : [isoWeekday(slotDate)]);
    setRepeatWeekly(Boolean(slot.repeatWeekly));
    setForm({
      doctorInitials: slot.doctorInitials,
      doctorName: slot.doctorName,
      specialization: slot.specialization,
      polyclinicName: slot.polyclinicName,
      roomShort: slot.roomShort,
      practiceDate: slotDate,
      sessionName: slot.sessionName,
      timeRange: slot.timeRange,
      bookingCutoffTime: slot.bookingClosesAt === undefined ? DEFAULT_CUTOFFS[slot.sessionName].bookingCutoffTime : formatJakartaClock(slot.bookingClosesAt),
      checkInCutoffTime: slot.checkInClosesAt === undefined ? DEFAULT_CUTOFFS[slot.sessionName].checkInCutoffTime : formatJakartaClock(slot.checkInClosesAt),
      umumTotal: String(slot.umumTotal),
      vipTotal: String(slot.vipTotal),
    });
    setEditorOpen(true);
  }

  function toggleEditorWeekday(iso: number) {
    setApplyScope('WEEKLY_PATTERN');
    setEditorWeekdays((prev) =>
      prev.includes(iso) ? prev.filter((d) => d !== iso) : [...prev, iso].sort((a, b) => a - b),
    );
  }

  async function handleSaveEditor(e: React.FormEvent) {
    e.preventDefault();
    if (saveDisabled || form.umumTotal === '' || form.vipTotal === '') return;

    setSaving(true);
    let error: string | null;
    if (applyScope === 'WEEKLY_PATTERN' || !editingSlot) {
      error = await saveWeeklyPattern({
        doctorInitials: form.doctorInitials,
        polyclinicName: form.polyclinicName,
        sessionName: form.sessionName,
        timeRange: form.timeRange,
        bookingCutoffTime: form.bookingCutoffTime,
        checkInCutoffTime: form.checkInCutoffTime,
        weekStart,
        weekdays: selectedDays,
        umumTotal: Number(form.umumTotal),
        vipTotal: Number(form.vipTotal),
        repeatWeekly,
        replaceExisting: Boolean(editingSlot),
      });
    } else {
      error = await saveSchedule(
        {
          id: editingSlot.id,
          doctorInitials: form.doctorInitials,
          doctorName: form.doctorName,
          specialization: form.specialization,
          polyclinicName: form.polyclinicName,
          roomShort: form.roomShort,
          sessionName: form.sessionName,
          timeRange: form.timeRange,
          bookingCutoffTime: form.bookingCutoffTime,
          checkInCutoffTime: form.checkInCutoffTime,
          umumBooked: editingSlot.umumBooked,
          umumTotal: Number(form.umumTotal),
          vipBooked: editingSlot.vipBooked,
          vipTotal: Number(form.vipTotal),
          isActive: editingSlot.isActive,
          repeatWeekly,
        },
        [form.practiceDate],
      );
    }
    setSaving(false);
    setSaveError(error);
    if (!error) {
      setEditorOpen(false);
      setEditingSlot(null);
    }
  }

  function shiftMiniMonth(delta: number) {
    setMiniMonth((prev) => {
      const d = new Date(Date.UTC(prev.year, prev.month + delta, 1));
      return { year: d.getUTCFullYear(), month: d.getUTCMonth() };
    });
  }

  const miniWeeks = useMemo(
    () => buildMiniCalendarWeeks(miniMonth.year, miniMonth.month),
    [miniMonth.year, miniMonth.month],
  );

  const headerDate = utcDate(weekStart);
  const headerMonthTitle = `${MONTHS_ID[headerDate.getUTCMonth()]} ${headerDate.getUTCFullYear()}`;
  const visibleSessions: SessionName[] =
    sessionFilter === 'ALL' ? ['PAGI', 'SIANG', 'SORE'] : [sessionFilter];

  return (
    <div className="yc-schedule-root">
      <div className="yc-toolbar-shell">
        <div className="yc-ActionBar" role="group" aria-label="Filter dan aksi jadwal">
          {/* Filter Poliklinik */}
          <div className="yc-pill-select-wrap">
            <svg
              className="yc-pill-select-icon"
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.3"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <line x1="4" y1="6" x2="20" y2="6" />
              <line x1="7" y1="12" x2="17" y2="12" />
              <line x1="10" y1="18" x2="14" y2="18" />
            </svg>
            <select
              value={poliFilter}
              onChange={(e) => setPoliFilter(e.target.value)}
              aria-label="Filter Poliklinik"
              className="yc-pill-select"
            >
              <option value="ALL">Semua Poli</option>
              {poliOptions.map((poli) => (
                <option key={poli} value={poli}>
                  {poli}
                </option>
              ))}
            </select>
            <svg
              className="yc-pill-select-chevron"
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </div>

          {/* Filter Sesi Mingguan */}
          <div className="yc-pill-select-wrap">
            <svg
              className="yc-pill-select-icon"
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <rect x="3" y="4" width="18" height="18" rx="3" />
              <line x1="16" y1="2" x2="16" y2="6" />
              <line x1="8" y1="2" x2="8" y2="6" />
              <line x1="3" y1="10" x2="21" y2="10" />
            </svg>
            <select
              value={sessionFilter}
              onChange={(e) => setSessionFilter(e.target.value as 'ALL' | SessionName)}
              aria-label="Filter Sesi Mingguan"
              className="yc-pill-select"
            >
              <option value="ALL">Semua Sesi</option>
              <option value="PAGI">Sesi Pagi (08:00–12:00)</option>
              <option value="SIANG">Sesi Siang (13:00–16:00)</option>
              <option value="SORE">Sesi Sore (16:30–20:00)</option>
            </select>
            <svg
              className="yc-pill-select-chevron"
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </div>

          <div className="yc-search-pill">
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.3"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari dokter atau poli..."
              aria-label="Cari dokter atau poliklinik"
            />
          </div>

          <button type="button" className="yc-cta-pill" onClick={() => openNewSchedule()}>
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            <span>Atur Jadwal</span>
          </button>
        </div>
      </div>

      {/* ── Papan Utama 2-Kolom: Mini Kalender & Daftar Dokter (Kiri) + Kalender Mingguan (Kanan) ── */}
      <div className="yc-board">
        {/* KOLOM KIRI */}
        <aside className="yc-sidebar" aria-label="Navigasi Bulan dan Daftar Dokter">
          <div className="yc-side-head">
            <h2 className="yc-side-title">Kalender Praktik</h2>
            <div className="yc-circle-navs">
              <button
                type="button"
                className="yc-circle-btn"
                data-primary="true"
                aria-label="Bulan sebelumnya"
                onClick={() => shiftMiniMonth(-1)}
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="15 18 9 12 15 6" />
                </svg>
              </button>
              <button
                type="button"
                className="yc-circle-btn"
                aria-label="Bulan berikutnya"
                onClick={() => shiftMiniMonth(1)}
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="9 18 15 12 9 6" />
                </svg>
              </button>
            </div>
          </div>

          <div className="yc-mini-month-label">
            {MONTHS_ID[miniMonth.month]} {miniMonth.year}
          </div>

          <div className="yc-mini-cal">
            <div className="yc-mini-weekdays" aria-hidden="true">
              {MINI_WEEKDAYS.map((d) => (
                <span key={d}>{d}</span>
              ))}
            </div>

            {miniWeeks.map((row) => {
              const rowMonday = row[0].date;
              const isCurrentWeek = rowMonday === weekStart;
              return (
                <div
                  key={rowMonday}
                  className="yc-mini-week-row"
                  data-active-week={isCurrentWeek}
                >
                  {row.map((cell) => {
                    const isSelected = cell.date === focusDate;
                    const hasSch = activeDatesSet.has(cell.date);
                    const dateLabel = FULL_DATE_FMT.format(utcDate(cell.date));
                    const statusLabel = cell.sunday ? ' · Libur praktik' : hasSch ? ' · Ada jadwal' : '';
                    return (
                      <button
                        key={cell.date}
                        type="button"
                        className="yc-mini-day"
                        data-outside={cell.outside}
                        data-sunday={cell.sunday}
                        data-selected={isSelected}
                        data-has-schedule={hasSch}
                        aria-pressed={isSelected}
                        aria-label={dateLabel + statusLabel}
                        onClick={() => {
                          const targetDate = cell.sunday ? addDaysToInputDate(cell.date, -6) : cell.date;
                          setFocusDate(targetDate);
                          setWeekStart(mondayOfWeek(targetDate));
                        }}
                        title={dateLabel + statusLabel}
                      >
                        {cell.day}
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>

          <hr className="yc-side-divider" />

          {/* Daftar Dokter */}
          <div className="yc-doc-section">
            <div className="yc-side-head">
              <h2 className="yc-side-title">Daftar Dokter</h2>
              <span className="yc-doc-count-pill">{sidebarDoctors.length}</span>
            </div>

            <div id="yc-doctor-list" className="yc-doc-list" data-expanded={showAllDoctorsList}>
              {visibleSidebarDoctors.map((doc) => {
                const isSelected = selectedDoctor === doc.initials;
                return (
                  <button
                    key={doc.initials}
                    type="button"
                    className="yc-doc-row"
                    data-active={isSelected}
                    onClick={() =>
                      setSelectedDoctor((prev) => (prev === doc.initials ? 'ALL' : doc.initials))
                    }
                  >
                    <span className="yc-doc-avatar">{doc.initials}</span>
                    <span className="yc-doc-info">
                      <strong className="yc-doc-name" title={doc.fullName}>{doc.fullName}</strong>
                      <span className="yc-doc-poli">{doc.polyclinicName}</span>
                    </span>
                    <span className="yc-doc-meta">
                      <svg
                        width="14"
                        height="14"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <circle cx="12" cy="12" r="9" />
                        <polyline points="12 7 12 12 15 14" />
                      </svg>
                      <span>{doc.slotCount > 1 ? `${doc.slotCount} sesi` : doc.timeHint}</span>
                    </span>
                  </button>
                );
              })}

              {sidebarDoctors.length === 0 && (
                <p className="py-4 text-center text-xs font-bold text-slate-500">
                  Tidak ada dokter sesuai filter.
                </p>
              )}
            </div>

            <button
              type="button"
              className="yc-see-all-btn"
              aria-controls={selectedDoctor === 'ALL' && sidebarDoctors.length > 4 ? 'yc-doctor-list' : undefined}
              aria-expanded={selectedDoctor === 'ALL' && sidebarDoctors.length > 4 ? showAllDoctorsList : undefined}
              onClick={() => {
                if (selectedDoctor !== 'ALL') {
                  setSelectedDoctor('ALL');
                } else if (sidebarDoctors.length > 4) {
                  setShowAllDoctorsList((v) => !v);
                } else {
                  openNewSchedule();
                }
              }}
            >
              {selectedDoctor !== 'ALL'
                ? 'Tampilkan Semua Dokter'
                : sidebarDoctors.length > 4
                  ? showAllDoctorsList
                    ? 'Ringkas Daftar Dokter'
                    : `Lihat Semua (${sidebarDoctors.length} Dokter)`
                  : '+ Setel Pola Mingguan'}
            </button>
          </div>
        </aside>

        {/* KOLOM KANAN: KALENDER MINGGUAN (SENIN – SABTU) */}
        <section className="yc-main" aria-label="Jadwal Mingguan Senin sampai Sabtu">
          <div className="yc-cal-topbar">
            <div className="yc-cal-nav-left">
              <h2 className="yc-cal-title">{headerMonthTitle}</h2>
              <button
                type="button"
                className="yc-today-pill"
                onClick={() => {
                  setWeekStart(baseWeekStart);
                  setFocusDate(initialAnchor);
                }}
              >
                Hari Ini
              </button>
              <div className="yc-week-arrows">
                <button
                  type="button"
                  className="yc-arrow-btn"
                  aria-label="Minggu sebelumnya"
                  onClick={() => {
                    const prev = addDaysToInputDate(weekStart, -7);
                    setWeekStart(prev);
                    setFocusDate(prev);
                  }}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="15 18 9 12 15 6" />
                  </svg>
                </button>
                <button
                  type="button"
                  className="yc-arrow-btn"
                  aria-label="Minggu berikutnya"
                  onClick={() => {
                    const next = addDaysToInputDate(weekStart, 7);
                    setWeekStart(next);
                    setFocusDate(next);
                  }}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="9 18 15 12 9 6" />
                  </svg>
                </button>
              </div>
              <span className="yc-week-badge">
                {weekColumns[0].shortDate} – {weekColumns[5].shortDate} · {relativeWeekBadge(weekStart, baseWeekStart)}
              </span>
            </div>

            <div className="yc-cal-nav-right">
              <div className="yc-seg-group" role="group" aria-label="Filter tipe perulangan">
                <button
                  type="button"
                  className="yc-seg-btn"
                  aria-pressed={patternFilter === 'ALL'}
                  onClick={() => setPatternFilter('ALL')}
                >
                  Semua
                </button>
                <button
                  type="button"
                  className="yc-seg-btn"
                  aria-pressed={patternFilter === 'WEEKLY'}
                  onClick={() => setPatternFilter('WEEKLY')}
                >
                  Rutin Mingguan
                </button>
              </div>
            </div>
          </div>

          <div className="yc-grid-scroll">
            <div className="yc-time-grid">
              {/* Header Hari Senin - Sabtu */}
              <div className="yc-grid-head">
                <div className="yc-tz-cell">WIB</div>
                {weekColumns.map((col) => (
                  <div key={col.date} className="yc-day-col-head" data-today={col.isToday}>
                    <span>{col.upper}</span>
                    <span className="yc-day-head-num">{col.dayNum}</span>
                  </div>
                ))}
              </div>

              {/* Baris Waktu Sesi Pagi / Siang / Sore + Baris Arsir Jeda */}
              {visibleSessions.map((ses, idx) => {
                const meta = SESSION_META[ses];
                return (
                  <React.Fragment key={ses}>
                    <div className="yc-session-row">
                      <div className="yc-time-axis">
                        <span className="yc-time-hour">{meta.hour}</span>
                        <span className="yc-time-pill">
                          {meta.title}
                        </span>
                      </div>

                      {weekColumns.map((col) => {
                        const slots = cellMap.get(`${col.date}_${ses}`) || [];
                        return (
                          <div
                            key={`${col.date}_${ses}`}
                            className="yc-grid-cell"
                            data-today={col.isToday}
                          >
                            {slots.map((slot) => {
                              const isSelected = editingSlot?.id === slot.id && editorOpen;
                              return (
                                <button
                                  key={slot.id}
                                  type="button"
                                  className="yc-event-card"
                                  data-active={slot.isActive}
                                  data-selected={isSelected}
                                  onClick={() => openSlotEditor(slot)}
                                >
                                  <strong className="yc-event-title" title={slot.doctorName}>{slot.doctorName}</strong>
                                  <div className="yc-event-time">
                                    <span>{slot.timeRange.replace(' WIB', '').replace(/\s*[-–]\s*/, '–')}</span>
                                    {slot.repeatWeekly && (
                                      <span
                                        className="yc-event-recur"
                                        title="Jadwal rutin mingguan"
                                        role="img"
                                        aria-label="Jadwal rutin mingguan"
                                      >
                                        <svg
                                          width="11"
                                          height="11"
                                          viewBox="0 0 24 24"
                                          fill="none"
                                          stroke="currentColor"
                                          strokeWidth="2.6"
                                          strokeLinecap="round"
                                          strokeLinejoin="round"
                                          aria-hidden="true"
                                        >
                                          <polyline points="17 1 21 5 17 9" />
                                          <path d="M3 11V9a4 4 0 0 1 4-4h14" />
                                          <polyline points="7 23 3 19 7 15" />
                                          <path d="M21 13v2a4 4 0 0 1-4 4H3" />
                                        </svg>
                                      </span>
                                    )}
                                  </div>

                                  {slot.roomShort && <span className="yc-event-room">{slot.roomShort}</span>}
                                  {slot.isActive && slot.bookingClosesAt !== undefined && (
                                    <span className="text-[11px] font-semibold leading-tight text-slate-600">
                                      Booking tutup {formatJakartaTime(slot.bookingClosesAt)}
                                    </span>
                                  )}
                                  {slot.isActive && slot.checkInClosesAt !== undefined && (
                                    <span className="text-[11px] font-semibold leading-tight text-slate-600">
                                      Check-in tutup {formatJakartaTime(slot.checkInClosesAt)}
                                    </span>
                                  )}

                                  <div className="yc-event-quotas">
                                    <span>Umum <strong>{slot.umumBooked}/{slot.umumTotal}</strong></span>
                                    <span>VIP <strong>{slot.vipBooked}/{slot.vipTotal}</strong></span>
                                  </div>
                                  {!slot.isActive && <span className="yc-event-inactive">Nonaktif</span>}
                                  {slot.isActive && slot.bookingClosed && <span className="yc-event-inactive">Booking ditutup</span>}
                                </button>
                              );
                            })}

                            {slots.length === 0 ? (
                              <button
                                type="button"
                                className="yc-cell-add-empty"
                                onClick={() => openNewSchedule(col.date, ses)}
                                aria-label={`Tambah jadwal ${col.full} sesi ${meta.title}`}
                              >
                                + Jadwal
                              </button>
                            ) : (
                              <button
                                type="button"
                                className="yc-cell-add-more"
                                onClick={() => openNewSchedule(col.date, ses)}
                              >
                                + Tambah
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* Baris Arsir Jeda antar sesi (seperti tekstur kalender di gambar referensi) */}
                    {sessionFilter === 'ALL' && idx === 0 && (
                      <div className="yc-break-row" aria-hidden="true">
                        <div className="yc-break-time">12:00</div>
                        <div className="yc-break-hatch">Jeda Istirahat Siang · 12:00 – 13:00 WIB</div>
                      </div>
                    )}
                    {sessionFilter === 'ALL' && idx === 1 && (
                      <div className="yc-break-row" aria-hidden="true">
                        <div className="yc-break-time">16:00</div>
                        <div className="yc-break-hatch">Pergantian Sesi Sore · 16:00 – 16:30 WIB</div>
                      </div>
                    )}
                  </React.Fragment>
                );
              })}
            </div>
          </div>
        </section>
      </div>

      {/* ── Kartu Apung "Edit Jadwal / Pola Mingguan" (Sesuai Kartu Floating di Kanan Gambar) ── */}
      {editorOpen && (
        <div
          className="yc-floating-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={editingSlot ? 'Edit Jadwal Praktik' : 'Atur Jadwal Mingguan'}
          onClick={(e) => {
            if (e.target === e.currentTarget && !saving) setEditorOpen(false);
          }}
        >
          <form onSubmit={handleSaveEditor} className="yc-floating-editor" inert={saving}>
            <div className="yc-editor-head">
              <h3>{editingSlot ? 'Edit Jadwal' : 'Atur Jadwal Mingguan'}</h3>
              <button
                type="button"
                className="yc-circle-btn"
                aria-label="Tutup panel jadwal"
                disabled={saving}
                onClick={() => setEditorOpen(false)}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>

            {/* Bagian 1: Dokter & Poliklinik */}
            <div className="yc-editor-row">
              <span className="yc-editor-icon" aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                  <circle cx="12" cy="7" r="4" />
                </svg>
              </span>
              <div className="yc-editor-body">
                <label htmlFor="yc-doc-select" className="yc-editor-label">
                  Dokter Spesialis
                </label>
                <select
                  id="yc-doc-select"
                  disabled={Boolean(editingSlot)}
                  value={form.doctorInitials}
                  onChange={(e) => {
                    const doc = doctors.find((d) => d.initials === e.target.value);
                    if (doc) loadDoctorSessionPattern(doc, form.sessionName);
                  }}
                  className="yc-editor-select"
                >
                  {editingSlot ? (
                    <option value={editingSlot.doctorInitials}>
                      {editingSlot.doctorName}
                    </option>
                  ) : activeDoctors.length === 0 ? (
                    <option value="">Belum ada dokter aktif</option>
                  ) : (
                    activeDoctors.map((d) => (
                      <option key={d.id} value={d.initials}>
                        {d.fullName} ({d.initials})
                      </option>
                    ))
                  )}
                </select>
                <span className="yc-editor-sub">
                  {form.polyclinicName || 'Poliklinik'}
                  {form.roomShort ? ` · ${form.roomShort}` : ''}
                </span>
              </div>
            </div>

            {/* Bagian 2: Jam Sesi + Perulangan Mingguan & Pilihan Hari */}
            <div className="yc-editor-row">
              <span className="yc-editor-icon" aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="9" />
                  <polyline points="12 7 12 12 15 14" />
                </svg>
              </span>
              <div className="yc-editor-body">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="yc-editor-label">Waktu &amp; Hari Praktik</span>
                  {(!editingSlot || applyScope === 'WEEKLY_PATTERN') && (
                  <button
                    type="button"
                    className="yc-repeat-toggle"
                    aria-pressed={repeatWeekly}
                    onClick={() => setRepeatWeekly((v) => !v)}
                    title="Aktifkan agar jadwal otomatis dipakai di minggu-minggu selanjutnya"
                  >
                    <svg width="15" height="15" viewBox="-1 -1 26 26" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <polyline points="17 1 21 5 17 9" />
                      <path d="M3 11V9a4 4 0 0 1 4-4h14" />
                      <polyline points="7 23 3 19 7 15" />
                      <path d="M21 13v2a4 4 0 0 1-4 4H3" />
                    </svg>
                    <span>{repeatWeekly ? 'Ulangi Mingguan' : 'Sekali Minggu'}</span>
                  </button>
                  )}
                </div>

                <select
                  aria-label="Pilih Sesi Praktik"
                  aria-invalid={Boolean(scheduleWarning)}
                  aria-describedby={warning ? 'yc-schedule-warning' : undefined}
                  value={form.sessionName}
                  onChange={(e) => {
                    const ses = e.target.value as SessionName;
                    if (!editingSlot) {
                      const doc = doctors.find((d) => d.initials === form.doctorInitials);
                      if (doc) {
                        loadDoctorSessionPattern(doc, ses);
                        return;
                      }
                    }
                    setForm({ ...form, sessionName: ses, timeRange: PRACTICE_HOURS[ses], ...DEFAULT_CUTOFFS[ses] });
                  }}
                  className="yc-editor-select"
                >
                  <option value="PAGI">Pagi · 08:00 – 12:00 WIB</option>
                  <option value="SIANG">Siang · 13:00 – 16:00 WIB</option>
                  <option value="SORE">Sore · 16:30 – 20:00 WIB</option>
                </select>

                {editingSlot && (
                  <div className="yc-seg-group yc-editor-scope" role="group" aria-label="Cakupan simpan perubahan">
                    <button
                      type="button"
                      className="yc-seg-btn"
                      aria-pressed={applyScope === 'SINGLE_DATE'}
                      onClick={() => setApplyScope('SINGLE_DATE')}
                    >
                      Tanggal Ini
                    </button>
                    <button
                      type="button"
                      className="yc-seg-btn"
                      aria-pressed={applyScope === 'WEEKLY_PATTERN'}
                      onClick={() => setApplyScope('WEEKLY_PATTERN')}
                    >
                      Pola Mingguan
                    </button>
                  </div>
                )}

                {(applyScope === 'WEEKLY_PATTERN' || !editingSlot) ? (
                  <>
                    <div className="yc-weekday-pills" role="group" aria-label="Pilih hari Senin sampai Sabtu" aria-describedby={warning ? 'yc-schedule-warning' : undefined}>
                      {weekColumns.map((col) => {
                        const occupied = occupiedDates.has(col.date);
                        const checked = selectedDays.includes(col.iso);
                        return (
                          <button
                            key={col.iso}
                            type="button"
                            className="yc-wd-pill"
                            aria-pressed={checked}
                            disabled={occupied}
                            aria-label={`${col.full} ${col.shortDate}${occupied ? ', sudah terjadwal' : ''}`}
                            title={occupied ? 'Dokter sudah terjadwal pada sesi ini' : undefined}
                            onClick={() => toggleEditorWeekday(col.iso)}
                          >
                            <strong>{col.short}</strong>
                            <span>{col.dayNum}</span>
                          </button>
                        );
                      })}
                    </div>
                    <div className="yc-day-legend">
                      <span>Terisi</span>
                      <span>Tersedia</span>
                      <span>Dipilih</span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] font-bold text-slate-500">
                      <span>{repeatWeekly ? 'Berulang setiap minggu' : 'Hanya minggu ini'}</span>
                      <button
                        type="button"
                        className="font-extrabold text-teal-700 hover:underline disabled:text-slate-400"
                        disabled={fullWeek}
                        onClick={() => setEditorWeekdays(availableDays)}
                      >
                        {editingSlot ? 'Pilih semua' : 'Pilih semua yang kosong'}
                      </button>
                    </div>
                  </>
                ) : (
                  <span className="text-[11.5px] font-bold text-slate-600">
                    {FULL_DATE_FMT.format(utcDate(form.practiceDate))} ·{' '}
                    Perubahan untuk tanggal ini saja
                  </span>
                )}
                {warning && (
                  <div className="yc-schedule-warning" id="yc-schedule-warning" role="alert">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M10.3 4a2 2 0 0 1 3.4 0l8.1 14a2 2 0 0 1-1.7 3H3.9a2 2 0 0 1-1.7-3z" />
                      <path d="M12 9v4m0 4h.01" />
                    </svg>
                    <div>
                      <strong>{fullWeek ? 'Sesi penuh' : scheduleWarning ? 'Jadwal bentrok' : 'Jadwal gagal disimpan'}</strong>
                      {warning}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Bagian 3: Kuota Pasien UMUM & VIP */}
            <div className="yc-editor-row">
              <span className="yc-editor-icon" aria-hidden="true">
                <svg width="18" height="18" viewBox="-1 -1 26 26" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                  <circle cx="9" cy="7" r="4" />
                  <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
                  <path d="M16 3.13a4 4 0 0 1 0 7.75" />
                </svg>
              </span>
              <div className="yc-editor-body">
                <div className="flex items-center justify-between gap-2">
                  <span className="yc-editor-label">Kuota Pasien</span>
                  {editingSlot && (
                    <span className="yc-editor-sub">
                      Terisi: {editingSlot.umumBooked} Umum · {editingSlot.vipBooked} VIP
                    </span>
                  )}
                </div>

                <div className="yc-quota-pair">
                  <div className="yc-quota-box">
                    <label htmlFor="yc-umum-input">Kuota UMUM</label>
                    <input
                      id="yc-umum-input"
                      type="number"
                      min={applyScope === 'SINGLE_DATE' ? (editingSlot?.umumBooked ?? 0) : 0}
                      max={100}
                      required
                      value={form.umumTotal}
                      onChange={(e) => setForm({ ...form, umumTotal: e.target.value })}
                      className="yc-editor-input"
                    />
                  </div>
                  <div className="yc-quota-box">
                    <label htmlFor="yc-vip-input">Kuota VIP</label>
                    <input
                      id="yc-vip-input"
                      type="number"
                      min={applyScope === 'SINGLE_DATE' ? (editingSlot?.vipBooked ?? 0) : 0}
                      max={50}
                      required
                      value={form.vipTotal}
                      onChange={(e) => setForm({ ...form, vipTotal: e.target.value })}
                      className="yc-editor-input"
                    />
                  </div>
                </div>

                {editingSlot && (
                  <div className="yc-editor-quick-actions">
                    {editingSlot.isActive && !editingSlot.bookingClosed && editingSlot.vipTotal > editingSlot.vipBooked && (
                      <button
                        type="button"
                        className="yc-quick-chip"
                        data-tone="amber"
                        onClick={() => {
                          releaseVipQuota(editingSlot.id);
                          setEditorOpen(false);
                        }}
                      >
                        Alihkan Sisa VIP ke UMUM
                      </button>
                    )}
                    <button
                      type="button"
                      className="yc-quick-chip"
                      data-tone={editingSlot.isActive ? 'danger' : undefined}
                      onClick={() => {
                        toggleScheduleStatus(editingSlot.id);
                        setEditorOpen(false);
                      }}
                    >
                      {editingSlot.isActive ? 'Liburkan Tanggal Ini' : 'Aktifkan Kembali'}
                    </button>
                  </div>
                )}
              </div>
            </div>
            <div className="yc-editor-row">
              <span className="yc-editor-icon" aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="9" />
                  <path d="M12 7v5l3 2" />
                </svg>
              </span>
              <div className="yc-editor-body">
                <p className="yc-editor-label">Batas Waktu (WIB)</p>
                <div className="yc-quota-pair yc-cutoff-pair">
                  <CutoffTimeSelect label="Booking ditutup" value={form.bookingCutoffTime}
                    onChange={(bookingCutoffTime) => setForm({ ...form, bookingCutoffTime })} />
                  <CutoffTimeSelect label="Check-in ditutup" value={form.checkInCutoffTime}
                    onChange={(checkInCutoffTime) => setForm({ ...form, checkInCutoffTime })} />
                </div>
                {cutoffWarning && (
                  <p role="alert" className="text-xs font-semibold text-rose-700">
                    {cutoffWarning}
                  </p>
                )}
              </div>
            </div>

            <div className="yc-editor-footer">
              <button
                type="button"
                className="yc-btn-cancel"
                disabled={saving}
                onClick={() => setEditorOpen(false)}
              >
                Batal
              </button>
              <button
                type="submit"
                className="yc-btn-save"
                disabled={saveDisabled}
              >
                {saving ? 'Menyimpan…' : 'Simpan'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

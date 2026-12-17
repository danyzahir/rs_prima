'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Card, StatusBadge } from '@/components/ui';
import { useAdminStore } from '@/features/admin/store/AdminContext';
import { useQueueStore } from '@/features/queue/store/QueueContext';
import { todayInJakarta, toInputDate } from '@/features/queue/utils/patientValidation';
import { usePageSearchListener } from '@/lib/usePageSearch';

const MONTH_NAMES = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];
const DAY_NAMES = ['MIN', 'SEN', 'SEL', 'RAB', 'KAM', 'JUM', 'SAB'];
const SUMMARY_LINK_CLASS = 'block rounded-[14px] border-[1.5px] border-slate-200 bg-white p-4 no-underline transition hover:border-teal-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700';
const QUOTA_PERCENT_FORMAT = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });
const POLI_CHART_SERIES = {
  schedules: ['Dokter Aktif', 'Sesi Jadwal'],
  visits: ['Check-In', 'Masuk Poli'],
} as const;

export default function AdminDashboardPage() {
  const { doctors, polyclinics, schedules, patients, users } = useAdminStore();
  const { bookings, quotaTotals: quotaSummary } = useQueueStore();
  const [calCursor, setCalCursor] = useState(() => new Date());
  const [mounted, setMounted] = useState(false);
  const [search, setSearch] = useState('');
  const [poliChartMode, setPoliChartMode] = useState<keyof typeof POLI_CHART_SERIES>('schedules');
  const today = todayInJakarta();

  usePageSearchListener(useCallback((q) => setSearch(q), []));

  useEffect(() => {
    setMounted(true);
  }, []);

  const activeDoctors = useMemo(() => doctors.filter((d) => d.isActive), [doctors]);
  const activePolis = useMemo(() => polyclinics.filter((p) => p.isActive), [polyclinics]);
  const activeSchedules = useMemo(() => {
    const q = search.trim().toLowerCase();
    return schedules.filter((s) => {
      if (!s.isActive) return false;
      if (!q) return true;
      return (
        s.doctorName.toLowerCase().includes(q) ||
        s.polyclinicName.toLowerCase().includes(q) ||
        s.sessionName.toLowerCase().includes(q)
      );
    });
  }, [schedules, search]);
  const activeBookings = useMemo(
    () => bookings.filter((b) => b.bookingStatus !== 'CANCELLED'),
    [bookings],
  );

  const quotaTotals = useMemo(() => {
    let umumTotal = 0;
    let umumBooked = 0;
    let vipTotal = 0;
    let vipBooked = 0;
    let remaining = 0;
    for (const quota of quotaSummary) {
      if (quota.patientType === 'UMUM') {
        umumTotal += quota.totalQuota;
        umumBooked += quota.bookedCount;
      } else {
        vipTotal += quota.totalQuota;
        vipBooked += quota.bookedCount;
      }
      remaining += quota.remainingQuota;
    }
    const grandTotal = umumTotal + vipTotal;
    const grandBooked = umumBooked + vipBooked;
    const pct = grandTotal > 0 ? (grandBooked / grandTotal) * 100 : 0;
    return { umumTotal, umumBooked, vipTotal, vipBooked, grandTotal, remaining, pct };
  }, [quotaSummary]);

  const sessionTrend = useMemo(() => {
    const sessions = [
      { name: 'PAGI', label: 'Pagi' },
      { name: 'SIANG', label: 'Siang' },
      { name: 'SORE', label: 'Sore' },
    ].map(({ name, label }) => ({
      label,
      count: activeBookings.filter((booking) => booking.sessionName === name).length,
    }));
    const maxCount = Math.max(1, ...sessions.map((session) => session.count));
    const baseline = 88;
    const points = sessions.map((session, index) => {
      const x = 50 + index * 100;
      const y = baseline - (session.count / maxCount) * 76;
      return `${x},${y}`;
    });
    const line = `M${points.join(' L')}`;
    const checkedIn = activeBookings.filter(
      (b) => b.queueStatus === 'CHECKED_IN' || b.queueStatus === 'CALLED' || b.queueStatus === 'DONE',
    ).length;
    const checkInPct = activeBookings.length > 0 ? Math.round((checkedIn / activeBookings.length) * 100) : 0;
    return { sessions, line, area: `${line} L250,${baseline} L50,${baseline} Z`, checkedIn, checkInPct };
  }, [activeBookings]);

  const patientRatio = useMemo(() => {
    const bookingUmum = activeBookings.filter((b) => b.patientType === 'UMUM').length;
    const bookingVip = activeBookings.filter((b) => b.patientType === 'VIP').length;
    const patientUmum = patients.filter((p) => p.category.toUpperCase() === 'UMUM').length;
    const patientVip = patients.filter((p) => p.category.toUpperCase() === 'VIP').length;

    const umumCount = Math.max(patientUmum, bookingUmum);
    const vipCount = Math.max(patientVip, bookingVip);
    const total = umumCount + vipCount;
    const umumPct = total > 0 ? Math.round((umumCount / total) * 100) : 0;
    const vipPct = total > 0 ? 100 - umumPct : 0;
    return { umumCount, vipCount, total, umumPct, vipPct, bookingCount: activeBookings.length };
  }, [patients, activeBookings]);

  const poliChartBars = useMemo(() => {
    return activePolis.map((poli) => {
      const visits = activeBookings.filter((b) => b.polyclinicId === poli.id && toInputDate(b.visitDate) === today);
      const values = poliChartMode === 'visits'
        ? [
            visits.filter((b) => b.queueStatus === 'CHECKED_IN' || b.queueStatus === 'CALLED' || b.queueStatus === 'DONE').length,
            visits.filter((b) => b.queueStatus === 'DONE').length,
          ]
        : [
            activeDoctors.filter((d) => d.polyclinicName === poli.name).length,
            schedules.filter((s) => s.polyclinicName === poli.name && s.isActive).length,
          ];
      return {
        id: poli.id,
        label: poli.code || poli.name.slice(0, 8),
        fullName: poli.name,
        values,
      };
    });
  }, [activePolis, activeDoctors, schedules, activeBookings, poliChartMode, today]);

  const scheduledDates = useMemo(
    () => new Set(schedules.filter((s) => s.isActive).map((s) => toInputDate(s.practiceDate))),
    [schedules],
  );

  const calendarCells = useMemo(() => {
    const year = calCursor.getFullYear();
    const month = calCursor.getMonth();
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const today = new Date();
    const cells: Array<{ date: string; day: number; isToday: boolean } | null> = Array(firstDay).fill(null);
    const monthPrefix = `${year}-${String(month + 1).padStart(2, '0')}`;
    for (let d = 1; d <= daysInMonth; d++) {
      const isToday =
        mounted &&
        today.getFullYear() === year &&
        today.getMonth() === month &&
        today.getDate() === d;
      cells.push({ date: `${monthPrefix}-${String(d).padStart(2, '0')}`, day: d, isToday });
    }
    return cells;
  }, [calCursor, mounted]);

  const maxBarVal = Math.max(1, ...poliChartBars.flatMap((b) => b.values));
  const poliChartSeries = POLI_CHART_SERIES[poliChartMode];
  const ringRadius = 38;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const quotaRingLength = ringCircumference * Math.min(1, quotaTotals.pct / 100);
  const quotaPercentLabel = quotaTotals.pct > 0 && quotaTotals.pct < 0.01
    ? '<0,01%'
    : `${QUOTA_PERCENT_FORMAT.format(quotaTotals.pct)}%`;

  return (
    <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[1fr_310px]">
      {/* Left / Main Analytics Column */}
      <div className="flex min-w-0 flex-col gap-5">
        {/* 4 KPI Summary Cards */}
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
          <Link href="/admin/jadwal" className={SUMMARY_LINK_CLASS}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-xs font-bold text-slate-600">Jadwal Aktif</div>
                <div className="mt-1 text-3xl font-extrabold text-slate-900">{activeSchedules.length}</div>
                <div className="mt-1 text-[11px] font-semibold text-slate-500">
                  Total {schedules.length} sesi terdaftar
                </div>
              </div>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className="shrink-0 text-teal-600" aria-hidden="true">
                <rect x="3" y="4" width="18" height="18" rx="2" />
                <line x1="16" y1="2" x2="16" y2="6" />
                <line x1="8" y1="2" x2="8" y2="6" />
                <line x1="3" y1="10" x2="21" y2="10" />
              </svg>
            </div>
          </Link>

          <Link href="/admin/pasien" className={SUMMARY_LINK_CLASS}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-xs font-bold text-slate-600">Pasien Terdaftar</div>
                <div className="mt-1 text-3xl font-extrabold text-slate-900">{patients.length}</div>
                <div className="mt-1 text-[11px] font-semibold text-slate-500">Rekam medis UMUM &amp; VIP</div>
              </div>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className="shrink-0 text-teal-600" aria-hidden="true">
                <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                <circle cx="9" cy="7" r="4" />
                <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
              </svg>
            </div>
          </Link>

          <Link href="/admin/dokter" className={SUMMARY_LINK_CLASS}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-xs font-bold text-slate-600">Dokter Aktif</div>
                <div className="mt-1 text-3xl font-extrabold text-slate-900">{activeDoctors.length}</div>
                <div className="mt-1 text-[11px] font-semibold text-slate-500">
                  Di {activePolis.length} poliklinik aktif
                </div>
              </div>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className="shrink-0 text-teal-600" aria-hidden="true">
                <path d="M22 12h-4l-3 9L9 3l-3 9H2" />
              </svg>
            </div>
          </Link>

          <Link href="/loket/checkin" className={SUMMARY_LINK_CLASS}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-xs font-bold text-slate-600">Antrean Aktif</div>
                <div className="mt-1 text-3xl font-extrabold text-slate-900">{activeBookings.length}</div>
                <div className="mt-1 text-[11px] font-semibold text-slate-500">
                  {users.filter((u) => u.isActive).length} akun staf aktif
                </div>
              </div>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className="shrink-0 text-amber-600" aria-hidden="true">
                <circle cx="12" cy="12" r="10" />
                <polyline points="12 6 12 12 16 14" />
              </svg>
            </div>
          </Link>
        </div>

        {/* 2 Area / Trend Chart Cards */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Trend Chart 1 */}
          <Card className="border-[1.5px] border-slate-200 p-5">
            <div className="flex items-center justify-between">
              <h3 className="m-0 text-[15px] font-extrabold text-slate-900">Tren Antrean &amp; Check-In</h3>
              <Link href="/admin/jadwal" className="text-xs font-bold text-teal-700 no-underline hover:underline">
                Detail
              </Link>
            </div>
            <div className="mt-2.5 flex items-center gap-3">
              <strong className="text-3xl font-extrabold tracking-tight text-slate-900">
                {sessionTrend.checkInPct}%
              </strong>
              <StatusBadge tone="teal" size="sm">
                {sessionTrend.checkedIn} / {activeBookings.length} Check-In
              </StatusBadge>
            </div>
            <div className="mt-3">
              <svg viewBox="0 0 300 96" preserveAspectRatio="none" aria-hidden="true" className="h-24 w-full">
                <defs>
                  <linearGradient id="gradTealArea" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#0d9488" stopOpacity="0.28" />
                    <stop offset="100%" stopColor="#0d9488" stopOpacity="0.02" />
                  </linearGradient>
                </defs>
                <path
                  d={sessionTrend.area}
                  fill="url(#gradTealArea)"
                />
                <path
                  d={sessionTrend.line}
                  fill="none"
                  stroke="#0d9488"
                  strokeWidth="3"
                  vectorEffect="non-scaling-stroke"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <div className="mt-1.5 grid grid-cols-3 text-center text-[11px] font-bold text-slate-500">
                {sessionTrend.sessions.map(({ label, count }) => <span key={label}>{label} ({count})</span>)}
              </div>
            </div>
          </Card>

          {/* Donut Chart 2: Komposisi Pasien UMUM vs VIP */}
          <Card className="border-[1.5px] border-slate-200 p-5">
            <div className="flex items-center justify-between">
              <h3 className="m-0 text-[15px] font-extrabold text-slate-900">Komposisi Pasien &amp; Jalur</h3>
              <Link href="/admin/pasien" className="text-xs font-bold text-teal-700 no-underline hover:underline">
                Detail
              </Link>
            </div>

            <div className="mt-4 flex flex-col items-center gap-4 sm:flex-row sm:items-center sm:gap-6">
              <div className="relative h-28 w-28 shrink-0">
                <svg viewBox="0 0 96 96" className="h-full w-full -rotate-90">
                  <circle cx="48" cy="48" r={ringRadius} fill="none" stroke="#e2e8f0" strokeWidth="11" />
                  {patientRatio.total > 0 && (
                    <>
                      <circle
                        cx="48"
                        cy="48"
                        r={ringRadius}
                        fill="none"
                        stroke="#0d9488"
                        strokeWidth="11"
                        strokeDasharray={`${(patientRatio.umumCount / patientRatio.total) * ringCircumference} ${ringCircumference}`}
                        strokeDashoffset="0"
                      />
                      {patientRatio.vipCount > 0 && (
                        <circle
                          cx="48"
                          cy="48"
                          r={ringRadius}
                          fill="none"
                          stroke="#f59e0b"
                          strokeWidth="11"
                          strokeDasharray={`${(patientRatio.vipCount / patientRatio.total) * ringCircumference} ${ringCircumference}`}
                          strokeDashoffset={-((patientRatio.umumCount / patientRatio.total) * ringCircumference)}
                        />
                      )}
                    </>
                  )}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <strong className="text-xl font-extrabold text-slate-900">{patientRatio.total}</strong>
                  <span className="text-[10px] font-bold text-slate-500">Total Pasien</span>
                </div>
              </div>

              <div className="flex w-full flex-1 flex-col gap-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-2 font-semibold text-slate-600">
                    <span className="h-2.5 w-2.5 rounded-full bg-teal-600" />
                    Pasien UMUM
                  </span>
                  <strong className="font-extrabold text-slate-900">
                    {patientRatio.umumCount} ({patientRatio.umumPct}%)
                  </strong>
                </div>
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-2 font-semibold text-slate-600">
                    <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
                    Pasien VIP
                  </span>
                  <strong className="font-extrabold text-slate-900">
                    {patientRatio.vipCount} ({patientRatio.vipPct}%)
                  </strong>
                </div>
                <div className="flex items-center justify-between border-t border-slate-200 pt-2">
                  <span className="inline-flex items-center gap-2 font-semibold text-slate-600">
                    <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
                    Booking Aktif
                  </span>
                  <strong className="font-extrabold text-slate-900">{patientRatio.bookingCount}</strong>
                </div>
              </div>
            </div>
          </Card>
        </div>

        {/* Bottom Analytics Row */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Keterisian Kuota Donut Card */}
          <Card className="border-[1.5px] border-slate-200 p-5">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="m-0 text-[15px] font-extrabold text-slate-900">Keterisian Kuota Sesi</h3>
              <Link href="/admin/jadwal" className="text-xs font-bold text-teal-700 no-underline hover:underline">
                Lihat Jadwal
              </Link>
            </div>
            <div className="flex flex-wrap items-center gap-6">
              <div className="relative h-24 w-24 shrink-0">
                <svg viewBox="0 0 96 96" className="h-full w-full -rotate-90" aria-hidden="true">
                  <circle cx="48" cy="48" r={ringRadius} fill="none" stroke="#e2e8f0" strokeWidth="10" />
                  {quotaRingLength > 0 && (
                    <circle
                      cx="48"
                      cy="48"
                      r={ringRadius}
                      fill="none"
                      stroke="#0d9488"
                      strokeWidth="10"
                      strokeLinecap="round"
                      strokeDasharray={`${quotaRingLength} ${ringCircumference}`}
                    />
                  )}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <strong className="text-lg font-extrabold text-slate-900">{quotaPercentLabel}</strong>
                  <span className="text-[10px] font-bold text-slate-500">Terisi</span>
                </div>
              </div>

              <div className="flex flex-1 flex-col gap-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-600">Total Kuota Aktif</span>
                  <strong className="font-extrabold text-slate-900">{quotaTotals.grandTotal} slot</strong>
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-600">Terisi UMUM</span>
                  <strong className="font-extrabold text-teal-700">
                    {quotaTotals.umumBooked} / {quotaTotals.umumTotal}
                  </strong>
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-600">Terisi VIP</span>
                  <strong className="font-extrabold text-amber-600">
                    {quotaTotals.vipBooked} / {quotaTotals.vipTotal}
                  </strong>
                </div>
                <div className="flex items-center justify-between border-t border-slate-200 pt-1.5">
                  <span className="font-semibold text-slate-600">Sisa Tersedia</span>
                  <strong className="font-extrabold text-slate-900">
                    {quotaTotals.remaining} slot
                  </strong>
                </div>
              </div>
            </div>
          </Card>

          {/* Poliklinik Overview Bar Card */}
          <Card className="min-w-0 border-[1.5px] border-slate-200 p-5">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="m-0 text-[15px] font-extrabold text-slate-900">
                {poliChartMode === 'visits' ? 'Kunjungan Hari Ini per Poli' : 'Ringkasan Dokter & Jadwal per Poli'}
              </h3>
              <Link href="/admin/poliklinik" className="text-xs font-bold text-teal-700 no-underline hover:underline">
                Lihat Poli
              </Link>
            </div>
            {poliChartBars.length === 0 ? (
              <div className="py-8 text-center text-xs font-semibold text-slate-400">
                Belum ada data poliklinik aktif.
              </div>
            ) : (
              <>
                <div role="group" aria-label="Data grafik poliklinik" className="mb-3 flex flex-wrap gap-2">
                  {([
                    ['schedules', 'Dokter & Jadwal'],
                    ['visits', 'Kunjungan Hari Ini'],
                  ] as const).map(([mode, label]) => (
                    <button key={mode} type="button" aria-pressed={poliChartMode === mode}
                      onClick={() => setPoliChartMode(mode)}
                      className={`min-h-9 rounded-full px-3 text-xs font-bold transition-colors ${poliChartMode === mode
                        ? 'bg-teal-700 text-white' : 'bg-slate-100 text-slate-700 hover:bg-teal-50'}`}>
                      {label}
                    </button>
                  ))}
                </div>
                <div tabIndex={0} role="region" aria-label="Grafik per poliklinik" className="overflow-x-auto">
                  <ul className="m-0 flex min-h-28 list-none items-end gap-2 border-b border-slate-200 p-0 pb-2">
                    {poliChartBars.map((bar) => (
                      <li key={bar.id} className="flex min-w-14 flex-1 flex-col items-center gap-1" title={bar.fullName}>
                        <span className="sr-only">{bar.fullName}</span>
                        <div className="flex items-end gap-1.5">
                          {bar.values.map((value, index) => (
                            <div key={poliChartSeries[index]} className="flex w-5 flex-col items-center">
                              <span className="text-[10px] font-bold tabular-nums text-slate-700">
                                <span className="sr-only">{poliChartSeries[index]} </span>{value}
                              </span>
                              <span aria-hidden="true"
                                className={`w-full rounded-t-md motion-safe:transition-[height] ${index === 0 ? 'bg-teal-600' : 'bg-slate-800'}`}
                                style={{ height: `${value === 0 ? 0 : Math.max(3, (value / maxBarVal) * 72)}px` }}
                              />
                            </div>
                          ))}
                        </div>
                        <span className="max-w-[56px] truncate text-[10px] font-bold text-slate-700">{bar.label}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="mt-2.5 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-[11px] font-bold text-slate-600">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-sm bg-teal-600" /> {poliChartSeries[0]}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-sm bg-slate-800" /> {poliChartSeries[1]}
                  </span>
                </div>
              </>
            )}
          </Card>
        </div>
      </div>

      {/* Right Column: Calendar & Today's Schedules */}
      <div className="flex flex-col gap-4">
        <Card className="border-[1.5px] border-slate-200 p-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="m-0 text-[15px] font-extrabold text-slate-900">Kalender</h3>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setCalCursor((d) => new Date(d.getFullYear(), d.getMonth() - 1, 1))}
                className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border-[1.5px] border-slate-200 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50"
                aria-label="Bulan sebelumnya"
              >
                &lsaquo;
              </button>
              <span className="min-w-[105px] text-center text-xs font-extrabold text-slate-900">
                {MONTH_NAMES[calCursor.getMonth()]} {calCursor.getFullYear()}
              </span>
              <button
                type="button"
                onClick={() => setCalCursor((d) => new Date(d.getFullYear(), d.getMonth() + 1, 1))}
                className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border-[1.5px] border-slate-200 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50"
                aria-label="Bulan berikutnya"
              >
                &rsaquo;
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-extrabold text-slate-500">
            {DAY_NAMES.map((dn) => (
              <div key={dn} className="py-1">
                {dn}
              </div>
            ))}
          </div>
          <div className="mt-1 grid grid-cols-7 gap-1 text-center text-xs">
            {calendarCells.map((cell, idx) => {
              if (!cell) return <div key={`empty-${idx}`} aria-hidden="true" />;
              const hasSchedule = scheduledDates.has(cell.date);
              return (
                <time
                  key={cell.date}
                  dateTime={cell.date}
                  aria-current={cell.isToday ? 'date' : undefined}
                  className={`relative flex h-7 items-center justify-center rounded-full font-semibold ${
                    cell.isToday ? 'bg-teal-700 font-extrabold text-white' : 'text-slate-700'
                  }`}
                >
                  {cell.day}
                  {hasSchedule && (
                    <>
                      <span aria-hidden="true" className={`absolute bottom-0.5 size-1.5 rounded-full ${cell.isToday ? 'bg-white' : 'bg-teal-700'}`} />
                      <span className="sr-only"> Ada jadwal praktik</span>
                    </>
                  )}
                </time>
              );
            })}
          </div>
          <p className="mt-2 flex items-center gap-1.5 text-[11px] font-medium text-slate-600">
            <span aria-hidden="true" className="size-1.5 rounded-full bg-teal-700" />
            Ada jadwal praktik
          </p>
        </Card>

        <Card className="border-[1.5px] border-slate-200 p-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="m-0 text-[15px] font-extrabold text-slate-900">Jadwal Praktik</h3>
            <Link href="/admin/jadwal" className="text-xs font-bold text-teal-700 no-underline hover:underline">
              Lihat Semua
            </Link>
          </div>
          {activeSchedules.length === 0 ? (
            <div className="rounded-xl border-[1.5px] border-slate-200 bg-slate-50 px-3 py-5 text-center text-xs font-semibold text-slate-500">
              Belum ada jadwal praktik aktif.
            </div>
          ) : (
            <div className="flex flex-col gap-2.5">
              {activeSchedules.slice(0, 4).map((sch, idx) => (
                <div
                  key={sch.id}
                  className={`rounded-xl border-[1.5px] px-3.5 py-3 ${
                    idx === 0
                      ? 'border-teal-600 bg-white'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-extrabold text-teal-700">
                      Sesi {sch.sessionName} • {sch.timeRange}
                    </span>
                    <StatusBadge tone="teal" size="sm">
                      Aktif
                    </StatusBadge>
                  </div>
                  <div className="mt-1 text-xs font-extrabold text-slate-900">{sch.doctorName}</div>
                  <div className="text-[11px] font-semibold text-slate-500">
                    {sch.polyclinicName} • {sch.practiceDate}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

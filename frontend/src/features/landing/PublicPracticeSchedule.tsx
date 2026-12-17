'use client';

import { useEffect, useState } from 'react';
import { apiRequest } from '@/lib/apiClient';

interface PracticeHours {
  polyclinicName: string;
  doctorName: string;
  days: number[];
  start: string;
  end: string;
}

interface PracticeOverview {
  practiceHours: PracticeHours[];
  activePolyclinics: number;
  activeDoctors: number;
}

const weekdayNames = ['', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'];
const practiceIllustrations = ['doc-budi.jpg', 'doc-siti.jpg', 'doc-aditya.jpg', 'doc-maya.png', 'poli-icon.png'];

function formatDays(days: number[]) {
  if (days.length > 2 && days.every((day, index) => day === days[0] + index)) {
    return `${weekdayNames[days[0]]}–${weekdayNames[days[days.length - 1]]}`;
  }
  return days.map((day) => weekdayNames[day]).join(', ');
}

export function usePublicPracticeOverview() {
  const [overview, setOverview] = useState<PracticeOverview | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]);
    apiRequest<PracticeOverview>('/public/practice-overview', { signal })
      .then((data) => {
        if (!controller.signal.aborted) setOverview(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, []);
  return { overview, failed };
}

export function PublicPracticeSchedule({ hours, failed }: { hours: PracticeHours[] | null; failed: boolean }) {
  const clinics = new Map<string, Map<string, PracticeHours[]>>();
  for (const row of hours ?? []) {
    const doctors = clinics.get(row.polyclinicName) ?? new Map<string, PracticeHours[]>();
    const slots = doctors.get(row.doctorName) ?? [];
    slots.push(row);
    doctors.set(row.doctorName, slots);
    clinics.set(row.polyclinicName, doctors);
  }

  return (
    <section id="poliklinik" className="mx-auto w-[min(1344px,calc(100%-48px))] scroll-mt-24 pb-3 pt-16">
      <div className="mb-9 text-center">
        <h2 className="m-0 text-[clamp(1.7rem,2.5vw,2.25rem)] font-extrabold tracking-[-0.02em] text-[#0d4a4f]">
          Poliklinik &amp; <span className="text-[#16a34a]">Dokter Spesialis</span>
        </h2>
        <p className="mt-2 text-[14.5px] text-slate-500">Jadwal praktik rawat jalan untuk 7 hari, mulai hari ini.</p>
      </div>

      {clinics.size === 0 ? (
        <p role="status" className="py-6 text-center text-sm text-slate-600">
          {failed ? 'Jadwal praktik belum dapat dimuat.' : hours ? 'Belum ada jadwal praktik dalam 7 hari ke depan.' : 'Memuat jadwal praktik…'}
        </p>
      ) : (
        <div className="flex flex-wrap justify-center gap-6">
          {Array.from(clinics, ([clinic, doctors], index) => (
            <article key={clinic} className="flex w-full items-center justify-between gap-3 rounded-[18px] border border-slate-200 bg-slate-50 px-5 py-[22px] md:w-[calc(50%_-_0.75rem)] lg:w-[calc((100%_-_3rem)/3)]">
              <div className="min-w-0">
                <h3 className="m-0 text-[17px] font-bold text-slate-800">{clinic}</h3>
                <div className="mt-2 space-y-3">
                  {Array.from(doctors, ([doctor, slots]) => (
                    <div key={doctor}>
                      <p className="m-0 text-[13.5px] font-semibold text-[#0b878a]">{doctor}</p>
                      <ul className="m-0 mt-1 list-none space-y-1 p-0 text-[12.5px] leading-relaxed text-slate-600">
                        {slots.map((slot) => (
                          <li key={`${slot.start}-${slot.end}`}>
                            {formatDays(slot.days)} · <span className="whitespace-nowrap">{slot.start}–{slot.end} WIB</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </div>
              <figure className="m-0 w-16 shrink-0 text-center sm:w-[82px]">
                <img
                  src={`/images/landing/${practiceIllustrations[index % practiceIllustrations.length]}`}
                  alt=""
                  width={82}
                  height={82}
                  loading="lazy"
                  className="aspect-square w-full rounded-2xl object-cover object-top"
                />
                <figcaption className="mt-1 text-[10px] text-slate-600">Ilustrasi</figcaption>
              </figure>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

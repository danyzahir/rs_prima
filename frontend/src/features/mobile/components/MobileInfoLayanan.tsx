'use client';

import { useRef, useState, type UIEvent } from 'react';
import { ChevronLeftIcon, ChevronRightIcon } from './MobileIcons';

const SERVICE_INFO = [
  {
    title: 'Poli libur hari Minggu',
    description: 'Rawat jalan tersedia Senin–Sabtu, sesuai jadwal praktik dokter.',
    icon: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 10h18m-13 5h2m4 0h2" /></>,
  },
  {
    title: 'Loket dan ruang poli',
    description: 'Nomor loket check-in dan ruang poli tersedia di detail tiket antrean.',
    icon: <><path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z" /><circle cx="12" cy="10" r="2.5" /></>,
  },
  {
    title: 'Identitas pasien',
    description: 'Siapkan identitas pasien bila petugas perlu mencocokkan data saat check-in.',
    icon: <><rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="9" cy="10" r="2" /><path d="M5.5 16a3.5 3.5 0 0 1 7 0M15 10h3m-3 4h3" /></>,
  },
  {
    title: 'Pantau panggilan di HP',
    description: 'Buka tiket di Riwayat untuk melihat status antrean dan nomor yang sedang dipanggil.',
    icon: <><rect x="6" y="2" width="12" height="20" rx="2" /><path d="M11 18h2" /></>,
  },
];

const NAV_BUTTON = 'grid h-11 w-11 place-items-center rounded-lg border border-slate-200 bg-white text-[#065f46] hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 disabled:opacity-40';

export function MobileInfoLayanan() {
  const trackRef = useRef<HTMLUListElement>(null);
  const [active, setActive] = useState(0);

  function handleScroll(event: UIEvent<HTMLUListElement>) {
    const track = event.currentTarget;
    const secondCard = track.children[1] as HTMLLIElement;
    if (!secondCard.offsetLeft) return;
    const index = Math.round(track.scrollLeft / secondCard.offsetLeft);
    setActive(Math.max(0, Math.min(index, SERVICE_INFO.length - 1)));
  }

  function moveTo(index: number) {
    const track = trackRef.current;
    const card = track?.children[index] as HTMLLIElement | undefined;
    if (!track || !card) return;
    track.scrollTo({
      left: card.offsetLeft,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });
  }

  return (
    <section aria-labelledby="mobile-info-layanan-title">
      <h2 id="mobile-info-layanan-title" className="mb-2.5 text-[15px] font-extrabold text-slate-900">
        Info Layanan
      </h2>
      <ul
        ref={trackRef}
        onScroll={handleScroll}
        aria-label="Kartu info layanan"
        className="relative flex snap-x snap-mandatory gap-2 overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden after:w-4 after:shrink-0 after:content-['']"
      >
        {SERVICE_INFO.map(({ title, description, icon }) => (
          <li
            key={title}
            className="relative isolate min-h-[132px] shrink-0 basis-[calc(100%_-_1.5rem)] snap-start snap-always overflow-hidden rounded-xl bg-gradient-to-br from-[#064e3b] via-[#0d7a6f] to-[#14b8a6] p-3.5 text-white
              before:pointer-events-none before:absolute before:bottom-0 before:right-0 before:-z-10 before:h-20 before:w-28 before:bg-white/10 before:[clip-path:polygon(100%_0,100%_100%,0_100%)]
              after:pointer-events-none after:absolute after:bottom-0 after:right-0 after:-z-10 after:h-12 after:w-20 after:bg-[#064e3b]/25 after:[clip-path:polygon(55%_0,100%_100%,0_100%)]"
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"
              className="mb-2 h-5 w-5">
              {icon}
            </svg>
            <h3 className="text-sm font-bold">{title}</h3>
            <p className="mt-1 max-w-[34ch] text-xs leading-relaxed">{description}</p>
          </li>
        ))}
      </ul>
      <div className="mt-2 flex items-center justify-center gap-2.5">
        <button type="button" aria-label="Info sebelumnya" disabled={active === 0}
          onClick={() => moveTo(active - 1)} className={NAV_BUTTON}>
          <ChevronLeftIcon />
        </button>
        <span aria-live="polite" className="min-w-[3.75rem] text-center text-xs tabular-nums text-slate-600">
          {active + 1} dari {SERVICE_INFO.length}
        </span>
        <button type="button" aria-label="Info berikutnya" disabled={active === SERVICE_INFO.length - 1}
          onClick={() => moveTo(active + 1)} className={NAV_BUTTON}>
          <ChevronRightIcon />
        </button>
      </div>
    </section>
  );
}

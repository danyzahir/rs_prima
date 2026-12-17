import type { MobileTab, SubView } from '../types';

interface MobileLayananGridProps {
  onOpenTab: (tab: MobileTab, sub?: SubView) => void;
  expanded?: boolean;
}

function ServiceTileAccent() {
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute right-0 bottom-0 -z-10 h-[52%] max-h-[62px] w-[48%] max-w-[78px]"
    >
      <span className="absolute inset-0 bg-current opacity-[0.09] [clip-path:polygon(100%_0,100%_100%,0_100%)]" />
      <span className="absolute inset-0 bg-current opacity-[0.12] [clip-path:polygon(100%_38%,100%_100%,35%_100%)]" />
    </span>
  );
}

export function MobileLayananGrid({ onOpenTab, expanded = false }: MobileLayananGridProps) {
  const tileClass = `relative isolate flex flex-col items-center justify-center overflow-hidden rounded-2xl border border-slate-100 bg-white text-center shadow-sm transition active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 ${expanded ? 'min-h-28 p-4' : 'p-2.5'}`;
  const titleClass = `font-bold leading-tight text-slate-800 ${expanded ? 'text-sm' : 'text-[11px]'}`;
  const detailClass = `mt-0.5 leading-tight text-slate-600 ${expanded ? 'text-xs' : 'text-[9.5px]'}`;

  return (
    <nav aria-label="Menu layanan" data-guide-target={expanded ? 'services-grid' : undefined} className={expanded ? 'grid grid-cols-2 gap-3' : 'grid grid-cols-4 gap-2'}>
      <button
        type="button"
        onClick={() => onOpenTab('booking')}
        className={`${tileClass} text-[#0d9488]`}
      >
        <ServiceTileAccent />
        <div className="w-10 h-10 flex items-center justify-center mb-1">
          <svg className="w-6 h-6" viewBox="0 0 24 24" fill="currentColor">
            <path d="M9 2a2 2 0 00-2 2H5a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2V6a2 2 0 00-2-2h-2a2 2 0 00-2-2H9zm0 2h6v2H9V4zm3 5a1 1 0 011 1v2h2a1 1 0 110 2h-2v2a1 1 0 11-2 0v-2H9a1 1 0 110-2h2v-2a1 1 0 011-1z" />
          </svg>
        </div>
        <span className={titleClass}>Booking</span>
        <span className={detailClass}>Daftar poli</span>
      </button>

      <button
        type="button"
        onClick={() => onOpenTab('beranda', 'riwayat')}
        className={`${tileClass} text-emerald-600`}
      >
        <ServiceTileAccent />
        <div className="w-10 h-10 flex items-center justify-center mb-1">
          <svg className="w-6 h-6" viewBox="0 0 24 24" fill="currentColor">
            <path d="M6 2a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8.414a2 2 0 00-.586-1.414l-4.414-4.414A2 2 0 0013.586 2H6zm7 1.5L18.5 9H14a1 1 0 01-1-1V3.5zm2.207 9.207l-3.75 3.75a1 1 0 01-1.414 0l-1.75-1.75a1 1 0 111.414-1.414l1.043 1.043 3.043-3.043a1 1 0 111.414 1.414z" />
          </svg>
        </div>
        <span className={titleClass}>Riwayat</span>
        <span className={detailClass}>Cek tiket</span>
      </button>

      <button
        type="button"
        onClick={() => onOpenTab('beranda', 'jadwal')}
        className={`${tileClass} text-sky-600`}
      >
        <ServiceTileAccent />
        <div className="w-10 h-10 flex items-center justify-center mb-1">
          <svg className="w-6 h-6" viewBox="0 0 24 24" fill="currentColor">
            <path d="M7 2a1 1 0 011 1v1h8V3a1 1 0 112 0v1h1a2 2 0 012 2v2H3V6a2 2 0 012-2h1V3a1 1 0 011-1zm14 8H3v9a2 2 0 002 2h14a2 2 0 002-2v-9zm-9 3a1 1 0 011 1v1.586l1.293 1.293a1 1 0 01-1.414 1.414l-1.586-1.586A1 1 0 0111 16v-2a1 1 0 011-1z" />
          </svg>
        </div>
        <span className={titleClass}>Jadwal</span>
        <span className={detailClass}>Dokter</span>
      </button>

      <a
        href="tel:0215550199"
        className={`${tileClass} text-rose-600`}
      >
        <ServiceTileAccent />
        <div className="w-10 h-10 flex items-center justify-center mb-1">
          <svg className="w-6 h-6" viewBox="0 0 24 24" fill="currentColor">
            <path d="M12 2L4 5v6.09c0 5.05 3.41 9.76 8 10.91 4.59-1.15 8-5.86 8-10.91V5l-8-3zm-1 6h2v3h3v2h-3v3h-2v-3H8v-2h3V8z" />
          </svg>
        </div>
        <span className={titleClass}>IGD 24J</span>
        <span className={detailClass}>555-0199</span>
      </a>
    </nav>
  );
}

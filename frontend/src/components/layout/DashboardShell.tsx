'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import type { AuthenticatedUser } from '@/features/auth/types/auth.types';
import { useToast } from '@/components/ui';
import { emitPageSearch } from '@/lib/usePageSearch';
import { clearOperationalSession } from '@/features/auth/utils/sessionStorage';
import { apiRequest } from '@/lib/apiClient';
import { useQueueStore } from '@/features/queue/store/QueueContext';

interface NavItem {
  href: string;
  label: string;
  badgeCount?: number;
  icon: React.ReactNode;
}

const sidebarHover = 'hover:bg-slate-100 hover:text-slate-900';
const sidebarActiveBackground = 'bg-[linear-gradient(135deg,#065f46_0%,#0d9488_58%,#10b981_100%)]';
const sidebarText = 'text-[13px]';
const sidebarIdleText = 'font-medium text-slate-700';
const sidebarActive = `${sidebarActiveBackground} font-semibold text-white shadow-[0_3px_10px_rgba(13,148,136,0.22)]`;

const PAGE_TITLES: Record<string, { title: string; subtitle: string }> = {
  '/loket/booking': {
    title: 'Booking Rawat Jalan',
    subtitle: 'Pendaftaran pasien rawat jalan & penerbitan nomor antrean',
  },
  '/profile': {
    title: 'Profil Pengguna',
    subtitle: 'Kelola identitas akun, peran akses, dan kata sandi Anda',
  },
  '/loket/checkin': {
    title: 'Riwayat & Check-In',
    subtitle: 'Verifikasi kedatangan pasien dan pengelolaan jadwal booking',
  },
  '/loket/scan': {
    title: 'Scan QR Check-In',
    subtitle: 'Pemindaian QR tiket booking pasien untuk verifikasi check-in loket',
  },
  '/antrean/tts': {
    title: 'Panel Panggil TTS',
    subtitle: 'Pemanggilan antrean berbasis poliklinik dengan suara Text-to-Speech',
  },
  '/antrean/tv': {
    title: 'Display TV Antrean',
    subtitle: 'Monitor layar tunggu ruang poliklinik real-time',
  },
  '/antrean/log': {
    title: 'Log Panggilan',
    subtitle: 'Rekap riwayat pemanggilan antrean & audit panggilan ulang',
  },
  '/admin/dokter': {
    title: 'Master Data Dokter',
    subtitle: 'Kelola profil dokter spesialis, inisial antrean (AD, BS, SA), & status aktif praktik',
  },
  '/admin/dashboard': {
    title: 'Dashboard Admin',
    subtitle: 'Ringkasan operasional rawat jalan, kuota sesi, dan master data RS Prima',
  },
  '/admin/poliklinik': {
    title: 'Master Data Poliklinik',
    subtitle: 'Kelola unit poliklinik spesialis rawat jalan, kode poli, dan nomor ruangan periksa',
  },
  '/admin/jadwal': {
    title: 'Jadwal & Kuota',
    subtitle: 'Atur sesi praktik dokter & pecahan kuota UMUM / VIP (schedules & schedule_quotas)',
  },
  '/admin/pasien': {
    title: 'Master Data Pasien & Kategori',
    subtitle: 'Kelola profil identitas rekam medis pasien & jalur kategori UMUM / VIP',
  },
  '/admin/akun': {
    title: 'Master Data Akun Pengguna',
    subtitle: 'Kelola akun multi-peran: ADMIN, PETUGAS_LOKET, PERAWAT (per poli), DOKTER, & USER',
  },
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'RS';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

const SEARCH_PLACEHOLDERS: Record<string, string> = {
  '/admin/dashboard': 'Cari dokter atau poliklinik di ringkasan...',
  '/admin/dokter': 'Cari nama dokter, inisial, atau spesialisasi...',
  '/admin/poliklinik': 'Cari kode poli, nama poliklinik, atau ruangan...',
  '/admin/jadwal': 'Cari jadwal dokter, poliklinik, atau sesi...',
  '/admin/pasien': 'Cari nama pasien, NIK, atau No. RM...',
  '/admin/akun': 'Cari username, nama lengkap, atau email...',
  '/loket/booking': 'Cari di halaman booking...',
  '/loket/checkin': 'Cari nama pasien, NIK, No. RM, atau kode booking...',
  '/loket/scan': 'Scan atau ketik kode booking / nomor antrean...',
  '/antrean/tts': 'Cari antrean atau nama pasien...',
  '/antrean/log': 'Cari log panggilan antrean...',
  '/antrean/tv': 'Display TV Antrean...',
  '/profile': 'Profil pengguna...',
};

export const DashboardShell: React.FC<{ children: React.ReactNode; session: AuthenticatedUser }> = ({ children, session }) => {
  const pathname = usePathname();
  const router = useRouter();
  const { pendingCheckInBadgeCount, readyTtsBadgeCount } = useQueueStore();
  const {
    showToast,
    notifications,
    unreadCount,
    markAsRead,
    markAllAsRead,
    archiveNotification,
  } = useToast();
  const [notifTab, setNotifTab] = useState<'inbox' | 'general'>('inbox');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [masterDataOpen, setMasterDataOpen] = useState(true);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [topSearch, setTopSearch] = useState('');
  const headerRef = useRef<HTMLDivElement>(null);
  const isAdmin = session.role === 'ADMIN';
  const isPerawat = session.role === 'PERAWAT';
  const isDoctor = session.role === 'DOKTER';

  useEffect(() => {
    setTopSearch('');
    emitPageSearch('');
  }, [pathname]);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
        setNotifOpen(false);
        setInfoOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const roleBadgeText = session.role;
  const roleSubtitle = isAdmin
    ? 'Akses: Master Data RS (ADM-01)'
    : isPerawat
      ? `Poliklinik: ${session.polyclinicName || 'Sesuai Penugasan'}`
      : isDoctor ? 'Akses: Display Antrean' : `Akses: ${session.counterNumber ?? 'Loket Pendaftaran'}`;

  const currentHeader = PAGE_TITLES[pathname] || {
    title: 'Dashboard Operasional',
    subtitle: 'RS Prima • Sistem Antrean Rawat Jalan',
  };

  const loketItems: NavItem[] = [
    {
      href: '/loket/booking',
      label: 'Booking Rawat Jalan',
      icon: (
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="4" width="18" height="18" rx="2" />
          <line x1="16" y1="2" x2="16" y2="6" />
          <line x1="8" y1="2" x2="8" y2="6" />
          <line x1="3" y1="10" x2="21" y2="10" />
          <line x1="12" y1="14" x2="12" y2="18" />
          <line x1="10" y1="16" x2="14" y2="16" />
        </svg>
      ),
    },
    {
      href: '/loket/scan',
      label: 'Scan QR Check-In',
      icon: (
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="3" width="7" height="7" rx="1" />
          <rect x="14" y="3" width="7" height="7" rx="1" />
          <rect x="3" y="14" width="7" height="7" rx="1" />
          <path d="M14 14h3v3h-3zM19 14h2v2h-2zM14 19h2v2h-2zM18 18h3v3h-3z" />
        </svg>
      ),
    },
    {
      href: '/loket/checkin',
      label: 'Riwayat & Check-In',
      badgeCount: pendingCheckInBadgeCount,
      icon: (
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <polyline points="9 11 12 14 22 4" />
          <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
        </svg>
      ),
    },
  ];

  const antreanItems: NavItem[] = [
    {
      href: '/antrean/tts',
      label: 'Panel Panggil TTS',
      badgeCount: readyTtsBadgeCount,
      icon: (
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
          <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
          <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
        </svg>
      ),
    },
    {
      href: '/antrean/tv',
      label: 'Display TV Antrean',
      icon: (
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="2" y="3" width="20" height="14" rx="2" />
          <line x1="8" y1="21" x2="16" y2="21" />
          <line x1="12" y1="17" x2="12" y2="21" />
        </svg>
      ),
    },
    {
      href: '/antrean/log',
      label: 'Log Panggilan',
      icon: (
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="10" />
          <polyline points="12 6 12 12 16 14" />
        </svg>
      ),
    },
  ];

  const adminDashboardItem: NavItem = {
      href: '/admin/dashboard',
      label: 'Dashboard',
      icon: (
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="3" width="7" height="9" rx="1.5" />
          <rect x="14" y="3" width="7" height="5" rx="1.5" />
          <rect x="14" y="12" width="7" height="9" rx="1.5" />
          <rect x="3" y="16" width="7" height="5" rx="1.5" />
        </svg>
      ),
  };

  const masterDataItems: NavItem[] = [
    {
      href: '/admin/dokter',
      label: 'Data Dokter',
      icon: (
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4.8 2.3A.3.3 0 1 0 5 2H4a2 2 0 0 0-2 2v5a6 6 0 0 0 6 6v0a6 6 0 0 0 6-6V4a2 2 0 0 0-2-2h-1a.2.2 0 1 0 .3.3" />
          <path d="M8 15v1a6 6 0 0 0 6 6v0a6 6 0 0 0 6-6v-4" />
          <circle cx="20" cy="10" r="2" />
        </svg>
      ),
    },
    {
      href: '/admin/poliklinik',
      label: 'Poliklinik',
      icon: (
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 21h18" />
          <path d="M5 21V7l8-4v18" />
          <path d="M19 21V11l-6-4" />
          <path d="M9 9v.01" />
          <path d="M9 12v.01" />
          <path d="M9 15v.01" />
          <path d="M9 18v.01" />
        </svg>
      ),
    },
    {
      href: '/admin/pasien',
      label: 'Data Pasien',
      icon: (
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
          <path d="M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
      ),
    },
    {
      href: '/admin/akun',
      label: 'Akun Pengguna',
      icon: (
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
          <polyline points="9 12 11 14 15 10" />
        </svg>
      ),
    },
  ];

  const adminScheduleItem: NavItem = {
    href: '/admin/jadwal',
    label: 'Jadwal & Kuota',
    icon: (
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="4" width="18" height="18" rx="2" />
        <line x1="16" y1="2" x2="16" y2="6" />
        <line x1="8" y1="2" x2="8" y2="6" />
        <line x1="3" y1="10" x2="21" y2="10" />
      </svg>
    ),
  };

  const masterDataActive = isAdmin && masterDataItems.some((item) => item.href === pathname);
  useEffect(() => {
    if (masterDataActive) setMasterDataOpen(true);
  }, [masterDataActive, pathname]);

  function renderNavItem(item: NavItem) {
    const active = pathname === item.href;
    return (
      <Link
        key={item.href}
        href={item.href}
        aria-current={active ? 'page' : undefined}
        onClick={() => setMobileMenuOpen(false)}
        className={`flex h-10 items-center justify-between rounded-[10px] px-3 no-underline transition-colors ${sidebarText} ${
          active
            ? sidebarActive
            : `${sidebarIdleText} ${sidebarHover}`
        }`}
      >
        <span className="inline-flex items-center gap-2.5">
          <span className="inline-flex items-center opacity-90">{item.icon}</span>
          <span>{item.label}</span>
        </span>
        {typeof item.badgeCount === 'number' && (
          <span
            className={`inline-flex h-5 min-w-[22px] items-center justify-center rounded-full px-1.5 text-[11px] font-bold text-white ${
              active
                ? 'border border-white/35 bg-white/20'
                : 'bg-[linear-gradient(135deg,#065f46_0%,#0d9488_58%,#10b981_100%)]'
            }`}
          >
            {item.badgeCount}
          </span>
        )}
      </Link>
    );
  }

  async function handleLogout() {
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
      clearOperationalSession();
      router.replace('/login');
    } catch {
      showToast('Gagal keluar. Coba lagi saat koneksi tersedia.', { tone: 'warning' });
    }
  }

  const quickSearchHref = isAdmin
    ? '/admin/dokter'
    : isPerawat
      ? '/antrean/tts'
      : isDoctor ? '/antrean/tv' : '/loket/checkin';

  return (
    <div className="grid min-h-dvh grid-cols-1 bg-[#f5f7f8] min-[1024px]:grid-cols-[264px_1fr]">
      {/* Mobile/Tablet Topbar (< 1024px) */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3 min-[1024px]:hidden">
        <div className="flex items-center gap-2.5">
          <img
            src="/images/logo-prima.png"
            alt="Logo RS Prima"
            className="h-[38px] w-[38px] shrink-0 rounded-[10px] border border-slate-100 bg-white object-contain p-0.5 shadow-xs"
          />
          <div>
            <strong className="block text-base font-bold leading-[1.2] text-slate-900">
              RS PRIMA
            </strong>
            <span className="block text-[11.5px] text-slate-500">
              {isAdmin ? 'Panel Admin • Master Data' : 'Dashboard Rawat Jalan'}
            </span>
          </div>
        </div>
        <button
          type="button"
          className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-[10px] border border-slate-200 bg-white text-slate-800"
          aria-expanded={mobileMenuOpen}
          aria-label="Toggle Menu Navigasi"
          onClick={() => setMobileMenuOpen((v) => !v)}
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <line x1="3" y1="6" x2="21" y2="6" />
            <line x1="3" y1="12" x2="21" y2="12" />
            <line x1="3" y1="18" x2="21" y2="18" />
          </svg>
        </button>
      </header>

      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/45 min-[1024px]:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Uniform Role-Scoped Sidebar Navigation */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex h-dvh w-[264px] flex-col justify-between overflow-y-auto border-r border-slate-200 bg-white px-3.5 pb-4 pt-[18px] transition-transform duration-200 min-[1024px]:sticky min-[1024px]:top-0 min-[1024px]:w-auto min-[1024px]:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div>
          <div className="flex items-center gap-[11px] px-1 pb-5 pt-0.5">
            <img
              src="/images/logo-prima.png"
              alt="Logo RS Prima"
              className="h-[38px] w-[38px] shrink-0 rounded-[10px] border border-slate-100 bg-white object-contain p-0.5 shadow-xs"
            />
            <div>
              <div className="text-base font-bold leading-[1.2] text-slate-900">RS PRIMA</div>
              <div className="block text-[11.5px] text-slate-500">
                {isAdmin ? 'Panel Admin • Master Data' : 'Dashboard Rawat Jalan'}
              </div>
            </div>
          </div>

          <nav aria-label="Menu Dashboard RS Prima">
            <div className="mt-2 flex flex-col gap-1">
              {isAdmin && (
                <>
                  {renderNavItem(adminDashboardItem)}
                  <button
                    type="button"
                    aria-controls="admin-master-data-nav"
                    aria-expanded={masterDataOpen}
                    onClick={() => setMasterDataOpen((open) => !open)}
                    className={`group relative isolate flex h-10 w-full cursor-pointer items-center gap-2.5 rounded-[10px] px-3 text-left transition-colors hover:text-white focus-visible:text-white ${sidebarText} ${
                      masterDataActive ? sidebarActive : sidebarIdleText
                    }`}
                  >
                    {!masterDataActive && (
                      <span aria-hidden="true" className={`pointer-events-none absolute inset-0 -z-10 rounded-[inherit] opacity-0 motion-safe:transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 ${sidebarActiveBackground}`} />
                    )}
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <ellipse cx="12" cy="5" rx="8" ry="3" />
                      <path d="M4 5v14a8 3 0 0 0 16 0V5M4 12a8 3 0 0 0 16 0" />
                    </svg>
                    <span>Master Data</span>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
                      className={`ml-auto shrink-0 motion-safe:transition-transform ${masterDataOpen ? '' : '-rotate-90'}`}>
                      <path d="m6 9 6 6 6-6" />
                    </svg>
                  </button>
                  <div id="admin-master-data-nav" hidden={!masterDataOpen}>
                    <div className="ml-[19px] flex flex-col gap-1 border-l border-slate-200 pl-2">
                      {masterDataItems.map(renderNavItem)}
                    </div>
                  </div>
                  {renderNavItem(adminScheduleItem)}
                </>
              )}
              {isPerawat && antreanItems.map(renderNavItem)}
              {isDoctor && antreanItems.filter((item) => item.href === '/antrean/tv').map(renderNavItem)}
              {session.role === 'PETUGAS_LOKET' && loketItems.map(renderNavItem)}
            </div>
          </nav>
        </div>
      </aside>

      <main className="min-w-0 [padding:clamp(16px,2vw,24px)]">
        {/* Uniform Full-Width Top Header Bar */}
        <div className="relative mb-[18px] w-full" ref={headerRef}>
          <div className="flex h-[52px] w-full items-center justify-between gap-3 rounded-2xl border-[1.5px] border-slate-200 bg-white px-4 shadow-[0_2px_10px_rgba(15,23,42,0.04)]">
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-slate-400" aria-hidden="true">
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
              <input
                type="text"
                value={topSearch}
                onChange={(e) => {
                  const val = e.target.value;
                  setTopSearch(val);
                  emitPageSearch(val);
                }}
                placeholder={SEARCH_PLACEHOLDERS[pathname] || 'Cari di halaman ini...'}
                aria-label="Cari di halaman ini"
                className="w-full max-w-[420px] border-none bg-transparent text-[13px] font-medium text-slate-800 placeholder:text-slate-400 focus:outline-none"
              />
              {topSearch && (
                <button
                  type="button"
                  onClick={() => {
                    setTopSearch('');
                    emitPageSearch('');
                  }}
                  className="cursor-pointer rounded-md border-none bg-slate-100 px-1.5 py-0.5 text-[11px] font-bold text-slate-500 hover:bg-slate-200 hover:text-slate-800"
                  aria-label="Hapus pencarian"
                >
                  &times;
                </button>
              )}
            </div>

            <div className="relative flex items-center gap-1.5">
              <button
                type="button"
                className="relative inline-flex h-[34px] w-[34px] cursor-pointer items-center justify-center rounded-full border-none bg-transparent text-slate-700 transition-colors hover:bg-slate-100 hover:text-[#0d5c63] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
                title="Notifikasi Aktivitas"
                aria-label="Notifikasi Aktivitas"
                onClick={() => {
                  setUserMenuOpen(false);
                  setInfoOpen(false);
                  setNotifOpen((v) => !v);
                }}
              >
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
                  <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                </svg>
                {unreadCount > 0 && (
                  <span
                    className="absolute right-2 top-[7px] h-[7px] w-[7px] rounded-full border-[1.5px] border-white bg-orange-500"
                    aria-hidden="true"
                  />
                )}
              </button>

              <span className="h-[22px] w-px shrink-0 bg-slate-200" aria-hidden="true" />

              <button
                type="button"
                className="inline-flex cursor-pointer items-center gap-[9px] rounded-full border-none bg-transparent py-0.5 pl-1 pr-0.5 font-[inherit] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
                onClick={() => {
                  setNotifOpen(false);
                  setInfoOpen(false);
                  setUserMenuOpen((v) => !v);
                }}
                aria-expanded={userMenuOpen}
              >
                <span
                  aria-hidden="true"
                  className="inline-flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-full border border-teal-200 bg-teal-600 text-[12px] font-bold tracking-wide text-white"
                >
                  {getInitials(session.fullName)}
                </span>
                <span className="flex max-w-[148px] flex-col items-start text-left">
                  <strong className="text-[12.5px] font-bold leading-[1.2] text-slate-900">
                    {session.fullName}
                  </strong>
                  <span className="max-w-full overflow-hidden text-ellipsis whitespace-nowrap text-[11px] text-slate-500">
                    {session.email || `${session.username}@rsprima.id`}
                  </span>
                </span>
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className={`shrink-0 text-slate-500 transition-transform duration-150 ${
                    userMenuOpen ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                >
                  <polyline points="6 9 12 15 18 9" />
                </svg>
              </button>
            </div>

            {notifOpen && (() => {
              const inboxItems = notifications.filter((n) => !n.archived && n.category === 'inbox');
              const generalItems = notifications.filter((n) => !n.archived && n.category === 'general');
              const visibleItems = notifTab === 'inbox' ? inboxItems : generalItems;
              const inboxUnread = inboxItems.filter((n) => n.unread).length;

              return (
                <div
                  className="absolute right-0 top-[calc(100%+8px)] z-[60] w-[min(390px,calc(100vw-32px))] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_12px_30px_rgba(15,23,42,0.12)]"
                  role="dialog"
                  aria-label="Notifikasi"
                >
                  <div className="flex items-center justify-between gap-2 px-[18px] pb-2.5 pt-4">
                    <h4 className="m-0 text-base font-bold text-slate-900">Notifikasi</h4>
                    <button
                      type="button"
                      className="cursor-pointer border-none bg-transparent p-0 text-[12px] font-medium text-slate-500 enabled:hover:text-slate-900 enabled:hover:underline disabled:cursor-default disabled:opacity-45"
                      onClick={markAllAsRead}
                      disabled={unreadCount === 0}
                    >
                      Tandai semua dibaca
                    </button>
                  </div>

                  <div className="flex items-center gap-[18px] border-b border-slate-200 px-[18px]" role="tablist">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={notifTab === 'inbox'}
                      className={`relative -mb-px inline-flex cursor-pointer items-center gap-1.5 border-b-2 border-x-0 border-t-0 bg-transparent px-0.5 py-2.5 text-[13px] font-semibold ${
                        notifTab === 'inbox'
                          ? 'border-b-slate-900 text-slate-900'
                          : 'border-b-transparent text-slate-500'
                      }`}
                      onClick={() => setNotifTab('inbox')}
                    >
                      <span>Masuk</span>
                      <span
                        className={`inline-flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 text-[11px] font-bold ${
                          notifTab === 'inbox'
                            ? 'bg-slate-900 text-white'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {inboxUnread > 0 ? inboxUnread : inboxItems.length}
                      </span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={notifTab === 'general'}
                      className={`relative -mb-px inline-flex cursor-pointer items-center gap-1.5 border-b-2 border-x-0 border-t-0 bg-transparent px-0.5 py-2.5 text-[13px] font-semibold ${
                        notifTab === 'general'
                          ? 'border-b-slate-900 text-slate-900'
                          : 'border-b-transparent text-slate-500'
                      }`}
                      onClick={() => setNotifTab('general')}
                    >
                      <span>Umum</span>
                      <span
                        className={`inline-flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 text-[11px] font-bold ${
                          notifTab === 'general'
                            ? 'bg-slate-900 text-white'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {generalItems.length}
                      </span>
                    </button>
                  </div>

                  <div className="max-h-[360px] overflow-y-auto">
                    {visibleItems.length === 0 ? (
                      <div className="px-[18px] py-7 text-center text-[13px] text-slate-500">
                        Belum ada notifikasi pada tab ini.
                      </div>
                    ) : (
                      visibleItems.map((item) => (
                        <div
                          key={item.id}
                          className={`group flex cursor-pointer items-start gap-3 border-b border-slate-100 px-[18px] py-3.5 transition-colors last:border-b-0 hover:bg-slate-50 ${
                            item.unread ? 'bg-[#fcfdff]' : ''
                          }`}
                          onClick={() => markAsRead(item.id)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') markAsRead(item.id);
                          }}
                        >
                          <div className="relative h-[38px] w-[38px] shrink-0">
                            <span
                              aria-hidden="true"
                              className="inline-flex h-[38px] w-[38px] items-center justify-center rounded-full border border-teal-200 bg-teal-600 text-[12px] font-bold tracking-wide text-white"
                            >
                              {getInitials(item.actor)}
                            </span>
                            {item.unread && (
                              <span
                                className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-white bg-emerald-500"
                                aria-hidden="true"
                              />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="m-0 text-[13px] leading-[1.4] text-slate-700">
                              <strong className="font-semibold text-slate-900">{item.actor}</strong>{' '}
                              {item.message}
                            </p>
                            <span className="mt-[3px] block text-[11.5px] text-slate-500">
                              {item.timeLabel} &bull; {item.module}
                            </span>
                          </div>
                          <div className="flex shrink-0 flex-col items-center gap-1.5 pt-1">
                            {item.unread && (
                              <span
                                className="h-[7px] w-[7px] rounded-full bg-indigo-500"
                                aria-label="Belum dibaca"
                              />
                            )}
                            {!item.archived && (
                              <button
                                type="button"
                                className="cursor-pointer rounded-md border-none bg-transparent px-1 py-0.5 text-[15px] leading-none text-slate-400 transition-colors hover:bg-slate-200 hover:text-slate-900"
                                title="Hapus notifikasi"
                                aria-label="Hapus notifikasi"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  archiveNotification(item.id);
                                }}
                              >
                                &times;
                              </button>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              );
            })()}

            {infoOpen && (
              <div
                className="absolute right-0 top-[calc(100%+8px)] z-[60] w-[268px] rounded-[14px] border border-slate-200 bg-white p-3.5 shadow-[0_12px_30px_rgba(15,23,42,0.12)]"
                role="dialog"
                aria-label="Status Sesi"
              >
                <div className="mb-2 text-xs font-bold text-[#0d5c63]">Status Sesi Aktif</div>
                <p className="text-xs leading-[1.45] text-slate-600">
                  Masuk sebagai <strong>{roleBadgeText}</strong> ({roleSubtitle}).{' '}
                  {isAdmin
                    ? 'Akses khusus pengelolaan Master Data RS (Dokter, Poli, Jadwal, Pasien, Akun).'
                    : isPerawat
                      ? 'Akses dibatasi pada modul Antrean & Speaker sesuai poliklinik.'
                      : isDoctor ? 'Akses tampilan antrean.' : 'Akses dibatasi pada modul Booking & Check-In Loket.'}
                </p>
              </div>
            )}

            {userMenuOpen && (
              <div
                className="absolute right-0 top-[calc(100%+8px)] z-[60] w-[220px] rounded-[16px] border border-slate-200 bg-white p-2 shadow-[0_14px_34px_rgba(15,23,42,0.12)]"
                role="menu"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setUserMenuOpen(false);
                    router.push('/profile');
                  }}
                  className="flex w-full cursor-pointer items-center gap-3 rounded-[12px] border-none bg-slate-100/80 px-3 py-2.5 text-left font-[inherit] text-[13.5px] font-semibold text-slate-900 transition-colors hover:bg-slate-100"
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-slate-800" aria-hidden="true">
                    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                    <circle cx="12" cy="7" r="4" />
                  </svg>
                  <span>Profile</span>
                </button>

                <div className="my-1.5 h-px bg-slate-100" />

                <button
                  type="button"
                  role="menuitem"
                  onClick={handleLogout}
                  className="flex w-full cursor-pointer items-center gap-3 rounded-[12px] border-none bg-transparent px-3 py-2.5 text-left font-[inherit] text-[13.5px] font-semibold text-red-600 transition-colors hover:bg-red-50"
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0" aria-hidden="true">
                    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                    <polyline points="16 17 21 12 16 7" />
                    <line x1="21" y1="12" x2="9" y2="12" />
                  </svg>
                  <span>Keluar</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {children}
      </main>
    </div>
  );
};

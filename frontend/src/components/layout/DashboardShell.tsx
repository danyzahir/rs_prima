'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import type { AuthenticatedUser } from '@/features/auth/types/auth.types';
import { useToast } from '@/components/ui';
import {
  clearOperationalSession,
  getOperationalSession,
  SESSION_CHANGE_EVENT,
} from '@/features/auth/utils/sessionStorage';
import { useQueueStore } from '@/features/queue/store/QueueContext';

interface NavItem {
  href: string;
  label: string;
  badgeCount?: number;
  icon: React.ReactNode;
}

const PAGE_TITLES: Record<string, { title: string; subtitle: string }> = {
  '/loket/booking': {
    title: 'Booking Rawat Jalan',
    subtitle: 'Pendaftaran pasien rawat jalan & penerbitan nomor antrean',
  },
  '/loket/checkin': {
    title: 'Riwayat & Check-In',
    subtitle: 'Verifikasi kedatangan pasien dan pengelolaan jadwal booking',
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
  '/admin/poliklinik': {
    title: 'Master Data Poliklinik',
    subtitle: 'Kelola unit poliklinik spesialis rawat jalan, kode poli, dan nomor ruangan periksa',
  },
  '/admin/jadwal': {
    title: 'Master Data Jadwal & Kuota',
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

function getSsrSafeSession(pathname: string): AuthenticatedUser {
  if (pathname.startsWith('/admin')) {
    return {
      uid: 'demo-admin-01',
      username: 'admin.utama',
      email: 'admin.utama@rsprima.id',
      fullName: 'Admin Utama RS',
      role: 'ADMIN',
      isActive: true,
    };
  }
  if (pathname.startsWith('/antrean')) {
    return {
      uid: 'demo-perawat-1',
      username: 'perawat.dalam',
      email: 'perawat.dalam@rsprima.id',
      fullName: 'Ns. Rina Kartika, S.Kep',
      role: 'PERAWAT',
      isActive: true,
      polyclinicId: 1,
      polyclinicName: 'Poliklinik Penyakit Dalam',
    };
  }
  return {
    uid: 'demo-loket-01',
    username: 'admin.loket',
    email: 'admin.loket@rsprima.id',
    fullName: 'Siti Nurhaliza',
    role: 'PETUGAS_LOKET',
    isActive: true,
  };
}

export const DashboardShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const pathname = usePathname();
  const router = useRouter();
  const { pendingCheckInBadgeCount, readyTtsBadgeCount } = useQueueStore();
  const {
    notifications,
    unreadCount,
    markAsRead,
    markAllAsRead,
    archiveNotification,
    clearNotifications,
  } = useToast();
  const [notifTab, setNotifTab] = useState<'inbox' | 'general' | 'archived'>('inbox');
  const [session, setSession] = useState<AuthenticatedUser>(() => getSsrSafeSession(pathname));
  const [mounted, setMounted] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const headerRef = useRef<HTMLDivElement>(null);
  const loggingOutRef = useRef(false);

  useEffect(() => {
    const sync = () => {
      if (loggingOutRef.current) return;
      setSession(getOperationalSession());
    };
    sync();
    setMounted(true);
    window.addEventListener(SESSION_CHANGE_EVENT, sync);
    return () => window.removeEventListener(SESSION_CHANGE_EVENT, sync);
  }, []);

  const isAdmin = session.role === 'ADMIN';
  const isPerawat = session.role === 'PERAWAT';

  // Strict RBAC route guard (runs only after client sessionStorage hydration):
  useEffect(() => {
    if (!mounted || loggingOutRef.current) return;
    if (isAdmin && !pathname.startsWith('/admin')) {
      router.replace('/admin/dokter');
    } else if (isPerawat && !pathname.startsWith('/antrean')) {
      router.replace('/antrean/tts');
    } else if (!isAdmin && !isPerawat && !pathname.startsWith('/loket')) {
      router.replace('/loket/booking');
    }
  }, [mounted, isAdmin, isPerawat, pathname, router]);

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

  const roleBadgeText = isAdmin ? 'ADMIN' : isPerawat ? 'PERAWAT' : 'PETUGAS_LOKET';
  const roleSubtitle = isAdmin
    ? 'Akses: Master Data RS (ADM-01)'
    : isPerawat
      ? `Poliklinik: ${session.polyclinicName || 'Sesuai Penugasan'}`
      : 'Akses: Modul Loket Pendaftaran';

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

  const adminItems: NavItem[] = [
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

  function renderNavGroup(title: string, items: NavItem[]) {
    return (
      <div className="mt-3.5">
        <div className="px-2 pb-2 text-[11px] font-bold tracking-[0.04em] text-slate-400">
          {title}
        </div>
        <div className="flex flex-col gap-1">
          {items.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileMenuOpen(false)}
                className={`flex h-10 items-center justify-between rounded-[10px] px-3 text-[13px] no-underline transition-colors ${
                  active
                    ? 'bg-[linear-gradient(135deg,#065f46_0%,#0d9488_58%,#10b981_100%)] font-semibold text-white shadow-[0_3px_10px_rgba(13,148,136,0.22)]'
                    : 'font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900'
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
          })}
        </div>
      </div>
    );
  }

  function handleLogout() {
    loggingOutRef.current = true;
    clearOperationalSession();
    router.replace('/login');
  }

  const quickSearchHref = isAdmin
    ? '/admin/dokter'
    : isPerawat
      ? '/antrean/tts'
      : '/loket/checkin';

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
            {isAdmin && renderNavGroup('MASTER DATA', adminItems)}
            {isPerawat && renderNavGroup('ANTREAN & SPEAKER', antreanItems)}
            {!isAdmin && !isPerawat && renderNavGroup('LOKET PENDAFTARAN', loketItems)}
          </nav>
        </div>
      </aside>

      <main className="min-w-0 [padding:clamp(16px,2vw,24px)]">
        {/* Uniform Top Header Bar */}
        <div
          className="relative mb-[18px] flex flex-wrap items-center justify-between gap-4"
          ref={headerRef}
        >
          <div className="min-w-0">
            <h1 className="font-bold leading-[1.25] text-slate-900 [font-size:clamp(18px,1.8vw,22px)]">
              {currentHeader.title}
            </h1>
            <p className="mt-0.5 text-xs text-slate-500">{currentHeader.subtitle}</p>
          </div>

          <div className="relative ml-auto flex items-center gap-3">
            <div className="inline-flex h-[46px] items-center gap-1.5 rounded-full border-[1.5px] border-slate-300 bg-white py-1 pl-2 pr-3 shadow-[0_2px_10px_rgba(15,23,42,0.05)]">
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
                <img
                  src="/images/avatar-1.jpg"
                  alt={`Foto ${session.fullName}`}
                  className="h-[34px] w-[34px] shrink-0 rounded-full border border-slate-200 object-cover"
                />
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
              const archivedItems = notifications.filter((n) => n.archived);
              const visibleItems =
                notifTab === 'inbox'
                  ? inboxItems
                  : notifTab === 'general'
                    ? generalItems
                    : archivedItems;
              const inboxUnread = inboxItems.filter((n) => n.unread).length;

              return (
                <div
                  className="absolute right-0 top-[calc(100%+8px)] z-[60] w-[min(390px,calc(100vw-32px))] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_12px_30px_rgba(15,23,42,0.12)]"
                  role="dialog"
                  aria-label="Notifikasi"
                >
                  <div className="flex items-center justify-between gap-2 px-[18px] pb-2.5 pt-4">
                    <h4 className="m-0 text-base font-bold text-slate-900">Notifikasi</h4>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        className="cursor-pointer border-none bg-transparent p-0 text-[12px] font-medium text-slate-500 enabled:hover:text-slate-900 enabled:hover:underline disabled:cursor-default disabled:opacity-45"
                        onClick={markAllAsRead}
                        disabled={unreadCount === 0}
                      >
                        Tandai semua dibaca
                      </button>
                      <button
                        type="button"
                        className="cursor-pointer border-none bg-transparent p-0 text-[12px] font-semibold text-red-600 enabled:hover:text-red-700 enabled:hover:underline disabled:cursor-default disabled:opacity-40"
                        onClick={clearNotifications}
                        disabled={notifications.length === 0}
                      >
                        Bersihkan
                      </button>
                    </div>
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
                    <button
                      type="button"
                      role="tab"
                      aria-selected={notifTab === 'archived'}
                      className={`relative -mb-px inline-flex cursor-pointer items-center gap-1.5 border-b-2 border-x-0 border-t-0 bg-transparent px-0.5 py-2.5 text-[13px] font-semibold ${
                        notifTab === 'archived'
                          ? 'border-b-slate-900 text-slate-900'
                          : 'border-b-transparent text-slate-500'
                      }`}
                      onClick={() => setNotifTab('archived')}
                    >
                      <span>Arsip</span>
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
                            <img
                              src={item.avatar}
                              alt={item.actor}
                              className="h-[38px] w-[38px] rounded-full bg-slate-200 object-cover object-top"
                            />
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
                                className="cursor-pointer rounded-md border-none bg-transparent px-1 py-0.5 text-[15px] leading-none text-slate-400 opacity-0 transition-opacity hover:bg-slate-200 hover:text-slate-900 group-hover:opacity-100"
                                title="Arsipkan"
                                aria-label="Arsipkan notifikasi"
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
                      : 'Akses dibatasi pada modul Booking & Check-In Loket.'}
                </p>
              </div>
            )}

            {userMenuOpen && (
              <div
                className="absolute right-0 top-[calc(100%+8px)] z-[60] w-[230px] rounded-[14px] border border-slate-200 bg-white p-3.5 shadow-[0_12px_30px_rgba(15,23,42,0.12)]"
                role="menu"
              >
                <div className="mb-2 text-xs font-bold text-[#0d5c63]">{roleBadgeText}</div>
                <p className="text-xs leading-[1.45] text-slate-600">{roleSubtitle}</p>
                <button
                  type="button"
                  className="mt-3 inline-flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-[10px] border-[1.5px] border-red-800 bg-[linear-gradient(135deg,#b91c1c_0%,#ef4444_100%)] px-3.5 font-[inherit] text-[13px] font-bold text-white shadow-[0_3px_10px_rgba(185,28,28,0.22)] transition-all hover:-translate-y-px hover:brightness-105"
                  onClick={handleLogout}
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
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

'use client';

import React, { createContext, useCallback, useContext, useState } from 'react';

export type ToastTone = 'success' | 'error' | 'warning' | 'info';

export interface ToastItem {
  id: string;
  actor: string;
  message: string;
  module: string;
  timeLabel: string;
  avatar: string;
  tone: ToastTone;
}

export interface NotificationEntry {
  id: string;
  actor: string;
  message: string;
  module: string;
  timeLabel: string;
  avatar: string;
  unread: boolean;
  archived: boolean;
  category: 'inbox' | 'general';
}

interface ToastContextValue {
  showToast: (
    message: string,
    opts?: {
      title?: string;
      tone?: ToastTone;
      durationMs?: number;
      actor?: string;
      module?: string;
      avatar?: string;
    },
  ) => void;
  notifications: NotificationEntry[];
  unreadCount: number;
  markAsRead: (id: string) => void;
  markAllAsRead: () => void;
  archiveNotification: (id: string) => void;
  clearNotifications: () => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const DEFAULT_TITLES: Record<ToastTone, string> = {
  success: 'Berhasil',
  error: 'Gagal',
  warning: 'Perhatian',
  info: 'Informasi',
};

function formatNowHm(): string {
  return new Intl.DateTimeFormat('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
    .format(new Date())
    .replace('.', ':');
}

const INITIAL_NOTIFICATIONS: NotificationEntry[] = [
  {
    id: 'notif-seed-1',
    actor: 'Admin Utama RS',
    message: 'memperbarui jadwal praktik dr. Budi Santoso, Sp.PD',
    module: 'Master Jadwal & Kuota',
    timeLabel: 'Baru saja',
    avatar: '/images/avatar-1.jpg',
    unread: true,
    archived: false,
    category: 'inbox',
  },
  {
    id: 'notif-seed-2',
    actor: 'Petugas Loket',
    message: 'melakukan Check-In untuk BS-09 (Andi Saputra)',
    module: 'Check-In & Verifikasi',
    timeLabel: '5 mnt lalu',
    avatar: '/images/avatar-2.jpg',
    unread: true,
    archived: false,
    category: 'inbox',
  },
  {
    id: 'notif-seed-3',
    actor: 'Ns. Rina Kartika',
    message: 'memanggil antrean BS-08 ke Poliklinik Penyakit Dalam',
    module: 'Panggil Antrean (TTS)',
    timeLabel: '18 mnt lalu',
    avatar: '/images/avatar-3.jpg',
    unread: false,
    archived: false,
    category: 'general',
  },
];

function getActorInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'RS';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export const ToastProvider: React.FC<{ children: React.ReactNode; disableToasts?: boolean }> = ({
  children,
  disableToasts = false,
}) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [notifications, setNotifications] = useState<NotificationEntry[]>(INITIAL_NOTIFICATIONS);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const markAsRead = useCallback((id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, unread: false } : n)));
  }, []);

  const markAllAsRead = useCallback(() => {
    setNotifications((prev) => prev.map((n) => ({ ...n, unread: false })));
  }, []);

  const archiveNotification = useCallback((id: string) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, archived: true, unread: false } : n)),
    );
  }, []);

  const clearNotifications = useCallback(() => {
    setNotifications([]);
  }, []);

  const showToast = useCallback(
    (
      message: string,
      opts?: {
        title?: string;
        tone?: ToastTone;
        durationMs?: number;
        actor?: string;
        module?: string;
        avatar?: string;
      },
    ) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const tone = opts?.tone ?? 'success';
      const title = opts?.title ?? DEFAULT_TITLES[tone];
      const duration = opts?.durationMs ?? 3500;

      const actor = opts?.actor ?? 'Sistem RS Prima';
      const moduleLabel = opts?.module ?? title;
      const timeLabel = `${formatNowHm()} WIB`;
      const avatar = opts?.avatar ?? '/images/avatar-1.jpg';

      setToasts((prev) => [
        ...prev.slice(-3),
        { id, actor, message, module: moduleLabel, timeLabel, avatar, tone },
      ]);

      const newNotif: NotificationEntry = {
        id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        actor,
        message,
        module: moduleLabel,
        timeLabel,
        avatar,
        unread: true,
        archived: false,
        category: 'inbox',
      };
      setNotifications((prev) => [newNotif, ...prev.slice(0, 29)]);

      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, duration);
    },
    [],
  );

  const unreadCount = notifications.filter((n) => !n.archived && n.unread).length;

  return (
    <ToastContext.Provider
      value={{
        showToast,
        notifications,
        unreadCount,
        markAsRead,
        markAllAsRead,
        archiveNotification,
        clearNotifications,
      }}
    >
      {children}
      {!disableToasts && toasts.length > 0 && (
        <div
          className="pointer-events-none fixed right-5 top-5 z-[9999] flex max-w-[min(380px,calc(100vw-40px))] flex-col gap-2.5"
          role="region"
          aria-label="Notifikasi"
          aria-live="polite"
        >
          {toasts.map((item) => (
            <div
              key={item.id}
              className="pointer-events-auto flex items-start gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3.5 shadow-[0_12px_30px_-8px_rgba(15,23,42,0.18)]"
              role="status"
            >
              <div className="relative h-[38px] w-[38px] shrink-0">
                <span
                  aria-hidden="true"
                  className="inline-flex h-[38px] w-[38px] items-center justify-center rounded-full border border-teal-200 bg-teal-600 text-[12px] font-bold tracking-wide text-white"
                >
                  {getActorInitials(item.actor)}
                </span>
                <span
                  className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-white bg-emerald-500"
                  aria-hidden="true"
                />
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
              <div className="flex shrink-0 flex-col items-center gap-1 pt-0.5">
                <span className="h-[7px] w-[7px] rounded-full bg-indigo-500" aria-hidden="true" />
                <button
                  type="button"
                  className="cursor-pointer rounded-md border-none bg-transparent px-1 py-0.5 text-base leading-none text-slate-400 hover:bg-slate-100 hover:text-slate-900"
                  aria-label="Tutup notifikasi"
                  onClick={() => dismiss(item.id)}
                >
                  &times;
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </ToastContext.Provider>
  );
};

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    return {
      showToast: () => {},
      notifications: [],
      unreadCount: 0,
      markAsRead: () => {},
      markAllAsRead: () => {},
      archiveNotification: () => {},
      clearNotifications: () => {},
    };
  }
  return ctx;
}

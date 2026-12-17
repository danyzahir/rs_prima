'use client';

import React from 'react';
import { usePathname } from 'next/navigation';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { SessionGate } from '@/features/auth/components/SessionGate';
import { ToastProvider } from '@/components/ui';
import { AdminProvider } from '@/features/admin/store/AdminContext';
import { QueueProvider } from '@/features/queue/store/QueueContext';

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  if (pathname === '/antrean/tv/display') {
    return <SessionGate>{() => children}</SessionGate>;
  }

  return (
    <SessionGate>
      {(session) => (
        <ToastProvider key={session.uid}>
          <AdminProvider enabled={session.role === 'ADMIN'}>
            <QueueProvider assignedCounter={session.counterNumber}
              includeQuotas={pathname === '/loket/booking'}
              includeQuotaSummary={session.role === 'ADMIN' && pathname === '/admin/dashboard'}>
              <DashboardShell session={session}>{children}</DashboardShell>
            </QueueProvider>
          </AdminProvider>
        </ToastProvider>
      )}
    </SessionGate>
  );
}

import React from 'react';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { ToastProvider } from '@/components/ui';
import { AdminProvider } from '@/features/admin/store/AdminContext';
import { QueueProvider } from '@/features/queue/store/QueueContext';

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <ToastProvider>
      <AdminProvider>
        <QueueProvider>
          <DashboardShell>{children}</DashboardShell>
        </QueueProvider>
      </AdminProvider>
    </ToastProvider>
  );
}

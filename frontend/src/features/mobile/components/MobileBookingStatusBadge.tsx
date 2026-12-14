import type { BookingQueueRecord } from '@/features/queue/types/queue.types';
import { getStatusBadge } from '../types';

export function MobileBookingStatusBadge({ booking }: { booking: BookingQueueRecord }) {
  const { label, cls } = getStatusBadge(booking);

  return (
    <span className={`inline-flex h-5 shrink-0 items-center whitespace-nowrap rounded-full px-2.5 text-[10.5px] font-bold leading-4 ${cls}`}>
      {label}
    </span>
  );
}

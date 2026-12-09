'use client';

import type { MouseEvent } from 'react';
import { QueueTvBoard } from '@/features/queue/components/QueueTvBoard';

function openTvWindow(event: MouseEvent<HTMLAnchorElement>) {
  if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  const display = window.open('', '_blank', 'popup,width=1280,height=720');
  if (!display) return;
  event.preventDefault();
  display.opener = null;
  display.location.replace(event.currentTarget.href);
}

export default function DisplayTvMonitorPage() {
  return (
    <section aria-labelledby="tv-display-title" className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white px-5 py-4">
        <div>
          <h1 id="tv-display-title" className="text-xl font-extrabold text-slate-900">Display TV Antrean</h1>
          <p className="mt-1 text-sm text-slate-600">Geser jendela Mode TV ke layar yang tersambung.</p>
        </div>
        <a
          href="/antrean/tv/display"
          target="_blank"
          rel="noopener noreferrer"
          onClick={openTvWindow}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-gradient-to-r from-[#065f46] to-[#0d9488] px-4 text-sm font-bold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
        >
          <svg aria-hidden="true" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="4" width="18" height="13" rx="2" />
            <path d="M8 21h8m-4-4v4" />
          </svg>
          Buka Mode TV
        </a>
      </header>
      <QueueTvBoard />
    </section>
  );
}

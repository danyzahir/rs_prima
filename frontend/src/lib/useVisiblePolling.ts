'use client';

import { useEffect } from 'react';

export function useVisiblePolling(refresh: () => Promise<boolean>, intervalMs: number) {
  useEffect(() => {
    let timer: number | undefined;
    let pending: Promise<boolean> | undefined;
    let run = 0;
    let delay = intervalMs;

    async function tick() {
      const current = ++run;
      window.clearTimeout(timer);
      if (document.visibilityState !== 'visible') return;

      pending ??= refresh().finally(() => { pending = undefined; });
      const updated = await pending;
      if (current !== run) return;

      delay = updated ? intervalMs : Math.min(delay * 2, 60000);
      const jitter = updated ? 0 : Math.floor(Math.random() * 1000);
      timer = window.setTimeout(tick, delay + jitter);
    }

    void tick();
    document.addEventListener('visibilitychange', tick);
    return () => {
      run++;
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [refresh, intervalMs]);
}

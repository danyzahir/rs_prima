'use client';

import { useEffect } from 'react';

export const PAGE_SEARCH_EVENT = 'rs-prima-page-search';

export function emitPageSearch(query: string): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<string>(PAGE_SEARCH_EVENT, { detail: query }));
}

export function usePageSearchListener(onQuery: (query: string) => void): void {
  useEffect(() => {
    const handler = (ev: Event) => {
      const custom = ev as CustomEvent<string>;
      onQuery(custom.detail ?? '');
    };
    window.addEventListener(PAGE_SEARCH_EVENT, handler);
    return () => window.removeEventListener(PAGE_SEARCH_EVENT, handler);
  }, [onQuery]);
}

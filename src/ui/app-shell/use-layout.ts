// Responsive layout class: phone < 600 px (bottom bar, bottom sheets), tablet 600-1199 px
// (navigation rail, dialogs), desktop >= 1200 px (permanent drawer, optional side panels).
// Matches MUI's `sm` and `lg` breakpoints. Reads matchMedia synchronously (no first-render flash)
// and treats a missing matchMedia (old test environments) as a phone.
import { useSyncExternalStore } from 'react';

export type Layout = 'phone' | 'tablet' | 'desktop';

export const TABLET_MIN_WIDTH = 600;
export const DESKTOP_MIN_WIDTH = 1200;
const TABLET_QUERY = `(min-width: ${TABLET_MIN_WIDTH}px)`;
const DESKTOP_QUERY = `(min-width: ${DESKTOP_MIN_WIDTH}px)`;

const hasMatchMedia = () =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function';

function subscribe(onChange: () => void): () => void {
  if (!hasMatchMedia()) return () => undefined;
  const lists = [window.matchMedia(TABLET_QUERY), window.matchMedia(DESKTOP_QUERY)];
  for (const list of lists) list.addEventListener('change', onChange);
  return () => {
    for (const list of lists) list.removeEventListener('change', onChange);
  };
}

function getSnapshot(): Layout {
  if (!hasMatchMedia()) return 'phone';
  if (window.matchMedia(DESKTOP_QUERY).matches) return 'desktop';
  return window.matchMedia(TABLET_QUERY).matches ? 'tablet' : 'phone';
}

export function useLayout(): Layout {
  return useSyncExternalStore(subscribe, getSnapshot, () => 'phone');
}

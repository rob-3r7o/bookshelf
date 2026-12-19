// `navigator.onLine` as React state (plans/phase-3.md decision 5). Only a pre-emption signal:
// `true` never proves the network works (captive portals, a LAN without internet), so a failed
// request stays the real offline signal; `false` is trusted enough to say so instead of showing a
// spinner for a request that cannot succeed.
import { useSyncExternalStore } from 'react';

function subscribe(onChange: () => void): () => void {
  window.addEventListener('online', onChange);
  window.addEventListener('offline', onChange);
  return () => {
    window.removeEventListener('online', onChange);
    window.removeEventListener('offline', onChange);
  };
}

const getSnapshot = (): boolean => navigator.onLine;
// Server and tests without a navigator: assume online.
const getServerSnapshot = (): boolean => true;

export function useOnline(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

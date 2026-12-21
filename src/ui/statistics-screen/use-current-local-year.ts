import { useEffect, useState } from 'react';
const browserClock = () => new Date();
/** Injected in tests; called on entry, visibility, and local midnight. */
export function useCurrentLocalYear(clock: () => Date = browserClock): number {
  const [year, setYear] = useState(() => clock().getFullYear());
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const refresh = () => {
      clearTimeout(timer);
      const now = clock();
      setYear(now.getFullYear());
      const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      timer = setTimeout(refresh, next.getTime() - now.getTime());
    };
    const visible = () => {
      if (!document.hidden) refresh();
    };
    refresh();
    document.addEventListener('visibilitychange', visible);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [clock]);
  return year;
}

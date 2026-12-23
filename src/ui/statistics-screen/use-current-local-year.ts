import { useEffect, useMemo, useState } from 'react';
const browserClock = () => new Date();

/** Today's local midnight. The clock (injected in tests) is read on entry, visibility and midnight. */
export function useToday(clock: () => Date = browserClock): Date {
  const [day, setDay] = useState(() => midnight(clock()));
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const refresh = () => {
      clearTimeout(timer);
      const now = clock();
      setDay(midnight(now));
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
  return useMemo(() => new Date(day), [day]);
}

const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

export const useCurrentLocalYear = (clock?: () => Date): number => useToday(clock).getFullYear();

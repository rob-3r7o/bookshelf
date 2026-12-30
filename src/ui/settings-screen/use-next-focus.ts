// Where the keyboard focus goes when what has it leaves the page. No Dart counterpart.
import { useCallback, useLayoutEffect, useRef, type RefCallback, type RefObject } from 'react';

/**
 * An element that goes away takes the keyboard focus with it. For one with the ref `watch` it then moves
 * to the first `[data-next]` in `area`.
 */
export function useNextFocus(): {
  area: RefObject<HTMLDivElement | null>;
  watch: RefCallback<HTMLElement>;
} {
  const area = useRef<HTMLDivElement>(null);
  const focusLost = useRef(false);
  const watch = useCallback((element: HTMLElement | null) => {
    if (!element) return undefined;
    // Runs before the element leaves the page.
    return () => {
      if (document.activeElement === element) focusLost.current = true;
    };
  }, []);
  useLayoutEffect(() => {
    if (!focusLost.current) return;
    focusLost.current = false;
    area.current?.querySelector<HTMLElement>('[data-next]')?.focus();
  });
  return { area, watch };
}

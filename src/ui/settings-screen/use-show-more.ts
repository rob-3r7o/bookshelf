import { useEffect, useRef, useState } from 'react';

/** The entries shown at first, and with each "Show more". */
const PAGE = 20;

/**
 * A long list, a part at a time. The button goes away with the last part, so the first of the new
 * entries gets the focus: it needs `tabIndex={-1}`.
 */
export function useShowMore<T extends HTMLElement>() {
  const [shown, setShown] = useState(PAGE);
  const list = useRef<T>(null);
  useEffect(() => {
    if (shown > PAGE) (list.current?.children[shown - PAGE] as HTMLElement | undefined)?.focus();
  }, [shown]);
  return { shown, list, more: () => setShown(shown + PAGE) };
}

import { useCallback, useEffect, useRef } from 'react';
import { createNames, type Names } from '../../logic/search-names/names-client';

/** The list of known books and authors: started when it is needed first, ended with the page. */
export function useNames(): () => Names {
  const names = useRef<Names | null>(null);
  const wasOffline = useRef(false);
  useEffect(
    () => () => {
      names.current?.close();
      names.current = null;
    },
    [],
  );
  return useCallback(() => {
    const { connection } = navigator as { connection?: { saveData?: boolean } };
    // Started without a connection, there may be no list: once more now that there is one.
    if (wasOffline.current && navigator.onLine) {
      names.current?.close();
      names.current = null;
    }
    wasOffline.current = !navigator.onLine;
    return (names.current ??= createNames({
      language: document.documentElement.lang.slice(0, 2),
      mayDownload: navigator.onLine && connection?.saveData !== true,
    }));
  }, []);
}

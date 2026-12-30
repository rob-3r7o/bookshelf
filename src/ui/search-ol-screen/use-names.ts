import { useCallback, useEffect, useRef } from 'react';
import { createNames, type Names } from '../../logic/search-names/names-client';

/** The list of known books and authors: started when it is needed first, ended with the page. */
export function useNames(): () => Names {
  const names = useRef<Names | null>(null);
  useEffect(
    () => () => {
      names.current?.close();
      names.current = null;
    },
    [],
  );
  return useCallback(() => {
    const { connection } = navigator as { connection?: { saveData?: boolean } };
    return (names.current ??= createNames({
      language: document.documentElement.lang.slice(0, 2),
      mayDownload: navigator.onLine && connection?.saveData !== true,
    }));
  }, []);
}

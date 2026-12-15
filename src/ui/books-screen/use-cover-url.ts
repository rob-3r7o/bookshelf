import { useEffect, useState } from 'react';
import { useAppStores } from '../app-shell/app-stores';

/** The object URL of the cover of book `id` (null while loading or when there is none). */
export function useCoverUrl(id: number, hasCover: boolean): string | null {
  const { covers } = useAppStores();
  const [url, setUrl] = useState<string | null>(() =>
    hasCover ? (covers.peek(id) ?? null) : null,
  );
  useEffect(() => {
    if (!hasCover) return undefined;
    let live = true;
    const stop = covers.subscribe(id, (next) => live && setUrl(next));
    void covers.request(id).then((next) => live && setUrl(next));
    return () => {
      live = false;
      stop();
    };
  }, [covers, id, hasCover]);
  return hasCover ? url : null;
}

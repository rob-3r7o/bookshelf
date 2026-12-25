import { useMemo } from 'react';
import type { DiscoverBook } from '../../logic/discover/contract';
import { useDiscoverPrefs } from '../app-shell/app-stores';

/** The books without those that the reader has marked "Not interested" since they were chosen. */
export function useNotHidden(books: readonly DiscoverBook[]): readonly DiscoverBook[] {
  const hidden = useDiscoverPrefs((s) => s.hidden);
  return useMemo(() => {
    const keys = new Set(hidden.map(({ key }) => key));
    return books.filter(({ key }) => !keys.has(key));
  }, [books, hidden]);
}

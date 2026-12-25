import { useMemo } from 'react';
import { BookStatus } from '../../core/constants/enums/book-status';
import type { DiscoverBook, ShelfId } from '../../logic/discover/contract';
import { useDiscoverPrefs } from '../app-shell/app-stores';
import { useLibraryLookup } from './library-lookup';

/**
 * The books without those that have gone since they were chosen: marked "Not interested", or, of the
 * reader's own that wait on the shelf, begun, moved or in the trash by now. A hidden one that is in
 * the library was wanted after all, and stays.
 */
export function useNotHidden(
  books: readonly DiscoverBook[],
  shelf?: ShelfId,
): readonly DiscoverBook[] {
  const hidden = useDiscoverPrefs((s) => s.hidden);
  const lookup = useLibraryLookup();
  return useMemo(() => {
    const keys = new Set(hidden.map(({ key }) => key));
    return books.filter((book) =>
      shelf === 'later' && book.own !== null
        ? lookup.byId(book.own.id)?.status === BookStatus.forLater
        : !keys.has(book.key) || lookup.copyOf(book) !== undefined,
    );
  }, [books, shelf, hidden, lookup]);
}

// A list in sections by genre, and which of them are closed: remembered for each list while the app
// is open. No Dart counterpart.
import { useCallback, useMemo, useState } from 'react';
import type { ListKind, SortState } from '../../logic/sort/sort-state';
import type { Book } from '../../model/book';
import { useLanguage } from '../language-context';
import { genreSections } from './genre-sections';

const closedIn = new Map<ListKind, ReadonlySet<string>>();
const NONE: ReadonlySet<string> = new Set();

/** `sections` is undefined when the list is not grouped; `visible` are the books that have a card. */
export function useGenreSections(
  list: ListKind,
  books: readonly Book[],
  { groupByGenre, genres }: SortState,
) {
  const language = useLanguage((s) => s.active);
  const sections = useMemo(
    () => (groupByGenre ? genreSections(books, genres, language) : undefined),
    [books, groupByGenre, genres, language],
  );
  const [, redraw] = useState(0);
  const onToggleSection = useCallback(
    (key: string) => {
      const closed = new Set(closedIn.get(list));
      if (!closed.delete(key)) closed.add(key);
      closedIn.set(list, closed);
      redraw((n) => n + 1);
    },
    [list],
  );
  const closed = closedIn.get(list) ?? NONE;
  const visible = useMemo(
    () => sections?.filter(({ key }) => !closed.has(key)).flatMap(({ books }) => books) ?? books,
    [sections, closed, books],
  );
  return { sections, closed, visible, onToggleSection };
}

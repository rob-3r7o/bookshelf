// A list in sections by genre, and which of them are closed: remembered for each list while the app
// is open. No Dart counterpart.
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ListKind, SortState } from '../../logic/sort/sort-state';
import type { Book } from '../../model/book';
import { useLanguage } from '../language-context';

type Loaded = typeof import('./genre-sections');
/** Kept, so that coming back to the list finds it as it was, at once. */
let loaded: Loaded | null = null;
const closedIn = new Map<ListKind, ReadonlySet<string>>();
const NONE: ReadonlySet<string> = new Set();

/** `sections`: undefined when the list is not grouped, null while that is being loaded. */
export function useGenreSections(
  list: ListKind,
  books: readonly Book[],
  { groupByGenre, genres }: SortState,
) {
  const language = useLanguage((s) => s.active);
  const [module, setModule] = useState<Loaded | 'failed' | null>(loaded);
  useEffect(() => {
    if (!groupByGenre || module) return undefined;
    let alive = true;
    import('./genre-sections').then(
      (it) => {
        loaded = it;
        if (alive) setModule(it);
      },
      (error: unknown) => {
        // Then the list is shown as it is.
        console.error('The genres could not be loaded', error);
        if (alive) setModule('failed');
      },
    );
    return () => {
      alive = false;
    };
  }, [groupByGenre, module]);
  const sections = useMemo(
    () =>
      !groupByGenre || module === 'failed'
        ? undefined
        : (module?.genreSections(books, genres, language) ?? null),
    [module, books, groupByGenre, genres, language],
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
  return { sections, closed: closedIn.get(list) ?? NONE, onToggleSection };
}

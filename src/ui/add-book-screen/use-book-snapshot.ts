// Loads the book for the edit and duplicate routes (contract 3): the snapshot (book + revision)
// comes from the current-book store, which retries a load that raced a write to this book. Once a
// snapshot has arrived it is kept: later events for the book (including this form's own save)
// must not replace what the user is editing. `replace` swaps it on purpose (the conflict dialog's
// Reload).
import { useEffect, useMemo, useState } from 'react';
import { useStore } from 'zustand';
import { createCurrentBookStore } from '../../logic/cubit/current-book-cubit';
import type { Book } from '../../model/book';
import { useAppLibrary } from '../app-shell/app-stores';

export interface BookSnapshot {
  book: Book;
  rev: number;
}

export type LoadedBook =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'not-found' }
  | { status: 'ready'; snapshot: BookSnapshot };

export function useBookSnapshot(id: number): LoadedBook & {
  /** Use this snapshot from now on; null = the book is gone. */
  replace(snapshot: BookSnapshot | null): void;
} {
  const lib = useAppLibrary();
  const store = useMemo(() => createCurrentBookStore(lib, id), [lib, id]);
  const state = useStore(store);
  const [kept, setKept] = useState<BookSnapshot | null>(null);
  const [gone, setGone] = useState(false);
  if (kept === null && !gone && state.snapshot !== null) setKept(state.snapshot);

  const following = kept === null;
  // StrictMode runs effects twice: start/stop is repeatable and `load` is latest-wins.
  useEffect(() => {
    if (!following) return undefined;
    const stop = store.getState().start();
    void store.getState().load();
    return stop;
  }, [store, following]);

  const replace = (snapshot: BookSnapshot | null) => {
    setKept(snapshot);
    setGone(snapshot === null);
  };
  if (kept !== null) return { status: 'ready', snapshot: kept, replace };
  if (gone || state.status === 'not-found') return { status: 'not-found', replace };
  if (state.status === 'error') return { status: 'error', replace };
  return { status: 'loading', replace };
}

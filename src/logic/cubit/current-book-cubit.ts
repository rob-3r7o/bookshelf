// Port of lib/logic/cubit/current_book_cubit.dart for the book screen: the book is loaded by id
// (reload-safe) instead of being passed around as a copy. Contract 3: a load is accepted only if
// no event for this book (or a global one) arrived while it ran — otherwise it is retried — and
// only the latest request applies.
import { createStore, type StoreApi } from 'zustand/vanilla';
import type { Library } from '../../core/helpers/backup/backup-general';
import type { Book } from '../../model/book';
import { eventAffects } from '../../resources/library-events';
import { Repository } from '../../resources/repository';

export interface CurrentBookState {
  status: 'idle' | 'loading' | 'ready' | 'not-found' | 'error';
  snapshot: { book: Book; rev: number } | null;
  error: Error | null;
  load(): Promise<void>;
  start(): () => void;
}

export function createCurrentBookStore(
  lib: Pick<Library, 'db' | 'covers' | 'events'>,
  id: number,
): StoreApi<CurrentBookState> {
  const repo = new Repository(lib);
  let latest = 0;
  let invalidations = 0;
  return createStore<CurrentBookState>((set, get) => ({
    status: 'idle',
    snapshot: null,
    error: null,
    async load() {
      for (;;) {
        const token = ++latest;
        const seen = invalidations;
        if (get().status === 'idle') set({ status: 'loading' });
        try {
          const snapshot = await repo.getBookSnapshot(id);
          if (token !== latest) return; // a newer request owns the result
          if (invalidations !== seen) continue; // raced an event for this book: retry
          set(
            snapshot
              ? { status: 'ready', snapshot, error: null }
              : { status: 'not-found', snapshot: null },
          );
          return;
        } catch (e) {
          if (token !== latest) return;
          set({ status: 'error', error: e instanceof Error ? e : new Error(String(e)) });
          return;
        }
      }
    },
    start() {
      return lib.events.subscribe((event) => {
        if (event.kind === 'challenges' || !eventAffects(event, id)) return;
        invalidations++;
        void get().load();
      });
    },
  }));
}

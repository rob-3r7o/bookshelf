// Port of the list-loading part of lib/logic/cubit/book_cubit.dart (getAllBooks,
// getAllBooksByStatus, getDeletedBooks, _getTags/_getAuthors/_getPublishers/_getFinishedYears).
// Writes live in the Repository; screens use these stores to read.
//
// Dart reloads five lists with five queries after every write and lets concurrent unawaited
// loads interleave. Here one query (`getAllNotDeletedBooks`) runs per library event and is
// partitioned in memory (same rowid order as `getBooks(status)`); a monotonically increasing
// request token makes only the latest load apply its result (plans/phase-2.md, contract 1).
import { createStore, type StoreApi } from 'zustand/vanilla';
import { BookStatus } from '../../core/constants/enums/book-status';
import type { Library } from '../../core/helpers/backup/backup-general';
import type { Book } from '../../model/book';
import { Repository } from '../../resources/repository';

type LibraryLike = Pick<Library, 'db' | 'covers' | 'events'>;
type LoadStatus = 'idle' | 'loading' | 'ready' | 'error';

/** Dart `String.compareTo`: UTF-16 code-unit order. */
const codeUnitCompare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const frozen = <T>(items: T[]): readonly T[] => Object.freeze(items);

export interface LibraryState {
  status: LoadStatus;
  error: Error | null;
  /** All non-deleted books, rowid order. */
  books: readonly Book[];
  lists: Readonly<Record<BookStatus, readonly Book[]>>;
  tags: readonly string[];
  authors: readonly string[];
  publishers: readonly string[];
  /** Years of finish dates in the read list, unique, newest first. */
  finishedYears: readonly number[];
  /** LibraryEvents revision the current data was loaded at. */
  revision: number;
  requestedLoadId: number;
  committedLoadId: number;
  load(): Promise<void>;
  /** Subscribe to library events (reload on each); returns the unsubscribe function. */
  start(): () => void;
}

/** `_getTags`: every tag of every book, unique, code-unit sorted. */
export function deriveTags(books: readonly Book[]): string[] {
  const tags = new Set<string>();
  for (const b of books) if (b.tags !== null) for (const t of b.tags.split('|||||')) tags.add(t);
  return [...tags].sort(codeUnitCompare);
}

/** `_getAuthors`. */
export function deriveAuthors(books: readonly Book[]): string[] {
  return [...new Set(books.map((b) => b.author))].sort(codeUnitCompare);
}

/** `_getPublishers`: non-null, non-empty. */
export function derivePublishers(books: readonly Book[]): string[] {
  const out = new Set<string>();
  for (const b of books) if (b.publisher !== null && b.publisher !== '') out.add(b.publisher);
  return [...out].sort(codeUnitCompare);
}

/** `_getFinishedYears(finishedBooks)`: unique years of any finish date, descending. */
export function deriveFinishedYears(readBooks: readonly Book[]): number[] {
  const years = new Set<number>();
  for (const b of readBooks)
    for (const r of b.readings) if (r.finishDate) years.add(r.finishDate.year);
  return [...years].sort((a, b) => b - a);
}

const emptyLists = (): Record<BookStatus, readonly Book[]> => ({
  [BookStatus.read]: frozen([]),
  [BookStatus.inProgress]: frozen([]),
  [BookStatus.forLater]: frozen([]),
  [BookStatus.unfinished]: frozen([]),
});

export function createLibraryStore(lib: LibraryLike): StoreApi<LibraryState> {
  const repo = new Repository(lib);
  let latest = 0;
  let active = true;
  let stopActive: (() => void) | null = null;
  return createStore<LibraryState>((set, get) => ({
    status: 'idle',
    error: null,
    books: frozen([]),
    lists: emptyLists(),
    tags: frozen([]),
    authors: frozen([]),
    publishers: frozen([]),
    finishedYears: frozen([]),
    revision: 0,
    requestedLoadId: 0,
    committedLoadId: 0,
    async load() {
      const token = ++latest;
      const revision = lib.events.revision;
      set((s) => ({
        requestedLoadId: token,
        error: null,
        ...(s.status === 'ready' ? {} : { status: 'loading' as const }),
      }));
      try {
        const books = await repo.getAllNotDeletedBooks();
        if (token !== latest || !active) return; // a newer load or stop wins
        const lists = emptyLists();
        const groups = new Map<BookStatus, Book[]>();
        for (const b of books) {
          const g = groups.get(b.status) ?? [];
          g.push(b);
          groups.set(b.status, g);
        }
        for (const [status, g] of groups) lists[status] = frozen(g);
        set({
          status: 'ready',
          error: null,
          books: frozen(books),
          lists,
          tags: frozen(deriveTags(books)),
          authors: frozen(deriveAuthors(books)),
          publishers: frozen(derivePublishers(books)),
          finishedYears: frozen(deriveFinishedYears(lists[BookStatus.read])),
          revision,
          committedLoadId: token,
        });
      } catch (e) {
        if (token !== latest || !active) return;
        // Previous data stays visible; the screen shows the error.
        set({ status: 'error', error: e instanceof Error ? e : new Error(String(e)) });
      }
    },
    start() {
      if (stopActive) return stopActive;
      active = true;
      // Subscribe first, then load: nothing that happens in between can be missed (contract 1).
      const unsubscribe = lib.events.subscribe((event) => {
        if (event.kind !== 'challenges') void get().load();
      });
      void get().load();
      const stop = () => {
        if (stopActive !== stop) return;
        unsubscribe();
        stopActive = null;
        active = false;
        ++latest;
        set({ requestedLoadId: latest });
      };
      stopActive = stop;
      return stop;
    },
  }));
}

export interface TrashState {
  status: LoadStatus;
  error: Error | null;
  books: readonly Book[];
  load(): Promise<void>;
  start(): () => void;
}

/** `getDeletedBooks` for the trash screen, same latest-load-wins rule. */
export function createTrashStore(lib: LibraryLike): StoreApi<TrashState> {
  const repo = new Repository(lib);
  let latest = 0;
  return createStore<TrashState>((set, get) => ({
    status: 'idle',
    error: null,
    books: frozen([]),
    async load() {
      const token = ++latest;
      set((s) => (s.status === 'ready' ? {} : { status: 'loading' }));
      try {
        const books = await repo.getDeletedBooks();
        if (token !== latest) return;
        set({ status: 'ready', error: null, books: frozen(books) });
      } catch (e) {
        if (token !== latest) return;
        set({ status: 'error', error: e instanceof Error ? e : new Error(String(e)) });
      }
    },
    start() {
      // Subscribe first, then load: nothing that happens in between can be missed (contract 1).
      const stop = lib.events.subscribe((event) => {
        if (event.kind !== 'challenges') void get().load();
      });
      void get().load();
      return stop;
    },
  }));
}

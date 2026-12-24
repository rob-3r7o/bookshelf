// Change notifications for one open library. Replaces the Dart cubits' list refreshes
// (`getAllBooksByStatus()`, `getAllBooks()` after each write in book_cubit.dart): stores in later
// phases re-query when they receive an event.
export type LibraryEventKind = 'books' | 'covers' | 'challenges' | 'all';
/**
 * `revision` increases by one per event: a request started at an older revision may be stale.
 * `ids` lists the books a write touched; absent means "anything may have changed" (restore,
 * removeAllBooks, imports of unknown size, challenges).
 * `undone`: an import was undone, and `ids` are its books, now gone for good.
 */
export type LibraryEvent = {
  kind: LibraryEventKind;
  revision: number;
  ids?: readonly number[];
  undone?: boolean;
};

/** True when `event` may affect book `id` (it lists it, or lists nothing = global). */
export const eventAffects = (event: LibraryEvent, id: number): boolean =>
  event.ids === undefined || event.ids.includes(id);
/** May be async; a returned promise's rejection is logged. */
export type LibraryListener = (event: LibraryEvent) => unknown;

export class LibraryEvents {
  private readonly listeners = new Set<LibraryListener>();
  private rev = 0;

  /** Revision of the last event (0 before any). */
  get revision(): number {
    return this.rev;
  }

  subscribe(listener: LibraryListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Called after a write has committed. Listener errors are logged, never rethrown. */
  emit(change: Omit<LibraryEvent, 'revision'>): void {
    const event: LibraryEvent = { ...change, revision: ++this.rev };
    if (change.ids) event.ids = Object.freeze([...change.ids]);
    for (const listener of [...this.listeners]) {
      try {
        const result: unknown = listener(event);
        // An async listener's rejection is logged too, without awaiting it.
        if (result instanceof Promise) {
          result.catch((e: unknown) => console.error('Library listener failed', e));
        }
      } catch (e) {
        console.error('Library listener failed', e);
      }
    }
  }
}

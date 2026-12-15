// Change notifications for one open library. Replaces the Dart cubits' list refreshes
// (`getAllBooksByStatus()`, `getAllBooks()` after each write in book_cubit.dart): stores in later
// phases re-query when they receive an event.
export type LibraryEvent = { kind: 'books' | 'covers' | 'challenges' | 'all' };
export type LibraryListener = (event: LibraryEvent) => void;

export class LibraryEvents {
  private readonly listeners = new Set<LibraryListener>();

  subscribe(listener: LibraryListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Called after a write has committed. Listener errors are logged, never rethrown. */
  emit(event: LibraryEvent): void {
    for (const listener of [...this.listeners]) {
      try {
        listener(event);
      } catch (e) {
        console.error('Library listener failed', e);
      }
    }
  }
}

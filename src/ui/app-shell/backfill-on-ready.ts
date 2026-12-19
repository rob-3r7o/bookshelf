// Starts the blurhash backfill once the library has loaded (plans/phase-3.md contract 3). A restore
// seen at any point after setup, also before the library was ready, cancels it for the session.
import type { BackfillRun } from '../../logic/blur-hash-backfill';
import type { LibraryEvents } from '../../resources/library-events';

export interface BackfillOnReadyOptions {
  isReady: () => boolean;
  /** Calls `listener` on every library-store change; returns the unsubscribe function. */
  subscribeReady: (listener: () => void) => () => void;
  events: Pick<LibraryEvents, 'subscribe'>;
  start: () => BackfillRun;
}

/** Returns the cleanup (stops a running backfill, removes every subscription). */
export function backfillWhenReady(opts: BackfillOnReadyOptions): () => void {
  let run: BackfillRun | undefined;
  let cancelled = false;
  const stopEvents = opts.events.subscribe((event) => {
    if (event.kind !== 'all') return;
    cancelled = true; // a restore: nothing more this session (the run stops itself too)
    run?.stop();
  });
  const begin = () => {
    if (cancelled || run || !opts.isReady()) return;
    run = opts.start();
  };
  const stopReady = opts.subscribeReady(begin);
  begin();
  return () => {
    cancelled = true;
    stopReady();
    stopEvents();
    run?.stop();
  };
}

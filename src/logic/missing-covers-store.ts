// The app-wide "download missing covers" run (plans/phase-5a.md contract 9). Port of
// lib/ui/settings_screen/download_missing_covers_screen.dart's state; the work is in
// ./download-missing-covers.ts, what every such run has in ./lookup-run-store.ts.
import type { StoreApi } from 'zustand/vanilla';
import type { LibraryEvents } from '../resources/library-events';
import type { MissingCoversDeps } from './download-missing-covers';
import { createLookupRunStore, type LookupRunState } from './lookup-run-store';

/** Open Library's limit: this many covers by ISBN every 5 minutes. */
const COVERS_PER_WINDOW = 100;

export type MissingCoversState = LookupRunState;

/** At least this many minutes for `count` books, 0 when the limit is not reached. */
export const expectedMinutes = (count: number): number =>
  Math.floor(Math.max(0, count - 1) / COVERS_PER_WINDOW) * 5;

export const createMissingCoversStore = (
  events: Pick<LibraryEvents, 'subscribe'>,
  loadDeps: () => Promise<MissingCoversDeps>,
): StoreApi<MissingCoversState> =>
  createLookupRunStore(events, async () => {
    const [{ startMissingCovers }, deps] = await Promise.all([
      import('./download-missing-covers'),
      loadDeps(),
    ]);
    return (opts) => startMissingCovers(deps, opts);
  });

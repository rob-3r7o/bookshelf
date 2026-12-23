// The app-wide "download missing covers" run (plans/phase-5a.md contract 9): it goes on while the
// user is on other screens. Port of lib/ui/settings_screen/download_missing_covers_screen.dart's
// state; the work is in ./download-missing-covers.ts.
import { createStore, type StoreApi } from 'zustand/vanilla';
import type { LibraryEvents } from '../resources/library-events';
import type {
  MissingCoversDeps,
  MissingCoversEnd,
  MissingCoversProgress,
  MissingCoversRun,
} from './download-missing-covers';

/** Open Library's limit: this many covers by ISBN every 5 minutes. */
const COVERS_PER_WINDOW = 100;

export interface MissingCoversState {
  /**
   * `waiting` and `rate-limited` are pauses of a run: the first ends by itself (or when online
   * again), the second only with `continueNow`. `failed`: the books could not be listed.
   */
  phase: 'idle' | 'running' | 'waiting' | 'rate-limited' | MissingCoversEnd | 'failed';
  /** Of the current run, or of the last one until the next starts. */
  progress: Readonly<MissingCoversProgress> | null;
  /** A new run over every book without a cover; false while one is active. */
  start(): boolean;
  /** Covers for just imported books: joins the active run, or starts one for them. */
  addImported(ids: readonly number[]): void;
  continueNow(): void;
  cancel(): void;
}

/** At least this many minutes for `count` books, 0 when the limit is not reached. */
export const expectedMinutes = (count: number): number =>
  Math.floor(Math.max(0, count - 1) / COVERS_PER_WINDOW) * 5;

interface ActiveRun {
  /** Null until its code has loaded. */
  run: MissingCoversRun | null;
  queued: number[];
  cancelled: boolean;
}

export function createMissingCoversStore(
  events: Pick<LibraryEvents, 'subscribe'>,
  loadDeps: () => Promise<MissingCoversDeps>,
): StoreApi<MissingCoversState> {
  /** The active run. Anything reported by another one comes too late and is dropped. */
  let active: ActiveRun | null = null;
  let latest: ActiveRun | null = null;

  return createStore<MissingCoversState>((set, get) => {
    let watching = false;
    /**
     * From the first run on: after a restore the last result's ids name other books, so nothing of
     * it is kept. An active run ends by itself (`restored`).
     */
    const forgetOnRestore = () => {
      if (watching) return;
      watching = true;
      events.subscribe((event) => {
        if (event.kind !== 'all' || active !== null) return;
        latest = null;
        set({ phase: 'idle', progress: null });
      });
    };

    async function begin(ids: readonly number[] | undefined) {
      const token =
        (latest =
        active =
          { run: null, queued: [], cancelled: false } as NonNullable<typeof active>);
      set({ phase: 'running', progress: null });
      forgetOnRestore(); // before the run's own listeners, so that it still sees the run as active
      const end = (state: Partial<MissingCoversState>) => {
        if (active !== token) return;
        active = null;
        set(state);
      };
      // A restore while the code loads: the ids would name other books. Later the run sees it itself.
      const unsubscribe = events.subscribe((event) => {
        if (event.kind !== 'all' || token.run) return;
        token.cancelled = true;
        end({ phase: 'restored' });
      });
      try {
        const [{ startMissingCovers }, deps] = await Promise.all([
          import('./download-missing-covers'),
          loadDeps(),
        ]);
        if (token.cancelled) return;
        const run = (token.run = startMissingCovers(deps, {
          ...(ids ? { ids } : {}),
          onProgress: (progress) => {
            if (active !== token) return;
            const { wait } = progress;
            const phase =
              wait === null
                ? 'running'
                : wait.reason === 'throttled' && wait.until === null
                  ? 'rate-limited'
                  : 'waiting';
            set({ phase, progress });
          },
        }));
        if (token.queued.length > 0) run.append(token.queued);
        const { ended, ...progress } = await run.done;
        // A cover being saved when the run was cancelled still counts.
        if (token.cancelled && latest === token) set({ progress });
        end({ phase: ended, progress });
      } catch (e) {
        console.warn('Missing covers run failed', e);
        end({ phase: 'failed' });
      } finally {
        unsubscribe();
      }
    }

    return {
      phase: 'idle',
      progress: null,
      start() {
        if (active !== null) return false;
        void begin(undefined);
        return true;
      },
      addImported(ids) {
        if (ids.length === 0) return;
        if (active && !active.run) active.queued.push(...ids);
        else if (!active?.run?.append(ids)) void begin(ids);
      },
      continueNow: () => active?.run?.continueNow(),
      cancel() {
        const token = active;
        if (!token) return;
        // At once, so that a new run can start; the old one's late results are dropped.
        active = null;
        token.cancelled = true;
        token.run?.cancel();
        const { progress } = get();
        set({ phase: 'cancelled', progress: progress && { ...progress, wait: null } });
      },
    };
  });
}

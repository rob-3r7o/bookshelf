// A run of ./lookup-run.ts as the app shows it (plans/phase-5a.md contract 9): it goes on while the
// user is on other screens. No Dart counterpart.
import { createStore, type StoreApi } from 'zustand/vanilla';
import type { LibraryEvents } from '../resources/library-events';
import type { LookupEnd, LookupProgress, LookupRun, LookupRunOptions } from './lookup-run';

export interface LookupRunState {
  /**
   * `waiting` and `rate-limited` are pauses of a run: the first ends by itself (or when online
   * again), the second only with `continueNow`. `failed`: the books could not be listed.
   */
  phase: 'idle' | 'running' | 'waiting' | 'rate-limited' | LookupEnd | 'failed';
  /** Of the current run, or of the last one until the next starts. */
  progress: Readonly<LookupProgress> | null;
  /** A new run over every book; false while one is active. */
  start(): boolean;
  /** Only these books, just imported: joins the active run, or starts one for them. */
  addImported(ids: readonly number[]): void;
  continueNow(): void;
  cancel(): void;
}

/** Under way, or paused. */
export const isActive = ({ phase }: Pick<LookupRunState, 'phase'>): boolean =>
  phase === 'running' || phase === 'waiting' || phase === 'rate-limited';

interface ActiveRun {
  /** Null until its code has loaded. */
  run: LookupRun | null;
  queued: number[];
  cancelled: boolean;
}

/** `load` brings the code of the run, and what it needs, when it is started. */
export function createLookupRunStore(
  events: Pick<LibraryEvents, 'subscribe'>,
  load: () => Promise<(opts: LookupRunOptions) => LookupRun>,
): StoreApi<LookupRunState> {
  /** The active run. Anything reported by another one comes too late and is dropped. */
  let active: ActiveRun | null = null;
  let latest: ActiveRun | null = null;

  return createStore<LookupRunState>((set, get) => {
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
      const end = (state: Partial<LookupRunState>) => {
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
        const start = await load();
        if (token.cancelled) return;
        const run = (token.run = start({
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
        // What was being saved when the run was cancelled still counts.
        if (token.cancelled && latest === token) set({ progress });
        end({ phase: ended, progress });
      } catch (e) {
        console.warn('The run failed', e);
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

// The run of "Find missing genres" and its suggestions, until they are saved: both stay while the
// reader is on other screens (plans/genres.md, step 5). Made when its screen is first opened, so the
// app's first script knows nothing of it. No Dart counterpart.
import { createStore, type StoreApi } from 'zustand/vanilla';
import type { Library } from '../core/helpers/backup/backup-general';
import { createLookupRunStore, isActive, type LookupRunState } from './lookup-run-store';
import {
  browserMissingGenresDeps,
  saveProposals,
  startMissingGenres,
  type GenreAnswers,
  type GenreProposal,
  type MissingGenresDeps,
} from './missing-genres';

export interface SuggestionsState {
  proposals: readonly GenreProposal[];
  /** Ids of the books whose suggestion is not wanted. */
  leftOut: ReadonlySet<number>;
  saving: boolean;
  /** What came of the last save. */
  saved: { saved: number; changed: number } | 'failed' | null;
  /** A new run, unless one is active; the suggestions of the last one go. */
  start(): void;
  choose(ids: readonly number[], wanted: boolean): void;
  /** Writes the suggestions for these books, except those that are not wanted. */
  save(ids: readonly number[]): Promise<void>;
}

export interface MissingGenres {
  run: StoreApi<LookupRunState>;
  suggestions: StoreApi<SuggestionsState>;
  /** Something is under way that a reload would cut off. */
  isBusy: () => boolean;
}

export function createMissingGenres(
  lib: Library,
  loadDeps: (own: Pick<MissingGenresDeps, 'answers' | 'onFound'>) => Promise<MissingGenresDeps> = (
    own,
  ) => browserMissingGenresDeps(lib, own),
): MissingGenres {
  const answers: GenreAnswers = new Map();
  const run = createLookupRunStore(lib.events, async () => {
    const deps = await loadDeps({
      answers,
      onFound: (proposal) =>
        suggestions.setState(({ proposals }) => ({ proposals: [...proposals, proposal] })),
    });
    return (opts) => startMissingGenres(deps, opts);
  });
  const suggestions = createStore<SuggestionsState>((set, get) => ({
    proposals: [],
    leftOut: new Set(),
    saving: false,
    saved: null,
    start() {
      if (get().saving || isActive(run.getState())) return;
      // `leftOut` stays: what the reader does not want is not suggested as wanted again.
      set({ proposals: [], saved: null });
      run.getState().start();
    },
    choose(ids, wanted) {
      const leftOut = new Set(get().leftOut);
      for (const id of ids) {
        if (wanted) leftOut.delete(id);
        else leftOut.add(id);
      }
      set({ leftOut });
    },
    async save(ids) {
      const { proposals, leftOut, saving } = get();
      const only = new Set(ids);
      const chosen = proposals.filter(({ book }) => only.has(book.id) && !leftOut.has(book.id));
      if (saving || chosen.length === 0) return;
      set({ saving: true, saved: null });
      try {
        const saved = await saveProposals(lib, chosen);
        const done = new Set(chosen);
        set({ saved, proposals: get().proposals.filter((each) => !done.has(each)) });
      } catch (e) {
        console.warn('Genres not saved', e);
        set({ saved: 'failed' });
      } finally {
        set({ saving: false });
      }
    },
  }));
  // After a restore the ids name other books.
  lib.events.subscribe((event) => {
    if (event.kind === 'all')
      suggestions.setState({ proposals: [], leftOut: new Set(), saved: null });
  });
  return {
    run,
    suggestions,
    isBusy: () => isActive(run.getState()) || suggestions.getState().saving,
  };
}

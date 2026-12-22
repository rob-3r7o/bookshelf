// Port of lib/logic/bloc/stats_bloc/stats_bloc.dart, lib/logic/bloc/stats_bloc/stats_event.dart and
// lib/logic/bloc/stats_bloc/stats_state.dart as a store; the calculations are in
// ../../statistics/compute-statistics.ts.
import { createStore, type StoreApi } from 'zustand/vanilla';
import type { Library } from '../../../core/helpers/backup/backup-general';
import type { ChallengeState } from '../challenge-bloc/challenge-store';
import type { LibraryState } from '../../cubit/book-cubit';
import { computeStatistics, type StatisticsResult } from '../../statistics/compute-statistics';
import type { ChallengeSnapshot } from '../challenge-bloc/challenge-storage';
import type { Book } from '../../../model/book';

/** Compare only fields consumed by computeStatistics; cover bytes/flags are projected separately. */
function sameStatInputs(before: readonly Book[], after: readonly Book[]): boolean {
  if (before.length !== after.length) return false;
  for (let i = 0; i < before.length; i++) {
    const a = before[i]!;
    const b = after[i]!;
    if (
      a.id !== b.id ||
      a.deleted !== b.deleted ||
      a.status !== b.status ||
      a.title !== b.title ||
      a.author !== b.author ||
      a.pages !== b.pages ||
      a.rating !== b.rating ||
      a.bookFormat !== b.bookFormat ||
      a.readings.length !== b.readings.length
    )
      return false;
    for (let j = 0; j < a.readings.length; j++)
      if (a.readings[j]!.toString() !== b.readings[j]!.toString()) return false;
  }
  return true;
}

export interface StatisticsState {
  status: 'loading' | 'ready-empty' | 'ready' | 'error';
  error: Error | null;
  /** Null while the initial or restored pair is incomplete. */
  statistics: StatisticsResult | null;
  goals: ChallengeSnapshot | null;
  generation: number;
  start(): () => void;
  retry(): Promise<void>;
}

export function createStatisticsStore(
  lib: Pick<Library, 'events'>,
  books: StoreApi<LibraryState>,
  goals: StoreApi<ChallengeState>,
): StoreApi<StatisticsState> {
  let running = false;
  let stopActive: (() => void) | null = null;
  let bookMinimum = 0;
  let goalMinimum = 0;
  let bookFloor = 1;
  let goalFloor = 1;
  let lastBookId = -1;
  let lastGoalId = -1;
  let lastResult: StatisticsResult | null = null;
  let lastBooks: readonly Book[] | null = null;
  return createStore<StatisticsState>((set) => {
    const publish = () => {
      if (!running) return;
      const b = books.getState();
      const g = goals.getState();
      const bookReady =
        b.status === 'ready' &&
        b.committedLoadId === b.requestedLoadId &&
        b.committedLoadId >= bookFloor &&
        b.revision >= bookMinimum;
      const goalReady =
        g.status === 'ready' &&
        g.committedLoadId === g.requestedLoadId &&
        g.committedLoadId >= goalFloor &&
        g.revision >= goalMinimum &&
        g.snapshot !== null;
      if (!bookReady || !goalReady) {
        const error = b.error ?? g.error;
        set((s) => ({
          status: error ? 'error' : 'loading',
          error,
          // Keep the previous pair for an ordinary refresh, but never across restore.
          statistics: s.statistics,
          goals: s.goals,
        }));
        return;
      }
      const bookChanged = b.committedLoadId !== lastBookId;
      if (bookChanged) {
        if (lastResult && lastBooks && sameStatInputs(lastBooks, b.books)) {
          const flags = new Map<number, boolean>();
          for (const book of b.books)
            if (lastResult.coverById.has(book.id!)) flags.set(book.id!, book.hasCover);
          lastResult = { ...lastResult, coverById: flags };
        } else {
          lastResult = computeStatistics(b.books);
        }
        lastBooks = b.books;
        lastBookId = b.committedLoadId;
      }
      if (!bookChanged && g.committedLoadId === lastGoalId) return;
      lastGoalId = g.committedLoadId;
      const statistics = lastResult!;
      set({
        status: b.books.length === 0 ? 'ready-empty' : 'ready',
        error: null,
        statistics,
        goals: g.snapshot,
      });
    };
    return {
      status: 'loading',
      error: null,
      statistics: null,
      goals: null,
      generation: 0,
      start() {
        if (stopActive) return stopActive;
        running = true;
        // Subscribe first; the provider starts source loads afterwards.
        const unsubBooks = books.subscribe(publish);
        const unsubGoals = goals.subscribe(publish);
        const unsubEvents = lib.events.subscribe((event) => {
          if (event.kind === 'all') {
            bookMinimum = event.revision;
            goalMinimum = event.revision;
            bookFloor = books.getState().requestedLoadId + 1;
            goalFloor = goals.getState().requestedLoadId + 1;
            lastBookId = -1;
            lastGoalId = -1;
            lastResult = null;
            lastBooks = null;
            set((s) => ({
              status: 'loading',
              error: null,
              statistics: null,
              goals: null,
              generation: s.generation + 1,
            }));
          } else if (event.kind === 'books' || event.kind === 'covers') {
            bookMinimum = event.revision;
          } else {
            goalMinimum = event.revision;
          }
        });
        // A restart needs fresh commits from both streams.
        bookMinimum = lib.events.revision;
        goalMinimum = lib.events.revision;
        bookFloor = books.getState().requestedLoadId + 1;
        goalFloor = goals.getState().requestedLoadId + 1;
        lastBookId = -1;
        lastGoalId = -1;
        lastResult = null;
        lastBooks = null;
        set((s) => ({
          status: 'loading',
          error: null,
          statistics: null,
          goals: null,
          generation: s.generation + 1,
        }));
        const stop = () => {
          if (stopActive !== stop) return;
          running = false;
          unsubBooks();
          unsubGoals();
          unsubEvents();
          stopActive = null;
          lastResult = null;
          lastBooks = null;
          set({ status: 'loading', statistics: null, goals: null });
        };
        stopActive = stop;
        publish();
        return stop;
      },
      async retry() {
        await Promise.all([books.getState().load(), goals.getState().load()]);
        publish();
      },
    };
  });
}

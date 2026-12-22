// Port of lib/logic/bloc/challenge_bloc/challenge_bloc.dart,
// lib/logic/bloc/challenge_bloc/challenge_event.dart and
// lib/logic/bloc/challenge_bloc/challenge_state.dart as a store; persistence is in
// ./challenge-storage.ts.
import { createStore, type StoreApi } from 'zustand/vanilla';
import type { Library } from '../../../core/helpers/backup/backup-general';
import type { YearlyChallenge } from '../../../model/yearly-challenge';
import type { ChallengeSnapshot } from './challenge-storage';

export interface ChallengeState {
  status: 'idle' | 'loading' | 'ready' | 'error';
  error: Error | null;
  snapshot: ChallengeSnapshot | null;
  challenges: readonly YearlyChallenge[];
  revision: number;
  requestedLoadId: number;
  committedLoadId: number;
  load(): Promise<void>;
  start(): () => void;
}

export function createChallengeStore(
  lib: Pick<Library, 'challenges' | 'events'>,
): StoreApi<ChallengeState> {
  let latest = 0;
  let active = true;
  let stopActive: (() => void) | null = null;
  return createStore<ChallengeState>((set, get) => ({
    status: 'idle',
    error: null,
    snapshot: null,
    challenges: [],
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
        const snapshot = await lib.challenges.getSnapshot();
        if (!active || token !== latest) return;
        set({
          status: 'ready',
          error: null,
          snapshot,
          challenges: snapshot.challenges,
          revision,
          committedLoadId: token,
        });
      } catch (error) {
        if (!active || token !== latest) return;
        set({ status: 'error', error: error instanceof Error ? error : new Error(String(error)) });
      }
    },
    start() {
      if (stopActive) return stopActive;
      active = true;
      const unsubscribe = lib.events.subscribe((event) => {
        if (event.kind === 'challenges' || event.kind === 'all') void get().load();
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

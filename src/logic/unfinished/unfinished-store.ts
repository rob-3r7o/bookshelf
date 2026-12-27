// The book form that was open when the app was closed (plans/phase-11.md decision 8): looked for
// once, at the start, and offered until the reader continues or discards it. Only the window that
// owns the database gets here, so there is one at a time. What an offer can do is in offer.ts, which
// loads only when there is one: this file is in the first script. No Dart counterpart.
import { createStore, type StoreApi } from 'zustand/vanilla';
import type { Library } from '../../core/helpers/backup/backup-general';
import { browserFormStorage, type FormStorage } from '../../resources/form-storage';
import type { UnfinishedForm } from './form-snapshot';

/** Longer than this no page waits for the answer; a later one is still shown. */
const PATIENCE_MS = 2000;

/** The form that is being continued; its `id` is in the state of the form's history entry. */
export interface Continued {
  id: string;
  form: UnfinishedForm;
}

export interface Offer {
  form: UnfinishedForm;
  /** Takes the offer away. Returns what brings it back. */
  discard(this: void): () => void;
  /** The form, to be opened at the address that belongs to it; null when it is taken already. */
  resume(this: void): Promise<Continued | null>;
  /** Stores the snapshot again, unless a newer form is there. */
  putBack(this: void): void;
}

export interface UnfinishedState {
  /** Where the open forms are kept too. */
  storage: FormStorage;
  /** The start is still being looked into: pages wait, so that the offer never moves them. */
  looking: boolean;
  offer: Offer | null;
  continued: Continued | null;
  /** Looks, once, and follows the library. */
  start(): () => void;
  /** An open form was saved or left. */
  formEnded(): void;
}

export function createUnfinishedStore(
  lib: Pick<Library, 'db' | 'covers' | 'events'>,
  storage: FormStorage = browserFormStorage,
): StoreApi<UnfinishedState> {
  let hasLooked = false;
  /** A restore replaces the books: nothing from before it comes back. */
  let restores = 0;

  return createStore<UnfinishedState>((set, get) => {
    async function look() {
      const stored = await storage.read();
      if (!stored) return;
      const { offerOf } = await import('./offer');
      const before = restores;
      await offerOf(stored, { lib, storage, set, isValid: () => before === restores });
    }
    return {
      storage,
      looking: false,
      offer: null,
      continued: null,
      start() {
        if (!hasLooked) {
          hasLooked = true;
          set({ looking: true });
          const done = () => set({ looking: false });
          const patience = setTimeout(done, PATIENCE_MS);
          look()
            .catch((error: unknown) => console.warn('No unfinished book was looked for', error))
            .finally(() => {
              clearTimeout(patience);
              done();
            });
        }
        return lib.events.subscribe(({ kind }) => {
          if (kind !== 'all') return;
          restores++;
          set({ offer: null, continued: null });
          return storage.remove();
        });
      },
      formEnded() {
        set({ continued: null });
        // The form that ended may have taken the place of the one that is still offered.
        get().offer?.putBack();
      },
    };
  });
}

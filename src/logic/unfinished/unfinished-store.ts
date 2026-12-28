// The book forms that were open when the app was closed (plans/phase-11.md decision 8): looked for
// once, at the start, and offered until the reader continues or discards them: there can be another
// from an earlier time. Only the window that owns the database gets here. What an offer can do is in
// offer.ts, which loads only when there is one: this file is in the first script. No Dart counterpart.
import { createStore, type StoreApi } from 'zustand/vanilla';
import type { Library } from '../../core/helpers/backup/backup-general';
import { browserFormStorage, type FormStorage } from '../../resources/form-storage';
import type { EditBookState } from '../cubit/edit-book-cubit';
import type { UnfinishedForm } from './form-snapshot';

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
}

export interface UnfinishedState {
  /** Where the open forms are kept too. */
  storage: FormStorage;
  /** The newest first. They come when they come: the pages never wait for them. */
  offers: readonly Offer[];
  /** Resolves once the start has been looked into, for whoever needs a definite answer. */
  looked: Promise<void>;
  continued: Continued | null;
  /** The draft of the form on screen. */
  openForm: StoreApi<EditBookState> | null;
  /** That form is busy with a picture: the next one that is shared has to wait. */
  hasPicture: boolean;
  /** Looks, once, and follows the library. */
  start(): () => void;
  /** An open form was saved or left. */
  formEnded(): void;
}

/**
 * To be called while the database opens, which takes longer: the browser has the storage open then,
 * and the code for an offer is there if there will be one. The answer itself is only good once this
 * window owns the database; until then another one can write.
 */
export const warmUp = (): Promise<unknown> =>
  browserFormStorage.read().then(
    (stored) => (stored.length > 0 ? import('./offer') : undefined),
    () => undefined,
  );

export function createUnfinishedStore(
  lib: Pick<Library, 'db' | 'covers' | 'events'>,
  storage: FormStorage = browserFormStorage,
): StoreApi<UnfinishedState> {
  let hasLooked = false;
  /** A restore replaces the books: nothing from before it comes back. */
  let restores = 0;

  return createStore<UnfinishedState>((set, _get, store) => {
    async function look() {
      const stored = await storage.read();
      if (stored.length === 0) return;
      const { offerAll } = await import('./offer');
      const before = restores;
      await offerAll(stored, { lib, storage, store, isValid: () => before === restores });
    }
    return {
      storage,
      offers: [],
      continued: null,
      openForm: null,
      hasPicture: false,
      looked: Promise.resolve(),
      start() {
        if (!hasLooked) {
          hasLooked = true;
          const looked = look().catch((error: unknown) =>
            console.warn('No unfinished book was looked for', error),
          );
          set({ looked });
        }
        return lib.events.subscribe(({ kind }) => {
          if (kind !== 'all') return;
          restores++;
          set({ offers: [], continued: null });
          return storage.remove();
        });
      },
      formEnded: () => set({ continued: null }),
    };
  });
}

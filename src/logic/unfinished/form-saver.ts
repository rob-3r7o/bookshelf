// Writes the snapshots of one open form (plans/phase-11.md decision 8): a second after a change, one
// write after the other, the last state winning. A failed write is no matter of the form's: the last
// whole snapshot stays, and the next change tries again. No Dart counterpart.
import type { FormRecord, FormStorage } from '../../resources/form-storage';
import { isSameForm } from '../../resources/form-storage';

export const SAVE_DELAY_MS = 1000;

export interface FormSaver {
  /** Something changed: it is written soon. */
  changed(): void;
  /** Writes now what was changed and is not written yet, e.g. before the page is hidden. */
  flush(): Promise<void>;
  /** The form was saved, discarded or left: nothing of it stays, also of a write under way. */
  end(): Promise<void>;
}

export interface FormSaverDeps {
  storage: FormStorage;
  form: Pick<FormRecord, 'token' | 'openedAt'>;
  /** The state of now; null when there is nothing (left) to lose. */
  take: () => Promise<{ record: FormRecord; cover: Uint8Array | null } | null>;
  /** The form was continued: its snapshot is there already. */
  isStored?: boolean;
}

export function createFormSaver({
  storage,
  form,
  take,
  isStored = false,
}: FormSaverDeps): FormSaver {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running: Promise<void> | null = null;
  let isDue = false;
  let hasEnded = false;
  const remove = () => storage.remove((stored) => isSameForm(stored, form));

  async function write(): Promise<void> {
    isDue = false;
    try {
      const state = await take();
      if (hasEnded) return;
      if (state) {
        isStored = true; // perhaps, even if it fails
        await storage.write(state.record, state.cover);
      } else if (isStored) {
        await remove();
        isStored = false;
      }
    } catch (error) {
      isDue = true;
      console.warn('The unfinished book was not stored', error);
    }
  }

  function flush(): Promise<void> {
    clearTimeout(timer);
    timer = undefined;
    if (running) {
      // What changed since this write began goes into another one.
      return isDue ? running.then(flush) : running;
    }
    if (!isDue || hasEnded) return Promise.resolve();
    running = write().finally(() => (running = null));
    return running;
  }

  return {
    changed() {
      if (hasEnded) return;
      isDue = true;
      timer ??= setTimeout(() => void flush(), SAVE_DELAY_MS);
    },
    flush,
    async end() {
      hasEnded = true;
      clearTimeout(timer);
      await running;
      if (!isStored) return;
      isStored = false;
      await remove().catch((error: unknown) =>
        console.warn('The unfinished book was not removed', error),
      );
    },
  };
}

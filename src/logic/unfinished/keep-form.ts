// Keeps the snapshot of an open form up to date from its draft (plans/phase-11.md decision 8). No
// Dart counterpart: Android restores an app by itself.
import type { StoreApi } from 'zustand/vanilla';
import type { Library } from '../../core/helpers/backup/backup-general';
import { currentCoverGeneration } from '../../core/helpers/backup/backup-general';
import type { FormStorage } from '../../resources/form-storage';
import type { EditBookState } from '../cubit/edit-book-cubit';
import { createFormSaver, type FormSaver } from './form-saver';
import { FORM_FORMAT, type FormMode, type UnfinishedForm } from './form-snapshot';

/** Whether leaving the form would lose something; a prefill alone is not the reader's work. */
export const hasUnsaved = ({ dirty, texts }: Pick<EditBookState, 'dirty' | 'texts'>): boolean =>
  dirty || texts.tag.trim() !== '' || texts.genre.trim() !== '';

export interface KeptForm extends Pick<FormSaver, 'flush' | 'end' | 'onceKept'> {
  /** For the save: `SaveOptions.formToken`. */
  token: string;
  /** Follows the draft until the returned function is called; can be started again. */
  start(): () => void;
}

export function keepForm({
  store,
  lib,
  storage,
  mode,
  bookId,
  continued,
}: {
  store: StoreApi<EditBookState>;
  lib: Pick<Library, 'db' | 'events'>;
  storage: FormStorage;
  mode: FormMode;
  /** The book in the form's address. */
  bookId: number | null;
  /** The form was open before the start. */
  continued: UnfinishedForm | null;
}): KeptForm {
  const form = {
    // The same name, so that this form's end is the end of the old snapshot too.
    token: continued?.token ?? crypto.randomUUID(),
    openedAt: Math.max(Date.now(), continued?.openedAt ?? 0),
  };
  /** Asked for once per library: the database may be gone just when the snapshot is needed. */
  let library = currentCoverGeneration(lib.db);
  library.catch(() => undefined);
  const openedIn = library;
  let coverKey: { bytes: Uint8Array; key: string } | null = null;

  const saver = createFormSaver({
    storage,
    form,
    isStored: continued !== null,
    take: async () => {
      const name = await library;
      // After a restore the edited book is another one, or gone: what the form says about it holds
      // only for as long as the page lives.
      if (mode === 'edit' && name !== (await openedIn)) return null;
      const state = store.getState();
      if (!hasUnsaved(state)) return null;
      const { draft, texts, genresChosen, coverAction, baseRev } = state;
      const cover = coverAction.kind === 'set' ? coverAction.bytes : null;
      if (cover === null) coverKey = null;
      else if (cover !== coverKey?.bytes) coverKey = { bytes: cover, key: crypto.randomUUID() };
      return {
        record: {
          ...form,
          format: FORM_FORMAT,
          savedAt: Date.now(),
          library: name,
          mode,
          bookId,
          baseRev,
          book: draft.toJSON(),
          texts,
          genresChosen,
          cover: { kind: coverAction.kind, key: coverKey?.key ?? null },
        },
        cover,
      };
    },
  });

  return {
    token: form.token,
    flush: () => saver.flush(),
    end: () => saver.end(),
    onceKept: (done) => saver.onceKept(done),
    start() {
      const stopDraft = store.subscribe((state, before) => {
        if (
          state.draft !== before.draft ||
          state.texts !== before.texts ||
          state.coverAction !== before.coverAction ||
          state.dirty !== before.dirty
        )
          saver.changed();
        // Should the app be closed before the book is stored, the last words are there too.
        if (state.saving && !before.saving) void saver.flush();
      });
      const stopEvents = lib.events.subscribe(({ kind }) => {
        // A restore removes the snapshot; a form that is still open goes on with a new one.
        if (kind !== 'all') return;
        library = currentCoverGeneration(lib.db);
        library.catch(() => undefined);
        if (hasUnsaved(store.getState())) saver.changed();
      });
      if (continued) {
        saver.changed();
        void saver.flush();
      }
      return () => {
        stopDraft();
        stopEvents();
        // Also when a screen has crashed; after `end` there is nothing to write.
        void saver.flush();
      };
    },
  };
}

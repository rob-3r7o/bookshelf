// What becomes of a snapshot found at the start, and of the form that is continued from it
// (plans/phase-11.md decision 8). Loaded only when there is one. No Dart counterpart.
import type { Library } from '../../core/helpers/backup/backup-general';
import { currentCoverGeneration } from '../../core/helpers/backup/backup-general';
import type { FormRecord, FormStorage, StoredForm } from '../../resources/form-storage';
import { Repository } from '../../resources/repository';
import { FORM_LIFETIME_MS, isSavedAs, readSnapshot, type UnfinishedForm } from './form-snapshot';

import type { Offer, UnfinishedState } from './unfinished-store';

type Books = Pick<Library, 'db' | 'covers' | 'events'>;

/** The page can be closed between saving a book and removing its snapshot. */
async function wasSaved({ mode, book, baseRev }: UnfinishedForm, lib: Books): Promise<boolean> {
  if (mode !== 'edit') {
    const sql = 'SELECT 1 FROM booksTable WHERE lower(uuid) = lower(?)';
    return (await lib.db.select(sql, [book.uuid])).length > 0;
  }
  const stored = await new Repository(lib).getBookSnapshot(book.id!);
  return stored !== null && stored.rev !== baseRev && isSavedAs(book, stored.book);
}

/** The form to offer; null when the snapshot is of no use (any more). */
async function unfinishedForm(
  stored: StoredForm,
  lib: Books,
  now: number,
): Promise<UnfinishedForm | null> {
  const found = readSnapshot(stored);
  // A clock that was put right can make it seem to be from the future.
  if (!found || Math.abs(now - found.savedAt) >= FORM_LIFETIME_MS) return null;
  // A restore that ended together with the page: these are other books.
  if (found.library !== (await currentCoverGeneration(lib.db))) return null;
  return (await wasSaved(found.form, lib)) ? null : found.form;
}

/** The form as it can be continued now: one of a book that was deleted meanwhile adds it anew. */
async function continuable(form: UnfinishedForm, lib: Books): Promise<UnfinishedForm> {
  if (form.mode !== 'edit') return form;
  const { book } = form;
  const repo = new Repository(lib);
  const stored = await repo.getBook(book.id!);
  // The same number can be another book's by now.
  const isThere = stored !== null && stored.uuid === book.uuid;
  if (isThere && (book.deleted || !stored.deleted)) return form;
  const cover =
    form.coverAction.kind === 'set'
      ? form.coverAction.bytes
      : form.coverAction.kind === 'keep' && isThere
        ? await repo.readCover(book.id!) // from the trash
        : null;
  return {
    ...form,
    mode: 'new',
    bookId: null,
    baseRev: null,
    book: book.copyWith({
      id: null,
      uuid: crypto.randomUUID(),
      deleted: false,
      hasCover: cover !== null,
      blurHash: cover !== null ? book.blurHash : null,
    }),
    coverAction: cover !== null ? { kind: 'set', bytes: cover } : { kind: 'keep' },
    wasDeleted: true,
  };
}

const quietly = (work: Promise<unknown>) =>
  void work.catch((error: unknown) => console.warn('The unfinished book was not updated', error));

/** Offers what was found, or removes it. */
export async function offerOf(
  stored: StoredForm,
  {
    lib,
    storage,
    set,
    isValid,
  }: {
    lib: Books;
    storage: FormStorage;
    set: (changes: Partial<Pick<UnfinishedState, 'offer' | 'continued'>>) => void;
    /** Not after a restore. */
    isValid: () => boolean;
  },
): Promise<void> {
  const text = JSON.stringify(stored.form);
  /** Only this very snapshot: a form that was opened meanwhile can have stored another. */
  const remove = () => storage.remove((now) => JSON.stringify(now) === text);
  const form = await unfinishedForm(stored, lib, Date.now());
  if (!isValid()) return;
  if (!form) return remove();

  let isTaken = false;
  const offer: Offer = {
    form,
    putBack() {
      // As it was read, now that it was found to be good.
      const bytes = form.coverAction.kind === 'set' ? form.coverAction.bytes : null;
      quietly(storage.write(stored.form as FormRecord, bytes));
    },
    discard() {
      set({ offer: null });
      quietly(remove());
      return () => {
        if (!isValid() || isTaken) return;
        set({ offer });
        offer.putBack();
      };
    },
    async resume() {
      if (isTaken) return null;
      isTaken = true;
      set({ offer: null });
      try {
        const continued = { id: crypto.randomUUID(), form: await continuable(form, lib) };
        if (!isValid()) return null;
        set({ continued });
        return continued;
      } catch (error) {
        isTaken = false;
        if (isValid()) set({ offer });
        throw error;
      }
    },
  };
  set({ offer });
}

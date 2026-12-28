// What becomes of the snapshots found at the start, and of the form that is continued from it
// (plans/phase-11.md decision 8). Loaded only when there are some. No Dart counterpart.
import type { StoreApi } from 'zustand/vanilla';
import type { Library } from '../../core/helpers/backup/backup-general';
import { currentCoverGeneration } from '../../core/helpers/backup/backup-general';
import type { FormRecord, FormStorage, StoredForm } from '../../resources/form-storage';
import { Repository } from '../../resources/repository';
import { wasFormSaved } from '../../resources/saved-forms';
import { FORM_LIFETIME_MS, readSnapshot, type UnfinishedForm } from './form-snapshot';
import type { Offer, UnfinishedState } from './unfinished-store';

type Books = Pick<Library, 'db' | 'covers' | 'events'>;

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
  // The page can be closed between a save and the removal of the snapshot, which can then be older
  // than what was saved. Only the save's own receipt counts, never what the book looks like.
  return (await wasFormSaved(lib.db, found.form.token)) ? null : found.form;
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
      uuid: null,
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

interface Deps {
  lib: Books;
  storage: FormStorage;
  store: Pick<StoreApi<UnfinishedState>, 'getState' | 'setState'>;
  /** Not after a restore. */
  isValid: () => boolean;
}

/** Offers what was found, the newest first, and removes what is of no use. */
export async function offerAll(found: StoredForm[], deps: Deps): Promise<void> {
  const offers = await Promise.all(found.map((stored) => offerOf(stored, deps)));
  if (deps.isValid()) deps.store.setState({ offers: inOrder(offers.filter((o) => o !== null)) });
}

const inOrder = (offers: Offer[]) => offers.sort((a, b) => b.form.openedAt - a.form.openedAt);

async function offerOf(
  stored: StoredForm,
  { lib, storage, store, isValid }: Deps,
): Promise<Offer | null> {
  const text = JSON.stringify(stored.form);
  /** Only this very snapshot: a form that was opened meanwhile can have stored another. */
  const remove = () => storage.remove((now) => JSON.stringify(now) === text);
  const form = await unfinishedForm(stored, lib, Date.now());
  if (!isValid()) return null;
  if (!form) {
    quietly(remove());
    return null;
  }

  let isTaken = false;
  const others = () => store.getState().offers.filter((other) => other !== offer);
  const putBack = () => store.setState({ offers: inOrder([...others(), offer]) });
  const takeAway = () => store.setState({ offers: others() });
  const offer: Offer = {
    form,
    discard() {
      takeAway();
      quietly(remove());
      return () => {
        if (!isValid() || isTaken) return;
        putBack();
        // As it was read, now that it was found to be good.
        const bytes = form.coverAction.kind === 'set' ? form.coverAction.bytes : null;
        quietly(storage.write(stored.form as FormRecord, bytes));
      };
    },
    async resume() {
      if (isTaken) return null;
      isTaken = true;
      takeAway();
      try {
        const continued = { id: crypto.randomUUID(), form: await continuable(form, lib) };
        if (!isValid()) return null;
        store.setState({ continued });
        return continued;
      } catch (error) {
        isTaken = false;
        if (isValid()) putBack();
        throw error;
      }
    },
  };
  return offer;
}

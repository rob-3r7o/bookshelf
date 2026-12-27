// Where the unfinished book form is kept (plans/phase-11.md decision 8): one snapshot, the newest.
// What is in it and how it is checked is in logic/unfinished/form-snapshot.ts.
import type { BookJSON } from '../model/book';
import { asked, inTempStore } from './temp-store';

export interface FormRecord {
  /** Another number: written by a version of the app that this one does not understand. */
  format: number;
  /** Names the form, also when it is continued after a start. */
  token: string;
  /** When the form was opened or continued: the later form is the newer one. */
  openedAt: number;
  savedAt: number;
  /** The cover generation, which a restore changes: the snapshot belongs to these books only. */
  library: string;
  mode: 'new' | 'edit' | 'duplicate';
  /** The book in the form's address. */
  bookId: number | null;
  baseRev: number | null;
  book: BookJSON;
  /** What stands in the fields that the draft does not hold as it was typed. */
  texts: { tag: string; pages: string; year: string; seriesNumber: string };
  /** `key` names the bytes of a new cover, which are a record of their own. */
  cover: { kind: 'keep' | 'remove' | 'set'; key: string | null };
}

/** Both as they were found, not checked yet. */
export interface StoredForm {
  form: unknown;
  cover: unknown;
}

export interface FormStorage {
  read(): Promise<StoredForm | null>;
  /** Does nothing when a newer form is there. `cover` is only stored when it is not there yet. */
  write(form: FormRecord, cover: Uint8Array | null): Promise<void>;
  /** Removes the snapshot if `which` says so of its record; without it, any. */
  remove(which?: (form: unknown) => boolean): Promise<void>;
}

/** What of a record is looked at before it is replaced or removed; it may be anything. */
const heads = (form: unknown) =>
  (typeof form === 'object' && form !== null ? form : {}) as Partial<FormRecord>;

/** Whether the stored form was opened after this one. A time to come is no time to go by. */
export function isNewer(stored: unknown, openedAt: number, now: number): boolean {
  const { openedAt: other } = heads(stored);
  return typeof other === 'number' && other > openedAt && other <= now;
}

/** The very form, and not continued by another window since. */
export const isSameForm = (stored: unknown, form: Pick<FormRecord, 'token' | 'openedAt'>) =>
  heads(stored).token === form.token && !((heads(stored).openedAt ?? 0) > form.openedAt);

export const hasCoverOf = (stored: unknown, form: FormRecord): boolean =>
  form.cover.key !== null &&
  heads(stored).token === form.token &&
  heads(stored).cover?.key === form.cover.key;

export const browserFormStorage: FormStorage = {
  read: () =>
    inTempStore('forms', 'readonly', async (store) => {
      const form: unknown = await asked(store.get('form'));
      if (form === undefined) return null;
      const cover: unknown = await asked(store.get('cover'));
      return { form, cover };
    }),
  write: (form, cover) =>
    inTempStore('forms', 'readwrite', async (store) => {
      const stored: unknown = await asked(store.get('form'));
      if (isNewer(stored, form.openedAt, Date.now())) return;
      store.put(form, 'form');
      if (cover === null) store.delete('cover');
      else if (!hasCoverOf(stored, form))
        store.put({ token: form.token, key: form.cover.key, bytes: cover }, 'cover');
    }),
  remove: (which) =>
    inTempStore('forms', 'readwrite', async (store) => {
      if (which && !which(await asked(store.get('form')))) return;
      store.clear();
    }),
};

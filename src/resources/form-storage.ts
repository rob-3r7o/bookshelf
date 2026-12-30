// Where unfinished book forms are kept (plans/phase-11.md decision 8): the last snapshot of each.
// What is in one and how it is checked is in logic/unfinished/form-snapshot.ts.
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
  texts: { tag: string; genre: string; pages: string; year: string; seriesNumber: string };
  /** The genres of an edited book were changed (`overwriteBook` asks). None before January 2027. */
  genresChosen?: boolean;
  /** `key` names the bytes of a new cover, which are a record of their own. */
  cover: { kind: 'keep' | 'remove' | 'set'; key: string | null };
}

/** Both as they were found, not checked yet. */
export interface StoredForm {
  form: unknown;
  cover: unknown;
}

export interface FormStorage {
  /** All of them, in no order. */
  read(): Promise<StoredForm[]>;
  /**
   * Resolves to whether it was stored: not when another window has continued this form since.
   * `cover` is only stored when it is not there yet.
   */
  write(form: FormRecord, cover: Uint8Array | null): Promise<boolean>;
  /** Removes the snapshots of which `which` says so of the record; without it, all. */
  remove(which?: (form: unknown) => boolean): Promise<void>;
}

/** What of a record is looked at before it is replaced or removed; it may be anything. */
const heads = (form: unknown) =>
  (typeof form === 'object' && form !== null ? form : {}) as Partial<FormRecord>;

export const isOfForm = (stored: unknown, token: string) => heads(stored).token === token;

/** Whether the stored form was opened after this one. A time to come is no time to go by. */
export function isNewer(stored: unknown, openedAt: number, now: number): boolean {
  const { openedAt: other } = heads(stored);
  return typeof other === 'number' && other > openedAt && other <= now;
}

/** The very form, and not continued by another window since. */
export const isSameForm = (stored: unknown, form: Pick<FormRecord, 'token' | 'openedAt'>) =>
  isOfForm(stored, form.token) && !((heads(stored).openedAt ?? 0) > form.openedAt);

export const hasCoverOf = (stored: unknown, form: FormRecord): boolean =>
  form.cover.key !== null &&
  isOfForm(stored, form.token) &&
  heads(stored).cover?.key === form.cover.key;

// Each form has a key of its own, `form:<token>`, and its cover `cover:<token>`. Until December 2026
// there was one, `form` and `cover`: it is read like the others, and moves when it is written.
const formKeys = async (store: IDBObjectStore) =>
  (await asked(store.getAllKeys())).map(String).filter((key) => key.startsWith('form'));
const coverKey = (key: string) => key.replace('form', 'cover');

export const browserFormStorage: FormStorage = {
  read: () =>
    inTempStore('forms', 'readonly', async (store) => {
      const found: StoredForm[] = [];
      for (const key of await formKeys(store))
        found.push({
          form: await asked(store.get(key)),
          cover: await asked(store.get(coverKey(key))),
        });
      return found;
    }),
  write: (form, cover) =>
    inTempStore('forms', 'readwrite', async (store) => {
      const { token, openedAt } = form;
      const key = `form:${token}`;
      let hasCover = false;
      for (const other of ['form', key]) {
        const stored: unknown = await asked(store.get(other));
        if (!isOfForm(stored, token)) continue;
        if (isNewer(stored, openedAt, Date.now())) return false;
        if (other === key) hasCover = hasCoverOf(stored, form);
        else {
          store.delete(other);
          store.delete(coverKey(other));
        }
      }
      store.put(form, key);
      if (cover === null) store.delete(coverKey(key));
      else if (!hasCover) store.put({ token, key: form.cover.key, bytes: cover }, coverKey(key));
      return true;
    }),
  remove: (which) =>
    inTempStore('forms', 'readwrite', async (store) => {
      if (!which) return void store.clear();
      for (const key of await formKeys(store)) {
        if (!which(await asked(store.get(key)))) continue;
        store.delete(key);
        store.delete(coverKey(key));
      }
    }),
};

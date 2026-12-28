// The storage of the unfinished forms in memory, with the rules of the real one; that one runs in
// tests/resources/form-storage.test.ts and in the browser tests (e2e/phase-11).
import {
  hasCoverOf,
  isNewer,
  isOfForm,
  type FormRecord,
  type FormStorage,
  type StoredForm,
} from '../../src/resources/form-storage';

export class MemoryFormStorage implements FormStorage {
  /** The last one written comes last. */
  all: StoredForm[] = [];
  coverWrites = 0;
  /** Runs before a write takes effect: to wait, or to throw. */
  beforeWrite: () => unknown = () => undefined;

  /** The bytes as they are: a copy would have the type of another realm in jsdom. */
  read = () =>
    Promise.resolve(this.all.map(({ form, cover }) => ({ form: structuredClone(form), cover })));
  write = async (form: FormRecord, cover: Uint8Array | null) => {
    const [ready, bytes] = [structuredClone(form), cover?.slice()];
    await this.beforeWrite();
    const before = this.all.find((stored) => isOfForm(stored.form, form.token));
    if (isNewer(before?.form, form.openedAt, Date.now())) return false;
    let next: unknown;
    if (bytes && hasCoverOf(before?.form, form)) next = before!.cover;
    else if (bytes) {
      this.coverWrites++;
      next = { token: form.token, key: form.cover.key, bytes };
    }
    this.all = [...this.all.filter((stored) => stored !== before), { form: ready, cover: next }];
    return true;
  };
  remove = (which?: (form: unknown) => boolean) => {
    this.all = which ? this.all.filter(({ form }) => !which(form)) : [];
    return Promise.resolve();
  };
  get stored(): StoredForm | null {
    return this.all.at(-1) ?? null;
  }
  get form() {
    return this.stored?.form as FormRecord | undefined;
  }
  get titles() {
    return this.all.map(({ form }) => (form as FormRecord).book.title);
  }
}

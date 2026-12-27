// The storage of the unfinished form in memory, with the rules of the real one; that one runs in the
// browser tests (e2e/phase-11).
import {
  hasCoverOf,
  isNewer,
  type FormRecord,
  type FormStorage,
  type StoredForm,
} from '../../src/resources/form-storage';

export class MemoryFormStorage implements FormStorage {
  stored: StoredForm | null = null;
  coverWrites = 0;
  /** Runs before a write takes effect: to wait, or to throw. */
  beforeWrite: () => unknown = () => undefined;

  read = () => Promise.resolve(structuredClone(this.stored));
  write = async (form: FormRecord, cover: Uint8Array | null) => {
    const [ready, bytes] = [structuredClone(form), cover?.slice()];
    await this.beforeWrite();
    if (isNewer(this.stored?.form, form.openedAt, Date.now())) return;
    let next: unknown;
    if (bytes && hasCoverOf(this.stored?.form, form)) next = this.stored!.cover;
    else if (bytes) {
      this.coverWrites++;
      next = { token: form.token, key: form.cover.key, bytes };
    }
    this.stored = { form: ready, cover: next };
  };
  remove = (which?: (form: unknown) => boolean) => {
    if (!which || which(this.stored?.form)) this.stored = null;
    return Promise.resolve();
  };
  get form() {
    return this.stored?.form as FormRecord | undefined;
  }
}

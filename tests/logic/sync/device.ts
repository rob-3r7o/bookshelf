// A device for the tests of syncing: a library of its own, and what its reader does.
import { insertBookStatement } from '../../../src/database/database-controler';
import { currentCoverGeneration } from '../../../src/core/helpers/backup/backup-general';
import { exchange, type ExchangeOptions } from '../../../src/logic/sync/exchange';
import { canonicalBook } from '../../../src/logic/sync/online-copy';
import {
  newSyncState,
  readSyncState,
  writeSyncStateStatement,
  type SyncMode,
} from '../../../src/logic/sync/sync-state';
import { Book, type BookInit } from '../../../src/model/book';
import { newCoverFileName } from '../../../src/resources/cover-store';
import {
  readersCoverStatement,
  removeCoverStatements,
  setCoverStatements,
} from '../../../src/resources/covers';
import { memoryLibrary, type TestLibrary } from '../../helpers/library';
import { book, uuid } from '../../core/merge/books';

export class Device {
  constructor(
    readonly lib: TestLibrary,
    /** `CoverDevice.moveTo` changes it. */
    public accountId: string,
  ) {}

  sync(options?: ExchangeOptions) {
    return exchange(this.lib, this.accountId, options);
  }
  /** As a reader who answers every question about goals. */
  async syncAndAnswer(prefer: 'mine' | 'theirs') {
    const outcome = await this.sync();
    return outcome.kind === 'ask-goals'
      ? this.sync({ goals: { prefer, questions: outcome.questions } })
      : outcome;
  }
  async books() {
    const rows = await this.lib.db.select('SELECT * FROM booksTable ORDER BY uuid');
    return rows.map((row) => Book.fromJSON(row));
  }
  async say() {
    const goals = await this.lib.challenges.load();
    return JSON.stringify([(await this.books()).map(canonicalBook), goals]);
  }
  async add(n: number, init: Partial<BookInit> = {}) {
    const one = book({ uuid: uuid(n), title: `B${n}`, id: null, ...init });
    await this.lib.db.batch([insertBookStatement(one)]);
  }
  set(n: number, column: string, value: string | number | null) {
    const sql = `UPDATE booksTable SET ${column} = ? WHERE uuid = ?`;
    return this.lib.db.batch([{ sql, bind: [value, uuid(n)] }]);
  }
  /** As any part of the app that finds one: nobody has chosen it (that is what the form does). */
  async cover(n: number, bytes: Uint8Array = new TextEncoder().encode(`picture ${n}`)) {
    const id = await this.idOf(n);
    const file = newCoverFileName();
    await this.lib.covers.writeFile(await currentCoverGeneration(this.lib.db), file, bytes);
    await this.lib.db.batch(setCoverStatements(id, file));
  }
  async removeCover(n: number) {
    const id = await this.idOf(n);
    await this.lib.db.batch([readersCoverStatement(id, 'remove'), ...removeCoverStatements(id)]);
  }
  async idOf(n: number) {
    const rows = await this.lib.db.select('SELECT id FROM booksTable WHERE uuid = ?', [uuid(n)]);
    return Number(rows[0]!.id);
  }
  /** The reader chooses one in the form. */
  async chooseCover(n: number) {
    await this.cover(n, new TextEncoder().encode(`chosen ${n}`));
    await this.lib.db.batch([readersCoverStatement(await this.idOf(n), 'set')]);
  }
  delete(n: number) {
    return this.lib.db.batch([{ sql: 'DELETE FROM booksTable WHERE uuid = ?', bind: [uuid(n)] }]);
  }
}
/** Joined already, unless `state` says otherwise. */
export async function newDevice(accountId: string, state: SyncMode = 'ok') {
  const lib = await memoryLibrary();
  await lib.db.batch([writeSyncStateStatement({ ...newSyncState(accountId), state })]);
  return new Device(lib, accountId);
}
/** The server knows nothing of it any more. */
export async function forget({ lib }: Device) {
  const state = (await readSyncState(lib.db))!;
  await lib.db.batch([writeSyncStateStatement({ ...state, device: 'long-forgotten' })]);
}

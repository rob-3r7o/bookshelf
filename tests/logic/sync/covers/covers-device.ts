// A device that keeps its covers online too, for the tests: its reader, its form, and its rounds.
import { withLibraryLock } from '../../../../src/core/helpers/backup/backup-general';
import { coversRound, type RoundOptions } from '../../../../src/logic/sync/covers/covers-round';
import {
  isUnsettled,
  readNow,
  type Identity,
  readCoversHere,
  readCoversState,
} from '../../../../src/logic/sync/covers/covers-state';
import {
  answerPairs,
  deleteCoversOnline,
  learnEpoch,
  switchCoversOn,
  type CoverPair,
  type PairAnswer,
} from '../../../../src/logic/sync/covers/covers-switch';
import type { HeadCovers } from '../../../../src/logic/sync/sync-api';
import {
  newSyncState,
  stopSyncStatement,
  writeSyncStateStatement,
} from '../../../../src/logic/sync/sync-state';
import { Repository } from '../../../../src/resources/repository';
import { memoryLibrary } from '../../../helpers/library';
import { uuid } from '../../../core/merge/books';
import { Device } from '../device';

const NEVER = new AbortController().signal;

/** A picture is a word. `!`: this browser cannot show it. */
export const picture = (word: string) => new TextEncoder().encode(word);
export const wordOf = (bytes: Uint8Array | null) => bytes && new TextDecoder().decode(bytes);

export class CoverDevice extends Device {
  readonly repo = new Repository(this.lib);
  head: HeadCovers | null = null;

  /** Syncs the books, and then what the head said about the covers. */
  async syncBooks() {
    return this.sync({ onCovers: (covers) => (this.head = covers) });
  }
  /** What the reader is shown now. */
  async shown(): Promise<Identity> {
    const { identity } = (await readNow(this.lib.db))!;
    return { ...identity, epoch: identity.epoch ?? this.head!.epoch };
  }
  async switchOn() {
    await this.syncBooks();
    const { epoch } = this.head!;
    await learnEpoch(this.lib, await this.shown(), epoch);
    return switchCoversOn(this.lib, await this.shown(), epoch);
  }
  /** Its reader stops syncing, and begins with this account. */
  async moveTo(accountId: string) {
    this.accountId = accountId;
    await this.lib.db.batch([stopSyncStatement]);
    const state = { ...newSyncState(accountId), state: 'ok' } as const;
    await this.lib.db.batch([writeSyncStateStatement(state)]);
  }
  state = () => readCoversState(this.lib.db);
  round(options: Partial<RoundOptions> = {}) {
    return coversRound(this.lib, {
      accountId: this.accountId,
      signal: NEVER,
      check: (bytes) =>
        Promise.resolve(wordOf(bytes)!.startsWith('!') ? null : { blurHash: 'hash' }),
      ...options,
    });
  }
  /** As the app does it: no request about covers when there is nothing to do. */
  async syncAll() {
    await this.syncBooks();
    const state = await this.state();
    if (!state?.isOn || !isUnsettled(state, this.head!)) return null;
    let end = await this.round();
    for (let i = 0; end.kind === 'moved' && i < 5; i++) end = await this.round();
    return end;
  }

  // The reader, in the form.
  async choose(n: number, word: string) {
    const { book, rev } = (await this.repo.getBookSnapshot(await this.idOf(n)))!;
    await this.repo.updateBookIfUnchanged(book, rev, { kind: 'set', bytes: picture(word) });
  }
  async takeAway(n: number) {
    const { book, rev } = (await this.repo.getBookSnapshot(await this.idOf(n)))!;
    await this.repo.updateBookIfUnchanged(book, rev, { kind: 'remove' });
  }
  /** Any other part of the app; nothing happens when the book has gone. */
  async find(n: number, word: string) {
    const [row] = await this.lib.db.select('SELECT id FROM booksTable WHERE uuid = ?', [uuid(n)]);
    if (!row) return;
    const cover = { bytes: picture(word), blurHash: null };
    await this.repo.saveCovers(new Map([[Number(row.id), cover]]));
  }

  async word(n: number) {
    return wordOf(await this.repo.readCover(await this.idOf(n)));
  }
  /** Of all books, in order; null: without a picture. */
  async words() {
    const books = await this.books();
    return Promise.all(books.map(async ({ id }) => wordOf(await this.repo.readCover(id!))));
  }
  entries = () => withLibraryLock(() => readCoversHere(this.lib.db), { mode: 'shared' });
  async entry(n: number) {
    return (await this.entries()).find((here) => here.uuid === uuid(n))!;
  }
  async pairs(kinds: readonly string[] = ['question']): Promise<CoverPair[]> {
    const shown = await this.shown();
    return (await this.entries()).flatMap(({ id, uuid, title, token, note }) =>
      note && token !== null && kinds.includes(note.kind)
        ? [{ id, uuid, title, token, rev: note.rev, shown }]
        : [],
    );
  }
  async answer(answer: PairAnswer, pairs?: CoverPair[]) {
    return answerPairs(this.lib, pairs ?? (await this.pairs()), answer);
  }
  async deleteOnline(shown?: Identity) {
    return deleteCoversOnline(this.lib, shown ?? (await this.shown()), NEVER);
  }
}

export async function newCoverDevice(accountId: string) {
  const lib = await memoryLibrary();
  await lib.db.batch([writeSyncStateStatement({ ...newSyncState(accountId), state: 'ok' })]);
  return new CoverDevice(lib, accountId);
}

// A device that keeps its covers online too, for the tests: its reader, its form, and its rounds.
import { withLibraryLock } from '../../../../src/core/helpers/backup/backup-general';
import { coversRound, type RoundOptions } from '../../../../src/logic/sync/covers/covers-round';
import {
  isUnsettled,
  readCoversHere,
  readCoversState,
} from '../../../../src/logic/sync/covers/covers-state';
import {
  answerPairs,
  deleteCoversOnline,
  switchCoversOn,
  type CoverPair,
  type PairAnswer,
} from '../../../../src/logic/sync/covers/covers-switch';
import type { HeadCovers } from '../../../../src/logic/sync/sync-api';
import {
  newSyncState,
  readSyncState,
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
  async consent() {
    const { link, account } = (await readSyncState(this.lib.db))!;
    return { link, account };
  }
  async switchOn() {
    await this.syncBooks();
    return switchCoversOn(this.lib, await this.consent(), this.head!.epoch);
  }
  state = () => readCoversState(this.lib.db);
  round(options: Partial<RoundOptions> = {}) {
    return coversRound(this.lib, {
      accountId: this.accountId,
      signal: NEVER,
      check: (bytes) =>
        Promise.resolve(wordOf(bytes)!.startsWith('!') ? null : { blurHash: 'hash' }),
      holding: (work) => work(),
      ...options,
    });
  }
  /** As the app does it: no request about covers when there is nothing to do. */
  async syncAll() {
    await this.syncBooks();
    const state = await this.state();
    return state?.isOn && isUnsettled(state, this.head!) ? this.round() : null;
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
  /** Any other part of the app. */
  find = (n: number, word: string) => this.cover(n, picture(word));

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
    const { epoch } = (await this.state())!;
    return (await this.entries()).flatMap(({ id, uuid, title, token, note }) =>
      note && token !== null && kinds.includes(note.kind)
        ? [{ id, uuid, title, token, rev: note.rev, epoch }]
        : [],
    );
  }
  async answer(answer: PairAnswer, pairs?: CoverPair[]) {
    return answerPairs(this.lib, await this.consent(), pairs ?? (await this.pairs()), answer);
  }
  async deleteOnline() {
    return deleteCoversOnline(this.lib, await this.consent(), NEVER);
  }
}

export async function newCoverDevice(accountId: string) {
  const lib = await memoryLibrary();
  await lib.db.batch([writeSyncStateStatement({ ...newSyncState(accountId), state: 'ok' })]);
  return new CoverDevice(lib, accountId);
}

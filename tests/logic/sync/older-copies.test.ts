// Books from earlier online copies (plans/sync/older-copies.md): whole devices, and the real server code.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createBackup } from '../../../src/core/helpers/backup/backup-export';
import { restoreBackup } from '../../../src/core/helpers/backup/backup-import';
import { keepAccount } from '../../../src/logic/account/account-device';
import { confirmJoin, prepareJoin } from '../../../src/logic/sync/joining';
import { canonicalBook, CopyError, packCopy } from '../../../src/logic/sync/online-copy';
import { OlderCopies } from '../../../src/logic/sync/older-copies';
import type { CopyInfo } from '../../../src/logic/sync/sync-api';
import {
  newSyncState,
  readSyncState,
  stopSyncStatement,
  writeSyncStateStatement,
} from '../../../src/logic/sync/sync-state';
import { Repository } from '../../../src/resources/repository';
import { undoableImport, undoImport } from '../../../src/resources/undo-import';
import { parseVersions } from '../../../src/model/other-version';
import { parseGenres } from '../../../src/model/book-genre';
import { Book } from '../../../src/model/book';
import { book, day, isbn, progress, quote, readings, uuid } from '../../core/merge/books';
import { newDevice, type Device } from './device';
import { testSite, type TestSite } from './site';

// Real ones, but for the test about the limits: a library of that size takes too long to make.
const limit = vi.hoisted(() => ({ books: Infinity }));
vi.mock('../../../src/logic/sync/online-copy', async (original) => {
  const real = await original<typeof import('../../../src/logic/sync/online-copy')>();
  return {
    ...real,
    packCopy: vi.fn((...[content, text]: Parameters<typeof packCopy>) => {
      if (content.books.length > limit.books) throw new real.CopyError('too-big');
      return real.packCopy(content, text);
    }),
  };
});

let site: TestSite;
beforeEach(async () => {
  site = await testSite();
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
    removeItem: (key: string) => kept.delete(key),
  });
  keepAccount({ accountId: site.accountId, email: null });
});
afterEach(() => {
  limit.books = Infinity;
  vi.unstubAllGlobals();
});

const device = () => newDevice(site.accountId);
async function opened({ lib }: Device) {
  const { link, account } = (await readSyncState(lib.db))!;
  return new OlderCopies(lib, link, account);
}
async function copiesOf(older: OlderCopies): Promise<CopyInfo[]> {
  const list = await older.list();
  if (list.kind !== 'ok') throw new Error(list.kind);
  return list.copies;
}
async function open(older: OlderCopies, copy: CopyInfo) {
  const answer = await older.open(copy);
  if (answer.kind !== 'ok') throw new Error(answer.kind);
  return answer.missing;
}
const titles = (books: readonly { title: string }[]) => books.map(({ title }) => title);
const allTitles = async (one: Device) => titles(await one.books()).sort();
/** Every book of the oldest copy that is not here. */
async function lost(one: Device) {
  const older = await opened(one);
  const missing = await open(older, (await copiesOf(older)).at(-1)!);
  return { older, books: missing.map(({ book }) => book) };
}
/** With these books, all but the first deleted for good since the first copy. */
async function withLost(one: Device, count = 2) {
  for (let n = 1; n <= count; n++) await one.add(n);
  await one.sync();
  for (let n = 2; n <= count; n++) await one.delete(n);
  await one.sync();
}
const saves = () => site.requests.filter((request) => request.startsWith('PUT')).length;

test('a book comes back with all that it had, as a new one, on the shelves', async () => {
  const a = await device();
  await a.add(1);
  const full = {
    title: 'Dune',
    author: 'Frank Herbert',
    subtitle: 'A novel',
    description: 'Sand',
    favourite: true,
    deleted: true,
    rating: 45,
    pages: 412,
    publisher: 'Chilton',
    publicationYear: 1965,
    isbn: isbn(1),
    olid: 'OL1M',
    tags: 'sand|||||spice',
    myReview: 'Good',
    notes: 'Lent to Bob',
    readings: readings('1-5', '7-'),
    dateAdded: day(3),
    dateModified: day(9),
    series: 'Dune',
    seriesNumber: 1,
    progress: progress('3:50', '5:end'),
    quotes: [quote('Fear is the mind-killer', 8)],
    versions: parseVersions(
      JSON.stringify([{ at: '2026-01-02T10:00:00.000Z', notes: 'Lent to Eve' }]),
    ),
    genres: parseGenres('["g:fantasy","Desert"]'),
  };
  await a.add(2, full);
  const before = (await a.books()).find(({ uuid: id }) => id === uuid(2))!;
  await a.sync();
  await a.delete(2);
  await a.sync();
  const { older, books } = await lost(a);
  expect(books).toHaveLength(1);
  const events: unknown[] = [];
  a.lib.events.subscribe(({ kind }) => events.push(kind));
  const end = await older.add(books);
  expect(end).toMatchObject({ kind: 'added', leftOut: 0 });
  expect(events).toEqual(['books']);
  const now = (await a.books()).find(({ title }) => title === 'Dune')!;
  expect(now.uuid).not.toBe(uuid(2));
  // Where its page is.
  expect(end).toMatchObject({ books: [{ id: now.id, title: 'Dune' }] });
  expect(now.id).not.toBe(before.id);
  expect(now.deleted).toBe(false);
  expect(canonicalBook(now.copyWith({ uuid: uuid(2), deleted: true }))).toBe(canonicalBook(before));
  for (const [name, value] of Object.entries({ ...full, deleted: false }))
    expect(now[name as keyof Book], name).toEqual(value);
});

test('no device deletes it again, also one that has not yet sent that the old one was deleted', async () => {
  const [a, b] = [await device(), await device()];
  await a.add(1);
  await a.add(2);
  await a.sync();
  await b.sync();
  await a.delete(2);
  await a.sync();
  // On its own, and not sent yet.
  await b.delete(2);
  const { older, books } = await lost(a);
  await older.add(books);
  for (const one of [a, b, a, b]) await one.sync();
  for (const one of [a, b]) expect(await allTitles(one)).toEqual(['B1', 'B2']);
  expect(await b.say()).toBe(await a.say());
  const before = saves();
  for (const one of [a, b]) {
    site.requests = [];
    expect(await one.sync()).toMatchObject({ kind: 'done', received: false, sent: false });
    expect(site.requests).toEqual(['GET head']);
  }
  expect(before).toBeGreaterThan(0);
});

test('shows only what is not here: neither on the shelves nor in the trash', async () => {
  const a = await device();
  await a.add(1, { isbn: isbn(1) });
  await a.add(2, { title: 'Trashed' });
  await a.add(3, { title: 'zeta 10' });
  await a.add(4, { title: 'Zeta 9', isbn: isbn(1) });
  await a.add(5, { title: ' b1 ', author: 'FRANK Herbert' });
  await a.sync();
  await a.set(2, 'deleted', 1);
  for (const n of [3, 4, 5]) await a.delete(n);
  const older = await opened(a);
  const [copy] = await copiesOf(older);
  const missing = await open(older, copy!);
  // The same ISBN, or title and author, as one that is here.
  expect(missing.map(({ book: one, isDouble }) => [one.title, isDouble])).toEqual([
    [' b1 ', true],
    ['Zeta 9', true],
    ['zeta 10', false],
  ]);
});

test('lists the copies; the newest only when it says something else than the library here', async () => {
  const [a, b] = [await device(), await device()];
  await a.add(1);
  await a.sync();
  const older = await opened(a);
  expect(await older.list()).toEqual({ kind: 'ok', copies: [], isBehind: false });
  await a.add(2);
  await a.sync();
  expect((await copiesOf(older)).map(({ number }) => number)).toEqual([1]);
  await a.set(1, 'notes', 'typed since');
  expect((await copiesOf(older)).map(({ number }) => number)).toEqual([2, 1]);
  // What another device has added comes by itself, and must not come twice.
  await b.add(3);
  await b.sync();
  expect(await older.list()).toMatchObject({
    copies: [{ number: 2 }, { number: 1 }],
    isBehind: true,
  });
  await a.sync();
  expect(await older.list()).toMatchObject({ isBehind: false });
  // By hand: nothing of it counts as syncing by itself, or saves anything.
  expect(site.requests.filter((request) => request === 'GET copies')).toHaveLength(5);
});

test('the same book is added once, from whichever copy, however often it is pressed', async () => {
  const a = await device();
  await a.add(1);
  await a.add(2);
  await a.sync();
  await a.set(1, 'notes', 'x');
  await a.sync();
  await a.delete(2);
  await a.sync();
  const older = await opened(a);
  const [second, first] = await copiesOf(older);
  const [fromSecond, fromFirst] = [await open(older, second!), await open(older, first!)];
  const ends = await Promise.all([
    older.add(fromSecond.map(({ book: b }) => b)),
    older.add(fromFirst.map(({ book: b }) => b)),
  ]);
  // Whichever comes first.
  const added = ends.map((end) => (end.kind === 'added' ? [end.books.length, end.leftOut] : end));
  expect(added.sort()).toEqual([
    [0, 1],
    [1, 0],
  ]);
  expect(await allTitles(a)).toEqual(['B1', 'B2']);
  expect(await open(older, first!)).toEqual([]);
});

test('a book that has come here meanwhile is left out, and counted', async () => {
  const a = await device();
  await withLost(a, 3);
  const { older, books } = await lost(a);
  await a.add(2);
  expect(await older.add(books)).toMatchObject({ books: [{ title: 'B3' }], leftOut: 1 });
  expect(await allTitles(a)).toEqual(['B1', 'B2', 'B3']);
});

/** Something happens after all was looked at, right before the transaction. */
function justBefore(work: () => Promise<unknown>) {
  vi.mocked(packCopy).mockImplementationOnce(async () => {
    await work();
    return new Uint8Array();
  });
}

test('under the lock it looks again whether the books are here', async () => {
  const a = await device();
  await withLost(a, 3);
  const { older, books } = await lost(a);
  justBefore(() => a.add(2));
  expect(await older.add(books)).toMatchObject({ books: [{ title: 'B3' }], leftOut: 1 });
  expect(await allTitles(a)).toEqual(['B1', 'B2', 'B3']);
});

test.each([
  ['stopped', (a: Device) => a.lib.db.batch([stopSyncStatement])],
  [
    'started anew',
    async (a: Device) =>
      a.lib.db.batch([
        writeSyncStateStatement(newSyncState((await readSyncState(a.lib.db))!.account)),
      ]),
  ],
  [
    'another account',
    async (a: Device) => {
      const state = (await readSyncState(a.lib.db))!;
      await a.lib.db.batch([writeSyncStateStatement({ ...state, account: 'bob' })]);
    },
  ],
  [
    'a restore',
    async (a: Device) => {
      const state = (await readSyncState(a.lib.db))!;
      await a.lib.db.batch([writeSyncStateStatement({ ...state, state: 'after-restore' })]);
    },
  ],
  [
    'joining',
    async (a: Device) => {
      const state = (await readSyncState(a.lib.db))!;
      await a.lib.db.batch([writeSyncStateStatement({ ...state, state: 'joining' })]);
    },
  ],
  [
    'signed out',
    () => {
      keepAccount(null);
      return Promise.resolve();
    },
  ],
])('nothing is written when syncing or the account has changed: %s', async (_, change) => {
  const a = await device();
  await withLost(a);
  const { older, books } = await lost(a);
  const [copy] = await copiesOf(older);
  justBefore(() => change(a));
  expect(await older.add(books)).toEqual({ kind: 'outdated' });
  site.requests = [];
  for (const what of [older.add(books), older.list(), older.open(copy!)])
    expect(await what).toEqual({ kind: 'outdated' });
  expect(site.requests).toEqual([]);
  expect(await allTitles(a)).toEqual(['B1']);
});

test('not while joining waits for the reader: it could give the book its old uuid again', async () => {
  const [a, b] = [await device(), await device()];
  await a.add(1);
  const { bytes } = await createBackup(a.lib);
  await a.add(2, { isbn: isbn(2) });
  await a.sync();
  await b.sync();
  // Not sent yet: it takes B2 away wherever it has the uuid of now.
  await b.delete(2);
  const before = await opened(a);
  await restoreBackup(a.lib, bytes, { skipSafetyCopy: true });
  const restored = await a.sync();
  if (restored.kind !== 'after-restore') throw new Error(restored.kind);
  const asked = await a.sync({ choice: { question: restored.question, take: 'add' } });
  if (asked.kind !== 'joining') throw new Error(asked.kind);
  // Neither on a screen from before nor on a new one.
  const waiting = await opened(a);
  for (const older of [before, waiting]) {
    expect(await older.list()).toEqual({ kind: 'outdated' });
    expect(await older.add([book({ uuid: uuid(2), title: 'B2', isbn: isbn(2) })])).toEqual({
      kind: 'outdated',
    });
  }
  expect(await allTitles(a)).toEqual(['B1']);
  const prepared = await prepareJoin(a.lib, asked);
  const answers = prepared.merge.matches.suggested;
  await confirmJoin(a.lib, prepared, { answers, goals: 'mine' });
  for (const one of [a, b, a]) await one.sync();
  expect(await allTitles(a)).toEqual(['B1']);

  // Settled: now it can come back, and stays.
  const { older, books } = await lost(a);
  expect(await older.add(books)).toMatchObject({ books: [{ title: 'B2' }] });
  for (const one of [a, b, a, b]) await one.sync();
  for (const one of [a, b]) expect(await allTitles(one)).toEqual(['B1', 'B2']);
});

test('what is kept of the copy online is damaged: nothing is written, and it says so', async () => {
  const a = await device();
  await withLost(a, 3);
  const { older, books } = await lost(a);
  const state = (await readSyncState(a.lib.db))!;
  await a.lib.db.batch([writeSyncStateStatement({ ...state, base: new Uint8Array([1, 2, 3]) })]);
  // What is known to be too big is so whatever cannot be read.
  limit.books = 2;
  expect(await older.add(books)).toEqual({ kind: 'too-big' });
  limit.books = Infinity;
  expect(await older.add(books)).toEqual({ kind: 'unknown-size' });
  expect(await allTitles(a)).toEqual(['B1']);
});

/** Broken in the middle, which its length and its end do not tell. */
const broken = (bytes: Uint8Array) => {
  const copy = new Uint8Array(bytes);
  copy.fill(255, 10, copy.length - 8);
  return copy;
};
/** The save that is under way gets broken where it is kept. */
async function breakPending({ lib }: Device) {
  const state = (await readSyncState(lib.db))!;
  const pending = { ...state.pending!, bytes: broken(state.pending!.bytes) };
  await lib.db.batch([writeSyncStateStatement({ ...state, pending })]);
}

test('a save that was not answered is damaged here: no book comes back that another device deletes', async () => {
  const [a, b] = [await device(), await device()];
  await a.add(1);
  await a.add(2, { isbn: isbn(2) });
  await a.sync();
  await b.sync();
  // Deleted on both; neither has told the server.
  await b.delete(2);
  await a.delete(2);
  site.wire = (_path, method) => (method === 'PUT' ? 'lost' : 'ok');
  expect(await a.sync()).toMatchObject({ kind: 'unavailable' });
  await breakPending(a);
  site.wire = () => 'ok';
  const { older, books } = await lost(a);
  expect(titles(books)).toEqual(['B2']);
  expect(await older.add(books)).toEqual({ kind: 'unknown-size' });
  expect(await allTitles(a)).toEqual(['B1']);

  // As the text says: syncing first. It begins with joining, which gives books their old uuids.
  const asked = await a.sync();
  if (asked.kind !== 'joining') throw new Error(asked.kind);
  expect(await older.add(books)).toEqual({ kind: 'outdated' });
  const prepared = await prepareJoin(a.lib, asked);
  await confirmJoin(a.lib, prepared, {
    answers: prepared.merge.matches.suggested,
    goals: 'mine',
  });
  for (const one of [a, b, a]) await one.sync();
  for (const one of [a, b]) expect(await allTitles(one)).toEqual(['B1']);
  const again = await lost(a);
  expect(await again.older.add(again.books)).toMatchObject({ books: [{ title: 'B2' }] });
  for (const one of [a, b, a, b]) await one.sync();
  for (const one of [a, b]) expect(await allTitles(one)).toEqual(['B1', 'B2']);
});

test('a save that is whole does not keep books from coming back; one that breaks meanwhile does', async () => {
  const a = await device();
  await withLost(a, 3);
  const { older, books } = await lost(a);
  await a.add(4);
  site.wire = (_path, method) => (method === 'PUT' ? 'lost' : 'ok');
  await a.sync();
  expect(await older.add([books[0]!])).toMatchObject({ books: [{ title: 'B2' }] });
  // After it was looked at, right before the transaction.
  justBefore(() => breakPending(a));
  expect(await older.add([books[1]!])).toEqual({ kind: 'unknown-size' });
  expect(await allTitles(a)).toEqual(['B1', 'B2', 'B4']);
});

test('something here that cannot be sent at all: nothing is written', async () => {
  const a = await device();
  await withLost(a);
  const { older, books } = await lost(a);
  vi.mocked(packCopy).mockRejectedValueOnce(new CopyError('damaged'));
  expect(await older.add(books)).toEqual({ kind: 'unsendable' });
  expect(await allTitles(a)).toEqual(['B1']);
});

test('opened again after the books were added: they are marked as likely doubles', async () => {
  const a = await device();
  await withLost(a);
  const { older, books } = await lost(a);
  await older.add(books);
  const again = await opened(a);
  expect(await open(again, (await copiesOf(again)).at(-1)!)).toMatchObject([
    { book: { title: 'B2' }, isDouble: true },
  ]);
});

test('a library that keeps changing: it gives up, and nothing is written', async () => {
  const a = await device();
  await withLost(a);
  const { older, books } = await lost(a);
  for (let n = 0; n < 5; n++) justBefore(() => a.set(1, 'notes', String(n)));
  expect(await older.add(books)).toEqual({ kind: 'busy' });
  expect(await allTitles(a)).toEqual(['B1']);
});

test('what could not be synced any more is not written', async () => {
  const a = await device();
  await withLost(a, 4);
  const { older, books } = await lost(a);
  limit.books = 3;
  expect(await older.add(books)).toEqual({ kind: 'too-big' });
  expect(await allTitles(a)).toEqual(['B1']);
  expect(await older.add(books.slice(0, 2))).toMatchObject({ kind: 'added' });
  expect(await allTitles(a)).toEqual(['B1', 'B2', 'B3']);
  // What is deleted takes room too: the marker of B4, and what is not sent yet.
  await a.delete(1);
  await older.add([]);
  await older.add([books[2]!]);
  const [content] = vi.mocked(packCopy).mock.lastCall!;
  expect([...content.gone.keys()].sort()).toEqual([uuid(1), uuid(2), uuid(3), uuid(4)]);
});

test('the answer of the database is lost: written once, and never a second time', async () => {
  const a = await device();
  await withLost(a);
  const { older, books } = await lost(a);
  const { batch, select } = a.lib.db;
  const dying: typeof batch = async (statements) => {
    await batch(statements);
    throw new Error('the worker died');
  };
  a.lib.db.batch = dying;
  // Not even that can be asked: nobody knows.
  a.lib.db.select = (sql, bind) =>
    sql.startsWith('SELECT id, uuid ') ? Promise.reject(new Error('dead')) : select(sql, bind);
  await expect(older.add(books)).rejects.toThrow('dead');
  a.lib.db.select = select;
  expect(await older.add(books)).toMatchObject({ kind: 'added', books: [], leftOut: 1 });
  expect(await allTitles(a)).toEqual(['B1', 'B2']);

  // It can be asked, and it was written.
  a.lib.db.batch = batch;
  await a.delete(1);
  const other = await lost(a);
  a.lib.db.batch = dying;
  expect(titles(other.books)).toEqual(['B1', 'B2']);
  const found = await other.older.add([other.books[0]!]);
  const { id } = (await a.books()).find(({ title }) => title === 'B1')!;
  expect(found).toMatchObject({ books: [{ title: 'B1', id }] });
  a.lib.db.batch = () => Promise.reject(new Error('nothing was written'));
  await expect(other.older.add([other.books[1]!])).rejects.toThrow('nothing was written');
});

test('undoing an import takes away its books only, before and after', async () => {
  const a = await device();
  await withLost(a, 3);
  const { older, books } = await lost(a);
  await older.add([books[0]!]);
  const repository = new Repository(a.lib);
  await repository.importAdditionalBooks([book({ id: null, uuid: null, title: 'Imported' })]);
  await older.add([books[1]!]);
  expect(await allTitles(a)).toEqual(['B1', 'B2', 'B3', 'Imported']);
  const last = (await undoableImport(a.lib.db))!;
  expect(last).toMatchObject({ unchanged: 1, changed: 0 });
  expect(await undoImport(a.lib, last.id)).toEqual({ removed: 1, kept: 0 });
  expect(await allTitles(a)).toEqual(['B1', 'B2', 'B3']);
});

test('works also while the server has no name for this device', async () => {
  const a = await device();
  await withLost(a);
  await a.lib.db.batch([
    writeSyncStateStatement({ ...(await readSyncState(a.lib.db))!, device: null }),
  ]);
  const { older, books } = await lost(a);
  expect(await older.add(books)).toMatchObject({ books: [{ title: 'B2' }] });
});

test('says why it cannot: signed out, somebody else, offline, gone, damaged, newer', async () => {
  const a = await device();
  await withLost(a);
  const older = await opened(a);
  const [copy] = await copiesOf(older);
  const fetchSite = globalThis.fetch;
  const answering = (response: () => Response) => vi.stubGlobal('fetch', () => response());
  const both = async () => [(await older.list()).kind, (await older.open(copy!)).kind];

  answering(() => Response.json({ error: 'signed-out' }, { status: 401 }));
  expect(await both()).toEqual(['signed-out', 'signed-out']);
  answering(() => Response.json({ error: 'another-account' }, { status: 409 }));
  expect(await both()).toEqual(['another-account', 'another-account']);
  vi.stubGlobal('fetch', () => Promise.reject(new TypeError('offline')));
  expect(await both()).toEqual(['unavailable', 'unavailable']);
  vi.stubGlobal('fetch', fetchSite);
  expect(await older.open({ ...copy!, number: 999 })).toEqual({ kind: 'pruned' });

  const copyOf = async (text: string) => {
    const packed = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
    const bytes = await new Response(packed).arrayBuffer();
    answering(
      () =>
        new Response(bytes, {
          headers: {
            'X-Bookshelf-Account': site.accountId,
            'X-Bookshelf-Number': String(copy!.number),
            'X-Bookshelf-Generation': '0',
            'X-Bookshelf-Schema': '9',
          },
        }),
    );
    return (await older.open(copy!)).kind;
  };
  expect(await copyOf('{"format":1')).toBe('damaged');
  expect(await copyOf('{"format":1,"schema":999,"books":[],"goals":[],"gone":[]}')).toBe('newer');
  expect(await allTitles(a)).toEqual(['B1']);
});

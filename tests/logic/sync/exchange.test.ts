// Whole devices, each with its own database, and the real server code between them.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createBackup } from '../../../src/core/helpers/backup/backup-export';
import { restoreBackup } from '../../../src/core/helpers/backup/backup-import';
import { exchange, type Outcome } from '../../../src/logic/sync/exchange';
import { confirmJoin, JoinOutdatedError, prepareJoin } from '../../../src/logic/sync/joining';
import { readHead } from '../../../src/logic/sync/sync-api';
import { readCopy } from '../../../src/logic/sync/online-copy';
import {
  newSyncState,
  readSyncState,
  stopSyncStatement,
  writeSyncStateStatement,
  type SyncMode,
} from '../../../src/logic/sync/sync-state';
import type { Book } from '../../../src/model/book';
import { parseChallenges } from '../../../src/logic/bloc/challenge-bloc/challenge-storage';
import { restoredStatement } from '../../../src/database/sync-row';
import { setCoverStatements } from '../../../src/resources/covers';
import { memoryLibrary } from '../../helpers/library';
import { isbn, uuid } from '../../core/merge/books';
import { MAX_DEVICES } from '../../../server/sync-protocol';
import { forget, newDevice, type Device } from './device';
import { testSite, type TestSite } from './site';

let site: TestSite;
beforeEach(async () => {
  site = await testSite();
});
afterEach(() => vi.unstubAllGlobals());

const device = (state?: SyncMode) => newDevice(site.accountId, state);
const DONE = (received: boolean, sent: boolean) => ({
  kind: 'done',
  received,
  sent,
  revision: expect.any(Number) as number,
});

const joinWith = async (one: Device, asked: Extract<Outcome, { kind: 'joining' }>) => {
  const prepared = await prepareJoin(one.lib, asked);
  return confirmJoin(one.lib, prepared, {
    answers: prepared.merge.matches.suggested,
    goals: 'mine',
  });
};

test('two devices get the same library, and an idle one asks once and sends nothing', async () => {
  const [a, b] = [await device(), await device()];
  await a.add(1, { notes: 'mine' });
  await a.lib.challenges.change(2026, 12, null);
  await b.add(2);
  expect(await a.sync()).toEqual(DONE(false, true));
  expect(await b.sync()).toEqual(DONE(true, true));
  expect(await a.sync()).toEqual(DONE(true, false));
  expect((await a.books()).map((x) => x.title)).toEqual(['B1', 'B2']);
  expect(await b.say()).toBe(await a.say());
  site.requests = [];
  expect(await a.sync()).toEqual(DONE(false, false));
  expect(site.requests).toEqual(['GET head']);
  await a.set(1, 'notes', 'more');
  await a.sync();
  expect(site.requests.slice(1)).toEqual(['GET head', 'PUT copy']);
});

test('an empty library makes no copy', async () => {
  const a = await device();
  expect(await a.sync()).toEqual(DONE(false, false));
  expect(site.requests).toEqual(['POST join', 'GET head']);
});

test('a cover stays with its book, whatever comes from online', async () => {
  const [a, b] = [await device(), await device()];
  await a.add(1);
  await a.sync();
  await b.sync();
  const [{ id }] = (await a.books()) as [Book];
  await a.lib.covers.writeFile('g0', 'x.jpg', new Uint8Array([1]));
  await a.lib.db.batch(setCoverStatements(id!, 'x.jpg'));
  await b.set(1, 'notes', 'from b');
  await b.sync();
  await a.sync();
  expect((await a.books())[0]).toMatchObject({ id, hasCover: true, notes: 'from b' });
  expect((await b.books())[0]).toMatchObject({ hasCover: false });
});

test('what is typed while the network is waited for is kept and sent', async () => {
  const [a, b] = [await device(), await device()];
  await a.add(1);
  await a.sync();
  await b.sync();
  await b.set(1, 'pages', 300);
  await b.sync();
  site.before = async (path) => {
    if (!path.includes('copy?')) return;
    site.before = () => undefined;
    await a.set(1, 'notes', 'typed meanwhile');
  };
  expect(await a.sync()).toEqual(DONE(true, true));
  expect((await a.books())[0]).toMatchObject({ pages: 300, notes: 'typed meanwhile' });
  await b.sync();
  expect(await b.say()).toBe(await a.say());
});

test('a library that never stands still: told, and nothing is lost', async () => {
  const a = await device();
  await a.add(1);
  let n = 0;
  const select = a.lib.db.select.bind(a.lib.db);
  a.lib.db.select = async (sql, bind) => {
    const rows = await select(sql, bind);
    if (sql.includes('content_revision')) await a.set(1, 'notes', `n${++n}`);
    return rows;
  };
  expect(await a.sync()).toEqual({ kind: 'busy' });
  a.lib.db.select = select;
  expect(await a.sync()).toEqual(DONE(false, true));
});

describe('saves whose answer is lost', () => {
  test('taken: the same save again, and it counts once', async () => {
    const [a, b] = [await device(), await device()];
    await a.add(1);
    site.wire = (_path, method) => (method === 'PUT' ? 'unanswered' : 'ok');
    expect(await a.sync()).toEqual({ kind: 'unavailable' });
    expect((await readSyncState(a.lib.db))!.pending).not.toBeNull();
    site.wire = () => 'ok';
    await a.set(1, 'notes', 'later');
    expect(await a.sync()).toEqual(DONE(false, true));
    expect((await readSyncState(a.lib.db))!.number).toBe(2);
    await b.sync();
    expect(await b.say()).toBe(await a.say());
  });

  test('not taken, and another device was faster', async () => {
    const [a, b] = [await device(), await device()];
    await a.add(1);
    await b.add(2);
    site.wire = (_path, method) => (method === 'PUT' ? 'lost' : 'ok');
    await a.sync();
    site.wire = () => 'ok';
    await b.sync();
    expect(await a.sync()).toEqual(DONE(true, true));
    await b.sync();
    expect(await b.say()).toBe(await a.say());
  });
});

test('a device the server has forgotten joins again and loses nothing', async () => {
  const a = await device();
  await a.add(1);
  site.wire = (_path, method) => (method === 'PUT' ? 'unanswered' : 'ok');
  await a.sync();
  site.wire = () => 'ok';
  const state = (await readSyncState(a.lib.db))!;
  await a.lib.db.batch([writeSyncStateStatement({ ...state, device: 'long-forgotten' })]);
  await a.add(2);
  expect(await a.sync()).toEqual(DONE(false, true));
  expect(await a.books()).toHaveLength(2);
  expect((await readSyncState(a.lib.db))!.number).toBe(2);
});

describe('forgotten by the server, and the answer to the last save lost', () => {
  const forgotten = async () => {
    const a = await device();
    await a.add(1, { notes: 'A' });
    await a.sync();
    await a.set(1, 'notes', 'B');
    await a.add(2);
    site.wire = (_path, method) => (method === 'PUT' ? 'unanswered' : 'ok');
    await a.sync();
    site.wire = () => 'ok';
    return a;
  };
  test('what was deleted or changed back since stays so', async () => {
    const a = await forgotten();
    await a.set(1, 'notes', 'A');
    await a.delete(2);
    await forget(a);
    expect(await a.sync()).toEqual(DONE(false, true));
    const books = await a.books();
    expect(books.map((x) => [x.title, x.notes, x.versions.length])).toEqual([['B1', 'A', 0]]);
    expect((await readSyncState(a.lib.db))!.pending).toBeNull();
  });

  test('changed back here, and something else of the book changed elsewhere: nothing is lost', async () => {
    const a = await forgotten();
    const b = await device();
    await b.sync();
    await b.set(1, 'pages', 321);
    await b.sync();
    await a.set(1, 'notes', 'A');
    await forget(a);
    await a.sync();
    const [one] = (await a.books()) as [Book];
    expect(one.pages).toBe(321);
    expect([one.notes, ...one.versions.map((v) => v.values.notes)].sort()).toEqual(['A', 'B']);
    await b.sync();
    expect(await b.say()).toBe(await a.say());
  });

  test('deleted, added again elsewhere and here, each with its own words: both are kept', async () => {
    const [a, b] = [await device(), await device()];
    await a.add(1, { notes: 'A' });
    await a.sync();
    await a.delete(1);
    site.wire = (_path, method) => (method === 'PUT' ? 'unanswered' : 'ok');
    await a.sync();
    site.wire = () => 'ok';
    await b.sync();
    await b.add(1, { notes: 'B' });
    await b.sync();
    await a.add(1, { notes: 'A' });
    await forget(a);
    await a.sync();
    const [one] = (await a.books()) as [Book];
    expect([one.notes, ...one.versions.map((v) => v.values.notes)].sort()).toEqual(['A', 'B']);
  });

  test('added again, and deleted once more elsewhere: in the trash', async () => {
    const [a, b] = [await device(), await device()];
    await a.add(1);
    await a.sync();
    await a.delete(1);
    a.lib.now = () => 1000;
    await a.sync();
    await a.add(1);
    site.wire = (_path, method) => (method === 'PUT' ? 'unanswered' : 'ok');
    await a.sync();
    site.wire = () => 'ok';
    await b.sync();
    await b.delete(1);
    b.lib.now = () => 2000;
    await b.sync();
    await forget(a);
    await a.sync();
    expect((await a.books()).map((x) => x.deleted)).toEqual([true]);
  });

  test('deleted, and added again since: it stays', async () => {
    const a = await device();
    await a.add(1);
    await a.sync();
    await a.delete(1);
    site.wire = (_path, method) => (method === 'PUT' ? 'unanswered' : 'ok');
    await a.sync();
    site.wire = () => 'ok';
    await a.add(1);
    await forget(a);
    await a.sync();
    expect((await a.books()).map((x) => x.deleted)).toEqual([false]);
  });

  test('also when another device has gone on from it', async () => {
    const a = await forgotten();
    const b = await device();
    await b.sync();
    await b.add(3);
    await b.sync();
    await a.delete(2);
    await forget(a);
    await a.sync();
    expect((await a.books()).map((x) => x.title)).toEqual(['B1', 'B3']);
    await b.sync();
    expect(await b.say()).toBe(await a.say());
  });
});

test('retired too early: it joins again, and neither books nor its open save are lost', async () => {
  const DAY = 86_400_000;
  const HOUR = DAY / 24;
  const ask = async (method: string, path: string, id = 'none-yet') => {
    const headers = { 'X-Bookshelf-Account': site.accountId, 'X-Bookshelf-Device': id };
    const answer = await fetch(`/api/sync/${path}`, { method, headers });
    return (await answer.json()) as { device: string; known: boolean };
  };
  const start = site.now;
  const b = await device();
  await b.add(1);
  await b.sync();
  const others: string[] = [];
  for (let i = 0; others.length < MAX_DEVICES - 2; i++) {
    site.now = start + Math.floor(i / 8) * DAY + HOUR;
    others.push((await ask('POST', 'join')).device);
  }
  // Seen at one o'clock, which is all that is written down of it on this day.
  site.now = start + 5 * DAY + HOUR;
  const a = await device();
  await a.sync();
  site.now += 18 * HOUR;
  await b.sync();
  for (const other of others) expect((await ask('GET', 'head', other)).known).toBe(true);
  site.now += HOUR;
  await a.add(2);
  await a.set(1, 'notes', 'typed');
  site.wire = (_path, method) => (method === 'PUT' ? 'lost' : 'ok');
  await a.sync();
  site.wire = () => 'ok';
  const before = (await readSyncState(a.lib.db))!;
  expect(before.pending).not.toBeNull();

  // One too many: the one that goes was here an hour ago.
  site.now += HOUR;
  await ask('POST', 'join');
  expect((await ask('GET', 'head', before.device!)).known).toBe(false);
  expect(await a.sync()).toEqual(DONE(false, true));
  const after = (await readSyncState(a.lib.db))!;
  expect(after.device).not.toBe(before.device);
  expect(after.pending).toBeNull();
  await b.sync();
  expect((await b.books()).map((x) => [x.title, x.notes])).toEqual([
    ['B1', 'typed'],
    ['B2', null],
  ]);
  expect(await b.say()).toBe(await a.say());
});

test('stopped in the middle: nothing is written any more', async () => {
  const [a, b] = [await device(), await device()];
  await a.add(1);
  await a.sync();
  await b.sync();
  await a.delete(1);
  await a.sync();
  const stop = new AbortController();
  const select = b.lib.db.select.bind(b.lib.db);
  b.lib.db.select = (sql, bind) => {
    if (sql === 'SELECT * FROM booksTable ORDER BY id') stop.abort();
    return select(sql, bind);
  };
  expect(await b.sync({ signal: stop.signal })).toEqual({ kind: 'unavailable' });
  b.lib.db.select = select;
  expect(await b.books()).toHaveLength(1);
});

test('syncing stopped and started again: the exchange from before writes nothing', async () => {
  const [a, other] = [await device(), await device()];
  await a.add(1);
  await a.sync();
  const before = (await readSyncState(a.lib.db))!;
  await other.sync();
  await other.add(2);
  await other.sync();
  site.before = async (path) => {
    if (!path.includes('copy?')) return;
    site.before = () => undefined;
    // The same account and the same `rev` as the exchange has read.
    const again = { ...newSyncState(site.accountId), rev: before.rev - 1 };
    await a.lib.db.batch([
      stopSyncStatement,
      writeSyncStateStatement({ ...again, state: 'after-restore' }),
    ]);
  };
  await a.sync();
  expect(await a.books()).toHaveLength(1);
  expect(await readSyncState(a.lib.db)).toMatchObject({ number: 0, state: 'after-restore' });
});

describe('a restore while something is being sent', () => {
  const restoreMeanwhile = (a: Device) => {
    site.before = async (_path, method) => {
      if (method !== 'PUT') return;
      site.before = () => undefined;
      await a.lib.db.batch([{ sql: 'DELETE FROM booksTable' }, restoredStatement]);
    };
  };

  test('an ordinary save: settled, and the reader is asked', async () => {
    const a = await device();
    await a.add(1);
    restoreMeanwhile(a);
    expect(await a.sync()).toMatchObject({ kind: 'after-restore' });
    expect(await readSyncState(a.lib.db)).toMatchObject({ number: 1, pending: null });
  });

  test.each([false, true])('a replacement; restored once more: %s', async (again) => {
    const a = await device();
    await a.add(1);
    await a.sync();
    const state = (await readSyncState(a.lib.db))!;
    const pending = {
      op: crypto.randomUUID(),
      seq: state.seq + 1,
      kind: 'replace' as const,
      number: state.number,
      generation: state.generation,
      schema: 9,
      bytes: state.base!,
    };
    await a.lib.db.batch([
      writeSyncStateStatement({ ...state, state: 'replacing', seq: pending.seq, pending }),
    ]);
    if (again) restoreMeanwhile(a);
    expect(await a.sync()).toMatchObject(again ? { kind: 'after-restore' } : DONE(false, true));
    expect(await readSyncState(a.lib.db)).toMatchObject({ generation: 1, pending: null });
  });
});

test('deleted, synced, and the deletion undone: back on the shelves of every device', async () => {
  const [a, b] = [await device(), await device()];
  await a.add(1);
  await a.sync();
  await b.sync();
  await a.delete(1);
  await a.sync();
  await b.sync();
  await a.add(1);
  await a.sync();
  await b.sync();
  for (const one of [a, b]) expect((await one.books()).map((x) => x.deleted)).toEqual([false]);
});

test('many books would leave: asked first, then with a safety copy', async () => {
  const [a, b] = [await device(), await device()];
  for (let n = 1; n <= 24; n++) await a.add(n);
  await a.sync();
  await b.sync();
  for (let n = 1; n <= 7; n++) await a.delete(n);
  await a.sync();
  const asked = await b.sync();
  if (asked.kind !== 'ask-leaving') throw new Error(asked.kind);
  expect(asked.books).toHaveLength(7);
  expect(asked.books[0]).toEqual({ uuid: uuid(1), title: 'B1', gone: true });
  expect(await b.books()).toHaveLength(24);
  // As many, but not the same ones: nobody has agreed to that.
  await a.add(1);
  await a.delete(8);
  await a.sync();
  const mayLeave = asked.books;
  const others = await b.sync({ mayLeave });
  if (others.kind !== 'ask-leaving') throw new Error(others.kind);
  expect(others.books.map((x) => x.uuid)).toContain(uuid(8));
  expect(await b.sync({ mayLeave: others.books })).toEqual(DONE(true, false));
  expect(await b.books()).toHaveLength(17);
  expect(b.lib.safetyCopies.files.size).toBe(1);
});

test('a goal changed on both sides: asked', async () => {
  const [a, b] = [await device(), await device()];
  await a.lib.challenges.change(2026, 5, null);
  await a.sync();
  await b.sync();
  await a.lib.challenges.change(2026, 6, null);
  await b.lib.challenges.change(2026, 7, null);
  await a.sync();
  const asked = await b.sync();
  if (asked.kind !== 'ask-goals') throw new Error(asked.kind);
  expect(asked.questions.map((q) => q.year)).toEqual([2026]);
  const goals = { prefer: 'mine', questions: asked.questions } as const;
  // Another one comes up before the answer: it has not been asked about.
  await a.lib.challenges.change(2027, 1, null);
  await b.lib.challenges.change(2027, 2, null);
  await a.sync();
  expect(await b.sync({ goals })).toMatchObject({ kind: 'ask-goals' });
  expect(await b.syncAndAnswer('mine')).toEqual(DONE(false, true));
  await a.sync();
  expect((await a.lib.challenges.list())[0]).toMatchObject({ books: 7 });
});

test('after a restore nothing is merged; what was sent before is still settled', async () => {
  const a = await device();
  await a.add(1);
  const { bytes } = await createBackup(a.lib);
  site.wire = (_path, method) => (method === 'PUT' ? 'unanswered' : 'ok');
  await a.sync();
  site.wire = () => 'ok';
  await a.set(1, 'notes', 'newer than the backup');
  await restoreBackup(a.lib, bytes, { skipSafetyCopy: true });
  expect(await a.sync()).toMatchObject({ kind: 'after-restore' });
  expect(await readSyncState(a.lib.db)).toMatchObject({
    state: 'after-restore',
    pending: null,
    number: 1,
  });
  expect(await a.sync()).toMatchObject({ kind: 'after-restore' });
});

describe('joining when both have books', () => {
  const both = async () => {
    const [a, b] = [await device('joining'), await device('joining')];
    await a.add(1, { isbn: isbn(1), notes: 'from a' });
    await a.add(2, { title: 'Only a' });
    await a.sync();
    // The same book, added there by hand: another uuid.
    await b.add(11, { isbn: isbn(1), pages: 300 });
    await b.add(12, { title: 'Only b' });
    const asked = await b.sync();
    if (asked.kind !== 'joining') throw new Error(asked.kind);
    return { a, b, asked };
  };
  test('nothing happens before the reader agrees', async () => {
    const { a, b } = await both();
    expect(await b.books()).toHaveLength(2);
    expect(await a.sync()).toEqual(DONE(false, false));
  });

  test('the same book is one, by the name it has online', async () => {
    const { a, b, asked } = await both();
    expect(await joinWith(b, asked)).toMatchObject({ added: 1, changed: 1 });
    expect(await b.sync()).toEqual(DONE(false, true));
    expect(await a.sync()).toEqual(DONE(true, false));
    expect(await a.say()).toBe(await b.say());
    const books = await a.books();
    expect(books.map((x) => x.uuid)).toEqual([uuid(1), uuid(2), uuid(12)]);
    expect(books[0]).toMatchObject({ notes: 'from a', pages: 300 });
    expect(b.lib.safetyCopies.files.size).toBe(1);
  });

  test('another device saves while the reader looks at the preview', async () => {
    const { a, b, asked } = await both();
    await a.delete(2);
    await a.set(1, 'notes', 'later');
    await a.sync();
    await joinWith(b, asked);
    await b.sync();
    await a.sync();
    expect(await a.say()).toBe(await b.say());
    expect((await a.books()).map((x) => [x.uuid, x.notes])).toEqual([
      [uuid(1), 'later'],
      [uuid(12), null],
    ]);
  });

  test('in the trash here, on the shelves there: on the shelves', async () => {
    const { a, b } = await both();
    await b.set(11, 'deleted', 1);
    const asked = await b.sync();
    if (asked.kind !== 'joining') throw new Error(asked.kind);
    await joinWith(b, asked);
    await b.sync();
    await a.sync();
    expect((await a.books())[0]).toMatchObject({ deleted: false });
  });

  test('an old answer writes nothing: a change here, or syncing stopped', async () => {
    const { b, asked } = await both();
    const prepared = await prepareJoin(b.lib, asked);
    const choices = { answers: prepared.merge.matches.suggested, goals: 'mine' } as const;
    const before = await b.say();
    await b.lib.db.batch([stopSyncStatement]);
    await expect(confirmJoin(b.lib, prepared, choices)).rejects.toThrow(JoinOutdatedError);
    expect(await b.say()).toBe(before);
    // Started anew, perhaps with another account, and by chance as far as before.
    await b.lib.db.batch([
      writeSyncStateStatement({ ...newSyncState(site.accountId), rev: asked.rev - 1 }),
    ]);
    await expect(confirmJoin(b.lib, prepared, choices)).rejects.toThrow(JoinOutdatedError);
    expect(await b.say()).toBe(before);
    await b.set(12, 'notes', 'x');
    await expect(confirmJoin(b.lib, prepared, choices)).rejects.toThrow('changed');
  });

  test('the same library on both, and the answer of the database lost: the safety copy stays', async () => {
    const [a, b] = [await device('joining'), await device('joining')];
    for (const one of [a, b]) await one.add(1);
    await a.sync();
    const asked = await b.sync();
    if (asked.kind !== 'joining') throw new Error(asked.kind);
    const batch = b.lib.db.batch.bind(b.lib.db);
    b.lib.db.batch = async (statements) => {
      b.lib.db.batch = batch;
      await batch(statements);
      throw new Error('worker died');
    };
    expect(await joinWith(b, asked)).toMatchObject({ added: 0, changed: 0 });
    expect(b.lib.safetyCopies.files.size).toBe(1);
    expect(await readSyncState(b.lib.db)).toMatchObject({ state: 'ok', number: 1 });
  });

  test('deleted for good online: in the trash here, and nowhere back on the shelves', async () => {
    const [a, b] = [await device('joining'), await device('joining')];
    await a.add(1);
    await a.add(2);
    await a.sync();
    await a.delete(1);
    await a.sync();
    await b.add(1);
    await b.add(3);
    const asked = await b.sync();
    if (asked.kind !== 'joining') throw new Error(asked.kind);
    expect((await prepareJoin(b.lib, asked)).deletedOnline.map((x) => x.title)).toEqual(['B1']);
    await joinWith(b, asked);
    await b.sync();
    await a.sync();
    for (const one of [a, b])
      expect((await one.books()).map((x) => [x.title, x.deleted])).toEqual([
        ['B1', true],
        ['B2', false],
        ['B3', false],
      ]);
  });

  test('restored before anything is online: asked too, and goes there when it is agreed', async () => {
    const a = await device();
    await a.add(1);
    await a.lib.db.batch([restoredStatement]);
    const asked = await a.sync();
    if (asked.kind !== 'after-restore') throw new Error(asked.kind);
    const { question } = asked;
    expect(question.number).toBe(0);
    // There is nothing to take, and nothing to replace.
    for (const take of ['online', 'mine'] as const)
      expect(await a.sync({ choice: { question, take } })).toEqual(asked);
    expect(await a.books()).toHaveLength(1);
    expect(site.requests).not.toContain('PUT copy');
    expect(await a.sync({ choice: { question, take: 'add' } })).toEqual(DONE(false, true));
    expect(await readSyncState(a.lib.db)).toMatchObject({ state: 'ok', number: 1 });
  });

  test('typed in the moment of the answer after a restore: asked again', async () => {
    const a = await device();
    await a.add(2);
    await a.sync();
    await a.lib.db.batch([restoredStatement]);
    const asked = await a.sync();
    if (asked.kind !== 'after-restore') throw new Error(asked.kind);
    const select = a.lib.db.select.bind(a.lib.db);
    a.lib.db.select = async (sql, bind) => {
      const rows = await select(sql, bind);
      if (sql.includes('content_revision')) {
        a.lib.db.select = select;
        await a.add(1);
      }
      return rows;
    };
    expect(await a.sync({ choice: { question: asked.question, take: 'add' } })).toMatchObject({
      kind: 'after-restore',
    });
  });

  test('after a restore: both together', async () => {
    const a = await device();
    await a.add(1);
    const { bytes } = await createBackup(a.lib);
    await a.set(1, 'notes', 'newer');
    await a.add(2);
    await a.sync();
    await restoreBackup(a.lib, bytes, { skipSafetyCopy: true });
    const restored = await a.sync();
    if (restored.kind !== 'after-restore') throw new Error(restored.kind);
    const asked = await a.sync({ choice: { question: restored.question, take: 'add' } });
    if (asked.kind !== 'joining') throw new Error(asked.kind);
    await joinWith(a, asked);
    expect(await a.sync()).toEqual(DONE(false, false));
    expect((await a.books()).map((x) => x.notes)).toEqual(['newer', null]);
  });
});

describe('which library it shall be', () => {
  /** `a` restores an old backup with B1 and B9; online are B1, changed, and B2. */
  const restored = async () => {
    const [a, b] = [await device(), await device()];
    await a.add(1);
    await a.add(9);
    const { bytes } = await createBackup(a.lib);
    await a.set(1, 'notes', 'newer');
    await a.delete(9);
    await a.add(2);
    await a.sync();
    await b.sync();
    await restoreBackup(a.lib, bytes, { skipSafetyCopy: true });
    const asked = await a.sync();
    if (asked.kind !== 'after-restore') throw new Error(asked.kind);
    return { a, b, question: asked.question };
  };
  const titles = async (one: Device) => (await one.books()).map((x) => x.title);

  test('after a restore: the one online', async () => {
    const { a, b, question } = await restored();
    expect(await a.sync({ choice: { question, take: 'online' } })).toEqual(DONE(true, false));
    expect(await titles(a)).toEqual(['B1', 'B2']);
    expect(a.lib.safetyCopies.files.size).toBe(1);
    expect(await b.sync()).toEqual(DONE(false, false));
    expect(await b.say()).toBe(await a.say());
  });

  test('after a restore: this one everywhere; who has nothing unsent just gets it', async () => {
    const { a, b, question } = await restored();
    expect(await a.sync({ choice: { question, take: 'mine' } })).toEqual(DONE(false, true));
    expect(await titles(a)).toEqual(['B1', 'B9']);
    expect(await b.sync()).toEqual(DONE(true, false));
    expect(b.lib.safetyCopies.files.size).toBe(1);
    expect(await b.say()).toBe(await a.say());
    expect(await a.sync()).toEqual(DONE(false, false));
  });

  test('an answer does not count for the next restore, nor when another save was faster', async () => {
    const { a, b, question } = await restored();
    await a.lib.db.batch([restoredStatement]);
    const again = await a.sync({ choice: { question, take: 'mine' } });
    if (again.kind !== 'after-restore') throw new Error(again.kind);
    await b.add(3);
    site.before = async (_path, method) => {
      if (method !== 'PUT') return;
      site.before = () => undefined;
      await b.sync();
    };
    expect(await a.sync({ choice: { question: again.question, take: 'mine' } })).toMatchObject({
      kind: 'after-restore',
    });
    expect(await titles(b)).toEqual(['B1', 'B2', 'B3']);
    expect(await b.sync()).toEqual(DONE(false, false));
  });

  test('an answer does not replace what another device has saved since the question', async () => {
    const { a, b, question } = await restored();
    await b.add(3);
    expect(await b.sync()).toEqual(DONE(false, true));
    expect(await a.sync({ choice: { question, take: 'mine' } })).toMatchObject({
      kind: 'after-restore',
    });
    expect(await b.sync()).toEqual(DONE(false, false));
    expect(await titles(b)).toEqual(['B1', 'B2', 'B3']);
  });

  test('replaced elsewhere, nothing unsent, but a safety copy that would be lost: asked', async () => {
    const { a, b, question } = await restored();
    await b.lib.safetyCopies.write('last-before-restore.backup', new Uint8Array([1]));
    await a.sync({ choice: { question, take: 'mine' } });
    const asked = await b.sync();
    if (asked.kind !== 'ask-generation') throw new Error(asked.kind);
    expect(asked.unsent).toBe(false);
    expect([...b.lib.safetyCopies.files.keys()]).toEqual(['last-before-restore.backup']);
    expect(await b.sync({ choice: { question: asked.question, take: 'online' } })).toEqual(
      DONE(true, false),
    );
    expect(await b.say()).toBe(await a.say());
  });

  const unsent = async () => {
    const { a, b, question } = await restored();
    await b.set(1, 'publisher', 'typed on b');
    await b.set(2, 'notes', 'changed on b');
    await b.add(3);
    await a.sync({ choice: { question, take: 'mine' } });
    const asked = await b.sync();
    if (asked.kind !== 'ask-generation') throw new Error(asked.kind);
    return { a, b, question: asked.question };
  };

  test('an answer does not count for what was typed since, nor for the next replacement', async () => {
    const { a, b, question } = await unsent();
    await b.add(4);
    const second = await b.sync({ choice: { question, take: 'online' } });
    if (second.kind !== 'ask-generation') throw new Error(second.kind);
    expect(await titles(b)).toContain('B4');
    await a.lib.db.batch([restoredStatement]);
    const restoredAgain = await a.sync();
    if (restoredAgain.kind !== 'after-restore') throw new Error(restoredAgain.kind);
    await a.sync({ choice: { question: restoredAgain.question, take: 'mine' } });
    const third = await b.sync({ choice: { question: second.question, take: 'online' } });
    if (third.kind !== 'ask-generation') throw new Error(third.kind);
    expect(await b.sync({ choice: { question: third.question, take: 'online' } })).toEqual(
      DONE(true, false),
    );
  });

  test('a replacement keeps what was deleted for good, also what this device had not heard of', async () => {
    const [a, b, c] = [await device(), await device(), await device()];
    await a.add(1);
    await a.add(2);
    await a.sync();
    await b.sync();
    await c.sync();
    await a.delete(2);
    await a.sync();
    await b.lib.db.batch([
      { sql: 'DELETE FROM booksTable WHERE uuid = ?', bind: [uuid(2)] },
      restoredStatement,
    ]);
    const asked = await b.sync();
    if (asked.kind !== 'after-restore') throw new Error(asked.kind);
    await b.sync({ choice: { question: asked.question, take: 'mine' } });
    const base = (await readSyncState(b.lib.db))!.base!;
    expect([...(await readCopy(base)).gone.keys()]).toEqual([uuid(2)]);
    await c.sync();
    expect(await titles(c)).toEqual(['B1']);
  });

  test('restored again while the replacement is sent: asked, not done', async () => {
    const { a, question } = await restored();
    site.before = async (_path, method) => {
      if (method !== 'PUT') return;
      site.before = () => undefined;
      await a.lib.db.batch([restoredStatement]);
    };
    expect(await a.sync({ choice: { question, take: 'mine' } })).toMatchObject({
      kind: 'after-restore',
    });
  });

  test('restored elsewhere: unsent changes dropped', async () => {
    const { a, b, question } = await unsent();
    expect(await b.sync({ choice: { question, take: 'online' } })).toEqual(DONE(true, false));
    expect(await b.say()).toBe(await a.say());
    expect(b.lib.safetyCopies.files.size).toBe(1);
  });

  test('restored elsewhere: unsent changes added', async () => {
    const { a, b, question } = await unsent();
    expect(await b.sync({ choice: { question, take: 'add' } })).toEqual(DONE(true, true));
    const books = await b.books();
    expect(books.map((x) => [x.title, x.deleted])).toEqual([
      ['B1', false],
      ['B2', true], // changed here, not in the new library
      ['B3', false],
      ['B9', false],
    ]);
    // Only what was changed here since: the older notes of the restored library stay.
    expect(books[0]).toMatchObject({ publisher: 'typed on b', notes: null });
    await a.sync();
    expect(await a.say()).toBe(await b.say());
  });

  test('added, but what was deleted or taken out here is not', async () => {
    const [a, b] = [await device(), await device()];
    await a.add(1, { tags: 'x|||||y' });
    await a.add(2);
    const { bytes } = await createBackup(a.lib);
    await a.sync();
    await b.sync();
    await b.delete(2);
    await b.set(1, 'tags', 'y|||||z');
    await restoreBackup(a.lib, bytes, { skipSafetyCopy: true });
    const first = await a.sync();
    if (first.kind !== 'after-restore') throw new Error(first.kind);
    await a.sync({ choice: { question: first.question, take: 'mine' } });
    const asked = await b.sync();
    if (asked.kind !== 'ask-generation') throw new Error(asked.kind);
    await b.sync({ choice: { question: asked.question, take: 'add' } });
    const books = await b.books();
    expect(books.map((x) => x.title)).toEqual(['B1', 'B2']);
    expect([...books[0]!.tagList].sort()).toEqual(['x', 'y', 'z']);
  });
});

describe('a copy that cannot be read', () => {
  const broken = new Uint8Array([1, 2, 3]);
  const breakOnline = () => {
    const real = globalThis.fetch;
    vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
      const response = await real(path, init);
      const isCopy = path.includes('copy?') && (init.method ?? 'GET') === 'GET';
      return isCopy ? new Response(broken, response) : response;
    });
    return () => vi.stubGlobal('fetch', real);
  };

  test.each(['ok', 'joining'] as const)(
    'online: the library here takes its place (%s)',
    async (state) => {
      const [a, b] = [await device(), await device(state)];
      await a.add(1);
      await a.sync();
      await b.add(2);
      breakOnline();
      const asked = await b.sync();
      if (asked.kind !== 'damaged' || !asked.question) throw new Error(asked.kind);
      expect(await b.books()).toHaveLength(1);
      const { question } = asked;
      expect(await b.sync({ choice: { question, take: 'online' } })).toMatchObject({
        kind: 'damaged',
      });
      expect(await b.sync({ choice: { question, take: 'mine' } })).toEqual(DONE(false, true));
      expect(await readSyncState(b.lib.db)).toMatchObject({ state: 'ok', generation: 1 });
    },
  );

  test('after a restore, "both together": what was deleted for good stays so', async () => {
    const [a, b] = [await device(), await device()];
    await a.add(1);
    await a.add(2);
    await a.sync();
    await a.delete(1);
    await a.sync();
    await b.sync();
    const { bytes } = await createBackup(a.lib);
    await b.add(3);
    await b.sync();
    await restoreBackup(a.lib, bytes, { skipSafetyCopy: true });
    const first = await a.sync();
    if (first.kind !== 'after-restore') throw new Error(first.kind);
    breakOnline();
    const second = await a.sync({ choice: { question: first.question, take: 'add' } });
    if (second.kind !== 'damaged' || !second.question) throw new Error(second.kind);
    expect(await a.sync({ choice: { question: second.question, take: 'mine' } })).toEqual(
      DONE(false, true),
    );
    const base = (await readSyncState(a.lib.db))!.base!;
    expect([...(await readCopy(base)).gone.keys()]).toEqual([uuid(1)]);
  });

  test('the replacement did not get there: the same question again, not one about a restore', async () => {
    const [a, b] = [await device(), await device()];
    await a.add(1);
    await a.sync();
    await b.add(2);
    breakOnline();
    const asked = await b.sync();
    if (asked.kind !== 'damaged' || !asked.question) throw new Error(asked.kind);
    site.before = (_path, method) => {
      if (method === 'PUT') throw new Error('offline');
    };
    await b.sync({ choice: { question: asked.question, take: 'mine' } });
    site.before = () => undefined;
    const state = (await readSyncState(b.lib.db))!;
    expect(state).toMatchObject({ state: 'replacing', pending: { from: 'ok' } });
    const bytes = state.pending!.bytes.slice();
    bytes[20]! ^= 255;
    await b.lib.db.batch([
      writeSyncStateStatement({ ...state, pending: { ...state.pending!, bytes } }),
    ]);
    expect(await b.sync()).toMatchObject({ kind: 'damaged', question: { number: 1 } });
  });

  test.each(['forgotten', 'damaged'])(
    'a replacement that arrived, its answer lost, and a change back since (%s): asked',
    async (what) => {
      const [a, b] = [await device(), await device()];
      await a.add(1);
      await a.lib.challenges.change(2026, 12, null);
      await a.sync();
      await b.sync();
      await b.add(2);
      await b.sync();
      await a.lib.challenges.change(2026, 20, null);
      const mend = breakOnline();
      const asked = await a.sync();
      if (asked.kind !== 'damaged' || !asked.question) throw new Error(asked.kind);
      site.wire = (_path, method) => (method === 'PUT' ? 'unanswered' : 'ok');
      await a.sync({ choice: { question: asked.question, take: 'mine' } });
      site.wire = () => 'ok';
      mend();
      await a.lib.challenges.change(2026, 12, null);
      if (what === 'forgotten') await forget(a);
      else {
        const state = (await readSyncState(a.lib.db))!;
        const bytes = state.pending!.bytes.slice();
        bytes[20]! ^= 255;
        await a.lib.db.batch([
          writeSyncStateStatement({ ...state, pending: { ...state.pending!, bytes } }),
        ]);
      }
      const before = await a.say();
      expect(await a.sync()).toMatchObject({ kind: 'joining' });
      expect(await a.say()).toBe(before);
    },
  );

  test('a preview that was left, and then a damaged copy: deleted for good stays so', async () => {
    const [a, b] = [await device(), await device('joining')];
    await a.add(1);
    await a.add(2);
    await a.sync();
    await a.delete(1);
    await a.sync();
    await b.add(3);
    const preview = await b.sync();
    if (preview.kind !== 'joining') throw new Error(preview.kind);
    expect((await readSyncState(b.lib.db))!.rev).toBe(preview.rev);
    await a.add(4);
    await a.sync();
    breakOnline();
    const asked = await b.sync();
    if (asked.kind !== 'damaged' || !asked.question) throw new Error(asked.kind);
    await b.sync({ choice: { question: asked.question, take: 'mine' } });
    const base = (await readSyncState(b.lib.db))!.base!;
    expect([...(await readCopy(base)).gone.keys()]).toEqual([uuid(1)]);
  });

  test('after "both together" the copy online gets lost: deleted for good stays so', async () => {
    const [a, b] = [await device(), await device()];
    await a.add(1);
    await a.add(2);
    await a.sync();
    await a.delete(1);
    await a.sync();
    const { bytes } = await createBackup(a.lib);
    await restoreBackup(a.lib, bytes, { skipSafetyCopy: true });
    const first = await a.sync();
    if (first.kind !== 'after-restore') throw new Error(first.kind);
    const { question } = first;
    expect(await a.sync({ choice: { question, take: 'add' } })).toMatchObject({ kind: 'joining' });
    await b.sync();
    await b.add(3);
    await b.sync();
    breakOnline();
    const second = await a.sync();
    if (second.kind !== 'damaged' || !second.question) throw new Error(second.kind);
    await a.sync({ choice: { question: second.question, take: 'mine' } });
    const base = (await readSyncState(a.lib.db))!.base!;
    expect([...(await readCopy(base)).gone.keys()]).toEqual([uuid(1)]);
  });

  test('only what this device kept: compared anew, nothing online is replaced', async () => {
    const [a, b] = [await device(), await device()];
    await a.add(1);
    await a.sync();
    await b.sync();
    const state = (await readSyncState(b.lib.db))!;
    await b.lib.db.batch([writeSyncStateStatement({ ...state, base: broken })]);
    await b.add(2);
    expect(await b.sync()).toMatchObject({ kind: 'joining', online: { number: 1 } });
    expect(await a.sync()).toEqual(DONE(false, false));
  });
});

describe('what this device keeps is damaged', () => {
  const raw = (one: Device, sql: string, ...bind: (string | Uint8Array)[]) =>
    one.lib.db.batch([{ sql, bind }]);
  /** B1 is online; B2 was typed since, and its save never arrived. */
  const unsent = async () => {
    const a = await device();
    await a.add(1);
    await a.sync();
    await a.add(2);
    site.before = (_path, method) => {
      if (method === 'PUT') throw new Error('offline');
    };
    expect(await a.sync()).toEqual({ kind: 'unavailable' });
    site.before = () => undefined;
    expect((await readSyncState(a.lib.db))!.pending).not.toBeNull();
    return a;
  };

  test.each([
    ['its bytes', "UPDATE web_sync SET pending_bytes = x'010203'"],
    ['its text', "UPDATE web_sync SET pending = '{'"],
    ['its bytes gone', 'UPDATE web_sync SET pending_bytes = NULL'],
    ['too large', 'UPDATE web_sync SET pending_bytes = zeroblob(5242881)'],
    ['its schema', "UPDATE web_sync SET pending = json_set(pending, '$.schema', 90)"],
    ['its name', "UPDATE web_sync SET pending = json_set(pending, '$.op', '!')"],
  ])('a save from before (%s): it is not sent', async (_what, sql) => {
    const a = await unsent();
    await raw(a, sql);
    site.requests = [];
    expect(await a.sync()).toMatchObject({ kind: 'joining', online: { number: 1 } });
    expect(site.requests).not.toContain('PUT copy');
    const fresh = await device();
    expect(await fresh.sync()).toEqual(DONE(true, false));
  });

  test('the number a save builds on: nothing of another device is overwritten', async () => {
    const a = await unsent();
    const b = await device();
    await b.sync();
    await b.set(1, 'notes', 'from b');
    await b.sync();
    await raw(a, "UPDATE web_sync SET pending = json_set(pending, '$.number', 2), number = 2");
    expect(await a.sync()).toMatchObject({ kind: 'joining', online: { number: 2 } });
    expect(await b.sync()).toEqual(DONE(false, false));
    expect((await b.books())[0]).toMatchObject({ notes: 'from b' });
  });

  test('a save from before a restore: not sent, and the reader is still asked', async () => {
    const a = await unsent();
    await raw(a, "UPDATE web_sync SET pending_bytes = x'010203'");
    await a.lib.db.batch([restoredStatement]);
    expect(await a.sync()).toMatchObject({ kind: 'after-restore' });
    expect(await (await device()).sync()).toEqual(DONE(true, false));
  });

  /** Still the checksum at its end: the row is believed, the copy cannot be read. */
  const breakBase = async (one: Device) => {
    const state = (await readSyncState(one.lib.db))!;
    const base = state.base!.slice();
    base.fill(255, 12, -8);
    await one.lib.db.batch([writeSyncStateStatement({ ...state, base })]);
    expect((await readSyncState(one.lib.db))!.base).toEqual(base);
    await expect(readCopy(base)).rejects.toThrow();
  };
  const breakRow = (one: Device) => raw(one, "UPDATE web_sync SET seal = 'x'");
  const titles = async (one: Device) => (await one.books()).map((x) => x.title);

  test.each([
    ['nothing but what was deleted', breakBase, true],
    ['a book', breakBase, false],
    ['nothing but what was deleted, and the row is broken', breakRow, true],
  ])(
    'after a restore, the library online shall count, which has %s: nothing is sent',
    async (_what, damage, isEmptied) => {
      const [a, b] = [await device(), await device()];
      await a.add(1);
      const { bytes } = await createBackup(a.lib);
      await a.sync();
      await b.sync();
      if (isEmptied) await b.delete(1);
      else await b.set(1, 'notes', 'from b');
      await b.sync();
      // Of the newest copy, which it would not fetch again.
      await a.sync();
      await a.add(2);
      await restoreBackup(a.lib, bytes, { skipSafetyCopy: true });
      await damage(a);
      site.requests = [];
      const asked = await a.sync();
      if (asked.kind !== 'after-restore') throw new Error(asked.kind);
      const { question } = asked;
      expect(await a.sync({ choice: { question, take: 'online' } })).toEqual(DONE(true, false));
      expect(site.requests).not.toContain('PUT copy');
      expect(await a.say()).toBe(await b.say());
      expect(a.lib.safetyCopies.files.size).toBe(1);
      expect(await a.sync()).toEqual(DONE(false, false));
      expect(site.requests).not.toContain('PUT copy');
    },
  );

  test.each([
    ['its copy', breakBase],
    ['its row', breakRow],
  ])(
    'replaced on another device by a library without books, %s broken here: asked, and then taken',
    async (_what, damage) => {
      const [a, b] = [await device(), await device()];
      await a.add(1);
      await a.sync();
      await b.sync();
      await restoreBackup(b.lib, (await createBackup(await memoryLibrary())).bytes, {
        skipSafetyCopy: true,
      });
      const first = await b.sync();
      if (first.kind !== 'after-restore') throw new Error(first.kind);
      await b.sync({ choice: { question: first.question, take: 'mine' } });
      await a.add(2);
      expect((await a.sync()).kind).toBe('ask-generation');
      await damage(a);
      site.requests = [];
      const asked = await a.sync();
      if (asked.kind !== 'ask-generation') throw new Error(asked.kind);
      const { question } = asked;
      expect(asked.unsent).toBe('unknown');
      expect(await titles(a)).toEqual(['B1', 'B2']);
      expect(await a.sync({ choice: { question, take: 'online' } })).toEqual(DONE(true, false));
      expect(site.requests).not.toContain('PUT copy');
      expect(await titles(a)).toEqual([]);
      expect(a.lib.safetyCopies.files.size).toBe(1);
    },
  );

  test('replaced on another device, and the copy of before is broken: "both" is compared first', async () => {
    const [a, b] = [await device(), await device()];
    await a.add(1);
    await a.sync();
    await b.sync();
    await b.lib.db.batch([restoredStatement]);
    const first = await b.sync();
    if (first.kind !== 'after-restore') throw new Error(first.kind);
    await b.sync({ choice: { question: first.question, take: 'mine' } });
    await a.add(2);
    await breakBase(a);
    const asked = await a.sync();
    if (asked.kind !== 'ask-generation') throw new Error(asked.kind);
    site.requests = [];
    const { question } = asked;
    expect(await a.sync({ choice: { question, take: 'add' } })).toMatchObject({ kind: 'joining' });
    expect(site.requests).not.toContain('PUT copy');
  });

  /** The library online becomes this one, from another device. */
  const replaceBy = async (one: Device, books: readonly number[]) => {
    const other = await memoryLibrary();
    await restoreBackup(one.lib, (await createBackup(other)).bytes, { skipSafetyCopy: true });
    for (const n of books) await one.add(n);
    const asked = await one.sync();
    if (asked.kind !== 'after-restore') throw new Error(asked.kind);
    await one.sync({ choice: { question: asked.question, take: 'mine' } });
    site.requests = [];
  };
  /** The reader compares, and nothing goes online before that is confirmed. */
  const comparesFirst = async (one: Device, asked: Outcome, isEmpty: boolean) => {
    if (asked.kind !== 'joining') throw new Error(asked.kind);
    expect(asked.noBooks).toBe(isEmpty ? 'online' : null);
    expect(await one.sync()).toEqual(asked);
    expect(site.requests).not.toContain('PUT copy');
    await joinWith(one, asked);
    expect(site.requests).not.toContain('PUT copy');
    expect(await one.sync()).toEqual(DONE(false, true));
  };

  test.each([
    ['its copy', true, breakBase],
    ['its row', true, breakRow],
    ['its row', false, breakRow],
  ])(
    'the library online is replaced, and %s breaks before this device hears of it: compared first (empty: %j)',
    async (_what, isEmpty, damage) => {
      const [a, b] = [await device(), await device()];
      await a.add(1);
      await a.sync();
      await b.sync();
      await replaceBy(b, isEmpty ? [] : [5]);
      await a.add(2);
      await damage(a);
      let asked = await a.sync();
      if (damage === breakBase) {
        // It knows the generation still.
        if (asked.kind !== 'ask-generation') throw new Error(asked.kind);
        expect(asked.unsent).toBe('unknown');
        asked = await a.sync({ choice: { question: asked.question, take: 'add' } });
      }
      await comparesFirst(a, asked, isEmpty);
      await b.sync();
      expect(await b.say()).toBe(await a.say());
    },
  );

  test.each([[true], [false]])(
    'replaced on another device, and the row breaks after the question: "add" compares first (empty: %j)',
    async (isEmpty) => {
      const [a, b] = [await device(), await device()];
      await a.add(1);
      await a.sync();
      await b.sync();
      await replaceBy(b, isEmpty ? [] : [5]);
      await a.add(2);
      expect((await a.sync()).kind).toBe('ask-generation');
      await breakRow(a);
      const asked = await a.sync();
      if (asked.kind !== 'ask-generation') throw new Error(asked.kind);
      const { question } = asked;
      await comparesFirst(a, await a.sync({ choice: { question, take: 'add' } }), isEmpty);
    },
  );

  test('the copy of before is broken, the new one does not arrive, and then all is replaced: compared first', async () => {
    const [a, b] = [await device(), await device()];
    await a.add(1);
    await a.sync();
    await b.sync();
    await b.set(1, 'notes', 'from b');
    await b.sync();
    await breakBase(a);
    site.wire = (path) => (path.includes('copy?') ? 'lost' : 'ok');
    expect(await a.sync()).toEqual({ kind: 'unavailable' });
    site.wire = () => 'ok';
    await replaceBy(b, []);
    await comparesFirst(a, await a.sync(), true);
  });

  test('only reading goals, and no books on either side: merged as ever, without a comparison', async () => {
    const [a, b] = [await device(), await device('joining')];
    await a.add(1);
    await a.lib.challenges.change(2026, 12, null);
    await a.sync();
    await a.delete(1);
    await a.sync();
    await b.lib.challenges.change(2026, 20, null);
    await b.lib.challenges.change(2025, 5, null);
    expect((await b.sync()).kind).toBe('ask-goals');
    expect(await b.syncAndAnswer('mine')).toEqual(DONE(false, true));
    await a.sync();
    for (const one of [a, b]) {
      const goals = parseChallenges(await one.lib.challenges.load());
      expect(goals.map(({ year, books }) => [year, books]).sort()).toEqual([
        [2025, 5],
        [2026, 20],
      ]);
    }
  });

  test('only reading goals here, and books online: compared, and it says so', async () => {
    const [a, b] = [await device(), await device('joining')];
    await a.add(1);
    await a.sync();
    await b.lib.challenges.change(2026, 20, null);
    const asked = await b.sync();
    expect(asked).toMatchObject({ kind: 'joining', noBooks: 'here' });
    await joinWith(b, asked as Extract<Outcome, { kind: 'joining' }>);
    expect(await b.sync()).toEqual(DONE(false, true));
    await a.sync();
    expect(await a.say()).toBe(await b.say());
  });

  test('everything was deleted online, and this device starts: compared first', async () => {
    const [a, b] = [await device(), await device('joining')];
    await a.add(1);
    await a.sync();
    await a.delete(1);
    await a.sync();
    await b.add(1);
    await b.add(2);
    site.requests = [];
    await comparesFirst(b, await b.sync(), true);
    expect((await b.books()).map((x) => [x.title, x.deleted])).toEqual([
      ['B1', true],
      ['B2', false],
    ]);
  });

  test('the copy of before is missing: no library without books, so nothing counts as deleted', async () => {
    const a = await device();
    await a.add(1);
    await a.sync();
    await a.delete(1);
    await a.add(2);
    await raw(a, 'UPDATE web_sync SET base = NULL');
    site.requests = [];
    expect(await a.sync()).toMatchObject({ kind: 'joining', online: { number: 1 } });
    expect(site.requests).not.toContain('PUT copy');
  });
});

test('another account, no syncing, a write that fails', async () => {
  const a = await device();
  await a.add(1);
  expect(await exchange(a.lib, 'somebody-else')).toEqual({ kind: 'another-account' });
  expect(await exchange(await memoryLibrary(), site.accountId)).toEqual({ kind: 'off' });
  const batch = a.lib.db.batch.bind(a.lib.db);
  // Committed, but the answer of the database's worker never came.
  a.lib.db.batch = async (statements) => {
    await batch(statements);
    throw new Error('worker died');
  };
  expect(await a.sync()).toEqual(DONE(false, true));
  a.lib.db.batch = () => Promise.reject(new Error('disk full'));
  a.lib.sql.exec("UPDATE booksTable SET notes = 'x'");
  await expect(a.sync()).rejects.toThrow('disk full');
  a.lib.db.batch = batch;
  expect(await a.sync()).toEqual(DONE(false, true));
});

test('random histories over a bad network', async () => {
  const seeds = 12;
  for (let seed = 1; seed <= seeds; seed++) {
    let r = seed * 7919;
    const below = (n: number) => (r = (Math.imul(r, 1103515245) + 12345) & 0x7fffffff) % n;
    vi.unstubAllGlobals();
    site = await testSite();
    const devices = [await device(), await device(), await device()];
    const deleted = new Set<string>();
    let made = 0;
    site.wire = () => (['ok', 'ok', 'ok', 'lost', 'unanswered'] as const)[(below(1000) >> 3) % 5]!;
    for (let i = 0; i < 40; i++) {
      site.now += 3 * 3_600_000; // the day's limits are not what is tried here
      const one = devices[(below(1000) >> 3) % 3]!;
      const what = (below(1000) >> 3) % 6;
      const n = 1 + ((below(1000) >> 3) % Math.max(1, made));
      if (what === 0) await one.add(++made);
      else if (what === 1) await one.set(n, 'notes', `text ${i}`);
      else if (what === 2) await one.set(n, 'deleted', i % 2);
      else if (what === 3 && i % 3 === 0) {
        deleted.add(uuid(n));
        await one.delete(n);
      } else await one.syncAndAnswer('theirs');
    }
    site.wire = () => 'ok';
    for (let round = 0; round < 2; round++) for (const one of devices) await one.sync();
    for (const one of devices) expect(await one.sync(), `seed ${seed}`).toEqual(DONE(false, false));
    const said = await Promise.all(devices.map((one) => one.say()));
    expect(new Set(said).size, `seed ${seed}`).toBe(1);
    const left = new Set((await devices[0]!.books()).map((x) => x.uuid));
    for (let n = 1; n <= made; n++)
      expect(left.has(uuid(n)) || deleted.has(uuid(n)), `seed ${seed}, book ${n}`).toBe(true);
  }
});

describe('genres, which devices with an older app do not know', () => {
  const headOf = async (one: Device) => {
    const { device: name } = (await readSyncState(one.lib.db))!;
    const head = await readHead({ accountId: site.accountId, device: name! });
    return head.kind === 'ok' ? head.schema : head.kind;
  };

  test('the copy online stays as it was until a book has one, and is never old again', async () => {
    const [a, b] = [await device(), await device()];
    await a.add(1);
    await a.sync();
    expect(await headOf(a)).toBe(9);
    await b.sync();
    await a.set(1, 'bs_genres', '["g:fantasy"]');
    await b.set(1, 'bs_genres', '["c:Epic"]');
    await a.sync();
    expect(await headOf(a)).toBe(10);
    expect(await b.sync()).toEqual(DONE(true, true));
    expect(await a.sync()).toEqual(DONE(true, false));
    expect((await a.books())[0]!.genres).toEqual(['c:Epic', 'g:fantasy']);
    await a.set(1, 'bs_genres', null);
    expect(await a.sync()).toEqual(DONE(false, true));
    expect(await headOf(a)).toBe(10);
    await b.sync();
    expect((await b.books())[0]!.genres).toEqual([]);
    // And with nothing new, nothing is sent.
    expect(await b.sync()).toEqual(DONE(false, false));
    expect(await a.sync()).toEqual(DONE(false, false));
  });

  test('a save of the app before the update is settled with its own bytes', async () => {
    const a = await device();
    await a.add(1);
    site.wire = (_path, method) => (method === 'PUT' ? 'lost' : 'ok');
    await a.sync();
    expect((await readSyncState(a.lib.db))!.pending).toMatchObject({ schema: 9 });
    await a.set(1, 'bs_genres', '["g:fantasy"]');
    site.wire = () => 'ok';
    expect(await a.sync()).toEqual(DONE(false, true));
    expect(await headOf(a)).toBe(10);
    expect((await readSyncState(a.lib.db))!).toMatchObject({ number: 2, pending: null });
  });

  test('in the trash they count too, and go with a library that replaces the one online', async () => {
    const [a, b] = [await device(), await device()];
    await b.add(2);
    await b.sync();
    await a.add(1, { deleted: true, genres: ['g:crime'] });
    await a.sync();
    expect(await headOf(a)).toBe(10);
    await b.sync();
    expect((await b.books())[0]!.genres).toEqual(['g:crime']);
  });
});

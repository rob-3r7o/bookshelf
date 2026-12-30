// The histories of the review of the covers on the device: each once did something that nobody wanted.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { MAX_COVERS_BYTES } from '../../../../server/sync-protocol';
import { createBackup } from '../../../../src/core/helpers/backup/backup-export';
import { currentCoverGeneration } from '../../../../src/core/helpers/backup/backup-general';
import { restoreBackup } from '../../../../src/core/helpers/backup/backup-import';
import { confirmJoin, prepareJoin } from '../../../../src/logic/sync/joining';
import {
  isStill,
  isUnsettled,
  type Identity,
} from '../../../../src/logic/sync/covers/covers-state';
import {
  forgetPairs,
  switchCoversOff,
  switchCoversOn,
  type CoverPair,
} from '../../../../src/logic/sync/covers/covers-switch';
import { testSite, type TestSite } from '../site';
import { uuid } from '../../../core/merge/books';
import { newCoverDevice, picture, type CoverDevice } from './covers-device';

let site: TestSite;
beforeEach(async () => void (site = await testSite()));
afterEach(() => vi.unstubAllGlobals());

const DONE = { kind: 'done' };
const PUT = 'PUT covers';

/** Devices with the books 1 to `books`, "first" on book 1, and the switch on. */
async function devices(count: number, books = 2, accountId = site.accountId) {
  const all: CoverDevice[] = [];
  for (let i = 0; i < count; i++) all.push(await newCoverDevice(accountId));
  for (let n = 1; n <= books; n++) await all[0]!.add(n);
  await all[0]!.find(1, 'first');
  for (const one of all) {
    await one.switchOn();
    expect(await one.syncAll()).toEqual(DONE);
    expect(await one.word(1)).toBe('first');
  }
  return all;
}
const pair = () => devices(2) as Promise<[CoverDevice, CoverDevice]>;
/** Before the next request of this kind arrives, once. */
function beforeNext(is: (path: string, method: string) => boolean, work: () => Promise<unknown>) {
  site.before = async (path, method) => {
    if (!is(path, method)) return;
    site.before = () => undefined;
    await work();
  };
}
const isPut = (path: string, method: string) => method === 'PUT' && path.endsWith('covers');
const isFetch = (path: string) => path.endsWith('covers/fetch');
const isList = (path: string, method: string) => method === 'GET' && path.endsWith('covers');

test('what was looked at is another thing as soon as any part of it is', () => {
  const then: Identity = {
    ...{ account: 'ann', link: 'l', library: 1, generation: 1 },
    ...{ pictures: 'g0', epoch: 1, switchRev: 1 },
  };
  expect(isStill(then, { ...then })).toBe(true);
  // Nothing is stored of it yet: the server compares it.
  expect(isStill(then, { ...then, epoch: null })).toBe(true);
  expect(isStill(then, undefined)).toBe(false);
  for (const other of [
    { account: 'bob' },
    { link: 'm' },
    { library: 2 },
    { generation: 2 },
    { pictures: 'g1' },
    { epoch: 2 },
    { switchRev: 2 },
  ])
    expect(isStill(then, { ...then, ...other }), JSON.stringify(other)).toBe(false);
});

describe('1: an old yes', () => {
  test('to deleting those of one account asks nothing of another, and leaves its switch', async () => {
    const [a] = await pair();
    const shown = await a.shown();
    await a.moveTo(await site.signIn('bob'));
    await a.switchOn();
    site.requests = [];
    expect(await a.deleteOnline(shown)).toEqual({ kind: 'outdated' });
    expect(site.requests).toEqual([]);
    expect((await a.state())!.isOn).toBe(true);
  });
  test('to deleting them deletes nothing that was sent since another device deleted them', async () => {
    const [a, b] = await pair();
    const shown = await a.shown();
    await b.deleteOnline();
    await b.switchOn();
    await b.syncAll();
    // Whether this device has heard of it by then or not.
    expect(await a.deleteOnline(shown)).toEqual({ kind: 'outdated' });
    await a.syncBooks();
    expect(await a.deleteOnline(shown)).toEqual({ kind: 'outdated' });
    expect(await a.state()).toMatchObject({ isOn: false, epoch: 2, offWhy: 'deleted' });
    expect(await b.syncAll()).toBeNull();
    expect((await b.state())!.isOn).toBe(true);
  });
  test('to sending them sends nothing once another device has deleted them', async () => {
    const [a, b] = await pair();
    await switchCoversOff(a.lib);
    const shown = await a.shown();
    await b.deleteOnline();
    await a.syncBooks();
    expect(await switchCoversOn(a.lib, shown, a.head!.epoch)).toBe(false);
    expect((await a.state())!.isOn).toBe(false);
    // Nor one that was said before the switch was used in another tab.
    await a.switchOn();
    const before = await a.shown();
    await switchCoversOff(a.lib);
    expect(await switchCoversOn(a.lib, before, a.head!.epoch)).toBe(false);
  });
});

test('2: an answer about the covers of one account counts for nothing in another', async () => {
  const ann = site.accountId;
  const bob = await site.signIn('bob');
  /** Another device puts `word` online, and this one has another picture. */
  const question = async (one: CoverDevice, accountId: string, word: string) => {
    const other = await newCoverDevice(accountId);
    await one.syncBooks();
    await other.switchOn();
    await other.find(1, word);
    expect(await other.syncAll()).toEqual(DONE);
    await one.switchOn();
    expect(await one.syncAll()).toEqual(DONE);
    return [other, await one.pairs()] as const;
  };
  await site.signIn('ann');
  const one = await newCoverDevice(ann);
  await one.add(1);
  await one.find(1, 'mine');
  const [, old] = await question(one, ann, 'of ann');
  await site.signIn('bob');
  await one.moveTo(bob);
  const [other, asked] = await question(one, bob, 'of bob');
  // All but whose it is looks the same.
  const looks = (pairs: CoverPair[]) =>
    pairs.map(({ id, uuid, title, token, rev, shown }) => [
      id,
      uuid,
      title,
      token,
      rev,
      shown.epoch,
    ]);
  expect(old).toHaveLength(1);
  expect(looks(asked)).toEqual(looks(old));
  expect(await one.answer('use-mine', old)).toBe(0);
  await one.syncAll();
  await other.syncAll();
  expect(await other.word(1)).toBe('of bob');
  expect(await one.pairs()).toHaveLength(1);
});

describe('3: a picture that was sent in vain', () => {
  /** It has "third" here, "second" was sent in vain, and by now another device has chosen just that. */
  async function later(isRefused: boolean) {
    const [a, b] = await pair();
    await a.choose(1, 'second');
    await a.syncBooks();
    const other = async () => {
      await b.choose(1, 'other');
      await b.syncAll();
    };
    if (isRefused) beforeNext(isPut, other);
    else site.wire = (path, method) => (isPut(path, method) ? 'lost' : 'ok');
    expect((await a.round()).kind).toBe(isRefused ? 'again' : 'unavailable');
    site.wire = () => 'ok';
    if (!isRefused) await other();
    return [a, b] as const;
  }
  test.each([true, false])(
    'does not make the same one from another device its own (refused: %s)',
    async (isRefused) => {
      const [a, b] = await later(isRefused);
      await a.choose(1, 'third');
      await a.syncAll();
      expect(await a.pairs()).toHaveLength(1);
      await b.choose(1, 'second');
      await b.syncAll();
      await a.syncAll();
      await b.syncAll();
      expect([await a.word(1), await b.word(1)]).toEqual(['third', 'second']);
      expect(await a.pairs()).toHaveLength(1);
    },
  );
});

describe('4: restored, and the books synced again, while a round is on its way', () => {
  async function restoredBefore(is: Parameters<typeof beforeNext>[0]) {
    const [a, b] = await pair();
    const { bytes } = await createBackup(b.lib);
    await a.find(2, 'two');
    await a.syncAll();
    await b.syncBooks();
    beforeNext(is, async () => {
      await restoreBackup(b.lib, bytes);
      const asked = await b.sync();
      if (asked.kind !== 'after-restore') throw new Error(asked.kind);
      await b.sync({ choice: { question: asked.question, take: 'mine' } });
    });
    return [a, b] as const;
  }
  test('nothing that comes is written', async () => {
    const [, b] = await restoredBefore(isFetch);
    expect(await b.round()).toEqual({ kind: 'moved' });
    expect(await b.word(2)).toBeNull();
    // The next one knows the library as it is now.
    expect(await b.round()).toEqual(DONE);
    expect(await b.words()).toEqual(['first', 'two']);
  });
  test('nothing of the library before is sent, or taken as agreed', async () => {
    const [, b] = await restoredBefore(isList);
    await b.choose(1, 'second');
    site.requests = [];
    expect(await b.round()).toEqual({ kind: 'moved' });
    expect(site.requests).not.toContain(PUT);
    expect((await b.entries()).every(({ agreed }) => !agreed)).toBe(true);
  });
  test('one that was being sent then is not taken as agreed', async () => {
    const [, b] = await restoredBefore(isPut);
    await b.choose(1, 'second');
    expect(await b.round()).toEqual({ kind: 'moved' });
    expect((await b.entries()).every(({ agreed }) => agreed === null)).toBe(true);
  });
});

test('5: nothing that was agreed in one account counts in the next, also after a clearing in vain', async () => {
  const bob = await site.signIn('bob');
  await site.signIn('ann');
  const [a] = (await devices(1, 3)) as [CoverDevice];
  await a.find(3, 'three');
  await a.syncAll();
  await a.takeAway(3);
  await a.choose(2, 'chosen');
  const before = await a.entries();
  expect(before[0]!.agreed).not.toBeNull();
  await site.signIn('bob');
  await a.moveTo(bob);
  await a.syncBooks();
  site.wire = (path) => (path.endsWith('clear') ? 'lost' : 'ok');
  expect(await a.deleteOnline()).toEqual({ kind: 'unavailable' });
  site.wire = () => 'ok';
  const other = await newCoverDevice(bob);
  await other.switchOn();
  await other.find(1, 'of bob');
  await other.syncAll();
  await a.switchOn();
  const after = await a.entries();
  expect(after.every(({ agreed, note }) => !agreed && !note)).toBe(true);
  // What the reader did here stays.
  expect(after.map(({ removed }) => removed)).toEqual([false, false, true]);
  expect(after.map(({ chosen }) => chosen)).toEqual(before.map(({ chosen }) => chosen));
  expect(before[1]!.chosen).toBe(true);
  await a.syncAll();
  await other.syncAll();
  expect([await a.word(1), await other.word(1)]).toEqual(['first', 'of bob']);
  expect(await a.pairs()).toHaveLength(1);
});

test('6: an answer that comes just before a round is done is not forgotten', async () => {
  const [a, b] = await pair();
  await b.find(1, 'other');
  await b.syncAll();
  await b.find(2, 'two');
  const pairs = await b.pairs();
  let answered: Promise<number> | undefined;
  await b.syncBooks();
  const end = await b.round({
    // The last time that is said with nothing left to do: then only the end is written down.
    onFound: ({ left }) => {
      if (left.count === 0) answered ??= b.answer('use-online', pairs);
    },
  });
  expect(end).toEqual(DONE);
  expect(await answered).toBe(1);
  await b.syncAll();
  expect(await b.word(1)).toBe('first');
  await a.syncAll();
  expect(await a.words()).toEqual(['first', 'two']);
});

test('6: nor a cover that is found for another book while one is being sent', async () => {
  const [a] = (await devices(1, 3)) as [CoverDevice];
  await a.find(2, 'two');
  await a.syncBooks();
  beforeNext(isPut, () => a.find(3, 'three'));
  expect(await a.round()).toEqual(DONE);
  expect((await a.entries()).every(({ agreed }) => agreed !== null)).toBe(true);
});

test('4: a picture that is taken away just before it would be sent does not leave', async () => {
  const [a] = await pair();
  await a.find(2, 'two');
  await a.syncBooks();
  const { covers } = a.lib;
  const readFile = covers.readFile.bind(covers);
  let reads = 0;
  covers.readFile = async (generation, name) => {
    const bytes = await readFile(generation, name);
    // First it is measured, then it is read to be sent.
    if (++reads === 2) await a.removeCover(2);
    return bytes;
  };
  site.requests = [];
  expect(await a.round()).toEqual(DONE);
  expect(reads).toBe(2);
  expect(site.requests).toEqual(['GET covers']);
});

test('7: one that the server had no room for is tried again once the room is another', async () => {
  const [a] = (await devices(1, 60)) as [CoverDevice];
  for (let n = 2; n <= 60; n++) await a.find(n, `p${n}`);
  await a.syncBooks();
  const { fetch } = globalThis;
  let refused: string | undefined;
  vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
    const response = await fetch(path, init);
    if (!isPut(path, init.method ?? 'GET') || refused) return response;
    const body = (await response.json()) as { covers: { uuid: string }[] };
    const [first, ...others] = body.covers;
    refused = first!.uuid;
    return Response.json(
      { ...body, covers: [{ uuid: refused, result: 'full', online: null }, ...others] },
      { headers: response.headers },
    );
  });
  expect(await a.round()).toEqual(DONE);
  const one = (await a.entries()).find(({ uuid }) => uuid === refused)!;
  expect(one.note).toBeNull();
  expect(one.agreed).not.toBeNull();
});

test('7: the room that a smaller picture leaves is used in the same round', async () => {
  const big = 990_000;
  const count = Math.floor(MAX_COVERS_BYTES / (big + 4096));
  const [a] = (await devices(1, count + 4)) as [CoverDevice];
  for (let n = 2; n <= count + 1; n++) {
    const bytes = new Uint8Array(big);
    bytes.set(picture(`big ${n}`));
    await a.cover(n, bytes);
  }
  await a.syncAll();
  const agreed = async () => (await a.entries()).filter((here) => here.agreed).length;
  expect(await agreed()).toBe(count + 1);
  await a.choose(2, 'x'.repeat(100_000));
  await a.choose(count + 2, 'y'.repeat(500_000));
  await a.syncBooks();
  site.requests = [];
  let moved = 0;
  const allowance = {
    left: () => Infinity,
    take: (bytes: number) => ((moved += bytes), true),
    charge: () => undefined,
  };
  expect(await a.round({ allowance })).toEqual(DONE);
  // Not in one bundle, and not sent in vain either: the server lends nothing.
  expect(moved).toBeLessThan(601_000);
  expect(site.requests.filter((request) => request === PUT)).toHaveLength(2);
  expect(await agreed()).toBe(count + 2);
  // Two for which there is room, but not for both: only one of them leaves.
  for (const n of [count + 3, count + 4]) await a.choose(n, String(n).repeat(200_000));
  await a.syncBooks();
  moved = 0;
  expect(await a.round({ allowance })).toEqual(DONE);
  expect(moved).toBeLessThan(401_000);
  expect((await a.entries()).flatMap(({ note }) => note?.kind ?? [])).toEqual(['full']);
}, 60_000);

test('8: what came is reckoned, though the list had said that it is less', async () => {
  const [a, b] = await pair();
  await a.find(2, 'two');
  await a.syncAll();
  await b.syncBooks();
  beforeNext(isFetch, async () => {
    await a.choose(2, 'x'.repeat(50_000));
    await a.syncAll();
  });
  let moved = 0;
  const allowance = {
    left: () => 5_000 - moved,
    take: (bytes: number) => ((moved += bytes), true),
    charge: (bytes: number) => void (moved += bytes),
  };
  await b.round({ allowance });
  expect(moved).toBeGreaterThan(50_000);
  // The list is reckoned too.
  await b.syncBooks();
  moved = 0;
  await b.round({ allowance });
  expect(moved).toBeGreaterThan(100);
});

describe('9: the room here', () => {
  test('too little for what is to come: nothing is asked for, and it says why', async () => {
    const [a, b] = await pair();
    await a.find(2, 'x'.repeat(1000));
    await a.syncAll();
    await b.find(1, 'other');
    await b.syncBooks();
    site.requests = [];
    const roomHere = (bytes: number) => ({ roomHere: () => Promise.resolve(bytes) });
    expect(await b.round(roomHere(2_999))).toEqual({ kind: 'no-space' });
    expect(site.requests).toEqual(['GET covers']);
    expect(await b.round(roomHere(3_000))).toEqual(DONE);
    expect(await b.word(2)).toHaveLength(1000);
  });
  test('a write that fails for lack of it ends the round, and says so', async () => {
    const [a, b] = await pair();
    await a.find(2, 'two');
    await a.syncAll();
    await b.syncBooks();
    const { batch } = b.lib.db;
    b.lib.db.batch = (statements) =>
      statements.some(({ sql }) => sql.includes('INTO web_covers'))
        ? Promise.reject(new Error('SQLITE_FULL: database or disk is full'))
        : batch(statements);
    expect(await b.round()).toEqual({ kind: 'no-space' });
    b.lib.db.batch = batch;
    expect(await b.words()).toEqual(['first', null]);
  });
  test('a file that is not as long as what came: it goes, and nothing is agreed', async () => {
    const [a, b] = await pair();
    await a.choose(1, 'second');
    await a.find(2, 'two');
    await a.syncAll();
    await b.syncBooks();
    const { covers } = b.lib;
    const files = async () => covers.listFiles((await covers.listGenerations())[0]!);
    const before = [await files(), await b.entries()];
    const writeFile = covers.writeFile.bind(covers);
    let writes = 0;
    // Only the second one: also the first is not to be left behind.
    covers.writeFile = (generation, name, bytes) =>
      writeFile(generation, name, ++writes === 2 ? new Uint8Array([...bytes, 0]) : bytes);
    await expect(b.round()).rejects.toThrow('not written as it came');
    expect(writes).toBe(2);
    expect([await files(), await b.entries()]).toEqual(before);
    expect(await b.words()).toEqual(['first', null]);
    covers.writeFile = writeFile;
    expect(await b.round()).toEqual(DONE);
    expect(await b.words()).toEqual(['second', 'two']);
  });
  test('the copies of the library are read once in a round, and all books only when some changed', async () => {
    const books = 100;
    const [a] = (await devices(1, books)) as [CoverDevice];
    for (let n = 2; n <= books; n++) await a.find(n, `p${n}`);
    await a.syncBooks();
    const read: string[] = [];
    const { select } = a.lib.db;
    a.lib.db.select = (sql, bind) => (read.push(sql), select(sql, bind));
    expect(await a.round()).toEqual(DONE);
    a.lib.db.select = select;
    expect(site.requests.filter((request) => request === PUT).length).toBeGreaterThan(2);
    expect(read.filter((sql) => /\* FROM web_sync\b|pending|\bbase\b/.test(sql))).toHaveLength(1);
    expect(
      read.filter((sql) => sql.includes('LEFT JOIN web_covers') && !sql.includes('json_each')),
    ).toHaveLength(1);
  });
});

describe('the second review', () => {
  test('A: a lost bundle proves nothing, though its picture is online with a rev that it could have given', async () => {
    const [a, b] = await pair();
    await a.find(2, 'before it');
    await a.choose(1, 'sent in vain');
    await a.syncBooks();
    site.wire = (path, method) => (isPut(path, method) ? 'lost' : 'ok');
    expect(await a.round()).toEqual({ kind: 'unavailable' });
    site.wire = () => 'ok';
    // Two revs further, as the second of that bundle would be.
    for (const word of ['other', 'sent in vain']) {
      await b.choose(1, word);
      await b.syncAll();
    }
    await a.choose(1, 'last');
    await a.syncAll();
    await b.syncAll();
    expect([await a.word(1), await b.word(1)]).toEqual(['last', 'sent in vain']);
    expect(await a.pairs()).toHaveLength(1);
  });

  test('C: covers that are written while the books are synced do not make it begin again', async () => {
    const [a, b] = await pair();
    await a.set(1, 'title', 'Changed');
    await a.syncBooks();
    let covers = 0;
    site.before = async (path) => {
      if (path.includes('copy')) await b.find(2, `f${covers++}`);
    };
    expect(await b.syncBooks()).toMatchObject({ kind: 'done', received: true });
    expect(covers).toBe(1);
    // What was written meanwhile is still there, and the book knows of it.
    expect(await b.word(2)).toBe('f0');
    expect((await b.books()).map(({ title, hasCover }) => [title, hasCover])).toEqual([
      ['Changed', true],
      ['B2', true],
    ]);
  });

  describe('C: covers written in the middle of an exchange that', () => {
    const NAMES = ['deletes and changes books', 'merges after a restore', 'replaces the library'];
    test.each(NAMES.flatMap((name) => [true, false].map((waits) => [name, waits] as const)))(
      '%s: each book that is left has its cover, and no other file is left (one after the other: %s)',
      async (name, waits) => {
        const [a, b] = (await devices(2, 5)) as [CoverDevice, CoverDevice];
        for (const n of [2, 3]) await b.find(n, `old ${n}`);
        await b.syncAll();
        await a.syncAll();
        const { bytes } = await createBackup(b.lib);
        // Online: 1 is gone, 2 is another, 3 is as it was, 4 has a new cover, 6 is new.
        const before = await createBackup(a.lib);
        await a.delete(1);
        // And 5, which has no cover before.
        for (const n of [2, 5]) {
          await a.set(n, 'title', 'Changed');
          await a.set(n, 'date_modified', '2030-01-01T00:00:00.000');
        }
        await a.choose(4, 'of a');
        await a.add(6);
        if (name === NAMES[2]) {
          const after = await createBackup(a.lib);
          await restoreBackup(a.lib, before.bytes, { skipSafetyCopy: true });
          await restoreBackup(a.lib, after.bytes, { skipSafetyCopy: true });
          const asked = await a.syncBooks();
          if (asked.kind !== 'after-restore') throw new Error(asked.kind);
          await a.sync({ choice: { question: asked.question, take: 'mine' } });
        }
        await a.syncAll();
        if (name === NAMES[1]) await restoreBackup(b.lib, bytes, { skipSafetyCopy: true });

        let times = 0;
        const beside: Promise<unknown>[] = [];
        const last = new Map<number, string>();
        const write = async (time: number) => {
          for (const n of [1, 2, 3, 5]) {
            await b.find(n, `${n} at ${time}`);
            last.set(n, `${n} at ${time}`);
          }
        };
        site.before = async (path) => {
          if (path.includes('covers')) return;
          const time = ++times;
          if (waits) await write(time);
          else beside.push(write(time), ...(time === 1 ? [b.round()] : []));
        };
        let outcome = await b.syncBooks();
        if (outcome.kind === 'after-restore') {
          const choice = { question: outcome.question, take: 'add' } as const;
          outcome = await b.sync({ choice });
          if (outcome.kind !== 'joining') throw new Error(outcome.kind);
          await Promise.all(beside);
          const prepared = await prepareJoin(b.lib, outcome);
          const answers = prepared.merge.matches.suggested;
          await confirmJoin(b.lib, prepared, { answers, goals: 'mine' });
          outcome = await b.syncBooks();
        }
        await Promise.all(beside);
        site.before = () => undefined;
        // What came with the join is here before the last exchange.
        expect(outcome).toMatchObject({ kind: 'done', received: name !== NAMES[1] });
        expect(times).toBeGreaterThan(1);

        const all = await b.books();
        const isLeft = name === NAMES[1];
        expect(all.map(({ uuid }) => uuid)).toEqual(
          (isLeft ? [1, 2, 3, 4, 5, 6] : [2, 3, 4, 5, 6]).map(uuid),
        );
        const changed = all.filter(({ title }) => title === 'Changed').map((book) => book.uuid);
        expect(changed).toEqual([uuid(2), uuid(5)]);
        for (const n of [2, 3, 5]) expect(await b.word(n)).toBe(last.get(n));
        // The book, its mapping and its file say the same, and nothing else is there.
        const files: string[] = [];
        const entries = await b.entries();
        for (const { id, uuid, hasCover } of all) {
          const { token } = entries.find((here) => here.id === id)!;
          expect([uuid, hasCover]).toEqual([uuid, token !== null]);
          expect([uuid, (await b.repo.readCover(id!)) !== null]).toEqual([uuid, hasCover]);
          if (token) files.push(token.split('/')[1]!);
        }
        const { covers, db } = b.lib;
        const there = await covers.listFiles(await currentCoverGeneration(db));
        expect(there.sort()).toEqual(files.sort());
      },
    );

    /** Begun after the library was read to be brought together, and before that is written. */
    function afterRead(one: CoverDevice, work: () => Promise<void>) {
      const { select } = one.lib.db;
      let isOnline = false;
      let done: Promise<void> | undefined;
      site.before = (path) => void (isOnline ||= path.includes('copy'));
      one.lib.db.select = (sql, bind) => {
        // It waits for the lock that this is read under.
        if (isOnline && sql.includes('unsent IS NOT NULL')) done ??= work();
        return select(sql, bind);
      };
      return async () => (await done, done !== undefined);
    }
    test('changes a book, which gets its first cover just then: the book knows of it', async () => {
      const [a, b] = await pair();
      await a.set(2, 'title', 'Changed');
      await a.syncAll();
      const found = afterRead(b, () => b.find(2, 'found'));
      expect(await b.syncBooks()).toMatchObject({ kind: 'done', received: true });
      expect(await found()).toBe(true);
      const second = (await b.books())[1]!;
      expect([second.title, second.hasCover, await b.word(2)]).toEqual(['Changed', true, 'found']);
    });

    test('deletes a book, for which the reader chooses one just then: it is kept, in the trash', async () => {
      const [a, b] = await pair();
      await a.delete(1);
      await a.syncAll();
      const chosen = afterRead(b, () => b.choose(1, 'chosen'));
      expect(await b.syncBooks()).toMatchObject({ kind: 'done' });
      expect(await chosen()).toBe(true);
      expect((await b.books()).map(({ uuid, deleted }) => [uuid, deleted])).toEqual([
        [uuid(1), true],
        [uuid(2), false],
      ]);
      expect(await b.word(1)).toBe('chosen');
    });
  });

  test('D: the books are saved again and again: neither a round nor an open question minds', async () => {
    const [a, b] = await pair();
    for (const n of [1, 2]) {
      await a.choose(n, `of a ${n}`);
      if (n === 1) await b.find(n, 'of b');
    }
    await a.syncAll();
    let saves = 0;
    const save = async () => {
      await b.set(2, 'notes', `note ${saves++}`);
      expect(await b.syncBooks()).toMatchObject({ kind: 'done', sent: true });
    };
    await b.syncBooks();
    site.before = async (path) => {
      if (path.includes('covers')) await save();
    };
    expect(await b.round()).toEqual(DONE);
    site.before = () => undefined;
    expect(saves).toBe(2); // Once for the list, and once for the bundle.
    expect(await b.word(2)).toBe('of a 2');
    const pairs = await b.pairs();
    await save();
    expect(await b.answer('use-online', pairs)).toBe(1);
    await b.syncAll();
    expect(await b.word(1)).toBe('of a 1');
  });

  test('D: a book that went away while its cover was on its way is left out, the others stay', async () => {
    const [a, b] = await pair();
    for (const n of [1, 2]) await a.choose(n, `new ${n}`);
    await a.syncAll();
    await b.syncBooks();
    beforeNext(isFetch, () => b.delete(1));
    expect(await b.round()).toEqual(DONE);
    expect(await b.words()).toEqual(['new 2']);
    // The same on its way there.
    const [c] = (await devices(1, 4)) as [CoverDevice];
    for (const n of [3, 4]) await c.find(n, `c${n}`);
    await c.syncBooks();
    const { covers } = c.lib;
    const readFile = covers.readFile.bind(covers);
    let reads = 0;
    covers.readFile = async (generation, name) => {
      const bytes = await readFile(generation, name);
      // Two are measured first.
      if (++reads === 3) await c.set(3, 'uuid', uuid(33));
      return bytes;
    };
    let rows = 0;
    expect(await c.round({ onFound: ({ room }) => void (rows = room.count) })).toEqual(DONE);
    const agreed = (await c.entries()).filter((here) => here.agreed).map((here) => here.uuid);
    expect(agreed).toEqual(expect.arrayContaining([uuid(4), uuid(33)]));
    // Nothing went there under the name of before.
    expect(rows).toBe(4);
  });

  test('D: what was sent for one book is not taken as agreed for the one that it is by then', async () => {
    const [a, b] = (await devices(2, 5)) as [CoverDevice, CoverDevice];
    await b.find(5, 'of five');
    await b.syncAll();
    await a.find(2, 'two');
    await a.syncBooks();
    await a.delete(5);
    // As a merge does it, which finds that both are the same book.
    beforeNext(isPut, () => a.set(2, 'uuid', uuid(5)));
    expect(await a.round()).toEqual(DONE);
    expect(await a.word(5)).toBe('two');
    expect(await a.pairs()).toMatchObject([{ uuid: uuid(5) }]);
  });

  test('F: an answer that is cut off is reckoned as far as it came, a list too', async () => {
    const [a, b] = await pair();
    await a.find(2, 'two');
    await a.syncAll();
    await b.syncBooks();
    const { fetch } = globalThis;
    let isCut = isList;
    vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
      const response = await fetch(path, init);
      if (!isCut(path, init.method ?? 'GET')) return response;
      const pieces = [new Uint8Array(3_000), new Uint8Array(4_000)];
      const body = new ReadableStream({
        pull(controller) {
          const piece = pieces.shift();
          if (piece) controller.enqueue(piece);
          else controller.error(new TypeError('cut off'));
        },
      });
      return new Response(body, { headers: response.headers });
    });
    let moved = 0;
    const allowance = {
      left: () => 100_000 - moved,
      take: (bytes: number) => ((moved += bytes), true),
      charge: (bytes: number) => void (moved += bytes),
    };
    expect(await b.round({ allowance })).toEqual({ kind: 'unavailable' });
    expect(moved).toBe(7_000);
    isCut = isFetch;
    moved = 0;
    expect(await b.round({ allowance })).toEqual({ kind: 'unavailable' });
    // The list is some hundred bytes.
    expect(moved).toBeGreaterThan(7_000);
    expect(moved).toBeLessThan(8_000);
  });
});

describe('the third review', () => {
  /** What this device kept of the copy online is damaged: both are brought together anew. */
  async function rejoin(one: CoverDevice) {
    await one.lib.db.batch([{ sql: "UPDATE web_sync SET base = x'00'" }]);
    const asked = await one.syncBooks();
    if (asked.kind !== 'joining') throw new Error(asked.kind);
    const prepared = await prepareJoin(one.lib, asked);
    const answers = prepared.merge.matches.suggested;
    await confirmJoin(one.lib, prepared, { answers, goals: 'mine' });
    expect(await one.syncBooks()).toMatchObject({ kind: 'done' });
  }
  /** Another device puts its library in the place of the one online, and this one takes it. */
  async function replaceBy(other: CoverDevice, one: CoverDevice) {
    const { bytes } = await createBackup(other.lib);
    await restoreBackup(other.lib, bytes, { skipSafetyCopy: true });
    const asked = await other.syncBooks();
    if (asked.kind !== 'after-restore') throw new Error(asked.kind);
    const done = await other.sync({ choice: { question: asked.question, take: 'mine' } });
    expect(done.kind).toBe('done');
    let outcome = await one.syncBooks();
    if (outcome.kind === 'ask-generation')
      outcome = await one.sync({ choice: { question: outcome.question, take: 'online' } });
    expect(outcome.kind).toBe('done');
  }
  /** Book 1 has another picture here than online, and the reader is asked. */
  async function questioned() {
    const [a, b] = await pair();
    await b.choose(1, 'of b');
    await b.syncAll();
    await a.find(1, 'of a');
    await a.syncAll();
    expect(await a.pairs()).toHaveLength(1);
    return [a, b] as const;
  }

  test('1: the first yes, and the first deletion, were about the library of before a join', async () => {
    const [a] = await pair();
    const c = await newCoverDevice(site.accountId);
    await c.syncBooks();
    const shown = await c.shown();
    expect(shown).toMatchObject({ switchRev: 0, epoch: 1 });
    await rejoin(c);
    const now = await c.shown();
    // All but that looks the same.
    expect(now).toEqual({ ...shown, library: now.library });
    expect(await switchCoversOn(c.lib, shown, c.head!.epoch)).toBe(false);
    site.requests = [];
    expect(await c.deleteOnline(shown)).toEqual({ kind: 'outdated' });
    expect(site.requests).toEqual([]);
    expect(await c.state()).toBeNull();
    expect(await switchCoversOn(c.lib, now, c.head!.epoch)).toBe(true);
    expect(await a.word(1)).toBe('first');
  });

  test.each(['use-mine', 'use-online'] as const)(
    '2: an answer that waited (%s) counts for nothing in another library: asked again',
    async (answer) => {
      for (const change of ['replaced', 'joined'] as const) {
        const [a, b] = await questioned();
        expect(await a.answer(answer)).toBe(1);
        if (change === 'replaced') await replaceBy(b, a);
        else await rejoin(a);
        expect(await a.syncAll()).toEqual(DONE);
        await b.syncAll();
        expect([await a.word(1), await b.word(1)]).toEqual(['of a', 'of b']);
        expect(await a.pairs()).toHaveLength(1);
        site = await testSite();
      }
    },
  );
  test('2: but an exchange that only saves or takes books leaves it as it is', async () => {
    const [a, b] = await questioned();
    expect(await a.answer('use-mine')).toBe(1);
    await b.set(2, 'title', 'Changed');
    await b.syncBooks();
    await a.set(1, 'notes', 'mine');
    expect(await a.syncBooks()).toMatchObject({ kind: 'done', sent: true, received: true });
    await a.syncAll();
    await b.syncAll();
    expect(await b.word(1)).toBe('of a');
  });
  test('2: what was agreed is not, either: the same is agreed again, and another one asked', async () => {
    const [a, b] = await pair();
    await b.find(2, 'two');
    await b.syncAll();
    await a.syncAll();
    await a.takeAway(2);
    await replaceBy(b, a);
    expect((await a.entries()).every(({ agreed }) => agreed === null)).toBe(true);
    // Chosen after what was agreed in the library of before.
    await a.choose(1, 'chosen');
    await a.syncAll();
    await b.syncAll();
    expect(await b.word(1)).toBe('first');
    expect(await a.pairs()).toHaveLength(1);
    // The one that the reader took away does not come back.
    expect(await a.word(2)).toBeNull();
    // Nothing moves for the pictures that are the same.
    site.requests = [];
    await b.syncAll();
    expect(await b.pairs()).toEqual([]);
    expect((await b.entries()).every(({ agreed }) => agreed !== null)).toBe(true);
    expect(site.requests.filter((request) => request === PUT || request.endsWith('fetch'))).toEqual(
      [],
    );
  });

  test('3: a list that is older than what was seen settles nothing, also after a crash', async () => {
    const [a, b] = await questioned();
    const old = await a.pairs();
    await b.find(2, 'two');
    await b.syncAll();
    beforeNext(isFetch, async () => {
      await b.choose(1, 'newer');
      await b.syncAll();
      // As another tab does it that has just looked at the two pictures.
      const rev = (await b.entry(1)).agreed!.rev;
      await forgetPairs(a.lib, old, rev);
    });
    expect(await a.round()).toEqual({ kind: 'moved' });
    expect((await a.entry(1)).note).toBeNull();
    expect(isUnsettled((await a.state())!)).toBe(true);
    expect(await a.round()).toEqual(DONE);
    const [pair, ...more] = await a.pairs();
    expect(more).toEqual([]);
    expect(pair!.rev).toBeGreaterThan(old[0]!.rev);
    expect(isUnsettled((await a.state())!)).toBe(false);
  });
  test('3: a question of one account says nothing about the list of another', async () => {
    const [a] = await questioned();
    const old = await a.pairs();
    await a.moveTo(await site.signIn('bob'));
    await a.switchOn();
    await forgetPairs(a.lib, old, 100);
    expect((await a.state())!.leastRev).toBe(0);
    expect(await a.round()).toEqual(DONE);
  });
  test('3: also when the covers online are deleted after that: it hears of it', async () => {
    const [a, b] = await questioned();
    const old = await a.pairs();
    await forgetPairs(a.lib, old, old[0]!.rev + 100);
    await forgetPairs(a.lib, old, old[0]!.rev + 1);
    expect((await a.state())!.leastRev).toBe(old[0]!.rev + 100);
    await b.deleteOnline();
    expect(await a.round()).toEqual({ kind: 'off' });
    expect(await a.state()).toMatchObject({ isOn: false, offWhy: 'deleted' });
    await a.switchOn();
    expect(await a.round()).toEqual(DONE);
  });
});

// The histories of the review of the covers on the device: each once did something that nobody wanted.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { MAX_COVERS_BYTES } from '../../../../server/sync-protocol';
import { createBackup } from '../../../../src/core/helpers/backup/backup-export';
import { restoreBackup } from '../../../../src/core/helpers/backup/backup-import';
import { isStill, type Identity } from '../../../../src/logic/sync/covers/covers-state';
import {
  switchCoversOff,
  switchCoversOn,
  type CoverPair,
} from '../../../../src/logic/sync/covers/covers-switch';
import { testSite, type TestSite } from '../site';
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
    ...{ account: 'ann', link: 'l', syncRev: 1, generation: 1 },
    ...{ pictures: 'g0', epoch: 1, switchRev: 1 },
  };
  expect(isStill(then, { ...then })).toBe(true);
  // Nothing is stored of it yet: the server compares it.
  expect(isStill(then, { ...then, epoch: null })).toBe(true);
  expect(isStill(then, undefined)).toBe(false);
  for (const other of [
    { account: 'bob' },
    { link: 'm' },
    { syncRev: 2 },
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
      if (isRefused) expect((await a.entry(1)).sent).toBeNull();
      await a.choose(1, 'third');
      await a.syncAll();
      expect((await a.entry(1)).sent).toBeNull();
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
    expect((await b.entries()).every(({ agreed, sent }) => !agreed && !sent)).toBe(true);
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
  expect(after.every(({ agreed, sent, note }) => !agreed && !sent && !note)).toBe(true);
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

test('11: files are collected when the books may be synced again', async () => {
  const [a, b] = await pair();
  await a.choose(1, 'second');
  await a.syncAll();
  await b.syncBooks();
  let isHeld = false;
  const { covers } = b.lib;
  const removeFile = covers.removeFile.bind(covers);
  const during: boolean[] = [];
  covers.removeFile = (generation, name) => (during.push(isHeld), removeFile(generation, name));
  const holding = async <T>(work: () => Promise<T>) => {
    isHeld = true;
    return work().finally(() => (isHeld = false));
  };
  expect(await b.round({ holding })).toEqual(DONE);
  expect(during).toEqual([false]);
  expect(await b.word(1)).toBe('second');
});

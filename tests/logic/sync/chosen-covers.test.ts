// A cover that the reader chose here since the last exchange counts as a change of its book, like an
// edited text (plans/sync/covers-stored.md, "Protection, new rule"): deleted for good elsewhere, the
// book goes to the trash, on all devices. Any other cover goes with its book.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { runAtOnce } from '../../../src/core/helpers/in-slices';
import { restoredStatement } from '../../../src/database/sync-row';
import { addUnsent, mergeCopies } from '../../../src/logic/sync/merge-copies';
import type { LibraryContent } from '../../../src/logic/sync/online-copy';
import { readCoverOf } from '../../../src/resources/covers';
import { book, uuid } from '../../core/merge/books';
import { newDevice, type Device } from './device';
import { testSite, type TestSite } from './site';

let site: TestSite;
beforeEach(async () => void (site = await testSite()));
afterEach(() => vi.unstubAllGlobals());

const DONE = { kind: 'done', sent: false, received: false };
const says = async (one: Device) =>
  (await one.books()).map(({ title, deleted }) => `${title}${deleted ? ' trash' : ''}`);
async function two() {
  const [a, b] = [await newDevice(site.accountId), await newDevice(site.accountId)];
  await a.add(1);
  await a.add(2);
  await a.sync();
  await b.sync();
  return [a, b] as const;
}

describe('what the three sides say', () => {
  const mine = book({ id: 5, uuid: uuid(1), title: 'Dune', hasCover: true });
  const copy = (books = [mine], gone: number[] = []): LibraryContent => ({
    books,
    goals: [],
    gone: new Map(gone.map((n) => [uuid(n), 7])),
  });
  const own = (deleted: boolean, newCovers: number[]) => ({
    books: [mine.copyWith({ deleted })],
    goals: [],
    newCovers: new Set(newCovers),
  });

  test('deleted for good elsewhere', () => {
    const merge = (deleted: boolean, covers: number[]) =>
      runAtOnce(
        mergeCopies(copy([mine.copyWith({ deleted })]), own(deleted, covers), copy([], [1]), 9),
      );
    for (const deleted of [false, true]) {
      expect(merge(deleted, [6]).removed).toHaveLength(1);
      const result = merge(deleted, [5]);
      expect(result.removed).toEqual([]);
      expect(result.content.books).toMatchObject([{ id: 5, deleted: true, hasCover: true }]);
      expect(result.content.gone.size).toBe(0);
    }
  });
  test('and in a library that took the place of the one online', () => {
    const add = (covers: number[]) => runAtOnce(addUnsent(copy(), own(false, covers), copy([]), 9));
    expect(add([]).removed).toHaveLength(1);
    expect(add([5]).content.books).toMatchObject([{ deleted: true }]);
  });
});

describe('on several devices', () => {
  test('chosen since the last exchange: in the trash of all, with the picture here', async () => {
    const [a, b] = await two();
    await b.chooseCover(1);
    await a.delete(1);
    await a.sync();
    expect(await b.sync()).toMatchObject({ kind: 'done', received: true, sent: true });
    await a.sync();
    for (const one of [a, b]) expect(await says(one)).toEqual(['B1 trash', 'B2']);
    expect(await readCoverOf(b.lib, await b.idOf(1))).not.toBeNull();
    // It was one change: deleted for good again, it is gone.
    await a.delete(1);
    for (const one of [a, b]) await one.sync();
    for (const one of [a, b]) expect(await says(one)).toEqual(['B2']);
    for (const one of [a, b]) expect(await one.sync()).toMatchObject(DONE);
  });

  test('found by the app, or chosen before the last exchange: it goes with its book', async () => {
    const [a, b] = await two();
    await b.cover(1);
    await b.chooseCover(2);
    // Nothing of the books has changed by it, and yet it is an exchange.
    expect(await b.sync()).toMatchObject(DONE);
    for (const n of [1, 2]) await a.delete(n);
    await a.sync();
    await b.sync();
    expect(await says(b)).toEqual([]);
  });

  test('an exchange that did not end well changes nothing of that', async () => {
    const [a, b] = await two();
    await b.chooseCover(1);
    await b.set(2, 'notes', 'typed');
    site.wire = (_, method) => (method === 'PUT' ? 'lost' : 'ok');
    expect(await b.sync()).toEqual({ kind: 'unavailable' });
    site.wire = () => 'ok';
    await a.delete(1);
    await a.sync();
    await b.sync();
    expect(await says(b)).toEqual(['B1 trash', 'B2']);
  });

  test('chosen while an exchange runs: it counts for the next one', async () => {
    const [a, b] = await two();
    await b.chooseCover(2);
    site.before = async (path) => {
      if (!path.endsWith('head')) return;
      site.before = () => undefined;
      await b.chooseCover(1);
    };
    expect(await b.sync()).toMatchObject(DONE);
    for (const n of [1, 2]) await a.delete(n);
    await a.sync();
    await b.sync();
    expect(await says(b)).toEqual(['B1 trash']);
  });

  test('taken away again: nothing is left to keep the book for', async () => {
    const [a, b] = await two();
    await b.chooseCover(1);
    await b.removeCover(1);
    await a.delete(1);
    await a.sync();
    await b.sync();
    expect(await says(b)).toEqual(['B2']);
  });

  test('another library took the place of the one online: the reader is asked', async () => {
    for (const isNew of [false, true]) {
      site = await testSite();
      const [a, b] = await two();
      if (isNew) await b.chooseCover(1);
      await a.delete(1);
      await a.lib.db.batch([restoredStatement]);
      const asked = await a.sync();
      if (asked.kind !== 'after-restore') throw new Error(asked.kind);
      await a.sync({ choice: { question: asked.question, take: 'mine' } });
      const outcome = await b.sync();
      expect(outcome).toMatchObject(
        isNew ? { kind: 'ask-generation', unsent: true } : { kind: 'done' },
      );
      if (outcome.kind === 'ask-generation')
        await b.sync({ choice: { question: outcome.question, take: 'add' } });
      expect(await says(b)).toEqual(isNew ? ['B1 trash', 'B2'] : ['B2']);
    }
  });
});

const SEEDS = Number(process.env.SYNC_SEEDS ?? 80);
const FIRST = Number(process.env.SYNC_FIRST ?? 0);

test('random histories: no chosen picture is lost unsaid, and all end with the same', async () => {
  let kept = 0;
  for (let seed = FIRST; seed < FIRST + SEEDS; seed++) kept += await play(seed);
  // Otherwise nothing of this was tried.
  expect(kept).toBeGreaterThan(SEEDS / 10);
}, 120_000);

async function play(seed: number): Promise<number> {
  let state = (seed + 1) * 0x9e3779b9;
  const random = (below: number) => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) % below;
  };
  site = await testSite();
  const devices: Device[] = [];
  for (let i = 0; i < 2 + random(3); i++) devices.push(await newDevice(site.accountId));
  const log: string[] = [];
  const story = () => `seed ${seed}\n${log.join('\n')}`;
  const chosen = new Map(devices.map((one) => [one, new Set<string>()]));
  let kept = 0;

  async function sync(one: Device) {
    const before = await one.books();
    const outcome = await one.sync();
    if (outcome.kind === 'unavailable') return;
    expect(outcome.kind, story()).toBe('done');
    const after = new Map((await one.books()).map((x) => [x.uuid!, x]));
    for (const id of chosen.get(one)!) {
      expect(after.get(id)?.hasCover, story()).toBe(true);
      if (after.get(id)!.deleted && !before.find((x) => x.uuid === id)!.deleted) kept++;
    }
    chosen.get(one)!.clear();
  }

  for (let step = 0; step < 40; step++) {
    site.now += 3_600_000;
    const d = random(devices.length);
    const one = devices[d]!;
    const n = 1 + random(4);
    const mine = (await one.books()).find((x) => x.uuid === uuid(n));
    const did = (text: string) => log.push(`${d} ${text} ${n}`);
    const what = random(12);
    if (what < 5) {
      const wire = random(5);
      if (wire < 2) site.wire = (_, method) => (method === 'PUT' && wire ? 'unanswered' : 'ok');
      did('syncs');
      await sync(one);
      site.wire = () => 'ok';
    } else if (!mine) {
      did('adds');
      await one.add(n);
    } else if (what < 8) {
      did('chooses a cover for');
      await one.chooseCover(n);
      chosen.get(one)!.add(uuid(n));
    } else if (what === 8) {
      did('writes in');
      await one.set(n, 'notes', `t${step}`);
    } else if (what === 9) {
      did('puts in the trash or takes back');
      await one.set(n, 'deleted', mine.deleted ? 0 : 1);
    } else {
      did('deletes');
      await one.delete(n);
      chosen.get(one)!.delete(uuid(n));
    }
  }
  log.push('at the end');
  for (let round = 0; round < 3; round++) for (const one of devices) await sync(one);
  for (const one of devices) {
    expect(await one.sync(), story()).toMatchObject(DONE);
    expect(await one.say(), story()).toBe(await devices[0]!.say());
  }
  return kept;
}

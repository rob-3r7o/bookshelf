// A book with a cover is never deleted for good by what an exchange brings: its picture may be the only
// one there is (plans/sync/covers-stored.md, "Protection"). It stays in the trash of this device, and
// nobody else hears of it.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { runAtOnce } from '../../../src/core/helpers/in-slices';
import { restoredStatement } from '../../../src/database/sync-row';
import type { Choice } from '../../../src/logic/sync/exchange';
import { confirmJoin, prepareJoin } from '../../../src/logic/sync/joining';
import { addUnsent, mergeCopies, takeOnline } from '../../../src/logic/sync/merge-copies';
import { canonicalBook, readCopy, type LibraryContent } from '../../../src/logic/sync/online-copy';
import { readSyncState } from '../../../src/logic/sync/sync-state';
import type { Book } from '../../../src/model/book';
import { readCoverOf } from '../../../src/resources/covers';
import { book, uuid } from '../../core/merge/books';
import { newDevice, type Device } from './device';
import { testSite, type TestSite } from './site';

afterEach(() => vi.unstubAllGlobals());

describe('what the three sides say', () => {
  const copy = (books: Book[] = [], gone: number[] = []): LibraryContent => ({
    books,
    goals: [],
    gone: new Map(gone.map((n) => [uuid(n), 7])),
  });
  const mine = book({ id: 5, uuid: uuid(1), title: 'Dune', hasCover: true });
  const own = (one: Book, keptHere: number[] = []) => ({
    books: [one],
    goals: [],
    keptHere: new Set(keptHere),
  });
  const merge = (...what: Parameters<typeof mergeCopies>) => runAtOnce(mergeCopies(...what));

  test.each([
    ['on the shelves', false],
    ['in the trash', true],
  ])('deleted for good elsewhere, here %s', (_, deleted) => {
    const one = mine.copyWith({ deleted });
    const result = merge(copy([one]), own(one), copy([], [1]), 9);
    expect(result.removed).toEqual([]);
    expect([...result.keptHere]).toEqual([5]);
    expect(result.changed.map((b) => [b.id, b.deleted])).toEqual(deleted ? [] : [[5, true]]);
    expect(result.leaving).toEqual(deleted ? [] : [one]);
    // Online it stays deleted.
    expect(result.content).toEqual(copy([], [1]));
    const plain = one.copyWith({ hasCover: false });
    expect(merge(copy([one]), own(plain), copy([], [1]), 9).removed).toEqual([plain]);
  });

  test('from then on nothing is said of it, whatever is known of the deletion', () => {
    const kept = mine.copyWith({ deleted: true });
    for (const base of [copy(), copy([], [1]), copy([mine])])
      for (const theirs of [copy(), copy([], [1])]) {
        const result = merge(base, own(kept, [5]), theirs, 9);
        expect(result).toMatchObject({ added: [], changed: [], removed: [], leaving: [] });
        expect([...result.keptHere]).toEqual([5]);
        expect(result.content).toEqual(theirs);
      }
  });

  test('taken back here it goes to the others; added again there it comes back here', () => {
    const back = merge(copy([], [1]), own(mine, [5]), copy([], [1]), 9);
    expect(back.content).toEqual(copy([mine]));
    expect(back.keptHere.size).toBe(0);
    const kept = mine.copyWith({ deleted: true });
    const there = mine.copyWith({ id: null, hasCover: false, notes: 'again' });
    const again = merge(copy([], [1]), own(kept, [5]), copy([there]), 9);
    expect(again.changed[0]).toMatchObject({ id: 5, deleted: false, hasCover: true });
    expect(again.changed[0]).toMatchObject({ notes: 'again' });
    expect(again.keptHere.size).toBe(0);
    expect(again.content.books[0]!.deleted).toBe(false);
  });

  test('a library that takes the place of this one', () => {
    const other = book({ id: 6, uuid: uuid(2) });
    const here = { ...own(mine), books: [mine, other] };
    const taken = takeOnline(here, copy());
    expect(taken.removed).toEqual([other]);
    expect(taken.leaving).toEqual([mine, other]);
    expect([...taken.keptHere]).toEqual([5]);
    expect(taken.content.books).toEqual([]);
    const added = runAtOnce(addUnsent(copy([mine, other]), here, copy(), 9));
    expect(added.removed).toEqual([other]);
    expect([...added.keptHere]).toEqual([5]);
    expect(added.content).toEqual(copy());
  });
});

describe('on several devices', () => {
  let site: TestSite;
  beforeEach(async () => void (site = await testSite()));
  const DONE = { kind: 'done', sent: false, received: false };
  const says = async (one: Device) =>
    (await one.books()).map(({ title, deleted }) => `${title}${deleted ? ' trash' : ''}`);
  async function two() {
    const [a, b] = [await newDevice(site.accountId), await newDevice(site.accountId)];
    await a.add(1);
    await a.add(2);
    await a.sync();
    await b.sync();
    for (const one of [a, b]) await one.cover(1);
    return [a, b] as const;
  }

  test('the picture stays where nobody deleted it, and the others have it nowhere', async () => {
    const [a, b] = await two();
    await a.delete(1);
    await a.delete(2);
    await a.sync();
    expect(await b.sync()).toMatchObject({ kind: 'done', received: true, sent: false });
    expect(await says(b)).toEqual(['B1 trash']);
    expect(await readCoverOf(b.lib, await b.idOf(1))).not.toBeNull();
    for (const one of [a, b, a, b]) expect(await one.sync()).toMatchObject(DONE);
    expect(await says(a)).toEqual([]);
    // Deleted for good here too: it is really gone.
    await b.delete(1);
    for (const one of [b, a]) expect(await one.sync()).toMatchObject(DONE);
    expect(await says(b)).toEqual([]);
    expect(await b.keptHere()).toEqual([]);
  });

  test('taken back from the trash it is back on all of them', async () => {
    const [a, b] = await two();
    await a.delete(1);
    await a.sync();
    await b.sync();
    await b.set(1, 'deleted', 0);
    await b.sync();
    await a.sync();
    for (const one of [a, b]) expect(await says(one)).toEqual(['B1', 'B2']);
    // And what is done with it now is done everywhere.
    await b.set(1, 'deleted', 1);
    await b.sync();
    await a.sync();
    for (const one of [a, b]) expect(await says(one)).toEqual(['B1 trash', 'B2']);
  });

  test('added again elsewhere and put in the trash there: from then on it is one for all', async () => {
    const [a, b] = await two();
    await a.delete(1);
    await a.sync();
    await b.sync();
    expect(await b.keptHere()).toHaveLength(1);
    await a.add(1, { deleted: true });
    await a.sync();
    await b.sync();
    expect(await b.keptHere()).toEqual([]);
    for (const one of [a, b]) expect(await says(one)).toEqual(['B1 trash', 'B2']);
  });

  test('a library that takes the place of the one online does not bring it back', async () => {
    const [a, b] = await two();
    await a.delete(1);
    await a.sync();
    await b.sync();
    await b.lib.db.batch([restoredStatement]);
    const asked = await b.sync();
    if (asked.kind !== 'after-restore') throw new Error(asked.kind);
    await b.sync({ choice: { question: asked.question, take: 'mine' } });
    const { base } = (await readSyncState(b.lib.db))!;
    expect((await readCopy(base!)).books.map((x) => x.title)).toEqual(['B2']);
    await a.sync();
    expect(await says(a)).toEqual(['B2']);
    expect(await says(b)).toEqual(['B1 trash', 'B2']);
  });

  test('what comes while the database dies after writing is written once', async () => {
    const [a, b] = await two();
    await a.delete(1);
    await a.sync();
    const { batch } = b.lib.db;
    b.lib.db.batch = async (statements) => {
      b.lib.db.batch = batch;
      await batch(statements);
      throw new Error('worker died');
    };
    expect(await b.sync()).toMatchObject({ kind: 'done' });
    expect(await b.sync()).toMatchObject(DONE);
    expect(await says(b)).toEqual(['B1 trash', 'B2']);
  });
});

const SEEDS = Number(process.env.SYNC_SEEDS ?? 80);
const FIRST = Number(process.env.SYNC_FIRST ?? 0);

test('random histories: no picture is lost, and nothing comes back by keeping it', async () => {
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
  const site = await testSite();
  const devices: Device[] = [];
  for (let i = 0; i < 2 + random(3); i++) devices.push(await newDevice(site.accountId));
  const log: string[] = [];
  const story = () => `seed ${seed}\n${log.join('\n')}`;
  /** Books that somebody has deleted for good, and nobody has asked for since. */
  const unwanted = new Set<string>();
  /** Asked for on a device that has not said so yet: a deletion says nothing about that. */
  const unsaid = new Map<Device, Set<string>>();
  /** Deleted, and not said yet: an answer to a question is about the library online, without it. */
  const deletions = new Map<Device, Set<string>>();
  const answered = (one: Device) => deletions.get(one)?.forEach((x) => unwanted.delete(x));
  const wants = (one: Device, n: number) => {
    unwanted.delete(uuid(n));
    unsaid.set(one, (unsaid.get(one) ?? new Set()).add(uuid(n)));
  };
  const pictures = async (one: Device) =>
    new Set((await one.books()).filter((b) => b.hasCover).map((b) => b.uuid!));

  async function sync(one: Device) {
    const before = await pictures(one);
    let outcome = await one.sync();
    for (let i = 0; outcome.kind !== 'done'; i++) {
      if (i > 5) throw new Error(`${outcome.kind}\n${story()}`);
      if (outcome.kind === 'after-restore' || outcome.kind === 'ask-generation') {
        const choices: Choice[] =
          outcome.kind === 'after-restore' && outcome.question.number > 0
            ? ['online', 'mine', 'add']
            : ['add'];
        if (outcome.kind === 'ask-generation') choices.push('online');
        const take = choices[random(choices.length)]!;
        answered(one);
        log.push(`  answers ${take}`);
        // Exactly this library, whatever the others have deleted since.
        if (take === 'mine') for (const { uuid } of await one.books()) unwanted.delete(uuid!);
        outcome = await one.sync({ choice: { question: outcome.question, take } });
      } else if (outcome.kind === 'joining') {
        answered(one);
        // Both together: what is on the shelves here and in the trash there is on the shelves.
        const there = new Set((await readCopy(outcome.online.bytes)).books.map((x) => x.uuid));
        for (const { uuid, deleted } of await one.books())
          if (!deleted && there.has(uuid)) unwanted.delete(uuid!);
        const prepared = await prepareJoin(one.lib, outcome);
        const answers = prepared.merge.matches.suggested;
        await confirmJoin(one.lib, prepared, { answers, goals: 'mine' });
        outcome = await one.sync();
      } else if (outcome.kind === 'unavailable') return;
      else throw new Error(`${outcome.kind}\n${story()}`);
    }
    unsaid.delete(one);
    deletions.delete(one);
    const after = await pictures(one);
    expect(
      [...before].filter((x) => !after.has(x)),
      story(),
    ).toEqual([]);
  }

  for (let step = 0; step < 40; step++) {
    site.now += 3_600_000;
    const d = random(devices.length);
    const one = devices[d]!;
    const n = 1 + random(4);
    const mine = (await one.books()).find((x) => x.uuid === uuid(n));
    const what = random(12);
    const did = (text: string) => log.push(`${d} ${text} ${n}`);
    if (what < 5) {
      const wire = random(5);
      if (wire < 2) site.wire = (_, method) => (method === 'PUT' && wire ? 'unanswered' : 'ok');
      did('syncs');
      await sync(one);
      site.wire = () => 'ok';
    } else if (!mine) {
      did('adds');
      await one.add(n);
      wants(one, n);
      if (random(3)) await one.cover(n);
    } else if (what === 5) {
      did('finds a cover for');
      await one.cover(n);
    } else if (what === 6) {
      did('writes in');
      await one.set(n, 'notes', `t${step}`);
    } else if (what === 7) {
      did(mine.deleted ? 'takes back' : 'puts in the trash');
      await one.set(n, 'deleted', mine.deleted ? 0 : 1);
      if (mine.deleted) wants(one, n);
    } else if (what === 8 && random(3) === 0) {
      did('restores');
      await one.lib.db.batch([restoredStatement]);
    } else if (what > 8) {
      did('deletes');
      // What only this device still had is not what somebody may have added again elsewhere.
      const isLeftOver = (await one.keptHere()).some((x) => x.uuid === uuid(n));
      await one.delete(n);
      if (!isLeftOver && ![...unsaid.values()].some((x) => x.has(uuid(n)))) {
        unwanted.add(uuid(n));
        deletions.set(one, (deletions.get(one) ?? new Set()).add(uuid(n)));
      }
    }
  }
  log.push('at the end');
  for (let round = 0; round < 4; round++) for (const one of devices) await sync(one);
  for (const one of devices)
    expect(await one.sync(), story()).toMatchObject({ sent: false, received: false });

  const { base } = (await readSyncState(devices[0]!.lib.db))!;
  const online = await readCopy(base!);
  let kept = 0;
  for (const one of devices) {
    const mine = await one.keptHere();
    kept += mine.length;
    for (const x of mine) expect(x, story()).toMatchObject({ deleted: true, hasCover: true });
    const ids = new Set(mine.map(({ id }) => id));
    const shared = (await one.books()).filter(({ id }) => !ids.has(id));
    expect(shared.map(canonicalBook), story()).toEqual(online.books.map(canonicalBook));
    // Nobody sees any more what somebody has deleted.
    for (const x of shared)
      if (!x.deleted) expect(unwanted.has(x.uuid!), `${x.title}\n${story()}`).toBe(false);
  }
  return kept;
}

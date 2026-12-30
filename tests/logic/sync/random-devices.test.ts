// Three devices and whatever can happen between them, in any order: at the end all have the same
// library, and no word that somebody typed is gone unless somebody who saw it took it away.
import { afterEach, expect, test, vi } from 'vitest';
import { openEditor } from '../../../src/logic/open-editors';
import { confirmJoin, prepareJoin } from '../../../src/logic/sync/joining';
import { readSyncState, writeSyncStateStatement } from '../../../src/logic/sync/sync-state';
import { genresToString } from '../../../src/model/book-genre';
import type { Book } from '../../../src/model/book';
import { uuid } from '../../core/merge/books';
import { forget, newDevice, type Device } from './device';
import { testSite } from './site';

afterEach(() => vi.unstubAllGlobals());

const SEEDS = Number(process.env.SYNC_SEEDS ?? 60);
const FIRST = Number(process.env.SYNC_FIRST ?? 0);

function randomOf(seed: number) {
  let state = (seed + 1) * 0x9e3779b9;
  return (below: number) => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) % below;
  };
}

const words = (book: Book) =>
  [book.notes, ...book.versions.map(({ values }) => values.notes)].filter(
    (text): text is string => typeof text === 'string',
  );

/** What it keeps of the copy online is broken: that copy alone, or the whole row. Gives which. */
async function damage({ lib }: Device, what: number) {
  const state = (await readSyncState(lib.db))!;
  if (what === 0 || !state.base) {
    await lib.db.batch([{ sql: "UPDATE web_sync SET seal = 'x'", bind: [] }]);
    return 'row';
  }
  const base = state.base.slice().fill(255, 12, -8);
  await lib.db.batch([writeSyncStateStatement({ ...state, base })]);
  return 'copy';
}

async function play(seed: number, damages = false) {
  const random = randomOf(seed);
  const site = await testSite();
  const devices: Device[] = [];
  const log: string[] = [];
  let clock = 1000;
  for (let i = 0; i < 3; i++) {
    const one = await newDevice(site.accountId);
    one.lib.now = () => ++clock;
    devices.push(one);
  }
  const typed = new Set<string>();
  const forgetWords = (texts: readonly string[]) => texts.forEach((text) => typed.delete(text));
  /** Those that cannot know any more what both come from: they send nothing before they were asked. */
  const lost = new Set<Device>();
  let isOnline = false;
  const checked = async (one: Device, ...what: Parameters<Device['sync']>) => {
    const hasBooks = (await one.books()).length > 0;
    const before = site.requests.length;
    const outcome = await one.sync(...what);
    if (lost.has(one) && isOnline && hasBooks)
      expect(site.requests.slice(before), `seed ${seed}\n${log.join('\n')}`).not.toContain(
        'PUT copy',
      );
    if ((await readSyncState(one.lib.db))!.state === 'ok') lost.delete(one);
    if (outcome.kind === 'done') isOnline ||= outcome.sent || outcome.received;
    return outcome;
  };
  const sync = async (one: Device) => {
    let outcome = await checked(one);
    if (damages && outcome.kind === 'joining') {
      const prepared = await prepareJoin(one.lib, outcome);
      const answers = prepared.merge.matches.suggested;
      await confirmJoin(one.lib, prepared, { answers, goals: 'mine' });
      lost.delete(one);
      log.push('  and compares');
      outcome = await checked(one);
    }
    if (!['done', 'unavailable'].includes(outcome.kind)) throw new Error(outcome.kind);
  };
  /** By itself (auto-sync.ts): cut off, or beside a dialog that opens, at any request or not at all. */
  const syncItself = async (one: Device) => {
    const { link } = (await readSyncState(one.lib.db))!;
    const ended = new AbortController();
    let left = random(4);
    const what = random(3);
    let close: (() => void) | undefined;
    site.before = () => {
      if (left-- !== 0) return;
      if (what === 0) ended.abort();
      else if (what === 1) close = openEditor();
    };
    const mayJoin = () => random(3) > 0;
    // Sometimes the device has asked enough for the day, wherever it is.
    let asks = random(4) ? 99 : random(4);
    const mayAsk = () => asks-- > 0;
    const before = await one.say();
    const outcome = await checked(one, { itself: { link, mayAsk, mayJoin }, signal: ended.signal });
    site.before = () => undefined;
    const ends = ['done', 'unavailable', 'too-many', ...(damages ? ['joining'] : [])];
    if (!ends.includes(outcome.kind)) throw new Error(outcome.kind);
    // Under an open dialog nothing has changed.
    if (close && left === -1 && outcome.kind === 'unavailable')
      expect(await one.say()).toBe(before);
    close?.();
    return `${['cut off', 'dialog', ''][what]} ${outcome.kind}`;
  };
  for (let step = 0; step < 30; step++) {
    const d = random(3);
    const one = devices[d]!;
    const n = 1 + random(2);
    if (damages && random(6) === 0) {
      const what = await damage(one, random(2));
      if (what === 'row') lost.add(one);
      site.now += 86_400_000; // Ten new names a day are all that the server gives.
      log.push(`${d} is damaged: ${what}`);
    }
    const mine = (await one.books()).find((book) => book.uuid === uuid(n));
    const what = random(13);
    if (what > 9) {
      log.push(`${d} syncs itself: ${await syncItself(one)}`);
    } else if (what < 4) {
      const answer = random(4);
      if (answer < 2)
        site.wire = (_path, method) =>
          method !== 'PUT' ? 'ok' : answer === 0 ? 'unanswered' : 'lost';
      log.push(`${d} syncs ${['unanswered', 'lost'][answer] ?? ''}`);
      await sync(one);
      site.wire = () => 'ok';
    } else if (what < 5) {
      log.push(`${d} is forgotten`);
      await forget(one);
    } else if (!mine) {
      const notes = `t${step}`;
      log.push(`${d} adds ${n} ${notes}`);
      await one.add(n, { notes });
      typed.add(notes);
    } else if (what < 7) {
      log.push(`${d} deletes ${n}`);
      forgetWords(words(mine));
      await one.delete(n);
    } else if (what < 9) {
      const notes = `t${step}`;
      log.push(`${d} types ${n} ${notes} over ${mine.notes}`);
      if (mine.notes !== null) forgetWords([mine.notes]);
      await one.set(n, 'notes', notes);
      typed.add(notes);
    } else if (random(2) === 0) {
      const genre = (['g:fantasy', 'c:Epic', 'c:epic'] as const)[random(3)]!;
      const has = mine.genres.includes(genre);
      log.push(`${d} ${has ? 'without' : 'with'} ${genre} ${n}`);
      const genres = has ? mine.genres.filter((each) => each !== genre) : [...mine.genres, genre];
      await one.set(n, 'bs_genres', genresToString(genres));
    } else {
      log.push(`${d} pages ${n}`);
      await one.set(n, 'pages', 100 + step);
    }
  }
  for (let round = 0; round < 3; round++) for (const one of devices) await sync(one);
  const says = await Promise.all(devices.map((one) => one.say()));
  const story = `seed ${seed}\n${log.join('\n')}`;
  expect(new Set(says).size, story).toBe(1);
  const left = new Set((await devices[0]!.books()).flatMap(words));
  expect(
    [...typed].filter((text) => !left.has(text)),
    story,
  ).toEqual([]);
}

test('nothing is lost, and all end with the same', { timeout: 60_000 }, async () => {
  for (let seed = FIRST; seed < FIRST + SEEDS; seed++) await play(seed);
});

test(
  'the same with what a device keeps of the copy online broken now and then',
  { timeout: 60_000 },
  async () => {
    for (let seed = FIRST; seed < FIRST + SEEDS; seed++) await play(seed, true);
  },
);

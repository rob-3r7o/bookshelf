// Two to four devices and whatever can happen between them, in any order, with the real server: no
// picture is ever replaced but by one that a reader chose after it, or by an answer; at the end all
// have the same but for what is written down as an exception; and then nobody asks anything more. In
// two accounts, with a second tab that does something in the middle of a round, and with questions that
// are answered long after they were shown.
import { afterEach, expect, test, vi } from 'vitest';
import { digestOf } from '../../../../server/cover-bundle';
import { BackupError } from '../../../../src/core/helpers/backup/backup-general';
import { mergeBackup, prepareMerge } from '../../../../src/core/helpers/backup/backup-merge';
import { readBundle } from '../../../../server/cover-bundle';
import { createBackup } from '../../../../src/core/helpers/backup/backup-export';
import { restoreBackup } from '../../../../src/core/helpers/backup/backup-import';
import { isUnsettled, readNow } from '../../../../src/logic/sync/covers/covers-state';
import {
  forgetPairs,
  switchCoversOff,
  type CoverPair,
} from '../../../../src/logic/sync/covers/covers-switch';
import { listCovers } from '../../../../src/logic/sync/covers/covers-api';
import { confirmJoin, prepareJoin } from '../../../../src/logic/sync/joining';
import { readSyncState } from '../../../../src/logic/sync/sync-state';
import { BooksChangedError } from '../../../../src/resources/still-as-shown';
import { cleanupCoverGenerations } from '../../../../src/resources/storage-cleanup';
import { uuid } from '../../../core/merge/books';
import { testSite } from '../site';
import { newCoverDevice, picture, wordOf, type CoverDevice } from './covers-device';

afterEach(() => vi.unstubAllGlobals());

const SEEDS = Number(process.env.SYNC_SEEDS ?? 40);
const FIRST = Number(process.env.SYNC_FIRST ?? 0);
const BOOKS = 3;

test('random histories', { timeout: 120_000 }, async () => {
  const did = new Map<string, number>();
  for (let seed = FIRST; seed < FIRST + SEEDS; seed++) await play(seed, did);
  if (process.env.SYNC_SEEDS) console.log(Object.fromEntries(did));
  // Otherwise this would prove little.
  for (const what of ['restored between', 'merged between', 'too old'])
    expect(did.get(what) ?? 0, what).toBeGreaterThan(SEEDS / 20);
  expect(did.get('outdated') ?? 0).toBeGreaterThan(SEEDS / 50);
  for (const what of ['replaced', 'fetched', 'asked', 'crashed', 'moved', 'in between', 'too late'])
    expect(did.get(what) ?? 0, what).toBeGreaterThan(SEEDS / 10);
});

async function play(seed: number, did: Map<string, number>) {
  let state = (seed + 1) * 0x9e3779b9;
  const random = (below: number) => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) % below;
  };
  const count = (what: string) => did.set(what, (did.get(what) ?? 0) + 1);
  const site = await testSite();
  const log: string[] = [];
  const story = () => `seed ${seed}\n${log.join('\n')}`;
  const devices: CoverDevice[] = [];
  for (let i = 0; i < 2 + random(3); i++) devices.push(await newCoverDevice(site.accountId));
  for (let n = 1; n <= BOOKS; n++) await devices[0]!.add(n);
  for (const one of devices) await one.switchOn();
  const names = new Map<string, string>([[site.accountId, 'ann']]);
  names.set(await site.signIn('bob'), 'bob');
  /** The server sees who acts now. */
  const as = (one: CoverDevice) => site.signIn(names.get(one.accountId)!);

  /** Which picture may take the place of which, and why: chosen after it, or answered. */
  interface Reason {
    one: CoverDevice;
    /** The picture that comes there, online or here. */
    word: string;
    where: 'online' | 'here';
    isUsed: boolean;
  }
  const mayReplace = new Map<string, Set<Reason>>();
  const reasons = new Set<Reason>();
  const allow = (reason: Omit<Reason, 'isUsed'>, before: Iterable<string>) => {
    const mine = { ...reason, isUsed: false };
    reasons.add(mine);
    for (const word of before) {
      if (word === mine.word) continue;
      const pair = `${word}>${mine.word}`;
      mayReplace.set(pair, (mayReplace.get(pair) ?? new Set()).add(mine));
    }
  };
  // It counts from when the picture leaves; whether it arrives nobody may know.
  const { fetch } = globalThis;
  vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
    if (init.method === 'PUT' && path.endsWith('covers'))
      for (const { bytes } of readBundle(init.body as Uint8Array<ArrayBuffer>)!)
        for (const reason of reasons)
          if (reason.where === 'online' && reason.word === wordOf(bytes)) reason.isUsed = true;
    return fetch(path, init);
  });
  /** What was chosen or answered, and not done by then, was about the library of before. */
  const libraries = new Map<CoverDevice, number>();
  const noteLibrary = async (one: CoverDevice) => {
    const now = (await readNow(one.lib.db))!.identity.library;
    if (libraries.get(one) === now) return;
    if (libraries.has(one)) log.push('  another library');
    libraries.set(one, now);
    for (const reason of reasons) {
      if (reason.one !== one || reason.isUsed) continue;
      count('too old');
      reasons.delete(reason);
      for (const [pair, all] of mayReplace)
        if (all.delete(reason) && all.size === 0) mayReplace.delete(pair);
    }
  };
  /** What each device has ever had for a book. */
  const had = new Map<CoverDevice, Map<number, Set<string>>>();
  const words = new Map<string, string>();
  const bookOf = new Map<string, number>();
  const hadOf = (one: CoverDevice, n: number) => {
    const mine = had.get(one) ?? new Map<number, Set<string>>();
    had.set(one, mine);
    const all = mine.get(n) ?? new Set<string>();
    mine.set(n, all);
    return all;
  };
  const made = async (word: string, n: number) => {
    words.set(await digestOf(picture(word)), word);
    bookOf.set(word, n);
  };
  // Also what comes and goes while nobody looks.
  for (const one of devices) {
    const { covers } = one.lib;
    const writeFile = covers.writeFile.bind(covers);
    covers.writeFile = (generation, name, bytes) => {
      const word = wordOf(bytes)!;
      hadOf(one, bookOf.get(word)!).add(word);
      for (const reason of reasons)
        if (reason.where === 'here' && reason.one === one && reason.word === word)
          reason.isUsed = true;
      return writeFile(generation, name, bytes);
    };
  }
  const isAfter = (from: string, to: string) => {
    const seen = new Set([from]);
    for (const at of seen)
      for (const pair of mayReplace.keys()) {
        const [before, after] = pair.split('>');
        if (before === at) seen.add(after!);
      }
    return seen.has(to);
  };
  const seen = async (one: CoverDevice) => {
    const now = new Map<number, string | null>();
    const books = new Set((await one.books()).map((x) => x.uuid));
    for (let n = 1; n <= BOOKS; n++) {
      if (!books.has(uuid(n))) continue;
      const word = await one.word(n);
      now.set(n, word);
      if (word) hadOf(one, n).add(word);
    }
    return now;
  };
  const online = async (one: CoverDevice) => {
    const { device } = (await readSyncState(one.lib.db))!;
    const { epoch } = (await one.state())!;
    const list = await listCovers({ accountId: one.accountId, device: device! }, epoch);
    return list.kind === 'ok' ? list.covers : null;
  };

  async function books(one: CoverDevice) {
    const isDone = await syncedBooks(one);
    await noteLibrary(one);
    return isDone;
  }
  /** What it kept of the copy online is damaged: both are brought together anew, all else stays. */
  async function rejoin(one: CoverDevice) {
    count('rejoined');
    await one.lib.db.batch([{ sql: "UPDATE web_sync SET base = x'00' WHERE base IS NOT NULL" }]);
    return books(one);
  }
  async function syncedBooks(one: CoverDevice) {
    let asked = 0;
    for (let outcome = await one.syncBooks(); outcome.kind !== 'done';) {
      if (outcome.kind === 'unavailable') return false;
      if (outcome.kind === 'joining') {
        const prepared = await prepareJoin(one.lib, outcome);
        const answers = prepared.merge.matches.suggested;
        await confirmJoin(one.lib, prepared, { answers, goals: 'mine' });
        log.push('  joins');
        outcome = await one.syncBooks();
        continue;
      }
      if (outcome.kind !== 'after-restore' && outcome.kind !== 'ask-generation')
        throw new Error(`${outcome.kind}\n${story()}`);
      if (++asked > 10) throw new Error(`asked for ever: ${outcome.kind}\n${story()}`);
      // Where nothing is online yet, a restored library can only be added.
      const isAdded = outcome.kind === 'ask-generation' || outcome.question.number === 0;
      const other = isAdded ? 'add' : 'mine';
      const take = outcome.question.number > 0 && random(2) ? 'online' : other;
      outcome = await one.sync({ choice: { question: outcome.question, take } });
    }
    return true;
  }
  /** `fails`: the database dies at one of its writes, before it is done or after. */
  async function round(one: CoverDevice, fails = false, isBetween = false) {
    const before = await seen(one);
    let requests = isBetween ? 1 + random(3) : 0;
    let beside: Promise<void> | undefined;
    isOwnDoing = false;
    if (isBetween)
      site.before = async (path) => {
        if (!path.includes('covers') || --requests !== 0) return;
        site.before = () => undefined;
        count('in between');
        // The request waits for it, or both go on, step by step as the library lock lets them.
        if (random(2)) await inOtherTab(one);
        else beside = inOtherTab(one);
      };
    const { batch } = one.lib.db;
    let left = fails ? random(6) : -1;
    const isAfterwards = random(2) === 0;
    one.lib.db.batch = async (statements) => {
      if (left-- !== 0) return batch(statements);
      if (isAfterwards) await batch(statements);
      count('crashed');
      throw new Error('worker died');
    };
    const end = await one.syncAll().catch((error: Error) => {
      if (!fails || error.message !== 'worker died') throw error;
      return null;
    });
    await beside;
    one.lib.db.batch = batch;
    site.before = () => undefined;
    log.push(`  ${end?.kind ?? 'nothing'}`);
    const after = await seen(one);
    for (const [n, word] of before) {
      const now = after.get(n);
      if (now === word || now === undefined) continue;
      // What the others get of that is still checked.
      if (isOwnDoing) continue;
      if (word === null) count('fetched');
      else {
        count('replaced');
        expect(now !== null && isAfter(word, now), `${n}: ${word} -> ${now}\n${story()}`).toBe(
          true,
        );
      }
    }
    return end;
  }
  type How = 'use-online' | 'use-mine' | 'left';
  /** The question as it is on the screen, with the two pictures. */
  interface Shown {
    pairs: CoverPair[];
    pictures: { mine: string; other: string }[];
  }
  const screens = new Map<CoverDevice, Shown>();
  async function show(one: CoverDevice) {
    const there = await online(one);
    const shown: Shown = { pairs: [], pictures: [] };
    const pairs = await one.pairs();
    // As the screen does it: what is about another picture than the one online is taken back.
    const revOf = ({ uuid, rev }: CoverPair) => there?.get(uuid)?.rev ?? rev;
    const old = pairs.filter((pair) => revOf(pair) !== pair.rev);
    if (old.length > 0) {
      count('outdated');
      log.push('  questions are outdated');
      await forgetPairs(one.lib, old, Math.max(...old.map(revOf)));
    }
    for (const pair of pairs) {
      const row = there?.get(pair.uuid);
      const mine = await one.word([1, 2, 3].find((i) => uuid(i) === pair.uuid)!);
      if (row?.rev !== pair.rev || !mine) continue;
      shown.pairs.push(pair);
      shown.pictures.push({ mine, other: words.get(row.digest)! });
    }
    if (shown.pairs.length > 0) screens.set(one, shown);
  }
  /** What the reader says is about the pictures that he saw, whatever is there by now. */
  async function answer(one: CoverDevice) {
    const shown = screens.get(one);
    if (!shown) return;
    screens.delete(one);
    count('asked');
    const how: How = (['use-online', 'use-mine', 'left'] as const)[random(3)]!;
    const counted = await one.answer(how, shown.pairs);
    for (const { mine, other } of counted > 0 ? shown.pictures : []) {
      if (how === 'use-online') allow({ one, word: other, where: 'here' }, [mine]);
      if (how === 'use-mine') allow({ one, word: mine, where: 'online' }, [other]);
    }
    if (counted < shown.pairs.length) count('too late');
    log.push(`  answers ${how}: ${counted} of ${shown.pairs.length}`);
  }
  async function choose(one: CoverDevice, n: number, word: string) {
    log.push(`  chooses ${word} for ${n}`);
    await made(word, n);
    // Refused when the book has changed since the form was opened: then nothing was chosen.
    await one.choose(n, word).catch((error: Error) => {
      if (!(error instanceof BooksChangedError)) throw error;
      log.push('  too late');
    });
    allow({ one, word, where: 'online' }, hadOf(one, n));
  }
  const backups = new Map<CoverDevice, Uint8Array>();
  let tabs = 0;
  let isOvertaking = false;
  /** During the round this device itself has put other pictures here: a restore, a merge, or one it found. */
  let isOwnDoing = false;
  /** Another device puts a newer one in the place of one that is asked, and the reader looks just then. */
  async function overtakeQuestion(one: CoverDevice) {
    const [pair] = await one.pairs();
    const other = devices.find((x) => x !== one && x.accountId === one.accountId);
    const n = pair && [1, 2, 3].find((i) => uuid(i) === pair.uuid);
    if (!other || !n || !(await books(other)) || !(await seen(other)).has(n)) return;
    log.push('  another device');
    await choose(other, n, `o${tabs++}`);
    await other.syncAll();
    await show(one);
  }
  async function inOtherTab(one: CoverDevice) {
    log.push('  in another tab');
    if (isOvertaking) return overtakeQuestion(one);
    const now = await seen(one);
    const n = 1 + random(BOOKS);
    const what = random(8);
    // One from before, or of just now.
    const backup = async () => backups.get(one) ?? (await createBackup(one.lib)).bytes;
    if (what === 0 && now.has(n)) await choose(one, n, `t${tabs++}`);
    else if (what === 1) await books(one);
    else if (what === 2) {
      log.push('  the switch off and on');
      await switchCoversOff(one.lib);
      await one.switchOn();
    } else if (what === 3) {
      log.push('  restores');
      isOwnDoing = true;
      count('restored between');
      await restoreBackup(one.lib, await backup());
      await books(one);
    } else if (what === 4) {
      log.push('  merges');
      isOwnDoing = true;
      count('merged between');
      const prepared = await prepareMerge(one.lib, { name: 'a.backup', bytes: await backup() });
      const choices = { answers: prepared.matches.suggested, goals: 'mine' } as const;
      await mergeBackup(one.lib, prepared, choices, { skipSafetyCopy: true }).catch(
        (error: unknown) => {
          if (!(error instanceof BackupError) || error.code !== 'library-changed') throw error;
        },
      );
      await books(one);
    } else if (what === 5 && now.has(n)) {
      const word = `u${tabs++}`;
      log.push(`  finds ${word} for ${n}`);
      isOwnDoing = true;
      await made(word, n);
      await one.find(n, word);
    } else if (what === 6) {
      log.push('  is damaged');
      await rejoin(one);
    } else await answer(one);
  }

  for (let step = 0; step < 45; step++) {
    site.now += 6 * 3_600_000;
    const d = random(devices.length);
    const one = devices[d]!;
    await as(one);
    const n = 1 + random(BOOKS);
    const now = await seen(one);
    const note = (text: string) => log.push(`${d} ${text}`);
    const what = random(23);
    if (what < 8) {
      const wire = random(6);
      note(`syncs ${['with a lost answer', 'and crashes'][wire] ?? ''}`);
      if (!(await books(one))) continue;
      if (wire === 0) {
        let left = random(3);
        site.wire = (path) => (path.includes('covers') && left-- === 0 ? 'unanswered' : 'ok');
      }
      await round(one, wire === 1, wire > 1 && random(3) === 0);
      site.wire = () => 'ok';
      if (random(3) === 0 && (await one.pairs()).length > 0) {
        // Something for the next round to fetch, in the middle of which the question becomes an old one.
        const other = devices.find((x) => x !== one && x.accountId === one.accountId);
        note('has another device before it');
        const asked = new Set((await one.pairs()).map((pair) => pair.uuid));
        if (other && (await books(other)))
          for (const i of (await seen(other)).keys())
            if (!asked.has(uuid(i))) await choose(other, i, `g${step}-${i}`);
        await other?.syncAll();
        if (!(await books(one))) continue;
        isOvertaking = true;
        const before = did.get('outdated');
        await round(one, false, true);
        isOvertaking = false;
        const state = await one.state();
        const there = did.get('outdated') === before ? null : await online(one);
        // Seen to be an old one: it is looked at again, or asked about what is there now.
        if (there && state?.isOn && !isUnsettled(state))
          for (const pair of await one.pairs())
            expect(there.get(pair.uuid)?.rev, `${pair.title}\n${story()}`).toBe(pair.rev);
      }
      // Often it stays open while other things happen.
      if (!screens.has(one) && random(2)) await show(one);
      if (random(4) === 0) await answer(one);
    } else if (what < 12) {
      if (!now.has(n)) continue;
      note('');
      await choose(one, n, `c${step}`);
    } else if (what < 14) {
      if (!now.has(n)) continue;
      const word = `f${step}`;
      note(`finds ${word} for ${n}`);
      await made(word, n);
      await one.find(n, word);
    } else if (what === 14) {
      if (!now.get(n)) continue;
      note(`takes away that of ${n}`);
      await one.takeAway(n);
    } else if (what === 15) {
      note(now.has(n) ? `deletes ${n}` : `adds ${n}`);
      if (now.has(n)) await one.delete(n);
      else await one.add(n);
    } else if (what === 16) {
      const backup = backups.get(one);
      if (backup) {
        note('restores');
        await restoreBackup(one.lib, backup);
        await noteLibrary(one);
        backups.delete(one);
      } else backups.set(one, (await createBackup(one.lib)).bytes);
    } else if (what === 17) {
      note('loses its files');
      one.lib.covers.files.clear();
      await cleanupCoverGenerations(one.lib);
    } else if (what === 18 && random(3) === 0) {
      note('deletes the covers online');
      if (random(2)) site.wire = (path) => (path.endsWith('clear') ? 'unanswered' : 'ok');
      await books(one);
      await one.deleteOnline();
      site.wire = () => 'ok';
    } else if (what === 19) {
      const other = [...names.keys()].find((id) => id !== one.accountId)!;
      note(`goes on with ${names.get(other)}`);
      await one.moveTo(other);
      await as(one);
      if (await books(one)) await one.switchOn();
      count('moved');
    } else if (what >= 22 && random(3) === 0) {
      note('is damaged');
      await rejoin(one);
    } else if (what >= 20) {
      note('looks at what was asked');
      await answer(one);
    } else if (!(await one.state())?.isOn) {
      note('switches it on again');
      if (await books(one)) await one.switchOn();
    }
  }

  log.push('at the end');
  for (let i = 0; i < 4; i++)
    for (const one of devices) {
      site.now += 3_600_000;
      await as(one);
      expect(await books(one)).toBe(true);
      if (!(await one.state())?.isOn) await one.switchOn();
      const end = await round(one);
      if (end && end.kind !== 'done') expect(end.kind, story()).toBe('off');
    }
  for (const one of devices) {
    await as(one);
    await one.syncBooks();
    site.requests = [];
    expect(await one.syncAll(), story()).toBeNull();
    expect(site.requests, story()).toEqual(['GET head']);
    const there = (await online(one))!;
    for (const here of await one.entries()) {
      const row = there.get(here.uuid);
      if (here.token === null) {
        if (row) expect(here.removed, `${here.title}\n${story()}`).toBe(true);
      } else if (!here.note) {
        expect(here.own?.digest, `${here.title}\n${story()}`).toBe(row?.digest);
      } else expect(['question', 'left'], story()).toContain(here.note.kind);
    }
  }
}

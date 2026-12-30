// Two to four devices and whatever can happen between them, in any order, with the real server: no
// picture is ever replaced but by one that a reader chose after it, or by an answer; at the end all
// have the same but for what is written down as an exception; and then nobody asks anything more.
import { afterEach, expect, test, vi } from 'vitest';
import { digestOf } from '../../../../server/cover-bundle';
import { createBackup } from '../../../../src/core/helpers/backup/backup-export';
import { restoreBackup } from '../../../../src/core/helpers/backup/backup-import';
import { listCovers } from '../../../../src/logic/sync/covers/covers-api';
import { readSyncState } from '../../../../src/logic/sync/sync-state';
import { cleanupCoverGenerations } from '../../../../src/resources/storage-cleanup';
import { uuid } from '../../../core/merge/books';
import { testSite } from '../site';
import { newCoverDevice, picture, type CoverDevice } from './covers-device';

afterEach(() => vi.unstubAllGlobals());

const SEEDS = Number(process.env.SYNC_SEEDS ?? 40);
const FIRST = Number(process.env.SYNC_FIRST ?? 0);
const BOOKS = 3;

test('random histories', { timeout: 120_000 }, async () => {
  const did = new Map<string, number>();
  for (let seed = FIRST; seed < FIRST + SEEDS; seed++) await play(seed, did);
  // Otherwise this would prove little.
  for (const what of ['replaced', 'fetched', 'asked', 'crashed'])
    expect(did.get(what) ?? 0, what).toBeGreaterThan(SEEDS / 5);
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

  /** Which picture may take the place of which: chosen after it, or answered. */
  const mayReplace = new Set<string>();
  /** What each device has ever had for a book. */
  const had = new Map<CoverDevice, Map<number, Set<string>>>();
  const words = new Map<string, string>();
  const hadOf = (one: CoverDevice, n: number) => {
    const mine = had.get(one) ?? new Map<number, Set<string>>();
    had.set(one, mine);
    const all = mine.get(n) ?? new Set<string>();
    mine.set(n, all);
    return all;
  };
  const made = async (word: string) => void words.set(await digestOf(picture(word)), word);
  const isAfter = (from: string, to: string) => {
    const seen = new Set([from]);
    for (const at of seen)
      for (const pair of mayReplace) {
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
    const list = await listCovers({ accountId: site.accountId, device: device! }, epoch);
    return list.kind === 'ok' ? list.covers : null;
  };

  async function books(one: CoverDevice) {
    for (let outcome = await one.syncBooks(); outcome.kind !== 'done';) {
      if (outcome.kind === 'unavailable') return false;
      if (outcome.kind !== 'after-restore' && outcome.kind !== 'ask-generation')
        throw new Error(`${outcome.kind}\n${story()}`);
      const other = outcome.kind === 'ask-generation' ? 'add' : 'mine';
      const take = outcome.question.number > 0 && random(2) ? 'online' : other;
      outcome = await one.sync({ choice: { question: outcome.question, take } });
    }
    return true;
  }
  /** `fails`: the database dies at one of its writes, before it is done or after. */
  async function round(one: CoverDevice, fails = false) {
    const before = await seen(one);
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
    one.lib.db.batch = batch;
    log.push(`  ${end?.kind ?? 'nothing'}`);
    const after = await seen(one);
    for (const [n, word] of before) {
      const now = after.get(n);
      if (now === word || now === undefined) continue;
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
  async function answer(one: CoverDevice, how: 'use-online' | 'use-mine' | 'left') {
    const pairs = await one.pairs();
    if (pairs.length === 0) return;
    const there = await online(one);
    count('asked');
    for (const { uuid: id, rev } of pairs) {
      const n = [1, 2, 3].find((i) => uuid(i) === id)!;
      const row = there?.get(id);
      const mine = await one.word(n);
      if (!row || row.rev !== rev || !mine) continue;
      const other = words.get(row.digest)!;
      if (how === 'use-online') mayReplace.add(`${mine}>${other}`);
      if (how === 'use-mine') mayReplace.add(`${other}>${mine}`);
    }
    log.push(`  answers ${how}`);
    await one.answer(how, pairs);
  }

  const backups = new Map<CoverDevice, Uint8Array>();
  for (let step = 0; step < 45; step++) {
    site.now += 6 * 3_600_000;
    const d = random(devices.length);
    const one = devices[d]!;
    const n = 1 + random(BOOKS);
    const now = await seen(one);
    const note = (text: string) => log.push(`${d} ${text}`);
    const what = random(20);
    if (what < 8) {
      const wire = random(6);
      note(`syncs ${['with a lost answer', 'and crashes'][wire] ?? ''}`);
      if (!(await books(one))) continue;
      if (wire === 0) {
        let left = random(3);
        site.wire = (path) => (path.includes('covers') && left-- === 0 ? 'unanswered' : 'ok');
      }
      await round(one, wire === 1);
      site.wire = () => 'ok';
      if (random(2)) await answer(one, (['use-online', 'use-mine', 'left'] as const)[random(3)]!);
    } else if (what < 12) {
      if (!now.has(n)) continue;
      const word = `c${step}`;
      note(`chooses ${word} for ${n}`);
      await made(word);
      for (const before of hadOf(one, n)) mayReplace.add(`${before}>${word}`);
      await one.choose(n, word);
    } else if (what < 14) {
      if (!now.has(n)) continue;
      const word = `f${step}`;
      note(`finds ${word} for ${n}`);
      await made(word);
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
    } else if (!(await one.state())!.isOn) {
      note('switches it on again');
      if (await books(one)) await one.switchOn();
    }
  }

  log.push('at the end');
  for (let i = 0; i < 4; i++)
    for (const one of devices) {
      site.now += 3_600_000;
      expect(await books(one)).toBe(true);
      if (!(await one.state())!.isOn) await one.switchOn();
      const end = await round(one);
      if (end && end.kind !== 'done') expect(end.kind, story()).toBe('off');
    }
  for (const one of devices) {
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

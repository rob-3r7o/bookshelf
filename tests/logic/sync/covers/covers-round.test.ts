// Whole devices with their covers, each with its own database and files, and the real server between them.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { writeBundle } from '../../../../server/cover-bundle';
import { MAX_COVER_BYTES, MAX_COVERS_SENT_PER_DAY } from '../../../../server/sync-protocol';
import { withLibraryLock } from '../../../../src/core/helpers/backup/backup-general';
import { createBackup } from '../../../../src/core/helpers/backup/backup-export';
import { restoreBackup } from '../../../../src/core/helpers/backup/backup-import';
import { LAST_IMPORT_KEY } from '../../../../src/database/last-import';
import { openEditor } from '../../../../src/logic/open-editors';
import { isUnsettled } from '../../../../src/logic/sync/covers/covers-state';
import { switchCoversOff } from '../../../../src/logic/sync/covers/covers-switch';
import {
  newSyncState,
  stopSyncStatement,
  writeSyncStateStatement,
} from '../../../../src/logic/sync/sync-state';
import { cleanupCoverGenerations } from '../../../../src/resources/storage-cleanup';
import { uuid } from '../../../core/merge/books';
import { testSite, type TestSite } from '../site';
import { newCoverDevice, picture, type CoverDevice } from './covers-device';

let site: TestSite;
beforeEach(async () => void (site = await testSite()));
afterEach(() => vi.unstubAllGlobals());

const DONE = { kind: 'done' };
const aboutCovers = () => site.requests.filter((request) => request.includes('covers'));

/** Devices with the books 1 to `books`, and the switch on. */
async function devices(count: number, books = 2): Promise<CoverDevice[]> {
  const all: CoverDevice[] = [];
  for (let i = 0; i < count; i++) all.push(await newCoverDevice(site.accountId));
  for (let n = 1; n <= books; n++) await all[0]!.add(n);
  for (const one of all) await one.switchOn();
  return all;
}
/** Two that both have "first" on book 1. */
async function agreedPair() {
  const [a, b] = (await devices(2)) as [CoverDevice, CoverDevice];
  await a.find(1, 'first');
  for (const one of [a, b]) expect(await one.syncAll()).toEqual(DONE);
  expect(await b.word(1)).toBe('first');
  return [a, b] as const;
}
/** Nobody asks anything about covers any more. */
async function areIdle(...all: CoverDevice[]) {
  for (const one of all) await one.syncAll();
  site.requests = [];
  for (const one of all) {
    expect(await one.syncAll()).toBeNull();
    expect(isUnsettled((await one.state())!, one.head!)).toBe(false);
  }
  expect(aboutCovers()).toEqual([]);
}

test('a picture goes to the other device as it is, and then nobody asks any more', async () => {
  const [a, b] = (await devices(2, 3)) as [CoverDevice, CoverDevice];
  await a.find(1, 'one');
  await b.find(3, 'three');
  await a.syncAll();
  await b.syncAll();
  await a.syncAll();
  for (const one of [a, b]) expect(await one.words()).toEqual(['one', null, 'three']);
  const [first] = await b.books();
  expect(first).toMatchObject({ hasCover: true, blurHash: 'hash' });
  await areIdle(a, b);
  // The books have not changed by it.
  expect(await b.syncBooks()).toMatchObject({ kind: 'done', sent: false, received: false });
});

test('one that the reader chose takes the place of the other everywhere', async () => {
  const [a, b] = await agreedPair();
  await b.choose(1, 'second');
  await b.syncAll();
  await a.syncAll();
  for (const one of [a, b]) expect(await one.word(1)).toBe('second');
  await areIdle(a, b);
});

test('one that only the app found takes the place of none: it is asked', async () => {
  const [a, b] = await agreedPair();
  await b.find(1, 'found');
  expect(await b.syncAll()).toEqual(DONE);
  expect(await b.pairs()).toMatchObject([{ title: 'B1' }]);
  await a.syncAll();
  expect(await a.word(1)).toBe('first');
  expect(await b.word(1)).toBe('found');
  await areIdle(a, b);
});

test('chosen on both: the second to come is asked, and nothing is lost', async () => {
  const [a, b] = await agreedPair();
  await a.choose(1, 'from a');
  await b.choose(1, 'from b');
  await a.syncAll();
  await b.syncAll();
  expect([await a.word(1), await b.word(1)]).toEqual(['from a', 'from b']);
  expect(await b.pairs()).toHaveLength(1);
  await areIdle(a, b);
});

describe('the three answers', () => {
  async function asked() {
    const [a, b] = await agreedPair();
    await b.find(1, 'other');
    await b.syncAll();
    return [a, b] as const;
  }
  test('those online', async () => {
    const [a, b] = await asked();
    expect(await b.answer('use-online')).toBe(1);
    await b.syncAll();
    for (const one of [a, b]) expect(await one.word(1)).toBe('first');
    await areIdle(a, b);
  });
  test('those of this device', async () => {
    const [a, b] = await asked();
    expect(await b.answer('use-mine')).toBe(1);
    await b.syncAll();
    await a.syncAll();
    for (const one of [a, b]) expect(await one.word(1)).toBe('other');
    await areIdle(a, b);
  });
  test('leave them: no traffic, until one of the two changes; and it can be answered later', async () => {
    const [a, b] = await asked();
    expect(await b.answer('left')).toBe(1);
    await areIdle(a, b);
    expect(await b.pairs()).toEqual([]);
    expect(await b.pairs(['left'])).toHaveLength(1);
    await a.choose(1, 'newer');
    await a.syncAll();
    await b.syncAll();
    expect(await b.pairs()).toHaveLength(1);
    expect(await b.word(1)).toBe('other');
  });
  test('an answer to what was shown before counts for nothing', async () => {
    const [a, b] = await asked();
    const shown = await b.pairs();
    await a.choose(1, 'newer');
    await a.syncAll();
    await b.syncAll();
    expect(await b.answer('use-online', shown)).toBe(0);
    const again = await b.pairs();
    await b.find(1, 'and another');
    expect(await b.answer('use-mine', again)).toBe(0);
    await b.syncAll();
    expect(await b.word(1)).toBe('and another');
    expect(await a.word(1)).toBe('newer');
  });
  test('it was answered, and then the other device chose one that nobody here has seen', async () => {
    for (const answer of ['use-online', 'use-mine'] as const) {
      site = await testSite();
      const [a, b] = await asked();
      await b.answer(answer);
      await a.choose(1, 'unseen');
      await a.syncAll();
      await b.syncAll();
      expect([await a.word(1), await b.word(1)]).toEqual(['unseen', 'other']);
      expect(await b.pairs()).toHaveLength(1);
    }
  });
});

describe('taken away here', () => {
  test('it stays away here, and there it stays', async () => {
    const [a, b] = await agreedPair();
    await b.takeAway(1);
    await b.syncAll();
    await a.syncAll();
    expect([await a.word(1), await b.word(1)]).toEqual(['first', null]);
    await a.choose(1, 'second');
    await a.syncAll();
    await b.syncAll();
    expect(await b.word(1)).toBeNull();
    expect((await b.entry(1)).note).toMatchObject({ kind: 'removed' });
    await areIdle(a, b);
  });
  test('also after a merge that brings none; one that is chosen later is sent', async () => {
    const [a, b] = await agreedPair();
    await b.takeAway(1);
    // As a merge writes a book that it leaves without a cover.
    await b.set(1, 'notes', 'merged');
    await b.syncAll();
    expect(await b.word(1)).toBeNull();
    await b.choose(1, 'again');
    await b.syncAll();
    await a.syncAll();
    expect(await a.word(1)).toBe('again');
    await areIdle(a, b);
  });
  test('a file that got lost is no wish: it is fetched again', async () => {
    const [a, b] = await agreedPair();
    b.lib.covers.files.clear();
    await cleanupCoverGenerations(b.lib);
    expect(await b.word(1)).toBeNull();
    await b.syncAll();
    expect(await b.word(1)).toBe('first');
    await areIdle(a, b);
  });
});

describe('what cannot go', () => {
  test('too large or not shown by this browser: it stays here, and is not tried again', async () => {
    const [a, b] = (await devices(2)) as [CoverDevice, CoverDevice];
    await a.cover(1, new Uint8Array(MAX_COVER_BYTES + 1));
    await a.find(2, '!strange');
    await a.syncAll();
    expect((await a.entries()).map(({ note }) => note?.kind)).toEqual(['too-big', 'unsupported']);
    expect(site.requests).not.toContain('PUT covers');
    await b.syncAll();
    expect(await b.words()).toEqual([null, null]);
    await areIdle(a, b);
  });
  test('one that this browser cannot show is not written, and not fetched twice', async () => {
    const [a, b] = await agreedPair();
    const canShowAll = { check: () => Promise.resolve({ blurHash: 'x' }) };
    await a.choose(1, '!strange');
    await a.find(2, 'fine');
    await a.round(canShowAll);
    await b.syncAll();
    expect(await b.words()).toEqual(['first', 'fine']);
    expect((await b.entry(1)).note).toMatchObject({ kind: 'unusable' });
    await a.syncBooks();
    site.requests = [];
    expect(await b.syncAll()).toBeNull();
    expect(aboutCovers()).toEqual([]);
    // The next one is another matter.
    await a.choose(1, 'plain');
    await a.syncAll();
    await b.syncAll();
    expect(await b.word(1)).toBe('plain');
  });
  test('no room online: the others go, and those are recorded', async () => {
    const [a] = (await devices(1, 65)) as [CoverDevice];
    for (let n = 1; n <= 62; n++) {
      const bytes = new Uint8Array(990_000);
      bytes.set(picture(`big ${n}`));
      await a.cover(n, bytes);
    }
    await a.find(63, 'small');
    for (let day = 0; day < 2; day++) {
      site.now += 86_400_000;
      await a.round();
    }
    const kinds = (await a.entries()).map(({ note }) => note?.kind);
    expect(kinds.filter((kind) => kind === 'full')).toHaveLength(2);
    expect((await a.entry(63)).agreed).not.toBeNull();
    await areIdle(a);
  }, 60_000);
  test('enough for today: it goes on the next day where it was', async () => {
    const count = MAX_COVERS_SENT_PER_DAY + 10;
    const [a] = (await devices(1, count)) as [CoverDevice];
    for (let n = 1; n <= count; n++) await a.find(n, `p${n}`);
    expect(await a.round()).toEqual({ kind: 'enough', whose: 'server' });
    const sent = async () => (await a.entries()).filter(({ agreed }) => agreed).length;
    expect(await sent()).toBe(MAX_COVERS_SENT_PER_DAY);
    site.now += 86_400_000;
    expect(await a.round()).toEqual(DONE);
    expect(await sent()).toBe(count);
  }, 60_000);
  test('what a device may move by itself is not passed, and smaller ones still go', async () => {
    const [a] = (await devices(1, 3)) as [CoverDevice];
    for (const [n, size] of [30, 200, 50].entries()) {
      const bytes = new Uint8Array(size);
      bytes.set(picture(`p${n}`));
      await a.cover(n + 1, bytes);
    }
    // Each picture counts 200 bytes more, for what is said beside it.
    let left = 500;
    const allowance = {
      left: () => left,
      take: (bytes: number) => bytes <= left && ((left -= bytes), true),
      charge: () => undefined,
    };
    expect(await a.round({ allowance })).toEqual({ kind: 'enough', whose: 'device' });
    expect(left).toBe(20);
    expect((await a.entries()).map(({ agreed }) => agreed !== null)).toEqual([true, false, true]);
  });
  test('no space on this device: nothing is half written, and no file is left', async () => {
    const [a, b] = await agreedPair();
    await a.choose(1, 'second');
    await a.find(2, 'two');
    await a.syncAll();
    b.lib.covers.failWritesAfter = 2;
    await b.syncBooks();
    expect(await b.round()).toEqual({ kind: 'no-space' });
    expect(await b.words()).toEqual(['first', null]);
    expect([...b.lib.covers.files.values()].flatMap((files) => [...files])).toHaveLength(1);
    b.lib.covers.failWritesAfter = null;
    expect(await b.round()).toEqual(DONE);
    expect(await b.words()).toEqual(['second', 'two']);
  });
});

describe('answers that get lost', () => {
  test('sent and taken, and the answer lost: it is not sent twice, and not asked', async () => {
    const [a, b] = await agreedPair();
    await a.choose(1, 'second');
    site.wire = (_, method) => (method === 'PUT' ? 'unanswered' : 'ok');
    await a.syncBooks();
    site.wire = (path, method) =>
      method === 'PUT' && path.endsWith('covers') ? 'unanswered' : 'ok';
    expect(await a.round()).toEqual({ kind: 'unavailable' });
    site.wire = () => 'ok';
    site.requests = [];
    expect(await a.syncAll()).toEqual(DONE);
    expect(site.requests).not.toContain('PUT covers');
    await b.syncAll();
    expect(await b.word(1)).toBe('second');
    await areIdle(a, b);
  });
  test('the reader chose yet another one meanwhile: he is asked, whether it arrived or not', async () => {
    for (const wire of ['unanswered', 'lost'] as const) {
      const [a, b] = await agreedPair();
      await a.choose(1, 'second');
      await a.syncBooks();
      site.wire = (path, method) => (method === 'PUT' && path.endsWith('covers') ? wire : 'ok');
      expect(await a.round()).toEqual({ kind: 'unavailable' });
      site.wire = () => 'ok';
      await a.choose(1, 'third');
      expect(await a.syncAll()).toEqual(DONE);
      // Not arrived: online is what both had agreed, and the reader's choice came after it.
      expect(await a.pairs()).toHaveLength(wire === 'lost' ? 0 : 1);
      await a.answer('use-mine');
      await a.syncAll();
      await b.syncAll();
      expect(await b.word(1)).toBe('third');
      await areIdle(a, b);
      site = await testSite();
    }
  });
  test('chosen while it was being sent: what was sent is agreed, not what lies here now', async () => {
    const [a, b] = await agreedPair();
    await a.choose(1, 'second');
    await a.syncBooks();
    site.before = async (path, method) => {
      if (method !== 'PUT' || !path.endsWith('covers')) return;
      site.before = () => undefined;
      await a.choose(1, 'third');
    };
    expect(await a.round()).toEqual(DONE);
    await b.syncAll();
    expect([await a.word(1), await b.word(1)]).toEqual(['third', 'third']);
    await areIdle(a, b);
  });
  test('chosen while another one was on its way here: the reader keeps his, and is asked', async () => {
    const [a, b] = await agreedPair();
    await a.choose(1, 'from a');
    await a.syncAll();
    await b.syncBooks();
    site.before = async (path) => {
      if (!path.endsWith('fetch')) return;
      site.before = () => undefined;
      await b.choose(1, 'from b');
    };
    await b.round();
    await b.syncAll();
    expect(await b.word(1)).toBe('from b');
    expect(await b.pairs()).toHaveLength(1);
  });
  test('something was sent since the list was read: nothing is taken, and the next round does it', async () => {
    const [a, b] = await agreedPair();
    await a.find(2, 'two');
    await a.syncBooks();
    site.before = async (path, method) => {
      if (method !== 'PUT' || !path.endsWith('covers')) return;
      site.before = () => undefined;
      await b.choose(1, 'second');
      await b.syncBooks();
      await b.round();
    };
    expect(await a.round()).toEqual({ kind: 'again' });
    expect(await a.syncAll()).toEqual(DONE);
    expect(await a.words()).toEqual(['second', 'two']);
    await b.syncAll();
    await areIdle(a, b);
  });
});

describe('the covers online are deleted', () => {
  test('every device keeps its own, and sends nothing before its reader says yes again', async () => {
    const [a, b] = await agreedPair();
    expect(await a.deleteOnline()).toEqual(DONE);
    expect(await a.state()).toMatchObject({ isOn: false, offWhy: 'deleted', clearing: null });
    await b.find(2, 'two');
    expect(await b.syncAll()).toEqual({ kind: 'off' });
    expect(await b.state()).toMatchObject({ isOn: false, offWhy: 'deleted' });
    expect(await b.words()).toEqual(['first', 'two']);
    site.requests = [];
    for (const one of [a, b]) expect(await one.syncAll()).toBeNull();
    expect(aboutCovers()).toEqual([]);
    // Then all covers of the device go there again.
    await b.switchOn();
    expect(await b.round()).toEqual(DONE);
    expect((await b.entries()).every(({ agreed }) => agreed !== null)).toBe(true);
    expect((await a.state())!.isOn).toBe(false);
  });
  test('while a bundle is on its way: it is refused, and the switch is off', async () => {
    const [a, b] = await agreedPair();
    await b.find(2, 'two');
    await b.syncBooks();
    site.before = async (path, method) => {
      if (method !== 'PUT' || !path.endsWith('covers')) return;
      site.before = () => undefined;
      await a.deleteOnline();
    };
    expect(await b.round()).toEqual({ kind: 'off' });
    await a.switchOn();
    await a.round();
    expect((await a.entries()).filter(({ agreed }) => agreed)).toHaveLength(1);
  });
  test('a book is deleted for good before this device knows of the clearing', async () => {
    const [a, b] = await agreedPair();
    await a.find(2, 'two');
    await a.syncAll();
    await b.syncAll();
    await b.choose(1, 'mine');
    await a.deleteOnline();
    for (const n of [1, 2]) await a.delete(n);
    await a.syncBooks();
    // The one that the reader chose since stays, in the trash; the other goes with its book.
    expect(await b.syncAll()).toEqual({ kind: 'off' });
    expect((await b.books()).map((x) => [x.title, x.deleted])).toEqual([['B1', true]]);
    expect(await b.word(1)).toBe('mine');
    await b.switchOn();
    expect(await b.round()).toEqual(DONE);
    await a.switchOn();
    await a.syncAll();
    expect(await a.word(1)).toBe('mine');
  });
  test('its answer is lost: pressed again it deletes nothing that was sent since', async () => {
    const [a, b] = await agreedPair();
    site.wire = (path) => (path.endsWith('clear') ? 'unanswered' : 'ok');
    expect(await a.deleteOnline()).toEqual({ kind: 'unavailable' });
    expect(await a.state()).toMatchObject({ isOn: false });
    site.wire = () => 'ok';
    await b.syncAll();
    await b.switchOn();
    await b.round();
    expect(await a.deleteOnline()).toEqual(DONE);
    site.requests = [];
    expect(await b.syncAll()).toBeNull();
    expect((await b.state())!.isOn).toBe(true);
  });
});

describe('another library', () => {
  test('a restore brings another picture: asked, not sent over the one online', async () => {
    const [a, b] = await agreedPair();
    await b.find(1, 'old');
    const { bytes } = await createBackup(b.lib);
    await b.syncAll();
    await b.answer('use-online');
    await b.syncAll();
    expect(await b.word(1)).toBe('first');
    await restoreBackup(b.lib, bytes);
    // Before the reader has said what the restore means for the books, nothing about covers happens.
    expect(await b.round()).toEqual({ kind: 'off' });
    const asked = await b.sync();
    if (asked.kind !== 'after-restore') throw new Error(asked.kind);
    await b.sync({ choice: { question: asked.question, take: 'mine' } });
    expect(await b.round()).toEqual(DONE);
    expect(await b.pairs()).toHaveLength(1);
    await a.syncAll();
    expect([await a.word(1), await b.word(1)]).toEqual(['first', 'old']);
  });
  test('restored while a picture was on its way: it is not written', async () => {
    const [a, b] = await agreedPair();
    const { bytes } = await createBackup(b.lib);
    await a.choose(1, 'second');
    await a.syncAll();
    await b.syncBooks();
    site.before = async (path) => {
      if (!path.endsWith('fetch')) return;
      site.before = () => undefined;
      await restoreBackup(b.lib, bytes);
    };
    expect(await b.round()).toEqual({ kind: 'off' });
    expect(await b.word(1)).toBe('first');
  });
  test('syncing was stopped, or began anew: the yes counted for the one before', async () => {
    const [a, b] = await agreedPair();
    await b.lib.db.batch([stopSyncStatement]);
    expect(await b.round()).toEqual({ kind: 'off' });
    await b.lib.db.batch([
      writeSyncStateStatement({ ...newSyncState(site.accountId), state: 'ok' }),
    ]);
    await b.syncBooks();
    site.requests = [];
    expect(await b.round()).toEqual({ kind: 'off' });
    expect(site.requests).toEqual([]);
    // Agreed with the same pictures again, without sending or asking anything.
    await b.switchOn();
    expect(await b.round()).toEqual(DONE);
    expect(aboutCovers()).toEqual(['GET covers']);
    await areIdle(a, b);
  });
});

test('nothing is written under an open form', async () => {
  const [a, b] = await agreedPair();
  await a.find(2, 'two');
  await a.syncAll();
  await b.syncBooks();
  const close = openEditor();
  let isDone = false;
  const round = b.round().then(() => (isDone = true));
  await vi.waitFor(() => expect(site.requests.at(-1)).toBe('POST covers/fetch'));
  await new Promise((resolve) => setTimeout(resolve, 30));
  expect(isDone).toBe(false);
  expect(await b.word(2)).toBeNull();
  close();
  await round;
  expect(await b.word(2)).toBe('two');
});

test('nor under one that is opened just before it would write', async () => {
  const [a, b] = await agreedPair();
  await a.find(2, 'two');
  await a.syncAll();
  await b.syncBooks();
  let close: (() => void) | undefined;
  const round = b.round({
    check: () => {
      // It waits for the library then, and no form was open when it began to.
      void withLibraryLock(async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
        close = openEditor();
      });
      return Promise.resolve({ blurHash: 'hash' });
    },
  });
  await vi.waitFor(() => expect(close).toBeDefined());
  await new Promise((resolve) => setTimeout(resolve, 30));
  expect(await b.word(2)).toBeNull();
  close!();
  expect(await round).toEqual(DONE);
  expect(await b.word(2)).toBe('two');
});

test('switched off and on again in the middle: what began before writes nothing', async () => {
  const [a, b] = await agreedPair();
  await a.find(2, 'two');
  await a.syncAll();
  await b.syncBooks();
  site.before = async (path) => {
    if (!path.endsWith('fetch')) return;
    site.before = () => undefined;
    await switchCoversOff(b.lib);
    await b.switchOn();
  };
  expect(await b.round()).toEqual({ kind: 'moved' });
  expect(await b.word(2)).toBeNull();
  expect(await b.round()).toEqual(DONE);
  expect(await b.word(2)).toBe('two');
});

test('whatever the server answers, nothing is tried twice in a round', async () => {
  const [a, b] = await agreedPair();
  const { fetch } = globalThis;
  /** `isSent`: a bundle, which then never reaches the server. */
  const answering = (isSent: boolean, what: BodyInit) =>
    vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
      if (isSent && init.method === 'PUT') return new Response(what);
      const response = await fetch(path, init);
      const isAsked = !isSent && path.endsWith('fetch');
      return isAsked ? new Response(what, { headers: response.headers }) : response;
    });
  // No room, although by the numbers there is.
  await a.find(2, 'two');
  await a.syncBooks();
  const { epoch } = (await a.state())!;
  const none = { accountId: site.accountId, epoch, coversRev: 9, room: { bytes: 0, count: 0 } };
  const covers = [{ uuid: uuid(2), result: 'full', online: null }];
  answering(true, JSON.stringify({ ...none, covers }));
  expect(await a.round()).toEqual(DONE);
  expect((await a.entry(2)).note).toMatchObject({ kind: 'full' });
  // A picture that is in the list, and does not come.
  vi.stubGlobal('fetch', fetch);
  await b.find(2, 'other');
  await b.syncAll();
  const c = await newCoverDevice(site.accountId);
  await c.switchOn();
  answering(false, writeBundle([]));
  expect(await c.round()).toEqual({ kind: 'again' });
  expect(await c.words()).toEqual([null, null]);
});

test('stopped in the middle, it writes nothing more', async () => {
  const [a, b] = await agreedPair();
  await a.find(2, 'two');
  await a.syncAll();
  await b.syncBooks();
  const controller = new AbortController();
  site.before = (path) => void (path.endsWith('fetch') && controller.abort());
  expect(await b.round({ signal: controller.signal })).toEqual({ kind: 'stopped' });
  expect(await b.word(2)).toBeNull();
  site.before = () => undefined;
  expect(await b.round()).toEqual(DONE);
  expect(await b.word(2)).toBe('two');
});

test('a book that got a picture from another device is not taken away with its import', async () => {
  const [a, b] = await agreedPair();
  const id = await b.idOf(2);
  const books = [
    [id, 'x', 'y'],
    [await b.idOf(1), 'x', 'y'],
  ];
  b.lib.sql.exec('INSERT INTO web_meta (key, value) VALUES (?, ?)', [
    LAST_IMPORT_KEY,
    JSON.stringify({ version: 1, at: Date.now(), books }),
  ]);
  await a.find(2, 'two');
  await a.syncAll();
  await b.syncAll();
  const [row] = b.lib.sql.select('SELECT value FROM web_meta WHERE key = ?', [LAST_IMPORT_KEY]);
  expect((JSON.parse(String(row!.value)) as { books: unknown[] }).books).toEqual([books[1]]);
});

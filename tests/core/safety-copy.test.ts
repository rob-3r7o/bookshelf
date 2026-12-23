// P5A-3a: the safety copy changes hands in the restore's own transaction, and a database that stops
// during the commit never costs a library, its covers or its safety copy.
import { describe, expect, it, vi } from 'vitest';
import type { AsyncDb } from '../../src/core/helpers/backup/backup-general';
import { createBackup } from '../../src/core/helpers/backup/backup-export';
import {
  parseBackup,
  restoreBackup,
  SafetyCopyError,
} from '../../src/core/helpers/backup/backup-import';
import { cleanupCoverGenerations } from '../../src/resources/storage-cleanup';
import {
  clearRestoreMarker,
  interruptedRestore,
  markRestoreRunning,
} from '../../src/resources/restore-marker';
import { LEGACY_SAFETY_COPY, loadSafetyCopy } from '../../src/resources/safety-copy';
import { memoryLibrary, reopenableLibrary, type TestLibrary } from '../helpers/library';
import { bookEntry, jpeg, makeBackup } from '../helpers/synthetic-backup';

const library = (id: number) =>
  makeBackup({
    books: [bookEntry(id, { title: `Book ${id}`, has_cover: 1 })],
    covers: { [id]: jpeg(id) },
    challenges: `{"year":${2000 + id},"books":${id},"pages":null}`,
  });

/** What the user has: titles, covers and goals, read back through an export. */
async function contents(lib: TestLibrary) {
  const { books, covers, challenges } = parseBackup((await createBackup(lib)).bytes);
  return { titles: books.map((b) => b.title), covers: [...covers], challenges };
}
async function copyTitles(lib: TestLibrary) {
  const copy = await loadSafetyCopy(lib);
  return copy && parseBackup(copy.bytes).books.map((b) => b.title);
}
const filesOf = (lib: TestLibrary) => ({
  generations: lib.covers.files.size,
  copies: lib.safetyCopies.files.size,
});

/** Library 2 with library 1 as its safety copy. */
async function seed(lib: TestLibrary) {
  await restoreBackup(lib, library(1));
  await restoreBackup(lib, library(2));
  expect(await copyTitles(lib)).toEqual(['Book 1']);
  expect(filesOf(lib)).toEqual({ generations: 1, copies: 1 });
}

/** The database worker dies at the restore's batch, before or after the commit. */
function dying(db: AsyncDb, when: 'before commit' | 'after commit', readable = false): AsyncDb {
  let dead = false;
  const gone = () => Promise.reject(new Error('the database worker crashed'));
  return {
    select: (sql, bind) => (dead && !readable ? gone() : db.select(sql, bind)),
    batch: async (statements) => {
      if (dead) return gone();
      // The restore's own transaction, not the marker's.
      if (!statements.some((s) => s.sql === 'DELETE FROM booksTable')) return db.batch(statements);
      if (when === 'after commit') await db.batch(statements);
      dead = true;
      return gone();
    },
  };
}

describe('safety copy', () => {
  it('restoring it swaps the two libraries; twice returns to the start', async () => {
    const lib = await memoryLibrary();
    await seed(lib);
    const start = await contents(lib);
    await restoreBackup(lib, (await loadSafetyCopy(lib))!.bytes);
    expect((await contents(lib)).titles).toEqual(['Book 1']);
    expect(await copyTitles(lib)).toEqual(['Book 2']);
    await restoreBackup(lib, (await loadSafetyCopy(lib))!.bytes);
    expect(await contents(lib)).toEqual(start);
    expect(filesOf(lib)).toEqual({ generations: 1, copies: 1 });
  });

  it('a failure while restoring the safety copy itself keeps it', async () => {
    const lib = await memoryLibrary();
    await seed(lib);
    const start = await contents(lib);
    const { bytes } = (await loadSafetyCopy(lib))!;
    lib.covers.failWritesAfter = 0;
    await expect(restoreBackup(lib, bytes)).rejects.toThrow('Quota');
    expect(await contents(lib)).toEqual(start);
    expect(await copyTitles(lib)).toEqual(['Book 1']);
    // Freed at once: a retry needs the space.
    expect(filesOf(lib)).toEqual({ generations: 1, copies: 1 });
  });

  it('restoring without a copy leaves the previous one current', async () => {
    const lib = await memoryLibrary();
    await seed(lib);
    await restoreBackup(lib, library(3), { skipSafetyCopy: true });
    expect(await copyTitles(lib)).toEqual(['Book 1']);
  });

  it('SafetyCopyError when the copy cannot be saved, or the library not exported', async () => {
    const lib = await memoryLibrary();
    await seed(lib);
    const start = await contents(lib);
    lib.safetyCopies.beforeWrite = () => Promise.reject(new Error('disk full'));
    await expect(restoreBackup(lib, library(3))).rejects.toThrow(SafetyCopyError);
    lib.safetyCopies.beforeWrite = null;
    expect(await copyTitles(lib)).toEqual(['Book 1']);
    expect(filesOf(lib)).toEqual({ generations: 1, copies: 1 });
    const readFile = lib.covers.readFile.bind(lib.covers);
    lib.covers.readFile = () => Promise.reject(new Error('unreadable cover'));
    await expect(restoreBackup(lib, library(3))).rejects.toMatchObject({
      code: 'safety-copy-failed',
      cause: { message: 'unreadable cover' },
    });
    lib.covers.readFile = readFile;
    expect(await contents(lib)).toEqual(start);
  });

  it('finds a copy made before there was a pointer, and deletes it after the next restore', async () => {
    const lib = await memoryLibrary();
    await restoreBackup(lib, library(1), { skipSafetyCopy: true });
    await lib.safetyCopies.write(LEGACY_SAFETY_COPY, library(9));
    await cleanupCoverGenerations(lib);
    expect(await copyTitles(lib)).toEqual(['Book 9']);
    await restoreBackup(lib, library(2));
    expect(await copyTitles(lib)).toEqual(['Book 1']);
    expect(filesOf(lib).copies).toBe(1);
  });
});

describe('the database stops during the commit', () => {
  it('after the commit: the new library, its covers and its safety copy are there on restart', async () => {
    const { lib, reopen } = await reopenableLibrary();
    await seed(lib);
    await expect(
      restoreBackup({ ...lib, db: dying(lib.db, 'after commit') }, library(3)),
    ).rejects.toMatchObject({ code: 'result-unknown' });
    const after = await reopen();
    expect(await contents(after)).toEqual({
      titles: ['Book 3'],
      covers: [[3, jpeg(3)]],
      challenges: '{"year":2003,"books":3,"pages":null}',
    });
    expect(await copyTitles(after)).toEqual(['Book 2']);
    expect(filesOf(after)).toEqual({ generations: 1, copies: 1 });
  });

  it('before the commit: the old library and the old safety copy', async () => {
    const { lib, reopen } = await reopenableLibrary();
    await seed(lib);
    const start = await contents(lib);
    await expect(
      restoreBackup({ ...lib, db: dying(lib.db, 'before commit') }, library(3)),
    ).rejects.toMatchObject({ code: 'result-unknown' });
    const after = await reopen();
    expect(await contents(after)).toEqual(start);
    expect(await copyTitles(after)).toEqual(['Book 1']);
    expect(filesOf(after)).toEqual({ generations: 1, copies: 1 });
  });

  it('only the reply is lost: the restore counts as done', async () => {
    const lib = await memoryLibrary();
    await seed(lib);
    const report = await restoreBackup(
      { ...lib, db: dying(lib.db, 'after commit', true) },
      library(3),
    );
    expect(report.books).toBe(1);
    expect((await contents(lib)).covers).toEqual([[3, jpeg(3)]]);
    expect(await copyTitles(lib)).toEqual(['Book 2']);
  });
});

/**
 * The page is killed at the `at`-th storage operation (file or database), before or after that
 * operation takes effect; nothing works from then on, so nothing is cleaned up either.
 */
function killedAt(lib: TestLibrary, at: number, when: 'before' | 'after') {
  let count = 0;
  const wrap = <T extends object>(target: T): T =>
    new Proxy(target, {
      get(t, key) {
        const value: unknown = Reflect.get(t, key);
        if (typeof value !== 'function') return value;
        return async (...args: unknown[]) => {
          count++;
          if (count < at) return value.apply(t, args) as unknown;
          if (count === at && when === 'after') await (value.apply(t, args) as Promise<unknown>);
          throw new Error('page killed');
        };
      },
    });
  const killed = {
    ...lib,
    db: wrap(lib.db),
    covers: wrap(lib.covers),
    safetyCopies: wrap(lib.safetyCopies),
  };
  return { killed, reached: () => count >= at };
}

describe('the page is killed at any point of a restore', () => {
  for (const source of ['another backup', 'the safety copy'] as const)
    for (const when of ['before', 'after'] as const)
      it(`${source}, killed ${when} each storage operation: all old or all new`, async () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        const outcomes: string[] = [];
        for (let at = 1; ; at++) {
          const { lib, reopen } = await reopenableLibrary();
          await seed(lib);
          const old = await contents(lib);
          const bytes = source === 'another backup' ? library(3) : library(1);
          const wanted = source === 'another backup' ? 'Book 3' : 'Book 1';
          const { killed, reached } = killedAt(lib, at, when);
          await restoreBackup(killed, bytes).catch(() => undefined);
          if (!reached()) break;

          const after = await reopen();
          const now = await contents(after);
          const id = Number(wanted.slice(-1));
          const isNew = now.titles[0] === wanted;
          expect(now).toEqual(
            isNew
              ? {
                  titles: [wanted],
                  covers: [[id, jpeg(id)]],
                  challenges: `{"year":${2000 + id},"books":${id},"pages":null}`,
                }
              : old,
          );
          expect(await copyTitles(after)).toEqual([isNew ? 'Book 2' : 'Book 1']);
          expect(filesOf(after)).toEqual({ generations: 1, copies: 1 });
          const marker = await interruptedRestore(after.db);
          outcomes.push(`${isNew ? 'new' : 'old'} ${marker?.outcome ?? 'unmarked'}`);
        }
        // In order, with no step where the marker is wrong or missing in between.
        expect(outcomes.filter((o, i) => o !== outcomes[i - 1])).toEqual([
          ...(when === 'before' ? ['old unmarked'] : []),
          'old not-completed',
          'new completed',
          ...(when === 'after' ? ['new unmarked'] : []),
        ]);
        warn.mockRestore();
      });

  it.each([
    [1, 'storage-full'],
    [10_000, 'write-failed'],
  ])('a failed write to the database with %i MB free: %s', async (free, code) => {
    const lib = await memoryLibrary();
    await seed(lib);
    // The restore's own files fill the disk; deleting them would free 100 MB.
    const estimate = () =>
      Promise.resolve({ quota: free * 1e6 + 100e6, usage: lib.covers.files.size > 1 ? 100e6 : 0 });
    vi.stubGlobal('navigator', { storage: { estimate } });
    const batch: AsyncDb['batch'] = (statements) =>
      statements.length > 1
        ? Promise.reject(new Error('SQLITE_IOERR: disk I/O error'))
        : lib.db.batch(statements);
    await expect(
      restoreBackup({ ...lib, db: { ...lib.db, batch } }, library(3)),
    ).rejects.toMatchObject({ code });
    vi.unstubAllGlobals();
    expect((await contents(lib)).titles).toEqual(['Book 2']);
  });

  it('dismissing an old notice leaves the marker of a newer restore', async () => {
    const lib = await memoryLibrary();
    await markRestoreRunning(lib.db, 'g-old');
    const seen = (await interruptedRestore(lib.db))!;
    await markRestoreRunning(lib.db, 'g-new');
    await clearRestoreMarker(lib.db, seen.generation);
    expect(await interruptedRestore(lib.db)).toEqual({
      outcome: 'not-completed',
      generation: 'g-new',
    });
  });

  it('a full disk at any file: unchanged, no leftovers, and the space is free again', async () => {
    const many = makeBackup({
      books: [1, 2, 3].map((id) => bookEntry(id, { has_cover: 1 })),
      covers: { 1: jpeg(1), 2: jpeg(2), 3: jpeg(3) },
    });
    for (let ok = 0; ok < 3; ok++) {
      const lib = await memoryLibrary();
      await seed(lib);
      const start = await contents(lib);
      let left = ok;
      const write = lib.covers.writeFile.bind(lib.covers);
      lib.covers.writeFile = (...args) =>
        left-- > 0
          ? write(...args)
          : Promise.reject(new DOMException('Quota exceeded', 'QuotaExceededError'));
      await expect(restoreBackup(lib, many)).rejects.toMatchObject({ code: 'storage-full' });
      expect(await contents(lib)).toEqual(start);
      expect(await copyTitles(lib)).toEqual(['Book 1']);
      expect(filesOf(lib)).toEqual({ generations: 1, copies: 1 });
      expect(await interruptedRestore(lib.db)).toBeNull();
    }
  });
});

// P5A-3a: the safety copy changes hands in the restore's own transaction, and a database that stops
// during the commit never costs a library, its covers or its safety copy.
import { describe, expect, it } from 'vitest';
import type { AsyncDb } from '../../src/core/helpers/backup/backup-general';
import { createBackup } from '../../src/core/helpers/backup/backup-export';
import {
  cleanupCoverGenerations,
  parseBackup,
  restoreBackup,
  SafetyCopyError,
} from '../../src/core/helpers/backup/backup-import';
import { LEGACY_SAFETY_COPY, loadSafetyCopy } from '../../src/resources/safety-copy';
import {
  memoryLibrary,
  onSafetyCopy,
  reopenableLibrary,
  type TestLibrary,
} from '../helpers/library';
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
    const full = onSafetyCopy(lib, () => Promise.reject(new Error('disk full')));
    await expect(restoreBackup(full, library(3))).rejects.toThrow(SafetyCopyError);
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

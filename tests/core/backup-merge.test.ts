// Merging a backup file into the library: all or nothing, with a safety copy (plans/sync/merge.md).
import type { Book } from '../../src/model/book';
import { strToU8, zipSync } from 'fflate';
import { describe, expect, it, vi } from 'vitest';
import { createBackup } from '../../src/core/helpers/backup/backup-export';
import { restoreBackup } from '../../src/core/helpers/backup/backup-import';
import { mergeBackup, planOf, prepareMerge } from '../../src/core/helpers/backup/backup-merge';
import type { GoalSide } from '../../src/core/helpers/merge/merge-goals';
import type { Library } from '../../src/core/helpers/backup/backup-general';
import { contentRevision } from '../../src/resources/content-revision';
import { Repository } from '../../src/resources/repository';
import { loadSafetyCopy } from '../../src/resources/safety-copy';
import { undoableImport, undoImport } from '../../src/resources/undo-import';
import {
  asyncDb,
  memoryLibrary,
  onSafetyCopy,
  reopenableLibrary,
  type TestLibrary,
} from '../helpers/library';
import { makeV3 } from '../helpers/legacy-v3';
import { bookEntry, jpeg, makeBackup } from '../helpers/synthetic-backup';

const SKIP = { skipSafetyCopy: true } as const;
const uuid = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const goal = (year: number, books: number) => JSON.stringify({ year, books, pages: null });

/** Book 1 (cover, note), 2 (no cover) and 3, which the backup below does not have. */
const LIBRARY = makeBackup({
  books: [
    bookEntry(1, { uuid: uuid(1), has_cover: 1, notes: 'here' }),
    bookEntry(2, { uuid: uuid(2) }),
    bookEntry(3, { uuid: uuid(3) }),
  ],
  covers: { 1: jpeg(1) },
  challenges: goal(2026, 10),
});
/** Book 1 changed later, 2 with a cover, and two that are new, one of them with a taken id. */
const BACKUP = makeBackup({
  books: [
    bookEntry(1, {
      uuid: uuid(1),
      has_cover: 1,
      notes: 'there',
      date_modified: '2026-05-01T00:00:00.000',
    }),
    bookEntry(2, { uuid: uuid(2), has_cover: 1, blur_hash: 'hash' }),
    bookEntry(3, { uuid: uuid(4), title: 'New', has_cover: 1 }),
    bookEntry(4, { uuid: uuid(5), title: 'New in the trash' }),
  ],
  covers: { 1: jpeg(11), 2: jpeg(12), 3: jpeg(13) },
  challenges: [goal(2025, 5), goal(2026, 12)].join('|||||'),
});

async function seeded(lib?: TestLibrary) {
  const seededLib = lib ?? (await memoryLibrary());
  await restoreBackup(seededLib, LIBRARY, SKIP);
  return seededLib;
}
async function merge(
  lib: Library,
  bytes: Uint8Array,
  opts: { name?: string; goals?: GoalSide; skipSafetyCopy?: boolean } = {},
) {
  const { name = 'a.backup', goals = 'mine', skipSafetyCopy = false } = opts;
  const prepared = await prepareMerge(lib, { name, bytes });
  return mergeBackup(
    lib,
    prepared,
    { answers: prepared.matches.suggested, goals },
    { skipSafetyCopy },
  );
}
const rows = (lib: TestLibrary) => lib.sql.select('SELECT * FROM booksTable ORDER BY id');
async function everything(lib: TestLibrary) {
  const repo = new Repository(lib);
  const covers = [];
  for (const { id } of rows(lib)) covers.push(await repo.readCover(Number(id)));
  return {
    rows: rows(lib),
    covers,
    goals: await lib.challenges.load(),
    meta: lib.sql.select('SELECT * FROM web_meta ORDER BY key'),
    copies: [...lib.safetyCopies.files.keys()],
    files: [...lib.covers.files].map(([generation, files]) => [
      generation,
      [...files.keys()].sort(),
    ]),
  };
}

describe('the books with other versions in the report', () => {
  const versions = JSON.stringify([
    { values: { notes: 'as it was' }, changed: '2026-01-02T00:00:00.000' },
  ]);
  const backup = makeBackup({
    books: [
      bookEntry(1, { uuid: uuid(1), bs_versions: versions }),
      bookEntry(2, { uuid: uuid(2) }),
      bookEntry(3, { uuid: uuid(3), title: 'New', bs_versions: versions }),
    ],
  });
  const wanted = [
    { id: 1, title: 'Book 1' },
    { id: 8, title: 'New' },
  ];
  const library = () =>
    memoryLibrary().then(async (lib) => {
      const books = [bookEntry(1, { uuid: uuid(1) }), bookEntry(6, { uuid: uuid(6) })];
      await restoreBackup(lib, makeBackup({ books }), SKIP);
      return lib;
    });

  it('are also those that got one from the backup, and new ones', async () => {
    const lib = await library();
    const { otherVersions } = await merge(lib, backup);
    expect(otherVersions).toEqual(wanted);
    for (const { id, title } of otherVersions)
      expect((await new Repository(lib).getBook(id))!.title).toBe(title);
    expect((await merge(lib, backup)).otherVersions).toEqual([]);
  });

  it('also when the answer of the database was lost', async () => {
    const lib = await library();
    const batch = lib.db.batch.bind(lib.db);
    lib.db.batch = async (statements) => {
      await batch(statements);
      lib.db.batch = batch;
      throw new Error('simulated: lost reply');
    };
    expect((await merge(lib, backup)).otherVersions).toEqual(wanted);
  });
});

describe('covers on both sides', () => {
  it('names the ones that differ, by their bytes, and only for the book it turns out to be', async () => {
    const lib = await memoryLibrary();
    const library = {
      books: [1, 2, 3, 4].map((id) =>
        bookEntry(id, { has_cover: 1, title: id > 2 ? 'Twin' : `Book ${id}` }),
      ),
      covers: { 1: jpeg(1), 2: jpeg(2), 3: jpeg(3), 4: jpeg(4) },
    };
    await restoreBackup(lib, makeBackup(library), SKIP);
    const prepared = await prepareMerge(lib, {
      name: 'a.backup',
      bytes: makeBackup({
        books: [
          bookEntry(1, { has_cover: 1 }),
          bookEntry(2, { has_cover: 1 }),
          bookEntry(3, { has_cover: 1, title: 'Twin', notes: 'x' }),
        ],
        covers: { 1: jpeg(1), 2: jpeg(22), 3: jpeg(4) },
      }),
    });
    const [question] = prepared.matches.questions.filter(({ book }) => book.title === 'Twin');
    expect(question!.candidates).toHaveLength(2);
    const named = (mine: Book | null) => {
      const answers = new Map(prepared.matches.suggested).set(question!.book, mine);
      return planOf(prepared, { answers, goals: 'mine' }).otherCovers.map((b) => b.id);
    };
    expect(named(question!.candidates.find((b) => b.id === 3)!)).toEqual([2, 3]);
    expect(named(question!.candidates.find((b) => b.id === 4)!)).toEqual([2]);
    expect(named(null)).toEqual([2]);
  });
});

describe('a merge', () => {
  it('adds, fills and keeps, and tells what it did', async () => {
    const lib = await seeded();
    const events: string[] = [];
    lib.events.subscribe((e) => void events.push(e.kind));
    const report = await merge(lib, BACKUP);
    expect(report).toEqual({
      added: 2,
      trashed: 1,
      changed: 2,
      equal: 0,
      covers: 2,
      otherCovers: 1,
      otherVersions: [{ id: 1, title: 'Book 1' }],
      goals: true,
    });
    expect(events).toEqual(['books', 'challenges']);
    expect(rows(lib).map((r) => [r.id, r.title, r.uuid, r.has_cover, r.deleted])).toEqual([
      [1, 'Book 1', uuid(1), 1, 0],
      [2, 'Book 2', uuid(2), 1, 0],
      [3, 'Book 3', uuid(3), 0, 0],
      [4, 'New', uuid(4), 1, 0],
      [5, 'New in the trash', uuid(5), 0, 1],
    ]);
    const repo = new Repository(lib);
    const covers = await Promise.all([1, 2, 4].map((id) => repo.readCover(id)));
    expect(covers).toEqual([jpeg(1), jpeg(12), jpeg(13)]);
    expect(rows(lib)[1]!.blur_hash).toBe('hash');
    const first = (await repo.getBook(1))!;
    expect(first.notes).toBe('there');
    expect(first.versions).toEqual([
      { values: { notes: 'here' }, changed: '2026-01-28T20:39:34.510683' },
    ]);
    expect((await lib.challenges.list()).map((c) => [c.year, c.books])).toEqual([
      [2026, 10],
      [2025, 5],
    ]);
  });

  it('changes nothing the second time, not even the safety copy', async () => {
    const lib = await seeded();
    await merge(lib, BACKUP, { goals: 'theirs' });
    expect((await lib.challenges.list())[0]).toMatchObject({ year: 2026, books: 12 });
    const before = await everything(lib);
    const events = vi.fn();
    lib.events.subscribe(events);
    expect(await merge(lib, BACKUP)).toMatchObject({
      added: 0,
      changed: 0,
      equal: 4,
      goals: false,
    });
    expect(await everything(lib)).toEqual(before);
    expect(events).not.toHaveBeenCalled();
  });

  it('keeps the library as it was in a copy, which can be restored', async () => {
    const lib = await seeded();
    const before = await everything(lib);
    await merge(lib, BACKUP);
    const copy = (await loadSafetyCopy(lib))!;
    expect(lib.safetyCopies.files.size).toBe(1);
    await restoreBackup(lib, copy.bytes, SKIP);
    const after = await everything(lib);
    expect([after.rows, after.covers, after.goals]).toEqual([
      before.rows,
      before.covers,
      before.goals,
    ]);
  });

  it('other versions are in a backup and come back with it', async () => {
    const lib = await seeded();
    await merge(lib, BACKUP);
    const { bytes } = await createBackup(lib);
    const other = await memoryLibrary();
    await restoreBackup(other, bytes, SKIP);
    expect((await new Repository(other).getBook(1))!.versions).toHaveLength(1);
  });

  it('two libraries end with the same content, whichever takes the other first', async () => {
    const [a, b] = [await seeded(), await memoryLibrary()];
    await restoreBackup(b, BACKUP, SKIP);
    await merge(a, (await createBackup(b)).bytes);
    await merge(b, (await createBackup(a)).bytes);
    expect(await merge(a, (await createBackup(b)).bytes)).toMatchObject({ added: 0, changed: 0 });
    const content = (lib: TestLibrary) =>
      lib.sql.select('SELECT uuid, title, notes, bs_versions FROM booksTable ORDER BY uuid');
    expect(content(a)).toEqual(content(b));
  });
});

describe('a merge that fails', () => {
  it('at any statement: nothing has changed, also after a restart', async () => {
    const { lib, reopen } = await reopenableLibrary();
    await seeded(lib);
    const before = await everything(lib);
    let statements = 0;
    const counting = {
      ...lib.db,
      batch: (list: Parameters<typeof lib.db.batch>[0]) => {
        statements = list.length;
        return Promise.reject(new Error('simulated'));
      },
    };
    await expect(merge({ ...lib, db: counting }, BACKUP)).rejects.toMatchObject({
      code: 'write-failed',
    });
    expect(statements).toBeGreaterThan(10);
    for (let n = 0; n < statements; n++) {
      const db = asyncDb(lib.sql, { failAfterStatements: n });
      await expect(merge({ ...lib, db }, BACKUP), String(n)).rejects.toMatchObject({
        code: 'write-failed',
      });
      expect(await everything(lib), String(n)).toEqual(before);
    }
    expect(await everything(await reopen())).toEqual(before);
  });

  it('cut off after its covers were written: the next start clears up, and it can be done again', async () => {
    const { lib, reopen } = await reopenableLibrary();
    await seeded(lib);
    const before = await everything(lib);
    // Killed before the transaction: nothing is cleared up any more.
    const removeFile = vi.spyOn(lib.covers, 'removeFile').mockResolvedValue();
    const removeCopy = vi.spyOn(lib.safetyCopies, 'remove').mockResolvedValue();
    const db = { ...lib.db, batch: () => Promise.reject(new Error('killed')) };
    await expect(merge({ ...lib, db }, BACKUP)).rejects.toThrow();
    expect(removeFile).toHaveBeenCalledTimes(2);
    expect(removeCopy).toHaveBeenCalledTimes(1);
    const left = await everything(lib);
    expect(left.files).not.toEqual(before.files);
    expect(left.copies).toHaveLength(1);
    const restarted = await reopen();
    expect(await everything(restarted)).toEqual(before);
    expect(await merge(restarted, BACKUP)).toMatchObject({ added: 2, changed: 2 });
  });

  it('when the reply is lost after the commit, it has worked', async () => {
    const lib = await seeded();
    const db = {
      ...lib.db,
      batch: async (list: Parameters<typeof lib.db.batch>[0]) => {
        await lib.db.batch(list);
        throw new Error('the worker died');
      },
    };
    expect(await merge({ ...lib, db }, BACKUP)).toMatchObject({ added: 2 });
    expect(await new Repository(lib).readCover(4)).toEqual(jpeg(13));
    expect(await loadSafetyCopy(lib)).not.toBeNull();
  });

  it('when the database is gone, it says that the result is not known', async () => {
    const lib = await seeded();
    let gone = false;
    const db = {
      ...lib.db,
      select: (...args: Parameters<typeof lib.db.select>) =>
        gone ? Promise.reject(new Error('gone')) : lib.db.select(...args),
      batch: () => {
        gone = true;
        return Promise.reject(new Error('gone'));
      },
    };
    await expect(merge({ ...lib, db }, BACKUP)).rejects.toMatchObject({ code: 'result-unknown' });
  });

  it('on a full disk, or without a safety copy: nothing has changed', async () => {
    const lib = await seeded();
    const before = await everything(lib);
    lib.covers.failWritesAfter = 0;
    await expect(merge(lib, BACKUP)).rejects.toMatchObject({ code: 'storage-full' });
    lib.covers.failWritesAfter = null;
    expect(await everything(lib)).toEqual(before);
    const noCopy = onSafetyCopy(lib, () => {
      throw new Error('simulated');
    });
    await expect(merge(noCopy, BACKUP)).rejects.toMatchObject({ code: 'safety-copy-failed' });
    expect(await everything(lib)).toEqual(before);
    expect(await merge(noCopy, BACKUP, SKIP)).toMatchObject({ added: 2 });
  });

  it('refuses when the library changed after the preview', async () => {
    const lib = await seeded();
    const prepared = await prepareMerge(lib, { name: 'a.backup', bytes: BACKUP });
    await new Repository(lib).bulkSetDeleted(new Set([3]), true);
    const before = await everything(lib);
    await expect(
      mergeBackup(lib, prepared, { answers: new Map(), goals: 'mine' }),
    ).rejects.toMatchObject({ code: 'library-changed' });
    expect(await everything(lib)).toEqual(before);
  });

  it('refuses a damaged backup before comparing anything', async () => {
    const lib = await seeded();
    const bytes = makeBackup({ booksText: '{"title":1}' });
    await expect(prepareMerge(lib, { name: 'a.backup', bytes })).rejects.toMatchObject({
      code: 'entries-unreadable',
    });
  });
});

describe('older backups', () => {
  it('v4: with the covers in the entries and no uuids', async () => {
    const lib = await seeded();
    const bytes = zipSync({
      'books.backup': strToU8(
        [
          bookEntry(1, { notes: 'here' }),
          bookEntry(8, { cover: [...jpeg(8)] }),
          { ...bookEntry(9), date_modified: undefined, date_added: undefined },
        ]
          .map((e) => JSON.stringify(e))
          .join('@@@@@'),
      ),
    });
    const now = Date.UTC(2026, 11, 29);
    const file = { name: 'Openreads-4-x.backup', bytes };
    expect(await merge({ ...lib, now: () => now }, bytes, { name: file.name })).toMatchObject({
      added: 2,
      equal: 1,
      covers: 1,
    });
    expect(await new Repository(lib).readCover(4)).toEqual(jpeg(8));
    // Not 1970.
    expect((await new Repository(lib).getBook(5))!.dateAdded.epochMs).toBe(now);
    const revision = await contentRevision(lib.db);
    expect(await merge(lib, bytes, { name: file.name })).toMatchObject({ added: 0, equal: 3 });
    expect(await contentRevision(lib.db)).toBe(revision);
  });

  it('v3: an SQLite file, whose books have no dates and so are the older ones', async () => {
    const lib = await seeded();
    const v3 = (title: string, notes: string) => ({
      item_bookTitle: title,
      item_bookAuthor: 'Autrice Ñ',
      item_bookStatus: 'read',
      item_bookRating: 4,
      item_bookIsFav: 0,
      item_bookIsDeleted: 0,
      item_bookNotes: notes,
      item_bookCoverImg: jpeg(7),
    });
    const bytes = await makeV3({
      books: [v3('Book 2', 'old note'), v3('Older', 'x')],
      years: [{ item_year: '2020', item_challenge_books: 7, item_challenge_pages: null }],
    });
    const prepared = await prepareMerge(lib, { name: 'openreads_3_x.backup', bytes });
    expect(prepared.matches.questions.map((q) => q.book.title)).toEqual(['Book 2']);
    const choices = { answers: prepared.matches.suggested, goals: 'mine' } as const;
    expect(planOf(prepared, choices).changed[0]!.twoVersions).toContain('status');
    expect(await mergeBackup(lib, prepared, choices)).toMatchObject({ added: 1, covers: 2 });
    const second = (await new Repository(lib).getBook(2))!;
    expect([second.status, second.notes]).toEqual([2, 'old note']);
    expect((await lib.challenges.list()).map((c) => c.year)).toEqual([2026, 2020]);
    expect(await merge(lib, bytes, { name: 'openreads_3_x.backup' })).toMatchObject({ changed: 0 });
  });
});

it('undoing a CSV import spares the books that a merge found in the backup too', async () => {
  const lib = await memoryLibrary();
  const repo = new Repository(lib);
  const source = await seeded();
  const imported = (await new Repository(source).getAllBooks()).map((b) =>
    b.copyWith({ id: null }),
  );
  await repo.importAdditionalBooks(imported);
  expect(await undoableImport(lib.db)).toMatchObject({ unchanged: 3 });
  const added = bookEntry(9, { uuid: uuid(9) });
  await merge(lib, makeBackup({ books: [bookEntry(2, { uuid: uuid(2) }), added] }), SKIP);
  const last = (await undoableImport(lib.db))!;
  expect(last).toMatchObject({ unchanged: 2 });
  await undoImport(lib, last.id);
  expect(rows(lib).map((r) => r.title)).toEqual(['Book 2', 'Book 9']);
});

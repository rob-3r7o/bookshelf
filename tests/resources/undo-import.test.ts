// Undoing the last CSV import: what is remembered, what is offered and what is removed
// (src/database/last-import.ts, src/resources/undo-import.ts).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { withLibraryLock } from '../../src/core/helpers/backup/backup-general';
import { createBackup } from '../../src/core/helpers/backup/backup-export';
import { restoreBackupFile } from '../../src/core/helpers/backup/backup-import';
import { importBookwyrmCsv } from '../../src/core/helpers/backup/csv-import-bookwyrm';
import { importGoodreadsCsv } from '../../src/core/helpers/backup/csv-import-goodreads';
import { importOpenreadsCsv } from '../../src/core/helpers/backup/csv-import-openreads';
import { importStoryGraphCsv } from '../../src/core/helpers/backup/csv-import-storygraph';
import { BookFormat } from '../../src/core/constants/enums/book-format';
import { BookStatus } from '../../src/core/constants/enums/book-status';
import {
  addQuote,
  deleteBookPermanently,
  noteProgress,
  restoreBook,
  softDeleteBook,
  startReading,
  toggleFavourite,
} from '../../src/logic/actions/book-actions';
import { createEditBookDraft } from '../../src/logic/cubit/edit-book-cubit';
import { Book, type BookInit } from '../../src/model/book';
import { DartDateTime } from '../../src/model/dart-date-time';
import type { LibraryEvent } from '../../src/resources/library-events';
import { Repository } from '../../src/resources/repository';
import { loadSafetyCopy } from '../../src/resources/safety-copy';
import { undoableImport, undoImport, UNDO_IMPORT_MS } from '../../src/resources/undo-import';
import { makeV3 } from '../helpers/legacy-v3';
import { asyncDb, memoryLibrary, type TestLibrary } from '../helpers/library';
import { bookEntry, jpeg, makeBackup } from '../helpers/synthetic-backup';

const at = DartDateTime.parse('2026-01-01T00:00:00.000');
const book = (title: string, more: Partial<BookInit> = {}) =>
  new Book({
    title,
    author: 'A',
    status: BookStatus.forLater,
    readings: [],
    dateAdded: at,
    dateModified: at,
    ...more,
  });
const clock = () => at.epochMs;

/** A library with two books of its own. */
async function setup() {
  const lib = await memoryLibrary();
  const repo = new Repository(lib);
  await repo.insertBooks([book('Mine'), book('Mine too')]);
  return { lib, repo };
}
/** The same, after an import of three books. */
async function imported() {
  const { lib, repo } = await setup();
  const ids = await repo.importAdditionalBooks([book('One'), book('Two'), book('Three')]);
  return { lib, repo, ids };
}
const titles = (lib: TestLibrary) =>
  lib.sql.select('SELECT title FROM booksTable ORDER BY id').map((r) => r.title);
const record = (lib: TestLibrary) =>
  lib.sql.select("SELECT value FROM web_meta WHERE key = 'last_import'")[0]?.value as
    string | undefined;
const setRecord = (lib: TestLibrary, value: string) =>
  lib.sql.exec("INSERT OR REPLACE INTO web_meta (key, value) VALUES ('last_import', ?)", [value]);
const rememberedIds = (lib: TestLibrary) =>
  (JSON.parse(record(lib)!) as { books: [number][] }).books.map(([id]) => id);
const coverFiles = (lib: TestLibrary) => [...lib.covers.files.values()].flatMap((m) => [...m]);
/** Undoes what is offered; null when nothing is. */
async function undo(lib: TestLibrary) {
  const last = await undoableImport(lib.db);
  return last && undoImport(lib, last.id);
}
/** `now`: the date of the books by default, so that only what `change` does can be noticed. */
const saveInForm = async (
  repo: Repository,
  id: number,
  change: (form: ReturnType<ReturnType<typeof createEditBookDraft>['getState']>) => void,
  now = clock,
) => {
  const form = createEditBookDraft({ kind: 'edit', snapshot: (await repo.getBookSnapshot(id))! });
  change(form.getState());
  expect(await form.getState().save(repo, now)).toEqual({ kind: 'saved', id });
};

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('what an import remembers', () => {
  it('exactly the books that it added, also right after others were changed', async () => {
    const { lib, repo } = await setup();
    await toggleFavourite(repo, 1);
    vi.setSystemTime(1_800_000_000_000);
    const ids = await repo.importAdditionalBooks([book('One'), book('Two', { deleted: true })]);
    expect(rememberedIds(lib)).toEqual(ids);
    const { version, at: when, books } = JSON.parse(record(lib)!) as Record<string, unknown>;
    expect({ version, when }).toEqual({ version: 1, when: 1_800_000_000_000 });
    const uuids = lib.sql.select('SELECT uuid FROM booksTable WHERE id > 2 ORDER BY id');
    expect((books as string[][]).map(([, uuid]) => uuid)).toEqual(uuids.map((r) => r.uuid));
  });

  it('nothing without its books, and no books without it', async () => {
    const { lib, repo } = await imported();
    const before = record(lib);
    lib.sql.exec(
      "CREATE TRIGGER no_title BEFORE INSERT ON booksTable WHEN NEW.title = 'Bad' " +
        "BEGIN SELECT RAISE(ABORT, 'refused'); END",
    );
    await expect(repo.importAdditionalBooks([book('Good'), book('Bad')])).rejects.toThrow();
    expect(record(lib)).toBe(before);
    lib.sql.exec(
      'CREATE TRIGGER no_record BEFORE UPDATE ON web_meta ' +
        "WHEN NEW.key = 'last_import' BEGIN SELECT RAISE(ABORT, 'refused'); END",
    );
    await expect(repo.importAdditionalBooks([book('Good')])).rejects.toThrow('refused');
    expect(titles(lib)).toEqual(['Mine', 'Mine too', 'One', 'Two', 'Three']);
    expect(record(lib)).toBe(before);
  });

  it('is left alone by an import that adds nothing, and by books added in other ways', async () => {
    const { lib, repo } = await imported();
    const before = record(lib);
    expect((await repo.importBooksNotPresent([book('One'), book('Mine')])).ids).toEqual([]);
    expect(await repo.importAdditionalBooks([])).toEqual([]);
    await repo.insertBook(book('By hand'));
    await repo.insertBooks([book('By hand too')]);
    await repo.addBook(book('With a cover'), { kind: 'set', bytes: jpeg(1) });
    expect(record(lib)).toBe(before);
    expect(await undo(lib)).toEqual({ removed: 3, kept: 0 });
    expect(titles(lib)).toEqual(['Mine', 'Mine too', 'By hand', 'By hand too', 'With a cover']);
  });

  it('only the books that were not there yet, when those are skipped', async () => {
    const { lib, repo } = await setup();
    const { ids } = await repo.importBooksNotPresent([book('Mine'), book('New')]);
    expect(rememberedIds(lib)).toEqual(ids);
    expect(await undo(lib)).toEqual({ removed: 1, kept: 0 });
    expect(titles(lib)).toEqual(['Mine', 'Mine too']);
  });
});

describe('undoing an import', () => {
  it('removes its books, forgets it and says which books are gone', async () => {
    const { lib, ids } = await imported();
    const events: LibraryEvent[] = [];
    lib.events.subscribe((e) => void events.push(e));
    const { at: when, ...offer } = (await undoableImport(lib.db))!;
    expect(offer).toEqual({ id: ids[0], unchanged: 3, changed: 0 });
    expect(Math.abs(when - Date.now())).toBeLessThan(60_000);
    expect(await undoImport(lib, offer.id)).toEqual({ removed: 3, kept: 0 });
    expect(titles(lib)).toEqual(['Mine', 'Mine too']);
    expect(record(lib)).toBeUndefined();
    expect(await undoableImport(lib.db)).toBeNull();
    expect(events).toEqual([expect.objectContaining({ kind: 'books', ids, undone: true })]);
  });

  it.each<[string, (repo: Repository, id: number) => Promise<unknown>]>([
    ['the title', (repo, id) => saveInForm(repo, id, (f) => f.setTitle('Other'))],
    ['the rating', (repo, id) => saveInForm(repo, id, (f) => f.setRating(37))],
    ['the tags', (repo, id) => saveInForm(repo, id, (f) => f.addTag('new'))],
    ['the readings', (repo, id) => saveInForm(repo, id, (f) => f.addReading())],
    ['favourite', toggleFavourite],
    ['the status', (repo, id) => startReading(repo, id, clock)],
    ['a quote', (repo, id) => addQuote(repo, id, { text: 'Q', page: 1, added: '2026-01-01' })],
    [
      'the format of several',
      (repo, id) => repo.bulkUpdateBookFormat(new Set([id]), BookFormat.ebook),
    ],
    ['the author of several', (repo, id) => repo.bulkUpdateBookAuthor(new Set([id]), 'B')],
    ['the publisher of several', (repo, id) => repo.bulkUpdateBookPublisher(new Set([id]), 'P')],
    ['the series of several', (repo, id) => repo.bulkUpdateBookSeries(new Set([id]), 'S')],
    [
      'the genres of several',
      (repo, id) => repo.bulkUpdateBookGenres(new Set([id]), ['g:fantasy'], 'add'),
    ],
  ])('keeps a book that was changed: %s', async (_, change) => {
    const { lib, repo, ids } = await imported();
    await change(repo, ids[1]!);
    const kept = await repo.getBook(ids[1]!);
    expect(await undoableImport(lib.db)).toMatchObject({ unchanged: 2, changed: 1 });
    expect(await undo(lib)).toEqual({ removed: 2, kept: 1 });
    expect(await repo.getBook(ids[1]!)).toEqual(kept);
    expect((await repo.getAllBooks()).map((b) => b.id)).toEqual([1, 2, ids[1]]);
    expect(await undoableImport(lib.db)).toBeNull(); // only once
  });

  it('keeps a book in progress when a page was noted', async () => {
    const { lib, repo } = await setup();
    const [id] = await repo.importAdditionalBooks([
      book('Reading', { status: BookStatus.inProgress, pages: 300 }),
      book('Other'),
    ]);
    await noteProgress(repo, id!, { unit: 'page', value: 20 }, clock, []);
    expect(await undo(lib)).toEqual({ removed: 1, kept: 1 });
  });

  it('removes books from the trash too, and those that were there and back', async () => {
    const { lib, repo, ids } = await imported();
    await softDeleteBook(repo, ids[0]!);
    await softDeleteBook(repo, ids[1]!);
    await restoreBook(repo, ids[1]!);
    expect(await undo(lib)).toEqual({ removed: 3, kept: 0 });
    expect(titles(lib)).toEqual(['Mine', 'Mine too']);
  });

  it('removes a book with its downloaded cover, and leaves the covers of others', async () => {
    const { lib, repo, ids } = await imported();
    await repo.saveCovers(new Map([[1, { bytes: jpeg(9), blurHash: 'LMINE0000000' }]]));
    await repo.saveCovers(new Map([[ids[0]!, { bytes: jpeg(1), blurHash: 'LTEST0000000' }]]));
    await repo.saveCovers(new Map([[ids[2]!, { bytes: jpeg(3), blurHash: null }]]));
    const [missing] = await repo.listBooksMissingBlurHash(0, 9);
    await repo.setBlurHashesIfCoversUnchanged([{ ...missing!, blurHash: 'LTEST0000001' }]);
    expect(coverFiles(lib)).toHaveLength(3);
    expect(await undo(lib)).toEqual({ removed: 3, kept: 0 });
    expect(coverFiles(lib).map(([, bytes]) => bytes)).toEqual([jpeg(9)]);
    expect(lib.sql.select('SELECT book_id FROM web_covers')).toEqual([{ book_id: 1 }]);
    expect(await repo.readCover(1)).toEqual(jpeg(9));
  });

  it("keeps a book whose cover is the user's own, with the cover", async () => {
    const { lib, repo, ids } = await imported();
    await repo.saveCovers(new Map([[ids[0]!, { bytes: jpeg(1), blurHash: 'LTEST0000000' }]]));
    const later = () => at.epochMs + 1;
    await saveInForm(repo, ids[0]!, (f) => f.setCover(jpeg(2), 'LTEST0000001'), later); // a better one
    await saveInForm(repo, ids[1]!, (f) => f.setCover(jpeg(3), 'LTEST0000002'), later);
    await softDeleteBook(repo, ids[1]!);
    expect(await undoableImport(lib.db)).toMatchObject({ unchanged: 1, changed: 2 });
    expect(await undo(lib)).toEqual({ removed: 1, kept: 2 });
    expect(titles(lib)).toEqual(['Mine', 'Mine too', 'One', 'Two']);
    expect(await repo.readCover(ids[0]!)).toEqual(jpeg(2));
    expect(await repo.readCover(ids[1]!)).toEqual(jpeg(3));
  });

  it('succeeds when a cover file cannot be removed: it goes with the next cleanup', async () => {
    const { lib, repo, ids } = await imported();
    await repo.saveCovers(new Map([[ids[0]!, { bytes: jpeg(1), blurHash: null }]]));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(lib.covers, 'removeFile').mockRejectedValueOnce(new Error('in use'));
    expect(await undo(lib)).toEqual({ removed: 3, kept: 0 });
    expect(warn).toHaveBeenCalled();
    await repo.insertBook(book('Next'));
    expect(coverFiles(lib)).toEqual([]);
  });

  it('does without the books that were deleted for good before', async () => {
    const { lib, repo, ids } = await imported();
    await deleteBookPermanently(repo, ids[0]!);
    expect(await undoableImport(lib.db)).toMatchObject({ id: ids[0], unchanged: 2, changed: 0 });
    expect(await undo(lib)).toEqual({ removed: 2, kept: 0 });
    const none = await imported();
    await none.repo.deleteBooksAndCovers(new Set(none.ids));
    expect(await undoableImport(none.lib.db)).toBeNull();
  });

  it('leaves a book alone that has the id of an imported one, even with the same content', async () => {
    const { lib, ids } = await imported();
    const [row] = lib.sql.select('SELECT * FROM booksTable WHERE id = ?', [ids[0]!]);
    lib.sql.exec('DELETE FROM booksTable WHERE id = ?', [ids[0]!]);
    const copy = { ...row, uuid: '00000000-0000-4000-8000-000000000001' };
    lib.sql.exec(
      `INSERT INTO booksTable (${Object.keys(copy).join()}) VALUES (${Object.keys(copy).fill('?').join()})`,
      Object.values(copy),
    );
    expect(await undo(lib)).toEqual({ removed: 2, kept: 0 });
    expect(titles(lib)).toEqual(['Mine', 'Mine too', 'One']);
  });

  it('is for the last import only', async () => {
    const { lib, repo, ids } = await imported();
    const second = await repo.importAdditionalBooks([book('Four')]);
    expect(await undoableImport(lib.db)).toMatchObject({ id: second[0], unchanged: 1 });
    await expect(undoImport(lib, ids[0]!)).rejects.toThrow('can no longer be undone');
    expect(titles(lib)).toEqual(['Mine', 'Mine too', 'One', 'Two', 'Three', 'Four']);
    expect(await undo(lib)).toEqual({ removed: 1, kept: 0 });
    expect(titles(lib)).toEqual(['Mine', 'Mine too', 'One', 'Two', 'Three']);
    expect(await undoableImport(lib.db)).toBeNull();
  });

  it('is offered for 30 days, also when the clock was wrong', async () => {
    const start = 1_800_000_000_000;
    vi.setSystemTime(start);
    const { lib, ids } = await imported();
    for (const [days, offered] of [
      [30, true],
      [-30, true],
      [0, true],
    ] as const) {
      vi.setSystemTime(start + days * 24 * 60 * 60_000);
      expect((await undoableImport(lib.db)) !== null, `${days} days`).toBe(offered);
    }
    for (const late of [UNDO_IMPORT_MS + 1, -UNDO_IMPORT_MS - 1]) {
      vi.setSystemTime(start + late);
      expect(await undoableImport(lib.db)).toBeNull();
      await expect(undoImport(lib, ids[0]!)).rejects.toThrow('can no longer be undone');
    }
    expect(titles(lib)).toHaveLength(5);
  });

  it('decides when it runs, not when the user was asked', async () => {
    const { lib, repo, ids } = await imported();
    const last = (await undoableImport(lib.db))!;
    expect(last.unchanged).toBe(3);
    // The edit has the lock when the undo starts.
    const editing = repo.bulkUpdateBookAuthor(new Set([ids[2]!]), 'B');
    const undoing = undoImport(lib, last.id);
    await editing;
    expect(await undoing).toEqual({ removed: 2, kept: 1 });
    expect(titles(lib)).toEqual(['Mine', 'Mine too', 'Three']);
  });

  it('waits for the library lock', async () => {
    const { lib, ids } = await imported();
    let release!: () => void;
    const held = withLibraryLock(() => new Promise<void>((r) => (release = r)));
    const undoing = undoImport(lib, ids[0]!);
    await new Promise((r) => setTimeout(r, 10));
    expect(titles(lib)).toHaveLength(5);
    release();
    await held;
    expect(await undoing).toEqual({ removed: 3, kept: 0 });
  });

  it('a write that fails half way leaves books, covers and record as they were', async () => {
    const { lib, repo, ids } = await imported();
    await repo.saveCovers(new Map([[ids[0]!, { bytes: jpeg(1), blurHash: null }]]));
    const events = vi.fn();
    lib.events.subscribe(events);
    const before = [titles(lib), record(lib), coverFiles(lib)];
    const failing = { ...lib, db: asyncDb(lib.sql, { failAfterStatements: 1 }) };
    await expect(undoImport(failing, ids[0]!)).rejects.toThrow('simulated failure');
    expect([titles(lib), record(lib), coverFiles(lib)]).toEqual(before);
    expect(events).not.toHaveBeenCalled();
    expect(await undo(lib)).toEqual({ removed: 3, kept: 0 });
  });
});

describe('a record that cannot be used', () => {
  const id = '00000000-0000-4000-8000-000000000001';
  it.each<[string, string]>([
    ['no JSON', '{"version":1,"at":1'],
    ['empty', ''],
    ['null', 'null'],
    ['a number', '1'],
    ['a list', '[1]'],
    ['no version', '{"at":NOW,"books":[[3,"ID","x"]]}'],
    ['a later version', '{"version":2,"at":NOW,"books":[[3,"ID","x"]]}'],
    ['no date', '{"version":1,"books":[[3,"ID","x"]]}'],
    ['a date that is none', '{"version":1,"at":"NOW","books":[[3,"ID","x"]]}'],
    ['no books', '{"version":1,"at":NOW}'],
    ['an empty list of books', '{"version":1,"at":NOW,"books":[]}'],
    ['a book that is none', '{"version":1,"at":NOW,"books":[[3,"ID","x"],null]}'],
    ['an id that is none', '{"version":1,"at":NOW,"books":[["3","ID","x"]]}'],
    ['no uuid', '{"version":1,"at":NOW,"books":[[3,null,"x"]]}'],
    ['no fingerprint', '{"version":1,"at":NOW,"books":[[3,"ID"]]}'],
    ['a book twice', '{"version":1,"at":NOW,"books":[[3,"ID","x"],[3,"ID","x"]]}'],
  ])('%s: nothing is offered and nothing is removed', async (_, text) => {
    const { lib } = await imported();
    setRecord(lib, text.replaceAll('NOW', String(Date.now())).replaceAll('ID', id));
    expect(await undoableImport(lib.db)).toBeNull();
    await expect(undoImport(lib, 3)).rejects.toThrow('can no longer be undone');
    expect(titles(lib)).toHaveLength(5);
  });

  it('is replaced by the next import', async () => {
    const { lib, repo } = await imported();
    setRecord(lib, 'damaged');
    await repo.importAdditionalBooks([book('Four')]);
    expect(await undo(lib)).toEqual({ removed: 1, kept: 0 });
  });
});

describe('what replaces the library forgets the import', () => {
  const v5 = makeBackup({ books: [bookEntry(3), bookEntry(4)] });
  const fixture = (name: string) => new Uint8Array(readFileSync(path.join('tests/fixtures', name)));

  it.each<[string, () => Uint8Array | Promise<Uint8Array>, string]>([
    ['a backup', () => v5, 'mine.backup'],
    [
      'a backup of version 4',
      () => fixture('Openreads-4-synthetic.backup'),
      'Openreads-4-a.backup',
    ],
    [
      'a backup of version 3',
      () => makeV3({ books: [{ id: 1, item_bookTitle: 'Old', item_bookAuthor: 'A' }] }),
      'openreads_3_a.backup',
    ],
  ])('restoring %s', async (_, bytes, name) => {
    const { lib } = await imported();
    await restoreBackupFile(lib, { name, bytes: await bytes() });
    expect(record(lib)).toBeUndefined();
    expect(await undoableImport(lib.db)).toBeNull();
  });

  it('restoring the safety copy, which brings the books back but not the offer', async () => {
    const { lib, repo } = await imported();
    await restoreBackupFile(lib, { name: 'a.backup', bytes: v5 });
    await repo.importAdditionalBooks([book('Another')]);
    const copy = (await loadSafetyCopy(lib))!;
    await restoreBackupFile(lib, { name: 'safety-copy.backup', bytes: copy.bytes });
    expect(titles(lib)).toEqual(['Mine', 'Mine too', 'One', 'Two', 'Three']);
    expect(record(lib)).toBeUndefined();
  });

  it('removing all books', async () => {
    const { lib, repo } = await imported();
    expect(await repo.removeAllBooks()).toBe(5);
    expect(record(lib)).toBeUndefined();
  });

  it('but not a restore that fails', async () => {
    const { lib } = await imported();
    const before = record(lib);
    const failing = { ...lib, db: asyncDb(lib.sql, { failAfterStatements: 4 }) };
    await expect(restoreBackupFile(failing, { name: 'a.backup', bytes: v5 })).rejects.toThrow();
    expect(record(lib)).toBe(before);
    expect(await undo(lib)).toEqual({ removed: 3, kept: 0 });
  });

  it('and no backup holds it', async () => {
    const { lib } = await imported();
    const files = Object.entries(unzipSync((await createBackup(lib)).bytes));
    const [, , fingerprint] = (JSON.parse(record(lib)!) as { books: string[][] }).books[0]!;
    expect(files.length).toBeGreaterThan(1);
    for (const [name, bytes] of files) {
      expect(strFromU8(bytes), name).not.toContain('last_import');
      expect(strFromU8(bytes), name).not.toContain(fingerprint);
    }
  });
});

// What the app writes when it saves a book must match what the importer wrote.
describe('the books of every kind of CSV file', () => {
  it.each([
    ['openreads-full.csv', importOpenreadsCsv],
    ['openreads-export-golden.csv', importOpenreadsCsv],
    ['openreads-legacy-no-publisher-readings.csv', importOpenreadsCsv],
    ['openreads-semicolon-bom.csv', importOpenreadsCsv],
    ['goodreads-synthetic.csv', importGoodreadsCsv],
    ['storygraph_2024.csv', importStoryGraphCsv],
    ['storygraph_2026.csv', importStoryGraphCsv],
    ['bookwyrm-synthetic.csv', importBookwyrmCsv],
    ['bookwyrm-old-export.csv', importBookwyrmCsv],
  ])('%s: unchanged with a downloaded cover, and changed by an edit', async (name, run) => {
    const csv = new Uint8Array(readFileSync(path.join('tests/fixtures/csv', name)));
    const { lib, repo } = await setup();
    const { ids } = await run(repo, csv);
    expect(ids.length).toBeGreaterThan(0);
    await repo.saveCovers(new Map(ids.map((id) => [id, { bytes: jpeg(1), blurHash: null }])));
    for (const id of ids) {
      await toggleFavourite(repo, id); // and back: every save writes the whole book
      await toggleFavourite(repo, id);
    }
    expect(await undoableImport(lib.db)).toMatchObject({ unchanged: ids.length, changed: 0 });
    for (const id of ids) await saveInForm(repo, id, (f) => f.setNotes('Mine now'));
    expect(await undoableImport(lib.db)).toBeNull();
    expect(titles(lib)).toHaveLength(2 + ids.length);
  });
});

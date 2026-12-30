// Series, progress and quotes (web schema 7): the database, backups and CSV keep them.
import type { BookGenre } from '../../src/model/book-genre';
import { describe, expect, it } from 'vitest';
import { BookStatus } from '../../src/core/constants/enums/enums';
import { csvExportRows, CSV_EXPORT_HEADER } from '../../src/core/helpers/backup/csv-export';
import { buildCsvExport } from '../../src/core/helpers/backup/csv-export';
import { seriesOf } from '../../src/core/helpers/backup/csv-import-goodreads';
import { parseOpenreadsCsv } from '../../src/core/helpers/backup/csv-import-openreads';
import { Book, type BookInit } from '../../src/model/book';
import type { OtherVersion } from '../../src/model/other-version';
import { duplicateDraftSource } from '../../src/logic/actions/book-actions';
import { DartDateTime } from '../../src/model/dart-date-time';
import { Repository } from '../../src/resources/repository';
import { memoryLibrary } from '../helpers/library';

const date = DartDateTime.parse('2026-12-01T00:00:00.000');
const book = (init: Partial<BookInit> = {}) =>
  new Book({
    title: 'The Well of Ascension',
    author: 'A. Writer',
    status: BookStatus.inProgress,
    readings: [],
    dateAdded: date,
    dateModified: date,
    ...init,
  });
const extras: Partial<BookInit> = {
  series: 'Mistborn',
  seriesNumber: 2.5,
  progress: [
    { day: '2026-12-01', unit: 'page', value: 10 },
    { day: '2026-12-02', unit: 'percent', value: 45 },
  ],
  quotes: [{ text: 'One; "two",\nthree', page: 12, added: '2026-12-02T10:00:00.000Z' }],
};
const extrasOf = ({ series, seriesNumber, progress, quotes }: Book) => ({
  series,
  seriesNumber,
  progress,
  quotes,
});

describe('series, progress and quotes', () => {
  it('are not in the JSON of a book without them', () => {
    expect(Object.keys(book().toJSON()).filter((key) => key.startsWith('bs_'))).toEqual([]);
  });

  it('survive JSON', () => {
    const json = JSON.parse(JSON.stringify(book(extras).toJSON())) as Record<string, unknown>;
    expect(extrasOf(Book.fromJSON(json))).toEqual(extras);
  });

  it('never make a book unreadable when damaged', () => {
    const json = { ...book().toJSON(), id: 1 } as Record<string, unknown>;
    const damaged = { bs_series: 5, bs_series_number: 'x', bs_progress: [], bs_quotes: '{"a":' };
    expect(extrasOf(Book.fromJSON({ ...json, ...damaged }))).toEqual({
      series: null,
      seriesNumber: null,
      progress: [],
      quotes: [],
    });
  });

  it('are saved, and cleared by an update without them', async () => {
    const repo = new Repository(await memoryLibrary());
    const id = await repo.insertBook(book(extras));
    const saved = (await repo.getBook(id))!;
    expect(extrasOf(saved)).toEqual(extras);
    await repo.updateBook(
      saved.copyWith({ series: null, seriesNumber: null, progress: [], quotes: [] }),
    );
    expect(extrasOf((await repo.getBook(id))!)).toEqual(extrasOf(book()));
  });

  it('refuses the backup separator in them', async () => {
    const repo = new Repository(await memoryLibrary());
    await expect(repo.insertBook(book({ series: 'a@@@@@b' }))).rejects.toThrow(/@@@@@/);
  });

  it('sets the series of many books at once and keeps their numbers', async () => {
    const repo = new Repository(await memoryLibrary());
    const first = await repo.insertBook(book({ seriesNumber: 1 }));
    const second = await repo.insertBook(book({ series: 'Old' }));
    await repo.bulkUpdateBookSeries(new Set([first, second]), 'New');
    expect((await repo.getBook(first))!).toMatchObject({ series: 'New', seriesNumber: 1 });
    expect((await repo.getBook(second))!.series).toBe('New');
  });

  it('adds genres to many books and takes them away; what else each has stays', async () => {
    const lib = await memoryLibrary();
    const repo = new Repository(lib);
    const ids: number[] = [];
    for (const genres of [['c:Epic', 'g:horror'], [], ['g:fantasy']] as BookGenre[][])
      ids.push(await repo.insertBook(book({ genres })));
    const genres = async () => Promise.all(ids.map(async (id) => (await repo.getBook(id))!.genres));
    const events: unknown[] = [];
    lib.events.subscribe((event) => events.push(event));
    await repo.bulkUpdateBookGenres(new Set(ids), ['g:fantasy', 'c:EPIC'], 'add');
    expect(await genres()).toEqual([
      ['c:Epic', 'g:fantasy', 'g:horror'],
      ['c:EPIC', 'g:fantasy'],
      ['c:EPIC', 'g:fantasy'],
    ]);
    await repo.bulkUpdateBookGenres(new Set(ids), ['c:epic', 'g:horror'], 'remove');
    expect(await genres()).toEqual([['g:fantasy'], ['g:fantasy'], ['g:fantasy']]);
    // Only the books that change are written, so that nothing else is sent to other devices.
    await repo.bulkUpdateBookGenres(new Set(ids), ['g:horror'], 'remove');
    await repo.bulkUpdateBookGenres(new Set([ids[0]!]), ['g:fantasy'], 'remove');
    expect(await genres()).toEqual([[], ['g:fantasy'], ['g:fantasy']]);
    expect(events.map((event) => (event as { ids: number[] }).ids)).toEqual([
      ids,
      ids,
      [],
      [ids[0]],
    ]);
  });
});

describe('other versions (web schema 8)', () => {
  const versions: OtherVersion[] = [
    { values: { notes: 'as it was' }, changed: '2026-01-02T00:00:00.000' },
    { values: { bs_series: 'Mistborn', bs_series_number: null }, changed: '' },
  ];

  it('are saved, stay through an edit of the book, and are left behind by a duplicate', async () => {
    const repo = new Repository(await memoryLibrary());
    const id = await repo.insertBook(book({ versions }));
    const saved = (await repo.getBook(id))!;
    expect(saved.versions).toEqual(versions);
    // The form was opened before a merge wrote them.
    await repo.overwriteBook(saved.copyWith({ title: 'New', versions: [] }), { kind: 'keep' });
    expect((await repo.getBook(id))!).toMatchObject({ title: 'New', versions });
    expect(duplicateDraftSource(saved, Date.now).versions).toEqual([]);
  });

  it('genres stay as stored when the form is saved over them, unless it changed them', async () => {
    const repo = new Repository(await memoryLibrary());
    const id = await repo.insertBook(book({ genres: ['g:fantasy'] }));
    const draft = (await repo.getBook(id))!.copyWith({ genres: ['g:horror'] });
    await repo.overwriteBook(draft, { kind: 'keep' });
    expect((await repo.getBook(id))!.genres).toEqual(['g:fantasy']);
    await repo.overwriteBook(draft, { kind: 'keep' }, undefined, { genresChosen: true });
    expect((await repo.getBook(id))!.genres).toEqual(['g:horror']);
  });

  it('a damaged one is left out, the others stay', () => {
    const raw: unknown[] = [
      versions[0],
      { values: { bs_series: 'Mistborn' } },
      null,
      { values: {} },
      { values: { id: 5 } },
      { values: { __proto__: null, constructor: 'x' } },
      { values: { title: 'a', author: 'b' } },
      { values: { pages: '12' } },
      { values: { bs_series_number: 1 } },
      { values: { notes: '' } },
    ];
    const read = (bs_versions: unknown) =>
      Book.fromJSON({ ...book().toJSON(), id: 1, bs_versions }).versions;
    expect(read(JSON.stringify(raw))).toEqual(versions);
    for (const damaged of ['[', '{}', '5', 7, null]) expect(read(damaged)).toEqual([]);
  });
});

describe('CSV', () => {
  it('has the columns only when a book uses them', () => {
    expect(csvExportRows([book()])[0]).toEqual([...CSV_EXPORT_HEADER]);
    const rows = csvExportRows([book(), book(extras)]);
    expect(rows[0]!.slice(-4)).toEqual(['series', 'series_number', 'progress', 'quotes']);
    expect(rows[1]!.slice(-4)).toEqual(['', '', '', '']);
  });

  it('reads back what it wrote', () => {
    const { books, skipped } = parseOpenreadsCsv(buildCsvExport([book(extras), book()]));
    expect(skipped).toEqual([]);
    expect(books.map(extrasOf)).toEqual([extras, extrasOf(book())]);
  });

  it('finds the series in a Goodreads title', () => {
    expect(seriesOf('The Final Empire (Mistborn, #1)')).toEqual({
      series: 'Mistborn',
      seriesNumber: 1,
    });
    expect(seriesOf('Edgedancer (The Stormlight Archive, #2.5)')).toEqual({
      series: 'The Stormlight Archive',
      seriesNumber: 2.5,
    });
    expect(seriesOf('Guards! Guards! (Discworld, #8; City Watch, #1)')).toEqual({
      series: 'Discworld',
      seriesNumber: 8,
    });
    expect(seriesOf('Dune (Collected Edition)')).toEqual({});
    expect(seriesOf('Dune')).toEqual({});
  });
});

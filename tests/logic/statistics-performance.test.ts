import { describe, expect, it } from 'vitest';
import { restoreBackup } from '../../src/core/helpers/backup/backup-import';
import { Repository } from '../../src/resources/repository';
import { createAppStores } from '../../src/ui/app-shell/app-stores';
import { memoryLibrary } from '../helpers/library';
import { jpeg, makeBackup } from '../helpers/synthetic-backup';
import { BookFormat, BookStatus } from '../../src/core/constants/enums/enums';
import { Book } from '../../src/model/book';
import { DartDateTime } from '../../src/model/dart-date-time';
import { Reading } from '../../src/model/reading';
import { mixedLibrary } from '../helpers/statistics-workload';
import {
  computeStatistics,
  occurrencesForYear,
  statisticsForYear,
} from '../../src/logic/statistics/compute-statistics';
import { defaultSummaryOptions, selectYearSummary } from '../../src/logic/statistics/year-summary';

const added = DartDateTime.local(2020, 1, 1);

function coldCoveredLibrary(): Book[] {
  return Array.from(
    { length: 2000 },
    (_, i) =>
      new Book({
        id: i + 1,
        title: `Covered synthetic book ${i + 1}`,
        author: `Synthetic author ${i + 1}`,
        status: BookStatus.read,
        bookFormat: (i % 4) as BookFormat,
        pages: 100,
        hasCover: true,
        readings: [new Reading(added, DartDateTime.local(2026, 1, 9), null)],
        dateAdded: added,
        dateModified: added,
      }),
  );
}

describe('P4-9 deterministic 2,000-book workload', () => {
  it('aggregates eligible readings in all four formats across ten years', () => {
    const books = mixedLibrary();
    expect(books).toHaveLength(2000);
    expect(books.reduce((n, b) => n + b.readings.length, 0)).toBe(4996);
    const result = computeStatistics(books);
    expect(result.years).toEqual([2029, 2028, 2027, 2026, 2025, 2024, 2023, 2022, 2021, 2020]);
    expect(
      [...result.occurrencesByYear.values()].reduce((n, rows) => n + rows.length, 0),
    ).toBeGreaterThan(0);
    for (const format of [
      BookFormat.paperback,
      BookFormat.hardcover,
      BookFormat.ebook,
      BookFormat.audiobook,
    ]) {
      const expected = books
        .filter((b) => !b.deleted && b.status === BookStatus.read && b.bookFormat === format)
        .flatMap((b) => b.readings)
        .filter((r) => r.finishDate !== null).length;
      expect(expected).toBeGreaterThan(0);
      expect(result.all.booksByMonth.byFormat[format].reduce((n, count) => n + count, 0)).toBe(
        expected,
      );
    }
  });

  it('selects only the first 52 covered tiles while retaining 2,000 totals', () => {
    const result = computeStatistics(coldCoveredLibrary());
    const period = statisticsForYear(result, 2026);
    const selection = selectYearSummary(
      period,
      occurrencesForYear(result, 2026),
      result.coverById,
      {
        ...defaultSummaryOptions,
        covers: true,
      },
    );
    expect(period.metrics.finishedBooks).toBe(2000);
    expect(period.metrics.finishedPages).toBe(200_000);
    expect(selection.count).toBe(2000);
    expect(selection.tiles).toHaveLength(52);
    expect(selection.tiles.map((item) => item.bookId)).toEqual(
      Array.from({ length: 52 }, (_, i) => i + 1),
    );
    expect(new Set(selection.tiles.map((item) => item.bookId)).size).toBe(52);
  });
});

it('converges after burst writes, backfill, restore and delayed pre-restore loads', async () => {
  const lib = await memoryLibrary();
  const repo = new Repository(lib);
  const books = coldCoveredLibrary().map((b) => ({ ...b.toJSON(), has_cover: 0 }));
  const backup = (pages: number, goal: number) =>
    makeBackup({
      books: books.map((b, i) => ({ ...b, pages, has_cover: i === 0 ? 1 : 0 })),
      covers: { 1: jpeg(1) },
      challenges: JSON.stringify({ year: 2026, books: goal, pages: null }),
    });
  await restoreBackup(lib, backup(100, 50), { skipSafetyCopy: true });
  const stores = createAppStores(lib, { storage: null, warn: () => undefined });
  const { statistics, library, challenges } = stores;
  const stops = [
    statistics.getState().start(),
    library.getState().start(),
    challenges.getState().start(),
  ];
  const ready = () => expect.poll(() => statistics.getState().status).toBe('ready');
  try {
    await ready();
    expect(statistics.getState().statistics!.all.metrics.finishedPages).toBe(200000);
    const events: string[] = [];
    stops.push(
      lib.events.subscribe((e) => {
        events.push(e.kind);
      }),
    );
    const select = lib.db.select.bind(lib.db);
    let release!: () => void;
    const delayed = new Promise<void>((resolve) => {
      release = resolve;
    });
    let hold = true;
    let pending = 0;
    lib.db.select = async (sql, bind) => {
      const wait = hold && sql === 'SELECT * FROM booksTable WHERE deleted = 0';
      const rows = await select(sql, bind);
      if (wait) {
        pending++;
        await delayed;
        pending--;
      }
      return rows;
    };
    const edits = library.getState().books.slice(0, 6);
    await Promise.all(edits.map((b, i) => repo.updateBook(b.copyWith({ pages: 800 + i }))));
    await Promise.all([
      lib.challenges.change(2026, 61, null),
      lib.challenges.change(2026, 62, null),
    ]);
    const [missing] = await repo.listBooksMissingBlurHash(0, 1);
    expect(
      await repo.setBlurHashesIfCoversUnchanged([
        { ...missing!, blurHash: 'LEHV6nWB2yk8pyo0adR*.7kCMdnj' },
      ]),
    ).toEqual([1]);
    lib.events.emit({ kind: 'covers', ids: [1] });
    expect(pending).toBeGreaterThan(0);
    expect(statistics.getState().status).toBe('loading');
    hold = false;
    const generation = statistics.getState().generation;
    const published: number[][] = [];
    stops.push(
      statistics.subscribe((s) => {
        if (s.status === 'ready')
          published.push([s.statistics!.all.metrics.finishedPages, s.goals!.challenges[0]!.books!]);
      }),
    );
    await restoreBackup(lib, backup(321, 77), { skipSafetyCopy: true });
    await lib.challenges.change(2026, 88, null);
    await ready();
    release();
    await expect.poll(() => pending).toBe(0);
    await new Promise((resolve) => setTimeout(resolve, 0));
    const state = statistics.getState();
    expect(state.generation).toBe(generation + 1);
    expect(state.status).toBe('ready');
    expect(state.statistics!.all.metrics.finishedPages).toBe(642000);
    expect(state.statistics).toEqual(computeStatistics(await repo.getAllNotDeletedBooks()));
    expect(state.goals!.challenges[0]!.books).toBe(88);
    expect(published.at(-1)).toEqual([642000, 88]);
    expect(
      published.every(([pages, goal]) => pages === 642000 && (goal === 77 || goal === 88)),
    ).toBe(true);
    expect(events).toEqual([
      ...Array<string>(6).fill('books'),
      'challenges',
      'challenges',
      'books',
      'covers',
      'all',
      'challenges',
    ]);
    expect(library.getState().committedLoadId).toBe(library.getState().requestedLoadId);
  } finally {
    for (const stop of stops) stop();
  }
}, 20000);

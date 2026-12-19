// Golden cases for the filter half of applySortAndFilter (books_screen.dart:35-300), derived by
// hand from the Dart rules. All cases sort by title ascending so the expected order is readable.
import { describe, expect, it } from 'vitest';
import { BookFormat } from '../../../src/core/constants/enums/book-format';
import { BookStatus } from '../../../src/core/constants/enums/book-status';
import { SortType } from '../../../src/core/constants/enums/sort-type';
import { applySortAndFilter } from '../../../src/logic/sort/apply-sort-and-filter';
import { defaultSortState, type SortState } from '../../../src/logic/sort/sort-state';
import { day, mk, reading, titles } from './fixtures';

const S = '|||||';
const filtered = (
  books: ReturnType<typeof mk>[],
  changes: Partial<SortState>,
  list: BookStatus = BookStatus.read,
) =>
  titles(
    applySortAndFilter(
      books,
      { ...defaultSortState(list), sortType: SortType.byTitle, isAsc: true, ...changes },
      list,
    ),
  );

describe('favourite filter (read list only)', () => {
  const books = [mk('c', { favourite: true }), mk('b'), mk('a', { favourite: true })];

  it('keeps only favourites in the read list', () => {
    expect(filtered(books, { onlyFavourite: true })).toEqual(['a', 'c']);
    expect(filtered(books, { onlyFavourite: false })).toEqual(['a', 'b', 'c']);
  });

  it('is ignored by the other three lists (they have no such filter)', () => {
    for (const list of [BookStatus.inProgress, BookStatus.forLater, BookStatus.unfinished]) {
      expect(filtered(books, { onlyFavourite: true }, list)).toEqual(['a', 'b', 'c']);
    }
  });
});

describe('finish year filter (read list only)', () => {
  const books = [
    mk('twoYears', {
      readings: [reading(day(2020, 12, 1), day(2021, 1, 5)), reading(null, day(2023, 6, 1))],
    }),
    mk('only2021', { readings: [reading(null, day(2021, 12, 31, 23, 59))] }),
    mk('startOnly2021', { readings: [reading(day(2021, 3, 1))] }),
    mk('noReadings'),
    mk('only2024', { readings: [reading(null, day(2024, 1, 1))] }),
  ];

  it('keeps a book once if ANY reading finished in a selected year', () => {
    // 2021: twoYears (first reading), only2021. 2023 matches the other reading of twoYears: still once.
    expect(filtered(books, { years: '2021' })).toEqual(['only2021', 'twoYears']);
    expect(filtered(books, { years: `2021${S}2023` })).toEqual(['only2021', 'twoYears']);
    expect(filtered(books, { years: `2024${S}2023` })).toEqual(['only2024', 'twoYears']);
  });

  it('uses the finish date only, never the start date', () => {
    // startOnly2021 started in 2021 but never finished; twoYears started 2020 and finished 2021
    expect(filtered(books, { years: '2020' })).toEqual([]);
  });

  it('is ignored by the other lists', () => {
    expect(filtered(books, { years: '1999' }, BookStatus.unfinished)).toHaveLength(5);
  });

  it('selected years nobody finished in give an empty list', () => {
    expect(filtered(books, { years: '1850' })).toEqual([]);
  });
});

describe('tag filter modes (_filterTags: exclude first, then AND, then OR)', () => {
  const books = [
    mk('ab', { tags: `fantasy${S}classic` }),
    mk('a', { tags: 'fantasy' }),
    mk('b', { tags: 'classic' }),
    mk('c', { tags: 'poetry' }),
    mk('none'),
    mk('empty', { tags: '' }),
  ];

  it('OR (default): books with at least one selected tag; books without tags are dropped', () => {
    expect(filtered(books, { tags: 'fantasy' })).toEqual(['a', 'ab']);
    expect(filtered(books, { tags: `fantasy${S}poetry` })).toEqual(['a', 'ab', 'c']);
  });

  it('AND: books with every selected tag; books without tags are dropped', () => {
    expect(filtered(books, { tags: `fantasy${S}classic`, filterTagsAsAnd: true })).toEqual(['ab']);
    expect(filtered(books, { tags: 'fantasy', filterTagsAsAnd: true })).toEqual(['a', 'ab']);
    expect(filtered(books, { tags: `fantasy${S}poetry`, filterTagsAsAnd: true })).toEqual([]);
  });

  it('exclude: books without tags are kept, others only if they have none of the selected tags', () => {
    expect(filtered(books, { tags: 'fantasy', filterOutTags: true })).toEqual([
      'b',
      'c',
      'empty',
      'none',
    ]);
    expect(filtered(books, { tags: `fantasy${S}classic`, filterOutTags: true })).toEqual([
      'c',
      'empty',
      'none',
    ]);
  });

  it('exclude wins when both flags are set (checked first)', () => {
    expect(
      filtered(books, { tags: 'fantasy', filterOutTags: true, filterTagsAsAnd: true }),
    ).toEqual(['b', 'c', 'empty', 'none']);
  });

  it('matches whole tags, case-sensitively', () => {
    const lib = [
      mk('x', { tags: 'Sci-Fi' }),
      mk('y', { tags: 'sci-fi' }),
      mk('z', { tags: 'sci' }),
    ];
    expect(filtered(lib, { tags: 'sci-fi' })).toEqual(['y']);
    expect(filtered(lib, { tags: 'Sci' })).toEqual([]);
    expect(filtered(lib, { tags: 'sci' })).toEqual(['z']);
  });

  it('works the same in the other three lists', () => {
    for (const list of [BookStatus.inProgress, BookStatus.forLater, BookStatus.unfinished]) {
      expect(filtered(books, { tags: 'poetry' }, list)).toEqual(['c']);
    }
  });

  it('null tags means no tag filter', () => {
    expect(filtered(books, { tags: null })).toHaveLength(6);
  });
});

describe('book format filter', () => {
  const books = [
    mk('p'),
    mk('h', { bookFormat: BookFormat.hardcover }),
    mk('e', { bookFormat: BookFormat.ebook }),
    mk('a', { bookFormat: BookFormat.audiobook }),
  ];
  it.each([
    [BookFormat.paperback, ['p']],
    [BookFormat.hardcover, ['h']],
    [BookFormat.ebook, ['e']],
    [BookFormat.audiobook, ['a']],
  ] as const)('format %i', (format, expected) => {
    expect(filtered(books, { bookType: format })).toEqual(expected);
  });
  it('null keeps every format', () => {
    expect(filtered(books, { bookType: null })).toEqual(['a', 'e', 'h', 'p']);
  });
});

describe('filters combine with AND, then the sort applies to what is left', () => {
  const books = [
    mk('keep2', {
      favourite: true,
      tags: 'x',
      bookFormat: BookFormat.ebook,
      readings: [reading(null, day(2022, 1, 1))],
    }),
    mk('keep1', {
      favourite: true,
      tags: `x${S}y`,
      bookFormat: BookFormat.ebook,
      readings: [reading(null, day(2022, 5, 1))],
    }),
    mk('notFav', {
      tags: 'x',
      bookFormat: BookFormat.ebook,
      readings: [reading(null, day(2022, 1, 1))],
    }),
    mk('wrongYear', {
      favourite: true,
      tags: 'x',
      bookFormat: BookFormat.ebook,
      readings: [reading(null, day(2021, 1, 1))],
    }),
    mk('wrongTag', {
      favourite: true,
      tags: 'y',
      bookFormat: BookFormat.ebook,
      readings: [reading(null, day(2022, 1, 1))],
    }),
    mk('wrongFormat', { favourite: true, tags: 'x', readings: [reading(null, day(2022, 1, 1))] }),
  ];

  it('favourite + year + tag + format all at once', () => {
    const state = {
      onlyFavourite: true,
      years: '2022',
      tags: 'x',
      bookType: BookFormat.ebook,
    };
    expect(filtered(books, state)).toEqual(['keep1', 'keep2']);
    // same filters, sorted by finish date descending: keep1 (May) before keep2 (January)
    expect(
      titles(
        applySortAndFilter(
          books,
          { ...defaultSortState(BookStatus.read), ...state }, // default sort: byFinishDate desc
          BookStatus.read,
        ),
      ),
    ).toEqual(['keep1', 'keep2']);
  });

  it('the in-progress list applies only tags and format of the same state', () => {
    const state = { onlyFavourite: true, years: '2022', tags: 'x', bookType: BookFormat.ebook };
    // no favourite and no year filter here: notFav, wrongYear, keep1, keep2 pass tag x + ebook
    expect(filtered(books, state, BookStatus.inProgress)).toEqual([
      'keep1',
      'keep2',
      'notFav',
      'wrongYear',
    ]);
  });
});

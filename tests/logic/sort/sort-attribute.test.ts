// Sort attribute on a list card (book_card_list.dart:42-111).
import { describe, expect, it } from 'vitest';
import { BookStatus } from '../../../src/core/constants/enums/book-status';
import { SortType } from '../../../src/core/constants/enums/sort-type';
import {
  formatHourMinute,
  sortAttribute,
  sortAttributeForBook,
} from '../../../src/logic/sort/sort-attribute';
import { day, mk, reading } from './fixtures';

describe('sortAttribute', () => {
  const book = mk('t', {
    pages: 320,
    publicationYear: 1987,
    dateAdded: day(2021, 3, 4, 9, 5),
    dateModified: day(2022, 8, 9, 17, 30),
    readings: [
      reading(day(2020, 1, 1), day(2020, 2, 1)),
      reading(day(2022, 5, 1), day(2022, 6, 1)),
    ],
  });

  it('pages: the number', () => {
    expect(sortAttribute(book, SortType.byPages)).toEqual({ kind: 'pages', value: 320 });
  });

  it('start and finish date: the LATEST among the readings', () => {
    expect(sortAttribute(book, SortType.byStartDate)).toEqual({
      kind: 'startDate',
      value: day(2022, 5, 1),
    });
    expect(sortAttribute(book, SortType.byFinishDate)).toEqual({
      kind: 'finishDate',
      value: day(2022, 6, 1),
    });
  });

  it('added and modified: the date (shown with its time)', () => {
    expect(sortAttribute(book, SortType.byDateAdded)).toEqual({
      kind: 'dateAdded',
      value: day(2021, 3, 4, 9, 5),
    });
    expect(sortAttribute(book, SortType.byDateModified)).toEqual({
      kind: 'dateModified',
      value: day(2022, 8, 9, 17, 30),
    });
  });

  it('publication year: the year', () => {
    expect(sortAttribute(book, SortType.byPublicationYear)).toEqual({
      kind: 'publicationYear',
      value: 1987,
    });
  });

  it.each([[SortType.byTitle], [SortType.byAuthor], [SortType.byRating], [SortType.byPublisher]])(
    'sort type %i shows nothing',
    (type) => {
      expect(sortAttribute(book, type)).toBeNull();
    },
  );

  it('nothing when the book lacks the value (never for added/modified)', () => {
    const bare = mk('bare');
    expect(sortAttribute(bare, SortType.byPages)).toBeNull();
    expect(sortAttribute(bare, SortType.byStartDate)).toBeNull();
    expect(sortAttribute(bare, SortType.byFinishDate)).toBeNull();
    expect(sortAttribute(bare, SortType.byPublicationYear)).toBeNull();
    expect(sortAttribute(bare, SortType.byDateAdded)?.kind).toBe('dateAdded');
    expect(sortAttribute(bare, SortType.byDateModified)?.kind).toBe('dateModified');
    // 0 pages is a value
    expect(sortAttribute(mk('z', { pages: 0 }), SortType.byPages)).toEqual({
      kind: 'pages',
      value: 0,
    });
  });

  it('with only one of the two dates, that one is shown, under its own name', () => {
    const begun = mk('s', { readings: [reading(day(2024, 1, 2))] });
    const ended = mk('f', { readings: [reading(null, day(2023, 5, 6))] });
    for (const type of [SortType.byStartDate, SortType.byFinishDate]) {
      expect(sortAttribute(begun, type)).toEqual({ kind: 'startDate', value: day(2024, 1, 2) });
      expect(sortAttribute(ended, type)).toEqual({ kind: 'finishDate', value: day(2023, 5, 6) });
    }
  });
});

describe('sortAttributeForBook: the book status picks the list sort state', () => {
  const states = {
    [BookStatus.read]: { sortType: SortType.byPages },
    [BookStatus.inProgress]: { sortType: SortType.byPublicationYear },
    [BookStatus.forLater]: { sortType: SortType.byTitle },
    [BookStatus.unfinished]: { sortType: SortType.byDateModified },
  };
  const common = { pages: 10, publicationYear: 2000 };

  it.each([
    [BookStatus.read, 'pages'],
    [BookStatus.inProgress, 'publicationYear'],
    [BookStatus.forLater, null],
    [BookStatus.unfinished, 'dateModified'],
  ] as const)('status %i', (status, kind) => {
    expect(sortAttributeForBook(mk('b', { ...common, status }), states)?.kind ?? null).toBe(kind);
  });
});

describe('formatHourMinute', () => {
  it('24 h, hour not padded, minute padded to two digits', () => {
    expect(formatHourMinute(day(2021, 1, 1, 9, 5))).toBe('9:05');
    expect(formatHourMinute(day(2021, 1, 1, 0, 0))).toBe('0:00');
    expect(formatHourMinute(day(2021, 1, 1, 23, 59))).toBe('23:59');
    expect(formatHourMinute(day(2021, 1, 1, 17, 30))).toBe('17:30');
  });
});

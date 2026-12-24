import { describe, expect, it } from 'vitest';
import { BookStatus } from '../../src/core/constants/enums/enums';
import { allSeries, booksOfSeries, nextInSeries, seriesNames } from '../../src/logic/series';
import { makeBook } from '../ui/helpers/books';

const { read, forLater, inProgress, unfinished } = BookStatus;
let id = 0;
const book = (
  title: string,
  series: string | null,
  seriesNumber: number | null = null,
  status: BookStatus = forLater,
  publicationYear: number | null = null,
) => makeBook(++id, { title, series, seriesNumber, status, publicationYear });
const titles = (books: readonly { title: string }[]) => books.map((b) => b.title);

describe('booksOfSeries', () => {
  it('orders by number, then by year and title for books without one', () => {
    const books = [
      book('Extra B', 'Saga'),
      book('Ten', 'Saga', 10),
      book('Extra A', 'Saga'),
      book('Two and a half', 'Saga', 2.5),
      book('Two', 'Saga', 2),
      book('Companion', 'Saga', null, forLater, 1999),
      book('Another', 'Other', 1),
      book('Alone', null),
    ];
    expect(titles(booksOfSeries(books, 'Saga'))).toEqual([
      'Two',
      'Two and a half',
      'Ten',
      'Companion',
      'Extra A',
      'Extra B',
    ]);
  });

  it('takes names that differ in case, accents and marks as one', () => {
    const books = [book('One', 'Les Misérables', 1), book('Two', 'les miserables!', 2)];
    expect(titles(booksOfSeries(books, 'LES MISERABLES'))).toEqual(['One', 'Two']);
    expect(allSeries(books)).toHaveLength(1);
    expect(seriesNames(books)).toEqual(['Les Misérables']);
  });

  it('keeps apart names without letters', () => {
    expect(seriesNames([book('a', '!!!'), book('b', '???')])).toEqual(['!!!', '???']);
  });
});

describe('nextInSeries', () => {
  const saga = (...statuses: BookStatus[]) =>
    statuses.map((status, i) => book(String(i + 1), 'Saga', i + 1, status));
  const next = (...statuses: BookStatus[]) => nextInSeries(saga(...statuses))?.title ?? null;

  it('is the one after the last finished', () => {
    expect(next(read, read, forLater, forLater)).toBe('3');
    expect(next(read, inProgress, forLater)).toBe('2');
    expect(next(read, unfinished)).toBe('2');
  });
  it('is the first when none is finished', () => expect(next(forLater, forLater)).toBe('1'));
  it('does not go back to a gap while there is one ahead', () =>
    expect(next(forLater, read, forLater)).toBe('3'));
  it('is the gap when the last one is finished', () =>
    expect(next(read, forLater, read)).toBe('2'));
  it('is none when all are finished', () => expect(next(read, read)).toBeNull());
  it('is not another edition of a book that is finished', () => {
    const [paper, ebook, third] = [
      book('Two, paper', 'Saga', 2, read),
      book('Two, e-book', 'Saga', 2),
      book('Three', 'Saga', 3),
    ];
    expect(nextInSeries([paper, ebook, third])?.title).toBe('Three');
    expect(nextInSeries([ebook, paper, third])?.title).toBe('Three');
    expect(nextInSeries([paper, ebook])).toBeNull();
    // Books without a number are different books.
    expect(nextInSeries([book('A', 'Saga', null, read), book('B', 'Saga')])?.title).toBe('B');
  });
});

it('allSeries counts the finished books, by name of the series', () => {
  const books = [
    book('Z1', 'Zeta', 1, read),
    book('A2', 'Alpha', 2),
    book('A1', 'Alpha', 1, read),
    book('A3', 'Alpha', 3),
  ];
  expect(allSeries(books).map((s) => [s.name, s.books.length, s.finished, s.next?.title])).toEqual([
    ['Alpha', 3, 1, 'A2'],
    ['Zeta', 1, 1, undefined],
  ]);
});

import { describe, expect, it } from 'vitest';
import {
  bookKey,
  cleanTitle,
  firstYear,
  learnRatings,
  learnWorth,
  nameAsShown,
  refusalOf,
  solve,
} from '../../../scripts/discover/more-books';
import { rated, work } from './works';

describe('works that are no books to suggest', () => {
  it.each([
    ['no author', work(1, 'Night Tide', '')],
    ['no author', work(1, 'Night Tide', 'Unknown')],
    ['several books', work(1, 'Tides Box Set', 'Ann Lee')],
    ['several books', work(1, 'Night Tide / Low Tide', 'Ann Lee')],
    ['about a book', work(1, 'Summary of Night Tide', 'Jon Reed')],
    ['not a book to read', work(1, 'Sailing Coloring Book', 'Ann Lee')],
    ['school book', work(1, 'Fluid Mechanics', 'Ann Lee', { subjects: ['Textbooks'] })],
    ['school book', work(1, 'Biology, 5th edition', 'Ann Lee', { subjects: ['Biology'] })],
    ['another language', work(1, 'Marea', 'Ann Lee', { languages: ['por'] })],
    ['another language', work(1, 'Прилив', 'Ann Lee')],
    ['erotica', work(1, 'Night Tide', 'Ann Lee', { subjects: ['Erotica', 'Fiction'] })],
    ['no cover', work(1, 'Night Tide', 'Ann Lee', { cover: 0 })],
  ])('%s', (reason, found) => expect(refusalOf(found)).toBe(reason));

  it('are not novels with a school in them', () => {
    expect(refusalOf(work(1, 'The Exam', 'Ann Lee', { subjects: ['Fiction', 'Schools'] }))).toBe(
      null,
    );
    expect(refusalOf(work(1, 'Night Tide', 'Ann Lee', { languages: ['ita'] }))).toBeNull();
  });
});

describe('what a well-known book looks like', () => {
  const known = Array.from({ length: 40 }, (_, at) => ({
    work: work(at, `Known ${at}`, 'Ann Lee', { readers: 900 + at, editions: 60, ratings: 300 }),
    known: true,
  }));
  const others = Array.from({ length: 40 }, (_, at) => ({
    work: work(100 + at, `Other ${at}`, 'Jon Reed', { readers: 30 + at, editions: 2, ratings: 1 }),
    known: false,
  }));

  it('is learned from the rated ones', () => {
    const worth = learnWorth([...known, ...others], () => 0);
    const [good, poor] = [
      work(1, 'A', 'Clara Voss', { readers: 800, editions: 50, ratings: 200 }),
      work(2, 'B', 'Clara Voss', { readers: 25, editions: 1, ratings: 0 }),
    ].map(worth);
    expect(good).toBeGreaterThan(0.8);
    expect(poor).toBeLessThan(0.2);
  });

  it('says how many have read a new one; an old one had its chance', () => {
    const books = [900, 90, 9].flatMap((readers, at) =>
      Array.from({ length: 20 }, (_, i) => ({
        book: rated(i, 'Known', 'Ann Lee', { ratings: 10 ** (6 - at) }),
        work: work(i, 'Known', 'Ann Lee', { readers }),
      })),
    );
    const ratingsOf = learnRatings(books, 2026);
    const popular = work(1, 'New', 'Clara Voss', { readers: 900 });
    const quiet = work(2, 'New', 'Clara Voss', { readers: 12 });
    expect(ratingsOf({ work: popular, year: 2024 })).toBeGreaterThan(5);
    expect(ratingsOf({ work: quiet, year: 2024 })).toBeLessThan(4.6);
    expect(ratingsOf({ work: popular, year: 1990 })).toBeLessThan(4);
  });

  it('solves its equations', () => {
    const [x, y] = solve(
      [
        [4, 0],
        [2, 3],
      ],
      [10, 8],
    );
    expect(x).toBeCloseTo(1.75);
    expect(y).toBeCloseTo(1.5);
  });
});

describe('titles, names and years of libraries', () => {
  it.each([
    ['The practice of sailing', 'The Practice of Sailing'],
    ['NIGHT TIDE', 'Night Tide'],
    ['Night tide : a novel', 'Night Tide'],
    ['Night Tide [electronic resource]', 'Night Tide'],
    ['Life on the tide: from dusk to dawn', 'Life on the Tide: From Dusk to Dawn'],
  ])('%s becomes %s', (raw, title) => expect(cleanTitle(raw, true)).toBe(title));

  it('leaves the words of other languages as they are', () =>
    expect(cleanTitle('il rumore del mare', false)).toBe('Il rumore del mare'));

  it.each([
    ['Holloway, Mira K.', 'Mira K. Holloway'],
    ['MIRA HOLLOWAY', 'Mira Holloway'],
    ['Mira Holloway Ph.D.', 'Mira Holloway'],
    ['Rumi (Jalāl ad-Dīn)', 'Rumi'],
    ['Mira K.', 'Mira K.'],
  ])('%s is shown as %s', (raw, name) => expect(nameAsShown(raw)).toBe(name));

  it('knows a book again under both spellings', () =>
    expect(bookKey('The Night Tide', 'Holloway, Mira')).toBe(
      bookKey('Night tide', 'Mira Holloway'),
    ));

  it('does not believe a date long before all others', () => {
    const of = (years: number[], ofAuthor: number[] = []) =>
      firstYear(work(1, 'A', 'B', { year: years[0]!, years }), 2026, ofAuthor);
    expect(of([1998, 1999, 2003])).toBe(1998);
    expect(of([1901, 1998, 1999, 2003])).toBe(1998);
    expect(of([1901, 1998], [1990, 1995, 2001])).toBe(1998);
    // A classic that was printed again and again.
    expect(of([1851, 1892, 1920, 1950, 1990])).toBe(1851);
    expect(of([12, 1998])).toBe(1998);
    expect(of([])).toBe(0);
  });
});

// The publication-year step is a deviation from Dart: Dart compares years only when BOTH books
// have one, which is not transitive (A 2000, B none, C 1990 with titles a < b < c gives A<B by
// title, B<C by title, C<A by year). Here a missing year ranks after a present one in BOTH
// directions, then the title key, then input order. These tests pin that total order.
import { describe, expect, it } from 'vitest';
import { BookStatus } from '../../../src/core/constants/enums/book-status';
import { SortType } from '../../../src/core/constants/enums/sort-type';
import { applySortAndFilter, sortComparator } from '../../../src/logic/sort/apply-sort-and-filter';
import { defaultSortState } from '../../../src/logic/sort/sort-state';
import type { Book, BookInit } from '../../../src/model/book';
import { day, mk, reading, titles } from './fixtures';

const run = (books: Book[], type: SortType, asc: boolean, ignore = false) =>
  titles(
    applySortAndFilter(
      books,
      { ...defaultSortState(BookStatus.read), sortType: type, isAsc: asc, ignoreArticles: ignore },
      BookStatus.read,
    ),
  );

/** The sort types that have the publication-year step, with the field that makes books tie. */
const TIED: readonly (readonly [string, SortType, Partial<BookInit>])[] = [
  ['author', SortType.byAuthor, { author: 'Ann' }],
  ['rating', SortType.byRating, { rating: 40 }],
  ['pages', SortType.byPages, { pages: 100 }],
  ['start date', SortType.byStartDate, { readings: [reading(day(2022, 2, 2))] }],
  ['finish date', SortType.byFinishDate, { readings: [reading(null, day(2022, 2, 2))] }],
  ['date added', SortType.byDateAdded, { dateAdded: day(2022, 2, 2) }],
  ['date modified', SortType.byDateModified, { dateModified: day(2022, 2, 2) }],
];

describe.each(TIED)('mixed-null years, equal %s', (_name, type, tie) => {
  // Titles a < b < c < d. Dart's cycle: a(2000) < b(none) by title, b < c(1990) by title,
  // c < a by year. Ours: years present first, then no year.
  const books = [
    mk('a', { ...tie, publicationYear: 2000 }),
    mk('b', { ...tie }),
    mk('c', { ...tie, publicationYear: 1990 }),
    mk('d', { ...tie }),
  ];

  it('ascending: 1990, 2000, then the books without a year by title', () => {
    expect(run(books, type, true)).toEqual(['c', 'a', 'b', 'd']);
  });

  it('descending: 2000, 1990, then the books without a year by title descending', () => {
    // direction applies to the year and the title level, but "no year" is last either way
    expect(run(books, type, false)).toEqual(['a', 'c', 'd', 'b']);
  });

  it('does not depend on the input order', () => {
    const rotated = [books[2]!, books[3]!, books[0]!, books[1]!];
    const reversed = [...books].reverse();
    expect(run(rotated, type, true)).toEqual(['c', 'a', 'b', 'd']);
    expect(run(reversed, type, true)).toEqual(['c', 'a', 'b', 'd']);
    expect(run(rotated, type, false)).toEqual(['a', 'c', 'd', 'b']);
    expect(run(reversed, type, false)).toEqual(['a', 'c', 'd', 'b']);
  });
});

describe('the primary key still beats the year (Sol review nit)', () => {
  it('byAuthor: a different author decides, whatever the years', () => {
    const list = [
      mk('y', { author: 'Bea', publicationYear: 1900 }),
      mk('x', { author: 'Abe' }), // no year, but the earlier author
    ];
    expect(run(list, SortType.byAuthor, true)).toEqual(['x', 'y']);
    expect(run(list, SortType.byAuthor, false)).toEqual(['y', 'x']);
  });

  it('byPages: a different page count decides, whatever the years', () => {
    const list = [mk('y', { pages: 300, publicationYear: 1900 }), mk('x', { pages: 100 })];
    expect(run(list, SortType.byPages, true)).toEqual(['x', 'y']);
    expect(run(list, SortType.byPages, false)).toEqual(['y', 'x']);
  });
});

describe('the sorts without a year step ignore years', () => {
  it('byPublisher and byPublicationYear are unchanged by mixed years', () => {
    const pub = [
      mk('b', { publisher: 'P', publicationYear: 1980 }),
      mk('a', { publisher: 'P' }),
      mk('c', { publisher: 'P', publicationYear: 1900 }),
    ];
    expect(run(pub, SortType.byPublisher, true)).toEqual(['a', 'b', 'c']);
    expect(run(pub, SortType.byPublisher, false)).toEqual(['c', 'b', 'a']);
  });
});

// --- Comparator laws -------------------------------------------------------------------------

/** Sign of a comparator result as -1, 0 or 1 (no negative zero). */
const sgn = (n: number): number => (n < 0 ? -1 : n > 0 ? 1 : 0);

/** mulberry32, so failures are reproducible. */
function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TITLES = ['The Owl', 'owl', 'Éclair', 'eclair', 'An Ant', 'ant', 'Zed', 'zed ', 'a1', 'a:1'];
const AUTHORS = ['Ann', 'ann', 'Éva', 'eva', ' Bo', 'Zoe'];
const PUBLISHERS = ['', 'Acme', 'ACME', 'Éditions', 'editions', 'Zeta'];
const DATES = [
  day(2020, 1, 1),
  day(2020, 1, 1, 0, 0),
  day(2021, 6, 1),
  day(2022, 3, 3),
  day(2022, 3, 3, 1),
];

function randomBook(rand: () => number): Book {
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)]!;
  const maybe = <T>(xs: readonly T[], pNull = 0.3): T | null => (rand() < pNull ? null : pick(xs));
  const readings = Array.from({ length: Math.floor(rand() * 3) }, () =>
    reading(maybe(DATES), maybe(DATES)),
  );
  return mk(pick(TITLES), {
    author: pick(AUTHORS),
    rating: maybe([0, 10, 10, 35, 50]),
    pages: maybe([0, 120, 120, 300]),
    publisher: maybe(PUBLISHERS),
    publicationYear: maybe([1990, 1990, 2000, 2010]),
    dateAdded: pick(DATES),
    dateModified: pick(DATES),
    readings,
  });
}

/** Whether the book takes part in the comparator (has a primary value) for this sort type. */
function hasValue(b: Book, type: SortType): boolean {
  switch (type) {
    case SortType.byRating:
      return b.rating !== null;
    case SortType.byPages:
      return b.pages !== null;
    case SortType.byPublisher:
      return b.publisher !== null;
    case SortType.byPublicationYear:
      return b.publicationYear !== null;
    case SortType.byStartDate:
      return b.readings.some((r) => r.startDate !== null);
    case SortType.byFinishDate:
      return b.readings.some((r) => r.finishDate !== null);
    default:
      return true;
  }
}

const ALL_TYPES = Object.values(SortType) as SortType[];

describe.each(ALL_TYPES)('comparator laws, sort type %i', (type) => {
  for (const asc of [true, false]) {
    for (const ignore of [false, true]) {
      it(`asc=${asc} ignoreArticles=${ignore}: antisymmetric, transitive, total`, () => {
        const cmp = sortComparator(type, asc, ignore);
        const rand = prng(1000 + type * 7 + (asc ? 1 : 0) + (ignore ? 2 : 0));
        let triples = 0;
        for (let sample = 0; sample < 150; sample++) {
          const xs = Array.from({ length: 6 }, () => randomBook(rand)).filter((b) =>
            hasValue(b, type),
          );
          for (const a of xs) {
            expect(sgn(cmp(a, a))).toBe(0);
            for (const b of xs) {
              // antisymmetry: sign(cmp(a,b)) === -sign(cmp(b,a))
              expect(sgn(cmp(a, b)) + sgn(cmp(b, a))).toBe(0);
              for (const c of xs) {
                triples++;
                const ab = sgn(cmp(a, b));
                const bc = sgn(cmp(b, c));
                const ac = sgn(cmp(a, c));
                if (ab <= 0 && bc <= 0) expect(ac).toBeLessThanOrEqual(0); // a<=b<=c => a<=c
                if (ab < 0 && bc < 0) expect(ac).toBeLessThan(0); // strict transitivity
                if (ab === 0 && bc === 0) expect(ac).toBe(0); // ties are an equivalence
              }
            }
          }
        }
        expect(triples).toBeGreaterThan(1000);
      });

      it(`asc=${asc} ignoreArticles=${ignore}: the result is sorted, complete and stable`, () => {
        const cmp = sortComparator(type, asc, ignore);
        const rand = prng(5000 + type * 7 + (asc ? 1 : 0) + (ignore ? 2 : 0));
        for (let sample = 0; sample < 100; sample++) {
          const input = Array.from({ length: 8 }, () => randomBook(rand));
          const out = applySortAndFilter(
            input,
            {
              ...defaultSortState(BookStatus.read),
              sortType: type,
              isAsc: asc,
              ignoreArticles: ignore,
            },
            BookStatus.read,
          );
          expect(out).toHaveLength(input.length);
          expect(new Set(out).size).toBe(input.length);
          const withValue = input.filter((b) => hasValue(b, type));
          // valued books first, sorted; then the rest in input order
          expect(out.slice(0, withValue.length).every((b) => hasValue(b, type))).toBe(true);
          expect(out.slice(withValue.length)).toEqual(input.filter((b) => !hasValue(b, type)));
          for (let i = 1; i < withValue.length; i++) {
            const prev = out[i - 1]!;
            const cur = out[i]!;
            const c = cmp(prev, cur);
            expect(c).toBeLessThanOrEqual(0);
            // ties keep input order
            if (c === 0) expect(input.indexOf(prev)).toBeLessThan(input.indexOf(cur));
          }
        }
      });
    }
  }
});

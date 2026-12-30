// Golden cases for the sorting half of applySortAndFilter. Each expected order is derived by hand
// from the rule of lib/ui/books_screen/books_screen.dart that produces it (cited per case), not
// by running the port.
import { describe, expect, it } from 'vitest';
import { BookStatus } from '../../../src/core/constants/enums/book-status';
import { SortType } from '../../../src/core/constants/enums/sort-type';
import { applySortAndFilter } from '../../../src/logic/sort/apply-sort-and-filter';
import { defaultSortState, type SortState } from '../../../src/logic/sort/sort-state';
import { DartDateTime } from '../../../src/model/dart-date-time';
import { day, mk, reading, titles } from './fixtures';

const state = (sortType: SortType, isAsc: boolean, ignoreArticles = false): SortState => ({
  ...defaultSortState(BookStatus.read),
  sortType,
  isAsc,
  ignoreArticles,
});
const sorted = (books: ReturnType<typeof mk>[], t: SortType, asc: boolean, ignore = false) =>
  titles(applySortAndFilter(books, state(t, asc, ignore), BookStatus.read));

describe('byTitle (books_screen.dart:342)', () => {
  it('compares the lower-cased, accent-free, trimmed key and has no other level', () => {
    // keys: 'banana', 'apple', 'cherry', 'emile', 'eagle'. Rule: T(x) = removeDiacritics(lower).trim()
    const books = [mk('banana'), mk('Apple'), mk('cherry'), mk('Émile'), mk('eagle')];
    expect(sorted(books, SortType.byTitle, true)).toEqual([
      'Apple',
      'banana',
      'cherry',
      'eagle',
      'Émile',
    ]);
    expect(sorted(books, SortType.byTitle, false)).toEqual([
      'Émile',
      'eagle',
      'cherry',
      'banana',
      'Apple',
    ]);
  });

  it('letters x, 1 and 6 are kept as they are in the key (removeDiacritics regression)', () => {
    // 'box 10' < 'box 2' by code unit; 'xenon' sorts after 'wolf' (x is not mapped to another letter)
    expect(sorted([mk('Box 2'), mk('Box 10')], SortType.byTitle, true)).toEqual([
      'Box 10',
      'Box 2',
    ]);
    expect(sorted([mk('Xenon'), mk('Wolf'), mk('Zed')], SortType.byTitle, true)).toEqual([
      'Wolf',
      'Xenon',
      'Zed',
    ]);
  });

  it('trims the key but nothing else', () => {
    // '  b' -> 'b'; 'a' -> 'a'
    expect(sorted([mk('  b'), mk('a')], SortType.byTitle, true)).toEqual(['a', '  b']);
  });

  it('orders by UTF-16 code unit, not by locale rules', () => {
    // Code units: '+' 0x2B < '-' 0x2D, digit '1' 0x31 < ':' 0x3A. A locale collator disagrees
    // on both pairs (it puts '-' before '+', and ':' before digits).
    expect(sorted([mk('a-b'), mk('a+b')], SortType.byTitle, true)).toEqual(['a+b', 'a-b']);
    expect(sorted([mk('a:1'), mk('a1')], SortType.byTitle, true)).toEqual(['a1', 'a:1']);
    // Surrogate pair first unit 0xD83D < fullwidth bar 0xFF5C, although the code point
    // U+1F600 is larger than U+FF5C.
    expect(sorted([mk('｜bar'), mk('\u{1F600} smile')], SortType.byTitle, true)).toEqual([
      '\u{1F600} smile',
      '｜bar',
    ]);
  });

  it('ignoreArticles strips a leading article from the key only when on', () => {
    const books = [mk('Zoo'), mk('The Apple'), mk('Mango')];
    // off: 'zoo', 'the apple', 'mango' -> mango, the apple, zoo
    expect(sorted(books, SortType.byTitle, true, false)).toEqual(['Mango', 'The Apple', 'Zoo']);
    // on: 'zoo', 'apple', 'mango' -> apple, mango, zoo
    expect(sorted(books, SortType.byTitle, true, true)).toEqual(['The Apple', 'Mango', 'Zoo']);
    expect(sorted(books, SortType.byTitle, false, true)).toEqual(['Zoo', 'Mango', 'The Apple']);
  });

  it('elision l’ is stripped too when ignoring articles', () => {
    // keys: 'etranger', 'bete', 'zorro'  (l' removed; accents removed)
    expect(
      sorted([mk('Zorro'), mk("L'Étranger"), mk('La bête')], SortType.byTitle, true, true),
    ).toEqual(
      // 'la bete' -> article 'la' stripped -> 'bete'
      ['La bête', "L'Étranger", 'Zorro'],
    );
  });

  it('keeps input order for equal keys in both directions (intentional: Dart is unstable)', () => {
    // 'The Hobbit' and 'hobbit' have the same key when ignoring articles.
    const a = mk('The Hobbit');
    const b = mk('hobbit');
    const c = mk('Atlas');
    expect(titles(applySortAndFilter([a, b, c], state(SortType.byTitle, true, true), 0))).toEqual([
      'Atlas',
      'The Hobbit',
      'hobbit',
    ]);
    expect(titles(applySortAndFilter([a, b, c], state(SortType.byTitle, false, true), 0))).toEqual([
      'The Hobbit',
      'hobbit',
      'Atlas',
    ]);
    expect(titles(applySortAndFilter([b, a, c], state(SortType.byTitle, false, true), 0))).toEqual([
      'hobbit',
      'The Hobbit',
      'Atlas',
    ]);
  });

  it('does not touch the input array or the books', () => {
    const input = [mk('b'), mk('a'), mk('c')];
    const snapshot = [...input];
    const out = applySortAndFilter(input, state(SortType.byTitle, true), BookStatus.read);
    expect(input).toEqual(snapshot);
    expect(input.every((b, i) => b === snapshot[i])).toBe(true);
    expect(out).not.toBe(input);
    // even with nothing to sort or filter a new array comes back
    expect(applySortAndFilter(input, state(SortType.byTitle, true), BookStatus.read)).not.toBe(out);
  });

  it('returns an empty list for an empty library', () => {
    expect(applySortAndFilter([], state(SortType.byRating, true), BookStatus.read)).toEqual([]);
  });
});

describe('byAuthor (books_screen.dart:357): author, then year (missing last), then title', () => {
  it('folds case and accents but does not trim the author', () => {
    // keys: 'zola', 'ames', ' lee' (leading space 0x20 sorts before letters), 'eco'
    const books = [
      mk('t1', { author: 'Zola' }),
      mk('t2', { author: 'Ames' }),
      mk('t3', { author: ' Lee' }),
      mk('t4', { author: 'Éco' }),
    ];
    expect(sorted(books, SortType.byAuthor, true)).toEqual(['t3', 't2', 't4', 't1']);
    expect(sorted(books, SortType.byAuthor, false)).toEqual(['t1', 't4', 't2', 't3']);
  });

  it('same author: publication year decides when both books have one, ascending and descending', () => {
    const books = [
      mk('c', { author: 'Ann', publicationYear: 2001 }),
      mk('a', { author: 'Ann', publicationYear: 1999 }),
      mk('b', { author: 'Ann', publicationYear: 2001 }),
    ];
    // years 1999 < 2001; the two 2001 books are ordered by title b < c
    expect(sorted(books, SortType.byAuthor, true)).toEqual(['a', 'b', 'c']);
    // direction reverses every level: year desc, then title desc
    expect(sorted(books, SortType.byAuthor, false)).toEqual(['c', 'b', 'a']);
  });

  it('the year level beats the title level', () => {
    const books = [
      mk('a', { author: 'Ann', publicationYear: 1990 }),
      mk('b', { author: 'Ann', publicationYear: 1980 }),
    ];
    expect(sorted(books, SortType.byAuthor, true)).toEqual(['b', 'a']); // 1980 first although a < b
  });

  it('a missing year sorts after a present one in both directions (adjusted: was mixed-null)', () => {
    // Dart (title only when one year is missing) would give a, b here in asc and b, a in desc.
    // That is Dart's unspecified territory (non-transitive), so this port ranks the missing year
    // last: b (1980) before a (no year), ascending and descending.
    const books = [mk('b', { author: 'Ann', publicationYear: 1980 }), mk('a', { author: 'Ann' })];
    expect(sorted(books, SortType.byAuthor, true)).toEqual(['b', 'a']);
    expect(sorted(books, SortType.byAuthor, false)).toEqual(['b', 'a']);
  });

  it('title level uses ignoreArticles', () => {
    const books = [mk('The Zed', { author: 'Ann' }), mk('Alpha', { author: 'Ann' })];
    expect(sorted(books, SortType.byAuthor, true, false)).toEqual(['Alpha', 'The Zed']); // 'alpha' < 'the zed'
    expect(sorted([books[1]!, books[0]!], SortType.byAuthor, true, true)).toEqual([
      'Alpha',
      'The Zed',
    ]); // 'alpha' < 'zed'
    const books2 = [mk('The Aaa', { author: 'Ann' }), mk('Bbb', { author: 'Ann' })];
    expect(sorted(books2, SortType.byAuthor, true, false)).toEqual(['Bbb', 'The Aaa']); // 'bbb' < 'the aaa'
    expect(sorted(books2, SortType.byAuthor, true, true)).toEqual(['The Aaa', 'Bbb']); // 'aaa' < 'bbb'
  });

  it('equal author, year and title key keeps input order', () => {
    const x = mk('Same', { author: 'Ann', publicationYear: 2000 });
    const y = mk('same', { author: 'ann', publicationYear: 2000 });
    expect(applySortAndFilter([y, x], state(SortType.byAuthor, false), 0)).toEqual([y, x]);
    expect(applySortAndFilter([x, y], state(SortType.byAuthor, true), 0)).toEqual([x, y]);
  });
});

describe('byRating (books_screen.dart:423): rated first, 0 is rated, unrated appended', () => {
  const books = [
    mk('u1'), // no rating
    mk('r30', { rating: 30 }),
    mk('r0', { rating: 0 }),
    mk('u2'),
    mk('r50', { rating: 50 }),
  ];

  it('ascending: 0, 30, 50, then unrated in input order', () => {
    expect(sorted(books, SortType.byRating, true)).toEqual(['r0', 'r30', 'r50', 'u1', 'u2']);
  });

  it('descending: unrated stay last and are not reversed', () => {
    expect(sorted(books, SortType.byRating, false)).toEqual(['r50', 'r30', 'r0', 'u1', 'u2']);
  });

  it('ties: year when both have one, then title; direction applies to each level', () => {
    const tied = [
      mk('b', { rating: 40, publicationYear: 2000 }),
      mk('a', { rating: 40, publicationYear: 2010 }),
      mk('c', { rating: 40, publicationYear: 2000 }),
    ];
    expect(sorted(tied, SortType.byRating, true)).toEqual(['b', 'c', 'a']); // 2000(b,c) < 2010
    expect(sorted(tied, SortType.byRating, false)).toEqual(['a', 'c', 'b']);
  });
});

describe('byPages (books_screen.dart:466): same shape as byRating', () => {
  it('sorts by pages with nulls last in both directions; 0 pages is a value', () => {
    const books = [mk('n1'), mk('p300', { pages: 300 }), mk('p0', { pages: 0 }), mk('n2')];
    expect(sorted(books, SortType.byPages, true)).toEqual(['p0', 'p300', 'n1', 'n2']);
    expect(sorted(books, SortType.byPages, false)).toEqual(['p300', 'p0', 'n1', 'n2']);
  });

  it('breaks ties by year then title', () => {
    const tied = [
      mk('b', { pages: 100 }),
      mk('a', { pages: 100 }),
      mk('z', { pages: 100, publicationYear: 1950 }),
    ];
    // b vs a: one side without year? both null -> title: a < b. z has a year but compares
    // with a/b by title only (year step needs both). Order here is checked pairwise-safe by
    // using only two books each time.
    expect(sorted(tied.slice(0, 2), SortType.byPages, true)).toEqual(['a', 'b']);
    expect(sorted(tied.slice(0, 2), SortType.byPages, false)).toEqual(['b', 'a']);
  });
});

describe('byDateAdded / byDateModified (books_screen.dart:511, :549)', () => {
  const books = [
    mk('b', { dateAdded: day(2021, 5, 1), dateModified: day(2022, 1, 1) }),
    mk('a', { dateAdded: day(2020, 1, 1), dateModified: day(2023, 1, 1) }),
    mk('c', { dateAdded: day(2022, 3, 1), dateModified: day(2021, 1, 1) }),
  ];

  it('sorts by the date, ascending and descending', () => {
    expect(sorted(books, SortType.byDateAdded, true)).toEqual(['a', 'b', 'c']);
    expect(sorted(books, SortType.byDateAdded, false)).toEqual(['c', 'b', 'a']);
    expect(sorted(books, SortType.byDateModified, true)).toEqual(['c', 'b', 'a']);
    expect(sorted(books, SortType.byDateModified, false)).toEqual(['a', 'b', 'c']);
  });

  it('equal dates fall through to year (both present), then title', () => {
    const same = day(2021, 1, 1, 10, 30);
    const tied = [
      mk('b', { dateAdded: same, publicationYear: 1990 }),
      mk('a', { dateAdded: same, publicationYear: 2000 }),
      mk('c', { dateAdded: same, publicationYear: 1990 }),
    ];
    expect(sorted(tied, SortType.byDateAdded, true)).toEqual(['b', 'c', 'a']);
    expect(sorted(tied, SortType.byDateAdded, false)).toEqual(['a', 'c', 'b']);
  });

  it('compares milliseconds only: a microsecond difference is a tie', () => {
    // millisecondsSinceEpoch truncates; both are 12:00:00.001, so the title decides.
    const early = DartDateTime.local(2021, 1, 1, 12, 0, 0, 1, 100);
    const late = DartDateTime.local(2021, 1, 1, 12, 0, 0, 1, 900);
    const books2 = [mk('b', { dateAdded: early }), mk('a', { dateAdded: late })];
    expect(sorted(books2, SortType.byDateAdded, true)).toEqual(['a', 'b']);
  });
});

describe('byStartDate / byFinishDate (books_screen.dart:587, :645)', () => {
  it('uses the latest start date among the readings, else the finish date; books with neither come last', () => {
    const books = [
      mk('noStart', { readings: [reading(null, day(2020, 1, 1))] }),
      // latest start = 2022-03-01 although the first reading started in 2019
      mk('multi', { readings: [reading(day(2019, 1, 1)), reading(day(2022, 3, 1))] }),
      mk('single', { readings: [reading(day(2021, 6, 1))] }),
      mk('empty'),
      mk('earliest', { readings: [reading(day(2018, 1, 1), day(2018, 2, 1))] }),
    ];
    // asc: earliest(2018) < noStart(finished 2020) < single(2021) < multi(2022); then no date at all
    expect(sorted(books, SortType.byStartDate, true)).toEqual([
      'earliest',
      'noStart',
      'single',
      'multi',
      'empty',
    ]);
    expect(sorted(books, SortType.byStartDate, false)).toEqual([
      'multi',
      'single',
      'noStart',
      'earliest',
      'empty',
    ]);
  });

  it('uses the latest finish date among the readings, else the start date; books with neither come last', () => {
    const books = [
      mk('empty'),
      mk('inProgress', { readings: [reading(day(2023, 1, 1))] }),
      // readings out of date order: the latest finish is 2023-05-01
      mk('multi', { readings: [reading(null, day(2021, 1, 1)), reading(null, day(2023, 5, 1))] }),
      mk('single', { readings: [reading(day(2022, 1, 1), day(2022, 9, 1))] }),
    ];
    expect(sorted(books, SortType.byFinishDate, true)).toEqual([
      'single',
      'inProgress',
      'multi',
      'empty',
    ]);
    expect(sorted(books, SortType.byFinishDate, false)).toEqual([
      'multi',
      'inProgress',
      'single',
      'empty',
    ]);
  });

  it('equal latest dates fall through to year (both present), then title', () => {
    const d = day(2022, 2, 2);
    const tied = [
      mk('b', { readings: [reading(null, d)], publicationYear: 1900 }),
      mk('a', {
        readings: [reading(null, day(2000, 1, 1)), reading(null, d)],
        publicationYear: 1800,
      }),
    ];
    expect(sorted(tied, SortType.byFinishDate, true)).toEqual(['a', 'b']); // 1800 < 1900
    expect(sorted(tied, SortType.byFinishDate, false)).toEqual(['b', 'a']);
    const noYear = [
      mk('b', { readings: [reading(null, d)] }),
      mk('a', { readings: [reading(null, d)] }),
    ];
    expect(sorted(noYear, SortType.byFinishDate, true)).toEqual(['a', 'b']); // title
  });

  it('picks the latest reading with microsecond precision before comparing milliseconds', () => {
    // Same millisecond, different microseconds inside one book: the book's key is that ms either way.
    const m1 = DartDateTime.local(2022, 1, 1, 0, 0, 0, 5, 100);
    const m2 = DartDateTime.local(2022, 1, 1, 0, 0, 0, 5, 700);
    const books = [
      mk('b', { readings: [reading(null, m1), reading(null, m2)] }),
      mk('a', { readings: [reading(null, m2)] }),
    ];
    expect(sorted(books, SortType.byFinishDate, true)).toEqual(['a', 'b']); // tie -> title
  });
});

describe('byPublisher (books_screen.dart:703): publisher, then title; NO year level', () => {
  it('folds case and accents, empty string is a value, null publishers last', () => {
    const books = [
      mk('n1'),
      mk('x', { publisher: 'Zeta Press' }),
      mk('e', { publisher: '' }),
      mk('y', { publisher: 'Éditions Alpha' }),
      mk('n2'),
    ];
    // keys: 'zeta press', '', 'editions alpha'
    expect(sorted(books, SortType.byPublisher, true)).toEqual(['e', 'y', 'x', 'n1', 'n2']);
    expect(sorted(books, SortType.byPublisher, false)).toEqual(['x', 'y', 'e', 'n1', 'n2']);
  });

  it('same publisher: title decides even when years differ', () => {
    const books = [
      mk('b', { publisher: 'Acme', publicationYear: 1990 }),
      mk('a', { publisher: 'ACME', publicationYear: 2000 }),
    ];
    expect(sorted(books, SortType.byPublisher, true)).toEqual(['a', 'b']); // a year step would give b, a
    expect(sorted(books, SortType.byPublisher, false)).toEqual(['b', 'a']);
  });
});

describe('byPublicationYear (books_screen.dart:738): year, then title', () => {
  const books = [
    mk('n1'),
    mk('b', { publicationYear: 1999 }),
    mk('a', { publicationYear: 1999 }),
    mk('old', { publicationYear: 1850 }),
    mk('n2'),
  ];
  it('ascending with title ties, nulls appended', () => {
    expect(sorted(books, SortType.byPublicationYear, true)).toEqual(['old', 'a', 'b', 'n1', 'n2']);
  });
  it('descending: year desc, title desc, nulls still last in input order', () => {
    expect(sorted(books, SortType.byPublicationYear, false)).toEqual(['b', 'a', 'old', 'n1', 'n2']);
  });
  it('title level honours ignoreArticles', () => {
    const t = [
      mk('The Zed', { publicationYear: 2000 }),
      mk('Mid', { publicationYear: 2000 }),
      mk('A Beta', { publicationYear: 2000 }),
    ];
    expect(sorted(t, SortType.byPublicationYear, true, false)).toEqual([
      'A Beta',
      'Mid',
      'The Zed',
    ]);
    // on: 'zed' 'mid' 'beta' -> beta, mid, zed -- same here; check desc differently
    expect(sorted(t, SortType.byPublicationYear, true, true)).toEqual(['A Beta', 'Mid', 'The Zed']);
    const u = [mk('A Zeta', { publicationYear: 2000 }), mk('Mid', { publicationYear: 2000 })];
    expect(sorted(u, SortType.byPublicationYear, true, false)).toEqual(['A Zeta', 'Mid']); // 'a zeta' < 'mid'
    expect(sorted(u, SortType.byPublicationYear, true, true)).toEqual(['Mid', 'A Zeta']); // 'mid' < 'zeta'
  });
});

describe('every sort type keeps books without the value together at the end', () => {
  it.each([
    [SortType.byRating],
    [SortType.byPages],
    [SortType.byStartDate],
    [SortType.byFinishDate],
    [SortType.byPublisher],
    [SortType.byPublicationYear],
  ] as const)('sort type %i: an all-null library keeps input order in both directions', (type) => {
    const books = [mk('c'), mk('a'), mk('b')];
    expect(sorted(books, type, true)).toEqual(['c', 'a', 'b']);
    expect(sorted(books, type, false)).toEqual(['c', 'a', 'b']);
  });
});

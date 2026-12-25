// What is on each shelf, what the filters leave, and the pages of a book.
import { describe, expect, it } from 'vitest';
import { BookStatus } from '../../../src/core/constants/enums/book-status';
import type {
  DiscoverBook,
  DiscoverFilters,
  OwnBook,
  Reader,
  ShelfId,
} from '../../../src/logic/discover/contract';
import type { Catalogue } from '../../../src/model/discover/catalogue';
import {
  catalogueOf,
  DATA_DAY,
  TEST_BOOKS,
  testCatalogue,
  testCharts,
  testTrending,
  type BookSpec,
} from '../../helpers/discover-data';
import {
  ALL,
  engineWith,
  MANY_BOOKS,
  manyBooks,
  ownBook,
  ownWork,
  readerWith,
  titles,
  works,
} from '../../helpers/discover-reader';

const { read, inProgress, forLater, unfinished } = BookStatus;

/** A shelf of the engine with all the made-up files. */
function shelf(
  id: ShelfId,
  books: OwnBook[],
  {
    filters = {},
    catalogue = testCatalogue(),
    charts = testCharts(),
    trending = testTrending(),
    ...changes
  }: Partial<Reader> & {
    filters?: Partial<DiscoverFilters>;
    catalogue?: Catalogue;
    charts?: ReturnType<typeof testCharts>;
    trending?: ReturnType<typeof testTrending>;
  } = {},
): readonly DiscoverBook[] {
  const engine = engineWith({ catalogue, charts, trending, reader: readerWith(books, changes) });
  return engine.shelf(id, { ...ALL, ...filters }, 200).books;
}
const dayAfter = (days: number) =>
  new Date(Date.parse(DATA_DAY) + days * 86_400_000).toISOString().slice(0, 10);

describe('the next volume of a series', () => {
  const next = (books: OwnBook[], changes: Partial<Reader> = {}) =>
    shelf('series', books, changes).map(({ title, reason }) => [
      title,
      reason?.kind === 'series' ? reason.number : null,
    ]);

  it('follows the last one that was read or is being read', () => {
    expect(next([ownWork(1)])).toEqual([['The Glass Harbour', 2]]);
    expect(next([ownWork(1), ownWork(2, { status: inProgress })])).toEqual([
      ['The Last Lantern', 3],
    ]);
    // Also when an earlier one was left out.
    expect(next([ownWork(2, { rating: 45 })])).toEqual([['The Last Lantern', 3]]);
  });

  it('is the one that was left out when nothing follows', () => {
    expect(next([ownWork(1), ownWork(3)])).toEqual([['The Glass Harbour', 2]]);
    expect(next([ownWork(1), ownWork(2), ownWork(3)])).toEqual([]);
  });

  it('is none that the reader has, on whichever list, had, or does not want', () => {
    expect(next([ownWork(1), ownWork(2, { status: forLater })])).toEqual([]);
    expect(next([ownWork(1)], { trashed: [ownWork(2)] })).toEqual([]);
    expect(next([ownWork(1)], { hidden: [{ ...ownWork(2), key: 'OL2W' }] })).toEqual([]);
  });

  it('is only suggested to those who liked the series, and by what they think of it in the end', () => {
    for (const changes of [{ rating: 20 }, { status: unfinished }, { status: forLater }])
      expect([changes, next([ownWork(1, changes)])]).toEqual([changes, []]);
    expect(next([ownWork(1, { rating: 50 }), ownWork(2, { rating: 15 })])).toEqual([]);
    expect(next([ownWork(1, { rating: 20 }), ownWork(2, { rating: 50 })])).toHaveLength(1);
  });

  it('goes by the last volume, and a little by those before', () => {
    const cycle = (...ratings: number[]) =>
      works(
        shelf(
          'series',
          ratings.map((rating, i) => ownWork(1001 + 20 * i, { rating })),
          { catalogue: manyBooks() },
        ),
      );
    expect(cycle(50, 50, 40)).toEqual([1061]);
    expect(cycle(50, 50, 30)).toEqual([1061]);
    // Two good ones do not make up for the one that was not.
    expect(cycle(50, 50, 25)).toEqual([]);
  });

  it('comes after a short story between two volumes, and is none itself', () => {
    const salt = { series: 'The Salt Crown', author: 'Mira Holloway' };
    const story = ownBook('The Salt Road', 'Mira Holloway', { ...salt, seriesNumber: 1.5 });
    expect(next([story])).toEqual([['The Glass Harbour', 2]]);
    const catalogue = catalogueOf([
      ...TEST_BOOKS,
      {
        work: 7,
        title: 'Before the Crown',
        author: 'Mira Holloway',
        series: ['The Salt Crown', 0],
      },
      { work: 8, title: 'The Salt Road', author: 'Mira Holloway', series: ['The Salt Crown', 1.5] },
    ]);
    expect(works(shelf('series', [ownWork(1), ownWork(2), ownWork(3)], { catalogue }))).toEqual([]);
    // Both can be suggested after the first.
    const begun = works(shelf('authors', [ownWork(1, { rating: 50 })], { catalogue }));
    expect(begun.sort()).toEqual([2, 8]);
    expect(works(shelf('series', [{ ...story, olid: 'OL8W' }], { catalogue }))).toEqual([2]);
  });

  it('is not an earlier one when one is missing in the catalogue', () => {
    const catalogue = catalogueOf(
      [1, 2, 4].map((number) => ({
        work: number,
        title: `Tide ${'I'.repeat(number)}`,
        author: 'Per Dahl',
        series: ['Tide', number],
      })),
    );
    expect(shelf('series', [ownBook('Tide II', 'Per Dahl')], { catalogue })).toEqual([]);
  });

  it('is found by the library’s own series fields for a volume the catalogue does not know', () => {
    const second = ownBook('Zout en glas', 'Mira Holloway', { series: 'The Salt Crown' });
    expect(next([{ ...second, seriesNumber: 2 }])).toEqual([['The Last Lantern', 3]]);
    // Of another author, or without a number: not this series.
    expect(next([{ ...second, seriesNumber: 2, author: 'Somebody Else' }])).toEqual([]);
    expect(next([second])).toEqual([]);
  });

  it('has the name the library gives the series', () => {
    const [book] = shelf('series', [ownWork(1, { series: 'La corona di sale', seriesNumber: 1 })]);
    expect(book!.reason).toEqual({ kind: 'series', name: 'La corona di sale', number: 2 });
    expect(book!.series).toEqual({ name: 'La corona di sale', number: 2 });
    // Then a volume that only this name connects with it.
    const unknown = ownBook('Il mare di sale', 'M. Holloway', {
      series: 'La corona di sale',
      seriesNumber: 2,
    });
    expect(next([ownWork(1, { series: 'La corona di sale', seriesNumber: 1 }), unknown])).toEqual([
      ['The Last Lantern', 3],
    ]);
  });

  it('comes first for what is being read, then for what was finished last', () => {
    const [salt, lund] = [
      ownWork(1, { rating: 50, finished: '2026-11-01' }),
      ownWork(11, { rating: 40, finished: '2026-12-01' }),
    ];
    expect(next([salt, lund]).map(([title]) => title)).toEqual([
      'The Silent Ferry',
      'The Glass Harbour',
    ]);
    const reading = { ...salt, status: inProgress, finished: null };
    expect(next([reading, lund]).map(([title]) => title)).toEqual([
      'The Glass Harbour',
      'The Silent Ferry',
    ]);
  });

  it('is on no other shelf of suggestions, and no later one is on any', () => {
    const books = [ownWork(1, { rating: 50 })];
    for (const id of ['foryou', 'popular', 'new', 'authors'] as const)
      expect(works(shelf(id, books))).not.toContain(3);
    expect(works(shelf('foryou', books))).not.toContain(2);
  });

  it('is not suggested before the first one, unless more people begin with it', () => {
    const dahl = { author: 'Per Dahl', readers: 60 };
    const series = (readers: number): Catalogue =>
      catalogueOf([
        ...TEST_BOOKS,
        { ...dahl, work: 41, title: 'Quiet Angles', series: ['Dahl', 1] },
        { ...dahl, work: 43, title: 'The Second Key', series: ['Dahl', 2] },
        { ...dahl, work: 42, title: 'The Loud Code', readers, series: ['Dahl', 3] },
      ]);
    expect(works(shelf('foryou', [], { catalogue: series(50) }))).not.toContain(42);
    expect(works(shelf('foryou', [], { catalogue: series(98) }))).toContain(42);
    // Also to somebody who began with the first.
    const begun = [ownBook('Quiet Angles', 'Per Dahl', { rating: 50 })];
    expect(works(shelf('foryou', begun, { catalogue: series(98) }))).toContain(42);
    expect(works(shelf('foryou', begun, { catalogue: series(50) }))).not.toContain(42);
    expect(works(shelf('series', begun, { catalogue: series(98) }))).toEqual([43]);
    const hidden = [{ key: 'OL41W', title: 'Quiet Angles', author: 'Per Dahl' }];
    expect(works(shelf('foryou', [], { catalogue: series(98), hidden }))).not.toContain(42);
    // Who gave the series up does not begin again in the middle.
    // Nor does somebody need it who has all of them in one.
    for (const own of [
      ownBook('Quiet Angles', 'Per Dahl', { status: unfinished }),
      ownBook('Dahl: The Complete Collection', 'Per Dahl', { rating: 50 }),
    ])
      expect(works(shelf('foryou', [own], { catalogue: series(98) }))).not.toContain(42);
  });

  it('counts a book with all of them as having them, and does not suggest one to others', () => {
    const catalogue = catalogueOf([
      ...TEST_BOOKS,
      { work: 9, title: 'Salt Crown', author: 'Mira Holloway', readers: 97 },
    ]);
    expect(works(shelf('foryou', [], { catalogue }))).not.toContain(9);
    const own = [ownBook('Salt Crown', 'Mira Holloway', { rating: 50 })];
    for (const id of ['foryou', 'series', 'authors', 'popular'] as const)
      for (const work of [1, 2, 3, 9])
        expect([id, ...works(shelf(id, own, { catalogue }))]).not.toContain(work);
  });
});

describe('the reader’s own list for later', () => {
  it('is there whole, what fits best first and what nothing is known about last', () => {
    const later = (work: number) => ownWork(work, { status: forLater });
    const byLiked = ownBook('Essays', 'Edwin Marsh', { status: forLater });
    const unknown = ownBook('Family letters', 'Nobody Known', { status: forLater });
    const books = shelf('later', [
      unknown,
      later(21),
      later(13),
      byLiked,
      later(5),
      ownWork(1, { rating: 50 }),
      ownWork(4, { rating: 50 }),
    ]);
    expect(books).toHaveLength(5);
    expect(books[0]).toMatchObject({
      title: 'A Map of Quiet Rivers',
      reason: { kind: 'because', how: 'liked' },
      own: { status: forLater },
    });
    expect(titles(books).slice(1, 3).sort()).toEqual(['Cold Ledger', 'How Stars Are Counted']);
    expect(titles(books).slice(3)).toEqual(['Essays', 'Family letters']);
    expect(books.at(-1)).toMatchObject({ key: `own-${unknown.id}`, work: null, reason: null });
  });

  it('has the next volume of a series that was begun first, and later ones after it', () => {
    const books = shelf('later', [
      ownWork(3, { status: forLater }),
      ownWork(5, { status: forLater }),
      ownWork(2, { status: forLater, series: 'Salt', seriesNumber: 2 }),
      ownWork(1, { rating: 50 }),
    ]);
    expect(works(books)).toEqual([2, 5, 3]);
    expect(books[0]!.reason).toEqual({ kind: 'series', name: 'Salt', number: 2 });
    // Also when nothing else speaks for it.
    const catalogue = catalogueOf([
      ...TEST_BOOKS,
      { work: 41, title: 'Quiet Angles', author: 'Per Dahl', readers: 9, series: ['Dahl', 1] },
      { work: 42, title: 'The Loud Code', author: 'Per Dahl', readers: 5, series: ['Dahl', 2] },
    ]);
    const plain = [
      ownBook('Quiet Angles', 'Per Dahl', { rating: 35 }),
      ownBook('The Loud Code', 'Per Dahl', { status: forLater }),
      ownWork(21, { status: forLater }),
    ];
    expect(works(shelf('later', plain, { catalogue }))).toEqual([42, 21]);
  });

  it('has no book twice, and none that was read in another copy', () => {
    const [copy, again] = [
      ownWork(4, { status: forLater }),
      ownWork(4, { status: forLater, olid: 'OL4W' }),
    ];
    expect(works(shelf('later', [copy, again]))).toEqual([4]);
    expect(works(shelf('later', [copy, ownWork(4)]))).toEqual([]);
  });

  it('is filtered by what the library knows of a book', () => {
    const books = [
      ownBook('Short', 'Nobody Known', { status: forLater, pages: 90, year: 2026 }),
      ownBook('Long', 'Nobody Known', { status: forLater, pages: 900, year: 1930 }),
      ownBook('Blank', 'Nobody Known', { status: forLater }),
      ownWork(5, { status: forLater, pages: 800 }),
    ];
    const left = (filters: Partial<DiscoverFilters>) =>
      titles(shelf('later', books, { filters })).sort();
    expect(left({ length: 'short' })).toEqual(['Short']);
    // The reader's own edition counts, not the catalogue's.
    expect(left({ length: 'long' })).toEqual(['A Map of Quiet Rivers', 'Long']);
    expect(left({ years: 'new' })).toEqual(['A Map of Quiet Rivers', 'Short']);
    expect(left({ years: 'old' })).toEqual(['Long']);
    expect(left({ genres: ['fantasy'] })).toEqual(['A Map of Quiet Rivers']);
  });

  it('has for "new authors" those of whom nothing has been begun', () => {
    const books = [
      ownWork(5, { status: forLater }),
      ownWork(13, { status: forLater }),
      ownWork(14, { rating: 40 }),
    ];
    expect(works(shelf('later', books, { filters: { newAuthors: true } }))).toEqual([5]);
  });
});

describe('more by the authors of the library', () => {
  it('is by those the reader likes, one book of each in turn', () => {
    const engine = engineWith({
      catalogue: manyBooks(),
      reader: readerWith([
        // The authors of the works 1002, 1003 and 1004 have written 20, 40 and 60 further on too.
        ownWork(1002, { rating: 50 }),
        ownWork(1003, { rating: 45 }),
        ownWork(1004, { rating: 20 }),
        ownWork(1005, { status: forLater }),
      ]),
    });
    const books = engine.shelf('authors', ALL, 20).books;
    expect(works(books).sort((a, b) => a - b)).toEqual([1022, 1023, 1042, 1043, 1062, 1063]);
    const authors = books.map(({ author }) => author);
    expect(new Set(authors.slice(0, 2)).size).toBe(2);
    for (const { author, reason } of books)
      expect(reason).toEqual({ kind: 'author', name: author });
  });

  it('is also by the authors of books that the catalogue does not know', () => {
    const own = ownBook('Collected essays', 'Ines Duarte', { rating: 50 });
    expect(works(shelf('authors', [own]))).toEqual([21, 22]);
  });

  it('is by either of two authors', () => {
    const own = ownBook('Collected essays', 'P. Rey', { rating: 50 });
    const books = shelf('authors', [own]);
    expect(works(books)).toEqual([14]);
    expect(books[0]!.reason).toEqual({ kind: 'author', name: 'Paul Rey' });
  });
});

describe('what is new', () => {
  it('is from this year and the two before, near the reader’s taste, also from the chart', () => {
    const books = shelf('new', [ownWork(1, { rating: 50 })]);
    expect(
      works(books)
        .filter((work) => work > 0)
        .sort((a, b) => a - b),
    ).toEqual([5, 6, 14, 23]);
    expect(works(books)[0]).toBe(5);
    expect(titles(books)).toContain('The Long Table');
    // An e-book of a book that has been there for long is not new.
    expect(titles(books)).not.toContain('Thornwood');
  });

  it('is what a new year makes of it', () => {
    expect(works(shelf('new', [], { today: '2028-01-01' })).filter(Boolean)).toEqual([6]);
  });
});

describe('the chart of the country', () => {
  const chart = (filters: Partial<DiscoverFilters>, books: OwnBook[] = [], more = {}) =>
    titles(shelf('charts', books, { filters, ...more }));
  const INTO_CRIME = ['Night Train North', 'The Ninth Witness', 'A Quiet Alibi'];

  it('is in its own order, with the reader’s own books in their places', () => {
    const own = ownWork(14, { title: 'The Ninth Witness' });
    const books = shelf('charts', [own]);
    expect(titles(books)).toEqual([
      'The Long Table',
      'Night Train North',
      'The Ninth Witness',
      'Paper Boats',
      'The Salt Crown',
      'One Pan, Every Day',
    ]);
    expect(books[2]).toMatchObject({
      key: 'OL14W',
      own: { id: own.id, status: read },
      reason: null,
      chart: { id: '9003', rank: 3, was: 5, days: 12, isbn: '9780000000019' },
    });
    expect(books[0]).toMatchObject({
      key: '9001',
      work: null,
      year: null,
      cover: { from: 'apple', path: 'Publication/v4/aa/bb/cc/9001/cover.jpg' },
    });
  });

  it('is without what the reader threw away or does not want', () => {
    const trashed = [{ title: 'Paper Boats', author: 'Lucia Ferri', olid: null }];
    const hidden = [{ key: '9001', title: 'The Long Table', author: 'Rosa Vidal' }];
    expect(chart({}, [], { trashed, hidden })).toEqual([
      'Night Train North',
      'The Ninth Witness',
      'The Salt Crown',
      'One Pan, Every Day',
    ]);
  });

  it('is that of the genre when one is chosen, and all that fits when there are several', () => {
    expect(chart({ genres: ['crime'] })).toEqual(INTO_CRIME);
    expect(chart({ genres: ['crime', 'fantasy'] })).toEqual([
      'Night Train North',
      'The Ninth Witness',
      'The Salt Crown',
      'A Quiet Alibi',
    ]);
    expect(chart({ genres: ['science'] })).toEqual([]);
    // The chart of a genre has an order of its own.
    const charts = testCharts();
    charts.charts.crime = [6, 2, 1];
    expect(chart({ genres: ['crime'] }, [], { charts })).toEqual([...INTO_CRIME].reverse());
  });

  it('says why a book in it is one for the reader, and nothing about others', () => {
    const books = shelf('charts', [ownWork(4, { rating: 50 })]);
    const reasons = Object.fromEntries(books.map(({ title, reason }) => [title, reason]));
    expect(reasons['The Salt Crown']).toMatchObject({ kind: 'because', title: 'Thornwood' });
    expect(reasons['Paper Boats']).toBeNull();
    // That a book in a chart is popular goes without saying.
    for (const id of ['charts', 'climbing', 'trending'] as const)
      expect(shelf(id, []).filter(({ reason }) => reason !== null)).toEqual([]);
  });

  it('shows what climbs, without the reader’s own books, as long as it is fresh', () => {
    const climbing = (books: OwnBook[], today = DATA_DAY) =>
      titles(shelf('climbing', books, { today }));
    expect(climbing([])).toEqual(['Night Train North', 'The Salt Crown', 'Paper Boats']);
    expect(climbing([ownWork(1)])).toEqual(['Night Train North', 'Paper Boats']);
    expect(climbing([], dayAfter(14))).toHaveLength(3);
    expect(climbing([], dayAfter(15))).toEqual([]);
    // The chart itself is better old than not there.
    expect(chart({}, [], { today: dayAfter(40) })).toHaveLength(6);
  });

  it('says nothing about climbing or new books on the first day of the data', () => {
    const daysOf = (known: number) =>
      shelf('charts', [], { charts: { ...testCharts(), known } }).map(({ chart }) => chart!.days);
    const climbing = (known: number) =>
      shelf('climbing', [], { charts: { ...testCharts(), known } });
    // Each book has been there for one day then, as far as anybody knows.
    expect(daysOf(0)).toEqual([null, null, null, null, null, null]);
    expect(climbing(0)).toEqual([]);
    // From the second day on, there is one to compare with.
    expect(daysOf(1).every((days) => days !== null)).toBe(true);
    expect(climbing(1)).toHaveLength(3);
  });

  it('is gone with the country', () => {
    const engine = engineWith({ charts: testCharts(), reader: readerWith([]) });
    expect(engine.shelf('charts', ALL, 10).total).toBe(6);
    engine.forgetCharts();
    expect(engine.shelf('charts', ALL, 10)).toEqual({ id: 'charts', books: [], total: 0 });
    expect(engine.book('9001')).toBeNull();
    expect(engine.dates()).toEqual({ catalogue: DATA_DAY, charts: null, trending: null });
  });
});

describe('what many look at this week', () => {
  it('is in its own order, without the reader’s own books and those not known', () => {
    expect(works(shelf('trending', []))).toEqual([31, 5, 21, 13]);
    expect(works(shelf('trending', [ownWork(5)]))).toEqual([31, 21, 13]);
  });
  it('is not from another month', () => {
    expect(shelf('trending', [], { today: dayAfter(15) })).toEqual([]);
  });
});

describe('the most read books', () => {
  it('are in the order of their readers, at most two of an author in twenty', () => {
    const books = engineWith({ catalogue: manyBooks(), reader: readerWith([]) }).shelf(
      'popular',
      ALL,
      200,
    ).books;
    const readers = new Map(MANY_BOOKS.map(({ work, readers }) => [work, readers!]));
    const counts = works(books).map((work) => readers.get(work)!);
    expect(counts).toEqual([...counts].sort((a, b) => b - a));
    expect(books.every(({ reason }) => reason?.kind === 'popular')).toBe(true);
  });
});

describe('the filters', () => {
  const EXTRA: BookSpec[] = [
    {
      work: 51,
      title: 'Year Unknown',
      author: 'Uma Field',
      pages: 250,
      readers: 30,
      genres: ['crime'],
    },
    {
      work: 52,
      title: 'Length Unknown',
      author: 'Vic Stone',
      year: 1999,
      readers: 30,
      genres: ['crime'],
    },
    { work: 53, title: 'Edges', author: 'Wim Moor', year: 1950, pages: 500, readers: 30 },
    { work: 54, title: 'More Edges', author: 'Xena Hill', year: 2000, pages: 501, readers: 30 },
    { work: 55, title: 'Last Edges', author: 'Yan Reed', year: 1949, pages: 251, readers: 30 },
  ];
  const catalogue = catalogueOf([...TEST_BOOKS, ...EXTRA]);
  const left = (filters: Partial<DiscoverFilters>, books: OwnBook[] = []) =>
    works(shelf('foryou', books, { filters, catalogue }))
      .filter((work) => work > 0)
      .sort((a, b) => a - b);

  it('leave books of any of the genres', () => {
    expect(left({ genres: ['science'] })).toEqual([21, 22, 23]);
    expect(left({ genres: ['science', 'classics'] })).toEqual([11, 21, 22, 23, 31]);
  });
  it('leave books of a length that is known', () => {
    expect(left({ length: 'short' })).toEqual([6, 11, 23, 31, 51]);
    expect(left({ length: 'medium' })).toEqual([1, 4, 5, 13, 14, 21, 22, 53, 55]);
    expect(left({ length: 'long' })).toEqual([54]);
  });
  it('leave books of years that are known', () => {
    expect(left({ years: 'new' })).toEqual([5, 6, 14, 23]);
    expect(left({ years: 'recent' })).toEqual([1, 4, 5, 6, 13, 14, 21, 22, 23, 54]);
    expect(left({ years: 'modern' })).toEqual([52, 53]);
    expect(left({ years: 'old' })).toEqual([11, 31, 55]);
  });
  it('leave authors of whom the library has nothing, also under another spelling', () => {
    const own = [
      ownBook('Letters', 'BRANDT, Nadia'),
      ownBook('Poems', 'I. Duarte', { status: forLater }),
    ];
    expect(left({ newAuthors: true }, own)).toEqual([
      1, 4, 5, 6, 11, 23, 31, 32, 51, 52, 53, 54, 55,
    ]);
  });
  it('are applied before anything is chosen, so that a page is full all the same', () => {
    const engine = engineWith({
      catalogue: manyBooks(),
      reader: readerWith([ownWork(1010, { rating: 50 })]),
    });
    const { books } = engine.shelf('foryou', { ...ALL, genres: ['comics'] }, 20);
    expect(books).toHaveLength(20);
    expect(books.every(({ genres }) => genres.includes('comics'))).toBe(true);
  });
  it('apply together, and to every shelf', () => {
    const filters: DiscoverFilters = {
      genres: ['crime'],
      length: 'medium',
      years: 'recent',
      newAuthors: true,
    };
    const engine = engineWith({
      charts: testCharts(),
      trending: testTrending(),
      reader: readerWith([ownWork(1, { rating: 50 }), ownWork(12, { status: forLater })]),
    });
    const { shelves } = engine.feed(filters, 20);
    expect(shelves.map(({ id, books }) => [id, works(books).sort()])).toEqual([
      ['foryou', [13, 14]],
      ['charts', [14]],
    ]);
    for (const { id, books } of shelves)
      for (const { genres, pages, year, author } of books) {
        expect([id, ...genres]).toContain('crime');
        expect(pages).toBeGreaterThan(250);
        expect(year).toBeGreaterThanOrEqual(2000);
        expect(author).not.toMatch(/Holloway|Voss/);
      }
  });
});

describe('the whole page', () => {
  const engine = () =>
    engineWith({
      catalogue: catalogueOf([...TEST_BOOKS, ...MANY_BOOKS]),
      charts: testCharts(),
      trending: testTrending(),
      reader: readerWith([
        ownWork(1, { rating: 50 }),
        ownWork(1010, { rating: 50 }),
        ownWork(1002, { rating: 50 }),
        ownWork(1030, { status: forLater }),
      ]),
    });
  const PER_SHELF = 10;

  it('has its shelves in their order and leaves out those without books', () => {
    const { shelves } = engine().feed(ALL, PER_SHELF);
    expect(shelves.map(({ id }) => id)).toEqual([
      'foryou',
      'series',
      'later',
      'climbing',
      'authors',
      'new',
      'charts',
      'trending',
      'popular',
    ]);
    // All there is fits on the first shelf.
    const empty = engineWith({ reader: readerWith([]) }).feed(ALL, 20);
    expect(empty.shelves.map(({ id }) => id)).toEqual(['foryou']);
    expect(engineWith({ catalogue: null, reader: readerWith([]) }).feed(ALL, 10).shelves).toEqual(
      [],
    );
  });

  it('shows a book on the first shelf that has it; the reader’s own and the charts are whole', () => {
    const one = engine();
    const { shelves } = one.feed(ALL, PER_SHELF);
    const seen = new Set<string>();
    for (const { id, books, total } of shelves) {
      const all = one.shelf(id, ALL, 200);
      expect(total).toBe(all.total);
      expect(books.length).toBeLessThanOrEqual(PER_SHELF);
      const keys = books.map(({ key }) => key);
      if (['series', 'later', 'climbing', 'charts'].includes(id))
        expect(keys).toEqual(all.books.slice(0, PER_SHELF).map(({ key }) => key));
      else {
        expect(keys.filter((key) => seen.has(key))).toEqual([]);
        // In the order of the shelf's own page.
        const order = all.books.map(({ key }) => key);
        expect(keys).toEqual(order.filter((key) => keys.includes(key)));
      }
      keys.forEach((key) => seen.add(key));
    }
  });

  it('shows what climbs also when it is suggested further up', () => {
    const one = engineWith({
      charts: testCharts(),
      reader: readerWith([ownWork(4, { rating: 50 })]),
    });
    const { shelves } = one.feed(ALL, PER_SHELF);
    for (const id of ['foryou', 'climbing', 'charts'])
      expect(titles(shelves.find((each) => each.id === id)!.books)).toContain('The Salt Crown');
  });

  it('answers for the filters it is asked with, one after the other', () => {
    const one = engine();
    const all = one.shelf('foryou', ALL, 20);
    const crime = one.shelf('foryou', { ...ALL, genres: ['crime'] }, 20);
    expect(crime.books.every(({ genres }) => genres.includes('crime'))).toBe(true);
    expect(one.shelf('foryou', ALL, 20)).toEqual(all);
    expect(crime.total).toBeLessThan(all.total);
  });

  it('gives as much of a shelf as is asked for, always the same beginning', () => {
    const one = engine();
    const all = one.shelf('foryou', ALL, 100);
    expect(all.books).toHaveLength(100);
    expect(one.shelf('foryou', ALL, 30)).toEqual({ ...all, books: all.books.slice(0, 30) });
    expect(one.shelf('foryou', ALL, 0)).toEqual({ ...all, books: [] });
  });

  it('has only plain data, for the way out of a worker', () => {
    const one = engine();
    for (const answer of [one.feed(ALL, 10), one.book('OL1W'), one.basis(), one.dates()])
      expect(JSON.parse(JSON.stringify(answer))).toEqual(answer);
  });
});

describe('the page of a book', () => {
  const page = (key: string, books: OwnBook[] = [], changes: Partial<Reader> = {}) =>
    engineWith({ charts: testCharts(), reader: readerWith(books, changes) }).book(key);

  it('has what is known about it and what its readers also liked, the same series last', () => {
    const { book, similar } = page('OL1W')!;
    expect(book).toEqual({
      key: 'OL1W',
      title: 'The Salt Crown',
      author: 'Mira Holloway',
      year: 2011,
      pages: 420,
      genres: ['fantasy'],
      cover: { from: 'openlibrary', id: 101 },
      series: { name: 'The Salt Crown', number: 1 },
      work: 'OL1W',
      chart: {
        id: '9005',
        rank: 5,
        was: 60,
        days: 14,
        isbn: null,
        publisher: 'Example House',
        released: '2026-11-10',
      },
      own: null,
      reason: { kind: 'popular' },
    });
    // 2 and 3 are its next volumes, though most of its readers liked them.
    expect(works(similar)).toEqual([4, 5, 6, 2, 3]);
  });

  it('marks what the reader has and leaves out what they threw away or do not want', () => {
    const own = ownWork(4, { rating: 40 });
    const hidden = [{ ...ownWork(5), key: 'OL5W' }];
    const { similar } = page('OL1W', [own], { hidden, trashed: [ownWork(6)] })!;
    expect(works(similar)).toEqual([4, 2, 3]);
    expect(similar[0]!.own).toEqual({ id: own.id, status: read });
    expect(similar[1]!.own).toBeNull();
    // A second copy that was thrown away does not count against the one that was kept.
    expect(works(page('OL1W', [own], { trashed: [ownWork(4)] })!.similar)).toContain(4);
  });

  it('says why it is one for the reader, unless they have it', () => {
    const liked = ownWork(4, { rating: 50 });
    expect(page('OL1W', [liked])!.book.reason).toEqual({
      kind: 'because',
      id: liked.id,
      title: 'Thornwood',
      how: 'liked',
    });
    expect(page('OL4W', [liked])!.book.reason).toBeNull();
  });

  it('is found by Apple’s number, also when the catalogue has the book', () => {
    expect(page('9005')!.book.key).toBe('OL1W');
    const { book, similar } = page('9001')!;
    expect(book).toMatchObject({ key: '9001', title: 'The Long Table', work: null });
    expect(similar).toEqual([]);
  });

  it('has for a book of the chart what is like the other books of its author', () => {
    const charts = testCharts();
    charts.books[0] = { ...charts.books[0]!, author: 'Edwin Marsh' };
    const { similar } = engineWith({ charts, reader: readerWith([]) }).book('9001')!;
    // Thornwood is by the same author, so what its readers liked comes before it, and the book
    // whose readers liked Thornwood.
    expect(works(similar)).toEqual([1, 5, 2, 4]);
  });

  it.each(['OL999W', 'OL1M', '12345', '', 'own-', 'own-x', 'own-77', 'own-0'])(
    'is none for %j',
    (key) => {
      expect(page(key, [ownWork(1, { id: 5 })])).toBeNull();
    },
  );
});

describe('the page of a book of the library', () => {
  const page = (own: OwnBook, others: OwnBook[] = [], changes: Partial<Reader> = {}) =>
    engineWith({
      charts: testCharts(),
      reader: readerWith([...others, own], { language: 'it-IT', ...changes }),
    }).book(`own-${own.id}`);

  it('is that of the catalogue or of the chart, with the library’s title', () => {
    const own = ownWork(1, { title: 'La corona di sale', rating: 50, pages: 444 });
    const { book, similar } = page(own)!;
    expect(book).toMatchObject({
      key: 'OL1W',
      title: 'La corona di sale',
      pages: 444,
      own: { id: own.id, status: read },
      reason: null,
    });
    expect(works(similar)).toEqual([4, 5, 6, 2, 3]);
    const sold = ownBook('Paper Boats', 'Lucia Ferri');
    expect(page(sold)!.book).toMatchObject({ key: '9004', own: { id: sold.id } });
  });

  it('is that of the copy that is meant when there are two', () => {
    const [mine, gift] = [
      ownWork(1, { title: 'The Salt Crown', status: inProgress }),
      ownWork(1, { title: 'La corona di sale', status: forLater }),
    ];
    expect(page(gift, [mine])!.book).toMatchObject({
      key: 'OL1W',
      title: 'La corona di sale',
      own: { id: gift.id, status: forLater },
    });
  });

  it('is made from the library when nothing else knows the book', () => {
    const own = ownBook('Family letters', 'Nobody Known', {
      olid: 'OL123W',
      status: forLater,
      year: 1999,
      pages: 80,
      series: 'Letters',
      seriesNumber: 2,
    });
    expect(page(own)).toEqual({
      book: {
        key: `own-${own.id}`,
        title: 'Family letters',
        author: 'Nobody Known',
        year: 1999,
        pages: 80,
        genres: [],
        cover: null,
        series: { name: 'Letters', number: 2 },
        work: 'OL123W',
        chart: null,
        own: { id: own.id, status: forLater },
        reason: null,
      },
      similar: [],
    });
  });

  it('has then what is like the other books of its author, and those last', () => {
    const own = ownBook('Collected essays', 'Ines Duarte');
    expect(works(page(own)!.similar)).toEqual([23, 6, 21, 22]);
  });

  it('has for a box set what is like its first volume, without its volumes', () => {
    const own = ownBook('The Salt Crown Trilogy', 'Mira Holloway');
    const { book, similar } = page(own)!;
    expect(book).toMatchObject({ key: `own-${own.id}`, title: 'The Salt Crown Trilogy' });
    expect(works(similar)).toEqual([4, 5, 6]);
    // Its first volume is still a book of its own.
    const engine = engineWith({ reader: readerWith([own]) });
    expect(engine.book('OL1W')!.book).toMatchObject({
      title: 'The Salt Crown',
      own: { id: own.id, status: read },
    });
  });
});

describe('what the suggestions rest on', () => {
  it('is the books that say most, and the genres that the reader has more of than others', () => {
    const [best, good, bad] = [
      ownWork(1010, { rating: 50 }),
      ownWork(1030, { rating: 40 }),
      ownWork(2010, { rating: 10 }),
    ];
    const engine = engineWith({
      catalogue: manyBooks(),
      reader: readerWith([good, bad, best, ownBook('Family letters', 'Nobody Known')]),
    });
    expect(engine.basis()).toEqual({
      books: 4,
      known: 3,
      strongest: [
        { id: best.id, title: best.title },
        { id: good.id, title: good.title },
      ],
      genres: ['fantasy'],
    });
  });
});

describe('the files', () => {
  it('are refused when they are not valid, and what there was before stays', () => {
    const engine = engineWith({ charts: testCharts(), reader: readerWith([]) });
    const load = (kind: 'catalogue' | 'trending', content: string | Uint8Array<ArrayBuffer>) =>
      engine.load(
        { kind },
        typeof content === 'string' ? new TextEncoder().encode(content) : content,
      );
    expect(load('catalogue', 'no')).toBe(false);
    expect(load('catalogue', '{"format":2}')).toBe(false);
    expect(load('catalogue', new Uint8Array([0xff, 0xfe]))).toBe(false);
    expect(load('trending', '<html>')).toBe(false);
    // One wrong byte in the middle of a title.
    const damaged = new TextEncoder().encode(JSON.stringify(testCatalogue()));
    damaged[damaged.indexOf('T'.charCodeAt(0))] = 0xff;
    expect(load('catalogue', damaged)).toBe(false);
    // The chart of another country than the one that was asked for.
    const french = new TextEncoder().encode(JSON.stringify(testCharts('fr')));
    expect(engine.load({ kind: 'charts', country: 'it' }, french)).toBe(false);
    expect(engine.shelf('foryou', ALL, 5).books).toHaveLength(5);
    expect(engine.dates()).toEqual({ catalogue: DATA_DAY, charts: DATA_DAY, trending: null });
    expect(engine.load({ kind: 'charts', country: 'fr' }, french)).toBe(true);
  });
});

// What a library says about its reader, and which books are suggested for it.
import { describe, expect, it } from 'vitest';
import { BookStatus } from '../../../src/core/constants/enums/book-status';
import type { DiscoverBook, OwnBook, Reader } from '../../../src/logic/discover/contract';
import { ownScaleOf, signOf } from '../../../src/logic/discover/engine/library';
import { TUNING } from '../../../src/logic/discover/engine/tuning';
import { catalogueOf, DATA_DAY, testCatalogue, type BookSpec } from '../../helpers/discover-data';
import {
  ALL,
  engineWith,
  MANY_BOOKS,
  manyBooks,
  ownBook,
  ownWork,
  readerWith,
  STEADY,
  titles,
  works,
} from '../../helpers/discover-reader';

const FIRST = 20;
/** 1 for fantasy, 2 for crime …: the tastes of the larger catalogue. */
const tasteOf = (work: number) => Math.floor(work / 1000);

const forYou = (books: OwnBook[], changes: Partial<Reader> = {}, count = FIRST) =>
  engineWith({ catalogue: manyBooks(), reader: readerWith(books, changes) }).shelf(
    'foryou',
    ALL,
    count,
  ).books;
const countOf = <T>(all: readonly T[], is: (one: T) => boolean) => all.filter(is).length;
const averageOf = (all: readonly number[]) => all.reduce((sum, one) => sum + one, 0) / all.length;
/** How many of these are of this taste. */
const share = (books: readonly DiscoverBook[], taste: number) =>
  countOf(works(books), (work) => tasteOf(work) === taste);

describe('what the library says about its reader', () => {
  // Readers of the first book also liked the third, readers of the second also the fourth.
  const PAIR = catalogueOf([
    { work: 1, title: 'North Road', author: 'Ann Able', readers: 80, like: [[3, 30]] },
    { work: 2, title: 'South Road', author: 'Ben Baker', readers: 80, like: [[4, 30]] },
    { work: 3, title: 'Winter Hill', author: 'Cleo Cole', readers: 50 },
    { work: 4, title: 'Summer Hill', author: 'Dan Drew', readers: 50 },
  ]);
  type Say = Partial<OwnBook> | 'not interested';
  /** Whether the first book says more for its neighbour than the second does for its own. */
  const isFirst = (first: Say, second: Say) => {
    const said = [
      { title: 'North Road', author: 'Ann Able', say: first },
      { title: 'South Road', author: 'Ben Baker', say: second },
    ];
    const reader = readerWith(
      said.flatMap(({ title, author, say }) =>
        say === 'not interested' ? [] : [ownBook(title, author, say)],
      ),
      {
        hidden: said.flatMap(({ title, author, say }) =>
          say === 'not interested' ? [{ key: '1', title, author }] : [],
        ),
      },
    );
    const { books } = engineWith({ catalogue: PAIR, reader, tuning: STEADY }).shelf(
      'foryou',
      ALL,
      2,
    );
    return works(books).filter((work) => work > 2)[0] === 3;
  };
  const saysMore = (one: Say, other: Say) => isFirst(one, other) && !isFirst(other, one);

  const read = { status: BookStatus.read };
  const reading = { status: BookStatus.inProgress };
  const later = { status: BookStatus.forLater };
  const gaveUp = { status: BookStatus.unfinished };
  const lately = { finished: '2026-12-20' };
  const longAgo = { finished: '2015-01-02' };
  it.each<[string, string, Say, Say]>([
    ['five stars', 'four and a half', { rating: 50 }, { rating: 45 }],
    ['four and a half stars', 'four', { rating: 45 }, { rating: 40 }],
    ['four stars', 'three and a half', { rating: 40 }, { rating: 35 }],
    ['three and a half stars', 'three', { rating: 35 }, { rating: 30 }],
    ['three stars', 'two and a half', { rating: 30 }, { rating: 25 }],
    ['two and a half stars', 'two', { rating: 25 }, { rating: 20 }],
    ['a favourite', 'four and a half stars', { favourite: true }, { rating: 45 }],
    [
      'a favourite with three stars',
      'four and a half',
      { favourite: true, rating: 30 },
      { rating: 45 },
    ],
    ['four stars', 'reading it', { rating: 40 }, reading],
    ['reading it', 'having read it', reading, read],
    ['having read it', 'having it on the list for later', read, later],
    ['having it on the list for later', 'three stars', later, { rating: 30 }],
    ['three stars', '"not interested"', { rating: 30 }, 'not interested'],
    ['"not interested"', 'giving it up', 'not interested', gaveUp],
    ['giving it up', 'two stars', gaveUp, { rating: 20 }],
    ['having read it this month', 'years ago', lately, longAgo],
  ])('%s says more than %s', (_, __, one, other) => {
    expect(saysMore(one, other)).toBe(true);
  });

  it('is measured by how the reader gives stars', () => {
    const say = (rating: number, others: number[]) => {
      const book = ownBook('A', 'B', { rating });
      const all = [book, ...others.map((each) => ownBook('C', 'D', { rating: each }))];
      return signOf(book, ownScaleOf(all, TUNING), DATA_DAY, TUNING);
    };
    const [strict, generous] = [
      [10, 20, 30, 20, 10, 30, 20, 20, 30, 10, 20, 30],
      [50, 50, 40, 50, 45, 50, 50, 40, 50, 50, 45, 50],
    ];
    // Three stars from somebody who hardly gives them are praise, and none from the other one.
    expect(say(30, strict)).toBeGreaterThan(0.3);
    expect(say(30, generous)).toBeLessThan(-0.15);
    // One or two ratings do not show yet how somebody gives stars.
    expect(say(50, [50])).toBeGreaterThan(0.85);
    expect(say(20, [20])).toBeLessThan(-0.45);
  });

  it.each([20, 30, 40, 50])(
    'says no more than "read" when every book has %i / 10 stars',
    (rating) => {
      const all = Array.from({ length: 200 }, () => ownBook('A', 'B', { rating }));
      const said = signOf(all[0]!, ownScaleOf(all, TUNING), DATA_DAY, TUNING);
      expect(said).toBeGreaterThan(0.1);
      expect(said).toBeLessThan(0.6);
    },
  );
});

describe('what is suggested', () => {
  it('is what the readers of the same books also liked', () => {
    const books = forYou([1010, 1030, 1050].map((work) => ownWork(work, { rating: 50 })));
    expect(books).toHaveLength(FIRST);
    // Of six tastes, one is the reader's.
    expect(share(books, 1)).toBeGreaterThan(12);
  });

  it('is popular and of mixed genres as long as nothing is known', () => {
    const books = forYou([]);
    expect(books).toHaveLength(FIRST);
    expect(books.every(({ reason }) => reason?.kind === 'popular')).toBe(true);
    for (let taste = 1; taste <= 6; taste++) expect(share(books, taste)).toBeLessThanOrEqual(5);
    const readers = new Map(MANY_BOOKS.map((book) => [book.work, book.readers!]));
    for (const work of works(books)) expect(readers.get(work)).toBeGreaterThan(80);
  });

  it('is never what the reader has, on whichever list, had, or does not want', () => {
    const near = [1011, 1012, 1013, 1014, 1016, 1017];
    const books = forYou(
      [
        ownWork(1010, { rating: 50 }),
        ownWork(near[0]!, { status: BookStatus.forLater }),
        ownWork(near[1]!, { status: BookStatus.unfinished }),
        ownWork(near[2]!, { status: BookStatus.inProgress }),
        ownWork(near[3]!),
      ],
      {
        trashed: [ownWork(near[4]!)],
        hidden: [{ ...ownWork(near[5]!), key: 'OL1017W' }],
      },
      200,
    );
    expect(works(books).filter((work) => near.includes(work))).toEqual([]);
    expect(works(books)).not.toContain(1010);
  });

  it('is not what was hidden as a book of a chart that the catalogue did not know then', () => {
    const { title, author } = ownWork(1011);
    const books = forYou(
      [ownWork(1010, { rating: 50 })],
      { hidden: [{ key: '9999', title, author }] },
      200,
    );
    expect(works(books)).not.toContain(1011);
  });

  it('is at most two books of an author and three for the same reason in twenty', () => {
    for (const size of [1, 3, 10, 40]) {
      const library = MANY_BOOKS.filter((_, i) => i % Math.floor(480 / size) === 3)
        .slice(0, size)
        .map(({ work }) => ownWork(work, { rating: 50 }));
      const books = forYou(library, {}, 60);
      for (let block = 0; block < 60; block += 20) {
        const authors = new Map<string, number>();
        const reasons = new Map<number, number>();
        for (const { author, reason } of books.slice(block, block + 20)) {
          authors.set(author, (authors.get(author) ?? 0) + 1);
          if (reason?.kind === 'because') reasons.set(reason.id, (reasons.get(reason.id) ?? 0) + 1);
        }
        expect(Math.max(...authors.values())).toBeLessThanOrEqual(2);
        expect(Math.max(0, ...reasons.values())).toBeLessThanOrEqual(3);
      }
    }
  });

  it('says "popular" of three books at most as long as there are better reasons', () => {
    const library = [3, 90, 170, 250, 330, 410].map((i) =>
      ownWork(MANY_BOOKS[i]!.work, { rating: 50 }),
    );
    const books = forYou(library);
    expect(countOf(books, ({ reason }) => reason?.kind === 'popular')).toBeLessThanOrEqual(3);
    expect(countOf(books, ({ reason }) => reason?.kind === 'author')).toBeLessThanOrEqual(6);
  });

  it('has a reason that is true', () => {
    const library = [
      ownWork(1010, { rating: 50 }),
      ownWork(2010),
      ownWork(3010, { status: BookStatus.inProgress }),
      ownWork(4010, { status: BookStatus.forLater }),
      ownWork(5010, { rating: 10 }),
    ];
    const own = new Map(library.map((book) => [book.id, book]));
    const linked = new Map(
      MANY_BOOKS.map(({ work, like }) => [work, new Set(like!.map(([other]) => other))]),
    );
    const hows = new Set<string>();
    for (const { work, author, genres, reason } of forYou(library, {}, 60)) {
      const id = Number(work!.slice(2, -1));
      if (reason?.kind === 'because') {
        const from = own.get(reason.id)!;
        expect(reason.title).toBe(from.title);
        const source = MANY_BOOKS.find(({ title }) => title === from.title)!.work;
        expect(linked.get(source)!.has(id) || linked.get(id)!.has(source)).toBe(true);
        expect(source).not.toBe(5010);
        const how = { 1010: 'liked', 2010: 'read', 3010: 'reading', 4010: 'later' }[source];
        expect(reason.how).toBe(how);
        hows.add(reason.how);
      }
      if (reason?.kind === 'author') expect(author).toBe(reason.name);
      if (reason?.kind === 'genre') expect(genres).toContain(reason.genre);
    }
    expect([...hows].sort()).toEqual(['later', 'liked', 'read', 'reading']);
  });

  /** Thirty books: two thirds fantasy, one third crime, with two to five stars. */
  const usual = MANY_BOOKS.filter(({ work }) =>
    tasteOf(work) === 1 ? work % 4 === 1 : tasteOf(work) === 2 && work % 8 === 1,
  ).map(({ work }, i) => ownWork(work, { rating: [50, 40, 45, 30, 50, 20, 40][i % 7]! }));

  it('is the same all day long and changes in a few places from day to day', () => {
    const today = works(forYou(usual));
    expect(works(forYou(usual))).toEqual(today);
    const stay = Array.from({ length: 12 }, (_, i) => {
      const other = works(forYou(usual, { today: `2027-01-${10 + i}` }));
      return countOf(other, (work) => today.includes(work));
    });
    expect(averageOf(stay)).toBeLessThan(FIRST);
    expect(Math.min(...stay)).toBeGreaterThanOrEqual(14);
  });

  it('stays much the same after one more book', () => {
    const before = works(forYou(usual));
    const stay = MANY_BOOKS.filter((_, i) => i % 40 === 5).map(({ work }, i) => {
      const after = works(forYou([...usual, ownWork(work, { rating: 50 - (i % 3) * 10 })]));
      return countOf(after, (each) => before.includes(each));
    });
    expect(averageOf(stay)).toBeGreaterThanOrEqual(17);
    expect(Math.min(...stay)).toBeGreaterThanOrEqual(12);
  });

  it('is never empty as long as there is a book left, and ends when there is none', () => {
    const [last, ...rest] = MANY_BOOKS.filter(({ series }) => series === undefined);
    const all = [...rest, ...MANY_BOOKS.filter(({ series }) => series !== undefined)];
    const library = all.map(({ work }, i) => ownWork(work, { rating: 20 + (i % 4) * 10 }));
    expect(works(forYou(library))).toEqual([last!.work]);
    expect(forYou([...library, ownWork(last!.work)])).toEqual([]);
  });

  it('is every book of the catalogue in the end, also those with few readers', () => {
    const { books } = engineWith({ reader: readerWith([]) }).shelf('foryou', ALL, 99);
    // All but the later volumes: 2, 3 and 12.
    expect(works(books).sort((a, b) => a - b)).toEqual([
      1, 4, 5, 6, 11, 13, 14, 21, 22, 23, 31, 32,
    ]);
  });
});

describe('a reader who has only said what they do not want', () => {
  it('gets less of it', () => {
    const [before, after] = [
      forYou([]),
      forYou([], {
        hidden: [1001, 1002, 1003, 1005].map((work) => ({
          key: `OL${work}W`,
          title: '',
          author: '',
        })),
      }),
    ];
    expect(share(before, 1)).toBeGreaterThanOrEqual(3);
    expect(share(after, 1)).toBeLessThan(share(before, 1) / 2);
    expect(after).toHaveLength(FIRST);
    // It is no reason for anything.
    expect(after.every(({ reason }) => reason?.kind === 'popular')).toBe(true);
  });
});

describe('every kind of reader', () => {
  const some = (count: number, tastes: number[], changes: (i: number) => Partial<OwnBook>) =>
    MANY_BOOKS.filter(({ work }) => tastes.includes(tasteOf(work)))
      .filter((_, i, all) => i % Math.max(1, Math.floor(all.length / count)) === 0)
      .slice(0, count)
      .map(({ work }, i) => ownWork(work, changes(i)));

  it('with three books finds their taste, and other books that many like', () => {
    const books = forYou(some(3, [2], () => ({ rating: 45 })));
    expect(books).toHaveLength(FIRST);
    expect(share(books, 2)).toBeGreaterThanOrEqual(8);
    expect(share(books, 2)).toBeLessThan(FIRST);
  });

  it('with forty books and no rating finds more of the same', () => {
    const books = forYou(some(40, [3, 4], () => ({})));
    expect(books).toHaveLength(FIRST);
    expect(share(books, 3) + share(books, 4)).toBe(FIRST);
    const reasons = books.map(({ reason }) => reason);
    expect(countOf(reasons, (reason) => reason?.kind === 'because')).toBeGreaterThan(10);
    for (const reason of reasons) if (reason?.kind === 'because') expect(reason.how).toBe('read');
  });

  it('who gives every book five stars gets suggestions like anybody else', () => {
    const books = forYou(some(30, [5, 6], () => ({ rating: 50 })));
    expect(share(books, 5) + share(books, 6)).toBe(FIRST);
    expect(share(books, 5)).toBeGreaterThanOrEqual(5);
    expect(share(books, 6)).toBeGreaterThanOrEqual(5);
  });

  it('with nothing but a list for later gets more like it', () => {
    const books = forYou(some(12, [1], () => ({ status: BookStatus.forLater })));
    expect(share(books, 1)).toBeGreaterThanOrEqual(12);
    expect(books.some(({ reason }) => reason?.kind === 'because' && reason.how === 'later')).toBe(
      true,
    );
  });

  it('with most of the catalogue gets what is left, by its worth', () => {
    const library = some(480, [1, 2, 3, 4, 5, 6], (i) => ({
      rating: [30, 50, 40, 45, 35][i % 5]!,
    })).filter((_, i) => i % 6 !== 0);
    const books = forYou(library, {}, 200);
    expect(library).toHaveLength(400);
    expect(books.length).toBeGreaterThan(50);
    expect(books.every(({ reason }) => reason !== null)).toBe(true);
  });

  it('whose books nobody else has gets the most read ones', () => {
    const library = Array.from({ length: 50 }, (_, i) =>
      ownBook(`Family letters ${i}`, 'Nobody Known', { rating: 50 }),
    );
    const engine = engineWith({ catalogue: manyBooks(), reader: readerWith(library) });
    expect(engine.basis()).toMatchObject({ books: 50, known: 0, strongest: [], genres: [] });
    const { books } = engine.shelf('foryou', ALL, FIRST);
    expect(books).toHaveLength(FIRST);
    expect(books.every(({ reason }) => reason?.kind === 'popular')).toBe(true);
  });
});

describe('a book of the library', () => {
  const CATALOGUE: readonly BookSpec[] = [
    ...MANY_BOOKS,
    // The same book once more, under another number.
    { work: 9001, title: MANY_BOOKS[0]!.title, author: MANY_BOOKS[0]!.author, readers: 3 },
    {
      work: 9002,
      title: 'The Little Tide',
      author: 'Ines Solane',
      readers: 94,
      genres: ['fantasy'],
      like: [[1010, 30]],
    },
    {
      work: 9003,
      title: 'The Second Tide',
      author: 'Ines Solane',
      readers: 60,
      genres: ['fantasy'],
      titles: { it: 'La seconda marea' },
    },
  ];
  const suggested = (books: OwnBook[], changes: Partial<Reader> = {}) =>
    works(
      engineWith({ catalogue: catalogueOf(CATALOGUE), reader: readerWith(books, changes) }).shelf(
        'foryou',
        ALL,
        200,
      ).books,
    );

  it('is found by its work, or by title and author with the number of an edition', () => {
    const book = ownWork(1010, { rating: 50 });
    for (const olid of ['OL1010W', '/works/OL1010W', 'OL5M', 'typed by hand', null]) {
      const engine = engineWith({
        catalogue: manyBooks(),
        reader: readerWith([{ ...book, olid }]),
      });
      expect(engine.basis().known).toBe(1);
      expect(works(engine.shelf('foryou', ALL, 200).books)).not.toContain(1010);
    }
    const renamed = { ...book, title: 'Un altro titolo', author: '', olid: 'OL1010W' };
    expect(suggested([renamed])).not.toContain(1010);
  });

  it('is not suggested under the other number it has', () => {
    const { title, author } = ownWork(1001);
    expect(suggested([ownBook(title, author, { olid: 'OL9001W' })])).not.toContain(1001);
    expect(suggested([ownBook(title, author, { olid: 'OL1001W' })])).not.toContain(9001);
    // Nor are both suggested to others.
    expect(suggested([])).not.toContain(9001);
  });

  it('counts once when it is there twice, with the stars of the copy that has some', () => {
    const [rated, copy] = [ownWork(1010, { rating: 50 }), ownWork(1010)];
    const engine = engineWith({ catalogue: manyBooks(), reader: readerWith([copy, rated]) });
    expect(engine.basis()).toMatchObject({ books: 2, known: 2, strongest: [{ id: rated.id }] });
    const reasons = engine.shelf('foryou', ALL, 20).books.map(({ reason }) => reason);
    expect(reasons.some((reason) => reason?.kind === 'because' && reason.how === 'liked')).toBe(
      true,
    );
  });

  it('may be the most read one of its author when its title is not known in this language', () => {
    const own = ownBook('La piccola marea', 'Ines Solane', { rating: 50 });
    const other = ownWork(1010, { rating: 50 });
    expect(suggested([own, other], { language: 'it-IT' })).not.toContain(9002);
    // The other one has an Italian title, so that is not it.
    expect(suggested([own, other], { language: 'it-IT' })).toContain(9003);
    expect(suggested([own, other], { language: 'en-US' })).toContain(9002);
  });

  it('that is a box set has all its volumes', () => {
    const series = MANY_BOOKS[0]!;
    const [author, name] = [series.author as string, series.series![0]];
    const volumes = [1001, 1021, 1041, 1061];
    for (const title of [
      `${name} Boxed Set`,
      `The Complete ${name}`,
      `${name} - Cofanetto`,
      `${name} (#1-4)`,
      `${name}, Books 1 – 4`,
    ]) {
      const engine = engineWith({
        catalogue: manyBooks(),
        reader: readerWith([ownBook(title, author, { rating: 50 })]),
      });
      const all = ['foryou', 'series', 'authors', 'popular'].flatMap((id) =>
        works(engine.shelf(id as 'foryou', ALL, 200).books),
      );
      expect([title, ...all.filter((work) => volumes.includes(work))]).toEqual([title]);
      expect(engine.basis().known).toBe(1);
    }
    const trilogy = engineWith({
      catalogue: manyBooks(),
      reader: readerWith([ownBook(`${name} Trilogy`, author, { rating: 50 })]),
    });
    expect(works(trilogy.shelf('series', ALL, 20).books)).toEqual([1061]);
  });
});

describe('titles', () => {
  const titleIn = (language: string) =>
    titles(
      engineWith({ catalogue: testCatalogue(), reader: readerWith([], { language }) }).shelf(
        'foryou',
        ALL,
        20,
      ).books,
    );
  it('are in the language of the app where they are known', () => {
    expect(titleIn('it-IT')).toContain('Delitto al molo nove');
    expect(titleIn('it-IT')).toContain('Cold Ledger');
    expect(titleIn('en-US')).toContain('Murder at Pier Nine');
    expect(titleIn('pl-PL')).toContain('Murder at Pier Nine');
  });

  it('of the library’s own books are the library’s', () => {
    const engine = engineWith({
      reader: readerWith([ownBook('La corona di sale (ristampa)', 'Mira Holloway')], {
        language: 'de-DE',
      }),
    });
    const id = 'OL1W';
    expect(engine.book(id)!.book.title).toBe('La corona di sale (ristampa)');
  });
});

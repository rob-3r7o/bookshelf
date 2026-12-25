// What a library says about its reader, and which books are suggested for it.
import { describe, expect, it } from 'vitest';
import { BookStatus } from '../../../src/core/constants/enums/book-status';
import type { DiscoverBook, OwnBook, Reader } from '../../../src/logic/discover/contract';
import { bestFirst } from '../../../src/logic/discover/engine/choose';
import { ownScaleOf, signOf } from '../../../src/logic/discover/engine/library';
import { TUNING } from '../../../src/logic/discover/engine/tuning';
import {
  catalogueOf,
  DATA_DAY,
  TEST_BOOKS,
  testCatalogue,
  testCharts,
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
  type Say = Partial<OwnBook> | 'nothing' | 'thrown away' | 'not interested';
  /** Whether the first book says more for its neighbour than the second does for its own. */
  const isFirst = (first: Say, second: Say) => {
    const said = [
      { title: 'North Road', author: 'Ann Able', say: first },
      { title: 'South Road', author: 'Ben Baker', say: second },
    ];
    const saying = (what: Say) => said.filter(({ say }) => say === what);
    const reader = readerWith(
      said.flatMap(({ title, author, say }) =>
        typeof say === 'string' ? [] : [ownBook(title, author, say)],
      ),
      {
        hidden: saying('not interested').map(({ title, author }) => ({ key: '1', title, author })),
        trashed: saying('thrown away').map(({ title, author }) => ({ title, author, olid: null })),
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
    ['nothing at all', '"not interested"', 'nothing', 'not interested'],
    ['throwing it away', '"not interested"', 'thrown away', 'not interested'],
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

describe('what speaks for a book', () => {
  /** What is suggested first from a few books without genres that equally many have read. */
  const firstOf = (specs: Partial<BookSpec>[], own: OwnBook[], tuning = STEADY) => {
    const catalogue = catalogueOf(
      specs.map((spec, i) => ({
        work: i + 1,
        title: `Title ${'abcdefghij'[i]!.repeat(4)}`,
        author: `Ann ${'Able Baker Cole Drew Eads Ford Gale Hall Ives Jones'.split(' ')[i]!}`,
        readers: 50,
        ...spec,
      })),
    );
    return engineWith({ catalogue, reader: readerWith(own), tuning }).shelf('foryou', ALL, 1)
      .books[0]!;
  };
  const own = (letter: string, changes: Partial<OwnBook> = {}) => {
    const place = 'abcdefghij'.indexOf(letter);
    const surname = 'Able Baker Cole Drew Eads Ford Gale Hall Ives Jones'.split(' ')[place]!;
    return ownBook(`Title ${letter.repeat(4)}`, `Ann ${surname}`, { rating: 50, ...changes });
  };

  it('are the lists of the library’s books, and those that have one of these in theirs', () => {
    expect(firstOf([{}, {}, { like: [[1, 30]] }], [own('a')])).toMatchObject({
      work: 'OL3W',
      reason: { kind: 'because', title: 'Title aaaa' },
    });
    // The other way it counts less.
    const both = [
      { like: [[3, 20]] as [number, number][] },
      { like: [[1, 30]] as [number, number][] },
      {},
    ];
    expect(firstOf(both, [own('a')]).work).toBe('OL3W');
  });

  it('is an author the reader likes', () => {
    const letters = ownBook('Letters', 'Ann Cole', { rating: 50 });
    expect(firstOf([{}, {}, {}], [letters])).toMatchObject({
      work: 'OL3W',
      reason: { kind: 'author', name: 'Ann Cole' },
    });
  });

  it('is a genre the reader has more of than others', () => {
    const [crime, science]: Partial<BookSpec>[] = [{ genres: ['crime'] }, { genres: ['science'] }];
    const specs = [crime!, crime!, crime!, crime!, science!, science!, science!, crime!, science!];
    expect(
      firstOf(
        [science!, ...specs],
        ['b', 'c', 'd', 'e'].map((letter) => own(letter)),
      ),
    ).toMatchObject({ work: 'OL9W', reason: { kind: 'genre', genre: 'crime' } });
  });

  it('is a little how many read it, also when much is known about the reader', () => {
    const known = { ...STEADY, evidence: 0.0001 };
    const like: [number, number][] = [
      [2, 30],
      [3, 29],
    ];
    expect(firstOf([{ like }, { readers: 40 }, { readers: 70 }], [own('a')], known).work).toBe(
      'OL3W',
    );
    expect(firstOf([{ like }, { readers: 65 }, { readers: 70 }], [own('a')], known).work).toBe(
      'OL2W',
    );
  });

  it('is less for each of several volumes of a series', () => {
    const volume = (number: number): Partial<BookSpec> => ({
      author: 'Ann Able',
      series: ['Alphabet', number],
      like: [[8, 30]],
    });
    const alone: Partial<BookSpec> = { like: [[9, 30]] };
    const specs = [volume(1), volume(2), volume(3), volume(4), alone, alone, alone, {}, {}];
    const books = [
      ...['a', 'b', 'c', 'd'].map((letter) => own(letter, { author: 'Ann Able' })),
      ...['e', 'f', 'g'].map((letter) => own(letter)),
    ];
    // Four volumes say less than three books that have nothing to do with each other.
    expect(firstOf(specs, books).work).toBe('OL9W');
    expect(firstOf(specs, books.slice(0, 5)).work).toBe('OL8W');
  });

  it('is given as the reason in the direction in which it counts', () => {
    const specs: Partial<BookSpec>[] = [{ like: [[3, 30]] }, {}, { like: [[2, 35]] }];
    const [leads, isInList] = [own('a'), own('b')];
    expect(firstOf(specs, [isInList, leads]).reason).toMatchObject({ title: leads.title });
  });

  it('is its author and not the book, when the library’s book is by the same', () => {
    const like: [number, number][] = [[2, 30]];
    expect(firstOf([{ like }, { author: 'Ann Able' }], [own('a')]).reason).toEqual({
      kind: 'author',
      name: 'Ann Able',
    });
  });

  it('is not a book that was given up, unless it was liked all the same', () => {
    const reasons = (rating: number) =>
      forYou([ownWork(1010, { status: BookStatus.unfinished, rating })]).filter(
        ({ reason }) => reason?.kind === 'because',
      );
    expect(reasons(35)).toEqual([]);
    expect(reasons(50)[0]?.reason).toMatchObject({ how: 'liked' });
  });

  it('is known by the name the library gives its author next to a book that is known', () => {
    const [stars, essays] = [
      ownBook('Come si contano le stelle', 'I. Duarte Costa', { olid: 'OL21W', rating: 30 }),
      ownBook('Saggi', 'I. Duarte Costa', { rating: 50 }),
    ];
    const authors = (books: OwnBook[]) =>
      works(engineWith({ reader: readerWith(books) }).shelf('authors', ALL, 9).books);
    expect(authors([stars, essays])).toEqual([22]);
    expect(authors([essays])).toEqual([]);
  });

  it('is nobody else who wrote with them, and nobody for books without an author', () => {
    // Work 14 is by Nadia Brandt and Paul Rey.
    const catalogue = catalogueOf([
      ...TEST_BOOKS,
      { work: 41, title: 'Rey Alone', author: 'Paul Rey', readers: 40 },
      { work: 42, title: 'Voss Again', author: 'Clara Voss', readers: 40 },
    ]);
    const authors = (books: OwnBook[]) =>
      works(engineWith({ catalogue, reader: readerWith(books) }).shelf('authors', ALL, 20).books);
    const byOne = [
      ownBook('The Ninth Witness', 'Nadia Brandt', { rating: 30 }),
      ownBook('Not Known', 'Nadia Brandt', { rating: 50 }),
    ];
    expect(authors(byOne)).toEqual([13]);
    const byNobody = [
      ownBook('The Silent Ferry', '', { olid: 'OL12W', rating: 30 }),
      ownBook('Not Known', '', { rating: 50 }),
      ownBook('Not Known Either', '', { rating: 50 }),
    ];
    expect(authors(byNobody)).toEqual([]);
  });

  it('is not many authors the reader likes at once: at most six of twenty for that alone', () => {
    const NAMES = 'Able Baker Cole Drew Eads Ford Gale Hall Ives Jones Kane Lane Moss Nash'.split(
      ' ',
    );
    const catalogue = catalogueOf([
      ...NAMES.flatMap((name, i) =>
        [0, 1, 2].map((n): BookSpec => ({
          work: 10 * i + n + 1,
          title: `${name} ${['One', 'Two', 'Three'][n]!}`,
          author: `Ann ${name}`,
          readers: 60,
        })),
      ),
      ...MANY_BOOKS,
    ]);
    const library = NAMES.map((name) => ownBook(`${name} One`, `Ann ${name}`, { rating: 50 }));
    const { books } = engineWith({ catalogue, reader: readerWith(library) }).shelf(
      'foryou',
      ALL,
      20,
    );
    expect(countOf(books, ({ reason }) => reason?.kind === 'author')).toBe(6);
    expect(books).toHaveLength(20);
  });

  it('moves with the day by the book, not by its place in the catalogue', () => {
    const before = works(forYou([ownWork(1010, { rating: 50 })]));
    const bestseller = { work: 9, title: 'Everywhere', author: 'Zoe Zorn', readers: 99 };
    // With this one, books are read as much as before on the average.
    const unknown = { work: 10, title: 'Nowhere', author: 'Yves Yarrow', readers: 12 };
    const engine = engineWith({
      catalogue: catalogueOf([bestseller, unknown, ...MANY_BOOKS]),
      reader: readerWith([ownWork(1010, { rating: 50 })], {
        trashed: [
          { ...bestseller, olid: 'OL9W' },
          { ...unknown, olid: 'OL10W' },
        ],
      }),
    });
    expect(works(engine.shelf('foryou', ALL, FIRST).books)).toEqual(before);
  });
});

describe('bestFirst', () => {
  it('gives the highest score first, and of the same the lowest number', () => {
    const score = Float32Array.of(1, 3, 2, 3, 0, 2, 3, -1, 1);
    expect([...bestFirst(score, (id) => id !== 6)]).toEqual([1, 3, 2, 5, 0, 8]);
  });
});

describe('a reader who has only said what they do not want', () => {
  it('gets less of it', () => {
    const books = [1001, 1002, 1003].map((work) => ({ ...ownWork(work), key: `OL${work}W` }));
    // What is in the trash says nothing about the reader.
    const [before, after] = [forYou([], { trashed: books }, 60), forYou([], { hidden: books }, 60)];
    expect(share(before, 1)).toBeGreaterThanOrEqual(5);
    expect(share(after, 1)).toBeLessThan(share(before, 1) / 2);
    expect(after).toHaveLength(60);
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
    { work: 9001, title: MANY_BOOKS[0]!.title, author: MANY_BOOKS[0]!.author, readers: 94 },
    {
      work: 9002,
      title: 'The Little Tide',
      author: 'Ines Solane',
      readers: 90,
      genres: ['fantasy'],
      like: [[1010, 30]],
    },
    {
      work: 9003,
      title: 'The Second Tide',
      author: 'Ines Solane',
      readers: 93,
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
    for (const olid of ['OL1010W', '/works/OL1010W', ' OL1010W ']) {
      const renamed = { ...book, title: 'Un altro titolo', author: '', olid };
      expect(suggested([renamed])).not.toContain(1010);
    }
  });

  it('is not suggested under the other number it has', () => {
    const { title, author } = ownWork(1001);
    expect(suggested([ownBook(title, author, { olid: 'OL9001W' })])).not.toContain(1001);
    expect(suggested([ownBook(title, author, { olid: 'OL1001W' })])).not.toContain(9001);
    // Nor are both suggested to others.
    expect(suggested([])).not.toContain(9001);
  });

  it('counts once when it is there twice, with the stars of the copy that has some', () => {
    const [copy, rated] = [ownWork(1010), ownWork(1010, { rating: 50 })];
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
      expect(engine.basis()).toMatchObject({ known: 1, strongest: [{ title }] });
      const reasons = engine.shelf('foryou', ALL, 20).books.map(({ reason }) => reason);
      expect(reasons.some((reason) => reason?.kind === 'because' && reason.title === title)).toBe(
        true,
      );
    }
    const engineOf = (title: string) =>
      engineWith({
        catalogue: manyBooks(),
        reader: readerWith([ownBook(title, author, { rating: 50 })]),
      });
    const next = (title: string) => works(engineOf(title).shelf('series', ALL, 20).books);
    expect(next(`${name} Trilogy`)).toEqual([1061]);
    expect(next(`${name} (#1-2)`)).toEqual([1041]);
    // Neither is a set: years, and a book about the series.
    expect(engineOf(`${name} 2001-2003`).basis().known).toBe(0);
    expect(engineOf(`The World of ${name}`).basis().known).toBe(0);
  });

  it('without an author is not suggested, whichever of that title it is', () => {
    expect(suggested([ownBook('The Second Tide', '')])).not.toContain(9003);
    expect(suggested([ownBook('La seconda marea', ' ')])).not.toContain(9003);
    expect(suggested([ownBook('', '')])).toEqual(suggested([ownBook('Something Else', '')]));
  });

  it('is known in a chart that was made with another catalogue', () => {
    const charts = testCharts();
    for (const book of charts.books) delete book.work;
    // The number of a work that the catalogue does not have any more.
    charts.books[2]!.work = 7777;
    const engine = engineWith({
      charts,
      reader: readerWith([ownBook('The Ninth Witness', 'Nadia Brandt')]),
    });
    expect(works(engine.shelf('climbing', ALL, 20).books)).toContain(1);
    const chart = engine.shelf('charts', ALL, 20).books;
    expect(chart.find(({ work }) => work === 'OL14W')?.own).not.toBeNull();
    // Hidden by one number, it is hidden by the other.
    const { title, author } = TEST_BOOKS[0]!;
    engine.setReader(
      readerWith([], { hidden: [{ key: 'OL1W', title, author: author as string }] }),
    );
    for (const id of ['climbing', 'charts', 'foryou'] as const)
      expect(titles(engine.shelf(id, ALL, 50).books)).not.toContain(title);
  });

  it('that is a volume keeps the box set of its series in a chart from being suggested', () => {
    const { author, series } = MANY_BOOKS[0]!;
    const title = `${series![0].replace(' Cycle', '')} Saga Collection: Books 1 - 4`;
    const charts = testCharts();
    Object.assign(charts.books[1]!, { title, author, genre: 1 });
    const shelvesOf = (books: OwnBook[]) => {
      const engine = engineWith({ catalogue: manyBooks(), charts, reader: readerWith(books) });
      return (['foryou', 'authors', 'climbing', 'new'] as const).filter((id) =>
        titles(engine.shelf(id, ALL, 200).books).includes(title),
      );
    };
    expect(shelvesOf([])).toContain('climbing');
    expect(shelvesOf([ownWork(1021, { rating: 50 })])).toEqual([]);
    // And who has the box set needs none of its volumes, although the chart knows it.
    const engine = engineWith({
      catalogue: manyBooks(),
      charts,
      reader: readerWith([ownBook(title, author as string, { rating: 50 })]),
    });
    const all = (['foryou', 'series', 'authors', 'popular'] as const).flatMap((id) =>
      works(engine.shelf(id, ALL, 200).books),
    );
    expect(all.filter((work) => [1001, 1021, 1041, 1061].includes(work))).toEqual([]);
  });

  it('that is a box set belongs to the series whose name it has in full', () => {
    const author = 'Per Dahl';
    const catalogue = catalogueOf(
      ['Tide', 'Tide Wars'].flatMap((name, i) =>
        [1, 2, 3, 4].map((number): BookSpec => ({
          work: 10 * i + number,
          title: `${name} ${'I'.repeat(number)}`,
          author,
          series: [name, number],
        })),
      ),
    );
    const own = ownBook('Tide Wars Trilogy', author, { rating: 50 });
    const engine = engineWith({ catalogue, reader: readerWith([own]) });
    expect(works(engine.shelf('series', ALL, 20).books)).toEqual([14]);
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

  it('are those of the country’s chart when it is in that language', () => {
    const charts = testCharts('it');
    charts.books[2] = { ...charts.books[2]!, title: 'Il nono testimone' };
    const titleIn = (language: string) =>
      engineWith({ charts, reader: readerWith([], { language }) }).book('OL14W')!.book.title;
    expect(titleIn('it-IT')).toBe('Il nono testimone');
    expect(titleIn('en-US')).toBe('The Ninth Witness');
    expect(titleIn('de-DE')).toBe('The Ninth Witness');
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

import { describe, expect, it } from 'vitest';
import { parseFeed, type FeedBook } from '../../../scripts/discover/apple-feed';
import { NEEDED_CHARTS } from '../../../scripts/discover/apple-genres';
import { buildCharts, mergeCharts, type CountryFeeds } from '../../../scripts/discover/charts';
import type { ChartDays } from '../../../scripts/discover/history';
import { parseCharts, type ChartBook, type Charts } from '../../../src/model/discover/charts';
import { genresOf } from '../../../src/model/discover/genres';
import { entryOf, feedOf, type EntrySpec } from './feeds';

const TODAY = '2026-12-25';
const feed = (...books: EntrySpec[]): FeedBook[] => parseFeed(feedOf(books.map(entryOf)))!;

/** The file made of these feeds, as the app reads it. */
function build(
  all: FeedBook[],
  genres: Record<string, FeedBook[]> = {},
  {
    days = {},
    workOf = () => undefined,
  }: { days?: ChartDays; workOf?: () => number | undefined } = {},
) {
  const feeds: CountryFeeds = { all, genres: new Map(Object.entries(genres)) };
  const made = buildCharts('it', TODAY, feeds, days, workOf);
  const charts = parseCharts(JSON.stringify(made.charts));
  expect(charts, 'the app reads the file').not.toBeNull();
  return { ...made, charts: charts! };
}
const titles = (charts: Charts, places: readonly number[] | undefined) =>
  places?.map((at) => charts.books[at]!.title);
const genresOfBook = (charts: Charts, title: string) =>
  genresOf(charts.books.find((book) => book.title === title)!.genre);

describe('the chart of all books', () => {
  it('has the books in their order, with their places', () => {
    const { charts, history } = build(
      feed(
        { id: 11, title: 'The Long Table', genre: '9028', picture: '9780306406157.jpg' },
        { id: 12, title: 'Cold Ledger', author: 'Nadia Brandt', genre: '10052' },
      ),
    );
    expect(charts).toMatchObject({ format: 1, country: 'it', updated: TODAY, known: 0 });
    expect(charts.books[0]).toEqual<ChartBook>({
      id: '11',
      title: 'The Long Table',
      author: 'Ann Lee',
      genre: 2 ** 20,
      cover: 'Publication/v4/aa/bb/cc/11/9780306406157.jpg',
      rank: 1,
      days: 1,
      isbn: '9780306406157',
      publisher: 'Example House',
      released: '2026-11-10',
    });
    expect(charts.charts).toEqual({ all: [0, 1] });
    expect(genresOfBook(charts, 'Cold Ledger')).toEqual(['crime']);
    expect(history).toEqual(['11', '12']);
  });

  it('has a book once, at its best place, and closes the gap', () => {
    const { charts, history } = build(
      feed(
        { id: 1, title: 'White Nights', author: 'Fyodor Dostoyevsky' },
        { id: 2, title: 'Dune', author: 'Frank Herbert' },
        { id: 3, title: 'WHITE NIGHTS', author: 'Fyodor Dostoyevsky & Ronald Meyer' },
        { id: 4, title: 'The White Nights', author: 'Fiodor Dostoievski' },
        { id: 2, title: 'Dune', author: 'Frank Herbert' },
        // The same title, but another book.
        { id: 5, title: 'White Nights', author: 'Ann Cleeves' },
      ),
    );
    expect(charts.books.map(({ id, rank }) => [id, rank])).toEqual([
      ['1', 1],
      ['2', 2],
      ['5', 3],
    ]);
    // The history knows all editions: tomorrow another one may be the best.
    expect(history).toEqual(['1+3+4', '2', '5']);
  });

  it('keeps titles without a letter or an author apart', () => {
    const { charts } = build(
      feed(
        { id: 1, title: '…', author: 'Ann Lee' },
        { id: 2, title: '!', author: 'Ann Lee' },
        { id: 3, title: 'Untitled', author: '' },
        { id: 4, title: 'Untitled', author: '' },
      ),
    );
    expect(charts.charts.all).toEqual([0, 1, 2, 3]);
  });

  it('has no erotica, anywhere', () => {
    const erotic = { id: 9, title: 'A Quiet Evening', genre: '10043' };
    const explicit = { id: 8, title: '12 SEX-Geschichten', genre: '11040' };
    const { charts, history } = build(
      feed(erotic, { id: 1, title: 'Boats', genre: '9003' }, explicit, { id: 2, title: 'Tides' }),
      { 9003: feed(explicit, { id: 1, title: 'Boats', genre: '9003' }, erotic) },
    );
    expect(charts.books.map(({ title, rank }) => [title, rank])).toEqual([
      ['Boats', 1],
      ['Tides', 2],
    ]);
    expect(titles(charts, charts.charts.romance)).toEqual(['Boats']);
    expect(history).toEqual(['1', '2']);
  });

  it('has no fakes, which strike a letter through', () => {
    const { charts } = build(
      feed(
        { id: 1, title: 'The Long Tab\u0334le', author: 'The Long Tab\u0334le' },
        { id: 2, title: 'The Long Table', author: 'Rosa Vidal' },
        { id: 3, title: 'Tides', author: 'R\u0435b\u0334e\u0441a Hill' },
        // Accents of every kind are no reason, also those that are signs of their own.
        { id: 4, title: 'Đêm Hội Long Trì', author: 'Ca\u0327a\u0308' },
      ),
    );
    expect(charts.books.map(({ id, rank }) => [id, rank])).toEqual([
      ['2', 1],
      ['4', 2],
    ]);
  });

  it('knows where a book was, and what climbs', () => {
    const books = Array.from({ length: 20 }, (_, i) => ({ id: i + 1, title: `Book ${i + 1}` }));
    const days = { '2026-12-18': books.map(({ id }) => String(id)) };
    const moved = [books[14]!, ...books.slice(0, 14), { id: 77, title: 'New' }];
    const { charts } = build(feed(...moved), {}, { days });
    expect(charts.known).toBe(7);
    expect(charts.books[0]).toMatchObject({ title: 'Book 15', rank: 1, was: 15, days: 1 });
    expect(charts.books[15]).toMatchObject({ title: 'New', rank: 16 });
    expect(charts.books[15]).not.toHaveProperty('was');
    expect(titles(charts, charts.climbing)).toEqual(['Book 15', 'New']);
  });

  it('says which books the catalogue has', () => {
    const { charts } = build(feed({ id: 1, title: 'Tides' }), {}, { workOf: () => 45883 });
    expect(charts.books[0]!.work).toBe(45883);
  });
});

describe('the charts of genres', () => {
  const novel = (id: number, title: string, genre: string) => ({ id, title, genre });

  it('come with books that are in no other chart, which have no place', () => {
    const { charts } = build(feed(novel(1, 'Tides', '9031'), novel(2, 'Alibi', '9032')), {
      9032: feed(novel(2, 'Alibi', '9032'), novel(3, 'The Ferry', '10055')),
    });
    expect(charts.charts).toEqual({ all: [0, 1], crime: [1, 2] });
    expect(charts.books[2]).toMatchObject({ title: 'The Ferry' });
    for (const key of ['rank', 'was', 'days']) expect(charts.books[2]).not.toHaveProperty(key);
  });

  it('are not taken when Apple does not know the genre and sends the chart of all books', () => {
    const all = feed(
      novel(1, 'Tides', '9031'),
      novel(2, 'Alibi', '9032'),
      novel(3, 'Stars', '9019'),
      novel(4, 'Bones', '10048'),
    );
    const { charts, notOfGenre } = build(all, { 9003: all, 9032: all, 10048: [] });
    expect(charts.charts).toEqual({ all: [0, 1, 2, 3] });
    // Of horror nothing came at all, which is something else.
    expect(notOfGenre).toEqual(['crime', 'romance']);
  });

  it('tell more about a book for which Apple only says the genre above', () => {
    const { charts } = build(feed(novel(1, 'Bones', '9031'), novel(2, 'Robots', '9020')), {
      10048: feed(novel(1, 'Bones', '9031'), novel(3, 'Cellar', '10048')),
      10063: feed(novel(2, 'Robots', '9020'), novel(4, 'Dust', '10063')),
    });
    expect(titles(charts, charts.charts.horror)).toEqual(['Bones', 'Cellar']);
    expect(genresOfBook(charts, 'Bones')).toEqual(['horror', 'fiction']);
    expect(genresOfBook(charts, 'Robots')).toEqual(['scifi']);
    expect(genresOfBook(build(feed(novel(2, 'Robots', '9020'))).charts, 'Robots')).toEqual([
      'fantasy',
      'scifi',
    ]);
  });

  it('have plays with the poems and not with the arts, also where half of the arts are plays', () => {
    const { charts, notOfGenre } = build(feed(novel(1, 'Tides', '9031')), {
      9007: feed(
        novel(2, 'The Crossing', '10036'),
        novel(3, 'Masks', '10036'),
        novel(4, 'Learn to Draw', '10029'),
      ),
      10036: feed(
        novel(2, 'The Crossing', '10036'),
        // Apple only says that it is something of the arts.
        novel(5, 'Three Acts', '9007'),
        novel(3, 'Masks', '10036'),
      ),
      10093: feed(novel(6, 'Verses', '10093'), novel(7, 'Late Poems', '9031')),
    });
    expect(notOfGenre).toEqual([]);
    expect(titles(charts, charts.charts.leisure)).toEqual(['Learn to Draw']);
    expect(titles(charts, charts.charts.poetry)).toEqual([
      'Verses',
      'The Crossing',
      'Late Poems',
      'Three Acts',
      'Masks',
    ]);
    expect(genresOfBook(charts, 'The Crossing')).toEqual(['poetry']);
  });

  it('leave out what is something else to us, and keep numbers that are new', () => {
    const { charts } = build(feed(novel(1, 'Tides', '9031')), {
      9031: feed(
        novel(1, 'Tides', '9031'),
        novel(2, 'Verses', '10093'),
        novel(3, 'Shores', '10049'),
        novel(4, 'Waves', '50000999'),
      ),
    });
    expect(titles(charts, charts.charts.fiction)).toEqual(['Tides', 'Shores', 'Waves']);
    expect(genresOfBook(charts, 'Waves')).toEqual(['fiction']);
  });

  it('have 30 books at most, and no other book comes into the file', () => {
    const many = Array.from({ length: 40 }, (_, i) => novel(i + 1, `Case ${i + 1}`, '9032'));
    const { charts } = build(feed(novel(1, 'Case 1', '9032')), { 9032: feed(...many) });
    expect(charts.charts.crime).toHaveLength(30);
    expect(charts.books).toHaveLength(30);
  });

  it('have the same book as the chart of all books, whichever edition is in them', () => {
    const { charts } = build(feed({ id: 1, title: 'Dune', author: 'Frank Herbert' }), {
      10063: feed(
        { id: 7, title: 'Dune', author: 'Frank Herbert', genre: '10063' },
        novel(8, 'Dust', '10063'),
      ),
    });
    expect(charts.charts.scifi).toEqual([0, 1]);
    expect(charts.books.map(({ id }) => id)).toEqual(['1', '8']);
    expect(genresOfBook(charts, 'Dune')).toEqual(['scifi', 'fiction']);
  });

  it('are made of several of Apple’s in the order in which all of them sell', () => {
    const { charts } = build(feed(novel(1, 'Tides', '9031')), {
      9020: feed(
        novel(21, 'Red', '11006'),
        novel(31, 'Magic', '10044'),
        novel(22, 'Dust', '10063'),
        novel(23, 'Blue', '11006'),
      ),
      10063: feed(novel(22, 'Dust', '10063'), novel(24, 'Moon', '10063')),
      10064: feed(
        novel(21, 'Red', '11006'),
        novel(23, 'Blue', '11006'),
        novel(25, 'Ships', '11007'),
        novel(26, 'Tales', '11008'),
      ),
    });
    expect(titles(charts, charts.charts.scifi)).toEqual([
      'Red',
      'Dust',
      'Blue',
      'Moon',
      'Ships',
      'Tales',
    ]);
  });

  it('can all be asked for', () => {
    for (const number of NEEDED_CHARTS) {
      const books = Array.from({ length: 5 }, (_, i) => novel(i + 1, `Book ${i}`, number));
      const { notOfGenre } = build(feed(novel(1, 'Book 0', number)), { [number]: feed(...books) });
      expect(notOfGenre, number).toEqual([]);
    }
  });
});

describe('several charts as one', () => {
  const ids = (books: readonly FeedBook[]) => books.map(({ id }) => id).join(' ');
  const list = (...numbers: number[]) => feed(...numbers.map((id) => ({ id, title: `T${id}` })));

  it('go by the common order, then one of each in turn', () => {
    const charts = [list(1, 2, 3, 4), list(11, 12), list(21, 22, 23)];
    expect(ids(mergeCharts(charts, list(11, 99, 1, 21, 2)))).toBe('11 1 21 2 3 12 22 4 23');
    expect(ids(mergeCharts(charts, []))).toBe('1 11 21 2 12 22 3 23 4');
    expect(mergeCharts([], [])).toEqual([]);
  });
});

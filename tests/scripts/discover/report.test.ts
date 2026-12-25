import { describe, expect, it } from 'vitest';
import { assemble, type Entry } from '../../../scripts/discover/assemble';
import { LeftOut } from '../../../scripts/discover/choose';
import {
  describeCatalogue,
  lossesOf,
  numbersOf,
  samplesOf,
  newsOf,
  differencesOf,
} from '../../../scripts/discover/report';
import { parseCatalogue } from '../../../src/model/discover/catalogue';
import { genreMask } from '../../../src/model/discover/genres';

const entry = (work: number, more: Partial<Entry> = {}): Entry => ({
  work,
  title: `Book ${work}`,
  authors: ['Ann Lee'],
  year: 2001,
  pages: 300,
  cover: work,
  genre: genreMask(['fiction']),
  readers: 100 - work,
  series: null,
  titles: {},
  also: [],
  like: [],
  ...more,
});

describe('the file of the catalogue', () => {
  it('has the most read first, and the lists by place', () => {
    const catalogue = assemble(
      [
        entry(20, {
          like: [
            [10, 0.2],
            [30, 1],
            [99, 1],
            [20, 1],
          ],
        }),
        entry(10, { authors: ['Ann Lee', 'Jon Reed'], readers: 180 }),
        entry(30, { authors: ['Jon Reed'], readers: -3 }),
      ],
      '2026-12-25',
    );
    expect(parseCatalogue(JSON.stringify(catalogue))).toEqual(catalogue);
    expect(catalogue.work).toEqual([10, 20, 30]);
    expect(catalogue.readers).toEqual([99, 80, 0]);
    expect(catalogue.authors).toEqual(['Ann Lee', 'Jon Reed']);
    expect(catalogue.author).toEqual([[0, 1], 0, 1]);
    // The strongest first; neither itself nor a book that is not here.
    expect(catalogue.like[1]).toEqual([2, 0]);
    expect(catalogue.weight[1]).toBe('z7');
  });

  it('has the second names of those who have a book here, and says nothing without any', () => {
    const books = [entry(10, { authors: ['Ann Lee'] }), entry(20, { authors: ['Jon Reed'] })];
    const catalogue = assemble(books, '2026-12-25', [
      ['Ann Lee', 'Nora Lind'],
      ['Mira Holloway', 'Jon Reed'],
      ['Clara Voss', 'Paul Rey'],
    ]);
    expect(parseCatalogue(JSON.stringify(catalogue))).toEqual(catalogue);
    expect(catalogue.authors).toEqual(['Ann Lee', 'Jon Reed', 'Nora Lind', 'Mira Holloway']);
    expect(catalogue.pen).toEqual([
      [0, 2],
      [3, 1],
    ]);
    expect(assemble(books, '2026-12-25', [['Clara Voss', 'Paul Rey']])).not.toHaveProperty('pen');
  });

  it('says every name once, and keeps series of the same name apart', () => {
    const catalogue = assemble(
      [
        entry(1, {
          titles: { it: 'Libro uno', de: 'Book 1', fr: '' },
          also: ['BOOK 1', 'Libro uno', 'The First', 'the first', '…'],
          series: { key: 'a', name: 'Legacy', number: 1 },
        }),
        entry(2, { series: { key: 'b', name: 'Legacy', number: 1 } }),
        entry(3, { series: { key: 'a', name: 'Legacy', number: 2 } }),
      ],
      '2026-12-25',
    );
    expect(catalogue.titles).toEqual({ it: { 0: 'Libro uno' } });
    expect(catalogue.also).toEqual([[0, 'The First']]);
    expect(catalogue.series).toEqual(['Legacy', 'Legacy']);
    expect(catalogue.inSeries).toEqual([
      [0, 0, 1],
      [1, 1, 1],
      [2, 0, 2],
    ]);
  });
});

describe('the report', () => {
  const books = (count: number, more: Partial<Entry> = {}) =>
    assemble(
      Array.from({ length: count }, (_, at) => entry(at + 1, { like: [[1, 1]], ...more })),
      '2026-12-25',
    );

  it('does not let a clearly worse file replace the one before', () => {
    const before = books(100, { titles: { it: 'Un libro' } });
    expect(lossesOf(before, books(90, { titles: { it: 'Un libro' } }))).toEqual([]);
    expect(lossesOf(before, books(100))).toEqual(['titles in "it": 0 instead of 100']);
    expect(lossesOf(before, books(80, { titles: { it: 'Un libro' } }))[0]).toBe(
      'books: 80 instead of 100',
    );
    expect(lossesOf(books(1), before)).toEqual([]);
  });

  it('counts what there is and shows some of it, without formatting from titles', () => {
    const catalogue = books(12, { cover: 0 });
    expect(numbersOf(catalogue)).toMatchObject({ books: 12, 'with a cover': 0, 'with pages': 12 });
    expect(samplesOf(catalogue, 3)).toEqual([
      'Book 1 (Ann Lee): nothing',
      'Book 2 (Ann Lee): Book 1',
      'Book 12 (Ann Lee): Book 1',
    ]);
    const leftOut = new LeftOut();
    leftOut.add('several books', '<b>Box</b> [1]');
    leftOut.add('several books', 'Set');
    const text = describeCatalogue(
      catalogue,
      {
        sources: new Map([
          [1, 'rated'],
          [2, 'new'],
          [3, 'rated'],
        ]),
        how: { listed: 3 },
        leftOut,
        open: 0,
      },
      null,
    );
    expect(text).toContain('- Books: rated 2, new 1\n');
    expect(text).toContain('- several books: 2 ( b Box /b   1  · Set)');
    expect(text).toContain('| books | 12 |  |');
    // Nothing to compare with.
    expect(text).not.toContain('New books');
  });

  it('compares two files book by book', () => {
    const [one, two, three] = [entry(1), entry(2), entry(3)];
    const before = assemble(
      [
        { ...one, title: 'Night', titles: { it: 'Notte' } },
        { ...two, title: 'Dawn' },
      ],
      '2026-11-25',
    );
    const after = assemble(
      [
        { ...one, title: 'Nights', titles: {}, genre: genreMask(['children']) },
        { ...three, title: 'Noon' },
      ],
      '2026-12-25',
    );
    const differences = differencesOf(before, after);
    expect(differences).toMatchObject({
      'books that came': [expect.stringMatching(/^Noon \(.*\) \[3\]$/)],
      'books that went': [expect.stringMatching(/^Dawn \(.*\) \[2\]$/)],
      titles: [expect.stringMatching(/\[1\]: Night → Nights$/)],
      'titles in "it"': [expect.stringMatching(/\[1\]: Notte → nothing$/)],
      authors: [],
      'for children or young adults': [expect.stringMatching(/: nothing → children$/)],
    });
    expect(Object.values(differencesOf(before, before)).flat()).toEqual([]);
  });

  it('lists what nobody has seen yet: new books and changed titles, the rated ones first', () => {
    const [one, two, three] = [entry(1), entry(2), entry(3)];
    const before = assemble(
      [
        { ...one, title: 'Night', titles: { it: 'Notte' } },
        { ...two, title: 'Dawn' },
      ],
      '2026-11-25',
    );
    const after = assemble(
      [
        { ...one, title: 'Bitttt', titles: { it: 'Notte' } },
        { ...two, title: 'Dawn', titles: { fr: 'Aube' } },
        { ...three, title: 'Noon' },
      ],
      '2026-12-25',
    );
    const sources = new Map([
      [1, 'new'],
      [2, 'rated'],
      [3, 'new'],
    ]);
    const news = newsOf(after, before, sources);
    expect(news.books).toEqual([expect.stringMatching(/^Noon \(/)]);
    expect(news.titles).toEqual([
      expect.stringMatching(/^Dawn \(.*\), fr: nothing → Aube$/),
      expect.stringMatching(/^Bitttt \(.*\), Night → Bitttt$/),
    ]);
    const text = describeCatalogue(
      after,
      { sources, how: {}, leftOut: new LeftOut(), open: 0 },
      before,
    );
    expect(text).toContain('**New books that are not from the ratings: 1**\n\n- Noon');
    expect(text).toContain('**Titles that were different: 2**');
    // A new rated book is no news: Open Library has not chosen it.
    expect(newsOf(after, before, new Map([[3, 'rated']])).books).toEqual([]);
  });
});

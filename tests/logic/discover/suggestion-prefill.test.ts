// Phase 10, contract 9: a suggestion in the address of the filled form and as a book of the library.
import { describe, expect, it } from 'vitest';
import { BookFormat } from '../../../src/core/constants/enums/book-format';
import { BookStatus } from '../../../src/core/constants/enums/book-status';
import type { DiscoverBook } from '../../../src/logic/discover/contract';
import {
  readSuggestionParams,
  suggestedBook,
  suggestionPrefill,
} from '../../../src/logic/discover/suggestion-prefill';
import { fromPrefillParams } from '../../../src/logic/open-library/prefill-params';
import { defaults } from '../open-library/helpers';

const PATH = 'Publication/v4/aa/bb/cc/9004/cover.jpg';

const work: DiscoverBook = {
  key: 'OL1W',
  title: 'The Salt Crown',
  author: 'Mira Holloway, Edwin Marsh',
  year: 2011,
  pages: 420,
  genres: ['fantasy'],
  cover: { from: 'openlibrary', id: 101 },
  series: { name: 'The Salt Crown', number: 1.5 },
  work: 'OL1W',
  chart: null,
  own: null,
  reason: null,
};

const chartOnly: DiscoverBook = {
  ...work,
  key: '9004',
  title: 'Paper Boats',
  author: 'Lucia Ferri',
  year: 2026,
  pages: null,
  cover: { from: 'apple', path: PATH },
  series: null,
  work: null,
  chart: {
    id: '9004',
    rank: 4,
    was: null,
    days: 1,
    isbn: '9780000000019',
    publisher: 'Example House',
    released: '2026-11-10',
  },
};

const paper = { ...defaults, bookFormat: BookFormat.paperback };

describe('suggestionPrefill', () => {
  it('opens the form with what is known of a catalogue book', () => {
    const params = suggestionPrefill(work, BookStatus.read, paper);
    expect(Object.fromEntries(params)).toEqual({
      status: 'read',
      title: 'The Salt Crown',
      author: 'Mira Holloway, Edwin Marsh',
      olid: 'OL1W',
      pages: '420',
      year: '2011',
      format: 'paperback',
      coverId: '101',
      work: 'OL1W',
      genres: 'fantasy',
      from: 'discover',
      series: 'The Salt Crown',
      number: '1.5',
    });
    const parsed = fromPrefillParams(params.toString(), defaults);
    expect(parsed).toMatchObject({ coverId: 101, work: 'OL1W', prefilled: true });
    expect(parsed.book).toMatchObject({ status: BookStatus.read, publicationYear: 2011 });
    expect(readSuggestionParams(params.toString())).toEqual({
      series: 'The Salt Crown',
      seriesNumber: 1.5,
      cover: null,
      apple: null,
      store: null,
    });
  });

  it("carries Apple's picture and number, its publisher, and not the e-book's day", () => {
    const params = suggestionPrefill(chartOnly, BookStatus.inProgress, paper);
    expect(params.get('status')).toBe('in-progress');
    expect(params.get('image')).toBe(PATH);
    expect(params.get('apple')).toBe('9004');
    expect(params.get('publisher')).toBe('Example House');
    for (const absent of ['year', 'isbn', 'coverId', 'work', 'olid', 'pages', 'series']) {
      expect(params.has(absent), absent).toBe(false);
    }
    // An e-book reader's book is the edition that the chart lists.
    expect(suggestionPrefill(chartOnly, BookStatus.read, defaults).get('isbn')).toBe(
      '9780000000019',
    );
  });

  it('gives no year for a book that only a chart knows, and none that is unknown', () => {
    expect(
      suggestionPrefill({ ...chartOnly, year: 1922 }, BookStatus.read, paper).has('year'),
    ).toBe(false);
    for (const year of [null, 0]) {
      expect(suggestionPrefill({ ...work, year }, BookStatus.read, paper).has('year')).toBe(false);
    }
    expect(suggestionPrefill({ ...work, year: -700 }, BookStatus.read, paper).get('year')).toBe(
      '-700',
    );
  });

  it('keeps the limits of the form and drops what is not as expected', () => {
    const params = suggestionPrefill(
      {
        ...chartOnly,
        title: 'T'.repeat(300),
        series: { name: `  ${'S'.repeat(300)} `, number: -1 },
        cover: { from: 'apple', path: '../../etc/passwd' },
        chart: { ...chartOnly.chart!, id: 'x1' },
      },
      BookStatus.read,
      paper,
    );
    expect(params.get('title')).toHaveLength(255);
    expect(params.get('series')).toHaveLength(255);
    for (const absent of ['number', 'image', 'apple'])
      expect(params.has(absent), absent).toBe(false);
    expect(
      suggestionPrefill({ ...work, series: { name: '  ', number: 1 } }, BookStatus.read, paper).has(
        'series',
      ),
    ).toBe(false);
  });
});

describe('readSuggestionParams', () => {
  it('is null for any other address', () => {
    for (const search of ['', 'title=x&series=y', 'from=openlibrary&series=y', 'from=discover2']) {
      expect(readSuggestionParams(search), search).toBeNull();
    }
  });

  it.each([
    ['series=a%0Ab&number=2', 'a control character'],
    [`series=${'x'.repeat(256)}&number=2`, 'a name too long'],
    ['series=%20&number=2', 'a blank name'],
    ['number=2', 'a number without a series'],
  ])('leaves out a series from %s: %s', (query) => {
    expect(readSuggestionParams(`from=discover&${query}`)).toMatchObject({
      series: null,
      seriesNumber: null,
    });
  });

  it.each(['-1', '1.234', '10000', '1e3', ' 2', '2 ', 'x', ''])(
    'leaves out the series number %j',
    (number) => {
      expect(
        readSuggestionParams(new URLSearchParams({ from: 'discover', series: 'S', number })),
      ).toMatchObject({ series: 'S', seriesNumber: null });
    },
  );

  it.each([
    'https://evil.example/x.jpg',
    '//evil.example/x/y/z',
    'a/b',
    'a/../../b/c',
    'a/b/c?x=1',
    `a/b/${'c'.repeat(300)}`,
  ])('refuses the picture %j', (image) => {
    expect(readSuggestionParams(new URLSearchParams({ from: 'discover', image }))).toMatchObject({
      cover: null,
    });
  });

  it.each(['1&country=it', '-1', '1.5', '', 'abc', '1'.repeat(21)])(
    'refuses the number %j',
    (apple) => {
      expect(readSuggestionParams(new URLSearchParams({ from: 'discover', apple }))).toMatchObject({
        apple: null,
        store: null,
      });
    },
  );
});

describe('suggestedBook', () => {
  it('has the genres that Discover knows, at once', () => {
    const genres = ['crime', 'horror'] as const;
    expect(suggestedBook({ ...work, genres }, BookStatus.forLater, defaults).genres).toEqual([
      'g:crime',
      'g:horror',
    ]);
  });

  it('is the book as the filled form would show it, with its series', () => {
    const book = suggestedBook(work, BookStatus.forLater, defaults);
    expect(book).toMatchObject({
      title: 'The Salt Crown',
      author: 'Mira Holloway, Edwin Marsh',
      status: BookStatus.forLater,
      series: 'The Salt Crown',
      seriesNumber: 1.5,
      olid: 'OL1W',
      publicationYear: 2011,
      pages: 420,
      bookFormat: BookFormat.ebook,
      tags: 'a|||||b',
      hasCover: false,
      description: null,
    });
    expect(book.dateAdded.epochMs).toBe(defaults.clock());
  });
});

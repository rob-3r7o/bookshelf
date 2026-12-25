import { describe, expect, it } from 'vitest';
import {
  csvRows,
  isbn13,
  readBooks,
  readRatings,
  splitSeries,
} from '../../../scripts/discover/goodbooks';

describe('the files of the public ratings', () => {
  it('reads cells with commas, quotes and line breaks', () => {
    expect(csvRows('a,"b, c","d ""e""",\r\n"f\ng",h\n')).toEqual([
      ['a', 'b, c', 'd "e"', ''],
      ['f\ng', 'h'],
    ]);
  });

  it('makes the ISBN-13 from the ISBN-10, whose zeros are lost', () => {
    expect(isbn13('439023483')).toBe('9780439023481');
    expect(isbn13('043965548X')).toBe('9780439655484');
    expect(isbn13('')).toBe('');
    expect(isbn13('9.78E+12')).toBe('');
  });

  it.each([
    ['The Salt Crown (The Salt Crown, #1)', 'The Salt Crown', ['The Salt Crown', 1, 1]],
    ['Low Tide (Harbour Tales #2.5)', 'Low Tide', ['Harbour Tales', 2.5, 2.5]],
    ['Low Tide (Harbour Tales Book 2)', 'Low Tide', ['Harbour Tales', 2, 2]],
    ['Low Tide (Book 2 of Harbour Tales)', 'Low Tide', ['Harbour Tales', 2, 2]],
    ['Harbour Tales (Harbour Tales, #1-3)', 'Harbour Tales', ['Harbour Tales', 1, 3]],
    ['After (After Series, #1)', 'After', ['After', 1, 1]],
  ])('%s has its series in brackets', (full, title, [name, first, last]) =>
    expect(splitSeries(full)).toEqual({ title, series: { name, first, last, partial: false } }),
  );

  it('knows a part of a volume', () =>
    expect(splitSeries('High Tide (Harbour Tales, #3: Part 1 of 2)').series?.partial).toBe(true));

  it.each([
    'I Am the Harbour (And So Can You!)',
    'The Last Tide (of You and Me)',
    'Harbour (Volume 1)',
    'The Harbour',
  ])('%s is a whole title', (title) => expect(splitSeries(title)).toEqual({ title, series: null }));

  it('drops other notes in brackets', () =>
    expect(splitSeries('The Harbour (Penguin Classics)').title).toBe('The Harbour'));

  it('puts the shelves to the books, by the number of the edition', () => {
    const books = readBooks(
      'book_id,goodreads_book_id,best_book_id,work_id,isbn,authors,original_publication_year,' +
        'original_title,title,language_code,work_ratings_count\n' +
        '1,77,78,79,439023483,"Mira Holloway, Jon Reed",2008.0,The Salt Crown,' +
        '"The Salt Crown (Salt, #1)",eng,4942365\n',
      'tag_id,tag_name\n5,fantasy\n6,to-read\n',
      'goodreads_book_id,tag_id,count\n77,5,300\n77,6,900\n99,5,1\n',
    );
    expect(books).toEqual([
      {
        id: 1,
        goodreadsWork: 79,
        goodreads: [77, 78],
        isbn: '9780439023481',
        title: 'The Salt Crown',
        original: 'The Salt Crown',
        authors: ['Mira Holloway', 'Jon Reed'],
        year: 2008,
        language: 'eng',
        ratings: 4942365,
        series: { name: 'Salt', first: 1, last: 1, partial: false },
        shelves: new Map([
          ['fantasy', 300],
          ['to-read', 900],
        ]),
      },
    ]);
  });

  it('reads the ratings, with or without a line break at the end', () => {
    const file = new TextEncoder().encode('user_id,book_id,rating\n1,258,5\n2,4081,4\n53424,1,3');
    const { reader, book, stars } = readRatings(file);
    expect([...reader]).toEqual([1, 2, 53424]);
    expect([...book]).toEqual([258, 4081, 1]);
    expect([...stars]).toEqual([5, 4, 3]);
  });
});

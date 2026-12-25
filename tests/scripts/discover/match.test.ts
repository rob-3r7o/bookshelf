import { describe, expect, it } from 'vitest';
import type { RatedBook } from '../../../scripts/discover/goodbooks';
import {
  aroundOf,
  assign,
  authorKeys,
  indexWorks,
  nearlySame,
  type Hints,
} from '../../../scripts/discover/match';
import type { Work } from '../../../scripts/discover/work-doc';
import { rated, work } from './works';

/** The numbers of the works that the books get, in the order of the books. */
function found(books: RatedBook[], works: Work[], hints: Hints = {}) {
  const index = indexWorks(works);
  const result = assign(books, index, { around: aroundOf(books), ...hints });
  return books.map(({ id }) => {
    const other = result.doubles.get(id);
    return other === undefined ? (result.found.get(id)?.work.id ?? null) : `like ${other}`;
  });
}

describe('the work of a rated book', () => {
  it('has its title and its author, and is the one that is read most', () => {
    const books = [rated(1, 'Night Tide', 'Ann Lee')];
    expect(
      found(books, [
        work(11, 'Night Tide', 'Ann Lee', { readers: 3 }),
        work(12, 'Night tide', 'Lee, Ann', { readers: 900 }),
        work(13, 'Night Tide', 'Edwin Marsh', { readers: 9000 }),
      ]),
    ).toEqual([12]);
  });

  it('is not a guide, a set or another volume', () => {
    const books = [rated(1, 'Night Tide (Tides, #1)', 'Ann Lee')];
    const none = [
      work(11, 'Night Tide: A Study Guide', 'Ann Lee'),
      work(12, 'Night Tide / Low Tide / High Tide', 'Ann Lee', { goodreads: [10] }),
      work(13, 'Tides', 'Ann Lee', { goodreads: [10] }),
      work(14, 'Low Tide', 'Ann Lee', { goodreads: [10], year: 2005 }),
    ];
    expect(found(books, none)).toEqual([null]);
    const manga = [rated(1, 'Tides, Vol. 1', 'Ann Lee'), rated(2, 'Tides, Vol. 2', 'Ann Lee')];
    expect(found(manga, [work(11, 'Tides, Volume Two', 'Ann Lee')])).toEqual([null, 11]);
  });

  it('is not the one of a book beside it that lists the edition by mistake', () => {
    const books = [
      rated(1, 'Night Tide (Tides, #1)', 'Ann Lee'),
      rated(2, 'Low Tide (Tides, #2)', 'Ann Lee'),
    ];
    const works = [
      work(11, 'Night Tide', 'Ann Lee', { goodreads: [10, 20], others: ['Low Tide'] }),
      work(12, 'Low Tide', 'Ann Lee', { readers: 2 }),
    ];
    expect(found(books, works)).toEqual([11, 12]);
    expect(found(books, works.slice(0, 1))).toEqual([11, null]);
  });

  it('may have the title in another language, if an edition says so', () => {
    const books = [rated(1, 'Freedom', 'Jon Reed')];
    const works = [work(11, 'Freiheit', 'Jon Reed', { others: ['Freedom'], languages: ['ger'] })];
    expect(found(books, works)).toEqual([11]);
    // The same book by its edition and its year alone.
    const year = [work(11, 'Freiheit', 'Jon Reed', { goodreads: [10], languages: ['ger'] })];
    expect(found(books, year)).toEqual([11]);
  });

  it('may have an author who is written with other letters', () => {
    const books = [
      rated(1, 'Night Tide', 'Haru Minami'),
      rated(2, 'Low Tide', 'Haru Minami'),
      rated(3, 'High Tide', 'Haru Minami'),
    ];
    const works = [
      work(11, 'Night Tide', '南春', { goodreads: [10] }),
      work(12, 'Low Tide', '南春', { goodreads: [20] }),
      work(13, 'High Tide', '南春'),
    ];
    const keys = authorKeys(books, indexWorks(works));
    expect(found(books, works, { authors: keys })).toEqual([11, 12, 13]);
  });

  it('does not make one person of two who write together', () => {
    const numbers = [1, 2, 3, 4, 5];
    const books = (authors: string) =>
      numbers.map((id) => rated(id, `Tide ${id}`, authors, { goodreads: [id] }));
    const index = indexWorks(
      numbers.map((id) => work(10 + id, `Tide ${id}`, 'Bo Reed', { goodreads: [id] })),
    );
    const [{ key }] = work(1, '', 'Bo Reed').authors as [{ key: string }];
    expect(authorKeys(books('Ann Lee, Bo Reed'), index).get('Ann Lee')).toBeUndefined();
    // When nobody else is named, it is the name that somebody writes under.
    expect([...authorKeys(books('Ann Lee'), index).get('Ann Lee')!]).toEqual([key]);
  });

  it('belongs to one book only; the same book twice is a double', () => {
    const books = [
      rated(1, 'Night Tide', 'Ann Lee'),
      rated(2, 'Night Tide', 'Ann Lee', { ratings: 50 }),
      rated(3, 'Night Tide: The Graphic Novel', 'Ann Lee', { ratings: 40 }),
    ];
    expect(found(books, [work(11, 'Night Tide', 'Ann Lee')])).toEqual([11, 'like 1', null]);
  });

  it('is looked for by title alone when nobody knows the author', () => {
    const books = [rated(1, 'The Song of the Tide', 'Anonymous', { year: 1300 })];
    const works = [work(11, 'The Song of the Tide', '', { year: 1890 })];
    expect(found(books, works)).toEqual([null]);
    expect(found(books, works, { seen: new Map([[1, new Set([11])]]) })).toEqual([11]);
  });

  it('forgives a slip, but not another number', () => {
    expect(nearlySame('blue lily lily blue', 'blue lilly lily blue')).toBe(true);
    expect(nearlySame('the long night 1', 'the long night 2')).toBe(false);
    expect(nearlySame('tides', 'tines')).toBe(false);
  });
});

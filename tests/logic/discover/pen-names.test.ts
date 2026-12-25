// An author with two names is one person: Richard Bachman is Stephen King.
import { describe, expect, it } from 'vitest';
import type { DiscoverFilters, OwnBook } from '../../../src/logic/discover/contract';
import type { Catalogue } from '../../../src/model/discover/catalogue';
import { catalogueOf, DATA_DAY, testCharts, type BookSpec } from '../../helpers/discover-data';
import {
  ALL,
  engineWith,
  ownBook,
  readerWith,
  STEADY,
  titles,
} from '../../helpers/discover-reader';

const KING = 'Stephen King';
const BACHMAN = 'Richard Bachman';
const BOOKS: readonly BookSpec[] = [
  { work: 1, title: 'Misery', author: KING, readers: 90 },
  { work: 2, title: 'Thinner', author: BACHMAN, readers: 80 },
  { work: 3, title: 'The Long Walk', author: [BACHMAN, KING], readers: 70 },
  { work: 4, title: 'It', author: KING, readers: 60 },
  { work: 5, title: 'Emma', author: 'Jane Austen', readers: 50 },
];
const plain = catalogueOf(BOOKS);
const placeOf = (name: string) => plain.authors.indexOf(name);
const withPen: Catalogue = { ...plain, pen: [[placeOf(BACHMAN), placeOf(KING)]] };

const LIKES_KING = ownBook('Misery', KING, { rating: 50 });
const LIKES_BACHMAN = ownBook('Thinner', BACHMAN, { rating: 50 });
const engineFor = (catalogue: Catalogue, ...own: OwnBook[]) =>
  engineWith({ catalogue, reader: readerWith(own), tuning: STEADY });
const byAuthors = (catalogue: Catalogue, ...own: OwnBook[]) =>
  engineFor(catalogue, ...own).shelf('authors', ALL, 9).books;

describe('an author with a pen name', () => {
  it('is one the reader likes under both names, whichever they have read', () => {
    expect(titles(byAuthors(plain, LIKES_KING))).toEqual(['The Long Walk', 'It']);
    expect(titles(byAuthors(withPen, LIKES_KING))).toEqual(['Thinner', 'The Long Walk', 'It']);
    expect(titles(byAuthors(withPen, LIKES_BACHMAN))).toEqual(['Misery', 'The Long Walk', 'It']);
  });

  it('is named by the main name in the reason, and by its own on the book', () => {
    const [thinner] = byAuthors(withPen, LIKES_KING);
    expect(thinner).toMatchObject({
      title: 'Thinner',
      author: BACHMAN,
      reason: { kind: 'author', name: KING },
    });
    const suggested = engineFor(withPen, LIKES_KING).shelf('foryou', ALL, 9).books;
    expect(suggested.find(({ title }) => title === 'Thinner')).toMatchObject({
      author: BACHMAN,
      reason: { kind: 'author', name: KING },
    });
  });

  it('has two books in twenty, not two under each name', () => {
    const popular = (catalogue: Catalogue) =>
      titles(engineFor(catalogue).shelf('popular', ALL, 9).books).slice(0, 3);
    expect(popular(plain)).toEqual(['Misery', 'Thinner', 'The Long Walk']);
    expect(popular(withPen)).toEqual(['Misery', 'Thinner', 'Emma']);
  });

  it('is not new to who has read the other name', () => {
    const onlyNew: DiscoverFilters = { ...ALL, newAuthors: true };
    const suggested = (catalogue: Catalogue) =>
      titles(engineFor(catalogue, LIKES_KING).shelf('popular', onlyNew, 9).books);
    expect(suggested(plain)).toEqual(['Thinner', 'Emma']);
    expect(suggested(withPen)).toEqual(['Emma']);
  });

  it('is known by the pen name in the chart too', () => {
    const chart = testCharts('it');
    const charts = {
      ...chart,
      books: [{ id: '1', title: 'Blaze', author: BACHMAN, genre: 0, rank: 1, released: DATA_DAY }],
      charts: { all: [0] },
      climbing: [],
    };
    const engine = engineWith({ catalogue: withPen, charts, reader: readerWith([LIKES_KING]) });
    expect(engine.shelf('new', ALL, 9).books).toMatchObject([
      { title: 'Blaze', author: BACHMAN, reason: { kind: 'author', name: KING } },
    ]);
  });

  it('of the library counts too when the catalogue does not know the book', () => {
    const unknown = ownBook('Blaze', BACHMAN, { rating: 50 });
    expect(titles(byAuthors(withPen, unknown))).toEqual([
      'Misery',
      'Thinner',
      'The Long Walk',
      'It',
    ]);
  });

  it('is named in the reason as on the book the reader likes best', () => {
    const namesOf = (...own: OwnBook[]) =>
      new Set(
        byAuthors(withPen, ...own).map(({ reason }) => reason?.kind === 'author' && reason.name),
      );
    expect(namesOf(LIKES_KING)).toEqual(new Set([KING]));
    expect(namesOf(LIKES_BACHMAN)).toEqual(new Set([BACHMAN]));
    expect(namesOf(ownBook('Thinner', BACHMAN), LIKES_KING)).toEqual(new Set([KING]));
  });

  it('is else named as on most of their books, not always by the real name', () => {
    const snicket = 'Lemony Snicket';
    const handler = 'Daniel Handler';
    const catalogue = catalogueOf([
      { work: 1, title: 'The Bad Beginning', author: snicket, readers: 60 },
      { work: 2, title: 'The Reptile Room', author: snicket, readers: 50 },
      { work: 3, title: 'Why We Broke Up', author: handler, readers: 70 },
    ]);
    const pen: [number, number][] = [
      [catalogue.authors.indexOf(snicket), catalogue.authors.indexOf(handler)],
    ];
    const books = byAuthors(
      { ...catalogue, pen },
      ownBook('Not in the Catalogue', handler, { rating: 50 }),
    );
    expect(books).toHaveLength(3);
    for (const { reason } of books) expect(reason).toEqual({ kind: 'author', name: snicket });
  });

  it('is never shown under a main name that no book has', () => {
    const catalogue = catalogueOf([
      { work: 1, title: 'The Wave', author: 'Morton Rhue', readers: 90 },
      { work: 2, title: 'Asphalt Tribe', author: 'Morton Rhue', readers: 80 },
      { work: 3, title: 'Boot Camp', author: 'M. T. Rose', readers: 70 },
    ]);
    const hidden = catalogue.authors.push('Todd Strasser') - 1;
    const pen = ['Morton Rhue', 'M. T. Rose'].map((name): [number, number] => [
      catalogue.authors.indexOf(name),
      hidden,
    ]);
    // Whichever name the library has.
    for (const name of ['Morton Rhue', 'Todd Strasser']) {
      const own = ownBook('The Wave', name, { olid: 'OL1W', rating: 50 });
      const books = byAuthors({ ...catalogue, pen }, own);
      expect(books.map(({ title, author, reason }) => [title, author, reason])).toEqual([
        ['Asphalt Tribe', 'Morton Rhue', { kind: 'author', name: 'Morton Rhue' }],
        ['Boot Camp', 'M. T. Rose', { kind: 'author', name: 'Morton Rhue' }],
      ]);
    }
  });
});

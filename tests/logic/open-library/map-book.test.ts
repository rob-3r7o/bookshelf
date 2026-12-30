import { describe, expect, it } from 'vitest';
import { BookFormat } from '../../../src/core/constants/enums/book-format';
import {
  bookFromEdition,
  bookFromWorkDoc,
  firstUsableCoverId,
} from '../../../src/logic/open-library/map-book';
import { yearFromDateText } from '../../../src/logic/open-library/publish-year';
import {
  OLEditionResult,
  openLibraryEditionResultFromJson,
} from '../../../src/model/ol-edition-result';
import {
  OLSearchResultDoc,
  openLibrarySearchResultFromJson,
} from '../../../src/model/ol-search-result';
import { CLOCK_MS, defaults, fixture } from './helpers';

const searchDocs = openLibrarySearchResultFromJson(fixture('search-q')).docs;
const hobbitDoc = searchDocs[0] as OLSearchResultDoc;

function doc(json: Record<string, unknown>): OLSearchResultDoc {
  return OLSearchResultDoc.fromJSON(json);
}
function edition(json: Record<string, unknown>): OLEditionResult {
  return OLEditionResult.fromJSON(json);
}

describe('bookFromWorkDoc (path A)', () => {
  it('maps a recorded search doc', () => {
    const { book, coverId, work } = bookFromWorkDoc(hobbitDoc, defaults);
    expect(book.title).toBe('The Hobbit');
    expect(book.author).toBe('J.R.R. Tolkien');
    expect(book.pages).toBe(310);
    expect(book.publicationYear).toBe(1937);
    expect(book.isbn).toBe(hobbitDoc.isbn?.[0]);
    expect(book.olid).toBe('OL27482W');
    expect(book.publisher).toBeNull();
    expect(coverId).toBe(14627509);
    expect(work).toBe('OL27482W');
  });

  it('takes status, default format, default tags and the clock from the caller', () => {
    const { book } = bookFromWorkDoc(hobbitDoc, defaults);
    expect(book.status).toBe(defaults.status);
    expect(book.bookFormat).toBe(BookFormat.ebook);
    expect(book.tags).toBe('a|||||b');
    expect(book.favourite).toBe(false);
    expect(book.readings).toEqual([]);
    expect(book.id).toBeNull();
    expect(book.dateAdded.epochMs).toBe(CLOCK_MS);
    expect(book.dateModified.epochMs).toBe(CLOCK_MS);
    expect(bookFromWorkDoc(hobbitDoc, { ...defaults, tags: [] }).book.tags).toBeNull();
  });

  it('a doc without edition_key (and nearly everything else) maps without throwing', () => {
    const { book, coverId, work } = bookFromWorkDoc(
      doc({ key: '/works/OL1W', title: 'Bare' }),
      defaults,
    );
    expect(book.title).toBe('Bare');
    expect(book.author).toBe('');
    expect(book.pages).toBeNull();
    expect(book.isbn).toBeNull();
    expect(coverId).toBeNull();
    expect(work).toBe('OL1W');
    const empty = bookFromWorkDoc(doc({}), defaults);
    expect(empty.book.title).toBe('');
    expect(empty.book.olid).toBeNull();
    expect(empty.work).toBeNull();
  });

  it('joins several authors and ignores a cover_i of -1 or 0', () => {
    const r = bookFromWorkDoc(
      doc({
        key: '/works/OL1W',
        title: 'T',
        author_name: ['A', 'B'],
        cover_i: -1,
        isbn: ['111', '222'],
      }),
      defaults,
    );
    expect(r.book.author).toBe('A, B');
    expect(r.book.isbn).toBe('111');
    expect(r.coverId).toBeNull();
    expect(bookFromWorkDoc(doc({ cover_i: 0 }), defaults).coverId).toBeNull();
  });

  it('a malformed work key gives no work id but keeps the olid like Dart', () => {
    const r = bookFromWorkDoc(doc({ key: '/works/../../x' }), defaults);
    expect(r.work).toBeNull();
    expect(r.book.olid).toBe('../../x');
  });
});

describe('bookFromEdition (paths B and C)', () => {
  const fox = openLibraryEditionResultFromJson(fixture('edition-fantastic-mr-fox'));

  it('maps a recorded edition: ISBN-13 first, publisher, edition year, first usable cover', () => {
    const { book, coverId, work } = bookFromEdition(fox, defaults, { author: 'Roald Dahl' });
    expect(book.title).toBe('Fantastic Mr. Fox');
    expect(book.author).toBe('Roald Dahl');
    expect(book.pages).toBe(96);
    expect(book.isbn).toBe('9780140328721');
    expect(book.olid).toBe('OL7353617M');
    expect(book.publisher).toBe('Puffin');
    expect(book.publicationYear).toBe(1988);
    expect(book.bookFormat).toBe(BookFormat.ebook);
    expect(coverId).toBe(15152634);
    expect(work).toBe('OL45804W');
  });

  it('physical_format wins over the default format', () => {
    const hardcover = openLibraryEditionResultFromJson(fixture('edition-hardcover'));
    expect(bookFromEdition(hardcover, defaults, { author: '' }).book.bookFormat).toBe(
      BookFormat.hardcover,
    );
    expect(bookFromEdition(hardcover, defaults, { author: '' }).book.subtitle).toBe('Hermanovce');
  });

  it('falls back to the ISBN-10, then the looked-up ISBN', () => {
    expect(
      bookFromEdition(edition({ title: 'T', isbn_10: ['0140328726'] }), defaults, { author: '' })
        .book.isbn,
    ).toBe('0140328726');
    expect(
      bookFromEdition(edition({ title: 'T', isbn_13: [], isbn_10: [] }), defaults, {
        author: '',
        fallbackIsbn: '9780547928227',
      }).book.isbn,
    ).toBe('9780547928227');
    expect(bookFromEdition(edition({ title: 'T' }), defaults, { author: '' }).book.isbn).toBeNull();
  });

  it('an edition without a title uses the fallback title, else an empty string', () => {
    expect(
      bookFromEdition(edition({}), defaults, { author: '', fallbackTitle: 'Doc title' }).book.title,
    ).toBe('Doc title');
    expect(bookFromEdition(edition({}), defaults, { author: '' }).book.title).toBe('');
    expect(
      bookFromEdition(edition({ title: '  ' }), defaults, { author: '', fallbackTitle: 'X' }).book
        .title,
    ).toBe('X');
    expect(
      bookFromEdition(edition({ title: 'Own' }), defaults, { author: '', fallbackTitle: 'X' }).book
        .title,
    ).toBe('Own');
  });

  it('year: the edition’s publish_date wins, else the fallback (work year), else null', () => {
    const base = edition({ title: 'T' });
    expect(
      bookFromEdition(base, defaults, { author: '', fallbackYear: 1937 }).book.publicationYear,
    ).toBe(1937);
    expect(bookFromEdition(base, defaults, { author: '' }).book.publicationYear).toBeNull();
    const dated = edition({ title: 'T', publish_date: 'May 2008' });
    expect(
      bookFromEdition(dated, defaults, { author: '', fallbackYear: 1937 }).book.publicationYear,
    ).toBe(2008);
    const junk = edition({ title: 'T', publish_date: 'sometime' });
    expect(
      bookFromEdition(junk, defaults, { author: '', fallbackYear: 1937 }).book.publicationYear,
    ).toBe(1937);
  });

  it('covers with -1 and null entries: the first positive id, or none', () => {
    expect(
      bookFromEdition(edition({ covers: [-1, null, 77, 5] }), defaults, { author: '' }).coverId,
    ).toBe(77);
    expect(bookFromEdition(edition({ covers: [-1] }), defaults, { author: '' }).coverId).toBeNull();
    expect(
      bookFromEdition(edition({ covers: [null] }), defaults, { author: '' }).coverId,
    ).toBeNull();
    expect(bookFromEdition(edition({ covers: [0] }), defaults, { author: '' }).coverId).toBeNull();
    expect(bookFromEdition(edition({ covers: [] }), defaults, { author: '' }).coverId).toBeNull();
    expect(bookFromEdition(edition({}), defaults, { author: '' }).coverId).toBeNull();
    expect(firstUsableCoverId(undefined)).toBeNull();
    expect(firstUsableCoverId([Number.MAX_SAFE_INTEGER + 2])).toBeNull();
  });

  it('missing works gives no work id; a hostile work key is dropped', () => {
    expect(bookFromEdition(edition({}), defaults, { author: '' }).work).toBeNull();
    expect(
      bookFromEdition(edition({ works: [{ key: '/works/OL1W?x' }] }), defaults, { author: '' })
        .work,
    ).toBeNull();
    expect(bookFromEdition(edition({ works: [] }), defaults, { author: '' }).work).toBeNull();
  });
});

describe('yearFromDateText', () => {
  it('finds the first stand-alone four-digit run', () => {
    const cases: [string | null | undefined, number | null][] = [
      ['2008', 2008],
      ['May 2008', 2008],
      ['May 5, 2008', 2008],
      ['5 May 2008', 2008],
      ['2008-05-05', 2008],
      ['1967-08', 1967],
      ['October 1, 1988', 1988],
      ['c1999', 1999],
      ['[1999]', 1999],
      ['1999?', 1999],
      ['1999-2005', 1999],
      ['Spring 99', null],
      ['12/05/08', null],
      ['20080505', null],
      ['12345', null],
      ['0000', null],
      ['', null],
      [null, null],
      [undefined, null],
    ];
    for (const [text, year] of cases) expect(yearFromDateText(text), String(text)).toBe(year);
  });
});

describe('the work and the genres of an edition', () => {
  it('without a work of its own it is of the one whose editions were listed', () => {
    const options = { author: '', fallbackWork: 'OL9W', genres: ['leisure'] as const };
    const of = (json: object) => bookFromEdition(OLEditionResult.fromJSON(json), defaults, options);
    expect(of({ title: 'T' })).toMatchObject({ work: 'OL9W', genres: ['leisure'] });
    expect(of({ works: [{ key: '/works/OL1W' }] }).work).toBe('OL1W');
  });
});

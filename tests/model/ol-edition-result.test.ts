import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BookFormat } from '../../src/core/constants/enums/enums';
import {
  OLEditionAuthor,
  OLEditionResult,
  openLibraryEditionResultFromJson,
} from '../../src/model/ol-edition-result';

function fixture(name: string): string {
  return readFileSync(new URL(`../fixtures/openlibrary/${name}.json`, import.meta.url), 'utf8');
}

describe('OLEditionResult recorded fixtures', () => {
  it('parses an edition with authors, identifiers and a -1 cover', () => {
    const e = openLibraryEditionResultFromJson(fixture('edition-fantastic-mr-fox'));
    expect(e.key).toBe('/books/OL7353617M');
    expect(e.title).toBe('Fantastic Mr. Fox');
    expect(e.subtitle).toBeNull();
    expect(e.publishers).toEqual(['Puffin']);
    expect(e.publishDate).toBe('October 1, 1988');
    expect(e.numberOfPages).toBe(96);
    expect(e.isbn10).toEqual(['0140328726']);
    expect(e.isbn13).toEqual(['9780140328721']);
    expect(e.covers).toEqual([15152634, 8739161, -1]);
    expect(e.ocaid).toBe('fantasticmrfoxpu00roal');
    expect(e.contributions).toEqual(['Tony Ross (Illustrator)']);
    expect(e.authors).toHaveLength(1);
    expect(e.authors?.[0]).toBeInstanceOf(OLEditionAuthor);
    expect(e.authors?.[0]?.key).toBe('/authors/OL34184A');
    expect(e.authors?.[0]?.name).toBeNull();
    expect(e.languages?.map((l) => l.key)).toEqual(['/languages/eng']);
    expect(e.works?.map((w) => w.key)).toEqual(['/works/OL45804W']);
    expect(e.type?.key).toBe('/type/edition');
    expect(e.classifications).not.toBeNull();
    expect(e.identifiers?.goodreads).toEqual(['1507552']);
    expect(e.identifiers?.librarything).toEqual(['6446']);
    expect(e.sourceRecords).toHaveLength(7);
    expect(e.localId).toHaveLength(20);
    expect(e.latestRevision).toBe(28);
    expect(e.revision).toBe(28);
    expect(e.created).toMatchObject({
      type: '/type/datetime',
      value: '2008-04-29T13:35:46.876380',
    });
    expect(e.lastModified?.type).toBe('/type/datetime');
    expect(e.physicalFormat).toBeNull();
  });

  it('parses the ISBN lookup (redirect target) with an empty classifications object', () => {
    const e = openLibraryEditionResultFromJson(fixture('isbn-9780547928227'));
    expect(e.key).toBe('/books/OL33891995M');
    expect(e.title).toBe('The Hobbit');
    expect(e.isbn13).toEqual(['9780547928227']);
    expect(e.isbn10).toEqual(['054792822X']);
    expect(e.numberOfPages).toBe(300);
    expect(e.authors).toBeNull();
    expect(e.classifications).not.toBeNull();
    // "Paperback" is not mapped by Dart: only Hardcover and Mass Market Paperback are.
    expect(e.physicalFormat).toBeNull();
    expect(e.identifiers?.goodreads).toEqual(['44293307']);
    expect(e.identifiers?.librarything).toBeNull();
  });

  it('maps Hardcover to BookFormat.hardcover', () => {
    const e = openLibraryEditionResultFromJson(fixture('edition-hardcover'));
    expect(e.physicalFormat).toBe(BookFormat.hardcover);
    expect(e.subtitle).toBe('Hermanovce');
    expect(e.contributions).toHaveLength(2);
  });

  it('physical_format is matched case-sensitively', () => {
    const e = openLibraryEditionResultFromJson(fixture('edition-hobbit-mass-market'));
    expect(e.title).toBe('The Hobbit');
    expect(e.subtitle).toBe('or, There and back again');
    expect(e.physicalFormat).toBeNull();
  });
});

describe('OLEditionResult physical_format', () => {
  it.each([
    ['Hardcover', BookFormat.hardcover],
    ['Mass Market Paperback', BookFormat.paperback],
    ['Paperback', null],
    ['hardcover', null],
    ['Ebook', null],
    ['', null],
    [5, null],
    [{ a: 1 }, null],
    [null, null],
  ])('%j -> %j (never throws)', (input, expected) => {
    expect(OLEditionResult.fromJSON({ physical_format: input }).physicalFormat).toBe(expected);
  });
});

describe('OLEditionResult malformed input', () => {
  it('an empty object parses with everything null', () => {
    const e = OLEditionResult.fromJSON({});
    const { subjects, ...fields } = e;
    expect(subjects).toEqual([]);
    for (const [k, v] of Object.entries(fields)) expect([k, v]).toEqual([k, null]);
  });

  it('rejects non-object roots and invalid JSON text', () => {
    expect(() => OLEditionResult.fromJSON(null)).toThrow();
    expect(() => OLEditionResult.fromJSON([])).toThrow();
    expect(() => OLEditionResult.fromJSON('x')).toThrow();
    expect(() => openLibraryEditionResultFromJson('')).toThrow(SyntaxError);
  });

  it('wrong scalar types throw', () => {
    expect(() => OLEditionResult.fromJSON({ title: 5 })).toThrow(/title/);
    expect(() => OLEditionResult.fromJSON({ number_of_pages: '300' })).toThrow(/number_of_pages/);
    expect(() => OLEditionResult.fromJSON({ number_of_pages: 300.5 })).toThrow(/number_of_pages/);
    expect(() => OLEditionResult.fromJSON({ publish_date: 1988 })).toThrow(/publish_date/);
    expect(() => OLEditionResult.fromJSON({ revision: '1' })).toThrow(/revision/);
    expect(() => OLEditionResult.fromJSON({ latest_revision: [] })).toThrow(/latest_revision/);
  });

  it('string lists throw on non-lists and non-string elements', () => {
    expect(() => OLEditionResult.fromJSON({ publishers: 'Puffin' })).toThrow(/publishers/);
    expect(() => OLEditionResult.fromJSON({ isbn_10: [1] })).toThrow(/isbn_10/);
    expect(() => OLEditionResult.fromJSON({ isbn_13: ['a', null] })).toThrow(/isbn_13/);
    expect(() => OLEditionResult.fromJSON({ local_id: {} })).toThrow(/local_id/);
  });

  it('covers is List<int?>: nulls and -1 are fine, strings and floats are not', () => {
    expect(OLEditionResult.fromJSON({ covers: [null, -1, 7] }).covers).toEqual([null, -1, 7]);
    expect(OLEditionResult.fromJSON({ covers: [] }).covers).toEqual([]);
    expect(() => OLEditionResult.fromJSON({ covers: ['7'] })).toThrow(/covers/);
    expect(() => OLEditionResult.fromJSON({ covers: [1.5] })).toThrow(/covers/);
    expect(() => OLEditionResult.fromJSON({ covers: 7 })).toThrow(/covers/);
  });

  it('nested object lists require objects', () => {
    expect(OLEditionResult.fromJSON({ authors: [] }).authors).toEqual([]);
    expect(() => OLEditionResult.fromJSON({ authors: ['/authors/OL1A'] })).toThrow(/authors/);
    expect(() => OLEditionResult.fromJSON({ authors: [null] })).toThrow(/authors/);
    expect(() => OLEditionResult.fromJSON({ languages: [[]] })).toThrow(/languages/);
    expect(() => OLEditionResult.fromJSON({ works: {} })).toThrow(/works/);
    expect(() => OLEditionResult.fromJSON({ works: [{ key: 5 }] })).toThrow(/key/);
  });

  it('author name is never read (Dart parity)', () => {
    const a = OLEditionResult.fromJSON({ authors: [{ key: '/authors/OL1A', name: 'X' }] })
      .authors?.[0];
    expect(a?.key).toBe('/authors/OL1A');
    expect(a?.name).toBeNull();
  });

  it('single nested objects must be objects', () => {
    expect(() => OLEditionResult.fromJSON({ type: '/type/edition' })).toThrow(/type/);
    expect(() => OLEditionResult.fromJSON({ classifications: [] })).toThrow(/classifications/);
    expect(() => OLEditionResult.fromJSON({ identifiers: 'x' })).toThrow(/identifiers/);
    expect(() => OLEditionResult.fromJSON({ created: '2020' })).toThrow(/created/);
    expect(() => OLEditionResult.fromJSON({ last_modified: 5 })).toThrow(/last_modified/);
    expect(() => OLEditionResult.fromJSON({ created: { value: 5 } })).toThrow(/value/);
    expect(() => OLEditionResult.fromJSON({ identifiers: { goodreads: [1] } })).toThrow(
      /goodreads/,
    );
  });

  it('partial nested objects default to null', () => {
    const e = OLEditionResult.fromJSON({
      created: {},
      identifiers: {},
      type: {},
      classifications: {},
    });
    expect(e.created).toMatchObject({ type: null, value: null });
    expect(e.identifiers).toMatchObject({ goodreads: null, librarything: null });
    expect(e.type?.key).toBeNull();
  });
});

describe('OLEditionResult subjects (a Bookshelf addition)', () => {
  it('leaves out damaged entries and does without', () => {
    expect(OLEditionResult.fromJSON({ subjects: ['Cooking', 3, null] }).subjects).toEqual([
      'Cooking',
    ]);
    expect(OLEditionResult.fromJSON({ subjects: 'Cooking' }).subjects).toEqual([]);
    expect(OLEditionResult.fromJSON({}).subjects).toEqual([]);
  });
});

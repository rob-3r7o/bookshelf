import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  EbookAccess,
  OLSearchResult,
  OLSearchResultDoc,
  OLSearchDocType,
  openLibrarySearchResultFromJson,
} from '../../src/model/ol-search-result';

function fixture(name: string): string {
  return readFileSync(new URL(`../fixtures/openlibrary/${name}.json`, import.meta.url), 'utf8');
}

describe('OLSearchResult recorded fixtures', () => {
  it('parses search by q', () => {
    const r = openLibrarySearchResultFromJson(fixture('search-q'));
    expect(r.numFound).toBe(469);
    expect(r.start).toBe(0);
    expect(r.numFoundExact).toBe(true);
    expect(r.openLibrarySearchResultNumFound).toBe(469);
    expect(r.q).toBe('the hobbit');
    expect(r.offset).toBe(0);
    expect(r.docs).toHaveLength(10);
    const d = r.docs[0]!;
    expect(d.key).toBe('/works/OL27482W');
    expect(d.title).toBe('The Hobbit');
    expect(d.authorName).toEqual(['J.R.R. Tolkien']);
    expect(d.authorKey).toEqual(['OL26320A']);
    expect(d.coverI).toBe(14627509);
    expect(d.coverEditionKey).toBe('OL51711263M');
    expect(d.firstPublishYear).toBe(1937);
    expect(d.medianPages).toBe(310);
    expect(d.editionKey?.[0]).toBe('OL63861672M');
    expect(d.isbn?.every((i) => typeof i === 'string')).toBe(true);
    // Fields not requested through `fields=` stay null.
    expect(d.editionCount).toBeNull();
    expect(d.type).toBeNull();
    expect(d.version).toBeNull();
  });

  it.each(['search-title', 'search-author', 'search-isbn'])('parses %s', (name) => {
    const r = openLibrarySearchResultFromJson(fixture(name));
    expect(r.docs.length).toBeGreaterThan(0);
    expect(r.numFoundExact).toBe(true);
    for (const d of r.docs) {
      expect(typeof d.key).toBe('string');
      expect(typeof d.title).toBe('string');
      expect(d).toBeInstanceOf(OLSearchResultDoc);
    }
  });

  it('search by title / author / isbn have the expected first docs', () => {
    const title = OLSearchResult.fromJSON(JSON.parse(fixture('search-title')));
    expect(title.numFound).toBe(21400);
    expect(title.docs[0]?.title).toBe('Dune');
    expect(title.docs[0]?.authorName).toEqual(['Frank Herbert']);

    const author = OLSearchResult.fromJSON(JSON.parse(fixture('search-author')));
    expect(author.docs[0]?.authorName).toEqual(['Ursula K. Le Guin']);

    const isbn = OLSearchResult.fromJSON(JSON.parse(fixture('search-isbn')));
    expect(isbn.numFound).toBe(1);
    expect(isbn.docs).toHaveLength(1);
    expect(isbn.docs[0]?.isbn).toContain('9780547928227');
  });
});

describe('OLSearchResult malformed input', () => {
  it('requires docs (Dart: json["docs"].map throws)', () => {
    expect(() => OLSearchResult.fromJSON({})).toThrow(/docs/);
    expect(() => OLSearchResult.fromJSON({ docs: null })).toThrow(/docs/);
    expect(() => OLSearchResult.fromJSON({ docs: {} })).toThrow(/docs/);
    expect(() => OLSearchResult.fromJSON({ docs: 'x' })).toThrow(/docs/);
  });

  it('accepts an empty docs list and defaults everything else to null', () => {
    const r = OLSearchResult.fromJSON({ docs: [] });
    expect(r.docs).toEqual([]);
    expect(r.numFound).toBeNull();
    expect(r.start).toBeNull();
    expect(r.numFoundExact).toBeNull();
    expect(r.openLibrarySearchResultNumFound).toBeNull();
    expect(r.q).toBeNull();
    expect(r.offset).toBeNull();
  });

  it('keeps offset as decoded (dynamic in Dart)', () => {
    expect(OLSearchResult.fromJSON({ docs: [], offset: 20 }).offset).toBe(20);
    expect(OLSearchResult.fromJSON({ docs: [], offset: 'x' }).offset).toBe('x');
  });

  it('throws on wrong top-level field types', () => {
    expect(() => OLSearchResult.fromJSON({ docs: [], numFound: '5' })).toThrow(/numFound/);
    expect(() => OLSearchResult.fromJSON({ docs: [], numFound: 1.5 })).toThrow(/numFound/);
    expect(() => OLSearchResult.fromJSON({ docs: [], start: true })).toThrow(/start/);
    expect(() => OLSearchResult.fromJSON({ docs: [], numFoundExact: 1 })).toThrow(/numFoundExact/);
    expect(() => OLSearchResult.fromJSON({ docs: [], num_found: 'a' })).toThrow(/num_found/);
    expect(() => OLSearchResult.fromJSON({ docs: [], q: 5 })).toThrow(/"q"/);
  });

  it('rejects non-object roots and invalid JSON text', () => {
    expect(() => OLSearchResult.fromJSON(null)).toThrow();
    expect(() => OLSearchResult.fromJSON([])).toThrow();
    expect(() => OLSearchResult.fromJSON('docs')).toThrow();
    expect(() => openLibrarySearchResultFromJson('<html>')).toThrow(SyntaxError);
  });

  it('rejects non-object doc entries', () => {
    for (const bad of [null, 'x', 3, [], [{}]]) {
      expect(() => OLSearchResult.fromJSON({ docs: [bad] })).toThrow(/docs/);
    }
  });
});

describe('OLSearchResultDoc', () => {
  it('an empty doc has every field null', () => {
    const d = OLSearchResultDoc.fromJSON({});
    for (const [k, v] of Object.entries(d)) expect([k, v]).toEqual([k, null]);
    expect(Object.keys(d)).toHaveLength(77);
  });

  it('maps JSON keys that differ from the Dart field names', () => {
    const d = OLSearchResultDoc.fromJSON({
      title_suggest: 'ts',
      edition_count: 3,
      number_of_pages_median: 200,
      last_modified_i: 5,
      ebook_count_i: 1,
      public_scan_b: false,
      has_fulltext: true,
      id_depósito_legal: ['a'],
      id_bodleian__oxford_university: ['b'],
      id_amazon_co_uk_asin: ['c'],
      id_canadian_national_library_archive: ['d'],
      _version_: 1234,
      publish_year: [1999, 2001],
      subtitle: 'sub',
    });
    expect(d.titleSuggest).toBe('ts');
    expect(d.editionCount).toBe(3);
    expect(d.medianPages).toBe(200);
    expect(d.lastModifiedI).toBe(5);
    expect(d.ebookCountI).toBe(1);
    expect(d.publicScanB).toBe(false);
    expect(d.hasFulltext).toBe(true);
    expect(d.idDepsitoLegal).toEqual(['a']);
    expect(d.idBodleianOxfordUniversity).toEqual(['b']);
    expect(d.idAmazonCoUkAsin).toEqual(['c']);
    expect(d.idCanadianNationalLibraryArchive).toEqual(['d']);
    expect(d.version).toBe(1234);
    expect(d.publishYear).toEqual([1999, 2001]);
    expect(d.subtitle).toBe('sub');
  });

  it('maps the type and ebook_access enums; unknown values give null (EnumValues map)', () => {
    expect(OLSearchResultDoc.fromJSON({ type: 'work' }).type).toBe(OLSearchDocType.work);
    expect(OLSearchResultDoc.fromJSON({ type: 'edition' }).type).toBeNull();
    expect(OLSearchResultDoc.fromJSON({ type: 5 }).type).toBeNull();
    expect(OLSearchResultDoc.fromJSON({ type: { a: 1 } }).type).toBeNull();
    expect(OLSearchResultDoc.fromJSON({ type: 'toString' }).type).toBeNull();
    expect(OLSearchResultDoc.fromJSON({ ebook_access: 'no_ebook' }).ebookAccess).toBe(
      EbookAccess.noEbook,
    );
    expect(OLSearchResultDoc.fromJSON({ ebook_access: 'public' }).ebookAccess).toBe('public');
    expect(OLSearchResultDoc.fromJSON({ ebook_access: 'borrowable' }).ebookAccess).toBe(
      'borrowable',
    );
    expect(OLSearchResultDoc.fromJSON({ ebook_access: 'printdisabled' }).ebookAccess).toBe(
      'printdisabled',
    );
    expect(OLSearchResultDoc.fromJSON({ ebook_access: 'nope' }).ebookAccess).toBeNull();
    expect(OLSearchResultDoc.fromJSON({ ebook_access: null }).ebookAccess).toBeNull();
  });

  it('_version_ accepts any number (toDouble) and throws on other types', () => {
    expect(OLSearchResultDoc.fromJSON({ _version_: 1.5 }).version).toBe(1.5);
    expect(OLSearchResultDoc.fromJSON({ _version_: 1.7e18 }).version).toBe(1.7e18);
    expect(() => OLSearchResultDoc.fromJSON({ _version_: '12' })).toThrow(/_version_/);
    expect(() => OLSearchResultDoc.fromJSON({ _version_: true })).toThrow(/_version_/);
  });

  it('wrong scalar types throw', () => {
    expect(() => OLSearchResultDoc.fromJSON({ key: 5 })).toThrow(/"key"/);
    expect(() => OLSearchResultDoc.fromJSON({ title: ['x'] })).toThrow(/title/);
    expect(() => OLSearchResultDoc.fromJSON({ cover_i: '123' })).toThrow(/cover_i/);
    expect(() => OLSearchResultDoc.fromJSON({ first_publish_year: 1937.5 })).toThrow(
      /first_publish_year/,
    );
    expect(() => OLSearchResultDoc.fromJSON({ has_fulltext: 'true' })).toThrow(/has_fulltext/);
    expect(() => OLSearchResultDoc.fromJSON({ cover_edition_key: {} })).toThrow(
      /cover_edition_key/,
    );
  });

  it('list fields: null/missing ok, non-lists and wrong or null elements throw', () => {
    expect(OLSearchResultDoc.fromJSON({ isbn: null }).isbn).toBeNull();
    expect(OLSearchResultDoc.fromJSON({ isbn: [] }).isbn).toEqual([]);
    expect(() => OLSearchResultDoc.fromJSON({ isbn: '978' })).toThrow(/isbn/);
    expect(() => OLSearchResultDoc.fromJSON({ isbn: {} })).toThrow(/isbn/);
    expect(() => OLSearchResultDoc.fromJSON({ isbn: [978] })).toThrow(/isbn/);
    expect(() => OLSearchResultDoc.fromJSON({ author_name: ['a', null] })).toThrow(/author_name/);
    expect(() => OLSearchResultDoc.fromJSON({ publish_year: ['1999'] })).toThrow(/publish_year/);
    expect(() => OLSearchResultDoc.fromJSON({ publish_year: [1999, null] })).toThrow(
      /publish_year/,
    );
  });

  it('copies lists instead of aliasing the input', () => {
    const input = ['a'];
    const d = OLSearchResultDoc.fromJSON({ author_name: input });
    input.push('b');
    expect(d.authorName).toEqual(['a']);
  });
});

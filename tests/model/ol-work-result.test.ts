import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { OLWorkResult, openLibraryWorkResultFromJson } from '../../src/model/ol-work-result';

function fixture(name: string): string {
  return readFileSync(new URL(`../fixtures/openlibrary/${name}.json`, import.meta.url), 'utf8');
}

describe('OLWorkResult recorded fixtures', () => {
  it('parses a {type, value} description and author keys', () => {
    const w = openLibraryWorkResultFromJson(fixture('work-hobbit'));
    expect(w.description?.startsWith('The Hobbit is a tale of high adventure')).toBe(true);
    expect(w.description).toContain('\r\n\r\n');
    expect(w.authorKeys).toEqual(['/authors/OL26320A']);
  });

  it('parses a plain string description', () => {
    const w = openLibraryWorkResultFromJson(fixture('work-fantastic-mr-fox'));
    expect(w.description?.startsWith('The main character of Fantastic Mr. Fox')).toBe(true);
    expect(w.authorKeys).toEqual(['/authors/OL34184A']);
  });
});

describe('OLWorkResult title and first_publish_date (Bookshelf additions)', () => {
  it('reads them from the recorded fixtures', () => {
    const hobbit = openLibraryWorkResultFromJson(fixture('work-hobbit'));
    expect(hobbit.title).toBe('The Hobbit');
    expect(hobbit.firstPublishDate).toBe('January 1938');
    const fox = openLibraryWorkResultFromJson(fixture('work-fantastic-mr-fox'));
    expect(fox.title).toBe('Fantastic Mr Fox');
  });

  it('missing or null gives null; wrong types throw', () => {
    const w = OLWorkResult.fromJSON({});
    expect(w.title).toBeNull();
    expect(w.firstPublishDate).toBeNull();
    expect(OLWorkResult.fromJSON({ title: null, first_publish_date: null }).title).toBeNull();
    expect(() => OLWorkResult.fromJSON({ title: 5 })).toThrow(/title/);
    expect(() => OLWorkResult.fromJSON({ first_publish_date: {} })).toThrow(/first_publish_date/);
  });
});

describe('OLWorkResult description', () => {
  it('string, {type, value}, missing and null', () => {
    expect(OLWorkResult.fromJSON({ description: 'plain' }).description).toBe('plain');
    expect(
      OLWorkResult.fromJSON({ description: { type: '/type/text', value: 'obj' } }).description,
    ).toBe('obj');
    expect(OLWorkResult.fromJSON({ description: { value: 'no type' } }).description).toBe(
      'no type',
    );
    expect(OLWorkResult.fromJSON({ description: '' }).description).toBe('');
    expect(OLWorkResult.fromJSON({}).description).toBeNull();
    expect(OLWorkResult.fromJSON({ description: null }).description).toBeNull();
  });

  it('an object whose value is null or missing throws (Dart falls back to the Map, a type error)', () => {
    expect(() => OLWorkResult.fromJSON({ description: { type: '/type/text' } })).toThrow(
      /description/,
    );
    expect(() => OLWorkResult.fromJSON({ description: { value: null } })).toThrow(/description/);
    expect(() => OLWorkResult.fromJSON({ description: {} })).toThrow(/description/);
  });

  it('other types throw', () => {
    expect(() => OLWorkResult.fromJSON({ description: 5 })).toThrow(/description/);
    expect(() => OLWorkResult.fromJSON({ description: ['a'] })).toThrow(/description/);
    expect(() => OLWorkResult.fromJSON({ description: { value: 5 } })).toThrow(/description/);
    expect(() => OLWorkResult.fromJSON({ description: { value: { value: 'x' } } })).toThrow(
      /description/,
    );
  });
});

describe('OLWorkResult authors', () => {
  it('missing or null gives null; empty list gives []', () => {
    expect(OLWorkResult.fromJSON({}).authorKeys).toBeNull();
    expect(OLWorkResult.fromJSON({ authors: null }).authorKeys).toBeNull();
    expect(OLWorkResult.fromJSON({ authors: [] }).authorKeys).toEqual([]);
  });

  it('skips entries whose author is not an object or has no key', () => {
    const w = OLWorkResult.fromJSON({
      authors: [
        { author: { key: '/authors/OL1A' }, type: { key: '/type/author_role' } },
        { author: '/authors/OL2A' },
        { author: null },
        {},
        { author: {} },
        { author: { key: null } },
        { author: { key: '/authors/OL3A' } },
      ],
    });
    expect(w.authorKeys).toEqual(['/authors/OL1A', '/authors/OL3A']);
  });

  it('throws on wrong shapes', () => {
    expect(() => OLWorkResult.fromJSON({ authors: {} })).toThrow(/authors/);
    expect(() => OLWorkResult.fromJSON({ authors: 'x' })).toThrow(/authors/);
    expect(() => OLWorkResult.fromJSON({ authors: [null] })).toThrow(/authors/);
    expect(() => OLWorkResult.fromJSON({ authors: ['/authors/OL1A'] })).toThrow(/authors/);
    expect(() => OLWorkResult.fromJSON({ authors: [[]] })).toThrow(/authors/);
    expect(() => OLWorkResult.fromJSON({ authors: [{ author: { key: 5 } }] })).toThrow(/key/);
  });

  it('rejects non-object roots and invalid JSON text', () => {
    expect(() => OLWorkResult.fromJSON(null)).toThrow();
    expect(() => OLWorkResult.fromJSON([])).toThrow();
    expect(() => openLibraryWorkResultFromJson('nope')).toThrow(SyntaxError);
  });
});

describe('OLWorkResult subjects', () => {
  it('are read, and what is damaged among them never costs the description', () => {
    expect(openLibraryWorkResultFromJson(fixture('work-hobbit')).subjects).toContain('Fantasy');
    const of = (subjects: unknown) => OLWorkResult.fromJSON({ description: 'Text', subjects });
    expect(of(['Magic', 5, null, { key: '/subjects/x' }, 'Dragons'])).toMatchObject({
      description: 'Text',
      subjects: ['Magic', 'Dragons'],
    });
    for (const none of [undefined, null, 'Magic', 7, { 0: 'Magic' }])
      expect(of(none)).toMatchObject({ description: 'Text', subjects: [] });
  });
});

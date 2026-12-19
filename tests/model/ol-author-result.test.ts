import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { OLAuthorResult, openLibraryAuthorResultFromJson } from '../../src/model/ol-author-result';

function fixture(name: string): string {
  return readFileSync(new URL(`../fixtures/openlibrary/${name}.json`, import.meta.url), 'utf8');
}

describe('OLAuthorResult', () => {
  it('parses recorded authors (name and key only; bio is not read)', () => {
    const t = openLibraryAuthorResultFromJson(fixture('author-tolkien'));
    expect(t.name).toBe('J.R.R. Tolkien');
    expect(t.key).toBe('/authors/OL26320A');
    expect(Object.keys(t).sort()).toEqual(['key', 'name']);

    const m = openLibraryAuthorResultFromJson(fixture('author-twain'));
    expect(m.name).toBe('Mark Twain');
    expect(m.key).toBe('/authors/OL18319A');
    expect(Object.keys(m).sort()).toEqual(['key', 'name']);
  });

  it('missing fields are null', () => {
    const a = OLAuthorResult.fromJSON({});
    expect(a.name).toBeNull();
    expect(a.key).toBeNull();
    expect(OLAuthorResult.fromJSON({ name: null, key: null })).toMatchObject({
      name: null,
      key: null,
    });
  });

  it('a string or {type, value} bio is ignored without error', () => {
    expect(OLAuthorResult.fromJSON({ name: 'A', bio: 'text' }).name).toBe('A');
    expect(
      OLAuthorResult.fromJSON({ name: 'A', bio: { type: '/type/text', value: 'x' } }).name,
    ).toBe('A');
    expect(OLAuthorResult.fromJSON({ name: 'A', bio: 5 }).name).toBe('A');
  });

  it('wrong types throw', () => {
    expect(() => OLAuthorResult.fromJSON({ name: 5 })).toThrow(/name/);
    expect(() => OLAuthorResult.fromJSON({ name: ['a'] })).toThrow(/name/);
    expect(() => OLAuthorResult.fromJSON({ key: {} })).toThrow(/key/);
    expect(() => OLAuthorResult.fromJSON({ key: false })).toThrow(/key/);
  });

  it('rejects non-object roots and invalid JSON text', () => {
    expect(() => OLAuthorResult.fromJSON(null)).toThrow();
    expect(() => OLAuthorResult.fromJSON([])).toThrow();
    expect(() => OLAuthorResult.fromJSON('x')).toThrow();
    expect(() => openLibraryAuthorResultFromJson('{')).toThrow(SyntaxError);
  });
});

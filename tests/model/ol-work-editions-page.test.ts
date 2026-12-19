import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { openLibraryWorkEditionsPageFromJson } from '../../src/model/ol-work-editions-page';

const text = readFileSync(
  new URL('../fixtures/openlibrary/work-editions-synthetic.json', import.meta.url),
  'utf8',
);

describe('OLWorkEditionsPage', () => {
  it('maps entries to editions, skipping unreadable ones', () => {
    const page = openLibraryWorkEditionsPageFromJson(text);
    expect(page.size).toBe(12);
    expect(page.received).toBe(5);
    expect(page.skipped).toBe(2);
    expect(page.editions.map((e) => e.key)).toEqual([
      '/books/OL9000001M',
      '/books/OL9000002M',
      '/books/OL9000003M',
    ]);
    expect(page.editions[0]?.covers).toEqual([9000001, -1]);
    expect(page.editions[1]?.physicalFormat).toBe(1);
    expect(page.editions[2]?.title).toBeNull();
  });

  it('size is optional, entries are required', () => {
    expect(openLibraryWorkEditionsPageFromJson('{"entries":[]}').size).toBeNull();
    expect(() => openLibraryWorkEditionsPageFromJson('{"size":1}')).toThrow(/entries/);
    expect(() => openLibraryWorkEditionsPageFromJson('{"entries":{}}')).toThrow(/entries/);
    expect(() => openLibraryWorkEditionsPageFromJson('[]')).toThrow();
    expect(() => openLibraryWorkEditionsPageFromJson('<html>')).toThrow(SyntaxError);
    expect(() => openLibraryWorkEditionsPageFromJson('{"entries":[],"size":"x"}')).toThrow(/size/);
  });
});

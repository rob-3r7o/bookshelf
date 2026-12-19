import { describe, expect, it } from 'vitest';
import {
  authorIdFromKey,
  editionIdFromKey,
  isPlausibleIsbn,
  normalizeIsbn,
  workIdFromKey,
} from '../../src/resources/open-library-ids';

describe('ids', () => {
  it('accept ids and keys, reject everything else', () => {
    expect(workIdFromKey('/works/OL27482W')).toBe('OL27482W');
    expect(workIdFromKey('OL27482W')).toBe('OL27482W');
    expect(authorIdFromKey('/authors/OL26320A')).toBe('OL26320A');
    expect(editionIdFromKey('/books/OL7353617M')).toBe('OL7353617M');
    for (const bad of [
      '',
      'OL0W',
      'OL27482M',
      '/authors/OL1W',
      '../etc',
      '@evil.example/x',
      'OL1W?x=1',
      'OL1W/editions',
      '/works//OL1W',
      `OL${'9'.repeat(20)}W`,
      null,
      undefined,
      5,
    ]) {
      expect(workIdFromKey(bad)).toBeNull();
    }
    expect(authorIdFromKey('OL1W')).toBeNull();
    expect(editionIdFromKey('OL1W')).toBeNull();
  });
});

describe('ISBN normalisation', () => {
  it('strips hyphens, dashes and whitespace and upper-cases the check digit', () => {
    expect(normalizeIsbn(' 978-0-547-92822-7 ')).toBe('9780547928227');
    expect(normalizeIsbn('0 547 92822 x')).toBe('054792822X');
    expect(normalizeIsbn('978\u20110547928227')).toBe('9780547928227');
    expect(normalizeIsbn('978\u00a00547928227\n')).toBe('9780547928227');
  });

  it('plausible = 13 digits or 9 digits plus a digit or X', () => {
    expect(isPlausibleIsbn('9780547928227')).toBe(true);
    expect(isPlausibleIsbn('054792822X')).toBe(true);
    expect(isPlausibleIsbn('0547928221')).toBe(true);
    for (const bad of [
      '',
      '123',
      '97805479282',
      '05479282XX',
      '../x',
      '978054792822X',
      'X547928221',
    ]) {
      expect(isPlausibleIsbn(bad)).toBe(false);
    }
  });
});

import { describe, expect, it } from 'vitest';
import {
  getTitleSortKey,
  normalizeForSearch,
  removeDiacritics,
} from '../../src/core/helpers/helpers';

describe('removeDiacritics (Dart diacritic 0.1.6)', () => {
  it('maps accented Latin letters, including ones NFD cannot decompose', () => {
    expect(removeDiacritics('Gabriel García Márquez')).toBe('Gabriel Garcia Marquez');
    expect(removeDiacritics('Øyvind Łukasz')).toBe('Oyvind Lukasz');
    // ß is in both the 's' list and the later _register('ss', '\xDF'); Dart's replaceCodeUnits
    // looks in the single-unit table first (replacement_map.dart:37-49), so ß becomes 's'.
    expect(removeDiacritics('Ærø straße')).toBe('AEro strase');
  });

  it('leaves plain ASCII alone (Dart \\xHH escapes in the map must not leak letters)', () => {
    // Regression: '\x6E\xF1' (n, ñ) once registered the letters x, 6, E, F, 1 as 'n'
    expect(removeDiacritics('xylophone 61 EF DF')).toBe('xylophone 61 EF DF');
    expect(removeDiacritics('piñata')).toBe('pinata');
  });

  it('drops combining marks and keeps other scripts and emoji untouched', () => {
    expect(removeDiacritics('é')).toBe('e');
    expect(removeDiacritics('星の図書館 🌱')).toBe('星の図書館 🌱');
  });
});

describe('normalizeForSearch', () => {
  it('lowercases, removes accents, turns punctuation and symbols into single spaces', () => {
    expect(normalizeForSearch('  Cien años — de soledad!  ')).toBe('cien anos de soledad');
    expect(normalizeForSearch("L'Étranger")).toBe('l etranger');
    expect(normalizeForSearch('C++ & Rust')).toBe('c rust');
  });
});

describe('getTitleSortKey', () => {
  it('ignores leading articles and French/Italian elision only when asked', () => {
    expect(getTitleSortKey('The Hobbit', true)).toBe('hobbit');
    expect(getTitleSortKey('The Hobbit', false)).toBe('the hobbit');
    expect(getTitleSortKey("L'Étranger", true)).toBe('etranger');
    expect(getTitleSortKey('Gli indifferenti', true)).toBe('indifferenti');
    expect(getTitleSortKey('Theory', true)).toBe('theory');
  });
});

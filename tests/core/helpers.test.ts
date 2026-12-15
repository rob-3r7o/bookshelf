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
    expect(removeDiacritics('Ærø straße')).toBe('AEro strase'); // Dart's table maps ß to a single s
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

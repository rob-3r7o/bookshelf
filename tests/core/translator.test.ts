import { expect, it } from 'vitest';
import { plural, t, translator, type StringKey } from '../../src/core/i18n/en';
import { isRtl, LANGUAGES, loadTexts } from '../../src/core/i18n/languages';

it('looks texts up in a given language, with English for what it lacks', () => {
  const own = translator('de-DE', {
    finished_books: 'Gelesene Bücher',
    read_x_times: '{}-mal gelesen',
    day: { one: '{} Tag', other: '{} Tage' },
  });
  expect(own.t('finished_books')).toBe('Gelesene Bücher');
  expect(own.t('finished_pages')).toBe('Finished pages');
  expect(own.t('read_x_times', [3])).toBe('3-mal gelesen');
  expect(own.plural('day', 1)).toBe('1 Tag');
  expect(own.plural('day', 0)).toBe('0 Tage');
  expect(own.plural('hour', 2)).toBe('2 hours');
  expect(own.plural('read_x_times', 2)).toBe('2-mal gelesen');
  expect(() => own.t('nope' as StringKey)).toThrow(/Unknown/);
});

it('picks plural forms by the language it was given', () => {
  // In French 0 is singular.
  expect(translator('fr-FR', {}).plural('day', 0)).toBe('0 day');
  expect(translator('en-US', {}).plural('day', 0)).toBe('0 days');
});

it("leaves the app's language alone", async () => {
  const japanese = translator('ja-JP', await loadTexts('ja-JP'));
  expect(japanese.t('finished_books')).toBe('完了した本');
  expect(t('finished_books')).toBe('Finished books');
  expect(plural('day', 2)).toBe('2 days');
});

it('knows which languages are written right to left', () => {
  expect(LANGUAGES.filter(({ tag }) => isRtl(tag)).map(({ tag }) => tag)).toEqual(['ar-SA', 'he']);
});

it('isolates an English text that would turn around among right-to-left ones', () => {
  const hebrew = translator('he', { settings: 'הגדרות.' });
  // Its own texts are left as they are.
  expect(hebrew.t('settings')).toBe('הגדרות.');
  // English with letters at both ends reads right by itself (and `copy` goes into a book's title).
  expect(hebrew.t('copy_book')).toBe('copy');
  expect(hebrew.t('finished_books')).toBe('Finished books');
  // A number or a mark at an end would move to the other side.
  expect(hebrew.plural('hour', 2)).toBe('\u20662 hours\u2069');
  expect(translator('en-US', {}).plural('hour', 2)).toBe('2 hours');
  expect(translator('de-DE', {}).plural('hour', 2)).toBe('2 hours');
});

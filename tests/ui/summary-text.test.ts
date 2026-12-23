import { expect, it } from 'vitest';
import { translator, type Texts } from '../../src/core/i18n/en';
import { LANGUAGES, loadTexts } from '../../src/core/i18n/languages';
import { SUMMARY_LAYOUT as layout } from '../../src/ui/year-summary-screen/summary-layout';
import {
  posterHeader,
  tileTitleLines,
  type Measure,
  type PosterNumbers,
} from '../../src/ui/year-summary-screen/summary-text';

// Every letter 0.6 em wide.
const measure: Measure = (text, size) => Array.from(text).length * size * 0.6;
const numbers: PosterNumbers = {
  year: 2026,
  finishedBooks: 3,
  finishedPages: 120,
  booksTarget: 2,
  pagesTarget: null,
};
const header = (tag: string, texts: Texts = {}, values = numbers) =>
  posterHeader(values, { tag, texts: translator(tag, texts) }, measure);

it('keeps English at its own sizes, one line each', () => {
  expect(header('en-US').map(({ lines, size }) => [lines, size])).toEqual([
    [['My year in books'], 22],
    [['2026'], 18],
    [['Finished books: 3 / 2 🏆'], 13],
    [['Finished pages: 120'], 13],
  ]);
});

it('shrinks a longer text to stay on a line, then wraps it at the smallest size', () => {
  const [title] = header('de-DE', { my_year_in_books: 'a'.repeat(10) + ' ' + 'b'.repeat(18) });
  expect(title).toMatchObject({ size: 18 });
  expect(title!.lines).toHaveLength(1);
  const [wrapped, year] = header('de-DE', {
    my_year_in_books: 'a'.repeat(20) + ' ' + 'b'.repeat(20),
  });
  expect(wrapped).toMatchObject({ size: 16, lines: ['a'.repeat(20), 'b'.repeat(20)] });
  expect(year!.top).toBeCloseTo(layout.margin + 2 * 16 * layout.lineHeight);
});

it('keeps the numbers of a goal together, on the second line if need be', () => {
  const books = header('de-DE', {
    finished_books: 'Sehr lange und vollständig beendete Bücher im Jahr gezählt',
  })[2]!;
  expect(books.size).toBe(10);
  expect(books.lines).toHaveLength(2);
  expect(books.lines[1]).toContain('3 / 2 🏆');
});

it('never reaches the tiles, in any language or with endless texts', async () => {
  const endless = { my_year_in_books: 'x'.repeat(2000), finished_books: 'word '.repeat(500) };
  const all = [
    ...(await Promise.all(LANGUAGES.map(async ({ tag }) => [tag, await loadTexts(tag)] as const))),
    ['en-US', { ...endless, finished_pages: '字'.repeat(2000) }] as const,
  ];
  const huge = { ...numbers, finishedPages: 1234567, pagesTarget: 7654321 };
  for (const [tag, texts] of all) {
    const blocks = header(tag, texts, huge);
    for (const block of blocks) {
      expect(block.lines.length, tag).toBeLessThanOrEqual(layout.headerLines);
      for (const line of block.lines)
        expect(measure(line, block.size), `${tag} ${line}`).toBeLessThanOrEqual(320);
    }
    const last = blocks.at(-1)!;
    expect(last.top + last.lines.length * last.size * layout.lineHeight, tag).toBeLessThanOrEqual(
      layout.margin + layout.header,
    );
  }
});

it('wraps text without spaces between words, with no punctuation starting a line', () => {
  const text = '今年読んだすべての本の記録です。' + '読書の一年をまとめました。'.repeat(2);
  const [title] = header('ja-JP', { my_year_in_books: text });
  expect(title!.lines).toHaveLength(2);
  expect(title!.lines[1]).not.toMatch(/^[。、」]/);
  expect(text.startsWith(title!.lines.join('').replace(/…$/, ''))).toBe(true);
  const chinese = tileTitleLines('「百年孤独」的故事。'.repeat(8), 60, 'zh-CN', measure);
  expect(chinese).toHaveLength(layout.tileLines);
  for (const line of chinese) expect(line).not.toMatch(/^[。」]|「$/);
});

it('isolates the numbers in right-to-left languages, so that "3 / 2" stays in order', () => {
  expect(header('ar-SA')[2]!.lines.join(' ')).toContain('\u20663 / 2\u2069 🏆');
  expect(header('he')[3]!.lines.join(' ')).toContain('\u2066120\u2069');
  expect(header('en-US')[3]!.lines[0]).toBe('Finished pages: 120');
});

it('cuts a tile title after four lines, never inside a letter', () => {
  const hindi = tileTitleLines('क्षत्रिय'.repeat(40), 50, 'hi-IN', measure);
  expect(hindi).toHaveLength(layout.tileLines);
  expect(hindi.at(-1)).toMatch(/…$/);
  // A line never starts with a combining mark.
  for (const line of hindi) expect(line).not.toMatch(/^\p{M}/u);
  expect(tileTitleLines('  Short   one ', 100, 'en-US', measure)).toEqual(['Short one']);
});

it('keeps the marks of a title in the other direction at its own ends', () => {
  const lines = (title: string, tag: string) => tileTitleLines(title, 100, tag, measure);
  // Every line takes the title's direction, also one with no letter of its own.
  const english = lines('Stop! 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11.', 'he');
  expect(english.length).toBeGreaterThan(1);
  for (const line of english) expect(line).toMatch(/^\u2066.*\u2069$/);
  expect(lines('אבן.', 'en-US')).toEqual(['\u2067אבן.\u2069']);
  expect(lines('אבן.', 'ar-SA')).toEqual(['\u2067אבן.\u2069']);
  expect(lines('Stone.', 'en-US')).toEqual(['Stone.']);
});

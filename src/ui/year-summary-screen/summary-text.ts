// The poster's words: sized and broken into lines here, by one rule for the preview (DOM) and the
// PNG (canvas), which both draw exactly these lines. Dart lets Flutter lay the image out.
import type { Translator } from '../../core/i18n/en';
import { isRtl } from '../../core/i18n/languages';
import { SUMMARY_LAYOUT as layout } from './summary-layout';

/** The language of the poster, which may not be the app's. */
export interface PosterLanguage {
  tag: string;
  texts: Pick<Translator, 't'>;
}

/** Width of a text in the poster's own units (360 wide). */
export type Measure = (text: string, size: number, bold?: boolean) => number;

export const posterFont = (size: number, bold = false) =>
  `${bold ? '700 ' : ''}${size}px ${layout.font}`;

/**
 * Language and direction of a canvas: they choose the fonts (Japanese and Chinese share letters)
 * and order mixed text. A canvas outside the page would not take them from the poster.
 */
export function setCanvasLanguage(context: CanvasRenderingContext2D, tag: string): void {
  if (context.canvas) context.canvas.lang = tag;
  if ('lang' in context) context.lang = tag;
  context.direction = isRtl(tag) ? 'rtl' : 'ltr';
}

export function posterMeasure(tag: string): Measure {
  const context = document.createElement('canvas').getContext('2d');
  // No canvas: a rough width. The PNG cannot be made there either.
  if (!context) return (text, size) => text.length * size * 0.5;
  setCanvasLanguage(context, tag);
  return (text, size, bold) => {
    context.font = posterFont(size, bold);
    return context.measureText(text).width;
  };
}

/**
 * The baseline the preview gives a line whose box starts at `top`: CSS centres the font's ascent and
 * descent in the line. `context.font` must be set.
 */
export function baseline(context: CanvasRenderingContext2D, top: number, size: number): number {
  const metrics = context.measureText('x');
  const ascent = metrics.fontBoundingBoxAscent ?? size * 0.8;
  const descent = metrics.fontBoundingBoxDescent ?? size * 0.2;
  return top + (size * layout.lineHeight - ascent - descent) / 2 + ascent;
}

/** Scripts that do not put spaces between words. */
const UNSPACED =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
// A line this long never fits: an imported title of any length is not measured whole.
const MAX_LINE = 300;

interface Unit {
  text: string;
  /** A space comes before it on the same line. */
  space: boolean;
}

/** The pieces a line may break between: words, or the words ICU finds where there are no spaces. */
function* units(words: readonly string[], tag: string): Generator<Unit> {
  for (const word of words) {
    if (!word) continue;
    if (!UNSPACED.test(word)) {
      yield { text: word, space: true };
      continue;
    }
    // Punctuation never starts a line, an opening bracket or quote never ends one.
    let unit = '';
    let opening = '';
    let space = true;
    for (const part of new Intl.Segmenter(tag, { granularity: 'word' }).segment(word)) {
      if (/^[\p{Ps}\p{Pi}]+$/u.test(part.segment)) opening += part.segment;
      else if (!part.isWordLike && !opening && unit) unit += part.segment;
      else {
        if (unit) {
          yield { text: unit, space };
          space = false;
        }
        unit = opening + part.segment;
        opening = '';
      }
    }
    if (unit + opening) yield { text: unit + opening, space };
  }
}

/**
 * Greedy wrapping into at most `maxLines` lines. A piece wider than a line breaks between letters;
 * what does not fit in the last line is replaced by "…".
 */
function wrap(
  words: readonly string[],
  tag: string,
  maxLines: number,
  fits: (line: string) => boolean,
): { lines: string[]; cut: boolean } {
  const letters = new Intl.Segmenter(tag, { granularity: 'grapheme' });
  const short = (line: string) => line.length <= MAX_LINE && fits(line);
  const lines: string[] = [];
  let line = '';
  const cut = () => {
    const rest = Array.from(letters.segment(line), (part) => part.segment);
    while (rest.length && !fits(rest.join('').trimEnd() + '…')) rest.pop();
    return { lines: [...lines, rest.join('').trimEnd() + '…'], cut: true };
  };
  for (const unit of units(words, tag)) {
    const joined = line ? line + (unit.space ? ' ' : '') + unit.text : unit.text;
    if (short(joined)) {
      line = joined;
      continue;
    }
    if (line) {
      if (lines.length === maxLines - 1) return cut();
      lines.push(line);
      line = '';
      if (short(unit.text)) {
        line = unit.text;
        continue;
      }
    }
    for (const { segment } of letters.segment(unit.text)) {
      if (!line || short(line + segment)) {
        line += segment;
        continue;
      }
      if (lines.length === maxLines - 1) return cut();
      lines.push(line);
      line = segment;
    }
  }
  if (line) lines.push(line);
  return { lines, cut: false };
}

/** A book title in a tile without a cover. */
export function tileTitleLines(
  title: string,
  tileWidth: number,
  tag: string,
  measure: Measure,
): string[] {
  const width = tileWidth - 2 * layout.tilePadding;
  const { lines } = wrap(
    title.split(/\s+/u),
    tag,
    layout.tileLines,
    (line) => measure(line, layout.tileSize) <= width,
  );
  return isolateTitle(lines, title, tag);
}

const RTL_LETTER = /[\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}]/u;

/**
 * A title in the other direction keeps its marks at its own ends. Every line takes the direction
 * of the title's first letter (RLI or LRI … PDI), also a line that has no letter of its own.
 */
function isolateTitle(lines: string[], title: string, tag: string): string[] {
  const first = title.match(/\p{L}/u)?.[0] ?? '';
  if (!isRtl(tag) && !RTL_LETTER.test(title)) return lines;
  const open = RTL_LETTER.test(first) ? '\u2067' : '\u2066';
  return lines.map((line) => `${open}${line}\u2069`);
}

export interface PosterBlock {
  id: 'title' | 'year' | 'books' | 'pages';
  lines: string[];
  size: number;
  bold: boolean;
  /** From the top of the poster; each line is `size * lineHeight` high. */
  top: number;
}

export interface PosterNumbers {
  year: number;
  finishedBooks: number;
  finishedPages: number;
  booksTarget: number | null;
  pagesTarget: number | null;
}

export function posterHeader(
  { year, finishedBooks, finishedPages, booksTarget, pagesTarget }: PosterNumbers,
  { tag, texts }: PosterLanguage,
  measure: Measure,
): PosterBlock[] {
  const width = layout.width - 2 * layout.margin - layout.lineSlack;
  let top: number = layout.margin;
  /** One line, as small as `min` to stay one; then wrapped at `min`. */
  const block = (
    id: PosterBlock['id'],
    words: string[],
    max: number,
    min: number,
    bold = false,
  ): PosterBlock => {
    const at = (size: number, lines: number) =>
      wrap(words, tag, lines, (line) => measure(line, size, bold) <= width);
    let size = max;
    let wrapped = at(size, 1);
    while (wrapped.cut && size > min) wrapped = at(--size, 1);
    if (wrapped.cut) wrapped = at(size, layout.headerLines);
    const result = { id, lines: wrapped.lines, size, bold, top };
    top += wrapped.lines.length * size * layout.lineHeight;
    return result;
  };
  const metric = (
    id: 'books' | 'pages',
    label: string,
    actual: number,
    target: number | null,
  ): PosterBlock => {
    const goal = target !== null && target > 0 ? target : null;
    let value = goal === null ? String(actual) : `${actual} / ${goal}`;
    // Numbers read left to right in Arabic and Hebrew too ("2 / 3", "-5").
    if (isRtl(tag)) value = `\u2066${value}\u2069`;
    if (goal !== null && actual >= goal) value += ' 🏆';
    // The numbers stay together: they are one piece.
    return block(
      id,
      [...`${label}:`.split(/\s+/u), value],
      layout.metricSize,
      layout.metricMinSize,
    );
  };
  const title = block(
    'title',
    texts.t('my_year_in_books').split(/\s+/u),
    layout.titleSize,
    layout.titleMinSize,
    true,
  );
  const number = block('year', [String(year)], layout.yearSize, layout.yearSize);
  top += layout.yearGap;
  return [
    title,
    number,
    metric('books', texts.t('finished_books'), finishedBooks, booksTarget),
    metric('pages', texts.t('finished_pages'), finishedPages, pagesTarget),
  ];
}

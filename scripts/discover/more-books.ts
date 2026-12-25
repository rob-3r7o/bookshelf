// Which of Open Library's works join the rated books. What is read there most is a colourful
// mixture: bestsellers, but also school books, exam papers, summaries and heaps of old romances. The
// rated books show what a well-known book looks like, and the others are judged by that.
// No Dart counterpart.
import { plainText, surnameOf, titleKey } from '../../src/model/discover/text-key.ts';
import { splitSeries } from './goodbooks.ts';
import { SEVERAL } from './match.ts';
import type { Work } from './work-doc.ts';

/** Why a work is no book to suggest. */
export type Refusal =
  | 'no author'
  | 'several books'
  | 'about a book'
  | 'school book'
  | 'not a book to read'
  | 'another language'
  | 'erotica'
  | 'no cover';

const NOBODY =
  /^(?:undefined|unknown|n\/?a|null|none|various|author|anonim|sconosciuto|collectif)$/i;

const ABOUT_A_BOOK =
  /\b(?:summary|summaries|résumé|resumen|riassunto|zusammenfassung|study guide|sparknotes?|cliffs ?notes|workbook|cuaderno de trabajo|analysis of|conversation starters|companion|teacher'?s? (?:guide|edition)|lesson plans?|trivia|unofficial|instaread|supersummary|litcharts|bookrags|en 50 minutes|key takeaways|guide to .{3,40}'s|penguin readers|oxford bookworms|movie (?:storybook|novelization)|official (?:guide|movie)|making of|sampler|sneak peek|free preview|excerpt)\b/i;

const NOT_TO_READ =
  /\b(?:colou?ring|sticker|activity book|planner|journal|notebook|calendar|diary 20\d\d|log ?book|address book|encyclop(?:a?edia|édie)|enciclopedia|dictionary|dictionnaire|wörterbuch|thesaurus|atlas|yearbook|annual report|proceedings|catalogue?|price guide|blue book|sheet music|songbook|hymnal|user'?s guide|user manual|(?:service|repair|owner'?s) manual|test ?bank|solutions? manual|past papers|question papers?|word search|sudoku|crosswords?|flash ?cards|magazine|bulletin|report of|collection of articles|digest no)\b/i;

const SCHOOL_TITLE =
  /\b(?:examinations?|exam|entrance|syllabus|textbook|grammar|aptitude|class(?:e)? (?:\d+|x|xi|xii)|grade \d+|gcse|sat|act|gre|gmat|ielts|toefl|toeic|jee|neet|upsc|mcqs?|comptia|cissp|certification|for engineers|engineering|calculus|algebra|trigonometry|mathematics for|principles of (?:economics|physics|accounting|marketing|biology|management|chemistry)|fundamentals of|introduction to|essentials of|handbook of|foundations of|elements of|manual of|theory of machines|mechanics of|organic chemistry|physical chemistry|anatomy|physiology|pharmacology|pathology|for students|student'?s book|course ?book|problems in|solved problems|objective|vol\. \d+ of|made easy|programming (?:in|with)|data structures|microprocessors?|circuits|differential equations|(?:\d+(?:st|nd|rd|th)|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth) edition)\b/i;

const SCHOOL_SUBJECT =
  /^(?:.*\btextbooks?\b.*|problems and exercises|problems exercises(?: etc)?|examinations questions etc|examinations|study guides|competitive examinations|outlines syllabi(?: etc)?|lehrbuch|manuels d enseignement(?: superieur)?|leermiddelen vorm|laboratory manuals)$/;

const EROTIC =
  /^(?:.*\b(?:erotica|erotic (?:stories|fiction|literature)|erotic|erotik|erotico|erotica fiction|bdsm|pornograph\w*|kinky?|explicit|smut|taboo romance|sexual dominance and submission|bondage \w*|somnophilia|reverse harem|dubcon|noncon)\b.*)$/;

const CLOSE: ReadonlySet<string> = new Set(['eng', 'ita', 'ger', 'fre', 'spa']);
const LATIN_NAME = /\p{Script=Latin}/u;

/** Story or not, as far as the subjects say. */
const STORY =
  /\b(?:fiction|novel|novela|roman|romans|comics|graphic novels|stories|poetry|drama)\b/;

export function refusalOf(work: Work): Refusal | null {
  const title = work.title;
  const [author] = work.authors;
  if (author === undefined || NOBODY.test(author.name)) return 'no author';
  if (work.languages.length > 0 && !work.languages.some((code) => CLOSE.has(code)))
    return 'another language';
  if (!LATIN_NAME.test(title)) return 'another language';
  if (
    SEVERAL.test(`${title} ${work.subtitle}`) ||
    / \/ |; .+ ; /.test(title) ||
    /\/ ?\p{Lu}.+\p{L}{3}/u.test(title)
  )
    return 'several books';
  const subjects = work.subjects.map(plainText);
  if (subjects.some((subject) => subject === 'book set' || subject === 'box set'))
    return 'several books';
  if (ABOUT_A_BOOK.test(`${title} ${work.subtitle}`)) return 'about a book';
  if (NOT_TO_READ.test(title)) return 'not a book to read';
  const story = subjects.some((subject) => STORY.test(subject));
  if (subjects.some((subject) => SCHOOL_SUBJECT.test(subject)) && !story) return 'school book';
  if (SCHOOL_TITLE.test(`${title} ${work.subtitle}`) && !story) return 'school book';
  if (subjects.some((subject) => EROTIC.test(subject))) return 'erotica';
  if (work.cover === 0) return 'no cover';
  return null;
}

/** Said of old titles in series that shops sold by number: they come by the hundred. */
const BY_NUMBER = /\b(?:harlequin|mills (?:and )?boon|silhouette|candlelight|fast ocolc)\b/;

/** What tells a well-known book from others: each about 0 to 1 or a little more. */
function signs(work: Work, ofAuthor: number): number[] {
  const subjects = work.subjects.map(plainText);
  const has = (pattern: RegExp) => (subjects.some((subject) => pattern.test(subject)) ? 1 : 0);
  const log = (value: number, most: number) => Math.log10(1 + value) / Math.log10(1 + most);
  const story = has(STORY);
  return [
    1,
    log(work.readers, 5000),
    log(work.read, 1000),
    log(work.ratings, 1000),
    log(work.editions, 300),
    log(work.languages.length, 20),
    work.subtitle === '' ? 0 : 1,
    has(/new york times bestseller|^nyt /),
    has(/new york times reviewed/),
    has(/award|prize|medal/),
    has(BY_NUMBER),
    has(/^(?:fiction )?romance contemporary$|^fiction general$/),
    story,
    story === 0 ? log(work.readers, 5000) : 0,
    log(subjects.length, 100),
    log(ofAuthor, 20),
    has(/popular works|^self help|personal growth/),
    work.languages.includes('eng') ? 1 : 0,
    // Many readers want it and hardly anyone has read it: exam books and free downloads.
    Math.min(1, (4 * work.read) / (1 + work.readers)),
  ];
}

/** How many of the known books are by the authors of a work. */
export type OfAuthor = (work: Work) => number;

/**
 * Learns from works that are among the rated books or not, and says of any work how much it looks
 * like one of them: 0 to 1. A logistic regression, by Newton's method.
 */
export function learnWorth(
  works: readonly { work: Work; known: boolean }[],
  ofAuthor: OfAuthor,
): (work: Work) => number {
  const rows = works.map(({ work, known }) => ({
    // For a known book its own entry does not count.
    x: signs(work, Math.max(0, ofAuthor(work) - (known ? 1 : 0))),
    y: known ? 1 : 0,
  }));
  const size = rows[0]?.x.length ?? 0;
  let weights = new Array<number>(size).fill(0);
  for (let round = 0; round < 12; round++) {
    const gradient = weights.map((weight) => -0.5 * weight);
    const curve = weights.map((_, at) => weights.map((__, other) => (at === other ? 0.5 : 0)));
    for (const { x, y } of rows) {
      const p = 1 / (1 + Math.exp(-dot(weights, x)));
      const spread = p * (1 - p);
      for (let a = 0; a < size; a++) {
        gradient[a]! += (y - p) * x[a]!;
        for (let b = 0; b <= a; b++) curve[a]![b]! += spread * x[a]! * x[b]!;
      }
    }
    const step = solve(curve, gradient);
    weights = weights.map((weight, at) => weight + step[at]!);
    if (step.every((change) => Math.abs(change) < 1e-4)) break;
  }
  return (work) => 1 / (1 + Math.exp(-dot(weights, signs(work, ofAuthor(work)))));
}

/** The book has so many more ratings than another of the ratings' files has at least. */
const NOT_RATED = 3.85;

/**
 * The logarithm of how many ratings a book would have, by what Open Library's readers do with it:
 * learned from the rated ones, a line through all signs.
 */
export function learnRatings(
  rated: readonly { book: { ratings: number }; work: Work }[],
  thisYear: number,
): (book: { work: Work; year: number }) => number {
  const rows = rated.map(({ book, work }) => ({
    x: signs(work, 0),
    y: Math.log10(Math.max(1, book.ratings)),
  }));
  const size = rows[0]?.x.length ?? 0;
  const matrix = Array.from({ length: size }, (_, a) =>
    Array.from({ length: size }, (__, b) => (a === b ? 1 : 0)),
  );
  const right = new Array<number>(size).fill(0);
  for (const { x, y } of rows)
    for (let a = 0; a < size; a++) {
      right[a]! += y * x[a]!;
      for (let b = 0; b <= a; b++) matrix[a]![b]! += x[a]! * x[b]!;
    }
  const weights = solve(matrix, right);
  return ({ work, year }) => {
    const guess = dot(weights, signs(work, 0));
    // The ratings have the 10,000 most read books of 2017: what is older and not among them had
    // fewer readers than any of those, whatever Open Library says.
    if (year !== 0 && year <= 2015) return Math.min(NOT_RATED, guess - 0.5);
    return Math.min(6, guess - (year >= thisYear - 1 ? 0.1 : 0.2));
  };
}

const TITLES_AND_DEGREES = /\s+(?:ph\.?d\.?|m\.?d\.?|faaa|frcs|mba|jr|esq)\.?(?=\s|$)/gi;

/** "Rogers, Carl R." is Carl R. Rogers; "Rumi (Jalāl ad-Dīn …)" is Rumi. */
export function nameAsShown(raw: string): string {
  let name = raw
    .replace(/\s*\([^)]*\)/g, '')
    .replace(/,?\s*(?:\d{4}-(?:\d{4})?|b\. \d{4}|baron .*|sir|author)$/i, '')
    .replace(TITLES_AND_DEGREES, '')
    .replace(/\s+/g, ' ')
    .trim();
  const turned = /^([^,]+), ([^,]+)$/.exec(name);
  if (turned !== null) name = `${turned[2]} ${turned[1]}`;
  // "Ram Dass.", but not "Hank Green Jr." or "John D."
  name = name.replace(/(?<=\p{L}{3})\.$/u, '');
  if (name === name.toUpperCase() || name === name.toLowerCase())
    name = name.toLowerCase().replace(/(?<![\p{L}'’])\p{L}/gu, (letter) => letter.toUpperCase());
  return name;
}

const dot = (a: readonly number[], b: readonly number[]) =>
  a.reduce((sum, x, at) => sum + x * b[at]!, 0);

/** Solves a system with a symmetric, positive matrix, of which only the lower half is read. */
export function solve(matrix: readonly (readonly number[])[], right: readonly number[]): number[] {
  const size = right.length;
  const half = matrix.map((row) => [...row]);
  for (let a = 0; a < size; a++)
    for (let b = 0; b <= a; b++) {
      let sum = half[a]![b]!;
      for (let k = 0; k < b; k++) sum -= half[a]![k]! * half[b]![k]!;
      half[a]![b] = a === b ? Math.sqrt(Math.max(sum, 1e-12)) : sum / half[b]![b]!;
    }
  const x = [...right];
  for (let a = 0; a < size; a++) {
    for (let k = 0; k < a; k++) x[a]! -= half[a]![k]! * x[k]!;
    x[a]! /= half[a]![a]!;
  }
  for (let a = size - 1; a >= 0; a--) {
    for (let k = a + 1; k < size; k++) x[a]! -= half[k]![a]! * x[k]!;
    x[a]! /= half[a]![a]!;
  }
  return x;
}

const SMALL = new Set(
  'a an the and but or nor for of in on at to by from with as into over vs via per'.split(' '),
);

/**
 * Titles as readers know them: without the series, and with capitals. Libraries write "The practice
 * of management", and some readers shout.
 */
export function cleanTitle(raw: string, english: boolean): string {
  let title = splitSeries(raw)
    .title.replace(/\s*\[[^\]]*\]\s*/g, ' ')
    .replace(/\s*[:;,/.-]\s*(?:a novel|roman|romanzo|novela|a memoir|a thriller)$/i, '')
    .replace(/[\s:;,/]+$/, '')
    .replace(/^[\s:;,/]+/, '')
    .replace(/\s+/g, ' ')
    .trim();
  const letters = title.replace(/[^\p{L}]/gu, '');
  if (letters.length > 6 && letters === letters.toUpperCase()) title = title.toLowerCase();
  if (!english) return title === '' ? raw : capital(title);
  const words = title.split(' ');
  return words
    .map((word, at) => {
      const plain = word.toLowerCase().replace(/[^\p{L}']/gu, '');
      const first = at === 0 || /[:!?–—-]$/.test(words[at - 1]!);
      if (SMALL.has(plain) && !first && at < words.length - 1)
        return /^\p{Lu}\p{Ll}*$/u.test(word) ? word.toLowerCase() : word;
      return capital(word);
    })
    .join(' ');
}

const capital = (word: string) =>
  word.replace(
    /^([^\p{L}\p{N}]*)(\p{Ll})/u,
    (_, before: string, letter: string) => before + letter.toUpperCase(),
  );

/** Two works are the same book when these agree. */
export const bookKey = (title: string, author: string): string =>
  `${titleKey(title)}|${surnameOf(author)}`;

/** The earliest year of a dense run: one stray date long before all others is a slip of a library. */
export function firstYear(work: Work, now: number, ofAuthor: readonly number[] = []): number {
  const years = [...new Set(work.years)].filter((year) => year >= 1450 && year <= now + 1);
  if (years.length === 0) return work.year >= 1450 && work.year <= now + 1 ? work.year : 0;
  // When the author's other books came out.
  const others = [...ofAuthor].filter((year) => year > 1450).sort((a, b) => a - b);
  const usual = others.length >= 3 ? others[Math.floor(others.length / 2)]! : null;
  while (years.length > 1) {
    const gap = years[1]! - years[0]!;
    const strange = usual !== null && years[0]! < usual - 45 && Math.abs(years[1]! - usual) < 45;
    const stray =
      gap > 25 && usual === null && years.length >= 3 && years.at(-1)! - years[1]! < gap / 2;
    if (!(gap > 8 && strange) && !stray) break;
    years.shift();
  }
  return years[0]!;
}

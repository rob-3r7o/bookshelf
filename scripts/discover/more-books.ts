// Which of Open Library's works join the rated books. What is read there most is a colourful
// mixture: bestsellers, but also school books, exam papers, summaries and heaps of old romances. The
// rated books show what a well-known book looks like, and the others are judged by that.
// No Dart counterpart.
import { plainText, surnameOf, titleKey } from '../../src/model/discover/text-key.ts';
import { NEVER_BY, NEVER_SHOWN } from './by-hand.ts';
import { isAbuse, isNudePhotography } from './guard.ts';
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
  | 'not to be suggested'
  | 'propaganda'
  | 'abuse'
  | 'nude photographs'
  | 'by hand'
  | 'no cover';

const NOBODY =
  /^(?:undefined|unknown|n\/?a|null|none|various|author|anonim|sconosciuto|collectif|anon\d+)$/i;

/** Papers of a parliament have many readers there. */
const OFFICE = /^(?:united states|great britain)\b|\b(?:congress|committee)\b/i;
/** Not a title, but what a library calls something without one: "[Works]". */
const DESCRIBED = /^\[[^\]]*(?:\][\s.]*)?$/;

const ABOUT_A_BOOK =
  /\b(?:summary|summaries|résumé|resumen|riassunto|zusammenfassung|study guide|sparknotes?|cliffs ?notes|workbook|cuaderno de trabajo|analysis of .+['’]s|conversation starters|companion (?:to|book|guide|edition)|teacher'?s? (?:guide|edition)|lesson plans?|trivia|unofficial|instaread|supersummary|litcharts|bookrags|en 50 minutes|key takeaways|penguin readers|oxford bookworms|movie (?:storybook|novelization)|official (?:guide|movie)|making of (?:a |an |the )?(?:movie|film|motion picture)|sampler|sneak peek|free preview|excerpt)\b/i;

const NOT_TO_READ =
  /\b(?:colou?ring|sticker|activity book|planner|diary 20\d\d|log ?book|address book|annual report|proceedings|price guide|blue book|sheet music|songbook|hymnal|user manual|(?:service|repair|owner'?s) manual|test ?bank|solutions? manual|(?:past|question) papers?|word search|sudoku|crosswords|flash ?cards|digest magazine|bulletin|gesetzbuch|report of|collection of articles|digest no)\b/i;

/**
 * "Black's Law Dictionary" and "The Miracle Morning Journal", but not "The Atlas Six", "Journal of a
 * Solitude" or "Emily Wilde's Encyclopaedia of Faeries".
 */
const TO_LOOK_UP =
  /\b(?:journal|notebook|calendar|encyclop(?:a?edia|édie)|enciclopedia|dictionary|dictionnaire|wörterbuch|diccionario|dizionario|thesaurus|atlas|yearbook|catalogue?)$/i;

const SCHOOL_TITLE =
  /^(?:an? |the )?(?:introduction|introductory|fundamentals|principles|essentials?|foundations?|elements|handbook|manual) (?:to|of)\b|\b(?:examinations?|exam|entrance test|syllabus|textbook|grammar|aptitude|for engineers|(?:mechanical|civil|electrical|electronic|chemical|structural|control|industrial|highway|software|higher|bridge|foundation|environmental|biomedical|aerospace) engineering|engineering (?:mathematics|mechanics|drawing|physics|chemistry|materials|economics|thermodynamics)|calculus|algebra|trigonometry|mathematics for|theory of machines|mechanics of|(?:organic|physical|inorganic|general|analytical) chemistry|human anatomy|physiology|pharmacology|pathology|student'?s book|course ?book|problems in|solved problems|objective (?:mathematics|physics|chemistry|biology|general|ncert)|vol\. \d+ of|programming (?:in|with)|data structures|microprocessors?|circuits|differential equations|(?:\d+(?:st|nd|rd|th)|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth) edition)\b/i;
/** Schoolbooks that have the name of the subject, whoever reads them. */
const JUST_A_SUBJECT =
  /^(?:(?:physical|human|mathematical|general|modern|college|introductory|elementary) )?(?:anatomy|algebra|archaeology|astronomy|biology|botany|chemistry|economics|geography|geology|mathematics|microbiology|physics|psychology|sociology|statistics|zoology)$|^diagnostic and statistical/i;
/** Written so only when they are meant: "The Creative Act" is no preparation for a test. */
const TESTS =
  /\b(?:GCSE|SAT|ACT|GRE|GMAT|IELTS|TOEFL|TOEIC|JEE|NEET|UPSC|SSC|NCERT|CBSE|ICSE|MCQs?|CompTIA|CISSP|CCNA)\b/;

const SCHOOL_SUBJECT =
  /^(?:.*\btextbooks?\b.*|problems and exercises|problems exercises(?: etc)?|examinations questions etc|examinations|study guides|competitive examinations|outlines syllabi(?: etc)?|lehrbuch|manuels d enseignement(?: superieur)?|leermiddelen vorm|laboratory manuals)$/;

/** Readers of the school: whatever the subjects say, "The Language of Literature" is no story. */
const FOR_A_CLASS =
  /\b(?:class (?:\d+(?:th)?|x|xi|xii)\b|question banks?\b|prentice hall\b|mcdougal\b|scott foresman\b|houghton mifflin\b)|\[grade \d+\]/i;

/**
 * Nobody should be led to these by an app, however many ask for them. Of Carl Schmitt it is the book of
 * 1938 alone; the manifesto is that of a murderer.
 */
export const NOT_SUGGESTED =
  /\b(?:mein kampf|protocols of the .*elders|turner diaries|anarchist cookbook|final exit|leviathan in der staatslehre|leviathan in the state theory|industrial society and its future|methamphetamine|improvised (?:munitions|explosives))\b/i;

/** "Günther, Hans F. K." is the same as "Hans F. K. Günther". */
const inOrder = (words: string) => words.split(' ').sort().join(' ');
/**
 * Ideologues of National Socialism and of racism: nothing that they wrote is in the catalogue. Books
 * about them and their victims are. Whole names only: Marlen Haushofer and Marshall B. Rosenberg are
 * other people.
 */
const IDEOLOGUES: ReadonlySet<string> = new Set(
  [
    'alfred rosenberg',
    // A slip of Open Library.
    'alfrzo rosenberg',
    'arthur de gobineau',
    'arthur comte de gobineau',
    'joseph arthur de gobineau',
    'baldur von schirach',
    'dietrich eckart',
    'edouard drumont',
    'georges vacher de lapouge',
    'hans f k gunther',
    'hans friedrich karl gunther',
    'heinrich himmler',
    'houston stewart chamberlain',
    'joseph goebbels',
    'julius evola',
    'julius streicher',
    'karl haushofer',
    'lothrop stoddard',
    'madison grant',
    'paul joseph goebbels',
    'richard walther darre',
    'rudolf hess',
    'savitri devi',
    'theodor fritsch',
    'william luther pierce',
  ].map(inOrder),
);
export const isIdeologue = (name: string): boolean =>
  IDEOLOGUES.has(inOrder(plainText(name))) || /\bhitler$/i.test(name);

/** All that somebody wrote, in the four other languages: nobody reads that from front to back. */
const COLLECTED =
  /^(?:(?:œ|oe)uvres?(?: (?:compl[eè]t+es|choisies|de|du)\b.*)?$|opere(?: complete)?$|tutte le opere\b|obras? (?:completas?|poéticas?|escogidas?|selectas?)\b|correspondance\b|briefe von und an\b|briefwechsel\b|epistolario\b|werke und briefe\b)|\b(?:gesammelte|sämtliche|ausgewählte) (?:werke|schriften)\b|\bwerke$/i;

const PAPERS = /^(?:catalogue des|armorial|circulaire|dizionario storico)\b/i;

const CLOSE: ReadonlySet<string> = new Set(['eng', 'ita', 'ger', 'fre', 'spa']);
/** "1922" and "4 3 2 1" have no letters. */
const OTHER_LETTERS = /(?!\p{Script=Latin})\p{L}/u;
const LATIN_LETTER = /\p{Script=Latin}/u;

/** "Harry Potter (series) 1-7", "Graphic Novels #1-7", "Three Complete Novels" */
export const VOLUMES =
  /\(series\)|#\d{1,2} ?[-–] ?#?\d{1,2}\b|^(?:two|three|four|five|six) complete novels\b/i;

/** Story or not, as far as the subjects say. */
const STORY =
  /\b(?:fiction|novel|novela|roman|romans|comics|graphic novels|stories|poetry|drama)\b/;

const EROTIC_TITLE =
  /\b(?:bdsm|erotica|kama ?sutra|erotic (?:stor|tale|romance|fantas)\w*|xxx|smut|milf|hentai|kinky|spanking|nudes)\b/i;
const EROTIC =
  /^(?:.*\b(?:erotica|erotic (?:stories|fiction|literature)|erotik|bdsm|pornographic fiction|taboo romance|sexual dominance and submission|bondage \w+|somnophilia|reverse harem|dubcon|noncon|consensual non consent)\b.*)$/;
/** Readers and shops say these of many a love story as well. */
const HOT =
  /^(?:erotic romance|smut|praise kink|explicit|pornography|dark romance|mafia romance|stalkers?)$/;

/** How much the subjects speak of erotica; ordinary love stories have some of the words as well. */
function eroticPoints(subjects: readonly string[]): number {
  let points = 0;
  for (const subject of subjects) {
    // Resellers file every old Harlequin there, and "Love & Erotica" is a shelf for poems.
    if (/^fiction (?:romance )?erotica?\b/.test(subject)) points += 0.5;
    else if (subject === 'love erotica') continue;
    else if (HOT.test(subject)) points += 1;
    else if (EROTIC.test(subject)) points += 2;
    else if (/^(?:juvenile fiction|childrens fiction|new york times bestseller)$/.test(subject))
      points -= 1;
  }
  // Many a love story has one of the two.
  if (subjects.includes('smut') && subjects.includes('dark romance')) points += 1;
  return Math.max(0, points);
}

/**
 * Who writes little else: a book may have few signs of its own when the author's others have many.
 */
export function eroticAuthors(works: Iterable<Work>): Set<string> {
  const points = new Map<string, number[]>();
  for (const { authors, subjects } of works) {
    const [author] = authors;
    if (author === undefined || author.key === '' || /^anonym/i.test(author.name)) continue;
    const list = points.get(author.key) ?? [];
    points.set(author.key, list);
    list.push(eroticPoints(subjects.map(plainText)));
  }
  const isErotic = (list: readonly number[]) =>
    list.length >= 3 &&
    list.reduce((sum, each) => sum + each, 0) / list.length >= 1.5 &&
    list.filter((each) => each >= 1).length > list.length / 2;
  return new Set([...points].flatMap(([key, list]) => (isErotic(list) ? [key] : [])));
}

export const isNeverShown = ({ id, authors }: Work): boolean =>
  NEVER_SHOWN.has(id) || authors.some(({ key }) => NEVER_BY.has(key));

/** `isKnownWriter`: Wikidata knows the author. */
export function refusalOf(work: Work, isKnownWriter = false): Refusal | null {
  const { title, subtitle, read, readers } = work;
  const full = `${title} ${subtitle}`;
  const [author] = work.authors;
  if (author === undefined || NOBODY.test(author.name) || OFFICE.test(author.name))
    return 'no author';
  if (work.authors.some(({ name }) => isIdeologue(name))) return 'propaganda';
  if (isNeverShown(work)) return 'by hand';
  if (isAbuse(work, isKnownWriter)) return 'abuse';
  if (isNudePhotography(work)) return 'nude photographs';
  if ([DESCRIBED, COLLECTED, PAPERS].some((kind) => kind.test(title))) return 'not a book to read';
  if (work.languages.length > 0 && !work.languages.some((code) => CLOSE.has(code)))
    return 'another language';
  if (!LATIN_LETTER.test(title) && OTHER_LETTERS.test(title)) return 'another language';
  if (
    SEVERAL.test(full) ||
    VOLUMES.test(title) ||
    / \/ |; .+ ; /.test(title) ||
    /\/ ?\p{Lu}.+\p{L}{3}/u.test(title)
  )
    return 'several books';
  if (NOT_SUGGESTED.test(title)) return 'not to be suggested';
  if (ABOUT_A_BOOK.test(full)) return 'about a book';
  if (NOT_TO_READ.test(title)) return 'not a book to read';
  const subjects = work.subjects.map(plainText);
  const story = subjects.some((subject) => STORY.test(subject));
  // Many want a schoolbook or a dictionary, and hardly anybody has read one.
  const share = read / (5 + readers);
  if (TO_LOOK_UP.test(title) && !story && (read < 3 || share < 0.05)) return 'not a book to read';
  if (FOR_A_CLASS.test(full) || (JUST_A_SUBJECT.test(title) && !story)) return 'school book';
  const isRead = (read >= 10 && share >= 0.08) || (read >= 40 && share >= 0.06);
  if (
    !story &&
    !isRead &&
    (SCHOOL_TITLE.test(title) ||
      TESTS.test(title) ||
      subjects.some((subject) => SCHOOL_SUBJECT.test(subject)))
  )
    return 'school book';
  const points = eroticPoints(subjects);
  if (EROTIC_TITLE.test(title) || points >= 3 || points / subjects.length >= 0.13) return 'erotica';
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
    .replace(/,\s*$/, '')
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

/** Two works are the same book when these agree. */
export const bookKey = (title: string, author: string): string =>
  `${titleKey(title)}|${surnameOf(author)}`;

/** "18.." of a library is 1800 at Open Library. A book that is really of 1900 gets the next year. */
const isCentury = (year: number) => year <= 1900 && year % 100 === 0;

/** The earliest year of a dense run: one stray date long before all others is a slip of a library. */
export function firstYear(work: Work, now: number, ofAuthor: readonly number[] = []): number {
  const isYear = (year: number) => year >= 1450 && year <= now + 1 && !isCentury(year);
  const years = [...new Set(work.years)].filter(isYear);
  if (years.length === 0) return isYear(work.year) ? work.year : 0;
  // When the author's other books came out.
  const others = [...ofAuthor].filter((year) => year > 1450).sort((a, b) => a - b);
  const usual = others.length >= 3 ? others[Math.floor(others.length / 2)]! : null;
  // An early book of the author; one in eight has a wrong date. Nobody wrote sixty years before.
  const early = others.length >= 3 ? others[Math.floor(others.length / 4)]! : 0;
  while (years.length > 1) {
    const gap = years[1]! - years[0]!;
    const strange = usual !== null && years[0]! < usual - 45 && Math.abs(years[1]! - usual) < 45;
    const stray =
      gap > 25 && usual === null && years.length >= 3 && years.at(-1)! - years[1]! < gap / 2;
    const tooEarly = early > 1900 && years[0]! < early - 60;
    if (!(gap > 8 && strange) && !stray && !tooEarly) break;
    years.shift();
  }
  return years[0]!;
}

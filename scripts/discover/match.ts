// Which Open Library work a book of goodbooks is. A wrong one does more harm than none: its cover,
// its description and its translated titles would all be those of another book. No Dart counterpart.
import {
  samePerson,
  similarAuthors,
  surnameOf,
  titleKey,
  titleParts,
} from '../../src/model/discover/text-key.ts';
import { splitSeries, type RatedBook } from './goodbooks.ts';
import type { Work } from './work-doc.ts';

/** Books about a book, or made from it. */
export const DERIVED =
  /\b(?:study guide|sparknotes?|cliffs ?notes|cliffsnotes|summary|summar(?:y|ies) of|workbook|companion|analysis|teacher'?s? guide|lesson plans?|adaptation|adapted|abridged|graphic novel|movie|film|read-aloud|gift set|display|sampler|calendar|journal|colou?ring|quiz|trivia|unofficial|guide to|notes on|retold|penguin readers|oxford bookworms|playscript|screenplay|audio ?(?:book|cd)|conversation starters|instaread|supersummary|litcharts|team assessment)\b/i;

/** Several books in one. */
export const SEVERAL =
  /\bbox(?:ed)?[\s-]?sets?\b|\bbox[\s-]?set\b|\bomnibus\b|\bbundle\b|\b(?:book|volume|vol)s?\.? ?#?\d+ ?(?:[-–&]|to|and) ?#?\d+|\bcomplete (?:collection|series|set|saga)\b|\b(?:\d+|two|three|four|five|six|seven)[\s-](?:books?|copy|volume|novel)s?[\s-](?:box|set|collection|bundle|in)\b|\bcollection set\b|\bboek set\b|\btrilogy (?:bundle|collection|set|pack)\b| \/ .+ \/ /i;

interface Names {
  /** Keys of the whole title, the most trusted first. */
  whole: string[];
  /** What stands before the subtitle. */
  first: string[];
  /** All the other parts. */
  parts: string[];
}

const distinct = (keys: string[]) => [...new Set(keys)].filter((key) => key !== '');

function namesOf(titles: string[]): Names {
  const whole = distinct(titles.map(titleKey));
  const parts = titles.map(titleParts);
  return {
    whole,
    first: distinct(parts.flatMap((list) => list.slice(0, 1))).filter(
      (key) => !whole.includes(key),
    ),
    parts: distinct(parts.flatMap((list) => list.slice(1))),
  };
}

const workNames = new WeakMap<Work, Names>();
export function namesOfWork(work: Work): Names {
  let names = workNames.get(work);
  if (names === undefined) {
    const { title } = splitSeries(work.title);
    names = namesOf([
      title,
      ...(work.subtitle === '' ? [] : [`${title}: ${work.subtitle}`]),
      ...work.others.map((other) => splitSeries(other).title),
    ]);
    workNames.set(work, names);
  }
  return names;
}

export const namesOfBook = (book: RatedBook): Names => namesOf([book.title, book.original]);

/** `short` stands in `long` as whole words, and is long enough to say something. */
const contains = (long: string, short: string) =>
  short.length >= 8 && long.length > short.length && ` ${long} `.includes(` ${short} `);

/** Few letters apart for its length: "Blue Lily, Lily Blue" and "Blue Lilly, Lilly Blue". */
export function nearlySame(a: string, b: string): boolean {
  const most = Math.floor(Math.min(a.length, b.length) / 8);
  if (most === 0 || Math.abs(a.length - b.length) > most) return false;
  // Volumes differ in nothing else.
  if (a.replace(/\D+/g, ' ').trim() !== b.replace(/\D+/g, ' ').trim()) return false;
  let row = Array.from({ length: b.length + 1 }, (_, at) => at);
  for (let x = 1; x <= a.length; x++) {
    const next = [x];
    for (let y = 1; y <= b.length; y++)
      next.push(
        Math.min(row[y]! + 1, next[y - 1]! + 1, row[y - 1]! + (a[x - 1] === b[y - 1] ? 0 : 1)),
      );
    row = next;
  }
  return row[b.length]! <= most;
}

const NONE: ReadonlySet<string> = new Set();

/**
 * How well two titles agree: 3 the same, 2 the same up to a subtitle or a slip, 1 one stands in the
 * other, 0 not at all. `shared`: what several books of the author begin with, and the names of
 * series: "Batman" is not enough to be the same book.
 */
export function titlesAgree(a: Names, b: Names, shared = NONE): 0 | 1 | 2 | 3 {
  if (a.whole.some((key) => b.whole.includes(key))) return 3;
  const says = (key: string) => !shared.has(key);
  if (
    a.first.some((key) => says(key) && (b.whole.includes(key) || b.first.includes(key))) ||
    a.whole.some((key) => says(key) && b.first.includes(key)) ||
    a.whole.some((key) => b.whole.some((other) => nearlySame(key, other)))
  )
    return 2;
  const [own, others] = [
    [...a.whole, ...a.parts],
    [...b.whole, ...b.parts],
  ].map((keys) => keys.filter(says)) as [string[], string[]];
  return own.some((x) =>
    others.some((y) => (x === y && x.length >= 8) || contains(x, y) || contains(y, x)),
  )
    ? 1
    : 0;
}

export interface WorkIndex {
  works: Map<number, Work>;
  byTitle: Map<string, Work[]>;
  byGoodreads: Map<number, Work[]>;
}

export function indexWorks(works: Iterable<Work>): WorkIndex {
  const index: WorkIndex = { works: new Map(), byTitle: new Map(), byGoodreads: new Map() };
  addWorks(index, works);
  return index;
}

export function addWorks(index: WorkIndex, works: Iterable<Work>): void {
  const add = <K>(map: Map<K, Work[]>, key: K, work: Work) => {
    const list = map.get(key);
    if (list === undefined) map.set(key, [work]);
    else if (!list.includes(work)) list.push(work);
  };
  for (const found of works) {
    let work = index.works.get(found.id);
    if (work === undefined) {
      work = found;
      index.works.set(work.id, work);
    } else {
      const { others } = work;
      const more = found.others.filter((title) => !others.includes(title));
      if (more.length === 0) continue;
      others.push(...more);
      workNames.delete(work);
    }
    const { whole, first } = namesOfWork(work);
    for (const key of [...whole, ...first]) add(index.byTitle, key, work);
    for (const id of work.goodreads) add(index.byGoodreads, id, work);
  }
}

export interface Match {
  book: RatedBook;
  work: Work;
  score: number;
  /** How far the titles agree, and whether the work lists an edition of the book. */
  titles: 0 | 1 | 2 | 3;
  listed: boolean;
}

/** What is known from elsewhere about books and works. */
export interface Hints {
  /** Other titles of a work, such as its label at Wikidata. */
  titles?: (work: Work) => string[];
  /** The author keys that belong to a name of goodbooks. */
  authors?: ReadonlyMap<string, ReadonlySet<string>>;
  /** Works that have an edition with the ISBN of a book. */
  listed?: ReadonlyMap<number, ReadonlySet<number>>;
  /** Works to look at because a search for the title has found them. */
  seen?: ReadonlyMap<number, ReadonlySet<number>>;
  /** See `titlesAgree`. */
  shared?: (book: RatedBook) => ReadonlySet<string>;
}

/** What several books of an author begin with, and the names of the author's series. */
export function sharedNames(books: readonly RatedBook[]): (book: RatedBook) => Set<string> {
  const times = new Map<string, Map<string, number>>();
  const add = (author: string, key: string, count: number) => {
    const keys = times.get(author) ?? new Map<string, number>();
    times.set(author, keys);
    keys.set(key, (keys.get(key) ?? 0) + count);
  };
  for (const { authors, title, series } of books) {
    const { first, whole } = namesOf([title]);
    for (const key of new Set([...first, ...whole])) add(authors[0] ?? '', key, 1);
    if (series !== null) add(authors[0] ?? '', titleKey(series.name), 1);
  }
  return ({ authors, title, series }) => {
    const own = titleKey(title);
    const shared = new Set(
      [...(times.get(authors[0] ?? '') ?? [])].filter(([, count]) => count > 1).map(([key]) => key),
    );
    // The first volume often has the name of its series, and is meant by it.
    if (series !== null && titleKey(series.name) !== own) shared.add(titleKey(series.name));
    else if (series?.first === 1) shared.delete(own);
    return shared;
  };
}

const LATIN = /\p{Script=Latin}/u;
/** The work's title is not English: "Asesino Real" may well be "Royal Assassin". */
const foreign = (work: Work) =>
  !LATIN.test(work.title) || /[^ -~’–—…]/.test(work.title) || !work.languages.includes('eng');

function sameAuthor(book: RatedBook, work: Work, hints: Hints, surnameIsEnough: boolean): boolean {
  // The first few: after them come translators and illustrators, who have works of their own.
  const names = book.authors.slice(0, 3);
  if (work.authors.some(({ name }) => names.some((own) => similarAuthors(own, name)))) return true;
  const keys = hints.authors?.get(names[0] ?? '');
  if (keys !== undefined && work.authors.some(({ key }) => keys.has(key))) return true;
  // "H.G. Bissinger" and "Buzz Bissinger"
  const surnames = surnameIsEnough ? names.map(surnameOf) : [];
  return work.authors.some(({ name }) => surnames.includes(surnameOf(name)));
}

const lastNumber = (key: string) => /(\d+)\D*$/.exec(key)?.[1];

/** The match of a book and a work with its score; null when they are not the same as far as can be seen. */
export function judge(
  book: RatedBook,
  names: Names,
  work: Work,
  hints: Hints = {},
  shared = NONE,
): Match | null {
  const listed =
    book.goodreads.some((id) => work.goodreads.includes(id)) ||
    (hints.listed?.get(book.id)?.has(work.id) ?? false);
  const known = namesOfWork(work);
  let titles = titlesAgree(names, known, shared);
  const others = titles === 3 ? [] : (hints.titles?.(work) ?? []);
  // A label belongs to the work as a whole: as good as its own title.
  if (others.length > 0)
    titles = Math.max(titles, titlesAgree(names, namesOf(others), shared)) as 0 | 1 | 2 | 3;
  const authors = sameAuthor(book, work, hints, listed && titles >= 2);
  if (!authors && !(listed && titles >= 2 && work.authors.length === 0)) return null;
  const own = `${book.title} ${book.original}`;
  const text = `${work.title} ${work.subtitle}`;
  const [derived, ownDerived] = [DERIVED.test(text), DERIVED.test(own)];
  // The guide to a book is not the book, and volume 2 not volume 1.
  if (ownDerived && !derived && titles < 3) return null;
  const [volume, other] = [names.whole[0], known.whole[0]].map((key) => lastNumber(key ?? ''));
  if (titles < 3 && volume !== undefined && other !== undefined && volume !== other) return null;
  const apart = book.year === 0 || work.year === 0 ? null : Math.abs(book.year - work.year);
  const sameYear = apart !== null && apart <= 1;
  let score: number;
  if (titles === 3) score = 100;
  else if (titles === 2) score = listed || sameYear ? 80 : 55;
  else if (titles === 1 && listed) score = 70;
  else if (titles === 0 && listed && sameYear && foreign(work)) score = 60;
  else return null;
  if (listed) score += 6;
  if (sameYear) score += 8;
  else if (apart !== null && apart <= 3) score += 4;
  else if (apart !== null && apart > 25 && book.year > 1900) score -= 12;
  if (derived && !ownDerived) score -= 40;
  if (SEVERAL.test(work.title) !== SEVERAL.test(own)) score -= 30;
  // Of several entries for one book the one that readers use.
  score += 10 * Math.log10(1 + work.readers) + 2 * Math.log10(1 + work.editions);
  return score < 45 ? null : { book, work, score, titles, listed };
}

/** All the works a book may be, the likeliest first. */
export function candidates(book: RatedBook, index: WorkIndex, hints: Hints = {}): Match[] {
  const names = namesOfBook(book);
  const shared = hints.shared?.(book);
  const works = new Set([
    ...[...names.whole, ...names.first].flatMap((key) => index.byTitle.get(key) ?? []),
    ...book.goodreads.flatMap((id) => index.byGoodreads.get(id) ?? []),
    ...[hints.listed, hints.seen]
      .flatMap((known) => [...(known?.get(book.id) ?? [])])
      .flatMap((id) => index.works.get(id) ?? []),
  ]);
  return [...works]
    .map((work) => judge(book, names, work, hints, shared))
    .filter((match) => match !== null)
    .sort((a, b) => b.score - a.score);
}

/**
 * One work for every book, and one book for every work: the surest pairs first. Editions that are
 * filed under another volume lose their place to the volume itself. The ratings have some books
 * twice: `doubles` says whose they are.
 */
export function assign(
  books: readonly RatedBook[],
  index: WorkIndex,
  hints: Hints = {},
): { found: Map<number, Match>; doubles: Map<number, number> } {
  const all = books
    .flatMap((book) => candidates(book, index, hints))
    .sort((a, b) => b.score - a.score || b.book.ratings - a.book.ratings);
  const found = new Map<number, Match>();
  const owner = new Map<number, Match>();
  const doubles = new Map<number, number>();
  for (const match of all) {
    if (found.has(match.book.id) || doubles.has(match.book.id)) continue;
    const other = owner.get(match.work.id);
    if (other === undefined) {
      found.set(match.book.id, match);
      owner.set(match.work.id, match);
    } else if (sameBook(match, other)) doubles.set(match.book.id, other.book.id);
  }
  return { found, doubles };
}

/** Two entries of the ratings for one work: only the same title is proof, not the same number. */
function sameBook(a: Match, b: Match): boolean {
  const [one, two] = [a.book, b.book];
  return (
    a.titles === 3 &&
    b.titles === 3 &&
    DERIVED.test(one.title) === DERIVED.test(two.title) &&
    SEVERAL.test(one.title) === SEVERAL.test(two.title) &&
    (one.series?.first ?? two.series?.first) === (two.series?.first ?? one.series?.first) &&
    titlesAgree(namesOf([one.title]), namesOf([two.title])) >= 2
  );
}

/**
 * The keys of Open Library's authors that a name of goodbooks stands for, from the books whose
 * titles and names agree, and from pairs that come up again and again: Haruki Murakami is 村上春樹.
 */
export function authorKeys(
  books: readonly RatedBook[],
  index: WorkIndex,
  hints: Hints = {},
): Map<string, Set<string>> {
  const keys = new Map<string, Set<string>>();
  const pairs = new Map<string, number>();
  for (const book of books) {
    const author = book.authors[0];
    if (author === undefined) continue;
    const works = [
      ...book.goodreads.flatMap((id) => index.byGoodreads.get(id) ?? []),
      ...[...(hints.listed?.get(book.id) ?? [])].flatMap((id) => index.works.get(id) ?? []),
    ];
    for (const work of new Set(works))
      for (const { key, name } of work.authors) {
        if (key === '') continue;
        const pair = `${author}\n${key}`;
        const certain = samePerson(author, name);
        const titles = titlesAgree(namesOfBook(book), namesOfWork(work)) === 3;
        const times = (pairs.get(pair) ?? 0) + (certain ? 2 : titles && !LATIN.test(name) ? 2 : 1);
        pairs.set(pair, times);
        if (times >= 2 && (certain || !LATIN.test(name) || times >= 4)) {
          const known = keys.get(author);
          if (known === undefined) keys.set(author, new Set([key]));
          else known.add(key);
        }
      }
  }
  return keys;
}

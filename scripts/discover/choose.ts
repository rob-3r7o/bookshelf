// Which books the catalogue has: the rated ones that are books of their own, and of Open Library's
// others the well-known, the new, and those read in the four other languages. No Dart counterpart.
import { titleKey } from '../../src/model/discover/text-key.ts';
import { genresOf } from '../../src/model/discover/genres.ts';
import { genresOfSubjects } from '../../src/model/discover/subject-genres.ts';
import { eroticShare } from './genre-table.ts';
import type { RatedBook } from './goodbooks.ts';
import { isChecked } from './guard.ts';
import {
  bookKey,
  eroticAuthors,
  firstYear,
  isIdeologue,
  learnWorth,
  NOT_SUGGESTED,
  refusalOf,
  type Refusal,
  isNeverShown,
} from './more-books.ts';
import { SEVERAL } from './match.ts';
import { EnglishWords, languagesOf, isLatin, plainTitle } from './titles.ts';
import type { Work } from './work-doc.ts';
import type { Writer } from './wikidata.ts';

/** Of these the report names every one, with its author. */
const NAMED =
  /(?:propaganda|not to be suggested|abuse|nude photographs|by hand|no evidence|not fit|of one edition)$/;
const MOST_NAMED = 200;

/** What was left out, by the reason, with some titles for the report. */
export class LeftOut {
  readonly count = new Map<string, number>();
  readonly titles = new Map<string, string[]>();

  add(reason: string, title: string): void {
    this.count.set(reason, (this.count.get(reason) ?? 0) + 1);
    const titles = this.titles.get(reason) ?? [];
    this.titles.set(reason, titles);
    // Of these every one is to be seen: the list goes by names, and others may have them too.
    const isNamed = NAMED.test(reason);
    if (titles.length < (isNamed ? MOST_NAMED : 6)) titles.push(title.slice(0, isNamed ? 80 : 50));
  }
}

/** Books that belong to a film, a game or a school rather than to a reader. */
const NOT_ITS_OWN =
  /\b(?:movie|film) (?:companion|storybook|diary|scrapbook)|\bofficial (?:illustrated|movie|companion)|visual companion|film diary|sparknotes|cliffs ?notes|bookrags|user'?s guide|director'?s notebook|pop-up book|for soprano|\bthe play\b|grimmerie|colou?ring book|study guide|teacher'?s? guide/i;

/** From this share of shelves for erotica on a book is one: "Fifty Shades" and the like. */
const EROTIC = 0.12;

/** Why a rated book is none of its own, by its entry alone; null when it may be one. */
export function faultOf({ title, series, shelves, authors }: RatedBook): string | null {
  if (authors.some(isIdeologue)) return 'propaganda';
  if (series?.partial === true) return 'part of a volume';
  if (SEVERAL.test(title)) return 'several books';
  if (NOT_ITS_OWN.test(title)) return 'about a book or a film';
  if (NOT_SUGGESTED.test(title)) return 'not to be suggested';
  return eroticShare(shelves) >= EROTIC ? 'erotica' : null;
}

export interface Rated {
  book: RatedBook;
  work: Work;
  /** Further entries of the ratings for the same book. */
  doubles: RatedBook[];
}

/** "The Lord of the Rings" has a quarter of its first volume's readers, a box a fortieth. */
const LEAST_OF_WHOLE = 0.05;

/** `works` and `doubles` as find-works.ts gives them. */
export function chooseRated(
  books: readonly RatedBook[],
  works: ReadonlyMap<number, Work>,
  doubles: ReadonlyMap<number, number>,
  leftOut: LeftOut,
): Rated[] {
  const places = new Map<number, Rated>();
  /** The most ratings a single volume has, by the series. */
  const volumes = new Map<string, number>();
  for (const { series, ratings } of books)
    if (series !== null && series.first === series.last && !series.partial)
      volumes.set(series.name, Math.max(volumes.get(series.name) ?? 0, ratings));
  for (const book of books) {
    const { id, title, series } = book;
    if (doubles.has(id)) continue;
    const work = works.get(id);
    const never = work !== undefined && isNeverShown(work) ? 'by hand' : null;
    const reason = faultOf(book) ?? (work === undefined ? 'no work found' : never);
    if (reason !== null) {
      leftOut.add(`rated: ${reason}`, title);
      continue;
    }
    if (series !== null && series.last > series.first) {
      // Several volumes in one are a book of their own only when that is how it is known: "The Lord
      // of the Rings", or more read than its parts, such as "The Once and Future King".
      const most = volumes.get(series.name) ?? 0;
      const isWhole =
        titleKey(title) === titleKey(series.name) && book.ratings >= most * LEAST_OF_WHOLE;
      if (!isWhole && book.ratings < most) {
        leftOut.add('rated: several volumes', title);
        continue;
      }
    }
    places.set(id, { book, work: work!, doubles: [] });
  }
  for (const [id, main] of doubles) places.get(main)?.doubles.push(books[id - 1]!);
  return [...places.values()];
}

export interface More {
  work: Work;
  /** The first author, by the name the catalogue shows. */
  author: string;
  year: number;
  /** 0 to 1: how much it looks like a well-known book. */
  worth: number;
  /** `new`: from the years that the ratings hardly know. `foreign`: never translated into English. */
  kind: 'known' | 'new' | 'foreign';
  /** Tells a translation from the title: "American Marxism" from "Marxismo Norteamericano". */
  words?: Pick<EnglishWords, 'areIn'>;
}

export interface Sources {
  /** The most read, those of the last years and the bestsellers; the rated ones among them. */
  works: Iterable<Work>;
  /** Works without an English edition that are read in one of the four languages. */
  foreign: readonly Work[];
  rated: readonly Rated[];
  /** The rated books that were left out: their works are not wanted either. */
  refused: ReadonlySet<number>;
  /** The name of an author of Open Library that the catalogue shows; empty when there is none. */
  nameOf: (author: { key: string; name: string }) => string;
  writers: ReadonlyMap<string, Writer | null>;
  thisYear: number;
}

/** How many of each kind at most; the size of the file sets the end. */
export interface Quotas {
  known: number;
  /** Of every year since `RATINGS_THIN_OUT`, the rated ones included. */
  perYear: number;
  /** For each of the four languages. */
  foreign: number;
}

const CODES: Readonly<Record<string, string>> = { ita: 'it', ger: 'de', fre: 'fr', spa: 'es' };
/**
 * The ratings are of 2017 and have fewer books of each year from here on. The later ones are filled
 * up: judged by readers and editions alone, books of the last years would hardly be here.
 */
const RATINGS_THIN_OUT = 2014;
/** New books are few in Open Library: with so little to say for them they are not worth a place. */
const LEAST_WORTH = 0.006;
const LEAFLET = 30;
/**
 * So many readers are enough for a book that nothing else speaks for; known abuse had up to 41. After
 * some years fewer will do: what somebody has made up is of this year or the last.
 */
const ENOUGH_READERS = 50;
const ENOUGH_LATER = 20;
const YEARS = 3;
const ON_A_LIST = /\bnew york times\b|^nyt\b/i;

const titleFor = (reason: Refusal, { title, authors }: Work) =>
  NAMED.test(reason) ? `${authors[0]!.name}: ${title}` : title;

export function chooseMore(
  { works, foreign, rated, refused, nameOf, writers, thisYear }: Sources,
  quotas: Quotas,
  leftOut: LeftOut,
): More[] {
  const mine = new Set(rated.map(({ work }) => work.id));
  const taken = new Set<string>();
  const perAuthor = new Map<string, number>();
  for (const { book, work } of rated) {
    const author = book.authors[0] ?? '';
    for (const title of [
      book.title,
      book.title.split(/\s*[:(]/)[0]!,
      book.original,
      work.title,
      ...work.others,
    ])
      // Open Library has it under the name of the person, and the ratings under the pen name.
      for (const name of [author, ...work.authors.slice(0, 1).map(nameOf)])
        taken.add(bookKey(title, name));
    for (const { key } of work.authors.slice(0, 2))
      perAuthor.set(key, (perAuthor.get(key) ?? 0) + 1);
  }
  const ofAuthor = (work: Work) =>
    Math.max(0, ...work.authors.slice(0, 2).map(({ key }) => perAuthor.get(key) ?? 0));

  const all = new Map<number, Work>();
  for (const work of works) all.set(work.id, work);
  // When the other books of an author came out tells a slip of a library from an old book.
  const years = new Map<string, number[]>();
  /** The best known work of each title: summaries borrow it. */
  const byTitle = new Map<string, Work>();
  for (const work of all.values()) {
    const key = work.authors[0]?.key ?? '';
    if (key !== '' && work.year > 0) {
      const list = years.get(key);
      if (list === undefined) years.set(key, [work.year]);
      else list.push(work.year);
    }
    const title = titleKey(work.title);
    if ((byTitle.get(title)?.readers ?? -1) < work.readers) byTitle.set(title, work);
  }
  const yearOf = (work: Work) => firstYear(work, thisYear, years.get(work.authors[0]?.key ?? ''));
  const isCopy = (work: Work) => {
    const key = titleKey(work.title);
    const other = byTitle.get(key);
    return (
      other !== undefined &&
      other !== work &&
      key.includes(' ') &&
      other.readers > 8 * work.readers &&
      work.editions <= 3 &&
      yearOf(work) >= yearOf(other) &&
      nameOf(other.authors[0] ?? { key: '', name: '' }) !== nameOf(work.authors[0]!)
    );
  };

  const erotic = eroticAuthors([...all.values(), ...foreign]);
  const isKnownWriter = (work: Work) => (writers.get(work.authors[0]?.key ?? '')?.known ?? 0) > 0;
  const reasonOf = (work: Work): Refusal | null =>
    refusalOf(work, isKnownWriter(work)) ?? (erotic.has(work.authors[0]!.key) ? 'erotica' : null);

  /** The authors' books that have found readers and editions. */
  const wellKnown = new Map<string, Set<number>>();
  for (const { id, authors, editions, readers } of [...all.values(), ...foreign]) {
    const key = authors[0]?.key ?? '';
    if (key !== '' && editions >= 3 && readers >= 20)
      wellKnown.set(key, (wellKnown.get(key) ?? new Set()).add(id));
  }
  /**
   * Whether something speaks for a book that nobody can make with a few clicks. Stars, an ISBN and a
   * number at Goodreads are nothing: vandals and those who advertise their own books have them all.
   */
  const hasEvidence = (work: Work): boolean => {
    const others = wellKnown.get(work.authors[0]?.key ?? '');
    return (
      isChecked(work) ||
      work.editions >= 2 ||
      work.wikidata ||
      work.readers >= ENOUGH_READERS ||
      (work.readers >= ENOUGH_LATER && work.year > 0 && work.year <= thisYear - YEARS) ||
      work.subjects.some((subject) => ON_A_LIST.test(subject)) ||
      ofAuthor(work) > 0 ||
      isKnownWriter(work) ||
      (others !== undefined && others.size > (others.has(work.id) ? 1 : 0))
    );
  };

  /**
   * A few pages by somebody who has written nothing else that is read. With several editions the number
   * of pages is wrong, not the book: "Big Swiss" has 1.
   */
  const isLeaflet = (work: Work) =>
    work.pages > 1 &&
    work.pages < LEAFLET &&
    work.editions === 1 &&
    (years.get(work.authors[0]?.key ?? '')?.length ?? 0) <= 1 &&
    !genresOf(genresOfSubjects(work.subjects, work.pages).mask).some(
      (genre) => genre === 'children' || genre === 'comics',
    );

  const training: { work: Work; known: boolean }[] = [];
  const candidates: Work[] = [];
  for (const work of all.values()) {
    const known = mine.has(work.id) || refused.has(work.id);
    const reason = known ? null : reasonOf(work);
    if (reason !== null) {
      leftOut.add(`other: ${reason}`, titleFor(reason, work));
      continue;
    }
    // Those without an English edition are chosen by their authors, below.
    if (!known && (work.languages.length === 0 || work.languages.includes('eng')))
      candidates.push(work);
    // The ratings are of 2017: later books are missing there for no fault of their own.
    if (work.year > 0 && work.year <= RATINGS_THIN_OUT && work.readers >= 20)
      training.push({ work, known });
  }
  const worthOf = learnWorth(training, ofAuthor);

  const words = new EnglishWords();
  for (const { book } of rated)
    if (book.language.startsWith('en') || book.language === '') words.learn(book.title);
  for (const { title, languages } of all.values())
    if (languages.includes('eng') && languagesOf(title).join() === 'en') words.learn(title);

  const chosen: More[] = [];
  const add = (work: Work, kind: More['kind'], worth: number): boolean => {
    const author = nameOf(work.authors[0]!);
    if (author === '' || !isLatin(work.title)) return false;
    const key = bookKey(plainTitle(work.title), author);
    if (taken.has(key)) {
      leftOut.add('other: a double', work.title);
      return false;
    }
    if (isCopy(work)) {
      leftOut.add('other: the title of another book', work.title);
      return false;
    }
    if (!hasEvidence(work)) {
      leftOut.add('other: no evidence', `${author}: ${work.title}`);
      return false;
    }
    taken.add(key);
    chosen.push({ work, author, year: yearOf(work), worth, kind, words });
    return true;
  };
  const take = (
    list: readonly { work: Work; worth: number }[],
    kind: More['kind'],
    most: number,
  ) => {
    let count = 0;
    for (const { work, worth } of [...list].sort(
      (a, b) => b.worth - a.worth || a.work.id - b.work.id,
    ))
      if (count < most && add(work, kind, worth)) count++;
  };
  const judged = candidates.map((work) => ({ work, worth: worthOf(work), year: yearOf(work) }));
  const ratedOf = new Map<number, number>();
  for (const { book } of rated) ratedOf.set(book.year, (ratedOf.get(book.year) ?? 0) + 1);
  for (let of = RATINGS_THIN_OUT; of <= thisYear + 1; of++)
    take(
      judged.filter(
        ({ work, worth, year }) => year === of && worth >= LEAST_WORTH && !isLeaflet(work),
      ),
      'new',
      quotas.perYear - (ratedOf.get(of) ?? 0),
    );
  for (const [code, language] of Object.entries(CODES)) {
    const own = foreign.flatMap((work) => {
      const writer = writers.get(work.authors[0]?.key ?? '');
      if (!writer || !work.languages.includes(code) || mine.has(work.id)) return [];
      if (writer.languages[0] !== language && !isOnly(writer.languages, language)) return [];
      const reason = reasonOf(work);
      if (reason !== null && NAMED.test(reason))
        leftOut.add(`other: ${reason}`, titleFor(reason, work));
      if (reason !== null) return [];
      const worth =
        Math.log10(1 + work.readers) +
        0.6 * Math.log10(1 + writer.known) +
        0.5 * Math.log10(1 + work.editions);
      return [{ work, worth: worth / 5 }];
    });
    take(own, 'foreign', quotas.foreign);
  }
  take(
    judged.filter(({ year }) => year < RATINGS_THIN_OUT),
    'known',
    quotas.known,
  );
  return chosen;
}

/** Writes in this language and not in English, as far as Wikidata says. */
const isOnly = (languages: readonly string[], language: string) =>
  languages.includes(language) && !languages.includes('en');

// Makes the catalogue, step by step. No Dart counterpart.
import { gzipSync } from 'node:zlib';
import { MAX_LIKE, TITLE_LANGUAGES, type Catalogue } from '../../src/model/discover/catalogue.ts';
import { genresOf, genreMask, type Genre } from '../../src/model/discover/genres.ts';
import { likesOf } from './also-liked.ts';
import { assemble } from './assemble.ts';
import { chooseMore, chooseRated, LeftOut, type More, type Quotas, type Rated } from './choose.ts';
import { shelfFeatures, subjectFeatures, vectorsOf } from './content.ts';
import { detailsOf, type Chosen, type Details } from './details.ts';
import { findWorks } from './find-works.ts';
import {
  goodbooksUrl,
  readBooks,
  readRatings,
  type GoodbooksFile,
  type Ratings,
} from './goodbooks.ts';
import type { Polite } from './http.ts';
import { indexWorks } from './match.ts';
import { learnRatings, nameAsShown } from './more-books.ts';
import { neighboursOf } from './neighbours.ts';
import { editionTitles, LANGUAGE_CODES, mostRead, type LanguageCode } from './open-library.ts';
import { learn, type State } from './state.ts';
import { factsOf, writersOf } from './wikidata.ts';
import { isLatin } from './titles.ts';
import type { Work } from './work-doc.ts';

export interface Services {
  goodbooks: Polite;
  openLibrary: Polite;
  wikidata: Polite;
}

export interface BuildOptions {
  /** `YYYY-MM-DD` */
  today: string;
  /** So many readers are left out of the learning, for a fair test of the suggestions. */
  readersLeftOut?: number;
  /** The most bytes of the file, compressed. */
  mostBytes?: number;
  quotas?: Quotas;
  log?: (line: string) => void;
}

/** What a reader who was left out has rated, by the numbers of the works. */
export interface TestReader {
  id: number;
  ratings: [work: number, stars: number][];
  /** Books on the list for later. */
  later: number[];
}

export interface Built {
  catalogue: Catalogue;
  leftOut: LeftOut;
  /** How the works of the rated books were found. */
  how: Record<string, number>;
  readers: TestReader[];
}

/** So many of the most read works are looked at. */
const MOST_READ = 70_000;
const QUOTAS: Quotas = { known: 9_000, recent: 1_300, foreign: 350 };

/** The readers to leave out: always the same, whatever the number of others. */
export function readersLeftOut(ratings: Ratings, count: number): Set<number> {
  const order = (reader: number) => Math.imul(reader, 2654435761) >>> 0;
  return new Set(
    [...new Set(ratings.reader)].sort((a, b) => order(a) - order(b) || a - b).slice(0, count),
  );
}

export async function buildCatalogue(
  { goodbooks, openLibrary, wikidata }: Services,
  state: State,
  {
    today,
    readersLeftOut: testers = 0,
    mostBytes = 1_450_000,
    quotas = QUOTAS,
    log = () => undefined,
  }: BuildOptions,
): Promise<Built> {
  const thisYear = Number(today.slice(0, 4));
  const started = performance.now();
  const step = (text: string) =>
    log(`${((performance.now() - started) / 1000).toFixed(0).padStart(5)} s  ${text}`);
  const file = async (name: GoodbooksFile) => {
    const bytes = await goodbooks.bytes(goodbooksUrl(name));
    if (bytes === null) throw new Error(`goodbooks-10k has no ${name}.csv any more`);
    return bytes;
  };
  const text = async (name: GoodbooksFile) => new TextDecoder().decode(await file(name));

  const books = readBooks(await text('books'), await text('tags'), await text('book_tags'));
  const ratings = readRatings(await file('ratings'));
  step(`${books.length} rated books, ${ratings.reader.length} ratings`);

  const index = indexWorks(await mostRead(openLibrary, 'readinglog_count:[10 TO *]', MOST_READ));
  const lists: [name: string, question: string, most: number][] = [
    ['new', `first_publish_year:[${thisYear - 2} TO ${thisYear}] readinglog_count:[4 TO *]`, 5_000],
    ['bestsellers', 'subject:"New York Times bestseller" readinglog_count:[3 TO *]', 5_000],
  ];
  const works = new Map<number, Work>(index.works);
  for (const [name, question, most] of lists) {
    const found = await mostRead(openLibrary, question, most);
    for (const work of found) works.set(work.id, work);
    step(`${found.length} ${name}`);
  }
  const foreign = await mostRead(
    openLibrary,
    'language:(ita OR ger OR fre OR spa) -language:eng readinglog_count:[3 TO *]',
    30_000,
  );
  step(`${works.size} works, ${foreign.length} without an English edition`);

  const found = await findWorks(openLibrary, books, index, state, today);
  const leftOut = new LeftOut();
  const rated = chooseRated(books, found.works, found.doubles, leftOut);
  step(`${found.works.size} works of rated books found, ${rated.length} kept`);

  // Authors by the names of the ratings, then by their own; Wikidata helps with other letters.
  const shown = new Map<string, string>();
  for (const [name, keys] of found.authors) for (const key of keys) shown.set(key, name);
  const strange = [...works.values(), ...foreign]
    .flatMap(({ authors }) => authors.slice(0, 1))
    .filter(({ key, name }) => key !== '' && !shown.has(key) && !isLatin(name))
    .map(({ key }) => key);
  const askWriters = (keys: string[]) => writersOf(wikidata, keys);
  await learn(state.writers, strange, today, askWriters);
  await learn(
    state.writers,
    foreign.flatMap(({ authors }) => authors.slice(0, 1).map(({ key }) => key)).filter(Boolean),
    today,
    askWriters,
  );
  const nameOf = ({ key, name }: { key: string; name: string }) => {
    const known = shown.get(key);
    if (known !== undefined) return known;
    return nameAsShown(isLatin(name) ? name : (state.writers.get(key)?.name ?? ''));
  };
  step('authors');

  const refused = new Set(
    [...found.works]
      .filter(([, work]) => !rated.some((one) => one.work === work))
      .map(([, { id }]) => id),
  );
  const more = chooseMore(
    { works: works.values(), foreign, rated, refused, nameOf, writers: state.writers, thisYear },
    quotas,
    leftOut,
  );
  step(`${more.length} books of Open Library chosen`);

  const chosen: Chosen[] = [
    ...rated.map((one) => ({ rated: one })),
    ...more.map((one) => ({ more: one })),
  ];
  const chosenWorks = chosen.map((one) => (one.rated ?? one.more).work);
  await learn(
    state.facts,
    chosenWorks.map(({ id }) => id),
    today,
    (ids) => factsOf(wikidata, ids),
  );
  step('facts of Wikidata');
  for (const language of ['en', ...TITLE_LANGUAGES] as LanguageCode[]) {
    const wanted = chosen.filter((one) => {
      const { work } = one.rated ?? one.more;
      if (!work.languages.includes(LANGUAGE_CODES[language])) return false;
      // The English title of a rated book is known; others only where Wikidata has none.
      if (language === 'en') return one.rated === undefined && one.more.kind !== 'foreign';
      return state.facts.get(work.id)?.labels[language] === undefined;
    });
    const asked = await learn(
      state.editions[language],
      wanted.map((one) => (one.rated ?? one.more).work.id),
      today,
      (ids) => editionTitles(openLibrary, ids, language),
    );
    step(`${asked} works asked for a title in "${language}"`);
  }

  const details = detailsOf(chosen, state, {
    thisYear,
    nameOf,
    ratingsOf: learnRatings(rated, thisYear),
  });
  fillGenres(details);

  const left = readersLeftOut(ratings, testers);
  const place = new Map<number, number>();
  rated.forEach(({ book, doubles }, at) => {
    for (const { id } of [book, ...doubles]) place.set(id, at);
  });
  const likes = likesOf(
    ratings,
    details.length,
    (book) => place.get(book) ?? -1,
    (reader) => left.has(reader),
  );
  const shelves = vectorsOf(
    chosen.map(({ rated: one }) => (one ? shelfFeatures(one.book.shelves) : [])),
  );
  const subjects = vectorsOf(
    details.map(({ work, authors, genre }) =>
      subjectFeatures(work.subjects, authors[0]!, genresOf(genre)),
    ),
    { least: 2, mostShare: 0.4 },
  );
  step('subjects');
  const links = neighboursOf(
    details.map(({ title, authors, series }) => ({ title, author: authors[0]!, series })),
    likes,
    shelves,
    subjects,
    { most: MAX_LIKE },
  );
  step('neighbours');

  const entries = details.map((book, at) => ({
    ...book,
    work: book.work.id,
    like: links[at]!.map(([to, strength]): [number, number] => [details[to]!.work.id, strength]),
  }));
  // As many of the others as the file has room for, the likeliest first.
  const size = (count: number) => {
    const catalogue = assemble(
      [...entries.slice(0, rated.length), ...pick(entries, more, rated.length, count)],
      today,
    );
    return { catalogue, bytes: gzipSync(JSON.stringify(catalogue), { level: 6 }).length };
  };
  let best = size(more.length);
  if (best.bytes > mostBytes) {
    let [low, high] = [0, more.length];
    while (high - low > 100) {
      const middle = (low + high) >> 1;
      const tried = size(middle);
      if (tried.bytes > mostBytes) high = middle;
      else [low, best] = [middle, tried];
    }
  }
  step(`${best.catalogue.work.length} books, ${best.bytes} bytes compressed`);
  return {
    catalogue: best.catalogue,
    leftOut,
    how: found.how,
    readers:
      testers === 0
        ? []
        : testReaders(left, ratings, readRatings(await file('to_read')), place, details),
  };
}

/** Of the books from Open Library the `count` with the highest worth. */
function pick<T>(entries: readonly T[], more: readonly More[], from: number, count: number): T[] {
  return more
    .map(({ worth, kind }, at) => ({ at, worth: worth + (kind === 'known' ? 0 : 1) }))
    .sort((a, b) => b.worth - a.worth || a.at - b.at)
    .slice(0, count)
    .map(({ at }) => entries[from + at]!);
}

/** A book that nothing is said about gets the usual genres of its author. */
function fillGenres(details: readonly Details[]): void {
  const usual = new Map<string, Map<Genre, number>>();
  const books = new Map<string, number>();
  for (const { authors, genre } of details) {
    const author = authors[0]!;
    if (genre === 0) continue;
    books.set(author, (books.get(author) ?? 0) + 1);
    const counts = usual.get(author) ?? new Map<Genre, number>();
    usual.set(author, counts);
    for (const each of genresOf(genre)) counts.set(each, (counts.get(each) ?? 0) + 1);
  }
  for (const book of details) {
    if (book.genre !== 0) continue;
    const author = book.authors[0]!;
    const most = [...(usual.get(author) ?? [])].filter(
      ([, count]) => count * 2 >= books.get(author)!,
    );
    book.genre = genreMask(most.map(([genre]) => genre));
  }
}

function testReaders(
  left: ReadonlySet<number>,
  ratings: Ratings,
  toRead: Ratings,
  place: ReadonlyMap<number, number>,
  details: readonly Details[],
): TestReader[] {
  const readers = new Map<number, TestReader>();
  for (const id of [...left].sort((a, b) => a - b)) readers.set(id, { id, ratings: [], later: [] });
  const each = (list: Ratings, add: (reader: TestReader, work: number, at: number) => void) =>
    list.reader.forEach((id, at) => {
      const reader = readers.get(id);
      const book = place.get(list.book[at]!);
      if (reader !== undefined && book !== undefined) add(reader, details[book]!.work.id, at);
    });
  each(ratings, (reader, work, at) => reader.ratings.push([work, ratings.stars[at]!]));
  each(toRead, (reader, work) => reader.later.push(work));
  return [...readers.values()];
}

export type { Rated };

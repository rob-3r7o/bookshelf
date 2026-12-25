// Makes the catalogue, step by step. No Dart counterpart.
import { gzipSync } from 'node:zlib';
import { TITLE_LANGUAGES, type Catalogue } from '../../src/model/discover/catalogue.ts';
import { genresOf, genreMask, type Genre } from '../../src/model/discover/genres.ts';
import { likesOf } from './also-liked.ts';
import { assemble } from './assemble.ts';
import { chooseMore, chooseRated, LeftOut, type More, type Quotas } from './choose.ts';
import { shelfFeatures, subjectFeatures, vectorsOf } from './content.ts';
import {
  detailsOf,
  factsInPlace,
  hasForeignCover,
  mayHaveForeignCover,
  needsEnglishTitle,
  withoutDoubles,
  type Chosen,
  type Details,
  needsOwnFacts,
  titleOf,
  withRatedFacts,
} from './details.ts';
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
import { NAMES } from './by-hand.ts';
import { learnRatings, nameAsShown } from './more-books.ts';
import { isVague, likedOf, neighboursOf } from './neighbours.ts';
import {
  coverEditions,
  EDITIONS_ASKED,
  editionTitles,
  COVERS_ASKED,
  LANGUAGE_CODES,
  mostRead,
  type LanguageCode,
} from './open-library.ts';
import { namedLikeSeries, namesShown, pensOf, withTwoNames } from './pen-names.ts';
import { NewTitles, worksToConfirm, type WaitingTitles } from './new-titles.ts';
import { learn, refreshes, type State } from './state.ts';
import { factsOf, namesOfPeople, WIKIDATA_ASKED, writersOf } from './wikidata.ts';
import { isTranslated, isLatin } from './titles.ts';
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
  /** After so many minutes nothing more is asked that can wait for the next run. */
  minutes?: number;
  quotas?: Quotas;
  /** Works of rated books that need not be looked for: see rated-works.ts. */
  pairs?: ReadonlyMap<number, number>;
  /** The last catalogue: new titles that only one source has wait until the next one. */
  before?: Catalogue | null;
  /** They do not wait, and what waits from before is shown too: for a file that somebody reads. */
  titlesAtOnce?: boolean;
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
  /** Where each book comes from, by its work. */
  sources: Map<number, 'rated' | More['kind']>;
  readers: TestReader[];
  /** New titles that wait, and those that have waited and are shown, by work and language. */
  titles: { waiting: WaitingTitles; letIn: Map<string, string> };
  /** Questions about so many books were put off to the next run. */
  open: number;
}

/** With less of what Wikidata knows, the choice and the titles are too poor for a catalogue. */
const LEAST_KNOWN = 0.8;

/** So many of the most read works are looked at. */
const MOST_READ = 70_000;
/**
 * Compressed. No more than 1,500,000 shall be sent, and one file has 1.4% more or less in it by the
 * version of Node and by the server.
 */
const MOST_BYTES = 1_475_000;
const QUOTAS: Quotas = { known: 8_000, perYear: 450, foreign: 350 };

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
    mostBytes = MOST_BYTES,
    minutes = Infinity,
    quotas = QUOTAS,
    pairs = new Map(),
    before = null,
    titlesAtOnce = false,
    log = () => undefined,
  }: BuildOptions,
): Promise<Built> {
  const thisYear = Number(today.slice(0, 4));
  const started = performance.now();
  const step = (text: string) =>
    log(`${((performance.now() - started) / 1000).toFixed(0).padStart(5)} s  ${text}`);
  /** Each kind of question may only take the time up to a share of the whole. */
  const until = (share: number) => () => performance.now() - started < minutes * 60_000 * share;
  const file = async (name: GoodbooksFile) => {
    const bytes = await goodbooks.bytes(goodbooksUrl(name));
    if (bytes === null) throw new Error(`goodbooks-10k has no ${name}.csv any more`);
    return bytes;
  };
  const refresh = refreshes(state, today);
  const enough = (known: ReadonlyMap<unknown, unknown>, wanted: readonly unknown[]) => {
    const there = wanted.filter((key) => known.has(key)).length;
    if (there < wanted.length * LEAST_KNOWN)
      throw new Error(`Wikidata answered for ${there} of ${wanted.length} only`);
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

  const found = await findWorks(openLibrary, books, index, state, {
    today,
    refresh,
    hasTime: until(0.6),
    pairs,
  });
  let { open } = found;
  const leftOut = new LeftOut();
  const rated = chooseRated(books, found.works, found.doubles, leftOut);
  step(`${found.works.size} works of rated books found, ${rated.length} kept`);

  // Authors by the names of the ratings, then by their own; Wikidata helps with other letters.
  const times = new Map<string, number>();
  for (const { authors, ratings: count } of books)
    times.set(authors[0] ?? '', (times.get(authors[0] ?? '') ?? 0) + count);
  const shown = namesShown(found.authors, times);
  const strange = [...works.values(), ...foreign]
    .flatMap(({ authors }) => authors.slice(0, 1))
    .filter(({ key, name }) => key !== '' && !isLatin(name) && shown({ key, name }) === undefined)
    .map(({ key }) => key);
  const askWriters = (keys: string[]) => writersOf(wikidata, keys);
  const fromWikidata = { today, refresh, size: WIKIDATA_ASKED, hasTime: until(0.8) };
  open += await learn(state.writers, strange, fromWikidata, askWriters);
  const foreignWriters = foreign
    .flatMap(({ authors }) => authors.slice(0, 1).map(({ key }) => key))
    .filter(Boolean);
  open += await learn(state.writers, foreignWriters, fromWikidata, askWriters);
  enough(state.writers, foreignWriters);
  const nameOf = ({ key, name }: { key: string; name: string }) => {
    const known = shown({ key, name });
    if (known !== undefined) return known;
    const own = nameAsShown(isLatin(name) ? name : (state.writers.get(key)?.name ?? ''));
    return NAMES.get(own) ?? own;
  };
  step('authors');

  const refused = new Set(
    [...found.works]
      .filter(([, work]) => !rated.some((one) => one.work === work))
      .map(([, { id }]) => id),
  );
  let more = chooseMore(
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
  const ratedNumbers = rated.map(({ book }) => book.goodreadsWork).filter((id) => id > 0);
  const toConfirm = worksToConfirm(state.waiting, today);
  const unanswered = new Set<number>();
  const ofWorks = {
    again: (work: number) => toConfirm.has(work),
    missed: (works: readonly number[]) => works.forEach((work) => unanswered.add(work)),
  };
  const workOf = new Map(rated.map(({ book, work }) => [book.goodreadsWork, work.id]));
  open += await learn(
    state.ratedFacts,
    ratedNumbers,
    {
      ...fromWikidata,
      again: (id) => toConfirm.has(workOf.get(id)!),
      missed: (ids) => ofWorks.missed(ids.map((id) => workOf.get(id)!)),
    },
    (ids) => factsOf(wikidata, ids, 'goodreads'),
  );
  enough(state.ratedFacts, ratedNumbers);
  const unknown = chosen
    .filter(({ rated: one }) => one === undefined || needsOwnFacts(one, state))
    .map((one) => (one.rated ?? one.more).work.id);
  open += await learn(state.facts, unknown, { ...fromWikidata, ...ofWorks }, (ids) =>
    factsOf(wikidata, ids),
  );
  enough(state.facts, unknown);
  // The editions learned from here on are in both.
  const told = withRatedFacts(rated, state);
  step('facts of Wikidata');
  more = namedLikeSeries(more, rated, told);
  open += await learn(state.people, withTwoNames(rated), fromWikidata, (keys) =>
    namesOfPeople(wikidata, keys),
  );
  const pens = pensOf(rated, told, nameOf);
  step(`${pens.length} pen names: ${pens.map((pair) => pair.join(' = ')).join(' · ')}`);
  open += await learn(
    state.covers,
    chosenWorks.filter(mayHaveForeignCover).map(({ coverEdition }) => coverEdition),
    { today, refresh, size: COVERS_ASKED, hasTime: until(1) },
    (editions) => coverEditions(openLibrary, editions),
  );
  step('editions of the covers');
  for (const language of ['en', ...TITLE_LANGUAGES] as LanguageCode[]) {
    const wanted = chosen.filter((one) => {
      const { work } = one.rated ?? one.more;
      if (!work.languages.includes(LANGUAGE_CODES[language])) return false;
      if (language === 'en') return needsEnglishTitle(one, told) || hasForeignCover(work, told);
      return !isTranslated(titleOf(one, told) ?? work.title, told.facts.get(work.id), language);
    });
    open += await learn(
      state.editions[language],
      wanted.map((one) => (one.rated ?? one.more).work.id),
      { today, refresh, size: EDITIONS_ASKED, hasTime: until(1), ...ofWorks },
      (ids) => editionTitles(openLibrary, ids, language),
    );
    step(`${wanted.length} titles in "${language}"`);
  }

  // The likeliest first: the last ones are left out if the file becomes too large.
  const all = withoutDoubles(
    [
      ...rated.map((one) => ({ rated: one })),
      ...more
        .sort((a, b) => rankOf(b) - rankOf(a) || a.work.id - b.work.id)
        .map((one) => ({ more: one })),
    ],
    told,
    leftOut,
  );
  const known = all.flatMap(({ rated: one }) => (one === undefined ? [] : [one]));
  const others = all.flatMap(({ more: one }) => (one === undefined ? [] : [one]));
  const newTitles = new NewTitles({
    before: titlesAtOnce ? null : before,
    waiting: state.waiting,
    today,
    unanswered,
  });
  const details = detailsOf(all, factsInPlace(all, told), {
    newTitles,
    thisYear,
    ratingsOf: learnRatings(known, thisYear),
    leftOut,
  });
  fillGenres(details);

  const left = readersLeftOut(ratings, testers);
  const place = new Map<number, number>();
  known.forEach(({ book, doubles }, at) => {
    for (const { id } of [book, ...doubles]) place.set(id, at);
  });
  const liked = likedOf(
    likesOf(
      ratings,
      known.length,
      (book) => place.get(book) ?? -1,
      (reader) => left.has(reader),
    ),
  );
  step('what the readers of each book like');
  const shelfList = all.map(({ rated: one }) => (one ? shelfFeatures(one.book.shelves) : []));
  const subjectList = details.map(({ work, authors, genre }) =>
    subjectFeatures(work.subjects, authors[0]!, genresOf(genre)),
  );

  const foreigners = new Set(
    others.flatMap(({ kind, work }) => (kind === 'foreign' ? [work.id] : [])),
  );

  /** The catalogue with `count` of the others. */
  const make = (count: number) => {
    const books = details.slice(0, known.length + count);
    const subjects = vectorsOf(subjectList.slice(0, books.length), { least: 2, mostShare: 0.4 });
    const links = neighboursOf(
      books.map(({ title, authors, readers, series, genre, work }, at) => ({
        title,
        author: authors[0]!,
        readers,
        series,
        vague: isVague(genre, subjects.features[at]!.length, foreigners.has(work.id)),
      })),
      liked,
      vectorsOf(shelfList.slice(0, books.length)),
      subjects,
    );
    const withTitles = (titlesOf: (book: Details) => Details['titles']) =>
      assemble(
        books.map((book, at) => ({
          ...book,
          titles: titlesOf(book),
          work: book.work.id,
          like: links[at]!.map(([to, strength]) => [books[to]!.work.id, strength]),
        })),
        today,
        pens,
      );
    const catalogue = withTitles((book) => book.titles);
    // With the titles that wait: else other books would take their room, and go when they come.
    const whole = withTitles((book) => book.allTitles ?? book.titles);
    const bytes = gzipSync(JSON.stringify(whole), { level: 6 }).length;
    step(`${books.length} books are ${bytes} bytes compressed`);
    return { count, catalogue, bytes };
  };
  let made = make(others.length);
  while (made.bytes > mostBytes && made.count > 0) {
    // All books take about the same room; the rated ones stay.
    const fitting = (known.length + made.count) * (mostBytes / made.bytes) * 0.99;
    made = make(Math.max(0, Math.floor(fitting) - known.length));
  }
  const sources: Built['sources'] = new Map(known.map(({ work }) => [work.id, 'rated']));
  for (const { kind, work } of others.slice(0, made.count)) sources.set(work.id, kind);
  const titles = newTitles.result(new Set(made.catalogue.work));
  state.waiting = titles.waiting;
  return {
    catalogue: made.catalogue,
    titles,
    leftOut,
    how: found.how,
    sources,
    open,
    readers:
      testers === 0
        ? []
        : testReaders(left, ratings, readRatings(await file('to_read')), place, details),
  };
}

/** New books and those of other languages were chosen with a measure of their own. */
const rankOf = ({ kind, worth }: More) => worth + (kind === 'known' ? 0 : 1);

/** Whether a book is for children has to be said of the book itself: many write for both. */
const NEVER_GUESSED: ReadonlySet<Genre> = new Set(['children', 'youngadult']);
const LEAST_AGREEING = 3;

/**
 * A book that nothing is said about gets the usual genres of its author, if three books agree. By the
 * number at Open Library: two authors may have one name.
 */
export function fillGenres(
  details: readonly { work: Pick<Work, 'authors'>; authors: string[]; genre: number }[],
): void {
  const usual = new Map<string, Map<Genre, number>>();
  const books = new Map<string, number>();
  const keyOf = ({ work, authors }: (typeof details)[number]) =>
    work.authors[0]?.key || authors[0]!;
  for (const book of details) {
    if (book.genre === 0) continue;
    const author = keyOf(book);
    books.set(author, (books.get(author) ?? 0) + 1);
    const counts = usual.get(author) ?? new Map<Genre, number>();
    usual.set(author, counts);
    for (const each of genresOf(book.genre)) counts.set(each, (counts.get(each) ?? 0) + 1);
  }
  const guessed = details.map((book) => {
    const author = keyOf(book);
    const most = [...(usual.get(author) ?? [])].filter(
      ([genre, count]) =>
        count >= LEAST_AGREEING && count * 2 >= books.get(author)! && !NEVER_GUESSED.has(genre),
    );
    return genreMask(most.map(([genre]) => genre));
  });
  details.forEach((book, at) => {
    if (book.genre === 0) book.genre = guessed[at]!;
  });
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

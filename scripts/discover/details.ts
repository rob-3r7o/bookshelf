// What the catalogue says about each of its books, put together from all the sources.
// No Dart counterpart.
import { TITLE_LANGUAGES, type TitleLanguage } from '../../src/model/discover/catalogue.ts';
import {
  plainText,
  surnameOf,
  titleKey,
  titleSegments,
} from '../../src/model/discover/text-key.ts';
import { genreMask } from '../../src/model/discover/genres.ts';
import type { LeftOut, More, Rated } from './choose.ts';
import { genresOfSubjects } from '../../src/model/discover/subject-genres.ts';
import { genresOfShelves } from './genre-table.ts';
import { seriesName, splitSeries, type RatedBook } from './goodbooks.ts';
import { SEVERAL } from './match.ts';
import { bookKey, VOLUMES, firstYear } from './more-books.ts';
import type { NewTitles } from './new-titles.ts';
import type { State } from './state.ts';
import {
  cleanTitle,
  isLatin,
  languagesOf,
  plainTitle,
  shortTitle,
  translatedTitles,
  isTranslated,
  type Translations,
} from './titles.ts';
import {
  AUTHORS,
  NO_COVER,
  NOT_THEIR_GENRES,
  NOT_THEIR_FACTS,
  TITLES,
  TRANSLATIONS,
  WRONG_TITLES,
  YEARS,
} from './by-hand.ts';
import { isCrude, isFit } from './guard.ts';
import type { Facts } from './wikidata.ts';
import type { Work } from './work-doc.ts';

export interface Details {
  work: Work;
  title: string;
  authors: string[];
  year: number;
  pages: number;
  cover: number;
  /** Bit mask of genres.ts. */
  genre: number;
  /** 0 to 99, not rounded. */
  readers: number;
  /** `key` tells series of the same name apart. */
  series: { key: string; name: string; number: number } | null;
  titles: Partial<Record<TitleLanguage, string>>;
  /** With those that wait to be shown; left out when none can wait. */
  allTitles?: Partial<Record<TitleLanguage, string>>;
  also: string[];
}

/** A rated book or one of the others: exactly one of the two is given. */
export type Chosen = { rated: Rated; more?: undefined } | { more: More; rated?: undefined };

export const authorOf = ({ rated, more }: Chosen): string =>
  rated?.book.authors[0] ?? more?.author ?? '';

/** 500 ratings on Goodreads are 0, five million are 99. */
export const readersOf = (logRatings: number): number =>
  Math.min(99, Math.max(0, ((logRatings - 2.7) / 4) * 99));

const LONGEST = 5000;
/** Libraries count the pages before the first chapter, or the parts of a recording. */
const SHORTEST = 20;
const THIN = genreMask(['children', 'comics']);

/** 0 when the number cannot be that of a book of such a kind. */
export const pagesOf = (pages: number, genre: number): number =>
  pages > LONGEST || (pages < SHORTEST && (genre & THIN) === 0) ? 0 : pages;

const CODES: Readonly<Record<string, string>> = { ita: 'it', ger: 'de', fre: 'fr', spa: 'es' };

/** "Untitled", "Untitled Gamache #18": announced, and without a title so far. */
const NOT_YET = /^(?:untitled|unti(?:tled)?\b.*\d)$/i;

/** All the titles that Wikidata and the Wikipedias have for a work. */
const titlesIn = (facts: Facts | null | undefined): string[] => [
  ...Object.values(facts?.labels ?? {}),
  ...Object.values(facts?.articles ?? {}),
];

/** What Wikidata and Open Library's English edition call a work. */
const englishNames = (work: Work, state: State): string[] =>
  [state.facts.get(work.id)?.labels.en, state.editions.en.get(work.id)?.title].filter(
    (title): title is string =>
      title !== undefined &&
      title !== '' &&
      isLatin(title) &&
      isFit(title) &&
      // "Thumbelina/Minibook/Cassette/Rabbit Ears"
      !/\/\p{L}.*\/\p{L}/u.test(title),
  );

/** Whether a rated book has the title of an English edition: most have. */
export const isInEnglish = ({ language, title }: RatedBook): boolean =>
  (language === '' || language.startsWith('en')) && isLatin(title);

/** Whether the work's own title is English beyond doubt: Open Library often files it under another. */
const hasEnglishTitle = ({ title }: Work): boolean =>
  !/[^ -~’–—…]/.test(title) && languagesOf(title).join() === 'en';

const MONTHS =
  'january|february|march|april|may|june|july|august|september|october|november|december';
const DATE = new RegExp(String.raw`\b(?:\d{4}|${MONTHS})\b`, 'gi');

/**
 * Not "Untitled", an ISBN, nor the author's name with or without a date: "Sandra Brown 2023". Such a
 * title is only good enough where no other is known.
 */
function saysWhich({ title, authors }: Work, name: string): boolean {
  if (NOT_YET.test(title) || !isFit(title)) return false;
  const words = plainText(title.replace(DATE, ''));
  if (authors.some((author) => plainText(author.name) === words)) return false;
  // "Reacher 30", but not "Catch 22", which its editions are called as well.
  return !/^\p{L}+ \d{1,2}$/u.test(title) || sharesWord(title, name);
}

/** Whether two titles have a word in common that is more than "the" or "of". */
function sharesWord(one: string, other: string): boolean {
  const words = new Set(
    plainText(one)
      .split(' ')
      .filter((word) => word.length > 3),
  );
  return plainText(other)
    .split(' ')
    .some((word) => words.has(word));
}

/** Whether the title of an English edition decides what the book is called. */
export const needsEnglishTitle = ({ rated, more }: Chosen, state: State): boolean =>
  rated !== undefined
    ? !isInEnglish(rated.book)
    : more.kind !== 'foreign' &&
      !hasEnglishTitle(more.work) &&
      !isLatin(state.facts.get(more.work.id)?.labels.en ?? '');

/**
 * Whether the cover may be the one of a translation. Of works that are only in English it is not,
 * and those that were never translated into English have no other.
 */
export const mayHaveForeignCover = ({ coverEdition, languages }: Work): boolean =>
  coverEdition !== 0 && languages.length > 1 && languages.includes('eng');

/** Whether the cover that Open Library has for the work is the one of a translation. */
export function hasForeignCover(work: Work, state: State): boolean {
  const edition = mayHaveForeignCover(work) ? state.covers.get(work.coverEdition) : null;
  if (!edition) return false;
  if (edition.languages.length > 0) return !edition.languages.includes('eng');
  // Nobody says: the title does, when it is not the work's own ("Archangel's Kiss" may be French).
  const nameOf = (title: string) => titleKey(splitSeries(title).title);
  return !languagesOf(edition.title).includes('en') && nameOf(edition.title) !== nameOf(work.title);
}

/**
 * The cover that readers of Open Library chose for the work is the best known one, mostly. Those of
 * the English editions are often title pages and library bindings, but better than a translation.
 */
const coverOf = (work: Work, state: State): number =>
  NO_COVER.has(work.id)
    ? 0
    : (hasForeignCover(work, state) && state.editions.en.get(work.id)?.cover) || work.cover;

/**
 * The title that the catalogue shows: the English one, or for books that were never translated the
 * one in one of the four other languages. Null when there is neither.
 */
export function titleOf(one: Chosen, state: State): string | null {
  const { rated, more } = one;
  const clean = (title: string, english: boolean) => cleanTitle(title, english, authorOf(one));
  const byHand = TITLES.get((rated ?? more).work.id);
  if (byHand !== undefined) return byHand;
  if (rated !== undefined) {
    const { book, work } = rated;
    if (isInEnglish(book)) return plainTitle(book.title);
    const [first] = englishNames(work, state);
    if (first !== undefined) return clean(first, true);
    return isLatin(book.title) && book.language in CODES ? plainTitle(book.title) : null;
  }
  const { work, kind } = more;
  if (kind === 'foreign') return isFit(work.title) ? clean(work.title, false) : null;
  // Open Library often files a work under a title in another language.
  const own = clean(work.title, true);
  const names = englishNames(work, state).filter((title) => !NOT_YET.test(title));
  if (names.length > 0 && !saysWhich(work, names[0]!)) return clean(names[0]!, true);
  if (!isFit(work.title) && work.editions < 5) return null;
  const languages = languagesOf(work.title);
  const isPlain = !/[^ -~’–—…]/.test(work.title);
  if (names.some((title) => titleKey(title) === titleKey(own))) return own;
  if (hasEnglishTitle(work)) return own;
  const [first] = names;
  // Somebody has entered a translation as English: "Jeu De Massacres" for "Murder Games".
  const isTranslation =
    first !== undefined &&
    more.words?.areIn(work.title) === true &&
    !more.words.areIn(first) &&
    languagesOf(first).join() !== 'en' &&
    !sharesWord(work.title, first);
  if (first !== undefined && !isTranslation) return clean(first, true);
  if (isTranslation) return own;
  return isPlain && languages.includes('en') && work.languages.includes('eng') ? own : null;
}

/** "The Millennium Trilogy", "Dork Diaries Collection", "The Magic Tree House Collection #1" */
const SET =
  /^(?:the )?(?:great |complete )?(.+?)[ -](?:trilogy|trilogie|collection|quartet|novels)(?: #\d+)?$/i;

/**
 * Without the books that have no title to show, and those that turn out to be the same now that
 * more titles are known: "Indigno de ser humano" is the Spanish "No Longer Human". The first of
 * them stays; the readers of a rated one count for it.
 */
export function withoutDoubles(
  chosen: readonly Chosen[],
  state: State,
  leftOut: LeftOut,
): Chosen[] {
  const kept: Chosen[] = [];
  const shown = new Map<string, Chosen>();
  const called = new Set<string>();
  /** Titles and series of the books so far: those that more people read come first. */
  const known = new Set<string>();
  for (const one of chosen) {
    const { rated } = one;
    const { work } = rated ?? one.more;
    const title = titleOf(one, state);
    if (title === null || titleKey(title) === '') {
      leftOut.add(`${rated ? 'rated' : 'other'}: no English title`, work.title);
      continue;
    }
    // "Harry Potter" is a box only by the title of its English edition.
    if (!rated && (SEVERAL.test(title) || VOLUMES.test(title))) {
      leftOut.add('other: several books', title);
      continue;
    }
    const author = authorOf(one);
    if (NOT_YET.test(title)) {
      leftOut.add(`${rated ? 'rated' : 'other'}: no title yet`, title);
      continue;
    }
    // "The Broken Earth Trilogy: The Fifth Season, The Obelisk Gate, The Stone Sky"
    const set = SET.exec(title.split(': ')[0]!)?.[1];
    // "The New York Trilogy" stays: it is better known than any of its parts.
    if (set !== undefined && known.has(`${seriesKey(set)}|${surnameOf(author)}`)) {
      leftOut.add(`${rated ? 'rated' : 'other'}: several volumes`, title);
      continue;
    }
    const key = bookKey(title, author);
    const other = shown.get(key);
    if (other !== undefined || (!rated && called.has(key))) {
      leftOut.add(`${rated ? 'rated' : 'other'}: a double`, title);
      if (rated) other?.rated?.doubles.push(rated.book, ...rated.doubles);
      continue;
    }
    kept.push(one);
    shown.set(key, one);
    const series = rated ? rated.book.series : seriesOf(work, state);
    for (const name of [title, series?.name ?? ''])
      if (name !== '') known.add(`${seriesKey(name)}|${surnameOf(author)}`);
    // Open Library has a book of Richard Bachman under Stephen King as well.
    for (const { name } of rated?.work.authors.slice(0, 2) ?? []) called.add(bookKey(title, name));
    // "Alice in Wonderland" by Jane Carruth and Lewis Carroll is also his.
    for (const name of rated?.book.authors.slice(1) ?? []) called.add(bookKey(title, name));
    const editions = TITLE_LANGUAGES.map(
      (language) => state.editions[language].get(work.id)?.title,
    );
    for (const name of [...titlesIn(state.facts.get(work.id)), ...editions])
      if (name !== undefined) called.add(bookKey(plainTitle(name), author));
  }
  return kept;
}

/** Whether one of the titles that Wikidata has for a rated book is like one that the book has. */
function isAbout({ book, work }: Rated, facts: Facts): boolean {
  const own = [book.title, book.original, work.title, ...work.others].filter(Boolean);
  return titlesIn(facts).some((said) =>
    own.some((title) => titleKey(title) === titleKey(said) || sharesWord(title, said)),
  );
}

/** Whether Wikidata has to be asked by Open Library's number as well. */
export function needsOwnFacts(one: Rated, state: State): boolean {
  const said = state.ratedFacts.get(one.book.goodreadsWork);
  if (!said || !isAbout(one, said)) return true;
  return TITLE_LANGUAGES.some((language) => !isTranslated(one.book.title, said, language));
}

/**
 * `said` with the titles that only the other item has. Some items are hardly more than a number. The
 * other one must have the same English title: that of the second volume may be about the first.
 */
function completed({ book }: Rated, said: Facts, other: Facts): Facts {
  const own = [book.title, said.labels.en ?? ''].map((title) => titleKey(plainTitle(title)));
  if (!own.includes(titleKey(plainTitle(other.labels.en ?? '')) || '-')) return said;
  const [labels, articles] = [{ ...said.labels }, { ...said.articles }];
  for (const language of TITLE_LANGUAGES) {
    if (isTranslated(book.title, said, language) || !isTranslated(book.title, other, language))
      continue;
    const [label, article] = [other.labels[language], other.articles?.[language]];
    if (label !== undefined) labels[language] = label;
    if (article !== undefined) articles[language] = article;
  }
  return { ...said, labels, articles };
}

/**
 * What Wikidata says of a rated book by Goodreads' number goes before what it says by the one of Open
 * Library: there many a well-known book has several works, and the item has the number of another.
 * Only where no title is the book's ("The Pillars of the Earth" had those of a Spanish novel) and the
 * other item has one, that is taken. "The Bat" for "Flaggermusmannen" is right, and stays.
 */
export function withRatedFacts(rated: readonly Rated[], state: State): State {
  const facts = new Map(state.facts);
  for (const one of rated) {
    const { id } = one.work;
    const said = state.ratedFacts.get(one.book.goodreadsWork);
    const other = state.facts.get(id);
    if (!said) continue;
    const isRight = isAbout(one, said);
    if (!other || !isAbout(one, other)) facts.set(id, said);
    else if (isRight) facts.set(id, completed(one, said, other));
  }
  for (const id of NOT_THEIR_FACTS.keys()) facts.set(id, null);
  return { ...state, facts };
}

/**
 * Now and then Wikidata's item of one book has the number of another: all it says of "Dune" stood at
 * "Dune Messiah". What bears the title of another book of the author is about that one.
 */
export function factsInPlace(chosen: readonly Chosen[], state: State): State {
  const own = new Map<string, Work>();
  const titles = chosen.map((one) => titleKey(titleOf(one, state) ?? ''));
  const keyOf = (title: string, one: Chosen) => `${title}|${surnameOf(authorOf(one))}`;
  chosen.forEach((one, at) => own.set(keyOf(titles[at]!, one), (one.rated ?? one.more).work));
  const facts = new Map(state.facts);
  const moved: [Work, Facts][] = [];
  chosen.forEach((one, at) => {
    const { work } = one.rated ?? one.more;
    const said = state.facts.get(work.id);
    const name = titleKey(plainTitle(said?.labels.en ?? ''));
    if (!said || name === '' || name === titles[at] || name === titleKey(work.title)) return;
    const owner = own.get(keyOf(name, one));
    if (owner === undefined || owner === work) return;
    facts.set(work.id, null);
    moved.push([owner, said]);
  });
  for (const [owner, said] of moved) if (!facts.get(owner.id)) facts.set(owner.id, said);
  return { ...state, facts };
}

/** Dates of Wikidata are now and then those of a later edition, Open Library's of anything. */
function yearOf(work: Work, dense: number, known: number | null | undefined, now: number): number {
  if (known === null || known === undefined || known > now + 1) return dense;
  if (dense === 0 || known <= dense) return known;
  const before = work.years.filter((year) => year >= dense && year < known);
  return new Set(before).size >= 2 || known - dense <= 3 ? dense : known;
}

const SERIES_WORD =
  /\s+(?:trilogy|series|saga|cycle|quartet|quintet|duology|chronicles|novels|books)$/i;
export const seriesKey = (name: string) => titleKey(seriesName(name).replace(SERIES_WORD, ''));

/** Series under the names of the ratings, and one name for each whoever mentions it. */
export class SeriesNames {
  private readonly names = new Map<string, string>();

  /** Series of the same name by other authors are others: "Legacy" is the name of several. */
  place(name: string, author: string, number: number) {
    const key = `${seriesKey(name)}|${surnameOf(author)}`;
    if (!this.names.has(key)) this.names.set(key, seriesName(name));
    return { key, name: this.names.get(key)!, number };
  }
}

/** Lists that Wikidata also calls series: "Le Monde's 100 Books of the Century". */
const NO_SERIES =
  /\b(?:books of the century|great books|penguin|classics|library|bibliothek|collection|editions?|list of|everyman|modern library|world's classics|suhrkamp|gallimard|urania)\b/i;

export interface DetailOptions {
  thisYear: number;
  /** Logarithm of the ratings a book of Open Library would have on Goodreads. */
  ratingsOf: (more: More) => number;
  /** Gets the texts that are not fit to be shown. */
  leftOut?: Pick<LeftOut, 'add'>;
  /** Holds back what nobody has confirmed. */
  newTitles?: NewTitles;
}

export function detailsOf(
  chosen: readonly Chosen[],
  state: State,
  { thisYear, ratingsOf, leftOut = { add: () => undefined }, newTitles }: DetailOptions,
): Details[] {
  const series = new SeriesNames();
  // The names of the ratings first: the others follow them.
  for (const { rated } of chosen)
    if (rated?.book.series) series.place(rated.book.series.name, rated.book.authors[0] ?? '', 0);

  const titleOrOwn = (one: Chosen) => titleOf(one, state) ?? (one.rated ?? one.more).work.title;
  /** How often each short title is used by an author: "Batman" is no name for one of many. */
  const short = new Map<string, number>();
  const authorsOf = (one: Chosen) => one.rated?.book.authors ?? [authorOf(one)];
  for (const one of chosen) {
    const title = titleOrOwn(one).split(/\s*[:(]/)[0]!;
    for (const key of new Set(authorsOf(one).map((author) => bookKey(title, author))))
      short.set(key, (short.get(key) ?? 0) + 1);
  }

  const list = chosen.map((one): Details => {
    const { rated, more } = one;
    const work = (rated ?? more).work;
    const facts = state.facts.get(work.id);
    const others = new Set(
      [work.title, ...work.others, facts?.labels.en ?? ''].map((other) =>
        titleKey(splitSeries(other).title),
      ),
    );
    const details = {
      work,
      title: shortTitle(
        titleOrOwn(one),
        (text) => others.has(titleKey(text)),
        (text) => authorsOf(one).some((author) => (short.get(bookKey(text, author)) ?? 0) > 1),
      ),
      cover: coverOf(work, state),
      pages: work.pages,
      titles: {},
      also: [],
    };
    if (rated !== undefined) {
      const { book } = rated;
      const author = book.authors[0] ?? '';
      return {
        ...details,
        authors: [...(AUTHORS.get(work.id) ?? coAuthors(book.authors, work))],
        year:
          book.year !== 0
            ? book.year
            : yearOf(work, firstYear(work, thisYear), facts?.year, thisYear),
        genre: genresOfShelves(book.shelves).mask,
        readers: readersOf(Math.log10(Math.max(1, book.ratings))),
        series:
          book.series === null || book.series.last > book.series.first
            ? null
            : series.place(book.series.name, author, book.series.first),
      };
    }
    const place = seriesOf(work, state);
    return {
      ...details,
      authors: [more.author],
      year: yearOf(work, more.year, facts?.year, thisYear),
      genre: genresOfSubjects(work.subjects, work.pages).mask,
      readers: readersOf(ratingsOf(more)),
      series: place === null ? null : series.place(place.name, more.author, place.number),
    };
  });
  for (const book of list) {
    book.pages = pagesOf(book.pages, book.genre);
    book.year = YEARS.get(book.work.id) ?? book.year;
    book.genre &= ~genreMask(NOT_THEIR_GENRES.get(book.work.id) ?? []);
  }
  if (newTitles) keepOldTitles(list, chosen, state, newTitles);
  // Mostly these are translations of the title. Somebody should have a look at them all the same.
  list.forEach(({ work, title }, at) => {
    const label = state.facts.get(work.id)?.labels.en ?? '';
    const isSure =
      chosen[at]!.rated !== undefined || TITLES.has(work.id) || sharesWord(label, title);
    if (!isSure && !sharesWord(work.title, title) && titleKey(work.title) !== titleKey(title))
      leftOut.add('titles: of one edition', `${work.title} → ${title}`);
  });
  addTitles(list, chosen, state, leftOut, newTitles);
  return list;
}

/**
 * Who read a book aloud or translated it. The ratings do not say what somebody did, but their file is of
 * 2017 and stays as it is: these are all of them that Open Library has as authors as well.
 */
const NOT_AUTHORS: ReadonlySet<string> = new Set([
  // Narrators.
  'Angela Dawe',
  'MacLeod Andrews',
  'Orlagh Cassidy',
  // Translators.
  'Alison Layland',
  'Anthea Bell',
  'Denys Johnson-Davies',
  'Gregory Rabassa',
  'Juan Mascaró',
  'K.A. Yoshida',
  'Margaret Jull Costa',
  'Paulette Møller',
  'Philip Gabriel',
]);

/**
 * Those of the ratings' names that Open Library also has as authors: not the translators, nor the same
 * name again in other letters.
 */
function coAuthors(names: readonly string[], work: Work): string[] {
  const letters = (name: string) => name.toLowerCase().replace(/[^\p{L}]/gu, '');
  const known = new Set(work.authors.map(({ name }) => letters(name)));
  const isAuthor = (name: string) =>
    known.has(letters(name)) && isLatin(name) && !NOT_AUTHORS.has(name);
  return names.filter((name, at) => at === 0 || isAuthor(name)).slice(0, 3);
}

export function seriesOf(work: Work, state: State): { name: string; number: number } | null {
  const facts = state.facts.get(work.id);
  const inTitle = [work.title, ...work.others, state.editions.en.get(work.id)?.title ?? '']
    .map((title) => splitSeries(title).series)
    .find((place) => place !== null);
  const places = [
    inTitle && inTitle.first === inTitle.last
      ? { name: inTitle.name, number: inTitle.first }
      : null,
    facts?.series ?? null,
    work.series !== null && work.series.number !== null
      ? { name: work.series.name, number: work.series.number }
      : null,
  ];
  return places.find((place) => place !== null && !NO_SERIES.test(place.name)) ?? null;
}

const fitOnly = <Key extends string>(
  titles: Partial<Record<Key, string>>,
  unfit: ReadonlySet<string>,
): Partial<Record<Key, string>> =>
  Object.fromEntries(
    Object.entries(titles).filter(([, title]) => !unfit.has(title as string)),
  ) as Partial<Record<Key, string>>;

/** Whether a source has this title, with or without what stands behind it. */
const says = (source: string | undefined, title: string): boolean =>
  source !== undefined &&
  `${titleKey(plainTitle(splitSeries(source).title))} `.startsWith(`${titleKey(title)} `);

/** The title of a book that is there already changes when two sources agree, or in the next catalogue. */
function keepOldTitles(
  list: readonly Details[],
  chosen: readonly Chosen[],
  state: State,
  newTitles: NewTitles,
): void {
  const keysOf = ({ authors }: Details, title: string) =>
    authors.map((author) => bookKey(title, author));
  const taken = new Set(list.flatMap((book) => keysOf(book, book.title)));
  list.forEach((book, at) => {
    const { work, title } = book;
    const { rated } = chosen[at]!;
    if (!newTitles.had(work.id) || TITLES.has(work.id) || (rated && isInEnglish(rated.book)))
      return;
    const sources = [
      [work.title],
      titlesIn(state.facts.get(work.id)),
      [state.editions.en.get(work.id)?.title],
    ];
    const sure = sources.filter((names) => names.some((name) => says(name, title))).length >= 2;
    const old = newTitles.choose(work.id, 'en', title, sure) ?? title;
    // Another book of the author may be called so by now.
    if (old === title || keysOf(book, old).some((key) => taken.has(key))) return;
    book.title = old;
  });
}

/** Titles in the four languages and further names, none of them a title of another book. */
function addTitles(
  list: readonly Details[],
  chosen: readonly Chosen[],
  state: State,
  leftOut: Pick<LeftOut, 'add'>,
  newTitles?: NewTitles,
): void {
  /** Whose title it is, by the author: -1 when several claim it. */
  const owners = new Map<string, number>();
  const own = (title: string, author: string, work: number, sure: boolean) => {
    const key = `${titleKey(title)}|${surnameOf(author)}`;
    const other = owners.get(key);
    if (other === undefined || (sure && other !== work)) owners.set(key, work);
    else if (!sure && other !== work) owners.set(key, -1);
  };
  for (const book of list) {
    for (const title of titlesIn(state.facts.get(book.work.id)))
      own(title, book.authors[0]!, book.work.id, false);
  }
  for (const book of list) own(book.title, book.authors[0]!, book.work.id, true);
  const ownerOf = (key: string, surname: string) => owners.get(`${key}|${surname}`);
  const unfit = new Set<string>();
  // Two works with an edition of the same title: nobody knows whose it is.
  const claims = new Map<string, number>();
  const claimOf = (book: Details, language: TitleLanguage, title: string) =>
    `${language}|${bookKey(plainTitle(title), book.authors[0]!)}`;
  const editionsOf = ({ work }: Details) =>
    TITLE_LANGUAGES.flatMap((language) => {
      const edition = state.editions[language].get(work.id);
      return edition && !unfit.has(edition.title) ? [{ language, edition }] : [];
    });
  // One person can change what stands at one edition. What is not fit is dropped, and not the book.
  for (const { title, work } of list) {
    const { labels = {}, articles = {} } = state.facts.get(work.id) ?? {};
    const editions = TITLE_LANGUAGES.map(
      (language) => state.editions[language].get(work.id)?.title,
    );
    for (const text of [...Object.values(labels), ...Object.values(articles)])
      if (!isFit(text, title)) unfit.add(text);
    for (const text of editions)
      if (text !== undefined && (!isFit(text, title) || (isCrude(text) && !isCrude(title))))
        unfit.add(text);
    const said = [...Object.values(labels), ...Object.values(articles), ...editions];
    for (const text of new Set(said))
      if (text !== undefined && unfit.has(text))
        leftOut.add('titles: not fit', `${title}: ${text}`);
  }
  for (const book of list)
    for (const { language, edition } of editionsOf(book)) {
      const claim = claimOf(book, language, edition.title);
      claims.set(claim, (claims.get(claim) ?? 0) + 1);
    }

  list.forEach((book, at) => {
    const { work } = book;
    const { labels = {}, articles } = state.facts.get(work.id) ?? {};
    const surname = surnameOf(book.authors[0]!);
    const original = chosen[at]!.rated?.book.original ?? '';
    book.titles = translatedTitles(
      { work: work.id, surname, author: book.authors[0]!, title: book.title },
      withoutWrong(work.id, {
        labels: fitOnly(labels, unfit),
        articles: fitOnly(articles ?? {}, unfit),
        original,
        editions: Object.fromEntries(
          editionsOf(book).flatMap(({ language, edition }) =>
            claims.get(claimOf(book, language, edition.title)) === 1 ? [[language, edition]] : [],
          ),
        ),
      }),
      ownerOf,
    );
    for (const [language, title] of Object.entries(TRANSLATIONS.get(work.id) ?? {}))
      if (title === null) delete book.titles[language as TitleLanguage];
      else book.titles[language as TitleLanguage] = title;
    const rated = chosen[at]!.rated;
    const own = titleKey(book.title);
    const sure = [
      ...(rated === undefined ? [] : [original, ...rated.doubles.map(({ title }) => title)]),
      labels.en ?? '',
    ];
    /**
     * What only Open Library says may be about another book: "The Far Side Gallery 4", "Eva Luna
     * racconta", "Hunter's Moon". In another language nobody can tell by the words.
     */
    const isOfThisBook = (name: string) => {
      const key = titleKey(name);
      if (sure.some((title) => titleKey(title) === key)) return true;
      if (key.startsWith(`${own} `)) return false;
      return sharesWord(name, book.title) || !languagesOf(name).includes('en');
    };
    const guessed = [
      splitSeries(work.title).title,
      state.editions.en.get(work.id)?.title ?? '',
    ].filter((name) => name === work.title || isOfThisBook(plainTitle(name)));
    book.also = [...sure, ...guessed]
      .filter((name) => name !== '' && isFit(name))
      .map((name) => plainTitle(name))
      .filter((name) => {
        const key = titleKey(name);
        const owner = ownerOf(key, surname);
        if (key === own || !isLatin(name) || (owner !== undefined && owner !== work.id))
          return false;
        // The finder looks at the first part anyway: "The Lean Startup: How Today's Entrepreneurs …"
        const [head, next] = titleSegments(name);
        return next === undefined || head!.key !== own || next.number !== null;
      });
  });
  keepOwnNames(list);
  if (!newTitles) return;
  holdNewTranslations(list, chosen, state, newTitles);
  // One of the last catalogue may be that of another book now.
  keepOwnNames(list);
}

/** What the sources say, but for the titles that somebody has found to be wrong. */
function withoutWrong(work: number, said: Translations): Translations {
  const wrong = WRONG_TITLES.get(work);
  if (wrong === undefined) return said;
  const keyOf = (title: string) => titleKey(plainTitle(title));
  const right = { ...said, labels: { ...said.labels }, articles: { ...said.articles } };
  right.editions = { ...said.editions };
  for (const language of TITLE_LANGUAGES) {
    if (wrong[language] === undefined) continue;
    const isWrong = (title = '') => keyOf(title) === keyOf(wrong[language]!);
    if (isWrong(right.labels[language])) delete right.labels[language];
    if (isWrong(right.articles[language])) delete right.articles[language];
    if (isWrong(right.editions[language]?.title)) delete right.editions[language];
    if (isWrong(right.original)) right.original = '';
  }
  return right;
}

/** Few change the title of an article, and it is seen at once. The ratings stay as they are. */
function holdNewTranslations(
  list: readonly Details[],
  chosen: readonly Chosen[],
  state: State,
  newTitles: NewTitles,
): void {
  list.forEach((book, at) => {
    const { work } = book;
    const { labels = {}, articles } = state.facts.get(work.id) ?? {};
    const byHand = TRANSLATIONS.get(work.id) ?? {};
    book.allTitles = { ...book.titles };
    for (const language of TITLE_LANGUAGES) {
      const title = book.titles[language];
      if (title === undefined) continue;
      const isIt = (other: string | undefined) => says(other, title);
      const sure =
        language in byHand ||
        isIt(articles?.[language]) ||
        isIt(chosen[at]!.rated?.book.original) ||
        (isIt(labels[language]) && isIt(state.editions[language].get(work.id)?.title));
      const shown = newTitles.choose(work.id, language, title, sure);
      if (shown === undefined) delete book.titles[language];
      else book.titles[language] = shown;
    }
  });
}

/**
 * What two books of one author are called is a name of neither, unless one shows it as its title:
 * most of these are names of a series. The first volume may be called like it, no other.
 */
function keepOwnNames(list: readonly Details[]): void {
  const holders = new Map<string, Set<Details>>();
  const shown = new Map<string, Details>();
  const keysOf = (book: Details, title: string) =>
    book.authors.map((author) => bookKey(title, author));
  const namesOf = ({ titles, also }: Details) => [...Object.values(titles), ...also];
  for (const book of list) {
    for (const key of keysOf(book, book.title)) shown.set(key, book);
    for (const key of namesOf(book).flatMap((title) => keysOf(book, title)))
      holders.set(key, (holders.get(key) ?? new Set()).add(book));
  }
  for (const book of list) {
    const own = titleKey(book.title);
    const { series } = book;
    const mayKeep = (title: string) => {
      if (titleKey(title) === own) return true;
      if (series !== null && series.number !== 1 && titleKey(title) === seriesKey(series.name))
        return false;
      return keysOf(book, title).every(
        (key) => (shown.get(key) ?? book) === book && holders.get(key)!.size === 1,
      );
    };
    book.also = book.also.filter(mayKeep);
    for (const language of TITLE_LANGUAGES)
      if (book.titles[language] !== undefined && !mayKeep(book.titles[language]))
        delete book.titles[language];
  }
}

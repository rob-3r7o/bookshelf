// What the catalogue says about each of its books, put together from all the sources.
// No Dart counterpart.
import type { TitleLanguage } from '../../src/model/discover/catalogue.ts';
import { surnameOf, titleKey } from '../../src/model/discover/text-key.ts';
import type { More, Rated } from './choose.ts';
import { genresOfShelves, genresOfSubjects } from './genre-table.ts';
import { seriesName, splitSeries, type RatedBook } from './goodbooks.ts';
import { cleanTitle } from './more-books.ts';
import type { State } from './state.ts';
import { isLatin, languagesOf, plainTitle, shortTitle, translatedTitles } from './titles.ts';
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
  also: string[];
}

/** A rated book or one of the others: exactly one of the two is given. */
export type Chosen = { rated: Rated; more?: undefined } | { more: More; rated?: undefined };

/** 500 ratings on Goodreads are 0, five million are 99. */
export const readersOf = (logRatings: number): number =>
  Math.min(99, Math.max(0, ((logRatings - 2.7) / 4) * 99));

const LONGEST = 5000;

const CODES: Readonly<Record<string, string>> = { ita: 'it', ger: 'de', fre: 'fr', spa: 'es' };

/** What Wikidata and Open Library's English edition call a work. */
const englishNames = (work: Work, state: State): string[] =>
  [state.facts.get(work.id)?.labels.en, state.editions.en.get(work.id)?.title].filter(
    (title): title is string => title !== undefined && title !== '' && isLatin(title),
  );

/** Whether a rated book has the title of an English edition: most have. */
export const isInEnglish = ({ language, title }: RatedBook): boolean =>
  (language === '' || language.startsWith('en')) && isLatin(title);

/**
 * The title that the catalogue shows: the English one, or for books that were never translated the
 * one in one of the four other languages. Null when there is neither.
 */
export function titleOf({ rated, more }: Chosen, state: State): string | null {
  if (rated !== undefined) {
    const { book, work } = rated;
    if (isInEnglish(book)) return plainTitle(book.title);
    const [first] = englishNames(work, state);
    if (first !== undefined) return cleanTitle(plainTitle(first), true);
    return isLatin(book.title) && book.language in CODES ? plainTitle(book.title) : null;
  }
  const { work, kind } = more;
  if (kind === 'foreign') return cleanTitle(plainTitle(work.title), false);
  // Open Library often files a work under a title in another language.
  const own = cleanTitle(plainTitle(work.title), true);
  const names = englishNames(work, state);
  const languages = languagesOf(work.title);
  const isPlain = !/[^ -~’–—…]/.test(work.title);
  if (names.some((title) => titleKey(title) === titleKey(own))) return own;
  if (isPlain && languages.join() === 'en') return own;
  const [first] = names;
  if (first !== undefined) return cleanTitle(plainTitle(first), true);
  return isPlain && languages.includes('en') && work.languages.includes('eng') ? own : null;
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
const seriesKey = (name: string) => titleKey(seriesName(name).replace(SERIES_WORD, ''));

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
}

export function detailsOf(
  chosen: readonly Chosen[],
  state: State,
  { thisYear, ratingsOf }: DetailOptions,
): Details[] {
  const series = new SeriesNames();
  // The names of the ratings first: the others follow them.
  for (const { rated } of chosen)
    if (rated?.book.series) series.place(rated.book.series.name, rated.book.authors[0] ?? '', 0);

  /** How often each short title is used by an author: "Batman" is no name for one of many. */
  const short = new Map<string, number>();
  const headOf = (title: string) => titleKey(title.split(/\s*[:(]/)[0]!);
  for (const { rated } of chosen)
    if (rated) {
      const key = `${headOf(rated.book.title)}|${rated.book.authors[0] ?? ''}`;
      short.set(key, (short.get(key) ?? 0) + 1);
    }

  const list = chosen.map((one): Details => {
    const { rated, more } = one;
    const work = (rated ?? more).work;
    const title = titleOf(one, state) ?? work.title;
    const facts = state.facts.get(work.id);
    const details = {
      work,
      cover: work.cover,
      pages: work.pages > LONGEST ? 0 : work.pages,
      titles: {},
      also: [],
    };
    if (rated !== undefined) {
      const { book } = rated;
      const author = book.authors[0] ?? '';
      const known = new Set(
        [work.title, ...work.others, facts?.labels.en ?? ''].map((other) =>
          titleKey(splitSeries(other).title),
        ),
      );
      return {
        ...details,
        title: shortTitle(
          title,
          (text) => known.has(titleKey(text)),
          (text) => (short.get(`${titleKey(text)}|${author}`) ?? 0) > 1,
        ),
        authors: coAuthors(book.authors, work),
        year: book.year !== 0 ? book.year : yearOf(work, work.year, facts?.year, thisYear),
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
      title,
      authors: [more.author],
      year: yearOf(work, more.year, facts?.year, thisYear),
      genre: genresOfSubjects(work.subjects, work.pages).mask,
      readers: readersOf(ratingsOf(more)),
      series: place === null ? null : series.place(place.name, more.author, place.number),
    };
  });
  addTitles(list, chosen, state);
  return list;
}

/** Those of the ratings' names that Open Library also has as authors: not the translators. */
function coAuthors(names: readonly string[], work: Work): string[] {
  const letters = (name: string) => name.toLowerCase().replace(/[^\p{L}]/gu, '');
  const known = new Set(work.authors.map(({ name }) => letters(name)));
  return names.filter((name, at) => at === 0 || known.has(letters(name))).slice(0, 3);
}

function seriesOf(work: Work, state: State): { name: string; number: number } | null {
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

/** Titles in the four languages and further names, none of them a title of another book. */
function addTitles(list: readonly Details[], chosen: readonly Chosen[], state: State): void {
  /** Whose title it is, by the author: -1 when several claim it. */
  const owners = new Map<string, number>();
  const own = (title: string, author: string, work: number, sure: boolean) => {
    const key = `${titleKey(title)}|${surnameOf(author)}`;
    const other = owners.get(key);
    if (other === undefined || (sure && other !== work)) owners.set(key, work);
    else if (!sure && other !== work) owners.set(key, -1);
  };
  const authorOf = (book: Details) => book.authors[0]!;
  for (const book of list) {
    const labels = state.facts.get(book.work.id)?.labels ?? {};
    for (const title of Object.values(labels)) own(title, authorOf(book), book.work.id, false);
  }
  for (const book of list) own(book.title, authorOf(book), book.work.id, true);
  const ownerOf = (key: string, surname: string) => owners.get(`${key}|${surname}`);

  list.forEach((book, at) => {
    const { work } = book;
    const labels = state.facts.get(work.id)?.labels ?? {};
    const surname = surnameOf(authorOf(book));
    const original = chosen[at]!.rated?.book.original ?? '';
    const { it, de, fr, es } = state.editions;
    book.titles = translatedTitles(
      { work: work.id, surname, title: book.title },
      {
        labels,
        original,
        editions: {
          it: it.get(work.id),
          de: de.get(work.id),
          fr: fr.get(work.id),
          es: es.get(work.id),
        },
      },
      ownerOf,
    );
    const rated = chosen[at]!.rated;
    const names = [
      ...(rated === undefined ? [] : [original, ...rated.doubles.map(({ title }) => title)]),
      splitSeries(work.title).title,
      labels.en ?? '',
      state.editions.en.get(work.id)?.title ?? '',
    ];
    book.also = names
      .map((name) => plainTitle(name))
      .filter((name) => {
        const key = titleKey(name);
        const owner = ownerOf(key, surname);
        // "Dune: Deluxe" is found by its first part already.
        return key !== '' && name.length < 70 && (owner === undefined || owner === work.id);
      });
  });
}

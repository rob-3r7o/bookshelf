// Puts the books into the form of the file that the app loads (src/model/discover/catalogue.ts).
// No Dart counterpart.
import {
  MAX_LIKE,
  TITLE_LANGUAGES,
  WEIGHTS,
  type Catalogue,
  type TitleLanguage,
} from '../../src/model/discover/catalogue.ts';
import { titleKey } from '../../src/model/discover/text-key.ts';

/** Everything the catalogue says about one book. */
export interface Entry {
  /** 45883 for OL45883W. */
  work: number;
  title: string;
  authors: string[];
  year: number;
  pages: number;
  cover: number;
  /** Bit mask of genres.ts. */
  genre: number;
  /** 0 to 99, not rounded: also the order of the books. */
  readers: number;
  /** `key` tells series of the same name apart. */
  series: { key: string; name: string; number: number } | null;
  titles: Partial<Record<TitleLanguage, string>>;
  also: string[];
  /** Works that its readers also like, with a strength from 0 to 1. */
  like: [work: number, strength: number][];
}

const between = (value: number, least: number, most: number) =>
  Math.min(most, Math.max(least, value));

/** "é" as one letter, not as "e" and an accent: some fonts put that beside it. */
const inOneSpelling = (entry: Entry): Entry => ({
  ...entry,
  title: entry.title.normalize(),
  authors: entry.authors.map((name) => name.normalize()),
  series: entry.series && { ...entry.series, name: entry.series.name.normalize() },
  titles: Object.fromEntries(
    Object.entries(entry.titles).map(([language, title]) => [language, title.normalize()]),
  ),
  also: entry.also.map((title) => title.normalize()),
});

/** `pens`: a pen name and the main name of the same person, for those with books here. */
export function assemble(
  entries: readonly Entry[],
  made: string,
  pens: readonly (readonly [pen: string, main: string])[] = [],
): Catalogue {
  const books = entries.map(inOneSpelling).sort((a, b) => b.readers - a.readers || a.work - b.work);
  const place = new Map(books.map(({ work }, at) => [work, at]));
  const names = () => {
    const list: string[] = [];
    const at = new Map<string, number>();
    return {
      list,
      placeOf(name: string, key = name) {
        let known = at.get(key);
        if (known === undefined) {
          known = list.push(name) - 1;
          at.set(key, known);
        }
        return known;
      },
    };
  };
  const authors = names();
  const series = names();
  const catalogue: Catalogue = {
    format: 1,
    made,
    authors: authors.list,
    series: series.list,
    work: books.map(({ work }) => work),
    title: books.map(({ title }) => title),
    author: books.map((book) => {
      const places = [...new Set(book.authors.slice(0, 3).map((name) => authors.placeOf(name)))];
      return places.length === 1 ? places[0]! : places;
    }),
    year: books.map(({ year }) => year),
    pages: books.map(({ pages }) => pages),
    cover: books.map(({ cover }) => cover),
    genre: books.map(({ genre }) => genre),
    readers: books.map(({ readers }) => between(Math.round(readers), 0, 99)),
    like: [],
    weight: [],
    inSeries: [],
    titles: {},
    also: [],
  };
  books.forEach((book, at) => {
    const like = book.like
      .filter(([work]) => work !== book.work && place.has(work))
      .sort(([, a], [, b]) => b - a)
      .slice(0, MAX_LIKE);
    catalogue.like.push(like.map(([work]) => place.get(work)!));
    catalogue.weight.push(
      like
        .map(([, strength]) => WEIGHTS[between(Math.round(strength * (WEIGHTS.length - 1)), 0, 35)])
        .join(''),
    );
    if (book.series !== null)
      catalogue.inSeries.push([
        at,
        series.placeOf(book.series.name, book.series.key),
        book.series.number,
      ]);
    // Only what the finder does not know from the titles before it.
    const known = new Set([titleKey(book.title)]);
    for (const language of TITLE_LANGUAGES) {
      const title = book.titles[language];
      if (title === undefined || title === '') continue;
      // The app shows the English title where there is none.
      if (title === book.title) continue;
      (catalogue.titles[language] ??= {})[at] = title;
      known.add(titleKey(title));
    }
    for (const title of book.also) {
      const key = titleKey(title);
      if (key === '' || known.has(key)) continue;
      known.add(key);
      catalogue.also.push([at, title]);
    }
  });
  // Only for people who have a book here: the other name need not be on any.
  const shown = new Set(authors.list);
  const pen = pens
    .map((pair) => [pair[0].normalize(), pair[1].normalize()] as const)
    .filter((pair) => pair[0] !== pair[1] && pair.some((name) => shown.has(name)))
    .map((pair): [number, number] => [authors.placeOf(pair[0]), authors.placeOf(pair[1])]);
  return pen.length === 0 ? catalogue : { ...catalogue, pen };
}

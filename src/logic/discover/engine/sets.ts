// Books of the library that hold several volumes of a series. The catalogue hardly has any, so they
// are found by the name of the series. Who has all of them does not want the first one suggested.
import { plainText, titleKey } from '../../../model/discover/text-key.ts';
import type { OwnBook } from '../contract.ts';
import type { Books, CatalogueIndex } from './books.ts';

const SET =
  /(?:^| )(?:box(?:ed)?(?: ?sets?)?|complete|collection|omnibus|(?:tri|tetra|quadri|penta)log(?:y|ia|ie)|cofanetto|raccolta|completa|integrale|schuber|gesamtausgabe|sammelband|coffret|estuche)(?= |$)/;
const TRILOGY = /(?:^| )trilog(?:y|ia|ie)(?= |$)/;
/** "#1-5", "Books 1 – 3", but no years. */
const FROM_TO = /(?<![\d-])(\d{1,2})\s*[-–—]\s*(\d{1,2})(?![\d-])/;

const hasWords = (text: string, words: string) => ` ${text} `.includes(` ${words} `);

/** "Dune Chronicles" is in "Frank Herbert's Dune Saga Collection" as well. */
const SERIES_WORD = / (?:chronicles|saga|series|trilogy|cycle|books|novels)$/;

/** The series of one of these authors that has one of these names, or -1. */
export function seriesNamed(
  { data, seriesBy }: CatalogueIndex,
  names: readonly string[],
  authors: readonly number[],
): number {
  const bare = names.map((name) => name.replace(SERIES_WORD, ''));
  for (const author of authors)
    for (const series of seriesBy.get(author) ?? [])
      if (bare.includes(titleKey(data.series[series]!).replace(SERIES_WORD, ''))) return series;
  return -1;
}

/** The volumes in a book of the library that is not one itself; none when it is no set. */
export function volumesIn(
  books: Books,
  own: OwnBook,
  id: number | undefined,
  authors: readonly number[],
): readonly number[] {
  if (id !== undefined) {
    const series = books.index.wholeOf.get(id);
    return series === undefined ? [] : books.index.volumes[series]!;
  }
  return volumesNamed(books.index, own.title, own.series, authors);
}

/** The same for a book that the catalogue does not have, by its title. */
export function volumesNamed(
  { data, seriesBy, volumes, numberOf }: CatalogueIndex,
  bookTitle: string,
  ownSeries: string | null,
  authors: readonly number[],
): readonly number[] {
  const title = plainText(bookTitle);
  const range = FROM_TO.exec(bookTitle);
  if (authors.length === 0 || (range === null && !SET.test(title))) return [];
  // Of "Dune" and "Dune Chronicles", the longer name.
  let [found, length] = [-1, 0];
  for (const author of authors)
    for (const series of seriesBy.get(author) ?? []) {
      const name = titleKey(data.series[series]!);
      const isNamed =
        hasWords(title, name) ||
        hasWords(title, name.replace(SERIES_WORD, '')) ||
        (ownSeries !== null && titleKey(ownSeries) === name);
      if (isNamed && name.length > length) [found, length] = [series, name.length];
    }
  if (found < 0) return [];
  const [from, to] =
    range !== null ? [Number(range[1]), Number(range[2])] : [1, TRILOGY.test(title) ? 3 : Infinity];
  return volumes[found]!.filter((id) => numberOf[id]! >= from && numberOf[id]! <= to);
}

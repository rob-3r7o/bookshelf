// Books of the library that hold several volumes of a series. The catalogue hardly has any, so they
// are found by the name of the series. Who has all of them does not want the first one suggested.
import { plainText, titleKey } from '../../../model/discover/text-key.ts';
import type { OwnBook } from '../contract.ts';
import type { Books } from './books.ts';

const SET =
  /(?:^| )(?:box(?:ed)?(?: ?sets?)?|complete|collection|omnibus|(?:tri|tetra|quadri|penta)log(?:y|ia|ie)|cofanetto|raccolta|completa|integrale|schuber|gesamtausgabe|sammelband|coffret|estuche)(?= |$)/;
const TRILOGY = /(?:^| )trilog(?:y|ia|ie)(?= |$)/;
/** "#1-5", "Books 1 – 3", but no years. */
const FROM_TO = /(?<![\d-])(\d{1,2})\s*[-–—]\s*(\d{1,2})(?![\d-])/;

const hasWords = (text: string, words: string) => ` ${text} `.includes(` ${words} `);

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
  const title = plainText(own.title);
  const range = FROM_TO.exec(own.title);
  if (authors.length === 0 || (range === null && !SET.test(title))) return [];
  const { data, volumes, numberOf } = books.index;
  // Of "Dune" and "Dune Chronicles", the longer name.
  let [found, length] = [-1, 0];
  for (const author of authors)
    for (const series of books.index.seriesBy.get(author) ?? []) {
      const name = titleKey(data.series[series]!);
      const isNamed =
        hasWords(title, name) || (own.series !== null && titleKey(own.series) === name);
      if (isNamed && name.length > length) [found, length] = [series, name.length];
    }
  if (found < 0) return [];
  const [from, to] =
    range !== null ? [Number(range[1]), Number(range[2])] : [1, TRILOGY.test(title) ? 3 : Infinity];
  return volumes[found]!.filter((id) => numberOf[id]! >= from && numberOf[id]! <= to);
}

// Which name of an author a book shows. Open Library puts everything a person wrote under one number
// and one name; the ratings have the name on the cover. No Dart counterpart.
import { plainText, samePerson, similarAuthors } from '../../src/model/discover/text-key.ts';
import type { More, Rated } from './choose.ts';
import type { State } from './state.ts';
import { seriesKey, seriesOf } from './details.ts';
import { isLatin } from './titles.ts';

const wordsOf = (name: string) =>
  plainText(name)
    .split(' ')
    .filter((word) => word.length > 2);

/** "Kōbō Abe" and "Abe Kōbō", "Tony Robbins" and "Anthony Robbins"; not "Dean Koontz" and "Owen West". */
const shareWords = (a: string, b: string): boolean => {
  const others = new Set(wordsOf(b));
  return wordsOf(a).some((word) => others.has(word));
};

/**
 * The name to show for an author of Open Library: the one that the ratings write for the same person.
 * Stephen King's number is Richard Bachman's too, and books of which nothing else is known are by
 * the name that Open Library has. `ratings`: how often books under each name were rated.
 */
export function namesShown(
  authors: ReadonlyMap<string, ReadonlySet<string>>,
  ratings: ReadonlyMap<string, number>,
): (author: { key: string; name: string }) => string | undefined {
  const byKey = new Map<string, string[]>();
  for (const [name, keys] of authors)
    for (const key of keys) byKey.set(key, [...(byKey.get(key) ?? []), name]);
  for (const names of byKey.values())
    names.sort((a, b) => (ratings.get(b) ?? 0) - (ratings.get(a) ?? 0) || (a < b ? -1 : 1));
  return ({ key, name }) => {
    const names = byKey.get(key);
    // In other letters there is nothing to compare.
    if (names === undefined || !isLatin(name)) return names?.[0];
    const plain = plainText(name);
    const own =
      names.find((each) => plainText(each) === plain) ??
      names.find((each) => samePerson(each, name)) ??
      names.find((each) => shareWords(each, name));
    // Open Library calls Carolyn Keene by the name of one of those who wrote as her.
    return own ?? names[0];
  };
}

/** Two houses of writers under one number: whose book it is, the detective says. */
const HOUSES = [
  { hero: /^hardy boys\b/, name: 'Franklin W. Dixon' },
  { hero: /^(?:nancy drew|drew nancy)\b/, name: 'Carolyn Keene' },
];

/**
 * A later volume has the name that the earlier ones came out under: "In Death" is by J.D. Robb. What
 * series a book belongs to is known only after Wikidata was asked.
 */
export function namedLikeSeries(
  more: readonly More[],
  rated: readonly Rated[],
  state: State,
): More[] {
  /** By the series and the person: how many volumes came out under each name. */
  const names = new Map<string, Map<string, number>>();
  for (const { book, work } of rated) {
    const [person] = work.authors;
    const [name] = book.authors;
    if (book.series === null || person === undefined || name === undefined) continue;
    const key = `${seriesKey(book.series.name)}|${person.key}`;
    const counts = names.get(key) ?? new Map<string, number>();
    names.set(key, counts.set(name, (counts.get(name) ?? 0) + 1));
  }
  const nameIn = ({ work, author }: More): string => {
    if (HOUSES.some(({ name }) => name === author)) {
      const subjects = work.subjects.map(plainText);
      const house = HOUSES.find(({ hero }) => subjects.some((subject) => hero.test(subject)));
      if (house !== undefined) return house.name;
    }
    const series = seriesOf(work, state);
    const counts = names.get(`${seriesKey(series?.name ?? '')}|${work.authors[0]?.key ?? ''}`);
    if (series === null || counts === undefined) return author;
    const [name, volumes] = [...counts].reduce((most, each) => (each[1] > most[1] ? each : most));
    // One retelling of a story of Sherlock Holmes says nothing about the others.
    return volumes >= 2 ? name : author;
  };
  return more.map((one) => ({ ...one, author: nameIn(one) }));
}

/** Whose number has rated books under a name that is not like Open Library's: it may be a pen name. */
export const withTwoNames = (rated: readonly Rated[]): string[] => [
  ...new Set(
    rated.flatMap(({ book, work }) => {
      const [person] = work.authors;
      const name = book.authors[0] ?? '';
      const isOther = person !== undefined && person.key !== '' && isLatin(person.name);
      return isOther && !similarAuthors(name, person.name) ? [person.key] : [];
    }),
  ),
];

/**
 * Clear cases, a pen name and the main name, or two ways to write a name that are too far apart to be
 * seen as one. Wikidata adds others, and does not know all of these.
 */
const KNOWN_PENS: readonly (readonly [pen: string, main: string])[] = [
  ['Alisa Valdes', 'Alisa Valdes-Rodriguez'],
  ['Brian Coffey', 'Dean Koontz'],
  ['Brother Lawrence', 'Brother Lawrence of the Resurrection'],
  ['David Axton', 'Dean Koontz'],
  ['Dick Winters', 'Richard D. Winters'],
  ['Geoffrey Crayon', 'Washington Irving'],
  ['H.G. Bissinger', 'Buzz Bissinger'],
  ['J. Sheridan Le Fanu', 'Sheridan Le Fanu'],
  ['J.D. Robb', 'Nora Roberts'],
  ['Jack Higgins', 'Henry Patterson'],
  ['K.R. Dwyer', 'Dean Koontz'],
  ['Leigh Nichols', 'Dean Koontz'],
  ['Lemony Snicket', 'Daniel Handler'],
  ['Madeleine Wickham', 'Sophie Kinsella'],
  ['Mary Westmacott', 'Agatha Christie'],
  ['Mira Grant', 'Seanan McGuire'],
  ['Morgan Rhodes', 'Michelle Rowen'],
  ['Morton Rhue', 'Todd Strasser'],
  ['Owen West', 'Dean Koontz'],
  ['Richard Bachman', 'Stephen King'],
  ['Richard Paige', 'Dean Koontz'],
  ['Robert Galbraith', 'J.K. Rowling'],
  ['Tayeb Salih', 'al-Ṭayyib Ṣāliḥ'],
  [
    'The Church of Jesus Christ of Latter-day Saints',
    'Church of Jesus Christ of Latter-day Saints',
  ],
];

/**
 * Pairs of a pen name and the main name of the same person. One number at Open Library is not enough:
 * Malcolm X stands under Alex Haley's, and others under that of their co-author or artist. So a pair is
 * one of those above, or one of its names is a pseudonym by Wikidata and the other the person's. A
 * false pair does more harm than a missing one: a stranger's book would be taken for the reader's own.
 */
export function pensOf(
  rated: readonly Rated[],
  { people }: State,
  nameOf: (author: { key: string; name: string }) => string,
): (readonly [pen: string, main: string])[] {
  const pairs = new Map<string, readonly [string, string]>();
  const add = (pair: readonly [string, string]) => {
    const key = pair.map(plainText).sort().join('|');
    if (!pairs.has(key)) pairs.set(key, pair);
  };
  KNOWN_PENS.forEach(add);
  for (const { book, work } of rated) {
    const [person] = work.authors;
    const known = people.get(person?.key ?? '');
    const [name] = book.authors;
    if (person === undefined || name === undefined || !known) continue;
    const is = (names: readonly string[], one: string) =>
      names.some((each) => plainText(each) === plainText(one) || samePerson(each, one));
    const isTheirs = (one: string) => is([known.name, ...known.pens], one);
    // As the catalogue writes it, if it is the person's: the number may be somebody else's.
    const own = nameOf(person);
    const main = isTheirs(own) ? own : known.name;
    if (!isTheirs(name) || !isLatin(main) || similarAuthors(main, name)) continue;
    // Lemony Snicket is Daniel Handler, not the other way round.
    add(is(known.pens, main) && !is(known.pens, name) ? [main, name] : [name, main]);
  }
  return [...pairs.values()];
}

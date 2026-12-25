// Authors by number, however their names are written.
import type { Catalogue } from '../../../model/discover/catalogue.ts';
import { samePerson, splitAuthors, surnameOf } from '../../../model/discover/text-key.ts';

export interface People {
  readonly count: number;
  /** The numbers of the authors of a book, those that are known. */
  find(authors: string): number[];
}

/**
 * For each name of an author who has several, the one that stands for all: that whose books
 * have the most readers together. It is Stephen King for Richard Bachman, but Lemony Snicket and not Daniel Handler, and never
 * a name that no book has.
 */
export function onePerson({ author, readers, pen = [] }: Catalogue): ReadonlyMap<number, number> {
  const person = new Map<number, number>();
  if (pen.length === 0) return person;
  const known = new Map<number, number>();
  author.forEach((one, at) => {
    // One more for each book, so that a name with a book is always before one without.
    for (const name of [one].flat()) known.set(name, (known.get(name) ?? 0) + readers[at]! + 1);
  });
  const all = new Map<number, number[]>();
  for (const [name, main] of pen) all.set(main, [...(all.get(main) ?? [main]), name]);
  const readersOf = (name: number) => known.get(name) ?? 0;
  for (const group of all.values()) {
    const best = group.reduce((one, other) => (readersOf(other) > readersOf(one) ? other : one));
    for (const name of group) person.set(name, best);
  }
  return person;
}

/** The authors of every book of the catalogue, each person once. */
export function authorsIn(
  { author }: Catalogue,
  person: ReadonlyMap<number, number>,
): (at: number) => readonly number[] {
  const lists = author.map((one) => {
    const all = typeof one === 'number' ? [one] : one;
    return all.some((each) => person.has(each))
      ? [...new Set(all.map((each) => person.get(each) ?? each))]
      : all;
  });
  return (at) => lists[at]!;
}

/**
 * Without `base` every name gets its place in the list as its number: the catalogue has each author
 * once. With it, those that are not in `base` or twice in the list get the numbers after it.
 * `person`: the numbers that stand for others, see `onePerson`.
 */
export function peopleOf(
  names: readonly string[],
  base?: People,
  person?: ReadonlyMap<number, number>,
): People {
  const first = base?.count ?? 0;
  const added: string[] = [];
  const bySurname = new Map<string, number[]>();
  const findOne = (name: string): number =>
    base?.find(name)[0] ??
    bySurname.get(surnameOf(name))?.find((n) => samePerson(name, added[n - first]!)) ??
    -1;
  for (const name of names) {
    if (base !== undefined && findOne(name) >= 0) continue;
    const surname = surnameOf(name);
    const number = first + added.length;
    added.push(name);
    const same = bySurname.get(surname);
    if (same === undefined) bySurname.set(surname, [number]);
    else same.push(number);
  }
  return {
    count: first + added.length,
    find: (authors) =>
      [
        ...new Set(
          splitAuthors(authors)
            .map(findOne)
            .map((n) => person?.get(n) ?? n),
        ),
      ].filter((n) => n >= 0),
  };
}

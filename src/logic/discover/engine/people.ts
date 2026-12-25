// Authors by number, however their names are written.
import { samePerson, splitAuthors, surnameOf } from '../../../model/discover/text-key.ts';

export interface People {
  readonly count: number;
  /** The numbers of the authors of a book, those that are known. */
  find(authors: string): number[];
}

/**
 * Without `base` every name gets its place in the list as its number: the catalogue has each author
 * once. With it, those that are not in `base` or twice in the list get the numbers after it.
 */
export function peopleOf(names: readonly string[], base?: People): People {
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
    find: (authors) => [...new Set(splitAuthors(authors).map(findOne))].filter((n) => n >= 0),
  };
}

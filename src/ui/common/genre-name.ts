// What the app shows of a book's genre: a listed one in its language, a typed one as it was typed.
import { listedName } from '../../core/i18n/genres';
import { listedOf, plainName, type BookGenre } from '../../model/book-genre';

export function genreName(genre: BookGenre): string {
  const listed = listedOf(genre);
  if (listed !== null) return listedName(listed);
  const name = plainName(genre);
  // One that only a later app lists: its key is an English word.
  return genre.startsWith('g:') ? name.charAt(0).toUpperCase() + name.slice(1) : name;
}

/** By their names in the app's language. */
export function sortedByName<T extends BookGenre>(genres: Iterable<T>, language: string): T[] {
  const { compare } = new Intl.Collator(language);
  return [...genres]
    .map((genre) => ({ genre, name: genreName(genre) }))
    .sort((a, b) => compare(a.name, b.name))
    .map(({ genre }) => genre);
}

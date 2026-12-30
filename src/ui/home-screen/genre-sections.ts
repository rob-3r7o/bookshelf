// The sections of a list that is grouped by genre: by name, those without a genre last. Loaded when
// a list is grouped, with the names of the genres. No Dart counterpart.
import { tg } from '../../core/i18n/genres';
import { groupByGenre } from '../../logic/genres';
import { NO_GENRE, type SortState } from '../../logic/sort/sort-state';
import type { Book } from '../../model/book';
import type { CollectionSection } from '../books-screen/collection-rows';
import { genreName } from '../common/genre-name';

export function genreSections(
  books: readonly Book[],
  chosen: SortState['genres'],
  language: string,
): CollectionSection[] {
  const { compare } = new Intl.Collator(language);
  return groupByGenre(books, chosen)
    .map(({ genre, key, books }) => ({
      key,
      books,
      title: genre === NO_GENRE ? tg('bookshelf_genres_none') : genreName(genre),
    }))
    .sort(
      (a, b) =>
        Number(a.key === NO_GENRE) - Number(b.key === NO_GENRE) || compare(a.title, b.title),
    );
}

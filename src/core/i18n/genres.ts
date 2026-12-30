// The names of the genres and the English texts about them, loaded with what shows them: the form,
// the book page, the filters, Settings, Discover. The app's first script has no room for them. The other
// languages have theirs with Bookshelf's own (bookshelf-<language>.ts).
import type { Genre } from '../../model/discover/genres';
import { textOr } from './en';

export const genreTexts = {
  bookshelf_discover_genres: 'Genres',
  bookshelf_discover_genre_fantasy: 'Fantasy',
  bookshelf_discover_genre_scifi: 'Science fiction',
  bookshelf_discover_genre_crime: 'Crime and thrillers',
  bookshelf_discover_genre_romance: 'Romance',
  bookshelf_discover_genre_horror: 'Horror',
  bookshelf_discover_genre_historical: 'Historical fiction',
  bookshelf_discover_genre_fiction: 'General fiction',
  bookshelf_discover_genre_classics: 'Classics',
  bookshelf_discover_genre_youngadult: 'Young adult',
  bookshelf_discover_genre_children: "Children's books",
  bookshelf_discover_genre_comics: 'Comics and manga',
  bookshelf_discover_genre_poetry: 'Poetry and plays',
  bookshelf_discover_genre_humour: 'Humour',
  bookshelf_discover_genre_biography: 'Biographies',
  bookshelf_discover_genre_history: 'History',
  bookshelf_discover_genre_science: 'Science and nature',
  bookshelf_discover_genre_mind: 'Psychology and self-help',
  bookshelf_discover_genre_business: 'Business and money',
  bookshelf_discover_genre_society: 'Society and politics',
  bookshelf_discover_genre_philosophy: 'Philosophy and religion',
  bookshelf_discover_genre_leisure: 'Cooking, travel and hobbies',
  bookshelf_genres_one: 'Genre',
  bookshelf_genres_add: 'Add genre',
  bookshelf_genres_enter: 'Enter genres',
  bookshelf_genres_typed: 'Add “{}”',
  bookshelf_genres_chosen: 'Genres of the book',
  bookshelf_genres_remove_one: 'Remove genre: {}',
  bookshelf_genres_suggested: 'Suggested by Open Library. You can change them.',
  bookshelf_genres_from_discover: 'Suggested by Discover. You can change them.',
  bookshelf_genres_too_many: 'A book can have up to {} genres.',
  bookshelf_genres_invalid: 'This cannot be the name of a genre.',
  bookshelf_genres_too_long: 'The name of a genre can have up to {} characters.',
  bookshelf_genres_none: 'No genre',
  bookshelf_genres_group: 'Group by genre',
  bookshelf_genres_group_hint: 'A book with several genres is shown once under each of them.',
  bookshelf_genres_bulk: 'Change genres',
  bookshelf_genres_choose: 'Choose at least one genre.',
  bookshelf_genres_bulk_add: 'Add genres',
  bookshelf_genres_bulk_remove: 'Remove genres',
  bookshelf_genres_damaged: 'Books with a genre that could not be read: {}',
  bookshelf_genres_search: 'Search genres',
  bookshelf_genres_most_read: 'Most read genres',
  bookshelf_genres_find: 'Find missing genres',
} as const;

export type GenreTexts = typeof genreTexts;
export type GenreKey = keyof GenreTexts;

/** `t` for the texts of this file. */
export const tg = (key: GenreKey, args?: readonly (string | number)[]): string =>
  textOr(key, genreTexts[key], args);

/** The name of a listed genre in the app's language. */
export const listedName = (genre: Genre): string => tg(`bookshelf_discover_genre_${genre}`);

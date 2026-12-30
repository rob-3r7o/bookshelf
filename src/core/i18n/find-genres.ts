// The English texts of the page "Find missing genres", loaded with it: the app's first script has no
// room for them. What it shares with the missing covers is in en.ts, its tile's title in genres.ts.
import { textOr } from './en';

export const findGenres = {
  bookshelf_find_genres_explanation:
    'Bookshelf asks Open Library about your books that have no genre, one after another, by their Open Library ID or their ISBN. You can use the app meanwhile. Nothing is saved until you have seen the suggestions.',
  bookshelf_find_genres_running: 'Looking for genres…',
  bookshelf_find_genres_waiting_online:
    'You are offline. The search will continue when you are back online.',
  bookshelf_find_genres_finished: 'The search is finished.',
  bookshelf_find_genres_stopped: 'The search was stopped.',
  bookshelf_find_genres_failed: 'The search did not work. Please try again.',
  bookshelf_find_genres_offline: 'You are offline. Connect to the internet to look for genres.',
  bookshelf_find_genres_found: 'Books with a suggestion: {}',
  bookshelf_find_genres_not_found: 'No genre found: {}',
  bookshelf_find_genres_nothing:
    'No book without a genre has an ISBN or an Open Library ID to look it up by.',
  bookshelf_find_genres_stop: 'Stop',
  bookshelf_find_genres_suggestions: 'Suggested genres',
  bookshelf_find_genres_choose: 'Only the books that are ticked get their genres.',
  bookshelf_find_genres_save: 'Save for selected books: {}',
  bookshelf_find_genres_saved: 'Books that have genres now: {}',
  bookshelf_find_genres_changed: 'Left out because they have changed since: {}',
  bookshelf_find_genres_save_failed: 'The genres could not be saved. Please try again.',
} as const;

export type FindGenresTexts = typeof findGenres;
export type FindGenresKey = keyof FindGenresTexts;

/** `t` for the texts of this file. */
export const tf = (key: FindGenresKey, args?: readonly (string | number)[]): string =>
  textOr(key, findGenres[key], args);

// The English texts of the control that sets a rating, loaded with it, like those of the cover
// search (cover-search.ts): the app's first script has no room for them. The other languages have
// theirs with Bookshelf's own (bookshelf-<language>.ts).
import { textOr } from './en';

export const ratingTexts = {
  bookshelf_rating_optional: 'Your rating (optional)',
  bookshelf_rating_field: 'Rating out of 5',
  bookshelf_rating_decrease: 'Decrease rating by 0.1',
  bookshelf_rating_increase: 'Increase rating by 0.1',
  bookshelf_rating_clear_short: 'Clear',
  bookshelf_clear_rating: 'Clear rating',
  bookshelf_rating_reset: 'Reset',
  bookshelf_rating_reset_choice: 'Reset rating choice',
  bookshelf_rating_wrong: 'Enter a rating from 0.1 to 5 with at most one decimal place.',
  bookshelf_rating_previous: 'Previous rating: {}. Skip keeps this rating.',
} as const;

export type RatingTexts = typeof ratingTexts;
export type RatingKey = keyof RatingTexts;

/** `t` for the texts of this file. */
export const tr = (key: RatingKey, args?: readonly (string | number)[]): string =>
  textOr(key, ratingTexts[key], args);

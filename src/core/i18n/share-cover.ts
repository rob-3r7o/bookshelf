// The English texts for a picture that another app shares with Bookshelf, loaded with what shows them,
// like those of the cover search (cover-search.ts): the app's first script has no room for them. The
// other languages have theirs with Bookshelf's own (bookshelf-<language>.ts).
import { textOr } from './en';

export const shareCover = {
  bookshelf_share_cover_title: 'Which book is this cover for?',
  bookshelf_share_cover_picture: 'Shared picture',
  bookshelf_share_cover_open_form: 'The form you have open',
  bookshelf_share_cover_unfinished: 'The book you have not finished entering',
  bookshelf_share_cover_no_title: 'No title yet',
  bookshelf_share_cover_missing: 'Books without a cover',
  bookshelf_share_cover_more: 'Show more books',
  bookshelf_share_cover_has_one: 'Already has a cover',
  bookshelf_share_cover_new: 'A new book',
  bookshelf_share_cover_gone:
    'This picture is not here any more. Please share it with Bookshelf again.',
  bookshelf_share_cover_too_big:
    'This picture is too big for a cover: {} MB is the most. Please share a smaller one.',
  bookshelf_share_cover_not_stored:
    'Bookshelf could not keep this picture. Perhaps your device is full. Please make some room and share it again.',
  bookshelf_share_cover_missed:
    'Bookshelf was not ready yet, so what you shared did not arrive. Please share it again.',
  bookshelf_share_cover_elsewhere_title: 'Continue in the other window',
  bookshelf_share_cover_elsewhere:
    'Bookshelf is already open in another window or tab. Your picture is there: choose the book it belongs to. You can close this page.',
} as const;

export type ShareCoverTexts = typeof shareCover;
export type ShareCoverKey = keyof ShareCoverTexts;

/** `t` for the texts of this file. */
export const ts = (key: ShareCoverKey, args?: readonly (string | number)[]): string =>
  textOr(key, shareCover[key], args);

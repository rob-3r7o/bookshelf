// The English texts for saving a backup or CSV file where the reader wants it, loaded with the
// backup screen, like those of the cover search (cover-search.ts): the app's first script has no
// room for them. The other languages have theirs with Bookshelf's own (bookshelf-<language>.ts).
import { textOr } from './en';

export const saveFileTexts = {
  bookshelf_save_as: 'Save as…',
  bookshelf_save_safety_copy_as: 'Save safety copy as…',
  bookshelf_save_done: 'Saved as {}.',
  bookshelf_save_downloaded:
    'The window for choosing a place did not open, so the file went to your downloads.',
  bookshelf_save_as_failed: 'The file could not be saved there. Try again or choose another place.',
  bookshelf_save_hint:
    'Your browser saves the file with its downloads. To choose the place yourself, turn on in its settings that it asks where to save each file.',
  bookshelf_save_hint_share:
    'Your browser saves the file with its downloads. To choose the place yourself, use Share (on an iPhone or iPad: "Save to Files") or the browser\'s download settings.',
} as const;

export type SaveFileTexts = typeof saveFileTexts;
export type SaveFileKey = keyof SaveFileTexts;

/** `t` for the texts of this file. */
export const tf = (key: SaveFileKey, args?: readonly (string | number)[]): string =>
  textOr(key, saveFileTexts[key], args);

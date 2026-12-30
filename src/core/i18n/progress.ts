// The English text of the dialog that notes the reading progress, loaded with it, like those of the
// rating (rating.ts): the app's first script has no room for it. The other languages have theirs with
// Bookshelf's own (bookshelf-<language>.ts).
import { textOr } from './en';

export const progressTexts = {
  bookshelf_progress_meanwhile:
    'Meanwhile your progress has changed to {}. Press Save again to note yours.',
} as const;

export type ProgressTexts = typeof progressTexts;
export type ProgressKey = keyof ProgressTexts;

/** `t` for the texts of this file. */
export const tp = (key: ProgressKey, args?: readonly (string | number)[]): string =>
  textOr(key, progressTexts[key], args);

// The English texts of the Discover pages, which bring this file with them: the app's first script
// has no room for texts that most visits do not show. The other languages have theirs with
// Bookshelf's own (bookshelf-<language>.ts). Whatever is on the screen before Discover is opened,
// such as its name in the navigation, belongs in en.ts.
import { textOr } from './en';

export const discover = {
  bookshelf_discover_about: 'About these suggestions',
} as const;

export type DiscoverTexts = typeof discover;
export type DiscoverKey = keyof DiscoverTexts;

/** `t` for the texts of this file. */
export const td = (key: DiscoverKey, args?: readonly (string | number)[]): string =>
  textOr(key, discover[key], args);

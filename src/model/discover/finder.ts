// Finds a book of the library, or of a chart, in the catalogue by its title and author, however
// they are written and in whichever of the catalogue's languages.
import { TITLE_LANGUAGES, type Catalogue } from './catalogue.ts';
import { similarAuthors, titleKey, titleParts } from './text-key.ts';

export interface Finder {
  /** By the number of an Open Library work: the place in the catalogue, or -1. */
  byWork(work: number): number;
  /** The place in the catalogue, or -1. Without an author nothing is found: too many share a title. */
  byName(title: string, author: string): number;
  /** All books of this whole title (a `titleKey`), whoever wrote them. */
  called(key: string): readonly number[];
}

/** The names of the authors of the book at `at`, as shown. */
export function authorsOf(catalogue: Catalogue, at: number): string {
  const author = catalogue.author[at]!;
  return (Array.isArray(author) ? author : [author]).map((i) => catalogue.authors[i]!).join(', ');
}

export function finderOf(catalogue: Catalogue): Finder {
  const works = new Map(catalogue.work.map((work, at) => [work, at]));
  // The books of a key, the most read first; whole titles before parts of titles.
  const whole = new Map<string, number[]>();
  const parts = new Map<string, number[]>();
  const add = (index: Map<string, number[]>, key: string, at: number) => {
    const books = index.get(key);
    if (books === undefined) index.set(key, [at]);
    else if (!books.includes(at)) books.push(at);
  };
  const addTitle = (title: string, at: number) => {
    const key = titleKey(title);
    if (key !== '') add(whole, key, at);
    // Only what stands before a subtitle: "A Novel" is not what a book is looked up by.
    const first = titleParts(title)[0];
    if (first !== undefined && first !== key) add(parts, first, at);
  };
  catalogue.title.forEach(addTitle);
  for (const [at, title] of catalogue.also) addTitle(title, at);
  for (const language of TITLE_LANGUAGES)
    for (const [at, title] of Object.entries(catalogue.titles[language] ?? {}))
      addTitle(title, Number(at));

  return {
    byWork: (work) => works.get(work) ?? -1,
    byName(title, author) {
      const keys = [titleKey(title), ...titleParts(title)];
      for (const index of [whole, parts])
        for (const key of keys) {
          const found = index
            .get(key)
            ?.filter((at) => similarAuthors(author, authorsOf(catalogue, at)));
          if (found !== undefined && found.length > 0) return Math.min(...found);
        }
      return -1;
    },
    called: (key) => whole.get(key) ?? [],
  };
}

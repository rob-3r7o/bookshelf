// The genres Discover filters by. Their order is part of the data files: a book's genres are the
// bits of one number. No Dart counterpart.
//
// The files in this folder are also run as they are by Node, in the jobs that make the data
// (scripts/discover): they import each other with `.ts` and nothing else at all.

export const GENRES = [
  'fantasy',
  'scifi',
  'crime',
  'romance',
  'horror',
  'historical',
  'fiction',
  'classics',
  'youngadult',
  'children',
  'comics',
  'poetry',
  'humour',
  'biography',
  'history',
  'science',
  'mind',
  'business',
  'society',
  'philosophy',
  'leisure',
] as const;
export type Genre = (typeof GENRES)[number];

/** At most so many genres are told of a book: the strongest. */
export const MOST_DEFAULT_GENRES = 4;

/** A new genre goes to the end of the list and raises this and the format of the files. */
const ALL_GENRES = 2 ** GENRES.length - 1;

export const isGenre = (value: unknown): value is Genre =>
  (GENRES as readonly unknown[]).includes(value);

export const isGenreMask = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= ALL_GENRES;

export const genreMask = (genres: Iterable<Genre>): number =>
  [...genres].reduce((mask, genre) => mask | (1 << GENRES.indexOf(genre)), 0);

export const genresOf = (mask: number): Genre[] =>
  GENRES.filter((_, bit) => (mask & (1 << bit)) !== 0);

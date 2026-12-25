// The numbers behind the suggestions (plans/phase-10.md contract 6), found with
// scripts/discover/evaluate.ts. All of them in one place, so that a change can be measured.

export const TUNING = {
  /** What a book of the library says, by its stars from 2 to 5; in between, in proportion. */
  stars: [-0.7, 0, 0.6, 1],
  read: 0.4,
  reading: 0.5,
  later: 0.2,
  unfinished: -0.4,
  hidden: -0.3,
  /** The stars most readers give on average, and how many ratings it takes to believe another average. */
  usualStars: 3.9,
  usualStarsWeight: 8,
  /** How much of the difference between the reader's average and the usual one is taken off. */
  ownScale: 0.75,
  /**
   * How far the stars of most readers are from their average (squared), how many ratings it takes to
   * believe that a reader's are not, and the distance from which their stars count in full.
   */
  usualSpread: 0.9,
  usualSpreadWeight: 3,
  fullSpread: 0.5,
  /** A book finished today counts so much more than one of long ago, half of it after `latelyDays`. */
  lately: 0.3,
  latelyDays: 180,
  /** Seven volumes of one series are not seven tastes: each counts 1 / 7 ** `sameSeries`. */
  sameSeries: 0.5,

  /** How much "also liked", genres, authors and the number of readers count. */
  linked: 1,
  /** A link counts so much in the other direction. */
  back: 0.25,
  genre: 0.1,
  author: 0.2,
  readers: 0.3,
  /** How much the number of readers counts when nothing is known about the reader. */
  readersAlone: 1,
  /** The sum of signs at which half is known, and how much one that speaks against a book adds to it. */
  evidence: 1.5,
  against: 0.5,
  /** So many books of the usual mix of genres are added to the reader's own. */
  usualGenres: 5,

  /** How far a score moves from day to day, up and down. */
  daily: 0.1,
};
export type Tuning = typeof TUNING;

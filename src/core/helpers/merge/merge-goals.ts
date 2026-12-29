// The yearly goals of two libraries (plans/sync/merge.md). Goals have no date, so of two different
// ones nobody can tell the later: `prefer` says whose is taken. Pure.
import {
  CHALLENGE_SEPARATOR,
  parseChallenges,
} from '../../../logic/bloc/challenge-bloc/challenge-storage';
import { YearlyChallenge } from '../../../model/yearly-challenge';

export type GoalSide = 'mine' | 'theirs';

export interface MergedGoals {
  /** The stored text; exactly that of `mine` when nothing changes. */
  raw: string | null;
  /** The years that get a goal, or a part of one, that they did not have. */
  gained: readonly number[];
  /**
   * The years with two different goals, as they would be with each choice: what the one that is
   * taken does not say comes from the other.
   */
  different: readonly ({ year: number } & Readonly<Record<GoalSide, YearlyChallenge>>)[];
}

/** The four numbers of a year's goal. */
type Parts = readonly [number | null, number | null, number | null, number | null];
const parts = ({ books, pages, monthly }: YearlyChallenge): Parts => [
  books,
  pages,
  monthly?.books ?? null,
  monthly?.pages ?? null,
];
/** `first`, with what it does not say from `second`. */
const joinGoals = (year: number, first: Parts, second: Parts): YearlyChallenge =>
  new YearlyChallenge(year, first[0] ?? second[0], first[1] ?? second[1], {
    books: first[2] ?? second[2],
    pages: first[3] ?? second[3],
  });

export function mergeGoals(
  mine: string | null,
  theirs: string | null,
  prefer: GoalSide,
): MergedGoals {
  const own = (mine === null ? [] : mine.split(CHALLENGE_SEPARATOR)).map((text) => ({
    text,
    goal: parseChallenges(text)[0]!,
  }));
  const gained: number[] = [];
  const different: ({ year: number } & Record<GoalSide, YearlyChallenge>)[] = [];
  const seen = new Set<number>();
  let changed = false;
  for (const their of parseChallenges(theirs)) {
    const { year } = their;
    // Of two entries for a year the app shows the first.
    if (seen.has(year)) continue;
    seen.add(year);
    const theirParts = parts(their);
    if (theirParts.every((part) => part === null)) continue;
    const entry = own.find(({ goal }) => goal.year === year);
    if (!entry) {
      own.push({ text: JSON.stringify(their), goal: their });
      gained.push(year);
      changed = true;
      continue;
    }
    const ownParts = parts(entry.goal);
    if (ownParts.some((part, i) => part === null && theirParts[i] !== null)) gained.push(year);
    if (
      ownParts.some((part, i) => part !== null && theirParts[i] !== null && part !== theirParts[i])
    )
      different.push({
        year,
        mine: joinGoals(year, ownParts, theirParts),
        theirs: joinGoals(year, theirParts, ownParts),
      });
    const goal =
      prefer === 'mine'
        ? joinGoals(year, ownParts, theirParts)
        : joinGoals(year, theirParts, ownParts);
    if (parts(goal).every((part, i) => part === ownParts[i])) continue;
    entry.text = JSON.stringify(goal);
    changed = true;
  }
  return {
    raw: changed ? own.map(({ text }) => text).join(CHALLENGE_SEPARATOR) : mine,
    gained,
    different,
  };
}

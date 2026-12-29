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
  /** The years with two different goals, as each side has them. */
  different: readonly { year: number; mine: YearlyChallenge; theirs: YearlyChallenge }[];
}

/** The four numbers of a year's goal. */
const parts = ({ books, pages, monthly }: YearlyChallenge) => [
  books,
  pages,
  monthly?.books ?? null,
  monthly?.pages ?? null,
];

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
  const different: { year: number; mine: YearlyChallenge; theirs: YearlyChallenge }[] = [];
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
      different.push({ year, mine: entry.goal, theirs: their });
    const [first, second] = prefer === 'mine' ? [ownParts, theirParts] : [theirParts, ownParts];
    const joined = first.map((part, i) => part ?? second[i]!);
    if (joined.every((part, i) => part === ownParts[i])) continue;
    const [books, pages, monthlyBooks, monthlyPages] = joined as [
      number | null,
      number | null,
      number | null,
      number | null,
    ];
    const goal = new YearlyChallenge(year, books, pages, {
      books: monthlyBooks,
      pages: monthlyPages,
    });
    entry.text = JSON.stringify(goal);
    changed = true;
  }
  return {
    raw: changed ? own.map(({ text }) => text).join(CHALLENGE_SEPARATOR) : mine,
    gained,
    different,
  };
}

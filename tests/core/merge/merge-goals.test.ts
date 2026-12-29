import { expect, it } from 'vitest';
import { mergeGoals } from '../../../src/core/helpers/merge/merge-goals';

const goal = (year: number, books: number | null, pages: number | null = null, monthly?: object) =>
  JSON.stringify({ year, books, pages, ...(monthly ? { monthly } : {}) });
const join = (...goals: string[]) => goals.join('|||||');

it('adds years and parts, and leaves the stored text alone when there is nothing to add', () => {
  const mine = join('{"year":2025, "books":3,"pages":null}', goal(2026, 10));
  expect(mergeGoals(mine, goal(2026, 10), 'theirs').raw).toBe(mine);
  expect(mergeGoals(mine, null, 'theirs').raw).toBe(mine);
  expect(mergeGoals(null, null, 'mine').raw).toBeNull();
  expect(mergeGoals(null, goal(2024, null), 'mine').raw).toBeNull();

  const added = mergeGoals(mine, join(goal(2024, 5), goal(2026, null, 900, { books: 2 })), 'mine');
  expect(added.gained).toEqual([2024, 2026]);
  expect(added.different).toEqual([]);
  expect(added.raw).toBe(
    join(
      '{"year":2025, "books":3,"pages":null}',
      '{"year":2026,"books":10,"pages":900,"monthly":{"books":2,"pages":null}}',
      goal(2024, 5),
    ),
  );
});

it('two different goals: the one that is preferred, and only what differs', () => {
  const mine = goal(2026, 10, 500);
  const theirs = goal(2026, 12);
  const kept = mergeGoals(mine, theirs, 'mine');
  expect(kept.raw).toBe(mine);
  expect(kept.different).toMatchObject([
    // What each choice leads to: the pages stay also with the other goal.
    { year: 2026, mine: { books: 10, pages: 500 }, theirs: { books: 12, pages: 500 } },
  ]);
  const taken = mergeGoals(mine, theirs, 'theirs');
  expect(taken.raw).toBe(goal(2026, 12, 500));
  expect(mergeGoals(taken.raw, theirs, 'mine')).toEqual({
    raw: taken.raw,
    gained: [],
    different: [],
  });
});

it('of two goals for one year the first counts, as in the app', () => {
  const twice = join(goal(2026, 1), goal(2026, 2));
  expect(mergeGoals(goal(2026, 1), twice, 'theirs').different).toEqual([]);
});

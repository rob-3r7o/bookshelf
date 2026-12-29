// What merging another library into this one would do, from the matches and the reader's answers
// (plans/sync/merge.md). Pure: nothing is written here.
import { DartDateTime } from '../../../model/dart-date-time';
import type { Book } from '../../../model/book';
import type { Answers, Matches } from './match-books';
import { isKnown, type MergedBook } from './merge-book';
import { mergeGoals, type GoalSide, type MergedGoals } from './merge-goals';

export interface MergeChoices {
  /** For every question of the matches. */
  answers: Answers;
  /** Whose goal is taken where a year has two. */
  goals: GoalSide;
}

export interface MergePlan {
  /** Books of the other library that this one does not have. */
  added: readonly { book: Book; source: Book }[];
  /** `mine`: the library's book as it is now; `source`: the other library's. */
  changed: readonly (MergedBook & { mine: Book; source: Book })[];
  /** The library's books that already say all that the other library's say. */
  equal: readonly Book[];
  /** The library's books that stay in its trash although the other library has them in use. */
  inTrash: readonly Book[];
  /** The library's books that keep their cover although the other library has another one. */
  otherCovers: readonly Book[];
  goals: MergedGoals;
  /** Whether there is anything to write. */
  empty: boolean;
}

export function planMerge(
  matches: Matches,
  { answers, goals: prefer }: MergeChoices,
  goals: { mine: string | null; theirs: string | null },
  now: number,
  /** Whether two books that both have a cover have different ones. */
  coverDiffers: (mine: Book, source: Book) => boolean = () => false,
): MergePlan {
  const added: { book: Book; source: Book }[] = [];
  const changed: (MergedBook & { mine: Book; source: Book })[] = [];
  const equal: Book[] = [];
  const inTrash: Book[] = [];
  const otherCovers: Book[] = [];
  const today = DartDateTime.fromEpochMs(now);
  const add = (source: Book) =>
    added.push({
      source,
      book: source.copyWith({
        id: null, // the other library's number: this one gives its own
        ...(isKnown(source.dateAdded) ? {} : { dateAdded: today }),
        ...(isKnown(source.dateModified) ? {} : { dateModified: today }),
      }),
    });
  for (const [source, mine] of [
    ...matches.sure,
    ...matches.questions.map(({ book }) => [book, answers.get(book) ?? null] as const),
  ]) {
    if (mine === null) {
      add(source);
      continue;
    }
    const result = matches.merged(mine, source);
    if (result === null) equal.push(mine);
    else changed.push({ ...result, mine, source });
    if (mine.deleted && !source.deleted) inTrash.push(mine);
    if (coverDiffers(mine, source)) otherCovers.push(mine);
  }
  const mergedGoals = mergeGoals(goals.mine, goals.theirs, prefer);
  return {
    added,
    changed,
    equal,
    inTrash,
    otherCovers,
    goals: mergedGoals,
    empty: added.length + changed.length === 0 && mergedGoals.raw === goals.mine,
  };
}

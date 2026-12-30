// What one device does with the copy online (plans/sync/protocol.md, "One exchange"): three sides,
// `base` being the copy that this device and the one online both come from. Pure: no database, no
// network. The books are found by uuid alone; matching strangers is for joining. No Dart counterpart.
import { genreKey } from '../../model/book-genre';
import { mergeBook } from '../../core/helpers/merge/merge-book';
import { TAG_SEPARATOR, type Book } from '../../model/book';
import type { ProgressEntry } from '../../model/progress-entry';
import { YearlyChallenge } from '../../model/yearly-challenge';
import { canonicalBook, type LibraryContent } from './online-copy';

/** The library of this device; what it deleted for good is what `base` has and it has not. */
export interface OwnLibrary extends Pick<LibraryContent, 'books' | 'goals'> {
  /** Ids of books in the trash that only this device still has (`MergedCopies.keptHere`). */
  readonly keptHere?: ReadonlySet<number>;
}
/** The other devices do not hear of these. Once taken back from the trash they are books like the rest. */
export const isKeptHere = (
  { keptHere }: Pick<OwnLibrary, 'keptHere'>,
  { id, deleted }: Book,
): boolean => deleted && id !== null && (keptHere?.has(id) ?? false);

export interface GoalQuestion {
  readonly year: number;
  readonly mine: YearlyChallenge;
  readonly theirs: YearlyChallenge;
}

export interface MergedCopies {
  /** The library as it is afterwards, here and, once it is sent, online. */
  readonly content: LibraryContent;
  /** What has to be written here. */
  readonly added: readonly Book[];
  readonly changed: readonly Book[];
  readonly removed: readonly Book[];
  /**
   * Deleted for good elsewhere, but their cover may be the only one there is, and it is not in the copy:
   * they stay in the trash here, and are not in `content`. Nothing comes back by that anywhere.
   */
  readonly keptHere: ReadonlySet<number>;
  /** The books of the shelves here that are on none afterwards: in the trash or deleted. */
  readonly leaving: readonly Book[];
  /** Years whose goal was changed on both sides to something else; `prefer` answered them. */
  readonly goalQuestions: readonly GoalQuestion[];
}

const uuidOf = (book: Book): string => {
  if (book.uuid === null) throw new Error('Syncing: a book without a uuid');
  return book.uuid.toLowerCase();
};
const byUuid = (books: readonly Book[]) => new Map(books.map((book) => [uuidOf(book), book]));

/** Yields between books (core/helpers/in-slices.ts). */
export function* mergeCopies(
  base: LibraryContent,
  mine: OwnLibrary,
  theirs: LibraryContent,
  now: number,
  prefer: 'mine' | 'theirs' = 'theirs',
): Generator<void, MergedCopies> {
  const old = byUuid(base.books);
  const own = byUuid(mine.books);
  const online = byUuid(theirs.books);
  const books: Book[] = [];
  const added: Book[] = [];
  const changed: Book[] = [];
  const removed: Book[] = [];
  const leaving: Book[] = [];
  const keptHere = new Set<number>();
  const gone = new Map(theirs.gone);

  for (const [uuid, book] of own) {
    yield;
    const other = online.get(uuid);
    const before = old.get(uuid);
    let next: Book | null = book;
    const isHere = isKeptHere(mine, book);
    if (!other && isHere) {
      keptHere.add(book.id!);
      continue;
    }
    if (other)
      // Added again elsewhere: that it is in the trash here has never been anybody's wish.
      next = mergeOne(
        before,
        isHere && !other.deleted ? book.copyWith({ deleted: false }) : book,
        other,
      );
    // Unless it was known here as deleted: then it has been added again since.
    else if (theirs.gone.has(uuid) && (before || !base.gone.has(uuid))) {
      // Deleted for good elsewhere. What was changed here since is not lost with it.
      if (before && sameBook(before, book)) {
        if (book.hasCover) {
          keepHere(book, keptHere, changed, leaving);
          continue;
        }
        next = null;
      } else if (!book.deleted) next = book.copyWith({ deleted: true });
    }
    if (next === null) removed.push(book);
    else {
      books.push(next);
      gone.delete(uuid);
      if (next !== book) changed.push(next);
    }
    if (!book.deleted && (next?.deleted ?? true)) leaving.push(book);
  }

  for (const [uuid, other] of online) {
    if (own.has(uuid)) continue;
    yield;
    const before = old.get(uuid);
    if (before && sameBook(before, other)) {
      gone.set(uuid, now);
      continue;
    }
    // New, or deleted for good here while it was changed elsewhere.
    const book = before && !other.deleted ? other.copyWith({ deleted: true }) : other;
    books.push(book);
    added.push(book);
  }

  const { goals, questions } = mergeGoals(base.goals, mine.goals, theirs.goals, prefer);
  return {
    content: { books, goals, gone },
    added,
    changed,
    removed,
    keptHere,
    leaving,
    goalQuestions: questions,
  };
}

function keepHere(book: Book, keptHere: Set<number>, changed: Book[], leaving: Book[]) {
  keptHere.add(book.id!);
  if (book.deleted) return;
  changed.push(book.copyWith({ deleted: true }));
  leaving.push(book);
}

/**
 * The library of here becomes the one online; the books of both keep id and cover. Those with a cover
 * that are not online go to the trash here (`keptHere`).
 */
export function takeOnline(mine: OwnLibrary, theirs: LibraryContent): MergedCopies {
  const own = byUuid(mine.books);
  const online = byUuid(theirs.books);
  const books: Book[] = [];
  const added: Book[] = [];
  const changed: Book[] = [];
  for (const [uuid, other] of online) {
    const book = own.get(uuid);
    const next = book ? (sameBook(book, other) ? book : asHere(book, other)) : other;
    books.push(next);
    if (!book) added.push(next);
    else if (next !== book) changed.push(next);
  }
  const removed: Book[] = [];
  const leaving: Book[] = [];
  const keptHere = new Set<number>();
  for (const [uuid, book] of own) {
    const other = online.get(uuid);
    if (!other && (book.hasCover || isKeptHere(mine, book)))
      keepHere(book, keptHere, changed, leaving);
    else {
      if (!other) removed.push(book);
      if (!book.deleted && (other?.deleted ?? true)) leaving.push(book);
    }
  }
  return {
    content: { ...theirs, books },
    added,
    changed,
    removed,
    keptHere,
    leaving,
    goalQuestions: [],
  };
}

/**
 * Another library has taken the place of the one online, and here are changes that were not sent:
 * what was added or changed since `base` is applied to the new one. What was deleted here, or taken
 * out of a list, is not. A book that was changed here and is not in the new library goes to the
 * trash; one that was not changed goes.
 */
export function* addUnsent(
  base: LibraryContent,
  mine: OwnLibrary,
  theirs: LibraryContent,
  now: number,
  prefer: 'mine' | 'theirs' = 'theirs',
): Generator<void, MergedCopies> {
  const own = byUuid(mine.books);
  const online = byUuid(theirs.books);
  const old = byUuid(base.books);
  // As if it had been deleted online, one by one, what the new library does not have.
  const gone = new Map(theirs.gone);
  for (const uuid of old.keys())
    if (own.has(uuid) && !online.has(uuid) && !gone.has(uuid)) gone.set(uuid, now);
  const result = yield* mergeCopies(
    {
      goals: base.goals,
      gone: base.gone,
      // What is not here any more was never here: so it is no deletion.
      books: [...old].flatMap(([uuid, book]) => {
        const mineNow = own.get(uuid);
        return mineNow ? [withoutRemoved(book, mineNow)] : [];
      }),
    },
    mine,
    { ...theirs, gone },
    now,
    prefer,
  );
  // The markers that were only made up for this are none for the new library.
  const { content } = result;
  const kept = [...content.gone].filter(([uuid]) => theirs.gone.has(uuid));
  return { ...result, content: { ...content, gone: new Map(kept) } };
}

/** Those of `before` that are still in `after`, one for one: two that are the same are two. */
function kept<T>(before: readonly T[], after: readonly T[], text: (entry: T) => string): T[] {
  const left = new Map<string, number>();
  for (const entry of after) left.set(text(entry), (left.get(text(entry)) ?? 0) + 1);
  return before.filter((entry) => {
    const count = left.get(text(entry)) ?? 0;
    left.set(text(entry), count - 1);
    return count > 0;
  });
}

/** More than this is not compared pair by pair; no reader has such a list, or such a day. */
const MAX_PAIRS = 1_000_000;

/**
 * The same for a list whose order counts: of equal ones, those that stand where they still are. Of
 * a list that is too long none: then nothing counts as taken out, and both sides keep all they have.
 */
function keptInOrder<T>(before: readonly T[], after: readonly T[], text: (entry: T) => string) {
  const [a, b] = [before.map(text), after.map(text)];
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let [i, j] = [a.length, b.length];
  while (i > start && j > start && a[i - 1] === b[j - 1]) {
    i--;
    j--;
  }
  const [rows, columns] = [i - start, j - start];
  const stays = new Set<number>();
  const used = new Set<number>();
  if (rows * columns > MAX_PAIRS) return [];
  // The longest common part of what is left in the middle.
  const width = columns + 1;
  const longest = new Uint32Array((rows + 1) * width);
  for (let r = rows - 1; r >= 0; r--)
    for (let c = columns - 1; c >= 0; c--)
      longest[r * width + c] =
        a[start + r] === b[start + c]
          ? longest[(r + 1) * width + c + 1]! + 1
          : Math.max(longest[(r + 1) * width + c]!, longest[r * width + c + 1]!);
  for (let r = 0, c = 0; r < rows && c < columns;)
    if (a[start + r] === b[start + c]) {
      stays.add(start + r++);
      used.add(start + c++);
    } else if (longest[(r + 1) * width + c]! >= longest[r * width + c + 1]!) r++;
    else c++;
  // What only stands somewhere else now has not been taken out either.
  const middle = [];
  for (let at = start; at < i; at++) if (!stays.has(at)) middle.push(at);
  const others = b.slice(start, j).filter((_, at) => !used.has(start + at));
  for (const at of kept(
    middle.map((at) => ({ at, text: a[at]! })),
    others.map((t) => ({ at: 0, text: t })),
    (x) => x.text,
  ))
    stays.add(at.at);
  return before.filter((_, at) => at < start || at >= i || stays.has(at));
}

/** Day by day: marks of different days are never the same. */
function keptProgress(before: readonly ProgressEntry[], after: readonly ProgressEntry[]) {
  const byDay = (entries: readonly ProgressEntry[]) => {
    const days = new Map<string, ProgressEntry[]>();
    for (const entry of entries) {
      const day = days.get(entry.day);
      if (day) day.push(entry);
      else days.set(entry.day, [entry]);
    }
    return days;
  };
  const now = byDay(after);
  const stays = new Set<ProgressEntry>();
  for (const [day, entries] of byDay(before))
    for (const entry of keptInOrder(entries, now.get(day) ?? [], (x) => JSON.stringify(x)))
      stays.add(entry);
  return before.filter((entry) => stays.has(entry));
}

/** `base` without the list entries that `mine` has no more. */
function withoutRemoved(base: Book, mine: Book): Book {
  const tags = kept(base.tagList, mine.tagList, String);
  return base.copyWith({
    tags: tags.length > 0 ? tags.join(TAG_SEPARATOR) : null,
    readings: keptInOrder(base.readings, mine.readings, String),
    progress: keptProgress(base.progress, mine.progress),
    quotes: kept(base.quotes, mine.quotes, (entry) => JSON.stringify(entry)),
    genres: kept(base.genres, mine.genres, genreKey),
    versions: kept(base.versions, mine.versions, (entry) => JSON.stringify(entry)),
  });
}

/**
 * The base when nobody knows whether `sent`, this device's last save, was taken. What is online just
 * as it was sent, both sides have had. What is still as in the older `base`, or was not changed by
 * the save, is told by that one. For the rest nobody can say what came from where: without a base
 * both sides are kept. Yields between books.
 */
export function* likelyBase(
  base: LibraryContent,
  sent: LibraryContent,
  theirs: LibraryContent,
  mine: OwnLibrary,
): Generator<void, LibraryContent> {
  const old = byUuid(base.books);
  const ours = byUuid(sent.books);
  const online = byUuid(theirs.books);
  const own = byUuid(mine.books);
  const books: Book[] = [];
  const gone = new Map(base.gone);
  for (const uuid of new Set([...old.keys(), ...ours.keys()])) {
    yield;
    const [before, after, other] = [old.get(uuid), ours.get(uuid), online.get(uuid)];
    const when = theirs.gone.get(uuid);
    // Added again by the save, and online a later deletion than the one known here.
    if (after && when !== undefined && when !== gone.get(uuid)) gone.delete(uuid);
    if (after && other && sameBook(after, other)) books.push(after);
    else if (!after && when !== undefined) gone.set(uuid, when);
    else if (before && ((after && sameBook(before, after)) || (other && sameBook(before, other))))
      books.push(before);
    // Deleted here since: online it is something else, so it comes back in the trash.
    else if (!own.has(uuid)) books.push((after ?? before)!);
  }

  const [was, had, has, now] = [base, sent, theirs, mine].map(({ goals }) => targetsOf(goals)) as [
    Years,
    Years,
    Years,
    Years,
  ];
  const goals: YearlyChallenge[] = [];
  for (const year of new Set([...was.keys(), ...had.keys()])) {
    const [before, after, other, here] = [was, had, has, now].map(
      (years) => years.get(year) ?? NONE,
    );
    const pick = (i: number) => {
      const [a, b, c] = [before![i]!, after![i]!, other![i]!];
      if (c === b) return b;
      if (a === b || c === a) return a;
      // Neither side may look unchanged: the reader is asked.
      return here![i] === b ? a : b;
    };
    goals.push(goalOf(year, [pick(0), pick(1), pick(2), pick(3)]));
  }
  return { books, goals, gone };
}

const sameBook = (a: Book, b: Book) => canonicalBook(a) === canonicalBook(b);

/** `mine` itself when nothing changes here. A side that is as in `base` takes the other exactly. */
function mergeOne(base: Book | undefined, mine: Book, theirs: Book): Book {
  const [a, b] = [canonicalBook(mine), canonicalBook(theirs)];
  if (a === b) return mine;
  const before = base && canonicalBook(base);
  if (b === before) return mine;
  if (a === before) return asHere(mine, theirs);
  return mergeBook(mine, theirs, base)?.book ?? mine;
}

/** What the other side says, with what is only this device's. */
const asHere = (mine: Book, theirs: Book): Book =>
  theirs.copyWith({
    id: mine.id,
    uuid: mine.uuid,
    hasCover: mine.hasCover,
    blurHash: mine.blurHash,
  });

type Targets = readonly [
  books: number | null,
  pages: number | null,
  monthlyBooks: number | null,
  monthlyPages: number | null,
];
type Years = Map<number, Targets>;
const NONE: Targets = [null, null, null, null];

const targetsOf = (goals: readonly YearlyChallenge[]) => {
  const years = new Map<number, Targets>();
  // Of two goals for a year the app shows the first.
  for (const { year, books, pages, monthly } of goals)
    if (!years.has(year))
      years.set(year, [books, pages, monthly?.books ?? null, monthly?.pages ?? null]);
  return years;
};
const goalOf = (year: number, [books, pages, monthlyBooks, monthlyPages]: Targets) =>
  new YearlyChallenge(year, books, pages, { books: monthlyBooks, pages: monthlyPages });

/** Target by target; taking one away is a change like any other. */
function mergeGoals(
  base: readonly YearlyChallenge[],
  mine: readonly YearlyChallenge[],
  theirs: readonly YearlyChallenge[],
  prefer: 'mine' | 'theirs',
): { goals: YearlyChallenge[]; questions: GoalQuestion[] } {
  const [old, own, online] = [targetsOf(base), targetsOf(mine), targetsOf(theirs)];
  const goals: YearlyChallenge[] = [];
  const questions: GoalQuestion[] = [];
  for (const year of [...new Set([...own.keys(), ...online.keys()])].sort((a, b) => a - b)) {
    const [before, a, b] = [old, own, online].map((years) => years.get(year) ?? NONE) as [
      Targets,
      Targets,
      Targets,
    ];
    const pick = (i: number, side: 'mine' | 'theirs') => {
      if (a[i] === b[i] || b[i] === before[i]) return a[i]!;
      if (a[i] === before[i]) return b[i]!;
      return side === 'mine' ? a[i]! : b[i]!;
    };
    const all = (side: 'mine' | 'theirs'): Targets => [
      pick(0, side),
      pick(1, side),
      pick(2, side),
      pick(3, side),
    ];
    const [asMine, asTheirs] = [all('mine'), all('theirs')];
    // As the year would be with either answer, not as either side has it.
    if (asMine.some((target, i) => target !== asTheirs[i]))
      questions.push({ year, mine: goalOf(year, asMine), theirs: goalOf(year, asTheirs) });
    const next = prefer === 'mine' ? asMine : asTheirs;
    if (next.some((target) => target !== null)) goals.push(goalOf(year, next));
  }
  return { goals, questions };
}

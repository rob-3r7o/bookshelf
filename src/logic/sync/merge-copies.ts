// What one device does with the copy online (plans/sync/protocol.md, "One exchange"): three sides,
// `base` being the copy that this device and the one online both come from. Pure: no database, no
// network. The books are found by uuid alone; matching strangers is for joining. No Dart counterpart.
import { mergeBook } from '../../core/helpers/merge/merge-book';
import { TAG_SEPARATOR, type Book } from '../../model/book';
import { YearlyChallenge } from '../../model/yearly-challenge';
import { canonicalBook, type LibraryContent } from './online-copy';

/** The library of this device; what it deleted for good is what `base` has and it has not. */
export type OwnLibrary = Pick<LibraryContent, 'books' | 'goals'>;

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
  const gone = new Map(theirs.gone);

  for (const [uuid, book] of own) {
    yield;
    const other = online.get(uuid);
    const before = old.get(uuid);
    let next: Book | null = book;
    if (other) next = mergeOne(before, book, other);
    else if (theirs.gone.has(uuid)) {
      // Deleted for good elsewhere. What was changed here since is not lost with it.
      if (before && sameBook(before, book)) next = null;
      else if (!book.deleted) next = book.copyWith({ deleted: true });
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
    leaving,
    goalQuestions: questions,
  };
}

/** The library of here becomes exactly the one online; the books of both keep id and cover. */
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
  const removed = [...own].filter(([uuid]) => !online.has(uuid)).map(([, book]) => book);
  return {
    content: { ...theirs, books },
    added,
    changed,
    removed,
    leaving: [...own.values()].filter(
      (b) => !b.deleted && (online.get(uuidOf(b))?.deleted ?? true),
    ),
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
  for (const uuid of old.keys()) if (own.has(uuid) && !online.has(uuid)) gone.set(uuid, now);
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
  return result;
}

/** `base` without the list entries that `mine` has no more. */
function withoutRemoved(base: Book, mine: Book): Book {
  const kept = <T>(before: readonly T[], after: readonly T[], text: (entry: T) => string) => {
    const left = new Set(after.map(text));
    return before.filter((entry) => left.has(text(entry)));
  };
  const tags = kept(base.tagList, mine.tagList, String);
  return base.copyWith({
    tags: tags.length > 0 ? tags.join(TAG_SEPARATOR) : null,
    readings: kept(base.readings, mine.readings, String),
    progress: kept(base.progress, mine.progress, (entry) => JSON.stringify(entry)),
    quotes: kept(base.quotes, mine.quotes, (entry) => JSON.stringify(entry)),
    versions: kept(base.versions, mine.versions, (entry) => JSON.stringify(entry)),
  });
}

/**
 * The base when nobody knows whether `sent`, this device's last save, was taken: whatever is online
 * just as it was sent, both sides have had. For the rest the older `base` stays.
 */
export function likelyBase(
  base: LibraryContent,
  sent: LibraryContent,
  theirs: LibraryContent,
): LibraryContent {
  const books = byUuid(base.books);
  const ours = byUuid(sent.books);
  for (const [uuid, book] of byUuid(theirs.books)) {
    const own = ours.get(uuid);
    if (own && sameBook(own, book)) books.set(uuid, own);
  }
  const goals = new Map(base.goals.map((goal) => [goal.year, goal]));
  for (const goal of theirs.goals)
    if (sent.goals.some((own) => JSON.stringify(own) === JSON.stringify(goal)))
      goals.set(goal.year, goal);
  return { ...base, books: [...books.values()], goals: [...goals.values()] };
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

// Which book of a backup is which book of the library (plans/sync/merge.md): by uuid, else by ISBN,
// else by title and author, each book once. Pure.
//
// Only the uuid, and an ISBN that each side has once, are sure. In every other case two copies could
// become one, so the reader is asked, unless the library's book already says all that the backup's
// says: then nothing would be written anyway.
import { canonicalIsbn } from '../../../resources/open-library-ids';
import type { Book } from '../../../model/book';
import { foldName } from '../backup/already-present';
import { mergeBook, type MergedBook } from './merge-book';

/** By the book of the backup: the library's book that it is, or null for a separate book. */
export type Answers = ReadonlyMap<Book, Book | null>;

export interface Question {
  /** The backup's book. */
  readonly book: Book;
  /** The library's books that it could be, the likeliest first; never empty. */
  readonly candidates: readonly Book[];
}

export interface Matches {
  /** Every book of the backup that is not in `questions`; null: the library does not have it. */
  readonly sure: Answers;
  readonly questions: readonly Question[];
  /** One for each question. */
  readonly suggested: Answers;
  /** `mergeBook` for a pair, computed once. */
  merged(mine: Book, theirs: Book): MergedBook | null;
}

const isbnOf = (book: Book) => canonicalIsbn(book.isbn);
const otherIsbns = (book: Book) =>
  book.versions.flatMap(
    ({ values: { isbn } }) => canonicalIsbn(typeof isbn === 'string' ? isbn : null) ?? [],
  );
const uuidOf = (book: Book) => book.uuid?.toLowerCase() ?? null;

/** What books are looked up by, computed once for each book. */
interface Keys {
  isbn: string | null;
  /** With those of its other versions: the ISBN shown can have been corrected since. */
  isbns: ReadonlySet<string>;
  /** Of title and author, also when they are empty. */
  name: string;
  /** Title and author are both there, so the name says something. */
  named: boolean;
}

/** Yields between books (in-slices.ts). `library` has each uuid once, and so has `backup`. */
export function* matchBooks(
  library: readonly Book[],
  backup: readonly Book[],
): Generator<void, Matches> {
  const known = new Map<Book, Keys>();
  for (const book of [...library, ...backup]) {
    const [title, author] = [foldName(book.title), foldName(book.author)];
    const isbn = isbnOf(book);
    known.set(book, {
      isbn,
      isbns: new Set([...(isbn === null ? [] : [isbn]), ...otherIsbns(book)]),
      name: JSON.stringify([title, author]),
      named: title !== '' && author !== '',
    });
    yield;
  }
  const keys = (book: Book) => known.get(book)!;

  const results = new Map<Book, Map<Book, MergedBook | null>>();
  const merged = (mine: Book, theirs: Book) => {
    let ofBook = results.get(theirs);
    if (!ofBook) results.set(theirs, (ofBook = new Map<Book, MergedBook | null>()));
    let result = ofBook.get(mine);
    if (result === undefined) ofBook.set(mine, (result = mergeBook(mine, theirs)));
    return result;
  };

  const sure = new Map<Book, Book | null>();
  const free = new Set(library);
  const left = new Set(backup);
  const pair = (theirs: Book, mine: Book) => {
    sure.set(theirs, mine);
    free.delete(mine);
    left.delete(theirs);
  };

  // 1. The uuid. `twins`: the keys of the books found by it.
  const byUuid = new Map(library.map((book) => [uuidOf(book), book]));
  const twins = new Set<string>();
  for (const book of backup) {
    const uuid = uuidOf(book);
    const mine = uuid === null ? undefined : byUuid.get(uuid);
    if (!mine) continue;
    pair(book, mine);
    for (const { isbn, name } of [keys(book), keys(mine)]) {
      if (isbn !== null) twins.add(isbn);
      twins.add(name);
    }
  }

  const byIsbn = group(library, (book) => keys(book).isbns);
  const byName = group(library, (book) => [keys(book).name]);
  // 2. An ISBN that is there once on each side. Before the next step, which could give its book away
  // to one that says less. One that a book has as its other version counts too: the merge of the same
  // backup can have put it there, and must not make another book the only one that shows it.
  const there = group(backup, (book) => keys(book).isbns);
  const theOne = (isbn: string): Book | null =>
    there.get(isbn)?.length === 1 && byIsbn.get(isbn)?.length === 1 ? byIsbn.get(isbn)![0]! : null;
  for (const book of [...left]) {
    const { isbn } = keys(book);
    const mine = isbn === null ? null : theOne(isbn);
    if (mine && keys(mine).isbn === isbn && free.has(mine)) pair(book, mine);
  }
  // Then by an ISBN that one of them shows no more, unless any of its ISBNs is another book's too.
  const meant = new Map<Book, Book[]>();
  for (const book of left) {
    const isbns = [...keys(book).isbns];
    const [mine, other] = new Set(
      isbns.flatMap((isbn) => byIsbn.get(isbn) ?? []).filter((one) => free.has(one)),
    );
    if (mine && !other && isbns.some((isbn) => theOne(isbn) === mine))
      meant.set(mine, [...(meant.get(mine) ?? []), book]);
  }
  for (const [mine, [book, another]] of meant) if (!another) pair(book!, mine);

  const candidatesOf = (book: Book, needsName: boolean): Book[] => {
    const { isbns, name, named } = keys(book);
    const found = new Set([
      ...[...isbns].flatMap((isbn) => byIsbn.get(isbn) ?? []),
      ...((!needsName || named) && byName.get(name) ? byName.get(name)! : []),
    ]);
    return [...found].filter((mine) => free.has(mine));
  };

  // 3. Books that the library has in full: as many of them as can be (augmenting paths), so that a
  // backup merged a second time finds each of its books again.
  const inFull = new Map<Book, Book[]>();
  for (const book of left) {
    const having: Book[] = [];
    for (const mine of candidatesOf(book, false)) {
      if (merged(mine, book) === null) having.push(mine);
      yield;
    }
    if (having.length > 0) inFull.set(book, having);
  }
  const takenBy = new Map<Book, Book>();
  const place = (book: Book, tried: Set<Book>): boolean => {
    for (const mine of inFull.get(book) ?? []) {
      if (tried.has(mine)) continue;
      tried.add(mine);
      const other = takenBy.get(mine);
      if (other !== undefined && !place(other, tried)) continue;
      takenBy.set(mine, book);
      return true;
    }
    return false;
  };
  for (const book of inFull.keys()) {
    place(book, new Set());
    yield;
  }
  for (const [mine, book] of takenBy) pair(book, mine);

  // 4. The rest is asked, or new.
  const shareIsbn = (a: Keys, b: Keys) => [...a.isbns].some((isbn) => b.isbns.has(isbn));
  const rate = (mine: Book, theirs: Book): number => {
    const [a, b] = [keys(mine), keys(theirs)];
    return (
      (shareIsbn(a, b) ? 8 : 0) +
      (mine.dateAdded.compareTo(theirs.dateAdded) === 0 ? 4 : 0) +
      (a.name === b.name ? 2 : 0) +
      (mine.bookFormat === theirs.bookFormat ? 1 : 0)
    );
  };
  const questions: Question[] = [];
  for (const book of left) {
    yield;
    const candidates = candidatesOf(book, true).sort((a, b) => rate(b, book) - rate(a, book));
    if (candidates.length > 0) questions.push({ book, candidates });
    else sure.set(book, null);
  }
  const suggested = assign(questions, (mine, theirs) => {
    const [a, b] = [keys(mine), keys(theirs)];
    // Another edition.
    if (a.isbn !== null && b.isbn !== null && !shareIsbn(a, b)) return null;
    // Its twin was found by the uuid, so this one would have been too, were it in the library.
    if (theirs.uuid !== null && (twins.has(b.name) || (b.isbn !== null && twins.has(b.isbn))))
      return null;
    return rate(mine, theirs);
  });
  return { sure, questions, suggested, merged };
}

function group(
  books: readonly Book[],
  names: (book: Book) => Iterable<string>,
): Map<string, Book[]> {
  const groups = new Map<string, Book[]>();
  for (const book of books)
    for (const name of names(book)) {
      const others = groups.get(name);
      if (others) others.push(book);
      else groups.set(name, [book]);
    }
  return groups;
}

/** Each of the library's books once, the best pairs first; `rate` null: not this pair. */
function assign(
  questions: readonly Question[],
  rate: (mine: Book, theirs: Book) => number | null,
): Map<Book, Book | null> {
  const answers = new Map<Book, Book | null>(questions.map(({ book }) => [book, null]));
  const taken = new Set<Book>();
  questions
    .flatMap(({ book, candidates }) =>
      candidates.map((mine) => ({ book, mine, points: rate(mine, book) })),
    )
    .filter((pair): pair is typeof pair & { points: number } => pair.points !== null)
    .sort((a, b) => b.points - a.points)
    .forEach(({ book, mine }) => {
      if (answers.get(book) !== null || taken.has(mine)) return;
      answers.set(book, mine);
      taken.add(mine);
    });
  return answers;
}

/** One answer for all. A book that has nobody left to be the same as stays separate. */
export function answerAll(matches: Matches, how: 'same' | 'separate'): Answers {
  if (how === 'separate') return assign(matches.questions, () => null);
  const places = new Map(
    matches.questions.map(({ book, candidates }) => [
      book,
      new Map(candidates.map((mine, i) => [mine, i])),
    ]),
  );
  return assign(matches.questions, (mine, theirs) =>
    matches.suggested.get(theirs) === mine ? 1 : -places.get(theirs)!.get(mine)!,
  );
}

/**
 * `book` is `mine`, or a separate one. If another book was said to be `mine`, that one becomes
 * separate, for `mine` is one book: `freed`.
 */
export function answer(
  answers: Answers,
  book: Book,
  mine: Book | null,
): { answers: Answers; freed: Book | null } {
  const next = new Map(answers);
  let freed: Book | null = null;
  if (mine !== null)
    for (const [other, its] of answers)
      if (its === mine && other !== book) {
        next.set(other, null);
        freed = other;
      }
  next.set(book, mine);
  return { answers: next, freed };
}

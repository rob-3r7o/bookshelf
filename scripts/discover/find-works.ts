// Finds the Open Library work of every rated book: among the most read works, then by the ISBN,
// then by title and author. No Dart counterpart.
import { surnameOf } from '../../src/model/discover/text-key.ts';
import { faultOf } from './choose.ts';
import type { RatedBook } from './goodbooks.ts';
import type { Polite } from './http.ts';
import {
  addWorks,
  aroundOf,
  assign,
  authorKeys,
  isUnknown,
  namesOfBook,
  namesOfWork,
  titlesAgree,
  type Hints,
  type Match,
  type WorkIndex,
} from './match.ts';
import { worksById, worksByIsbn, worksByTitle } from './open-library.ts';
import { isDue, type State } from './state.ts';
import type { Work } from './work-doc.ts';

export interface Found {
  /** By the number of the book. */
  works: Map<number, Work>;
  /** Books that the ratings have twice: the number of the entry that stands for both. */
  doubles: Map<number, number>;
  /** How it was found, for the report. */
  how: Record<string, number>;
  /** The keys of an author at Open Library, by the name in the ratings. */
  authors: Map<string, Set<string>>;
  /** So many were not looked for by their title: the next run does it. */
  open: number;
}

/**
 * Well-known books that no rule finds: Open Library has them under another name of the author, or
 * under a title that others have as well. By their numbers in the ratings.
 */
const BY_HAND: ReadonlyMap<number, number> = new Map([
  [403, 244537], // The Art of War: Sun Tzu in Chinese letters
  [490, 2056818], // Maus I
  [568, 3577222], // Batman: The Dark Knight Returns
  [2223, 157343], // The Eagle Has Landed: Jack Higgins as Henry Patterson
  [2628, 15946518], // Why We Broke Up: Daniel Handler as Lemony Snicket
  [2819, 15168494], // Feed: Mira Grant as Seanan McGuire
]);

const note = (map: Map<number, Set<number>>, book: number, work: number) => {
  const known = map.get(book);
  if (known === undefined) map.set(book, new Set([work]));
  else known.add(work);
};

export interface Finding {
  /** `YYYY-MM-DD` */
  today: string;
  refresh: boolean;
  hasTime?: () => boolean;
  /** What earlier runs have found, see rated-works.ts: for books that the state has no work for. */
  pairs?: ReadonlyMap<number, number>;
}

/** What the search is asked for: without the subtitle, which others write differently. */
const askedTitle = (title: string) => title.split(/\s*[:(]/)[0]!;

export async function findWorks(
  client: Polite,
  books: readonly RatedBook[],
  index: WorkIndex,
  state: State,
  { today, refresh, hasTime, pairs = new Map() }: Finding,
): Promise<Found> {
  const how: Record<string, number> = {};
  // What was found before is not looked for again.
  const ids = new Set(books.map(({ id }) => id));
  const learned = [...state.works].filter(([, work]) => work > 0);
  const before = [...new Map([...pairs, ...learned, ...BY_HAND])].filter(([id]) => ids.has(id));
  const gone = before.map(([, work]) => work).filter((work) => !index.works.has(work));
  const asked = await worksById(client, [...new Set(gone)]);
  addWorks(index, asked.works);
  const settled = new Map<number, Work>();
  for (const [book, id] of before) {
    const work = index.works.get(id);
    if (work !== undefined) settled.set(book, work);
  }
  how['found before'] = settled.size;
  // Their work is known, but Open Library did not say how it is today: no reason for another one.
  const silent = new Set(asked.open);
  const waiting = new Set(before.flatMap(([book, work]) => (silent.has(work) ? [book] : [])));

  const wantedBooks = books.filter((book) => faultOf(book) === null);
  const [listed, seen] = [new Map<number, Set<number>>(), new Map<number, Set<number>>()];
  const around = aroundOf(books);
  let result = { found: new Map<number, Match>(), doubles: new Map<number, number>() };
  let authors = new Map<string, Set<string>>();
  const match = (name: string) => {
    const already = Math.max(settled.size, result.found.size + result.doubles.size);
    authors = authorKeys(books, index, { listed });
    const hints: Hints = { around, listed, seen, authors };
    result = assign(books, index, hints, settled);
    how[name] = result.found.size + result.doubles.size - already;
  };
  /** Those that were looked for in vain are looked for again now and then. */
  const missing = () =>
    wantedBooks.filter(
      ({ id }) =>
        !result.found.has(id) &&
        !result.doubles.has(id) &&
        !waiting.has(id) &&
        (state.works.get(id) !== 0 || (refresh && isDue(id, today))),
    );
  match('among the most read');

  const withIsbn = missing().filter(({ isbn }) => isbn !== '');
  const byIsbn = await worksByIsbn(
    client,
    withIsbn.map(({ isbn }) => isbn),
  );
  addWorks(index, byIsbn.works);
  for (const { id, isbn } of withIsbn)
    for (const work of byIsbn.found.get(isbn) ?? []) note(listed, id, work);
  match('by the ISBN');

  const wantedNow = () =>
    missing().map((book) => ({
      book,
      title: askedTitle(book.title),
      surname: isUnknown(book.authors[0]) ? '' : surnameOf(book.authors[0]!),
    }));
  type Wanted = ReturnType<typeof wantedNow>[number];
  const answered = new Set<number>();
  const look = (asked: readonly Wanted[], works: readonly Work[]) => {
    addWorks(index, works);
    for (const { book } of asked)
      for (const { id } of works)
        if (titlesAgree(namesOfBook(book), namesOfWork(index.works.get(id)!).all) > 0)
          note(seen, book.id, id);
  };
  // Most are found by the title of the work; only for the others it takes those of the editions.
  await worksByTitle(client, wantedNow(), look, { hasTime, editions: false });
  match('by title and author');
  const wanted = wantedNow();
  const lookAll = (asked: readonly Wanted[], works: readonly Work[]) => {
    look(asked, works);
    for (const { book } of asked) answered.add(book.id);
  };
  await worksByTitle(client, wanted, lookAll, { hasTime });
  match('by the title of an edition');

  const works = new Map<number, Work>();
  for (const [book, { work }] of result.found) works.set(book, work);
  for (const { id } of books) {
    if (waiting.has(id)) continue;
    const work = works.get(result.doubles.get(id) ?? id);
    if (work !== undefined) state.works.set(id, work.id);
    else if (answered.has(id)) state.works.set(id, 0);
  }
  const open = wanted.filter(({ book }) => !answered.has(book.id)).length;
  return { works, doubles: result.doubles, how, authors, open: open + waiting.size };
}

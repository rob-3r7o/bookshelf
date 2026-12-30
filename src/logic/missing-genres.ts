// "Find missing genres" (plans/genres.md, step 5): asks Open Library for the books that have none, and
// writes the suggestions the reader has kept. Asked by the work, else by the edition, else by the ISBN,
// one request a second at most. Nothing is written by the run itself. No Dart counterpart.
import { currentCoverGeneration, type Library } from '../core/helpers/backup/backup-general';
import type { SqlRow } from '../database/sql-db';
import {
  genresToString,
  hasDamagedGenres,
  listedGenre,
  parseGenres,
  type BookGenre,
} from '../model/book-genre';
import { ConnectivityService } from '../resources/connectivity-service';
import { workIdFromKey } from '../resources/open-library-ids';
import type { OpenLibraryService, ServiceFailure } from '../resources/open-library-service';
import { Repository } from '../resources/repository';
import {
  failedAttempt,
  startLookupRun,
  type LookupJob,
  type LookupRun,
  type LookupRunOptions,
} from './lookup-run';
import { defaultGenres } from './open-library/default-genres';
import { coverWorkLead, hasCoverWorkLead } from './open-library/resolve-cover-work';
import { serviceOf } from './open-library/types';

/** Open Library asks apps for no more than one request a second. */
export const REQUEST_GAP_MS = 1_000;

/** A book without a genre, as it was when it was listed. */
export interface GenrelessBook {
  id: number;
  isbn: string | null;
  olid: string | null;
  pages: number | null;
  /** Changes with a restore, after which an id names another book. */
  generation: string;
}

export interface GenreProposal {
  book: GenrelessBook;
  genres: readonly BookGenre[];
}

const textOrNull = (value: unknown) => (typeof value === 'string' ? value : null);
/** Not one whose genres are there but cannot be read. */
const hasNone = (raw: unknown) => parseGenres(raw).length === 0 && !hasDamagedGenres(raw);

/** The books that are not in the trash and have no genre. */
export async function listGenreless(
  lib: Pick<Library, 'db'>,
  ids?: readonly number[],
): Promise<GenrelessBook[]> {
  const only = ids ? ' AND id IN (SELECT value FROM json_each(?))' : '';
  // Before the books: a restore in between then makes them out of date, not another library's.
  const generation = await currentCoverGeneration(lib.db);
  const rows = await lib.db.select(
    `SELECT id, isbn, olid, pages, bs_genres FROM booksTable WHERE deleted = 0${only} ORDER BY id`,
    ids ? [JSON.stringify(ids)] : [],
  );
  return rows
    .filter((row) => hasNone(row.bs_genres))
    .map((row) => ({
      id: Number(row.id),
      isbn: textOrNull(row.isbn),
      olid: textOrNull(row.olid),
      pages: typeof row.pages === 'number' ? row.pages : null,
      generation,
    }));
}

/** How many of these can be looked up, and how many requests that takes at least. */
export function expectedRequests(books: readonly GenrelessBook[]): {
  books: number;
  requests: number;
} {
  const known = books.filter(hasCoverWorkLead);
  const byWork = known.filter((book) => coverWorkLead(book).work !== null).length;
  // An edition or an ISBN leads to the work, which is asked next.
  return { books: known.length, requests: 2 * known.length - byWork };
}

/**
 * Writes these genres in one transaction, all or nothing. Left out, and counted as `changed`: a book
 * that has a genre by now, wherever it came from, is gone or in the trash, or has another ISBN or
 * Open Library ID than when it was looked up.
 */
export async function saveProposals(
  lib: Pick<Library, 'db' | 'covers' | 'events'>,
  proposals: readonly GenreProposal[],
): Promise<{ saved: number; changed: number }> {
  const isSame = (row: SqlRow | undefined, { book }: GenreProposal) =>
    row !== undefined &&
    Number(row.deleted) === 0 &&
    hasNone(row.bs_genres) &&
    textOrNull(row.isbn) === book.isbn &&
    textOrNull(row.olid) === book.olid;
  const ids = await new Repository(lib).write(
    async () => {
      const generation = await currentCoverGeneration(lib.db);
      const rows = await lib.db.select(
        'SELECT id, isbn, olid, deleted, bs_genres FROM booksTable ' +
          'WHERE id IN (SELECT value FROM json_each(?))',
        [JSON.stringify(proposals.map(({ book }) => book.id))],
      );
      const byId = new Map(rows.map((row) => [Number(row.id), row]));
      const due = proposals.filter(
        (each) => each.book.generation === generation && isSame(byId.get(each.book.id), each),
      );
      if (due.length > 0)
        await lib.db.batch(
          due.map(({ book, genres }) => ({
            sql: 'UPDATE booksTable SET bs_genres = ? WHERE id = ?',
            bind: [genresToString(genres), book.id],
          })),
        );
      return due.map(({ book }) => book.id);
    },
    (written) => (written.length > 0 ? written : null),
  );
  return { saved: ids.length, changed: proposals.length - ids.length };
}

/** What an answer says that matters here. */
interface Known {
  work: string | null;
  subjects: readonly string[];
  pages: number | null;
}
type Answer = { ok: true; value: Known } | { ok: false; reason: ServiceFailure };

/** What Open Library has said, so that no work is asked for twice, also after a run was stopped. */
export type GenreAnswers = Map<string, Answer>;

export interface MissingGenresDeps extends Pick<
  LookupJob<GenrelessBook>,
  'events' | 'connectivity' | 'list'
> {
  service: Pick<OpenLibraryService, 'tryGetWork' | 'tryGetEdition' | 'tryGetEditionByISBN'>;
  answers: GenreAnswers;
  onFound(proposal: GenreProposal): void;
  gapMs?: number;
}

const pause = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const done = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal.addEventListener('abort', done);
    if (signal.aborted) done();
  });

/** One run over the books without a genre; what it finds goes to `onFound`. */
export function startMissingGenres(
  deps: MissingGenresDeps,
  opts: LookupRunOptions = {},
): LookupRun {
  const { service, answers, gapMs = REQUEST_GAP_MS } = deps;
  let nextAt = 0;
  const once = async (
    key: string,
    signal: AbortSignal,
    request: () => Promise<Answer>,
  ): Promise<Answer> => {
    const kept = answers.get(key);
    if (kept) return kept;
    const wait = nextAt - Date.now();
    if (wait > 0) await pause(Math.min(wait, gapMs), signal);
    if (signal.aborted) return { ok: false, reason: 'aborted' };
    nextAt = Date.now() + gapMs;
    const answer = await request();
    if (answer.ok || answer.reason === 'not-found') answers.set(key, answer);
    return answer;
  };
  const askWork = (work: string, signal: AbortSignal) =>
    once(work, signal, async () => {
      const result = await service.tryGetWork(work, { signal });
      if (!result.ok) return result;
      return { ok: true, value: { work, subjects: result.value.subjects, pages: null } };
    });
  const askEdition = (id: string, isIsbn: boolean, signal: AbortSignal) =>
    once(id, signal, async () => {
      const result = await (isIsbn
        ? service.tryGetEditionByISBN(id, { signal })
        : service.tryGetEdition(id, { signal }));
      if (!result.ok) return result;
      const { works, subjects, numberOfPages } = result.value;
      const work = workIdFromKey(works?.[0]?.key);
      return { ok: true, value: { work, subjects, pages: numberOfPages } };
    });

  return startLookupRun<GenrelessBook>(
    {
      events: deps.events,
      connectivity: deps.connectivity,
      list: deps.list,
      canAsk: hasCoverWorkLead,
      async attempt(book, { signal, isWanted }) {
        const lead = coverWorkLead(book);
        const isUnknown = (answer: Answer | null) =>
          answer === null || (!answer.ok && answer.reason === 'not-found');

        let work = lead.work === null ? null : await askWork(lead.work, signal);
        let edition: Answer | null = null;
        if (lead.edition !== null) edition = await askEdition(lead.edition, false, signal);
        // The ISBN is for a book without an id, or with one that Open Library does not know.
        if (isUnknown(work) && isUnknown(edition) && lead.isbn !== null)
          edition = await askEdition(lead.isbn, true, signal);
        if (edition?.ok && edition.value.work !== null)
          work = await askWork(edition.value.work, signal);
        if (!isWanted()) return 'ended';

        const failed = [work, edition].find(
          (each) => each !== null && !each.ok && !isUnknown(each),
        );
        if (failed && !failed.ok) return failedAttempt(failed.reason);

        const pages = book.pages ?? (edition?.ok ? edition.value.pages : null);
        // Those of the work first, as in the form.
        for (const answer of [work, edition]) {
          if (!answer?.ok) continue;
          const genres = await defaultGenres(answer.value.subjects, pages);
          if (!isWanted()) return 'ended';
          if (genres.length === 0) continue;
          deps.onFound({ book, genres: genres.map(listedGenre) });
          return 'found';
        }
        return 'notFound';
      },
    },
    opts,
  );
}

export async function browserMissingGenresDeps(
  lib: Library,
  own: Pick<MissingGenresDeps, 'answers' | 'onFound'>,
): Promise<MissingGenresDeps> {
  // Without it `defaultGenres` finds none, and every book would seem to have no genre.
  await import('../model/discover/subject-genres');
  return {
    ...own,
    events: lib.events,
    connectivity: new ConnectivityService(),
    list: (ids) => listGenreless(lib, ids),
    service: serviceOf(undefined),
  };
}

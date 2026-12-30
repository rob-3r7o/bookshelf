// Two libraries that both have books become one (plans/sync/protocol.md, "Joining"): the copy online
// is looked at like a backup that is merged, with the same preview and the same questions. Books
// that are the same take the name (uuid) of the one online, so that every device knows them by it.
// No Dart counterpart.
import type { Library } from '../../core/helpers/backup/backup-general';
import { withLibraryLock } from '../../core/helpers/backup/backup-general';
import {
  mergeBackup,
  type MergeOptions,
  type MergeReport,
  type PreparedMerge,
} from '../../core/helpers/backup/backup-merge';
import { runInSlices } from '../../core/helpers/in-slices';
import { matchBooks } from '../../core/helpers/merge/match-books';
import type { MergeChoices, MergePlan } from '../../core/helpers/merge/merge-library';
import type { SqlStatement } from '../../database/sql-db';
import { Book } from '../../model/book';
import { contentRevision } from '../../resources/content-revision';
import { CHALLENGE_SEPARATOR } from '../bloc/challenge-bloc/challenge-storage';
import { readKeptHere, type OnlineCopy, type Outcome } from './exchange';
import { isKeptHere } from './merge-copies';
import { readCopy } from './online-copy';
import { readSyncState, writeSyncStateStatement } from './sync-state';

export interface PreparedJoin {
  readonly merge: PreparedMerge;
  readonly online: OnlineCopy;
  /**
   * Books of here that were deleted for good on another device. They go to the trash, unless the
   * reader says that they are one of the books online.
   */
  readonly deletedOnline: readonly Book[];
  readonly link: string;
  readonly rev: number;
}

/** Syncing was stopped, or something else was decided, since the question. */
export class JoinOutdatedError extends Error {}

/** `asked`: what an exchange answered. Throws `CopyError` for a copy that cannot be read. */
export async function prepareJoin(
  lib: Library,
  { online, link, rev }: Extract<Outcome, { kind: 'joining' }>,
): Promise<PreparedJoin> {
  const theirs = await readCopy(online.bytes);
  const { books, keptHere, mine, revision } = await withLibraryLock(
    async () => ({
      books: (await lib.db.select('SELECT * FROM booksTable ORDER BY id')).map((row) =>
        Book.fromJSON(row),
      ),
      keptHere: await readKeptHere(lib.db),
      mine: await lib.challenges.load(),
      revision: await contentRevision(lib.db),
    }),
    { mode: 'shared' },
  );
  const goals = theirs.goals.map((goal) => JSON.stringify(goal));
  return {
    merge: {
      name: '',
      matches: await runInSlices(matchBooks(books, theirs.books)),
      goals: { mine, theirs: goals.length > 0 ? goals.join(CHALLENGE_SEPARATOR) : null },
      revision,
      // Covers are not in the copy.
      coverOf: () => undefined,
      coverDiffers: () => false,
    },
    online,
    // Of those that were kept here the reader knows.
    deletedOnline: books.filter(
      (book) => theirs.gone.has(book.uuid!.toLowerCase()) && !isKeptHere({ keptHere }, book),
    ),
    link,
    rev,
  };
}

/** All or nothing; the next exchange sends what the copy online does not have. */
export function confirmJoin(
  lib: Library,
  { merge, online, deletedOnline, link, rev }: PreparedJoin,
  choices: MergeChoices,
  opts: Pick<MergeOptions, 'skipSafetyCopy' | 'signal'> = {},
): Promise<MergeReport> {
  return mergeBackup(lib, merge, choices, {
    ...opts,
    within: async (plan) => {
      opts.signal?.throwIfAborted();
      const state = await readSyncState(lib.db);
      // Another link: started anew since, perhaps with another account.
      if (state?.link !== link || state.rev !== rev || state.state !== 'joining')
        throw new JoinOutdatedError();
      return [
        ...sameNames(merge, choices),
        ...inUse(plan),
        // By the name of before: a book that is one of those online has another now.
        ...deletedOnline.map(({ uuid }) => ({
          sql: 'UPDATE booksTable SET deleted = 1 WHERE uuid = ?',
          bind: [uuid],
        })),
        writeSyncStateStatement({
          ...state,
          state: 'ok',
          base: online.bytes,
          number: online.number,
          generation: online.generation,
          pending: null,
        }),
      ];
    },
    committed: async () => {
      const state = await readSyncState(lib.db);
      return state?.link === link && state.rev > rev;
    },
  });
}

function sameNames({ matches }: PreparedMerge, { answers }: MergeChoices): SqlStatement[] {
  const pairs = [
    ...matches.sure,
    ...matches.questions.map(({ book }) => [book, answers.get(book) ?? null] as const),
  ];
  return pairs.flatMap(([theirs, mine]) =>
    mine === null || mine.uuid?.toLowerCase() === theirs.uuid
      ? []
      : [{ sql: 'UPDATE booksTable SET uuid = ? WHERE id = ?', bind: [theirs.uuid, mine.id] }],
  );
}

/**
 * A book in the trash here that the other devices have on their shelves comes back. Merging a
 * backup leaves it there, but here that would put it in the trash on every device.
 */
const inUse = (plan: MergePlan): SqlStatement[] =>
  plan.inTrash.map(({ id }) => ({
    sql: 'UPDATE booksTable SET deleted = 0 WHERE id = ?',
    bind: [id],
  }));

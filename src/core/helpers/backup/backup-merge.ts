// "Merge" beside "Replace" when a backup is opened (plans/sync/merge.md): the backup's books are
// added to the library, and nothing in it is deleted. What becomes of each book is decided in
// ../merge, which knows neither the database nor the screen. No Dart counterpart.
//
// As for a restore, a copy of the library is saved first, the covers are written before the
// transaction, and everything else is one transaction. A merge that was cut off has changed nothing,
// and one that is done again changes nothing more.
import { insertBookStatement, updateBookStatement } from '../../../database/database-controler';
import { keepFromUndo } from '../../../database/last-import';
import type { SqlStatement } from '../../../database/sql-db';
import { saveChallengesStatement } from '../../../logic/bloc/challenge-bloc/challenge-storage';
import { Book } from '../../../model/book';
import { contentRevision } from '../../../resources/content-revision';
import { newCoverFileName } from '../../../resources/cover-store';
import {
  collectCoverGarbageQuietly,
  readCoverOf,
  setCoverStatements,
} from '../../../resources/covers';
import {
  newSafetyCopyName,
  removeOldSafetyCopies,
  setSafetyCopyStatement,
} from '../../../resources/safety-copy';
import { runInSlices } from '../in-slices';
import { matchBooks, type Matches } from '../merge/match-books';
import { UNKNOWN_DATE_MS } from '../merge/merge-book';
import { planMerge, type MergeChoices, type MergePlan } from '../merge/merge-library';
import { createBackupUnlocked } from './backup-export';
import {
  BackupError,
  currentCoverGeneration,
  withLibraryLock,
  type Library,
} from './backup-general';
import {
  notRestored,
  readBackupFile,
  SafetyCopyError,
  type BackupFile,
  type ParsedBackup,
  type RestoreOptions,
} from './backup-import';

/** A backup that was read and compared with the library; nothing is written yet. */
export interface PreparedMerge {
  readonly name: string;
  readonly matches: Matches;
  readonly goals: { readonly mine: string | null; readonly theirs: string | null };
  /** The library that it was compared with (content revision). */
  readonly revision: number;
  readonly coverOf: (book: Book) => Uint8Array | undefined;
  /** Whether a book of the library has another cover than the backup's book. */
  readonly coverDiffers: (mine: Book, source: Book) => boolean;
}

export interface MergeReport {
  added: number;
  /** How many of `added` are in the trash, as in the backup. */
  trashed: number;
  changed: number;
  equal: number;
  covers: number;
  /** Covers of the backup that were left out: the book has a different one. */
  otherCovers: number;
  /** The books that got another version of something: a value of this merge, or one of the backup. */
  otherVersions: readonly { id: number; title: string }[];
  goals: boolean;
}

export async function prepareMerge(lib: Library, file: BackupFile): Promise<PreparedMerge> {
  const parsed = await readBackupFile(lib, file, () => UNKNOWN_DATE_MS);
  const { books, mine, revision } = await withLibraryLock(
    async () => ({
      books: (await lib.db.select('SELECT * FROM booksTable ORDER BY id')).map((row) =>
        Book.fromJSON(row),
      ),
      mine: await lib.challenges.load(),
      revision: await contentRevision(lib.db),
    }),
    { mode: 'shared' },
  );
  const matches = await runInSlices(matchBooks(books, parsed.books));
  const coverOf = coversOf(parsed);
  return {
    name: file.name,
    matches,
    goals: { mine, theirs: parsed.challenges },
    revision,
    coverOf,
    coverDiffers: await compareCovers(lib, matches, coverOf),
  };
}

/** Covers read at the same time, each with its own turn at the lock: writers need not wait. */
const COVERS_AT_ONCE = 6;

/** Compares the covers of all books that are, or may turn out to be, the same book. */
async function compareCovers(
  lib: Library,
  { sure, questions }: Matches,
  coverOf: PreparedMerge['coverOf'],
): Promise<PreparedMerge['coverDiffers']> {
  const pairs: { mine: Book; source: Book }[] = [
    ...[...sure].map(([source, mine]) => ({ mine, source })),
    ...questions.flatMap(({ book, candidates }) =>
      candidates.map((mine) => ({ mine, source: book })),
    ),
  ].flatMap(({ mine, source }) => (mine?.hasCover && source.hasCover ? [{ mine, source }] : []));
  const different = new Map<Book, Set<Book>>();
  const compareNext = async (): Promise<void> => {
    for (let pair = pairs.pop(); pair; pair = pairs.pop()) {
      const { mine, source } = pair;
      const theirs = coverOf(source);
      if (!theirs) continue;
      const ours = await withLibraryLock(() => readCoverOf(lib, mine.id!), { mode: 'shared' });
      if (!ours || sameBytes(ours, theirs)) continue;
      const others = different.get(source) ?? new Set();
      different.set(source, others.add(mine));
    }
  };
  await Promise.all(Array.from({ length: COVERS_AT_ONCE }, compareNext));
  return (mine, source) => different.get(source)?.has(mine) ?? false;
}

const sameBytes = (a: Uint8Array, b: Uint8Array): boolean =>
  a.length === b.length && a.every((byte, i) => byte === b[i]);

const coversOf =
  ({ covers, coversWithoutId }: ParsedBackup) =>
  (book: Book) =>
    book.id === null ? coversWithoutId.get(book) : covers.get(book.id);

export const planOf = (
  { matches, goals, coverDiffers }: PreparedMerge,
  choices: MergeChoices,
  now: number = Date.now(),
): MergePlan => planMerge(matches, choices, goals, now, coverDiffers);

export interface MergeOptions extends RestoreOptions {
  /**
   * More that belongs in the same transaction, asked for under the library lock; it may throw, and
   * then nothing is written. With it there is something to write even when the plan is empty.
   */
  within?: (plan: MergePlan) => Promise<readonly SqlStatement[]>;
  /**
   * Whether that transaction was written, asked when the database gave no answer. Needed when
   * `within` may be all there is to write: that does not raise the content revision.
   */
  committed?: () => Promise<boolean>;
  /** Asked last right before the transaction: after it nothing is written. */
  signal?: AbortSignal;
}

/** What was prepared, with the reader's answers, all or nothing. */
export async function mergeBackup(
  lib: Library,
  prepared: PreparedMerge,
  choices: MergeChoices,
  opts: MergeOptions = {},
): Promise<MergeReport> {
  const plan = planOf(prepared, choices, lib.now?.());
  const writes = !plan.empty || opts.within !== undefined;
  let addedWithVersions: readonly Book[] = [];
  if (writes)
    addedWithVersions = await withLibraryLock(async () => {
      // Another tab: what the reader agreed to was about another library.
      if ((await contentRevision(lib.db)) !== prepared.revision)
        throw new BackupError('library-changed', 'The library changed since it was compared');
      return write(lib, prepared, plan, opts);
    });
  if (writes) lib.events.emit({ kind: 'books' });
  const goals = plan.goals.raw !== prepared.goals.mine;
  if (goals) lib.events.emit({ kind: 'challenges' });
  return {
    added: plan.added.length,
    trashed: plan.added.filter(({ book }) => book.deleted).length,
    changed: plan.changed.length,
    equal: plan.equal.length,
    covers:
      plan.added.filter(({ book }) => book.hasCover).length +
      plan.changed.filter(({ cover }) => cover).length,
    otherCovers: plan.otherCovers.length,
    otherVersions: [
      ...plan.changed.flatMap(({ book, gained, twoVersions }) =>
        book.versions.length > 0 && (twoVersions.length > 0 || gained.includes('bs_versions'))
          ? [book]
          : [],
      ),
      ...addedWithVersions,
    ].map(({ id, title }) => ({ id: id!, title })),
    goals,
  };
}

/** Caller holds the library lock. Returns the new books that have other versions, with their ids. */
async function write(
  lib: Library,
  { coverOf, goals, revision }: PreparedMerge,
  plan: MergePlan,
  opts: MergeOptions,
): Promise<Book[]> {
  const more = (await opts.within?.(plan)) ?? [];
  const copyName = opts.skipSafetyCopy ? null : newSafetyCopyName(lib.now?.());
  /** Undo our own file writes; anything left is removed at the next startup. */
  const discard = async () => {
    await collectCoverGarbageQuietly(lib);
    if (copyName !== null) await lib.safetyCopies.remove(copyName).catch(() => undefined);
  };
  if (copyName !== null) {
    try {
      const { bytes } = await createBackupUnlocked(lib);
      await lib.safetyCopies.write(copyName, bytes);
    } catch (e) {
      await discard();
      throw new SafetyCopyError(e);
    }
  }

  const statements: SqlStatement[] = [];
  /** With the place of the statement that adds the book. */
  const withVersions: { book: Book; at: number }[] = [];
  try {
    const generation = await currentCoverGeneration(lib.db);
    /** Writes the backup's cover, if there is one, and points the book at it. */
    const cover = async (source: Book, id: number | 'lastInsert') => {
      const bytes = coverOf(source);
      if (!source.hasCover || !bytes) return;
      const file = newCoverFileName();
      await lib.covers.writeFile(generation, file, bytes);
      statements.push(...setCoverStatements(id, file));
    };
    for (const { book, source } of plan.added) {
      if (book.versions.length > 0) withVersions.push({ book, at: statements.length });
      statements.push(insertBookStatement(book.copyWith({ hasCover: false })));
      await cover(source, 'lastInsert');
    }
    for (const change of plan.changed) {
      statements.push(updateBookStatement(change.book, { keepBlurHash: !change.cover }));
      if (change.cover) await cover(change.source, change.mine.id!);
    }
  } catch (e) {
    // First: with our files deleted, a full disk would no longer look full.
    const error = await notRestored(e);
    await discard();
    throw error;
  }
  statements.push(
    keepFromUndo([...plan.changed.map(({ mine }) => mine), ...plan.equal].map((b) => b.id!)),
  );
  if (plan.goals.raw !== goals.mine) statements.push(saveChallengesStatement(plan.goals.raw));
  if (copyName !== null) statements.push(setSafetyCopyStatement(copyName));
  for (const statement of more) statements.push(statement);
  if (opts.signal?.aborted) {
    await discard();
    opts.signal.throwIfAborted();
  }
  let ids: number[] | null = null;
  try {
    ids = (await lib.db.batch(statements)).lastInsertRowids;
  } catch (e) {
    // A rejected call does not prove that nothing was committed: the worker can die after the
    // commit, before its reply. Every merge of a backup that is written raises the content revision.
    const isCommitted =
      opts.committed ?? (async () => (await contentRevision(lib.db)) !== revision);
    const committed = await isCommitted().catch(() => null);
    if (committed === null)
      throw new BackupError(
        'result-unknown',
        `The database stopped during the merge: ${e instanceof Error ? e.message : String(e)}`,
        [],
        { cause: e },
      );
    if (!committed) {
      const error = await notRestored(e);
      await discard();
      throw error;
    }
  }
  // Committed: leftover files are harmless and removed again at the next startup.
  await collectCoverGarbageQuietly(lib);
  await removeOldSafetyCopies(lib).catch((e: unknown) =>
    console.warn('Safety copy cleanup failed; will retry at startup', e),
  );
  const added: Book[] = [];
  for (const { book, at } of withVersions) {
    // Without the answer of the database the uuid still names the book.
    const id =
      ids?.[at] ??
      (await lib.db
        .select('SELECT id FROM booksTable WHERE uuid = ?', [book.uuid])
        .then(([row]) => row?.id)
        .catch(() => undefined));
    if (typeof id === 'number') added.push(book.copyWith({ id }));
  }
  return added;
}

// Books from earlier online copies (plans/sync/older-copies.md): what a copy has and this library does
// not comes back as new books. A new uuid, so that no deletion that any device still knows of can
// take one away again. Nothing that is here is changed. No Dart counterpart.
import { withLibraryLock, type Library } from '../../core/helpers/backup/backup-general';
import { foldName } from '../../core/helpers/backup/already-present';
import { runInSlices } from '../../core/helpers/in-slices';
import { insertBookStatement } from '../../database/database-controler';
import type { Book } from '../../model/book';
import { contentRevision } from '../../resources/content-revision';
import { canonicalIsbn } from '../../resources/open-library-ids';
import { readKept } from '../account/account-device';
import { readLibrary, sharedBooks, type ReadLibrary } from './exchange';
import { canonicalText, CopyError, packCopy, readCopy, schemaFor } from './online-copy';
import { fetchCopy, listCopies, type Caller, type CopyInfo, type Refusal } from './sync-api';
import { readSyncState, type SyncState } from './sync-state';

/**
 * `outdated`: since the screen was opened, syncing was stopped or started anew, somebody else has signed
 * in, or the reader has to decide something about the library first.
 */
interface Outdated {
  kind: 'outdated';
}
const OUTDATED: Outdated = { kind: 'outdated' };

export interface MissingBook {
  /** As it is in the copy. */
  readonly book: Book;
  /** A book like it is here, on the shelves or in the trash. */
  readonly isDouble: boolean;
}

export interface CopyList {
  kind: 'ok';
  /** The newest first. */
  copies: CopyInfo[];
  /** Another device has saved since: what is new there comes by syncing, and would be here twice. */
  isBehind: boolean;
}

export interface OpenedCopy {
  kind: 'ok';
  missing: MissingBook[];
}

export type OlderProblem =
  | Refusal['kind']
  | Outdated['kind']
  /** `pruned`: that copy is not online any more. */
  | 'pruned'
  | 'damaged'
  | 'newer'
  | 'too-big'
  /**
   * What is kept here of the last sync cannot be read: how much has to be sent is not known, and the
   * next exchange begins with joining anew (`readState` says what that can do).
   */
  | 'unknown-size'
  /** Something in the library here cannot be sent, whatever is added. */
  | 'unsendable'
  | 'busy';

/** As often as an exchange begins again. */
const TURNS = 5;

/** For one opening of the screen, and the account and the start of syncing (`link`) it was opened for. */
export class OlderCopies {
  /**
   * The new uuid of each book of a copy, by its uuid there. Kept when it is not known whether it was
   * written, and for all copies: so the same book is never added twice.
   */
  private readonly names = new Map<string, string>();

  constructor(
    private readonly lib: Library,
    private readonly link: string,
    private readonly account: string,
  ) {}

  async list(signal?: AbortSignal): Promise<CopyList | Refusal | Outdated> {
    const before = await this.readState();
    if (!before) return OUTDATED;
    const answer = await listCopies(callerOf(before, signal));
    if (answer.kind !== 'ok') return answer;
    // After the answer: what was synced meanwhile counts.
    const state = await this.readState();
    if (!state) return OUTDATED;
    const known = answer.copies.filter(({ number }) => number <= state.number);
    const isBehind = known.length < answer.copies.length;
    if (known[0]?.number === state.number && (await this.saysTheSame(state))) known.shift();
    return { kind: 'ok', copies: known, isBehind };
  }

  async open(
    { number }: CopyInfo,
    signal?: AbortSignal,
  ): Promise<OpenedCopy | { kind: OlderProblem }> {
    const before = await this.readState();
    if (!before) return OUTDATED;
    const copy = await fetchCopy(callerOf(before, signal), number);
    if (copy.kind !== 'ok') return copy;
    let books: readonly Book[];
    try {
      ({ books } = await readCopy(copy.bytes));
    } catch (error) {
      if (!(error instanceof CopyError)) throw error;
      return { kind: error.kind === 'newer' ? 'newer' : 'damaged' };
    }
    const here = await readLibrary(this.lib);
    if (!(await this.readState())) return OUTDATED;
    const missing = await runInSlices(this.missingSteps(books, here.books));
    return { kind: 'ok', missing };
  }

  /** `books` as they are in a copy. All of them that are not here by now, or none; back with their ids. */
  async add(
    books: readonly Book[],
  ): Promise<{ kind: 'added'; books: Book[]; leftOut: number } | { kind: OlderProblem }> {
    for (let turn = 0; turn < TURNS; turn++) {
      const state = await this.readState();
      if (!state) return OUTDATED;
      const here = await readLibrary(this.lib);
      const added = this.notHere(books, here.books).map((book) =>
        book.copyWith({ id: null, uuid: this.nameOf(book), deleted: false }),
      );
      const leftOut = books.length - added.length;
      if (added.length === 0) return { kind: 'added', books: [], leftOut };
      // Outside the lock: it takes a while.
      const problem = await sizeProblem(here, added, state);
      if (problem) return { kind: problem };
      const end = await withLibraryLock(async () => {
        const now = await this.readState();
        if (!now) return OUTDATED;
        // Another copy or save is kept by now, which has to be read too.
        if (now.rev !== state.rev) return null;
        // None of the books has come here meanwhile, and nothing else that would need the room.
        if ((await contentRevision(this.lib.db)) !== here.revision) return null;
        let ids: (number | undefined)[];
        try {
          ids = (await this.lib.db.batch(added.map(insertBookStatement))).lastInsertRowids;
        } catch (error) {
          // The database's worker can die after the commit, before its answer: read what is there.
          ids = await this.idsOf(added);
          if (ids[0] === undefined) throw error;
        }
        const books = added.map((book, i) => book.copyWith({ id: ids[i]! }));
        return { kind: 'added' as const, books, leftOut };
      });
      if (end === null) continue;
      if (end.kind === 'added') this.lib.events.emit({ kind: 'books' });
      return end;
    }
    return { kind: 'busy' };
  }

  /**
   * Null: not what the screen was opened for any more. Only while syncing is settled: joining, which
   * also follows a restore, can give a book its old uuid again, by which another device may delete it.
   */
  private async readState(): Promise<SyncState | null> {
    const state = await readSyncState(this.lib.db);
    const isStill =
      state?.link === this.link &&
      state.account === this.account &&
      state.state === 'ok' &&
      readKept()?.accountId === this.account;
    return isStill ? state : null;
  }

  /** Whether the library here says what the copy does that it was last brought together with. */
  private async saysTheSame({ base }: SyncState): Promise<boolean> {
    if (!base) return false;
    try {
      const online = await readCopy(base);
      const library = await readLibrary(this.lib);
      const { goals } = library;
      const books = sharedBooks(library);
      if (books.length !== online.books.length) return false;
      const mine = await canonicalText({ books, goals, gone: online.gone });
      return mine === (await canonicalText(online));
    } catch (error) {
      if (error instanceof CopyError) return false; // Broken here; the one online may be whole.
      throw error;
    }
  }

  private nameOf({ uuid }: Book): string {
    const name = this.names.get(uuid!) ?? crypto.randomUUID();
    this.names.set(uuid!, name);
    return name;
  }

  /** Those that are here neither as they were nor by the name that they got from here. */
  private notHere(books: readonly Book[], here: readonly Book[]): Book[] {
    const uuids = new Set(here.map(({ uuid }) => uuid!.toLowerCase()));
    return books.filter(({ uuid }) => {
      const name = this.names.get(uuid!);
      return !uuids.has(uuid!) && (name === undefined || !uuids.has(name));
    });
  }

  private *missingSteps(
    books: readonly Book[],
    here: readonly Book[],
  ): Generator<void, MissingBook[]> {
    const isbns = new Set<string>();
    const names = new Set<string>();
    for (const book of here) {
      const isbn = canonicalIsbn(book.isbn);
      if (isbn !== null) isbns.add(isbn);
      names.add(titleAndAuthor(book));
      yield;
    }
    const missing: MissingBook[] = [];
    for (const book of this.notHere(books, here)) {
      const isbn = canonicalIsbn(book.isbn);
      const isDouble = (isbn !== null && isbns.has(isbn)) || names.has(titleAndAuthor(book));
      missing.push({ book, isDouble });
      yield;
    }
    const { compare } = new Intl.Collator(undefined, { numeric: true });
    return missing.sort(
      ({ book: a }, { book: b }) => compare(a.title, b.title) || compare(a.author, b.author),
    );
  }

  private async idsOf(books: readonly Book[]): Promise<(number | undefined)[]> {
    const rows = await this.lib.db.select(
      'SELECT id, uuid FROM booksTable WHERE uuid IN (SELECT value FROM json_each(?))',
      [JSON.stringify(books.map(({ uuid }) => uuid))],
    );
    const ids = new Map(rows.map(({ id, uuid }) => [uuid, Number(id)]));
    return books.map(({ uuid }) => ids.get(uuid));
  }
}

/** The server wants a name, but reading needs no known one: without one it is made at the next exchange. */
const callerOf = ({ account, device }: SyncState, signal?: AbortSignal): Caller => ({
  accountId: account,
  device: device ?? crypto.randomUUID(),
  ...(signal && { signal }),
});

const titleAndAuthor = ({ title, author }: Book) =>
  JSON.stringify([foldName(title), foldName(author)]);

/** Why the library with `added` in it could not be sent, or nobody can say; null: it could. */
async function sizeProblem(
  here: ReadLibrary,
  added: readonly Book[],
  { base, pending }: SyncState,
): Promise<'too-big' | 'unknown-size' | 'unsendable' | null> {
  const books = [...sharedBooks(here), ...added];
  const gone = new Map<string, number>();
  // A save whose answer is not known can be what is online by now.
  const kept = [base, pending?.bytes].filter((bytes) => bytes != null);
  const read = await Promise.all(kept.map((bytes) => readCopy(bytes).catch(nullIfUnreadable)));
  // What was deleted here since becomes a marker too.
  for (const copy of read) for (const { uuid } of copy?.books ?? []) gone.set(uuid!, Date.now());
  for (const copy of read) for (const [uuid, at] of copy?.gone ?? []) gone.set(uuid, at);
  for (const { uuid } of books) gone.delete(uuid!.toLowerCase());
  const content = { books, goals: here.goals, gone };
  try {
    await packCopy(content, await canonicalText(content, schemaFor(content, 0)));
  } catch (error) {
    if (!(error instanceof CopyError)) throw error;
    return error.kind === 'too-big' ? 'too-big' : 'unsendable';
  }
  return read.includes(null) ? 'unknown-size' : null;
}
function nullIfUnreadable(error: unknown): null {
  if (error instanceof CopyError) return null;
  throw error;
}

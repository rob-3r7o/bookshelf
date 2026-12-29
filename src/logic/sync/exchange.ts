// One exchange with the copy online (plans/sync/protocol.md): settle what was sent before, bring
// both sides together here, send the result. The lock on the library is never held while the
// network is waited for; every write first looks whether the library and the state are still those
// that were read, and else all begins again. No Dart counterpart.
import { createBackupUnlocked } from '../../core/helpers/backup/backup-export';
import { withLibraryLock, type Library } from '../../core/helpers/backup/backup-general';
import { runInSlices } from '../../core/helpers/in-slices';
import { insertBookStatement, updateBookStatement } from '../../database/database-controler';
import type { SqlStatement } from '../../database/sql-db';
import { WEB_SCHEMA_VERSION } from '../../database/web-migrations';
import { Book } from '../../model/book';
import { contentRevision } from '../../resources/content-revision';
import { collectCoverGarbageQuietly } from '../../resources/covers';
import {
  newSafetyCopyName,
  removeOldSafetyCopies,
  setSafetyCopyStatement,
} from '../../resources/safety-copy';
import {
  CHALLENGE_SEPARATOR,
  parseChallenges,
  saveChallengesStatement,
} from '../bloc/challenge-bloc/challenge-storage';
import { mergeCopies, type GoalQuestion, type MergedCopies } from './merge-copies';
import { canonicalText, CopyError, packCopy, readCopy, type LibraryContent } from './online-copy';
import {
  fetchCopy,
  join,
  readHead,
  sendCopy,
  type Caller,
  type PendingSave,
  type Refusal,
} from './sync-api';
import {
  readSyncState,
  writeSyncStateStatement,
  type SyncMode,
  type SyncState,
} from './sync-state';

export type Outcome =
  /** Both sides say the same. `received`: something was written here; `sent`: online. */
  | { kind: 'done'; received: boolean; sent: boolean }
  /** This library is not synced. */
  | { kind: 'off' }
  /** The reader has to say something first (sync-state.ts). */
  | { kind: Exclude<SyncMode, 'ok'> }
  /** So many books would leave the shelves here: nothing is written until the reader agrees. */
  | { kind: 'ask-leaving'; books: number }
  | { kind: 'ask-goals'; questions: readonly GoalQuestion[] }
  /** The copy online was written by a later version of the app, cannot be read, or got too big. */
  | { kind: 'newer' | 'damaged' | 'too-big' }
  /** The library or the copy online kept changing meanwhile. */
  | { kind: 'busy' }
  | Refusal;

export interface ExchangeOptions {
  signal?: AbortSignal;
  /** The reader has agreed that at most so many books leave the shelves. */
  mayLeave?: number;
  /** Whose goal is taken where both sides changed it. */
  goals?: 'mine' | 'theirs';
}

const MAX_RESTARTS = 5;
/** More books than this, or a quarter of more than this, do not leave the shelves unasked. */
const MANY = 20;
const EMPTY: LibraryContent = { books: [], goals: [], gone: new Map() };

/** What was read is no longer what is there: begin again. */
class Changed extends Error {}

interface Session {
  lib: Library;
  caller: Caller;
  options: ExchangeOptions;
  received: boolean;
  sent: boolean;
  /** The save that this exchange has prepared itself. */
  prepared: string | null;
}

/** One at a time for each library: the caller sees to that. */
export async function exchange(
  lib: Library,
  accountId: string,
  options: ExchangeOptions = {},
): Promise<Outcome> {
  const { signal } = options;
  const session: Session = {
    lib,
    caller: { accountId, ...(signal && { signal }) },
    options,
    received: false,
    sent: false,
    prepared: null,
  };
  let restarts = 0;
  for (;;) {
    try {
      const outcome = await step(session);
      if (outcome) return outcome;
    } catch (error) {
      if (error instanceof CopyError) return { kind: error.kind };
      if (!(error instanceof Changed)) throw error;
      if (++restarts > MAX_RESTARTS) return { kind: 'busy' };
    }
  }
}

/** Does the next thing there is to do; null: look again. */
async function step(session: Session): Promise<Outcome | null> {
  const { lib, options } = session;
  const state = await readSyncState(lib.db);
  if (!state) return { kind: 'off' };
  if (state.account !== session.caller.accountId) return { kind: 'another-account' };
  if (options.signal?.aborted) return { kind: 'unavailable' };

  if (state.device === null) {
    const joined = await join(session.caller);
    if (joined.kind !== 'ok') return joined;
    // What was sent under the old name is taken or never will be. Either way the next merge finds
    // out: what is online already is not a change.
    await write(lib, state, { device: joined.device, seq: 0, pending: null });
    return null;
  }
  const caller = { ...session.caller, device: state.device };
  if (state.pending) return settle(session, caller, state, state.pending);
  if (state.state !== 'ok') return { kind: state.state };

  const head = await readHead(caller);
  if (head.kind !== 'ok') return head;
  if (!head.known) {
    await write(lib, state, { device: null });
    throw new Changed();
  }
  if (head.schema > WEB_SCHEMA_VERSION) return { kind: 'newer' };
  if (head.generation !== state.generation) {
    await write(lib, state, { state: 'ask-generation' });
    return null;
  }
  // Numbers only grow. A smaller one is no answer to build on.
  if (head.number < state.number) return { kind: 'damaged' };

  let online = state.base;
  if (head.number !== state.number) {
    const copy = await fetchCopy(caller, head.number);
    if (copy.kind === 'pruned') throw new Changed();
    if (copy.kind !== 'ok') return copy;
    if (copy.generation !== state.generation) throw new Changed();
    online = copy.bytes;
  }
  const base = state.base ? await readCopy(state.base) : EMPTY;
  const theirs = online === state.base ? base : await readCopy(online!);
  const mine = await readLibrary(lib);
  const merged = await runInSlices(
    mergeCopies(base, mine, theirs, lib.now?.() ?? Date.now(), options.goals),
  );
  if (merged.goalQuestions.length > 0 && options.goals === undefined)
    return { kind: 'ask-goals', questions: merged.goalQuestions };
  const leaving = merged.leaving.length;
  const onShelves = mine.books.filter((book) => !book.deleted).length;
  const many = leaving > MANY || (onShelves > MANY && leaving > onShelves / 4);
  if (many && leaving > (options.mayLeave ?? 0)) return { kind: 'ask-leaving', books: leaving };

  const text = await canonicalText(merged.content);
  const nothingToSend = head.number > 0 && text === (await canonicalText(theirs));
  const nothingAtAll = head.number === 0 && (await isEmpty(merged.content));
  let pending: PendingSave | null = null;
  let tooBig = false;
  if (!nothingToSend && !nothingAtAll)
    try {
      pending = {
        op: crypto.randomUUID(),
        seq: state.seq + 1,
        kind: 'save',
        number: head.number,
        generation: head.generation,
        schema: WEB_SCHEMA_VERSION,
        bytes: (await packCopy(merged.content, text)) as Uint8Array<ArrayBuffer>,
      };
    } catch (error) {
      if (!(error instanceof CopyError)) throw error;
      // What is new online is taken all the same.
      tooBig = true;
    }
  const received = isReceived(mine, merged);
  if (received || pending || head.number !== state.number) {
    await write(
      lib,
      state,
      { base: online, number: head.number, pending, seq: pending?.seq ?? state.seq },
      { revision: mine.revision, merged: received ? merged : null, mine, safetyCopy: many },
    );
    if (received) session.received = true;
    session.prepared = pending?.op ?? null;
  }
  if (tooBig) return { kind: 'too-big' };
  return pending ? null : { kind: 'done', received: session.received, sent: session.sent };
}

async function settle(
  session: Session,
  caller: Caller,
  state: SyncState,
  pending: PendingSave,
): Promise<Outcome | null> {
  const { lib } = session;
  const answer = await sendCopy(caller, pending);
  switch (answer.kind) {
    case 'ok':
      await write(lib, state, {
        pending: null,
        base: pending.bytes,
        number: answer.number,
        generation: answer.generation,
        // A restore that came after an ordinary save still waits for the reader's word.
        ...(pending.kind === 'replace' && { state: 'ok' as const }),
      });
      session.sent = true;
      // Ours is the newest now. What was typed since waits for the next exchange: one that went on
      // as long as somebody types would never end. After an older save there is more to look at.
      return pending.op === session.prepared
        ? { kind: 'done', received: session.received, sent: true }
        : null;
    case 'moved':
      await write(lib, state, { pending: null });
      throw new Changed();
    case 'older-app':
      await write(lib, state, { pending: null });
      return { kind: 'newer' };
    case 'unknown-device':
      await write(lib, state, { device: null });
      throw new Changed();
    case 'too-big':
      await write(lib, state, { pending: null });
      return answer;
    default:
      // Nobody knows whether it was taken: it stays, and is sent again another time.
      return answer;
  }
}

interface ReadLibrary {
  books: Book[];
  goals: LibraryContent['goals'];
  revision: number;
}

const readLibrary = (lib: Library): Promise<ReadLibrary> =>
  withLibraryLock(
    async () => ({
      books: (await lib.db.select('SELECT * FROM booksTable ORDER BY id')).map((row) =>
        Book.fromJSON(row),
      ),
      goals: parseChallenges(await lib.challenges.load()),
      revision: await contentRevision(lib.db),
    }),
    { mode: 'shared' },
  );

const isEmpty = async (content: LibraryContent) =>
  (await canonicalText(content)) === (await canonicalText(EMPTY));

const goalsText = (goals: LibraryContent['goals']) => JSON.stringify(goals);
/** The goals as they count: one for each year, in order (online-copy.ts). */
const goalsDiffer = (mine: ReadLibrary, merged: MergedCopies) => {
  const years = new Set<number>();
  const own = mine.goals
    .filter(({ year }) => !years.has(year) && years.add(year))
    .filter(({ books, pages, monthly }) => books !== null || pages !== null || monthly !== null)
    .sort((a, b) => a.year - b.year);
  return goalsText(own) !== goalsText(merged.content.goals);
};
const isReceived = (mine: ReadLibrary, merged: MergedCopies) =>
  merged.added.length + merged.changed.length + merged.removed.length > 0 ||
  goalsDiffer(mine, merged);

interface LibraryWrite {
  /** The library that was merged. */
  revision: number;
  mine: ReadLibrary;
  merged: MergedCopies | null;
  safetyCopy: boolean;
}

/** All in one transaction, or `Changed` when it is no longer about what was read. */
async function write(
  lib: Library,
  before: SyncState,
  change: Partial<Omit<SyncState, 'rev' | 'account'>>,
  library?: LibraryWrite,
): Promise<void> {
  const merged = library?.merged ?? null;
  const goals = merged !== null && goalsDiffer(library!.mine, merged);
  await withLibraryLock(async () => {
    const now = await readSyncState(lib.db);
    if (now?.rev !== before.rev || now.account !== before.account) throw new Changed();
    if (library && (await contentRevision(lib.db)) !== library.revision) throw new Changed();
    const statements: SqlStatement[] = [];
    let copyName: string | null = null;
    if (merged) {
      if (library!.safetyCopy) {
        copyName = newSafetyCopyName(lib.now?.());
        await lib.safetyCopies.write(copyName, (await createBackupUnlocked(lib)).bytes);
        statements.push(setSafetyCopyStatement(copyName));
      }
      for (const { id } of merged.removed)
        statements.push({ sql: 'DELETE FROM booksTable WHERE id = ?', bind: [id] });
      for (const book of merged.changed)
        statements.push(updateBookStatement(book, { keepBlurHash: true }));
      for (const book of merged.added)
        statements.push(insertBookStatement(book.copyWith({ id: null, hasCover: false })));
      if (goals) {
        const texts = merged.content.goals.map((goal) => JSON.stringify(goal));
        statements.push(
          saveChallengesStatement(texts.length > 0 ? texts.join(CHALLENGE_SEPARATOR) : null),
        );
      }
    }
    statements.push(writeSyncStateStatement({ ...before, ...change }));
    try {
      await lib.db.batch(statements);
    } catch (error) {
      // The database's worker can die after the commit, before its answer: read what is there.
      if ((await readSyncState(lib.db))?.rev !== before.rev + 1) {
        if (copyName !== null) await lib.safetyCopies.remove(copyName).catch(() => undefined);
        throw error;
      }
    }
    if (merged && merged.removed.length > 0) await collectCoverGarbageQuietly(lib);
    if (copyName !== null)
      await removeOldSafetyCopies(lib).catch((error: unknown) =>
        console.warn('Safety copy cleanup failed; will retry at startup', error),
      );
  });
  if (merged && merged.added.length + merged.changed.length + merged.removed.length > 0)
    lib.events.emit({ kind: 'books' });
  if (goals) lib.events.emit({ kind: 'challenges' });
}

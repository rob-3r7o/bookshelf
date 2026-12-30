// One exchange with the copy online (plans/sync/protocol.md): settle what was sent before, bring
// both sides together here, send the result. The lock on the library is never held while the
// network is waited for; every write first looks whether the library and the state are still those
// that were read, and else all begins again. No Dart counterpart.
import { createBackupUnlocked } from '../../core/helpers/backup/backup-export';
import { withLibraryLock, type Library } from '../../core/helpers/backup/backup-general';
import { runInSlices } from '../../core/helpers/in-slices';
import { insertBookStatement, updateBookStatement } from '../../database/database-controler';
import type { SqlStatement } from '../../database/sql-db';
import { Book } from '../../model/book';
import { contentRevision, copyRevision } from '../../resources/content-revision';
import { collectCoverGarbageQuietly } from '../../resources/covers';
import { editorsClosed, isEditing } from '../open-editors';
import {
  newSafetyCopyName,
  openSafetyCopy,
  removeOldSafetyCopies,
  setSafetyCopyStatement,
} from '../../resources/safety-copy';
import {
  CHALLENGE_SEPARATOR,
  parseChallenges,
  saveChallengesStatement,
} from '../bloc/challenge-bloc/challenge-storage';
import {
  addUnsent,
  likelyBase,
  mergeCopies,
  takeOnline,
  type GoalQuestion,
  type MergedCopies,
  type OwnLibrary,
} from './merge-copies';
import {
  canonicalText,
  CopyError,
  packCopy,
  readCopy,
  schemaFor,
  type LibraryContent,
} from './online-copy';
import {
  fetchCopy,
  join,
  readHead,
  sendCopy,
  type Caller,
  type Head,
  type HeadCovers,
  type PendingSave,
  type Refusal,
} from './sync-api';
import {
  COPY_SCHEMA,
  readSyncState,
  writeSyncStateStatement,
  type SyncMode,
  type SyncState,
} from './sync-state';

export type Outcome =
  /**
   * Both sides say the same. `received`: something was written here; `sent`: online. `revision`: of
   * the library here that is online (`copyRevision`); what was typed since is above it. Null: not known.
   */
  | { kind: 'done'; received: boolean; sent: boolean; revision: number | null }
  /** This library is not synced. */
  | { kind: 'off' }
  /** The reader has to say something first (sync-state.ts). */
  | { kind: 'after-restore'; question: Question }
  /**
   * Without `unsent` only the safety copy here is at stake, whose place another would take. `unknown`:
   * the copy that both come from is missing, so nobody can say what was changed here.
   */
  | { kind: 'ask-generation'; question: Question; unsent: boolean | 'unknown' }
  /**
   * Here are books, there is a library online, and nothing says what both come from: the reader looks at
   * what belongs together (joining.ts) before anything is sent. `noBooks`: where there are none.
   */
  | {
      kind: 'joining';
      link: string;
      rev: number;
      online: OnlineCopy;
      noBooks: 'here' | 'online' | null;
    }
  /** So many books would leave the shelves here: nothing is written until the reader agrees. */
  | { kind: 'ask-leaving'; books: readonly Leaving[] }
  | { kind: 'ask-goals'; questions: readonly GoalQuestion[] }
  /** The copy online was written by a later version of the app, or got too big. */
  | { kind: 'newer' | 'too-big' }
  /**
   * The copy online cannot be read. The library here can take its place: `mine` answers the
   * question. Without one it is this library that cannot be written so that it can be read again.
   */
  | { kind: 'damaged'; question: Question | null }
  /** The library or the copy online kept changing meanwhile. */
  | { kind: 'busy' }
  | Refusal;

/** What the reader was asked about. An answer counts only while all of it is still so. */
export interface Question {
  readonly link: string;
  readonly rev: number;
  /** Of the library here: what was typed since would be lost with the rest, unseen. */
  readonly revision: number;
  /** Of the one online: it may have been replaced once more. */
  readonly generation: number;
  /** Of the copy online: another device may have saved since, which nobody here has seen. */
  readonly number: number;
}

/** A book of the shelves here that goes to the trash or, `gone`, is deleted. */
export interface Leaving {
  readonly uuid: string;
  readonly title: string;
  readonly gone: boolean;
}

export interface OnlineCopy {
  readonly number: number;
  readonly generation: number;
  readonly bytes: Uint8Array<ArrayBuffer>;
}

export interface ExchangeOptions {
  signal?: AbortSignal;
  /** The books that the reader has agreed to see leave the shelves. */
  mayLeave?: readonly Leaving[];
  /** What to do after a restore, here or on another device. */
  choice?: { question: Question; take: Choice };
  /** Whose goal is taken where both sides changed it, and the questions that this answers. */
  goals?: { prefer: 'mine' | 'theirs'; questions: readonly GoalQuestion[] };
  /**
   * Nobody has pressed anything (auto-sync.ts). Only for the start of syncing (`link`) that the
   * reader has agreed to; `mayAsk` is called before each request, and `mayJoin` before the one for a
   * new device name.
   */
  itself?: { link: string; mayAsk: () => boolean; mayJoin: () => boolean };
  /** What the server says of the covers, each time it is asked what is online (covers/). */
  onCovers?: (covers: HeadCovers | null) => void;
}

/**
 * `online`: the library online takes the place of the one here. After a restore here, `mine`: the
 * other way round, on every device; `add`: both are brought together, as when joining. After one
 * elsewhere, `add`: the unsent changes go into it.
 */
export type Choice = 'online' | 'mine' | 'add';

const MAX_RESTARTS = 5;
/** More books than this, or a quarter of more than this, do not leave the shelves unasked. */
const MANY = 20;
/** Nothing is known of the copy online any more: the two libraries are compared anew. */
const ANEW = { state: 'joining', base: null, number: 0, pending: null } as const;
const EMPTY: LibraryContent = { books: [], goals: [], gone: new Map() };

/** What was read is no longer what is there: begin again. */
class Changed extends Error {}
/** Signed out, stopped or closed meanwhile: nothing more is written. */
class Stopped extends Error {}
/** The reader has opened a form or a dialog: nothing changes under it. */
class Editing extends Error {}

interface Session {
  lib: Library;
  caller: Caller;
  options: ExchangeOptions;
  received: boolean;
  sent: boolean;
  /** The save that this exchange has prepared itself. */
  prepared: string | null;
  /** The revision of the library that this save holds (`copyRevision`). */
  preparedFrom: number | null;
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
    caller: {
      accountId,
      ...(signal && { signal }),
      ...(options.itself && { auto: options.itself.mayAsk }),
    },
    options,
    received: false,
    sent: false,
    prepared: null,
    preparedFrom: null,
  };
  const newCovers = await readNewCovers(lib);
  let restarts = 0;
  for (;;) {
    try {
      const outcome = await step(session);
      if (outcome?.kind === 'done' && newCovers.size > 0) await forgetNewCovers(lib, newCovers);
      if (outcome) return outcome;
    } catch (error) {
      if (error instanceof CopyError) {
        const { kind } = error;
        return kind === 'damaged' ? { kind, question: null } : { kind };
      }
      if (error instanceof Stopped) return { kind: 'unavailable' };
      if (!(error instanceof Changed)) throw error;
      if (++restarts > MAX_RESTARTS) return { kind: 'busy' };
    }
  }
}

/** Does the next thing there is to do; null: look again. */
async function step(session: Session): Promise<Outcome | null> {
  const { lib, options } = session;
  const { itself } = options;
  const state = await readSyncState(lib.db);
  if (!state || (itself && state.link !== itself.link)) return { kind: 'off' };
  if (state.account !== session.caller.accountId) return { kind: 'another-account' };
  if (options.signal?.aborted) throw new Stopped();

  if (state.device === null) {
    if (itself && !itself.mayJoin()) return { kind: 'too-many' };
    const joined = await join(session.caller);
    if (joined.kind !== 'ok') return joined;
    // What was sent under the old name is taken or never will be: which, only the copy can tell.
    await write(session, state, {
      device: joined.device,
      seq: 0,
      pending: state.pending && { ...state.pending, orphan: true },
    });
    return null;
  }
  const caller = { ...session.caller, device: state.device };
  if (state.pending && !state.pending.orphan) {
    // One from earlier can have been damaged here meanwhile: it must not become the copy online.
    if (state.pending.op !== session.prepared && (await readKept(state.pending.bytes)) === null) {
      await write(session, state, { state: afterUnknown(state), pending: null });
      return null;
    }
    return settle(session, caller, state, state.pending);
  }
  if (state.state === 'replacing') {
    // It lost against another save, or nobody knows: the reader is asked again.
    await write(session, state, { state: afterUnknown(state), pending: null });
    return null;
  }
  const { state: mode } = state;

  const head = await readHead(caller);
  if (head.kind !== 'ok') return head;
  options.onCovers?.(head.covers);
  if (!head.known) {
    await write(session, state, { device: null });
    throw new Changed();
  }
  if (head.schema > COPY_SCHEMA) return { kind: 'newer' };
  const revision = await contentRevision(lib.db);
  const { number, generation } = head;
  const question = { link: state.link, rev: state.rev, revision, generation, number };
  const choice = isSame(options.choice?.question, question) ? options.choice!.take : null;
  if (mode === 'after-restore') {
    if (choice === 'mine' && head.number > 0)
      return replaceOnline(session, caller, state, head, revision);
    // Restored books go online only when the reader has said so to this question, also where nothing is
    // yet: then there is no more to choose from than whether they do (`add`).
    if (choice === 'add') {
      // If it cannot be read, this library may have to replace it: what it knows of deleted books
      // is needed for that, so it is not given up before.
      let next: Partial<SyncState> = { ...ANEW, generation };
      if (number > 0) {
        const own = await readKept(state.base);
        const copy = await newestCopy(caller, own ? state : { ...state, number: -1 }, head);
        if (copy.kind !== 'ok') return copy;
        if ((await readKept(copy.bytes)) === null) return { kind: 'damaged', question };
        next = { state: 'joining', base: copy.bytes, number, generation, pending: null };
      }
      await write(session, state, next, { revision, merged: null });
      return null;
    }
    if (choice !== 'online' || number === 0) return { kind: mode, question };
  } else if (mode === 'ok' && head.generation !== state.generation) {
    await write(session, state, { state: 'ask-generation' });
    return null;
  }

  const last = await readKept(state.base);
  const sent = await readKept(state.pending?.bytes ?? null);
  const broken = last === null || sent === null;
  const isLost = broken || !state.base;
  // What this device kept is broken, not what is online: they are brought together anew. Not when the
  // reader is asked which library it shall be: who takes the one online sends nothing. Who adds to it
  // compares first, also when the copy that both come from is missing (a broken row, sync-state.ts):
  // everything here would count as changed.
  if (choice === 'add' ? isLost : broken && (mode === 'ok' || mode === 'joining')) {
    await write(session, state, ANEW);
    return null;
  }
  const newest = await newestCopy(caller, last ? state : { ...state, number: -1 }, head);
  if (newest.kind !== 'ok') return newest;
  const online = newest.bytes;
  const theirs = online === state.base ? last : await readKept(online);
  // Numbers only grow within a generation: a smaller one is no answer to build on.
  if (theirs === null || (head.generation === state.generation && head.number < state.number))
    return choice === 'mine'
      ? replaceOnline(session, caller, state, head, revision)
      : { kind: 'damaged', question };
  if (mode === 'joining' && online !== state.base) {
    // Kept before anything is asked: should the next one be damaged, this one knows what was deleted.
    await write(session, state, { base: online, number, generation });
    throw new Changed(); // Counted: others may go on saving for ever.
  }
  const mine = await readLibrary(lib);
  if (mine.revision !== revision) throw new Changed();
  const common = mode === 'joining' || broken ? EMPTY : last;
  const base =
    state.pending && !broken ? await runInSlices(likelyBase(common, sent, theirs, mine)) : common;
  // Also when the one online is empty: it can have been emptied, or replaced, for a reason.
  // Reading goals alone are merged as ever: what differs is asked.
  const books = { here: mine.books.length > 0, online: theirs.books.length > 0 };
  if (mode === 'joining' && number > 0 && (books.here || (books.online && mine.goals.length > 0)))
    return {
      kind: 'joining',
      link: state.link,
      rev: state.rev,
      online: { number, generation, bytes: online! },
      noBooks: !books.online ? 'online' : !books.here ? 'here' : null,
    };
  const now = lib.now?.() ?? Date.now();
  let merged: MergedCopies;
  if (mode === 'ok' || mode === 'joining' || choice === 'add') {
    const how = mode === 'ask-generation' ? addUnsent : mergeCopies;
    merged = await runInSlices(how(base, mine, theirs, now, options.goals?.prefer));
  } else {
    merged = takeOnline(mine, theirs);
    if (choice !== 'online') {
      // Nothing here that was not sent, and no safety copy that would be lost: nothing to ask.
      const differs = mine.newCovers.size > 0 || !(await saysTheSame(base, mine, now));
      const unsent = differs && isLost ? 'unknown' : differs;
      if (unsent || (isReceived(mine, merged) && (await openSafetyCopy(lib)) !== null))
        return { kind: 'ask-generation', question, unsent };
    }
  }
  // An answer counts for the questions that were shown, not for others that came up since.
  if (
    merged.goalQuestions.length > 0 &&
    JSON.stringify(merged.goalQuestions) !== JSON.stringify(options.goals?.questions)
  )
    return { kind: 'ask-goals', questions: merged.goalQuestions };
  const leaving = merged.leaving.length;
  const onShelves = mine.books.filter((book) => !book.deleted).length;
  const many = leaving > MANY || (onShelves > MANY && leaving > onShelves / 4);
  // Whoever was asked which library it shall be has said so already.
  if ((mode === 'ok' || mode === 'joining') && many) {
    const removed = new Set(merged.removed);
    const books = merged.leaving.map((book) => ({
      uuid: book.uuid!.toLowerCase(),
      title: book.title,
      gone: removed.has(book),
    }));
    const agreed = (options.mayLeave ?? []).map(leavingText);
    if (!isSubset(books.map(leavingText), new Set(agreed))) return { kind: 'ask-leaving', books };
  }

  const schema = schemaFor(merged.content, head.schema);
  const text = await canonicalText(merged.content, schema);
  const nothingToSend = head.number > 0 && text === (await canonicalText(theirs, schema));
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
        schema,
        bytes: (await packCopy(merged.content, text)) as Uint8Array<ArrayBuffer>,
      };
    } catch (error) {
      if (!(error instanceof CopyError) || error.kind !== 'too-big') throw error;
      // What is new online is taken all the same.
      tooBig = true;
    }
  const received = isReceived(mine, merged);
  /** Of the library as it is brought together with the one online. */
  let same: number | null = mine.copy;
  if (received || pending || state.pending || mode !== 'ok' || head.number !== state.number) {
    const written = await write(
      session,
      state,
      {
        state: 'ok',
        base: online,
        number: head.number,
        generation: head.generation,
        pending,
        seq: pending?.seq ?? state.seq,
      },
      received
        ? {
            revision,
            merged,
            mine,
            safetyCopy: many || (mode !== 'ok' && mode !== 'joining'),
          }
        : { revision, merged: null },
    );
    if (received) {
      session.received = true;
      same = written;
    }
    session.prepared = pending?.op ?? null;
    session.preparedFrom = same;
  }
  if (tooBig) return { kind: 'too-big' };
  if (pending) return null;
  return { kind: 'done', received: session.received, sent: session.sent, revision: same };
}

const isSame = (answered: Question | undefined, now: Question) =>
  answered?.link === now.link &&
  answered.rev === now.rev &&
  answered.revision === now.revision &&
  answered.generation === now.generation &&
  answered.number === now.number;

const leavingText = ({ uuid, gone }: Leaving) => `${uuid} ${gone}`;
const isSubset = (some: readonly string[], all: ReadonlySet<string>) =>
  some.every((one) => all.has(one));

/** The copy that `head` is about; null: there is none yet. */
async function newestCopy(
  caller: Caller,
  state: SyncState,
  head: Head,
): Promise<{ kind: 'ok'; bytes: Uint8Array<ArrayBuffer> | null } | Refusal> {
  if (head.number === state.number) return { kind: 'ok', bytes: state.base };
  const copy = await fetchCopy(caller, head.number);
  if (copy.kind === 'pruned') throw new Changed();
  if (copy.kind === 'ok' && copy.generation !== head.generation) throw new Changed();
  return copy;
}

/** What a replacement goes back to that the server has refused. */
const backFrom = ({ pending }: SyncState): SyncMode => pending?.from ?? 'after-restore';
/**
 * When nobody can say whether what was sent has arrived: always something that asks the reader. What
 * is online can be this library as it was before the last changes, and look like another one.
 */
const afterUnknown = (state: SyncState): SyncMode =>
  state.state === 'after-restore' ||
  (state.state === 'replacing' && backFrom(state) === 'after-restore')
    ? 'after-restore'
    : 'joining';

/** Null: it cannot be read. */
async function readKept(bytes: Uint8Array<ArrayBuffer> | null): Promise<LibraryContent | null> {
  try {
    return bytes ? await readCopy(bytes) : EMPTY;
  } catch (error) {
    if (error instanceof CopyError && error.kind === 'damaged') return null;
    throw error;
  }
}

/** The library of here, as it was restored, takes the place of the one online. */
async function replaceOnline(
  session: Session,
  caller: Caller,
  state: SyncState,
  head: Head,
  revision: number,
): Promise<Outcome | null> {
  const own = await readKept(state.base);
  // What is kept here of the newest one can be broken, and the one online not.
  const known = own ? state : { ...state, number: -1 };
  const newest = head.number === 0 ? null : await newestCopy(caller, known, head);
  if (newest && newest.kind !== 'ok') return newest;
  const mine = await readLibrary(session.lib);
  if (mine.revision !== revision) throw new Changed();
  // What was deleted for good stays so; a copy that cannot be read does not keep its successor out.
  const before = (await readKept(newest?.bytes ?? null)) ?? own;
  const gone = new Map(before?.gone);
  for (const { uuid } of mine.books) gone.delete(uuid!.toLowerCase());
  const content = { books: mine.books, goals: mine.goals, gone };
  const schema = schemaFor(content, head.schema);
  const pending = {
    op: crypto.randomUUID(),
    seq: state.seq + 1,
    kind: 'replace' as const,
    number: head.number,
    generation: head.generation,
    schema,
    bytes: (await packCopy(
      content,
      await canonicalText(content, schema),
    )) as Uint8Array<ArrayBuffer>,
    from: state.state,
  };
  await write(
    session,
    state,
    { state: 'replacing', pending, seq: pending.seq },
    { revision, merged: null },
  );
  session.prepared = pending.op;
  session.preparedFrom = mine.copy;
  return null;
}

/** Whether nothing was changed here since `base`. */
async function saysTheSame(base: LibraryContent, mine: ReadLibrary, now: number) {
  const { content } = await runInSlices(mergeCopies(base, mine, base, now));
  return (await canonicalText(content)) === (await canonicalText(base));
}

async function settle(
  session: Session,
  caller: Caller,
  state: SyncState,
  pending: PendingSave,
): Promise<Outcome | null> {
  const notTaken = {
    pending: null,
    ...(state.state === 'replacing' && { state: backFrom(state) }),
  };
  const answer = await sendCopy(caller, pending);
  switch (answer.kind) {
    case 'ok':
      await write(session, state, {
        pending: null,
        base: pending.bytes,
        number: answer.number,
        generation: answer.generation,
        // A restore that came since has set another state, which still waits for the reader's word.
        ...(state.state === 'replacing' && { state: 'ok' as const }),
      });
      session.sent = true;
      // Ours is the newest now. What was typed since waits for the next exchange: one that went on
      // as long as somebody types would never end. After an older save there is more to look at.
      // After a restore meanwhile the reader is asked.
      return pending.op === session.prepared &&
        (state.state === 'ok' || state.state === 'replacing')
        ? {
            kind: 'done',
            received: session.received,
            sent: true,
            revision: session.preparedFrom,
          }
        : null;
    case 'moved':
      await write(session, state, notTaken);
      throw new Changed();
    case 'older-app':
      await write(session, state, notTaken);
      return { kind: 'newer' };
    case 'unknown-device':
      await write(session, state, { device: null });
      throw new Changed();
    case 'too-big':
      await write(session, state, notTaken);
      return answer;
    default:
      // Nobody knows whether it was taken: it stays, and is sent again another time.
      return answer;
  }
}

export interface ReadLibrary extends OwnLibrary {
  readonly books: readonly Book[];
  readonly newCovers: ReadonlySet<number>;
  /** `contentRevision`: whether it is still as it was read. */
  readonly revision: number;
  /** `copyRevision`: whether what is in the copy online is. */
  readonly copy: number;
}

export const readLibrary = (lib: Library): Promise<ReadLibrary> =>
  withLibraryLock(
    async () => ({
      books: (await lib.db.select('SELECT * FROM booksTable ORDER BY id')).map((row) =>
        Book.fromJSON(row),
      ),
      goals: parseChallenges(await lib.challenges.load()),
      newCovers: new Set((await readNewCovers(lib)).keys()),
      revision: await contentRevision(lib.db),
      copy: await copyRevision(lib.db),
    }),
    { mode: 'shared' },
  );

/** The covers that the reader chose since the last exchange (`readersCoverStatement`): book to picture. */
const readNewCovers = async ({ db }: Library): Promise<ReadonlyMap<number, string>> =>
  new Map(
    (await db.select('SELECT book_id, unsent FROM web_cover_sync WHERE unsent IS NOT NULL')).map(
      (row) => [Number(row.book_id), String(row.unsent)],
    ),
  );
/** Only the pictures of before the exchange: one that was chosen while it ran waits for the next. */
const forgetNewCovers = (lib: Library, covers: ReadonlyMap<number, string>) =>
  lib.db
    .batch([
      {
        sql: 'UPDATE web_cover_sync SET unsent = NULL WHERE unsent IN (SELECT value FROM json_each(?))',
        bind: [JSON.stringify([...covers.values()])],
      },
    ])
    // Then they count once more: a book too many in the trash, never one too few.
    .catch((error: unknown) => console.warn('Sync: chosen covers still count as new', error));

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

/** `revision`: of the library that was read. */
type LibraryWrite =
  | { revision: number; merged: null }
  | { revision: number; merged: MergedCopies; mine: ReadLibrary; safetyCopy: boolean };

/**
 * All in one transaction, or `Changed` when it is no longer about what was read. Books change only
 * when the reader has no form or dialog open: "Sync now" waits for that, outside the lock, which
 * saving what was typed needs. Gives the `copyRevision` of the library afterwards, when books changed.
 */
async function write(...what: Parameters<typeof writeOnce>): Promise<number | null> {
  const [{ options }, , , library] = what;
  for (;;) {
    if (library?.merged && !options.itself) await editorsClosed(options.signal);
    try {
      return await writeOnce(...what);
    } catch (error) {
      if (!(error instanceof Editing)) throw error;
      if (options.itself) throw new Stopped();
    }
  }
}

async function writeOnce(
  { lib, options: { signal } }: Session,
  before: SyncState,
  change: Partial<Omit<SyncState, 'link' | 'rev' | 'account'>>,
  library?: LibraryWrite,
): Promise<number | null> {
  const writes = library?.merged ? library : null;
  const merged = writes?.merged ?? null;
  const goals = writes !== null && goalsDiffer(writes.mine, writes.merged);
  const mayGoOn = () => {
    if (signal?.aborted) throw new Stopped();
    if (merged && isEditing()) throw new Editing();
  };
  const revision = await withLibraryLock(async () => {
    mayGoOn();
    const now = await readSyncState(lib.db);
    // Every write of the row, also a restore's, makes `rev` larger.
    if (now?.link !== before.link || now.rev !== before.rev) throw new Changed();
    if (library && (await contentRevision(lib.db)) !== library.revision) throw new Changed();
    const statements: SqlStatement[] = [];
    let copyName: string | null = null;
    if (merged) {
      if (writes?.safetyCopy) {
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
      mayGoOn();
      await lib.db.batch(statements);
    } catch (error) {
      // The database's worker can die after the commit, before its answer: read what is there.
      if (error instanceof Stopped || (await readSyncState(lib.db))?.rev !== before.rev + 1) {
        if (copyName !== null) await lib.safetyCopies.remove(copyName).catch(() => undefined);
        throw error;
      }
    }
    if (merged && merged.removed.length > 0) await collectCoverGarbageQuietly(lib);
    if (copyName !== null)
      await removeOldSafetyCopies(lib).catch((error: unknown) =>
        console.warn('Safety copy cleanup failed; will retry at startup', error),
      );
    // It is written: not to know the number only means to look once more.
    return merged && (await copyRevision(lib.db).catch(() => null));
  });
  if (merged && merged.added.length + merged.changed.length + merged.removed.length > 0)
    lib.events.emit({ kind: 'books' });
  if (goals) lib.events.emit({ kind: 'challenges' });
  return revision;
}

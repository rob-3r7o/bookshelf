// What this device knows of the covers online (web migration 11): the switch, and for each book what
// was agreed, sent, chosen or left. No Dart counterpart.
import type { AsyncDb } from '../../../core/helpers/backup/backup-general';
import type { SqlStatement, SqlValue } from '../../../database/sql-db';
import { DEFAULT_COVER_GENERATION } from '../../../resources/cover-store';
import type { SyncMode } from '../sync-state';
import type { CoverHere, Flaw, NoteKind } from './covers-table';

export interface CoversState {
  /** The reader's yes was for this start of syncing and this account. */
  readonly link: string;
  readonly account: string;
  /** Of the covers online; another one means that somebody has deleted them. */
  readonly epoch: number;
  readonly isOn: boolean;
  /** Grows when the switch or the epoch changes: what began before writes nothing any more. */
  readonly rev: number;
  /** Up to here everything online was gone through; -1: nothing yet. */
  readonly coversRev: number;
  /** Counted by the database: what may give covers something to do; `settled`: of that, what is done. */
  readonly changes: number;
  readonly settled: number;
  /** `deleted`: the covers online were deleted, here or elsewhere, and that switched it off. */
  readonly offWhy: 'deleted' | null;
  /** The press of "Delete the covers online" whose answer never came. */
  readonly clearing: { readonly id: string; readonly epoch: number } | null;
}

/**
 * What was looked at, when a round began or something was shown to the reader. Whatever follows from it
 * counts only while all of this is as it was (`isStill`): another account, another library, or covers
 * online that somebody has deleted since can look the same otherwise, down to the numbers.
 */
export interface Identity {
  readonly account: string;
  readonly link: string;
  /** Of the row of syncing: grows with whatever an exchange or a restore writes. */
  readonly syncRev: number;
  /** Of the library online: grows when another one takes its place. */
  readonly generation: number;
  /** Of the pictures here: another one after a restore. */
  readonly pictures: string;
  /** Of the covers online. Null: this device has not heard of it yet. */
  readonly epoch: number | null;
  /** `CoversState.rev`; 0: never switched on. */
  readonly switchRev: number;
}

/** What is there now: read from small columns only, never the copies of the library. */
export interface Now {
  readonly identity: Identity;
  readonly mode: SyncMode;
  readonly device: string | null;
  readonly state: CoversState | null;
}

/** Null: this library is not synced. The caller holds the library lock. */
export async function readNow(db: Pick<AsyncDb, 'select'>): Promise<Now | null> {
  const row = (
    await db.select('SELECT link, account, rev, state, device, generation FROM web_sync')
  )[0];
  if (!row) return null;
  const state = await readCoversState(db);
  return {
    identity: {
      account: String(row.account),
      link: String(row.link),
      syncRev: Number(row.rev),
      generation: Number(row.generation),
      pictures: await generationOf(db),
      epoch: state?.epoch ?? null,
      switchRev: state?.rev ?? 0,
    },
    mode: row.state as SyncMode,
    device: typeof row.device === 'string' ? row.device : null,
    state,
  };
}

/** The one place where that is compared. The epoch the server compares too, with what a request names. */
export const isStill = (then: Identity, now: Identity | undefined): boolean =>
  now?.account === then.account &&
  now.link === then.link &&
  now.syncRev === then.syncRev &&
  now.generation === then.generation &&
  now.pictures === then.pictures &&
  (now.epoch === null || now.epoch === then.epoch) &&
  now.switchRev === then.switchRev;

export async function readCoversState(db: Pick<AsyncDb, 'select'>): Promise<CoversState | null> {
  const row = (await db.select('SELECT * FROM web_covers_state'))[0];
  if (!row) return null;
  const [id, epoch] = typeof row.clear_op === 'string' ? row.clear_op.split(' ') : [];
  return {
    link: String(row.link),
    account: String(row.account),
    epoch: Number(row.epoch),
    isOn: row.is_on === 1,
    rev: Number(row.rev),
    coversRev: Number(row.covers_rev),
    changes: Number(row.changes),
    settled: Number(row.settled),
    offWhy: row.off_why === 'deleted' ? 'deleted' : null,
    clearing: id && epoch ? { id, epoch: Number(epoch) } : null,
  };
}

/** Everything but the counters of the database. The caller holds the library lock. */
export const writeCoversStateStatement = (state: CoversState): SqlStatement => ({
  sql:
    'INSERT OR REPLACE INTO web_covers_state (id, link, account, epoch, is_on, rev, covers_rev, ' +
    'changes, settled, off_why, clear_op) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  bind: [
    state.link,
    state.account,
    state.epoch,
    state.isOn ? 1 : 0,
    state.rev + 1,
    state.coversRev,
    state.changes,
    state.settled,
    state.offWhy,
    state.clearing && `${state.clearing.id} ${state.clearing.epoch}`,
  ],
});

/** All of it was gone through, as far as `coversRev` and what had changed here by `settled`. */
export const settledStatement = (coversRev: number, settled: number): SqlStatement => ({
  sql: 'UPDATE web_covers_state SET covers_rev = ?, settled = ?',
  bind: [coversRev, settled],
});
/** The reader has said something that gives a round something to do, also one that is running. */
export const changedStatement: SqlStatement = {
  sql: 'UPDATE web_covers_state SET changes = changes + 1',
};
/** The covers online are others than those that these were agreed with. */
const forgetAgreedStatement: SqlStatement = {
  sql:
    'UPDATE web_cover_sync SET agreed_token = NULL, agreed_rev = NULL, sent_token = NULL, ' +
    'sent_digest = NULL, sent_from = NULL, sent_to = NULL, note = NULL, note_token = NULL, note_rev = NULL',
};

/**
 * The covers online were deleted: nothing goes there before the reader says yes again, and nothing that
 * was agreed about them counts any more. Does nothing when that is known. The caller holds the lock.
 */
export const newEpochStatements = (state: CoversState, epoch: number): SqlStatement[] =>
  epoch <= state.epoch
    ? []
    : [
        writeCoversStateStatement({
          ...state,
          epoch,
          isOn: false,
          offWhy: state.isOn ? 'deleted' : state.offWhy,
          clearing: null,
        }),
        forgetAgreedStatement,
      ];

/**
 * Whether there may be something to do. `online`: what the server said last; this device may have sent
 * some since. The number only grows, also when all of them are deleted.
 */
export const isUnsettled = (state: CoversState, online?: { coversRev: number }): boolean =>
  state.changes !== state.settled || (online?.coversRev ?? 0) > state.coversRev;

export const generationOf = async (db: Pick<AsyncDb, 'select'>): Promise<string> => {
  const row = (await db.select("SELECT value FROM web_meta WHERE key = 'covers_generation'"))[0];
  return typeof row?.value === 'string' ? row.value : DEFAULT_COVER_GENERATION;
};

/** A token names one picture for ever: a restore begins a new generation. */
export const tokenOf = (generation: string, file: string) => `${generation}/${file}`;
export function fileOf(token: string): { generation: string; file: string } {
  const at = token.indexOf('/');
  return { generation: token.slice(0, at), file: token.slice(at + 1) };
}

/** All books. The caller holds the library lock. `ids`: only these. */
export async function readCoversHere(
  db: Pick<AsyncDb, 'select'>,
  ids?: readonly number[],
): Promise<CoverHere[]> {
  const generation = await generationOf(db);
  const rows = await db.select(
    'SELECT b.id, lower(b.uuid) AS uuid, b.title, c.file, s.* FROM booksTable b ' +
      'LEFT JOIN web_covers c ON c.book_id = b.id LEFT JOIN web_cover_sync s ON s.book_id = b.id ' +
      (ids ? 'WHERE b.id IN (SELECT value FROM json_each(?)) ' : '') +
      'ORDER BY b.deleted, b.id',
    ids ? [JSON.stringify(ids)] : [],
  );
  const text = (value: unknown) => (typeof value === 'string' ? value : null);
  return rows.map((row): CoverHere => {
    const file = text(row.file);
    const token = file === null ? null : tokenOf(generation, file);
    const [agreed, sent, digest] = [
      text(row.agreed_token),
      text(row.sent_token),
      text(row.own_digest),
    ];
    return {
      id: Number(row.id),
      uuid: String(row.uuid),
      title: String(row.title ?? ''),
      token,
      own:
        token !== null && row.own_token === token && digest !== null
          ? { digest, size: Number(row.own_size), flaw: text(row.own_flaw) as Flaw | null }
          : null,
      agreed: agreed === null ? null : { token: agreed, rev: Number(row.agreed_rev) },
      sent:
        sent === null
          ? null
          : {
              token: sent,
              digest: String(row.sent_digest),
              from: Number(row.sent_from),
              to: Number(row.sent_to),
            },
      removed: row.removed === 1,
      chosen: token !== null && row.chosen === token,
      note:
        text(row.note) !== null && row.note_token === (token ?? '')
          ? { kind: row.note as NoteKind, rev: Number(row.note_rev) }
          : null,
    };
  });
}

/** What is written down of one book, if it is still there. */
function coverStatement(id: number, columns: Record<string, SqlValue>): SqlStatement {
  const names = Object.keys(columns);
  return {
    sql:
      `INSERT INTO web_cover_sync (book_id, ${names.join(', ')}) ` +
      `SELECT id, ${names.map(() => '?').join(', ')} FROM booksTable WHERE id = ? ` +
      `ON CONFLICT(book_id) DO UPDATE SET ${names.map((n) => `${n} = excluded.${n}`).join(', ')}`,
    bind: [...Object.values(columns), id],
  };
}

export const ownStatement = (id: number, token: string, own: NonNullable<CoverHere['own']>) =>
  coverStatement(id, {
    own_token: token,
    own_digest: own.digest,
    own_size: own.size,
    own_flaw: own.flaw,
  });
const NOT_SENT = { sent_token: null, sent_digest: null, sent_from: null, sent_to: null };
/** The same picture is here and online: nothing is left open. */
export const agreedStatement = (id: number, token: string, rev: number) =>
  coverStatement(id, {
    ...{ agreed_token: token, agreed_rev: rev, note: null, note_token: null, note_rev: null },
    ...NOT_SENT,
  });
/** What was sent did arrive. When another picture lies here by now, what was said of that one stays. */
export const arrivedStatement = ({ id, token, sent }: CoverHere, rev: number) =>
  sent!.token === token
    ? agreedStatement(id, token, rev)
    : coverStatement(id, { agreed_token: sent!.token, agreed_rev: rev, ...NOT_SENT });
/** Null: it did not arrive, and never will. */
export const sentStatement = (id: number, sent: CoverHere['sent']) =>
  coverStatement(
    id,
    sent
      ? {
          sent_token: sent.token,
          sent_digest: sent.digest,
          sent_from: sent.from,
          sent_to: sent.to,
        }
      : NOT_SENT,
  );
/** `token` null: there is no picture here. `rev` 0: none online. */
export const noteStatement = (id: number, kind: NoteKind, token: string | null, rev: number) =>
  coverStatement(id, { note: kind, note_token: token ?? '', note_rev: rev });

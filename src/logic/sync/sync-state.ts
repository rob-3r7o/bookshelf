// What this device knows of the copy online: one row in the library's own database (web migration
// 9), so that it is written in the same transaction as the books. No Dart counterpart.
import type { AsyncDb } from '../../core/helpers/backup/backup-general';
import type { SqlStatement } from '../../database/sql-db';
import type { PendingSave } from './sync-api';

/**
 * The highest schema of the copy online that this app understands (online-copy.ts): that of the
 * database here (WEB_SCHEMA_VERSION) grows also for what only this device needs.
 */
export const COPY_SCHEMA = 10;

/**
 * `joining`: this library and the one online have not been brought together yet.
 * `after-restore`: a backup has taken the place of the library, and the reader has not said yet
 * what that means for the copy online. `replacing`: the reader has said that it takes the place of
 * the one online, and that is being sent. `ask-generation`: the same was done on another device.
 */
export type SyncMode = 'ok' | 'joining' | 'after-restore' | 'replacing' | 'ask-generation';

export interface SyncState {
  /** Another one each time that syncing is started: what is left of an earlier time never writes. */
  readonly link: string;
  /** Grows with every write: whoever read an older one begins again. */
  readonly rev: number;
  readonly state: SyncMode;
  readonly account: string;
  /** The server's name for this device; null when it has to join (again). */
  readonly device: string | null;
  /** Of the last save that was prepared. */
  readonly seq: number;
  /**
   * The copy that this library was last brought together with; 0 and null: none yet. In `joining` it
   * is only the last one that could be read: the two libraries come from nothing common.
   */
  readonly number: number;
  readonly generation: number;
  readonly base: Uint8Array<ArrayBuffer> | null;
  /**
   * A save that is sent, exactly like this, until its answer is known. `orphan`: the server has
   * forgotten the device meanwhile, so nobody can say any more whether it was taken. `from`: of one
   * that replaces the library online, the state to go back to when it does not get there.
   */
  readonly pending: (PendingSave & { orphan?: boolean; from?: SyncMode }) | null;
}

export const newSyncState = (account: string): SyncState => ({
  link: crypto.randomUUID(),
  account,
  rev: 0,
  state: 'joining',
  device: null,
  seq: 0,
  number: 0,
  generation: 0,
  base: null,
  pending: null,
});

const bytesOf = (value: unknown) =>
  value instanceof Uint8Array ? (value as Uint8Array<ArrayBuffer>) : null;

/** The length, and the last bytes: of a packed copy they are its checksum (gzip). */
const tailOf = (bytes: Uint8Array | null) => bytes && [bytes.length, ...bytes.subarray(-8)];

/**
 * All that the row says once more. A row that was damaged must not be believed: an older library
 * could take the place of the one online. Without `state` and `rev`, which a restore writes alone.
 */
const sealOf = (state: Omit<SyncState, 'state' | 'rev'>, pending: string | null): string =>
  JSON.stringify([
    state.link,
    state.account,
    state.device,
    state.seq,
    state.number,
    state.generation,
    tailOf(state.base),
    pending,
    tailOf(state.pending?.bytes ?? null),
  ]);

/** Null: this library is not synced. */
export async function readSyncState(db: Pick<AsyncDb, 'select'>): Promise<SyncState | null> {
  const row = (await db.select('SELECT * FROM web_sync'))[0];
  if (!row) return null;
  const { link, account } = row;
  const known = { link: String(link), account: String(account), rev: Number(row.rev) };
  const text = typeof row.pending === 'string' ? row.pending : null;
  const bytes = bytesOf(row.pending_bytes);
  const state: SyncState = {
    ...known,
    state: row.state as SyncMode,
    device: typeof row.device === 'string' ? row.device : null,
    seq: Number(row.seq),
    number: Number(row.number),
    generation: Number(row.generation),
    base: bytesOf(row.base),
    pending: bytes && { ...parsed(text), bytes },
  };
  if (row.seal === sealOf(state, text)) return state;
  // As if syncing had just begun; but which library it shall be stays a question.
  const asks = state.state === 'after-restore' || state.state === 'ask-generation';
  const mode = asks ? state.state : 'joining';
  return { ...newSyncState(known.account), ...known, state: mode };
}
function parsed(text: string | null): Omit<PendingSave, 'bytes'> {
  try {
    return JSON.parse(text ?? '') as Omit<PendingSave, 'bytes'>;
  } catch {
    return {} as Omit<PendingSave, 'bytes'>; // Its seal is broken too.
  }
}

const COLUMNS = [
  ...['link', 'rev', 'state', 'account', 'device', 'seq', 'number', 'generation'],
  ...['base', 'pending', 'pending_bytes', 'seal'],
];
/** The caller holds the library lock and has compared `rev` in it. */
export function writeSyncStateStatement(state: SyncState): SqlStatement {
  const { pending } = state;
  const { bytes = null, ...save } = pending ?? {};
  const text = pending && JSON.stringify(save);
  return {
    // Not REPLACE: whether that also counts as a deletion, for the triggers of the covers (web migration
    // 11), is a setting of the database.
    sql:
      `INSERT INTO web_sync (id, ${COLUMNS.join(', ')}) VALUES (1${', ?'.repeat(COLUMNS.length)}) ` +
      `ON CONFLICT(id) DO UPDATE SET ${COLUMNS.map((c) => `${c} = excluded.${c}`).join(', ')}`,
    bind: [
      state.link,
      state.rev + 1,
      state.state,
      state.account,
      state.device,
      state.seq,
      state.number,
      state.generation,
      state.base,
      text,
      bytes,
      sealOf(state, text),
    ],
  };
}

/** With it goes all that was agreed about covers (web migration 11): that was for this start of syncing. */
export const stopSyncStatement: SqlStatement = { sql: 'DELETE FROM web_sync' };

// Of the covers (covers/covers-state.ts) only what is needed before their code is loaded.
export const areCoversOn = async (db: Pick<AsyncDb, 'select'>): Promise<boolean> =>
  (await db.select('SELECT 1 FROM web_covers_state WHERE is_on = 1')).length > 0;

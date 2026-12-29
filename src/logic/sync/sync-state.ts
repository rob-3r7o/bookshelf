// What this device knows of the copy online: one row in the library's own database (web migration
// 9), so that it is written in the same transaction as the books. No Dart counterpart.
import type { AsyncDb } from '../../core/helpers/backup/backup-general';
import type { SqlStatement } from '../../database/sql-db';
import type { PendingSave } from './sync-api';

/**
 * `after-restore`: a backup has taken the place of the library, and the reader has not said yet
 * what that means for the copy online. `ask-generation`: the same was done on another device.
 */
export type SyncMode = 'ok' | 'after-restore' | 'ask-generation';

export interface SyncState {
  /** Grows with every write: whoever read an older one begins again. */
  readonly rev: number;
  readonly state: SyncMode;
  readonly account: string;
  /** The server's name for this device; null when it has to join (again). */
  readonly device: string | null;
  /** Of the last save that was prepared. */
  readonly seq: number;
  /** The copy that this library was last brought together with; 0 and null: none yet. */
  readonly number: number;
  readonly generation: number;
  readonly base: Uint8Array<ArrayBuffer> | null;
  /** A save that is sent, exactly like this, until its answer is known. */
  readonly pending: PendingSave | null;
}

export const NEW_STATE = {
  rev: 0,
  state: 'ok',
  device: null,
  seq: 0,
  number: 0,
  generation: 0,
  base: null,
  pending: null,
} as const satisfies Omit<SyncState, 'account'>;

const bytesOf = (value: unknown) =>
  value instanceof Uint8Array ? (value as Uint8Array<ArrayBuffer>) : null;

/** Null: this library is not synced. */
export async function readSyncState(db: Pick<AsyncDb, 'select'>): Promise<SyncState | null> {
  const row = (await db.select('SELECT * FROM web_sync'))[0];
  if (!row) return null;
  const bytes = bytesOf(row.pending_bytes);
  return {
    rev: Number(row.rev),
    state: row.state as SyncMode,
    account: String(row.account),
    device: typeof row.device === 'string' ? row.device : null,
    seq: Number(row.seq),
    number: Number(row.number),
    generation: Number(row.generation),
    base: bytesOf(row.base),
    pending:
      typeof row.pending === 'string' && bytes
        ? { ...(JSON.parse(row.pending) as Omit<PendingSave, 'bytes'>), bytes }
        : null,
  };
}

/** The caller holds the library lock and has compared `rev` in it. */
export function writeSyncStateStatement(state: SyncState): SqlStatement {
  const { pending } = state;
  const { bytes = null, ...save } = pending ?? {};
  return {
    sql:
      'INSERT OR REPLACE INTO web_sync (id, rev, state, account, device, seq, number, generation, ' +
      'base, pending, pending_bytes) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    bind: [
      state.rev + 1,
      state.state,
      state.account,
      state.device,
      state.seq,
      state.number,
      state.generation,
      state.base,
      pending && JSON.stringify(save),
      bytes,
    ],
  };
}

export const stopSyncStatement: SqlStatement = { sql: 'DELETE FROM web_sync' };

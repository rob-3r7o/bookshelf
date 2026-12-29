// The part of the syncing (src/logic/sync/sync-state.ts) that a restore needs: small, because
// restoring is there without it. No Dart counterpart.
import type { SqlStatement } from './sql-db';

/**
 * For whatever replaces the library, in the same transaction: the reader has to say what that means
 * for the copy online. What was sent before is still settled. Does nothing when nothing is synced.
 */
export const restoredStatement: SqlStatement = {
  sql: "UPDATE web_sync SET state = 'after-restore', rev = rev + 1",
};

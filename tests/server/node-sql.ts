// Node's SQLite as the server's rules want it (sync-worker/sql.ts).
import { DatabaseSync } from 'node:sqlite';
import type { Sql } from '../../sync-worker/sql';

export function nodeSql(db = new DatabaseSync(':memory:')): { db: DatabaseSync; sql: Sql } {
  return {
    db,
    sql: (query, ...values) =>
      db
        .prepare(query)
        .all(
          ...values.map((value) => (value instanceof ArrayBuffer ? new Uint8Array(value) : value)),
        )
        .map((row) =>
          Object.fromEntries(
            Object.entries(row).map(([name, value]) => [
              name,
              value instanceof Uint8Array ? value.slice().buffer : value,
            ]),
          ),
        ),
  };
}

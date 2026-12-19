// Executes one RPC request against the database. Synchronous: a batch can never interleave
// with another request. Kept separate from the worker so it can be tested in Node.
import type { SqlDb, SqlRow } from './sql-db';
import {
  serializeError,
  type BatchResult,
  type DbInfo,
  type DbRequest,
  type DbResponse,
} from './rpc-protocol';

export function handleDbRequest(db: SqlDb, info: DbInfo, req: DbRequest): DbResponse {
  try {
    switch (req.op) {
      case 'select':
        return { id: req.id, ok: true, result: db.select(req.sql, req.bind) };
      case 'exec':
        db.exec(req.sql, req.bind);
        return {
          id: req.id,
          ok: true,
          result: { changes: db.changes(), lastInsertRowid: db.lastInsertRowid() },
        };
      case 'batch': {
        const result = db.transaction((): BatchResult => {
          const out: BatchResult = { changes: [], lastInsertRowids: [], rows: [] };
          for (const s of req.statements) {
            const rows: SqlRow[] = db.select(s.sql, s.bind);
            out.rows.push(rows);
            out.changes.push(db.changes());
            out.lastInsertRowids.push(db.lastInsertRowid());
          }
          return out;
        });
        return { id: req.id, ok: true, result };
      }
      case 'info':
        return { id: req.id, ok: true, result: info };
      case 'readDetached':
        throw new Error('readDetached is handled by the worker, which owns the sqlite3 module');
    }
  } catch (e) {
    return { id: req.id, ok: false, error: serializeError(e) };
  }
}

// The rules of the Durable Object `Library`, on any SQLite. It never looks into a copy.
import {
  DAYS_KEPT,
  MAX_DEVICES,
  MAX_LIBRARY_BYTES,
  MAX_SAVES_PER_DAY,
  NEWEST_KEPT,
  type CopyInfo,
  type Head,
  type Save,
  type Saved,
} from '../server/sync-protocol.ts';
import type { Sql } from './sql.ts';

const DAY_MS = 86_400_000;
const headOf = (row: Record<string, unknown> | undefined): Head => ({
  number: Number(row?.number ?? 0),
  generation: Number(row?.generation ?? 0),
  schema: Number(row?.schema ?? 0),
});
const infoOf = (row: Record<string, unknown>): CopyInfo => ({
  ...headOf(row),
  at: Number(row.at),
  size: Number(row.size),
});

/**
 * The caller runs each method in one transaction. Nothing in here waits, so no other request comes
 * between what a method reads and what it writes.
 */
export class LibraryCore {
  private readonly sql: Sql;
  private readonly now: () => number;

  constructor(sql: Sql, now: () => number = Date.now) {
    this.sql = sql;
    this.now = now;
    sql(`CREATE TABLE IF NOT EXISTS copies (
      number INTEGER PRIMARY KEY, generation INTEGER NOT NULL, schema INTEGER NOT NULL,
      at INTEGER NOT NULL, size INTEGER NOT NULL, bytes BLOB NOT NULL)`);
    // The last save of each device that was taken: its answer may have been lost on the way.
    sql(`CREATE TABLE IF NOT EXISTS devices (
      id TEXT PRIMARY KEY, seen INTEGER NOT NULL, seq INTEGER NOT NULL DEFAULT 0, op TEXT,
      number INTEGER, generation INTEGER, schema INTEGER)`);
    sql('CREATE TABLE IF NOT EXISTS facts (name TEXT PRIMARY KEY, value INTEGER NOT NULL)');
  }

  join(device: string): Head | 'closed' {
    if (this.closed()) return 'closed';
    this.sql(
      'INSERT INTO devices (id, seen) VALUES (?, ?) ON CONFLICT (id) DO UPDATE SET seen = excluded.seen',
      device,
      this.now(),
    );
    this.sql(
      `DELETE FROM devices WHERE id <> ? AND id NOT IN (
         SELECT id FROM devices WHERE id <> ? ORDER BY seen DESC, id LIMIT ?)`,
      device,
      device,
      MAX_DEVICES - 1,
    );
    return this.current();
  }

  head(device: string): (Head & { known: boolean }) | 'closed' {
    if (this.closed()) return 'closed';
    const row = this.sql('SELECT seen FROM devices WHERE id = ?', device)[0];
    // Once a day is enough to know which device was not seen for longest.
    if (row && Number(row.seen) < this.now() - DAY_MS)
      this.sql('UPDATE devices SET seen = ? WHERE id = ?', this.now(), device);
    return { ...this.current(), known: row !== undefined };
  }

  copies(): CopyInfo[] | 'closed' {
    if (this.closed()) return 'closed';
    return this.sql(
      'SELECT number, generation, schema, at, size FROM copies ORDER BY number DESC',
    ).map(infoOf);
  }

  copy(number: number): (CopyInfo & { bytes: ArrayBuffer }) | 'none' | 'closed' {
    if (this.closed()) return 'closed';
    const row = this.sql('SELECT * FROM copies WHERE number = ?', number)[0];
    return row ? { ...infoOf(row), bytes: row.bytes as ArrayBuffer } : 'none';
  }

  save(save: Save, bytes: ArrayBuffer): Saved {
    if (this.closed()) return { result: 'closed' };
    const device = this.sql('SELECT * FROM devices WHERE id = ?', save.device)[0];
    if (!device) return { result: 'unknown-device' };
    if (device.op === save.op) return { result: 'saved', ...headOf(device) };
    const head = this.current();
    if (
      save.seq <= Number(device.seq) ||
      save.number !== head.number ||
      save.generation !== head.generation
    )
      return { result: 'moved', ...head };
    if (save.schema < head.schema) return { result: 'older-app', ...head };
    if (!this.countSave()) return { result: 'too-many' };

    const next: Head = {
      number: head.number + 1,
      generation: head.generation + (save.kind === 'replace' ? 1 : 0),
      schema: save.schema,
    };
    this.sql(
      'INSERT INTO copies (number, generation, schema, at, size, bytes) VALUES (?, ?, ?, ?, ?, ?)',
      next.number,
      next.generation,
      next.schema,
      this.now(),
      bytes.byteLength,
      bytes,
    );
    this.sql(
      `UPDATE devices SET seen = ?, seq = ?, op = ?, number = ?, generation = ?, schema = ?
       WHERE id = ?`,
      this.now(),
      save.seq,
      save.op,
      next.number,
      next.generation,
      next.schema,
      save.device,
    );
    this.prune();
    return { result: 'saved', ...next };
  }

  /** The mark stays, so that a save that is still on its way cannot bring anything back. */
  close(): void {
    this.sql('DELETE FROM copies');
    this.sql('DELETE FROM devices');
    this.sql('DELETE FROM facts');
    this.sql("INSERT INTO facts (name, value) VALUES ('closed', 1)");
  }

  private closed(): boolean {
    return this.sql("SELECT 1 FROM facts WHERE name = 'closed'").length > 0;
  }

  private current(): Head {
    return headOf(
      this.sql('SELECT number, generation, schema FROM copies ORDER BY number DESC LIMIT 1')[0],
    );
  }

  private countSave(): boolean {
    const name = `saves-${Math.floor(this.now() / DAY_MS)}`;
    const count = Number(this.sql('SELECT value FROM facts WHERE name = ?', name)[0]?.value ?? 0);
    if (count >= MAX_SAVES_PER_DAY) return false;
    if (count === 0) this.sql("DELETE FROM facts WHERE name LIKE 'saves-%'");
    this.sql('INSERT OR REPLACE INTO facts (name, value) VALUES (?, ?)', name, count + 1);
    return true;
  }

  /** Kept: the newest ones and the last one of each day of the last week, as far as they fit. */
  private prune(): void {
    const all = this.sql('SELECT number, at, size FROM copies ORDER BY number DESC');
    const days = new Set<number>();
    const oldest = Math.floor(this.now() / DAY_MS) - DAYS_KEPT;
    let size = 0;
    all.forEach((row, index) => {
      const day = Math.floor(Number(row.at) / DAY_MS);
      const wanted = index < NEWEST_KEPT || (day > oldest && !days.has(day));
      days.add(day);
      if (index === 0 || (wanted && size + Number(row.size) <= MAX_LIBRARY_BYTES))
        size += Number(row.size);
      else this.sql('DELETE FROM copies WHERE number = ?', Number(row.number));
    });
  }
}

// The rules of the Durable Object `Library`, on any SQLite. It never looks into a copy.
import {
  DAYS_KEPT,
  MAX_DEVICES,
  MAX_JOINS_PER_DAY,
  MAX_LIBRARY_BYTES,
  MAX_SAVES_BEFORE_AUTO_STOPS,
  MAX_SAVES_PER_DAY,
  NEWEST_KEPT,
  type CopyInfo,
  type Head,
  type Save,
  type Saved,
} from '../server/sync-protocol.ts';
import type { Health } from '../server/protocol.ts';
import { REVISION } from '../server/revision.ts';
import type { Sql } from './sql.ts';

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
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
  private readonly newId: () => string;

  constructor(
    sql: Sql,
    now: () => number = Date.now,
    newId: () => string = () => crypto.randomUUID(),
  ) {
    this.sql = sql;
    this.now = now;
    this.newId = newId;
    sql(`CREATE TABLE IF NOT EXISTS copies (
      number INTEGER PRIMARY KEY, generation INTEGER NOT NULL, schema INTEGER NOT NULL,
      at INTEGER NOT NULL, size INTEGER NOT NULL, bytes BLOB NOT NULL)`);
    // The last save of each device that was taken: its answer may have been lost on the way.
    sql(`CREATE TABLE IF NOT EXISTS devices (
      id TEXT PRIMARY KEY, seen INTEGER NOT NULL, seq INTEGER NOT NULL DEFAULT 0, op TEXT,
      number INTEGER, generation INTEGER, schema INTEGER)`);
    sql('CREATE TABLE IF NOT EXISTS facts (name TEXT PRIMARY KEY, value INTEGER NOT NULL)');
  }

  health(): Health {
    this.sql('SELECT COUNT(*) AS n FROM facts');
    return { role: 'library', revision: REVISION };
  }

  join(): (Head & { device: string }) | 'too-many' | 'closed' {
    if (this.closed()) return 'closed';
    if (!this.count('joins', MAX_JOINS_PER_DAY)) return 'too-many';
    this.sql(
      `DELETE FROM devices WHERE id NOT IN (
         SELECT id FROM devices ORDER BY seen DESC, id LIMIT ?)`,
      MAX_DEVICES - 1,
    );
    const device = this.newId();
    this.sql('INSERT INTO devices (id, seen) VALUES (?, ?)', device, this.now());
    return { ...this.current(), device };
  }

  head(device: string): (Head & { known: boolean }) | 'closed' {
    if (this.closed()) return 'closed';
    const row = this.sql('SELECT seen FROM devices WHERE id = ?', device)[0];
    // Exact to the hour, which spares most of the writing. A device that was retired too early joins
    // again and has lost nothing.
    if (row && Number(row.seen) < this.now() - HOUR_MS)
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
    if (device.op === save.op && Number(device.seq) === save.seq)
      return { result: 'saved', ...headOf(device) };
    const head = this.current();
    if (
      save.seq <= Number(device.seq) ||
      save.number !== head.number ||
      save.generation !== head.generation
    )
      return { result: 'moved', ...head };
    if (save.schema < head.schema) return { result: 'older-app', ...head };
    const most = save.auto ? MAX_SAVES_BEFORE_AUTO_STOPS : MAX_SAVES_PER_DAY;
    if (!this.count('saves', most)) return { result: 'too-many' };

    const next: Head = {
      number: head.number + 1,
      generation: head.generation + (save.kind === 'replace' ? 1 : 0),
      schema: save.schema,
    };
    this.makeRoom(bytes.byteLength);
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

  private count(what: 'saves' | 'joins', most: number): boolean {
    const name = `${what}-${Math.floor(this.now() / DAY_MS)}`;
    const count = Number(this.sql('SELECT value FROM facts WHERE name = ?', name)[0]?.value ?? 0);
    if (count >= most) return false;
    if (count === 0) this.sql('DELETE FROM facts WHERE name LIKE ?', `${what}-%`);
    this.sql('INSERT OR REPLACE INTO facts (name, value) VALUES (?, ?)', name, count + 1);
    return true;
  }

  /**
   * Before a new copy of `size` bytes: beside it stay the newest ones and the last one of each day
   * of the last week. When that is too much, the oldest go first.
   */
  private makeRoom(size: number): void {
    const today = Math.floor(this.now() / DAY_MS);
    const days = new Set([today]);
    let used = size;
    let full = false;
    this.sql('SELECT number, at, size FROM copies ORDER BY number DESC').forEach((row, index) => {
      const day = Math.floor(Number(row.at) / DAY_MS);
      const wanted = index < NEWEST_KEPT - 1 || (day > today - DAYS_KEPT && !days.has(day));
      days.add(day);
      if (wanted) full ||= used + Number(row.size) > MAX_LIBRARY_BYTES;
      if (wanted && !full) used += Number(row.size);
      else this.sql('DELETE FROM copies WHERE number = ?', Number(row.number));
    });
  }
}

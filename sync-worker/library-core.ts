// The rules of the Durable Object `Library`, on any SQLite. It never looks into a copy.
import { writeBundle, type Cover } from '../server/cover-bundle.ts';
import {
  COVER_ROW_BYTES,
  DAYS_KEPT,
  MAX_BUNDLE_PICTURE_BYTES,
  MAX_COVER_CLEARS_PER_DAY,
  MAX_COVER_LISTS_PER_DAY,
  MAX_COVER_REQUESTS_PER_DAY,
  MAX_COVERS,
  MAX_COVERS_BYTES,
  MAX_COVERS_SENT_PER_DAY,
  MAX_DEVICES,
  MAX_JOINS_PER_DAY,
  MAX_LIBRARY_BYTES,
  MAX_SAVES_BEFORE_AUTO_STOPS,
  MAX_SAVES_PER_DAY,
  NEWEST_KEPT,
  type CopyInfo,
  type CoverOutcome,
  type CoverRow,
  type CoversHead,
  type CoversCleared,
  type CoversPut,
  type CoversRefused,
  type CoversRoom,
  type CoversTaken,
  type Head,
  type Save,
  type Saved,
} from '../server/sync-protocol.ts';
import type { Health } from '../server/protocol.ts';
import { REVISION } from '../server/revision.ts';
import type { Sql } from './sql.ts';

/** One written row for each cover. The picture is last, so that a list does not read it. */
const COVERS_TABLE = `CREATE TABLE IF NOT EXISTS covers (
  uuid TEXT PRIMARY KEY, rev INTEGER NOT NULL, digest TEXT NOT NULL, size INTEGER NOT NULL,
  bytes BLOB NOT NULL) WITHOUT ROWID`;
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

const coverOf = (row: Record<string, unknown>): CoverRow => ({
  uuid: String(row.uuid),
  rev: Number(row.rev),
  digest: String(row.digest),
  size: Number(row.size),
});

const roomOf = ({ bytes, count }: CoversState): CoversRoom => ({ bytes, count });
const coversHead = ({ epoch, rev }: CoversState): CoversHead => ({ epoch, coversRev: rev });

/** What is known of the covers without looking at them, and what was asked about them today. */
interface CoversState {
  epoch: number;
  rev: number;
  bytes: number;
  count: number;
  day: number;
  lists: number;
  requests: number;
  sent: number;
  clears: number;
  clearedBy: string;
}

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
    sql(COVERS_TABLE);
    // One row, or none before the first request. As single facts they would be five written rows each time.
    sql(`CREATE TABLE IF NOT EXISTS covers_state (
      one INTEGER PRIMARY KEY CHECK (one = 1), epoch INTEGER NOT NULL, rev INTEGER NOT NULL, bytes INTEGER NOT NULL, count INTEGER NOT NULL,
      day INTEGER NOT NULL, lists INTEGER NOT NULL, requests INTEGER NOT NULL, sent INTEGER NOT NULL,
      clears INTEGER NOT NULL, cleared_by TEXT NOT NULL)`);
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

  head(device: string): (Head & CoversHead & { known: boolean }) | 'closed' {
    if (this.closed()) return 'closed';
    const row = this.sql('SELECT seen FROM devices WHERE id = ?', device)[0];
    // Exact to the day, which spares most of the writing. A device that was retired too early joins
    // again and has lost nothing (tests/logic/sync/exchange.test.ts).
    if (row && Number(row.seen) < this.now() - DAY_MS)
      this.sql('UPDATE devices SET seen = ? WHERE id = ?', this.now(), device);
    return { ...this.current(), ...coversHead(this.coversState()), known: row !== undefined };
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

  covers(
    epoch: number,
  ): ({ result: 'ok'; room: CoversRoom; covers: CoverRow[] } & CoversHead) | CoversRefused {
    return this.asked('lists', MAX_COVER_LISTS_PER_DAY, epoch, (state) => ({
      result: 'ok',
      ...coversHead(state),
      room: roomOf(state),
      covers: this.sql('SELECT uuid, rev, digest, size FROM covers').map(coverOf),
    }));
  }

  fetchCovers(
    epoch: number,
    uuids: string[],
  ): ({ result: 'ok'; bundle: ArrayBuffer } & CoversHead) | CoversRefused {
    return this.asked('requests', MAX_COVER_REQUESTS_PER_DAY, epoch, (state) => {
      const rows: CoverRow[] = [];
      let size = 0;
      // First how much it is, then the pictures: never more in memory than one bundle.
      for (const uuid of uuids) {
        const row = this.coverRow(uuid);
        if (!row) continue;
        size += row.size;
        if (size > MAX_BUNDLE_PICTURE_BYTES) break;
        rows.push(row);
      }
      const covers = rows.map((row): Cover => {
        const found = this.sql('SELECT bytes FROM covers WHERE uuid = ?', row.uuid)[0];
        return { ...row, bytes: new Uint8Array(found?.bytes as ArrayBuffer) };
      });
      return { result: 'ok', ...coversHead(state), bundle: writeBundle(covers).buffer };
    });
  }

  /** Null: what this bundle holds may be looked at. */
  refusesCovers({
    device,
    ...put
  }: CoversPut): CoversRefused | { result: 'unknown-device' } | null {
    if (this.closed()) return { result: 'closed' };
    if (!this.knows(device)) return { result: 'unknown-device' };
    const state = this.coversState();
    if (state.requests < MAX_COVER_REQUESTS_PER_DAY) return null;
    // Refused is refused: the same bundle must not be taken after midnight, when something else may
    // have been chosen. One too many says so for the next day (`coversState`), and is written once.
    if (this.isCurrent(state, put) && state.requests === MAX_COVER_REQUESTS_PER_DAY)
      this.keepCoversState({ ...state, requests: state.requests + 1 });
    return { result: 'limit', what: 'requests' };
  }

  private isCurrent = (state: CoversState, { epoch, listRev }: Omit<CoversPut, 'device'>) =>
    epoch === state.epoch && listRev === state.rev;

  /** `covers`: read and compared with their digests (put-covers.ts); null: they were not right. */
  takeCovers(put: CoversPut, covers: Cover[] | null): CoversTaken {
    const refused = this.refusesCovers(put);
    if (refused) return refused;
    const { epoch, listRev } = put;
    return this.asked('requests', MAX_COVER_REQUESTS_PER_DAY, epoch, (state): CoversTaken => {
      if (covers === null) return { result: 'digest' };
      // The rule is at `CoversPut`: compared is only what was made from the very newest list, and
      // whatever comes of it, that list is an old one afterwards.
      if (listRev !== state.rev) return { result: 'old-list', ...coversHead(state) };
      const room = { bytes: MAX_COVERS_BYTES - state.bytes, count: MAX_COVERS - state.count };
      const outcomes = covers.map((cover) => this.takeCover(state, room, cover));
      if (state.rev === listRev) state.rev++;
      return { result: 'ok', ...coversHead(state), room: roomOf(state), covers: outcomes };
    });
  }

  /**
   * Changes `state`, which the caller keeps, and `room`: what this bundle may still take up. What one
   * of its covers frees is there for the next bundle only.
   */
  private takeCover(
    state: CoversState,
    room: CoversRoom,
    { uuid, rev, digest, bytes }: Cover,
  ): CoverOutcome {
    const row = this.coverRow(uuid);
    const online = row && { rev: row.rev, digest: row.digest, size: row.size };
    if (state.sent >= MAX_COVERS_SENT_PER_DAY) return { uuid, result: 'limit', online };
    state.sent++;
    if ((online?.rev ?? 0) !== rev) return { uuid, result: 'moved', online };
    const size = bytes.byteLength;
    const change = online ? size - online.size : size + COVER_ROW_BYTES;
    const more = { bytes: Math.max(change, 0), count: online ? 0 : 1 };
    if (more.bytes > room.bytes || more.count > room.count) return { uuid, result: 'full', online };
    room.bytes -= more.bytes;
    room.count -= more.count;
    state.bytes += change;
    state.count += more.count;
    state.rev++;
    this.sql(
      'INSERT OR REPLACE INTO covers (uuid, rev, digest, size, bytes) VALUES (?, ?, ?, ?, ?)',
      uuid,
      state.rev,
      digest,
      size,
      // Only this picture, not the whole bundle it is a part of.
      bytes.slice().buffer,
    );
    return { uuid, result: 'taken', online: { rev: state.rev, digest, size } };
  }

  /**
   * What was asked in the epoch before is refused from now on, so nothing that is late brings a cover
   * back. The counters of the day stay: deleting is no way to send more.
   */
  clearCovers(device: string, epoch: number, id: string): CoversCleared {
    if (this.closed()) return { result: 'closed' };
    if (!this.knows(device)) return { result: 'unknown-device' };
    const state = this.coversState();
    // The answer was lost: the same one again, and what was sent since stays.
    if (state.clearedBy === id && epoch === state.epoch - 1)
      return { result: 'ok', epoch: state.epoch };
    if (state.clears >= MAX_COVER_CLEARS_PER_DAY) return { result: 'limit', what: 'clears' };
    state.clears++;
    if (epoch !== state.epoch) {
      this.keepCoversState(state);
      return { result: 'old-epoch', ...coversHead(state) };
    }
    this.dropCovers();
    const nothing = { epoch: state.epoch + 1, rev: state.rev + 1, bytes: 0, count: 0 };
    this.keepCoversState({ ...state, ...nothing, clearedBy: id });
    return { result: 'ok', epoch: nothing.epoch };
  }

  /** The mark stays, so that a save that is still on its way cannot bring anything back. */
  close(): void {
    this.sql('DELETE FROM copies');
    this.sql('DELETE FROM devices');
    this.dropCovers();
    this.sql('DELETE FROM covers_state');
    this.sql('DELETE FROM facts');
    this.sql("INSERT INTO facts (name, value) VALUES ('closed', 1)");
  }

  /**
   * Every deleted row would count as a written one, 2,000 for a full account; without the table they
   * count nothing. (Measured in Cloudflare's runtime on this computer only: scripts/try-server.mjs.
   * Should it be otherwise online, it is no more than deleting them.)
   */
  private dropCovers(): void {
    this.sql('DROP TABLE covers');
    this.sql(COVERS_TABLE);
  }

  private knows(device: string): boolean {
    return this.sql('SELECT 1 FROM devices WHERE id = ?', device).length > 0;
  }

  private coverRow(uuid: string): CoverRow | null {
    const row = this.sql('SELECT uuid, rev, digest, size FROM covers WHERE uuid = ?', uuid)[0];
    return row ? coverOf(row) : null;
  }

  /** One more request about covers, which counts also when it is refused. One written row. */
  private asked<T>(
    what: 'lists' | 'requests',
    most: number,
    epoch: number,
    work: (state: CoversState) => T,
  ): T | CoversRefused {
    if (this.closed()) return { result: 'closed' };
    const state = this.coversState();
    if (state[what] >= most) return { result: 'limit', what };
    state[what]++;
    const answer: T | CoversRefused =
      epoch === state.epoch ? work(state) : { result: 'old-epoch', ...coversHead(state) };
    this.keepCoversState(state);
    return answer;
  }

  /** With the counters of today. */
  private coversState(): CoversState {
    const row = this.sql('SELECT * FROM covers_state')[0];
    const today = Math.floor(this.now() / DAY_MS);
    const of = (name: string, otherwise = 0) => Number(row?.[name] ?? otherwise);
    const isToday = of('day') === today;
    const ofToday = (name: string) => (isToday ? of(name) : 0);
    // Bundles were refused on that day (`refusesCovers`): their list is an old one now.
    const isRefused = !isToday && of('requests') > MAX_COVER_REQUESTS_PER_DAY;
    return {
      epoch: of('epoch', 1),
      rev: of('rev') + (isRefused ? 1 : 0),
      bytes: of('bytes'),
      count: of('count'),
      day: today,
      lists: ofToday('lists'),
      requests: ofToday('requests'),
      sent: ofToday('sent'),
      clears: ofToday('clears'),
      clearedBy: typeof row?.cleared_by === 'string' ? row.cleared_by : '',
    };
  }

  private keepCoversState(state: CoversState): void {
    this.sql(
      `INSERT OR REPLACE INTO covers_state (one, epoch, rev, bytes, count, day,
       lists, requests, sent, clears, cleared_by) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      state.epoch,
      state.rev,
      state.bytes,
      state.count,
      state.day,
      state.lists,
      state.requests,
      state.sent,
      state.clears,
      state.clearedBy,
    );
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
    if (count > 0) {
      // One written row; replacing it would be two.
      this.sql('UPDATE facts SET value = ? WHERE name = ?', count + 1, name);
    } else {
      this.sql('DELETE FROM facts WHERE name LIKE ?', `${what}-%`);
      this.sql('INSERT INTO facts (name, value) VALUES (?, 1)', name);
    }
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

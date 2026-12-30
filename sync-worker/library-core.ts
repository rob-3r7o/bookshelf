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

/** Each deleted row counts as a written one, and all of them at once would be long to wait for. */
const DELETED_AT_ONCE = 500;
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
  /**
   * `rev` as this epoch began. A row or a list that is not newer is from before the reader deleted
   * the covers: as good as gone, though it may still have to be deleted.
   */
  epochRev: number;
  rev: number;
  bytes: number;
  count: number;
  /** What the rows from before may still take up; 0: there are none. */
  leftover: number;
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
    // One written row for each cover. The picture is last, so that a list does not read it.
    sql(`CREATE TABLE IF NOT EXISTS covers (
      uuid TEXT PRIMARY KEY, rev INTEGER NOT NULL, digest TEXT NOT NULL, size INTEGER NOT NULL,
      bytes BLOB NOT NULL) WITHOUT ROWID`);
    // One row, or none before the first request. As single facts they would be five written rows each time.
    sql(`CREATE TABLE IF NOT EXISTS covers_state (
      one INTEGER PRIMARY KEY CHECK (one = 1), epoch INTEGER NOT NULL, epoch_rev INTEGER NOT NULL,
      rev INTEGER NOT NULL, bytes INTEGER NOT NULL, count INTEGER NOT NULL,
      leftover INTEGER NOT NULL, day INTEGER NOT NULL, lists INTEGER NOT NULL, requests INTEGER NOT NULL, sent INTEGER NOT NULL,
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
    // Exact to the hour, which spares most of the writing. A device that was retired too early joins
    // again and has lost nothing.
    if (row && Number(row.seen) < this.now() - HOUR_MS)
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
      covers: this.sql(
        'SELECT uuid, rev, digest, size FROM covers WHERE rev > ?',
        state.epochRev,
      ).map(coverOf),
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
        const row = this.coverRow(state, uuid);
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

  /** `covers`: read and compared with their digests, which takes waiting; null: they were not right. */
  takeCovers({ epoch, listRev }: CoversPut, covers: Cover[] | null): CoversTaken {
    return this.asked('requests', MAX_COVER_REQUESTS_PER_DAY, epoch, (state): CoversTaken => {
      if (covers === null) return { result: 'digest' };
      // Within an epoch no row ever goes, so what was absent in one of its lists and is absent now
      // has been absent all the time. A list from before the last deleting says nothing about now.
      if (listRev < state.epochRev || listRev > state.rev)
        return { result: 'old-list', ...coversHead(state) };
      if (state.sent >= MAX_COVERS_SENT_PER_DAY) return { result: 'limit', what: 'covers' };
      const outcomes = covers.map((cover) => this.takeCover(state, cover));
      return { result: 'ok', ...coversHead(state), room: roomOf(state), covers: outcomes };
    });
  }

  /** Changes `state`, which the caller keeps. */
  private takeCover(state: CoversState, { uuid, rev, digest, bytes }: Cover): CoverOutcome {
    const row = this.coverRow(state, uuid);
    const online = row && { rev: row.rev, digest: row.digest, size: row.size };
    if (state.sent >= MAX_COVERS_SENT_PER_DAY) return { uuid, result: 'limit', online };
    state.sent++;
    if ((online?.rev ?? 0) !== rev) return { uuid, result: 'moved', online };
    const size = bytes.byteLength;
    const count = state.count + (online ? 0 : 1);
    const used = state.bytes + size + (online ? -online.size : COVER_ROW_BYTES);
    if (count > MAX_COVERS || used + state.leftover > MAX_COVERS_BYTES)
      return { uuid, result: 'full', online };
    Object.assign(state, { rev: state.rev + 1, bytes: used, count });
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
   * All of them are out of reach at once; `deleteSome` then deletes them. What was asked in the epoch
   * before is refused from now on, so nothing that is late brings one back.
   */
  clearCovers(epoch: number, id: string): { result: 'ok'; epoch: number } | CoversRefused {
    if (this.closed()) return { result: 'closed' };
    const state = this.coversState();
    // The answer was lost: the same one again.
    if (state.clearedBy === id && epoch === state.epoch - 1)
      return { result: 'ok', epoch: state.epoch };
    if (epoch !== state.epoch) return { result: 'old-epoch', ...coversHead(state) };
    if (state.clears >= MAX_COVER_CLEARS_PER_DAY) return { result: 'limit', what: 'clears' };
    const rev = state.rev + 1;
    this.keepCoversState({
      ...state,
      epoch: state.epoch + 1,
      epochRev: rev,
      rev,
      bytes: 0,
      count: 0,
      leftover: state.leftover + state.bytes,
      clears: state.clears + 1,
      clearedBy: id,
    });
    return { result: 'ok', epoch: state.epoch + 1 };
  }

  /** Whether covers that are out of reach are still here. */
  hasLeftover(): boolean {
    return this.closed()
      ? this.sql('SELECT 1 FROM covers LIMIT 1').length > 0
      : this.coversState().leftover > 0;
  }

  /** Some of the covers that are out of reach; to be asked again until there are none. */
  deleteSome(): void {
    const closed = this.closed();
    const state = this.coversState();
    const deleted = this.sql(
      `DELETE FROM covers WHERE uuid IN (SELECT uuid FROM covers WHERE rev <= ? LIMIT ?)
       RETURNING uuid`,
      closed ? Number.MAX_SAFE_INTEGER : state.epochRev,
      DELETED_AT_ONCE,
    ).length;
    if (deleted < DELETED_AT_ONCE && !closed) this.keepCoversState({ ...state, leftover: 0 });
  }

  /**
   * The mark stays, so that a save that is still on its way cannot bring anything back. The covers
   * are out of reach by it; the caller goes on with `deleteSome`.
   */
  close(): void {
    this.sql('DELETE FROM copies');
    this.sql('DELETE FROM devices');
    this.sql('DELETE FROM covers_state');
    this.sql('DELETE FROM facts');
    this.sql("INSERT INTO facts (name, value) VALUES ('closed', 1)");
  }

  private coverRow({ epochRev }: CoversState, uuid: string): CoverRow | null {
    const row = this.sql(
      'SELECT uuid, rev, digest, size FROM covers WHERE uuid = ? AND rev > ?',
      uuid,
      epochRev,
    )[0];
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
    const ofToday = (name: string) => (of('day') === today ? of(name) : 0);
    return {
      epoch: of('epoch', 1),
      epochRev: of('epoch_rev'),
      rev: of('rev'),
      bytes: of('bytes'),
      count: of('count'),
      leftover: of('leftover'),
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
      `INSERT OR REPLACE INTO covers_state (one, epoch, epoch_rev, rev, bytes, count, leftover, day,
       lists, requests, sent, clears, cleared_by) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      state.epoch,
      state.epochRev,
      state.rev,
      state.bytes,
      state.count,
      state.leftover,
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

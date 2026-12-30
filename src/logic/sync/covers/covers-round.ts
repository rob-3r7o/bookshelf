// One round of the covers (plans/sync/covers-stored.md): read what is online, then bundle by bundle send
// and fetch until nothing is left that can be done. Each picture is agreed by itself, so that a round
// that was cut off goes on where it was. The library is locked only to look and to write, and the lock of
// the syncing (`holding`) only while books are written to: books go first. No Dart counterpart.
import { digestOf, writeBundle, type Cover } from '../../../../server/cover-bundle';
import {
  MAX_BUNDLE_COVERS,
  MAX_BUNDLE_PICTURE_BYTES,
  MAX_COVER_BYTES,
  type CoversRoom,
} from '../../../../server/sync-protocol';
import { withLibraryLock, type Library } from '../../../core/helpers/backup/backup-general';
import { notRestored } from '../../../core/helpers/backup/backup-import';
import { keepFromUndo } from '../../../database/last-import';
import type { SqlStatement } from '../../../database/sql-db';
import { newCoverFileName } from '../../../resources/cover-store';
import { collectCoverGarbageQuietly, setCoverStatements } from '../../../resources/covers';
import { editorsClosed, isEditing } from '../../open-editors';
import type { Caller, Refusal } from '../sync-api';
import { readSyncState } from '../sync-state';
import { fetchCovers, listCovers, putCovers, type CoversRefusal } from './covers-api';
import type { CoversFound } from './covers-limits';
import {
  agreedStatement,
  arrivedStatement,
  fileOf,
  generationOf,
  isStill,
  newEpochStatements,
  noteStatement,
  ownStatement,
  readCoversHere,
  readCoversState,
  readNow,
  sentStatement,
  settledStatement,
  tokenOf,
  type CoversState,
  type Identity,
} from './covers-state';
import {
  decide,
  hasArrived,
  isRoomFor,
  roomFor,
  type CoverHere,
  type Online,
} from './covers-table';

/** Whether this browser can show a picture; null: it cannot, or it is too large to be tried. */
export type CheckPicture = (bytes: Uint8Array<ArrayBuffer>) => Promise<{ blurHash: string } | null>;

/** Nobody has pressed anything: what may still move today (covers-limits.ts). */
export interface Allowance {
  left: () => number;
  /** Before anything moves, whatever becomes of it; false: not today. */
  take: (bytes: number) => boolean;
  /** What came beyond that. */
  charge: (bytes: number) => void;
}

export interface RoundOptions {
  accountId: string;
  signal: AbortSignal;
  check: CheckPicture;
  /** Runs what writes to books while no exchange does. */
  holding: <T>(work: () => Promise<T>) => Promise<T>;
  allowance?: Allowance;
  /** What the browser would still store here (bytes); null: it does not say. */
  roomHere?: () => Promise<number | null>;
  /** Whenever something has moved: what is still to move, as far as it is known, and the room used. */
  onFound?: (found: CoversFound) => void;
}

export type RoundEnd =
  /** Nothing is left that can be done without the reader. */
  | { kind: 'done' }
  /** The server is not to be asked more today, or this device has moved enough by itself. */
  | { kind: 'enough'; whose: 'server' | 'device' }
  /** Other devices were in the way, or something did not come: once more, but not at once. */
  | { kind: 'again' }
  /** Something here is not as it was at the beginning (`Identity`): it has to begin anew. */
  | { kind: 'moved' }
  /** By `signal`. */
  | { kind: 'stopped' }
  /** This device has too little room for what is to come. */
  | { kind: 'no-space' }
  /** Not switched on for this start of syncing, or the reader has to decide something about the books. */
  | { kind: 'off' }
  | { kind: 'not-possible' }
  | Refusal;

/** What was begun is not wanted any more. */
class Outdated extends Error {
  constructor(readonly end: 'moved' | 'off') {
    super(end);
  }
}
class NoSpace extends Error {}

const LOOKS_AT_ONCE = 20;
/** Beside each picture in a bundle: its book, rev, digest and size. */
const ENTRY_BYTES = 200;
/** For the pictures, a backup with them, and the copy that a restore makes before. */
const ROOM_TIMES = 3;

/** One at a time over all tabs: the caller sees to that. */
export async function coversRound(lib: Library, options: RoundOptions): Promise<RoundEnd> {
  const round = new Round(lib, options);
  try {
    return await round.run();
  } catch (error) {
    if (options.signal.aborted) return { kind: 'stopped' };
    if (error instanceof NoSpace) return { kind: 'no-space' };
    if (error instanceof Outdated) return { kind: error.end };
    // Before the files are collected: then a full disk would no longer look full.
    if ((await notRestored(error)).code === 'storage-full') return { kind: 'no-space' };
    throw error;
  } finally {
    // Not with the lock of the syncing: in a large library that takes a while.
    if (round.hasGarbage) await withLibraryLock(() => collectCoverGarbageQuietly(lib));
  }
}

interface Send {
  here: CoverHere;
  token: string;
  size: number;
  digest: string;
  replaces: number;
  more: CoversRoom;
}
interface Plan {
  looks: CoverHere[];
  /** Of these something is only to be written down (`recordsOf`). */
  records: number[];
  sends: Send[];
  /** Those that the server has no room for as it is now. */
  blocked: number[];
  fetches: { here: CoverHere; online: Online }[];
}
const sumOf = (sizes: readonly number[]) => sizes.reduce((sum, size) => sum + size, 0);
const keyOf = ({ bytes, count }: CoversRoom) => `${bytes} ${count}`;

class Round {
  hasGarbage = false;
  private identity: Identity | undefined;
  private online = new Map<string, Online>();
  private room: CoversRoom = { bytes: 0, count: 0 };
  private listRev = 0;
  /** All books, as they were when `changes` was read. */
  private here = new Map<number, CoverHere>();
  private changes = 0;
  /** Something else has changed since: all is read anew. */
  private isStale = true;
  /** Each of these is tried once in a round. */
  private readonly later = new Set<string>();
  /** The server had no room for these, though by the numbers it had: not again before those change. */
  private readonly full = new Map<string, string>();

  constructor(
    private readonly lib: Library,
    private readonly options: RoundOptions,
  ) {}

  async run(): Promise<RoundEnd> {
    const { epoch, device } = await this.begin();
    const { accountId, signal, allowance } = this.options;
    const caller: Caller = { accountId, device, signal };
    const list = await listCovers(caller, epoch);
    if (list.kind !== 'ok') return this.refused(list);
    allowance?.charge(list.bytes);
    this.online = new Map(list.covers);
    this.room = list.room;
    this.listRev = list.coversRev;
    for (;;) {
      if (this.isStale) await this.readAll();
      const plan = this.planOf();
      if (plan.records.length > 0) {
        await this.commit(plan.records, (here) => this.recordsOf(here));
        continue;
      }
      if (plan.looks.length > 0) {
        for (let i = 0; i < plan.looks.length; i += LOOKS_AT_ONCE)
          await this.look(plan.looks.slice(i, i + LOOKS_AT_ONCE));
        continue;
      }
      const all = [...plan.sends, ...plan.fetches.map(({ online }) => online)];
      const left = { count: all.length, bytes: sumOf(all.map(({ size }) => size)) };
      this.options.onFound?.({ left, room: this.room });
      const sends = this.sendsOf(plan.sends);
      const fetches = this.bundleOf(plan.fetches, ({ online }) => online.size);
      if (sends.length > 0) {
        const end = await this.send(caller, epoch, sends);
        if (end) return end;
      } else if (plan.blocked.length > 0) {
        await this.commit(plan.blocked, (here) => {
          const rev = this.online.get(here.uuid)?.rev ?? 0;
          return this.isBlocked(here) ? [noteStatement(here.id, 'full', here.token, rev)] : [];
        });
      } else if (fetches.length > 0) {
        const end = await this.fetch(
          caller,
          epoch,
          fetches,
          sumOf(plan.fetches.map((x) => x.online.size)),
        );
        if (end) return end;
      } else if (all.length > 0) {
        return { kind: 'enough', whose: 'device' };
      } else if (this.later.size > 0) {
        return { kind: 'again' };
      } else if (await this.settle()) {
        return { kind: 'done' };
      }
    }
  }

  private begin(): Promise<{ epoch: number; device: string }> {
    return withLibraryLock(
      async () => {
        // This once with the copies in it, which say whether the row is damaged.
        const sync = await readSyncState(this.lib.db);
        const now = await readNow(this.lib.db);
        const { accountId } = this.options;
        if (sync?.state !== 'ok' || !sync.device || sync.account !== accountId || !now?.state?.isOn)
          throw new Outdated('off');
        this.identity = now.identity;
        return { epoch: now.state.epoch, device: sync.device };
      },
      { mode: 'shared' },
    );
  }

  /** Under the library lock, and only while all is as when the round began. */
  private locked<T>(
    mode: 'shared' | 'exclusive',
    work: (state: CoversState) => Promise<T>,
  ): Promise<T> {
    const then = this.identity!;
    return withLibraryLock(
      async () => {
        const now = await readNow(this.lib.db);
        const isOn =
          now?.mode === 'ok' &&
          now.identity.link === then.link &&
          now.identity.account === then.account &&
          now.state?.isOn;
        if (!isOn || !isStill(then, now.identity) || this.options.signal.aborted)
          throw new Outdated(isOn ? 'moved' : 'off');
        return work(now.state);
      },
      { mode },
    );
  }

  private readAll = () =>
    this.locked('shared', async ({ changes }) => {
      this.here = new Map((await readCoversHere(this.lib.db)).map((here) => [here.id, here]));
      this.changes = changes;
      this.isStale = false;
    });

  /**
   * Writes what `make` says of these books as they are now: what was planned can be outdated, and the
   * reader may have answered or chosen since.
   */
  private commit = (ids: readonly number[], make: (here: CoverHere) => SqlStatement[]) =>
    this.locked('exclusive', async ({ changes }) => {
      const statements = (await readCoversHere(this.lib.db, ids)).flatMap(make);
      if (statements.length > 0) await this.lib.db.batch(statements);
      await this.follow(ids, changes);
    });

  /** After a write to these books, still under its lock. `changes`: as it was before. */
  private async follow(ids: readonly number[], changes: number) {
    const { db } = this.lib;
    const now = new Map((await readCoversHere(db, ids)).map((here) => [here.id, here]));
    for (const id of ids) {
      const here = now.get(id);
      if (here) this.here.set(id, here);
      else this.here.delete(id);
    }
    if (changes === this.changes) this.changes = (await readCoversState(db))!.changes;
    else this.isStale = true;
  }

  /** False: something has changed meanwhile that nobody has looked at. */
  private settle = () =>
    this.locked('exclusive', async ({ changes }) => {
      this.isStale = changes !== this.changes;
      if (!this.isStale) await this.lib.db.batch([settledStatement(this.listRev, changes)]);
      return !this.isStale;
    });

  /** What is to be written down of a book, without anything moving. */
  private recordsOf(here: CoverHere): SqlStatement[] {
    const { id, uuid, token, sent, note } = here;
    if (this.later.has(uuid)) return [];
    const online = this.online.get(uuid);
    const decision = decide(here, online);
    const records: SqlStatement[] = [];
    if (sent && online && hasArrived(here, online))
      records.push(arrivedStatement(here, online.rev));
    // Another list has come since, and it is not in there: what looks like it from now on is not it.
    else if (sent && this.listRev > sent.from) records.push(sentStatement(id, null));
    if (decision.do === 'agree') records.push(agreedStatement(id, token!, decision.rev));
    const rev = online?.rev ?? 0;
    if (decision.do === 'leave' && (note?.kind !== decision.why || note.rev !== rev))
      records.push(noteStatement(id, decision.why, token, rev));
    return records;
  }

  private sendOf(here: CoverHere): Send | null {
    const online = this.online.get(here.uuid);
    const decision = decide(here, online);
    if (decision.do !== 'send') return null;
    const { digest, size } = here.own!;
    const { replaces } = decision;
    const more = roomFor(size, replaces > 0 ? online : undefined);
    return { here, token: here.token!, size, digest, replaces, more };
  }
  private isBlocked(here: CoverHere): boolean {
    const send = this.sendOf(here);
    const isFull = this.full.get(here.uuid) === keyOf(this.room);
    return send !== null && (isFull || !isRoomFor(this.room, send.more));
  }

  private planOf(): Plan {
    const plan: Plan = { looks: [], records: [], sends: [], blocked: [], fetches: [] };
    for (const here of this.here.values()) {
      if (this.later.has(here.uuid)) continue;
      if (this.recordsOf(here).length > 0) {
        plan.records.push(here.id);
        continue;
      }
      const decision = decide(here, this.online.get(here.uuid));
      if (decision.do === 'look') plan.looks.push(here);
      if (decision.do === 'fetch') plan.fetches.push({ here, online: decision.online });
      const rev = this.online.get(here.uuid)?.rev ?? 0;
      if (!this.isBlocked(here)) {
        const send = this.sendOf(here);
        if (send) plan.sends.push(send);
      } else if (here.note?.rev !== rev || !['full', 'use-mine'].includes(here.note.kind))
        // The reader's answer stays, and counts once there is room.
        plan.blocked.push(here.id);
    }
    return plan;
  }

  /** The first that go into one bundle, and into what may still move today. */
  private bundleOf<T>(all: readonly T[], sizeOf: (one: T) => number): T[] {
    const most = this.options.allowance?.left() ?? Infinity;
    const bundle: T[] = [];
    let bytes = 0;
    for (const one of all) {
      if (bundle.length === MAX_BUNDLE_COVERS) break;
      const next = bytes + sizeOf(one);
      if (next > MAX_BUNDLE_PICTURE_BYTES || next + (bundle.length + 1) * ENTRY_BYTES > most)
        continue;
      bytes = next;
      bundle.push(one);
    }
    return bundle;
  }
  /** Together they have to go into the room of now: what one of them frees is there for the next. */
  private sendsOf(sends: readonly Send[]): Send[] {
    let used = this.room;
    const fits = sends.filter(({ more }) => {
      if (!isRoomFor(used, more)) return false;
      used = { bytes: used.bytes + more.bytes, count: used.count + more.count };
      return true;
    });
    return this.bundleOf(fits, ({ size }) => size);
  }
  private mayMove = (sizes: readonly number[]) =>
    this.options.allowance?.take(sumOf(sizes) + sizes.length * ENTRY_BYTES) ?? true;

  private readPicture = (token: string) =>
    this.locked('shared', async () => {
      const { generation, file } = fileOf(token);
      return (await this.lib.covers.readFile(generation, file)) as Uint8Array<ArrayBuffer> | null;
    });

  /** Reads and measures pictures of here, one after the other. */
  private async look(all: readonly CoverHere[]) {
    const found = new Map<number, SqlStatement>();
    for (const { id, uuid, token } of all) {
      const bytes = await this.readPicture(token!);
      if (!bytes?.length) {
        // The next start of the app finds that the file is lost.
        this.later.add(uuid);
        continue;
      }
      const flaw =
        bytes.length > MAX_COVER_BYTES
          ? 'too-big'
          : (await this.options.check(bytes)) === null
            ? 'unsupported'
            : null;
      const own = { digest: await digestOf(bytes), size: bytes.length, flaw } as const;
      // Of this token, whatever lies here by now.
      found.set(id, ownStatement(id, token!, own));
    }
    await this.commit([...found.keys()], ({ id }) => [found.get(id)!]);
  }

  private async send(caller: Caller, epoch: number, sends: readonly Send[]) {
    const ready = new Map<number, Send & { cover: Cover }>();
    for (const one of sends) {
      const { here, token, digest, size, replaces } = one;
      const bytes = await this.readPicture(token);
      if (bytes?.length === size && (await digestOf(bytes)) === digest)
        ready.set(here.id, {
          ...one,
          cover: { uuid: here.uuid, rev: replaces, digest, size, bytes },
        });
      else this.later.add(here.uuid);
    }
    if (ready.size === 0) return null;
    if (!this.mayMove([...ready.values()].map(({ size }) => size)))
      return { kind: 'enough', whose: 'device' } as const;
    const covers: Cover[] = [];
    const from = this.listRev;
    // Right before it leaves: each is still wanted; and should the answer get lost, the list says by its
    // digest and rev whether it arrived. The first one taken gets the next rev, and so on.
    await this.commit([...ready.keys()], (here) => {
      const { token, digest, cover } = ready.get(here.id)!;
      const still = this.sendOf(here);
      if (still?.token !== token || still.replaces !== cover.rev || here.uuid !== cover.uuid)
        return [];
      covers.push(cover);
      return [sentStatement(here.id, { token, digest, from, to: from + covers.length })];
    });
    if (covers.length === 0) return null;
    const answer = await putCovers(caller, epoch, from, writeBundle(covers));
    const isOurs = ({ id, sent }: CoverHere) =>
      sent !== null && sent.token === ready.get(id)!.token && sent.from === from;
    if (answer.kind !== 'ok') {
      // Refused is refused; only without an answer nobody knows.
      if (answer.kind !== 'unavailable')
        await this.commit([...ready.keys()], (here) =>
          isOurs(here) ? [sentStatement(here.id, null)] : [],
        );
      return this.refused(answer);
    }
    this.listRev = answer.coversRev;
    this.room = answer.room;
    const outcomes = new Map(answer.covers.map((one) => [one.uuid, one]));
    for (const { uuid, result, online } of answer.covers) {
      if (online) this.online.set(uuid, online);
      else this.online.delete(uuid);
      if (result === 'full') this.full.set(uuid, keyOf(answer.room));
    }
    await this.commit([...ready.keys()], (here) => {
      if (!isOurs(here)) return [];
      const outcome = outcomes.get(here.uuid);
      return outcome?.result === 'taken' && outcome.online
        ? // What was sent, not what lies here by now.
          [arrivedStatement(here, outcome.online.rev)]
        : [sentStatement(here.id, null)];
    });
    return answer.covers.some(({ result }) => result === 'limit')
      ? ({ kind: 'enough', whose: 'server' } as const)
      : null;
  }

  /** `toCome`: of all that is to be fetched, not only of these. */
  private async fetch(
    caller: Caller,
    epoch: number,
    fetches: Plan['fetches'],
    toCome: number,
  ): Promise<RoundEnd | null> {
    const { allowance, roomHere } = this.options;
    const room = await roomHere?.();
    if (room != null && room < ROOM_TIMES * Math.min(toCome, allowance?.left() ?? Infinity))
      throw new NoSpace();
    const sizes = fetches.map(({ online }) => online.size);
    if (!this.mayMove(sizes)) return { kind: 'enough', whose: 'device' };
    const ids = fetches.map(({ here }) => here.id);
    const uuids = fetches.map(({ here }) => here.uuid);
    const answer = await fetchCovers(caller, epoch, uuids);
    if (answer.kind !== 'ok') return this.refused(answer);
    // Another device can have sent larger ones since the list.
    const more = answer.bytes - sumOf(sizes) - sizes.length * ENTRY_BYTES;
    if (more > 0) allowance?.charge(more);
    const came: Came[] = [];
    for (const cover of answer.covers) {
      const { uuid, rev, digest, size } = cover;
      // One that is newer than the list is as good, unless the reader's answer was about the other.
      this.online.set(uuid, { rev, digest, size });
      came.push({ cover, blurHash: (await this.options.check(cover.bytes))?.blurHash ?? null });
    }
    const written = await this.install(ids, came);
    for (const uuid of uuids) if (!written.has(uuid)) this.later.add(uuid);
    return null;
  }

  /** Writes them under the books that still want them. Not under an open form (open-editors.ts). */
  private async install(ids: readonly number[], came: readonly Came[]) {
    for (;;) {
      await editorsClosed(this.options.signal);
      const written = await this.options.holding(() =>
        this.locked('exclusive', (state) =>
          isEditing() ? Promise.resolve(null) : this.installNow(ids, came, state),
        ),
      );
      if (!written) continue;
      if (written.ids.length > 0) this.lib.events.emit({ kind: 'books', ids: written.ids });
      return written.uuids;
    }
  }

  private async installNow(
    asked: readonly number[],
    came: readonly Came[],
    { changes }: CoversState,
  ) {
    const { db, covers } = this.lib;
    const byUuid = new Map((await readCoversHere(db, asked)).map((here) => [here.uuid, here]));
    const generation = await generationOf(db);
    const statements: SqlStatement[] = [];
    const ids: number[] = [];
    const uuids = new Set<string>();
    for (const { cover, blurHash } of came) {
      const here = byUuid.get(cover.uuid);
      const { uuid, rev, digest, size, bytes } = cover;
      // The whole table once more, for what is here now: the reader may have chosen another one.
      if (!here || decide(here, { rev, digest, size }).do !== 'fetch') continue;
      uuids.add(uuid);
      if (blurHash === null) {
        statements.push(noteStatement(here.id, 'unusable', here.token, rev));
        continue;
      }
      const file = newCoverFileName();
      this.hasGarbage = true; // The one it takes the place of, or this one, should it go wrong.
      await covers.writeFile(generation, file, bytes);
      const token = tokenOf(generation, file);
      ids.push(here.id);
      statements.push(
        ...setCoverStatements(here.id, file),
        { sql: 'UPDATE booksTable SET blur_hash = ? WHERE id = ?', bind: [blurHash, here.id] },
        ownStatement(here.id, token, { digest, size, flaw: null }),
        agreedStatement(here.id, token, rev),
      );
    }
    if (ids.length > 0) statements.push(keepFromUndo(ids));
    if (statements.length > 0) await db.batch(statements);
    await this.follow(asked, changes);
    return { ids, uuids };
  }

  private async refused(refusal: CoversRefusal): Promise<RoundEnd> {
    switch (refusal.kind) {
      case 'old-epoch':
        await this.locked('exclusive', (state) =>
          this.lib.db.batch(newEpochStatements(state, refusal.epoch)),
        );
        return { kind: 'off' };
      case 'old-list':
      case 'unknown-device':
        return { kind: 'again' };
      case 'limit':
        return { kind: 'enough', whose: 'server' };
      default:
        return refusal;
    }
  }
}

interface Came {
  cover: Cover;
  /** Null: this browser cannot show it. */
  blurHash: string | null;
}

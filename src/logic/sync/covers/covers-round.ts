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
import {
  agreedStatement,
  changesStatement,
  fileOf,
  generationOf,
  noteStatement,
  ownStatement,
  readCoversHere,
  readCoversState,
  sentStatement,
  settledStatement,
  tokenOf,
  writeCoversStateStatement,
  type CoversState,
} from './covers-state';
import { decide, hasArrived, roomWith, type CoverHere, type Online } from './covers-table';

/** Whether this browser can show a picture; null: it cannot, or it is too large to be tried. */
export type CheckPicture = (bytes: Uint8Array<ArrayBuffer>) => Promise<{ blurHash: string } | null>;

export interface RoundOptions {
  accountId: string;
  signal: AbortSignal;
  check: CheckPicture;
  /** Runs what writes to books while no exchange does. */
  holding: <T>(work: () => Promise<T>) => Promise<T>;
  /** Nobody has pressed anything: called before anything moves, with its bytes; false: not today. */
  bytesLeft?: () => number;
  takeBytes?: (bytes: number) => boolean;
  /** What is still to move, as far as it is known. */
  onLeft?: (left: CoversLeft) => void;
}
export interface CoversLeft {
  count: number;
  bytes: number;
}

export type RoundEnd =
  /** Nothing is left that can be done without the reader. */
  | { kind: 'done' }
  /** The server is not to be asked more today, or this device has moved enough by itself. */
  | { kind: 'enough'; whose: 'server' | 'device' }
  /** Something changed meanwhile, or did not come: once more, but not at once. */
  | { kind: 'again' }
  /** By `signal`. */
  | { kind: 'stopped' }
  | { kind: 'no-space' }
  /** Not switched on for this start of syncing, or the reader has to decide something about the books. */
  | { kind: 'off' }
  | { kind: 'not-possible' }
  | Refusal;

/** What was begun is not wanted any more: another library, account or epoch, or switched off. */
class Outdated extends Error {}
class NoSpace extends Error {}

const LOOKS_AT_ONCE = 20;

/** One at a time over all tabs: the caller sees to that. */
export async function coversRound(lib: Library, options: RoundOptions): Promise<RoundEnd> {
  try {
    return await new Round(lib, options).run();
  } catch (error) {
    if (options.signal.aborted) return { kind: 'stopped' };
    if (error instanceof NoSpace) return { kind: 'no-space' };
    if (error instanceof Outdated) return { kind: 'off' };
    throw error;
  }
}

/** The covers online were deleted: nothing goes there before the reader says yes again. */
export function switchOffStatements(state: CoversState): SqlStatement[] {
  return [writeCoversStateStatement({ ...state, isOn: false, offWhy: 'deleted' })];
}

interface Plan {
  looks: CoverHere[];
  /** What is only to be written down. */
  records: SqlStatement[];
  sends: { here: CoverHere; token: string; size: number; digest: string; replaces: number }[];
  fetches: { here: CoverHere; online: Online }[];
}

class Round {
  private online = new Map<string, Online>();
  private room: CoversRoom = { bytes: 0, count: 0 };
  private listRev = 0;
  /** Of these something came out otherwise than the list said: the next round sees to them. */
  private readonly later = new Set<string>();
  /** The server has no room for these, whatever was reckoned here. */
  private readonly full = new Set<string>();

  constructor(
    private readonly lib: Library,
    private readonly options: RoundOptions,
  ) {}

  async run(): Promise<RoundEnd> {
    const { state, device } = await this.locked('shared', (now) => Promise.resolve(now));
    const { accountId, signal } = this.options;
    const caller: Caller = { accountId, device, signal };
    const list = await listCovers(caller, state.epoch);
    if (list.kind !== 'ok') return this.refused(state, list);
    this.online = new Map(list.covers);
    this.room = list.room;
    this.listRev = list.coversRev;
    for (;;) {
      const { here, changes } = await this.locked('shared', async ({ state: { changes } }) => ({
        here: await readCoversHere(this.lib.db),
        changes,
      }));
      const plan = this.planOf(here);
      if (plan.records.length > 0) await this.write(plan.records);
      if (plan.looks.length > 0) {
        for (let i = 0; i < plan.looks.length; i += LOOKS_AT_ONCE)
          await this.look(plan.looks.slice(i, i + LOOKS_AT_ONCE));
        continue;
      }
      this.options.onLeft?.({
        count: plan.sends.length + plan.fetches.length,
        bytes: [...plan.sends, ...plan.fetches.map(({ online }) => online)].reduce(
          (sum, { size }) => sum + size,
          0,
        ),
      });
      const sends = this.bundleOf(plan.sends, ({ size }) => size);
      const fetches = sends.length > 0 ? [] : this.bundleOf(plan.fetches, (x) => x.online.size);
      if (sends.length > 0) {
        const end = await this.send(caller, state, sends);
        if (end) return end;
      } else if (fetches.length > 0) {
        const end = await this.fetch(caller, state, fetches);
        if (end) return end;
      } else if (plan.sends.length + plan.fetches.length > 0) {
        return { kind: 'enough', whose: 'device' };
      } else if (this.later.size > 0) {
        return { kind: 'again' };
      } else {
        // What has changed here since it was read is above `changes`.
        await this.write([settledStatement(this.listRev, changes)]);
        return { kind: 'done' };
      }
    }
  }

  /** Under the library lock, and only while all is as when the round began. */
  private locked<T>(
    mode: 'shared' | 'exclusive',
    work: (now: { state: CoversState; device: string }) => Promise<T>,
  ): Promise<T> {
    const { accountId, signal } = this.options;
    return withLibraryLock(
      async () => {
        const sync = await readSyncState(this.lib.db);
        const state = await readCoversState(this.lib.db);
        if (
          signal.aborted ||
          !sync ||
          !state?.isOn ||
          sync.state !== 'ok' ||
          sync.device === null ||
          sync.account !== accountId ||
          state.account !== accountId ||
          state.link !== sync.link ||
          state.rev !== (this.rev ??= state.rev)
        )
          throw new Outdated();
        return work({ state, device: sync.device });
      },
      { mode },
    );
  }
  /** Of the switch and the epoch, as it was at the beginning. */
  private rev: number | undefined;

  private write = (statements: SqlStatement[]) =>
    this.locked('exclusive', () => this.lib.db.batch(statements));

  private planOf(all: readonly CoverHere[]): Plan {
    const plan: Plan = { looks: [], records: [], sends: [], fetches: [] };
    let room = this.room;
    for (const here of all) {
      if (this.later.has(here.uuid)) continue;
      const online = this.online.get(here.uuid);
      const decision = decide(here, online);
      // Whatever follows, it is known now what arrived.
      if (online && here.sent && hasArrived(here, online) && decision.do !== 'agree')
        plan.records.push(agreedStatement(here.id, here.sent.token, online.rev));
      const leave = (why: NonNullable<CoverHere['note']>['kind']) => {
        const rev = online?.rev ?? 0;
        if (here.note?.kind !== why || here.note.rev !== rev)
          plan.records.push(noteStatement(here.id, why, here.token, rev));
      };
      switch (decision.do) {
        case 'look':
          plan.looks.push(here);
          break;
        case 'agree':
          plan.records.push(agreedStatement(here.id, here.token!, decision.rev));
          break;
        case 'fetch':
          plan.fetches.push({ here, online: decision.online });
          break;
        case 'leave':
          leave(decision.why);
          break;
        case 'send': {
          const { digest, size } = here.own!;
          const next = roomWith(room, size, decision.replaces > 0 ? online : undefined);
          if (!next || this.full.has(here.uuid)) {
            leave('full');
            break;
          }
          room = next;
          const { replaces } = decision;
          plan.sends.push({ here, token: here.token!, size, digest, replaces });
        }
      }
    }
    return plan;
  }

  /** The first that go into one bundle, and into what may still move today. */
  private bundleOf<T>(all: readonly T[], sizeOf: (one: T) => number): T[] {
    const most = Math.min(MAX_BUNDLE_PICTURE_BYTES, this.options.bytesLeft?.() ?? Infinity);
    const bundle: T[] = [];
    let bytes = 0;
    for (const one of all) {
      if (bundle.length === MAX_BUNDLE_COVERS) break;
      if (bytes + sizeOf(one) > most) continue;
      bytes += sizeOf(one);
      bundle.push(one);
    }
    return bundle;
  }
  private mayMove = (bytes: number) => this.options.takeBytes?.(bytes) ?? true;

  private readPicture = (token: string) =>
    withLibraryLock(
      async () => {
        const { generation, file } = fileOf(token);
        return this.lib.covers.readFile(generation, file);
      },
      { mode: 'shared' },
    );

  /** Reads and measures pictures of here, one after the other. */
  private async look(all: readonly CoverHere[]) {
    const statements: SqlStatement[] = [];
    for (const { id, uuid, token } of all) {
      if (this.options.signal.aborted) throw new Outdated();
      const bytes = (await this.readPicture(token!)) as Uint8Array<ArrayBuffer> | null;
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
      statements.push(ownStatement(id, token!, own));
    }
    if (statements.length > 0) await this.write(statements);
  }

  private async send(caller: Caller, state: CoversState, sends: Plan['sends']) {
    const covers: Cover[] = [];
    for (const { here, token, digest, size, replaces } of sends) {
      const bytes = (await this.readPicture(token)) as Uint8Array<ArrayBuffer> | null;
      if (bytes?.length === size && (await digestOf(bytes)) === digest)
        covers.push({ uuid: here.uuid, rev: replaces, digest, size, bytes });
      else this.later.add(here.uuid);
    }
    if (covers.length === 0) return null;
    if (!this.mayMove(covers.reduce((sum, { size }) => sum + size, 0)))
      return { kind: 'enough', whose: 'device' } as const;
    const sent = new Map(sends.map((one) => [one.here.uuid, one]));
    // Before it leaves: should the answer get lost, what is online then says that it arrived.
    await this.write(
      covers.map(({ uuid, digest }) => {
        const { here, token } = sent.get(uuid)!;
        return sentStatement(here.id, { token, digest });
      }),
    );
    const answer = await putCovers(caller, state.epoch, this.listRev, writeBundle(covers));
    if (answer.kind !== 'ok') return this.refused(state, answer);
    this.listRev = answer.coversRev;
    this.room = answer.room;
    let isEnough = false;
    const records: SqlStatement[] = [];
    for (const { uuid, result, online } of answer.covers) {
      const one = sent.get(uuid);
      if (!one) continue;
      if (online) this.online.set(uuid, online);
      else this.online.delete(uuid);
      // What was sent, not what lies here by now.
      if (result === 'taken' && online)
        records.push(agreedStatement(one.here.id, one.token, online.rev));
      else {
        records.push(sentStatement(one.here.id, null));
        if (result === 'limit') isEnough = true;
        if (result === 'full') this.full.add(uuid);
      }
    }
    await this.write(records);
    return isEnough ? ({ kind: 'enough', whose: 'server' } as const) : null;
  }

  private async fetch(caller: Caller, state: CoversState, fetches: Plan['fetches']) {
    if (!this.mayMove(fetches.reduce((sum, { online }) => sum + online.size, 0)))
      return { kind: 'enough', whose: 'device' } as const;
    const asked = new Map(fetches.map((one) => [one.here.uuid, one]));
    const answer = await fetchCovers(caller, state.epoch, [...asked.keys()]);
    if (answer.kind !== 'ok') return this.refused(state, answer);
    const came: { cover: Cover; blurHash: string | null }[] = [];
    for (const cover of answer.covers) {
      const { online } = asked.get(cover.uuid)!;
      // Another device has sent another one since the list.
      if (online.rev !== cover.rev || online.digest !== cover.digest) continue;
      came.push({ cover, blurHash: (await this.options.check(cover.bytes))?.blurHash ?? null });
    }
    const written = await this.install(came);
    // Each is tried once in a round.
    for (const uuid of asked.keys()) if (!written.has(uuid)) this.later.add(uuid);
    return null;
  }

  /** Writes them under the books that still want them. Not under an open form (open-editors.ts). */
  private async install(came: readonly { cover: Cover; blurHash: string | null }[]) {
    for (;;) {
      await editorsClosed(this.options.signal);
      const written = await this.options.holding(() =>
        this.locked('exclusive', ({ state }) =>
          isEditing() ? Promise.resolve(null) : this.installNow(state, came),
        ),
      );
      if (!written) continue;
      if (written.ids.length > 0) this.lib.events.emit({ kind: 'books', ids: written.ids });
      return written.uuids;
    }
  }

  private async installNow(
    { changes }: CoversState,
    came: readonly { cover: Cover; blurHash: string | null }[],
  ) {
    const { db, covers } = this.lib;
    const byUuid = new Map((await readCoversHere(db)).map((here) => [here.uuid, here]));
    const generation = await generationOf(db);
    const statements: SqlStatement[] = [];
    const ids: number[] = [];
    const uuids = new Set<string>();
    try {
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
      if (statements.length === 0) return { ids, uuids };
      if (ids.length > 0) statements.push(keepFromUndo(ids));
      statements.push(changesStatement(changes));
      await db.batch(statements);
    } catch (error) {
      // First: with the files deleted, a full disk would no longer look full.
      const { code } = await notRestored(error);
      await collectCoverGarbageQuietly(this.lib);
      if (code === 'storage-full') throw new NoSpace();
      throw error;
    }
    await collectCoverGarbageQuietly(this.lib);
    return { ids, uuids };
  }

  private async refused(state: CoversState, refusal: CoversRefusal): Promise<RoundEnd> {
    switch (refusal.kind) {
      case 'old-epoch':
        await this.write(switchOffStatements(state));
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

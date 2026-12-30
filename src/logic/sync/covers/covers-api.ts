// What the covers ask the site's own server (server/covers-api.ts). As for the books (../sync-api.ts),
// whatever is not an answer it knows is "unavailable": then nothing is known.
import {
  isUuid,
  MAX_BUNDLE_BYTES,
  readCheckedBundle,
  type Cover,
} from '../../../../server/cover-bundle';
import type {
  CoverOutcome,
  CoverRow,
  CoversHead,
  CoversRoom,
} from '../../../../server/sync-protocol';
import { readLimited } from '../../../resources/read-limited';
import { isRecord } from '../../persist';
import { ask, isCount, jsonOf, refusal, type Caller, type Refusal } from '../sync-api';

export type CoversRefusal =
  | Refusal
  /** Somebody has deleted the covers online since. */
  | { kind: 'old-epoch'; epoch: number }
  /** Something was sent since the list was read. */
  | { kind: 'old-list' }
  /** Enough for today (UTC). */
  | { kind: 'limit'; what: 'lists' | 'requests' | 'clears' }
  /** This account may keep none. */
  | { kind: 'not-possible' }
  /** The books' exchange gives this device a new name. */
  | { kind: 'unknown-device' };

export interface CoverList extends CoversHead {
  room: CoversRoom;
  covers: ReadonlyMap<string, Omit<CoverRow, 'uuid'>>;
}

const UNAVAILABLE = { kind: 'unavailable' } as const;
/** 2,000 of them take some 300 KB. */
const MAX_LIST_BYTES = 2_000_000;

/** Hears of all that comes, piece by piece: also of an answer that is cut off or of no use. */
export type OnRead = (bytes: number) => void;

function coversRefusal(status: number, body: Record<string, unknown>): CoversRefusal {
  const { error, what, epoch } = body;
  if (status === 409 && error === 'old-epoch' && isCount(epoch)) return { kind: error, epoch };
  if (status === 409 && (error === 'old-list' || error === 'unknown-device'))
    return { kind: error };
  if (status === 403 && error === 'no-covers') return { kind: 'not-possible' };
  if (
    status === 429 &&
    error === 'covers-limit' &&
    (what === 'lists' || what === 'requests' || what === 'clears')
  )
    return { kind: 'limit', what };
  return refusal(status, body);
}

const epochHeader = (epoch: number) => ({ 'X-Bookshelf-Covers-Epoch': String(epoch) });

const rowOf = (value: unknown): Omit<CoverRow, 'uuid'> | null =>
  isRecord(value) && isCount(value.rev) && isCount(value.size) && typeof value.digest === 'string'
    ? { rev: value.rev, digest: value.digest, size: value.size }
    : null;

/** What a list and the answer to a bundle have in common; null: not from this account and epoch. */
function commonOf(body: Record<string, unknown>, { accountId }: Caller, asked: number) {
  const { room, epoch, coversRev, covers } = body;
  return body.accountId === accountId &&
    epoch === asked &&
    isCount(coversRev) &&
    isRecord(room) &&
    isCount(room.bytes) &&
    isCount(room.count) &&
    Array.isArray(covers)
    ? {
        epoch: asked,
        coversRev,
        room: { bytes: room.bytes, count: room.count },
        items: covers as unknown[],
      }
    : null;
}

export async function listCovers(
  caller: Caller,
  epoch: number,
  onRead?: OnRead,
): Promise<({ kind: 'ok' } & CoverList) | CoversRefusal> {
  const response = await ask(caller, 'GET', 'covers', { headers: epochHeader(epoch) });
  if (!response) return UNAVAILABLE;
  if (response.status !== 200) return coversRefusal(response.status, await jsonOf(response));
  let body: unknown;
  try {
    const bytes = await readLimited(response, MAX_LIST_BYTES, undefined, onRead);
    body = bytes && JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return UNAVAILABLE;
  }
  if (!isRecord(body)) return UNAVAILABLE;
  const common = commonOf(body, caller, epoch);
  if (!common) return UNAVAILABLE;
  const covers = new Map<string, Omit<CoverRow, 'uuid'>>();
  for (const item of common.items) {
    const row = rowOf(item);
    const uuid = isRecord(item) ? item.uuid : null;
    if (!row || !isUuid(uuid) || covers.has(uuid)) return UNAVAILABLE;
    covers.set(uuid, row);
  }
  const { coversRev, room } = common;
  return { kind: 'ok', epoch, coversRev, room, covers };
}

/** Some or all of them, each with the picture that its digest names. */
export async function fetchCovers(
  caller: Caller,
  epoch: number,
  uuids: readonly string[],
  onRead?: OnRead,
): Promise<{ kind: 'ok'; covers: Cover[] } | CoversRefusal> {
  const response = await ask(caller, 'POST', 'covers/fetch', {
    headers: { ...epochHeader(epoch), 'Content-Type': 'application/json' },
    body: JSON.stringify({ uuids }),
  });
  if (!response) return UNAVAILABLE;
  if (response.status !== 200) return coversRefusal(response.status, await jsonOf(response));
  if (
    response.headers.get('X-Bookshelf-Account') !== caller.accountId ||
    response.headers.get('X-Bookshelf-Covers-Epoch') !== String(epoch)
  )
    return UNAVAILABLE;
  try {
    const bytes = await readLimited(response, MAX_BUNDLE_BYTES, undefined, onRead);
    const covers = bytes && (await readCheckedBundle(bytes as Uint8Array<ArrayBuffer>));
    const asked = new Set(uuids);
    return covers?.every(({ uuid }) => asked.has(uuid)) ? { kind: 'ok', covers } : UNAVAILABLE;
  } catch {
    return UNAVAILABLE;
  }
}

/** `unavailable`: they may have been taken; the next list tells. */
export async function putCovers(
  caller: Caller,
  epoch: number,
  coversRev: number,
  bundle: Uint8Array<ArrayBuffer>,
): Promise<
  { kind: 'ok'; coversRev: number; room: CoversRoom; covers: CoverOutcome[] } | CoversRefusal
> {
  const response = await ask(caller, 'PUT', 'covers', {
    headers: {
      ...epochHeader(epoch),
      'Content-Type': 'application/octet-stream',
      'X-Bookshelf-Covers-Rev': String(coversRev),
    },
    body: bundle,
  });
  if (!response) return UNAVAILABLE;
  const body = await jsonOf(response);
  if (response.status !== 200) return coversRefusal(response.status, body);
  const common = commonOf(body, caller, epoch);
  if (!common) return UNAVAILABLE;
  const covers: CoverOutcome[] = [];
  for (const item of common.items) {
    if (!isRecord(item) || !isUuid(item.uuid)) return UNAVAILABLE;
    const { uuid, result } = item;
    const online = item.online === null ? null : rowOf(item.online);
    if (item.online !== null && !online) return UNAVAILABLE;
    if (result !== 'taken' && result !== 'moved' && result !== 'full' && result !== 'limit')
      return UNAVAILABLE;
    covers.push({ uuid, result, online });
  }
  return { kind: 'ok', coversRev: common.coversRev, room: common.room, covers };
}

/** `id`: of this one press of the button; asked again with it, nothing more is deleted. */
export async function clearCovers(
  caller: Caller,
  epoch: number,
  id: string,
): Promise<{ kind: 'ok'; epoch: number } | CoversRefusal> {
  const response = await ask(caller, 'POST', 'covers/clear', {
    headers: { ...epochHeader(epoch), 'X-Bookshelf-Op': id },
  });
  if (!response) return UNAVAILABLE;
  const body = await jsonOf(response);
  if (response.status !== 200) return coversRefusal(response.status, body);
  return body.accountId === caller.accountId && isCount(body.epoch)
    ? { kind: 'ok', epoch: body.epoch }
    : UNAVAILABLE;
}

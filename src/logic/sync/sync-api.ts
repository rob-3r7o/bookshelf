// What syncing asks the site's own server (server/sync-api.ts). As for the account
// (logic/account/account-api.ts), whatever is not an answer it knows is "unavailable": then nothing
// is known, least of all whether a save was taken.
import { readLimited } from '../../resources/read-limited';
import { MAX_COPY_BYTES } from './online-copy';

/** A copy can be 5 MB, and a phone's connection slow. */
export const SYNC_TIMEOUT_MS = 120_000;
const SHORT_TIMEOUT_MS = 20_000;

export interface Head {
  /** 0: there is no copy yet. */
  number: number;
  generation: number;
  schema: number;
}

/** What the server says of the covers with it. */
export interface HeadCovers {
  /** Whether this account may keep covers online. */
  possible: boolean;
  epoch: number;
  coversRev: number;
}

export interface CopyInfo extends Head {
  /** When it was saved (ms). */
  at: number;
  size: number;
}

/** A save, exactly as it is sent again until its answer is known. */
export interface PendingSave extends Head {
  op: string;
  seq: number;
  kind: 'save' | 'replace';
  bytes: Uint8Array<ArrayBuffer>;
}

/** What any request can be answered. */
export type Refusal =
  | { kind: 'signed-out' }
  | { kind: 'another-account' }
  | { kind: 'too-many' }
  | { kind: 'unavailable' };

/** The account the app believes it is signed in to; and, once it has joined, the device's name. */
export interface Caller {
  accountId: string;
  device?: string;
  signal?: AbortSignal;
  /**
   * Nobody pressed anything: the server keeps some of a day's saves for who does. Called before each
   * request; false: this device has asked enough today.
   */
  auto?: () => boolean;
}

/** Null: no answer. Also for the covers (covers/covers-api.ts). */
export async function ask(
  { accountId, device, signal, auto }: Caller,
  method: 'GET' | 'POST' | 'PUT',
  path: string,
  sent?: { headers?: Record<string, string>; body?: BodyInit },
): Promise<Response | null> {
  if (auto && !auto()) return Response.json({ error: 'too-many' }, { status: 429 });
  // `copies`, the list, is short.
  const isLong = path.startsWith('copy') || path.startsWith('covers');
  const timeout = AbortSignal.timeout(isLong ? SYNC_TIMEOUT_MS : SHORT_TIMEOUT_MS);
  try {
    return await fetch(`/api/sync/${path}`, {
      method,
      cache: 'no-store',
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      headers: {
        'X-Bookshelf-Account': accountId,
        ...(device !== undefined && { 'X-Bookshelf-Device': device }),
        ...sent?.headers,
      },
      ...(sent?.body !== undefined && { body: sent.body }),
    });
  } catch {
    return null;
  }
}

export async function jsonOf(response: Response): Promise<Record<string, unknown>> {
  return parsedJson(await response.text().catch(() => ''));
}
export function parsedJson(text: string): Record<string, unknown> {
  try {
    const body: unknown = JSON.parse(text);
    return typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export const isCount = (value: unknown): value is number =>
  Number.isSafeInteger(value) && (value as number) >= 0;

function headOf({ number, generation, schema }: Record<string, unknown>): Head | null {
  return isCount(number) && isCount(generation) && isCount(schema)
    ? { number, generation, schema }
    : null;
}

const UNAVAILABLE = { kind: 'unavailable' } as const;

/** By status and by name: an error page of the host is none of these. */
export function refusal(status: number, { error }: Record<string, unknown>): Refusal {
  if (status === 401 && error === 'signed-out') return { kind: 'signed-out' };
  if (status === 409 && error === 'another-account') return { kind: 'another-account' };
  if (status === 429 && error === 'too-many') return { kind: 'too-many' };
  return UNAVAILABLE;
}

/** The server names the device; each call makes another one. */
export async function join(
  caller: Caller,
): Promise<({ kind: 'ok'; device: string } & Head) | Refusal> {
  const response = await ask(caller, 'POST', 'join');
  if (!response) return UNAVAILABLE;
  const body = await jsonOf(response);
  const head = headOf(body);
  return response.status === 200 && head && typeof body.device === 'string' && body.device !== ''
    ? { kind: 'ok', device: body.device, ...head }
    : refusal(response.status, body);
}

/** Null: a server from before the covers, which says nothing of them. */
const coversOf = ({ covers, epoch, coversRev }: Record<string, unknown>): HeadCovers | null =>
  typeof covers === 'boolean' && isCount(epoch) && isCount(coversRev)
    ? { possible: covers, epoch, coversRev }
    : null;

/** `known`: whether the server still remembers this device's last save; if not, join again. */
export async function readHead(
  caller: Caller,
): Promise<({ kind: 'ok'; known: boolean; covers: HeadCovers | null } & Head) | Refusal> {
  const response = await ask(caller, 'GET', 'head');
  if (!response) return UNAVAILABLE;
  const body = await jsonOf(response);
  const head = headOf(body);
  return response.status === 200 && head && typeof body.known === 'boolean'
    ? { kind: 'ok', known: body.known, covers: coversOf(body), ...head }
    : refusal(response.status, body);
}

export async function listCopies(
  caller: Caller,
): Promise<{ kind: 'ok'; copies: CopyInfo[] } | Refusal> {
  const response = await ask(caller, 'GET', 'copies');
  if (!response) return UNAVAILABLE;
  const body = await jsonOf(response);
  if (response.status !== 200 || !Array.isArray(body.copies)) return refusal(response.status, body);
  const copies: CopyInfo[] = [];
  for (const item of body.copies as unknown[]) {
    const entry = (item ?? {}) as Record<string, unknown>;
    const head = headOf(entry);
    if (!head || !isCount(entry.at) || !isCount(entry.size)) return UNAVAILABLE;
    copies.push({ ...head, at: entry.at, size: entry.size });
  }
  return { kind: 'ok', copies };
}

/** Exactly the copy with this number. `pruned`: it is gone, so there is a newer one. */
export async function fetchCopy(
  caller: Caller,
  number: number,
): Promise<({ kind: 'ok'; bytes: Uint8Array<ArrayBuffer> } & Head) | { kind: 'pruned' } | Refusal> {
  const response = await ask(caller, 'GET', `copy?number=${number}`);
  if (!response) return UNAVAILABLE;
  if (response.status !== 200) {
    const body = await jsonOf(response);
    if (response.status === 410 && body.error === 'pruned') return { kind: 'pruned' };
    return refusal(response.status, body);
  }
  const said = (name: string) => {
    const text = response.headers.get(`X-Bookshelf-${name}`);
    return text !== null && /^\d{1,15}$/.test(text) ? Number(text) : null;
  };
  const head = headOf({
    number: said('Number'),
    generation: said('Generation'),
    schema: said('Schema'),
  });
  if (head?.number !== number || response.headers.get('X-Bookshelf-Account') !== caller.accountId)
    return UNAVAILABLE;
  try {
    const bytes = await readLimited(response, MAX_COPY_BYTES);
    return bytes ? { kind: 'ok', bytes: bytes as Uint8Array<ArrayBuffer>, ...head } : UNAVAILABLE;
  } catch {
    return UNAVAILABLE;
  }
}

/**
 * `ok`: taken, now or when it was sent before. `moved` and `older-app`: something else is online,
 * and this save never will be. `unavailable`: it may have been taken; send exactly it again.
 */
export async function sendCopy(
  caller: Caller,
  { op, seq, kind, number, generation, schema, bytes }: PendingSave,
): Promise<
  | ({ kind: 'ok' } & Head)
  | ({ kind: 'moved' | 'older-app' } & Head)
  | { kind: 'unknown-device' }
  | { kind: 'too-big' }
  | Refusal
> {
  const response = await ask(caller, 'PUT', 'copy', {
    headers: {
      'Content-Type': 'application/octet-stream',
      'X-Bookshelf-Seq': String(seq),
      'X-Bookshelf-Op': op,
      'X-Bookshelf-Kind': kind,
      'X-Bookshelf-Number': String(number),
      'X-Bookshelf-Generation': String(generation),
      'X-Bookshelf-Schema': String(schema),
      ...(caller.auto && { 'X-Bookshelf-Auto': '1' }),
    },
    body: bytes,
  });
  if (!response) return UNAVAILABLE;
  const body = await jsonOf(response);
  const { status } = response;
  const head = headOf(body);
  if (status === 200 && head) return { kind: 'ok', ...head };
  if (status === 409 && head && (body.error === 'moved' || body.error === 'older-app'))
    return { kind: body.error, ...head };
  if (status === 409 && body.error === 'unknown-device') return { kind: 'unknown-device' };
  if (status === 413 && body.error === 'too-big') return { kind: 'too-big' };
  return refusal(status, body);
}

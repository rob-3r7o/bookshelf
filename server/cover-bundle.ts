// Several covers in one request or answer. The device and the server write and read them with this
// very module: four bytes with the length of the head, the head (JSON), then the pictures one after
// the other, as they are. Every length has to come out exactly, or nothing of it is believed.
import {
  MAX_BUNDLE_COVERS,
  MAX_BUNDLE_HEAD_BYTES,
  MAX_BUNDLE_PICTURE_BYTES,
  MAX_COVER_BYTES,
  type CoverRow,
} from './sync-protocol.ts';

/** `rev`: in what a device sends that of the row it replaces (0: there is none), else its own. */
export interface Cover extends CoverRow {
  bytes: Uint8Array<ArrayBuffer>;
}

export const MAX_BUNDLE_BYTES = 4 + MAX_BUNDLE_HEAD_BYTES + MAX_BUNDLE_PICTURE_BYTES;

const DIGEST = /^[\w-]{43}$/;
/** As the devices write it: lower case. */
export const isUuid = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value);

export async function digestOf(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return btoa(String.fromCharCode(...digest))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

const rowOf = (value: unknown): CoverRow | null => {
  if (!Array.isArray(value) || value.length !== 4) return null;
  const [uuid, rev, digest, size] = value as unknown[];
  return isUuid(uuid) &&
    Number.isSafeInteger(rev) &&
    (rev as number) >= 0 &&
    typeof digest === 'string' &&
    DIGEST.test(digest) &&
    Number.isSafeInteger(size) &&
    (size as number) > 0 &&
    (size as number) <= MAX_COVER_BYTES
    ? { uuid, rev: rev as number, digest, size: size as number }
    : null;
};

/** The limits hold for writing too: what nobody would read is never sent. */
const isAllowed = (rows: CoverRow[]) =>
  rows.length <= MAX_BUNDLE_COVERS &&
  new Set(rows.map(({ uuid }) => uuid)).size === rows.length &&
  rows.reduce((sum, { size }) => sum + size, 0) <= MAX_BUNDLE_PICTURE_BYTES;

export function writeBundle(covers: Cover[]): Uint8Array<ArrayBuffer> {
  const rows = covers.map(({ uuid, rev, digest, bytes }) => [uuid, rev, digest, bytes.byteLength]);
  const head = new TextEncoder().encode(JSON.stringify({ format: 1, covers: rows }));
  const read = rows.map(rowOf);
  if (
    head.byteLength > MAX_BUNDLE_HEAD_BYTES ||
    !read.every((row) => row !== null) ||
    !isAllowed(read)
  )
    throw new Error('These covers do not make a bundle');
  const size = covers.reduce((sum, { bytes }) => sum + bytes.byteLength, 4 + head.byteLength);
  const all = new Uint8Array(size);
  new DataView(all.buffer).setUint32(0, head.byteLength);
  all.set(head, 4);
  let at = 4 + head.byteLength;
  for (const { bytes } of covers) {
    all.set(bytes, at);
    at += bytes.byteLength;
  }
  return all;
}

/** Null: damaged, or not a bundle. The pictures are views of `all`; their digests are not looked at. */
export function readBundle(all: Uint8Array<ArrayBuffer>): Cover[] | null {
  if (all.byteLength < 4 || all.byteLength > MAX_BUNDLE_BYTES) return null;
  const length = new DataView(all.buffer, all.byteOffset).getUint32(0);
  if (length > MAX_BUNDLE_HEAD_BYTES || 4 + length > all.byteLength) return null;
  let head: { format?: unknown; covers?: unknown } | null;
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(all.subarray(4, 4 + length));
    head = JSON.parse(text) as typeof head;
  } catch {
    return null;
  }
  if (head?.format !== 1 || !Array.isArray(head.covers)) return null;
  const rows = head.covers.map(rowOf);
  if (!rows.every((row) => row !== null) || !isAllowed(rows)) return null;
  let at = 4 + length;
  const covers = rows.map((row) => ({ ...row, bytes: all.subarray(at, (at += row.size)) }));
  return at === all.byteLength ? covers : null;
}

/** As `readBundle`, and each picture is the one its digest names. */
export async function readCheckedBundle(all: Uint8Array<ArrayBuffer>): Promise<Cover[] | null> {
  const covers = readBundle(all);
  for (const { bytes, digest } of covers ?? []) if ((await digestOf(bytes)) !== digest) return null;
  return covers;
}

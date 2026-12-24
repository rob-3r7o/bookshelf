// A fingerprint of what a book says, to tell later whether it was changed (last-import.ts). It is
// an SQL function (sql-db.ts), so an import can store the fingerprints in its own transaction, and
// they are made from what the database returns: SQLite converts some values. No Dart counterpart.

export const BOOK_FINGERPRINT = 'book_fingerprint';

/**
 * No change of the book: what it is known by (compared on its own), the trash, and the cover with
 * its blurhash, which the app downloads by itself. Every other column counts. A cover that the user
 * gave it counts through `date_modified`: the edit form sets that, a download does not.
 */
const NOT_COUNTED = ['id', 'uuid', 'deleted', 'has_cover', 'blur_hash'];

/** `columns`: those the table has now, so that one added by a later version counts too. */
export function fingerprintSql(columns: readonly string[]): string {
  const counted = columns.filter((column) => !NOT_COUNTED.includes(column));
  return `${BOOK_FINGERPRINT}(json_object(${counted.map((c) => `'${c}', ${c}`).join(', ')}))`;
}

/** `json`: the columns of one row. */
export function bookFingerprint(json: string): string {
  const row = JSON.parse(json) as Record<string, string | number | null>;
  // Any save, for example as a favourite, sorts the readings and drops the number of no series.
  if (typeof row.readings === 'string') row.readings = row.readings.split(';').sort().join(';');
  if (!row.bs_series) row.bs_series_number = null;
  const said = Object.entries(row)
    .filter(([, value]) => value !== null && value !== '') // a column added since is empty
    .sort(([a], [b]) => (a < b ? -1 : 1));
  return hash(JSON.stringify(said));
}

/** 64 bits: both halves of cyrb53 (bryc, public domain). Web Crypto has only asynchronous ones. */
function hash(text: string): string {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return `${(a >>> 0).toString(36)}-${(b >>> 0).toString(36)}`;
}

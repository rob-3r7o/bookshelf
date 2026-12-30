// What the limits come to when every account uses up all of them, beside Cloudflare's free plan
// (https://developers.cloudflare.com/durable-objects/platform/pricing/). Not in these sums: deleted
// covers, each of which is a written row as well. Nobody is kept from deleting, and all forty accounts
// with 2,000 covers each on one day would be 80,000 more.
import { expect, test } from 'vitest';
import { MAX_ACCOUNTS } from '../../server/protocol';
import {
  MAX_BUNDLE_COVERS,
  MAX_COPY_BYTES,
  MAX_COVER_ACCOUNTS,
  MAX_COVER_CLEARS_PER_DAY,
  MAX_COVER_LISTS_PER_DAY,
  MAX_COVER_REQUESTS_PER_DAY,
  MAX_COVERS,
  MAX_COVERS_BYTES,
  MAX_COVERS_SENT_PER_DAY,
  MAX_LIBRARY_BYTES,
  MAX_SAVES_PER_DAY,
} from '../../server/sync-protocol';
import { ASKS_A_DAY } from '../../src/logic/sync/auto-sync';

const FREE = { requests: 100_000, written: 100_000, read: 5_000_000, bytes: 5_000_000_000 };
/** As measured in Cloudflare's runtime. */
const ROWS_OF_A_SAVE = 6;
const DEVICES = 4;
const COVER_REQUESTS =
  MAX_COVER_LISTS_PER_DAY + MAX_COVER_REQUESTS_PER_DAY + MAX_COVER_CLEARS_PER_DAY;

test('room: all books and all covers', () => {
  const books = MAX_ACCOUNTS * MAX_LIBRARY_BYTES;
  expect(books + MAX_COVER_ACCOUNTS * MAX_COVERS_BYTES).toBe(4_800_000_000);
  expect(books + MAX_COVER_ACCOUNTS * MAX_COVERS_BYTES).toBeLessThan(FREE.bytes);
  // The newest copy always fits, and the one before it.
  expect(2 * MAX_COPY_BYTES).toBeLessThan(MAX_LIBRARY_BYTES);
});

test('requests to objects: each is one to the Directory and one to the library', () => {
  const books = MAX_ACCOUNTS * DEVICES * ASKS_A_DAY * 2;
  const covers = MAX_COVER_ACCOUNTS * COVER_REQUESTS * 2;
  expect([books, covers]).toEqual([64_000, 14_000]);
  // What is left is for whoever presses "Sync now".
  expect(books + covers).toBeLessThan(0.8 * FREE.requests);
});

test('written rows: each cover one, and each request one for the counters', () => {
  const books = MAX_ACCOUNTS * MAX_SAVES_PER_DAY * ROWS_OF_A_SAVE;
  const covers = MAX_COVER_ACCOUNTS * (MAX_COVERS_SENT_PER_DAY + COVER_REQUESTS);
  expect([books, covers]).toEqual([60_000, 39_000]);
  expect(books + covers).toBeLessThan(FREE.written);
});

test('read rows: the lists, and two for each cover that is fetched or sent', () => {
  const lists = MAX_COVER_LISTS_PER_DAY * MAX_COVERS;
  const covers = MAX_COVER_REQUESTS_PER_DAY * MAX_BUNDLE_COVERS * 2;
  expect(MAX_COVER_ACCOUNTS * lists).toBe(1_600_000);
  expect(MAX_COVER_ACCOUNTS * (lists + covers)).toBeLessThan(FREE.read / 2);
});

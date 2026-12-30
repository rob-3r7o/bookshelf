// What the limits come to when every account uses up all of them on the same day, beside Cloudflare's
// free plan (https://developers.cloudflare.com/durable-objects/platform/pricing/). Beyond it no object
// starts any more, so nobody could sign in or sync books either: a tenth has to be left.
// What each thing costs was measured in Cloudflare's runtime on this computer only. Without a limit,
// and not in these sums: sign-ins that strangers begin and never finish (ten rows each).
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
  MAX_JOINS_PER_DAY,
  MAX_LIBRARY_BYTES,
  MAX_SAVES_PER_DAY,
} from '../../server/sync-protocol';
import { ASKS_A_DAY } from '../../src/logic/sync/auto-sync';

const FREE = { requests: 100_000, written: 100_000, read: 5_000_000, bytes: 5_000_000_000 };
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
  expect([books, covers]).toEqual([64_000, 15_600]);
  // What is left is for whoever presses "Sync now".
  expect(books + covers).toBeLessThan(0.8 * FREE.requests);
});

test('written rows: everything, of books, devices, accounts and covers', () => {
  /** Of one account. The first save and the first join of a day also begin its counters. */
  const saves = MAX_SAVES_PER_DAY * 4 + 2;
  const joins = MAX_JOINS_PER_DAY * 4 + 1;
  // Once a day (`head`, sync-worker/library-core.ts).
  const seen = DEVICES;
  // Each device once, with a typed code: 17, what is swept away afterwards 3, the alarm for it 4.
  const signIns = DEVICES * 24;
  const books = MAX_ACCOUNTS * (saves + joins + seen + signIns);
  // Each session once in seven days.
  const sessions = Math.ceil((MAX_ACCOUNTS * DEVICES * 2) / 7);
  // Ten accounts are deleted, and their people come back: 56 and 18, with the alarm.
  const deleted = 10 * (56 + 18);
  const covers =
    MAX_COVER_ACCOUNTS *
    (MAX_COVERS_SENT_PER_DAY +
      MAX_COVER_LISTS_PER_DAY +
      MAX_COVER_REQUESTS_PER_DAY +
      MAX_COVER_CLEARS_PER_DAY * 3 +
      // That bundles were refused.
      1);
  expect([books, sessions, deleted, covers]).toEqual([60_600, 229, 740, 28_240]);
  expect(books + sessions + deleted + covers).toBeLessThanOrEqual(FREE.written - 10_000);
});

test('read rows: above all the lists', () => {
  // A save reads ten, a request about its session three; a join looks at all devices.
  const books = MAX_ACCOUNTS * (DEVICES * ASKS_A_DAY * 13 + MAX_JOINS_PER_DAY * 124);
  const lists = MAX_COVER_LISTS_PER_DAY * (MAX_COVERS + 5);
  // Two for each cover that is fetched, one for each that is sent.
  const others = MAX_COVER_REQUESTS_PER_DAY * (MAX_BUNDLE_COVERS * 2 + 5);
  expect(books + MAX_COVER_ACCOUNTS * (lists + others)).toBeLessThan(0.9 * FREE.read);
});

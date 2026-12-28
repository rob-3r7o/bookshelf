import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { asked, inTempStore } from '../../src/resources/temp-store';
import {
  deleteOldPictures,
  deletePicture,
  readPicture,
  SHARED_LIFETIME_MS,
} from '../../src/resources/shared-pictures';
import { MemoryIndexedDB } from '../helpers/memory-idb';

const NOW = 1_800_000_000_000;
let idb: MemoryIndexedDB;
beforeEach(() => {
  idb = new MemoryIndexedDB();
  vi.stubGlobal('indexedDB', idb);
});
afterEach(async () => {
  // Another version closes the connection that the module keeps.
  const opening = indexedDB.open('bookshelf-temp', 99);
  await new Promise((resolve) => (opening.onsuccess = resolve));
  vi.unstubAllGlobals();
});

const put = (token: string, receivedAt: number) =>
  inTempStore('shared', 'readwrite', (store) =>
    asked(store.put({ token, receivedAt, blob: new Blob([token]) })),
  );
const tokens = () =>
  (idb.records('bookshelf-temp', 'shared') as { token: string }[]).map(({ token }) => token);

it('a picture is read by its token only, as often as it is asked for', async () => {
  await put('a', NOW);
  await put('b', NOW);
  expect(await (await readPicture('a', NOW))?.text()).toBe('a');
  expect(await (await readPicture('a', NOW))?.text()).toBe('a');
  expect(await readPicture('c', NOW)).toBeNull();
  expect(await readPicture('', NOW)).toBeNull();
  deletePicture('a');
  await vi.waitFor(() => expect(tokens()).toEqual(['b']));
  expect(await readPicture('a', NOW)).toBeNull();
});

it('after an hour it is gone, at the next start or the next reading', async () => {
  const times = {
    young: NOW - SHARED_LIFETIME_MS + 1,
    old: NOW - SHARED_LIFETIME_MS,
    // The clock was put right meanwhile.
    future: NOW + SHARED_LIFETIME_MS,
    broken: NaN,
  };
  for (const [token, time] of Object.entries(times)) await put(token, time);
  expect(await readPicture('old', NOW)).toBeNull();
  expect(tokens()).toEqual(['young']);
  await put('old', times.old);
  await deleteOldPictures(NOW);
  expect(tokens()).toEqual(['young']);
});

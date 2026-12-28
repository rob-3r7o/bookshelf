// Where unfinished forms are in the browser's storage, above all what the version of 2026-12-27 wrote:
// one form, under `form` and `cover` (plans/phase-11.md decision 8).
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { browserFormStorage, FormRecord } from '../../src/resources/form-storage';
import { MemoryIndexedDB } from '../helpers/memory-idb';

const COVER = new Uint8Array([1, 2, 3]);
let idb: MemoryIndexedDB;
let storage: typeof browserFormStorage;
beforeEach(async () => {
  vi.resetModules();
  idb = new MemoryIndexedDB();
  vi.stubGlobal('indexedDB', idb);
  ({ browserFormStorage: storage } = await import('../../src/resources/form-storage'));
  await storage.read(); // makes the database
});
afterEach(() => vi.unstubAllGlobals());

const record = (token: string, openedAt = 1000, key: string | null = null) =>
  ({ token, openedAt, cover: { kind: key ? 'set' : 'keep', key } }) as FormRecord;
const forms = () => idb.databases.get('bookshelf-temp')!.stores.get('forms')!.records;
const keys = () => [...forms().keys()].sort();
function writtenBefore() {
  forms().set('form', record('old', 1000, 'k'));
  forms().set('cover', { token: 'old', key: 'k', bytes: COVER });
}

it('a form of the version before is there beside a new one, each with its cover', async () => {
  writtenBefore();
  expect(await storage.write(record('new', 2000, 'n'), new Uint8Array([9]))).toBe(true);
  const found = await storage.read();
  expect(found).toHaveLength(2);
  expect(found).toContainEqual({
    form: record('old', 1000, 'k'),
    cover: { token: 'old', key: 'k', bytes: COVER },
  });
  expect(found).toContainEqual({
    form: record('new', 2000, 'n'),
    cover: { token: 'new', key: 'n', bytes: new Uint8Array([9]) },
  });
});

it('it moves when it is continued, and goes when it ends, and the other one stays', async () => {
  writtenBefore();
  await storage.write(record('new'), null);
  await storage.write(record('old', 3000, 'k2'), COVER);
  expect(keys()).toEqual(['cover:old', 'form:new', 'form:old']);
  await storage.remove((form) => (form as FormRecord).token === 'old');
  expect(keys()).toEqual(['form:new']);

  writtenBefore();
  await storage.remove((form) => (form as FormRecord).token === 'old');
  expect(keys()).toEqual(['form:new']);
  writtenBefore();
  await storage.remove();
  expect(keys()).toEqual([]);
});

it('one that was continued elsewhere is not written over', async () => {
  writtenBefore();
  expect(await storage.write(record('old', 500), null)).toBe(false);
  expect(keys()).toEqual(['cover', 'form']);
});

it('the bytes of a cover are written once', async () => {
  await storage.write(record('a', 1000, 'k'), COVER);
  const first = forms().get('cover:a');
  await storage.write(record('a', 1000, 'k'), COVER);
  expect(forms().get('cover:a')).toBe(first);
  await storage.write(record('a'), null);
  expect(keys()).toEqual(['form:a']);
});

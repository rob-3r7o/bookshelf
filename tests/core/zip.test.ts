// P5A-3a: archive limits, the zip worker's failures, error codes and entry-by-entry parsing.
import { strToU8, zipSync } from 'fflate';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBackup } from '../../src/core/helpers/backup/backup-export';
import {
  parseBackup,
  restoreBackup,
  restoreBackupFile,
  splitBookEntries,
} from '../../src/core/helpers/backup/backup-import';
import type { BackupErrorCode } from '../../src/core/helpers/backup/backup-general';
import { parseGoodreadsCsv } from '../../src/core/helpers/backup/csv-import-goodreads';
import { parseStoryGraphCsv } from '../../src/core/helpers/backup/csv-import-storygraph';
import { unzipArchive, zipArchive } from '../../src/core/helpers/backup/zip';
import { ARCHIVE_LIMITS, unzipWithin, zipEntries } from '../../src/core/helpers/backup/zip-core';
import type { ZipRequest, ZipResponse } from '../../src/core/helpers/backup/zip-messages';
import { runInSlices } from '../../src/core/helpers/in-slices';
import { memoryLibrary } from '../helpers/library';
import { bookEntry, jpeg, makeBackup } from '../helpers/synthetic-backup';

afterEach(() => vi.unstubAllGlobals());

/** Change the expanded size every entry claims in the zip directory. */
function claimSize(zip: Uint8Array, size: number): Uint8Array {
  const out = zip.slice();
  const view = new DataView(out.buffer);
  for (let i = 0; i + 4 <= out.length; i++)
    if (view.getUint32(i, true) === 0x02014b50) view.setUint32(i + 24, size, true);
  return out;
}

describe('archive limits', () => {
  const zip = zipSync({ 'books.backup': strToU8('x'.repeat(100)), '1.jpg': new Uint8Array(500) });
  const limits = { totalBytes: 600, entries: 2, textBytes: 100 };

  it('accepts an archive exactly at every limit', () => {
    expect(Object.keys(unzipWithin(zip, limits))).toEqual(['books.backup', '1.jpg']);
  });
  it.each([
    ['total size', { totalBytes: 599 }],
    ['number of entries', { entries: 1 }],
    ['size of an entry that is not a cover', { textBytes: 99 }],
  ])('refuses one over the %s', (_, over) => {
    expect(() => unzipWithin(zip, { ...limits, ...over })).toThrow(
      expect.objectContaining({ reason: 'too-large' }) as Error,
    );
  });
  it('refuses by the sizes in the directory, before expanding anything', () => {
    const stored = zipSync({ '1.jpg': new Uint8Array(500) }, { level: 0 });
    expect(() => unzipWithin(claimSize(stored, 0x7ffffff0), ARCHIVE_LIMITS)).toThrow(
      expect.objectContaining({ reason: 'too-large' }) as Error,
    );
  });
  it('counts what a stored entry really expands to, not the size it claims', () => {
    const stored = zipSync({ '1.jpg': new Uint8Array(700) }, { level: 0 });
    expect(() => unzipWithin(claimSize(stored, 1), limits)).toThrow(
      expect.objectContaining({ reason: 'too-large' }) as Error,
    );
  });
  it('refuses a file over the total without reading it', async () => {
    const file = new Blob([zip]);
    const read = vi.spyOn(file, 'arrayBuffer');
    await expect(unzipArchive(file, { totalBytes: 10 })).rejects.toMatchObject({
      reason: 'too-large',
    });
    expect(read).not.toHaveBeenCalled();
  });
  it.each([
    ['total size', { totalBytes: 599 }],
    ['number of entries', { entries: 1 }],
    ['size of the text', { textBytes: 99 }],
  ])('never makes an archive it would refuse: %s', (_, over) => {
    const entries = {
      'books.backup': { bytes: new Uint8Array(100), store: false },
      '1.jpg': { bytes: new Uint8Array(500), store: false },
    };
    expect(() => zipEntries(entries, limits)).not.toThrow();
    expect(() => zipEntries(entries, { ...limits, ...over })).toThrow(
      expect.objectContaining({ reason: 'too-large' }),
    );
  });
  it('a picked file that can no longer be read is not called a bad backup', async () => {
    const lib = await memoryLibrary();
    const file = new Blob([zip]);
    file.arrayBuffer = () => Promise.reject(new DOMException('gone', 'NotReadableError'));
    await expect(restoreBackup(lib, file)).rejects.toMatchObject({ code: 'file-unreadable' });
  });
  it('zip and unzip round-trip, covers stored', () => {
    const cover = new Uint8Array(5000);
    const bytes = zipEntries({
      '1.jpg': { bytes: cover, store: true },
      'a.txt': { bytes: strToU8('a'.repeat(5000)), store: false },
    });
    expect(bytes.length).toBeGreaterThan(5000);
    expect(bytes.length).toBeLessThan(6000);
    expect(unzipWithin(bytes, ARCHIVE_LIMITS)['1.jpg']).toEqual(cover);
  });
});

class FakeWorker {
  static all: FakeWorker[] = [];
  onmessage: ((e: { data: ZipResponse }) => void) | null = null;
  onerror: ((e: { message: string }) => void) | null = null;
  onmessageerror: (() => void) | null = null;
  terminated = false;
  constructor(private readonly act: (w: FakeWorker, request: ZipRequest) => void) {
    FakeWorker.all.push(this);
  }
  postMessage(request: ZipRequest) {
    queueMicrotask(() => this.act(this, request));
  }
  terminate() {
    this.terminated = true;
  }
}
const workerThat = (act: (w: FakeWorker, request: ZipRequest) => void) => () =>
  new FakeWorker(act) as unknown as Worker;

describe('the zip worker fails', () => {
  const entries = () => ({ a: { bytes: strToU8('a'), store: false } });

  it.each([
    ['crashes', (w: FakeWorker) => w.onerror?.({ message: 'out of memory' })],
    ['sends an unreadable reply', (w: FakeWorker) => w.onmessageerror?.()],
    [
      'reports an error',
      (w: FakeWorker) =>
        w.onmessage?.({ data: { ok: false, reason: 'failed', message: 'out of memory' } }),
    ],
  ])('%s: rejects and is terminated', async (_, act) => {
    FakeWorker.all = [];
    await expect(zipArchive(entries(), { createWorker: workerThat(act) })).rejects.toMatchObject({
      reason: 'failed',
    });
    expect(FakeWorker.all.map((w) => w.terminated)).toEqual([true]);
  });

  it('cannot be started: rejects with the same error', async () => {
    const createWorker = () => {
      throw new Error('blocked');
    };
    await expect(zipArchive(entries(), { createWorker })).rejects.toMatchObject({
      reason: 'failed',
    });
  });

  it('a crash or a cancel during a backup releases the library lock', async () => {
    const lib = await memoryLibrary();
    await restoreBackup(lib, makeBackup({ books: [bookEntry(1)] }), { skipSafetyCopy: true });
    await expect(
      createBackup(lib, { createWorker: workerThat((w) => w.onerror?.({ message: 'killed' })) }),
    ).rejects.toMatchObject({ code: 'zip-failed' });

    FakeWorker.all = [];
    const cancel = new AbortController();
    const building = createBackup(lib, {
      signal: cancel.signal,
      createWorker: workerThat(() => cancel.abort()),
    });
    await expect(building).rejects.toMatchObject({ name: 'AbortError' });
    expect(FakeWorker.all[0]!.terminated).toBe(true);
    // The lock is free: this would wait forever otherwise.
    expect((await createBackup(lib)).report.books).toBe(1);
  });

  it('a crash while expanding a restore changes nothing and releases the lock', async () => {
    const lib = await memoryLibrary();
    await restoreBackup(lib, makeBackup({ books: [bookEntry(1)] }), { skipSafetyCopy: true });
    vi.stubGlobal(
      'Worker',
      class extends FakeWorker {
        constructor() {
          super((w) => w.onerror?.({ message: 'killed' }));
        }
      },
    );
    await expect(restoreBackup(lib, makeBackup({ books: [bookEntry(2)] }))).rejects.toMatchObject({
      code: 'zip-failed',
    });
    vi.unstubAllGlobals();
    expect(parseBackup((await createBackup(lib)).bytes).books.map((b) => b.id)).toEqual([1]);
  });
});

describe('error codes', () => {
  const info = strToU8('App version: x\nBackup version: 5');
  const zip = (files: Record<string, string | Uint8Array>) =>
    zipSync(
      Object.fromEntries(
        Object.entries(files).map(([k, v]) => [k, typeof v === 'string' ? strToU8(v) : v]),
      ),
    );
  const v5 = (files: Record<string, string>) => zip({ 'info.txt': info, ...files });
  const huge = claimSize(zipSync({ '1.jpg': new Uint8Array(9) }, { level: 0 }), 0x7ffffff0);
  const table: [BackupErrorCode, string, Uint8Array][] = [
    ['not-a-zip', 'x.backup', strToU8('hello')],
    ['not-a-zip', 'Openreads-4-x.backup', strToU8('hello')],
    ['too-large', 'x.backup', huge],
    ['too-large', 'Openreads-4-x.backup', huge],
    ['info-missing', 'x.backup', zip({ 'books.backup': '' })],
    ['version-unsupported', 'x.backup', zip({ 'info.txt': 'App version: x\nBackup version: 6' })],
    ['books-missing', 'x.backup', v5({})],
    ['books-missing', 'Openreads-4-x.backup', zip({ a: 'a' })],
    ['books-missing', 'openreads_3_x.backup', zip({ a: 'a' })],
    ['books-unreadable', 'openreads_3_x.backup', zip({ 'books.sql': 'not a database' })],
    ['entries-unreadable', 'x.backup', v5({ 'books.backup': '{bad' })],
    ['challenges-damaged', 'x.backup', v5({ 'books.backup': '', 'challenges.backup': 'bad' })],
  ];
  it.each(table)('%s (%s)', async (code, name, bytes) => {
    const lib = await memoryLibrary();
    await expect(restoreBackupFile(lib, { name, bytes })).rejects.toMatchObject({ code });
  });

  it('v3 without a detached database reader', async () => {
    const lib = await memoryLibrary();
    const { select, batch } = lib.db;
    await expect(
      restoreBackupFile(
        { ...lib, db: { select, batch } },
        { name: 'openreads_3_x.backup', bytes: zip({ 'books.sql': 'x' }) },
      ),
    ).rejects.toMatchObject({ code: 'v3-unsupported' });
  });

  it('unreadable entries carry their own code and position', () => {
    const text = `{bad@@@@@${JSON.stringify(bookEntry(1))}@@@@@${JSON.stringify(bookEntry(1))}`;
    expect(() => parseBackup(v5({ 'books.backup': text }))).toThrow(
      expect.objectContaining({
        params: [2],
        skipped: [
          expect.objectContaining({ index: 0, code: 'unreadable' }),
          expect.objectContaining({ index: 2, code: 'duplicate-id' }),
        ],
      }) as Error,
    );
  });

  it.each([
    ['not-text', () => parseGoodreadsCsv(new Uint8Array([0xff, 0xfe, 0xfd]))],
    ['empty', () => parseGoodreadsCsv(new Uint8Array())],
    ['wrong-format', () => parseStoryGraphCsv(strToU8('a,b\n1,2'))],
  ])('CSV: %s', (code, parse) => {
    expect(parse).toThrow(expect.objectContaining({ code }) as Error);
  });
});

describe('splitBookEntries', () => {
  const decoder = new TextDecoder('utf-8', { ignoreBOM: true });
  const split = (text: string) =>
    [...splitBookEntries(strToU8(text))].map((e) => decoder.decode(e));
  /** What Dart does: replace the old separator, then split the whole text. */
  const whole = (text: string) =>
    text === '' ? [] : text.replaceAll('}|||||{', '}@@@@@{').split('@@@@@');
  it.each([
    '',
    'one',
    'a@@@@@b@@@@@c',
    '@@@@@',
    'a@@@@@',
    'a@@@@@@b',
    'a@@@@@@@@@@b',
    'a@@@@b',
    '{a}|||||{b}|||||{c}',
    '{}|||||{}|||||{}',
    '{a|||||b}@@@@@{c}||||{d}',
    '{a}||||||{b}',
    '|||||{',
    '{è 📚}@@@@@{ü}|||||{漢}',
    '{a}@@@@@\ufeff{b}',
  ])('%j like splitting the decoded text', (text) => {
    expect(split(text)).toEqual(whole(text));
  });
  it('drops a byte order mark at the start', () => {
    expect(split('\ufeffa@@@@@b')).toEqual(['a', 'b']);
    expect(split('\ufeff')).toEqual([]);
  });
});

it('runInSlices lets other work run in between', async () => {
  let other = 0;
  const timer = setInterval(() => other++, 1);
  const result = await runInSlices(
    (function* () {
      const end = performance.now() + 60;
      while (performance.now() < end) yield;
      return 'done';
    })(),
    5,
  );
  clearInterval(timer);
  expect(result).toBe('done');
  expect(other).toBeGreaterThan(0);
});

it('a restore from a Blob', async () => {
  const lib = await memoryLibrary();
  const bytes = makeBackup({ books: [bookEntry(1, { has_cover: 1 })], covers: { 1: jpeg(1) } });
  const report = await restoreBackup(lib, new Blob([bytes as BlobPart]));
  expect(report).toMatchObject({ books: 1, covers: 1 });
});

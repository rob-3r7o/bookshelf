// P1-2a: legacy (Android) backup v4 and the routing entry point.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { strToU8, unzipSync, zipSync, type Zippable } from 'fflate';
import { describe, expect, it } from 'vitest';
import { createBackup } from '../../src/core/helpers/backup/backup-export';
import { BackupError } from '../../src/core/helpers/backup/backup-general';
import {
  parseBackup,
  restoreBackupFile,
  UnreadableEntriesError,
} from '../../src/core/helpers/backup/backup-import';
import { parseBackupV4Files } from '../../src/core/helpers/backup/backup-import-legacy';
import { ARCHIVE_LIMITS, unzipWithin } from '../../src/core/helpers/backup/zip-core';
import { runAtOnce } from '../../src/core/helpers/in-slices';
import { Repository } from '../../src/resources/repository';
import { memoryLibrary } from '../helpers/library';
import { bookEntry, jpeg, makeBackup } from '../helpers/synthetic-backup';

const V4_FIXTURE = resolve(import.meta.dirname, '../fixtures/Openreads-4-synthetic.backup');
const skip = { skipSafetyCopy: true } as const;
const parseBackupV4 = (bytes: Uint8Array) =>
  runAtOnce(parseBackupV4Files(unzipWithin(bytes, ARCHIVE_LIMITS)));

function v4(
  entries: Record<string, unknown>[],
  extra: Zippable = {},
  separator = '@@@@@',
): Uint8Array {
  return zipSync({
    'books.backup': strToU8(entries.map((e) => JSON.stringify(e)).join(separator)),
    ...extra,
  });
}

describe('backup v4 (Android, covers embedded in books.backup)', () => {
  it('moves embedded covers into cover files, keeps ids, sets has_cover from the bytes', async () => {
    const lib = await memoryLibrary();
    const cover = [0xff, 0xd8, 0xff, 1, 2, 3];
    const report = await restoreBackupFile(
      lib,
      {
        name: 'Openreads-4-2023_1_1.backup',
        bytes: v4([
          bookEntry(4, { has_cover: 0, cover }),
          bookEntry(9, { has_cover: 1 }), // flag without bytes → no cover
          bookEntry(12),
        ]),
      },
      skip,
    );
    expect(report.books).toBe(3);
    const repo = new Repository(lib);
    expect((await repo.getAllBooks()).map((b) => [b.id, b.hasCover])).toEqual([
      [4, true],
      [9, false],
      [12, false],
    ]);
    expect(await repo.readCover(4)).toEqual(new Uint8Array(cover));
  });

  it('accepts the very old ||||| separator', () => {
    const parsed = parseBackupV4(v4([bookEntry(1), bookEntry(2)], {}, '|||||'));
    expect(parsed.books.map((b) => b.id)).toEqual([1, 2]);
  });

  it('challenges: replaced when present, cleared when absent (Dart _restoreChallengeTargetsV4)', async () => {
    const lib = await memoryLibrary();
    await lib.challenges.change(2020, 5, null);
    await restoreBackupFile(
      lib,
      {
        name: 'Openreads-4-x.backup',
        bytes: v4([bookEntry(1)], {
          'challenges.backup': strToU8('{"year":2023,"books":12,"pages":null}'),
        }),
      },
      skip,
    );
    expect((await lib.challenges.list()).map((c) => c.year)).toEqual([2023]);
    await restoreBackupFile(lib, { name: 'Openreads-4-y.backup', bytes: v4([bookEntry(1)]) }, skip);
    expect(await lib.challenges.list()).toEqual([]);
  });

  it('books without an id get the ids Dart would give them (autoincrement after the last)', async () => {
    const lib = await memoryLibrary();
    // Advance the sequence: ids up to 50 existed before.
    await restoreBackupFile(
      lib,
      { name: 'Openreads-4-a.backup', bytes: v4([bookEntry(50)]) },
      skip,
    );
    const noId = { ...bookEntry(0, { title: 'no id', cover: [0xff, 0xd8, 9] }) };
    delete noId.id;
    await restoreBackupFile(
      lib,
      {
        name: 'Openreads-4-b.backup',
        bytes: v4([bookEntry(3), noId, bookEntry(60), { ...noId, title: 'no id 2' }]),
      },
      skip,
    );
    const repo = new Repository(lib);
    expect((await repo.getAllBooks()).map((b) => [b.id, b.title])).toEqual([
      [3, 'Book 3'],
      [51, 'no id'],
      [60, 'Book 60'],
      [61, 'no id 2'],
    ]);
    expect(await repo.readCover(51)).toEqual(new Uint8Array([0xff, 0xd8, 9]));
  });

  it('refuses the whole file on an unreadable entry or a bad cover array', () => {
    expect(() => parseBackupV4(v4([bookEntry(1), { title: 1 }]))).toThrow(UnreadableEntriesError);
    expect(() => parseBackupV4(v4([bookEntry(1, { cover: [1, 'x'] })]))).toThrow(
      UnreadableEntriesError,
    );
    expect(() => parseBackupV4(v4([bookEntry(1, { cover: [1.5] })]))).toThrow(
      UnreadableEntriesError,
    );
    expect(() => parseBackupV4(zipSync({ 'other.txt': strToU8('x') }))).toThrow(BackupError);
  });

  it('the synthetic v4 fixture restores, and exporting it gives a valid v5', async () => {
    const lib = await memoryLibrary();
    const report = await restoreBackupFile(
      lib,
      { name: 'Openreads-4-synthetic.backup', bytes: new Uint8Array(readFileSync(V4_FIXTURE)) },
      skip,
    );
    expect(report.books).toBeGreaterThan(0);
    expect(report.covers).toBeGreaterThan(0);
    const { bytes } = await createBackup(lib);
    const again = parseBackup(bytes);
    expect(again.books).toHaveLength(report.books);
    expect(again.covers.size).toBe(report.covers);
    expect(unzipSync(bytes)['info.txt']).toBeDefined();
  });
});

describe('restoreBackupFile routing (Android: file name, then info.txt)', () => {
  it('v5 by info.txt whatever the name, including .backup.zip', async () => {
    const lib = await memoryLibrary();
    const bytes = makeBackup({ books: [bookEntry(1, { has_cover: 1 })], covers: { 1: jpeg(1) } });
    await restoreBackupFile(lib, { name: 'whatever.backup.zip', bytes }, skip);
    expect(await new Repository(lib).readCover(1)).toEqual(jpeg(1));
  });

  it('a v5 archive named like a v4 one is read as v4, like Android', async () => {
    const lib = await memoryLibrary();
    const bytes = makeBackup({ books: [bookEntry(1, { has_cover: 1 })], covers: { 1: jpeg(1) } });
    await restoreBackupFile(lib, { name: 'Openreads-4-old.backup', bytes }, skip);
    // v4 ignores <id>.jpg files: the cover is not restored.
    expect((await new Repository(lib).getBook(1))?.hasCover).toBe(false);
  });

  it('anything else is refused without touching the library', async () => {
    const lib = await memoryLibrary();
    await new Repository(lib).insertBook(
      parseBackup(makeBackup({ books: [bookEntry(1)] })).books[0]!,
    );
    await expect(
      restoreBackupFile(
        lib,
        { name: 'notes.zip', bytes: zipSync({ 'a.txt': strToU8('x') }) },
        skip,
      ),
    ).rejects.toThrow(BackupError);
    expect(await new Repository(lib).getAllBooks()).toHaveLength(1);
  });
});

describe('v4 review fixes', () => {
  it('cover integers are truncated to bytes like Uint8List.fromList', () => {
    const parsed = parseBackupV4(v4([bookEntry(1, { cover: [300, -1, 255] })]));
    expect(parsed.covers.get(1)).toEqual(new Uint8Array([44, 255, 255]));
  });

  it('an empty challenges.backup clears challenges; a damaged one refuses and keeps the library', async () => {
    const lib = await memoryLibrary();
    await lib.challenges.change(2020, 5, null);
    await restoreBackupFile(
      lib,
      {
        name: 'Openreads-4-e.backup',
        bytes: v4([bookEntry(1)], { 'challenges.backup': strToU8('') }),
      },
      skip,
    );
    expect(await lib.challenges.list()).toEqual([]);
    await lib.challenges.change(2021, 6, null);
    await expect(
      restoreBackupFile(
        lib,
        {
          name: 'Openreads-4-d.backup',
          bytes: v4([bookEntry(2)], { 'challenges.backup': strToU8('{bad') }),
        },
        skip,
      ),
    ).rejects.toThrow(BackupError);
    expect((await new Repository(lib).getAllBooks()).map((b) => b.id)).toEqual([1]);
    expect((await lib.challenges.list()).map((c) => c.year)).toEqual([2021]);
  });
});

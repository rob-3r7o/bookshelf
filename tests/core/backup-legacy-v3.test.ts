// P1-2b: Openreads 1.x (v3) backups.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createBackup } from '../../src/core/helpers/backup/backup-export';
import { BackupError } from '../../src/core/helpers/backup/backup-general';
import {
  parseBackup,
  restoreBackupFile,
  UnreadableEntriesError,
} from '../../src/core/helpers/backup/backup-import';
import { BookStatus } from '../../src/core/constants/enums/book-status';
import { DartDateTime } from '../../src/model/dart-date-time';
import { Repository } from '../../src/resources/repository';
import { makeV3, type V3Row } from '../helpers/legacy-v3';
import { memoryLibrary } from '../helpers/library';
import { bookEntry, jpeg, makeBackup } from '../helpers/synthetic-backup';

const skip = { skipSafetyCopy: true } as const;
const NAME = 'openreads_3_backup.zip';
const V3_FIXTURE = resolve(import.meta.dirname, '../fixtures/openreads_3_synthetic.backup');
const fixedClock = () => Date.UTC(2026, 11, 15, 12, 0, 0);

async function libWithClock() {
  const lib = await memoryLibrary();
  return { ...lib, now: fixedClock };
}

describe('v3 book conversion (Book.fromBookFromBackupV3)', () => {
  it('maps every field like Dart', async () => {
    const lib = await libWithClock();
    const start = new Date(2021, 2, 4, 10, 0).getTime();
    await restoreBackupFile(
      lib,
      {
        name: NAME,
        bytes: await makeV3({
          books: [
            {
              id: 7,
              item_bookTitle: 'Old Book',
              item_bookAuthor: 'Old Author',
              item_bookStatus: 'not_finished',
              item_bookRating: 3.75,
              item_bookIsFav: 1,
              item_bookIsDeleted: 0,
              item_bookStartDate: String(start),
              item_bookFinishDate: 'none',
              item_bookNumberOfPages: 321,
              item_bookPublisher: 'Pub',
              item_bookPublishYear: 1999,
              item_bookISBN13: null,
              item_bookISBN10: '0306406152',
              item_bookOLID: 'OL1M',
              item_bookTags: '["a","b"]',
              item_bookNotes: 'n',
              item_bookCoverImg: new Uint8Array([0xff, 0xd8, 1]),
            },
            { item_bookTitle: null, item_bookStatus: 'to_read', item_bookTags: 'null' },
            { item_bookTitle: 'Reading', item_bookStatus: 'in_progress' },
            { item_bookTitle: 'Done', item_bookStatus: 'finished' },
          ],
        }),
      },
      skip,
    );
    const repo = new Repository(lib);
    const [a, b, c, d] = await repo.getAllBooks();
    expect(a).toMatchObject({
      title: 'Old Book',
      author: 'Old Author',
      status: BookStatus.unfinished,
      rating: 37, // (3.75 * 10).toInt()
      favourite: true,
      deleted: false,
      pages: 321,
      publisher: 'Pub',
      publicationYear: 1999,
      isbn: '0306406152',
      olid: 'OL1M',
      tags: 'a|||||b',
      notes: 'n',
      hasCover: true,
      blurHash: null, // deviation: Phase 3 backfills
    });
    expect(a!.id).not.toBe(7); // original ids are dropped
    expect(a!.readings).toHaveLength(1);
    expect(a!.readings[0]!.startDate?.epochMs).toBe(start);
    expect(a!.readings[0]!.finishDate).toBeNull();
    expect(a!.dateAdded.toIso8601String()).toBe(
      DartDateTime.fromEpochMs(fixedClock()).toIso8601String(),
    );
    expect(await repo.readCover(a!.id!)).toEqual(new Uint8Array([0xff, 0xd8, 1]));
    expect([b!.title, b!.author, b!.status, b!.tags, b!.readings]).toEqual([
      '',
      '',
      BookStatus.forLater,
      null,
      [],
    ]);
    expect(c!.status).toBe(BookStatus.inProgress);
    expect(d!.status).toBe(BookStatus.read);
  });

  it('ids continue the autoincrement sequence of a non-empty library', async () => {
    const lib = await libWithClock();
    await restoreBackupFile(
      lib,
      { name: 'x.backup', bytes: makeBackup({ books: [bookEntry(40)] }) },
      skip,
    );
    await restoreBackupFile(
      lib,
      {
        name: NAME,
        bytes: await makeV3({ books: [{ item_bookTitle: 'A' }, { item_bookTitle: 'B' }] }),
      },
      skip,
    );
    expect((await new Repository(lib).getAllBooks()).map((b) => [b.id, b.title])).toEqual([
      [41, 'A'],
      [42, 'B'],
    ]);
  });

  it('a malformed row refuses the whole file and leaves the library untouched', async () => {
    const lib = await libWithClock();
    await restoreBackupFile(
      lib,
      { name: 'x.backup', bytes: makeBackup({ books: [bookEntry(1)] }) },
      skip,
    );
    const bads: V3Row[] = [
      { item_bookTitle: 'x', item_bookTags: 'not json' },
      { item_bookTitle: 'x', item_bookStartDate: 'yesterday' },
      { item_bookTitle: 'x', item_bookIsFav: 'yes' },
    ];
    for (const bad of bads) {
      await expect(
        restoreBackupFile(
          lib,
          { name: NAME, bytes: await makeV3({ books: [{ item_bookTitle: 'ok' }, bad] }) },
          skip,
        ),
      ).rejects.toThrow(UnreadableEntriesError);
    }
    expect((await new Repository(lib).getAllBooks()).map((b) => b.id)).toEqual([1]);
  });

  it('a books.sql that is not SQLite is refused', async () => {
    const lib = await libWithClock();
    await expect(
      restoreBackupFile(
        lib,
        {
          name: NAME,
          bytes: await makeV3({ books: [], booksSqlBytes: new Uint8Array([1, 2, 3]) }),
        },
        skip,
      ),
    ).rejects.toThrow(BackupError);
  });
});

describe('v3 challenges (keep / clear / replace)', () => {
  async function seeded() {
    const lib = await libWithClock();
    await lib.challenges.change(2019, 7, null);
    return lib;
  }
  const one = [{ item_bookTitle: 'A' }];

  it('no years.sql keeps the current challenges', async () => {
    const lib = await seeded();
    const report = await restoreBackupFile(
      lib,
      { name: NAME, bytes: await makeV3({ books: one }) },
      skip,
    );
    expect(report.challenges).toBe('kept');
    expect((await lib.challenges.list()).map((c) => c.year)).toEqual([2019]);
  });

  it('an empty Year table clears them', async () => {
    const lib = await seeded();
    await restoreBackupFile(
      lib,
      { name: NAME, bytes: await makeV3({ books: one, years: [] }) },
      skip,
    );
    expect(await lib.challenges.list()).toEqual([]);
  });

  it('rows replace them in order; a leading null year is skipped like Dart', async () => {
    const lib = await seeded();
    await restoreBackupFile(
      lib,
      {
        name: NAME,
        bytes: await makeV3({
          books: one,
          years: [
            { item_year: null, item_challenge_books: 1 },
            { item_year: '2021', item_challenge_books: 12, item_challenge_pages: null },
            { item_year: '2022', item_challenge_books: null, item_challenge_pages: 3000 },
          ],
        }),
      },
      skip,
    );
    expect(await lib.challenges.load()).toBe(
      '{"year":2021,"books":12,"pages":null}|||||{"year":2022,"books":null,"pages":3000}',
    );
  });

  it('a later null year or a non-numeric year refuses the whole file', async () => {
    const lib = await seeded();
    for (const years of [[{ item_year: '2021' }, { item_year: null }], [{ item_year: 'twenty' }]]) {
      await expect(
        restoreBackupFile(lib, { name: NAME, bytes: await makeV3({ books: one, years }) }, skip),
      ).rejects.toThrow(BackupError);
    }
    expect((await lib.challenges.list()).map((c) => c.year)).toEqual([2019]);
  });
});

describe('synthetic v3 fixture', () => {
  it('restores, and exporting it gives a valid v5', async () => {
    const lib = await libWithClock();
    const report = await restoreBackupFile(
      lib,
      { name: 'openreads_3_synthetic.backup', bytes: new Uint8Array(readFileSync(V3_FIXTURE)) },
      skip,
    );
    expect(report.books).toBeGreaterThan(0);
    expect(report.covers).toBeGreaterThan(0);
    const again = parseBackup((await createBackup(lib)).bytes);
    expect(again.books).toHaveLength(report.books);
    expect(again.covers.size).toBe(report.covers);
  });
});

describe('v3 review fixes (P1-2b)', () => {
  it('an epoch date outside Dart range refuses the file, keeping library and challenges', async () => {
    const lib = await libWithClock();
    await restoreBackupFile(
      lib,
      {
        name: 'x.backup',
        bytes: makeBackup({ books: [bookEntry(1, { has_cover: 1 })], covers: { 1: jpeg(1) } }),
      },
      skip,
    );
    await lib.challenges.change(2020, 3, null);
    await expect(
      restoreBackupFile(
        lib,
        {
          name: NAME,
          bytes: await makeV3({
            books: [{ item_bookTitle: 'Far', item_bookStartDate: '8640000000000001' }],
          }),
        },
        skip,
      ),
    ).rejects.toThrow(UnreadableEntriesError);
    expect((await new Repository(lib).getAllBooks()).map((b) => b.id)).toEqual([1]);
    expect((await lib.challenges.list()).map((c) => c.year)).toEqual([2020]);
    expect(await new Repository(lib).readCover(1)).toEqual(jpeg(1));
  });

  it('tags are stringified like Dart join()', async () => {
    const lib = await libWithClock();
    await restoreBackupFile(
      lib,
      {
        name: NAME,
        bytes: await makeV3({
          books: [
            { item_bookTitle: 'T', item_bookTags: '["a",true,null,1.5,7,["x",2],{"k":"v"}]' },
          ],
        }),
      },
      skip,
    );
    expect((await new Repository(lib).getAllBooks())[0]?.tags).toBe(
      'a|||||true|||||null|||||1.5|||||7|||||[x, 2]|||||{k: v}',
    );
  });
});

// P1-1a: DatabaseController + Repository, ported from database_controler.dart / repository.dart.
import { describe, expect, it } from 'vitest';
import { createBackup } from '../../src/core/helpers/backup/backup-export';
import { parseBackup, restoreBackup } from '../../src/core/helpers/backup/backup-import';
import { BookFormat } from '../../src/core/constants/enums/book-format';
import { BookStatus } from '../../src/core/constants/enums/book-status';
import { Book } from '../../src/model/book';
import { DartDateTime } from '../../src/model/dart-date-time';
import { Repository } from '../../src/resources/repository';
import { asyncDb, memoryLibrary, type TestLibrary } from '../helpers/library';
import { bookEntry, makeBackup } from '../helpers/synthetic-backup';

const date = DartDateTime.parse('2026-01-01T10:00:00.000');

function book(fields: Partial<ConstructorParameters<typeof Book>[0]> & { title: string }): Book {
  return new Book({
    author: 'Author',
    status: BookStatus.read,
    readings: [],
    dateAdded: date,
    dateModified: date,
    ...fields,
  });
}

async function setup(): Promise<{ lib: TestLibrary; repo: Repository }> {
  const lib = await memoryLibrary();
  return { lib, repo: new Repository(lib) };
}

const titles = (books: Book[]) => books.map((b) => b.title);

describe('Repository reads (database_controler.dart semantics)', () => {
  it('filters deleted books and statuses like the Dart queries', async () => {
    const { repo } = await setup();
    await repo.insertBook(book({ title: 'Read' }));
    await repo.insertBook(book({ title: 'Reading', status: BookStatus.inProgress }));
    await repo.insertBook(book({ title: 'Trashed', deleted: true }));
    await repo.insertBook(
      book({ title: 'Trashed reading', status: BookStatus.inProgress, deleted: true }),
    );

    expect(titles(await repo.getAllBooks())).toEqual([
      'Read',
      'Reading',
      'Trashed',
      'Trashed reading',
    ]);
    expect(titles(await repo.getAllNotDeletedBooks())).toEqual(['Read', 'Reading']);
    expect(titles(await repo.getBooks(BookStatus.inProgress))).toEqual(['Reading']);
    expect(await repo.countBooks(BookStatus.inProgress)).toBe(1);
    expect(await repo.countBooks(BookStatus.forLater)).toBe(0);
    expect(titles(await repo.getDeletedBooks())).toEqual(['Trashed', 'Trashed reading']);
  });

  it('getBook returns the book or null', async () => {
    const { repo } = await setup();
    const id = await repo.insertBook(book({ title: 'One' }));
    expect((await repo.getBook(id))?.title).toBe('One');
    expect(await repo.getBook(id + 100)).toBeNull();
  });

  it('getDatabaseVersion is the upstream schema version', async () => {
    const { repo } = await setup();
    expect(await repo.getDatabaseVersion()).toBe(9);
  });
});

describe('searchBooks (normalized substring match on title, subtitle, author)', () => {
  it('ignores case, accents and punctuation, and skips deleted books', async () => {
    const { repo } = await setup();
    await repo.insertBook(
      book({ title: 'Cien años de soledad', author: 'Gabriel García Márquez' }),
    );
    await repo.insertBook(book({ title: 'Ærø', subtitle: 'Straße — Notes', author: 'Øyvind' }));
    await repo.insertBook(book({ title: '100% Pure_Fiction', author: 'X' }));
    await repo.insertBook(book({ title: 'Garcia deleted', author: 'Y', deleted: true }));

    expect(titles(await repo.searchBooks('GARCIA'))).toEqual(['Cien años de soledad']);
    expect(titles(await repo.searchBooks('anos de'))).toEqual(['Cien años de soledad']);
    expect(titles(await repo.searchBooks('strase notes'))).toEqual(['Ærø']);
    expect(titles(await repo.searchBooks('oyvind'))).toEqual(['Ærø']);
    // `%` and `_` are punctuation, not wildcards: they become spaces on both sides.
    expect(titles(await repo.searchBooks('100% pure'))).toEqual(['100% Pure_Fiction']);
    expect(titles(await repo.searchBooks('pure fiction'))).toEqual(['100% Pure_Fiction']);
    expect(await repo.searchBooks('%')).toHaveLength(3); // normalizes to '' → matches all
    expect(await repo.searchBooks('')).toHaveLength(3);
  });
});

describe('same tag / author / publisher', () => {
  it('match exactly (tags) or after normalization (author, publisher), ordered by year', async () => {
    const { repo } = await setup();
    await repo.insertBook(book({ title: 'B', tags: 'sea|||||fiction', publicationYear: 2001 }));
    await repo.insertBook(book({ title: 'A', tags: 'fiction', publicationYear: 1990 }));
    await repo.insertBook(book({ title: 'C', tags: 'Fiction', publicationYear: 1980 }));
    await repo.insertBook(book({ title: 'D', tags: 'fiction', deleted: true }));
    await repo.insertBook(book({ title: 'N', tags: 'fiction' })); // null year sorts first
    expect(titles(await repo.getBooksWithSameTag('fiction'))).toEqual(['N', 'A', 'B']);

    await repo.insertBook(book({ title: 'M1', author: 'García Márquez', publicationYear: 1967 }));
    await repo.insertBook(book({ title: 'M2', author: 'garcia marquez', publicationYear: 1955 }));
    expect(titles(await repo.getBooksWithSameAuthor('GARCÍA  MÁRQUEZ'))).toEqual(['M2', 'M1']);

    await repo.insertBook(book({ title: 'P1', publisher: 'Small Hours Press' }));
    await repo.insertBook(book({ title: 'P2', publisher: 'small-hours press' }));
    expect(titles(await repo.getBooksWithSamePublisher('Small Hours Press'))).toEqual(['P1', 'P2']);
  });

  it('a tag listed twice returns the book twice, like Dart', async () => {
    const { repo } = await setup();
    await repo.insertBook(book({ title: 'Twice', tags: 'x|||||x' }));
    expect(titles(await repo.getBooksWithSameTag('x'))).toEqual(['Twice', 'Twice']);
  });
});

describe('Repository writes', () => {
  it('insertBook returns the id; a uuid is generated, and kept on update', async () => {
    const { repo } = await setup();
    const id = await repo.insertBook(book({ title: 'New' }));
    const stored = await repo.getBook(id);
    expect(stored?.uuid).toMatch(/^[0-9a-f-]{36}$/);
    const changed = await repo.updateBook(stored!.copyWith({ title: 'Renamed' }));
    expect(changed).toBe(1);
    const again = await repo.getBook(id);
    expect(again?.title).toBe('Renamed');
    expect(again?.uuid).toBe(stored?.uuid);
  });

  it('a uuid that already exists is regenerated on insert', async () => {
    const { repo } = await setup();
    const first = await repo.getBook(await repo.insertBook(book({ title: 'A' })));
    const id = await repo.insertBook(book({ title: 'B', uuid: first!.uuid }));
    const second = await repo.getBook(id);
    expect(second?.uuid).toMatch(/^[0-9a-f-]{36}$/);
    expect(second?.uuid).not.toBe(first?.uuid);
  });

  it('insertBooks and deleteBooks are all-or-nothing', async () => {
    const { lib, repo } = await setup();
    const ids = await repo.insertBooks([book({ title: 'A' }), book({ title: 'B' })]);
    expect(ids).toHaveLength(2);
    await expect(
      repo.insertBooks([book({ title: 'C' }), book({ title: 'bad @@@@@ separator' })]),
    ).rejects.toThrow();
    expect(titles(await repo.getAllBooks())).toEqual(['A', 'B']);

    await repo.deleteBooks(new Set(ids));
    expect(await repo.getAllBooks()).toEqual([]);
    expect(lib.sql.select('SELECT COUNT(*) AS n FROM booksTable')).toEqual([{ n: 0 }]);
  });

  it('bulk updates change only the given field, without touching date_modified', async () => {
    const { repo } = await setup();
    const a = await repo.insertBook(book({ title: 'A' }));
    const b = await repo.insertBook(book({ title: 'B' }));
    const c = await repo.insertBook(book({ title: 'C' }));
    await repo.bulkUpdateBookFormat(new Set([a, b]), BookFormat.audiobook);
    await repo.bulkUpdateBookAuthor(new Set([b, c]), 'New Author');
    const all = await repo.getAllBooks();
    expect(all.map((x) => [x.title, x.bookFormat, x.author])).toEqual([
      ['A', BookFormat.audiobook, 'Author'],
      ['B', BookFormat.audiobook, 'New Author'],
      ['C', BookFormat.paperback, 'New Author'],
    ]);
    expect(all.every((x) => x.dateModified.toIso8601String() === date.toIso8601String())).toBe(
      true,
    );
  });

  it('deleteBook and removeAllBooks delete rows', async () => {
    const { repo } = await setup();
    const a = await repo.insertBook(book({ title: 'A' }));
    await repo.insertBook(book({ title: 'B' }));
    expect(await repo.deleteBook(a)).toBe(1);
    expect(titles(await repo.getAllBooks())).toEqual(['B']);
    expect(await repo.removeAllBooks()).toBe(1);
    expect(await repo.getAllBooks()).toEqual([]);
  });

  it('importAdditionalBooks inserts all, returning ids in order', async () => {
    const { repo } = await setup();
    await repo.insertBook(book({ title: 'Existing' }));
    const ids = await repo.importAdditionalBooks([book({ title: 'X' }), book({ title: 'Y' })]);
    expect(ids).toHaveLength(2);
    expect((await repo.getBook(ids[1]!))?.title).toBe('Y');
  });
});

describe('writes hold the library lock (no interleaving with restore or export)', () => {
  it('a write started during a restore lands after it, so the restore does not erase it', async () => {
    const { lib, repo } = await setup();
    await repo.insertBook(book({ title: 'Before' }));

    // Gate the restore's safety copy: the restore holds the lock while it waits.
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let entered!: () => void;
    const inSafetyCopy = new Promise<void>((r) => (entered = r));
    let copied: Uint8Array | null = null;
    const restoring = restoreBackup(
      lib,
      makeBackup({ books: [bookEntry(1, { title: 'Restored' })] }),
      {
        saveSafetyCopy: async (bytes) => {
          copied = bytes;
          entered();
          await gate;
        },
      },
    );
    await inSafetyCopy; // the restore now holds the lock
    const writing = repo.insertBook(book({ title: 'During' }));
    release();
    await restoring;
    await writing;

    // The insert waited for the restore: it exists after it, and the safety copy (taken before)
    // has exactly the library as it was before the restore.
    expect(titles(await repo.getAllBooks())).toEqual(['Restored', 'During']);
    expect(parseBackup(copied!).books.map((b) => b.title)).toEqual(['Before']);
  });

  it('an export waits for a write in progress and contains all of it', async () => {
    const { lib, repo } = await setup();
    // Hold the write inside its critical section by gating the database batch.
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let entered!: () => void;
    const inWrite = new Promise<void>((r) => (entered = r));
    const batch = lib.db.batch.bind(lib.db);
    const gated = new Repository({
      ...lib,
      db: {
        select: lib.db.select.bind(lib.db),
        batch: async (statements) => {
          entered();
          await gate;
          return batch(statements);
        },
      },
    });
    const writing = gated.insertBooks([book({ title: 'A' }), book({ title: 'B' })]);
    await inWrite;
    let exportDone = false;
    const exporting = createBackup(lib).then((r) => {
      exportDone = true;
      return r;
    });
    await new Promise((r) => setTimeout(r, 20));
    expect(exportDone).toBe(false); // blocked by the write's lock
    release();
    await writing;
    const { report } = await exporting;
    expect(report.books).toBe(2);
    void repo;
  });

  it('a failed write releases the lock', async () => {
    const lib = await memoryLibrary();
    const failing = new Repository({ ...lib, db: asyncDb(lib.sql, { failBatch: true }) });
    await expect(failing.insertBook(book({ title: 'x' }))).rejects.toThrow();
    const repo = new Repository(lib);
    await expect(repo.insertBook(book({ title: 'y' }))).resolves.toBeGreaterThan(0);
  });
});

describe('uuid rules (review fixes)', () => {
  it('updates never change the stored uuid', async () => {
    const { repo } = await setup();
    const id = await repo.insertBook(book({ title: 'A' }));
    const stored = (await repo.getBook(id))!;
    for (const uuid of ['11111111-2222-4333-8444-555555555555', 'not-a-uuid', null]) {
      await repo.updateBook(stored.copyWith({ uuid }));
      expect((await repo.getBook(id))?.uuid).toBe(stored.uuid);
    }
  });

  it('uppercase uuids are kept; case variants of a stored or batch uuid are regenerated', async () => {
    const { repo } = await setup();
    const upper = 'AAAAAAAA-BBBB-4CCC-8DDD-EEEEEEEEEEEE';
    const a = await repo.insertBook(book({ title: 'A', uuid: upper }));
    expect((await repo.getBook(a))?.uuid).toBe(upper);
    const b = await repo.insertBook(book({ title: 'B', uuid: upper.toLowerCase() }));
    expect((await repo.getBook(b))?.uuid?.toLowerCase()).not.toBe(upper.toLowerCase());
    const [c, d] = await repo.insertBooks([
      book({ title: 'C', uuid: '12345678-1234-4234-8234-123456789abc' }),
      book({ title: 'D', uuid: '12345678-1234-4234-8234-123456789ABC' }),
    ]);
    const uc = (await repo.getBook(c!))?.uuid;
    const ud = (await repo.getBook(d!))?.uuid;
    expect(uc).toBe('12345678-1234-4234-8234-123456789abc');
    expect(ud?.toLowerCase()).not.toBe(uc);
  });
});

describe('write-before-restore ordering (review round 2)', () => {
  it('a restore started during a write waits; its safety copy contains the write', async () => {
    const { lib, repo } = await setup();
    await repo.insertBook(book({ title: 'Before' }));
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let entered!: () => void;
    const inWrite = new Promise<void>((r) => (entered = r));
    const batch = lib.db.batch.bind(lib.db);
    const gated = new Repository({
      ...lib,
      db: {
        select: lib.db.select.bind(lib.db),
        batch: async (statements) => {
          entered();
          await gate;
          return batch(statements);
        },
      },
    });
    const writing = gated.insertBook(book({ title: 'During write' }));
    await inWrite;
    let copied: Uint8Array | null = null;
    const restoring = restoreBackup(
      lib,
      makeBackup({ books: [bookEntry(1, { title: 'Restored' })] }),
      {
        saveSafetyCopy: (bytes) => {
          copied = bytes;
          return Promise.resolve();
        },
      },
    );
    await new Promise((r) => setTimeout(r, 20));
    expect(copied).toBeNull(); // the restore has not entered
    release();
    await writing;
    await restoring;
    expect(parseBackup(copied!).books.map((b) => b.title)).toEqual(['Before', 'During write']);
    expect(titles(await repo.getAllBooks())).toEqual(['Restored']);
  });
});

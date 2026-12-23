// P5A-3b: which books of a CSV file are in the library already (plans/phase-5a.md contract 8).
import { describe, expect, it } from 'vitest';
import { presenceIn, type PresenceKey } from '../../src/core/helpers/backup/already-present';
import { BookStatus } from '../../src/core/constants/enums/book-status';
import { Book } from '../../src/model/book';
import { DartDateTime } from '../../src/model/dart-date-time';
import { canonicalIsbn } from '../../src/resources/open-library-ids';
import { Repository } from '../../src/resources/repository';
import { memoryLibrary } from '../helpers/library';

const key = (title: string, author: string, isbn: string | null = null): PresenceKey => ({
  title,
  author,
  isbn,
});
const DUNE10 = '0441013597';
const DUNE13 = '978-0-441-01359-3';
const OTHER = '9780306406157';

it.each([
  [DUNE13, '9780441013593'],
  [DUNE10, '9780441013593'],
  ['080442957x', '9780804429573'],
  ['979-10-90636-07-1', '9791090636071'],
  ['9780441013594', null], // wrong check digit
  ['0441013598', null],
  ['4006381333931', null], // a valid EAN-13 that is no ISBN
  ['', null],
  [null, null],
])('canonicalIsbn(%s) = %s', (value, expected) => {
  expect(canonicalIsbn(value)).toBe(expected);
});

describe('presenceIn', () => {
  it.each<[string, PresenceKey, PresenceKey, boolean]>([
    ['ISBN-10 = ISBN-13', key('Dune', 'Herbert', DUNE13), key('x', 'y', DUNE10), true],
    ['two editions', key('Dune', 'Herbert', DUNE13), key('Dune', 'Herbert', OTHER), false],
    ['no ISBN in the file', key('Dune', 'Herbert', DUNE13), key('dune', 'HERBERT'), true],
    ['no ISBN in the library', key('Dune', 'Herbert'), key('Dune', 'Herbert', DUNE13), true],
    [
      'wrong check digit: by name',
      key('Dune', 'Herbert', DUNE13),
      key('Dune', 'Herbert', '9780441013594'),
      true,
    ],
    [
      'same invalid ISBN, other title',
      key('Dune', 'Herbert', '9780441013594'),
      key('Emma', 'Austen', '9780441013594'),
      false,
    ],
    [
      'case, accents, spaces',
      key('Città  Invisibili', 'I. Calvino'),
      key(' citta invisibili', 'i. calvino'),
      true,
    ],
    ['other author', key('Poems', 'A'), key('Poems', 'B'), false],
    ['empty author', key('Dune', ''), key('Dune', ''), false],
    ['empty title', key('', 'Herbert'), key('', 'Herbert'), false],
  ])('%s', (_, inLibrary, candidate, expected) => {
    expect(presenceIn([inLibrary])(candidate)).toBe(expected);
  });
});

describe('importBooksNotPresent', () => {
  const now = DartDateTime.parse('2026-01-01T00:00:00.000');
  const book = (title: string, extra: Partial<ConstructorParameters<typeof Book>[0]> = {}) =>
    new Book({
      title,
      author: 'A',
      status: BookStatus.read,
      readings: [],
      dateAdded: now,
      dateModified: now,
      ...extra,
    });

  it('skips present books, keeps equal rows of the file and matches in the trash', async () => {
    const lib = await memoryLibrary();
    const repo = new Repository(lib);
    await repo.insertBooks([book('Here'), book('Trashed', { deleted: true })]);
    const events: unknown[] = [];
    lib.events.subscribe((e) => events.push(e.kind));
    const result = await repo.importBooksNotPresent([
      book('here'),
      book('Twice'),
      book('Twice'),
      book('Trashed'),
    ]);
    expect(result.present).toBe(1);
    expect(result.ids).toHaveLength(3);
    expect((await repo.getAllBooks()).map((b) => b.title)).toEqual([
      'Here',
      'Trashed',
      'Twice',
      'Twice',
      'Trashed',
    ]);
    expect(events).toEqual(['books']);
    expect(await repo.importBooksNotPresent([book('Here')])).toEqual({
      ids: [],
      present: 1,
      trashed: 0,
    });
    expect(events).toEqual(['books']); // nothing written, no event
  });

  it('writes in one transaction: a row the database refuses leaves none behind', async () => {
    const lib = await memoryLibrary();
    const repo = new Repository(lib);
    await lib.db.batch([
      {
        sql:
          "CREATE TRIGGER refuse BEFORE INSERT ON booksTable WHEN new.title = 'Bad' " +
          "BEGIN SELECT RAISE(ABORT, 'refused'); END",
      },
    ]);
    await expect(repo.importBooksNotPresent([book('Good'), book('Bad')])).rejects.toThrow(
      'refused',
    );
    expect(await repo.getAllBooks()).toEqual([]);
  });

  it('sees a book added between the summary and the write', async () => {
    const repo = new Repository(await memoryLibrary());
    const file = [book('New')];
    expect(file.filter(presenceIn(await repo.getPresenceKeys()))).toEqual([]);
    const adding = repo.insertBook(book('New')); // holds the lock first
    const importing = repo.importBooksNotPresent(file);
    await adding;
    expect(await importing).toEqual({ ids: [], present: 1, trashed: 0 });
  });

  it('imports 40,000 books with their own uuids', async () => {
    const lib = await memoryLibrary();
    const repo = new Repository(lib);
    const books = Array.from({ length: 40_000 }, (_, i) =>
      book(`b${i}`, { uuid: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}` }),
    );
    expect((await repo.importBooksNotPresent(books)).ids).toHaveLength(40_000);
    expect(lib.sql.select('SELECT COUNT(DISTINCT uuid) AS n FROM booksTable')[0]!.n).toBe(40_000);
  }, 60_000);
});

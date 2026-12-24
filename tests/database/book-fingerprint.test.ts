// Undoing an import: what counts as a change of a book (src/database/book-fingerprint.ts).
import { describe, expect, it } from 'vitest';
import { BookStatus } from '../../src/core/constants/enums/book-status';
import { bookFingerprint } from '../../src/database/book-fingerprint';
import { currentFingerprintSql } from '../../src/database/last-import';
import { Book } from '../../src/model/book';
import { DartDateTime } from '../../src/model/dart-date-time';
import { Repository } from '../../src/resources/repository';
import { memoryLibrary } from '../helpers/library';

const at = DartDateTime.parse('2026-01-01T00:00:00.000');
const print = (row: Record<string, unknown>) => bookFingerprint(JSON.stringify(row));

async function oneBook() {
  const lib = await memoryLibrary();
  await new Repository(lib).insertBook(
    new Book({
      title: 'A title',
      author: 'A',
      status: BookStatus.read,
      readings: [],
      rating: 45,
      dateAdded: at,
      dateModified: at,
      series: 'A series',
      seriesNumber: 2,
    }),
  );
  const fingerprint = async () =>
    lib.sql.select(`SELECT ${await currentFingerprintSql(lib.db)} AS f FROM booksTable`)[0]!.f;
  return { ...lib, fingerprint };
}

describe('the fingerprint of a book', () => {
  it('is changed by every column but the cover, the trash, the last save and the identity', async () => {
    const { sql, fingerprint } = await oneBook();
    const before = await fingerprint();
    const unnoticed: string[] = [];
    for (const { name } of sql.select('PRAGMA table_info(booksTable)')) {
      const column = String(name);
      const old = sql.select(`SELECT ${column} AS v FROM booksTable`)[0]!.v!;
      sql.exec(`UPDATE booksTable SET ${column} = ?`, [typeof old === 'number' ? old + 1 : 'x']);
      if ((await fingerprint()) === before) unnoticed.push(column);
      sql.exec(`UPDATE booksTable SET ${column} = ?`, [old]);
      expect(await fingerprint(), column).toBe(before);
    }
    expect(unnoticed.sort()).toEqual(
      ['blur_hash', 'date_modified', 'deleted', 'has_cover', 'id', 'uuid'], // no others
    );
  });

  it('is not changed by a column that a later version adds, until that holds something', async () => {
    const { sql, fingerprint } = await oneBook();
    const before = await fingerprint();
    sql.exec('ALTER TABLE booksTable ADD bs_later TEXT');
    expect(await fingerprint()).toBe(before);
    sql.exec("UPDATE booksTable SET bs_later = ''");
    expect(await fingerprint()).toBe(before);
    sql.exec("UPDATE booksTable SET bs_later = 'new'");
    expect(await fingerprint()).not.toBe(before);
  });

  it('takes no value and an empty text as the same, but notices a text that is cleared', () => {
    expect(print({ title: 'a', notes: null })).toBe(print({ title: 'a', notes: '' }));
    expect(print({ title: 'a', notes: 'b' })).not.toBe(print({ title: 'a', notes: '' }));
    expect(print({ title: 'a', rating: 0 })).not.toBe(print({ title: 'a', rating: null }));
  });

  it('does not depend on the order of the columns, and keeps their texts apart', () => {
    expect(print({ title: 'a', notes: 'b' })).toBe(print({ notes: 'b', title: 'a' }));
    expect(print({ title: 'a', notes: 'b' })).not.toBe(print({ title: 'b', notes: 'a' }));
    expect(print({ title: 'ab', notes: 'c' })).not.toBe(print({ title: 'a', notes: 'bc' }));
    expect(print({ title: '1' })).not.toBe(print({ title: 1 }));
  });

  it('is not changed by what the app does to a book when it is saved', () => {
    const readings = ['2024-01-01T00:00:00.000||', '2025-01-01T00:00:00.000||'];
    expect(print({ readings: readings.join(';') })).toBe(
      print({ readings: readings.reverse().join(';') }),
    );
    expect(print({ readings: readings[0] })).not.toBe(print({ readings: readings.join(';') }));
    // A number without a series is not kept.
    expect(print({ bs_series: null, bs_series_number: 3 })).toBe(print({}));
    expect(print({ bs_series: 's', bs_series_number: 3 })).not.toBe(print({ bs_series: 's' }));
  });

  it('is the same in every version: one that is stored must still match', () => {
    expect(print({ title: 'Città', pages: 12, tags: 'a|||||b', bs_series_number: null })).toBe(
      '1ugl6ye-5d8jr9',
    );
  });
});

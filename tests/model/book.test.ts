import { describe, expect, it } from 'vitest';
import { Book, sortReadings } from '../../src/model/book';
import { Reading } from '../../src/model/reading';
import { BookFormat, BookStatus } from '../../src/core/constants/enums/enums';
import { hasRealBackup, realBooksBackupText } from '../helpers/real-fixture';

const base = {
  id: 7,
  title: 'Il nome della rosa',
  subtitle: null,
  author: 'Umberto Eco',
  description: 'Un giallo «medievale» — con 🕯️',
  status: 1,
  rating: 45,
  favourite: 1,
  deleted: 0,
  pages: 503,
  publisher: 'Bompiani',
  publication_year: 1980,
  isbn: '9788845278655',
  olid: 'OL123M',
  tags: 'classici|||||gialli',
  my_review: null,
  notes: 'note\nsu due righe',
  blur_hash: 'L6PZfSi_.AyE_3t7t7R**0o#DgR4',
  has_cover: 1,
  book_type: 'ebook',
  readings:
    '2026-03-01T00:00:00.000||;2024-01-01T00:00:00.000|2024-02-01T00:00:00.000|3600000;2025-01-01T00:00:00.000|2025-02-01T00:00:00.000|',
  date_added: '2026-01-22T11:53:02.537254',
  date_modified: '2026-01-28T20:39:34.510683',
} as const;

describe('Book JSON', () => {
  it('maps fields and enums', () => {
    const b = Book.fromJSON({ ...base });
    expect(b.status).toBe(BookStatus.inProgress);
    expect(b.bookFormat).toBe(BookFormat.ebook);
    expect(b.favourite).toBe(true);
    expect(b.hasCover).toBe(true);
    expect(b.tagList).toEqual(['classici', 'gialli']);
    expect(b.uuid).toBeNull();
  });

  it('sorts readings like Dart: unfinished first, then newest finish first', () => {
    const b = Book.fromJSON({ ...base });
    expect(b.readings.map((r) => r.toString())).toEqual([
      '2026-03-01T00:00:00.000||',
      '2025-01-01T00:00:00.000|2025-02-01T00:00:00.000|',
      '2024-01-01T00:00:00.000|2024-02-01T00:00:00.000|3600000',
    ]);
  });

  it('serialises to the normalized Dart form with the same key order', () => {
    const b = Book.fromJSON({ ...base });
    const json = b.toJSON();
    expect(Object.keys(json)).toEqual(Object.keys(base));
    expect(json.readings).toBe(
      '2026-03-01T00:00:00.000||;2025-01-01T00:00:00.000|2025-02-01T00:00:00.000|;2024-01-01T00:00:00.000|2024-02-01T00:00:00.000|3600000',
    );
    const again = Book.fromJSON(JSON.parse(JSON.stringify(json)) as Record<string, unknown>);
    expect(again.toJSON()).toEqual(json);
  });

  it('keeps uuid when present and can omit it for Openreads-compatible output', () => {
    const b = Book.fromJSON({ ...base, uuid: '1b4e28ba-2fa1-11d2-883f-0016d3cca427' });
    expect(b.toJSON().uuid).toBe('1b4e28ba-2fa1-11d2-883f-0016d3cca427');
    expect('uuid' in b.toJSON(false)).toBe(false);
  });

  it('falls back like Dart for unknown status/format and missing dates', () => {
    const t = new Date(2026, 0, 1, 12).getTime();
    const b = Book.fromJSON(
      { ...base, status: 9, book_type: 'scroll', date_added: null, date_modified: undefined },
      () => t,
    );
    expect(b.status).toBe(BookStatus.read);
    expect(b.bookFormat).toBe(BookFormat.paperback);
    expect(b.dateAdded.toIso8601String()).toBe('2026-01-01T12:00:00.000');
  });

  it('drops empty readings and reads pre-v7 start/finish columns', () => {
    expect(Book.fromJSON({ ...base, readings: '' }).readings).toEqual([]);
    expect(Book.fromJSON({ ...base, readings: '||;||' }).readings).toEqual([]);
    const legacy = Book.fromJSON({
      ...base,
      readings: null,
      start_date: '2020-01-01T00:00:00.000',
      finish_date: null,
    });
    expect(legacy.readings.map((r) => r.toString())).toEqual(['2020-01-01T00:00:00.000||']);
  });

  it('throws on missing title or invalid dates, like Dart', () => {
    expect(() => Book.fromJSON({ ...base, title: null })).toThrow();
    expect(() => Book.fromJSON({ ...base, date_added: 'ieri' })).toThrow();
  });

  it('sorts reading-time-only readings without throwing (documented deviation)', () => {
    const sorted = sortReadings([
      Reading.fromString('||100'),
      Reading.fromString('2026-01-01T00:00:00.000||'),
      Reading.fromString('||200'),
    ]);
    expect(sorted.map((r) => r.toString())).toEqual([
      '2026-01-01T00:00:00.000||',
      '||100',
      '||200',
    ]);
  });
});

describe.runIf(hasRealBackup)('Book JSON on the real Openreads backup', () => {
  it('re-serialises every book byte for byte', () => {
    const text = realBooksBackupText();
    const entries = text.split('@@@@@');
    const out = entries
      .map((e) =>
        JSON.stringify(Book.fromJSON(JSON.parse(e) as Record<string, unknown>).toJSON(false)),
      )
      .join('@@@@@');
    expect(out).toBe(text);
  });
});

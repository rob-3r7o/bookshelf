// P2-1: small Phase 1 gaps found by the Phase 2 inventory.
import { describe, expect, it } from 'vitest';
import { BookStatus } from '../../src/core/constants/enums/book-status';
import {
  BulkEditOption,
  DisplayType,
  RatingType,
  SortType,
  parseDisplayType,
  parseRatingType,
  parseSortType,
} from '../../src/core/constants/enums/enums';
import { getLatestFinishDate, getLatestStartDate } from '../../src/core/helpers/helpers';
import { Book } from '../../src/model/book';
import { DartDateTime } from '../../src/model/dart-date-time';
import { Reading } from '../../src/model/reading';
import { ReadingTime } from '../../src/model/reading-time';
import { Repository } from '../../src/resources/repository';
import { memoryLibrary } from '../helpers/library';

const d = (s: string) => DartDateTime.parse(s);
const book = (title: string, readings: Reading[] = []) =>
  new Book({
    title,
    author: 'A',
    status: BookStatus.read,
    readings,
    dateAdded: d('2026-01-01T00:00:00.000'),
    dateModified: d('2026-01-01T00:00:00.000'),
  });

describe('enums (Dart declaration order kept)', () => {
  it('sort, display, bulk edit and rating types', () => {
    expect(Object.values(SortType)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(SortType.byPublisher).toBe(9);
    expect([
      DisplayType.list,
      DisplayType.compactList,
      DisplayType.grid,
      DisplayType.detailedGrid,
    ]).toEqual([0, 1, 2, 3]);
    expect([BulkEditOption.format, BulkEditOption.delete]).toEqual([0, 3]);
    expect([RatingType.bar, RatingType.number]).toEqual([0, 1]);
    expect(parseSortType(10)).toBeNull(); // callers fall back to byTitle like SortState.fromJson
    expect(parseDisplayType('grid_detailed')).toBe(DisplayType.detailedGrid);
    expect(parseDisplayType('nope')).toBeNull();
    expect(parseRatingType('number')).toBe(RatingType.number);
  });
});

describe('DartDateTime comparisons', () => {
  it('isAfter / isBefore / difference like Dart (instants, microseconds)', () => {
    const a = d('2026-01-02T00:00:00.000001');
    const b = d('2026-01-01T00:00:00.000');
    expect(a.isAfter(b)).toBe(true);
    expect(b.isBefore(a)).toBe(true);
    expect(a.isAfter(a)).toBe(false);
    expect(a.difference(b).inMicroseconds).toBe(86_400_000_001);
    expect(a.difference(b).inDays).toBe(1);
    expect(b.difference(a).inDays).toBe(-1); // truncation toward zero, like Duration.inDays
  });
});

describe('Reading.copyWith', () => {
  it('undefined keeps a field, null clears it (unlike Dart ??, documented)', () => {
    const r = new Reading(d('2026-01-01T00:00:00.000'), null, ReadingTime.fromMilliSeconds(60_000));
    const finished = r.copyWith({ finishDate: d('2026-01-05T00:00:00.000') });
    expect(finished.startDate).toBe(r.startDate);
    expect(finished.finishDate?.toIso8601String()).toBe('2026-01-05T00:00:00.000');
    expect(finished.customReadingTime).toBe(r.customReadingTime);
    expect(r.copyWith({ customReadingTime: null }).customReadingTime).toBeNull();
  });
});

describe('latest start / finish date (helpers.dart:77-100)', () => {
  it('max by isAfter; equal dates keep the later reading; null without dates', () => {
    const early = d('2020-01-01T00:00:00.000');
    const late = d('2021-06-01T00:00:00.000');
    const b = book('x', [
      new Reading(early, late),
      new Reading(late, null),
      new Reading(null, early),
    ]);
    expect(getLatestStartDate(b)).toBe(b.readings.find((r) => r.startDate === late)?.startDate);
    expect(getLatestFinishDate(b)?.toIso8601String()).toBe(late.toIso8601String());
    expect(getLatestStartDate(book('none'))).toBeNull();
    expect(getLatestFinishDate(book('unfinished', [new Reading(early, null)]))).toBeNull();
    const tie1 = d('2022-01-01T00:00:00.000');
    const tie2 = d('2022-01-01T00:00:00.000');
    expect(getLatestStartDate(book('tie', [new Reading(tie1), new Reading(tie2)]))).toBe(tie2);
  });
});

describe('bulk publisher and soft delete (one lock, one transaction, one event)', () => {
  it('change only their field, never date_modified', async () => {
    const lib = await memoryLibrary();
    const repo = new Repository(lib);
    const ids = await repo.insertBooks([book('a'), book('b'), book('c')]);
    const events: string[] = [];
    lib.events.subscribe((e) => events.push(e.kind));
    await repo.bulkUpdateBookPublisher(new Set([ids[0]!, ids[1]!]), 'New Pub');
    await repo.bulkSetDeleted(new Set([ids[1]!, ids[2]!]), true);
    const all = await repo.getAllBooks();
    expect(all.map((b) => [b.title, b.publisher, b.deleted])).toEqual([
      ['a', 'New Pub', false],
      ['b', 'New Pub', true],
      ['c', null, true],
    ]);
    expect(all.every((b) => b.dateModified.toIso8601String() === '2026-01-01T00:00:00.000')).toBe(
      true,
    );
    expect(events).toEqual(['books', 'books']);
    await repo.bulkSetDeleted(new Set([ids[1]!]), false);
    expect((await repo.getDeletedBooks()).map((b) => b.title)).toEqual(['c']);
  });
});

describe('bulk ops roll back as a whole (review nit)', () => {
  it('a failure after the first update changes nothing and emits no event', async () => {
    const { asyncDb } = await import('../helpers/library');
    const lib = await memoryLibrary();
    const ids = await new Repository(lib).insertBooks([book('a'), book('b')]);
    const failing = new Repository({ ...lib, db: asyncDb(lib.sql, { failAfterStatements: 1 }) });
    const events: string[] = [];
    lib.events.subscribe((e) => events.push(e.kind));
    await expect(failing.bulkUpdateBookPublisher(new Set(ids), 'P')).rejects.toThrow();
    await expect(failing.bulkSetDeleted(new Set(ids), true)).rejects.toThrow();
    const all = await new Repository(lib).getAllBooks();
    expect(all.map((b) => [b.publisher, b.deleted])).toEqual([
      [null, false],
      [null, false],
    ]);
    expect(events).toEqual([]);
  });
});

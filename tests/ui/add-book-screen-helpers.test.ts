// P2-10: the pure helpers of the add / edit screen (dates, cover size, reading time input, tags).
import { describe, expect, it } from 'vitest';
import { DartDateTime } from '../../src/model/dart-date-time';
import { fromDateInputValue, toDateInputValue } from '../../src/ui/add-book-screen/reading-dates';
import { readingTimeFromInput } from '../../src/ui/add-book-screen/reading-time-input';
import { scaledSize } from '../../src/ui/add-book-screen/resize-cover';
import { selectedTags } from '../../src/ui/add-book-screen/selected-tags';

describe('reading dates (decision 9)', () => {
  it('writes the wall-clock day, not the instant', () => {
    expect(toDateInputValue(DartDateTime.parse('2026-03-05T23:59:59.999'))).toBe('2026-03-05');
    expect(toDateInputValue(DartDateTime.utc(2026, 3, 5, 23))).toBe('2026-03-05');
    expect(toDateInputValue(null)).toBe('');
  });

  it('pads years and accepts dates outside 1970..today (no min/max)', () => {
    expect(toDateInputValue(DartDateTime.parse('0999-01-02T00:00:00.000'))).toBe('0999-01-02');
    expect(toDateInputValue(DartDateTime.parse('1950-06-07T00:00:00.000'))).toBe('1950-06-07');
    expect(toDateInputValue(DartDateTime.parse('2999-06-07T00:00:00.000'))).toBe('2999-06-07');
    expect(fromDateInputValue('1950-06-07', null)?.toIso8601String()).toBe(
      '1950-06-07T00:00:00.000',
    );
    expect(fromDateInputValue('2999-06-07', null)?.toIso8601String()).toBe(
      '2999-06-07T00:00:00.000',
    );
  });

  it('shows nothing for a year the input cannot write', () => {
    expect(toDateInputValue(DartDateTime.parse('-0100-01-01T00:00:00.000'))).toBe('');
  });

  it('converts through DartDateTime.local (midnight)', () => {
    const date = fromDateInputValue('2026-03-05', null)!;
    expect(date.isUtc).toBe(false);
    expect([date.year, date.month, date.day, date.hour, date.minute]).toEqual([2026, 3, 5, 0, 0]);
  });

  it('gives back the stored date untouched while its day is unchanged', () => {
    const imported = DartDateTime.parse('2026-01-22T11:53:02.537254');
    expect(fromDateInputValue('2026-01-22', imported)).toBe(imported);
    const utc = DartDateTime.parse('2026-01-22T11:53:02Z');
    expect(fromDateInputValue('2026-01-22', utc)).toBe(utc);
    expect(fromDateInputValue('2026-01-23', imported)?.toIso8601String()).toBe(
      '2026-01-23T00:00:00.000',
    );
  });

  it('clears on empty text and ignores incomplete or impossible text', () => {
    const date = DartDateTime.parse('2026-01-22T00:00:00.000');
    expect(fromDateInputValue('', date)).toBeNull();
    expect(fromDateInputValue('2026-01', date)).toBeNull();
    expect(fromDateInputValue('2026-13-01', null)).toBeNull();
    expect(fromDateInputValue('2026-01-32', null)).toBeNull();
  });
});

describe('cover size (decision 4)', () => {
  it('scales the longer side down to 1024 and never up', () => {
    expect(scaledSize(2048, 1024)).toEqual({ width: 1024, height: 512 });
    expect(scaledSize(1000, 3000)).toEqual({ width: 341, height: 1024 });
    expect(scaledSize(800, 600)).toEqual({ width: 800, height: 600 });
    expect(scaledSize(1024, 1024)).toEqual({ width: 1024, height: 1024 });
    expect(scaledSize(10000, 1)).toEqual({ width: 1024, height: 1 });
  });
});

describe('custom reading time input (reading_row.dart:_changeReadingTime)', () => {
  it('stores nothing when every part is zero or empty', () => {
    expect(readingTimeFromInput('', '', '')).toBeNull();
    expect(readingTimeFromInput('0', '00', '0')).toBeNull();
  });

  it('keeps the typed parts', () => {
    const time = readingTimeFromInput('1', '', '90')!;
    expect([time.days, time.hours, time.minutes]).toEqual([1, 0, 90]);
    expect(time.milliSeconds).toBe((24 * 60 + 90) * 60 * 1000);
    expect(time.format()).toBe('1 day 90 minutes');
  });
});

describe('selected tags order', () => {
  it('sorts by lower case without diacritics, like Dart', () => {
    expect(selectedTags('zeta|||||Éclair|||||alpha|||||Beta')).toEqual([
      'alpha',
      'Beta',
      'Éclair',
      'zeta',
    ]);
    expect(selectedTags(null)).toEqual([]);
  });
});

import { describe, expect, it } from 'vitest';
import {
  currentRun,
  estimatedFinish,
  readingPosition,
  withProgress,
} from '../../src/logic/progress';
import { DartDateTime } from '../../src/model/dart-date-time';
import { parseProgress, progressToString } from '../../src/model/progress-entry';
import { Reading } from '../../src/model/reading';

const d = (day: string) => DartDateTime.parse(`${day}T00:00:00.000`);
const at = (day: string) => new Date(`${day}T15:00:00`);
const book = (
  progress: string,
  readings: [start: string | null, finish: string | null][] = [],
  pages: number | null = 200,
) => ({
  progress: parseProgress(progress),
  readings: readings.map(([s, f]) => new Reading(s ? d(s) : null, f ? d(f) : null)),
  pages,
});
const iso = (date: DartDateTime | null) => date?.toIso8601String().slice(0, 10) ?? null;

describe('the stored log', () => {
  it('is written as it was read', () => {
    const raw = '2026-12-01|10;2026-12-02|45%;2026-12-03|end;2026-12-04|0';
    expect(progressToString(parseProgress(raw))).toBe(raw);
    expect(progressToString([])).toBeNull();
  });

  it('leaves out what is damaged', () => {
    expect(
      parseProgress('x;2026-02-30|5;2026-12-01|101%;2026-12-01|-4;2026-12-02|7;2026-12-03|'),
    ).toEqual([{ day: '2026-12-02', unit: 'page', value: 7 }]);
    expect(parseProgress(null)).toEqual([]);
    expect(parseProgress(12)).toEqual([]);
  });
});

describe('readingPosition', () => {
  it('gives the page and a whole percentage that is 100 only at the end', () => {
    expect(readingPosition(book('2026-12-01|199'))).toEqual({ page: 199, percent: 99 });
    expect(readingPosition(book('2026-12-01|200'))).toEqual({ page: 200, percent: 100 });
    expect(readingPosition(book('2026-12-01|29', [], 100))).toEqual({ page: 29, percent: 29 });
  });

  it('works without pages, and with fewer pages than before', () => {
    expect(readingPosition(book('2026-12-01|50', [], null))).toEqual({ page: 50, percent: null });
    expect(readingPosition(book('2026-12-01|40%', [], null))).toEqual({ page: null, percent: 40 });
    expect(readingPosition(book('2026-12-01|300'))).toEqual({ page: 300, percent: 100 });
    expect(readingPosition(book(''))).toBeNull();
  });
});

describe('a book read more than once', () => {
  it('forgets the progress of a reading that was finished', () => {
    expect(currentRun(book('2026-01-05|150', [['2026-01-01', '2026-01-10']]))).toEqual([]);
  });

  it('keeps it when the finished reading is an earlier one', () => {
    const again = book('2026-12-05|60', [
      ['2026-12-01', null],
      ['2020-01-01', '2020-02-01'],
    ]);
    expect(readingPosition(again)?.page).toBe(60);
  });

  it('starts a new run after the finish', () => {
    const before = book('2026-01-05|150', [
      ['2026-12-01', null],
      ['2026-01-01', '2026-01-10'],
    ]);
    const progress = withProgress(before, { unit: 'page', value: 12 }, at('2026-12-02'));
    expect(progressToString(progress)).toBe('2026-01-05|150;2026-01-10|end;2026-12-02|12');
    const after = { ...before, progress };
    expect(readingPosition(after)?.page).toBe(12);
    // The next update continues it.
    expect(
      progressToString(withProgress(after, { unit: 'page', value: 30 }, at('2026-12-03'))),
    ).toBe('2026-01-05|150;2026-01-10|end;2026-12-02|12;2026-12-03|30');
  });

  it('starts anew when the finish was put back to a day before the last entry', () => {
    // Finished on the 11th or later, corrected to the 10th, begun again in December.
    const readings: [string, string | null][] = [
      ['2026-12-01', null],
      ['2026-01-01', '2026-01-10'],
    ];
    for (const log of [
      '2026-01-05|150;2026-01-11|190',
      '2026-01-11|190',
      '2026-01-13|200',
      '2026-01-13|100%',
    ]) {
      const lastDay = log.slice(log.lastIndexOf(';') + 1, log.lastIndexOf('|'));
      const again = book(log, readings);
      expect(currentRun(again), log).toEqual([]);
      const progress = withProgress(again, { unit: 'page', value: 100 }, at('2026-12-05'));
      expect(progressToString(progress)).toBe(`${log};${lastDay}|end;2026-12-05|100`);
      const noted = { ...again, progress };
      expect(readingPosition(noted)?.page).toBe(100);
      expect(iso(estimatedFinish(noted, at('2026-12-05')))).toBe('2026-12-10');
    }
    // Until it is begun again, it is still the reading that was corrected.
    expect(currentRun(book('2026-01-11|200', [['2026-01-01', '2026-01-10']]))).toHaveLength(1);
  });

  it('goes on where it was when a book is only taken up again', () => {
    // Read once long ago; the second time given up on page 60, and begun again later.
    const resumed = book('2026-11-05|60', [
      ['2026-12-01', null],
      ['2020-01-01', '2020-02-01'],
    ]);
    expect(readingPosition(resumed)?.page).toBe(60);
  });

  it('shows an update made on the day of a finish that was a mistake', () => {
    const same = book('', [['2026-12-01', '2026-12-24']]);
    const progress = withProgress(same, { unit: 'page', value: 40 }, at('2026-12-24'));
    const after = { ...same, progress };
    expect(readingPosition(after)?.page).toBe(40);
    const later = withProgress(after, { unit: 'page', value: 50 }, at('2026-12-24'));
    expect(progressToString(later)).toBe('2026-12-24|end;2026-12-24|50');
  });
});

describe('withProgress', () => {
  it('keeps one entry a day, the last one', () => {
    const one = withProgress(book('2026-12-23|10'), { unit: 'page', value: 20 }, at('2026-12-24'));
    const two = withProgress(
      { ...book(''), progress: one },
      { unit: 'percent', value: 15 },
      at('2026-12-24'),
    );
    expect(progressToString(two)).toBe('2026-12-23|10;2026-12-24|15%');
  });

  it('stays in order when the clock was set back', () => {
    const progress = withProgress(
      book('2026-12-24|10'),
      { unit: 'page', value: 20 },
      at('2026-12-20'),
    );
    expect(progressToString(progress)).toBe('2026-12-24|20');
  });
});

describe('estimatedFinish', () => {
  const start = (day: string): [string, null][] => [[day, null]];

  it('takes the pace since the start', () => {
    // 100 of 200 pages in 5 days (20 to 24): 5 more.
    const half = book('2026-12-24|100', start('2026-12-20'));
    expect(iso(estimatedFinish(half, at('2026-12-24')))).toBe('2026-12-29');
  });

  it('does not count a day that has just begun', () => {
    // The same pace, seen the next morning: nothing noted yet for the 25th, which can still be read.
    const half = book('2026-12-24|100', start('2026-12-20'));
    expect(iso(estimatedFinish(half, at('2026-12-25')))).toBe('2026-12-29');
  });

  it('counts days without reading once they are over', () => {
    const half = book('2026-12-24|100', start('2026-12-20'));
    expect(iso(estimatedFinish(half, at('2026-12-30')))).toBe('2027-01-08');
  });

  it('forgets a pause of long ago', () => {
    // 50 pages in June, then 100 in the last five days.
    const resumed = book('2026-06-10|50;2026-12-24|150', start('2026-06-01'));
    // 100 pages in the last 30 days: 15 days for the last 50.
    expect(iso(estimatedFinish(resumed, at('2026-12-24')))).toBe('2027-01-08');
  });

  it('counts the last 30 days only, also when the first note came long after the start', () => {
    // Page 50 after half a year, then 100 pages in four days.
    const late = book('2026-12-20|50;2026-12-24|150', start('2026-06-01'));
    expect(iso(estimatedFinish(late, at('2026-12-24')))).toBe('2027-01-08');
    // One note says no more than the pace since the start: half of it in 78 days.
    const once = book('2026-12-24|100', start('2026-10-08'));
    expect(iso(estimatedFinish(once, at('2026-12-24')))).toBe('2027-03-12');
  });

  it('needs two entries without a start date', () => {
    expect(estimatedFinish(book('2026-12-24|100'), at('2026-12-24'))).toBeNull();
    expect(iso(estimatedFinish(book('2026-12-20|50;2026-12-22|100'), at('2026-12-22')))).toBe(
      '2026-12-26',
    );
  });

  it('says nothing when it cannot tell', () => {
    const from = start('2026-12-01');
    const today = at('2026-12-24');
    expect(estimatedFinish(book('', from), today)).toBeNull();
    expect(estimatedFinish(book('2026-12-24|0', from), today)).toBeNull();
    expect(estimatedFinish(book('2026-12-24|200', from), today)).toBeNull();
    expect(estimatedFinish(book('2026-12-24|50', from, null), today)).toBeNull();
    // One page in 24 days: years away.
    expect(estimatedFinish(book('2026-12-24|1', from), today)).toBeNull();
    // Went back.
    expect(estimatedFinish(book('2026-12-20|90;2026-12-24|40'), today)).toBeNull();
  });

  it('mixes pages and percentages', () => {
    const mixed = book('2026-12-20|25%;2026-12-22|100');
    expect(iso(estimatedFinish(mixed, at('2026-12-22')))).toBe('2026-12-26');
  });
});

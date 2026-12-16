// P2-9: the readings text rules of book_status_detail.dart, in several time zones.
import { afterEach, describe, expect, it } from 'vitest';
import { DartDateTime } from '../../src/model/dart-date-time';
import { Reading } from '../../src/model/reading';
import { ReadingTime } from '../../src/model/reading-time';
import {
  finishedReadingCount,
  readingDays,
  readingLine,
  readingLineText,
  readTimesText,
} from '../../src/ui/book-screen/reading-text';

const d = (iso: string) => DartDateTime.parse(iso);
const originalTz = process.env.TZ;
afterEach(() => {
  if (originalTz === undefined) delete process.env.TZ;
  else process.env.TZ = originalTz;
});

describe('readingDays: finish.difference(start).inDays + 1', () => {
  it('counts both end days', () => {
    process.env.TZ = 'UTC';
    expect(
      readingDays(new Reading(d('2026-01-01T00:00:00.000'), d('2026-01-09T00:00:00.000'))),
    ).toBe(9);
    expect(
      readingDays(new Reading(d('2026-01-01T00:00:00.000'), d('2026-01-01T00:00:00.000'))),
    ).toBe(1);
  });

  it('truncates the instant difference, so a spring-forward day is short (Dart parity)', () => {
    // US clocks jump forward on 2026-03-08: Mar 8 00:00 → Mar 9 00:00 is only 23 hours.
    process.env.TZ = 'America/New_York';
    expect(
      readingDays(new Reading(d('2026-03-08T00:00:00.000'), d('2026-03-09T00:00:00.000'))),
    ).toBe(1);
    // Crossing the change inside a longer reading loses the hour at the end: 6 x 24 h - 1 h.
    expect(
      readingDays(new Reading(d('2026-03-05T00:00:00.000'), d('2026-03-11T00:00:00.000'))),
    ).toBe(6);
    // Before the change the same span is a full 7 days.
    expect(
      readingDays(new Reading(d('2026-02-05T00:00:00.000'), d('2026-02-11T00:00:00.000'))),
    ).toBe(7);
  });

  it('gains nothing in autumn (25 h day)', () => {
    process.env.TZ = 'America/New_York';
    expect(
      readingDays(new Reading(d('2026-11-01T00:00:00.000'), d('2026-11-02T00:00:00.000'))),
    ).toBe(2);
  });

  it('is null unless both dates exist', () => {
    expect(readingDays(new Reading(d('2026-01-01T00:00:00.000')))).toBeNull();
    expect(readingDays(new Reading())).toBeNull();
  });
});

describe('readingLine', () => {
  it('start - finish with day count, singular and plural', () => {
    process.env.TZ = 'UTC';
    const one = readingLine(
      new Reading(d('2026-01-01T00:00:00.000'), d('2026-01-01T12:00:00.000')),
    )!;
    expect(readingLineText(one)).toBe('January 1, 2026 - January 1, 2026 (1 day)');
    const two = readingLine(
      new Reading(d('2026-01-01T00:00:00.000'), d('2026-01-02T00:00:00.000')),
    )!;
    expect(readingLineText(two)).toBe('January 1, 2026 - January 2, 2026 (2 days)');
  });

  it("a finish before the start prints Dart's 0 or negative days", () => {
    process.env.TZ = 'UTC';
    const line = readingLine(
      new Reading(d('2026-01-05T00:00:00.000'), d('2026-01-04T00:00:00.000')),
    )!;
    expect(line.suffix).toBe('(0 days)');
  });

  it('custom reading time replaces the day count, also for finish-only readings', () => {
    const custom = ReadingTime.toMilliSeconds(1, 0, 5);
    expect(
      readingLineText(
        readingLine(
          new Reading(d('2026-01-01T00:00:00.000'), d('2026-01-09T00:00:00.000'), custom),
        )!,
      ),
    ).toBe('January 1, 2026 - January 9, 2026 (1 day 5 minutes)');
    expect(
      readingLineText(readingLine(new Reading(null, d('2026-01-09T00:00:00.000'), custom))!),
    ).toBe('Finished January 9, 2026 (1 day 5 minutes)');
  });

  it('finish only, start only, empty', () => {
    expect(readingLineText(readingLine(new Reading(null, d('2026-05-02T00:00:00.000')))!)).toBe(
      'Finished May 2, 2026',
    );
    expect(readingLineText(readingLine(new Reading(d('2026-05-02T00:00:00.000')))!)).toBe(
      'Started May 2, 2026',
    );
    expect(readingLine(new Reading())).toBeNull();
    // A custom time alone has no dates: Dart shows nothing.
    expect(readingLine(new Reading(null, null, ReadingTime.toMilliSeconds(1, 0, 0)))).toBeNull();
  });
});

describe('Read N times (decision 5: finished readings only)', () => {
  const finished = new Reading(null, d('2026-01-09T00:00:00.000'));
  const started = new Reading(d('2026-01-09T00:00:00.000'));
  it('counts readings with a finish date', () => {
    expect(finishedReadingCount([finished, started, new Reading(), finished])).toBe(2);
    expect(readTimesText([finished, started, new Reading(), finished])).toBe('Read 2 times');
    expect(readTimesText([finished, finished, finished])).toBe('Read 3 times');
  });
  it('shows nothing for zero or one finished reading', () => {
    expect(readTimesText([])).toBeNull();
    expect(readTimesText([finished, started, started])).toBeNull();
  });
});

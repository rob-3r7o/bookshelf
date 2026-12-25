import { describe, expect, it } from 'vitest';
import {
  dayOf,
  daysFrom,
  HISTORY_DAYS,
  lastDay,
  movementOf,
  parseHistory,
  withToday,
  type ChartDays,
} from '../../../scripts/discover/history';

const TODAY = '2026-12-25';
/** The day so many days before today. */
const ago = (days: number) => dayOf(Date.parse(TODAY) - days * 86_400_000);
/** Books 1 to `length`, with some of them moved: `{ 7: 2 }` puts book 7 on place 2. */
function chart(length: number, moved: Record<string, number> = {}): string[] {
  const books = Array.from({ length }, (_, i) => String(i + 1)).filter((id) => !(id in moved));
  for (const [id, place] of Object.entries(moved).sort(([, a], [, b]) => a - b))
    books.splice(place - 1, 0, id);
  return books;
}

describe('days', () => {
  it('are those of UTC, whatever the hour', () => {
    expect(dayOf(Date.UTC(2026, 11, 25, 23, 59, 59, 999))).toBe('2026-12-25');
    expect(dayOf(Date.UTC(2026, 11, 26))).toBe('2026-12-26');
  });

  it('are counted over months, years and clock changes', () => {
    expect(daysFrom('2026-12-25', '2027-01-01')).toBe(7);
    expect(daysFrom('2028-02-28', '2028-03-01')).toBe(2);
    expect(daysFrom('2027-03-27', '2027-03-29')).toBe(2);
    expect(daysFrom('2026-12-25', '2026-12-24')).toBe(-1);
  });
});

describe('the history', () => {
  const history = { format: 1, charts: { it: { [ago(1)]: ['1', '2+3'] }, us: {} } };

  it('is read as it was written', () => {
    expect(parseHistory(JSON.stringify(history))).toEqual(history);
    expect(lastDay(parseHistory(JSON.stringify(history))!)).toBe(ago(1));
    expect(lastDay({ format: 1, charts: {} })).toBeNull();
  });

  it('forgets countries that are not offered any more', () => {
    const more = { ...history, charts: { ...history.charts, zz: { [ago(1)]: ['1'] } } };
    expect(parseHistory(JSON.stringify(more))).toEqual(history);
  });

  it.each([
    ['nothing', ''],
    ['half of it', JSON.stringify(history).slice(0, -5)],
    ['a page', '<!doctype html><title>Sorry</title>'],
    ['another format', JSON.stringify({ ...history, format: 2 })],
    ['a list', '[]'],
    ['no charts', '{"format":1}'],
    ['a day that is none', '{"format":1,"charts":{"it":{"2026-13-01":["1"]}}}'],
    ['a chart that is none', '{"format":1,"charts":{"it":{"2026-12-24":"1"}}}'],
    ['a book that is none', '{"format":1,"charts":{"it":{"2026-12-24":["1","../2"]}}}'],
  ])('is refused when it is %s', (_, text) => expect(parseHistory(text)).toBeNull());

  it('takes today in, once, and forgets what is too old', () => {
    let days: ChartDays = {};
    for (let n = 30; n >= 0; n--) days = withToday(days, ago(n), [String(n)]);
    expect(Object.keys(days)).toHaveLength(HISTORY_DAYS);
    expect(Object.keys(days)[0]).toBe(ago(20));
    const again = withToday(days, TODAY, ['99']);
    expect(Object.keys(again)).toEqual(Object.keys(days));
    expect(again[TODAY]).toEqual(['99']);
    expect(again[ago(1)]).toEqual(['1']);
  });
});

describe('what the days before say about today', () => {
  it('nothing on the first day', () => {
    expect(movementOf({}, TODAY, chart(3))).toEqual({
      known: 0,
      was: [null, null, null],
      days: [1, 1, 1],
      climbing: [],
    });
  });

  it('on the second what has climbed since yesterday', () => {
    const second = movementOf({ [ago(1)]: chart(100) }, TODAY, chart(99, { 50: 1, 701: 20 }));
    expect(second).toMatchObject({ known: 1, climbing: [0, 19] });
    expect(second.was.slice(0, 3)).toEqual([50, 1, 2]);
    expect(second.was[19]).toBeNull();
    expect(second.days.slice(17, 21)).toEqual([2, 2, 1, 2]);
  });

  it('compares with a week ago, before that with the oldest day', () => {
    const days: Record<string, string[]> = {};
    for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9]) {
      // The book was on place 10 + n, n days ago: the day after the compared one was a better one.
      days[ago(n)] = chart(100, { 90: 10 + n });
      const { known, was } = movementOf(days, TODAY, chart(100, { 90: 1 }));
      const age = Math.min(n, 7);
      expect([known, was[0]], `${n} days`).toEqual([age, 10 + (age < 4 ? age : age - 1)]);
    }
  });

  it('does not take a book for a new one that was only missing on one day', () => {
    const days = {
      [ago(6)]: chart(100, { 701: 31 }),
      [ago(7)]: chart(100),
      [ago(8)]: chart(100, { 701: 30, 702: 90 }),
      // These are too far from it to count.
      [ago(5)]: chart(100, { 703: 10 }),
      [ago(9)]: chart(100, { 703: 10 }),
    };
    const now = chart(97, { 701: 28, 702: 29, 703: 30 });
    const { known, was, climbing } = movementOf(days, TODAY, now);
    expect(known).toBe(7);
    expect([was[27], was[28], was[29]]).toEqual([30, 90, null]);
    expect(climbing.map((at) => now[at])).toEqual(['703', '702']);
  });

  it('does not let a later day hide in the first days what climbed since', () => {
    for (const known of [2, 3]) {
      const days = {
        [ago(known - 1)]: chart(100, { 90: 1 }),
        [ago(known)]: chart(100, { 90: 70 }),
      };
      const now = movementOf(days, TODAY, chart(100, { 90: 1 }));
      expect(now).toMatchObject({ known, climbing: [0] });
      expect(now.was[0]).toBe(70);
    }
  });

  it.each([
    [[1], 1],
    [[1, 2], 2],
    [[1, 6, 9], 6],
    [[1, 6, 8], 8],
    [[1, 3, 13], 3],
    // Three weeks ago is too far, so yesterday is the only one.
    [[1, 20], 1],
    [[16, 20], 0],
  ])('with runs %j days ago compares with %i', (ages, known) => {
    const days = Object.fromEntries(ages.map((age) => [ago(age), chart(100)]));
    expect(movementOf(days, TODAY, chart(100)).known).toBe(known);
  });

  it('does not count today', () => {
    const days = { [ago(7)]: chart(100), [TODAY]: chart(100, { 50: 1 }) };
    const once = movementOf(days, TODAY, chart(100, { 60: 1 }));
    expect(once).toEqual(movementOf({ [ago(7)]: chart(100) }, TODAY, chart(100, { 60: 1 })));
    expect(once.was[0]).toBe(60);
  });

  it('counts the days in the chart up to the last break', () => {
    // Book 5 is not in the chart of four days ago.
    const days = Object.fromEntries([1, 2, 3, 4, 5].map((n) => [ago(n), chart(10)]));
    days[ago(4)] = days[ago(4)]!.filter((id) => id !== '5');
    const { days: inChart } = movementOf(days, TODAY, [...chart(10), '77']);
    expect(inChart).toEqual([6, 6, 6, 6, 4, 6, 6, 6, 6, 6, 1]);
  });

  it('takes a few days without a run for no break, but not many', () => {
    const runs = (...ages: number[]) => Object.fromEntries(ages.map((n) => [ago(n), chart(10)]));
    expect(movementOf(runs(3, 4, 7), TODAY, chart(1)).days).toEqual([8]);
    expect(movementOf(runs(4, 5), TODAY, chart(1)).days).toEqual([1]);
    expect(movementOf(runs(1, 5), TODAY, chart(1)).days).toEqual([2]);
  });

  it('knows a book by any of its editions', () => {
    const days = { [ago(7)]: ['1', '2+3', '4'], [ago(6)]: ['1', '3', '2'] };
    // Today the other edition is the better one, or both are there.
    expect(movementOf({ [ago(7)]: days[ago(7)]! }, TODAY, ['3']).was).toEqual([2]);
    expect(movementOf({ [ago(6)]: days[ago(6)]! }, TODAY, ['9+2+3']).was).toEqual([2]);
  });
});

describe('climbing', () => {
  /** The places, from 1, of what climbs from last week's to today's chart. */
  const climbing = (then: string[], now: string[]) =>
    movementOf({ [ago(7)]: then }, TODAY, now).climbing.map((at) => [now[at], at + 1]);

  it('is not said of what stays, falls, or moves a little', () => {
    expect(climbing(chart(100), chart(100))).toEqual([]);
    // Book 12 comes from 12 to 8: four places. Book 13 from 13 to 8: five.
    expect(climbing(chart(100), chart(100, { 12: 8 }))).toEqual([]);
    expect(climbing(chart(100), chart(100, { 13: 8 }))).toEqual([['13', 8]]);
  });

  it('counts for more at the top than the same way further down', () => {
    expect(climbing(chart(100), chart(100, { 12: 2, 60: 50 }))).toEqual([
      ['12', 2],
      ['60', 50],
    ]);
    // From 20 to 10 is as much as from 80 to 40; then the higher place comes first.
    expect(climbing(chart(100), chart(100, { 20: 10, 80: 40 }))).toEqual([
      ['20', 10],
      ['80', 40],
    ]);
  });

  it('has the new ones, which come from below the last place', () => {
    expect(climbing(chart(100), chart(98, { 701: 3, 702: 55, 40: 20 }))).toEqual([
      ['701', 3],
      ['40', 20],
      ['702', 55],
    ]);
    // In a chart of ten, not to be there says less.
    expect(climbing(chart(10), chart(20, { 701: 5, 702: 15 }))).toEqual([['701', 5]]);
  });

  it('begins at place 60, and has 40 books at most', () => {
    expect(climbing(chart(100), chart(100, { 90: 61 }))).toEqual([]);
    expect(climbing(chart(100), chart(100, { 90: 60 }))).toEqual([['90', 60]]);
    const allNew = Array.from({ length: 100 }, (_, i) => String(i + 501));
    expect(climbing(chart(100), allNew)).toEqual(allNew.slice(0, 40).map((id, i) => [id, i + 1]));
  });
});

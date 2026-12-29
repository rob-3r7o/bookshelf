// Short ways to write books for the merge tests.
import { BookStatus } from '../../../src/core/constants/enums/book-status';
import { Book, sortReadings, type BookInit } from '../../../src/model/book';
import { DartDateTime } from '../../../src/model/dart-date-time';
import { Reading } from '../../../src/model/reading';
import { parseProgress } from '../../../src/model/progress-entry';

/** A day of January 2026. */
export const day = (n: number): DartDateTime => DartDateTime.local(2026, 1, n);
export const uuid = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
/** Valid ISBNs, numbered. */
export function isbn(n: number): string {
  const body = `978${String(n).padStart(9, '0')}`;
  const sum = [...body].reduce((s, d, i) => s + Number(d) * (i % 2 === 0 ? 1 : 3), 0);
  return body + String((10 - (sum % 10)) % 10);
}

let nextId = 1;
export function book(init: Partial<BookInit> & { changed?: number } = {}): Book {
  const { changed = 1, ...rest } = init;
  return new Book({
    id: nextId++,
    title: 'Dune',
    author: 'Frank Herbert',
    status: BookStatus.read,
    readings: [],
    dateAdded: day(1),
    dateModified: day(changed),
    ...rest,
  });
}

/** `1-5` is from the 1st to the 5th, `1-` was not finished. */
export const readings = (...texts: string[]): Reading[] =>
  sortReadings(
    texts.map((text) => {
      const [start, finish] = text.split('-');
      return new Reading(start ? day(Number(start)) : null, finish ? day(Number(finish)) : null);
    }),
  );
export const readingTexts = (b: Book): string[] =>
  b.readings.map((r) => `${r.startDate?.day ?? ''}-${r.finishDate?.day ?? ''}`);

/** `3:50` is page 50 on the 3rd, `3:end` the end of a reading. */
export const progress = (...texts: string[]) =>
  parseProgress(
    texts
      .map((text) => {
        const [on, what] = text.split(':');
        return `2026-01-${on!.padStart(2, '0')}|${what}`;
      })
      .join(';'),
  );
export const progressTexts = (b: Pick<Book, 'progress'>): string[] =>
  b.progress.map(
    (e) =>
      `${Number(e.day.slice(8))}:${e.unit === 'end' ? 'end' : e.value}${e.unit === 'percent' ? '%' : ''}`,
  );

export const quote = (
  text: string,
  page: number | null = null,
  added = '2026-01-01T10:00:00Z',
) => ({
  text,
  page,
  added,
});

/** Numbers that are the same for the same seed. */
export function random(seed: number) {
  let state = seed;
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
  const below = (n: number) => Math.floor(next() * n);
  const pick = <T>(list: readonly T[]): T => list[below(list.length)]!;
  return { below, pick, chance: (p: number) => next() < p };
}
export type Random = ReturnType<typeof random>;

/** `whole` has another entry for each of `parts`, which says all that this one says. */
export function hasEach(whole: readonly Reading[], parts: readonly Reading[]): boolean {
  const [first, ...others] = parts;
  if (!first) return true;
  const wanted = first.toString().split('|');
  return whole.some((r, at) => {
    const has = r.toString().split('|');
    return (
      wanted.every((part, i) => part === '' || part === has[i]) &&
      hasEach(
        whole.filter((_, i) => i !== at),
        others,
      )
    );
  });
}

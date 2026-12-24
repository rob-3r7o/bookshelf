// How far a reader got in a book, day by day (plans/phase-9.md contract 4). No Dart counterpart.
// Stored in `bs_progress` as `2026-12-24|120` (a page), `2026-12-24|45%` or `2026-12-24|end` (what
// follows belongs to another reading), joined by `;`, oldest first.

export interface ProgressEntry {
  /** Calendar day, `YYYY-MM-DD`. */
  readonly day: string;
  readonly unit: 'page' | 'percent' | 'end';
  /** The page or the percentage; 0 for `end`. */
  readonly value: number;
}

const ENTRY = /^(\d{4}-\d{2}-\d{2})\|(?:(\d{1,10})(%?)|end)$/;

/** Damaged entries are left out: they must not make a book unreadable. */
export function parseProgress(raw: unknown): readonly ProgressEntry[] {
  if (typeof raw !== 'string' || raw === '') return [];
  return raw.split(';').flatMap((part): ProgressEntry[] => {
    const match = ENTRY.exec(part);
    if (!match || !isDay(match[1]!)) return [];
    const [, day, digits, percent] = match;
    if (digits === undefined) return [{ day: day!, unit: 'end', value: 0 }];
    const value = Number(digits);
    if (percent === '') return [{ day: day!, unit: 'page', value }];
    return value <= 100 ? [{ day: day!, unit: 'percent', value }] : [];
  });
}

export function progressToString(entries: readonly ProgressEntry[]): string | null {
  if (entries.length === 0) return null;
  return entries
    .map(({ day, unit, value }) =>
      unit === 'end' ? `${day}|end` : `${day}|${value}${unit === 'percent' ? '%' : ''}`,
    )
    .join(';');
}

/** Days since 1970: in UTC every day has the same length. */
export const dayNumber = (day: string): number => Date.parse(`${day}T00:00:00Z`) / 86_400_000;
export const dayFromNumber = (n: number): string =>
  new Date(n * 86_400_000).toISOString().slice(0, 10);

function isDay(day: string): boolean {
  const n = dayNumber(day);
  return Number.isInteger(n) && dayFromNumber(n) === day;
}

/** The calendar day of a date as its own clock shows it (a `Date` in local time). */
export const dayOf = (
  date: Date | { readonly year: number; readonly month: number; readonly day: number },
): string => {
  const [y, m, d] =
    date instanceof Date
      ? [date.getFullYear(), date.getMonth() + 1, date.getDate()]
      : [date.year, date.month, date.day];
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
};

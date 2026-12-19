// Text helpers for lib/ui/book_screen/widgets/book_status_detail.dart: the readings list lines and
// the "Read N times" header.
import { formatDate } from '../../core/i18n/dates';
import { plural, t } from '../../core/i18n/en';
import type { Reading } from '../../model/reading';

/**
 * Days a reading took, exactly as Dart: `finish.difference(start).inDays + 1`. `difference` is an
 * instant difference truncated to whole days, so across a daylight-saving change (a 23 h day) two
 * consecutive calendar days count as "1 day" — Dart's behaviour, kept on purpose (plans/phase-2.md,
 * P2-9).
 */
export function readingDays(reading: Reading): number | null {
  if (reading.startDate === null || reading.finishDate === null) return null;
  return reading.finishDate.difference(reading.startDate).inDays + 1;
}

/** One line of the readings list: coloured dates (`dates`) plus the plain text around them. */
export interface ReadingLine {
  /** Text before the dates ("Finished", "Started"), empty for a start - finish range. */
  prefix: string;
  /** `start - finish`, the finish date, or the start date. */
  dates: string;
  /** "(9 days)" / "(1 day 2 hours)" or ''. */
  suffix: string;
}

/**
 * Dart `_buildStartAndFinishDates`: start+finish → "start - finish (N days)"; finish only →
 * "Finished date" (+ custom time); start only → "Started date"; nothing → no line (null).
 * A custom reading time replaces the day count.
 */
export function readingLine(reading: Reading): ReadingLine | null {
  const { startDate, finishDate, customReadingTime } = reading;
  const custom = customReadingTime ? `(${customReadingTime.format()})` : null;
  if (startDate !== null && finishDate !== null) {
    const days = readingDays(reading)!;
    return {
      prefix: '',
      dates: `${formatDate(startDate)} - ${formatDate(finishDate)}`,
      suffix: custom ?? `(${plural('day', days)})`,
    };
  }
  if (finishDate !== null) {
    return {
      prefix: t('finished_on_date'),
      dates: formatDate(finishDate),
      suffix: custom ?? '',
    };
  }
  if (startDate !== null) {
    return { prefix: t('started_on_date'), dates: formatDate(startDate), suffix: '' };
  }
  return null;
}

export const readingLineText = (line: ReadingLine): string =>
  [line.prefix, line.dates, line.suffix].filter((part) => part !== '').join(' ');

/** Readings that have a finish date. Decision 5: "Read N times" counts these (Dart showed all). */
export const finishedReadingCount = (readings: readonly Reading[]): number =>
  readings.filter((r) => r.finishDate !== null).length;

/** The "Read N times" header: only when more than one reading is finished, else null. */
export function readTimesText(readings: readonly Reading[]): string | null {
  const n = finishedReadingCount(readings);
  return n > 1 ? plural('read_x_times', n) : null;
}

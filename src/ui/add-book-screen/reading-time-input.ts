// Part of the port of lib/ui/add_book_screen/widgets/reading_row.dart (`_changeReadingTime`).
import { ReadingTime } from '../../model/reading-time';

/** `reading_row.dart:_changeReadingTime`: the time to store, or null when nothing is entered. */
export function readingTimeFromInput(days: string, hours: string, minutes: string) {
  const d = Number.parseInt(days, 10) || 0;
  const h = Number.parseInt(hours, 10) || 0;
  const m = Number.parseInt(minutes, 10) || 0;
  return d !== 0 || h !== 0 || m !== 0 ? ReadingTime.toMilliSeconds(d, h, m) : null;
}

// Port of the date and time text Openreads builds with `dateFormat` (main.dart:380,
// `DateFormat.yMMMMd(locale)`) and `'${d.hour}:${d.minute.toString().padLeft(2, '0')}'`
// (book_card_list.dart:153, book_detail_date_added_updated.dart:42).
import type { DartDateTime } from '../../model/dart-date-time';

const dateFormat = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' });

/**
 * Dart `dateFormat.format(date)`, e.g. "December 15, 2026". Uses the wall-clock fields of the
 * value (as Dart does for a local DateTime), so the browser's time zone never shifts the day.
 */
export function formatDate(date: DartDateTime): string {
  const d = new Date(0);
  d.setUTCFullYear(date.year, date.month - 1, date.day);
  return dateFormat.format(d);
}

/**
 * Dart `'${d.hour}:${d.minute.toString().padLeft(2, '0')}'`: 24-hour clock, hour not padded
 * ("9:05", "23:30"). Dart's "Modified on" label forgot the minute padding (`:66`, giving "9:5");
 * Bookshelf pads it like "Added on" (documented deviation).
 */
export function formatTime(date: DartDateTime): string {
  return `${date.hour}:${String(date.minute).padStart(2, '0')}`;
}

/** `'${dateFormat.format(d)} ${time}'` as shown for "Added on" / "Modified on". */
export function formatDateTime(date: DartDateTime): string {
  return `${formatDate(date)} ${formatTime(date)}`;
}

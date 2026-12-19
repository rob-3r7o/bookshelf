// Reading dates in the form (plans/phase-2.md, decision 9). Part of the port of
// lib/ui/add_book_screen/widgets/reading_row.dart (the date pickers): the form uses the browser's
// native date input, with no minimum or maximum, so imported dates outside 1970..today stay
// editable (Dart's picker range is not enforced). The value is converted through
// `DartDateTime.local` (midnight, wall-clock fields) like Dart's picker result, and a date the
// user did not change is kept exactly as stored (an imported timestamp with a time of day or a
// UTC marker is not rewritten).
import { DartDateTime } from '../../model/dart-date-time';

/** `YYYY-MM-DD` for an `<input type="date">`; '' when the year cannot be written in that format. */
export function toDateInputValue(date: DartDateTime | null): string {
  if (date === null || date.year < 1 || date.year > 275759) return '';
  const pad = (n: number, width: number) => String(n).padStart(width, '0');
  return `${pad(date.year, 4)}-${pad(date.month, 2)}-${pad(date.day, 2)}`;
}

const DATE_VALUE = /^(\d{4,6})-(\d\d)-(\d\d)$/;

/**
 * The date a date input's value stands for. '' clears the date; the stored date comes back
 * untouched when the text still names its day; anything that is not a complete date gives null
 * (the browser reports '' while the user is half way through typing).
 */
export function fromDateInputValue(
  text: string,
  current: DartDateTime | null,
): DartDateTime | null {
  if (text === '') return null;
  if (current !== null && toDateInputValue(current) === text) return current;
  const match = DATE_VALUE.exec(text);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])] as const;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  try {
    return DartDateTime.local(year, month, day);
  } catch {
    return null;
  }
}

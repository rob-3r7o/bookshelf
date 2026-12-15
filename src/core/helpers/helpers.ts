// Port of the text and date helpers in lib/core/helpers/helpers.dart (the UI helpers in that
// file are ported with their screens).
import type { Book } from '../../model/book';
import type { DartDateTime } from '../../model/dart-date-time';
import { DIACRITIC_REGISTRATIONS } from './diacritic-map';

const single = new Map<number, number>();
const multi = new Map<number, string>();
for (const [base, accents] of DIACRITIC_REGISTRATIONS) {
  for (let i = 0; i < accents.length; i++) {
    const unit = accents.charCodeAt(i);
    if (base.length === 1) single.set(unit, base.charCodeAt(0));
    else multi.set(unit, base);
  }
}

/** Dart `diacritic` 0.1.6 `removeDiacritics`: per UTF-16 code unit, like the Dart package. */
export function removeDiacritics(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const unit = text.charCodeAt(i);
    if (unit >= 0x0300 && unit <= 0x036f) continue; // combining diacritical marks
    const s = single.get(unit);
    if (s !== undefined) {
      out += String.fromCharCode(s);
      continue;
    }
    const m = multi.get(unit);
    out += m ?? String.fromCharCode(unit);
  }
  return out;
}

/** `normalizeForSearch`: lowercase, no accents, punctuation and symbols as spaces. */
export function normalizeForSearch(text: string): string {
  return removeDiacritics(text.toLowerCase())
    .replace(/[\p{P}\p{S}\s]+/gu, ' ')
    .trim();
}

const LEADING_ARTICLES = [
  'the',
  'a',
  'an',
  'der',
  'die',
  'das',
  'le',
  'la',
  'les',
  'el',
  'los',
  'las',
  'il',
  'lo',
  'gli',
];

/** `getTitleSortKey`. */
export function getTitleSortKey(title: string, ignoreArticles: boolean): string {
  const key = removeDiacritics(title.toLowerCase()).trim();
  if (!ignoreArticles) return key;
  // French and Italian l' is joined with the next word (L'Étranger)
  const elision = /^l['’]\s*/;
  if (elision.test(key)) return key.replace(elision, '');
  const firstSpace = key.indexOf(' ');
  if (firstSpace > 0 && LEADING_ARTICLES.includes(key.substring(0, firstSpace))) {
    return key.substring(firstSpace + 1).trimStart();
  }
  return key;
}

/** `reduce((v, e) => v.isAfter(e) ? v : e)`: on equal dates the later element wins, like Dart. */
function latest(dates: DartDateTime[]): DartDateTime | null {
  if (dates.length === 0) return null;
  return dates.reduce((value, element) => (value.isAfter(element) ? value : element));
}

/** `getLatestFinishDate`. */
export function getLatestFinishDate(book: Book): DartDateTime | null {
  return latest(book.readings.flatMap((r) => (r.finishDate ? [r.finishDate] : [])));
}

/** `getLatestStartDate`. */
export function getLatestStartDate(book: Book): DartDateTime | null {
  return latest(book.readings.flatMap((r) => (r.startDate ? [r.startDate] : [])));
}

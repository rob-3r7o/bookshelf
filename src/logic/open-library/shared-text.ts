// What another app shares with Bookshelf (the manifest's `share_target`, Android only): the page or
// the words of a book. The search is filled with its ISBN if there is one, else with its title.
import { OLSearchType } from '../../core/constants/enums/ol-search-type';
import { acceptScannedCode } from '../../ui/barcode-scanner-screen/isbn';

export interface SharedSearch {
  q: string;
  type: typeof OLSearchType.general | typeof OLSearchType.isbn;
}

/** An ISBN-10 is also what a shop's address has (`/dp/0306406152`): only a right check digit counts. */
function isValidIsbn10(code: string): boolean {
  if (!/^\d{9}[\dX]$/.test(code)) return false;
  const sum = [...code].reduce((n, c, i) => n + (10 - i) * (c === 'X' ? 10 : Number(c)), 0);
  return sum % 11 === 0;
}

function isbnIn(text: string): string | null {
  // Digits, with single hyphens or spaces between them.
  for (const [match] of text.matchAll(/(?<![\w-])\d(?:[- ]?\d){8,11}[- ]?[\dXx](?![\w-])/g)) {
    const code = match.replace(/[- ]/g, '').toUpperCase();
    if (acceptScannedCode(code) !== null || isValidIsbn10(code)) return code;
  }
  return null;
}

const withoutLinks = (text: string) =>
  text
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

export function sharedSearch(shared: URLSearchParams): SharedSearch | null {
  const parts = ['title', 'text', 'url'].map((name) => shared.get(name) ?? '');
  for (const part of parts) {
    const isbn = isbnIn(part);
    if (isbn !== null) return { q: isbn, type: OLSearchType.isbn };
  }
  const words = parts.map(withoutLinks).find((part) => part !== '');
  return words === undefined ? null : { q: words, type: OLSearchType.general };
}

// Not a Dart file: validation and normalisation of the identifiers that reach URLs. Keys come from
// API data or from the address bar, so only well-formed ones are ever put into a request.

const WORK_ID = /^OL[1-9]\d{0,14}W$/;
const AUTHOR_ID = /^OL[1-9]\d{0,14}A$/;
const EDITION_ID = /^OL[1-9]\d{0,14}M$/;

function idFromKey(value: unknown, prefix: string, pattern: RegExp): string | null {
  if (typeof value !== 'string') return null;
  const id = value.startsWith(prefix) ? value.slice(prefix.length) : value;
  return pattern.test(id) ? id : null;
}

/** `/works/OL27482W` or `OL27482W` → `OL27482W`; anything else → null. */
export function workIdFromKey(value: unknown): string | null {
  return idFromKey(value, '/works/', WORK_ID);
}

/** `/authors/OL26320A` or `OL26320A` → `OL26320A`; anything else → null. */
export function authorIdFromKey(value: unknown): string | null {
  return idFromKey(value, '/authors/', AUTHOR_ID);
}

/** `/books/OL7353617M` or `OL7353617M` → `OL7353617M`; anything else → null. */
export function editionIdFromKey(value: unknown): string | null {
  return idFromKey(value, '/books/', EDITION_ID);
}

/**
 * ISBN as Open Library wants it: hyphens (also Unicode dashes) and whitespace removed, a trailing
 * `x` upper-cased. Not validated, see `isPlausibleIsbn`.
 */
export function normalizeIsbn(value: string): string {
  return value.replace(/[\s\u00a0\-\u2010-\u2015\u2212]/g, '').toUpperCase();
}

/** Shape check of a normalised ISBN: 13 digits, or 9 digits and a digit or X (no checksum). */
export function isPlausibleIsbn(normalized: string): boolean {
  return /^(?:\d{13}|\d{9}[\dX])$/.test(normalized);
}

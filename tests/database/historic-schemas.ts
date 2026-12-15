// `CREATE TABLE` used by fresh installs of each Openreads DB version, from the Openreads git
// history (first commit at each version: 85ade9d5 v1, 23f419a3 v2, 9aa7a662 v3, b5bc1f44 v4,
// 1334c918 v5, 54a0d611 v6, 10ee6ecd v7, 53daf061 v8). Note `cover BLOB` until v6.
const cols = (s: string) => `CREATE TABLE booksTable (id INTEGER PRIMARY KEY AUTOINCREMENT, ${s}`;

export const HISTORIC_SCHEMAS: Record<number, string> = {
  1: cols(
    'title TEXT, subtitle TEXT, author TEXT, status INTEGER, rating INTEGER, favourite INTEGER, deleted INTEGER, start_date TEXT, finish_date TEXT, pages INTEGER, publication_year INTEGER, isbn TEXT, olid TEXT, tags TEXT, my_review TEXT, cover BLOB, blur_hash TEXT )',
  ),
  2: cols(
    'title TEXT, subtitle TEXT, author TEXT, description TEXT, status INTEGER, rating INTEGER, favourite INTEGER, deleted INTEGER, start_date TEXT, finish_date TEXT, pages INTEGER, publication_year INTEGER, isbn TEXT, olid TEXT, tags TEXT, my_review TEXT, cover BLOB, blur_hash TEXT )',
  ),
  3: cols(
    'title TEXT, subtitle TEXT, author TEXT, description TEXT, book_type TEXT, status INTEGER, rating INTEGER, favourite INTEGER, deleted INTEGER, start_date TEXT, finish_date TEXT, pages INTEGER, publication_year INTEGER, isbn TEXT, olid TEXT, tags TEXT, my_review TEXT, cover BLOB, blur_hash TEXT )',
  ),
  4: cols(
    'title TEXT, subtitle TEXT, author TEXT, description TEXT, book_type TEXT, status INTEGER, rating INTEGER, favourite INTEGER, deleted INTEGER, start_date TEXT, finish_date TEXT, pages INTEGER, publication_year INTEGER, isbn TEXT, olid TEXT, tags TEXT, my_review TEXT, has_cover INTEGER, cover BLOB, blur_hash TEXT )',
  ),
  5: cols(
    'title TEXT, subtitle TEXT, author TEXT, description TEXT, book_type TEXT, status INTEGER, rating INTEGER, favourite INTEGER, deleted INTEGER, start_date TEXT, finish_date TEXT, pages INTEGER, publication_year INTEGER, isbn TEXT, olid TEXT, tags TEXT, my_review TEXT, notes TEXT, has_cover INTEGER, cover BLOB, blur_hash TEXT )',
  ),
  6: cols(
    'title TEXT, subtitle TEXT, author TEXT, description TEXT, book_type TEXT, status INTEGER, rating INTEGER, favourite INTEGER, deleted INTEGER, start_date TEXT, finish_date TEXT, pages INTEGER, publication_year INTEGER, isbn TEXT, olid TEXT, tags TEXT, my_review TEXT, notes TEXT, has_cover INTEGER, cover BLOB, blur_hash TEXT, reading_time INTEGER)',
  ),
  7: cols(
    'title TEXT, subtitle TEXT, author TEXT, description TEXT, book_type TEXT, status INTEGER, rating INTEGER, favourite INTEGER, deleted INTEGER, start_date TEXT, finish_date TEXT, pages INTEGER, publication_year INTEGER, isbn TEXT, olid TEXT, tags TEXT, my_review TEXT, notes TEXT, has_cover INTEGER, blur_hash TEXT, readings TEXT )',
  ),
  8: cols(
    'title TEXT, subtitle TEXT, author TEXT, description TEXT, book_type TEXT, status INTEGER, rating INTEGER, favourite INTEGER, deleted INTEGER, start_date TEXT, finish_date TEXT, pages INTEGER, publication_year INTEGER, isbn TEXT, olid TEXT, tags TEXT, my_review TEXT, notes TEXT, has_cover INTEGER, blur_hash TEXT, readings TEXT, date_added TEXT, date_modified TEXT )',
  ),
};

/** Columns added by `migrationScriptsV{n}`, in order. */
export const ADDED_BY: Record<number, string[]> = {
  2: ['description'],
  3: ['book_type'],
  4: ['has_cover'],
  5: ['notes'],
  6: ['reading_time'],
  7: ['readings'],
  8: ['date_added', 'date_modified'],
  9: ['publisher'],
};

export function columnsOf(createSql: string): string[] {
  const inner = createSql.slice(createSql.indexOf('(') + 1, createSql.lastIndexOf(')'));
  return inner.split(',').map((c) => c.trim().split(' ')[0] ?? '');
}

/**
 * Expected columns after upgrading a fresh vN database to v9: its own columns, then each
 * migration's additions that it didn't already have (ALTER TABLE appends at the end).
 */
export function expectedUpgradedColumns(from: number): string[] {
  const own = columnsOf(HISTORIC_SCHEMAS[from] ?? '');
  const added = Object.entries(ADDED_BY)
    .filter(([v]) => Number(v) > from)
    .flatMap(([, c]) => c);
  return [...own, ...added];
}

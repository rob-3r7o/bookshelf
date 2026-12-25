// The public ratings goodbooks-10k (Zygmunt Zając, CC BY-SA 4.0): 10,000 books, the shelves readers
// put them on, and the stars that 53,424 readers gave them. Reads the files as they are published.
// No Dart counterpart.

const BASE = 'https://raw.githubusercontent.com/zygmuntz/goodbooks-10k/master';
export const GOODBOOKS_FILES = ['books', 'ratings', 'to_read', 'book_tags', 'tags'] as const;
export type GoodbooksFile = (typeof GOODBOOKS_FILES)[number];
export const goodbooksUrl = (file: GoodbooksFile): string => `${BASE}/${file}.csv`;

/** The place of a book in its series; `last` differs from `first` for several volumes in one. */
export interface SeriesPlace {
  name: string;
  first: number;
  last: number;
  /** Only a part of the volume: "#3: Part 1 of 2". */
  partial: boolean;
}

export interface RatedBook {
  /** Number in the ratings, from 1. */
  id: number;
  /** Goodreads' number of the work; 0 when unknown. */
  goodreadsWork: number;
  /** Numbers of its editions on Goodreads. */
  goodreads: number[];
  /** ISBN-13, made from the ISBN-10: the file's own ISBN-13 are rounded. Empty when unknown. */
  isbn: string;
  /** Without the series. */
  title: string;
  /** In the language it was written in, as far as known; may be the same as `title`. */
  original: string;
  /** The first is the author; translators, illustrators and speakers follow. */
  authors: string[];
  /** 0 when unknown. */
  year: number;
  /** As in the file: "eng", "en-US", "ara"; empty when unknown. */
  language: string;
  /** How many have rated it on Goodreads. */
  ratings: number;
  series: SeriesPlace | null;
  /** How many readers have put it on each shelf. */
  shelves: Map<string, number>;
}

/** The lines of a CSV file as cells. A cell in quotes may contain commas, quotes and line breaks. */
export function csvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let at = 0;
  while (at < text.length) {
    let cell = '';
    if (text[at] === '"') {
      let from = at + 1;
      for (;;) {
        const quote = text.indexOf('"', from);
        const end = quote < 0 ? text.length : quote;
        cell += text.slice(from, end);
        at = end + 1;
        if (text[at] !== '"') break;
        cell += '"';
        from = at + 1;
      }
    }
    const from = at;
    while (at < text.length && text[at] !== ',' && text[at] !== '\n') at++;
    cell += text.slice(from, at);
    const endOfRow = at >= text.length || text[at] === '\n';
    row.push(endOfRow ? cell.replace(/\r$/, '') : cell);
    if (endOfRow) {
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    }
    at++;
  }
  return rows;
}

/** The rows of a CSV file by the names in its first line. */
function records(text: string): ((name: string) => string)[] {
  const [head = [], ...rows] = csvRows(text);
  const column = new Map(head.map((name, at) => [name.replace(/^\uFEFF/, ''), at]));
  return rows.map((row) => (name) => row[column.get(name) ?? -1] ?? '');
}

/** ISBN-13 of an ISBN-10, whose leading zeros the file has lost. */
export function isbn13(isbn10: string): string {
  if (!/^\d{1,9}[\dXx]$/.test(isbn10)) return '';
  const digits = `978${isbn10.padStart(10, '0').slice(0, 9)}`;
  const sum = [...digits].reduce((all, digit, at) => all + Number(digit) * (at % 2 ? 3 : 1), 0);
  return `${digits}${(10 - (sum % 10)) % 10}`;
}

/** The brackets that end the title, and what stands before them: they may contain brackets. */
function lastBrackets(title: string): { before: string; inside: string } | null {
  if (!title.endsWith(')')) return null;
  let depth = 0;
  for (let at = title.length - 1; at >= 0; at--) {
    if (title[at] === ')') depth++;
    else if (title[at] === '(' && --depth === 0)
      return { before: title.slice(0, at).trim(), inside: title.slice(at + 1, -1).trim() };
  }
  return null;
}

/**
 * Brackets that go on with the title: "I Am America (And So Can You!)", "The Last Summer (of You and
 * Me)", "Saga (Volume 1)". All others hold a series, a publisher or a note.
 */
const GOES_ON =
  /^(?:\p{Ll}|(?:And|But|Or|From|Almost|Eventually|Mostly|When|Who|With|Not|That)(?!\p{L})|\w+\.? \d+$)| \/ /u;

const NUMBER = /(\d+(?:\.\d+)?)(?:\s*(?:[-–&]|to)\s*(\d+(?:\.\d+)?))?/;
/** "The Wheel of Time, #2" */
const PLACE = /^(.*?)[\s,:;-]*#\s*(\d.*)$/;
/** "The Wheel of Time Book 2" */
const PLACE_WORD = /^(.*?)[\s,:;-]*\b(?:book|bk|volume|vol|no|number|part)\b\.?\s*(\d.*)$/i;
/** "Book 2 of The Wheel of Time" */
const PLACE_FIRST = /^(?:book|volume|vol\.?|part|#)\s*#?(\d+(?:\.\d+)?)\s*(?:of|in|,|:|-)\s*(.+)$/i;

/** What a series is called without the word for it: "After Series" and "After" are the same. */
export const seriesName = (text: string): string =>
  text
    .replace(/^includes:\s*/i, '')
    .replace(/[\s,:;-]+$/, '')
    .replace(/(?<=\S)\s+(?:part|series|novels?)$/i, '')
    .replace(/[\s,:;-]+$/, '');

function placeOf(inside: string): SeriesPlace | null {
  const ahead = PLACE_FIRST.exec(inside);
  const place = ahead === null ? (PLACE.exec(inside) ?? PLACE_WORD.exec(inside)) : null;
  const name = seriesName(ahead?.[2] ?? place?.[1] ?? '');
  const where = ahead?.[1] ?? place?.[2] ?? '';
  const numbers = NUMBER.exec(where);
  if (name === '' || numbers === null) return null;
  const first = Number(numbers[1]);
  const rest = where.slice(numbers[0].length);
  // Further numbers of the same series: "#4.1, #4.3", "#0.5, 2.5", "#1-4 + 3.5".
  const more = [...rest.matchAll(/^\s*[,+&]\s*#?(\d+(?:\.\d+)?)/g)].map((match) =>
    Number(match[1]),
  );
  const last = Math.max(first, Number(numbers[2] ?? first), ...more);
  const partial = /^\s*[:,;/]?\s*(?:part\b|\d)/i.test(rest) && more.length === 0;
  return { name, first, last, partial };
}

/**
 * "Eldest (The Inheritance Cycle, #2)" is Eldest, second of The Inheritance Cycle. Of several series
 * the first counts: it is the one the title was filed under.
 */
export function splitSeries(full: string): { title: string; series: SeriesPlace | null } {
  const title = full.replace(/\s+/g, ' ').trim();
  const brackets = lastBrackets(title);
  if (brackets === null || brackets.before === '') return { title, series: null };
  const { before, inside } = brackets;
  const series = placeOf(inside);
  if (series === null && GOES_ON.test(inside)) return { title, series };
  return { title: before, series };
}

const wholeNumber = (text: string) => {
  const number = Math.trunc(Number(text));
  return Number.isSafeInteger(number) ? number : 0;
};

export function readBooks(books: string, tags: string, bookTags: string): RatedBook[] {
  const shelf = new Map(records(tags).map((row) => [row('tag_id'), row('tag_name')]));
  const list = records(books).map((row): RatedBook => {
    const { title, series } = splitSeries(row('title'));
    return {
      id: wholeNumber(row('book_id')),
      goodreadsWork: wholeNumber(row('work_id')),
      goodreads: [
        ...new Set([row('goodreads_book_id'), row('best_book_id')].map(wholeNumber)),
      ].filter((id) => id > 0),
      isbn: isbn13(row('isbn')),
      title,
      original: splitSeries(row('original_title')).title,
      authors: row('authors')
        .split(',')
        .map((name) => name.replace(/\s+/g, ' ').trim())
        .filter((name) => name !== ''),
      year: wholeNumber(row('original_publication_year')),
      language: row('language_code'),
      ratings: wholeNumber(row('work_ratings_count')),
      series,
      shelves: new Map(),
    };
  });
  const byEdition = new Map(list.map((book) => [String(book.goodreads[0]), book]));
  for (const row of records(bookTags)) {
    const name = shelf.get(row('tag_id'));
    const shelves = byEdition.get(row('goodreads_book_id'))?.shelves;
    const count = wholeNumber(row('count'));
    if (name !== undefined && shelves !== undefined && count > 0)
      shelves.set(name, (shelves.get(name) ?? 0) + count);
  }
  return list;
}

/** Who gave which book how many stars, one entry of each list for every rating. */
export interface Ratings {
  reader: Int32Array;
  book: Int32Array;
  stars: Uint8Array;
}

/**
 * The numbers of `ratings.csv` (six million lines) or `to_read.csv`, which has no stars. Of two
 * ratings of a book by the same reader the later counts.
 */
export function readRatings(file: Uint8Array): Ratings {
  let lines = 0;
  for (const byte of file) if (byte === 10) lines++;
  const [reader, book] = [new Int32Array(lines + 1), new Int32Array(lines + 1)];
  const stars = new Uint8Array(lines + 1);
  let count = 0;
  let at = file.indexOf(10) + 1; // after the line with the names
  const numbers = [0, 0, 0];
  while (at < file.length && at > 0) {
    numbers.fill(0);
    let column = 0;
    for (; at < file.length && file[at] !== 10; at++) {
      const byte = file[at]!;
      if (byte === 44) column++;
      else if (byte >= 48 && byte <= 57) numbers[column] = numbers[column]! * 10 + byte - 48;
    }
    at++;
    if (numbers[0]! > 0 && numbers[1]! > 0) {
      reader[count] = numbers[0]!;
      book[count] = numbers[1]!;
      stars[count++] = numbers[2]!;
    }
  }
  return {
    reader: reader.subarray(0, count),
    book: book.subarray(0, count),
    stars: stars.subarray(0, count),
  };
}

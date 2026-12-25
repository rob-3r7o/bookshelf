// Reads Apple's feed of a chart: XML turned into JSON, so a list of one is no list, and what is
// missing is simply not there.
import { isCoverPath, isDay } from '../../src/model/discover/charts.ts';

export interface FeedBook {
  /** Apple's number of the book: digits. */
  id: string;
  title: string;
  /** Empty when Apple has none. */
  author: string;
  /** Apple's number of the genre, and its English name; empty when Apple has none. */
  genre: string;
  genreName: string;
  cover?: string;
  isbn?: string;
  publisher?: string;
  released?: string;
}

const NAMED: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

function decodeOnce(text: string): string {
  return text.replace(/&(?:#x([\da-f]{1,6})|#(\d{1,7})|([a-z]{2,4}));/gi, (all, hex, dec, name) => {
    if (typeof name === 'string') return NAMED[name.toLowerCase()] ?? all;
    const code = typeof hex === 'string' ? parseInt(hex, 16) : Number(dec);
    // The numbers that are no characters: beyond the last, and halves of pairs.
    return code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff) ? '' : String.fromCodePoint(code);
  });
}

/** Characters without a width: they break searching, and some turn the direction of the text. */
const INVISIBLE = /[\u00ad\u200b\u2060\u202a-\u202e\u2066-\u2069\ufeff]/g;

/** As Apple writes it, but with the characters it means, and one space where there are several. */
export const cleanText = (text: string): string =>
  // Twice: some publishers send "&amp;#39;".
  decodeOnce(decodeOnce(text))
    .replace(/\p{Cc}/gu, ' ')
    .replace(INVISIBLE, '')
    .replace(/\s+/g, ' ')
    .trim()
    .normalize('NFC');

const ISBN_13 = /(?<!\d)97[89](?:-?\d){10}(?!\d)/;

/** Many publishers name the picture by the e-book's ISBN. The check digit tells it from other numbers. */
export function isbnIn(name: string): string | undefined {
  const isbn = ISBN_13.exec(name)?.[0].replaceAll('-', '');
  if (isbn === undefined) return undefined;
  const sum = [...isbn].reduce((all, digit, i) => all + Number(digit) * (i % 2 === 0 ? 1 : 3), 0);
  return sum % 10 === 0 ? isbn : undefined;
}

const PICTURE = /^https:\/\/[\w-]+\.mzstatic\.com\/image\/thumb\/(.+)\/[^/]+$/;

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const listOf = (value: unknown): unknown[] =>
  value === undefined || value === null ? [] : Array.isArray(value) ? value : [value];

/** `{ "label": "…" }` is how the feed writes a text. */
function label(value: unknown): string {
  const text = isObject(value) ? value.label : undefined;
  return typeof text === 'string' ? cleanText(text) : '';
}

function attribute(value: unknown, name: string): string {
  const attributes = isObject(value) ? value.attributes : undefined;
  const text = isObject(attributes) ? attributes[name] : undefined;
  return typeof text === 'string' ? text : '';
}

function bookOf(entry: unknown): FeedBook | null {
  if (!isObject(entry)) return null;
  const id = attribute(entry.id, 'im:id');
  const title = label(entry['im:name']);
  if (!/^\d{1,20}$/.test(id) || title === '') return null;
  const book: FeedBook = {
    id,
    title,
    author: label(entry['im:artist']),
    genre: attribute(entry.category, 'im:id'),
    genreName: cleanText(attribute(entry.category, 'term')),
  };
  // The same picture in several sizes.
  const cover = listOf(entry['im:image'])
    .map((image) => PICTURE.exec(label(image))?.[1])
    .find(isCoverPath);
  if (cover !== undefined) {
    book.cover = cover;
    const isbn = isbnIn(cover.slice(cover.lastIndexOf('/') + 1));
    if (isbn !== undefined) book.isbn = isbn;
  }
  const publisher = label(entry['im:publisher']);
  if (publisher !== '') book.publisher = publisher;
  const released = label(entry['im:releaseDate']).slice(0, 10);
  if (isDay(released)) book.released = released;
  return book;
}

/**
 * Fakes of well-known books get into the charts with a sign that strikes a letter through
 * ("The Hunger Game\u0334s"), which hides them from whoever looks for copies. No real title has one.
 */
export const isFake = ({ title, author }: FeedBook): boolean =>
  /[\u0334-\u0338]/.test(title + author);

/**
 * The books of a feed in its order, without those that have no number or title. Null when it is not
 * a feed at all.
 */
export function parseFeed(json: unknown): FeedBook[] | null {
  if (!isObject(json) || !isObject(json.feed)) return null;
  return listOf(json.feed.entry)
    .map(bookOf)
    .filter((book) => book !== null);
}

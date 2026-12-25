// What the catalogue asks Open Library's search for. Whole dumps would be 100 times larger than what
// is needed; the search gives up to 1,000 works an answer. No Dart counterpart.
import { RequestFailed, type Polite } from './http.ts';
import { editionOf, readWork, WORK_FIELDS, workNumber, type Work } from './work-doc.ts';

const SEARCH = 'https://openlibrary.org/search.json';
/** Works an answer for lists. */
export const PAGE = 1000;
/** Numbers in one question: more make the address too long. */
export const KEYS = 100;
const TITLES = 12;

/** Every request to Open Library takes at least so long: the rate it asks for. */
export const OPEN_LIBRARY_EVERY_MS = 1_000;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function searchUrl(q: string, limit: number, more: Readonly<Record<string, string>> = {}): string {
  const query = new URLSearchParams({ q, limit: String(limit), ...more });
  return `${SEARCH}?${query.toString()}`;
}

async function docsOf(client: Polite, url: string): Promise<unknown[]> {
  const answer = await client.json(url);
  if (!isObject(answer) || !Array.isArray(answer.docs))
    throw new Error(`${url}: an answer without works`);
  return answer.docs as unknown[];
}

const FIELDS = WORK_FIELDS.join(',');
const worksOf = (docs: unknown[]) => docs.map(readWork).filter((work) => work !== null);

/** `size` at a time. */
export function* chunks<T>(list: readonly T[], size: number): Generator<T[]> {
  for (let at = 0; at < list.length; at += size) yield list.slice(at, at + size);
}

/** The address of a page of a list, the most read first. */
export const listUrl = (q: string, page: number): string =>
  searchUrl(q, PAGE, { sort: 'readinglog', offset: String(page * PAGE), fields: FIELDS });

/** All works that fit `q`, the most read first, up to `most`. */
export async function mostRead(client: Polite, q: string, most: number): Promise<Work[]> {
  const works = new Map<number, Work>();
  for (let page = 0; page * PAGE < most; page++) {
    const docs = await docsOf(client, listUrl(q, page));
    for (const work of worksOf(docs)) works.set(work.id, work);
    if (docs.length < PAGE) break;
  }
  return [...works.values()];
}

/** What Open Library says now about works whose numbers are known. */
export async function worksById(client: Polite, ids: readonly number[]): Promise<Work[]> {
  const works: Work[] = [];
  for (const part of chunks(ids, KEYS)) {
    const q = `key:(${part.map((id) => `/works/OL${id}W`).join(' OR ')})`;
    works.push(...worksOf(await docsOf(client, searchUrl(q, KEYS, { fields: FIELDS }))));
  }
  return works;
}

/** The works that have an edition with one of these ISBNs, and which one. */
export async function worksByIsbn(
  client: Polite,
  isbns: readonly string[],
): Promise<{ works: Work[]; found: Map<string, number[]> }> {
  const works: Work[] = [];
  const found = new Map<string, number[]>();
  for (const part of chunks(isbns, KEYS)) {
    const wanted = new Set(part);
    const url = searchUrl(`isbn:(${part.join(' OR ')})`, KEYS * 3, { fields: `${FIELDS},isbn` });
    for (const doc of await docsOf(client, url)) {
      const work = readWork(doc);
      if (work === null || !isObject(doc) || !Array.isArray(doc.isbn)) continue;
      works.push(work);
      for (const isbn of doc.isbn)
        if (typeof isbn === 'string' && wanted.has(isbn))
          found.set(isbn, [...(found.get(isbn) ?? []), work.id]);
    }
  }
  return { works, found };
}

const inQuotes = (text: string) =>
  `"${text
    .replace(/[^\p{L}\p{N}' -]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()}"`;

/**
 * Works by title and surname of the author, a dozen books in one question. The search also knows
 * the titles of the editions, and says which one it was: "Freedom" finds the work "Freiheit".
 * `each` is not called for books whose question had no answer, or was not asked for lack of time.
 */
export async function worksByTitle<T extends { title: string; surname: string }>(
  client: Polite,
  books: readonly T[],
  each: (asked: readonly T[], works: readonly Work[]) => void,
  hasTime: () => boolean = () => true,
): Promise<void> {
  const fields = `${FIELDS},editions,editions.title,editions.subtitle,editions.language`;
  for (const part of chunks(books, TITLES)) {
    if (!hasTime()) return;
    const q = part
      .map(({ title, surname }) =>
        surname === ''
          ? `title:${inQuotes(title)}`
          : `(title:${inQuotes(title)} AND author:${inQuotes(surname)})`,
      )
      .join(' OR ');
    let docs: unknown[];
    try {
      docs = await docsOf(client, searchUrl(q, 200, { sort: 'readinglog', fields }));
    } catch (error) {
      // Some questions are too much for the search, whenever they are asked. When it does not
      // answer at all, the client gives up, and no status is there.
      if (error instanceof RequestFailed && error.status !== null) continue;
      throw error;
    }
    each(part, worksOf(docs));
  }
}

export interface EditionTitle {
  title: string;
  subtitle: string;
}

/** The search's codes of the languages, and the ones it writes itself. */
export const LANGUAGE_CODES = { en: 'eng', it: 'ita', de: 'ger', fr: 'fre', es: 'spa' } as const;
export type LanguageCode = keyof typeof LANGUAGE_CODES;

/** The title of an edition in this language, for the works that have one; at most `KEYS` works. */
export async function editionTitles(
  client: Polite,
  ids: readonly number[],
  language: LanguageCode,
): Promise<Map<number, EditionTitle>> {
  const code = LANGUAGE_CODES[language];
  const titles = new Map<number, EditionTitle>();
  const q = `key:(${ids.map((id) => `/works/OL${id}W`).join(' OR ')}) language:${code}`;
  const fields = 'key,editions,editions.title,editions.subtitle,editions.language';
  for (const doc of await docsOf(client, searchUrl(q, KEYS, { lang: language, fields }))) {
    const { title, subtitle, languages } = editionOf(doc);
    // Only editions in this language alone: those in two are for learners.
    if (!isObject(doc) || title === '' || languages.length !== 1 || languages[0] !== code) continue;
    titles.set(workNumber(doc.key), { title, subtitle });
  }
  return titles;
}

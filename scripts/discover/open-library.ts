// What the catalogue asks Open Library's search for. Whole dumps would be 100 times larger than what
// is needed; the search gives up to 1,000 works an answer. No Dart counterpart.
import { RequestFailed, type Polite } from './http.ts';
import { askAll } from './ask-all.ts';
import { heard, WITNESS, withWitness } from './witness.ts';
import {
  editionNumber,
  editionOf,
  readWork,
  WORK_FIELDS,
  workNumber,
  type Work,
} from './work-doc.ts';

const SEARCH = 'https://openlibrary.org/search.json';
/** Works an answer for lists. */
export const PAGE = 1000;
/** Numbers in one question: more make the address too long. */
export const KEYS = 100;
/** Editions of covers in one question; the witness is the hundredth. */
export const COVERS_ASKED = KEYS - 1;
const TITLES = 12;
/** Open Library gives up after ten seconds, and the titles of editions take most of them. */
const TITLES_OF_EDITIONS = 4;
/**
 * Works in one question about their editions. It gives up after ten seconds, which 100 works need; 20
 * take one and a half, 40 five.
 */
export const EDITIONS_ASKED = 25;

/** Every request to Open Library takes at least so long: the rate it asks for. */
export const OPEN_LIBRARY_EVERY_MS = 1_000;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function searchUrl(q: string, limit: number, more: Readonly<Record<string, string>> = {}): string {
  const query = new URLSearchParams({ q, limit: String(limit), ...more });
  return `${SEARCH}?${query.toString()}`;
}

async function search(client: Polite, url: string): Promise<{ docs: unknown[]; all: number }> {
  const answer = await client.json(url);
  if (!isObject(answer) || !Array.isArray(answer.docs))
    throw new RequestFailed(`${url}: an answer without works`, 200);
  return { docs: answer.docs as unknown[], all: Number(answer.numFound) || 0 };
}

const docsOf = async (client: Polite, url: string) => (await search(client, url)).docs;

/** What the search says of works, by their numbers. */
async function docsOfWorks(
  client: Polite,
  ids: readonly number[],
  { also = '', ...more }: Readonly<Record<string, string>>,
): Promise<Map<number, unknown>> {
  const asked = withWitness(ids, WITNESS.work);
  const q = `key:(${asked.map((id) => `/works/OL${id}W`).join(' OR ')})${also}`;
  const docs = await docsOf(client, searchUrl(q, asked.length, more));
  const byWork = docs.flatMap((doc): [number, unknown][] =>
    isObject(doc) ? [[workNumber(doc.key), doc]] : [],
  );
  return heard(new Map(byWork), ids, 'Open Library');
}

const FIELDS = WORK_FIELDS.join(',');
const worksOf = (docs: unknown[]) => docs.map(readWork).filter((work) => work !== null);

/** The address of a page of a list, the most read first. */
export const listUrl = (q: string, page: number): string =>
  searchUrl(q, PAGE, { sort: 'readinglog', offset: String(page * PAGE), fields: FIELDS });

/**
 * All works that fit `q`, the most read first, up to `most`. Nothing can be made without them: a page
 * that fails is asked for once more at the end, and then all of it fails.
 */
export async function mostRead(client: Polite, q: string, most: number): Promise<Work[]> {
  const pages: Work[][] = [];
  const failed: number[] = [];
  const read = async (page: number) => {
    const { docs, all } = await search(client, listUrl(q, page));
    // After the end there is nothing, but then it still says how many there are.
    if (docs.length === 0 && (all === 0 || page * PAGE < all))
      throw new RequestFailed(`${q}: page ${page} of the list is empty`, 200);
    pages[page] = worksOf(docs);
    return docs.length;
  };
  for (let page = 0; page * PAGE < most; page++) {
    try {
      if ((await read(page)) < PAGE) break;
    } catch (error) {
      if (!(error instanceof RequestFailed)) throw error;
      failed.push(page);
    }
  }
  for (const page of failed) await read(page);
  return [...new Map(pages.flat().map((work) => [work.id, work])).values()];
}

/** What Open Library says now about works whose numbers are known; `open` had no answer. */
export async function worksById(
  client: Polite,
  ids: readonly number[],
): Promise<{ works: Work[]; open: number[] }> {
  const works: Work[] = [];
  const open = await askAll(ids, KEYS, async (part) => {
    works.push(...worksOf([...(await docsOfWorks(client, part, { fields: FIELDS })).values()]));
  });
  return { works, open };
}

/** The works that have an edition with one of these ISBNs, and which one. */
export async function worksByIsbn(
  client: Polite,
  isbns: readonly string[],
): Promise<{ works: Work[]; found: Map<string, number[]> }> {
  const works: Work[] = [];
  const found = new Map<string, number[]>();
  // A book without an answer is looked for by its title.
  await askAll(isbns, KEYS, async (part) => {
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
  });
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
  { hasTime, editions = true }: { hasTime?: () => boolean; editions?: boolean } = {},
): Promise<void> {
  const fields = editions
    ? `${FIELDS},editions,editions.title,editions.subtitle,editions.language`
    : FIELDS;
  const ask = async (part: T[]) => {
    const q = part
      .map(({ title, surname }) =>
        surname === ''
          ? `title:${inQuotes(title)}`
          : `(title:${inQuotes(title)} AND author:${inQuotes(surname)})`,
      )
      .join(' OR ');
    each(part, worksOf(await docsOf(client, searchUrl(q, 200, { sort: 'readinglog', fields }))));
  };
  await askAll(books, editions ? TITLES_OF_EDITIONS : TITLES, ask, hasTime);
}

export interface EditionTitle {
  title: string;
  subtitle: string;
  /** 0 without one. */
  cover: number;
}

/** The search's codes of the languages, and the ones it writes itself. */
export const LANGUAGE_CODES = { en: 'eng', it: 'ita', de: 'ger', fr: 'fre', es: 'spa' } as const;
export type LanguageCode = keyof typeof LANGUAGE_CODES;

/** The title and the cover of an edition in this language, for the works that have one; at most `EDITIONS_ASKED` works. */
export async function editionTitles(
  client: Polite,
  ids: readonly number[],
  language: LanguageCode,
): Promise<Map<number, EditionTitle>> {
  const code = LANGUAGE_CODES[language];
  const titles = new Map<number, EditionTitle>();
  const fields = 'key,editions,editions.title,editions.subtitle,editions.language,editions.cover_i';
  const also = ` language:${code}`;
  for (const [id, doc] of await docsOfWorks(client, ids, { also, lang: language, fields })) {
    const { title, subtitle, languages, cover } = editionOf(doc);
    // Only editions in this language alone: those in two are for learners.
    if (title === '' || languages.length !== 1 || languages[0] !== code) continue;
    titles.set(id, { title, subtitle, cover });
  }
  return titles;
}

/** What tells whether the cover of an edition is one of a translation. */
export interface CoverEdition {
  title: string;
  /** Codes such as "fre"; none when Open Library does not say. */
  languages: string[];
}

/** Editions by their numbers, at most `COVERS_ASKED`. */
export async function coverEditions(
  client: Polite,
  editions: readonly number[],
): Promise<Map<number, CoverEdition>> {
  const asked = withWitness(editions, WITNESS.edition);
  const keys = asked.map((id) => `OLID:OL${id}M`).join(',');
  const url = `https://openlibrary.org/api/books?bibkeys=${keys}&jscmd=details&format=json`;
  const answer = await client.json(url);
  if (!isObject(answer)) throw new RequestFailed(`${url}: an answer without editions`, 200);
  const found = new Map<number, CoverEdition>();
  for (const [key, book] of Object.entries(answer)) {
    if (!isObject(book) || !isObject(book.details)) continue;
    const { title, languages } = book.details;
    found.set(editionNumber(key.replace('OLID:', '')), {
      title: typeof title === 'string' ? title : '',
      languages: (Array.isArray(languages) ? languages : []).flatMap((language) => {
        const code = isObject(language) ? /^\/languages\/(\w+)$/.exec(String(language.key)) : null;
        return code === null ? [] : [code[1]!];
      }),
    });
  }
  return heard(found, editions, 'Open Library');
}

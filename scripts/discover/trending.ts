// The works that Open Library's readers look at most this week (`v1/trending.json`).
import type { Polite } from './http.ts';

const ADDRESS = 'https://openlibrary.org/trending/weekly.json?limit=200';
/** Fewer are no list of the week. */
const LEAST_WORKS = 20;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

/** Numbers of works, the most looked at first. */
export async function fetchTrending(openLibrary: Polite): Promise<number[]> {
  const json = await openLibrary.json(ADDRESS);
  const list = isObject(json) && Array.isArray(json.works) ? (json.works as unknown[]) : [];
  const works = list.flatMap((work) => {
    const key = isObject(work) ? work.key : undefined;
    const number = typeof key === 'string' ? /^\/works\/OL(\d{1,12})W$/.exec(key)?.[1] : undefined;
    return number === undefined ? [] : [Number(number)];
  });
  const different = [...new Set(works)].filter((work) => work > 0);
  if (different.length < LEAST_WORKS)
    throw new Error(`${ADDRESS}: ${different.length} works, that is no list`);
  return different;
}

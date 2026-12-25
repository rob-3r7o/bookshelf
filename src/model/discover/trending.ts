// The books that Open Library's readers look at most this week (`v1/trending.json`), as numbers of
// works: what is known about them comes from the catalogue.
import { isDay } from './charts.ts';

export const TRENDING_FORMAT = 1;

export interface Trending {
  format: typeof TRENDING_FORMAT;
  updated: string;
  /** 45883 for OL45883W; the most looked at first. */
  works: number[];
}

export function parseTrending(text: string): Trending | null {
  try {
    const json = JSON.parse(text) as Partial<Trending> | null;
    if (json?.format !== TRENDING_FORMAT || !isDay(json.updated)) return null;
    if (!Array.isArray(json.works)) return null;
    return json.works.every((work) => Number.isSafeInteger(work) && work > 0)
      ? (json as Trending)
      : null;
  } catch {
    return null;
  }
}

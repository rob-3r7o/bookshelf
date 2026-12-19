// Not a Dart file: one page of `GET /works/<OL…W>/editions.json?limit=&offset=` (Bookshelf's
// replacement for Openreads' one-request-per-edition loading; plans/phase-3.md decision 4).
// Shape: `{links: {self, work, next?}, size, entries: [...]}` where each entry has the shape of
// `/books/<OL…M>.json`, so it is parsed with `OLEditionResult`.
//
// An entry that is not an object or has a wrongly typed field is skipped (`skipped` counts them)
// rather than failing the whole page; paging still uses the raw entry count. `entries` missing or
// not an array throws (a bad body), `size` is optional.
import { OLEditionResult } from './ol-edition-result';
import { asObject, optInt } from './ol-json';

export interface OLWorkEditionsPage {
  readonly editions: OLEditionResult[];
  /** Number of entries the server sent, before skipping bad ones. */
  readonly received: number;
  readonly skipped: number;
  /** Total number of editions of the work (`size`), when sent. */
  readonly size: number | null;
}

/** Throws SyntaxError on invalid JSON and Error on a wrong shape. */
export function openLibraryWorkEditionsPageFromJson(text: string): OLWorkEditionsPage {
  const ctx = 'OLWorkEditionsPage';
  const json = asObject(JSON.parse(text) as unknown, ctx);
  const entries = json.entries;
  if (!Array.isArray(entries)) throw new Error(`${ctx}: field "entries" must be an array`);
  const editions: OLEditionResult[] = [];
  let skipped = 0;
  for (const entry of entries as unknown[]) {
    try {
      editions.push(OLEditionResult.fromJSON(entry));
    } catch {
      skipped++;
    }
  }
  return { editions, received: entries.length, skipped, size: optInt(json, 'size', ctx) };
}

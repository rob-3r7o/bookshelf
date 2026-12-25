// What Wikidata knows about works of Open Library: titles in other languages, the year they first
// came out, and their place in a series. No Dart counterpart.
import { TITLE_LANGUAGES, type TitleLanguage } from '../../src/model/discover/catalogue.ts';
import { RequestFailed, type Polite } from './http.ts';
import { workNumber } from './work-doc.ts';

const ENDPOINT = 'https://query.wikidata.org/sparql';
/** One question at a time; each takes a few seconds. */
export const WIKIDATA_EVERY_MS = 1_500;
/** Works or authors in one question. */
export const WIKIDATA_ASKED = 400;

export interface Facts {
  /** The labels, English among them. */
  labels: Partial<Record<TitleLanguage | 'en', string>>;
  /** The earliest year of publication; null when none is known. */
  year: number | null;
  series: { name: string; number: number } | null;
}

const LANGUAGES = ['en', ...TITLE_LANGUAGES] as const;

type Row = Record<string, { value: string; 'xml:lang'?: string } | undefined>;

async function ask(client: Polite, query: string): Promise<Row[]> {
  const answer = (await client.json(ENDPOINT, {
    method: 'POST',
    headers: {
      Accept: 'application/sparql-results+json',
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({ query }).toString(),
  })) as { results?: { bindings?: Row[] } } | null;
  const rows = answer?.results?.bindings;
  if (!Array.isArray(rows)) throw new RequestFailed('Wikidata: an answer without rows', 200);
  return rows;
}

const values = (ids: readonly string[]) => ids.map((id) => `"${id}"`).join(' ');

/**
 * Films and other things made from books carry the number of the book now and then; editions and
 * volumes that are part of a work do not speak for all of it.
 */
const labelsQuery = (ids: readonly string[]) => `SELECT ?ol ?item ?label WHERE {
  VALUES ?ol { ${values(ids)} }
  ?item wdt:P648 ?ol ; rdfs:label ?label .
  FILTER(LANG(?label) IN (${LANGUAGES.map((language) => `"${language}"`).join(', ')}))
  FILTER NOT EXISTS { ?item wdt:P31 ?kind . VALUES ?kind { wd:Q11424 wd:Q5398426 wd:Q3331189 wd:Q24856 } }
}`;

const factsQuery = (ids: readonly string[]) => `SELECT ?ol ?item ?date ?series ?ordinal WHERE {
  VALUES ?ol { ${values(ids)} }
  ?item wdt:P648 ?ol .
  FILTER NOT EXISTS { ?item wdt:P31 ?kind . VALUES ?kind { wd:Q11424 wd:Q5398426 wd:Q3331189 wd:Q24856 } }
  OPTIONAL { ?item wdt:P577 ?date . }
  OPTIONAL {
    ?item p:P179 ?part . ?part ps:P179 ?of ; pq:P1545 ?ordinal .
    ?of rdfs:label ?series . FILTER(LANG(?series) = "en")
  }
}`;

/** "1932-01-01T00:00:00Z", "-0749-01-01T00:00:00Z" */
const yearOf = (date: string | undefined): number | null => {
  const year = Number(/^(-?\d{4,5})-/.exec(date ?? '')?.[1] ?? NaN);
  return Number.isInteger(year) && year !== 0 ? year : null;
};

/** What stands behind a label in brackets says which of several it is: "Dune (Roman)". */
const label = (text: string) => text.replace(/\s*\([^()]*\)$/, '').trim() || text;

/** At most `WIKIDATA_ASKED` works; those that Wikidata does not know are missing in the answer. */
export async function factsOf(
  client: Polite,
  works: readonly number[],
): Promise<Map<number, Facts>> {
  // Of several items for one work the one that is known in most languages speaks for it.
  const items = new Map<string, Map<string, Facts>>();
  const itemOf = (ol: string, item: string) => {
    const known = items.get(ol) ?? new Map<string, Facts>();
    items.set(ol, known);
    const entry = known.get(item) ?? { labels: {}, year: null, series: null };
    known.set(item, entry);
    return entry;
  };
  const ids = works.map((id) => `OL${id}W`);
  for (const row of await ask(client, labelsQuery(ids))) {
    const language = row.label?.['xml:lang'] as (typeof LANGUAGES)[number] | undefined;
    if (!row.ol || !row.item || !row.label || language === undefined) continue;
    itemOf(row.ol.value, row.item.value).labels[language] ??= label(row.label.value);
  }
  for (const row of await ask(client, factsQuery(ids))) {
    if (!row.ol || !row.item) continue;
    const entry = itemOf(row.ol.value, row.item.value);
    const year = yearOf(row.date?.value);
    if (year !== null && (entry.year === null || year < entry.year)) entry.year = year;
    const number = Number(row.ordinal?.value ?? NaN);
    if (row.series && Number.isFinite(number) && number >= 0 && entry.series === null)
      entry.series = { name: label(row.series.value), number };
  }
  const facts = new Map<number, Facts>();
  for (const [ol, known] of items) {
    const [best] = [...known.values()].sort(
      (a, b) => Object.keys(b.labels).length - Object.keys(a.labels).length,
    );
    if (best !== undefined) facts.set(workNumber(ol), best);
  }
  return facts;
}

export interface Writer {
  /** In English; empty when Wikidata has none. */
  name: string;
  /** Codes such as "it": what the author writes and speaks. */
  languages: string[];
  /** How many Wikipedias have an article about the author. */
  known: number;
}

/** At most `WIKIDATA_ASKED` authors by their key at Open Library ("OL26320A"). */
export async function writersOf(
  client: Polite,
  keys: readonly string[],
): Promise<Map<string, Writer>> {
  const query = `SELECT ?ol ?known (SAMPLE(?label) AS ?name) (GROUP_CONCAT(DISTINCT ?code) AS ?codes) WHERE {
  VALUES ?ol { ${values(keys)} }
  ?item wdt:P648 ?ol ; wikibase:sitelinks ?known .
  OPTIONAL { ?item rdfs:label ?label . FILTER(LANG(?label) = "en") }
  OPTIONAL { ?item wdt:P103|wdt:P6886|wdt:P1412 ?language . ?language wdt:P218 ?code . }
} GROUP BY ?ol ?item ?known`;
  const writers = new Map<string, Writer>();
  for (const row of await ask(client, query)) {
    const key = row.ol?.value ?? '';
    const known = Number(row.known?.value ?? 0);
    // Of two people with one number the better known.
    if (key === '' || (writers.get(key)?.known ?? -1) >= known) continue;
    writers.set(key, {
      name: label(row.name?.value ?? ''),
      languages: (row.codes?.value ?? '').split(' ').filter((code) => code !== ''),
      known,
    });
  }
  return writers;
}

/** What a person is called: the main name first. `pens` are the names that they wrote under. */
export interface PersonNames {
  name: string;
  pens: string[];
  /** Other ways to write or say the name, by Wikidata's readers. */
  also: string[];
}

/** At most `WIKIDATA_ASKED` authors by their key at Open Library. */
export async function namesOfPeople(
  client: Polite,
  keys: readonly string[],
): Promise<Map<string, PersonNames>> {
  const query = `SELECT ?ol ?name ?pen ?also WHERE {
  VALUES ?ol { ${values(keys)} }
  ?item wdt:P648 ?ol .
  { ?item rdfs:label ?name . FILTER(LANG(?name) = "en") }
  UNION { ?item wdt:P742 ?pen . }
  UNION { ?item skos:altLabel ?also . FILTER(LANG(?also) = "en") }
}`;
  const people = new Map<string, PersonNames>();
  for (const row of await ask(client, query)) {
    if (!row.ol) continue;
    const person = people.get(row.ol.value) ?? { name: '', pens: [], also: [] };
    people.set(row.ol.value, person);
    if (row.name) person.name ||= label(row.name.value);
    if (row.pen) person.pens.push(row.pen.value);
    if (row.also) person.also.push(row.also.value);
  }
  return people;
}

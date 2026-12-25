// What Open Library's search says about a work, in the short form the catalogue is made from.
// No Dart counterpart.

/** The fields to ask the search for. */
export const WORK_FIELDS = [
  'key',
  'title',
  'subtitle',
  'author_name',
  'author_key',
  'first_publish_year',
  'publish_year',
  'cover_i',
  'cover_edition_key',
  'number_of_pages_median',
  'subject',
  'language',
  'readinglog_count',
  'already_read_count',
  'ratings_count',
  'ratings_average',
  'edition_count',
  'series_name',
  'series_position',
  'series_key',
  'id_goodreads',
  'id_wikidata',
] as const;

export interface Work {
  /** 45883 for OL45883W. */
  id: number;
  title: string;
  subtitle: string;
  authors: { key: string; name: string }[];
  /** The earliest of its editions, as Open Library has it: often wrong. 0 when unknown. */
  year: number;
  /** The years of all its editions, in order. */
  years: number[];
  cover: number;
  /** The edition the cover is of: 7353617 for OL7353617M. 0 when Open Library does not say. */
  coverEdition: number;
  pages: number;
  subjects: string[];
  languages: string[];
  /** Readers who want to read it, are reading it or have read it. */
  readers: number;
  read: number;
  ratings: number;
  stars: number;
  editions: number;
  series: { name: string; number: number | null } | null;
  goodreads: number[];
  /** Whether Open Library knows an item of Wikidata for it. */
  wikidata: boolean;
  /** Titles of editions that the search has found it by, when they are others than its own. */
  others: string[];
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const texts = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
const count = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.round(value) : 0;
const line = (value: unknown): string =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';

/** The number in "OL45883W" or "/works/OL45883W"; 0 for anything else. */
export const workNumber = (key: unknown): number =>
  Number(/^(?:\/works\/)?OL(\d{1,14})W$/.exec(typeof key === 'string' ? key : '')?.[1] ?? 0);

/** The number in "OL7353617M" or "/books/OL7353617M"; 0 for anything else. */
export const editionNumber = (key: unknown): number =>
  Number(/^(?:\/books\/)?OL(\d{1,14})M$/.exec(typeof key === 'string' ? key : '')?.[1] ?? 0);

export interface Edition {
  title: string;
  subtitle: string;
  languages: string[];
  /** 0 without one. */
  cover: number;
}

/** The edition that the search answers with; its title is empty when there is none. */
export function editionOf(doc: unknown): Edition {
  const docs = isObject(doc) && isObject(doc.editions) ? doc.editions.docs : null;
  const edition: unknown = Array.isArray(docs) ? docs[0] : null;
  if (!isObject(edition)) return { title: '', subtitle: '', languages: [], cover: 0 };
  return {
    title: line(edition.title),
    subtitle: line(edition.subtitle),
    languages: texts(edition.language),
    cover: count(edition.cover_i),
  };
}

/** One entry of the search's `docs`; null when it is not a work with a title. */
export function readWork(doc: unknown): Work | null {
  if (!isObject(doc)) return null;
  const id = workNumber(doc.key);
  const title = line(doc.title);
  if (id === 0 || title === '') return null;
  const keys = texts(doc.author_key);
  const year = Number(doc.first_publish_year ?? 0);
  const seriesName = line(texts(doc.series_name)[0]);
  const edition = editionOf(doc).title;
  const position = /^\s*(\d+(?:\.\d+)?)\s*$/.exec(texts(doc.series_position)[0] ?? '')?.[1];
  return {
    id,
    title,
    subtitle: line(doc.subtitle),
    authors: texts(doc.author_name)
      .map((name, at) => ({ key: keys[at] ?? '', name: line(name) }))
      .filter(({ name }) => name !== ''),
    year: Number.isInteger(year) ? year : 0,
    years: (Array.isArray(doc.publish_year) ? doc.publish_year : [])
      .filter((value): value is number => Number.isInteger(value))
      .sort((a, b) => a - b),
    cover: count(doc.cover_i),
    coverEdition: editionNumber(doc.cover_edition_key),
    pages: count(doc.number_of_pages_median),
    subjects: texts(doc.subject).map(line),
    languages: texts(doc.language),
    readers: count(doc.readinglog_count),
    read: count(doc.already_read_count),
    ratings: count(doc.ratings_count),
    stars: typeof doc.ratings_average === 'number' ? doc.ratings_average : 0,
    editions: count(doc.edition_count),
    series:
      seriesName === ''
        ? null
        : { name: seriesName, number: position === undefined ? null : Number(position) },
    // Some are whole addresses: "https://www.goodreads.com/book/show/1482132.Harry_Potter".
    goodreads: [
      ...new Set(
        texts(doc.id_goodreads).map((text) =>
          Number(/(?:^|\/show\/)(\d{1,12})/.exec(text)?.[1] ?? 0),
        ),
      ),
    ].filter((number) => number > 0),
    wikidata: texts(doc.id_wikidata).length > 0,
    others: edition === '' || edition === title ? [] : [edition],
  };
}

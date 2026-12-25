// Every book there is to show, by one number: first those of the catalogue, by their place in it,
// then those that only the chart of the country has.
import type { Catalogue } from '../../../model/discover/catalogue.ts';
import type { ChartBook, Charts } from '../../../model/discover/charts.ts';
import { authorsOf, finderOf, type Finder } from '../../../model/discover/finder.ts';
import { splitAuthors, titleKey } from '../../../model/discover/text-key.ts';
import { linksOf, type Links } from './links.ts';
import { authorsIn, onePerson, peopleOf, type People } from './people.ts';
import { seriesNamed, volumesNamed } from './sets.ts';
import { versionsIn, type FindVersion, type Version } from './versions.ts';
import { sharesName, volumesInTitle, type Volume } from './volumes.ts';

/** What is worked out once for a catalogue. */
export interface CatalogueIndex {
  readonly data: Catalogue;
  readonly finder: Finder;
  readonly people: People;
  /** The numbers of the authors of a book, each person once. */
  readonly authorsAt: (at: number) => readonly number[];
  /** Of authors with several names only: the number that stands for each. */
  readonly person: ReadonlyMap<number, number>;
  readonly links: Links;
  /** Place in the list of series, or -1, and the number in it. */
  readonly seriesOf: Int32Array;
  readonly numberOf: Float64Array;
  /** The books of each series, by number; of the same number the most read first. */
  readonly volumes: readonly (readonly number[])[];
  /** The series an author has volumes in. */
  readonly seriesBy: ReadonlyMap<number, readonly number[]>;
  /** The books that hold a whole series whose volumes are here too, such as "The Lord of the Rings". */
  readonly wholeOf: ReadonlyMap<number, number>;
  /** The books that are another version of others. */
  readonly versions: ReadonlyMap<number, Version>;
  /** For books that the catalogue does not have. */
  readonly versionOf: FindVersion;
  /** Of several entries for one book, the first; itself otherwise. */
  mainOf(at: number): number;
  /** What a book of the library was found as. */
  readonly found: Map<string, number>;
}

export const NO_CATALOGUE: Catalogue = {
  format: 1,
  made: '',
  authors: [],
  series: [],
  work: [],
  title: [],
  author: [],
  year: [],
  pages: [],
  cover: [],
  genre: [],
  readers: [],
  like: [],
  weight: [],
  inSeries: [],
  titles: {},
  also: [],
};

export function indexCatalogue(catalogue: Catalogue, turned: number): CatalogueIndex {
  const links = linksOf(catalogue, turned);
  // The lists are in `links` now, and they are most of the memory.
  const data = { ...catalogue, like: [], weight: [] };
  const count = data.work.length;
  const person = onePerson(data);
  const authorsAt = authorsIn(data, person);
  const seriesOf = new Int32Array(count).fill(-1);
  const numberOf = new Float64Array(count);
  const volumes: number[][] = data.series.map(() => []);
  for (const [at, series, number] of data.inSeries) {
    seriesOf[at] = series;
    numberOf[at] = number;
    volumes[series]!.push(at);
  }
  for (const books of volumes) books.sort((a, b) => numberOf[a]! - numberOf[b]! || a - b);
  const seriesBy = new Map<number, number[]>();
  for (const [at, series] of data.inSeries)
    for (const author of authorsAt(at)) {
      const known = seriesBy.get(author);
      if (known === undefined) seriesBy.set(author, [series]);
      else if (!known.includes(series)) known.push(series);
    }
  const finder = finderOf(data);
  const names = data.series.map(titleKey);
  const versionOf = versionsIn(data, authorsAt, links, names, volumes, (at) => ({
    series: seriesOf[at]!,
    number: numberOf[at]!,
  }));
  const versions = new Map<number, Version>();
  data.title.forEach((title, at) => {
    const version = versionOf({
      at,
      title,
      genres: data.genre[at]!,
      series: seriesOf[at]! < 0 ? '' : data.series[seriesOf[at]!]!,
      authors: authorsAt(at),
    });
    if (version !== null) versions.set(at, version);
  });
  const main = new Int32Array(count).fill(-1);
  return {
    data,
    finder,
    people: peopleOf(data.authors, undefined, person),
    authorsAt,
    person,
    links,
    seriesOf,
    numberOf,
    volumes,
    seriesBy,
    wholeOf: wholesIn(data, authorsAt, names, seriesOf, seriesBy),
    versions,
    versionOf,
    mainOf(at) {
      if (main[at]! < 0) {
        const found = finder.byName(data.title[at]!, authorsOf(data, at));
        main[at] = found < 0 ? at : Math.min(found, at);
      }
      return main[at]!;
    },
    found: new Map(),
  };
}

/** Books that are no volume themselves and have the name of a series of their author. */
function wholesIn(
  data: Catalogue,
  authorsAt: (at: number) => readonly number[],
  names: readonly string[],
  seriesOf: Int32Array,
  seriesBy: ReadonlyMap<number, readonly number[]>,
): Map<number, number> {
  const wholes = new Map<number, number>();
  for (let at = 0; at < seriesOf.length; at++) {
    if (seriesOf[at]! >= 0) continue;
    const near = authorsAt(at).flatMap((author) => seriesBy.get(author) ?? []);
    if (near.length === 0) continue;
    const title = titleKey(data.title[at]!);
    const series = near.find((each) => names[each] === title);
    if (series !== undefined) wholes.set(at, series);
  }
  return wholes;
}

export interface Books {
  readonly index: CatalogueIndex;
  readonly charts: Charts | null;
  /** So many are of the catalogue; higher numbers are books that only the chart has. */
  readonly known: number;
  readonly count: number;
  /** Bit mask, from the catalogue and the chart together. */
  readonly genres: Int32Array;
  /** 0 when unknown. */
  readonly pages: Int32Array;
  readonly year: Int32Array;
  /** How much each is read, 0 to 1; 0 for those that only the chart has. */
  readonly readers: Float32Array;
  readonly people: People;
  authorsAt(id: number): readonly number[];
  chartAt(id: number): ChartBook | null;
  /** What it is another version of, if it is one. */
  versionAt(id: number): Version | null;
  /** For a book that only the chart has: which later volume it is, if its title says so. */
  laterVolumeAt(id: number): LaterVolume | null;
  /** The number of the book at a place in the chart's list. */
  readonly ofChart: Int32Array;
  /** The numbers a book of the library goes by: none, one, or one in the catalogue and one in the chart. */
  find(book: { title: string; author: string; olid: string | null }): number[];
  /** -1 when there is none. */
  byKey(key: string): number;
}

export interface LaterVolume extends Volume {
  /** The catalogue's series, or -1. */
  readonly series: number;
}

const WORK = /^OL([1-9]\d{0,14})W$/;
export const workNumber = (olid: string | null): number =>
  Number(WORK.exec(olid?.trim().replace(/^\/works\//, '') ?? '')?.[1] ?? 0);

export function joinBooks(index: CatalogueIndex, charts: Charts | null): Books {
  const { data, finder } = index;
  const known = data.work.length;
  const inChart = charts?.books ?? [];
  const ofChart = new Int32Array(inChart.length);
  const chartOf = new Int32Array(known).fill(-1);
  const remember = (cache: Map<string, number>, key: string, find: () => number) => {
    let id = cache.get(key);
    if (id === undefined) cache.set(key, (id = find()));
    return id;
  };
  const findKnown = (title: string, author: string) =>
    remember(index.found, `${title}\n${author}`, () => finder.byName(title, author));
  /** Places in the chart of the books that the catalogue does not have. */
  const others: number[] = [];
  inChart.forEach((book, place) => {
    let at = book.work === undefined ? -1 : finder.byWork(book.work);
    // The chart may have been made with another catalogue than the one that is here.
    if (at < 0) at = findKnown(book.title, book.author);
    ofChart[place] = at >= 0 ? at : known + others.length;
    if (at < 0) others.push(place);
    // Two editions in one chart: the one that is higher up.
    else if (chartOf[at]! < 0) chartOf[at] = place;
  });
  const count = known + others.length;
  const extended = (list: readonly number[]) => {
    const all = new Int32Array(count);
    all.set(list);
    return all;
  };
  const genres = extended(data.genre);
  inChart.forEach((book, place) => (genres[ofChart[place]!]! |= book.genre));
  const readers = new Float32Array(count);
  data.readers.forEach((value, at) => (readers[at] = value / 99));

  const otherBooks = others.map((place) => inChart[place]!);
  const people = peopleOf(
    otherBooks.flatMap(({ author }) => splitAuthors(author)),
    index.people,
  );
  const otherAuthors = otherBooks.map(({ author }) => people.find(author));
  const otherFinder = finderOf({
    ...NO_CATALOGUE,
    work: otherBooks.map((_, i) => i + 1),
    title: otherBooks.map(({ title }) => title),
    authors: otherBooks.map(({ author }) => author),
    author: otherBooks.map((_, i) => i),
  });
  const versions = new Map<number, Version>();
  otherBooks.forEach(({ title, genre }, i) => {
    const authors = otherAuthors[i]!;
    const version = index.versionOf({
      at: -1,
      title,
      genres: genre,
      series: '',
      authors,
    });
    if (version !== null) versions.set(known + i, version);
    else {
      // Who has volumes of a series does not need the box set of it.
      const of = volumesNamed(index, title, null, authors);
      if (of.length > 0) versions.set(known + i, { of, whole: true });
    }
  });
  const later = laterVolumes();
  const foundOther = new Map<string, number>();
  const byApple = new Map(inChart.map(({ id }, place) => [id, ofChart[place]!]));

  return {
    index,
    charts,
    known,
    count,
    genres,
    pages: extended(data.pages),
    year: extended(data.year),
    readers,
    people,
    authorsAt(id) {
      return id < known ? index.authorsAt(id) : otherAuthors[id - known]!;
    },
    chartAt(id) {
      const place = id < known ? chartOf[id]! : others[id - known]!;
      return place < 0 ? null : inChart[place]!;
    },
    versionAt: (id) => index.versions.get(id) ?? versions.get(id) ?? null,
    laterVolumeAt: (id) => later.get(id) ?? null,
    ofChart,
    find({ title, author, olid }) {
      const key = `${title}\n${author}`;
      const work = workNumber(olid);
      let at = work > 0 ? finder.byWork(work) : -1;
      if (at < 0) at = findKnown(title, author);
      const other = remember(foundOther, key, () => otherFinder.byName(title, author));
      return [...(at < 0 ? [] : [at]), ...(other < 0 ? [] : [known + other])];
    },
    byKey(key) {
      const work = workNumber(key);
      return work > 0 ? finder.byWork(work) : (byApple.get(key) ?? -1);
    },
  };

  function laterVolumes(): Map<number, LaterVolume> {
    const isFrench = charts?.country === 'fr';
    const authorsOfId = (id: number) =>
      id < known ? index.authorsAt(id) : otherAuthors[id - known]!;
    const said = inChart.map(({ title }, place) => ({
      ...volumesInTitle(title, isFrench),
      authors: authorsOfId(ofChart[place]!),
    }));
    /** "Asterix 18" is a volume when there is an "Asterix 17"; there is no "Catch-21". */
    const hasOthers = ({ names, number }: Volume, authors: readonly number[], author: string) =>
      said.some(
        (other) =>
          other.authors.some((each) => authors.includes(each)) &&
          other.volumes.some((each) => each.number !== number && sharesName(each.names, names)),
      ) || names.some((name) => findKnown(name, author) >= 0);
    const all = new Map<number, LaterVolume>();
    others.forEach((place, i) => {
      const { isSure, volumes, authors } = said[place]!;
      for (const volume of volumes) {
        if (volume.number <= 1) continue;
        const series = seriesNamed(index, volume.names, authors);
        if (!isSure && series < 0 && !hasOthers(volume, authors, otherBooks[i]!.author)) continue;
        all.set(known + i, { ...volume, series });
        break;
      }
    });
    return all;
  }
}

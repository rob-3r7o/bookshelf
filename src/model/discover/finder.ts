// Finds a book of the library, or of a chart, in the catalogue by its title and author, however
// they are written and in whichever of the catalogue's languages. In doubt it finds nothing: a
// wrong book would tell the reader's taste wrongly and show somebody else's cover.
import { TITLE_LANGUAGES, type Catalogue } from './catalogue.ts';
import {
  COUNTS,
  nameKeys,
  plainText,
  similarAuthors,
  splitAuthors,
  titleKey,
  titleSegments,
  VOLUME_WORDS,
  type Segment,
} from './text-key.ts';

export interface Finder {
  /** By the number of an Open Library work: the place in the catalogue, or -1. */
  byWork(work: number): number;
  /**
   * The place in the catalogue, or -1. Without an author nothing is found: too many share a title. A
   * book is also found by the other name of an author who has two.
   */
  byName(title: string, author: string): number;
  /** All books of this whole title (a `titleKey`), whoever wrote them. */
  called(key: string): readonly number[];
}

/** The names of the authors of the book at `at`, as shown. */
export function authorsOf(catalogue: Catalogue, at: number): string {
  const author = catalogue.author[at]!;
  return (Array.isArray(author) ? author : [author]).map((i) => catalogue.authors[i]!).join(', ');
}

/** What the books of an author are called, as keys. Lists of places, the most read first. */
interface Shelf {
  titles: Map<string, number[]>;
  /** Titles in other languages and further names. */
  names: Map<string, number[]>;
  /** What stands before a subtitle: many books are known by that alone. */
  heads: Map<string, number[]>;
  /** What follows the name of a series, with that name. */
  tails: Map<string, { at: number; head: string }>;
  /** The volumes of each series, by everything the series is called. */
  series: Map<string, Volume[]>;
}

type Volume = readonly [at: number, number: number];

/** What goes with a title and says nothing about it: "Dune (Special Edition)", "Circe: A Novel". */
const NOTE =
  /\b(?:novel|roman|romanzo|novela|thriller|memoir|bestseller|edition|edizione|ausgabe|edicion|cover|tie in|unabridged|deluxe|e ?book|kindle|hardcover|paperback|tascabile|taschenbuch|poche|bolsillo|classics?|annotated|illustrat\w*|anniversar\w*)\b/;

/** "Dune - Il ciclo di Dune" */
const OF_A_SERIES =
  /\b(?:series?|saga|cycle|ciclo|zyklus|reihe|cronache|cronicas|chroni\w+|trilog\w+)\b/;

/** What goes with a title and makes it another book. */
const OTHER_BOOK =
  /\b(?:graphic|comics?|fumett[oi]|manga|bande dessinee|workbook|quaderno|arbeitsbuch|summary|riassunto|zusammenfassung|resumen|study guide|companion|journal|calendar|kalender|cookbook|colou?ring|malbuch|box ?set|cofanetto|schuber|sammelband|coffret|estuche|omnibus|preview|sampler|excerpt|leseprobe|estratto|extrait|screenplay)\b/;

/** "Hunger Games (#1-3)", "Books 1 – 3", but no years. */
const SEVERAL = /(?<![\d-])\d{1,2}\s*[-–—]\s*\d{1,2}(?![\d-])/;

const add = <T>(index: Map<string, T[]>, key: string, value: T) => {
  const known = index.get(key);
  if (known === undefined) index.set(key, [value]);
  else if (!known.includes(value)) known.push(value);
};

const PART = new RegExp(`^(?:${VOLUME_WORDS}|episod\\w*|\\d+\\w*)$`);
/** "Segunda parte", "1er épisode": says nothing about which series. */
const isPart = (key: string) => key.split(' ').every((word) => PART.test(word) || word in COUNTS);

export function finderOf(catalogue: Catalogue): Finder {
  const { titles, also, inSeries, series } = catalogue;
  const works = new Map(catalogue.work.map((work, at) => [work, at]));

  // Only the authors are looked at beforehand. Of the 60,000 titles a library needs those of its
  // own authors: their shelves are made when they are asked for.
  const byKey = new Map<string, number[]>();
  catalogue.authors.forEach((name, author) => {
    for (const key of nameKeys(name)) add(byKey, key, author);
  });
  const booksOf: number[][] = catalogue.authors.map(() => []);
  catalogue.author.forEach((author, at) => {
    if (typeof author === 'number') booksOf[author]!.push(at);
    else for (const each of new Set(author)) booksOf[each]!.push(at);
  });
  const further = new Map<number, string[]>();
  for (const [at, title] of also) {
    const known = further.get(at);
    if (known === undefined) further.set(at, [title]);
    else known.push(title);
  }
  const place = new Map(inSeries.map(([at, name, number]) => [at, { name, number }]));
  let seriesNames: Set<string> | null = null;
  /** "Dune" by somebody else than Frank Herbert is not "Dune: House Harkonnen" either. */
  const isAnySeries = (key: string) =>
    (seriesNames ??= new Set(series.map((name) => titleKey(name)))).has(key);

  function namesOf(at: number): string[] {
    const names = [...(further.get(at) ?? [])];
    for (const language of TITLE_LANGUAGES) {
      const title = titles[language]?.[at];
      if (title !== undefined) names.push(title);
    }
    return names;
  }

  function makeShelf(books: readonly number[]): Shelf {
    const shelf: Shelf = {
      titles: new Map(),
      names: new Map(),
      heads: new Map(),
      tails: new Map(),
      series: new Map(),
    };
    const volumes = new Map<number, Volume[]>();
    for (const at of books) {
      const volume = place.get(at);
      if (volume === undefined) continue;
      const known = volumes.get(volume.name);
      if (known === undefined) volumes.set(volume.name, [[at, volume.number]]);
      else known.push([at, volume.number]);
    }
    const nameSeries = (key: string, list: readonly Volume[]) => {
      if (key !== '') for (const volume of list) add(shelf.series, key, volume);
    };
    for (const [name, list] of volumes) {
      const text = series[name]!;
      nameSeries(titleKey(text), list);
      // "Star Wars: The Thrawn Trilogy", "Percy Jackson and the Olympians"
      nameSeries(titleKey(text.split(/: | and the /)[0]!), list);
    }
    const heads = new Map<string, number[]>();
    /** By the head: the pieces after it that could be titles. */
    const tails: [head: string, tail: string, at: number][] = [];
    for (const at of books) {
      const own = titleKey(catalogue.title[at]!);
      const names = namesOf(at);
      add(shelf.titles, own, at);
      for (const name of names) {
        const key = titleKey(name);
        if (key !== '' && key !== own) add(shelf.names, key, at);
        // The first volume of "The Hunger Games" has the name of all, in every language.
        if (shelf.series.has(own)) nameSeries(key, shelf.series.get(own)!);
      }
      for (const name of [catalogue.title[at]!, ...names]) {
        const [head, ...rest] = titleSegments(name);
        if (head === undefined || rest.length === 0 || head.name === '') continue;
        add(heads, head.key, at);
        const [tail] = rest;
        if (rest.length === 1 && tail!.number === null && !tail!.inBrackets && tail!.name !== '')
          tails.push([head.key, tail!.key, at]);
      }
    }
    for (const [key, list] of heads) {
      if (list.length === 1) {
        if (!shelf.series.has(key) && !isAnySeries(key)) shelf.heads.set(key, list);
        continue;
      }
      // "Die Tribute von Panem – Tödliche Spiele" and "– Gefährliche Liebe": the name of a series.
      const [first] = list;
      const name = place.get(first!)?.name;
      if (name !== undefined && list.every((at) => place.get(at)?.name === name))
        nameSeries(key, volumes.get(name)!);
    }
    // Books that share a head are told apart by the rest: "Tödliche Spiele" is one of them.
    const owners = new Map<string, number[]>();
    for (const [head, tail, at] of tails)
      if (heads.get(head)!.length > 1 && !NOTE.test(tail) && !isPart(tail)) add(owners, tail, at);
    for (const [tail, list] of owners)
      if (
        list.length === 1 &&
        !shelf.titles.has(tail) &&
        !shelf.names.has(tail) &&
        !shelf.series.has(tail) &&
        !isAnySeries(tail)
      )
        shelf.tails.set(tail, {
          at: list[0]!,
          head: tails.find(([, each]) => each === tail)![0],
        });
    return shelf;
  }

  /** All titles whoever wrote the book, for the few questions without an author. */
  let whole: Map<string, number[]> | null = null;

  /** The other names of an author: "Richard Bachman" and "Stephen King". */
  const otherNames = new Map<number, number[]>();
  for (const [pen, main] of catalogue.pen ?? [])
    for (const [one, other] of [
      [pen, main],
      [main, pen],
    ] as const)
      otherNames.set(one, [...(otherNames.get(one) ?? []), other]);

  const shelves = new Map<number, Shelf>();
  function shelfOf(author: number): Shelf {
    const known = shelves.get(author);
    if (known !== undefined) return known;
    const shelf = makeShelf(booksOf[author]!);
    shelves.set(author, shelf);
    return shelf;
  }
  /** The authors whose name may be this one. */
  function authorsCalled(author: string): number[] {
    const authors = new Set(
      splitAuthors(author)
        .flatMap(nameKeys)
        .flatMap((key) => byKey.get(key) ?? []),
    );
    return [...authors].filter((each) => similarAuthors(author, catalogue.authors[each]!));
  }

  function find(title: string, own: readonly Shelf[]): number {
    const look = (index: 'titles' | 'names' | 'heads', key: string): number => {
      const found = own.flatMap((shelf) => shelf[index].get(key) ?? []);
      return found.length === 0 ? -1 : Math.min(...found);
    };
    const called = (key: string): number => {
      const at = look('titles', key);
      return at >= 0 ? at : look('names', key);
    };
    /** By what follows the name of a series: alone, or after that name. */
    const tail = (key: string, head: string | null): number => {
      const found = own.flatMap((shelf) => shelf.tails.get(key) ?? []);
      const fitting = found.filter((each) => head === null || each.head === head);
      return fitting.length === 0 ? -1 : Math.min(...fitting.map(({ at }) => at));
    };
    let whole = called(titleKey(title));
    if (whole < 0) whole = tail(titleKey(title), null);
    if (whole >= 0) return whole;

    const segments = titleSegments(title);
    const [first] = segments;
    if (first === undefined) return -1;
    const volumesOf = (name: string) => own.flatMap((shelf) => shelf.series.get(name) ?? []);
    const isSeries = ({ name }: Segment) => name !== '' && volumesOf(name).length > 0;
    /** The number of a volume that goes with this piece: its own, or one that stands alone. */
    const numberOf = (segment: Segment) =>
      segment.number ??
      segments.find(({ name, number }) => name === '' && number !== null)?.number ??
      null;

    // The title is a piece that is a title and not the name of a series as well.
    const found = new Set<number>();
    /** The pieces that say which book it is. */
    const telling = new Set<Segment>();
    for (const segment of segments) {
      if (segment.name === '' || segment.inBrackets || isSeries(segment)) continue;
      let at = called(segment.key);
      if (at < 0 && segment === first) at = look('heads', segment.key);
      if (at < 0 && segment !== first) at = tail(segment.key, first.name);
      let number = segment.number === null ? numberOf(segment) : null;
      if (at < 0 && segment.number !== null) {
        at = called(segment.name);
        number = segment.number;
      }
      // In "Il trono di spade 2" the first volume lends its name to the others.
      if (at >= 0 && number !== null && number > 1 && (place.get(at)?.number ?? 1) <= 1) continue;
      if (at < 0) continue;
      found.add(at);
      telling.add(segment);
    }
    // "L'amica geniale - Storia del nuovo cognome": the name of the first, and the title.
    if (found.size === 2) {
      const [one, two] = [...found].map((at) => ({ at, ...place.get(at) }));
      if (one!.name !== undefined && one!.name === two!.name)
        for (const { at, number } of [one!, two!]) if (number === 1) found.delete(at);
    }
    if (found.size > 1) return -1;
    for (const at of found) {
      const volume = place.get(at);
      // "Dune - Tome 2 Le Messie de Dune": the first volume again, and one whose title is not known.
      const other = segments.find(
        (segment) =>
          !telling.has(segment) &&
          !segment.inBrackets &&
          segment.name !== '' &&
          segment.number !== null &&
          segment.number > 1 &&
          !NOTE.test(segment.key),
      );
      if (volume === undefined || volume.number > 1 || other === undefined) return at;
      const those = inSeries.filter(
        ([, name, number]) => name === volume.name && number === other.number,
      );
      return those.length === 1 ? those[0]![0] : -1;
    }

    // Only a series is known. Its number says which volume; without one it has to be the first,
    // and nothing else may be said: "Hunger Games - L'alba sulla mietitura" is not that.
    const name = segments.find(isSeries);
    if (name === undefined) return -1;
    const number = numberOf(name) ?? segments.find((segment) => segment.number !== null)?.number;
    if (number !== undefined) {
      const volumes = new Set(
        volumesOf(name.name).flatMap(([at, of]) => (of === number ? [at] : [])),
      );
      return volumes.size === 1 ? [...volumes][0]! : -1;
    }
    if (name !== first) return -1;
    const saysMore = segments.some(
      (segment) =>
        !segment.inBrackets &&
        segment !== name &&
        !NOTE.test(segment.key) &&
        !(OF_A_SERIES.test(segment.key) && segment.key.includes(name.key)),
    );
    return saysMore ? -1 : called(name.key);
  }

  const isSameTitle = (a: number, b: number) =>
    titleKey(catalogue.title[a]!) === titleKey(catalogue.title[b]!);

  return {
    byWork: (work) => works.get(work) ?? -1,
    byName(title, author) {
      const own = authorsCalled(author);
      if (own.length === 0 || titleKey(title) === '') return -1;
      let at = find(title, own.map(shelfOf));
      const others = new Set(own.flatMap((each) => otherNames.get(each) ?? []));
      for (const each of own) others.delete(each);
      if (others.size > 0) {
        const other = find(title, [...others].map(shelfOf));
        if (at < 0) at = other;
        // A book of the same title under each name: nobody knows which it is.
        else if (other >= 0 && other !== at && isSameTitle(at, other)) return -1;
      }
      // A book of several volumes is none of them.
      if (place.has(at) && SEVERAL.test(title)) return -1;
      const other = at < 0 ? null : OTHER_BOOK.exec(plainText(title));
      if (other === null) return at;
      const isNamed = [catalogue.title[at]!, ...namesOf(at)].some((name) =>
        plainText(name).includes(other[0]),
      );
      return isNamed ? at : -1;
    },
    called(key) {
      if (whole === null) {
        whole = new Map();
        for (let at = 0; at < catalogue.title.length; at++)
          for (const name of [catalogue.title[at]!, ...namesOf(at)]) add(whole, titleKey(name), at);
      }
      return whole.get(key) ?? [];
    },
  };
}

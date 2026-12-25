// Other versions of a book, which nobody needs who has it: its graphic novel, an illustrated
// edition, the companion to the film, a part of it, two books in one. Titles alone do not tell:
// "Dune Messiah" and "Batman: A Death in the Family" are books of their own. So a title has to say
// that it is a version, or be that of a comic, and name the other book in full; and unless it can be
// no other, the two have an author or readers in common.
import type { Catalogue } from '../../../model/discover/catalogue.ts';
import { genreMask } from '../../../model/discover/genres.ts';
import { plainText, titleKey } from '../../../model/discover/text-key.ts';
import type { Links } from './links.ts';

export interface Version {
  /** The books it is a version of; of a guide to a series, all volumes. */
  readonly of: readonly number[];
  /** It has their whole text: who has it has them. */
  readonly whole: boolean;
}

/** A book that may be a version of one in the catalogue. */
export interface Candidate {
  /** Its place in the catalogue; -1 for a book that only the chart has. */
  readonly at: number;
  readonly title: string;
  readonly genres: number;
  /** The name of its series, which may say "Manga". */
  readonly series: string;
  readonly authors: readonly number[];
}

const COMICS = genreMask(['comics']);

const MORE =
  'the|an?|la|le|il|lo|el|die|das|der|eine?|un|una|une|and|full|colou?r|new|first|original|official|unofficial|complete|ultimate|essential|insiders|illustrated|deluxe|special|collectors|anniversary|movie|film|tv|authorized|ufficiale|offizielle[rs]?|officiel(?:le)?|oficial|grosse|grande';
/** The same story told in another way: a title of its own may say so as well. */
const RETOLD =
  'graphic (?:novel|adaptation|edition)|manga(?: classics| edition)?|comic (?:book|adaptation)|(?:roman|romanzo) (?:graphique|a fumetti)|a fumetti|novela grafica|bande dessinee|en bd|als comic|screenplay|stage play|young readers edition|adapted for young readers';
/** The same text once more. */
const EDITION =
  '(?:illustrated|annotated|collectors|anniversary|deluxe|special|movie tie in) edition|(?:illustrated|annotated)$|edizione (?:illustrata|speciale|deluxe|integrale)|(?:illustrierte|vollstandige) ausgabe|schmuckausgabe|edition (?:illustree|collector|integrale)|edicion (?:ilustrada|especial)';
const SHORTENED = 'abridged(?: edition)?|gekurzte ausgabe|version abregee|edizione ridotta';
/** About a book or a series: these always belong to another one. */
const ABOUT =
  '(?:(?:movie|film|official|unofficial|illustrated|complete|ultimate) )+(?:companion|guide|cookbook|diary|storybook|handbook)|insiders guide|companion|study guide|sheet music|guida ufficiale|guide officiel|guia oficial|das offizielle (?:handbuch|begleitbuch)';

/** The first that fits: "Illustrated Movie Companion" is no illustrated edition. */
const KINDS = [
  ['about', ABOUT],
  ['retold', RETOLD],
  ['shortened', SHORTENED],
  ['edition', EDITION],
] as const;
type Kind = (typeof KINDS)[number][0];
/** A part of a title that begins with the word, whatever follows: "The Graphic Novel, Vol. 1". */
const BEGINS = KINDS.map(
  ([kind, words]) => [kind, new RegExp(`^(?:(?:${MORE}) )*(?:${words})(?= |$)`)] as const,
);
/** One that ends with it: "The Hobbit Graphic Novel". */
const ENDS = KINDS.map(
  ([kind, words]) => [kind, new RegExp(`^(.+?) (?:(?:${MORE}) )*(?:${words})$`)] as const,
);
/** Quick, for all titles: whether it is worth a closer look. */
const MAYBE =
  /graphi|gr[aá]fica|manga|comic|fumetti|dessin[ée]e|\bbd\b|screenplay|stage play|young readers|illustr|ilustr|annotat|edition|edizione|edici[oó]n|ausgabe|abridged|abr[ée]g[ée]e|companion|guide|gu[ií]d?a|cookbook|diary|storybook|handb|begleitbuch|sheet music|\bpart\b|\//i;
const BREAK = /\s*[:;([{|)\]}]+\s*|\s+[-–—]+\s+|\s*\/\s*|(?<=\p{L}{4}|\p{N})\.\s+/u;
const VOLUME = /,?\s+(?:vol(?:ume|\.)?|book|part|band|tome|tomo)\s*#?\d+.*$/i;
const PIECE = /^(.+?)[,:]?\s+part\s+(?:\d+|one|two|three|four|five|six)\b/i;
/** "Anne Rice's The Vampire Lestat" */
const OWNER = /^(?:\S+\s){1,3}?\S+['’]s\s+(?=\S)/;
const SERIES_WORD = / (?:saga|series|trilogy|books|novels)$/;
/** "The Witches' Companion", "Dark Companion": without the film or a colon that may be a title. */
const LOOSE =
  /^(?!.*(?:movie|film|official|illustrated|complete|ultimate|guide|music|diary|cookbook)).* companion$/;
/** A title of so many words is hardly that of two books, one of so many never. */
const TELLING = 3;
const UNIQUE = 5;

export const authorsIn = ({ author }: Catalogue, at: number): readonly number[] => {
  const one = author[at]!;
  return typeof one === 'number' ? [one] : one;
};

export type FindVersion = (book: Candidate) => Version | null;

/** `names`: the keys of the series; `volumes`: the books of each. */
export function versionsIn(
  data: Catalogue,
  links: Links,
  names: readonly string[],
  volumes: readonly (readonly number[])[],
  placeOf: (at: number) => { series: number; number: number },
): FindVersion {
  const isTitled = (id: number, key: string): boolean => titleKey(data.title[id]!) === key;
  /** By a title that is shown: one it is only recognised by may be that of its series. */
  const isCalled = (id: number, key: string): boolean =>
    isTitled(id, key) ||
    Object.values(data.titles).some((titles) => titleKey(titles[id] ?? '') === key);
  /** By title and further names; the finder's own index of all languages takes much longer to make. */
  let titled: Map<string, number[]> | null = null;
  const inEnglish = (key: string): readonly number[] => {
    if (titled === null) {
      titled = new Map();
      const add = (title: string, id: number) => {
        const of = titled!.get(titleKey(title));
        if (of === undefined) titled!.set(titleKey(title), [id]);
        else if (!of.includes(id)) of.push(id);
      };
      data.title.forEach(add);
      for (const [id, title] of data.also) add(title, id);
    }
    return titled.get(key) ?? [];
  };
  /** The titles in other languages of the books by an author, as keys. */
  const translated = new Map<number, [string, number][]>();
  let booksBy: Map<number, number[]> | null = null;
  const translatedBy = (author: number): [string, number][] => {
    if (booksBy === null) {
      booksBy = new Map();
      for (let id = 0; id < data.author.length; id++)
        for (const each of authorsIn(data, id)) {
          const of = booksBy.get(each);
          if (of === undefined) booksBy.set(each, [id]);
          else of.push(id);
        }
    }
    let known = translated.get(author);
    if (known === undefined) {
      known = (booksBy.get(author) ?? []).flatMap((id) =>
        Object.values(data.titles).flatMap((titles): [string, number][] =>
          titles[id] === undefined ? [] : [[titleKey(titles[id]), id]],
        ),
      );
      translated.set(author, known);
    }
    return known;
  };
  const areLinked = (a: number, b: number): boolean => {
    for (let slot = links.start[a]!; slot < links.start[a + 1]!; slot++)
      if (links.to[slot] === b) return true;
    return false;
  };
  /** Another volume of the same series is no version. */
  const isOtherVolume = (a: number, b: number): boolean => {
    if (a < 0) return false;
    const [one, two] = [placeOf(a), placeOf(b)];
    return (
      one.series >= 0 &&
      one.series === two.series &&
      Math.floor(one.number) !== Math.floor(two.number)
    );
  };
  const sameName = (key: string) => key.replace(/ and /g, ' ').replace(SERIES_WORD, '');
  let series: Map<string, number> | null = null;
  const seriesCalled = (key: string): readonly number[] => {
    series ??= new Map(names.map((name, i) => [sameName(name), i]));
    const found = series.get(sameName(key));
    return found === undefined ? [] : volumes[found]!;
  };

  return ({ at, title, genres, series: ownSeries, authors }) => {
    const isComic = (genres & COMICS) !== 0;
    if (!isComic && !MAYBE.test(title)) return null;
    const isBySame = (id: number) => authorsIn(data, id).some((author) => authors.includes(author));
    /** The catalogue is in English, a chart in the language of its country. */
    const inOthers = (key: string): number[] =>
      at >= 0
        ? []
        : authors.flatMap((author) =>
            translatedBy(author).flatMap(([name, id]) => (name === key ? [id] : [])),
          );
    const others = (key: string) =>
      key === ''
        ? []
        : [...inEnglish(key), ...inOthers(key)].filter(
            (id, i, all) => id !== at && !isOtherVolume(at, id) && all.indexOf(id) === i,
          );
    const near = (id: number) => isBySame(id) || (at >= 0 && areLinked(at, id));
    const parts = title.split(BREAK).filter((part) => part !== '');

    // Two books in one.
    if (title.includes('/')) {
      const both = parts.flatMap((part) => others(titleKey(part)).filter(isBySame).slice(0, 1));
      if (both.length > 0) return { of: [...new Set(both)], whole: true };
    }
    const piece = PIECE.exec(title);
    if (piece !== null) {
      const of = others(titleKey(piece[1]!)).filter(isBySame).slice(0, 1);
      if (of.length > 0) return { of, whole: false };
    }

    // What the title says it is, and what is left: the names of the book it can be a version of.
    let kind: Kind | null = null;
    const names: string[] = [];
    const shorter: string[] = [];
    let owned = '';
    for (const part of parts) {
      const plain = plainText(part);
      const mayBe = MAYBE.test(part);
      const begins = mayBe ? BEGINS.find(([, words]) => words.test(plain)) : undefined;
      kind ??= begins?.[0] ?? null;
      if (begins !== undefined) continue;
      const ends = (mayBe ? ENDS : [])
        .map(([each, words]) => [each, words.exec(plain)?.[1]] as const)
        .find(([, before]) => before !== undefined);
      kind ??= ends?.[0] ?? null;
      names.push(titleKey(ends?.[1] ?? part));
      if (ends === undefined)
        for (const less of [part.replace(VOLUME, ''), part.replace(OWNER, '')])
          if (less !== part) shorter.push(titleKey(less));
      if (OWNER.test(part)) owned = titleKey(part.replace(OWNER, ''));
    }
    if (kind === null && /\bmanga\b|graphic novel/i.test(ownSeries)) kind = 'retold';
    if (kind === null && !isComic) return null;
    const all = names.join(' ');
    const isWhole = (key: string) => key === all || new Set(names).size === 1;
    /** Whether no other book can be meant, though the two have neither author nor readers in common. */
    const isSure = (key: string): boolean => {
      if (kind === null) return false;
      const words = key.split(' ').length;
      if (words >= UNIQUE) return true;
      return isWhole(key) && (words >= TELLING || (kind === 'about' && !isLoose));
    };
    const isLoose = LOOSE.test(plainText(title));
    for (const key of [...new Set([all, ...names, ...shorter])]) {
      const found = others(key);
      const shown = found.filter((id) => isCalled(id, key));
      // In another language, novels are sometimes called like the comics they were made after.
      const books = (
        kind === null
          ? shown.filter((id) => isTitled(id, key))
          : [...shown, ...found.filter((id) => !shown.includes(id))]
      )
        // Of a comic there is no comic: that is another volume.
        .filter((id) => !(isComic || kind === 'retold') || (data.genre[id]! & COMICS) === 0);
      // "Batman" is a novel too, and readers of the comics may well like it.
      const isTelling = kind !== null || key === all || key === owned || key.includes(' ');
      const isLikely = isTelling ? near : isBySame;
      const original =
        books.find(isBySame) ?? books.find(isLikely) ?? (isSure(key) ? shown[0] : undefined);
      if (original !== undefined) return { of: [original], whole: kind === 'edition' && !isComic };
    }
    if (kind !== 'about') return null;
    for (const key of [all, ...names]) {
      const of = seriesCalled(key).filter((id) => id !== at);
      if (of.some(near) || (of.length > 0 && isWhole(key) && !isLoose)) return { of, whole: false };
    }
    return null;
  };
}

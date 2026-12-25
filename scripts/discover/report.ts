// What the builder of the catalogue tells: how much is in the file, what was left out, a sample to
// judge by, and whether the new file is clearly worse than the one before. No Dart counterpart.
import { gzipSync } from 'node:zlib';
import { TITLE_LANGUAGES, type Catalogue } from '../../src/model/discover/catalogue.ts';
import { authorsOf } from '../../src/model/discover/finder.ts';
import { genresOf } from '../../src/model/discover/genres.ts';
import type { LeftOut } from './choose.ts';

/** How many books have what; the names are those of the report. */
export function numbersOf(catalogue: Catalogue): Record<string, number> {
  const { work, title, author, year, pages, cover, genre, like, inSeries, titles, also } =
    catalogue;
  const having = (list: readonly number[]) => list.filter((value) => value !== 0).length;
  const named = new Set(like.flat());
  return {
    books: work.length,
    'with a cover': having(cover),
    'with a year': having(year),
    'with pages': having(pages),
    'with a genre': having(genre),
    'with several authors': author.filter((one) => Array.isArray(one)).length,
    'in a series': inSeries.length,
    ...Object.fromEntries(
      TITLE_LANGUAGES.map((code) => [
        `titles in "${code}"`,
        Object.keys(titles[code] ?? {}).length,
      ]),
    ),
    'other titles': also.length,
    neighbours: like.reduce((sum, list) => sum + list.length, 0),
    'with 8 neighbours or more': like.filter((list) => list.length >= 8).length,
    'named by another book': title.filter((_, at) => named.has(at)).length,
  };
}

/** Less than this of what there was is no change but a loss. */
const LEAST_SHARE = 0.85;

/** Why the new file must not replace the old one; empty when it may. */
export function lossesOf(before: Catalogue, after: Catalogue): string[] {
  const old = numbersOf(before);
  return Object.entries(numbersOf(after)).flatMap(([name, count]) =>
    count < old[name]! * LEAST_SHARE ? [`${name}: ${count} instead of ${old[name]}`] : [],
  );
}

/** Books of every rank, with what stands beside them. */
export function samplesOf(catalogue: Catalogue, count = 10, neighbours = 6): string[] {
  const { title, like } = catalogue;
  const last = title.length - 1;
  const places = new Set(
    Array.from({ length: count }, (_, i) => Math.floor(last * (i / Math.max(1, count - 1)) ** 3)),
  );
  return [...places].map((at) => {
    const list = like[at]!.slice(0, neighbours).map((to) => title[to]!);
    return `${title[at]} (${authorsOf(catalogue, at)}): ${list.join(' · ') || 'nothing'}`;
  });
}

/** So many lines of each kind: somebody has to be able to read them. */
const MOST_LINES = 200;

/**
 * What nobody has seen yet: books that Open Library alone knows, and titles that were different in the
 * last file. The rated books first, then the most read.
 */
export function newsOf(
  catalogue: Catalogue,
  before: Catalogue,
  sources: ReadonlyMap<number, string>,
): { books: string[]; titles: string[] } {
  const places = new Map(before.work.map((work, at) => [work, at]));
  const isRated = (work: number) => sources.get(work) === 'rated';
  const books: string[] = [];
  const titles: [rated: boolean, line: string][] = [];
  catalogue.work.forEach((work, at) => {
    const name = `${catalogue.title[at]} (${authorsOf(catalogue, at)})`;
    const old = places.get(work);
    if (old === undefined) {
      if (!isRated(work)) books.push(name);
      return;
    }
    const changes = [
      ['', before.title[old]!, catalogue.title[at]!],
      ...TITLE_LANGUAGES.map((code) => [
        `${code}: `,
        before.titles[code]?.[old] ?? '',
        catalogue.titles[code]?.[at] ?? '',
      ]),
    ].filter(([, was, is]) => was !== is && is !== '');
    for (const [code, was, is] of changes)
      titles.push([isRated(work), `${name}, ${code}${was || 'nothing'} → ${is}`]);
  });
  titles.sort(([a], [b]) => Number(b) - Number(a));
  return { books, titles: titles.map(([, line]) => line) };
}

/**
 * All that somebody would see of the difference between two files, book by book, the most read first:
 * for reading what another run has made before the app shows it.
 */
export function differencesOf(before: Catalogue, after: Catalogue): Record<string, string[]> {
  const placesIn = ({ work }: Catalogue) => new Map(work.map((id, at) => [id, at]));
  const [old, now] = [placesIn(before), placesIn(after)];
  const lineOf = (catalogue: Catalogue, at: number) =>
    `${catalogue.title[at]} (${authorsOf(catalogue, at)}) [${catalogue.work[at]}]`;
  const only = (catalogue: Catalogue, other: ReadonlyMap<number, number>) =>
    catalogue.work.flatMap((id, at) => (other.has(id) ? [] : [lineOf(catalogue, at)]));
  const both = after.work.flatMap((id, at) => {
    const was = old.get(id);
    return was === undefined ? [] : [{ was, at }];
  });
  const changed = (of: (catalogue: Catalogue, at: number) => string) =>
    both.flatMap(({ was, at }) => {
      const [one, two] = [of(before, was), of(after, at)];
      return one === two ? [] : [`${lineOf(after, at)}: ${one || 'nothing'} → ${two || 'nothing'}`];
    });
  const youngOf = (catalogue: Catalogue, at: number) =>
    genresOf(catalogue.genre[at]!)
      .filter((genre) => genre === 'children' || genre === 'youngadult')
      .join(', ');
  return {
    'books that came': only(after, old),
    'books that went': only(before, now),
    titles: changed(({ title }, at) => title[at]!),
    authors: changed(authorsOf),
    ...Object.fromEntries(
      TITLE_LANGUAGES.map((code) => [
        `titles in "${code}"`,
        changed(({ titles }, at) => titles[code]?.[at] ?? ''),
      ]),
    ),
    'for children or young adults': changed(youngOf),
    covers: changed(({ cover }, at) => (cover[at] === 0 ? '' : String(cover[at]))),
  };
}

export interface Findings {
  /** Where each book comes from, by its work. */
  sources: ReadonlyMap<number, string>;
  /** How the works of the rated books were found. */
  how: Readonly<Record<string, number>>;
  leftOut: LeftOut;
  /** Questions about so many books were put off to the next run. */
  open: number;
  /** New titles that wait, and those that have waited and are shown, by work and language. */
  titles?: {
    waiting: ReadonlyMap<string, { title: string }>;
    letIn: ReadonlyMap<string, string>;
  };
}

const kB = (bytes: number) => `${Math.round(bytes / 1000)} kB`;
/** Titles are other people's words: nothing in them may format the page of the run. */
const plain = (text: string) => text.replace(/[\\`*_[\]<>|#]/g, ' ');

/** Markdown for GitHub's page of the run. */
export function describeCatalogue(
  catalogue: Catalogue,
  { sources, how, leftOut, open, titles }: Findings,
  before: Catalogue | null,
): string {
  const text = JSON.stringify(catalogue);
  const old = before === null ? null : numbersOf(before);
  const books: Record<string, number> = {};
  for (const source of sources.values()) books[source] = (books[source] ?? 0) + 1;
  const list = (entries: Readonly<Record<string, number>>) =>
    Object.entries(entries)
      .map(([name, count]) => `${name} ${count}`)
      .join(', ');
  const rows = Object.entries(numbersOf(catalogue)).map(
    ([name, count]) => `| ${name} | ${count} | ${old?.[name] ?? ''} |\n`,
  );
  const reasons = [...leftOut.count]
    .sort(([, a], [, b]) => b - a)
    .map(([reason, count]) => {
      const titles = leftOut.titles.get(reason)!.map(plain).join(' · ');
      return `- ${reason}: ${count} (${titles})\n`;
    });
  const news = before === null ? null : newsOf(catalogue, before, sources);
  const linesOf = (list: ReadonlyMap<string, string>) =>
    [...list].map(([key, title]) => {
      const [work, language] = key.split(' ');
      const at = catalogue.work.indexOf(Number(work));
      return `${catalogue.title[at]} (${authorsOf(catalogue, at)}), ${language}: ${title}`;
    });
  const waiting = [...(titles?.waiting ?? [])].map(([key, { title }]) => [key, title] as const);
  const listOf = (title: string, lines: readonly string[]) =>
    `\n**${title}: ${lines.length}**\n\n${lines
      .slice(0, MOST_LINES)
      .map((line) => `- ${plain(line)}\n`)
      .join('')}`;
  return (
    `### Catalogue of ${catalogue.made}\n\n` +
    `- Size: ${kB(text.length)}, compressed ${kB(gzipSync(text, { level: 6 }).length)}\n` +
    `- Books: ${list(books)}\n` +
    `- Works of the rated books: ${list(how)}\n` +
    `- Questions put off to the next run: about ${open} books\n\n` +
    `| | now | before |\n| --- | ---: | ---: |\n${rows.join('')}\n` +
    `**Left out**\n\n${reasons.join('')}\n` +
    `**Samples**\n\n${samplesOf(catalogue)
      .map((line) => `- ${plain(line)}\n`)
      .join('')}` +
    (news === null
      ? ''
      : listOf('New books that are not from the ratings', news.books) +
        listOf('Titles that were different', news.titles) +
        listOf(
          'New titles of one source that wait until the next catalogue',
          linesOf(new Map(waiting)),
        ) +
        listOf('Titles that have waited and are shown now', linesOf(titles?.letIn ?? new Map())))
  );
}

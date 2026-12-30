// The titles and authors of Discover's catalogue, to be found while typing and with mistakes.
// Everything runs over the list of different words first: there are 35,000 of them, against 48,000
// names. No Dart counterpart.
import type { Catalogue } from '../../model/discover/catalogue';
import {
  align,
  corrected,
  distance,
  isSure,
  mistakesIn,
  stepsOf,
  wordsOf,
  type Alignment,
} from './spelling';

/** What is looked for: the search type of the page. */
export type NameScope = 'all' | 'title' | 'author';

export type Suggestion =
  { kind: 'book'; title: string; author: string } | { kind: 'author'; name: string };

export interface Correction {
  text: string;
  /** So clear that it is searched for without asking. */
  isSure: boolean;
}

export interface NamesIndex {
  suggest(text: string, scope: NameScope, most: number): Suggestion[];
  /** Null when the text is a known name as it is, or like none. */
  correct(text: string, scope: NameScope): Correction | null;
}

const NO_MATCH = 255;
/** The first letter is rarely the wrong one. */
const OTHER_START = 10;
const PER_STEP = 40;
const MOST_WORDS = 12;

export function createNamesIndex(
  { title, titles, also, author, authors, pen = [], readers }: Catalogue,
  language: string,
): NamesIndex {
  const names: string[] = [];
  /** The book of a title; for an author -1 - their place. */
  const owner: number[] = [];
  /** Titles in a language that is neither the app's nor English come after the others. */
  const isForeign: boolean[] = [];
  const add = (name: string, of: number, foreign = false) => {
    names.push(name);
    owner.push(of);
    isForeign.push(foreign);
  };
  title.forEach((name, book) => add(name, book));
  for (const [tongue, list] of Object.entries(titles))
    for (const [book, name] of Object.entries(list)) add(name, Number(book), tongue !== language);
  for (const [book, name] of also) add(name, book, true);
  const authorsOf = (book: number) => [author[book]!].flat();
  /** How much their best known book is read. */
  const known = new Uint8Array(authors.length);
  readers.forEach((count, book) => {
    for (const who of authorsOf(book)) known[who] = Math.max(known[who]!, count);
  });
  for (const [name, main] of pen) known[name] = Math.max(known[name]!, known[main]!);
  authors.forEach((name, who) => add(name, -1 - who));

  // Every word once, with the names it is in.
  const places = new Map<string, number[]>();
  const lengths = new Uint8Array(names.length);
  names.forEach((name, at) => {
    const words = wordsOf(name);
    lengths[at] = Math.min(255, words.length);
    for (const word of new Set(words)) {
      const list = places.get(word);
      if (list) list.push(at);
      else places.set(word, [at]);
    }
  });
  const vocabulary = [...places.keys()];
  const placesOf = vocabulary.map((word) => Uint32Array.from(places.get(word)!));
  const whoWrote = (at: number) => (owner[at]! < 0 ? [] : authorsOf(owner[at]!));
  const firstAuthor = names.length - authors.length;

  /** For every name, how far its nearest word is from this one: 0 is the same, 1 begins with it. */
  function costs(word: string, isLast: boolean, fuzzy: boolean): Uint8Array {
    const found = new Uint8Array(names.length).fill(NO_MATCH);
    const most = fuzzy ? mistakesIn(word) : 0;
    vocabulary.forEach((other, at) => {
      let cost = NO_MATCH;
      if (other === word) cost = 0;
      else if (isLast && other.startsWith(word)) cost = 1;
      else if (most > 0) {
        let steps = distance(word, other, most);
        // The last word is not finished yet, and may have a mistake already.
        if (steps === Infinity && isLast && word.length >= 4 && other.length > word.length)
          steps = distance(word, other.slice(0, word.length), 1);
        if (steps !== Infinity) cost = steps * PER_STEP + (other[0] === word[0] ? 0 : OTHER_START);
      }
      if (cost === NO_MATCH) return;
      for (const place of placesOf[at]!) if (cost < found[place]!) found[place] = cost;
    });
    return found;
  }

  /** The names that have every word of the text; a book also by its author's words. */
  function* matches(words: readonly string[], scope: NameScope, fuzzy: boolean) {
    const each = words.map((word, i) =>
      // A short word with a mistake says nothing by itself.
      costs(word, i === words.length - 1, fuzzy && (word.length > 3 || words.length > 1)),
    );
    const from = scope === 'author' ? firstAuthor : 0;
    const to = scope === 'title' ? firstAuthor : names.length;
    for (let at = from; at < to; at++) {
      let sum = 0;
      let inTitle = 0;
      for (const cost of each) {
        let least = cost[at]!;
        if (least !== NO_MATCH) inTitle++;
        if (scope === 'all' && at < firstAuthor && least > 1)
          for (const who of whoWrote(at)) least = Math.min(least, cost[firstAuthor + who]!);
        if (least === NO_MATCH) {
          sum = Infinity;
          break;
        }
        sum += least;
      }
      if (sum !== Infinity) yield { at, sum, inTitle };
    }
  }

  const readersOf = (at: number) =>
    owner[at]! < 0 ? known[-1 - owner[at]!]! : readers[owner[at]!]!;

  function suggest(text: string, scope: NameScope, most: number): Suggestion[] {
    const words = wordsOf(text).slice(0, MOST_WORDS);
    if (words.length === 0 || words.join('').length < 2) return [];
    const plain = words.join(' ');
    const best = new Map<number, { at: number; score: number }>();
    const look = (fuzzy: boolean) => {
      for (const { at, sum, inTitle } of matches(words, scope, fuzzy)) {
        const name = wordsOf(names[at]!).join(' ');
        const score =
          (name === plain ? 60 : 0) +
          (name.startsWith(plain) ? 20 : 0) +
          // Books that are only found by their author come after the author.
          (inTitle === 0 ? -30 : 25 * (inTitle / Math.max(lengths[at]!, inTitle))) +
          0.5 * readersOf(at) -
          2 * sum -
          (isForeign[at]! ? 15 : 0);
        const before = best.get(owner[at]!);
        if (before === undefined || score > before.score) best.set(owner[at]!, { at, score });
      }
    };
    look(false);
    // Mistakes are only thought of where the words as they are give nothing.
    if (best.size === 0) look(true);
    return [...best.values()]
      .sort((a, b) => b.score - a.score || a.at - b.at)
      .slice(0, most)
      .map(({ at }) =>
        at >= firstAuthor
          ? { kind: 'author', name: names[at]! }
          : { kind: 'book', title: names[at]!, author: authors[whoWrote(at)[0]!]! },
      );
  }

  function correct(text: string, scope: NameScope): Correction | null {
    const words = wordsOf(text);
    if (words.length === 0 || words.length > MOST_WORDS) return null;
    for (const { sum } of matches(words, scope, false)) if (sum === 0) return null;
    let best: { found: Alignment; name: string; rank: number } | null = null;
    const spellings = new Set<string>();
    for (const { at, inTitle } of matches(words, scope, true)) {
      if (inTitle === 0) continue;
      const writers = scope === 'all' ? whoWrote(at).map((who) => authors[who]!) : [];
      const forms = [
        names[at]!,
        ...writers.flatMap((who) => [
          `${names[at]!} ${who}`,
          `${names[at]!} ${who.split(' ').at(-1)!}`,
          `${who} ${names[at]!}`,
          `${who.split(' ').at(-1)!} ${names[at]!}`,
        ]),
      ];
      for (const name of forms) {
        const found = align(words, wordsOf(name));
        if (!found || found.changes.length === 0) continue;
        if (isSure(words, found))
          spellings.add(found.changes.map(({ at, to }) => `${at} ${to}`).join(' '));
        // Fewer mistakes, then a whole name, then the better known one.
        const rank = -1000 * stepsOf(found) + (found.isWhole ? 200 : 0) + readersOf(at);
        if (best === null || rank > best.rank) best = { found, name, rank };
      }
    }
    if (best === null) return null;
    return {
      text: corrected(text, best.found, best.name),
      isSure: isSure(words, best.found) && spellings.size === 1,
    };
  }

  return { suggest, correct };
}

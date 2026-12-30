// Words that are nearly the same: for the suggestions while typing and for "Did you mean" of the
// search in Open Library, which itself takes every word literally. No Dart counterpart.
import { plainText } from '../../model/discover/text-key';

export const wordsOf = (text: string): string[] => plainText(text).split(' ').filter(Boolean);

/** Letters missing, too many, wrong, or two in the wrong order; more than `most` is `Infinity`. */
export function distance(a: string, b: string, most: number): number {
  if (Math.abs(a.length - b.length) > most) return Infinity;
  let before: number[] = [];
  let last = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let least = i;
    for (let j = 1; j <= b.length; j++) {
      let steps = Math.min(
        last[j]! + 1,
        row[j - 1]! + 1,
        last[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        steps = Math.min(steps, before[j - 2]! + 1);
      row.push(steps);
      least = Math.min(least, steps);
    }
    if (least > most) return Infinity;
    before = last;
    last = row;
  }
  return last[b.length]! <= most ? last[b.length]! : Infinity;
}

/** How many letters of a word may be wrong: a number is right as it is, a short word says little. */
export const mistakesIn = (word: string): number => {
  if (word.length < 2 || /\p{N}/u.test(word)) return 0;
  return word.length < 8 ? 1 : 2;
};

export interface Change {
  /** Which word of the text. */
  at: number;
  from: string;
  to: string;
  steps: number;
}

export interface Alignment {
  changes: Change[];
  /** The words of the text are the whole name, but for an article before it. */
  isWhole: boolean;
}

/** At most so many words of a text are changed. */
const MOST_CHANGES = 2;
const ARTICLES = new Set(
  'the a an der die das ein eine il lo la i gli le un uno una l el los las les une'.split(' '),
);

/** The words of the text side by side in the name, with the fewest changes; null when they do not fit. */
export function align(text: readonly string[], name: readonly string[]): Alignment | null {
  let best: Alignment | null = null;
  for (let start = 0; start + text.length <= name.length; start++) {
    const changes: Change[] = [];
    let fits = true;
    for (let at = 0; fits && at < text.length; at++) {
      const from = text[at]!;
      const to = name[start + at]!;
      if (from === to) continue;
      const steps = distance(from, to, mistakesIn(from));
      // A number is another book, and not a mistake.
      fits = steps !== Infinity && !/\p{N}/u.test(to) && changes.length < MOST_CHANGES;
      changes.push({ at, from, to, steps });
    }
    if (!fits) continue;
    // Something has to be right: a short word beside nothing that fits may be anything.
    const isAllChanged = changes.length > 0 && changes.length === text.length;
    if (isAllChanged && (text.length > 1 || text[0]!.length < 5)) continue;
    const isWhole =
      start + text.length === name.length &&
      (start === 0 || (start === 1 && ARTICLES.has(name[0]!)));
    const found = { changes, isWhole };
    if (best === null || isBetter(found, best)) best = found;
  }
  return best;
}

export const stepsOf = ({ changes }: Alignment): number =>
  changes.reduce((sum, { steps }) => sum + steps, 0);
const isBetter = (a: Alignment, b: Alignment) =>
  stepsOf(a) - stepsOf(b) < 0 || (stepsOf(a) === stepsOf(b) && a.isWhole && !b.isWhole);

/**
 * Sure enough to search for it without asking: one letter in one word of a whole name, beside a
 * longer word that is right. A word of two or three letters only when one is missing ("brave ne
 * world") and two longer ones are right.
 */
export function isSure(text: readonly string[], { changes, isWhole }: Alignment): boolean {
  const [change] = changes;
  if (!isWhole || changes.length !== 1 || change!.steps !== 1) return false;
  const right = text.filter((word, at) => at !== change!.at && word.length >= 4).length;
  const { from, to } = change!;
  return from.length >= 4 ? right >= 1 : right >= 2 && to.length === from.length + 1;
}

/** The text with its wrong words replaced, written as in `name` unless all was typed small. */
export function corrected(text: string, { changes }: Alignment, name: string): string {
  const written = new Map(
    name.split(/\s+/).map((word) => {
      const bare = word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
      return [plainText(bare), bare];
    }),
  );
  const isLower = text === text.toLowerCase();
  const asTyped = (word: string) => (isLower ? word.toLowerCase() : word);
  const parts = text.trim().split(/\s+/);
  let at = 0;
  return parts
    .flatMap((part) => {
      const words = wordsOf(part);
      const first = at;
      at += words.length;
      const mine = changes.filter((change) => change.at >= first && change.at < at);
      // A right word only takes the name's capitals: "Brave ne world" is "Brave New World".
      if (mine.length === 0) return [isLower ? part : (written.get(plainText(part)) ?? part)];
      return words.map((word, i) => {
        const to = mine.find((change) => change.at === first + i)?.to;
        return asTyped(written.get(to ?? word) ?? to ?? word);
      });
    })
    .join(' ');
}

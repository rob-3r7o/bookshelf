// What the catalogue has learned from others and what hardly ever changes: which work a rated book
// is, and what Wikidata and Open Library's editions say about a work. Kept between the monthly
// runs, so that each asks only for what is new and for a sixth of the rest. No Dart counterpart.
import { RequestFailed } from './http.ts';
import { chunks, type EditionTitle, type LanguageCode } from './open-library.ts';
import type { Facts, Writer } from './wikidata.ts';

/** Everything is asked again after so many months. */
const MONTHS = 6;

export interface State {
  /** The work of each rated book; 0 when it was looked for in vain. */
  works: Map<number, number>;
  /** By work; null when Wikidata does not know it. */
  facts: Map<number, Facts | null>;
  /** By language and work; null when there is no edition of its own. */
  editions: Record<LanguageCode, Map<number, EditionTitle | null>>;
  /** By the author's key at Open Library; null when Wikidata does not know the author. */
  writers: Map<string, Writer | null>;
}

export const noState = (): State => ({
  works: new Map(),
  facts: new Map(),
  editions: { en: new Map(), it: new Map(), de: new Map(), fr: new Map(), es: new Map() },
  writers: new Map(),
});

type Saved = {
  format: 1;
  works: [number, number][];
  facts: [number, Facts | null][];
  editions: Record<LanguageCode, [number, EditionTitle | null][]>;
  writers: [string, Writer | null][];
};

export const stateText = ({ works, facts, editions, writers }: State): string =>
  JSON.stringify({
    format: 1,
    works: [...works],
    facts: [...facts],
    editions: Object.fromEntries(Object.entries(editions).map(([code, of]) => [code, [...of]])),
    writers: [...writers],
  });

/** An empty state for a file that is missing or cannot be used: all of it can be asked again. */
export function readState(text: string | null): State {
  const state = noState();
  try {
    const saved = JSON.parse(text ?? 'null') as Saved | null;
    if (saved?.format !== 1) return state;
    const { en, it, de, fr, es } = saved.editions;
    return {
      works: new Map(saved.works),
      facts: new Map(saved.facts),
      editions: {
        en: new Map(en),
        it: new Map(it),
        de: new Map(de),
        fr: new Map(fr),
        es: new Map(es),
      },
      writers: new Map(saved.writers),
    };
  } catch {
    return state;
  }
}

/** Whose turn it is this month: number 45883 in every sixth month. */
export function isDue(id: number | string, today: string): boolean {
  const number = typeof id === 'number' ? id : Number(id.replace(/\D/g, ''));
  const month = Number(today.slice(0, 4)) * 12 + Number(today.slice(5, 7));
  return number % MONTHS === month % MONTHS;
}

/** Of so many questions one may stay without an answer: the next run asks again. */
const FAILING_SHARE = 0.2;

export interface Learning {
  /** `YYYY-MM-DD` */
  today: string;
  /** How many keys fit into one question. */
  size: number;
  /** Whether another question may be asked; default always. */
  hasTime?: () => boolean;
}

/**
 * Asks for what `known` does not have yet or what is due again, and keeps the answers there. What
 * was known stays when an answer does not come. Gives how many keys had no answer: the next run
 * asks for them.
 */
export async function learn<K extends number | string, V>(
  known: Map<K, V | null>,
  wanted: readonly K[],
  { today, size, hasTime = () => true }: Learning,
  ask: (keys: K[]) => Promise<ReadonlyMap<K, V>>,
): Promise<number> {
  const keys = [...new Set(wanted)].filter((key) => !known.has(key) || isDue(key, today));
  // What is not known at all comes before what may have changed.
  keys.sort((a, b) => Number(known.has(a)) - Number(known.has(b)));
  const parts = [...chunks(keys, size)];
  let [failed, open] = [0, 0];
  for (const part of parts) {
    if (!hasTime()) {
      open += part.length;
      continue;
    }
    try {
      const answers = await ask(part);
      for (const key of part) known.set(key, answers.get(key) ?? null);
    } catch (error) {
      if (!(error instanceof RequestFailed)) throw error;
      open += part.length;
      failed++;
      // The server is down, or does not want us.
      if (failed > 1 && failed > parts.length * FAILING_SHARE) throw error;
    }
  }
  return open;
}

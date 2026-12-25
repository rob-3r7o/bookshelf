// What the catalogue has learned from others and what hardly ever changes: which work a rated book
// is, and what Wikidata and Open Library's editions say about a work. Kept between the monthly
// runs, so that each asks only for what is new and for a sixth of the rest. No Dart counterpart.
import { askAll } from './ask-all.ts';
import { RequestFailed } from './http.ts';
import type { CoverEdition, EditionTitle, LanguageCode } from './open-library.ts';
import type { Waiting, WaitingTitles } from './new-titles.ts';
import type { Facts, PersonNames, Writer } from './wikidata.ts';

/** Everything is asked again after so many months. */
const MONTHS = 6;

export interface State {
  /** The day of the last catalogue that was good enough, `YYYY-MM-DD`; empty before the first. */
  made: string;
  /** So many answers were missing for it. */
  open: number;
  /** The work of each rated book; 0 when it was looked for in vain. */
  works: Map<number, number>;
  /** By work; null when Wikidata does not know it. */
  facts: Map<number, Facts | null>;
  /** The same of rated books, by Goodreads' number of the work. */
  ratedFacts: Map<number, Facts | null>;
  /** By language and work; null when there is no edition of its own. */
  editions: Record<LanguageCode, Map<number, EditionTitle | null>>;
  /** The editions that the covers of works are of, by their numbers. */
  covers: Map<number, CoverEdition | null>;
  /** By the author's key at Open Library; null when Wikidata does not know the author. */
  writers: Map<string, Writer | null>;
  /** The names of authors who have several, by the key; null when Wikidata does not know them. */
  people: Map<string, PersonNames | null>;
  /** New titles that are not shown yet. */
  waiting: WaitingTitles;
}

export const noState = (): State => ({
  made: '',
  open: 0,
  works: new Map(),
  facts: new Map(),
  ratedFacts: new Map(),
  editions: { en: new Map(), it: new Map(), de: new Map(), fr: new Map(), es: new Map() },
  covers: new Map(),
  writers: new Map(),
  people: new Map(),
  waiting: new Map(),
});

type Saved = {
  /** Version 1 has empty answers of a source in trouble among the covers. */
  format: 1 | 2;
  made: string;
  open: number;
  works: [number, number][];
  facts: [number, Facts | null][];
  /** Not in the first files. */
  ratedFacts?: [number, Facts | null][];
  editions: Record<LanguageCode, [number, EditionTitle | null][]>;
  covers: [number, CoverEdition | null][];
  writers: [string, Writer | null][];
  /** Not in the first files. */
  people?: [string, PersonNames | null][];
  waiting?: [string, Waiting][];
};

export const stateText = ({
  made,
  open,
  works,
  facts,
  ratedFacts,
  editions,
  covers,
  writers,
  people,
  waiting,
}: State): string =>
  JSON.stringify({
    format: 2,
    made,
    open,
    works: [...works],
    facts: [...facts],
    ratedFacts: [...ratedFacts],
    editions: Object.fromEntries(Object.entries(editions).map(([code, of]) => [code, [...of]])),
    covers: [...covers],
    writers: [...writers],
    people: [...people],
    waiting: [...waiting],
  });

/** An empty state for a file that is missing or cannot be used: all of it can be asked again. */
export function readState(text: string | null): State {
  const state = noState();
  try {
    const saved = JSON.parse(text ?? 'null') as Saved | null;
    if (saved?.format !== 1 && saved?.format !== 2) return state;
    const { en, it, de, fr, es } = saved.editions;
    return {
      made: saved.made,
      open: saved.open,
      works: new Map(saved.works),
      facts: new Map(saved.facts),
      ratedFacts: new Map(saved.ratedFacts),
      editions: {
        en: new Map(en),
        it: new Map(it),
        de: new Map(de),
        fr: new Map(fr),
        es: new Map(es),
      },
      covers: new Map(
        saved.format === 1 ? saved.covers.filter(([, edition]) => edition !== null) : saved.covers,
      ),
      writers: new Map(saved.writers),
      people: new Map(saved.people),
      waiting: new Map(saved.waiting),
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

const monthOf = (day: string) => day.slice(0, 7);

/**
 * With so many answers missing the next catalogue does not wait for the next month, but for a week:
 * every new one is downloaded by every app.
 */
const TOO_MANY_OPEN = 1000;
const PAUSE_DAYS = 7;

/**
 * Whether it is time for a new catalogue. `made` is the day of the one there is, null without one. A
 * run that failed leaves the old one, so the next day tries again.
 */
export const isCatalogueDue = (made: string | null, { open }: State, today: string): boolean =>
  made === null ||
  monthOf(made) !== monthOf(today) ||
  (open > TOO_MANY_OPEN && Date.parse(today) - Date.parse(made) >= PAUSE_DAYS * 86_400_000);

/** Once a month a sixth of what is known is asked again, however often the builder runs. */
export const refreshes = ({ made }: State, today: string): boolean =>
  monthOf(made) !== monthOf(today);

export interface Learning<K> {
  /** `YYYY-MM-DD` */
  today: string;
  /** Whether what is due is asked again; default yes. */
  refresh?: boolean;
  /** How many keys fit into one question. */
  size: number;
  /** Whether another question may be asked; default always. */
  hasTime?: () => boolean;
  /** Asked again whether due or not. */
  again?: (key: K) => boolean;
  /** Is told the keys that had no answer. */
  missed?: (keys: readonly K[]) => void;
}

/**
 * Asks for what `known` does not have yet or what is due again, and keeps the answers there. What
 * was known stays when an answer does not come. Gives how many keys had no answer: the next run
 * asks for them.
 */
export async function learn<K extends number | string, V>(
  known: Map<K, V | null>,
  wanted: readonly K[],
  { today, refresh = true, size, hasTime, again, missed }: Learning<K>,
  ask: (keys: K[]) => Promise<ReadonlyMap<K, V>>,
): Promise<number> {
  const keys = [...new Set(wanted)].filter(
    (key) => !known.has(key) || again?.(key) === true || (refresh && isDue(key, today)),
  );
  // What is not known at all comes before what may have changed.
  keys.sort((a, b) => Number(known.has(a)) - Number(known.has(b)));
  const open = await askAll(
    keys,
    size,
    async (part) => {
      const answers = await ask(part);
      // One may be gone, but not all of them at once: that is a source in trouble.
      if (answers.size === 0 && part.some((key) => known.get(key)))
        throw new RequestFailed('nothing is known any more of what was known before', 200);
      for (const key of part) known.set(key, answers.get(key) ?? null);
    },
    hasTime,
  );
  missed?.(open);
  return open.length;
}

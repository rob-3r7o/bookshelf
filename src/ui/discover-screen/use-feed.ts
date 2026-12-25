// The question of the page `/discover` and how its answers are taken over (use-shown.ts).
// No Dart counterpart.
import { useCallback } from 'react';
import type { Basis, DiscoverFilters, DiscoverState, Shelf } from '../../logic/discover/contract';
import { useLayout, type Layout } from '../app-shell/use-layout';
import { useLanguage } from '../language-context';
import { shelfSource } from './suggestion-text';
import { useDiscover } from './use-discover';
import { useShown, type AnswerKind, type Showing } from './use-shown';
import type { Visit } from './visits';

export interface FeedShelf extends Shelf {
  /** Where its books come from, as it was when they were chosen. */
  source: readonly string[];
}

export interface FeedAnswer {
  shelves: readonly FeedShelf[];
  /** What the choice rests on: without any strong book, on what most people read. */
  basis: Basis;
}

/** So many books of a shelf, which is more than fit in a row. */
const PER_SHELF: Readonly<Record<Layout, number>> = { phone: 12, tablet: 14, desktop: 20 };
/** Made from files that may come after the first answer. */
const LATE: readonly string[] = ['climbing', 'charts', 'trending'];
const CHARTS: readonly string[] = ['climbing', 'charts'];

const filtersOf = (question: string) => question.slice(0, question.indexOf('|'));

const FEED: AnswerKind<FeedAnswer> = {
  isEmpty: ({ shelves }) => shelves.length === 0,
  grow(answer, newer) {
    const late = newer.shelves.filter(
      ({ id }) => LATE.includes(id) && !answer.shelves.some((shelf) => shelf.id === id),
    );
    return late.length === 0 ? answer : { ...answer, shelves: [...answer.shelves, ...late] };
  },
  isProvisional: ({ basis }) => basis.strongest.length === 0,
  // Another country changes little but the charts: the reader stays where they are.
  onTurn: (visit, before, question) =>
    visit.startOver(
      before !== null && filtersOf(before) === filtersOf(question) ? CHARTS : undefined,
    ),
};

export function useFeed(
  visit: Visit,
  filters: DiscoverFilters,
  search: string,
): Showing<FeedAnswer> {
  const language = useLanguage((s) => s.active);
  const country = useDiscover((s) => s.country);
  const perShelf = PER_SHELF[useLayout()];
  const ask = useCallback(
    async (state: DiscoverState): Promise<FeedAnswer> => {
      const { dates } = state;
      const [{ shelves }, basis] = await Promise.all([
        state.feed(filters, perShelf),
        state.basis(),
      ]);
      return {
        basis,
        shelves: shelves.map((shelf) => ({
          ...shelf,
          source: shelfSource(shelf.id, state.country, dates, language),
        })),
      };
    },
    [filters, perShelf, language],
  );
  return useShown(visit, `${search}|${country}|${language}`, ask, FEED);
}

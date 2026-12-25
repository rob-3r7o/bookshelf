// What a page of Discover remembers of a visit, so that Back finds it as it was left: the same books
// in the same order, the same place on the page and in every row. One visit for each entry of the
// history, kept in memory only. No Dart counterpart.
import { useEffect, useLayoutEffect, useState } from 'react';
import { NavigationType, useLocation, useNavigationType } from 'react-router';
import { useAppStores, type AppStores } from '../app-shell/app-stores';

export class Visit {
  /** What the page showed (each page knows its own kind). */
  shown: unknown = null;
  top = 0;
  /** How far each row was scrolled, and the book in it that the Tab key goes to. */
  private readonly lefts = new Map<string, number>();
  private readonly stops = new Map<string, string>();

  left = (row: string): number => this.lefts.get(row) ?? 0;
  stop = (row: string): string | null => this.stops.get(row) ?? null;
  keepShown = (shown: unknown): void => void (this.shown = shown);
  keepTop = (top: number): void => void (this.top = top);
  keepLeft = (row: string, left: number): void => void this.lefts.set(row, left);
  keepStop = (row: string, key: string): void => void this.stops.set(row, key);
  /** Other books in these rows; without rows, on the whole page. */
  startOver = (rows?: readonly string[]): void => {
    if (rows === undefined) {
      this.top = 0;
      this.lefts.clear();
      this.stops.clear();
    } else
      for (const row of rows) {
        this.lefts.delete(row);
        this.stops.delete(row);
      }
  };
}

const MAX_VISITS = 20;
/** So many books do not come or go one by one: an import, a restore, a selection moved to the trash. */
const MANY_BOOKS = 10;
const visits = new WeakMap<AppStores, Map<string, Visit>>();

function visitsOf(app: AppStores): Map<string, Visit> {
  const known = visits.get(app);
  if (known !== undefined) return known;
  const all = new Map<string, Visit>();
  visits.set(app, all);
  // What was suggested for another library is of no use any more.
  app.library.subscribe(({ books }, before) => {
    if (Math.abs(books.length - before.books.length) >= MANY_BOOKS) all.clear();
  });
  return all;
}

/**
 * The same as long as the page goes on: a filter replaces the entry in the history. Another one after
 * any other navigation, also to the same address. For the `key` of what calls `useVisit`.
 */
export function useVisitKey(): string {
  const { key } = useLocation();
  const type = useNavigationType();
  const [at, setAt] = useState({ key, visit: key });
  if (at.key === key) return at.visit;
  const visit = type === NavigationType.Replace ? at.visit : key;
  setAt({ key, visit });
  return visit;
}

/** The visit of this entry of the history. */
export function useVisit(): Visit {
  const { key } = useLocation();
  const app = useAppStores();
  const [visit] = useState(() => visitsOf(app).get(key) ?? new Visit());
  useEffect(() => {
    const all = visitsOf(app);
    all.delete(key);
    all.set(key, visit);
    for (const old of all.keys()) {
      if (all.size <= MAX_VISITS) break;
      all.delete(old);
    }
  }, [app, key, visit]);
  return visit;
}

/**
 * Brings the page to where the visit was, before it is painted: when it opens, and when `turn`
 * changes, that is when it shows the answer to another question or is renewed (`Shown.turn`).
 */
export function usePlace(visit: Visit, turn: number | null): void {
  useLayoutEffect(() => {
    if (window.scrollY !== visit.top) window.scrollTo?.(0, visit.top);
  }, [visit, turn]);
  useEffect(() => {
    const note = () => visit.keepTop(window.scrollY);
    window.addEventListener('scroll', note, { passive: true });
    return () => window.removeEventListener('scroll', note);
  }, [visit]);
}

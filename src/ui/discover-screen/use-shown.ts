// What a page of Discover shows, and when it takes over a new answer of the engine.
//
// The engine has another answer after every book that is added, hidden or rated, and whenever newer
// data has come (`version`). A page that took over each of them would shuffle its shelves under the
// eyes of the reader. So:
//
// - An answer stays as long as its question: the filters, the country, the language. Which of its
//   books the library has by now, and which are hidden, the cards see for themselves.
// - What was missing may still come. A page without books, or made without the catalogue, takes the
//   next answer as it is; the shelves of files that arrive late are put below the others.
// - Opening Discover again is another question. Going Back is not: it finds the page as it was left.
// - A page that nobody is reading is renewed as a whole: one that was out of sight for an hour, and
//   one found again with Back that was made before anything was known of the reader's taste. Not
//   any more once the reader has touched it.
//
// No Dart counterpart.
import { useEffect, useState } from 'react';
import { useStore } from 'zustand';
import type { DiscoverState } from '../../logic/discover/contract';
import { useDiscoverStore } from './use-discover';
import type { Visit } from './visits';

/** So long the first answer waits for the charts, which then stand where they belong… */
const FIRST_WAIT_MS = 1500;
/** …and so long the page of the old country stays. */
const NEXT_WAIT_MS = 4000;
const OUT_OF_SIGHT_MS = 3600_000;
/** Another day, newer charts: a page is renewed once, when all of it has come. */
const QUIET_MS = 1000;

export interface Shown<T> {
  question: string;
  answer: T;
  version: number;
  /** The engine had the catalogue. */
  isComplete: boolean;
  /** The charts were still on their way: they come below, and nothing waits for them any more. */
  isEarly: boolean;
  /** Another number for every answer that took the place of the one before as a whole. */
  turn: number;
}

/** How a page looks at its answers. Always the same object. */
export interface AnswerKind<T> {
  isEmpty(answer: T): boolean;
  /** The answer on the page with what has come late. */
  grow?(answer: T, newer: T): T;
  /** Made before anything was known of the reader's taste. */
  isProvisional?(answer: T): boolean;
  /** Before the page shows the answer to another question than this one. */
  onTurn?(visit: Visit, before: string | null, question: string): void;
}

export interface Showing<T> {
  shown: Shown<T> | null;
  /** The engine does not answer at all. */
  failed: boolean;
  retry: () => void;
}

function useIsOver(waiting: boolean, ms: number): boolean {
  const [isOver, setIsOver] = useState(false);
  useEffect(() => {
    if (!waiting) return undefined;
    const timer = setTimeout(() => setIsOver(true), ms);
    return () => {
      clearTimeout(timer);
      setIsOver(false);
    };
  }, [waiting, ms]);
  return waiting && isOver;
}

export function useShown<T>(
  visit: Visit,
  question: string,
  ask: (state: DiscoverState) => Promise<T>,
  kind: AnswerKind<T>,
): Showing<T> {
  const store = useDiscoverStore();
  const version = useStore(store, (s) => s.version);
  const catalogue = useStore(store, (s) => s.catalogue);
  const charts = useStore(store, (s) => s.charts);
  const [shown, setShown] = useState(() => visit.shown as Shown<T> | null);
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);
  /** The page is renewed when there is a later version than this one. */
  const [renewAfter, setRenewAfter] = useState<number | null>(() =>
    shown !== null && kind.isProvisional?.(shown.answer) ? store.getState().version : null,
  );

  const waits = catalogue !== 'loading' && charts === 'loading' && shown?.isEarly !== true;
  const waitedEnough = useIsOver(waits, shown === null ? FIRST_WAIT_MS : NEXT_WAIT_MS);
  const isSettled = catalogue !== 'loading' && (!waits || waitedEnough);
  const isRenewed = renewAfter !== null && version > renewAfter;
  const isWanted =
    shown === null ||
    shown.question !== question ||
    isRenewed ||
    (shown.version !== version &&
      (!shown.isComplete || kind.isEmpty(shown.answer) || kind.grow !== undefined));

  useEffect(() => {
    if (!isWanted || !isSettled) return undefined;
    let isCurrent = true;
    const go = () => {
      const state = store.getState();
      ask(state).then(
        (answer) => {
          if (!isCurrent) return;
          const isTurn = shown === null || shown.question !== question || isRenewed;
          const stays = !isTurn && shown.isComplete && !kind.isEmpty(shown.answer);
          if (isTurn) kind.onTurn?.(visit, isRenewed ? null : (shown?.question ?? null), question);
          setShown({
            question,
            answer: stays ? (kind.grow?.(shown.answer, answer) ?? shown.answer) : answer,
            version: state.version,
            isComplete: state.catalogue === 'ready',
            isEarly: state.charts === 'loading',
            turn: (shown?.turn ?? 0) + (isTurn ? 1 : 0),
          });
          setFailed(false);
          setRenewAfter(null);
        },
        (error: unknown) => {
          if (!isCurrent) return;
          console.warn('Discover: no answer', error);
          setFailed(true);
        },
      );
    };
    const timer = isRenewed ? setTimeout(go, QUIET_MS) : undefined;
    if (!isRenewed) go();
    return () => {
      isCurrent = false;
      clearTimeout(timer);
    };
  }, [store, visit, kind, ask, question, version, shown, isWanted, isSettled, isRenewed, tries]);

  useEffect(() => visit.keepShown(shown), [visit, shown]);

  useEffect(() => {
    /** Newer answers may come while nobody looks: on a computer, timers go on in a hidden tab. */
    let hidden: { at: number; version: number } | null = null;
    const look = () => {
      if (document.visibilityState === 'hidden')
        hidden = { at: Date.now(), version: store.getState().version };
      else {
        if (hidden !== null && Date.now() - hidden.at >= OUT_OF_SIGHT_MS)
          setRenewAfter(hidden.version);
        hidden = null;
      }
    };
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, [store]);
  useEffect(() => {
    if (renewAfter === null) return undefined;
    const events = ['pointerdown', 'keydown', 'wheel'] as const;
    const touched = () => setRenewAfter(null);
    for (const event of events) window.addEventListener(event, touched, { passive: true });
    return () => {
      for (const event of events) window.removeEventListener(event, touched);
    };
  }, [renewAfter]);

  return {
    shown,
    failed,
    retry: () => {
      setFailed(false);
      setTries(tries + 1);
      store.getState().retry();
    },
  };
}

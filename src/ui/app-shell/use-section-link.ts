// The sections of the app are not pages of a web site: "Back" does not step through every one that was
// looked at. As on Android the first page of the history is the bottom (Books, or Discover where the
// app opens with it), one other section can lie on it, and a section takes the place of the one
// before. Back goes to the bottom, and from there out of the app. No Dart counterpart: there the
// sections are no routes at all.
import { useCallback, useContext, useLayoutEffect, type MouseEvent } from 'react';
import { UNSAFE_DataRouterContext, useLocation, useNavigate, type DataRouter } from 'react-router';
import { paths } from './routes';

const BOTTOM_KEY = 'bookshelf:bottom';
let bottom: string | null = null;

const indexNow = (): number => {
  const idx = (window.history.state as { idx?: unknown } | null)?.idx;
  return typeof idx === 'number' ? idx : 0;
};

function readBottom(): string | null {
  try {
    return bottom ?? sessionStorage.getItem(BOTTOM_KEY);
  } catch {
    return bottom;
  }
}

/** Notes which page is the first of the history; also for after a reload. Once, in the shell. */
export function useBottomOfHistory(): void {
  const { pathname } = useLocation();
  useLayoutEffect(() => {
    if (indexNow() !== 0) return;
    bottom = pathname;
    try {
      sessionStorage.setItem(BOTTOM_KEY, pathname);
    } catch {
      // Known until the next reload.
    }
  }, [pathname]);
}

/** So many entries back, or on to a page. */
export type Move = { back: number } | { to: string; replace: boolean };

/** How to get to the section at `path` from the entry `index` of a history that begins with `first`. */
export function movesToSection(path: string, index: number, first: string | null): Move[] {
  const backTo = (entry: number): Move[] => (index > entry ? [{ back: index - entry }] : []);
  if (path === first) return index > 0 ? backTo(0) : [{ to: path, replace: true }];
  // Whatever else the app was opened at (a book, the return from Google) gives way to Books.
  if (first !== paths.home && first !== paths.discover) {
    const books = [...backTo(0), { to: paths.home, replace: true }];
    return path === paths.home ? books : [...books, { to: path, replace: false }];
  }
  return [...backTo(1), { to: path, replace: index > 0 }];
}

/** A browser that has lost the entries before this one (a session it restored) does not move at all. */
const NO_POP_MS = 1000;
/** Set until the moves are made: a second press meanwhile would go back twice, out of the app. */
let moving: { since: number; stop: () => void } | null = null;

/** One after the other; the rest is dropped when a form with unsaved changes keeps the reader. */
function make(router: DataRouter, moves: readonly Move[], path: string) {
  const [move, ...rest] = moves;
  if (!move) return;
  if ('to' in move && rest.length === 0) {
    // Nothing waits for it: where its code is still loading, another section can be pressed.
    void router.navigate(move.to, { replace: move.replace });
    return;
  }
  const from = router.state.location;
  const entry = indexNow() - ('back' in move ? move.back : 0);
  let wasBlocked = false;
  const popped = () => clearTimeout(timer);
  const stop = () => {
    moving = null;
    unsubscribe();
    clearTimeout(timer);
    window.removeEventListener('popstate', popped);
  };
  const unsubscribe = router.subscribe((state) => {
    if (state.location !== from) {
      stop();
      // Somebody went elsewhere meanwhile: that counts.
      const isThere = 'back' in move ? indexNow() === entry : state.location.pathname === move.to;
      // After the other listeners have seen the page in between.
      if (isThere && rest.length > 0) queueMicrotask(() => make(router, rest, path));
      return;
    }
    const isBlocked = [...state.blockers.values()].some((b) => b.state !== 'unblocked');
    if (wasBlocked && !isBlocked) stop();
    wasBlocked = isBlocked;
  });
  const timer = setTimeout(() => {
    if (!('back' in move)) return;
    stop();
    void router.navigate(path, { replace: true });
  }, NO_POP_MS);
  window.addEventListener('popstate', popped);
  moving = { since: performance.now(), stop };
  if ('to' in move) {
    void router.navigate(move.to, { replace: move.replace });
    return;
  }
  void router.navigate(-move.back);
}

/** Goes to a section (one of the navigation's paths). */
export function useGoToSection(): (path: string) => void {
  const navigate = useNavigate();
  const router = useContext(UNSAFE_DataRouterContext)?.router;
  return useCallback(
    (path: string) => {
      if (!router) return void navigate(path);
      if (moving && performance.now() - moving.since < NO_POP_MS) return;
      moving?.stop(); // Its page is still loading: what is pressed now counts.
      make(router, movesToSection(path, indexNow(), readBottom()), path);
    },
    [navigate, router],
  );
}

/** For a `Link` to a section; opening it in a new tab stays the browser's. */
export function useSectionLink(): (path: string) => {
  to: string;
  onClick: (event: MouseEvent) => void;
} {
  const go = useGoToSection();
  return (path) => ({
    to: path,
    onClick: (event) => {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      go(path);
    },
  });
}

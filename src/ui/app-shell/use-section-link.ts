// The sections of the app are not pages of a web site: "Back" does not step through every one that was
// looked at. As on Android the first page of the history is the bottom (Books, or Discover where the
// app opens with it), one other section can lie on it, and a section takes the place of the one
// before. Back goes to the bottom, and from there out of the app. No Dart counterpart: there the
// sections are no routes at all.
import { useCallback, useContext, useLayoutEffect, type MouseEvent } from 'react';
import {
  UNSAFE_DataRouterContext,
  useLocation,
  useNavigate,
  type DataRouter,
  type To,
} from 'react-router';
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

export type SectionStep =
  | { kind: 'push' | 'replace' }
  /** Back by so many; then, unless that is the page itself, it takes that one's place. */
  | { kind: 'back'; by: number; thenReplace: boolean };

/** How to get to the section at `path` from the entry `index` of a history that begins with `first`. */
export function stepToSection(path: string, index: number, first: string | null): SectionStep {
  const back = (by: number, thenReplace: boolean): SectionStep =>
    by > 0 ? { kind: 'back', by, thenReplace } : { kind: 'replace' };
  if (path === first) return back(index, false);
  // Whatever else the app was opened at (a book, the return from Google) gives way to Books.
  if (path === paths.home && first !== paths.discover) return back(index, true);
  return index === 0 ? { kind: 'push' } : back(index - 1, true);
}

/** Goes back, and there on to `to`; not when a form with unsaved changes keeps the reader. */
function backThenReplace(router: DataRouter, by: number, to: To) {
  const from = router.state.location;
  let wasBlocked = false;
  const stop = router.subscribe((state) => {
    if (state.location !== from) {
      stop();
      // After the other listeners have seen the page in between.
      queueMicrotask(() => void router.navigate(to, { replace: true }));
      return;
    }
    const isBlocked = [...state.blockers.values()].some((b) => b.state !== 'unblocked');
    if (wasBlocked && !isBlocked) stop();
    wasBlocked = isBlocked;
  });
  void router.navigate(-by);
}

/** Set while the browser is on its way back: a second press then would go back twice, out of the app. */
let backSince = -Infinity;
function noteBack() {
  backSince = performance.now();
  window.addEventListener('popstate', () => (backSince = -Infinity), { once: true });
}

/** Goes to a section (one of the navigation's paths). */
export function useGoToSection(): (path: string) => void {
  const navigate = useNavigate();
  const router = useContext(UNSAFE_DataRouterContext)?.router;
  return useCallback(
    (path: string) => {
      if (performance.now() - backSince < 500) return;
      const step = stepToSection(path, indexNow(), readBottom());
      if (step.kind === 'back' && (router || !step.thenReplace)) noteBack();
      if (step.kind !== 'back') void navigate(path, { replace: step.kind === 'replace' });
      else if (!step.thenReplace) void navigate(-step.by);
      else if (router) backThenReplace(router, step.by, path);
      else void navigate(path);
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

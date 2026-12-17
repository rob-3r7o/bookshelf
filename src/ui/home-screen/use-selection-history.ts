// "In selection mode Back clears the selection first" (plans/phase-2.md contract 10), for the
// browser's Back button too. When the selection goes from empty to non-empty, one history entry
// with a marker is pushed on top of the current one (same URL). Back then lands on the entry
// below, which has no marker: the selection is cleared and the page stays. Clearing the
// selection by Esc, the X button or an action steps back over the marker, so history stays
// clean.
//
// Three cases keep the entry below the marker honest:
//  - A tab change (`?list=`) while selecting goes through `changeSearch`: the marker is stepped
//    back over, the entry below is replaced with the new list, and the marker is pushed again.
//    Back then clears the selection and stays on the list the user switched to.
//  - Leaving the page by a link while selecting replaces the marker entry with the destination
//    instead of pushing on top of it, so no marker is left behind.
//  - A marker entry met with nothing selected (a reload, or Forward onto it) is stepped back over.
import { useCallback, useEffect, useRef } from 'react';
import {
  NavigationType,
  useBlocker,
  useLocation,
  useNavigate,
  type Location,
  type Path,
} from 'react-router';

export interface SelectionMarkerState {
  bookshelfSelection: true;
}
export const SELECTION_MARKER: SelectionMarkerState = { bookshelfSelection: true };

export const hasSelectionMarker = (state: unknown): boolean =>
  typeof state === 'object' &&
  state !== null &&
  (state as Partial<SelectionMarkerState>).bookshelfSelection === true;

type Marker = 'no' | 'pending' | 'yes' | 'popping';

interface Deferred {
  location: Partial<Path> & { state?: unknown };
  replace: boolean;
}

export interface SelectionHistory {
  /**
   * Changes the query string of the current page without leaving a stale entry below the
   * selection marker (a replace, like a tab change always is).
   */
  changeSearch(search: string): void;
}

export function useSelectionHistory(
  selecting: boolean,
  clearSelection: () => void,
): SelectionHistory {
  const location = useLocation();
  const navigate = useNavigate();
  const marked = hasSelectionMarker(location.state);
  // no: nothing pushed. pending: pushed, the location has not caught up. yes: the marker entry
  // is the current one. popping: we asked the browser to go back over it and it has not yet.
  const marker = useRef<Marker>(marked && selecting ? 'yes' : 'no');
  const clearRef = useRef(clearSelection);
  useEffect(() => {
    clearRef.current = clearSelection;
  });

  // `history.go(-1)` is asynchronous and is applied relative to whatever entry is current when it
  // runs. A navigation started in between (Enter on a card right after Esc) would be undone by
  // it, so such navigations are held back, remembered, and made once the pop has landed.
  // (The router drops a blocked navigation when any navigation completes, so `proceed()` of the
  // blocker cannot be used here.)
  const deferred = useRef<Deferred | null>(null);
  useBlocker(({ currentLocation, nextLocation, historyAction }: BlockerArgs) => {
    if (historyAction === NavigationType.Pop) return false;
    if (marker.current === 'popping') {
      deferred.current = {
        location: nextLocation,
        replace: historyAction === NavigationType.Replace,
      };
      return true;
    }
    if (
      marker.current === 'yes' &&
      historyAction === NavigationType.Push &&
      nextLocation.pathname !== currentLocation.pathname
    ) {
      // Leaving the page: take the marker entry's place instead of stacking on top of it.
      deferred.current = { location: nextLocation, replace: true };
      return true;
    }
    return false;
  });

  const changeSearch = useCallback(
    (search: string) => {
      if (marker.current === 'yes') {
        marker.current = 'popping';
        deferred.current = { location: { pathname: location.pathname, search }, replace: true };
        void navigate(-1);
      } else {
        void navigate(
          { pathname: location.pathname, search },
          { replace: true, state: location.state as unknown },
        );
      }
    },
    [location.pathname, location.state, navigate],
  );

  // Back pressed before the page has rendered the marker entry (the render that would show the
  // unmarked location may never happen): the browser's own record is the truth.
  useEffect(() => {
    const onPopState = () => {
      if (marker.current !== 'pending' && marker.current !== 'yes') return;
      const state = window.history.state as { usr?: unknown } | null;
      if (hasSelectionMarker(state?.usr)) return;
      marker.current = 'no';
      clearRef.current();
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    if (marked && marker.current === 'pending') marker.current = 'yes';
    if (!marked && marker.current === 'popping') marker.current = 'no';
    if (!marked && marker.current === 'yes') {
      // Back (or any move) to an entry without the marker: the selection ends there.
      marker.current = 'no';
      if (selecting) {
        clearRef.current();
        return;
      }
    }
    if (marked && marker.current === 'no' && hasSelectionMarker(browserState())) {
      if (selecting) {
        marker.current = 'yes';
      } else {
        // A marker entry with nothing selected (reload, Forward onto it): step back over it.
        marker.current = 'popping';
        const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
        if (idx > 0) void navigate(-1);
        else
          void navigate(
            { pathname: location.pathname, search: location.search },
            { replace: true },
          );
        return;
      }
    }
    if (marker.current !== 'popping' && deferred.current) {
      const { location: next, replace } = deferred.current;
      deferred.current = null;
      void navigate(next, { replace, state: next.state });
      return;
    }
    if (selecting && !marked && marker.current === 'no') {
      marker.current = 'pending';
      void navigate(
        { pathname: location.pathname, search: location.search },
        { state: SELECTION_MARKER },
      );
    } else if (!selecting && marked && marker.current === 'yes') {
      // This effect can run late (a busy page), after a navigation has already moved the browser
      // on: `location` is then out of date and the browser's own record decides.
      if (!browserHasRecord() || hasSelectionMarker(browserState())) {
        marker.current = 'popping';
        void navigate(-1); // selection cleared in the page: drop the marker entry
      } else {
        // Already left (Enter on a card right after Esc opened a book before this ran): going
        // back now would undo that navigation. The marker entry stays below; Back to it meets
        // a marker with nothing selected and steps over it.
        marker.current = 'no';
      }
    }
  });

  return { changeSearch };
}

interface BlockerArgs {
  currentLocation: Location;
  nextLocation: Location;
  historyAction: NavigationType;
}

/** False when the history is not the browser's own (a memory router in tests). */
function browserHasRecord(): boolean {
  return window.history.state != null;
}

/** The `usr` part of the browser's own record of the current entry (the router's state). */
function browserState(): unknown {
  return (window.history.state as { usr?: unknown } | null)?.usr;
}

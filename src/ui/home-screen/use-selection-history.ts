// "In selection mode Back clears the selection first" (plans/phase-2.md contract 10), for the
// browser's Back button too. When the selection goes from empty to non-empty, one history entry
// with a marker is pushed on top of the current one (same URL). Back then lands on the entry
// below, which has no marker: the selection is cleared and the page stays. Clearing the
// selection by Esc, the X button or an action steps back over the marker, so history stays
// clean. The marker travels with `?list=` changes (they replace the entry).
//
// Known edge: leaving the page by a link while books are selected (the selection is cleared
// there) leaves the marker entry behind, so Back from the next page needs one extra press.
import { useEffect, useRef } from 'react';
import { NavigationType, useBlocker, useLocation, useNavigate, type Location } from 'react-router';

export interface SelectionMarkerState {
  bookshelfSelection: true;
}
export const SELECTION_MARKER: SelectionMarkerState = { bookshelfSelection: true };

export const hasSelectionMarker = (state: unknown): boolean =>
  typeof state === 'object' &&
  state !== null &&
  (state as Partial<SelectionMarkerState>).bookshelfSelection === true;

type Marker = 'no' | 'pending' | 'yes' | 'popping';

export function useSelectionHistory(selecting: boolean, clearSelection: () => void): void {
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
  const deferred = useRef<{ location: Location; replace: boolean } | null>(null);
  useBlocker(({ nextLocation, historyAction }) => {
    if (marker.current !== 'popping' || historyAction === NavigationType.Pop) return false;
    deferred.current = {
      location: nextLocation,
      replace: historyAction === NavigationType.Replace,
    };
    return true;
  });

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
    if (selecting && !marked && marker.current === 'no') {
      marker.current = 'pending';
      void navigate(
        { pathname: location.pathname, search: location.search },
        { state: SELECTION_MARKER },
      );
    } else if (!selecting && marked && marker.current === 'yes') {
      marker.current = 'popping';
      void navigate(-1); // selection cleared in the page: drop the marker entry
    }
    if (marker.current !== 'popping' && deferred.current) {
      const { location: next, replace } = deferred.current;
      deferred.current = null;
      void navigate(next, { replace, state: next.state as unknown });
    }
  });
}

// "Browser Back closes the scanner" (plans/phase-3.md contract 9), built like the selection marker
// of the home screen (src/ui/home-screen/use-selection-history.ts), for a dialog that has no URL
// of its own. When the dialog opens, one history entry with a marker is pushed on top of the
// current one (same URL). Back then lands on the entry below, which has no marker: the dialog is
// dismissed and the page stays. Closing by the button, Esc or a result steps back over the marker,
// so the history stays clean.
//
// Needs a data router (createBrowserRouter / createMemoryRouter): it uses `useBlocker`.
//
// Cases that keep the history honest:
//  - A navigation made while the dialog is open (the caller opens the next screen as soon as a
//    code arrives) replaces the marker entry with the destination instead of stacking on top of
//    it, so no marker is left behind and Back from the destination goes to the page below.
//  - A marker entry met while the dialog is closed (a reload, Forward onto it) is stepped back over.
//  - The component unmounting while its marker is the current entry steps back over it; one that
//    unmounts before its push has landed undoes the push when it lands.
import { useCallback, useContext, useEffect, useRef } from 'react';
import {
  NavigationType,
  UNSAFE_DataRouterContext,
  useBlocker,
  useLocation,
  useNavigate,
  type Location,
  type Path,
  type RouterState,
} from 'react-router';

export interface DialogMarkerState {
  bookshelfDialog: true;
}

export const hasDialogMarker = (state: unknown): boolean =>
  typeof state === 'object' &&
  state !== null &&
  (state as Partial<DialogMarkerState>).bookshelfDialog === true;

/** The `usr` part of the browser's own record of the current entry (the router's state). */
function browserState(): unknown {
  return (window.history.state as { usr?: unknown } | null)?.usr;
}

// no: nothing pushed. pending: pushed, the location has not caught up. yes: the marker entry is
// the current one. popping: we asked the browser to go back over it and it has not yet.
type Marker = 'no' | 'pending' | 'yes' | 'popping';

interface Deferred {
  location: Partial<Path> & { state?: unknown };
  replace: boolean;
}

interface BlockerArgs {
  currentLocation: Location;
  nextLocation: Location;
  historyAction: NavigationType;
}

/**
 * @param open whether the dialog is open
 * @param dismiss called when the history ended the dialog (Back, or a navigation away) while it
 *   was still open; the owner sets `open` to false.
 */
export function useDialogHistory(open: boolean, dismiss: () => void): void {
  const location = useLocation();
  const navigate = useNavigate();
  const marked = hasDialogMarker(location.state);
  const marker = useRef<Marker>(marked && open ? 'yes' : 'no');
  const openRef = useRef(open);
  const dismissRef = useRef(dismiss);
  useEffect(() => {
    openRef.current = open;
    dismissRef.current = dismiss;
  });

  // `history.go(-1)` is asynchronous and is applied relative to whatever entry is current when it
  // runs, so a navigation started in between would be undone by it. Such navigations are held
  // back, remembered, and made once the pop has landed. (The router drops a blocked navigation
  // when any navigation completes, so `proceed()` of the blocker cannot be used here.)
  const deferred = useRef<Deferred | null>(null);
  useBlocker(({ nextLocation, historyAction }: BlockerArgs) => {
    if (historyAction === NavigationType.Pop) return false;
    if (hasDialogMarker(nextLocation.state)) return false; // our own push
    if (marker.current === 'popping') {
      deferred.current = {
        location: nextLocation,
        replace: historyAction === NavigationType.Replace,
      };
      return true;
    }
    // 'pending' counts too: the marker entry is already in the browser's history while the
    // router's location (and this hook's effect) have not caught up with it.
    if (marker.current === 'yes' || marker.current === 'pending') {
      deferred.current = { location: nextLocation, replace: true };
      return true;
    }
    return false;
  });

  // Back pressed before the page has rendered the marker entry (the render that would show the
  // unmarked location may never happen): the browser's own record is the truth.
  useEffect(() => {
    const onPopState = () => {
      if (marker.current !== 'pending' && marker.current !== 'yes') return;
      if (hasDialogMarker(browserState())) return;
      marker.current = 'no';
      if (openRef.current) dismissRef.current();
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const stepBack = useCallback(() => {
    marker.current = 'popping';
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (idx > 0) void navigate(-1);
    else void navigate({ pathname: location.pathname, search: location.search }, { replace: true });
  }, [navigate, location.pathname, location.search]);

  useEffect(() => {
    if (marked && marker.current === 'pending') marker.current = 'yes';
    if (!marked && marker.current === 'popping') marker.current = 'no';
    if (!marked && marker.current === 'yes') {
      // Back (or any move) to an entry without the marker: the dialog ends there.
      marker.current = 'no';
      if (open) {
        dismiss();
        return;
      }
    }
    if (marked && marker.current === 'no' && hasDialogMarker(browserState())) {
      if (open) {
        marker.current = 'yes';
      } else {
        // A marker entry with the dialog closed (reload, Forward onto it): step back over it.
        stepBack();
        return;
      }
    }
    if (marker.current !== 'popping' && deferred.current) {
      const { location: next, replace } = deferred.current;
      deferred.current = null;
      // The marker entry is replaced by the destination; the dialog is over.
      if (marker.current === 'yes' || marker.current === 'pending') marker.current = 'no';
      void navigate(next, { replace, state: next.state });
      if (open) dismiss();
      return;
    }
    if (open && !marked && marker.current === 'no') {
      marker.current = 'pending';
      const state = location.state as unknown;
      void navigate(
        { pathname: location.pathname, search: location.search, hash: location.hash },
        {
          state: {
            ...(typeof state === 'object' && state !== null ? state : {}),
            bookshelfDialog: true,
          } satisfies DialogMarkerState,
        },
      );
    } else if (!open && marked && marker.current === 'yes') {
      marker.current = 'popping';
      void navigate(-1); // closed in the page: drop the marker entry
    }
  });

  // Unmounted (the owner removed the dialog without closing it, or the app navigated away).
  // The marker entry may only be stepped over when it is still the current entry: after a
  // navigation away the destination is current and must stay so. A push that has not landed yet
  // is undone as soon as it does, so a closed dialog leaves no marker behind. The decision is
  // taken after the commit (a microtask), where React's simulated unmount in StrictMode, which
  // mounts again at once, can be told from a real one.
  const router = useContext(UNSAFE_DataRouterContext)?.router;
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      queueMicrotask(() => {
        if (mounted.current || !router) return;
        if (deferred.current) return; // a navigation away is replacing the marker entry
        if (marker.current !== 'yes' && marker.current !== 'pending') return;
        marker.current = 'no';
        const settle = (state: RouterState): boolean => {
          if (state.navigation.state !== 'idle') return false; // still on its way
          if (hasDialogMarker(state.location.state)) void router.navigate(-1);
          return true;
        };
        if (settle(router.state)) return;
        const unsubscribe = router.subscribe((state) => {
          if (settle(state)) unsubscribe();
        });
      });
    };
  }, [router]);
}

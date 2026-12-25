// "Open the app with: Discover" (plans/phase-10.md, contract 8). Only the opening of the app is sent
// there: the first page of a tab, at `/` alone. Deep links, a reload, Back and a second visit to
// `/` in the same tab stay where they are. No Dart counterpart.
import { paths } from './routes';

const OPENED = 'bookshelf:opened';

/**
 * Call it once per page load, before the router reads the address: it replaces the entry `/` with
 * Discover when `discover` is true and this load is the opening of the app. Nothing is drawn yet, so
 * there is no flash of the books and no entry that Back would lead into.
 */
export function openStartPage(discover: boolean, win: Window = window): void {
  // Also tells a later visit of the tab. It may be blocked; then the kind of page load still tells a
  // reload and Back apart.
  let seen = false;
  try {
    seen = win.sessionStorage.getItem(OPENED) !== null;
    win.sessionStorage.setItem(OPENED, '1');
  } catch {
    // The app works without it.
  }
  const [load] = (win.performance.getEntriesByType?.('navigation') ??
    []) as PerformanceNavigationTiming[];
  const { pathname, search } = win.location;
  if (
    discover &&
    !seen &&
    load?.type !== 'reload' &&
    load?.type !== 'back_forward' &&
    pathname === paths.home &&
    search === ''
  )
    win.history.replaceState(win.history.state, '', paths.discover);
}

// Where the app opens. "Open the app with: Discover" (plans/phase-10.md, contract 8) sends only the
// opening of the app there: the first page of a tab, at `/` alone. Deep links, a reload, Back and a
// second visit to `/` in the same tab stay where they are. Before that comes a sign-in that waits
// for its code (plans/phase-13.md): an installed iPhone app that iOS restarted opens at `/`, and the
// field for the code must be there. No Dart counterpart.
import { claimPendingSignIn } from '../../logic/account/pending-sign-in';
import { paths } from './routes';

const OPENED = 'bookshelf:opened';

/**
 * Call it once per page load, before the router reads the address: it replaces the entry `/` with
 * the account page where a sign-in waits, or with Discover when `discover` is true and this load is
 * the opening of the app. Nothing is drawn yet, so there is no flash of the books and no entry that
 * Back would lead into.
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
  if (pathname !== paths.home || search !== '' || load?.type === 'back_forward') return;
  const open = (path: string) => win.history.replaceState(win.history.state, '', path);
  // Also after a reload, which is how a restarted app may count; once for each sign-in.
  if (claimPendingSignIn(win)) open(paths.settingsAccount);
  else if (discover && !seen && load?.type !== 'reload') open(paths.discover);
}

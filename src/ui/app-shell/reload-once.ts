// After an update the files of the version still open in a tab are gone from the server, and its
// offline copy has been replaced: only a reload helps (P6-5).
import type { AppStores } from './app-stores';

const KEY = 'bookshelf:reloaded-at';
const AGAIN_AFTER_MS = 5 * 60_000;

/** `navigator.onLine` is also true on a dead network, where a reload would lose the working app. */
const appIsReachable = () =>
  fetch('/index.html', { cache: 'no-store' }).then(
    (response) => response.ok,
    () => false,
  );

/** A restore, an import or covers on the way: a reload would cut it off. */
export function jobsRunning(stores: AppStores | null): boolean {
  const covers = stores?.missingCovers.getState().phase;
  return (
    stores?.jobs.getState().job != null ||
    covers === 'running' ||
    covers === 'waiting' ||
    covers === 'rate-limited'
  );
}

/**
 * Reloads the page if the app can be loaded, unless that was tried a moment ago (then an update is
 * not the reason) or it is no longer `wanted`. Resolves with whether the page is going away.
 */
export async function reloadOnce(
  wanted: () => boolean,
  {
    reload = () => window.location.reload(),
    reachable = appIsReachable,
    now = Date.now,
  }: { reload?: () => void; reachable?: () => Promise<boolean>; now?: () => number } = {},
): Promise<boolean> {
  const triedRecently = () => now() - Number(sessionStorage.getItem(KEY) ?? 0) < AGAIN_AFTER_MS;
  try {
    if (triedRecently() || !(await reachable()) || !wanted()) return false;
    sessionStorage.setItem(KEY, String(now()));
  } catch {
    return false; // without the note it could reload for ever
  }
  reload();
  return true;
}

// After an update the files of the version still open in a tab are gone from the server, and its
// offline copy has been replaced: only a reload helps (P6-5).
const KEY = 'bookshelf:reloaded-at';
const AGAIN_AFTER_MS = 5 * 60_000;

/**
 * Reloads the page, unless that was tried a moment ago (then the update is not the reason) or the
 * browser is offline. Returns whether the page is going away.
 */
export function reloadOnce(
  reload: () => void = () => window.location.reload(),
  now = Date.now(),
): boolean {
  if (!navigator.onLine) return false;
  try {
    const last = Number(sessionStorage.getItem(KEY) ?? 0);
    if (now - last < AGAIN_AFTER_MS) return false;
    sessionStorage.setItem(KEY, String(now));
  } catch {
    return false; // without the note it could reload for ever
  }
  reload();
  return true;
}

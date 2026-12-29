// The one part of the account that the first script has: whether a sign-in waits for its code when
// the app is opened (ui/app-shell/start-page.ts). The rest is in account-device.ts.

export const PENDING_KEY = 'bookshelf:sign-in:v1';
/** As long as the server's cookie of a started sign-in lives (server/api.ts, ATTEMPT_COOKIE_MS). */
export const PENDING_MS = 14 * 60_000;

/** True once for each sign-in that waits for its code: who goes elsewhere is not brought back. */
export function claimPendingSignIn(win: Window): boolean {
  try {
    const pending = JSON.parse(win.localStorage.getItem(PENDING_KEY)!) as {
      at: number;
      opened?: true;
    } | null;
    if (!pending || pending.opened || !(Date.now() - pending.at < PENDING_MS)) return false;
    win.localStorage.setItem(PENDING_KEY, JSON.stringify({ ...pending, opened: true }));
    return true;
  } catch {
    return false;
  }
}

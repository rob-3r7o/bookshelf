// What the account page knows and does. The server says who is signed in (its cookie cannot be read
// here); the device keeps what to show meanwhile. None of it touches the library.
import { useCallback, useEffect, useRef, useState } from 'react';
import { ta, type AccountKey } from '../../core/i18n/account';
import * as api from '../../logic/account/account-api';
import {
  ACCOUNT_KEY,
  dropPending,
  forgetWho,
  keepAccount,
  keepPending,
  readKept,
  readPending,
  readWho,
  type KeptAccount,
  type PendingSignIn,
} from '../../logic/account/account-device';

/**
 * How long the page stays as it is after the browser was sent to Google. It usually leaves at once;
 * an installed iPhone app opens Google on top of itself, and the field for the code must be there
 * when the reader comes back.
 */
export const LEAVING_MS = 1000;

export type Busy = 'start' | 'code' | 'confirm' | 'sign-out' | 'everywhere' | 'delete';

export interface Notice {
  key: AccountKey;
  severity: 'success' | 'info' | 'warning';
  /** What the reader can do about it. */
  action?: 'check-again' | 'sign-in-again';
}

const UNAVAILABLE: Notice = { key: 'bookshelf_account_unavailable', severity: 'warning' };

/** `deleted`: is told whose account is gone. */
export function useAccount(go: (address: string) => void, deleted?: (accountId: string) => void) {
  const [kept, setKept] = useState(readKept);
  // Back from Google in this browser: the sign-in that the server's note names by its mark is over.
  // Another one, begun since, still waits.
  const [returned] = useState(readWho);
  const [pending, setPending] = useState(() => {
    const stored = readPending();
    return stored?.mark === returned?.mark ? null : stored;
  });
  /**
   * After the right code: whose account it is, until the reader says yes or no. Only in memory:
   * after a reload the sign-in starts again.
   */
  const [found, setFound] = useState<{ email: string; handle: string } | null>(null);
  const [checking, setChecking] = useState(returned !== null);
  const [busy, setBusy] = useState<Busy | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [codeError, setCodeError] = useState('');
  /**
   * Counts the changes of what the page shows after which the keyboard focus goes to its heading.
   * Coming back from Google, it starts there.
   */
  const [turn, setTurn] = useState(returned ? 1 : 0);
  const working = useRef(false);
  /** Only the newest check of the session counts, and none that an action has overtaken. */
  const latest = useRef(0);

  const keep = useCallback((account: KeptAccount | null) => {
    keepAccount(account);
    setKept(account);
  }, []);
  /** Shows the sign-in that waits for its code, or that none does. */
  const show = useCallback((next: PendingSignIn | null) => {
    setPending(next);
    setFound(null);
    setCodeError('');
  }, []);
  const moveFocus = () => setTurn((n) => n + 1);

  const check = useCallback(async () => {
    const mine = ++latest.current;
    const session = await api.readSession();
    if (mine !== latest.current) return;
    setChecking(false);
    if (session.kind === 'unavailable') {
      // What is being said already stays.
      setNotice((shown) => shown ?? { ...UNAVAILABLE, action: 'check-again' });
      return;
    }
    setNotice((shown) => (shown?.action === 'check-again' ? null : shown));
    const who = readWho();
    if (session.accountId === null) keep(null);
    else {
      // The server's note, else what was kept: in both only for the same account.
      const email =
        [who, readKept()].find((known) => known?.accountId === session.accountId)?.email ?? null;
      keep({ accountId: session.accountId, email });
    }
    // Kept above, so the server's note of it can go. Only the sign-in that the note names is over:
    // the code of another may still be typed, also to sign in anew.
    if (who !== null) {
      forgetWho();
      dropPending({ mark: who.mark });
      setPending((held) => (held?.mark === who.mark ? null : held));
    }
  }, [keep]);

  useEffect(() => {
    void check();
    // Seen again: signed out from elsewhere meanwhile, or signed in by a page that an installed
    // app opened on top.
    const seen = () => {
      if (document.visibilityState === 'visible' && !working.current) void check();
    };
    // Another tab has signed somebody in or out. (An action under way is refused by the server
    // where it names the wrong account.)
    const changed = (event: StorageEvent) => {
      if ((event.key !== ACCOUNT_KEY && event.key !== null) || working.current) return;
      setKept(readKept());
      setNotice(null);
      void check();
    };
    document.addEventListener('visibilitychange', seen);
    window.addEventListener('storage', changed);
    return () => {
      document.removeEventListener('visibilitychange', seen);
      window.removeEventListener('storage', changed);
    };
  }, [check]);

  const run = async (kind: Busy, job: () => Promise<void>) => {
    if (working.current) return;
    working.current = true;
    latest.current++;
    setChecking(false);
    setBusy(kind);
    setNotice(null);
    try {
      await job();
    } finally {
      working.current = false;
      setBusy(null);
    }
  };

  const start = () =>
    run('start', async () => {
      const answer = await api.startSignIn();
      if (answer.kind !== 'ok') {
        setNotice(
          answer.kind === 'too-many'
            ? { key: 'bookshelf_account_too_many', severity: 'warning' }
            : UNAVAILABLE,
        );
        return;
      }
      const next = { mark: answer.mark, at: Date.now() };
      // Before leaving: the app may be closed and opened again before the code is typed.
      keepPending(next);
      go(answer.url);
      await new Promise((resolve) => setTimeout(resolve, LEAVING_MS));
      // Not stored again: another tab may have begun a newer one meanwhile.
      show(next);
      moveFocus();
    });

  /** Forgets the sign-in that this tab holds, and no other. */
  const drop = () => {
    if (pending) dropPending(pending);
    show(null);
  };
  const end = (next?: Notice) => {
    drop();
    if (next) setNotice(next);
    moveFocus();
  };
  const over: Notice = { key: 'bookshelf_account_over', severity: 'warning' };

  const sendCode = (typed: string) => {
    const code = typed.replace(/\s/g, '');
    if (!/^\d{8}$/.test(code)) {
      setCodeError(ta('bookshelf_account_code_digits'));
      return Promise.resolve();
    }
    return run('code', async () => {
      if (!pending) return;
      setCodeError('');
      const answer = await api.sendCode(code, pending.mark);
      if (answer.kind === 'ok') {
        // The code is used up: nothing to wait for after a reload.
        drop();
        setFound({ email: answer.email, handle: answer.handle });
        moveFocus();
      } else if (answer.kind === 'wrong')
        setCodeError(ta('bookshelf_account_code_wrong', [answer.left]));
      else if (answer.kind === 'digits') setCodeError(ta('bookshelf_account_code_digits'));
      else if (answer.kind === 'over') end(over);
      else if (answer.kind === 'displaced') {
        // What the device keeps is the newer one's, and is left alone.
        setPending(null);
        setNotice({
          key: 'bookshelf_account_displaced',
          severity: 'warning',
          // Signed out, the button to start again is on the page.
          ...(kept && { action: 'sign-in-again' }),
        });
        moveFocus();
      } else setNotice(UNAVAILABLE);
    });
  };

  const confirm = () =>
    run('confirm', async () => {
      if (!found) return;
      const answer = await api.confirmSignIn(found.handle);
      if (answer.kind === 'ok') {
        keep({ accountId: answer.accountId, email: found.email });
        end();
      } else if (answer.kind === 'over') end(over);
      else if (answer.kind === 'full') end({ key: 'bookshelf_account_full', severity: 'warning' });
      else setNotice(UNAVAILABLE);
    });

  /** Another tab has signed somebody else in: show who, and say that nothing was done. */
  const notTheirs = async (key: AccountKey) => {
    await check();
    setNotice({ key, severity: 'warning' });
    moveFocus();
  };

  const signOut = (everywhere: boolean) =>
    run(everywhere ? 'everywhere' : 'sign-out', async () => {
      if (!kept) return;
      const answer = await api.signOut(kept.accountId, everywhere);
      if (answer.kind === 'another-account') return notTheirs('bookshelf_account_sign_out_other');
      if (answer.kind === 'unavailable') return setNotice(UNAVAILABLE);
      keep(null);
      end(
        answer.kind === 'here-only'
          ? { key: 'bookshelf_account_signed_out_here', severity: 'warning' }
          : {
              key: everywhere ? 'bookshelf_account_signed_out_all' : 'bookshelf_account_signed_out',
              severity: 'success',
            },
      );
    });

  const remove = () =>
    run('delete', async () => {
      if (!kept) return;
      const answer = await api.deleteAccount(kept.accountId);
      if (answer.kind === 'unavailable') return setNotice(UNAVAILABLE);
      if (answer.kind === 'another-account') return notTheirs('bookshelf_account_delete_other');
      if (answer.kind === 'sign-in-again') {
        return setNotice({
          key: 'bookshelf_account_delete_recent',
          severity: 'info',
          action: 'sign-in-again',
        });
      }
      if (answer.kind === 'ok') deleted?.(kept.accountId);
      keep(null);
      end(
        answer.kind === 'ok'
          ? { key: 'bookshelf_account_deleted', severity: 'success' }
          : { key: 'bookshelf_account_delete_signed_out', severity: 'warning' },
      );
    });

  const view = found
    ? ('confirm' as const)
    : pending
      ? ('code' as const)
      : kept
        ? ('account' as const)
        : checking
          ? ('checking' as const)
          : ('signed-out' as const);

  return {
    view,
    accountId: kept?.accountId ?? null,
    email: (found ? found.email : kept?.email) ?? null,
    mark: pending?.mark ?? '',
    busy,
    notice,
    codeError,
    turn,
    checkAgain: () => void check(),
    start: () => void start(),
    sendCode: (typed: string) => void sendCode(typed),
    confirm: () => void confirm(),
    // Not while an answer is on its way, which would bring back what was left.
    cancel: () => {
      if (!working.current) end();
    },
    signOut: (everywhere: boolean) => void signOut(everywhere),
    remove: () => void remove(),
  };
}

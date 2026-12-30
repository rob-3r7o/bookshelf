// The part "Covers" of the account page (plans/sync/covers-screens.md), below what syncing says and
// asks: the switch, how far it is, what stops it, and the question where both sides have another
// picture. Loaded for a synced library only. Nothing is sent before the reader has said yes in the
// dialog. No Dart equivalent.
import { Alert, Box, Button, LinearProgress, Link, Paper, Typography } from '@mui/material';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Link as RouterLink } from 'react-router';
import { useStore, type StoreApi } from 'zustand';
import { MAX_COVERS_BYTES } from '../../../server/sync-protocol';
import { ta } from '../../core/i18n/account';
import { t } from '../../core/i18n/en';
import { tm } from '../../core/i18n/merge';
import { ts, type SyncKey } from '../../core/i18n/sync';
import type { Identity } from '../../logic/sync/covers/covers-state';
import {
  coversStoreOf,
  type CoverException,
  type CoversStatus,
  type CoversStoreState,
} from '../../logic/sync/covers/covers-store';
import type { CoverPair } from '../../logic/sync/covers/covers-switch';
import type { SyncStoreState } from '../../logic/sync/sync-store';
import { useAppLibrary, useAppStores } from '../app-shell/app-stores';
import { followCoversQuestion } from '../app-shell/covers-question';
import { paths } from '../app-shell/routes';
import { isolate } from '../common/rtl';
import { BooksWithoutCover } from './books-without-cover';
import { CompareCovers } from './covers-compare';
import { AskCovers, AskDelete } from './covers-dialogs';
import { endText, megabytes } from './covers-text';
import { useShowMore } from './use-show-more';
import { dateText } from './use-syncing';
import { buttonSx, rowSx } from './waiting-sx';

/** Which list the comparison is about: the open question, or what was left as it is. */
export type Comparing = 'pairs' | 'left';

/** All that was shown is as it was, but for the epoch. */
const isSameBut = (now: Identity, then: Identity): boolean =>
  (Object.keys(now) as (keyof Identity)[]).every(
    (key) => key === 'epoch' || now[key] === then[key],
  );

const REASONS: Readonly<Record<Exclude<CoverException['why'], 'left'>, SyncKey>> = {
  'too-big': 'bookshelf_coversync_why_too_big',
  unsupported: 'bookshelf_coversync_why_unsupported',
  removed: 'bookshelf_coversync_why_removed',
  unusable: 'bookshelf_coversync_why_unusable',
  full: 'bookshelf_coversync_why_full',
};

export function CoversPart({
  syncStore,
  onSignIn,
  onSay,
}: {
  syncStore: StoreApi<SyncStoreState>;
  onSignIn: () => void;
  /** For screen readers: the page has one live region. */
  onSay: (text: string) => void;
}) {
  const lib = useAppLibrary();
  const { jobs } = useAppStores();
  const [store] = useState(() => coversStoreOf(lib, syncStore, jobs));
  const state = useStore(store);
  const server = useStore(syncStore, (s) => s.covers);
  const { status, running, possible } = state;
  const headingId = useId();
  const section = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  /** The button that opened a dialog, which gets the focus back. */
  const opener = useRef<HTMLElement | null>(null);
  const [ask, setAsk] = useState<{ shown: Identity; deleted: boolean; again: boolean } | null>(
    null,
  );
  const [askOpen, setAskOpen] = useState(false);
  const [wiping, setWiping] = useState<{ shown: Identity; again: boolean } | null>(null);
  const [wipeOpen, setWipeOpen] = useState(false);
  const [comparing, setComparing] = useState<{ of: Comparing; pairs: readonly CoverPair[] } | null>(
    null,
  );
  const [compareOpen, setCompareOpen] = useState(false);

  useEffect(() => {
    followCoversQuestion(store);
    const refresh = () => void store.getState().refresh();
    refresh();
    // Another tab may have changed something meanwhile.
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [store]);

  // What had the focus can go: a button that was pressed, or what a round has settled. Only when the
  // reader was here; and not under a dialog, which gives the focus back itself.
  const wasHere = useRef(false);
  useEffect(() => {
    const at = (event: Event) => {
      wasHere.current = section.current?.contains(event.target as Node) ?? false;
    };
    document.addEventListener('focusin', at);
    document.addEventListener('pointerdown', at);
    return () => {
      document.removeEventListener('focusin', at);
      document.removeEventListener('pointerdown', at);
    };
  }, []);
  useEffect(() => {
    const lost = document.activeElement === null || document.activeElement === document.body;
    if (wasHere.current && lost) heading.current?.focus();
  });
  const giveBack = () => {
    if (opener.current?.isConnected) opener.current.focus();
    else heading.current?.focus();
  };

  // A question that was not there before is said.
  const asked = status?.pairs.length;
  const before = useRef(asked);
  useEffect(() => {
    if (before.current !== undefined && asked !== undefined && asked > before.current)
      onSay(ts('bookshelf_coversync_differ', [asked]));
    before.current = asked;
  }, [asked, onSay]);

  const canSync = server !== null && possible !== false;
  // Before the server kept covers there is nothing to say of them.
  if (!status || server === null) return <BooksWithoutCover canSync={false} />;
  const busy = running === 'switch' || running === 'delete';

  /** Safari does not focus a clicked button. */
  const open = (element: HTMLElement, what: () => void) => {
    element.focus();
    opener.current = element;
    what();
  };
  const openAsk = (shown: CoversStatus, again = false) => {
    setAsk({ shown: shown.shown, deleted: shown.isDeleted, again });
    setAskOpen(true);
  };
  const openWipe = (shown: Identity, again = false) => {
    setWiping({ shown, again });
    setWipeOpen(true);
  };
  const openCompare = (of: Comparing) => {
    setComparing({ of, pairs: of === 'pairs' ? status.pairs : status.left });
    setCompareOpen(true);
  };

  async function switchOn(shown: Identity) {
    setAskOpen(false);
    onSay(ts('bookshelf_coversync_switching'));
    let end = await store.getState().switchOn(shown);
    const now = store.getState().status;
    // Right after the app was opened nobody may know the covers' epoch yet, and the first press only
    // finds it out. They were never on here then, and nothing that was shown depends on it.
    if (end.kind === 'outdated' && shown.epoch === null && now && isSameBut(now.shown, shown))
      end = await store.getState().switchOn(now.shown);
    if (end.kind === 'outdated') {
      // Something came between: the reader is asked again, with what is there now.
      const latest = store.getState().status;
      if (latest && !latest.isOn) openAsk(latest, true);
      onSay('');
    } else onSay(end.kind === 'done' ? ts('bookshelf_coversync_on') : endText(end));
  }
  async function wipe(shown: Identity) {
    setWipeOpen(false);
    onSay(ts('bookshelf_coversync_deleting'));
    const end = await store.getState().deleteOnline(shown);
    if (end.kind === 'outdated') {
      const now = store.getState().status;
      if (now) openWipe(now.shown, true);
      onSay('');
    } else
      onSay(
        end.kind === 'done'
          ? ts('bookshelf_coversync_delete_done')
          : [ts('bookshelf_coversync_unconfirmed'), endText(end)].filter(Boolean).join(' '),
      );
  }
  function getAll() {
    onSay(ts('bookshelf_coversync_running'));
    void store
      .getState()
      .getAll()
      .then((end) =>
        onSay(end?.kind === 'done' ? ts('bookshelf_coversync_all_done') : endText(end ?? null)),
      );
  }

  const askAt = (element: HTMLElement) => open(element, () => openAsk(status));
  const wipeAt = (element: HTMLElement) => open(element, () => openWipe(status.shown));

  return (
    <Box
      component="section"
      ref={section}
      aria-labelledby={headingId}
      data-testid="covers"
      sx={{ mt: 3 }}
    >
      <Typography
        ref={heading}
        id={headingId}
        component="h4"
        tabIndex={-1}
        sx={{ fontWeight: 'bold', color: 'primary.main', mb: 1, outline: 'none' }}
      >
        {ts('bookshelf_coversync_title')}
      </Typography>

      {status.isOn ? (
        <On
          status={status}
          state={state}
          onGetAll={getAll}
          onStopAll={() => store.getState().stopGetAll()}
          onSignIn={onSignIn}
          onCompare={(of, element) => open(element, () => openCompare(of))}
        />
      ) : !canSync ? (
        <Typography>{ts('bookshelf_coversync_not_possible')}</Typography>
      ) : (
        <>
          <Typography>
            {ts(
              status.isClearing
                ? 'bookshelf_coversync_unconfirmed'
                : status.isDeleted
                  ? 'bookshelf_coversync_deleted'
                  : status.shown.switchRev > 0
                    ? 'bookshelf_coversync_off_here'
                    : 'bookshelf_coversync_off',
            )}
          </Typography>
          {state.end && !running && <EndNote end={state.end} onSignIn={onSignIn} />}
        </>
      )}

      {busy && (
        <Progress
          text={ts(
            running === 'switch' ? 'bookshelf_coversync_switching' : 'bookshelf_coversync_deleting',
          )}
        />
      )}

      {(status.isOn || canSync) && (
        // A key for each: the focus must not end up on a button that means something else.
        <Box sx={rowSx}>
          {status.isOn && (
            <Action
              key="off"
              text={ts('bookshelf_coversync_stop')}
              isBusy={busy}
              onClick={() => void store.getState().switchOff()}
            />
          )}
          {!status.isOn && status.isClearing && (
            <Action
              key="retry"
              text={t('try_again')}
              isBusy={busy}
              onClick={() => void wipe(status.shown)}
            />
          )}
          {!status.isOn && (
            <Action
              key="on"
              text={ts('bookshelf_coversync_switch_on')}
              isBusy={busy}
              onClick={askAt}
              variant="contained"
              dialog
            />
          )}
          {(status.isOn ||
            (!status.isDeleted && !status.isClearing && status.shown.switchRev > 0)) && (
            <Action
              key="delete"
              text={ts('bookshelf_coversync_delete')}
              isBusy={busy}
              onClick={wipeAt}
              color="error"
              dialog
            />
          )}
        </Box>
      )}

      {!(status.isOn && (state.found?.left.count ?? 0) > 0) && (
        <BooksWithoutCover canSync={canSync && !status.isOn} />
      )}

      {ask && (
        <AskCovers
          open={askOpen}
          deleted={ask.deleted}
          again={ask.again}
          sizeHere={store.getState().sizeHere}
          onYes={() => {
            if (askOpen) void switchOn(ask.shown); // not twice while it fades out
          }}
          onClose={() => setAskOpen(false)}
          onClosed={giveBack}
        />
      )}
      {wiping && (
        <AskDelete
          open={wipeOpen}
          again={wiping.again}
          onYes={() => {
            if (wipeOpen) void wipe(wiping.shown);
          }}
          onClose={() => setWipeOpen(false)}
          onClosed={giveBack}
        />
      )}
      {comparing && (
        <CompareCovers
          open={compareOpen && status.isOn}
          of={comparing.of}
          first={comparing.pairs}
          store={store}
          onClose={() => setCompareOpen(false)}
          onClosed={() => {
            setComparing(null);
            giveBack();
          }}
          onSay={onSay}
        />
      )}
    </Box>
  );
}

function Action({
  text,
  isBusy,
  onClick,
  variant = 'outlined',
  color,
  dialog = false,
}: {
  text: string;
  /** Something is being switched or deleted: it says so, and ignores the press. */
  isBusy: boolean;
  onClick: (element: HTMLElement) => void;
  variant?: 'contained' | 'outlined';
  color?: 'error';
  dialog?: boolean;
}) {
  return (
    <Button
      variant={variant}
      color={color}
      aria-haspopup={dialog ? 'dialog' : undefined}
      aria-disabled={isBusy || undefined}
      onClick={(e) => {
        if (!isBusy) onClick(e.currentTarget);
      }}
      sx={buttonSx}
    >
      {text}
    </Button>
  );
}

function Progress({ text }: { text: string }) {
  return (
    <Box sx={{ mt: 2 }}>
      <LinearProgress aria-label={text} />
      <Typography sx={{ mt: 1 }}>{text}</Typography>
    </Box>
  );
}

const Note = ({ children }: { children: ReactNode }) => (
  <Typography variant="body2" sx={{ mt: 1 }}>
    {children}
  </Typography>
);

/** How the last thing ended, when it did not end well. */
function EndNote({ end, onSignIn }: { end: CoversStoreState['end']; onSignIn: () => void }) {
  const text = endText(end);
  if (!text) return null;
  return (
    // Not an alert of its own: the page's announcer reads what the reader has asked for.
    <Alert role="note" severity="warning" sx={{ mt: 1 }}>
      {text}
      {end?.kind === 'signed-out' && (
        <Box>
          <Button
            color="inherit"
            variant="outlined"
            onClick={onSignIn}
            sx={[...buttonSx, { mt: 1 }]}
          >
            {ta('bookshelf_account_sign_in_again')}
          </Button>
        </Box>
      )}
    </Alert>
  );
}

function On({
  status,
  state: { running, wantsAll, waits, found, end },
  onGetAll,
  onStopAll,
  onSignIn,
  onCompare,
}: {
  status: CoversStatus;
  state: CoversStoreState;
  onGetAll: () => void;
  onStopAll: () => void;
  onSignIn: () => void;
  onCompare: (of: Comparing, element: HTMLElement) => void;
}) {
  const roomId = useId();
  const left = found?.left;
  const isLeft = (left?.count ?? 0) > 0;
  const enough = status.hadEnough;
  // What was left as it is has a line of its own.
  const stays = status.exceptions.filter(({ why }) => why !== 'left');
  const isFull = stays.some(({ why }) => why === 'full');
  // Said once: where a sentence of its own says it, the end does not.
  const isSaid =
    (end?.kind === 'elsewhere' && waits === 'elsewhere') ||
    (end?.kind === 'no-space' && enough?.whose === 'space');

  return (
    <>
      <Typography data-testid="covers-counts">
        {ts('bookshelf_coversync_counts', [status.covers, status.online])}
      </Typography>
      {found && (
        <Box sx={{ mt: 1 }}>
          <Typography id={roomId} variant="body2">
            {ts('bookshelf_coversync_room', [
              megabytes(found.room.bytes),
              megabytes(MAX_COVERS_BYTES),
            ])}
          </Typography>
          <LinearProgress
            variant="determinate"
            aria-labelledby={roomId}
            value={Math.min(100, Math.ceil((found.room.bytes / MAX_COVERS_BYTES) * 100))}
            // A grey track: the usual light one reads as a full bar when little is used.
            sx={{ mt: 0.5, height: 8, borderRadius: 4, bgcolor: 'action.selected' }}
          />
        </Box>
      )}
      {running === 'round' && <Progress text={ts('bookshelf_coversync_running')} />}

      {isLeft && (
        <Typography sx={{ mt: 2 }} data-testid="covers-left">
          {ts('bookshelf_coversync_left', [left!.count, megabytes(left!.bytes)])}
        </Typography>
      )}
      {waits === 'offline' && <Note>{ts('bookshelf_coversync_offline')}</Note>}
      {waits === 'elsewhere' && <Note>{ts('bookshelf_coversync_elsewhere')}</Note>}
      {enough?.whose === 'server' && (
        <Note>{ts('bookshelf_coversync_today_server', [dateText(enough.until)])}</Note>
      )}
      {enough?.whose === 'device' && isLeft && !wantsAll && (
        <Note>{ts('bookshelf_coversync_today_device', [dateText(enough.until)])}</Note>
      )}
      {enough?.whose === 'space' && !wantsAll && <Note>{ts('bookshelf_coversync_space')}</Note>}
      {isFull && <Note>{ts('bookshelf_coversync_full')}</Note>}
      {!running && !wantsAll && !isSaid && <EndNote end={end} onSignIn={onSignIn} />}

      {(isLeft || wantsAll) && (
        <Box sx={rowSx}>
          {/* One button: the focus stays on it when it turns into "Stop". */}
          <Button
            variant="outlined"
            onClick={(e) => {
              e.currentTarget.focus();
              if (wantsAll) onStopAll();
              else onGetAll();
            }}
            sx={buttonSx}
          >
            {wantsAll
              ? ts('bookshelf_coversync_stop_all')
              : ts('bookshelf_coversync_get_all', [megabytes(left!.bytes)])}
          </Button>
        </Box>
      )}

      {status.pairs.length > 0 && (
        <Paper variant="outlined" data-testid="covers-question" sx={{ p: 2, mt: 2 }}>
          <Typography sx={{ fontWeight: 'bold' }}>
            {ts('bookshelf_coversync_differ', [status.pairs.length])}
          </Typography>
          <Box sx={rowSx}>
            <Button
              variant="contained"
              aria-haspopup="dialog"
              onClick={(e) => onCompare('pairs', e.currentTarget)}
              sx={buttonSx}
            >
              {ts('bookshelf_coversync_compare')}
            </Button>
          </Box>
        </Paper>
      )}
      {status.left.length > 0 && (
        <Box sx={rowSx}>
          <Typography>{ts('bookshelf_coversync_kept', [status.left.length])}</Typography>
          <Button
            variant="outlined"
            aria-haspopup="dialog"
            onClick={(e) => onCompare('left', e.currentTarget)}
            sx={buttonSx}
          >
            {ts('bookshelf_coversync_compare')}
          </Button>
        </Box>
      )}
      {stays.length > 0 && <Exceptions books={stays} />}
    </>
  );
}

/** The books whose cover stays where it is, and why. None of them `left`. */
function Exceptions({ books }: { books: readonly CoverException[] }) {
  const [isOpen, setOpen] = useState(false);
  const listId = useId();
  const { shown, list, more } = useShowMore<HTMLUListElement>();
  return (
    <Box sx={{ mt: 2 }}>
      <Typography>{ts('bookshelf_coversync_exceptions', [books.length])}</Typography>
      <Button
        variant="outlined"
        aria-expanded={isOpen}
        aria-controls={isOpen ? listId : undefined}
        onClick={() => setOpen(!isOpen)}
        sx={[...buttonSx, { mt: 1 }]}
      >
        {ts(isOpen ? 'bookshelf_coversync_hide' : 'bookshelf_coversync_show')}
      </Button>
      {isOpen && (
        <Box component="ul" id={listId} ref={list} sx={{ m: 0, mt: 1, paddingInlineStart: 3 }}>
          {books.slice(0, shown).map(({ id, title, why }) => (
            <Box component="li" tabIndex={-1} key={id} sx={{ py: 0.5 }}>
              <Link component={RouterLink} to={paths.book(id)}>
                {isolate(title)}
              </Link>
              <Typography variant="body2" color="text.secondary">
                {ts(REASONS[why as keyof typeof REASONS])}
              </Typography>
            </Box>
          ))}
        </Box>
      )}
      {isOpen && books.length > shown && (
        <Button onClick={more} sx={buttonSx}>
          {tm('bookshelf_merge_show_more', [books.length - shown])}
        </Button>
      )}
    </Box>
  );
}

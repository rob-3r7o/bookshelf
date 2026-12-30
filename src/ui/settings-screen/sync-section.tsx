// The part "Syncing" of the account page (plans/sync/screens.md): start, sync now, stop, what the last
// exchange did and what it asks. Nothing is sent before the first press, and by itself only while the
// switch is on. No Dart equivalent.
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  FormControlLabel,
  LinearProgress,
  Link,
  Switch,
  Typography,
} from '@mui/material';
import { useEffect, useId, useRef, useState } from 'react';
import { Link as RouterLink } from 'react-router';
import { ta } from '../../core/i18n/account';
import { t } from '../../core/i18n/en';
import { ts, type SyncKey } from '../../core/i18n/sync';
import type { Question } from '../../logic/sync/exchange';
import type { SyncOutcome, SyncStoreState } from '../../logic/sync/sync-store';
import type { SyncMode } from '../../logic/sync/sync-state';
import type { StoreApi } from 'zustand';
import { paths } from '../app-shell/routes';
import { useSnackbar } from '../app-shell/snackbar-context';
import { BooksWithoutCover } from './books-without-cover';
import { RUNNING } from './job-running';
import { MergeDone } from './merge-result';
import { JoinDialog } from './sync-joining';
import { SyncQuestion } from './sync-questions';
import { outcomeText, runningText } from './sync-text';
import { dateText, type Syncing } from './use-syncing';
import { buttonSx, rowSx } from './waiting-sx';

/** What waits for a decision, before the first press after the page was opened. */
const HINTS: Readonly<Partial<Record<SyncMode, SyncKey>>> = {
  'after-restore': 'bookshelf_sync_hint_restored',
  'ask-generation': 'bookshelf_sync_hint_replaced',
  joining: 'bookshelf_sync_hint_joining',
};

const QUESTIONS: readonly SyncOutcome['kind'][] = [
  'joining',
  'after-restore',
  'ask-generation',
  'ask-leaving',
  'ask-goals',
];

export function SyncSection({
  sync,
  store,
  onSay,
  accountId,
  busy,
  onSignIn,
}: {
  sync: Syncing;
  store: StoreApi<SyncStoreState>;
  /** What the covers say for screen readers. */
  onSay: (text: string) => void;
  accountId: string | null;
  /** The account page itself is waiting for an answer. */
  busy: boolean;
  onSignIn: () => void;
}) {
  const { synced, running, outcome, job, preview, report } = sync;
  const headingId = useId();
  const section = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const compareButton = useRef<HTMLButtonElement>(null);
  const olderButton = useRef<HTMLButtonElement>(null);
  const { notify } = useSnackbar();
  /** The books from earlier copies, for the start of syncing (`link`) they were opened for. */
  const [older, setOlder] = useState<{
    Dialog: typeof import('./older-copies-dialog').OlderCopiesDialog;
    link: string;
    accountId: string;
    open: boolean;
  } | null>(null);
  const [replacing, setReplacing] = useState<Question | null>(null);
  const [replaceOpen, setReplaceOpen] = useState(false);
  const dialogTitle = useId();
  const dialogText = useId();
  const autoText = useId();
  const waiting = running !== null || job !== null || busy;
  /** Loaded for a synced library only. */
  const [Covers, setCovers] = useState<typeof import('./covers-part').CoversPart | null>(null);
  const [isCoversMissing, setCoversMissing] = useState(false);

  /** What had the focus is gone: a button that was pressed, or a question that was answered. */
  const rescueFocus = () => {
    if (document.activeElement === null || document.activeElement === document.body)
      heading.current?.focus();
  };
  // Only when the reader was here: the page's own changes, and a tap elsewhere, move nothing.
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
    if (wasHere.current) rescueFocus();
  }, [synced, running, outcome, report]);
  const isSynced = synced?.mode === 'ok' && synced.account === accountId;
  useEffect(() => {
    if (!isSynced || Covers) return;
    import('./covers-part').then(
      ({ CoversPart }) => setCovers(() => CoversPart),
      (error: unknown) => {
        console.warn('Covers: not loaded', error);
        setCoversMissing(true);
      },
    );
  }, [isSynced, Covers]);

  if (synced === undefined && !outcome) return null; // Not read yet: a moment.
  const hint =
    synced && (HINTS[synced.mode] ?? (sync.attention && 'bookshelf_sync_hint_attention'));
  const others = synced && synced.account !== accountId ? synced : null;
  const press = (action: () => unknown) => () => {
    if (!waiting) void action();
  };
  const waits = { 'aria-disabled': waiting || undefined, sx: buttonSx };
  async function openOlder(link: string, account: string) {
    try {
      const { OlderCopiesDialog: Dialog } = await import('./older-copies-dialog');
      setOlder({ Dialog, link, accountId: account, open: true });
    } catch (error) {
      console.warn('Earlier copies: not loaded', error);
      notify(t('bookshelf_screen_load_failed'));
    }
  }
  const asks = outcome !== null && QUESTIONS.includes(outcome.kind) ? outcome : null;
  /** Which books count is still to be decided: here, or in the one of `synced.mode`. */
  const asksForBooks =
    (asks && asks.kind !== 'ask-goals') || (outcome?.kind === 'damaged' && outcome.question);
  /** Both sides were brought together. Whatever else keeps them from syncing, the dialog says itself. */
  const hasCopies =
    synced?.mode === 'ok' && !others && accountId !== null && sync.lastAt !== null && !asksForBooks;
  const hasNote = synced && !others && !asks && sync.lastAt !== null;
  const wantsCovers = hasCopies && !asks;

  return (
    <Box
      component="section"
      ref={section}
      aria-labelledby={headingId}
      data-testid="syncing"
      sx={{ mt: 3 }}
    >
      <Typography
        ref={heading}
        id={headingId}
        component="h3"
        tabIndex={-1}
        sx={{ fontWeight: 'bold', color: 'primary.main', mb: 1, outline: 'none' }}
      >
        {ts('bookshelf_sync_title')}
      </Typography>

      {others ? (
        <>
          <Typography>{ts('bookshelf_sync_other')}</Typography>
          <Typography sx={{ mt: 1 }}>{ts('bookshelf_sync_other_how')}</Typography>
          <Consent />
          <Box sx={rowSx}>
            <Button variant="contained" {...waits} onClick={press(() => sync.start(others.link))}>
              {ts('bookshelf_sync_other_start')}
            </Button>
          </Box>
        </>
      ) : synced ? (
        <>
          <Typography data-testid="last-synced">
            {sync.lastAt === null
              ? ts('bookshelf_sync_never')
              : ts('bookshelf_sync_last', [dateText(sync.lastAt)])}
          </Typography>
          <FormControlLabel
            control={
              <Switch
                checked={sync.isAuto}
                onChange={(_, on) => sync.setAuto(on)}
                slotProps={{ input: { 'aria-describedby': autoText } }}
              />
            }
            label={ts('bookshelf_sync_auto')}
            sx={{ mt: 1, minHeight: 44 }}
          />
          <Typography id={autoText} variant="body2" color="text.secondary">
            {ts('bookshelf_sync_auto_how')}
          </Typography>
          {sync.autoRefused && !running && (
            // Read out with the result.
            <Alert role="note" severity="warning" sx={{ mt: 1 }}>
              {ts('bookshelf_sync_auto_refused')}
            </Alert>
          )}
          {sync.autoMissing && (
            <Alert role="note" severity="warning" sx={{ mt: 1 }}>
              {ts('bookshelf_sync_auto_missing')}
              <Box>
                <Button
                  color="inherit"
                  variant="outlined"
                  {...waits}
                  onClick={press(() => window.location.reload())}
                >
                  {ts('bookshelf_sync_reload')}
                </Button>
              </Box>
            </Alert>
          )}
          {!outcome && !running && hint && (
            <Typography sx={{ mt: 1, fontWeight: 'bold' }}>{ts(hint)}</Typography>
          )}
          <Box sx={rowSx}>
            <Button variant="contained" {...waits} onClick={press(() => sync.syncNow())}>
              {ts('bookshelf_sync_now')}
            </Button>
          </Box>
        </>
      ) : synced === undefined ? null : ( // Not known: neither on nor off.
        <>
          <Typography>{ts('bookshelf_sync_what')}</Typography>
          <Consent />
          <Box sx={rowSx}>
            <Button variant="contained" {...waits} onClick={press(() => sync.start())}>
              {ts('bookshelf_sync_start')}
            </Button>
          </Box>
        </>
      )}

      {running && (
        <Box sx={{ mt: 2 }}>
          <LinearProgress aria-label={runningText(running)} />
          <Typography sx={{ mt: 1 }}>{runningText(running)}</Typography>
        </Box>
      )}
      {job && !running && (
        <Typography variant="body2" sx={{ mt: 1 }}>
          {t(RUNNING[job.kind])}
        </Typography>
      )}
      {report && (
        <Box sx={{ mt: 2 }}>
          <MergeDone
            report={report}
            title={ts('bookshelf_sync_join_done')}
            trashedText={(count) => ts('bookshelf_sync_join_new_trashed', [count])}
            goalsText={ts('bookshelf_sync_join_goals_changed')}
            onClose={() => {
              heading.current?.focus();
              sync.dismissReport();
            }}
          />
        </Box>
      )}
      {asks && !running && (
        <SyncQuestion
          outcome={asks}
          askedAgain={sync.askedAgain}
          waiting={waiting}
          copyNote={sync.copyNote}
          compareRef={compareButton}
          onAnswer={(answer) => void sync.syncNow(answer)}
          onNotNow={sync.dismissOutcome}
          onCompare={() => void sync.compare()}
          onReplace={(question) => {
            setReplacing(question);
            setReplaceOpen(true);
          }}
        />
      )}
      {outcome && !asks && !running && (outcome.kind !== 'another-account' || !others) && (
        <Result
          outcome={outcome}
          waiting={waiting}
          onSignIn={onSignIn}
          onReplace={(question) => {
            setReplacing(question);
            setReplaceOpen(true);
          }}
          onWithoutCopy={sync.withoutCopy}
          onReadAgain={synced === undefined ? () => void sync.refresh() : null}
        />
      )}

      {/* Below the result and what is asked: those come first, also for the keyboard. */}
      {hasNote &&
        (wantsCovers && Covers ? (
          <Covers syncStore={store} onSignIn={onSignIn} onSay={onSay} />
        ) : (
          (!wantsCovers || isCoversMissing) && <BooksWithoutCover canSync={false} />
        ))}

      {synced && (
        <Box sx={rowSx}>
          {hasCopies && (
            <Button
              ref={olderButton}
              variant="outlined"
              aria-haspopup="dialog"
              {...waits}
              onClick={press(() => openOlder(synced.link, accountId))}
            >
              {ts('bookshelf_older_title')}
            </Button>
          )}
          <Button
            variant="outlined"
            // Also in the middle of an exchange, but not while the libraries are being joined.
            aria-disabled={running === 'stop' || running === 'join' || undefined}
            onClick={() => {
              if (running !== 'stop' && running !== 'join') void sync.stop();
            }}
            sx={buttonSx}
          >
            {ts('bookshelf_sync_stop')}
          </Button>
        </Box>
      )}

      <JoinDialog
        preview={preview}
        copyNote={sync.copyNote}
        blocked={job && RUNNING[job.kind]}
        onChoose={sync.choose}
        onCancel={sync.closePreview}
        onConfirm={() => void sync.join()}
        onClosed={() => (compareButton.current ?? heading.current)?.focus()}
      />
      {older && (
        <older.Dialog
          open={
            older.open && hasCopies && older.link === synced?.link && older.accountId === accountId
          }
          link={older.link}
          accountId={older.accountId}
          canSyncCovers={sync.covers !== null && sync.covers?.possible !== false}
          onClose={() => setOlder({ ...older, open: false })}
          onClosed={() => {
            setOlder(null);
            (olderButton.current ?? heading.current)?.focus();
          }}
          onSignIn={onSignIn}
        />
      )}
      <Dialog
        open={replaceOpen}
        onClose={() => setReplaceOpen(false)}
        aria-labelledby={dialogTitle}
        aria-describedby={dialogText}
        slotProps={{ transition: { onExited: rescueFocus } }}
        fullWidth
        maxWidth="xs"
      >
        <DialogTitle id={dialogTitle}>{ts('bookshelf_sync_replace_title')}</DialogTitle>
        <DialogContent sx={{ overflowWrap: 'anywhere' }}>
          <DialogContentText id={dialogText}>{ts('bookshelf_sync_replace_body')}</DialogContentText>
        </DialogContent>
        <DialogActions sx={{ flexWrap: 'wrap' }}>
          <Button autoFocus onClick={() => setReplaceOpen(false)} sx={buttonSx}>
            {t('cancel')}
          </Button>
          <Button
            color="error"
            onClick={() => {
              if (!replaceOpen || !replacing) return; // a second click while it fades out
              setReplaceOpen(false);
              void sync.syncNow({ choice: { question: replacing, take: 'mine' } });
            }}
            sx={buttonSx}
          >
            {ts('bookshelf_sync_replace')}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}

const Consent = () => (
  <Typography sx={{ mt: 1 }}>
    {ts('bookshelf_sync_consent')}{' '}
    <Link component={RouterLink} to={paths.settingsPrivacy}>
      {ts('bookshelf_sync_privacy_link')}
    </Link>
  </Typography>
);

/** What came of it when nothing is asked, and what can be done about it. */
function Result({
  outcome,
  waiting,
  onSignIn,
  onReplace,
  onWithoutCopy,
  onReadAgain,
}: {
  outcome: SyncOutcome;
  waiting: boolean;
  onSignIn: () => void;
  onReplace: (question: Question) => void;
  onWithoutCopy: () => void;
  /** When it is not even known whether this library is synced. */
  onReadAgain: (() => void) | null;
}) {
  const well = outcome.kind === 'done' || outcome.kind === 'stopped' || outcome.kind === 'off';
  const action: [label: string, onClick: () => void] | null =
    outcome.kind === 'newer'
      ? [ts('bookshelf_sync_reload'), () => window.location.reload()]
      : outcome.kind === 'signed-out'
        ? [ta('bookshelf_account_sign_in_again'), onSignIn]
        : outcome.kind === 'damaged' && outcome.question
          ? [ts('bookshelf_sync_take_mine'), () => onReplace(outcome.question!)]
          : outcome.kind === 'failed' && outcome.preview
            ? [ts('bookshelf_sync_join_without_copy'), onWithoutCopy]
            : onReadAgain
              ? [t('try_again'), onReadAgain]
              : null;
  return (
    // Not an alert of its own: the page's announcer reads it.
    <Alert
      role="note"
      data-testid="sync-result"
      severity={well ? 'success' : outcome.kind === 'failed' ? 'error' : 'warning'}
      sx={{ mt: 2 }}
    >
      {outcomeText(outcome)}
      {action && (
        <Box>
          <Button
            color="inherit"
            variant="outlined"
            aria-disabled={waiting || undefined}
            onClick={() => {
              if (!waiting) action[1]();
            }}
            sx={[...buttonSx, { mt: 1 }]}
          >
            {action[0]}
          </Button>
        </Box>
      )}
    </Alert>
  );
}

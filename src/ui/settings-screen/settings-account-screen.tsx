// The account page (plans/phase-13.md): sign in with Google, out again, delete the account. An
// account is optional. Syncing has a part of its own here (sync-section.tsx). No Dart equivalent.
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Link,
  TextField,
  Typography,
} from '@mui/material';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Link as RouterLink } from 'react-router';
import { ta } from '../../core/i18n/account';
import { t } from '../../core/i18n/en';
import { ts } from '../../core/i18n/sync';
import { paths } from '../app-shell/routes';
import { ScreenAppBar } from '../app-shell/screen-app-bar';
import { Announcer } from './announcer';
import { GoogleButton } from './google-button';
import { useAccount } from './use-account';
import { SyncSection } from './sync-section';
import { syncSaid } from './sync-text';
import { useSyncing, useSyncStore } from './use-syncing';
import { buttonSx, rowSx } from './waiting-sx';

const leaveFor = (address: string) => window.location.assign(address);

export function SettingsAccountScreen({ go = leaveFor }: { go?: (address: string) => void }) {
  const syncStore = useSyncStore();
  // Its library online is gone too. Books that belong to another account go on.
  const account = useAccount(go, (gone) => void syncStore.getState().stop(gone));
  const sync = useSyncing(syncStore, account.accountId);
  // The server knows better who is signed in.
  const { checkAgain } = account;
  const mistaken = sync.outcome?.kind === 'another-account';
  useEffect(() => {
    if (mistaken) checkAgain();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each such answer
  }, [mistaken]);
  const { view, email, busy, notice, codeError, turn } = account;
  const waiting = busy !== null;
  const [code, setCode] = useState('');
  /** The account that the open question about deleting names; null while it is not asked. */
  const [asking, setAsking] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const field = useRef<HTMLInputElement>(null);
  /** What the covers have to say, until syncing has something new. */
  const [coversSaid, setCoversSaid] = useState('');
  const dialogTitle = useId();
  const dialogText = useId();
  // The digits were typed for one sign-in: another starts with an empty field.
  const [codeFor, setCodeFor] = useState(account.mark);
  if (codeFor !== account.mark) {
    setCodeFor(account.mark);
    setCode('');
  }
  // Somebody else is shown meanwhile: the question was not about them.
  if (asking !== null && asking !== account.accountId) setAsking(null);

  useEffect(() => {
    if (turn > 0) heading.current?.focus();
  }, [turn]);
  // What had the focus can also go away by itself, when another tab changes the account.
  const shown = useRef(view);
  useEffect(() => {
    if (shown.current === view) return;
    shown.current = view;
    if (document.activeElement === document.body) heading.current?.focus();
  }, [view]);
  // A wrong code is typed again: the old one is selected, ready to be replaced.
  useEffect(() => {
    if (codeError) {
      field.current?.focus();
      field.current?.select();
    }
  }, [codeError]);

  const headline = {
    checking: ta('bookshelf_account_checking'),
    'signed-out': ta('bookshelf_account_signed_out_title'),
    code: ta('bookshelf_account_code_title'),
    confirm: ta('bookshelf_account_confirm_title', [email ?? '']),
    account: ta('bookshelf_account_signed_in'),
  }[view];

  const said = notice ? ta(notice.key) : '';
  const syncNow = syncSaid(sync);
  const [syncBefore, setSyncBefore] = useState(syncNow);
  if (syncBefore !== syncNow) {
    setSyncBefore(syncNow);
    setCoversSaid('');
  }
  const announcement = [
    said,
    codeError,
    busy === 'start' ? ta('bookshelf_account_opening') : '',
    view === 'account' ? coversSaid || syncNow : '',
  ]
    .filter(Boolean)
    .join(' ');

  const send = (event: FormEvent) => {
    event.preventDefault();
    account.sendCode(code);
  };

  return (
    <>
      <ScreenAppBar title={t('bookshelf_account')} back="always" backFallback={paths.settings} />
      <Box
        data-testid="route-settings-account"
        sx={{ maxWidth: 640, p: 2, overflowWrap: 'anywhere' }}
      >
        <Announcer message={announcement} />

        {/* Also the place of the focus when what the page shows changes. */}
        <Typography
          ref={heading}
          component="h2"
          variant="h6"
          tabIndex={-1}
          sx={{ mb: 1, outline: 'none' }}
        >
          {headline}
        </Typography>

        {notice && (
          // Not an alert of its own: the announcer reads it.
          <Alert role="note" severity={notice.severity} sx={{ mb: 2 }}>
            {said}
            {notice.action === 'check-again' && (
              <Box>
                <Button
                  color="inherit"
                  variant="outlined"
                  onClick={account.checkAgain}
                  sx={[...buttonSx, { mt: 1 }]}
                >
                  {t('try_again')}
                </Button>
              </Box>
            )}
            {notice.action === 'sign-in-again' && (
              <Box>
                <Button
                  color="inherit"
                  variant="outlined"
                  aria-disabled={waiting || undefined}
                  onClick={account.start}
                  sx={[...buttonSx, { mt: 1 }]}
                >
                  {ta('bookshelf_account_sign_in_again')}
                </Button>
              </Box>
            )}
          </Alert>
        )}

        {view === 'signed-out' && (
          <>
            <Typography>{ta('bookshelf_account_optional')}</Typography>
            {sync.synced && <Typography sx={{ mt: 1 }}>{ts('bookshelf_sync_rests')}</Typography>}
            <Box sx={rowSx}>
              <GoogleButton waiting={waiting} onClick={account.start} />
            </Box>
          </>
        )}

        {view === 'code' && (
          <Box component="form" noValidate onSubmit={send}>
            <Typography>{ta('bookshelf_account_code_how')}</Typography>
            <Typography sx={{ mt: 1, fontWeight: 'bold' }}>
              {ta('bookshelf_account_code_mark', [account.mark])}
            </Typography>
            <Typography sx={{ mt: 1 }}>{ta('bookshelf_account_code_warning')}</Typography>
            <TextField
              label={ta('bookshelf_account_code_field')}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              inputRef={field}
              error={codeError !== ''}
              helperText={codeError || undefined}
              sx={{ mt: 2, display: 'flex', maxWidth: 320 }}
              slotProps={{
                htmlInput: {
                  inputMode: 'numeric',
                  autoComplete: 'one-time-code',
                  dir: 'ltr',
                  maxLength: 20,
                },
              }}
            />
            <Box sx={rowSx}>
              <Button
                type="submit"
                variant="contained"
                aria-disabled={waiting || undefined}
                sx={buttonSx}
              >
                {ta('bookshelf_account_code_send')}
              </Button>
              <Button onClick={account.cancel} sx={buttonSx}>
                {t('cancel')}
              </Button>
            </Box>
          </Box>
        )}

        {view === 'confirm' && (
          <>
            <Typography>{ta('bookshelf_account_confirm_how')}</Typography>
            <Box sx={rowSx}>
              <Button
                variant="contained"
                aria-disabled={waiting || undefined}
                onClick={account.confirm}
                sx={buttonSx}
              >
                {ta('bookshelf_account_confirm_yes')}
              </Button>
              <Button variant="outlined" onClick={account.cancel} sx={buttonSx}>
                {ta('bookshelf_account_confirm_no')}
              </Button>
            </Box>
          </>
        )}

        {view === 'account' && (
          <>
            {email !== null && (
              <Typography sx={{ mb: 1 }}>{ta('bookshelf_account_email', [email])}</Typography>
            )}
            <SyncSection
              sync={sync}
              store={syncStore}
              onSay={setCoversSaid}
              accountId={account.accountId}
              busy={waiting}
              onSignIn={account.start}
            />
            <Box sx={{ ...rowSx, mt: 4 }}>
              <Button
                variant="outlined"
                aria-disabled={waiting || undefined}
                onClick={() => account.signOut(false)}
                sx={buttonSx}
              >
                {ta('bookshelf_account_sign_out')}
              </Button>
              <Button
                variant="outlined"
                aria-disabled={waiting || undefined}
                onClick={() => account.signOut(true)}
                sx={buttonSx}
              >
                {ta('bookshelf_account_sign_out_all')}
              </Button>
            </Box>
            <Box sx={rowSx}>
              <Button
                variant="outlined"
                color="error"
                aria-haspopup="dialog"
                aria-disabled={waiting || undefined}
                onClick={(e) => {
                  if (waiting) return;
                  // Safari does not focus a clicked button; the dialog returns the focus to it.
                  e.currentTarget.focus();
                  setAsking(account.accountId);
                }}
                sx={buttonSx}
              >
                {ta('bookshelf_account_delete')}
              </Button>
            </Box>
          </>
        )}

        {busy === 'start' && (
          <Typography sx={{ mt: 2 }}>{ta('bookshelf_account_opening')}</Typography>
        )}

        <Typography sx={{ mt: 4 }}>
          <Link component={RouterLink} to={paths.settingsPrivacy}>
            {ta('bookshelf_account_privacy_link')}
          </Link>
        </Typography>
      </Box>

      <Dialog
        open={asking !== null}
        onClose={() => setAsking(null)}
        aria-labelledby={dialogTitle}
        aria-describedby={dialogText}
        fullWidth
        maxWidth="xs"
      >
        <DialogTitle id={dialogTitle} sx={{ overflowWrap: 'anywhere' }}>
          {ta('bookshelf_account_delete_title')}
        </DialogTitle>
        <DialogContent sx={{ overflowWrap: 'anywhere' }}>
          {email !== null && (
            <DialogContentText sx={{ mb: 1 }}>
              {ta('bookshelf_account_email', [email])}
            </DialogContentText>
          )}
          <DialogContentText id={dialogText}>
            {ta('bookshelf_account_delete_body')}
          </DialogContentText>
        </DialogContent>
        <DialogActions sx={{ flexWrap: 'wrap' }}>
          <Button autoFocus onClick={() => setAsking(null)} sx={buttonSx}>
            {t('cancel')}
          </Button>
          <Button
            color="error"
            onClick={() => {
              setAsking(null);
              account.remove();
            }}
            sx={buttonSx}
          >
            {ta('bookshelf_account_delete')}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}

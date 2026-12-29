// Says how a restore ended when the user can miss it (P6-4): it failed while they were on another
// screen, or it worked but some covers are missing. A merge gets a short message. The backup page has
// the whole report. No Dart
// equivalent: Openreads keeps the user on its backup screen until a restore ends.
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
} from '@mui/material';
import { useEffect, useId, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { t } from '../../core/i18n/en';
import type { JobReport } from '../../logic/library-job-store';
import { backupErrorText } from '../settings-screen/backup-errors';
import { useAppStores } from './app-stores';
import { paths } from './routes';
import { useSnackbar } from './snackbar-context';

type RestoreEnd = Extract<JobReport, { kind: 'restore' }>;

export function RestoreResultNotice() {
  const { jobs } = useAppStores();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { notify } = useSnackbar();
  const [ended, setEnded] = useState<RestoreEnd | null>(null);
  const [open, setOpen] = useState(false);
  const id = useId();
  const onBackupPage = useRef(false);
  useEffect(() => {
    onBackupPage.current = pathname === paths.settingsBackup;
  }, [pathname]);

  useEffect(
    () =>
      jobs.subscribe((state, previous) => {
        if (state.job) return;
        const { report } = state;
        if (previous.job?.kind === 'merge' && report && !onBackupPage.current)
          notify(t(report.status === 'done' ? 'bookshelf_merged' : 'bookshelf_merge_failed'));
        if (previous.job?.kind !== 'restore') return;
        if (report?.kind !== 'restore') return;
        // The backup page itself shows a failure, and goes Home with a message after a success:
        // the missing covers would then be told on a page nobody is looking at.
        const lost = report.status === 'done' && report.report.coversMissing.length > 0;
        if (lost || (report.status === 'failed' && !onBackupPage.current)) {
          setEnded(report);
          setOpen(true);
        } else if (report.status === 'done' && !onBackupPage.current) {
          notify(t('restore_successfull'));
        }
      }),
    [jobs, notify],
  );

  const close = () => setOpen(false);
  const failed = ended?.status === 'failed';
  return (
    <Dialog
      open={open}
      onClose={close}
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-text`}
      maxWidth="xs"
      data-testid="restore-notice"
    >
      <DialogTitle id={`${id}-title`}>
        {t(failed ? 'bookshelf_restore_failed_title' : 'bookshelf_restore_covers_lost_title')}
      </DialogTitle>
      <DialogContent>
        <DialogContentText id={`${id}-text`} sx={{ overflowWrap: 'anywhere' }}>
          {ended?.status === 'failed'
            ? backupErrorText(ended.error)
            : ended && t('bookshelf_restore_covers_lost', [ended.report.coversMissing.length])}
        </DialogContentText>
      </DialogContent>
      <DialogActions>
        <Button autoFocus onClick={close}>
          {t('bookshelf_close')}
        </Button>
        <Button
          onClick={() => {
            close();
            void navigate(paths.settingsBackup);
          }}
        >
          {t('bookshelf_show_details')}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

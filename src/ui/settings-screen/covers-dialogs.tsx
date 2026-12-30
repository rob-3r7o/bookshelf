// The two questions before something is done with the covers online (plans/sync/covers-screens.md):
// the yes to send them, and deleting them there.
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Link,
} from '@mui/material';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { Link as RouterLink } from 'react-router';
import { t } from '../../core/i18n/en';
import { ts } from '../../core/i18n/sync';
import { paths } from '../app-shell/routes';
import { useOpenEditor } from '../common/use-open-editor';
import { megabytes } from './covers-text';
import { buttonSx } from './waiting-sx';

interface Props {
  open: boolean;
  /** Something had changed since it was shown the last time, so nothing was done. */
  again: boolean;
  onYes: () => void;
  onClose: () => void;
  onClosed: () => void;
}

export function AskCovers({
  deleted,
  opening,
  sizeHere,
  ...props
}: Props & {
  deleted: boolean;
  /** Which time it is opened: covers change in between, so the size is counted for each. */
  opening: number;
  sizeHere: () => Promise<number>;
}) {
  const [tries, setTries] = useState(0);
  const counting = `${opening}:${tries}`;
  /** Null: it could not be counted. */
  const [counted, setCounted] = useState<{ for: string; bytes: number | null } | null>(null);
  useEffect(() => {
    let live = true;
    sizeHere().then(
      (bytes) => live && setCounted({ for: counting, bytes }),
      (error: unknown) => {
        console.warn('Covers online: not counted', error);
        if (live) setCounted({ for: counting, bytes: null });
      },
    );
    return () => {
      live = false;
    };
  }, [sizeHere, counting]);
  /** Undefined: still counted. */
  const size = counted?.for === counting ? counted.bytes : undefined;
  return (
    <Ask
      {...props}
      title={ts('bookshelf_coversync_ask_title')}
      yes={ts('bookshelf_coversync_ask_yes')}
      no={ts('bookshelf_sync_not_now')}
      // Not before the reader has seen how much it is.
      isWaiting={typeof size !== 'number'}
    >
      {deleted && (
        <DialogContentText sx={{ mb: 1 }}>
          {ts('bookshelf_coversync_ask_deleted')}
        </DialogContentText>
      )}
      <DialogContentText sx={{ mb: 1 }}>{ts('bookshelf_coversync_ask_body')}</DialogContentText>
      <DialogContentText role="status" sx={{ mb: 1 }}>
        {size === undefined
          ? ts('bookshelf_coversync_counting')
          : size === null
            ? ts('bookshelf_coversync_size_failed')
            : ts('bookshelf_coversync_ask_size', [megabytes(size)])}
      </DialogContentText>
      {size === null && (
        <Button
          variant="outlined"
          onClick={() => setTries(tries + 1)}
          sx={[...buttonSx, { mb: 1 }]}
        >
          {t('try_again')}
        </Button>
      )}
      <DialogContentText>
        {ts('bookshelf_coversync_ask_day')}{' '}
        <Link component={RouterLink} to={paths.settingsPrivacy}>
          {ts('bookshelf_sync_privacy_link')}
        </Link>
      </DialogContentText>
    </Ask>
  );
}

export const AskDelete = (props: Props) => (
  <Ask
    {...props}
    title={ts('bookshelf_coversync_delete_title')}
    yes={ts('bookshelf_coversync_delete_yes')}
    no={t('cancel')}
    danger
  >
    <DialogContentText>{ts('bookshelf_coversync_delete_body')}</DialogContentText>
  </Ask>
);

function Ask({
  open,
  again,
  onYes,
  onClose,
  onClosed,
  title,
  yes,
  no,
  danger = false,
  isWaiting = false,
  children,
}: Props & {
  title: string;
  yes: string;
  no: string;
  danger?: boolean;
  isWaiting?: boolean;
  children: ReactNode;
}) {
  // No syncing by itself changes what was shown while the reader chooses.
  useOpenEditor(open);
  const titleId = useId();
  const textId = useId();
  return (
    <Dialog
      open={open}
      onClose={onClose}
      aria-labelledby={titleId}
      aria-describedby={textId}
      slotProps={{ transition: { onExited: onClosed } }}
      fullWidth
      maxWidth="xs"
    >
      <DialogTitle id={titleId} sx={{ overflowWrap: 'anywhere' }}>
        {title}
      </DialogTitle>
      <DialogContent id={textId} sx={{ overflowWrap: 'anywhere' }}>
        {again && (
          <DialogContentText role="status" sx={{ mb: 1, fontWeight: 'bold' }}>
            {ts('bookshelf_coversync_changed')}
          </DialogContentText>
        )}
        {children}
      </DialogContent>
      <DialogActions sx={{ flexWrap: 'wrap' }}>
        <Button autoFocus onClick={onClose} sx={buttonSx}>
          {no}
        </Button>
        <Button
          color={danger ? 'error' : 'primary'}
          aria-disabled={isWaiting || undefined}
          onClick={() => {
            if (!isWaiting) onYes();
          }}
          sx={buttonSx}
        >
          {yes}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

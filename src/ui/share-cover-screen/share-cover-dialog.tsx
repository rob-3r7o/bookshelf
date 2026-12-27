// The question about a shared picture in the window that has the library already (plans/phase-11.md
// decision 9): over whatever is open there, which stays as it is, a form with unsaved changes above all.
import CloseIcon from '@mui/icons-material/Close';
import { Dialog, DialogContent, IconButton, Stack, Typography } from '@mui/material';
import { useEffect, useEffectEvent, useId } from 'react';
import { useLocation } from 'react-router';
import { t } from '../../core/i18n/en';
import { ts } from '../../core/i18n/share-cover';
import { deletePicture } from '../../resources/shared-pictures';
import type { SharedCoverArrival } from '../app-shell/routes';
import { useLayout } from '../app-shell/use-layout';
import { ShareCoverChoice } from './share-cover-choice';

export function ShareCoverDialog({ token, onClose }: { token: string; onClose: () => void }) {
  const layout = useLayout();
  const titleId = useId();
  const state = useLocation().state as Partial<SharedCoverArrival> | null;
  // Only now: a form that is not left after all brings the reader back to the question.
  const hasArrived = state?.sharedCover === token;
  const close = useEffectEvent(onClose);
  useEffect(() => {
    if (hasArrived) close();
  }, [hasArrived]);
  const cancel = () => {
    deletePicture(token);
    onClose();
  };
  return (
    <Dialog
      open={!hasArrived}
      fullScreen={layout === 'phone'}
      fullWidth
      maxWidth="sm"
      aria-labelledby={titleId}
      data-testid="share-cover-dialog"
      onClose={(_event, reason) => {
        // It came by itself: a click that was meant for the page must not refuse the picture.
        if (reason !== 'backdropClick') cancel();
      }}
    >
      <Stack direction="row" sx={{ alignItems: 'center', px: { xs: 2, sm: 3 }, pt: 1.5, pb: 0.5 }}>
        <Typography
          id={titleId}
          variant="h6"
          component="h1"
          sx={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}
        >
          {ts('bookshelf_share_cover_title')}
        </Typography>
        <IconButton aria-label={t('bookshelf_close')} edge="end" onClick={cancel}>
          <CloseIcon />
        </IconButton>
      </Stack>
      <DialogContent sx={{ px: { xs: 0, sm: 1.5 }, pt: 0 }}>
        <ShareCoverChoice token={token} onCancel={onClose} />
      </DialogContent>
    </Dialog>
  );
}

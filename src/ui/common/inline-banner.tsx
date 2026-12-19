// An inline message with an optional Retry button, for the online-only features (plans/phase-3.md
// decision 5): offline, failed request, busy server. It sits where the content would be, never
// in a snackbar that vanishes. Reused by the search, editions and cover screens.
//
// `ref` reaches the banner's own element, which takes programmatic focus (tabIndex -1), so a
// screen can move focus to the error after a search like it does to the first result.
import { Alert, Box, Button } from '@mui/material';
import type { ReactNode, Ref } from 'react';
import { t } from '../../core/i18n/en';

export interface InlineBannerProps {
  /** `error`: a failed request; `info`: the device is offline (not an error of the app). */
  severity?: 'error' | 'info';
  children: ReactNode;
  /** Shows the Retry button; the caller starts the request again (never automatic). */
  onRetry?: () => void;
  /** Defaults to "Try again" (`try_again`). */
  retryLabel?: string;
  /** Extra actions after Retry (for example "Add book manually"). */
  actions?: ReactNode;
  ref?: Ref<HTMLDivElement>;
  'data-testid'?: string;
}

export function InlineBanner({
  severity = 'error',
  children,
  onRetry,
  retryLabel,
  actions,
  ref,
  'data-testid': testId,
}: InlineBannerProps) {
  return (
    <Alert
      ref={ref}
      tabIndex={-1}
      severity={severity}
      data-testid={testId}
      sx={{ overflowWrap: 'anywhere', '& .MuiAlert-message': { minWidth: 0, flex: 1 } }}
    >
      <div>{children}</div>
      {onRetry || actions ? (
        // Below the text, not beside it: at 360 px two buttons would squeeze the sentence.
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mt: 1 }}>
          {onRetry ? (
            <Button variant="outlined" color="inherit" onClick={onRetry} sx={{ minHeight: 40 }}>
              {retryLabel ?? t('try_again')}
            </Button>
          ) : null}
          {actions}
        </Box>
      ) : null}
    </Alert>
  );
}

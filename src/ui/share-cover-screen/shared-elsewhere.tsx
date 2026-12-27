// A picture was shared, and another window has the library (plans/phase-11.md decision 9). That window is
// asked to take the picture over; if it does, this page says where to go on, else it says what it always
// does when the library is taken (`children`). Without a database: nothing of the library is here.
import { Box, Button, CircularProgress, Stack, Typography } from '@mui/material';
import { useEffect, useState, type ReactNode } from 'react';
import { t } from '../../core/i18n/en';
import { ts } from '../../core/i18n/share-cover';
import { offerPicture } from '../../logic/shared-cover/hand-over';
import { ShareCoverProblem } from './share-cover-problem';
import { readSharedAddress } from './shared-address';

export default function SharedElsewhere({
  onRetry,
  children,
}: {
  onRetry: () => void;
  children: ReactNode;
}) {
  const [address] = useState(() => readSharedAddress(location.search));
  const token = 'token' in address ? address.token : null;
  const [isTaken, setIsTaken] = useState<boolean | null>(null);
  useEffect(() => {
    if (token === null) return undefined;
    let live = true;
    void offerPicture(token).then((taken) => live && setIsTaken(taken));
    return () => {
      live = false;
    };
  }, [token]);

  if ('problem' in address) return <ShareCoverProblem problem={address.problem} />;
  if (isTaken === false) return children;
  return (
    <Box role="status">
      {isTaken ? (
        <Stack sx={{ p: 3 }} spacing={2} data-testid="shared-elsewhere">
          <Typography variant="h5" component="h1">
            {ts('bookshelf_share_cover_elsewhere_title')}
          </Typography>
          <Typography>{ts('bookshelf_share_cover_elsewhere')}</Typography>
          {/* The other window may be gone by now. */}
          <Button variant="outlined" onClick={onRetry} sx={{ alignSelf: 'start' }}>
            {t('try_again')}
          </Button>
        </Stack>
      ) : (
        <Stack sx={{ p: 3, alignItems: 'center' }}>
          <CircularProgress aria-label={t('bookshelf_loading')} />
        </Stack>
      )}
    </Box>
  );
}

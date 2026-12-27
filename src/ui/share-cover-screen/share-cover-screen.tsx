// `/add/share-cover`: where the service worker sends the reader with a shared picture
// (plans/phase-11.md decision 9). The picture stays until it is used or refused, so a reload, or
// another start with the same address, asks again.
import { Box, Button } from '@mui/material';
import { Link, useLocation } from 'react-router';
import { t } from '../../core/i18n/en';
import { ts } from '../../core/i18n/share-cover';
import { paths } from '../app-shell/routes';
import { ScreenAppBar } from '../app-shell/screen-app-bar';
import { useGoBack } from '../app-shell/use-go-back';
import { ShareCoverChoice } from './share-cover-choice';
import { ShareCoverProblem } from './share-cover-problem';
import { readSharedAddress } from './shared-address';

export function ShareCoverScreen() {
  const goBack = useGoBack();
  const address = readSharedAddress(useLocation().search);
  return (
    <>
      <ScreenAppBar
        title={ts(
          'token' in address ? 'bookshelf_share_cover_title' : 'bookshelf_share_cover_picture',
        )}
        back="always"
      />
      <Box data-testid="route-share-cover" sx={{ maxWidth: 720, mx: 'auto', pt: 1.5 }}>
        {'token' in address ? (
          <ShareCoverChoice key={address.token} token={address.token} replace onCancel={goBack} />
        ) : (
          <>
            <ShareCoverProblem problem={address.problem} />
            <Button component={Link} to={paths.home} variant="contained" sx={{ mx: 1.5 }}>
              {t('bookshelf_go_home')}
            </Button>
          </>
        )}
      </Box>
    </>
  );
}

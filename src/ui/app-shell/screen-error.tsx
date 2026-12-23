// Shown inside the app shell when a screen cannot be loaded (e.g. offline before its code was
// fetched) or crashes, in place of React Router's developer page. No Dart counterpart.
import { Box, Button, Typography } from '@mui/material';
import { useLocation, useNavigate, useRouteError } from 'react-router';
import { t } from '../../core/i18n/en';
import { ScreenAppBar } from './screen-app-bar';
import { ScreenLoadError } from './screen-load-error';

export function ScreenError() {
  const notLoaded = useRouteError() instanceof ScreenLoadError;
  const location = useLocation();
  const navigate = useNavigate();
  const retry = () => {
    // The router asks for the code again; the rest of the app stays as it is. After a crash only
    // a fresh start is safe.
    if (notLoaded) void navigate(location, { replace: true, state: location.state as unknown });
    else window.location.reload();
  };
  return (
    <>
      <ScreenAppBar title={t('bookshelf_app_name')} back="always" />
      <Box sx={{ p: 3 }} role="alert" data-testid="screen-error">
        <Typography sx={{ mb: 2 }}>
          {t(notLoaded ? 'bookshelf_screen_load_failed' : 'bookshelf_screen_crashed')}
        </Typography>
        <Button variant="contained" onClick={retry}>
          {t('try_again')}
        </Button>
      </Box>
    </>
  );
}

// Shown inside the app shell when a screen cannot be loaded (e.g. offline before its code was
// fetched) or crashes, in place of React Router's developer page. No Dart counterpart.
// A screen missing after an update of the app: the page is loaded again by itself, once, unless a
// job (a restore, an import, covers) would be cut off.
import { Box, Button, Typography } from '@mui/material';
import { useContext, useEffect } from 'react';
import { useLocation, useNavigate, useRouteError } from 'react-router';
import { t } from '../../core/i18n/en';
import { AppStoresContext } from './app-stores';
import { reloadOnce } from './reload-once';
import { ScreenAppBar } from './screen-app-bar';
import { DialogLoadError, ScreenLoadError } from './screen-load-error';

export function ScreenError() {
  const error = useRouteError();
  const notLoaded = error instanceof ScreenLoadError;
  const location = useLocation();
  const navigate = useNavigate();
  const stores = useContext(AppStoresContext);
  // `error` is a new one after every failed try.
  useEffect(() => {
    if (!(error instanceof ScreenLoadError)) return undefined;
    let shown = true;
    const busy = () => {
      const covers = stores?.missingCovers.getState().phase;
      return (
        stores?.jobs.getState().job != null ||
        covers === 'running' ||
        covers === 'waiting' ||
        covers === 'rate-limited'
      );
    };
    if (!busy()) void reloadOnce(() => shown && !busy());
    return () => {
      shown = false;
    };
  }, [error, stores]);
  const retry = () => {
    // The router asks for the code again; the rest of the app stays as it is. After a crash only
    // a fresh start is safe, and a dialog needs one too.
    if (notLoaded && !(error instanceof DialogLoadError))
      void navigate(location, { replace: true, state: location.state as unknown });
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

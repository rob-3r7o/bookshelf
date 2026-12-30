// Layout route: navigation chrome around every screen. Phones get a bottom bar on the two
// top-level screens; tablets a navigation rail; desktops a permanent drawer.
import { Box } from '@mui/material';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Outlet, useLocation } from 'react-router';
import { useAppStores } from './app-stores';
import { GlobalShortcuts } from './global-shortcuts';
import { InterruptedRestoreNotice } from './interrupted-restore-notice';
import { RestoreResultNotice } from './restore-result-notice';
import { BOTTOM_NAV_HEIGHT, BottomNav, SideNav } from './navigation';
import { sectionOfPath, showsBottomNav } from './routes';
import { useAutoSyncing, useAutoSyncLink } from './use-auto-sync';
import { useFocusOnNavigation } from './use-focus-on-navigation';
import { useLayout } from './use-layout';
import { useBottomOfHistory } from './use-section-link';

/** Not in the first script; without it, only what other windows share is not taken over. */
const SharedPictures = lazy(() =>
  import('./shared-pictures').catch(() => ({ default: () => null })),
);

const AFTER_START_MS = 3000;

export function AppShell() {
  const layout = useLayout();
  const { pathname } = useLocation();
  const main = useRef<HTMLElement>(null);
  useFocusOnNavigation(main);
  useBottomOfHistory();
  const section = sectionOfPath(pathname);
  const { selected } = useAppStores();
  // The selection belongs to the books section: leaving it clears it (like Dart's tab switch).
  useEffect(() => {
    if (section !== 'books') selected.getState().clear();
  }, [section, selected]);
  const syncs = useAutoSyncLink() !== null;
  const [hasStarted, setStarted] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setStarted(true), AFTER_START_MS);
    return () => clearTimeout(timer);
  }, []);
  // Only for who has agreed to it, and not before the app has started.
  const autoSyncing = useAutoSyncing(syncs && hasStarted);
  const bottomNav = layout === 'phone' && showsBottomNav(pathname);

  return (
    <Box sx={{ display: 'flex', minHeight: '100dvh' }}>
      <GlobalShortcuts />
      <InterruptedRestoreNotice />
      <RestoreResultNotice />
      <Suspense>
        <SharedPictures />
      </Suspense>
      {autoSyncing}
      {layout !== 'phone' ? <SideNav section={section} wide={layout === 'desktop'} /> : null}
      <Box
        component="main"
        ref={main}
        sx={{
          flex: 1,
          minWidth: 0,
          pb: bottomNav ? BOTTOM_NAV_HEIGHT : 0,
        }}
      >
        <Outlet />
      </Box>
      {bottomNav ? <BottomNav section={section} /> : null}
    </Box>
  );
}

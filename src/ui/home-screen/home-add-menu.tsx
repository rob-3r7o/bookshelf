import AddIcon from '@mui/icons-material/Add';
import BarcodeIcon from '@mui/icons-material/QrCodeScanner';
import KeyboardIcon from '@mui/icons-material/Keyboard';
import SearchIcon from '@mui/icons-material/Search';
import { Box, CircularProgress, Fab, MenuItem, Portal } from '@mui/material';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { BookStatus } from '../../core/constants/enums/book-status';
import { OLSearchType } from '../../core/constants/enums/ol-search-type';
import { t } from '../../core/i18n/en';
import { lookupIsbn, type LookupIsbnResult } from '../../logic/open-library/lookup-isbn';
import { toPrefillParams } from '../../logic/open-library/prefill-params';
import { useAppStores } from '../app-shell/app-stores';
import { ABOVE_BOTTOM_NAV } from '../app-shell/navigation';
import { ResponsiveMenu } from '../app-shell/responsive-menu';
import { bookNewPath, listSlug, openLibrarySearchPath } from '../app-shell/routes';
import { DialogLoadError, loadScreen } from '../app-shell/screen-load-error';
import { useShortcut } from '../app-shell/shortcuts-context';
import { useLayout } from '../app-shell/use-layout';
import { useStaleDialogHistory } from '../barcode-scanner-screen/use-dialog-history';
import { isbnSearchState } from '../search-ol-screen/isbn-search-outcome';
import { newBookDefaults } from '../search-ol-screen/new-book-defaults';

const ScannerDialog = lazy(async () => ({
  default: (
    await loadScreen(() => import('../barcode-scanner-screen/scanner-dialog'), DialogLoadError)
  ).ScannerDialog,
}));

export function HomeAddMenu({ status, panelWidth }: { status: BookStatus; panelWidth: number }) {
  const layout = useLayout();
  const stores = useAppStores();
  const navigate = useNavigate();
  const fab = useRef<HTMLButtonElement>(null);
  const abort = useRef<AbortController | null>(null);
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const menuOpen = anchorEl !== null;
  const [scannerOpen, setScannerOpen] = useState(false);
  const [lookingUp, setLookingUp] = useState(false);
  useStaleDialogHistory(scannerOpen);

  useEffect(() => () => abort.current?.abort(), []);

  const closeMenu = () => {
    setAnchorEl(null);
    fab.current?.focus();
  };
  const addManual = () => {
    abort.current?.abort();
    setAnchorEl(null);
    void navigate(bookNewPath(new URLSearchParams({ status: listSlug(status) })));
  };
  const search = () => {
    abort.current?.abort();
    setAnchorEl(null);
    void navigate(openLibrarySearchPath({ status }));
  };
  useShortcut('n', addManual);
  useShortcut('o', search, { description: 'add_search' });

  const onScanned = (isbn: string) => {
    // Keep the scanner open during lookup: navigating replaces its history marker atomically.
    // Closing it first would race the asynchronous history pop against the lookup result.
    // Once dismissed, unmount it so its blocker cannot shadow home selection navigation.
    abort.current?.abort();
    const request = new AbortController();
    abort.current = request;
    setLookingUp(true);
    // Unknown ISBNs and failed requests retain the ISBN on the search page, where retry and
    // manual add are available (including offline). Never silently discard a scanned code.
    const fallback = (result: Exclude<LookupIsbnResult, { kind: 'found' }>) => {
      if (request.signal.aborted) return;
      setLookingUp(false);
      void navigate(openLibrarySearchPath({ status, q: isbn, type: OLSearchType.isbn }), {
        state: isbnSearchState(isbn, result),
      });
    };
    lookupIsbn(isbn, newBookDefaults(stores, listSlug(status)), { signal: request.signal })
      .then((result) => {
        if (request.signal.aborted) return;
        setLookingUp(false);
        if (result.kind === 'found') {
          void navigate(bookNewPath(toPrefillParams(result.prefill)));
        } else {
          fallback(result);
        }
      })
      .catch(() => fallback({ kind: 'error', reason: 'network', offline: true }));
  };

  return (
    <>
      <Fab
        ref={fab}
        color="primary"
        aria-label={t('add_book')}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        onClick={(event) => setAnchorEl(event.currentTarget)}
        sx={{
          position: 'fixed',
          right: 16 + panelWidth,
          bottom: layout === 'phone' ? ABOVE_BOTTOM_NAV : 24,
        }}
      >
        <AddIcon />
      </Fab>
      {/* Remove the outgoing focus trap before mounting the scanner. Its exiting menu item
          must not be captured as the scanner's focus-return target. */}
      {!scannerOpen ? (
        <ResponsiveMenu
          open={menuOpen}
          onClose={closeMenu}
          anchorEl={anchorEl}
          title={t('add_book')}
          data-testid="home-add-menu"
        >
          <MenuItem onClick={addManual}>
            <KeyboardIcon sx={{ mr: 2 }} />
            {t('add_manually')}
          </MenuItem>
          <MenuItem onClick={search}>
            <SearchIcon sx={{ mr: 2 }} />
            {t('add_search')}
          </MenuItem>
          <MenuItem
            onClick={() => {
              abort.current?.abort();
              setLookingUp(false);
              closeMenu();
              setScannerOpen(true);
            }}
          >
            <BarcodeIcon sx={{ mr: 2 }} />
            {t('add_scan')}
          </MenuItem>
        </ResponsiveMenu>
      ) : null}
      {lookingUp ? (
        <Portal>
          <Box
            role="status"
            aria-label={t('bookshelf_ol_searching')}
            sx={{
              position: 'fixed',
              right: 16,
              bottom: 24,
              zIndex: (theme) => theme.zIndex.modal + 1,
              display: 'flex',
              alignItems: 'center',
              gap: 1,
              p: 1.5,
              borderRadius: 2,
              bgcolor: 'background.paper',
              color: 'text.primary',
            }}
          >
            <CircularProgress size={24} aria-label={t('bookshelf_ol_searching')} />
            {t('bookshelf_ol_searching')}
          </Box>
        </Portal>
      ) : null}
      {scannerOpen ? (
        <Suspense fallback={null}>
          <ScannerDialog
            open={scannerOpen}
            onClose={() => {
              abort.current?.abort();
              setLookingUp(false);
              setScannerOpen(false);
            }}
            onScanned={onScanned}
            returnFocusTo={() => fab.current}
          />
        </Suspense>
      ) : null}
    </>
  );
}

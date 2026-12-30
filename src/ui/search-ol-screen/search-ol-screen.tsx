// Port of lib/ui/search_ol_screen/search_ol_screen.dart: search Open Library by general text,
// title, author or ISBN and add a result to the library, route `/add/search`.
//
// URL (plans/phase-3.md contract 6): `?q=&type=` is the source of truth on entry, `?status=` is the
// list the new book goes to. The page writes the submitted search back with `replace` (the own-
// write pattern of the Phase 2 search page: the write carries an id in the location state, so an
// outside navigation to the same page is told from our own and only the former refills the
// field). The results live in the app-wide store, so Back from the form or the editions page
// shows them at once, without a request.
//
// Deviations from Dart (documented in docs/port-map.md by P3-12):
//  - the type chips are a radio group (arrow keys) and the search type is in the URL, default
//    general on every visit (Dart kept the chip in an app-wide bloc);
//  - results load by IntersectionObserver and by a visible "Load more" button; a failed page keeps
//    the results and offers Retry at the end; a failed first page shows an error with Retry
//    (Dart showed "no results" for errors); offline shows a message instead of a spinner;
//  - the camera works wherever the browser has a camera (Dart: Android/iOS only);
//  - the ISBN chip looks the book up and opens the form (as Dart) and shows "no results" for an
//    unknown ISBN; it is never run automatically from the URL, so a reload does not jump away.
import CameraAltIcon from '@mui/icons-material/CameraAlt';
import { Box, Button, CircularProgress, Divider, IconButton, Typography } from '@mui/material';
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type FormEvent,
  type RefObject,
} from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useLocation } from 'react-router';
import { useStore } from 'zustand';
import { OLSearchType } from '../../core/constants/enums/ol-search-type';
import { t } from '../../core/i18n/en';
import type { OlSearchEntry } from '../../logic/cubit/ol-search-store';
import { lookupIsbn } from '../../logic/open-library/lookup-isbn';
import { bookFromWorkDoc } from '../../logic/open-library/map-book';
import { manualPrefillParams, toPrefillParams } from '../../logic/open-library/prefill-params';
import type { OlFailure } from '../../logic/open-library/types';
import type { OLSearchResultDoc } from '../../model/ol-search-result';
import { isPoor, scopeOf } from '../../logic/search-names/correction';
import type { Suggestion } from '../../logic/search-names/names-index';
import { workIdFromKey } from '../../resources/open-library-ids';
import { useAppStores, useOlSearch } from '../app-shell/app-stores';
import {
  OL_TYPE_PARAM,
  bookNewPath,
  olTypeSlug,
  openLibraryEditionsPath,
  parseOlTypeParam,
  paths,
  type OlSearchTypeChoice,
} from '../app-shell/routes';
import { ScreenAppBar } from '../app-shell/screen-app-bar';
import { DialogLoadError, loadScreen } from '../app-shell/screen-load-error';
import { InlineBanner } from '../common/inline-banner';
import { olFailureKey } from '../common/ol-failure-text';
import { isolate } from '../common/rtl';
import { useOnline } from '../common/use-online';
import { useStaleDialogHistory } from '../barcode-scanner-screen/use-dialog-history';
import { BookCardOl } from './book-card-ol';
import { newBookDefaults, resolveNewBookStatus } from './new-book-defaults';
import { readIsbnSearchOutcome } from './isbn-search-outcome';
import { SearchField } from './search-field';
import { SearchTypeChips } from './search-type-chips';
import { useCorrection } from './use-correction';
import { useNames } from './use-names';

// The scanner (camera + wasm decoder) loads when first opened, not with this page.
const ScannerDialog = lazy(async () => ({
  default: (
    await loadScreen(() => import('../barcode-scanner-screen/scanner-dialog'), DialogLoadError)
  ).ScannerDialog,
}));

export const OL_SEARCH_MAX_LENGTH = 99;
const WRITE_ID = 'bookshelfOlSearchWrite';
/** What is searched for in place of `?q=`, which had a typing mistake; `?exact=1`: not in place of it. */
const FIX_PARAM = 'fix';
const EXACT_PARAM = 'exact';

function writeIdOf(state: unknown): string | null {
  if (typeof state !== 'object' || state === null) return null;
  const id = (state as Record<string, unknown>)[WRITE_ID];
  return typeof id === 'string' ? id : null;
}

type IsbnLookup =
  | { query: string; status: 'held' }
  | { query: string; status: 'loading' }
  | { query: string; status: 'not-found' }
  | { query: string; status: 'error'; failure: OlFailure };

/** What to focus once it exists (a result, the error, the footer button). */
type FocusWish = { kind: 'first' } | { kind: 'footer' } | { kind: 'after-more'; from: number };

export function SearchOlScreen() {
  const stores = useAppStores();
  const store = stores.olSearch;
  const navigate = useNavigate();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const online = useOnline();
  const current = useOlSearch((s) => s.current);

  const urlText = (params.get('q') ?? '').slice(0, OL_SEARCH_MAX_LENGTH);
  const typed = urlText.trim();
  const type = parseOlTypeParam(params.get(OL_TYPE_PARAM));
  const fixed = (params.get(FIX_PARAM) ?? '').slice(0, OL_SEARCH_MAX_LENGTH).trim();
  const isExact = params.get(EXACT_PARAM) === '1';
  const isFixed = typed !== '' && fixed !== '' && !isExact && scopeOf(type) !== null;
  /** What the results are for. */
  const query = isFixed ? fixed : typed;
  const statusParam = params.get('status');

  // The field and the chip are the user's latest input; the URL follows them (and the page
  // follows the URL when something else navigates here). React Router renders a navigation in a
  // transition, so right after a chip click the URL the page has rendered can still be the old
  // one: a submit must use what the user chose, not what has been rendered.
  const [text, setText] = useState(urlText);
  const [chip, setChip] = useState(type);
  const [isbnLookup, setIsbnLookup] = useState<IsbnLookup | null>(() =>
    type === OLSearchType.isbn ? readIsbnSearchOutcome(location.state, query) : null,
  );
  const [outcomeKey, setOutcomeKey] = useState(location.key);
  if (outcomeKey !== location.key) {
    setOutcomeKey(location.key);
    const outcome =
      type === OLSearchType.isbn ? readIsbnSearchOutcome(location.state, query) : null;
    if (outcome) setIsbnLookup(outcome);
  }
  const isbnAbort = useRef<AbortController | null>(null);
  const pendingIsbn = useRef<string | null>(null);
  const actionId = useRef(0);
  const [scannerOpened, setScannerOpened] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const cameraButton = useRef<HTMLButtonElement>(null);
  useStaleDialogHistory(scannerOpen);

  // Field <-> URL. `ownWrite`: id of the replace this page made; only the location carrying it is
  // ours, any other navigation to this page refills the field from the URL.
  const lastKey = useRef(location.key);
  const ownWrite = useRef<string | null>(null);
  useEffect(() => {
    if (location.key === lastKey.current) return;
    lastKey.current = location.key;
    const own = ownWrite.current !== null && writeIdOf(location.state) === ownWrite.current;
    ownWrite.current = null;
    if (!own) {
      setText(urlText);
      setChip(type);
      const outcome =
        type === OLSearchType.isbn ? readIsbnSearchOutcome(location.state, query) : null;
      if (outcome) {
        actionId.current++;
        isbnAbort.current?.abort();
        pendingIsbn.current = null;
      }
    }
  }, [location.key, location.state, urlText, query, type]);

  const writeUrl = (
    q: string,
    nextType: OlSearchTypeChoice,
    { fix, exact = false }: { fix?: string; exact?: boolean } = {},
  ) => {
    const id = crypto.randomUUID();
    ownWrite.current = id;
    // Built from scratch: `status` is the only other parameter and never changes here.
    const next = new URLSearchParams();
    if (statusParam !== null) next.set('status', statusParam);
    if (q !== '') next.set('q', q);
    if (q !== '' || nextType !== OLSearchType.general)
      next.set(OL_TYPE_PARAM, olTypeSlug(nextType));
    if (fix !== undefined) next.set(FIX_PARAM, fix);
    if (exact) next.set(EXACT_PARAM, '1');
    setParams(next, { replace: true, state: { [WRITE_ID]: id } });
  };

  // What the store shows must be the URL's search. A settled entry (loaded, empty, failed) is
  // never asked again by an effect: a failed one waits for Retry (decision 5, no automatic
  // retries). Offline, nothing starts; coming back online starts the one that was held back.
  const matches =
    current !== null &&
    current.query === query &&
    current.type === type &&
    type !== OLSearchType.isbn;
  useEffect(() => {
    const state = store.getState();
    if (type === OLSearchType.isbn) {
      state.cancel();
      return;
    }
    if (query === '') {
      state.search('');
      return;
    }
    const shown = state.current;
    const settled =
      shown !== null && shown.query === query && shown.type === type && shown.status !== 'loading';
    if (settled || !online) return;
    state.search(query, type);
  }, [store, query, type, online]);
  useEffect(
    () => () => {
      store.getState().cancel();
      isbnAbort.current?.abort();
    },
    [store],
  );

  // Focus wishes (after a search, after "Load more", after Retry): kept until the target exists.
  const wish = useRef<FocusWish | null>(null);
  const bannerRef = useRef<HTMLDivElement>(null);
  const emptyRef = useRef<HTMLDivElement>(null);
  const footerButton = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const startIsbnLookup = useCallback(
    (q: string) => {
      isbnAbort.current?.abort();
      const id = actionId.current;
      if (!navigator.onLine) {
        setIsbnLookup({ query: q, status: 'held' });
        return;
      }
      const abort = new AbortController();
      isbnAbort.current = abort;
      setIsbnLookup({ query: q, status: 'loading' });
      lookupIsbn(q, newBookDefaults(stores, statusParam), { signal: abort.signal })
        .then((result) => {
          if (abort.signal.aborted || id !== actionId.current) return;
          if (result.kind === 'found') {
            void navigate(bookNewPath(toPrefillParams(result.prefill)));
          } else if (result.kind === 'not-found') {
            pendingIsbn.current = null;
            setIsbnLookup({ query: q, status: 'not-found' });
          } else {
            pendingIsbn.current = null;
            setIsbnLookup({ query: q, status: 'error', failure: result });
          }
        })
        .catch(() => {
          if (!abort.signal.aborted && id === actionId.current) {
            pendingIsbn.current = null;
            setIsbnLookup({
              query: q,
              status: 'error',
              failure: { kind: 'error', reason: 'network', offline: true },
            });
          }
        });
    },
    [navigate, stores, statusParam],
  );

  useEffect(() => {
    const resume = () => {
      if (
        type === OLSearchType.isbn &&
        isbnLookup?.status === 'held' &&
        isbnLookup.query === query
      ) {
        startIsbnLookup(query);
      }
    };
    window.addEventListener('online', resume);
    return () => window.removeEventListener('online', resume);
  }, [type, query, isbnLookup, startIsbnLookup]);

  /** The last text that was searched for here, not opened by an address. */
  const pressed = useRef<string | null>(null);

  /** Writes the search into the URL and starts it (also what the Search button and Enter do). */
  const submit = (raw: string, nextType: OlSearchTypeChoice, moveFocus: boolean, exact = false) => {
    const q = raw.trim();
    if (q === '') return;
    if (nextType === OLSearchType.isbn && pendingIsbn.current === q) return;
    actionId.current++;
    isbnAbort.current?.abort();
    pendingIsbn.current = nextType === OLSearchType.isbn ? q : null;
    setChip(nextType);
    pressed.current = q;
    writeUrl(q, nextType, { exact });
    wish.current = moveFocus ? { kind: 'first' } : null;
    if (nextType === OLSearchType.isbn) {
      startIsbnLookup(q);
    } else {
      if (online) store.getState().search(q, nextType);
    }
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    submit(text, chip, true);
  };

  const onChangeType = (next: OlSearchTypeChoice) => {
    if (next === chip) return;
    // The chip keeps the focus: a keyboard user is moving along the radio group.
    setChip(next);
    if (text.trim() === '') {
      actionId.current++;
      isbnAbort.current?.abort();
      pendingIsbn.current = null;
      writeUrl('', next);
    } else submit(text, next, false);
  };

  const onScanned = (isbn: string) => {
    setText(isbn);
    submit(isbn, OLSearchType.isbn, true);
    setScannerOpen(false);
  };

  const onPick = (item: Suggestion) => {
    const isAuthor = item.kind === 'author';
    const both = isAuthor ? item.name : `${item.title} ${item.author}`;
    const isWhole =
      isAuthor || (chip === OLSearchType.general && both.length <= OL_SEARCH_MAX_LENGTH);
    const next = isWhole ? both : item.title.slice(0, OL_SEARCH_MAX_LENGTH);
    setText(next);
    submit(next, isAuthor ? OLSearchType.author : chip, true);
  };

  const addManually = () => {
    actionId.current++;
    isbnAbort.current?.abort();
    void navigate(
      bookNewPath(manualPrefillParams(type, query, resolveNewBookStatus(stores, statusParam))),
    );
  };
  const addBook = (doc: OLSearchResultDoc) => {
    actionId.current++;
    isbnAbort.current?.abort();
    const prefill = bookFromWorkDoc(doc, newBookDefaults(stores, statusParam));
    void navigate(bookNewPath(toPrefillParams(prefill)));
  };
  const chooseEdition = (doc: OLSearchResultDoc) => {
    actionId.current++;
    isbnAbort.current?.abort();
    const work = workIdFromKey(doc.key);
    if (work === null) return;
    void navigate(
      openLibraryEditionsPath(work, {
        title: doc.title ?? '',
        author: (doc.authorName ?? []).join(', '),
        year: doc.firstPublishYear,
        status: resolveNewBookStatus(stores, statusParam),
      }),
    );
  };

  // ---- what to show
  const entry: OlSearchEntry | null = matches ? current : null;
  const names = useNames();
  const { isChecking, offer } = useCorrection({
    entry: isFixed || isExact ? null : entry,
    names,
    mayAskApple: () => online && pressed.current === typed,
    country: useStore(stores.discoverPrefs, (s) => s.country),
    onSure: (fix) => writeUrl(typed, type, { fix }),
  });
  // What was put in its place finds nothing that fits either: then what was typed counts.
  const isNoBetter =
    isFixed &&
    (entry?.status === 'empty' ||
      (entry?.status === 'loaded' && isPoor(entry.docs, query, scopeOf(type)!)));
  const searchExactly = () => writeUrl(typed, type, { exact: true });
  const dropFix = useEffectEvent(searchExactly);
  useEffect(() => {
    if (isNoBetter) dropFix();
  }, [isNoBetter]);
  const isbnShown = isbnLookup !== null && isbnLookup.query === query ? isbnLookup : null;
  type View =
    | 'idle'
    | 'offline'
    | 'loading'
    | 'error'
    | 'empty'
    | 'results'
    | 'isbn-ready'
    | 'isbn-loading'
    | 'isbn-empty'
    | 'isbn-error';
  let view: View;
  if (query === '') view = 'idle';
  else if (type === OLSearchType.isbn) {
    if (!online) view = 'offline';
    else if (isbnShown?.status === 'not-found') view = 'isbn-empty';
    else if (isbnShown?.status === 'error') view = 'isbn-error';
    else view = isbnShown?.status === 'loading' ? 'isbn-loading' : 'isbn-ready';
  } else if (entry === null) view = online ? 'loading' : 'offline';
  else if (entry.status === 'loading') view = online ? 'loading' : 'offline';
  else if (isChecking || isNoBetter) view = 'loading';
  else if (entry.status === 'error') view = 'error';
  else if (entry.status === 'empty') view = 'empty';
  else view = 'results';

  const docs = entry?.docs ?? [];
  const moreFailed = view === 'results' && entry?.error != null;
  const hasMore = view === 'results' && entry?.nextOffset != null;
  const loadingMore = view === 'results' && entry?.loadingMore === true;

  // Endless scroll: the sentinel after the list asks for the next page when it comes near. Only
  // while online and with no failure outstanding (a failed page waits for Retry).
  const sentinel = useRef<HTMLDivElement>(null);
  const autoLoad = hasMore && !moreFailed && !loadingMore && online;
  useEffect(() => {
    const el = sentinel.current;
    if (!autoLoad || el === null || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (hits) => {
        if (hits.some((hit) => hit.isIntersecting)) store.getState().loadMore();
      },
      { rootMargin: '300px 0px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
    // A new observer per page: it reports the current state at once, so a sentinel that is still
    // in view after a short page asks again.
  }, [autoLoad, docs.length, store]);

  const loadMore = () => {
    if (loadingMore) return;
    wish.current = { kind: 'after-more', from: docs.length };
    store.getState().loadMore();
  };
  const retryMore = () => {
    wish.current = { kind: 'footer' };
    store.getState().retry();
  };
  const retryFirst = () => {
    if (!navigator.onLine) {
      if (type === OLSearchType.isbn) setIsbnLookup({ query, status: 'held' });
      return;
    }
    wish.current = { kind: 'first' };
    if (type === OLSearchType.isbn) startIsbnLookup(query);
    else if (entry?.status === 'error') store.getState().retry();
    else store.getState().search(query, type);
  };

  useEffect(() => {
    const want = wish.current;
    if (!want) return;
    const done = (el: HTMLElement | null | undefined): boolean => {
      if (!el) return false;
      wish.current = null;
      el.focus();
      return true;
    };
    if (want.kind === 'first') {
      if (view === 'results')
        done(listRef.current?.querySelector<HTMLElement>('[data-result-index="0"]'));
      else if (view === 'error' || view === 'isbn-error' || view === 'offline')
        done(bannerRef.current);
      else if (view === 'empty' || view === 'isbn-empty') done(emptyRef.current);
    } else if (want.kind === 'footer') {
      done(footerButton.current);
    } else if (!loadingMore) {
      // After "Load more": the button stays where it is when there is more; at the end of the
      // list focus goes to the first new result; after a failure to the error.
      if (moreFailed) done(bannerRef.current);
      else if (hasMore) wish.current = null;
      else done(listRef.current?.querySelector<HTMLElement>(`[data-result-index="${want.from}"]`));
    }
  });

  // A page that fails while nothing has focus (the button that asked is gone) puts focus on the
  // error, so a keyboard or screen reader user lands on it.
  useEffect(() => {
    if (moreFailed && document.activeElement === document.body) bannerRef.current?.focus();
  }, [moreFailed]);

  const count =
    view === 'results' && entry?.numFound != null && entry.numFound > 0
      ? `${entry.numFound} ${t('results_lowercase')}`
      : '';

  return (
    <>
      <ScreenAppBar
        title={t('add_search')}
        back="always"
        backFallback={paths.home}
        actions={
          <IconButton
            ref={cameraButton}
            edge="end"
            aria-label={t('add_scan')}
            data-testid="ol-scan-button"
            onClick={() => {
              setScannerOpened(true);
              setScannerOpen(true);
            }}
          >
            <CameraAltIcon />
          </IconButton>
        }
      />
      <Box
        data-testid="route-ol-search"
        sx={{ maxWidth: 960, mx: 'auto', px: 1.5, pt: 1.5, pb: 4, boxSizing: 'border-box' }}
      >
        <Box
          component="form"
          role="search"
          noValidate
          onSubmit={onSubmit}
          sx={{ position: 'relative', display: 'flex', gap: 1, alignItems: 'flex-start' }}
        >
          <SearchField
            value={text}
            onChange={(next) => {
              setText(next);
              // Who writes the next search keeps the focus when the last one is done.
              if (wish.current?.kind === 'first') wish.current = null;
            }}
            onPick={onPick}
            scope={scopeOf(chip)}
            names={names}
            maxLength={OL_SEARCH_MAX_LENGTH}
            autoFocus={urlText === ''}
          />
          <Button
            type="submit"
            variant="contained"
            data-testid="ol-search-button"
            sx={{ height: 56, flex: 'none' }}
          >
            {t('search')}
          </Button>
        </Box>
        <Box sx={{ mt: 1.5 }}>
          <SearchTypeChips value={chip} onChange={onChangeType} />
        </Box>
        <Divider sx={{ mt: 1.5 }} />
        <Typography
          role="status"
          aria-live="polite"
          variant="body2"
          color="text.secondary"
          data-testid="ol-count"
          sx={{ py: 1, minHeight: 20, textAlign: 'right' }}
        >
          {count}
        </Typography>

        {view === 'results' || view === 'empty' || (view === 'error' && isFixed) ? (
          <SpellingNote
            fixed={isFixed ? query : null}
            typed={typed}
            offer={offer}
            onExact={() => {
              wish.current = { kind: 'first' };
              searchExactly();
            }}
            onOffer={(better) => {
              setText(better);
              // It is what was chosen: not to be corrected once more.
              submit(better, type, true, true);
            }}
          />
        ) : null}

        {view === 'isbn-ready' ? (
          <Box data-testid="ol-isbn-ready" sx={{ textAlign: 'center', py: 4 }}>
            <Typography sx={{ mb: 1 }}>ISBN: {query}</Typography>
            <Button onClick={() => submit(query, OLSearchType.isbn, true)} sx={{ minHeight: 40 }}>
              {t('search')}
            </Button>
          </Box>
        ) : null}

        {view === 'loading' || view === 'isbn-loading' ? (
          <Box
            role="status"
            sx={{ display: 'flex', justifyContent: 'center', py: 4 }}
            data-testid="ol-loading"
          >
            <CircularProgress aria-label={t('bookshelf_ol_searching')} />
          </Box>
        ) : null}

        {view === 'offline' ? (
          <InlineBanner
            ref={bannerRef}
            severity="info"
            data-testid="ol-offline"
            onRetry={retryFirst}
            actions={
              <Button color="inherit" onClick={addManually} sx={{ minHeight: 40 }}>
                {t('add_manually')}
              </Button>
            }
          >
            {t('bookshelf_ol_offline')}
          </InlineBanner>
        ) : null}

        {view === 'error' || view === 'isbn-error' ? (
          <InlineBanner
            ref={bannerRef}
            data-testid="ol-error"
            onRetry={retryFirst}
            actions={
              <Button color="inherit" onClick={addManually} sx={{ minHeight: 40 }}>
                {t('add_manually')}
              </Button>
            }
          >
            {t(
              olFailureKey(
                view === 'isbn-error' && isbnShown?.status === 'error'
                  ? isbnShown.failure
                  : (entry?.error ?? { reason: 'network', offline: false }),
              ),
            )}
          </InlineBanner>
        ) : null}

        {view === 'empty' || view === 'isbn-empty' ? (
          <Box
            ref={emptyRef}
            tabIndex={-1}
            data-testid="ol-empty"
            sx={{ textAlign: 'center', py: 4, outline: 'none' }}
          >
            <Typography sx={{ fontWeight: 'bold', mb: 1 }}>{t('no_search_results')}</Typography>
            <Button onClick={addManually} sx={{ minHeight: 40 }} data-testid="ol-add-manually">
              {t('click_to_add_book_manually')}
            </Button>
          </Box>
        ) : null}

        {view === 'results' ? (
          <>
            <Box
              component="ul"
              ref={listRef}
              aria-label={t('bookshelf_search_results')}
              sx={{
                listStyle: 'none',
                m: 0,
                p: 0,
                display: 'grid',
                gap: 1.5,
                gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'repeat(2, minmax(0, 1fr))' },
              }}
            >
              {docs.map((doc, index) => (
                <li key={`${doc.key ?? ''}#${index}`} style={{ minWidth: 0 }}>
                  <BookCardOl
                    doc={doc}
                    index={index}
                    onAddBook={() => addBook(doc)}
                    onChooseEdition={
                      workIdFromKey(doc.key) !== null && (doc.editionKey?.length ?? 0) > 0
                        ? () => chooseEdition(doc)
                        : undefined
                    }
                  />
                </li>
              ))}
            </Box>
            <Footer
              bannerRef={bannerRef}
              buttonRef={footerButton}
              sentinelRef={sentinel}
              hasMore={hasMore}
              loadingMore={loadingMore}
              failure={moreFailed ? (entry?.error ?? null) : null}
              onLoadMore={loadMore}
              onRetry={retryMore}
            />
          </>
        ) : null}
      </Box>
      {scannerOpened ? (
        <Suspense fallback={null}>
          <ScannerDialog
            open={scannerOpen}
            onScanned={onScanned}
            onClose={() => setScannerOpen(false)}
            returnFocusTo={() => cameraButton.current}
          />
        </Suspense>
      ) : null}
    </>
  );
}

/** Above the results: what they are for when that is not what was typed, or what may have been meant. */
function SpellingNote({
  fixed,
  typed,
  offer,
  onExact,
  onOffer,
}: {
  fixed: string | null;
  typed: string;
  offer: string | null;
  onExact: () => void;
  onOffer: (text: string) => void;
}) {
  if (fixed === null && offer === null) return null;
  const button = {
    minHeight: 40,
    textTransform: 'none',
    textAlign: 'start',
    overflowWrap: 'anywhere',
  };
  return (
    <Box role="status" data-testid="ol-spelling" sx={{ pb: 1.5, overflowWrap: 'anywhere' }}>
      {fixed !== null ? (
        <>
          <Typography sx={{ fontWeight: 'bold' }}>
            {t('bookshelf_ol_results_for', [isolate(fixed)])}
          </Typography>
          <Button size="small" onClick={onExact} sx={{ ...button, px: 0 }}>
            {t('bookshelf_ol_search_instead', [isolate(typed)])}
          </Button>
        </>
      ) : (
        <Button onClick={() => onOffer(offer!)} sx={{ ...button, px: 0 }}>
          {t('bookshelf_ol_did_you_mean', [isolate(offer!)])}
        </Button>
      )}
    </Box>
  );
}

/** After the list: "Load more" (with the scroll sentinel), or the failure of the last page. */
function Footer({
  bannerRef,
  buttonRef,
  sentinelRef,
  hasMore,
  loadingMore,
  failure,
  onLoadMore,
  onRetry,
}: {
  bannerRef: RefObject<HTMLDivElement | null>;
  buttonRef: RefObject<HTMLButtonElement | null>;
  sentinelRef: RefObject<HTMLDivElement | null>;
  hasMore: boolean;
  loadingMore: boolean;
  failure: OlFailure | null;
  onLoadMore: () => void;
  onRetry: () => void;
}) {
  if (failure !== null) {
    return (
      <Box sx={{ mt: 2 }}>
        <InlineBanner ref={bannerRef} data-testid="ol-more-error" onRetry={onRetry}>
          {t(olFailureKey(failure))}
        </InlineBanner>
      </Box>
    );
  }
  if (!hasMore && !loadingMore) return null;
  return (
    <Box sx={{ mt: 2, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
      <Button
        ref={buttonRef}
        variant="outlined"
        // `aria-disabled`, not `disabled`: a disabled button drops keyboard focus mid-load.
        aria-disabled={loadingMore}
        onClick={onLoadMore}
        data-testid="ol-load-more"
        startIcon={loadingMore ? <CircularProgress size={16} /> : undefined}
        sx={{ minHeight: 40 }}
      >
        {loadingMore ? t('bookshelf_ol_loading_more') : t('bookshelf_ol_load_more')}
      </Button>
      <div ref={sentinelRef} aria-hidden="true" style={{ height: 1, width: 1 }} />
    </Box>
  );
}

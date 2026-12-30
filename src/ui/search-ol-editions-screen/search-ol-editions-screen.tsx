// Port of lib/ui/search_ol_editions_screen/search_ol_editions_screen.dart: the editions of one
// work, to pick the one the new book is made from; route `/add/work/:work/editions`.
//
// URL (plans/phase-3.md decision 4, contracts 6 and 7): the work is in the path, the search card's
// context in `?title=&author=&year=` and the list the book goes to in `?status=`. With missing
// context (direct entry, reload) the work and its authors are fetched, see
// `use-edition-context.ts`. Choosing an edition maps it (contract 5), puts the mapped fields in
// the `/book/new?…` address (decision 6) and navigates there; Back returns here, with the pages
// and the switch kept in the app-wide store.
//
// Deviations from Dart (documented in docs/port-map.md by P3-12):
//  - one request per page of 24 editions, in Open Library's order, instead of one per edition; the
//    list survives a reload (the work id is all it needs);
//  - "only with covers" filters on the client and keeps fetching until enough cards show or the
//    list ends; nothing matching in the whole list is an empty state, not a spinner;
//  - the cards are buttons, "Load more" is a visible button next to the scroll trigger, a failed
//    page keeps the cards and offers Retry, a failed first page shows an error with Retry, offline
//    shows a message instead of a spinner, an unknown work and an empty work have their own text.
import { Box, CircularProgress, FormControlLabel, Switch, Typography } from '@mui/material';
import { useEffect, useRef } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { t } from '../../core/i18n/en';
import { visibleEditions } from '../../logic/cubit/ol-editions-store';
import { defaultGenres } from '../../logic/open-library/default-genres';
import { bookFromEdition } from '../../logic/open-library/map-book';
import { toPrefillParams } from '../../logic/open-library/prefill-params';
import type { OLEditionResult } from '../../model/ol-edition-result';
import { workIdFromKey } from '../../resources/open-library-ids';
import { useAppStores, useOlEditions } from '../app-shell/app-stores';
import { bookNewPath, openLibrarySearchPath, parseListParam } from '../app-shell/routes';
import { ScreenAppBar } from '../app-shell/screen-app-bar';
import { InlineBanner } from '../common/inline-banner';
import { olFailureKey } from '../common/ol-failure-text';
import { useOnline } from '../common/use-online';
import { newBookDefaults } from '../search-ol-screen/new-book-defaults';
import { OlEditionsFooter, OlEditionsGrid } from './ol-editions-grid';
import { useEditionContext } from './use-edition-context';

/** What to focus once it exists (a card, the error, the button). */
type FocusWish = { kind: 'first' } | { kind: 'after-more' | 'after-retry'; from: number };

export function SearchOlEditionsScreen() {
  const stores = useAppStores();
  const store = stores.olEditions;
  const navigate = useNavigate();
  const { work: workParam } = useParams();
  const [params] = useSearchParams();
  const online = useOnline();
  const current = useOlEditions((s) => s.current);
  const onlyWithCovers = useOlEditions((s) => s.onlyWithCovers);

  const work = workIdFromKey(workParam);
  const statusParam = params.get('status');
  const backStatus = parseListParam(statusParam) ?? undefined;
  const { resolve } = useEditionContext(work, params, online);

  // Start the work's editions once per visit. Offline nothing starts (a message shows instead);
  // coming back online starts the one that was held back. A failed load is never started again
  // by an effect: it waits for Retry (decision 5).
  const startedFor = useRef<string | null>(null);
  useEffect(() => {
    if (work === null || !online) return;
    if (startedFor.current === work && store.getState().current?.work === work) return;
    startedFor.current = work;
    store.getState().open(work);
  }, [store, work, online]);
  useEffect(
    () => () => {
      startedFor.current = null;
      store.getState().cancel();
    },
    [store],
  );

  // ---- what to show
  const entry = work !== null && current?.work === work ? current : null;
  type View = 'loading' | 'offline' | 'error' | 'not-found' | 'results';
  let view: View;
  if (work === null) view = 'not-found';
  else if (entry === null || entry.status === 'loading') view = online ? 'loading' : 'offline';
  else if (entry.status === 'not-found') view = 'not-found';
  else if (entry.status === 'error') view = 'error';
  else view = 'results';

  const cards = view === 'results' ? visibleEditions(entry, onlyWithCovers) : [];
  const loadingMore = view === 'results' && entry?.loadingMore === true;
  const moreFailure = view === 'results' ? (entry?.error ?? null) : null;
  const hasMore = view === 'results' && entry?.nextOffset != null;
  // Nothing to show and a load running (the filter hides what arrived): a spinner, not an empty state.
  const filtering = view === 'results' && cards.length === 0 && loadingMore;
  const empty = view === 'results' && cards.length === 0 && !loadingMore && moreFailure === null;
  const emptyKey = !empty
    ? null
    : entry!.editions.length === 0
      ? 'bookshelf_editions_empty'
      : hasMore
        ? 'bookshelf_editions_no_covers_yet'
        : 'bookshelf_editions_no_covers';

  // Endless scroll: the sentinel after the cards asks for the next page when it comes near. Only
  // while online and with no failure outstanding (a failed page waits for Retry).
  const sentinel = useRef<HTMLDivElement>(null);
  const showButton = hasMore && !filtering;
  const autoLoad = showButton && moreFailure === null && !loadingMore && online;
  const loaded = entry?.editions.length ?? 0;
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
    // in view after a short page (or a filter that hid it all) asks again.
  }, [autoLoad, loaded, store]);

  // ---- focus: the first card on entry, the first new card after "Load more", the banner after
  // a failure. Wishes are kept until the target exists.
  const wish = useRef<FocusWish | null>({ kind: 'first' });
  const bannerRef = useRef<HTMLDivElement>(null);
  const emptyRef = useRef<HTMLDivElement>(null);
  const footerButton = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const want = wish.current;
    if (!want) return;
    const done = (el: HTMLElement | null | undefined): boolean => {
      if (!el) return false;
      wish.current = null;
      el.focus();
      return true;
    };
    const card = (index: number) =>
      listRef.current?.querySelector<HTMLElement>(`[data-edition-index="${index}"]`);
    if (want.kind === 'first') {
      if (view === 'results') {
        if (cards.length > 0) done(card(0));
        else if (moreFailure !== null) done(bannerRef.current);
        else if (empty) done(emptyRef.current);
      } else if (view === 'error' || view === 'offline') done(bannerRef.current);
      else if (view === 'not-found') done(emptyRef.current);
    } else if (!loadingMore) {
      // After "Load more": the button stays where it is while there is more; at the end of the
      // list focus goes to the first new card; after a failure to the error.
      if (moreFailure !== null) done(bannerRef.current);
      else if (hasMore) {
        // Retry removes the focused error button, so its replacement needs focus explicitly.
        if (want.kind === 'after-retry') done(footerButton.current);
        else wish.current = null;
      } else done(card(want.from) ?? card(cards.length - 1) ?? emptyRef.current ?? listRef.current);
    }
  });

  // A request that fails while nothing has focus (the button that asked is gone) puts focus on the
  // error, so a keyboard or screen reader user lands on it.
  const failed = moreFailure !== null || view === 'error';
  useEffect(() => {
    if (failed && document.activeElement === document.body) bannerRef.current?.focus();
  }, [failed]);

  const loadMore = () => {
    if (loadingMore) return;
    wish.current = { kind: 'after-more', from: cards.length };
    store.getState().loadMore();
  };
  const retryMore = () => {
    wish.current = { kind: 'after-retry', from: cards.length };
    store.getState().retry();
  };
  const retryFirst = () => {
    wish.current = { kind: 'first' };
    if (work === null) return;
    if (entry?.status === 'error') store.getState().retry();
    else {
      startedFor.current = work;
      store.getState().open(work);
    }
  };

  // ---- choosing: map the edition with the context and open the form with the prefill in the URL
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const choosing = useRef(false);
  const choose = (edition: OLEditionResult) => {
    if (choosing.current) return;
    choosing.current = true;
    void Promise.all([resolve(), defaultGenres(edition.subjects, edition.numberOfPages)])
      .then(([context, genres]) => {
        if (!alive.current) return;
        const prefill = bookFromEdition(edition, newBookDefaults(stores, statusParam), {
          author: context.author,
          fallbackTitle: context.title,
          fallbackYear: context.year,
          fallbackWork: work,
          genres,
        });
        void navigate(bookNewPath(toPrefillParams(prefill)));
      })
      .finally(() => {
        choosing.current = false;
      });
  };

  const size = entry?.size ?? null;
  const count =
    view !== 'results' || cards.length === 0
      ? ''
      : size !== null && !onlyWithCovers
        ? t('bookshelf_editions_count_of', [cards.length, size])
        : t('bookshelf_editions_count', [cards.length]);

  return (
    <>
      <ScreenAppBar
        title={t('choose_edition')}
        back="always"
        backFallback={openLibrarySearchPath({ status: backStatus })}
      />
      <Box
        data-testid="route-ol-editions"
        aria-busy={view === 'loading' || filtering || loadingMore}
        sx={{ maxWidth: 960, mx: 'auto', px: 1.5, pt: 1, pb: 4, boxSizing: 'border-box' }}
      >
        <FormControlLabel
          sx={{ mx: 0, minHeight: 48, maxWidth: '100%' }}
          control={
            <Switch
              checked={onlyWithCovers}
              onChange={(event) => store.getState().setOnlyWithCovers(event.target.checked)}
            />
          }
          label={t('only_editions_with_covers')}
        />
        <Typography
          role="status"
          aria-live="polite"
          variant="body2"
          color="text.secondary"
          data-testid="ol-editions-count"
          sx={{ pb: 1, minHeight: 20, textAlign: 'right' }}
        >
          {count}
        </Typography>

        {view === 'loading' || filtering ? (
          <Box
            role="status"
            sx={{ display: 'flex', justifyContent: 'center', py: 4 }}
            data-testid="ol-editions-loading"
          >
            <CircularProgress aria-label={t('bookshelf_editions_loading')} />
          </Box>
        ) : null}

        {view === 'offline' ? (
          <InlineBanner
            ref={bannerRef}
            severity="info"
            data-testid="ol-editions-offline"
            onRetry={retryFirst}
          >
            {t('bookshelf_ol_offline')}
          </InlineBanner>
        ) : null}

        {view === 'error' ? (
          <InlineBanner ref={bannerRef} data-testid="ol-editions-error" onRetry={retryFirst}>
            {t(olFailureKey(entry?.error ?? { reason: 'network', offline: false }))}
          </InlineBanner>
        ) : null}

        {view === 'not-found' ? (
          <Box
            ref={emptyRef}
            tabIndex={-1}
            data-testid="ol-editions-not-found"
            sx={{ textAlign: 'center', py: 4, outline: 'none' }}
          >
            <Typography sx={{ fontWeight: 'bold' }}>{t('bookshelf_editions_not_found')}</Typography>
          </Box>
        ) : null}

        {view === 'results' ? (
          <>
            {emptyKey !== null ? (
              <Box
                ref={emptyRef}
                tabIndex={-1}
                data-testid="ol-editions-empty"
                sx={{ textAlign: 'center', py: 4, outline: 'none' }}
              >
                <Typography sx={{ fontWeight: 'bold' }}>{t(emptyKey)}</Typography>
              </Box>
            ) : null}
            {cards.length > 0 ? (
              <OlEditionsGrid editions={cards} listRef={listRef} onChoose={choose} />
            ) : null}
            <OlEditionsFooter
              bannerRef={bannerRef}
              buttonRef={footerButton}
              sentinelRef={sentinel}
              showButton={showButton}
              loadingMore={loadingMore}
              failure={moreFailure}
              onLoadMore={loadMore}
              onRetry={retryMore}
            />
          </>
        ) : null}
      </Box>
    </>
  );
}

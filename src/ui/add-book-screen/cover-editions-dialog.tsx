// The cover picker "Covers from other editions" (plans/phase-3.md addendum, P3-15; not in Dart):
// a grid of the cover of every edition of the book's work, from the shared editions store with
// "only with covers" forced on while the picker is open (the user's own switch is put back when it
// closes). Choosing one hands its cover id to the form, which downloads it like the ISBN option.
// Full screen below 600 px, a large dialog above. It needs the network: offline, failed and empty
// states say so in place, with Retry where asking again can help.
import CloseIcon from '@mui/icons-material/Close';
import { Box, CircularProgress, Dialog, IconButton, Stack, Typography } from '@mui/material';
import { useEffect, useId, useRef, useState } from 'react';
import { t } from '../../core/i18n/en';
import { firstUsableCoverId } from '../../logic/open-library/map-book';
import {
  resolveCoverWork,
  type CoverWorkSource,
} from '../../logic/open-library/resolve-cover-work';
import type { OlFailure } from '../../logic/open-library/types';
import type { OLEditionResult } from '../../model/ol-edition-result';
import { visibleEditions } from '../../logic/cubit/ol-editions-store';
import { useAppStores, useOlEditions } from '../app-shell/app-stores';
import { useLayout } from '../app-shell/use-layout';
import { InlineBanner } from '../common/inline-banner';
import { olFailureKey } from '../common/ol-failure-text';
import { useOnline } from '../common/use-online';
import { OlEditionsFooter, OlEditionsGrid } from '../search-ol-editions-screen/ol-editions-grid';

export interface CoverEditionsDialogProps extends CoverWorkSource {
  onClose: () => void;
  /** The Open Library cover id of the chosen edition. */
  onChoose: (coverId: number) => void;
}

type Lookup =
  { kind: 'found'; work: string } | { kind: 'not-found' } | { kind: 'error'; failure: OlFailure };

/** What to focus once it exists (a card, the error, the button). */
type FocusWish = { kind: 'first' } | { kind: 'after-more' | 'after-retry'; from: number };

export function CoverEditionsDialog({ olid, isbn, onClose, onChoose }: CoverEditionsDialogProps) {
  const titleId = useId();
  const layout = useLayout();
  const online = useOnline();
  const store = useAppStores().olEditions;
  const current = useOlEditions((s) => s.current);

  // ---- which work: from the draft's ids, looked up when it takes a request
  const [attempt, setAttempt] = useState(0);
  const [outcome, setOutcome] = useState<{ attempt: number; lookup: Lookup } | null>(null);
  const lookup = outcome?.attempt === attempt ? outcome.lookup : null;
  const cached = lookup?.kind === 'found' ? lookup.work : null;
  useEffect(() => {
    if (!online || cached !== null) return;
    const controller = new AbortController();
    void resolveCoverWork({ olid, isbn }, { signal: controller.signal }).then((result) => {
      if (controller.signal.aborted) return;
      setOutcome({
        attempt,
        lookup:
          result.kind === 'found'
            ? result
            : result.kind === 'error'
              ? { kind: 'error', failure: result }
              : { kind: 'not-found' },
      });
    });
    return () => controller.abort();
  }, [attempt, online, cached, olid, isbn]);
  const work = cached;

  // ---- its editions: "only with covers" is forced on while the picker is open
  useEffect(() => {
    const before = store.getState().onlyWithCovers;
    return () => store.getState().setOnlyWithCovers(before);
  }, [store]);
  useEffect(() => {
    if (work === null || !online) return;
    store.getState().open(work);
    // After `open`: with another work's list still current, the switch would load that one.
    store.getState().setOnlyWithCovers(true);
    return () => store.getState().cancel();
  }, [store, work, online]);

  const entry = work !== null && current?.work === work ? current : null;
  type View = 'resolving' | 'offline' | 'error' | 'not-found' | 'loading' | 'results';
  let view: View;
  if (lookup?.kind === 'error') view = 'error';
  else if (lookup?.kind === 'not-found') view = 'not-found';
  else if (work === null) view = online ? 'resolving' : 'offline';
  else if (entry === null || entry.status === 'loading') view = online ? 'loading' : 'offline';
  else if (entry.status === 'not-found') view = 'not-found';
  else if (entry.status === 'error') view = 'error';
  else view = 'results';

  const cards = view === 'results' ? visibleEditions(entry, true) : [];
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
  const failure: OlFailure | null =
    lookup?.kind === 'error'
      ? lookup.failure
      : view === 'error'
        ? (entry?.error ?? { kind: 'error', reason: 'network', offline: false })
        : null;

  // Endless scroll: the sentinel after the cards asks for the next page when it comes near.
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
  }, [autoLoad, loaded, store]);

  // ---- focus: the first card once there is one, the first new card after "Load more", the
  // banner after a failure. Wishes are kept until the target exists.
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
      if (moreFailure !== null) done(bannerRef.current);
      else if (want.kind === 'after-more' && cards.length > want.from) done(card(want.from));
      else if (hasMore) {
        // Retry removes the focused error button, so its replacement needs focus explicitly.
        if (want.kind === 'after-retry') done(footerButton.current);
        else wish.current = null;
      } else done(card(want.from) ?? card(cards.length - 1) ?? emptyRef.current ?? listRef.current);
    }
  });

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
    if (work === null) setAttempt((n) => n + 1);
    else if (entry?.status === 'error') store.getState().retry();
    else store.getState().open(work);
  };

  const choose = (edition: OLEditionResult) => {
    const coverId = firstUsableCoverId(edition.covers);
    if (coverId !== null) onChoose(coverId);
  };

  return (
    <Dialog
      open
      fullScreen={layout === 'phone'}
      fullWidth
      maxWidth="md"
      onClose={onClose}
      aria-labelledby={titleId}
      data-testid="cover-editions"
      slotProps={{ paper: { sx: layout === 'phone' ? undefined : { height: '85dvh' } } }}
    >
      <Stack direction="row" sx={{ alignItems: 'center', px: { xs: 2, sm: 3 }, pt: 1.5, pb: 0.5 }}>
        <Typography id={titleId} variant="h6" component="h2" sx={{ flex: 1, minWidth: 0 }}>
          {t('bookshelf_cover_editions')}
        </Typography>
        <IconButton
          aria-label={t('bookshelf_close')}
          edge="end"
          onClick={onClose}
          data-testid="cover-editions-close"
        >
          <CloseIcon />
        </IconButton>
      </Stack>
      <Box
        aria-busy={view === 'resolving' || view === 'loading' || filtering || loadingMore}
        sx={{ flex: 1, overflowY: 'auto', overflowX: 'hidden', px: { xs: 1.5, sm: 3 }, pb: 3 }}
      >
        {view === 'resolving' || view === 'loading' || filtering ? (
          <Box
            role="status"
            sx={{ display: 'flex', justifyContent: 'center', py: 4 }}
            data-testid="cover-editions-loading"
          >
            <CircularProgress
              aria-label={t(
                view === 'resolving'
                  ? 'bookshelf_cover_editions_finding'
                  : 'bookshelf_editions_loading',
              )}
            />
          </Box>
        ) : null}

        {view === 'offline' ? (
          <InlineBanner
            ref={bannerRef}
            severity="info"
            data-testid="cover-editions-offline"
            onRetry={retryFirst}
          >
            {t('bookshelf_ol_offline')}
          </InlineBanner>
        ) : null}

        {view === 'error' && failure !== null ? (
          <InlineBanner ref={bannerRef} data-testid="cover-editions-error" onRetry={retryFirst}>
            {t(olFailureKey(failure))}
          </InlineBanner>
        ) : null}

        {view === 'not-found' ? (
          <Box
            ref={emptyRef}
            tabIndex={-1}
            data-testid="cover-editions-not-found"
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
                data-testid="cover-editions-empty"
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
    </Dialog>
  );
}

// All of one shelf (up to a hundred books) with the same filters as the page of the suggestions, and
// with more about each book. The charts are in their order, with their country to choose.
// No Dart counterpart.
import { Box, Button, Typography } from '@mui/material';
import { useCallback, useState, type KeyboardEvent } from 'react';
import { Link, useParams } from 'react-router';
import { td } from '../../core/i18n/discover';
import type { Basis, DiscoverFilters, DiscoverState, ShelfId } from '../../logic/discover/contract';
import { activeFilters } from '../../logic/discover/filter-params';
import { NotFoundScreen } from '../app-shell/route-placeholders';
import { paths } from '../app-shell/routes';
import { ScreenAppBar } from '../app-shell/screen-app-bar';
import { useShortcut } from '../app-shell/shortcuts-context';
import { useLayout } from '../app-shell/use-layout';
import { arrowStep } from '../common/rtl';
import { useLanguage } from '../language-context';
import { Announcer } from '../settings-screen/announcer';
import { useBookStops } from './card-focus';
import { cardsSx } from './cards-sx';
import { ChartsMissing } from './charts-missing';
import { CountrySelect } from './country-select';
import { BlankCards, NoCatalogue, NothingFound } from './discover-states';
import { ActiveFilters, FilterButton } from './filter-bar';
import { FilterSheet } from './filter-sheet';
import { useLibraryLookup } from './library-lookup';
import { pageSx, SIDE_PANEL_WIDTH } from './page-sx';
import { srOnly } from './sr-only';
import { LargeCard } from './suggestion-cards';
import {
  isChart,
  isShelfId,
  nothingText,
  placeText,
  shelfName,
  shelfSource,
} from './suggestion-text';
import { useDiscover, useDiscoverStore, useKeepDiscover } from './use-discover';
import { useDismiss } from './use-dismiss';
import { useFilters } from './use-filters';
import { useNews } from './use-news';
import { useNotHidden } from './use-not-hidden';
import { useShown, type AnswerKind } from './use-shown';
import { useSuggestionActions } from './use-suggestion-actions';
import type { FeedShelf } from './use-feed';
import { usePlace, useVisit, useVisitKey, type Visit } from './visits';

const MOST = 100;

export function ShelfScreen() {
  const { shelf } = useParams();
  const visit = useVisitKey();
  return isShelfId(shelf) ? <ShelfPage key={`${shelf} ${visit}`} id={shelf} /> : <NotFoundScreen />;
}

interface ShelfAnswer {
  shelf: FeedShelf;
  basis: Basis;
}

const SHELF: AnswerKind<ShelfAnswer> = {
  isEmpty: ({ shelf }) => shelf.books.length === 0,
  isProvisional: ({ basis }) => basis.strongest.length === 0,
  onTurn: (visit) => visit.startOver(),
};

function useShelf(visit: Visit, id: ShelfId, filters: DiscoverFilters, search: string) {
  const language = useLanguage((s) => s.active);
  const country = useDiscover((s) => s.country);
  const ask = useCallback(
    async (state: DiscoverState): Promise<ShelfAnswer> => {
      const { dates } = state;
      const [shelf, basis] = await Promise.all([state.shelf(id, filters, MOST), state.basis()]);
      const source = shelfSource(id, state.country, dates, language);
      return { shelf: { ...shelf, source }, basis };
    },
    [id, filters, language],
  );
  return useShown(visit, `${search}|${country}|${language}`, ask, SHELF);
}

/** Up and down by a line of the grid, sideways by a book. */
function stepInGrid(
  event: KeyboardEvent<HTMLElement>,
  cards: readonly HTMLElement[],
): number | null {
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return arrowStep(event) || null;
  const top = cards[0]!.offsetTop;
  const second = cards.findIndex((card) => card.offsetTop !== top);
  const columns = second < 0 ? cards.length : second;
  return event.key === 'ArrowDown' ? columns : -columns;
}

const gridSx = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 21rem), 1fr))',
  gap: '12px',
  listStyle: 'none',
  m: 0,
  px: 'var(--edge)',
  py: 1.5,
  // Below the app's bar, above its bottom bar.
  '& > li': { scrollMarginBlock: '5rem' },
} as const;

function ShelfPage({ id }: { id: ShelfId }) {
  useKeepDiscover();
  const visit = useVisit();
  const layout = useLayout();
  const { filters, search, change } = useFilters();
  const { shown, failed, retry } = useShelf(visit, id, filters, search);
  usePlace(visit, shown?.question ?? null);
  const catalogue = useDiscover((s) => s.catalogue);
  const charts = useDiscover((s) => s.charts);
  const store = useDiscoverStore();
  const hasBooks = useCallback(
    async (each: DiscoverFilters) => (await store.getState().shelf(id, each, 1)).books.length > 0,
    [store, id],
  );

  const [sheetOpen, setSheetOpen] = useState(false);
  useShortcut('f', () => setSheetOpen(true), { description: 'sort_filter' });
  const panelWidth = sheetOpen && layout === 'desktop' ? SIDE_PANEL_WIDTH : 0;

  const answer = shown?.answer ?? null;
  const isBlank = answer === null || answer.shelf.books.length === 0;
  const isWaiting = catalogue === 'loading' || (isChart(id) && charts === 'loading');
  const isLoading = !failed && (answer === null || (isBlank && isWaiting));
  const isMissing = isBlank && (failed || (!isLoading && catalogue === 'failed'));
  const isWithoutChart = isChart(id) && charts === 'failed';
  const foundNothing = isBlank && !isLoading && !isMissing && !isWithoutChart;

  const news = useNews(shown?.question ?? null);

  const isUnknown = answer !== null && answer.basis.strongest.length === 0;
  const isStart = id === 'foryou' && isUnknown;
  const source = isStart ? [td('bookshelf_discover_from_popular')] : (answer?.shelf.source ?? []);
  return (
    <Box sx={[pageSx, { paddingInlineEnd: `${panelWidth}px` }]}>
      <ScreenAppBar
        title={shelfName(id, isUnknown)}
        back="always"
        backFallback={`${paths.discover}${search}`}
        actions={
          <FilterButton count={activeFilters(filters).length} onClick={() => setSheetOpen(true)} />
        }
      />
      <Box className="content" sx={{ pb: 6 }}>
        <Typography
          sx={{ px: 'var(--edge)', minHeight: '1.25rem', fontSize: '0.8125rem' }}
          color="text.secondary"
          data-testid="shelf-source"
        >
          {source.join(' · ')}
        </Typography>
        {isChart(id) ? (
          <Box sx={{ px: 'var(--edge)', pt: 2, maxWidth: 420 }}>
            <CountrySelect />
          </Box>
        ) : null}
        <ActiveFilters filters={filters} onChange={change} />
        <Announcer message={foundNothing ? nothingText(filters) : news} />
        {isMissing ? <NoCatalogue onRetry={retry} /> : null}
        {isChart(id) ? <ChartsMissing onRetry={retry} /> : null}
        {isLoading ? (
          <>
            <Box role="status" sx={srOnly}>
              {td('bookshelf_discover_loading')}
            </Box>
            <Box component="ul" aria-hidden="true" sx={[gridSx, cardsSx]}>
              <BlankCards wide count={9} hasReason={!isChart(id)} />
            </Box>
          </>
        ) : null}
        {foundNothing ? (
          <>
            <NothingFound filters={filters} onChange={change} hasBooks={hasBooks} />
            <Box sx={{ textAlign: 'center' }}>
              <Button component={Link} to={`${paths.discover}${search}`}>
                {td('bookshelf_discover_back_to_discover')}
              </Button>
            </Box>
          </>
        ) : null}
        {answer === null || isBlank ? null : (
          <ShelfBooks
            visit={visit}
            shelf={answer.shelf}
            name={shelfName(id, isUnknown)}
            isStart={isStart}
          />
        )}
      </Box>
      <FilterSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        filters={filters}
        onChange={change}
        foundNothing={foundNothing}
      />
    </Box>
  );
}

function ShelfBooks({
  visit,
  shelf,
  name,
  isStart,
}: {
  visit: Visit;
  shelf: FeedShelf;
  name: string;
  /** The books that most people read: the line above says it for all of them. */
  isStart: boolean;
}) {
  const { id } = shelf;
  const books = useNotHidden(shelf.books, shelf.id);
  const lookup = useLibraryLookup();
  const language = useLanguage((s) => s.active);
  const actions = useSuggestionActions();
  const dismiss = useDismiss(actions);
  const { current, onFocus, onKeyDown } = useBookStops(visit, id, books, stepInGrid);
  return (
    <Box
      component={isChart(id) ? 'ol' : 'ul'}
      role="list"
      aria-label={name}
      data-testid="shelf-books"
      onFocus={onFocus}
      onKeyDown={onKeyDown}
      sx={[gridSx, cardsSx]}
    >
      {books.map((book) => {
        const place = isChart(id) && book.chart !== null ? placeText(book.chart) : null;
        return (
          <LargeCard
            key={book.key}
            book={book}
            shelf={id}
            copy={lookup.copyOf(book)}
            because={book.reason?.kind === 'because' ? lookup.byId(book.reason.id) : undefined}
            actions={actions}
            language={language}
            tabIndex={book.key === current ? 0 : -1}
            onDismiss={dismiss}
            hasReason={!isStart}
            place={place}
          />
        );
      })}
    </Box>
  );
}

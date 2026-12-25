// The page of the suggestions (plans/phase-10.md, P10-6): shelves of books for this reader, what is
// in the charts and what is popular, with filters. When it takes over new answers of the engine is
// written in use-shown.ts, what it remembers for Back in visits.ts. No Dart counterpart.
import { Box, Button, Link as MuiLink, Typography } from '@mui/material';
import { memo, useCallback, useId, useState } from 'react';
import { Link } from 'react-router';
import { td } from '../../core/i18n/discover';
import { t } from '../../core/i18n/en';
import type { DiscoverFilters } from '../../logic/discover/contract';
import { activeFilters } from '../../logic/discover/filter-params';
import { useLibrary } from '../app-shell/app-stores';
import { paths } from '../app-shell/routes';
import { ScreenAppBar } from '../app-shell/screen-app-bar';
import { SettingsOverflowMenu } from '../app-shell/settings-overflow-menu';
import { useShortcut } from '../app-shell/shortcuts-context';
import { useLayout } from '../app-shell/use-layout';
import { useLanguage } from '../language-context';
import { Announcer } from '../settings-screen/announcer';
import { BookRow } from './book-row';
import { ChartsMissing } from './charts-missing';
import { BlankFeed, NoCatalogue, NothingFound, StartCard } from './discover-states';
import { ActiveFilters, FilterButton } from './filter-bar';
import { FilterSheet } from './filter-sheet';
import { useLibraryLookup } from './library-lookup';
import { pageSx, SIDE_PANEL_WIDTH } from './page-sx';
import { LargeCard, SmallCard } from './suggestion-cards';
import { shelfName } from './suggestion-text';
import { useDiscover, useDiscoverStore, useKeepDiscover } from './use-discover';
import { useDismiss, type Dismiss } from './use-dismiss';
import { useFeed, type FeedShelf } from './use-feed';
import { useFilters } from './use-filters';
import { useNotHidden } from './use-not-hidden';
import { useSuggestionActions, type SuggestionActions } from './use-suggestion-actions';
import { usePlace, useVisit, useVisitKey, type Visit } from './visits';

export function DiscoverScreen() {
  // Opening the page again makes another one of it, Back and a filter do not.
  return <DiscoverPage key={useVisitKey()} />;
}

function DiscoverPage() {
  useKeepDiscover();
  const visit = useVisit();
  const layout = useLayout();
  const { filters, search, change } = useFilters();
  const { shown, failed, retry } = useFeed(visit, filters, search);
  usePlace(visit, shown?.question ?? null);
  const catalogue = useDiscover((s) => s.catalogue);
  const actions = useSuggestionActions();
  const hasNoBooks = useLibrary((s) => s.status === 'ready' && s.books.length === 0);

  const [sheetOpen, setSheetOpen] = useState(false);
  useShortcut('f', () => setSheetOpen(true), { description: 'sort_filter' });
  const panelWidth = sheetOpen && layout === 'desktop' ? SIDE_PANEL_WIDTH : 0;

  const answer = shown?.answer ?? null;
  const shelves = answer?.shelves ?? [];
  const isBlank = shelves.length === 0;
  const isLoading = !failed && (answer === null || (isBlank && catalogue === 'loading'));
  const isMissing = failed || (!isLoading && catalogue === 'failed');
  const foundNothing = !isLoading && !isMissing && isBlank;
  const isPersonal = answer !== null && answer.basis.strongest.length > 0;

  const store = useDiscoverStore();
  const hasBooks = useCallback(
    async (each: DiscoverFilters) => (await store.getState().feed(each, 1)).shelves.length > 0,
    [store],
  );
  const dismiss = useDismiss(actions);

  // Not on opening the page: only what the reader has changed.
  const [asked, setAsked] = useState<string | null>(null);
  if (asked === null && shown !== null) setAsked(shown.question);
  const hasChanged = asked !== null && shown !== null && shown.question !== asked;

  return (
    <Box sx={[pageSx, { paddingInlineEnd: `${panelWidth}px` }]}>
      <ScreenAppBar
        title={t('bookshelf_discover')}
        actions={
          <>
            <FilterButton
              count={activeFilters(filters).length}
              onClick={() => setSheetOpen(true)}
            />
            <SettingsOverflowMenu />
          </>
        }
      />
      <Box className="content" sx={{ pb: 6 }}>
        <ActiveFilters filters={filters} onChange={change} />
        <Announcer
          key={shown?.question}
          message={hasChanged && !foundNothing ? td('bookshelf_discover_updated') : ''}
        />
        {isMissing ? <NoCatalogue onRetry={retry} /> : null}
        {!isLoading && !isMissing && !isPersonal ? <StartCard isEmpty={hasNoBooks} /> : null}
        {isLoading ? <BlankFeed /> : null}
        {foundNothing ? (
          <NothingFound filters={filters} onChange={change} hasBooks={hasBooks} />
        ) : null}
        {shelves.map((shelf) => (
          <ShelfSection
            key={shelf.id}
            shelf={shelf}
            visit={visit}
            turn={shown!.question}
            search={search}
            isPersonal={isPersonal}
            actions={actions}
            onDismiss={dismiss}
          />
        ))}
        <ChartsMissing onOther={() => setSheetOpen(true)} onRetry={retry} />
        {isLoading ? null : <Footer />}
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

const ShelfSection = memo(function ShelfSection({
  shelf,
  visit,
  turn,
  search,
  isPersonal,
  actions,
  onDismiss,
}: {
  shelf: FeedShelf;
  visit: Visit;
  turn: string;
  search: string;
  isPersonal: boolean;
  actions: SuggestionActions;
  onDismiss: Dismiss;
}) {
  const headingId = useId();
  const lookup = useLibraryLookup();
  const language = useLanguage((s) => s.active);
  const books = useNotHidden(shelf.books);
  if (books.length === 0) return null;

  // Nobody's taste is known: these are the books that most people read, and that is what it says.
  const isStart = shelf.id === 'foryou' && !isPersonal;
  const name = isStart ? td('bookshelf_discover_shelf_start') : shelfName(shelf.id);
  const source = isStart ? [td('bookshelf_discover_from_popular')] : shelf.source;
  return (
    <Box
      component="section"
      aria-labelledby={headingId}
      data-testid={`shelf-${shelf.id}`}
      sx={{ pt: 3 }}
    >
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1fr) auto',
          alignItems: 'center',
          columnGap: 1,
          px: 'var(--edge)',
          mb: 0.5,
        }}
      >
        <Typography
          id={headingId}
          component="h2"
          sx={{ fontSize: '1.25rem', fontWeight: 700, lineHeight: 1.3, overflowWrap: 'anywhere' }}
        >
          {name}
        </Typography>
        {shelf.total > shelf.books.length ? (
          <Button
            component={Link}
            to={`${paths.discoverShelf(shelf.id)}${search}`}
            aria-label={td('bookshelf_discover_show_all_of', [name])}
            sx={{ mr: '-8px', my: '-4px' }}
          >
            {td('bookshelf_discover_show_all')}
          </Button>
        ) : null}
        <Typography
          sx={{ gridColumn: '1 / -1', fontSize: '0.8125rem', overflowWrap: 'anywhere' }}
          color="text.secondary"
        >
          {source.join(' · ')}
        </Typography>
      </Box>
      <BookRow visit={visit} name={shelf.id} turn={turn} labelledBy={headingId} books={books}>
        {(book, tabIndex) => {
          const common = {
            book,
            shelf: shelf.id,
            copy: lookup.copyOf(book),
            actions,
            language,
            tabIndex,
          };
          return shelf.id === 'foryou' ? (
            <LargeCard
              key={book.key}
              {...common}
              because={book.reason?.kind === 'because' ? lookup.byId(book.reason.id) : undefined}
              onDismiss={onDismiss}
            />
          ) : (
            <SmallCard key={book.key} {...common} />
          );
        }}
      </BookRow>
    </Box>
  );
});

function Footer() {
  const links = [
    [paths.discoverAbout, td('bookshelf_discover_how')],
    [paths.discoverHidden, td('bookshelf_discover_hidden_title')],
  ] as const;
  return (
    <Box component="footer" sx={{ px: 'var(--edge)', pt: 5, textAlign: 'center' }}>
      <Typography sx={{ fontSize: '0.8125rem' }} color="text.secondary">
        {td('bookshelf_discover_footer')}
      </Typography>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', columnGap: 3 }}>
        {links.map(([to, label]) => (
          <MuiLink
            key={to}
            component={Link}
            to={to}
            sx={{ fontSize: '0.875rem', py: 1, display: 'inline-block' }}
          >
            {label}
          </MuiLink>
        ))}
      </Box>
    </Box>
  );
}

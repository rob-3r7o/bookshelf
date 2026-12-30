// Port of the body of lib/ui/home_screen/home_screen.dart and lib/ui/books_screen/books_screen.dart
// (list tabs, which replace lib/ui/books_screen/widgets/book_tag_chip.dart; the active list with sort and filters applied, selection mode). Bulk-edit actions,
// the sort/filter panel and the display screen come with their own tasks.
import { Box, Button, Tab, Tabs, Typography } from '@mui/material';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router';
import { BookStatus } from '../../core/constants/enums/book-status';
import { t, type StringKey } from '../../core/i18n/en';
import { activeFilterCount } from '../../logic/sort/active-filters';
import { applySortAndFilter } from '../../logic/sort/apply-sort-and-filter';
import { isSelecting } from '../../logic/cubit/selected-books-cubit';
import {
  useAppStores,
  useBookListsOrder,
  useBooksTabIndex,
  useLibrary,
  useSelectedBooks,
  useSort,
} from '../app-shell/app-stores';
import { LIST_PARAM, listSlug, resolveActiveList } from '../app-shell/routes';
import { DialogLoadError, loadScreen } from '../app-shell/screen-load-error';
import { useShortcut } from '../app-shell/shortcuts-context';
import { useLayout, useLowWindow } from '../app-shell/use-layout';
import { useUnfinishedBook } from '../app-shell/use-unfinished-book';
import { BookCollection } from '../books-screen/book-collection';
import { BackupReminderBanner } from './backup-reminder-banner';
import { useBackupReminderBanner } from './use-backup-reminder-banner';
import { FilteredEmpty, ThisListIsEmpty } from '../books-screen/this-list-is-empty';
import { focusList } from './focus-list';
import { HomeAppBar } from './home-app-bar';
import { HomeAddMenu } from './home-add-menu';
import { BulkSpeedDial, BulkToolbarButtons } from './multi-select-fab/bulk-actions';
import { useBulkEdit } from './multi-select-fab/use-bulk-edit';
import { SelectionAppBar } from './selection-app-bar';
import { useGenreSections } from './use-genre-sections';
import { useSelectionHistory } from './use-selection-history';
import { useSwipe } from './use-swipe';

/** Also fetched as soon as the app is on screen (app-routes.tsx). */
const SortFilterSheet = lazy(async () => ({
  default: (
    await loadScreen(() => import('./sort-bottom-sheet/sort-bottom-sheet'), DialogLoadError)
  ).SortFilterSheet,
}));

const SIDE_PANEL_WIDTH = 380;

const LIST_LABELS: Record<BookStatus, StringKey> = {
  [BookStatus.read]: 'books_finished',
  [BookStatus.inProgress]: 'books_in_progress',
  [BookStatus.forLater]: 'books_for_later',
  [BookStatus.unfinished]: 'books_unfinished',
};

export function HomeScreen() {
  const layout = useLayout();
  /** The actions for selected books: in a menu above the bottom bar, else in the top bar. */
  const actionsInMenu = !useLowWindow() && layout === 'phone';
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const order = useBookListsOrder((s) => s.order);
  const tabIndex = useBooksTabIndex((s) => s.index);
  const { tabIndex: tabStore, selected: selectedStore, sort, backupReminder } = useAppStores();
  const lists = useLibrary((s) => s.lists);
  const total = useLibrary((s) => s.books.length);
  const status = useLibrary((s) => s.status);
  const selectedIds = useSelectedBooks((s) => s.ids);

  const active = resolveActiveList(params.get(LIST_PARAM), order, tabIndex);
  const sortState = useSort(active, (s) => s.state);
  const listBooks = lists[active];
  // Memoized per list and sort state: unrelated store changes never re-sort (inventory 7.4).
  const books = useMemo(
    () => applySortAndFilter(listBooks, sortState, active),
    [listBooks, sortState, active],
  );

  const { sections, closed, visible, onToggleSection } = useGenreSections(active, books, sortState);

  // A `?list=` on load wins over the stored tab: bring the stored tab in line with it.
  useEffect(() => {
    const index = order.indexOf(active);
    if (index >= 0 && index !== tabStore.getState().index) tabStore.getState().setTabIndex(index);
  }, [active, order, tabStore]);

  const selectList = (next: BookStatus) => {
    tabStore.getState().setTabIndex(Math.max(0, order.indexOf(next)));
    // Tab changes replace the query, so Back does not step through tabs. While selecting, the
    // history hook also moves the entry below its marker to the new list.
    const search = `?${LIST_PARAM}=${listSlug(next)}`;
    if (selecting) selectionHistory.changeSearch(search);
    else
      setParams(
        { [LIST_PARAM]: listSlug(next) },
        { replace: true, state: location.state as unknown },
      );
  };

  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetNeeded, setSheetNeeded] = useState(false);
  const openSheet = () => {
    setSheetNeeded(true);
    setSheetOpen(true);
  };
  const filterCount = activeFilterCount(sortState, active);
  useShortcut('f', openSheet, { description: 'sort_filter' });
  // The side panel (>= 1200 px) does not cover the list: the page makes room for it.
  const panelWidth = sheetOpen && layout === 'desktop' ? SIDE_PANEL_WIDTH : 0;

  const activeTabId = `list-tab-${listSlug(active)}`;

  // The list waits for the backup reminder's answer, so that its banner never pushes it down.
  const banner = useBackupReminderBanner(status === 'ready', total);
  // A banner goes away with its button: the focus goes to the list's tab.
  const focusTab = () => document.getElementById(activeTabId)?.focus();
  const unfinishedBook = useUnfinishedBook({ drawn: banner.listReady, onDiscarded: focusTab });
  // One at a time: the unfinished book is more urgent.
  const showsReminder = banner.show && !unfinishedBook;
  const laterBackup = () => {
    focusTab();
    backupReminder.getState().snooze();
  };

  const selecting = useSelectedBooks(isSelecting);
  const anySelected = selectedIds.size > 0;
  const hidden = useMemo(() => {
    // Those in closed sections are not on the screen either.
    const shown = new Set(visible.map((b) => b.id!));
    let n = 0;
    for (const id of selectedIds) if (!shown.has(id)) n++;
    return n;
  }, [visible, selectedIds]);
  const clearSelection = () => selectedStore.getState().clear();
  const { openAction, dialogs } = useBulkEdit({
    selecting: anySelected,
    hidden,
    onClosed: () => {
      if (!selecting) focusList(activeTabId);
    },
  });
  const wasSelecting = useRef(selecting);
  useEffect(() => {
    // Not while a dialog has the focus: then the list gets it when that one is gone.
    const lost = document.activeElement === document.body;
    // At the start it was on the menu, which is gone.
    if (wasSelecting.current !== selecting && lost) focusList(activeTabId);
    wasSelecting.current = selecting;
  }, [selecting, activeTabId]);
  useShortcut('Escape', clearSelection, { enabled: selecting });
  const selectionHistory = useSelectionHistory(selecting, clearSelection);

  const panel = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const nextTo = (step: 1 | -1) => order[order.indexOf(active) + step];
  useSwipe({
    area: panel,
    content: list,
    place: active,
    can: (step) => nextTo(step) !== undefined,
    onSwipe: (step) => selectList(nextTo(step)!),
  });

  const clearFilters = () => sort[active].getState().clearFilters();

  return (
    <Box sx={{ paddingInlineEnd: `${panelWidth}px`, transition: 'padding-inline-end 150ms' }}>
      {selecting ? (
        <SelectionAppBar
          count={selectedIds.size}
          hidden={hidden}
          onClear={clearSelection}
          actions={
            actionsInMenu || !anySelected ? undefined : <BulkToolbarButtons onAction={openAction} />
          }
        />
      ) : (
        <HomeAppBar
          onOpenSortFilter={openSheet}
          onSelect={total > 0 ? () => selectedStore.getState().start() : undefined}
          filtersActive={filterCount > 0}
        />
      )}
      <Box sx={{ borderBottom: 1, borderColor: 'divider' }}>
        <Tabs
          value={active}
          onChange={(_, value: BookStatus) => selectList(value)}
          variant="scrollable"
          scrollButtons="auto"
          allowScrollButtonsMobile
        >
          {order.map((s) => (
            <Tab key={s} value={s} label={t(LIST_LABELS[s])} id={`list-tab-${listSlug(s)}`} />
          ))}
        </Tabs>
      </Box>
      {unfinishedBook}
      {showsReminder ? <BackupReminderBanner onLater={laterBackup} /> : null}
      {filterCount > 0 ? (
        <Box
          data-testid="filters-active"
          role="status"
          sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 2, pt: 1 }}
        >
          <Typography sx={{ fontSize: '0.8125rem' }} color="text.secondary">
            {t('bookshelf_filters_active')}
          </Typography>
          <Button size="small" onClick={clearFilters}>
            {t('bookshelf_clear_filters')}
          </Button>
        </Box>
      ) : null}
      {/* Total for assistive technology (and the e2e specs): the visible counts are per list. */}
      {banner.listReady ? (
        <Box
          data-testid="book-count"
          sx={{
            position: 'absolute',
            width: '1px',
            height: '1px',
            overflow: 'hidden',
            clip: 'rect(0 0 0 0)',
            whiteSpace: 'nowrap',
          }}
        >
          {t('bookshelf_book_count', [total])}
        </Box>
      ) : null}
      <Box
        ref={panel}
        role="tabpanel"
        aria-labelledby={`list-tab-${listSlug(active)}`}
        // Also a short or empty list can be swiped, and one on its way does not widen the page.
        sx={{ pt: 1.5, pb: 12, minHeight: '50vh', boxSizing: 'border-box', overflowX: 'clip' }}
      >
        <Box ref={list}>
          {banner.listReady ? (
            <BookCollection
              key={active}
              books={books}
              totalCount={listBooks.length}
              selectable
              sections={sections}
              closed={closed}
              onToggleSection={onToggleSection}
              focusKey={`home:${active}`}
              above={`${unfinishedBook !== null} ${showsReminder} ${filterCount > 0}`}
              empty={
                listBooks.length === 0 ? (
                  <ThisListIsEmpty />
                ) : (
                  <FilteredEmpty onClear={clearFilters} />
                )
              }
            />
          ) : null}
        </Box>
      </Box>
      {selecting && actionsInMenu ? (
        anySelected ? (
          <BulkSpeedDial onAction={openAction} />
        ) : null
      ) : (
        <HomeAddMenu status={active} panelWidth={panelWidth} />
      )}
      {dialogs}
      {sheetNeeded ? (
        <Suspense fallback={null}>
          <SortFilterSheet open={sheetOpen} onClose={() => setSheetOpen(false)} listKind={active} />
        </Suspense>
      ) : null}
    </Box>
  );
}

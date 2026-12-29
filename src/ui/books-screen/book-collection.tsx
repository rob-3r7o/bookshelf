// Port of lib/ui/books_screen/widgets/books_list.dart and lib/ui/books_screen/widgets/books_grid.dart
// as one component for every collection of books: list, compact list, grid and detailed grid per the display settings,
// virtualized on the page scroll, with optional multi-selection (plans/phase-2.md contracts 9, 10).
//
// Keyboard: the cards form one roving tab stop (arrow keys move, Home/End jump, Enter opens,
// Space toggles selection, Ctrl/Cmd+A selects all). Focus is tracked by book id, so it survives
// rows being unmounted by the virtualizer. Pointer: Ctrl/Cmd+click toggles, Shift+click selects a
// range in view order, and while anything is selected a plain click toggles (like Dart's tap).
import { Box } from '@mui/material';
import { defaultRangeExtractor, useWindowVirtualizer } from '@tanstack/react-virtual';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { flushSync } from 'react-dom';
import { NavigationType, useNavigationType } from 'react-router';
import { useShallow } from 'zustand/react/shallow';
import { BookStatus } from '../../core/constants/enums/book-status';
import { DisplayType } from '../../core/constants/enums/display-type';
import { t } from '../../core/i18n/en';
import { isSelecting } from '../../logic/cubit/selected-books-cubit';
import type { Book } from '../../model/book';
import {
  useAppStores,
  useDisplay,
  useRatingType,
  useSelectedBooks,
  useSort,
} from '../app-shell/app-stores';
import { useShortcut } from '../app-shell/shortcuts-context';
import { useLayout } from '../app-shell/use-layout';
import { arrowStep } from '../common/rtl';
import { BookCard } from './book-card';
import { GRID_GAP, gridColumns, gridRowHeight } from './grid-layout';
import { NumberOfBooks } from './number-of-books';

export interface BookCollectionProps {
  books: readonly Book[];
  /** Size of the unfiltered list: shown as "N (M)" when different. Omit to hide the count. */
  totalCount?: number;
  /** Home lists are selectable; search, trash and similar books are not. */
  selectable?: boolean;
  /** Shown instead of the cards when `books` is empty. */
  empty?: ReactNode;
  /** Remembers the focused card across navigation (Back returns to it). */
  focusKey?: string;
  /** Similar-books screen: this tag's chip is shown as the current one. */
  selectedTag?: string;
  /** Show this display type instead of the user's choice (search always shows list cards). */
  displayType?: DisplayType;
  /** Changes when something above the list comes or goes, so that its place is measured again. */
  above?: string;
}

const LIST_ESTIMATE = 150;
const COMPACT_ESTIMATE = 110;
const ROW_GAP = 8;
const FALLBACK_WIDTH = 1024;
// Sticky app bar (64) and tab strip (48) must not cover a card scrolled into view by focus.
const SCROLL_MARGIN_TOP = 120;
const lastFocused = new Map<string, number>();

function useElementWidth(ref: React.RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const update = () => setWidth(Math.round(el.getBoundingClientRect().width));
    update();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return width > 0 ? width : FALLBACK_WIDTH;
}

export function BookCollection({
  books,
  totalCount,
  selectable = false,
  empty,
  focusKey,
  selectedTag,
  displayType,
  above,
}: BookCollectionProps) {
  const { selected: selectedStore } = useAppStores();
  const layout = useLayout();
  const navigationType = useNavigationType();
  const display = useDisplay(
    useShallow((s) => ({
      type: s.type,
      bookFormatOnList: s.bookFormatOnList,
      showNumberOfBooks: s.showNumberOfBooks,
      sortAttributesOnList: s.sortAttributesOnList,
      showTitleOverCover: s.showTitleOverCover,
      tagsOnList: s.tagsOnList,
      gridSize: s.gridSize,
    })),
  );
  const ratingType = useRatingType((s) => s.ratingType);
  const type = displayType ?? display.type;
  const sortTypes = {
    [BookStatus.read]: useSort(BookStatus.read, (s) => s.state.sortType),
    [BookStatus.inProgress]: useSort(BookStatus.inProgress, (s) => s.state.sortType),
    [BookStatus.forLater]: useSort(BookStatus.forLater, (s) => s.state.sortType),
    [BookStatus.unfinished]: useSort(BookStatus.unfinished, (s) => s.state.sortType),
  };
  const allSelected = useSelectedBooks((s) => s.ids);
  const selectedIds = selectable ? allSelected : EMPTY_SET;
  const selecting = useSelectedBooks(isSelecting);
  const selectionActive = selectable && selecting;

  const containerRef = useRef<HTMLDivElement>(null);
  const width = useElementWidth(containerRef);
  const isGrid = type === DisplayType.grid || type === DisplayType.detailedGrid;
  const columns = isGrid ? gridColumns(width, layout, display.gridSize) : 1;
  const rowCount = Math.ceil(books.length / columns);

  const ids = useMemo(() => books.map((b) => b.id!), [books]);
  const indexOfId = useMemo(() => new Map(ids.map((id, i) => [id, i])), [ids]);

  // The list's distance from the top of the page, for the page-scroll virtualizer.
  const [scrollMargin, setScrollMargin] = useState(0);
  useLayoutEffect(() => {
    const top = Math.round(
      (containerRef.current?.getBoundingClientRect().top ?? 0) + window.scrollY,
    );
    setScrollMargin((m) => (m === top ? m : top));
  }, [width, books.length, type, above]);

  const rowHeight = isGrid ? gridRowHeight(width, columns, display) : 0;
  // The row of the focused card, kept up to date after each render (see `focusedId` below). The
  // virtualizer always renders that row, so scrolling it out of view does not unmount the focused
  // card and drop keyboard focus to the document.
  const focusedRow = useRef<number | null>(null);
  const virtualizer = useWindowVirtualizer({
    count: rowCount,
    scrollMargin,
    overscan: 4,
    rangeExtractor: (range) => {
      const rows = defaultRangeExtractor(range);
      const keep = focusedRow.current;
      if (keep === null || keep >= rowCount || rows.includes(keep)) return rows;
      return [...rows, keep].sort((a, b) => a - b);
    },
    estimateSize: () =>
      isGrid ? rowHeight : type === DisplayType.compactList ? COMPACT_ESTIMATE : LIST_ESTIMATE,
    getItemKey: (row) => books[row * columns]?.id ?? `row-${row}`,
    // jsdom and hidden tabs measure 0: keep the estimate then.
    measureElement: isGrid
      ? undefined
      : (el) => Math.round(el.getBoundingClientRect().height) || LIST_ESTIMATE,
  });
  // Row sizes follow the width and the display settings.
  useEffect(() => {
    if (isGrid) virtualizer.measure();
  }, [virtualizer, isGrid, rowHeight]);

  const items = virtualizer.getVirtualItems();
  const renderedIds = new Set<number>();
  for (const item of items)
    for (let i = item.index * columns; i < Math.min((item.index + 1) * columns, books.length); i++)
      renderedIds.add(ids[i]!);

  // ---- focus, tracked by book id --------------------------------------------------------
  // Coming back with the browser's Back button: land on the card that was focused.
  const [focusedId, setFocusedId] = useState<number | null>(() => {
    const id = focusKey === undefined ? undefined : lastFocused.get(focusKey);
    return navigationType === NavigationType.Pop && id !== undefined && indexOfId.has(id)
      ? id
      : null;
  });
  const pendingFocus = useRef<number | null>(focusedId);
  useEffect(() => {
    const index = focusedId === null ? undefined : indexOfId.get(focusedId);
    focusedRow.current = index === undefined ? null : Math.floor(index / columns);
  }, [focusedId, indexOfId, columns]);
  // The book that had the focus has left the list, for example deleted: the next one gets it.
  const focusedIndex = useRef<number | null>(null);
  useEffect(() => {
    const index = focusedId === null ? undefined : indexOfId.get(focusedId);
    if (index === undefined && focusedIndex.current !== null) {
      const next = ids[Math.min(focusedIndex.current, ids.length - 1)];
      if (document.activeElement === document.body)
        containerRef.current
          ?.querySelector<HTMLElement>(`[data-book-link="${next}"]`)
          ?.focus({ preventScroll: true });
    }
    focusedIndex.current = index ?? null;
  }, [focusedId, indexOfId, ids]);
  const tabStopId =
    focusedId !== null && renderedIds.has(focusedId)
      ? focusedId
      : items.length > 0
        ? (ids[items[0]!.index * columns] ?? null)
        : null;

  useEffect(() => {
    const id = pendingFocus.current;
    if (id !== null && indexOfId.has(id))
      virtualizer.scrollToIndex(Math.floor(indexOfId.get(id)! / columns), { align: 'center' });
    // Only the initial restore: later moves scroll through `moveFocus`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const id = pendingFocus.current;
    if (id === null) return;
    const link = containerRef.current?.querySelector<HTMLElement>(`[data-book-link="${id}"]`);
    if (link) {
      pendingFocus.current = null;
      link.focus({ preventScroll: true });
      link.scrollIntoView({ block: 'nearest' }); // also when it had the focus already
    }
  });

  const moveFocus = useCallback(
    (index: number) => {
      const target = Math.max(0, Math.min(books.length - 1, index));
      const id = ids[target];
      if (id === undefined) return;
      const row = Math.floor(target / columns);
      const linkOf = () =>
        containerRef.current?.querySelector<HTMLElement>(`[data-book-link="${id}"]`);
      const link = linkOf();
      if (!link) {
        // Draw its row now (see `rangeExtractor`), so that the next key press, for example Enter
        // right after End, already acts on this card.
        focusedRow.current = row;
        flushSync(() => setFocusedId(id));
        linkOf()?.focus({ preventScroll: true });
        // And again when the list has moved: a mouse wheel still turning can carry it further.
        pendingFocus.current = id;
        virtualizer.scrollToIndex(row, { align: 'auto' });
        return;
      }
      setFocusedId(id);
      // Already rendered: focus now, so the key press has its effect before the next one.
      link.focus();
    },
    [books.length, ids, virtualizer, columns],
  );

  // ---- selection ---------------------------------------------------------------------------
  const anchor = useRef<number | null>(null);
  const toggle = useCallback(
    (id: number, range: boolean) => {
      const store = selectedStore.getState();
      if (range && anchor.current !== null && anchor.current !== id) {
        store.selectRange(ids, anchor.current, id);
      } else {
        store.toggle(id);
      }
      anchor.current = id;
    },
    [selectedStore, ids],
  );

  useShortcut('Mod+a', () => selectedStore.getState().selectAll(ids), {
    enabled: selectable && ids.length > 0,
  });

  const onLinkClick = useCallback(
    (event: MouseEvent<HTMLAnchorElement>, book: Book) => {
      if (!selectable || event.button !== 0) return;
      if (
        !isSelecting(selectedStore.getState()) &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.shiftKey
      )
        return; // open
      event.preventDefault();
      toggle(book.id!, event.shiftKey);
    },
    [selectable, selectedStore, toggle],
  );

  const onLinkKeyDown = useCallback(
    (event: KeyboardEvent<HTMLAnchorElement>, book: Book) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      const index = indexOfId.get(book.id!) ?? 0;
      let target: number | null = null;
      switch (event.key) {
        case 'ArrowDown':
          target = index + columns;
          break;
        case 'ArrowUp':
          target = index - columns;
          break;
        case 'ArrowRight':
        case 'ArrowLeft':
          if (isGrid) target = index + arrowStep(event);
          break;
        case 'Home':
          target = 0;
          break;
        case 'End':
          target = books.length - 1;
          break;
        case 'PageDown':
          target = index + 5 * columns;
          break;
        case 'PageUp':
          target = index - 5 * columns;
          break;
        case ' ':
          if (selectable) {
            event.preventDefault();
            toggle(book.id!, event.shiftKey);
          }
          return;
        default:
          return;
      }
      if (target === null) return;
      event.preventDefault();
      moveFocus(target);
    },
    [indexOfId, columns, isGrid, books.length, selectable, toggle, moveFocus],
  );

  const onFocusCard = useCallback(
    (id: number) => {
      setFocusedId(id);
      if (focusKey !== undefined) lastFocused.set(focusKey, id);
    },
    [focusKey],
  );
  const onToggle = useCallback((book: Book, range: boolean) => toggle(book.id!, range), [toggle]);

  const handlers = { onLinkClick, onLinkKeyDown, onToggle, onFocusCard };

  return (
    <Box ref={containerRef} data-testid="book-collection" data-selecting={selectionActive}>
      {totalCount !== undefined ? (
        <NumberOfBooks filtered={books.length} total={totalCount} />
      ) : null}
      {books.length === 0 ? (
        empty
      ) : (
        <Box
          role="list"
          aria-label={t('bookshelf_aria_book_list')}
          sx={{
            position: 'relative',
            height: virtualizer.getTotalSize(),
            width: '100%',
            maxWidth: isGrid ? undefined : 960,
            mx: isGrid ? 0 : 'auto',
            px: 1,
            boxSizing: 'border-box',
          }}
        >
          {items.map((row) => (
            <Box
              key={row.key}
              role="presentation"
              data-index={row.index}
              ref={isGrid ? undefined : virtualizer.measureElement}
              sx={{
                position: 'absolute',
                top: 0,
                left: 8,
                right: 8,
                transform: `translateY(${row.start - virtualizer.options.scrollMargin}px)`,
                display: isGrid ? 'grid' : 'block',
                gridTemplateColumns: isGrid ? `repeat(${columns}, minmax(0, 1fr))` : undefined,
                gap: isGrid ? `${GRID_GAP}px` : undefined,
                height: isGrid ? rowHeight - GRID_GAP : undefined,
                pb: isGrid ? 0 : `${ROW_GAP}px`,
              }}
            >
              {books.slice(row.index * columns, (row.index + 1) * columns).map((book) => {
                const id = book.id!;
                return (
                  <Box
                    key={id}
                    role="listitem"
                    sx={{ scrollMarginTop: SCROLL_MARGIN_TOP, minWidth: 0 }}
                  >
                    <BookCard
                      book={book}
                      variant={type}
                      display={display}
                      ratingType={ratingType}
                      sortType={sortTypes[book.status]}
                      selected={selectedIds.has(id)}
                      selectionActive={selectionActive}
                      tabStop={id === tabStopId}
                      selectedTag={selectedTag}
                      {...handlers}
                    />
                  </Box>
                );
              })}
            </Box>
          ))}
        </Box>
      )}
    </Box>
  );
}

const EMPTY_SET: ReadonlySet<number> = new Set<number>();

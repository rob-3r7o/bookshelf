// Port of lib/ui/books_screen/widgets/books_list.dart and lib/ui/books_screen/widgets/books_grid.dart
// as one component for every collection of books: list, compact list, grid and detailed grid per the display settings,
// virtualized on the page scroll, with optional multi-selection (plans/phase-2.md contracts 9, 10).
//
// Keyboard: the cards form one roving tab stop (arrow keys move, Home/End jump, Enter opens,
// Space toggles selection, Ctrl/Cmd+A selects all). Focus is tracked by place (collection-rows.ts),
// so it survives rows being unmounted by the virtualizer. Pointer: Ctrl/Cmd+click toggles, Shift+click selects a
// range in view order, and while anything is selected a plain click toggles (like Dart's tap).
//
// Bookshelf only: the collection can be in sections (genres), whose headings are part of the same
// tab stop and open and close them. What is chosen are books, wherever they stand.
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import { Box, ButtonBase, Typography } from '@mui/material';
import {
  defaultRangeExtractor,
  useWindowVirtualizer,
  type VirtualItem,
} from '@tanstack/react-virtual';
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
import {
  collectionRows,
  placeInRow,
  survivor,
  type CollectionSection,
  type FocusedPlace,
} from './collection-rows';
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
  /** Shows the books in these sections, each one as often as it is in them. */
  sections?: readonly CollectionSection[];
  /** The keys of the sections that are closed. */
  closed?: ReadonlySet<string>;
  onToggleSection?: (key: string) => void;
}

const LIST_ESTIMATE = 150;
const COMPACT_ESTIMATE = 110;
const HEADING_ESTIMATE = 56;
const ROW_GAP = 8;
const FALLBACK_WIDTH = 1024;
// Sticky app bar (64) and tab strip (48) must not cover a card scrolled into view by focus.
const SCROLL_MARGIN_TOP = 120;
const lastFocused = new Map<string, FocusedPlace>();
/** The rows' heights when a list of the home page was shown last: with them it is found where it was left. */
const lastSizes = new Map<string, { at: string; rows: VirtualItem[] }>();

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
  sections,
  closed = NONE_CLOSED,
  onToggleSection,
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
  const rows = useMemo(
    () => collectionRows(books, sections, closed, columns),
    [books, sections, closed, columns],
  );
  const { places, starts, indexOf } = rows;
  const rowCount = starts.length - 1;
  // Coming back with the browser's Back button: land on the card that was focused, or on what is in
  // its place when it has gone, for example because the book was deleted on its page.
  const [focused, setFocused] = useState<string | null>(() => {
    const last = focusKey === undefined ? undefined : lastFocused.get(focusKey);
    if (navigationType !== NavigationType.Pop || last === undefined) return null;
    return survivor(last, rows);
  });
  const isHeading = (row: number) => places[starts[row]!]?.book === null;

  // The list's distance from the top of the page, for the page-scroll virtualizer.
  const [scrollMargin, setScrollMargin] = useState(0);
  useLayoutEffect(() => {
    const top = Math.round(
      (containerRef.current?.getBoundingClientRect().top ?? 0) + window.scrollY,
    );
    setScrollMargin((m) => (m === top ? m : top));
  }, [width, books.length, type, above]);

  const rowHeight = isGrid ? gridRowHeight(width, columns, display) : 0;
  // The virtualizer always renders the row of the focused card, so scrolling it out of view does not
  // unmount the card and drop keyboard focus to the document.
  const focusedRow = places[indexOf.get(focused ?? '') ?? -1]?.row;
  const sizesAt = `${window.innerWidth} ${type} ${JSON.stringify(display)}`;
  // Not of searches, of which there is no end; and a grid's rows are not measured.
  const sizesOf = selectable && !isGrid ? focusKey : undefined;
  const [knownSizes] = useState(() => {
    const last = sizesOf === undefined ? undefined : lastSizes.get(sizesOf);
    return last?.at === sizesAt ? last.rows : [];
  });
  const virtualizer = useWindowVirtualizer({
    count: rowCount,
    initialMeasurementsCache: knownSizes,
    scrollMargin,
    overscan: 4,
    rangeExtractor: (range) => {
      const drawn = defaultRangeExtractor(range);
      if (focusedRow === undefined || drawn.includes(focusedRow)) return drawn;
      return [...drawn, focusedRow].sort((a, b) => a - b);
    },
    estimateSize: (row) =>
      isHeading(row)
        ? HEADING_ESTIMATE
        : isGrid
          ? rowHeight
          : type === DisplayType.compactList
            ? COMPACT_ESTIMATE
            : LIST_ESTIMATE,
    getItemKey: (row) => places[starts[row]!]?.key ?? `row-${row}`,
    // jsdom and hidden tabs measure 0: keep the estimate then. In a grid only headings are measured.
    measureElement: (el) =>
      Math.round(el.getBoundingClientRect().height) || (isGrid ? HEADING_ESTIMATE : LIST_ESTIMATE),
  });
  useEffect(
    () => () => {
      if (sizesOf !== undefined)
        lastSizes.set(sizesOf, { at: sizesAt, rows: virtualizer.takeSnapshot() });
    },
    [virtualizer, sizesOf, sizesAt],
  );
  // Row sizes follow the width and the display settings.
  useEffect(() => {
    if (!isGrid) return;
    virtualizer.measure();
    // That has forgotten the headings too, which have not changed.
    containerRef.current
      ?.querySelectorAll('[data-heading-row]')
      .forEach((row) => virtualizer.measureElement(row));
  }, [virtualizer, isGrid, rowHeight]);

  const items = virtualizer.getVirtualItems();
  const isDrawn = (place: string) => {
    const row = places[indexOf.get(place) ?? -1]?.row;
    return row !== undefined && items.some((item) => item.index === row);
  };
  const elementOf = useCallback(
    (place: string | undefined) =>
      [...(containerRef.current?.querySelectorAll<HTMLElement>('[data-place]') ?? [])].find(
        (element) => element.dataset.place === place,
      ),
    [],
  );

  // ---- focus, tracked by place ----------------------------------------------------------
  const pendingFocus = useRef<string | null>(focused);
  // The card that had the focus is not in the page any more: its section was closed, whose heading
  // gets it; its book has left the list, and the next one gets it; or, with another number of
  // columns, it is in another row, which is drawn anew.
  const hadFocus = useRef(false);
  const before = useRef<FocusedPlace | null>(null);
  useLayoutEffect(() => {
    const lost = hadFocus.current && document.activeElement === document.body;
    // Or it has gone before it was drawn: the list comes back a moment before it is told that a book
    // was deleted on its page.
    const missed = pendingFocus.current !== null && !indexOf.has(pendingFocus.current);
    // Not when the reader has just moved on to a card that is far away, for which this one has gone.
    const stays = before.current?.places[before.current.index]?.key === focused;
    if ((lost || missed) && stays && before.current) {
      hadFocus.current = false;
      const next = survivor(before.current, rows);
      const element = next === null ? undefined : elementOf(next);
      pendingFocus.current = element ? null : next;
      if (element) element.focus({ preventScroll: true });
      // Its row is drawn, and then it gets the focus (below).
      else setFocused(next);
    }
    const index = focused === null ? undefined : indexOf.get(focused);
    before.current = index === undefined ? null : { places, index };
  }, [focused, rows, indexOf, places, elementOf]);
  const tabStop =
    focused !== null && isDrawn(focused)
      ? focused
      : items.length > 0
        ? places[starts[items[0]!.index]!]?.key
        : undefined;

  useEffect(() => {
    const index = indexOf.get(pendingFocus.current ?? '');
    if (index !== undefined) virtualizer.scrollToIndex(places[index]!.row, { align: 'center' });
    // Only the initial restore: later moves scroll through `moveFocus`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (pendingFocus.current === null) return;
    const element = elementOf(pendingFocus.current);
    if (element) {
      pendingFocus.current = null;
      element.focus({ preventScroll: true });
      element.scrollIntoView({ block: 'nearest' }); // also when it had the focus already
    }
  });

  const moveFocus = useCallback(
    (index: number) => {
      const place = places[Math.max(0, Math.min(places.length - 1, index))];
      if (place === undefined) return;
      const { key, row } = place;
      const element = elementOf(key);
      if (!element) {
        // Draw its row now (see `rangeExtractor`), so that the next key press, for example Enter
        // right after End, already acts on this card.
        flushSync(() => setFocused(key));
        elementOf(key)?.focus({ preventScroll: true });
        // And again when the list has moved: a mouse wheel still turning can carry it further.
        pendingFocus.current = key;
        virtualizer.scrollToIndex(row, { align: 'auto' });
        return;
      }
      setFocused(key);
      // Already rendered: focus now, so the key press has its effect before the next one.
      element.focus();
    },
    [places, virtualizer, elementOf],
  );

  // ---- selection ---------------------------------------------------------------------------
  const anchor = useRef<string | null>(null);
  // The next selection is another one, and so is a place that was gone in between.
  useEffect(() => {
    if (!selecting || !indexOf.has(anchor.current ?? '')) anchor.current = null;
  }, [selecting, indexOf]);
  const toggle = useCallback(
    (id: number, place: string, range: boolean) => {
      const store = selectedStore.getState();
      const from = indexOf.get(anchor.current ?? '');
      const to = indexOf.get(place)!;
      if (range && from !== undefined && from !== to) {
        const between = places.slice(Math.min(from, to), Math.max(from, to) + 1);
        store.selectAll(between.flatMap(({ book }) => (book ? [book.id!] : [])));
      } else {
        store.toggle(id);
      }
      anchor.current = place;
    },
    [selectedStore, indexOf, places],
  );

  // Also those in closed sections.
  useShortcut('Mod+a', () => selectedStore.getState().selectAll(books.map((b) => b.id!)), {
    enabled: selectable && books.length > 0,
  });

  const onLinkClick = useCallback(
    (event: MouseEvent<HTMLAnchorElement>, book: Book, place: string) => {
      if (!selectable || event.button !== 0) return;
      if (
        !isSelecting(selectedStore.getState()) &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.shiftKey
      )
        return; // open
      event.preventDefault();
      toggle(book.id!, place, event.shiftKey);
    },
    [selectable, selectedStore, toggle],
  );

  const onLinkKeyDown = useCallback(
    (event: KeyboardEvent<HTMLElement>, place: string, book?: Book) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      const index = indexOf.get(place) ?? 0;
      let target: number | null = null;
      switch (event.key) {
        case 'ArrowDown':
          target = placeInRow(rows, index, 1);
          break;
        case 'ArrowUp':
          target = placeInRow(rows, index, -1);
          break;
        case 'ArrowRight':
        case 'ArrowLeft':
          if (isGrid) target = index + arrowStep(event);
          break;
        case 'Home':
          target = 0;
          break;
        case 'End':
          target = places.length - 1;
          break;
        case 'PageDown':
          target = placeInRow(rows, index, 5);
          break;
        case 'PageUp':
          target = placeInRow(rows, index, -5);
          break;
        case ' ':
          // On a heading it opens or closes the section, as on any button.
          if (selectable && book) {
            event.preventDefault();
            toggle(book.id!, place, event.shiftKey);
          }
          return;
        default:
          return;
      }
      if (target === null) return;
      event.preventDefault();
      moveFocus(target);
    },
    [indexOf, rows, places, isGrid, selectable, toggle, moveFocus],
  );

  const onFocusCard = useCallback(
    (place: string) => {
      hadFocus.current = true;
      setFocused(place);
      if (focusKey !== undefined)
        lastFocused.set(focusKey, { places, index: indexOf.get(place) ?? 0 });
    },
    [focusKey, indexOf, places],
  );
  const onToggle = useCallback(
    (book: Book, place: string, range: boolean) => toggle(book.id!, place, range),
    [toggle],
  );

  const handlers = { onLinkClick, onLinkKeyDown, onToggle, onFocusCard };

  return (
    <Box
      ref={containerRef}
      data-testid="book-collection"
      data-selecting={selectionActive}
      // Not said when what has the focus is taken out of the page.
      onBlur={() => (hadFocus.current = false)}
    >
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
          {items.map((row) => {
            const inRow = places.slice(starts[row.index], starts[row.index + 1]);
            const heading = isHeading(row.index);
            const cells = isGrid && !heading;
            return (
              <Box
                key={row.key}
                role="presentation"
                data-index={row.index}
                data-heading-row={heading || undefined}
                ref={cells ? undefined : virtualizer.measureElement}
                sx={{
                  position: 'absolute',
                  top: 0,
                  left: 8,
                  right: 8,
                  transform: `translateY(${row.start - virtualizer.options.scrollMargin}px)`,
                  display: cells ? 'grid' : 'block',
                  gridTemplateColumns: cells ? `repeat(${columns}, minmax(0, 1fr))` : undefined,
                  // As high as the row and no higher: a tall cover would stretch it over the next one.
                  gridTemplateRows: cells ? 'minmax(0, 1fr)' : undefined,
                  gap: cells ? `${GRID_GAP}px` : undefined,
                  height: cells ? rowHeight - GRID_GAP : undefined,
                  pb: cells ? 0 : `${ROW_GAP}px`,
                }}
              >
                {inRow.map(({ key, book, section }) => (
                  <Box
                    key={key}
                    role="listitem"
                    sx={{ scrollMarginTop: SCROLL_MARGIN_TOP, minWidth: 0 }}
                  >
                    {book ? (
                      <BookCard
                        book={book}
                        place={key}
                        section={section?.title}
                        variant={type}
                        display={display}
                        ratingType={ratingType}
                        sortType={sortTypes[book.status]}
                        selected={selectedIds.has(book.id!)}
                        selectionActive={selectionActive}
                        tabStop={key === tabStop}
                        selectedTag={selectedTag}
                        {...handlers}
                      />
                    ) : (
                      <Typography component="h2" sx={{ fontWeight: 'bold' }}>
                        <ButtonBase
                          aria-expanded={!closed.has(section!.key)}
                          tabIndex={key === tabStop ? 0 : -1}
                          data-place={key}
                          data-testid="section-heading"
                          onClick={() => onToggleSection?.(section!.key)}
                          onKeyDown={(e) => onLinkKeyDown(e, key)}
                          onFocus={() => onFocusCard(key)}
                          sx={{
                            width: '100%',
                            minHeight: 48,
                            gap: 1,
                            px: 1,
                            borderRadius: 2,
                            font: 'inherit',
                            textAlign: 'start',
                            justifyContent: 'flex-start',
                            '&:focus-visible': {
                              outline: '3px solid',
                              outlineColor: 'primary.main',
                            },
                          }}
                        >
                          <ExpandMoreIcon
                            sx={{ transform: closed.has(section!.key) ? 'rotate(180deg)' : null }}
                          />
                          <Box
                            component="bdi"
                            sx={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}
                          >
                            {section!.title}
                          </Box>
                          <Typography component="span" color="text.secondary" variant="body2">
                            {section!.books.length}
                          </Typography>
                        </ButtonBase>
                      </Typography>
                    )}
                  </Box>
                ))}
              </Box>
            );
          })}
        </Box>
      )}
    </Box>
  );
}

const EMPTY_SET: ReadonlySet<number> = new Set<number>();
const NONE_CLOSED: ReadonlySet<string> = new Set<string>();

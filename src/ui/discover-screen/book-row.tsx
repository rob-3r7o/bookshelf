// Books in a row that scrolls sideways: by touch, wheel and trackpad, with arrow buttons for a mouse,
// and with the keyboard. The row is one stop of the Tab key; the arrow keys go from book to book and
// the buttons of the book that has the focus follow it. No Dart counterpart.
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import { Box } from '@mui/material';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import type { DiscoverBook } from '../../logic/discover/contract';
import { arrowStep } from '../common/rtl';
import { useBookStops } from './card-focus';
import { cardsSx } from './cards-sx';
import type { Visit } from './visits';

/** What an arrow button leaves of the books that were in sight, so that the eye finds its way. */
const PAGE = 0.85;

const stepInRow = (event: KeyboardEvent<HTMLElement>): number | null => arrowStep(event) || null;

export function BookRow({
  visit,
  name,
  turn,
  labelledBy,
  books,
  children,
}: {
  visit: Visit;
  /** Of the row in the visit. */
  name: string;
  /** Changes with the question that the books are the answer to. */
  turn: string;
  labelledBy: string;
  books: readonly DiscoverBook[];
  children: (book: DiscoverBook, tabIndex: 0 | -1) => ReactNode;
}) {
  const list = useRef<HTMLUListElement>(null);
  const { current, onFocus, onKeyDown } = useBookStops(visit, name, books, stepInRow);
  useLayoutEffect(() => {
    if (list.current !== null) list.current.scrollLeft = visit.left(name);
  }, [visit, name, turn]);
  return (
    <Box
      sx={{
        position: 'relative',
        '& .turn': { opacity: 0 },
        '&:hover .turn': { opacity: 1 },
        '@media not all and (hover: hover) and (pointer: fine)': { '& .turn': { display: 'none' } },
      }}
    >
      <Box
        component="ul"
        role="list"
        aria-labelledby={labelledBy}
        ref={list}
        onFocus={onFocus}
        onKeyDown={onKeyDown}
        onScroll={(event) => visit.keepLeft(name, event.currentTarget.scrollLeft)}
        sx={[
          {
            display: 'flex',
            gap: '12px',
            listStyle: 'none',
            m: 0,
            px: 'var(--edge)',
            // Room for the ring around the focused book.
            py: '6px',
            overflowX: 'auto',
            overflowY: 'hidden',
            overscrollBehaviorX: 'contain',
            scrollPaddingInline: 'var(--edge)',
            scrollbarWidth: 'none',
            '&::-webkit-scrollbar': { display: 'none' },
            '& > li': {
              flex: 'none',
              // Below the app's bar, above its bottom bar.
              scrollMarginBlock: '5rem',
            },
            '& > .small': { width: 'clamp(7.25rem, 30vw, 9.25rem)' },
            '& > .wide': { width: 'min(21.5rem, 88vw)' },
          },
          cardsSx,
        ]}
      >
        {books.map((book) => children(book, book.key === current ? 0 : -1))}
      </Box>
      <TurnButtons list={list} books={books} />
    </Box>
  );
}

/** For a mouse only: the keyboard has the arrow keys, and a screen reader reads the list. */
function TurnButtons({
  list,
  books,
}: {
  list: RefObject<HTMLUListElement | null>;
  books: readonly DiscoverBook[];
}) {
  const [at, setAt] = useState({ start: true, end: true });
  useEffect(() => {
    const el = list.current;
    if (el === null) return undefined;
    const look = () => {
      const left = Math.abs(el.scrollLeft);
      const next = { start: left < 4, end: left + el.clientWidth > el.scrollWidth - 4 };
      setAt((now) => (now.start === next.start && now.end === next.end ? now : next));
    };
    look();
    el.addEventListener('scroll', look, { passive: true });
    if (typeof ResizeObserver === 'undefined') return () => el.removeEventListener('scroll', look);
    const observer = new ResizeObserver(look);
    observer.observe(el);
    return () => {
      el.removeEventListener('scroll', look);
      observer.disconnect();
    };
  }, [list, books]);

  const turn = (forward: boolean) => {
    const el = list.current;
    if (el === null) return;
    const isRtl = getComputedStyle(el).direction === 'rtl';
    const isCalm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollBy({
      left: (forward === isRtl ? -1 : 1) * el.clientWidth * PAGE,
      behavior: isCalm ? 'auto' : 'smooth',
    });
  };
  return (
    <>
      {at.start ? null : <TurnButton forward={false} onClick={() => turn(false)} />}
      {at.end ? null : <TurnButton forward onClick={() => turn(true)} />}
    </>
  );
}

function TurnButton({ forward, onClick }: { forward: boolean; onClick: () => void }) {
  const Icon = forward ? ChevronRightIcon : ChevronLeftIcon;
  return (
    <Box
      component="button"
      type="button"
      className="turn"
      aria-hidden="true"
      tabIndex={-1}
      // The focus stays where it is.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      data-testid={forward ? 'row-forward' : 'row-back'}
      sx={{
        position: 'absolute',
        top: '50%',
        [forward ? 'insetInlineEnd' : 'insetInlineStart']: 'max(4px, calc(var(--edge) - 28px))',
        mt: '-24px',
        zIndex: 3,
        width: 48,
        height: 48,
        display: 'grid',
        placeItems: 'center',
        p: 0,
        border: 1,
        borderColor: 'divider',
        borderRadius: '50%',
        color: 'text.primary',
        bgcolor: 'background.paper',
        boxShadow: 3,
        cursor: 'pointer',
        transition: 'opacity 150ms',
        '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
      }}
    >
      <Icon sx={{ '[dir="rtl"] &': { transform: 'scaleX(-1)' } }} />
    </Box>
  );
}

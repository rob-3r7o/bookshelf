// Port of lib/ui/settings_screen/set_book_lists_order_screen.dart.
//
// Deviations: Move up / Move down buttons beside the drag handle (decision 7), arrow keys on the
// handle, and each move is announced. Dragging is done with pointer events (no dependency).
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import DragHandleIcon from '@mui/icons-material/DragHandle';
import { Box, IconButton, List, ListItem, Typography } from '@mui/material';
import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { flushSync } from 'react-dom';
import { BookStatus } from '../../core/constants/enums/book-status';
import { t, type StringKey } from '../../core/i18n/en';
import { useAppStores, useBookListsOrder } from '../app-shell/app-stores';
import { paths } from '../app-shell/routes';
import { ScreenAppBar } from '../app-shell/screen-app-bar';
import { Announcer } from './announcer';

const LIST_NAMES: Record<BookStatus, StringKey> = {
  [BookStatus.read]: 'books_finished',
  [BookStatus.inProgress]: 'books_in_progress',
  [BookStatus.forLater]: 'books_for_later',
  [BookStatus.unfinished]: 'books_unfinished',
};

const buttonSx = {
  '&.Mui-focusVisible': { outline: '2px solid', outlineColor: 'primary.main' },
  // Not `disabled`: the button keeps the focus when its row reaches the end of the list.
  '&[aria-disabled="true"]': { color: 'action.disabled', cursor: 'default' },
} as const;

interface Drag {
  from: number;
  to: number;
  /** How far the row has moved, and the height the other rows step aside by. */
  dy: number;
  height: number;
}

/** A drag in progress: the rows as they were when it started. */
interface Grip {
  pointerId: number;
  startY: number;
  rows: { top: number; height: number }[];
}

/** The dragged row takes a place once its leading edge passes that row's middle. */
function targetIndex(rows: Grip['rows'], from: number, dy: number): number {
  const { top, height } = rows[from]!;
  let to = from;
  rows.forEach((row, i) => {
    const middle = row.top + row.height / 2;
    if (i > from && top + height + dy > middle) to = Math.max(to, i);
    if (i < from && top + dy < middle) to = Math.min(to, i);
  });
  return to;
}

/** How far row `i` is drawn from its place while another is dragged over it. */
function offset(drag: Drag, i: number): number {
  if (i === drag.from) return drag.dy;
  if (i > drag.from && i <= drag.to) return -drag.height;
  if (i < drag.from && i >= drag.to) return drag.height;
  return 0;
}

export function SetBookListsOrderScreen() {
  const order = useBookListsOrder((s) => s.order);
  const { listsOrder } = useAppStores();
  const [message, setMessage] = useState('');
  const [drag, setDrag] = useState<Drag | null>(null);
  const grip = useRef<Grip | null>(null);

  /** Moves a list, announces it and keeps the focus on the control that was used. */
  const move = (from: number, to: number, control: HTMLElement) => {
    const status = order[from];
    if (status === undefined || to < 0 || to >= order.length || to === from) return;
    // Flushed, because reordering the DOM can drop the focus: it is given back afterwards.
    flushSync(() => {
      // Flutter's reorderable-list indices: moving down counts the row itself.
      listsOrder.getState().updateOrder(from, to > from ? to + 1 : to);
      setMessage(t('bookshelf_moved_to_position', [t(LIST_NAMES[status]), to + 1, order.length]));
    });
    control.focus();
  };

  const endDrag = () => {
    grip.current = null;
    setDrag(null);
  };

  const startDrag = (from: number) => (event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 || grip.current) return;
    const handle = event.currentTarget;
    const list = handle.closest('ul')!;
    const rows = [...list.children].map((el) => {
      const row = el as HTMLElement;
      return { top: row.offsetTop, height: row.offsetHeight };
    });
    event.preventDefault(); // no text selection
    handle.focus(); // for Escape
    handle.setPointerCapture(event.pointerId);
    grip.current = { pointerId: event.pointerId, startY: event.pageY, rows };
    setDrag({ from, to: from, dy: 0, height: rows[from]!.height });
  };

  const moveDrag = (event: PointerEvent) => {
    const g = grip.current;
    if (!g || !drag || event.pointerId !== g.pointerId) return;
    const row = g.rows[drag.from]!;
    const last = g.rows[g.rows.length - 1]!;
    // The row stays inside the list.
    const dy = Math.min(
      Math.max(event.pageY - g.startY, g.rows[0]!.top - row.top),
      last.top + last.height - row.top - row.height,
    );
    setDrag({ ...drag, dy, to: targetIndex(g.rows, drag.from, dy) });
  };

  const drop = (event: PointerEvent<HTMLButtonElement>) => {
    const g = grip.current;
    if (!g || !drag || event.pointerId !== g.pointerId) return;
    // The release point decides: the last move may not have been rendered yet.
    const to = targetIndex(g.rows, drag.from, event.pageY - g.startY);
    endDrag();
    move(drag.from, to, event.currentTarget);
  };

  const handleKey = (index: number) => (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'Escape' && grip.current) return endDrag();
    const step = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
    if (step === 0 || grip.current) return;
    event.preventDefault(); // the page must not scroll
    move(index, index + step, event.currentTarget);
  };

  return (
    <>
      <ScreenAppBar title={t('tabs_order')} back="always" backFallback={paths.settings} />
      <Box data-testid="route-settings-lists-order" sx={{ maxWidth: 640, px: 1, py: 1 }}>
        <List aria-label={t('tabs_order')}>
          {order.map((status, index) => {
            const name = t(LIST_NAMES[status]);
            const dragged = drag?.from === index;
            return (
              <ListItem
                key={status}
                data-testid="lists-order-row"
                divider
                disableGutters
                sx={{
                  gap: 0.5,
                  minHeight: 64,
                  bgcolor: 'background.default',
                  position: 'relative',
                  zIndex: dragged ? 1 : 0,
                  boxShadow: dragged ? 6 : 0,
                  transform: drag ? `translateY(${offset(drag, index)}px)` : 'none',
                  // Only while dragging: after the drop the rows are already in their places.
                  transition: drag && !dragged ? 'transform 150ms' : 'none',
                  '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
                }}
              >
                <IconButton
                  aria-label={t('bookshelf_drag_to_reorder', [name])}
                  onPointerDown={startDrag(index)}
                  onPointerMove={moveDrag}
                  onPointerUp={drop}
                  onPointerCancel={endDrag}
                  onLostPointerCapture={endDrag}
                  onKeyDown={handleKey(index)}
                  onContextMenu={(e) => e.preventDefault()}
                  sx={[
                    buttonSx,
                    {
                      // Only the handle takes touch drags; the rest of the page still scrolls.
                      touchAction: 'none',
                      userSelect: 'none',
                      WebkitTouchCallout: 'none',
                      cursor: dragged ? 'grabbing' : 'grab',
                    },
                  ]}
                >
                  <DragHandleIcon />
                </IconButton>
                <Typography sx={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
                  {name}
                </Typography>
                <IconButton
                  aria-label={t('bookshelf_move_up', [name])}
                  aria-disabled={index === 0 || undefined}
                  onClick={(e) => move(index, index - 1, e.currentTarget)}
                  sx={buttonSx}
                >
                  <ArrowUpwardIcon />
                </IconButton>
                <IconButton
                  aria-label={t('bookshelf_move_down', [name])}
                  aria-disabled={index === order.length - 1 || undefined}
                  onClick={(e) => move(index, index + 1, e.currentTarget)}
                  sx={buttonSx}
                >
                  <ArrowDownwardIcon />
                </IconButton>
              </ListItem>
            );
          })}
        </List>
        <Announcer message={message} />
      </Box>
    </>
  );
}

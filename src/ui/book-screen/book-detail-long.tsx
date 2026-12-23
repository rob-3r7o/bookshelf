// Port of lib/ui/book_screen/widgets/book_detail_long.dart and
// lib/ui/book_screen/widgets/book_detail_long_sheet.dart:
// description, review and notes. Texts longer than 10 lines are cut with a fade and open in a
// sheet (bottom drawer on phones, dialog on wider screens) with the full selectable text. The cut
// text itself is clickable (unless the user is selecting text) and a button does the same for the
// keyboard.
import { Box, Button, Divider, Typography } from '@mui/material';
import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { ResponsiveSheet } from '../app-shell/responsive-sheet';
import { bs } from './strings';

export const COLLAPSED_MAX_LINES = 10;
const LINE_HEIGHT = 1.5;

const textSx = {
  whiteSpace: 'pre-wrap',
  overflowWrap: 'anywhere',
  lineHeight: LINE_HEIGHT,
  userSelect: 'text',
  // Each paragraph in its own direction.
  unicodeBidi: 'plaintext',
} as const;

/** True when the text does not fit in its box (the box is limited to 10 lines). */
function useOverflows(ref: RefObject<HTMLElement | null>, text: string): boolean {
  const [overflows, setOverflows] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const measure = () => setOverflows(el.scrollHeight > el.clientHeight + 1);
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref, text]);
  return overflows;
}

export function BookDetailLong({ title, text }: { title: string; text: string }) {
  const body = useRef<HTMLDivElement>(null);
  const overflows = useOverflows(body, text);
  const [open, setOpen] = useState(false);

  const openFromClick = () => {
    // A drag-selection ends in a click; do not open the sheet then.
    if (window.getSelection()?.toString()) return;
    setOpen(true);
  };

  return (
    <Box data-testid="book-detail-long">
      <Typography variant="subtitle1" component="h2" sx={{ fontWeight: 'bold' }}>
        {title}
      </Typography>
      <Divider sx={{ mb: 1 }} />
      <Box
        ref={body}
        data-testid="long-text"
        data-collapsed={overflows}
        onClick={overflows ? openFromClick : undefined}
        sx={{
          ...textSx,
          maxHeight: `${COLLAPSED_MAX_LINES * LINE_HEIGHT}em`,
          overflow: 'hidden',
          cursor: overflows ? 'pointer' : 'auto',
          ...(overflows && {
            maskImage: 'linear-gradient(to bottom, black 70%, transparent 100%)',
            WebkitMaskImage: 'linear-gradient(to bottom, black 70%, transparent 100%)',
          }),
        }}
      >
        {text}
      </Box>
      {overflows ? (
        <Button size="small" onClick={() => setOpen(true)} sx={{ mt: 0.5 }}>
          {bs('showFullText')}
        </Button>
      ) : null}
      {open ? (
        <ResponsiveSheet open title={title} onClose={() => setOpen(false)} maxWidth="md">
          <Typography component="div" data-testid="long-text-full" sx={textSx}>
            {text}
          </Typography>
        </ResponsiveSheet>
      ) : null}
    </Box>
  );
}

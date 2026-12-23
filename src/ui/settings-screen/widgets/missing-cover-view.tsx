// Port of lib/ui/settings_screen/widgets/missing_cover_view.dart: one downloaded cover in the grid.
// Deviations: it has the book's title as its name, and the picture is loaded only while the tile is
// near the screen, as Dart's lazy `GridView` does: a run can bring hundreds.
import { Box } from '@mui/material';
import { useEffect, useRef, useState } from 'react';
import { BookCover } from '../../books-screen/book-cover';

export function MissingCoverView({ id, title }: { id: number; title: string }) {
  const tile = useRef<HTMLLIElement>(null);
  // Without the observer (old browsers, jsdom) every tile loads.
  const [near, setNear] = useState(() => typeof IntersectionObserver === 'undefined');

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined' || !tile.current) return undefined;
    const observer = new IntersectionObserver(
      // The last entry is the newest, when several changes arrive at once.
      (entries) => setNear(entries[entries.length - 1]!.isIntersecting),
      { rootMargin: '200px' },
    );
    observer.observe(tile.current);
    return () => observer.disconnect();
  }, []);

  return (
    <Box
      component="li"
      ref={tile}
      data-testid="downloaded-cover"
      data-book-id={id}
      sx={{
        minWidth: 0,
        aspectRatio: '2 / 3',
        overflow: 'hidden',
        borderRadius: '3px',
        bgcolor: 'action.hover',
      }}
    >
      <Box role="img" aria-label={title} sx={{ width: '100%', height: '100%' }}>
        {near && <BookCover id={id} hasCover width="100%" height="100%" />}
      </Box>
    </Box>
  );
}

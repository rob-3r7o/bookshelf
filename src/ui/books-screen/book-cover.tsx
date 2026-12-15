// A book's cover from the cover cache. Space is reserved from `hasCover` (no layout jump when
// the image arrives); books without a cover reserve nothing in the list cards (Dart: zero width).
import { Box } from '@mui/material';
import { useCoverUrl } from './use-cover-url';

export function BookCover({
  id,
  hasCover,
  width,
  height,
  radius = 3,
}: {
  id: number;
  hasCover: boolean;
  /** CSS size; `100%` fills the parent (grid cards). */
  width: number | string;
  height: number | string;
  radius?: number;
}) {
  const url = useCoverUrl(id, hasCover);
  if (!hasCover) return null;
  return (
    <Box
      sx={{
        width,
        height,
        flexShrink: 0,
        borderRadius: `${radius}px`,
        overflow: 'hidden',
        bgcolor: 'action.hover',
      }}
      data-testid="book-cover"
      data-loaded={url !== null}
    >
      {url !== null ? (
        <Box
          component="img"
          src={url}
          alt=""
          decoding="async"
          draggable={false}
          sx={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
        />
      ) : null}
    </Box>
  );
}

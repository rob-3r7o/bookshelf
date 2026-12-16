// Port of lib/ui/book_screen/widgets/cover_view.dart, lib/ui/book_screen/widgets/cover_background.dart
// and lib/ui/book_screen/widgets/parallax_cover_layout.dart. Phones: the cover sits on a blurhash background above the details
// (no parallax: it is decoration). From 900 px the parent puts this block in a sticky left column.
// Space for the cover is reserved from `hasCover`, so the details do not jump when it arrives.
import { Box } from '@mui/material';
import type { Book } from '../../model/book';
import { BlurHashBackground } from '../common/blur-hash-background';
import { useCoverUrl } from '../books-screen/use-cover-url';

const COVER_HEIGHT = { xs: 'min(40dvh, 320px)', md: 'min(70dvh, 560px)' };

export function CoverView({ book }: { book: Book }) {
  const url = useCoverUrl(book.id!, book.hasCover);
  return (
    <Box
      data-testid="cover-view"
      sx={{
        position: 'relative',
        overflow: 'hidden',
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
        py: 2.5,
        px: 2.5,
        borderRadius: { xs: 0, md: 3 },
        bgcolor: 'action.hover',
      }}
    >
      {book.blurHash !== null ? (
        <BlurHashBackground blurHash={book.blurHash} opacity={0.6} />
      ) : null}
      <Box sx={{ position: 'relative', height: COVER_HEIGHT, maxWidth: '100%', display: 'flex' }}>
        {url !== null ? (
          <Box
            component="img"
            src={url}
            alt=""
            data-testid="cover-image"
            sx={{
              height: '100%',
              maxWidth: '100%',
              objectFit: 'contain',
              borderRadius: '10px',
              display: 'block',
            }}
          />
        ) : (
          <Box sx={{ height: '100%', aspectRatio: '2 / 3', borderRadius: '10px' }} />
        )}
      </Box>
    </Box>
  );
}

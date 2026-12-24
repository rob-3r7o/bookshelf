// Port of lib/ui/books_screen/widgets/number_of_books.dart: "N" (filtered) and, when filters hide
// books, "(M)" (all books of the list). Hidden, with a spacer, when the display setting is off.
import { Box, Typography } from '@mui/material';
import { useDisplay } from '../app-shell/app-stores';

export function NumberOfBooks({ filtered, total }: { filtered: number; total: number }) {
  const show = useDisplay((s) => s.showNumberOfBooks);
  if (!show) return <Box sx={{ height: 20 }} />;
  return (
    <Box
      data-testid="number-of-books"
      sx={{
        display: 'flex',
        justifyContent: 'flex-end',
        alignItems: 'flex-end',
        gap: 0.5,
        px: 1.25,
        pb: 1.25,
      }}
    >
      <Typography sx={{ fontSize: '0.75rem' }}>{filtered}</Typography>
      {filtered !== total ? (
        <Typography sx={{ fontSize: '0.75rem' }} color="text.secondary">
          ({total})
        </Typography>
      ) : null}
    </Box>
  );
}

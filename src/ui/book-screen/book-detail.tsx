// Port of lib/ui/book_screen/widgets/book_detail.dart: one "label ... value" row; the value can
// be a link (publisher).
import { Box, Link as MuiLink, Typography } from '@mui/material';
import { Link } from 'react-router';

export function BookDetail({ title, text, to }: { title: string; text: string; to?: string }) {
  return (
    <Box
      sx={{
        display: 'flex',
        flexWrap: 'wrap',
        columnGap: 1.5,
        py: 0.5,
        alignItems: 'baseline',
        overflowWrap: 'anywhere',
      }}
      data-testid="book-detail"
    >
      <Typography sx={{ fontWeight: 'bold', minWidth: 0 }}>{title}</Typography>
      {/* On a line of its own when large text leaves it less than this. */}
      <Typography component="div" sx={{ flex: '1 0 5rem', minWidth: 0, textAlign: 'end' }}>
        {to !== undefined ? (
          <MuiLink component={Link} to={to} underline="hover">
            <bdi>{text}</bdi>
          </MuiLink>
        ) : (
          <bdi>{text}</bdi>
        )}
      </Typography>
    </Box>
  );
}

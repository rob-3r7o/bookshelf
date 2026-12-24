// A quote as it is read: its words, and the page when it is known.
import { Box, Typography } from '@mui/material';
import { t } from '../../core/i18n/en';
import type { Quote } from '../../model/quote';

export function QuoteText({ quote }: { quote: Quote }) {
  return (
    <>
      <Box
        component="blockquote"
        data-testid="quote-text"
        sx={{
          m: 0,
          pl: 1.5,
          borderLeft: 3,
          borderColor: 'primary.main',
          whiteSpace: 'pre-wrap',
          overflowWrap: 'anywhere',
          userSelect: 'text',
          // Each paragraph in its own direction.
          unicodeBidi: 'plaintext',
        }}
      >
        {quote.text}
      </Box>
      {quote.page !== null ? (
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, pl: 1.875 }}>
          {t('bookshelf_progress_page', [quote.page])}
        </Typography>
      ) : null}
    </>
  );
}

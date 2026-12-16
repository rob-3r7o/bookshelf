// Port of lib/ui/book_screen/widgets/book_detail_date_added_updated.dart. "Modified on" shows
// only when it differs from "Added on"; its minutes are zero-padded (Dart forgot, decision 5).
import { Box, Typography } from '@mui/material';
import { formatDateTime } from '../../core/i18n/dates';
import { t } from '../../core/i18n/en';
import type { DartDateTime } from '../../model/dart-date-time';

export function BookDetailDateAddedUpdated({
  dateAdded,
  dateModified,
}: {
  dateAdded: DartDateTime;
  dateModified: DartDateTime;
}) {
  return (
    <Box sx={{ px: 3, textAlign: 'end' }} data-testid="book-dates">
      <Typography variant="caption" component="div">
        {t('added_on')}
      </Typography>
      <Typography sx={{ color: 'text.secondary' }} data-testid="date-added">
        {formatDateTime(dateAdded)}
      </Typography>
      {dateAdded.epochMs !== dateModified.epochMs ? (
        <Box sx={{ mt: 1.25 }}>
          <Typography variant="caption" component="div">
            {t('modified_on')}
          </Typography>
          <Typography sx={{ color: 'text.secondary' }} data-testid="date-modified">
            {formatDateTime(dateModified)}
          </Typography>
        </Box>
      ) : null}
    </Box>
  );
}

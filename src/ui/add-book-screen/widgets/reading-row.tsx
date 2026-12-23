// Port of lib/ui/add_book_screen/widgets/reading_row.dart: one captured reading: start date,
// finish date, custom reading time, and a button that removes it. Phones stack the fields; from
// 600 px the two dates sit side by side.
// Addition: a finish date before the start date is flagged while editing (Dart only reported it
// when saving).
import DeleteIcon from '@mui/icons-material/Delete';
import FlagIcon from '@mui/icons-material/Flag';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import { Box, IconButton, Paper, Typography } from '@mui/material';
import type { MouseEvent } from 'react';
import { t } from '../../../core/i18n/en';
import type { Reading } from '../../../model/reading';
import { ab } from '../strings';
import { ReadingTimeField } from './reading-time-field';
import { SetDateButton } from './set-date-button';

export function ReadingRow({
  index,
  reading,
  onStartDate,
  onFinishDate,
  onCustomTime,
  onRemove,
  readOnly = false,
}: {
  index: number;
  reading: Reading;
  onStartDate: (date: Reading['startDate']) => void;
  onFinishDate: (date: Reading['finishDate']) => void;
  onCustomTime: (time: Reading['customReadingTime']) => void;
  onRemove: (event: MouseEvent) => void;
  readOnly?: boolean;
}) {
  const reversed =
    reading.startDate !== null &&
    reading.finishDate !== null &&
    reading.finishDate.isBefore(reading.startDate);
  return (
    <Paper
      variant="outlined"
      data-testid="reading-row"
      sx={{ p: 1.5, borderRadius: 3, display: 'flex', gap: 1, alignItems: 'flex-start' }}
    >
      <Box sx={{ flex: 1, minWidth: 0, display: 'grid', gap: 1.5 }}>
        <Typography variant="subtitle2" component="h3">
          {ab('bookshelf_reading_heading', [index + 1])}
        </Typography>
        <Box
          sx={{
            display: 'grid',
            gap: 1.5,
            gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'repeat(2, minmax(0, 1fr))' },
          }}
        >
          <SetDateButton
            label={t('start_date')}
            icon={<PlayArrowIcon />}
            date={reading.startDate}
            onChange={onStartDate}
            readOnly={readOnly}
            testId="reading-start"
          />
          <SetDateButton
            label={t('finish_date')}
            icon={<FlagIcon />}
            date={reading.finishDate}
            onChange={onFinishDate}
            error={reversed}
            helperText={reversed ? t('finish_date_before_start') : undefined}
            readOnly={readOnly}
            testId="reading-finish"
          />
        </Box>
        <ReadingTimeField
          time={reading.customReadingTime}
          onChange={onCustomTime}
          readOnly={readOnly}
        />
      </Box>
      <IconButton
        aria-label={ab('bookshelf_remove_reading', [index + 1])}
        disabled={readOnly}
        onClick={onRemove}
        data-testid="remove-reading"
      >
        <DeleteIcon />
      </IconButton>
    </Paper>
  );
}

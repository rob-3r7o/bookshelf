// Port of lib/ui/book_screen/widgets/book_status_detail.dart and
// lib/ui/book_screen/widgets/like_button.dart: status box with
// the Start / Finish button, the readings list, "Read N times", and for finished books the rating
// (stars or number, per the rating type preference) with the favourite toggle.
import AutorenewIcon from '@mui/icons-material/Autorenew';
import DoneIcon from '@mui/icons-material/Done';
import FavoriteIcon from '@mui/icons-material/Favorite';
import NotInterestedIcon from '@mui/icons-material/NotInterested';
import TimelapseIcon from '@mui/icons-material/Timelapse';
import { Box, Button, Divider, IconButton, Typography } from '@mui/material';
import type { ReactElement, Ref } from 'react';
import { BookStatus } from '../../core/constants/enums/book-status';
import type { RatingType } from '../../core/constants/enums/rating-type';
import { t, type StringKey } from '../../core/i18n/en';
import type { Book } from '../../model/book';
import { readingLine, readTimesText } from './reading-text';
import { RatingView } from '../common/rating-view';

const STATUS: Record<BookStatus, { icon: ReactElement; text: StringKey }> = {
  [BookStatus.read]: { icon: <DoneIcon />, text: 'book_status_finished' },
  [BookStatus.inProgress]: { icon: <AutorenewIcon />, text: 'book_status_in_progress' },
  [BookStatus.forLater]: { icon: <TimelapseIcon />, text: 'book_status_for_later' },
  [BookStatus.unfinished]: { icon: <NotInterestedIcon />, text: 'book_status_unfinished' },
};

/** The button that changes the status: Finish when in progress, Start from for later/unfinished. */
function changeStatusLabel(status: BookStatus): StringKey | null {
  if (status === BookStatus.inProgress) return 'finish_reading';
  if (status === BookStatus.forLater || status === BookStatus.unfinished) return 'start_reading';
  return null;
}

export function BookStatusDetail({
  book,
  ratingType,
  busy,
  statusRef,
  onChangeStatus,
  onToggleFavourite,
}: {
  book: Book;
  ratingType: RatingType;
  /** A write is running: the buttons are disabled so a double click cannot run it twice. */
  busy: boolean;
  /** The status box takes focus after Start / Finish (their button disappears). */
  statusRef: Ref<HTMLDivElement>;
  onChangeStatus: () => void;
  onToggleFavourite: () => void;
}) {
  const status = STATUS[book.status];
  const changeLabel = changeStatusLabel(book.status);
  const lines = book.readings
    .map((reading) => readingLine(reading))
    .filter((line) => line !== null);
  const timesRead = readTimesText(book.readings);

  return (
    <Box data-testid="book-status-detail">
      <Box sx={{ display: 'flex', gap: 2, alignItems: 'stretch', flexWrap: 'wrap' }}>
        <Box
          ref={statusRef}
          tabIndex={-1}
          role="status"
          data-testid="status-box"
          sx={{
            flex: 1,
            minWidth: 140,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 1,
            px: 1.5,
            py: 1,
            borderRadius: 2.5,
            bgcolor: 'primary.main',
            color: 'primary.contrastText',
            fontWeight: 'bold',
            outlineOffset: 2,
          }}
        >
          {status.icon}
          <span>{t(status.text)}</span>
        </Box>
        {changeLabel !== null ? (
          <Button
            variant="contained"
            color="secondary"
            disabled={busy}
            onClick={onChangeStatus}
            sx={{ borderRadius: 2.5, px: 3, fontWeight: 'bold' }}
            data-testid="change-status"
          >
            {t(changeLabel)}
          </Button>
        ) : null}
      </Box>

      {timesRead !== null ? (
        <Box sx={{ mt: 1.5 }}>
          <Typography variant="body2" sx={{ fontWeight: 'bold' }} data-testid="read-x-times">
            {timesRead}
          </Typography>
          <Divider />
        </Box>
      ) : null}

      {lines.length > 0 ? (
        <Box
          component="ul"
          sx={{ listStyle: 'none', m: 0, mt: timesRead === null ? 1.25 : 0.75, p: 0 }}
          data-testid="readings"
        >
          {lines.map((line, i) => (
            <Typography
              key={i}
              component="li"
              variant="body2"
              data-testid="reading"
              sx={{ py: 0.25, color: 'text.secondary', overflowWrap: 'anywhere' }}
            >
              {line.prefix !== '' ? `${line.prefix} ` : ''}
              <Box component="span" sx={{ color: 'primary.main' }}>
                {line.dates}
              </Box>
              {line.suffix !== '' ? ` ${line.suffix}` : ''}
            </Typography>
          ))}
        </Box>
      ) : null}

      {book.status === BookStatus.read ? (
        <Box sx={{ mt: 2.5 }}>
          <Typography sx={{ fontWeight: 'bold' }}>{t('your_rating')}</Typography>
          <Divider sx={{ mb: 1 }} />
          <Box
            sx={{
              display: 'flex',
              // Large text: the heart goes below the stars, not over them.
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'center',
              columnGap: 1,
            }}
          >
            <RatingView rating={book.rating} type={ratingType} size={34} />
            <IconButton
              aria-label={t('bookshelf_aria_favourite')}
              aria-pressed={book.favourite}
              onClick={onToggleFavourite}
              data-testid="favourite-toggle"
              sx={{ color: book.favourite ? 'primary.main' : 'action.disabled' }}
            >
              <FavoriteIcon fontSize="large" />
            </IconButton>
          </Box>
        </Box>
      ) : null}
    </Box>
  );
}

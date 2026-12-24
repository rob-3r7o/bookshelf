// Port of lib/ui/add_book_screen/widgets/book_rating_bar.dart: five stars with half steps, shown
// only while the status is "finished". The rating is stored x 10 (4.5 stars = 45).
//
// Deviation (decision 5): the rating can be cleared back to "no rating" (Dart could not): click
// the chosen star again, or use the clear button.
import CloseIcon from '@mui/icons-material/Close';
import { Box, IconButton, Rating } from '@mui/material';
import { focusAfter } from '../../common/focus-after';
import { ratingKeyDown } from '../../common/rating-keys';
import { ab } from '../strings';
import { ratingLabels } from '../../common/rating-labels';

export function BookRatingBar({
  rating,
  onChange,
  onClear,
  readOnly = false,
}: {
  /** Stored value (stars x 10) or null. */
  rating: number | null;
  /** Stars, 0.5 steps. */
  onChange: (stars: number) => void;
  onClear: () => void;
  readOnly?: boolean;
}) {
  return (
    <Box
      data-testid="rating-bar"
      sx={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'center',
        bgcolor: 'action.hover',
        borderRadius: 3,
        py: 0.5,
        px: 1,
        minHeight: 60,
      }}
    >
      <Rating
        {...ratingLabels()}
        name="book-rating"
        value={rating === null ? null : rating / 10}
        precision={0.5}
        size="large"
        readOnly={readOnly}
        sx={{ fontSize: 42, '& .MuiRating-icon': { px: 0.25 } }}
        onChange={(_, value) => (value === null ? onClear() : onChange(value))}
        onKeyDown={ratingKeyDown(0.5, onChange)}
      />
      <IconButton
        aria-label={ab('bookshelf_clear_rating')}
        disabled={rating === null || readOnly}
        onClick={(e) => {
          // The choice "no rating", which is now the chosen one.
          const none = e.currentTarget.parentElement?.querySelector<HTMLElement>('input[value=""]');
          onClear();
          focusAfter(e, none);
        }}
        sx={{ ml: 0.5 }}
      >
        <CloseIcon />
      </IconButton>
    </Box>
  );
}

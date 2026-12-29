// Port of lib/ui/book_screen/widgets/quick_rating_dialog.dart and
// lib/ui/book_screen/widgets/quick_rating.dart: the dialog shown by "Finish". Skip finishes without
// touching the rating (decision 5: Dart's `copyWith(rating: null)` kept it); Save finishes with the
// chosen rating (nothing chosen = same as Skip). Esc or a click outside cancels: the book stays in
// progress (deviation: Dart finished the book when the dialog was dismissed). The rating can be any
// tenth of a star (common/rating-input.tsx); the dialog is loaded when it is first shown.
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Typography,
} from '@mui/material';
import { useId, useRef, useState } from 'react';
import { t } from '../../core/i18n/en';
import { tr } from '../../core/i18n/rating';
import { RatingInput, type RatingInputHandle } from '../common/rating-input';
import { formatRating } from '../common/rating-text';

export function QuickRatingDialog({
  previous,
  onCancel,
  onFinish,
}: {
  /** The book's rating from before, stars x 10. */
  previous: number | null;
  onCancel: () => void;
  /** `rating` is stored units (stars x 10), or null to keep the book's rating. */
  onFinish: (rating: number | null) => void;
}) {
  const [rating, setRating] = useState<number | null>(null);
  const input = useRef<RatingInputHandle>(null);
  const titleId = useId();
  return (
    <Dialog
      open
      onClose={onCancel}
      aria-labelledby={titleId}
      fullWidth
      maxWidth="xs"
      // Narrow margins: five stars of 48 px have to fit a small phone.
      slotProps={{ paper: { sx: { m: 2, width: 'calc(100% - 32px)' } } }}
    >
      <DialogTitle id={titleId} sx={{ px: 2, overflowWrap: 'anywhere' }}>
        {t('rate_book')}
      </DialogTitle>
      <DialogContent sx={{ px: 2 }}>
        {previous !== null ? (
          <Typography
            variant="body2"
            color="text.secondary"
            sx={{ textAlign: 'center', mb: 1.5, overflowWrap: 'anywhere' }}
          >
            {tr('bookshelf_rating_previous', [formatRating(previous)])}
          </Typography>
        ) : null}
        <RatingInput ref={input} value={rating} onChange={setRating} reset />
      </DialogContent>
      <DialogActions
        sx={{ px: 2, pb: 2, flexWrap: 'wrap', gap: 1, '& > *': { m: 0, minHeight: 44 } }}
      >
        <Button variant="outlined" onClick={() => onFinish(null)}>
          {t('skip')}
        </Button>
        <Button
          variant="contained"
          onClick={() => {
            const chosen = input.current?.settle();
            if (chosen !== undefined) onFinish(chosen);
          }}
        >
          {t('save')}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

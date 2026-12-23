// Port of lib/ui/book_screen/widgets/quick_rating_dialog.dart and
// lib/ui/book_screen/widgets/quick_rating.dart: the dialog
// shown by "Finish". MUI Rating with half stars (arrow keys work). Skip finishes without touching
// the rating (decision 5: Dart's `copyWith(rating: null)` kept it); Save finishes with the chosen
// rating (nothing chosen = same as Skip). Esc or a click outside cancels: the book stays in
// progress (deviation: Dart finished the book when the dialog was dismissed).
import StarIcon from '@mui/icons-material/Star';
import { Button, Dialog, DialogActions, DialogContent, DialogTitle, Rating } from '@mui/material';
import { useId, useState } from 'react';
import { t } from '../../core/i18n/en';
import { ratingKeyDown } from '../common/rating-keys';
import { ratingLabels } from '../common/rating-labels';

export function QuickRatingDialog({
  onCancel,
  onFinish,
}: {
  onCancel: () => void;
  /** `rating` is stored units (stars x 10), or null to keep the book's rating. */
  onFinish: (rating: number | null) => void;
}) {
  const [stars, setStars] = useState<number | null>(null);
  const titleId = useId();
  return (
    <Dialog open onClose={onCancel} aria-labelledby={titleId} fullWidth maxWidth="xs">
      <DialogTitle id={titleId}>{t('rate_book')}</DialogTitle>
      <DialogContent sx={{ display: 'flex', justifyContent: 'center', py: 3 }}>
        <Rating
          {...ratingLabels()}
          name="quick-rating"
          value={stars}
          precision={0.5}
          size="large"
          sx={{ fontSize: 40, color: 'primary.main' }}
          emptyIcon={<StarIcon fontSize="inherit" sx={{ color: 'action.disabledBackground' }} />}
          onChange={(_, value) => setStars(value)}
          onKeyDown={ratingKeyDown(0.5, setStars)}
        />
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button variant="outlined" onClick={() => onFinish(null)}>
          {t('skip')}
        </Button>
        <Button variant="contained" onClick={() => onFinish(stars ? Math.round(stars * 10) : null)}>
          {t('save')}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

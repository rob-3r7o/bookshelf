// Port of lib/ui/add_book_screen/widgets/book_rating_bar.dart: the rating in the form, shown only
// while the status is "finished". Stored x 10 (4.5 stars = 45).
//
// Deviations: any tenth of a star can be set (Dart: halves), see common/rating-input.tsx; and the
// rating can be cleared back to "no rating" (decision 5: Dart could not).
import { Box } from '@mui/material';
import type { Ref } from 'react';
import { RatingInput, type RatingInputHandle } from '../../common/rating-input';

export function BookRatingBar({
  rating,
  onChange,
  readOnly,
  ref,
}: {
  /** Stored value (stars x 10) or null. */
  rating: number | null;
  onChange: (tenths: number | null) => void;
  readOnly: boolean;
  ref: Ref<RatingInputHandle>;
}) {
  return (
    <Box data-testid="rating-bar" sx={{ bgcolor: 'action.hover', borderRadius: 3, p: 1 }}>
      <RatingInput ref={ref} value={rating} onChange={onChange} readOnly={readOnly} />
    </Box>
  );
}

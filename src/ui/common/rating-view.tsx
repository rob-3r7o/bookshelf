// A book's rating as it is shown: stars filled to the tenth with the number beside them, or the
// number and one star, as the reader chose in the settings. Cards, the book page, Discover.
import StarIcon from '@mui/icons-material/Star';
import { Box, Typography } from '@mui/material';
import type { ReactNode } from 'react';
import { RatingType } from '../../core/constants/enums/rating-type';
import { formatRating, ratingText } from './rating-text';

/** The quiet empty star of a rating that is only shown. */
const passive = <StarIcon fontSize="inherit" sx={{ color: 'action.disabledBackground' }} />;

/** One star filled to `tenths` of it: 0 or less is empty, 10 or more is full. */
export function Star({ tenths, empty = passive }: { tenths: number; empty?: ReactNode }) {
  // The drawn star is 20 of the icon's 24 units wide: a part is measured on the star itself.
  const width = tenths <= 0 ? 0 : tenths >= 10 ? 100 : ((tenths + 1) * 100) / 12;
  return (
    <Box component="span" sx={{ position: 'relative', display: 'flex' }}>
      {empty}
      <Box
        component="span"
        data-fill={width}
        sx={{
          position: 'absolute',
          top: 0,
          bottom: 0,
          left: 0,
          display: 'flex',
          overflow: 'hidden',
        }}
        style={{ width: `${width}%` }}
      >
        <StarIcon fontSize="inherit" sx={{ flexShrink: 0 }} />
      </Box>
    </Box>
  );
}

export function RatingView({
  rating,
  type,
  size,
}: {
  /** Stars x 10, or null. */
  rating: number | null;
  type: RatingType;
  /** Of a star, in px. */
  size: number;
}) {
  const large = size > 24;
  const asNumber = type === RatingType.number;
  const number = (
    <Typography
      component="span"
      dir="ltr"
      variant={large ? 'h6' : 'body2'}
      sx={large ? { fontWeight: 'bold' } : undefined}
    >
      {rating === null ? '—' : formatRating(rating)}
    </Typography>
  );
  return (
    <Box
      role="img"
      aria-label={ratingText(rating)}
      data-testid={asNumber ? 'rating-number' : 'rating-stars'}
      sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: large ? 1 : 0.5 }}
    >
      {asNumber ? (
        <>
          {number}
          {/* No full star beside "—": it would look like a rating. */}
          {rating === null ? null : (
            <StarIcon sx={{ fontSize: large ? 20 : size - 4, color: 'primary.main' }} />
          )}
        </>
      ) : (
        <>
          <Box component="span" sx={{ display: 'flex', fontSize: size, color: 'primary.main' }}>
            {[0, 10, 20, 30, 40].map((from) => (
              <Star key={from} tenths={(rating ?? 0) - from} />
            ))}
          </Box>
          {rating === null ? null : number}
        </>
      )}
    </Box>
  );
}

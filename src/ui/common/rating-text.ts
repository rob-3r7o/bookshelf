// A rating (stored as stars x 10) in words and figures. Cards need it, so it is in the app's first
// script: what is typed is read by parse-rating.ts, which is loaded with the control.
import { t } from '../../core/i18n/en';

/** One decimal in the app's language ("3,7" in Italian), with the digits of the rest of the app. */
export const formatRating = (tenths: number): string =>
  (tenths / 10).toLocaleString(`${document.documentElement.lang || 'en'}-u-nu-latn`, {
    minimumFractionDigits: 1,
  });

/** What screen readers hear: "3.7 out of 5" or "Not rated". */
export const ratingText = (rating: number | null): string =>
  rating === null
    ? t('bookshelf_rating_none')
    : t('bookshelf_rating_of_five', [formatRating(rating)]);

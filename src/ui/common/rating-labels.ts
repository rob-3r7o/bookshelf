import { t } from '../../core/i18n/en';

/** What screen readers say for a `<Rating>`; MUI's own words are English only. */
export const ratingLabels = () => ({
  getLabelText: (stars: number) =>
    stars === 1 ? t('bookshelf_rating_star') : t('bookshelf_rating_stars', [stars]),
  emptyLabelText: t('bookshelf_rating_none'),
});

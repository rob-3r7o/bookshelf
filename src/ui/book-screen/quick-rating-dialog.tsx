// Port of lib/ui/book_screen/widgets/quick_rating_dialog.dart and
// lib/ui/book_screen/widgets/quick_rating.dart: the dialog shown by "Finish". Skip finishes without
// touching the rating (decision 5: Dart's `copyWith(rating: null)` kept it); Save finishes with the
// chosen rating (nothing chosen = same as Skip). Esc or a click outside cancels: the book stays in
// progress (deviation: Dart finished the book when the dialog was dismissed). The rating can be any
// tenth of a star (common/rating-input.tsx). The book screen loads this file for a book in
// progress.
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Typography,
} from '@mui/material';
import { useCallback, useId, useRef, useState } from 'react';
import { t } from '../../core/i18n/en';
import { tr } from '../../core/i18n/rating';
import { openEditor } from '../../logic/open-editors';
import { RatingInput, type RatingInputHandle } from '../common/rating-input';
import { formatRating } from '../common/rating-text';
import { useOpenEditor } from '../common/use-open-editor';

export function QuickRatingDialog({
  previous,
  onCancel,
  onFinish,
}: {
  /** The book's rating from before, stars x 10. */
  previous: number | null;
  onCancel: () => void;
  /** `rating` is stored units (stars x 10), or null to keep the book's rating. Ends when it is saved. */
  onFinish: (rating: number | null) => Promise<unknown>;
}) {
  useOpenEditor();
  /** The dialog closes at once, but what was chosen is not saved yet. */
  const finish = (chosen: number | null) => void onFinish(chosen).finally(openEditor());
  const [rating, setRating] = useState<number | null>(null);
  const input = useRef<RatingInputHandle>(null);
  const titleId = useId();
  // Large text: everything above the buttons scrolls, with a line over them while it does.
  const [scrolls, setScrolls] = useState(false);
  const watch = useCallback((content: HTMLElement | null) => {
    if (!content || typeof ResizeObserver === 'undefined') return undefined;
    const sizes = new ResizeObserver(() => setScrolls(content.scrollHeight > content.clientHeight));
    sizes.observe(content);
    sizes.observe(content.firstElementChild!);
    return () => sizes.disconnect();
  }, []);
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
      <DialogContent ref={watch} sx={{ px: 2, pt: 2 }}>
        <div>
          <DialogTitle id={titleId} sx={{ p: 0, mb: 2, overflowWrap: 'anywhere' }}>
            {t('rate_book')}
          </DialogTitle>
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
        </div>
      </DialogContent>
      <DialogActions
        data-testid="rating-actions"
        sx={{
          px: 2,
          py: 1.5,
          flexWrap: 'wrap',
          gap: 1,
          borderTop: 1,
          borderColor: scrolls ? 'divider' : 'transparent',
          '& > *': { m: 0, minHeight: 44 },
        }}
      >
        <Button variant="outlined" onClick={() => finish(null)}>
          {t('skip')}
        </Button>
        <Button
          variant="contained"
          onClick={() => {
            const chosen = input.current?.settle();
            if (chosen !== undefined) finish(chosen);
          }}
        >
          {t('save')}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

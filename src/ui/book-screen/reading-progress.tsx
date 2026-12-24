// The progress part of the status card, for a book in progress: where the reader is, when the book
// will probably be finished, and the button that opens the dialog (plans/phase-9.md contract 4).
import { Box, Button, Typography } from '@mui/material';
import { lazy, Suspense, useState } from 'react';
import { BookStatus } from '../../core/constants/enums/book-status';
import { formatDate } from '../../core/i18n/dates';
import { t } from '../../core/i18n/en';
import { estimatedFinish, readingPosition } from '../../logic/progress';
import type { Book } from '../../model/book';
import { DialogLoadError, loadScreen } from '../app-shell/screen-load-error';
import { ProgressLine } from '../common/progress-line';
import { isolate } from '../common/rtl';

// Gone after an update of the app: the page is then loaded again, as for a screen.
const ProgressDialog = lazy(async () => ({
  default: (await loadScreen(() => import('./progress-dialog'), DialogLoadError)).ProgressDialog,
}));

export interface ProgressNow {
  unit: 'page' | 'percent';
  value: number;
}

export function ReadingProgress({
  book,
  busy,
  onSave,
  onEnd,
}: {
  book: Book;
  busy: boolean;
  /** False when it could not be saved. */
  onSave: (now: ProgressNow) => Promise<boolean>;
  /** The last page, or 100 percent, was saved. */
  onEnd: () => void;
}) {
  const [open, setOpen] = useState(false);
  if (book.status !== BookStatus.inProgress) return null;
  const estimate = estimatedFinish(book, new Date());
  return (
    <Box sx={{ mt: 2 }} data-testid="reading-progress">
      {/* Read out when it changes. */}
      <Box role="status">
        <ProgressLine book={book} />
        {estimate !== null ? (
          <Typography
            variant="body2"
            color="text.secondary"
            sx={{ mt: 0.75 }}
            data-testid="progress-estimate"
          >
            {t('bookshelf_progress_estimate', [isolate(formatDate(estimate))])}
          </Typography>
        ) : null}
      </Box>
      <Button
        disabled={busy}
        onClick={() => setOpen(true)}
        sx={{ mt: 0.5, ml: -1 }}
        data-testid="update-progress"
      >
        {t(readingPosition(book) === null ? 'bookshelf_progress_add' : 'bookshelf_progress_update')}
      </Button>
      {open ? (
        <Suspense fallback={null}>
          <ProgressDialog
            book={book}
            onClose={() => setOpen(false)}
            onSave={async (now, atEnd) => {
              // Closed when the button can take the focus again; open with what was typed if it failed.
              if (!(await onSave(now))) return;
              setOpen(false);
              if (atEnd) onEnd();
            }}
          />
        </Suspense>
      ) : null}
    </Box>
  );
}

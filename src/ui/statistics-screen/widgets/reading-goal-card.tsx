// Port of lib/ui/statistics_screen/widgets/reading_goal_card.dart, with
// Statistics._buildReadingGoal/_setChallenge.
import { Add, Remove } from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  IconButton,
  LinearProgress,
  TextField,
  Typography,
} from '@mui/material';
import { useEffect, useRef, useState } from 'react';
import { t } from '../../../core/i18n/en';
import type { ChallengeSnapshot } from '../../../logic/bloc/challenge-bloc/challenge-storage';
import type { StatisticsPeriod } from '../../../logic/statistics/compute-statistics';
import { goalPace } from '../../../logic/statistics/goal-pace';
import { useAppLibrary, useAppStores } from '../../app-shell/app-stores';
import { displayGoal, parseGoalInput, stepGoalInput } from './goal-editor';

interface Draft {
  generation: number;
  snapshot: ChallengeSnapshot;
  books: string;
  pages: string;
  usePages: boolean;
}

export function ReadingGoalCard({
  year,
  period,
  today = null,
  snapshot,
  generation,
  onEditStart,
  onEditEnd,
}: {
  year: number;
  period: StatisticsPeriod;
  /** For the pace; null when `year` is not the current one. */
  today?: Date | null;
  snapshot: ChallengeSnapshot;
  generation: number;
  onEditStart?: () => void;
  onEditEnd?: () => void;
}) {
  const lib = useAppLibrary();
  const stores = useAppStores();
  const goal = snapshot.challenges.find((entry) => entry.year === year);
  const booksTarget = displayGoal(goal?.books ?? null);
  const pagesTarget = displayGoal(goal?.pages ?? null);
  const [draftState, setDraft] = useState<Draft | null>(null);
  const draft = draftState?.generation === generation ? draftState : null;
  const stale = draftState !== null && draft === null;
  const [confirm, setConfirm] = useState(false);
  const [dialogActive, setDialogActive] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<'conflict' | 'failure' | null>(null);
  const [attempted, setAttempted] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef(false);
  // The write and the dialog exit can finish in either order. Wait for both
  // before focusing the newly mounted trigger outside the modal.
  useEffect(() => {
    if (!draft && !dialogActive && returnFocus.current && trigger.current) {
      returnFocus.current = false;
      trigger.current.focus();
    }
  }, [draft, dialogActive]);
  const open = () => {
    onEditStart?.();
    setDraft({
      generation,
      snapshot,
      books: booksTarget?.toString() ?? '',
      pages: pagesTarget?.toString() ?? '',
      usePages: pagesTarget !== null,
    });
    setAttempted(false);
    setMessage(null);
  };
  const close = () => {
    returnFocus.current = true;
    onEditEnd?.();
    setDraft(null);
    setConfirm(false);
    setMessage(null);
  };
  const booksValue = draft ? parseGoalInput(draft.books) : null;
  const pagesValue = draft?.usePages ? parseGoalInput(draft.pages) : null;
  const booksInvalid = booksValue === 'invalid';
  const pagesInvalid = pagesValue === 'invalid';
  const save = async () => {
    if (!draft || pending) return;
    setAttempted(true);
    if (booksInvalid || pagesInvalid) return;
    if (
      draft.snapshot.raw !== snapshot.raw ||
      draft.snapshot.coversGeneration !== snapshot.coversGeneration
    ) {
      setConfirm(false);
      setMessage('conflict');
      return;
    }
    const books = booksValue;
    const pages = pagesValue;
    if (books === booksTarget && pages === pagesTarget) {
      close();
      return;
    }
    if ((booksTarget !== null || pagesTarget !== null) && !confirm) {
      setConfirm(true);
      return;
    }
    setPending(true);
    setConfirm(false);
    try {
      const result = await lib.challenges.changeIfUnchanged(year, books, pages, draft.snapshot);
      if (result === 'conflict') {
        setMessage('conflict');
      } else {
        close();
      }
    } catch {
      setMessage('failure');
    } finally {
      setPending(false);
    }
  };
  const reload = async () => {
    await stores.challenges.getState().load();
    if (stores.challenges.getState().status === 'ready') close();
  };
  const paceText = (actual: number, target: number): string | null => {
    if (today === null || actual >= target) return null;
    const pace = goalPace(actual, target, today);
    if (pace === 0) return t('bookshelf_goal_on_schedule');
    return t(pace > 0 ? 'bookshelf_goal_ahead' : 'bookshelf_goal_behind', [
      Math.abs(pace),
      actual - pace,
    ]);
  };
  const progress = (actual: number, target: number, label: string) => (
    <Box sx={{ minWidth: 0, mt: 1 }}>
      <Typography sx={{ overflowWrap: 'anywhere' }}>
        {label}: {t('bookshelf_goal_progress', [actual, target])}
        {actual >= target ? ` · ${t('bookshelf_goal_attained')}` : ''}
      </Typography>
      <Typography>
        {t('bookshelf_goal_percentage', [
          Math.floor(Math.max(0, Math.min(100, (actual / target) * 100))),
        ])}
      </Typography>
      <LinearProgress
        variant="determinate"
        value={Math.max(0, Math.min(100, (actual / target) * 100))}
        aria-label={label}
        aria-valuetext={t('bookshelf_goal_progress', [actual, target])}
      />
      {paceText(actual, target) && (
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
          {paceText(actual, target)}
        </Typography>
      )}
    </Box>
  );
  return (
    <Card variant="outlined" sx={{ mb: 2, minWidth: 0 }}>
      <CardContent>
        <Typography component="h2" variant="h6">
          {t('reading_goal')} — {year}
        </Typography>
        {booksTarget !== null &&
          progress(period.metrics.finishedBooks, booksTarget, t('books_challenge'))}
        {pagesTarget !== null &&
          progress(period.metrics.finishedPages, pagesTarget, t('pages_challenge'))}
        {(stale || (message === 'conflict' && !draft)) && (
          <Alert severity="warning">{t('bookshelf_goal_restored_conflict')}</Alert>
        )}
        {stale ? (
          <Button onClick={() => void reload()}>{t('bookshelf_stats_retry')}</Button>
        ) : !draft ? (
          <Button ref={trigger} onClick={open} sx={{ mt: 1 }}>
            {t(
              booksTarget !== null || pagesTarget !== null
                ? 'bookshelf_goal_edit'
                : 'bookshelf_goal_set',
            )}
          </Button>
        ) : (
          <Box sx={{ display: 'grid', gap: 2, mt: 2, minWidth: 0 }}>
            {message && (
              <Alert severity="error">
                {t(
                  message === 'conflict'
                    ? 'bookshelf_goal_restored_conflict'
                    : 'bookshelf_goal_save_failed',
                )}
              </Alert>
            )}
            <Box sx={{ display: 'flex', alignItems: 'start', gap: 0.5, minWidth: 0 }}>
              <TextField
                // Takes the place of the button that was pressed.
                autoFocus
                disabled={pending}
                label={t('books_challenge')}
                value={draft.books}
                onChange={(event) => setDraft({ ...draft, books: event.target.value })}
                slotProps={{
                  htmlInput: {
                    inputMode: 'numeric',
                    dir: 'ltr',
                    'aria-describedby': attempted && booksInvalid ? 'goal-books-error' : undefined,
                  },
                }}
                error={attempted && booksInvalid}
                helperText={
                  attempted && booksInvalid ? (
                    <span id="goal-books-error">{t('bookshelf_goal_valid_range')}</span>
                  ) : undefined
                }
                sx={{ minWidth: 0, flex: 1 }}
              />
              <IconButton
                disabled={pending}
                aria-label={t('bookshelf_goal_decrease_books')}
                onClick={() => setDraft({ ...draft, books: stepGoalInput(draft.books, -1) })}
              >
                <Remove />
              </IconButton>
              <IconButton
                disabled={pending}
                aria-label={t('bookshelf_goal_increase_books')}
                onClick={() => setDraft({ ...draft, books: stepGoalInput(draft.books, 1) })}
              >
                <Add />
              </IconButton>
            </Box>
            <FormControlLabel
              control={
                <Checkbox
                  disabled={pending}
                  checked={draft.usePages}
                  onChange={(event) => setDraft({ ...draft, usePages: event.target.checked })}
                />
              }
              label={t('add_pages_goal')}
            />
            {draft.usePages && (
              <Box sx={{ display: 'flex', alignItems: 'start', gap: 0.5, minWidth: 0 }}>
                <TextField
                  disabled={pending}
                  label={t('pages_challenge')}
                  value={draft.pages}
                  onChange={(event) => setDraft({ ...draft, pages: event.target.value })}
                  slotProps={{
                    htmlInput: {
                      inputMode: 'numeric',
                      dir: 'ltr',
                      'aria-describedby':
                        attempted && pagesInvalid ? 'goal-pages-error' : undefined,
                    },
                  }}
                  error={attempted && pagesInvalid}
                  helperText={
                    attempted && pagesInvalid ? (
                      <span id="goal-pages-error">{t('bookshelf_goal_valid_range')}</span>
                    ) : undefined
                  }
                  sx={{ minWidth: 0, flex: 1 }}
                />
                <IconButton
                  disabled={pending}
                  aria-label={t('bookshelf_goal_decrease_pages')}
                  onClick={() => setDraft({ ...draft, pages: stepGoalInput(draft.pages, -500) })}
                >
                  <Remove />
                </IconButton>
                <IconButton
                  disabled={pending}
                  aria-label={t('bookshelf_goal_increase_pages')}
                  onClick={() => setDraft({ ...draft, pages: stepGoalInput(draft.pages, 500) })}
                >
                  <Add />
                </IconButton>
              </Box>
            )}
            <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
              <Button onClick={close} disabled={pending}>
                {t('cancel')}
              </Button>
              {message === 'conflict' ? (
                <Button onClick={() => void reload()}>{t('bookshelf_stats_retry')}</Button>
              ) : (
                <Button variant="contained" onClick={() => void save()} disabled={pending}>
                  {t('save')}
                </Button>
              )}
            </Box>
          </Box>
        )}
      </CardContent>
      <Dialog
        open={confirm && !stale}
        onTransitionEnter={() => setDialogActive(true)}
        onTransitionExited={() => setDialogActive(false)}
        onClose={() => setConfirm(false)}
        aria-labelledby="goal-confirm-title"
      >
        <DialogTitle id="goal-confirm-title">{t('are_you_sure')}</DialogTitle>
        <DialogContent>{t('reading_goal_change_warning')}</DialogContent>
        <DialogActions>
          <Button autoFocus onClick={() => setConfirm(false)}>
            {t('no')}
          </Button>
          <Button onClick={() => void save()} disabled={pending}>
            {t('yes')}
          </Button>
        </DialogActions>
      </Dialog>
    </Card>
  );
}

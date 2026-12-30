// Port of lib/ui/statistics_screen/widgets/reading_goal_card.dart, with
// Statistics._buildReadingGoal/_setChallenge. Monthly goals are Bookshelf's own.
import Add from '@mui/icons-material/Add';
import Remove from '@mui/icons-material/Remove';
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
import { tallyMonths } from '../../../logic/statistics/monthly-goal';
import { useAppLibrary, useAppStores } from '../../app-shell/app-stores';
import { useOpenEditor } from '../../common/use-open-editor';
import { displayGoal, parseGoalInput, stepGoalInput } from './goal-editor';
import { monthName } from './monthly-chart-data';

interface Draft {
  generation: number;
  snapshot: ChallengeSnapshot;
  books: string;
  pages: string;
  usePages: boolean;
  monthBooks: string;
  monthPages: string;
  useMonthly: boolean;
}

/** A target, with buttons that count it down and up by `step`. An empty field is no goal. */
function GoalField({
  name,
  label,
  decrease,
  increase,
  step,
  value,
  onChange,
  error,
  disabled,
  autoFocus,
}: {
  /** Makes the id of the error message. */
  name: string;
  label: string;
  decrease: string;
  increase: string;
  step: number;
  value: string;
  onChange: (value: string) => void;
  error: boolean;
  disabled: boolean;
  autoFocus?: boolean;
}) {
  const errorId = `goal-${name}-error`;
  return (
    // On the narrowest screens and with large text the buttons go below: the label keeps its room.
    <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'start', gap: 0.5, minWidth: 0 }}>
      <TextField
        autoFocus={autoFocus}
        disabled={disabled}
        label={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        slotProps={{
          htmlInput: {
            inputMode: 'numeric',
            dir: 'ltr',
            'aria-describedby': error ? errorId : undefined,
          },
        }}
        error={error}
        helperText={error ? <span id={errorId}>{t('bookshelf_goal_valid_range')}</span> : undefined}
        sx={{ minWidth: 0, flex: '1 1 12rem' }}
      />
      <Box sx={{ display: 'flex', gap: 0.5 }}>
        <IconButton
          disabled={disabled}
          aria-label={decrease}
          onClick={() => onChange(stepGoalInput(value, -step))}
        >
          <Remove />
        </IconButton>
        <IconButton
          disabled={disabled}
          aria-label={increase}
          onClick={() => onChange(stepGoalInput(value, step))}
        >
          <Add />
        </IconButton>
      </Box>
    </Box>
  );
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
  /** For the pace and the months of the monthly goals; without it neither is shown. */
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
  const monthBooksTarget = goal?.monthly?.books ?? null;
  const monthPagesTarget = goal?.monthly?.pages ?? null;
  const hasMonthly = monthBooksTarget !== null || monthPagesTarget !== null;
  const hasGoal = booksTarget !== null || pagesTarget !== null || hasMonthly;
  const [draftState, setDraft] = useState<Draft | null>(null);
  const draft = draftState?.generation === generation ? draftState : null;
  const stale = draftState !== null && draft === null;
  useOpenEditor(draft !== null);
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
      monthBooks: monthBooksTarget?.toString() ?? '',
      monthPages: monthPagesTarget?.toString() ?? '',
      useMonthly: hasMonthly,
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
  const monthBooksValue = draft?.useMonthly ? parseGoalInput(draft.monthBooks) : null;
  const monthPagesValue = draft?.useMonthly ? parseGoalInput(draft.monthPages) : null;
  const save = async () => {
    if (!draft || pending) return;
    setAttempted(true);
    if (
      booksValue === 'invalid' ||
      pagesValue === 'invalid' ||
      monthBooksValue === 'invalid' ||
      monthPagesValue === 'invalid'
    )
      return;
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
    const monthly = { books: monthBooksValue, pages: monthPagesValue };
    if (
      books === booksTarget &&
      pages === pagesTarget &&
      monthly.books === monthBooksTarget &&
      monthly.pages === monthPagesTarget
    ) {
      close();
      return;
    }
    if (hasGoal && !confirm) {
      setConfirm(true);
      return;
    }
    setPending(true);
    setConfirm(false);
    try {
      const result = await lib.challenges.changeIfUnchanged(
        year,
        books,
        pages,
        draft.snapshot,
        monthly,
      );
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
  const isCurrentYear = today !== null && today.getFullYear() === year;
  const paceText = (actual: number, target: number): string | null => {
    if (!isCurrentYear || actual >= target) return null;
    const pace = goalPace(actual, target, today);
    if (pace === 0) return t('bookshelf_goal_on_schedule');
    return t(pace > 0 ? 'bookshelf_goal_ahead' : 'bookshelf_goal_behind', [
      Math.abs(pace),
      actual - pace,
    ]);
  };
  const progress = (actual: number, target: number, label: string, pace: string | null = null) => (
    <Box key={label} sx={{ minWidth: 0, mt: 1 }}>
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
      {pace && (
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
          {pace}
        </Typography>
      )}
    </Box>
  );
  // Each monthly goal that is set, against the months of this year.
  const monthlyGoals =
    today === null
      ? []
      : (
          [
            [
              monthBooksTarget,
              period.booksByMonth.all,
              'bookshelf_goal_month_books',
              'bookshelf_goal_months_books',
            ],
            [
              monthPagesTarget,
              period.pagesByMonth.all,
              'bookshelf_goal_month_pages',
              'bookshelf_goal_months_pages',
            ],
          ] as const
        ).flatMap(([target, byMonth, label, summary]) =>
          target === null
            ? []
            : [{ target, label, summary, ...tallyMonths(byMonth, target, year, today) }],
        );
  return (
    <Card variant="outlined" sx={{ mb: 2, minWidth: 0 }}>
      <CardContent>
        <Typography component="h2" variant="h6">
          {t('reading_goal')} — {year}
        </Typography>
        {booksTarget !== null &&
          progress(
            period.metrics.finishedBooks,
            booksTarget,
            t('books_challenge'),
            paceText(period.metrics.finishedBooks, booksTarget),
          )}
        {pagesTarget !== null &&
          progress(
            period.metrics.finishedPages,
            pagesTarget,
            t('pages_challenge'),
            paceText(period.metrics.finishedPages, pagesTarget),
          )}
        {isCurrentYear && monthlyGoals.length > 0 && (
          <>
            <Typography component="h3" variant="subtitle1" sx={{ mt: 2 }}>
              {t('bookshelf_goal_month_title', [monthName(today.getMonth())])}
            </Typography>
            {monthlyGoals.map((m) => progress(m.running!, m.target, t(m.label)))}
          </>
        )}
        {monthlyGoals.map(
          (m) =>
            // Nothing to say yet: "0 of 0".
            m.months > 0 && (
              <Typography key={m.summary} sx={{ mt: 1, overflowWrap: 'anywhere' }}>
                {t(m.summary, [m.reached, m.months])}
              </Typography>
            ),
        )}
        {(stale || (message === 'conflict' && !draft)) && (
          <Alert severity="warning">{t('bookshelf_goal_restored_conflict')}</Alert>
        )}
        {stale ? (
          <Button onClick={() => void reload()}>{t('bookshelf_stats_retry')}</Button>
        ) : !draft ? (
          <Button ref={trigger} onClick={open} sx={{ mt: 1 }}>
            {t(hasGoal ? 'bookshelf_goal_edit' : 'bookshelf_goal_set')}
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
            <GoalField
              name="books"
              // Takes the place of the button that was pressed.
              autoFocus
              label={t('books_challenge')}
              decrease={t('bookshelf_goal_decrease_books')}
              increase={t('bookshelf_goal_increase_books')}
              step={1}
              value={draft.books}
              onChange={(books) => setDraft({ ...draft, books })}
              error={attempted && booksValue === 'invalid'}
              disabled={pending}
            />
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
              <GoalField
                name="pages"
                label={t('pages_challenge')}
                decrease={t('bookshelf_goal_decrease_pages')}
                increase={t('bookshelf_goal_increase_pages')}
                step={500}
                value={draft.pages}
                onChange={(pages) => setDraft({ ...draft, pages })}
                error={attempted && pagesValue === 'invalid'}
                disabled={pending}
              />
            )}
            <FormControlLabel
              control={
                <Checkbox
                  disabled={pending}
                  checked={draft.useMonthly}
                  onChange={(event) => setDraft({ ...draft, useMonthly: event.target.checked })}
                />
              }
              label={t('bookshelf_goal_add_monthly')}
            />
            {draft.useMonthly && (
              <>
                <GoalField
                  name="month-books"
                  label={t('bookshelf_goal_books_a_month')}
                  decrease={t('bookshelf_goal_decrease_monthly_books')}
                  increase={t('bookshelf_goal_increase_monthly_books')}
                  step={1}
                  value={draft.monthBooks}
                  onChange={(monthBooks) => setDraft({ ...draft, monthBooks })}
                  error={attempted && monthBooksValue === 'invalid'}
                  disabled={pending}
                />
                <GoalField
                  name="month-pages"
                  label={t('bookshelf_goal_pages_a_month')}
                  decrease={t('bookshelf_goal_decrease_monthly_pages')}
                  increase={t('bookshelf_goal_increase_monthly_pages')}
                  step={100}
                  value={draft.monthPages}
                  onChange={(monthPages) => setDraft({ ...draft, monthPages })}
                  error={attempted && monthPagesValue === 'invalid'}
                  disabled={pending}
                />
              </>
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

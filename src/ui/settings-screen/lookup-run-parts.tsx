// What the screens of a run that asks Open Library book by book share: "Download missing covers", which
// it was written for, and "Find missing genres": what the run says, its counts and its buttons. No Dart
// counterpart.
import { Box, Button, LinearProgress, Stack, Typography } from '@mui/material';
import { useEffect, useState, type RefCallback } from 'react';
import { Link } from 'react-router';
import type { StoreApi } from 'zustand/vanilla';
import { t } from '../../core/i18n/en';
import type { LookupProgress } from '../../logic/lookup-run';
import { isActive, type LookupRunState } from '../../logic/lookup-run-store';
import { paths } from '../app-shell/routes';
import { statusText, type RunTexts } from './run-texts';
import { waitingSx } from './waiting-sx';

type Progress = Readonly<LookupProgress>;

const minutesAndSeconds = (ms: number) => {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};

/** By the clock, not by counting ticks: timers stop while a phone sleeps. */
function Countdown({ until }: { until: number }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, []);
  return t('bookshelf_covers_waiting', [minutesAndSeconds(until - now)]);
}

function Counts({
  progress,
  texts,
  withRemaining,
}: {
  progress: Progress;
  texts: RunTexts;
  withRemaining: boolean;
}) {
  const { done, total, found, notFound, skipped, failed } = progress;
  return (
    <Box data-testid="covers-counts" sx={{ mt: 1 }}>
      <Typography>{t('bookshelf_covers_progress', [done, total])}</Typography>
      <Typography>{texts.found(found)}</Typography>
      <Typography>{texts.notFound(notFound)}</Typography>
      <Typography>{t('bookshelf_covers_skipped', [skipped])}</Typography>
      <Typography>{t('bookshelf_covers_errors', [failed])}</Typography>
      {withRemaining && <Typography>{t('bookshelf_covers_remaining', [total - done])}</Typography>}
    </Box>
  );
}

/** What the run does or has done; nothing before the first one. */
export function RunReport({
  phase,
  progress,
  label,
  texts,
}: Pick<LookupRunState, 'phase' | 'progress'> & {
  /** Of the progress bar. */
  label: string;
  texts: RunTexts;
}) {
  const active = isActive({ phase });
  const until = progress?.wait?.until ?? null;
  const status =
    phase === 'waiting' && until !== null ? (
      <Countdown key={until} until={until} />
    ) : (
      statusText(phase, texts)
    );
  return (
    <>
      {status && (
        <Typography sx={{ mt: 2, fontWeight: 'bold' }} data-testid="covers-status">
          {status}
        </Typography>
      )}
      {active && (
        <LinearProgress
          sx={{ mt: 1 }}
          aria-label={label}
          {...(progress && progress.total > 0
            ? {
                variant: 'determinate' as const,
                value: (100 * progress.done) / progress.total,
                'aria-valuetext': t('bookshelf_covers_progress', [progress.done, progress.total]),
              }
            : {})}
        />
      )}
      {progress && (
        <Counts progress={progress} texts={texts} withRemaining={active || phase === 'cancelled'} />
      )}
    </>
  );
}

/** Why a run cannot be started, in the element that the Start button names as its description. */
export function RunObstacles({ id, reasons }: { id: string; reasons: readonly string[] }) {
  if (reasons.length === 0) return null;
  return (
    <Box id={id} sx={{ mt: 1 }}>
      {reasons.map((reason) => (
        <Typography key={reason} sx={{ fontWeight: 'bold' }}>
          {reason}
        </Typography>
      ))}
    </Box>
  );
}

export function RunButtons({
  run,
  phase,
  progress,
  cancelLabel,
  canStart,
  onStart,
  describedBy,
  watch,
  hasResult = false,
}: Pick<LookupRunState, 'phase' | 'progress'> & {
  run: StoreApi<LookupRunState>;
  cancelLabel: string;
  canStart: boolean;
  onStart: () => void;
  describedBy?: string | undefined;
  watch: RefCallback<HTMLElement>;
  /** What the run found is on the screen and waits for the reader: that is what comes next. */
  hasResult?: boolean;
}) {
  const active = isActive({ phase });
  const ended = !active && phase !== 'idle';
  const canContinue =
    phase === 'rate-limited' || (phase === 'waiting' && progress?.wait?.reason === 'throttled');
  const next = hasResult ? {} : { 'data-next': true };
  return (
    <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 1, mt: 2 }}>
      {active ? (
        <>
          {canContinue && (
            <Button
              key="continue"
              ref={watch}
              variant="contained"
              onClick={() => run.getState().continueNow()}
            >
              {t('bookshelf_covers_continue_now')}
            </Button>
          )}
          <Button
            key="cancel"
            ref={watch}
            data-next
            variant="outlined"
            onClick={(e) => {
              // The second click of a double click on Start must not cancel the run.
              if (e.detail > 1) return;
              run.getState().cancel();
            }}
          >
            {cancelLabel}
          </Button>
        </>
      ) : (
        <>
          {ended && (
            <Button
              key="books"
              ref={watch}
              {...next}
              variant={hasResult ? 'outlined' : 'contained'}
              component={Link}
              to={paths.home}
            >
              {t('bookshelf_covers_go_to_books')}
            </Button>
          )}
          <Button
            key="start"
            ref={watch}
            {...(ended ? {} : next)}
            variant={ended ? 'outlined' : 'contained'}
            aria-disabled={!canStart || undefined}
            aria-describedby={describedBy}
            sx={waitingSx}
            onClick={() => {
              if (canStart) onStart();
            }}
          >
            {t('start_button')}
          </Button>
        </>
      )}
    </Stack>
  );
}

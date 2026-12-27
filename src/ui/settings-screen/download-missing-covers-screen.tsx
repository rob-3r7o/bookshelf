// Port of lib/ui/settings_screen/download_missing_covers_screen.dart. The run lives in
// logic/missing-covers-store.ts and goes on while this screen is left; here is only what it shows.
// Deviations (plans/phase-5a.md contract 9): it never navigates by itself, a finished run offers
// "Go to books"; a run can be cancelled, pauses at Open Library's limit and while offline, and
// says how long a large one takes; Start is also offered when the run came from an import. A
// switch lets the run ask online bookshops too (plans/phase-11.md, decision 4).
import {
  Box,
  Button,
  FormControlLabel,
  LinearProgress,
  Stack,
  Switch,
  Typography,
} from '@mui/material';
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { plural, t } from '../../core/i18n/en';
import {
  THROTTLE_WAIT_MS,
  coverLookups,
  type MissingCoversProgress,
} from '../../logic/download-missing-covers';
import { expectedMinutes, type MissingCoversState } from '../../logic/missing-covers-store';
import { Repository } from '../../resources/repository';
import {
  useAppLibrary,
  useAppStores,
  useCoverSearchPrefs,
  useLibrary,
  useLibraryJobs,
  useMissingCovers,
} from '../app-shell/app-stores';
import { paths } from '../app-shell/routes';
import { ScreenAppBar } from '../app-shell/screen-app-bar';
import { useOnline } from '../common/use-online';
import { Announcer } from './announcer';
import { waitingSx } from './waiting-sx';
import { MissingCoverView } from './widgets/missing-cover-view';

type Phase = MissingCoversState['phase'];

/**
 * How many books without a cover a new run would ask Open Library about. Undefined while it is
 * read, null when it could not be (Start stays possible: the run then says what is wrong).
 */
function useLookups(idle: boolean): { books: number; byIsbn: number } | null | undefined {
  const lib = useAppLibrary();
  const [count, setCount] = useState<{ books: number; byIsbn: number } | null>();
  useEffect(() => {
    if (!idle) return undefined;
    const repo = new Repository(lib);
    let latest = 0;
    const read = () => {
      const mine = ++latest;
      repo.listBooksMissingCovers().then(
        (books) => {
          if (mine !== latest) return;
          const lookups = books.map(coverLookups);
          setCount({
            books: lookups.filter((l) => l.edition !== null || l.isbn !== null).length,
            byIsbn: lookups.filter((l) => l.edition === null && l.isbn !== null).length,
          });
        },
        (error: unknown) => {
          console.warn('Books without a cover not counted', error);
          if (mine === latest) setCount(null);
        },
      );
    };
    read();
    const stop = lib.events.subscribe((event) => {
      if (event.kind !== 'challenges') read();
    });
    return () => {
      latest++;
      stop();
      setCount(undefined); // out of date after a run
    };
  }, [lib, idle]);
  return count;
}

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

function statusText(phase: Phase, progress: Readonly<MissingCoversProgress> | null) {
  switch (phase) {
    case 'idle':
      return null;
    case 'running':
      return t('bookshelf_covers_running');
    case 'waiting': {
      const until = progress?.wait?.reason === 'throttled' ? progress.wait.until : null;
      return until === null ? (
        t('bookshelf_covers_waiting_online')
      ) : (
        <Countdown key={until} until={until} />
      );
    }
    case 'rate-limited':
      return t('bookshelf_covers_rate_limited');
    case 'finished':
      return t('bookshelf_covers_finished');
    case 'cancelled':
      return t('bookshelf_covers_cancelled');
    case 'restored':
      return t('bookshelf_covers_restored');
    case 'failed':
      return t('bookshelf_covers_failed');
  }
}

function Counts({
  progress,
  withRemaining,
}: {
  progress: Readonly<MissingCoversProgress>;
  withRemaining: boolean;
}) {
  const { done, total, found, notFound, skipped, failed } = progress;
  return (
    <Box data-testid="covers-counts">
      <Typography>{t('bookshelf_covers_progress', [done, total])}</Typography>
      <Typography>{t('bookshelf_covers_found', [found])}</Typography>
      <Typography>{t('bookshelf_covers_not_found', [notFound])}</Typography>
      <Typography>{t('bookshelf_covers_skipped', [skipped])}</Typography>
      <Typography>{t('bookshelf_covers_errors', [failed])}</Typography>
      {withRemaining && <Typography>{t('bookshelf_covers_remaining', [total - done])}</Typography>}
    </Box>
  );
}

/** Newest first, as in Dart. A book deleted or without its cover by now is left out. */
function DownloadedCovers({ ids }: { ids: readonly number[] }) {
  const books = useLibrary((s) => s.books);
  const titles = useMemo(
    () => new Map(books.filter((b) => b.hasCover).map((b) => [b.id!, b.title])),
    [books],
  );
  const headingId = useId();
  const shown = ids.filter((id) => titles.has(id));
  if (shown.length === 0) return null;
  return (
    <Box sx={{ mt: 2 }}>
      <Typography id={headingId} component="h2" sx={{ mb: 1 }}>
        {t('downloaded_covers')}
      </Typography>
      <Box
        component="ul"
        aria-labelledby={headingId}
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: 'repeat(4, 1fr)', sm: 'repeat(6, 1fr)' },
          gap: '5px',
          m: 0,
          p: 0,
          listStyle: 'none',
        }}
      >
        {shown.map((id) => (
          <MissingCoverView key={id} id={id} title={titles.get(id)!} />
        ))}
      </Box>
    </Box>
  );
}

export function DownloadMissingCoversScreen() {
  const { missingCovers, coverSearchPrefs } = useAppStores();
  const askShops = useCoverSearchPrefs((s) => s.shopsForMissing);
  const shopsHintId = useId();
  const phase = useMissingCovers((s) => s.phase);
  const progress = useMissingCovers((s) => s.progress);
  /** Contract 9: a restore ends a run when it commits, so none is started meanwhile. */
  const restoring = useLibraryJobs((s) => s.job?.kind === 'restore');
  const online = useOnline();
  const active = phase === 'running' || phase === 'waiting' || phase === 'rate-limited';
  const ended = !active && phase !== 'idle';
  const lookups = useLookups(!active);
  const canStart = online && !restoring && lookups !== undefined && lookups?.books !== 0;
  const canContinue =
    phase === 'rate-limited' || (phase === 'waiting' && progress?.wait?.reason === 'throttled');
  const explanationId = useId();

  const reasons = active
    ? []
    : [
        online ? null : t('bookshelf_covers_offline'),
        restoring ? t('bookshelf_restoring') : null,
        lookups?.books === 0 ? t('bookshelf_covers_nothing') : null,
      ].filter((reason) => reason !== null);
  /** How many lookups the time given up front is about: the run's, or a new one's. */
  const many = active ? (progress?.lookups ?? 0) : (lookups?.byIsbn ?? 0);

  // Phase changes and the result are announced; not every book, nor every second of the countdown.
  const [shownAt] = useState(Date.now);
  const until = progress?.wait?.until ?? null;
  const announcement = [
    phase === 'waiting' && until !== null
      ? t('bookshelf_covers_waiting', [
          plural('minute', Math.ceil(Math.min(THROTTLE_WAIT_MS, until - shownAt) / 60_000)),
        ])
      : phase === 'waiting'
        ? t('bookshelf_covers_waiting_online')
        : statusText(phase, progress),
    ended && progress ? t('bookshelf_covers_found', [progress.found]) : null,
    !active && !online ? t('bookshelf_covers_offline') : null,
  ]
    .filter((part) => typeof part === 'string')
    .join(' ');

  // A button that goes away takes the keyboard focus with it: it then moves to the next one.
  const actions = useRef<HTMLDivElement>(null);
  const focusLost = useRef(false);
  const watch = useCallback((button: HTMLElement | null) => {
    if (!button) return undefined;
    // Runs before the button leaves the page.
    return () => {
      if (document.activeElement === button) focusLost.current = true;
    };
  }, []);
  useLayoutEffect(() => {
    if (!focusLost.current) return;
    focusLost.current = false;
    actions.current?.querySelector<HTMLElement>('[data-next]')?.focus();
  });

  const status = statusText(phase, progress);

  return (
    <>
      <ScreenAppBar
        title={t('download_missing_covers')}
        back="always"
        backFallback={paths.settings}
      />
      <Box
        data-testid="route-settings-missing-covers"
        sx={{ maxWidth: 640, p: 2, overflowWrap: 'anywhere' }}
      >
        <Typography>{t('download_missing_covers_explanation')}</Typography>
        {/* Turning it on is the agreement to what the text says; it may be turned off at any time. */}
        <FormControlLabel
          sx={{ mt: 1, mx: 0, minHeight: 48, maxWidth: '100%' }}
          control={
            <Switch
              checked={askShops}
              onChange={(_, on) => coverSearchPrefs.getState().setShopsForMissing(on)}
              slotProps={{ input: { role: 'switch', 'aria-describedby': shopsHintId } }}
            />
          }
          label={t('bookshelf_covers_shops')}
        />
        <Typography id={shopsHintId} variant="body2" color="text.secondary">
          {t('bookshelf_covers_shops_hint')}
        </Typography>
        {many > 100 && (
          <Typography sx={{ mt: 1 }} data-testid="covers-expected">
            {t('bookshelf_covers_expected_time', [plural('minute', expectedMinutes(many))])}
          </Typography>
        )}
        {reasons.length > 0 && (
          <Box id={explanationId} sx={{ mt: 1 }}>
            {reasons.map((reason) => (
              <Typography key={reason} sx={{ fontWeight: 'bold' }}>
                {reason}
              </Typography>
            ))}
          </Box>
        )}

        {status && (
          <Typography sx={{ mt: 2, fontWeight: 'bold' }} data-testid="covers-status">
            {status}
          </Typography>
        )}
        {active && (
          <LinearProgress
            sx={{ mt: 1 }}
            aria-label={t('download_missing_covers')}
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
          <Box sx={{ mt: 1 }}>
            <Counts progress={progress} withRemaining={active || phase === 'cancelled'} />
          </Box>
        )}

        <Stack ref={actions} direction="row" sx={{ flexWrap: 'wrap', gap: 1, mt: 2 }}>
          {active ? (
            <>
              {canContinue && (
                <Button
                  key="continue"
                  ref={watch}
                  variant="contained"
                  onClick={() => missingCovers.getState().continueNow()}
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
                  missingCovers.getState().cancel();
                }}
              >
                {t('cancel')}
              </Button>
            </>
          ) : (
            <>
              {ended && (
                <Button
                  key="books"
                  ref={watch}
                  data-next
                  variant="contained"
                  component={Link}
                  to={paths.home}
                >
                  {t('bookshelf_covers_go_to_books')}
                </Button>
              )}
              <Button
                key="start"
                ref={watch}
                {...(ended ? {} : { 'data-next': true })}
                variant={ended ? 'outlined' : 'contained'}
                aria-disabled={!canStart || undefined}
                aria-describedby={reasons.length > 0 ? explanationId : undefined}
                sx={waitingSx}
                onClick={() => {
                  if (canStart) missingCovers.getState().start();
                }}
              >
                {t('start_button')}
              </Button>
            </>
          )}
        </Stack>

        {/* After a restore the ids name other books. */}
        {progress && phase !== 'restored' && <DownloadedCovers ids={progress.written} />}
      </Box>
      <Announcer message={announcement} />
    </>
  );
}

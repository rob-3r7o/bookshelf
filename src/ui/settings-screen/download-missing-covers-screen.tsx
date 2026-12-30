// Port of lib/ui/settings_screen/download_missing_covers_screen.dart. The run lives in
// logic/missing-covers-store.ts and goes on while this screen is left; here is only what it shows.
// Deviations (plans/phase-5a.md contract 9): it never navigates by itself, a finished run offers
// "Go to books"; a run can be cancelled, pauses at Open Library's limit and while offline, and
// says how long a large one takes; Start is also offered when the run came from an import. A
// switch lets the run ask online bookshops too (plans/phase-11.md, decision 4). What every such run
// shows is in ./lookup-run-parts.tsx.
import { Box, FormControlLabel, Switch, Typography } from '@mui/material';
import { useEffect, useId, useMemo, useState } from 'react';
import { plural, t } from '../../core/i18n/en';
import { coverLookups } from '../../logic/download-missing-covers';
import { isActive } from '../../logic/lookup-run-store';
import { expectedMinutes } from '../../logic/missing-covers-store';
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
import { RunButtons, RunObstacles, RunReport } from './lookup-run-parts';
import { useRunAnnouncement, type RunTexts } from './run-texts';
import { useNextFocus } from './use-next-focus';
import { MissingCoverView } from './widgets/missing-cover-view';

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
  const active = isActive({ phase });
  const lookups = useLookups(!active);
  const canStart = online && !restoring && lookups !== undefined && lookups?.books !== 0;
  const explanationId = useId();
  const texts: RunTexts = {
    running: t('bookshelf_covers_running'),
    waitingOnline: t('bookshelf_covers_waiting_online'),
    finished: t('bookshelf_covers_finished'),
    cancelled: t('bookshelf_covers_cancelled'),
    failed: t('bookshelf_covers_failed'),
    offline: t('bookshelf_covers_offline'),
    found: (count) => t('bookshelf_covers_found', [count]),
    notFound: (count) => t('bookshelf_covers_not_found', [count]),
  };

  const reasons = active
    ? []
    : [
        online ? null : texts.offline,
        restoring ? t('bookshelf_restoring') : null,
        lookups?.books === 0 ? t('bookshelf_covers_nothing') : null,
      ].filter((reason) => reason !== null);
  /** How many lookups the time given up front is about: the run's, or a new one's. */
  const many = active ? (progress?.lookups ?? 0) : (lookups?.byIsbn ?? 0);

  const announcement = useRunAnnouncement({ phase, progress }, online, texts);
  const { area, watch } = useNextFocus();

  return (
    <>
      <ScreenAppBar
        title={t('download_missing_covers')}
        back="always"
        backFallback={paths.settings}
      />
      <Box
        ref={area}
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
        <RunObstacles id={explanationId} reasons={reasons} />
        <RunReport
          phase={phase}
          progress={progress}
          label={t('download_missing_covers')}
          texts={texts}
        />
        <RunButtons
          run={missingCovers}
          phase={phase}
          progress={progress}
          cancelLabel={t('cancel')}
          canStart={canStart}
          onStart={() => missingCovers.getState().start()}
          describedBy={reasons.length > 0 ? explanationId : undefined}
          watch={watch}
        />

        {/* After a restore the ids name other books. */}
        {progress && phase !== 'restored' && <DownloadedCovers ids={progress.written} />}
      </Box>
      <Announcer message={announcement} />
    </>
  );
}

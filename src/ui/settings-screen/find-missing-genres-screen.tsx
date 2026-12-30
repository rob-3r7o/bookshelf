// "Find missing genres" (plans/genres.md, step 5): asks Open Library for the books without a genre when
// the reader starts it, shows what it suggests for each, and saves the ones that are still ticked, all
// at once. The run and the suggestions are kept in logic/missing-genres-store.ts, so they stay while
// this screen is left. No Dart counterpart.
import {
  Box,
  Button,
  Checkbox,
  Chip,
  FormControlLabel,
  Typography,
  type SxProps,
} from '@mui/material';
import { memo, useEffect, useId, useMemo, useState, type RefCallback } from 'react';
import { useStore } from 'zustand';
import type { Library } from '../../core/helpers/backup/backup-general';
import { plural, t } from '../../core/i18n/en';
import { tf } from '../../core/i18n/find-genres';
import { tg } from '../../core/i18n/genres';
import { isActive } from '../../logic/lookup-run-store';
import {
  expectedRequests,
  listGenreless,
  REQUEST_GAP_MS,
  type GenreProposal,
} from '../../logic/missing-genres';
import { createMissingGenres, type MissingGenres } from '../../logic/missing-genres-store';
import type { Book } from '../../model/book';
import type { BookGenre } from '../../model/book-genre';
import { useAppLibrary, useLibrary, useLibraryJobs } from '../app-shell/app-stores';
import { otherJobs } from '../app-shell/reload-once';
import { paths } from '../app-shell/routes';
import { ScreenAppBar } from '../app-shell/screen-app-bar';
import { genreName, sortedByName } from '../common/genre-name';
import { useOnline } from '../common/use-online';
import { useLanguage } from '../language-context';
import { Announcer } from './announcer';
import { RunButtons, RunObstacles, RunReport } from './lookup-run-parts';
import { useRunAnnouncement, type RunTexts } from './run-texts';
import { useNextFocus } from './use-next-focus';
import { waitingSx } from './waiting-sx';

const kept = new WeakMap<Library, MissingGenres>();

/** One for the library, for as long as the app is open. */
function missingGenresOf(lib: Library): MissingGenres {
  let made = kept.get(lib);
  if (!made) {
    made = createMissingGenres(lib);
    kept.set(lib, made);
    otherJobs.add(made.isBusy);
  }
  return made;
}

/**
 * What a new run would ask for. Undefined while it is read, null when it could not be (Start stays
 * possible: the run then says what is wrong).
 */
function useExpected(idle: boolean): ReturnType<typeof expectedRequests> | null | undefined {
  const lib = useAppLibrary();
  const [expected, setExpected] = useState<ReturnType<typeof expectedRequests> | null>();
  useEffect(() => {
    if (!idle) return undefined;
    let latest = 0;
    const read = () => {
      const mine = ++latest;
      listGenreless(lib).then(
        (books) => {
          if (mine === latest) setExpected(expectedRequests(books));
        },
        (error: unknown) => {
          console.warn('Books without a genre not counted', error);
          if (mine === latest) setExpected(null);
        },
      );
    };
    read();
    const stop = lib.events.subscribe((event) => {
      if (event.kind !== 'challenges' && event.kind !== 'covers') read();
    });
    return () => {
      latest++;
      stop();
      setExpected(undefined); // out of date after a run
    };
  }, [lib, idle]);
  return expected;
}

/** The bar with Save stays in sight at the bottom: a row that gets the focus must not be under it. */
const aboveBar: SxProps = { '& input': { scrollMarginBottom: '96px' } };

const ProposalRow = memo(function ProposalRow({
  book,
  genres,
  chosen,
  onChoose,
  language,
}: {
  book: Book;
  genres: readonly BookGenre[];
  chosen: boolean;
  onChoose: (id: number, chosen: boolean) => void;
  language: string;
}) {
  const genresId = useId();
  return (
    <Box
      component="li"
      data-testid="genre-proposal"
      sx={{ py: 1, borderTop: 1, borderColor: 'divider' }}
    >
      <FormControlLabel
        sx={[{ mx: 0, minHeight: 48, width: '100%' }, aboveBar as object]}
        control={
          <Checkbox
            checked={chosen}
            onChange={(_, on) => onChoose(book.id!, on)}
            slotProps={{ input: { 'aria-describedby': genresId } }}
          />
        }
        label={
          <>
            <Typography component="span" sx={{ display: 'block', fontWeight: 'bold' }}>
              <bdi>{book.title}</bdi>
            </Typography>{' '}
            <Typography component="span" variant="body2" color="text.secondary">
              <bdi>{book.author}</bdi>
            </Typography>
          </>
        }
      />
      <Box
        component="ul"
        // Without a name of its own: that would be read as the description, in place of the genres.
        id={genresId}
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 0.75,
          listStyle: 'none',
          m: 0,
          p: 0,
          paddingInlineStart: '42px',
          opacity: chosen ? 1 : 0.6,
        }}
      >
        {sortedByName(genres, language).map((genre) => (
          <li key={genre}>
            <Chip size="small" color="primary" variant="outlined" label={genreName(genre)} />
          </li>
        ))}
      </Box>
    </Box>
  );
});

function Proposals({
  shown,
  store,
  watch,
}: {
  shown: readonly { book: Book; proposal: GenreProposal }[];
  store: MissingGenres['suggestions'];
  watch: RefCallback<HTMLElement>;
}) {
  const language = useLanguage((s) => s.active);
  const leftOut = useStore(store, (s) => s.leftOut);
  const saving = useStore(store, (s) => s.saving);
  const headingId = useId();
  const ids = shown.map(({ book }) => book.id!);
  const chosen = ids.filter((id) => !leftOut.has(id)).length;
  const canSave = chosen > 0 && !saving;
  const [choose] = useState(
    () => (id: number, wanted: boolean) => store.getState().choose([id], wanted),
  );
  return (
    <Box component="section" aria-labelledby={headingId} sx={{ mt: 3 }}>
      <Typography
        id={headingId}
        component="h2"
        variant="h6"
        ref={watch}
        data-next
        tabIndex={-1}
        sx={{ outline: 'none' }}
      >
        {tf('bookshelf_find_genres_suggestions')}
      </Typography>
      <Typography>{tf('bookshelf_find_genres_choose')}</Typography>
      <FormControlLabel
        sx={[{ mx: 0, my: 0.5, minHeight: 48 }, aboveBar as object]}
        control={
          <Checkbox
            checked={chosen === ids.length}
            indeterminate={chosen > 0 && chosen < ids.length}
            onChange={() => store.getState().choose(ids, chosen < ids.length)}
          />
        }
        label={t('select_all')}
      />
      <Box component="ul" aria-labelledby={headingId} sx={{ listStyle: 'none', m: 0, p: 0 }}>
        {shown.map(({ book, proposal }) => (
          <ProposalRow
            key={book.id}
            book={book}
            genres={proposal.genres}
            chosen={!leftOut.has(book.id!)}
            onChoose={choose}
            language={language}
          />
        ))}
      </Box>
      <Box
        sx={{
          position: 'sticky',
          bottom: 0,
          zIndex: 1,
          py: 1.5,
          bgcolor: 'background.default',
          borderTop: 1,
          borderColor: 'divider',
        }}
      >
        <Button
          ref={watch}
          variant="contained"
          aria-disabled={!canSave || undefined}
          sx={waitingSx}
          onClick={() => {
            if (canSave) void store.getState().save(ids);
          }}
        >
          {tf('bookshelf_find_genres_save', [chosen])}
        </Button>
      </Box>
    </Box>
  );
}

export function FindMissingGenresScreen() {
  const { run, suggestions } = missingGenresOf(useAppLibrary());
  const { phase, progress } = useStore(run);
  const proposals = useStore(suggestions, (s) => s.proposals);
  const saving = useStore(suggestions, (s) => s.saving);
  const saved = useStore(suggestions, (s) => s.saved);
  const restoring = useLibraryJobs((s) => s.job?.kind === 'restore');
  const books = useLibrary((s) => s.books);
  const online = useOnline();
  const active = isActive({ phase });
  const expected = useExpected(!active);
  const canStart = online && !restoring && !saving && !!(expected === null || expected?.books);

  // A book that has got a genre since, or is gone, is not offered any more.
  const shown = useMemo(() => {
    if (active || proposals.length === 0) return [];
    const byId = new Map(books.map((book) => [book.id, book]));
    return proposals.flatMap((proposal) => {
      const book = byId.get(proposal.book.id);
      return book && book.genres.length === 0 ? [{ book, proposal }] : [];
    });
  }, [active, proposals, books]);

  const texts: RunTexts = {
    running: tf('bookshelf_find_genres_running'),
    waitingOnline: tf('bookshelf_find_genres_waiting_online'),
    finished: tf('bookshelf_find_genres_finished'),
    cancelled: tf('bookshelf_find_genres_stopped'),
    failed: tf('bookshelf_find_genres_failed'),
    offline: tf('bookshelf_find_genres_offline'),
    found: (count) => tf('bookshelf_find_genres_found', [count]),
    notFound: (count) => tf('bookshelf_find_genres_not_found', [count]),
  };
  const explanationId = useId();
  const reasons = active
    ? []
    : [
        online ? null : texts.offline,
        restoring ? t('bookshelf_restoring') : null,
        expected?.books === 0 ? tf('bookshelf_find_genres_nothing') : null,
      ].filter((reason) => reason !== null);
  const minutes = Math.floor(((expected?.requests ?? 0) * REQUEST_GAP_MS) / 60_000);

  const result =
    saved === null
      ? []
      : saved === 'failed'
        ? [tf('bookshelf_find_genres_save_failed')]
        : [
            tf('bookshelf_find_genres_saved', [saved.saved]),
            ...(saved.changed > 0 ? [tf('bookshelf_find_genres_changed', [saved.changed])] : []),
          ];
  const runAnnouncement = useRunAnnouncement({ phase, progress }, online, texts);
  const { area, watch } = useNextFocus();

  return (
    <>
      <ScreenAppBar
        title={tg('bookshelf_genres_find')}
        back="always"
        backFallback={paths.settings}
      />
      <Box
        ref={area}
        data-testid="route-settings-missing-genres"
        sx={{ maxWidth: 640, p: 2, overflowWrap: 'anywhere' }}
      >
        <Typography>{tf('bookshelf_find_genres_explanation')}</Typography>
        {!active && minutes > 0 && (
          <Typography sx={{ mt: 1 }} data-testid="genres-expected">
            {t('bookshelf_covers_expected_time', [plural('minute', minutes)])}
          </Typography>
        )}
        <RunObstacles id={explanationId} reasons={reasons} />
        <RunReport
          phase={phase}
          progress={progress}
          label={tg('bookshelf_genres_find')}
          texts={texts}
        />
        {result.length > 0 && (
          <Box sx={{ mt: 2 }} data-testid="genres-saved">
            {result.map((line) => (
              <Typography key={line} sx={{ fontWeight: 'bold' }}>
                {line}
              </Typography>
            ))}
          </Box>
        )}
        <RunButtons
          run={run}
          phase={phase}
          progress={progress}
          cancelLabel={tf('bookshelf_find_genres_stop')}
          canStart={canStart}
          onStart={() => suggestions.getState().start()}
          describedBy={reasons.length > 0 ? explanationId : undefined}
          watch={watch}
          hasResult={shown.length > 0}
        />
        {shown.length > 0 && <Proposals shown={shown} store={suggestions} watch={watch} />}
      </Box>
      <Announcer message={result.length > 0 ? result.join(' ') : runAnnouncement} />
    </>
  );
}

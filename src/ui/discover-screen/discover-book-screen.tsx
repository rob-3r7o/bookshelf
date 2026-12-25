// The page of a suggested book: what it is, why it is suggested, what can be done with it, what it
// is about, and what its readers also liked. For a book of the library (`own-12`) it says what the
// library knows and shows similar ones. No Dart counterpart.
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import StarIcon from '@mui/icons-material/Star';
import { Box, Button, Paper, Rating, Typography } from '@mui/material';
import { useCallback, useId, useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { BookStatus } from '../../core/constants/enums/book-status';
import { RatingType } from '../../core/constants/enums/rating-type';
import { td } from '../../core/i18n/discover';
import { t } from '../../core/i18n/en';
import type { BookPage, DiscoverBook, DiscoverState } from '../../logic/discover/contract';
import { suggestionPrefill } from '../../logic/discover/suggestion-prefill';
import type { Book } from '../../model/book';
import { appleBookUrl } from '../../model/discover/charts';
import type { ChartCountry } from '../../model/discover/countries';
import { useAppStores, useDiscoverPrefs, useRatingType } from '../app-shell/app-stores';
import { bookNewPath, listSlug, openLibraryEditionsPath, paths } from '../app-shell/routes';
import { ScreenAppBar } from '../app-shell/screen-app-bar';
import { ratingLabels } from '../common/rating-labels';
import { mirrorInRtl } from '../common/rtl';
import { useLanguage } from '../language-context';
import { newBookDefaults } from '../search-ol-screen/new-book-defaults';
import { BackBar } from './back-bar';
import { BookRow } from './book-row';
import { focusAfterUndo } from './card-focus';
import { cardsSx } from './cards-sx';
import { CoverPicture } from './cover-picture';
import { NoCatalogue } from './discover-states';
import { LaterControl } from './later-control';
import { useLibraryLookup, type LibraryLookup } from './library-lookup';
import { pageSx } from './page-sx';
import { ReasonLine } from './reason-line';
import { srOnly } from './sr-only';
import { SmallCard } from './suggestion-cards';
import { DescriptionSection } from './suggestion-description';
import {
  APPLE_BOOKS,
  chartPlaceText,
  dayText,
  factsOf,
  OPEN_LIBRARY,
  seriesPlace,
  statusName,
} from './suggestion-text';
import { useCoverSrc } from './use-cover-src';
import { useDescription } from './use-description';
import { useDiscover, useKeepDiscover } from './use-discover';
import { useNotHidden } from './use-not-hidden';
import { useShown, type AnswerKind } from './use-shown';
import { useSuggestionActions, type SuggestionActions } from './use-suggestion-actions';
import { usePlace, useVisit, useVisitKey, type Visit } from './visits';

interface PageAnswer {
  /** Null when nothing knows the book. */
  page: BookPage | null;
  country: ChartCountry;
  chartDay: string | null;
}

const PAGE: AnswerKind<PageAnswer> = {
  isEmpty: ({ page }) => page === null,
  onTurn: (visit) => visit.startOver(),
};

export function DiscoverBookScreen() {
  const { key = '' } = useParams();
  const visit = useVisitKey();
  return <SuggestedBook key={`${key} ${visit}`} bookKey={key} />;
}

function SuggestedBook({ bookKey }: { bookKey: string }) {
  useKeepDiscover();
  const visit = useVisit();
  const language = useLanguage((s) => s.active);
  const country = useDiscover((s) => s.country);
  const ask = useCallback(
    async (state: DiscoverState): Promise<PageAnswer> => ({
      page: await state.book(bookKey),
      country: state.country,
      chartDay: state.dates.charts,
    }),
    [bookKey],
  );
  const { shown, failed, retry } = useShown(visit, `${country}|${language}`, ask, PAGE);
  usePlace(visit, shown?.question ?? null);
  // A book of the chart is only there when the chart is.
  const isWaiting = useDiscover((s) => s.catalogue === 'loading' || s.charts === 'loading');
  const hasFailed = useDiscover((s) => s.catalogue === 'failed' || s.charts === 'failed');
  const answer = shown?.answer ?? null;

  if (answer !== null && answer.page !== null)
    return (
      <BookView visit={visit} turn={shown!.question} answer={{ ...answer, page: answer.page }} />
    );
  return (
    <Box sx={pageSx}>
      <ScreenAppBar title={t('bookshelf_discover')} back="always" backFallback={paths.discover} />
      {failed || (!isWaiting && hasFailed) ? (
        <NoCatalogue onRetry={retry} />
      ) : answer === null || isWaiting ? (
        <BlankBook />
      ) : (
        <Box sx={{ p: 3, textAlign: 'center' }} data-testid="suggestion-unknown">
          <Typography component="h2" sx={{ fontSize: '1.25rem', fontWeight: 700, mb: 1, mt: 4 }}>
            {td('bookshelf_discover_unknown_title')}
          </Typography>
          <Typography sx={{ mb: 3 }}>{td('bookshelf_discover_unknown')}</Typography>
          <Button component={Link} to={paths.discover} variant="contained">
            {td('bookshelf_discover_back_to_discover')}
          </Button>
        </Box>
      )}
    </Box>
  );
}

const PAGE_WIDTH = 1100;

/** Two columns from `md`, as on the library's own page of a book. */
const columnsSx = {
  maxWidth: PAGE_WIDTH,
  mx: 'auto',
  display: { xs: 'block', md: 'grid' },
  gridTemplateColumns: 'minmax(0, 340px) minmax(0, 1fr)',
  gap: 4,
  px: { xs: 0, md: 'var(--edge)' },
  pt: { md: 1 },
} as const;

const COVER_WIDTH = { xs: 'min(11.5rem, 48vw)', md: 'min(17rem, 100%)' } as const;

function BlankBook() {
  const blank = { bgcolor: 'action.hover', borderRadius: '6px' } as const;
  return (
    <Box sx={columnsSx} data-testid="suggestion-loading">
      <Box role="status" sx={srOnly}>
        {t('bookshelf_loading')}
      </Box>
      <Box aria-hidden="true" sx={{ display: 'flex', justifyContent: 'center', py: 3 }}>
        <Box sx={{ ...blank, width: COVER_WIDTH, aspectRatio: '2 / 3' }} />
      </Box>
      <Box aria-hidden="true" sx={{ px: { xs: 'var(--edge)', md: 0 }, py: { md: 3 } }}>
        <Box sx={{ ...blank, width: '70%', height: '2rem' }} />
        <Box sx={{ ...blank, width: '40%', height: '1.25rem', mt: 1.5 }} />
        <Box sx={{ ...blank, width: '55%', height: '1rem', mt: 1.5 }} />
      </Box>
    </Box>
  );
}

function BookView({
  visit,
  turn,
  answer: { page, country, chartDay },
}: {
  visit: Visit;
  turn: string;
  answer: PageAnswer & { page: BookPage };
}) {
  const { book, similar } = page;
  const language = useLanguage((s) => s.active);
  const lookup = useLibraryLookup();
  const actions = useSuggestionActions();
  const copy = lookup.copyOf(book);
  const description = useDescription(book, country, language, copy);
  const facts = factsOf(book, language, 4);
  // Of a book that only the chart knows, the year is not known: that of its e-book is.
  const released = book.year === null ? (book.chart?.released ?? null) : null;
  // Its place in the chart says more than "Read by many".
  const reason = book.chart !== null && book.reason?.kind === 'popular' ? null : book.reason;
  const box = useFocusAlong(copy !== undefined);
  const place =
    book.chart === null ? null : chartPlaceText(book.chart, country, chartDay, language);
  return (
    <Box sx={[pageSx, cardsSx]} data-testid="suggested-book">
      <BackBar fallback={paths.discover} />
      <Box sx={columnsSx}>
        <Cover book={book} copy={copy} />
        <Box
          sx={{
            px: { xs: 'var(--edge)', md: 0 },
            pt: { xs: 2, md: 1 },
            minWidth: 0,
            overflowWrap: 'anywhere',
          }}
        >
          <Typography variant="h5" component="h1" sx={{ fontWeight: 'bold' }}>
            <bdi>{book.title}</bdi>
          </Typography>
          <Typography sx={{ fontSize: '1.125rem' }}>
            <bdi>{book.author}</bdi>
          </Typography>
          {book.series === null ? null : (
            <Typography color="text.secondary">
              <bdi>{seriesPlace(book.series)}</bdi>
            </Typography>
          )}
          {facts.length === 0 ? null : (
            <Typography color="text.secondary" data-testid="suggestion-facts">
              {facts.join(' · ')}
            </Typography>
          )}
          {released === null ? null : (
            <Typography color="text.secondary">
              {td('bookshelf_discover_ebook_released', [dayText(released)])}
            </Typography>
          )}
          {place === null ? null : (
            <Typography sx={{ mt: 1, fontSize: '0.875rem' }} data-testid="chart-place">
              {place}
            </Typography>
          )}
          {copy !== undefined || reason === null ? null : (
            <Box sx={{ mt: 1.5, '& .reason': { fontSize: '0.9375rem' } }}>
              <ReasonLine
                reason={reason}
                because={reason.kind === 'because' ? lookup.byId(reason.id) : undefined}
              />
            </Box>
          )}
          <div ref={box}>
            {copy === undefined ? (
              <Choices
                book={book}
                actions={actions}
                description={description.result?.kind === 'found' ? description.result.text : null}
              />
            ) : (
              <OwnCopy copy={copy} />
            )}
          </div>
          <DescriptionSection description={description} />
          <Elsewhere book={book} country={country} hasCopy={copy !== undefined} />
        </Box>
      </Box>
      <Similar
        visit={visit}
        turn={turn}
        books={similar}
        lookup={lookup}
        actions={actions}
        language={language}
      />
    </Box>
  );
}

/**
 * What can be done with the book and what the library says about it take each other's place, with
 * "For later" and with Undo: the focus goes along.
 */
function useFocusAlong(has: boolean) {
  const box = useRef<HTMLDivElement>(null);
  const before = useRef(has);
  useLayoutEffect(() => {
    if (before.current === has) return;
    before.current = has;
    focusAfterUndo(() => box.current?.querySelector<HTMLElement>('a, button') ?? null);
  }, [has]);
  return box;
}

/** On its own picture, large and out of focus, as the library's page has it. */
function Cover({ book, copy }: { book: DiscoverBook; copy: Book | undefined }) {
  const src = useCoverSrc(book.cover, copy, true);
  return (
    <Box
      sx={{
        position: { xs: 'relative', md: 'sticky' },
        top: { md: 72 },
        alignSelf: 'start',
        display: 'flex',
        justifyContent: 'center',
        py: { xs: 2.5, md: 4 },
        overflow: 'hidden',
        borderRadius: { xs: 0, md: 1 },
        bgcolor: 'action.hover',
      }}
    >
      {src === null ? null : (
        <Box
          component="img"
          src={src}
          alt=""
          data-testid="cover-backdrop"
          sx={{
            position: 'absolute',
            inset: '-10%',
            width: '120%',
            height: '120%',
            objectFit: 'cover',
            filter: 'blur(28px)',
            opacity: 0.45,
          }}
        />
      )}
      <Box sx={{ position: 'relative', width: COVER_WIDTH, borderRadius: '6px', boxShadow: 6 }}>
        <CoverPicture
          title={book.title}
          author={book.author}
          cover={book.cover}
          copy={copy}
          large
        />
      </Box>
    </Box>
  );
}

const actionsSx = { display: 'flex', flexWrap: 'wrap', gap: 1, mt: 2 } as const;

/** What can be done with a book that the library does not have. */
function Choices({
  book,
  actions,
  description,
}: {
  book: DiscoverBook;
  actions: SuggestionActions;
  description: string | null;
}) {
  const stores = useAppStores();
  const isHidden = useDiscoverPrefs((s) => s.hidden.some(({ key }) => key === book.key));
  const formPath = (status: BookStatus) =>
    bookNewPath(suggestionPrefill(book, status, newBookDefaults(stores, listSlug(status))));
  return (
    <>
      {isHidden ? (
        <Paper variant="outlined" sx={{ p: 2, mt: 2 }} data-testid="suggestion-hidden">
          <Typography>{td('bookshelf_discover_is_hidden')}</Typography>
        </Paper>
      ) : null}
      <Box sx={{ ...actionsSx, '& .later.wide-button': mainSx }} data-testid="suggestion-choices">
        <LaterControl
          book={book}
          copy={undefined}
          actions={actions}
          description={description}
          wide
        />
        <Button component={Link} to={formPath(BookStatus.read)} variant="outlined" sx={pillSx}>
          {td('bookshelf_discover_i_read_it')}
        </Button>
        <Button
          component={Link}
          to={formPath(BookStatus.inProgress)}
          variant="outlined"
          sx={pillSx}
        >
          {td('bookshelf_discover_reading_now')}
        </Button>
        <Button
          color="inherit"
          sx={pillSx}
          onClick={({ currentTarget }) => {
            // The same button in both states: Undo leads back to it.
            const back = () => focusAfterUndo(() => currentTarget);
            if (isHidden) actions.show(book, back);
            else actions.hide(book, back);
          }}
        >
          {td(isHidden ? 'bookshelf_discover_suggest_again' : 'bookshelf_discover_not_interested')}
        </Button>
      </Box>
    </>
  );
}
const pillSx = { minHeight: '2.75rem' } as const;
const mainSx = {
  color: 'primary.contrastText',
  backgroundColor: 'var(--mui-palette-primary-main)',
} as const;

/** In stars or as a number, as the reader has chosen for the whole app. */
function OwnRating({ stars }: { stars: number }) {
  const type = useRatingType((s) => s.ratingType);
  if (type === RatingType.number)
    return (
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mt: 0.5 }}>
        <span>{stars.toFixed(1)}</span>
        <StarIcon sx={{ fontSize: 18, color: 'primary.main' }} />
      </Box>
    );
  return (
    <Rating
      {...ratingLabels()}
      value={stars}
      precision={0.5}
      readOnly
      sx={{ display: 'flex', mt: 0.5, fontSize: 22, color: 'primary.main' }}
      emptyIcon={<StarIcon fontSize="inherit" sx={{ color: 'action.disabledBackground' }} />}
    />
  );
}

/** What the library says about its own copy. */
function OwnCopy({ copy }: { copy: Book }) {
  return (
    <Paper variant="outlined" data-testid="own-copy" sx={{ p: 2, mt: 2, maxWidth: '44rem' }}>
      <Typography sx={{ fontWeight: 700 }}>
        {td('bookshelf_discover_in_library')} · {statusName(copy.status)}
      </Typography>
      {copy.rating === null ? null : <OwnRating stars={copy.rating / 10} />}
      <Button
        component={Link}
        to={paths.book(copy.id!)}
        variant="contained"
        sx={{ mt: 1.5, minHeight: 44 }}
      >
        {td('bookshelf_discover_open_book')}
      </Button>
    </Paper>
  );
}

function OutsideLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Button
      component="a"
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      endIcon={<OpenInNewIcon fontSize="small" sx={mirrorInRtl} />}
      sx={{ textAlign: 'start' }}
    >
      {children}
    </Button>
  );
}

/** More about the book: its editions, and its pages on the sites it is known from. */
function Elsewhere({
  book: { work, chart, title, author, year },
  country,
  hasCopy,
}: {
  book: DiscoverBook;
  country: ChartCountry;
  hasCopy: boolean;
}) {
  if (work === null && chart === null) return null;
  return (
    <Box sx={{ ...actionsSx, mt: 3, mx: '-8px', columnGap: 0.5 }} data-testid="elsewhere">
      {work === null || hasCopy ? null : (
        <Button
          component={Link}
          to={openLibraryEditionsPath(work, { title, author, year, status: BookStatus.forLater })}
        >
          {t('choose_edition')}
        </Button>
      )}
      {work === null ? null : (
        <OutsideLink href={`https://openlibrary.org/works/${work}`}>
          {td('bookshelf_discover_on_site', [OPEN_LIBRARY])}
        </OutsideLink>
      )}
      {chart === null ? null : (
        <OutsideLink href={appleBookUrl(country, chart.id)}>
          {td('bookshelf_discover_on_site', [APPLE_BOOKS])}
        </OutsideLink>
      )}
    </Box>
  );
}

function Similar({
  visit,
  turn,
  books: all,
  lookup,
  actions,
  language,
}: {
  visit: Visit;
  turn: string;
  books: readonly DiscoverBook[];
  lookup: LibraryLookup;
  actions: SuggestionActions;
  language: string;
}) {
  const headingId = useId();
  const books = useNotHidden(all);
  const copies = useMemo(() => books.map((book) => lookup.copyOf(book)), [books, lookup]);
  if (books.length === 0) return null;
  return (
    <Box
      component="section"
      aria-labelledby={headingId}
      data-testid="similar"
      sx={{
        pt: 4,
        pb: 6,
        // It begins where the page does and runs on to its side.
        '--edge': { md: `max(24px, calc((100% - ${PAGE_WIDTH}px) / 2 + 24px))` },
      }}
    >
      <Typography
        id={headingId}
        component="h2"
        sx={{ px: 'var(--edge)', fontSize: '1.25rem', fontWeight: 700 }}
      >
        {td('bookshelf_discover_similar')}
      </Typography>
      <BookRow visit={visit} name="similar" turn={turn} labelledBy={headingId} books={books}>
        {(book, tabIndex) => (
          <SmallCard
            key={book.key}
            book={book}
            shelf="similar"
            copy={copies[books.indexOf(book)]}
            actions={actions}
            language={language}
            tabIndex={tabIndex}
          />
        )}
      </BookRow>
    </Box>
  );
}
